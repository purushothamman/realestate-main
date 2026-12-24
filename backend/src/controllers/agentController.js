const pool = require("../config/db");

// Agent: respond to a hire request (accept / reject)

// POST /api/agent/hire-requests/:id/accept
exports.acceptHireRequest = async (req, res) => {
    const connection = await pool.getConnection();
    try {
        const agentId = req.user.id;
        const requestId = parseInt(req.params.id, 10);
        if (!requestId) {
            return res.status(400).json({ success: false, message: "Invalid request ID" });
        }

        await connection.beginTransaction();

        const [rows] = await connection.query(
            "SELECT id, builder_id, agent_id, initiated_by, status FROM builder_agent_requests WHERE id = ? FOR UPDATE",
            [requestId]
        );
        if (!rows || rows.length === 0) {
            await connection.rollback();
            return res.status(404).json({ success: false, message: "Hire request not found" });
        }
        const reqRow = rows[0];
        if (reqRow.agent_id !== agentId || reqRow.initiated_by !== "builder") {
            await connection.rollback();
            return res.status(403).json({ success: false, message: "You are not allowed to act on this request" });
        }
        if (reqRow.status !== "pending") {
            await connection.rollback();
            return res.status(400).json({ success: false, message: `Request is already ${reqRow.status}` });
        }

        // Mark request accepted
        await connection.query(
            "UPDATE builder_agent_requests SET status = 'accepted', decided_at = CURRENT_TIMESTAMP WHERE id = ?",
            [requestId]
        );

        // Create active builder_agents link or reactivate a former relationship without losing history
        // NOTE: reactivated_at MUST precede status = 'active' because MySQL evaluates assignments left-to-right.
        await connection.query(
            `INSERT INTO builder_agents (builder_id, agent_id, status)
             VALUES (?, ?, 'active')
             ON DUPLICATE KEY UPDATE
               reactivated_at = IF(status = 'former', CURRENT_TIMESTAMP, reactivated_at),
               status = 'active',
               removed_at = NULL,
               removed_by = NULL`,
            [reqRow.builder_id, agentId]
        );

        // Mark corresponding agent notification as read
        await connection.query(
            `UPDATE notifications
             SET is_read = TRUE, read_at = CURRENT_TIMESTAMP
             WHERE user_id = ? AND related_entity_type = 'builder_agent_request' AND related_entity_id = ? AND is_read = FALSE`,
            [agentId, requestId]
        );

        // Notify builder
        const [agentRows] = await connection.query(
            "SELECT name FROM users WHERE id = ?",
            [agentId]
        );
        const agentName = agentRows && agentRows[0] && agentRows[0].name ? agentRows[0].name : "An agent";

        await connection.query(
            "INSERT INTO notifications (user_id, type, title, body, related_entity_type, related_entity_id) VALUES (?, ?, ?, ?, ?, ?)",
            [
                reqRow.builder_id,
                "hire_response",
                "Hire request accepted",
                `${agentName} accepted your hire request.`,
                "builder_agent_request",
                requestId,
            ]
        );

        await connection.commit();
        res.json({ success: true, message: "Hire request accepted" });
    } catch (err) {
        try { await connection.rollback(); } catch (_) { }
        console.error("acceptHireRequest error:", err);
        res.status(500).json({ success: false, message: err.message });
    } finally {
        connection.release();
    }
};

// POST /api/agent/hire-requests/:id/reject
exports.rejectHireRequest = async (req, res) => {
    try {
        const agentId = req.user.id;
        const requestId = parseInt(req.params.id, 10);
        if (!requestId) {
            return res.status(400).json({ success: false, message: "Invalid request ID" });
        }

        const [rows] = await pool.query(
            "SELECT id, builder_id, agent_id, initiated_by, status FROM builder_agent_requests WHERE id = ?",
            [requestId]
        );
        if (!rows || rows.length === 0) {
            return res.status(404).json({ success: false, message: "Hire request not found" });
        }
        const reqRow = rows[0];
        if (reqRow.agent_id !== agentId || reqRow.initiated_by !== "builder") {
            return res.status(403).json({ success: false, message: "You are not allowed to act on this request" });
        }
        if (reqRow.status !== "pending") {
            return res.status(400).json({ success: false, message: `Request is already ${reqRow.status}` });
        }

        await pool.query(
            "UPDATE builder_agent_requests SET status = 'rejected', decided_at = CURRENT_TIMESTAMP WHERE id = ?",
            [requestId]
        );

        // Mark corresponding agent notification as read
        await pool.query(
            `UPDATE notifications
             SET is_read = TRUE, read_at = CURRENT_TIMESTAMP
             WHERE user_id = ? AND related_entity_type = 'builder_agent_request' AND related_entity_id = ? AND is_read = FALSE`,
            [agentId, requestId]
        );

        // Notify builder
        const [agentRows] = await pool.query(
            "SELECT name FROM users WHERE id = ?",
            [agentId]
        );
        const agentName = agentRows && agentRows[0] && agentRows[0].name ? agentRows[0].name : "An agent";

        await pool.query(
            "INSERT INTO notifications (user_id, type, title, body, related_entity_type, related_entity_id) VALUES (?, ?, ?, ?, ?, ?)",
            [
                reqRow.builder_id,
                "hire_response",
                "Hire request rejected",
                `${agentName} rejected your hire request.`,
                "builder_agent_request",
                requestId,
            ]
        );

        res.json({ success: true, message: "Hire request rejected" });
    } catch (err) {
        console.error("rejectHireRequest error:", err);
        res.status(500).json({ success: false, message: err.message });
    }
};

// GET /api/agent/hire-requests/:id
exports.getHireRequestById = async (req, res) => {
    try {
        const agentId = req.user.id;
        const requestId = parseInt(req.params.id, 10);

        if (!requestId) {
            return res.status(400).json({ success: false, message: "Invalid request ID" });
        }

        // 1. Fetch request + builder basic info + company info
        const [rows] = await pool.query(
            `SELECT 
                bar.id, bar.status, bar.initiated_by, bar.created_at, bar.decided_at,
                u.id as builder_id, u.name as builder_name, u.email as builder_email, u.phone as builder_phone, u.profile_image as builder_avatar,
                b.company_name, b.city as company_city, b.description as company_description,
                b.experience_years, b.total_projects, b.website, b.verification_status
             FROM builder_agent_requests bar
             JOIN users u ON u.id = bar.builder_id
             LEFT JOIN builders b ON b.user_id = u.id
             WHERE bar.id = ? AND bar.agent_id = ?`,
            [requestId, agentId]
        );

        if (!rows || rows.length === 0) {
            return res.status(404).json({ success: false, message: "Hire request not found" });
        }

        const request = rows[0];

        // 2. Fetch total properties uploaded by this builder
        const [propCountRows] = await pool.query(
            "SELECT COUNT(*) as total FROM properties WHERE uploaded_by = ?",
            [request.builder_id]
        );
        request.total_properties = propCountRows[0].total || 0;

        res.json({ success: true, request });
    } catch (err) {
        console.error("getHireRequestById error:", err);
        res.status(500).json({ success: false, message: err.message });
    }
};

// GET /api/agent/my-builders — list builders who have hired this agent
exports.getMyBuilders = async (req, res) => {
    try {
        const agentId = req.user.id;

        const [rows] = await pool.query(
            `SELECT u.id, u.name, u.email, u.phone,
                    b.company_name, b.verification_status
             FROM builder_agents ba
             JOIN users u ON ba.builder_id = u.id
             LEFT JOIN builders b ON b.user_id = u.id
             WHERE ba.agent_id = ? AND ba.status = 'active'
             ORDER BY u.name ASC`,
            [agentId]
        );

        res.json({ success: true, builders: rows || [] });
    } catch (err) {
        console.error("getMyBuilders error:", err);
        res.status(500).json({ success: false, message: err.message });
    }
};

// GET /api/agent/builders — directory of all registered builders with connection/request status
exports.getBuildersDirectory = async (req, res) => {
    try {
        const agentId = req.user.id;

        const [rows] = await pool.query(
            `SELECT u.id, u.name, u.email, u.phone, u.profile_image,
                    b.company_name, b.description, b.experience_years,
                    b.city, b.state, b.address, b.website, b.verification_status, b.total_projects,
                    ba.id AS connected_id, ba.hired_at AS connected_at,
                    bar.id AS request_id, bar.status AS request_status,
                    bar.initiated_by, bar.created_at AS request_created_at, bar.decided_at AS request_decided_at,
                    (SELECT COUNT(*) FROM properties p WHERE p.uploaded_by = u.id) AS total_listings
             FROM users u
             LEFT JOIN builders b ON b.user_id = u.id
             LEFT JOIN builder_agents ba ON ba.builder_id = u.id AND ba.agent_id = ? AND ba.status = 'active'
             LEFT JOIN builder_agent_requests bar ON bar.id = (
                 SELECT MAX(r.id)
                 FROM builder_agent_requests r
                 WHERE r.builder_id = u.id AND r.agent_id = ?
             )
             WHERE u.role = 'builder'
               AND (u.is_blocked = FALSE OR u.is_blocked IS NULL)
             ORDER BY COALESCE(b.company_name, u.name) ASC`,
            [agentId, agentId]
        );

        const builders = (rows || []).map((r) => {
            const isConnected = Boolean(r.connected_id);
            const requestStatus = isConnected ? "accepted" : (r.request_status || "none");
            return {
                id: r.id,
                name: r.name,
                email: r.email || "",
                phone: r.phone || "",
                profileImage: r.profile_image || null,
                companyName: r.company_name || null,
                description: r.description || "",
                experienceYears: r.experience_years ?? null,
                city: r.city || "",
                state: r.state || "",
                address: r.address || "",
                website: r.website || "",
                verificationStatus: r.verification_status || "pending",
                totalProjects: Number(r.total_projects || 0),
                totalListings: Number(r.total_listings || 0),
                isConnected,
                connectedAt: r.connected_at || null,
                requestId: r.request_id || null,
                requestStatus,
                initiatedBy: r.initiated_by || null,
                requestCreatedAt: r.request_created_at || null,
                requestDecidedAt: r.request_decided_at || null,
            };
        });

        res.json({ success: true, builders });
    } catch (err) {
        console.error("getBuildersDirectory error:", err);
        res.status(500).json({ success: false, message: err.message });
    }
};

// POST /api/agent/builders/:builderId/request — agent sends connection/appointment request to builder
exports.requestBuilder = async (req, res) => {
    try {
        const agentId = req.user.id;
        const builderId = parseInt(req.params.builderId, 10);
        if (!builderId) {
            return res.status(400).json({ success: false, message: "Invalid builder ID" });
        }

        const [builderUsers] = await pool.query(
            `SELECT id, role, name FROM users
             WHERE id = ? AND role = 'builder' AND (is_blocked = FALSE OR is_blocked IS NULL)`,
            [builderId]
        );
        if (!builderUsers || builderUsers.length === 0) {
            return res.status(404).json({ success: false, message: "Builder not found" });
        }

        // Prevent request if already actively connected
        const [existingConn] = await pool.query(
            "SELECT id FROM builder_agents WHERE builder_id = ? AND agent_id = ? AND status = 'active'",
            [builderId, agentId]
        );
        if (existingConn && existingConn.length > 0) {
            return res.json({
                success: true,
                alreadyConnected: true,
                message: "You are already connected with this builder",
            });
        }

        // Prevent duplicate pending requests in either direction
        const [existingReq] = await pool.query(
            `SELECT id, initiated_by FROM builder_agent_requests
             WHERE builder_id = ? AND agent_id = ? AND status = 'pending'
             ORDER BY id DESC LIMIT 1`,
            [builderId, agentId]
        );
        if (existingReq && existingReq.length > 0) {
            const incoming = existingReq[0].initiated_by === "builder";
            return res.json({
                success: true,
                pending: true,
                requestId: existingReq[0].id,
                initiatedBy: existingReq[0].initiated_by,
                message: incoming
                    ? "This builder has already sent you a pending invitation"
                    : "Your connection request is already pending with this builder",
            });
        }

        const [insertRes] = await pool.query(
            "INSERT INTO builder_agent_requests (builder_id, agent_id, initiated_by) VALUES (?, ?, 'agent')",
            [builderId, agentId]
        );
        const requestId = insertRes.insertId;

        const [agentRows] = await pool.query("SELECT name FROM users WHERE id = ?", [agentId]);
        const agentName = agentRows?.[0]?.name || "An agent";

        await pool.query(
            `INSERT INTO notifications (user_id, type, title, body, related_entity_type, related_entity_id)
             VALUES (?, 'agent_connection_request', ?, ?, 'builder_agent_request', ?)`,
            [
                builderId,
                "New agent connection request",
                `${agentName} sent you an appointment/connection request.`,
                requestId,
            ]
        );

        res.json({
            success: true,
            message: "Connection request sent to builder",
            requestId,
        });
    } catch (err) {
        console.error("requestBuilder error:", err);
        res.status(500).json({ success: false, message: err.message });
    }
};

// GET /api/agent/dashboard-stats
exports.getAgentDashboardStats = async (req, res) => {
    try {
        const agentId = req.user.id;

        // Total Listings: Properties where agent is uploader OR in property_requests (approved)
        const [totalRows] = await pool.query(
            `SELECT COUNT(DISTINCT p.id) as total 
             FROM properties p
             LEFT JOIN property_requests pr ON p.id = pr.property_id
             WHERE (p.uploaded_by = ? AND p.uploaded_by_role = 'agent')
                OR (pr.agent_id = ? AND pr.status = 'approved')`,
            [agentId, agentId]
        );

        // Deals Closed: Above properties with status 'sold' or 'rented'
        const [closedRows] = await pool.query(
            `SELECT COUNT(DISTINCT p.id) as closed 
             FROM properties p
             LEFT JOIN property_requests pr ON p.id = pr.property_id
             WHERE ((p.uploaded_by = ? AND p.uploaded_by_role = 'agent')
                OR (pr.agent_id = ? AND pr.status = 'approved'))
               AND p.status IN ('sold', 'rented')`,
            [agentId, agentId]
        );

        // Active Leads: Unique inquiries directed to this agent where property is not sold/rented
        const [leadsRows] = await pool.query(
            `SELECT COUNT(DISTINCT i.id) as active_leads 
             FROM inquiries i
             JOIN properties p ON i.property_id = p.id
             WHERE i.builder_id = ? 
               AND p.status NOT IN ('sold', 'rented')`,
            [agentId]
        );

        // Pending Inquiries: Inquiries directed to this agent with status 'pending'
        const [pendingRows] = await pool.query(
            "SELECT COUNT(*) as pending FROM inquiries WHERE builder_id = ? AND status = 'pending'",
            [agentId]
        );

        // Monthly Revenue: 3% commission on sold/rented properties (simulation)
        const [revenueRows] = await pool.query(
            `SELECT SUM(p.price * 0.03) as revenue 
             FROM properties p
             LEFT JOIN property_requests pr ON p.id = pr.property_id
             WHERE ((p.uploaded_by = ? AND p.uploaded_by_role = 'agent')
                OR (pr.agent_id = ? AND pr.status = 'approved'))
               AND p.status IN ('sold', 'rented')`,
            [agentId, agentId]
        );

        res.json({
            success: true,
            stats: {
                totalListings: totalRows[0].total || 0,
                dealsClosed: closedRows[0].closed || 0,
                activeLeads: leadsRows[0].active_leads || 0,
                pendingInquiries: pendingRows[0].pending || 0,
                newLeads: 0, // Could be derived from inquiries in last 24h
                conversionRate: totalRows[0].total > 0 ? Math.round((closedRows[0].closed / totalRows[0].total) * 100) : 0,
                monthlyRevenue: revenueRows[0].revenue || 0
            }
        });
    } catch (err) {
        console.error("getAgentDashboardStats error:", err);
        res.status(500).json({ success: false, message: err.message });
    }
};
