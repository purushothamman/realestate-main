const pool = require("../config/db")
const perfService = require("../services/builderAgentPerformanceService")

function handleServiceError(res, err, label) {
    if (err && err.status) {
        return res.status(err.status).json({ success: false, message: err.message });
    }
    console.error(`${label} error:`, err);
    return res.status(500).json({ success: false, message: err.message });
}

exports.getDashboard = async (req, res) => {
    try {
        const builderId = req.user.id;

        // Total Listings - all properties regardless of status
        const [totalRows] = await pool.query(
            "SELECT COUNT(*) as total FROM properties WHERE uploaded_by = ?",
            [builderId]
        );

        // Active Projects - only properties with status='active'
        const [activeRows] = await pool.query(
            "SELECT COUNT(*) as active FROM properties WHERE uploaded_by = ? AND status = 'active'",
            [builderId]
        );

        // Pending Buyer Inquiries Count
        const [pendingRows] = await pool.query(
            "SELECT COUNT(*) as pending FROM inquiries WHERE builder_id = ? AND status = 'pending'",
            [builderId]
        );

        // Pending Agent Property Requests Count
        const [pendingAgentRows] = await pool.query(
            "SELECT COUNT(*) as pending FROM property_requests WHERE builder_id = ? AND status = 'pending'",
            [builderId]
        );

        // Pending Agent Connection Requests Count (Agent -> Builder)
        const [pendingConnRows] = await pool.query(
            "SELECT COUNT(*) as pending FROM builder_agent_requests WHERE builder_id = ? AND initiated_by = 'agent' AND status = 'pending'",
            [builderId]
        );

        const pendingUserInquiries = Number(pendingRows[0]?.pending || 0);
        const pendingAgentRequests =
            Number(pendingAgentRows[0]?.pending || 0) +
            Number(pendingConnRows[0]?.pending || 0);

        // Get all properties with full details
        const [properties] = await pool.query(
            `SELECT p.*, 
            (SELECT image_url FROM property_images pi WHERE pi.property_id = p.id LIMIT 1) as image_url,
            (SELECT COUNT(*) FROM inquiries i WHERE i.property_id = p.id) as inquiry_count
       FROM properties p
       WHERE uploaded_by = ?
       ORDER BY created_at DESC`,
            [builderId]
        );

        // Fetch all images for these properties (so details screen can show multiple images)
        const propertyIds = (properties || []).map((p) => p.id).filter(Boolean);
        const imagesByPropertyId = new Map();
        const agentByPropertyId = new Map();

        if (propertyIds.length > 0) {
            const [imageRows] = await pool.query(
                `SELECT 
                    pi.property_id,
                    pi.image_url,
                    pi.is_primary,
                    pi.sort_order,
                    pi.id as image_id
                 FROM property_images pi
                 WHERE pi.property_id IN (?)
                 ORDER BY pi.property_id ASC, pi.is_primary DESC, pi.sort_order ASC, pi.id ASC`,
                [propertyIds]
            );

            (imageRows || []).forEach((row) => {
                if (!imagesByPropertyId.has(row.property_id)) {
                    imagesByPropertyId.set(row.property_id, []);
                }
                imagesByPropertyId.get(row.property_id).push(row);
            });

            // If this property was submitted by an agent, attach agent details (approved/pending/rejected)
            const [agentRows] = await pool.query(
                `SELECT 
                    pr.property_id,
                    u.id as agent_id,
                    u.name as agent_name,
                    u.email as agent_email,
                    u.phone as agent_phone,
                    pr.status as request_status
                 FROM property_requests pr
                 JOIN users u ON u.id = pr.agent_id
                 WHERE pr.property_id IN (?)`,
                [propertyIds]
            );

            (agentRows || []).forEach((row) => {
                agentByPropertyId.set(row.property_id, {
                    id: row.agent_id,
                    name: row.agent_name,
                    email: row.agent_email,
                    phone: row.agent_phone,
                    role: 'agent',
                    requestStatus: row.request_status,
                });
            });
        }

        // Format properties for frontend with proper field names
        const formattedProperties = (properties || []).map(p => {
            const imgs = imagesByPropertyId.get(p.id) || [];
            const agent = agentByPropertyId.get(p.id) || null;
            const imageUrls = imgs
                .map((x) => x.image_url)
                .filter((x) => x !== null && x !== undefined && String(x).trim().length > 0)
                .map((x) => String(x));

            return ({
                id: p.id,
                title: p.title,
                price: typeof p.price === 'number' ? p.price : parseFloat(p.price),
                formattedPrice: `$${parseFloat(p.price).toLocaleString()}`,
                city: p.city,
                state: p.state,
                location: p.city,
                address: p.address,
                status: p.status,
                created_at: p.created_at,
                bedrooms: p.bedrooms,
                bathrooms: p.bathrooms,
                area: p.area_sqft,
                area_sqft: p.area_sqft,
                description: p.description,
                uploaded_by: p.uploaded_by,
                image: imageUrls[0] || null,
                images: imageUrls,
                agent,
                // Temporary fields
                progress: p.status === 'sold' ? 100 : (p.status === 'active' ? 50 : 0),
                deadline: new Date(p.created_at).toLocaleDateString('en-US', {
                    month: 'short',
                    day: 'numeric',
                    year: 'numeric'
                }),
                views: p.view_count || 0,
                inquiries: p.inquiry_count || 0
            });
        });

        res.json({
            success: true,
            stats: {
                totalListings: totalRows[0].total,
                activeProjects: activeRows[0].active,
                pendingInquiries: pendingUserInquiries + pendingAgentRequests,
                pendingUserInquiries,
                pendingAgentRequests,
                upcomingDeadlines: activeRows[0].active // Approximation
            },
            recentListings: formattedProperties.slice(0, 5),
            activeListings: formattedProperties.filter(p => p.status === 'active').slice(0, 3)
        });

    } catch (err) {
        console.error('Builder dashboard error:', err);
        res.status(500).json({
            success: false,
            message: err.message
        });
    }
};


// List builders (for agent to select when adding property)
exports.getBuildersList = async (req, res) => {
    try {
        const [rows] = await pool.query(
            `
            SELECT 
              u.id,
              u.name,
              u.email,
              u.phone,
              b.company_name
            FROM users u
            LEFT JOIN builders b ON b.user_id = u.id
            WHERE u.role = 'builder' AND u.is_blocked = FALSE
            ORDER BY COALESCE(b.company_name, u.name) ASC
            `
        );

        const builders = (rows || []).map(r => ({
            id: r.id,
            name: r.name,
            email: r.email,
            phone: r.phone,
            companyName: r.company_name || null,
            displayName: r.company_name || r.name
        }));

        res.json({ success: true, builders });
    } catch (err) {
        console.error('Get builders list error:', err);
        res.status(500).json({
            success: false,
            message: err.message
        });
    }
};

// ─── Assign Agent / Hire Agent APIs ─────────────────────────────────────────

// GET /api/builder/assign-agent/properties — list builder's properties for assign screen
exports.getPropertiesForAssign = async (req, res) => {
    try {
        const builderId = req.user.id;
        const [rows] = await pool.query(
            `SELECT p.id, p.uploaded_by, p.title, p.address, p.city, p.state, p.status, p.created_at,
                    (SELECT image_url FROM property_images pi WHERE pi.property_id = p.id ORDER BY pi.is_primary DESC, pi.sort_order ASC LIMIT 1) AS image_url
             FROM properties p
             WHERE p.uploaded_by = ?
             ORDER BY p.created_at DESC`,
            [builderId]
        );
        const list = (rows || []).map((r) => ({
            id: r.id,
            uploaded_by: r.uploaded_by,
            name: r.title,
            location: [r.address, r.city, r.state].filter(Boolean).join(', '),
            type: 'Residential',
            units: '-',
            status: (r.status || 'active') === 'active' ? 'Active' : (r.status || 'Active'),
            image: r.image_url || null,
        }));
        res.json({ success: true, properties: list });
    } catch (err) {
        console.error('getPropertiesForAssign error:', err);
        res.status(500).json({ success: false, message: err.message });
    }
};

// GET /api/builder/assign-agent/agents — list agents hired by this builder (from builder_agents + users)
// Supports optional ?includeFormer=true or ?relationshipStatus=active|former|all (defaults to active).
exports.getHiredAgents = async (req, res) => {
    try {
        const builderId = req.user.id;
        const includeFormer = String(req.query.includeFormer || 'false').toLowerCase() === 'true';
        const rawStatus = String(req.query.relationshipStatus || (includeFormer ? 'all' : 'active')).trim().toLowerCase();
        const filterStatus = ['active', 'former', 'all'].includes(rawStatus) ? rawStatus : 'active';

        const statusClause = filterStatus === 'all' ? '' : 'AND ba.status = ?';
        const params = filterStatus === 'all' ? [builderId] : [builderId, filterStatus];

        const [rows] = await pool.query(
            `SELECT u.id, u.name, u.email, u.phone, u.profile_image,
                    ba.status AS relationship_status, ba.hired_at, ba.removed_at, ba.reactivated_at,
                    a.professional_title, a.agency_name, a.license_id, a.experience_years, a.city, a.about_me
             FROM builder_agents ba
             JOIN users u ON u.id = ba.agent_id
             LEFT JOIN agents a ON a.user_id = u.id
             WHERE ba.builder_id = ? ${statusClause}
               AND u.role = 'agent'
               AND (u.is_blocked = FALSE OR u.is_blocked IS NULL)
             ORDER BY FIELD(ba.status, 'active', 'former'), COALESCE(ba.removed_at, ba.hired_at) DESC`,
            params
        );

        const metricsMap = await perfService.getBuilderScopedAgentMetricsMap(
            builderId,
            (rows || []).map((r) => r.id)
        );

        const list = (rows || []).map((r) => {
            const m = metricsMap.get(Number(r.id)) || {};
            return {
                id: String(r.id),
                name: r.name,
                email: r.email || '',
                phone: r.phone || '',
                exp: Number(r.experience_years || 0),
                rating: 0,
                deals: m.totalDealsClosed || 0,
                totalDealsClosed: m.totalDealsClosed || 0,
                soldCount: m.soldDealsCount || 0,
                rentedCount: m.rentedDealsCount || 0,
                assignedListingsCount: m.totalAssignedListings || 0,
                activeListingsCount: m.activeListingsCount || 0,
                soldListingsCount: m.soldListingsCount || 0,
                rentedListingsCount: m.rentedListingsCount || 0,
                currentActiveAssignmentsCount: m.currentActiveAssignmentsCount || 0,
                historicalAssignmentsCount: m.historicalAssignmentsCount || 0,
                city: r.city || '—',
                spec: r.professional_title || 'Agent',
                agencyName: r.agency_name || null,
                licenseId: r.license_id || null,
                aboutMe: r.about_me || '',
                avatar: r.profile_image || null,
                relationshipStatus: r.relationship_status || 'active',
                hiredAt: r.hired_at || null,
                removedAt: r.removed_at || null,
                reactivatedAt: r.reactivated_at || null,
            };
        });
        res.json({ success: true, agents: list });
    } catch (err) {
        console.error('getHiredAgents error:', err);
        res.status(500).json({ success: false, message: err.message });
    }
};

// GET /api/builder/assign-agent/agents/available — registered agents not currently actively hired by this builder
exports.getAvailableAgents = async (req, res) => {
    try {
        const builderId = req.user.id;
        const [rows] = await pool.query(
            `SELECT u.id, u.name, u.email, u.phone, u.profile_image,
                    a.professional_title, a.agency_name, a.experience_years, a.city,
                    ba_former.status AS previous_status
             FROM users u
             LEFT JOIN agents a ON a.user_id = u.id
             LEFT JOIN builder_agents ba 
               ON ba.agent_id = u.id AND ba.builder_id = ? AND ba.status = 'active'
             LEFT JOIN builder_agents ba_former
               ON ba_former.agent_id = u.id AND ba_former.builder_id = ? AND ba_former.status = 'former'
             LEFT JOIN builder_agent_requests bar
               ON bar.agent_id = u.id AND bar.builder_id = ? AND bar.status = 'pending'
             WHERE u.role = 'agent' 
               AND (u.is_blocked = FALSE OR u.is_blocked IS NULL) 
               AND ba.id IS NULL
               AND bar.id IS NULL
             ORDER BY u.name ASC`,
            [builderId, builderId, builderId]
        );
        const list = (rows || []).map((r) => ({
            id: String(r.id),
            name: r.name,
            email: r.email || '',
            phone: r.phone || '',
            exp: Number(r.experience_years || 0),
            rating: 0,
            deals: 0,
            city: r.city || '—',
            spec: r.professional_title || 'Agent',
            agencyName: r.agency_name || null,
            avatar: r.profile_image || null,
            isFormer: r.previous_status === 'former',
        }));
        res.json({ success: true, agents: list });
    } catch (err) {
        console.error('getAvailableAgents error:', err);
        res.status(500).json({ success: false, message: err.message });
    }
};

// POST /api/builder/assign-agent/agents/:agentId/hire — create hire request + notify agent
exports.hireAgent = async (req, res) => {
    try {
        const builderId = req.user.id;
        const agentId = parseInt(req.params.agentId, 10);
        if (!agentId) {
            return res.status(400).json({ success: false, message: 'Invalid agent ID' });
        }
        const [userRows] = await pool.query(
            'SELECT id, role, name FROM users WHERE id = ? AND role = ? AND (is_blocked = FALSE OR is_blocked IS NULL)',
            [agentId, 'agent']
        );
        if (!userRows || userRows.length === 0) {
            return res.status(404).json({ success: false, message: 'Agent not found' });
        }
        // If already actively hired, no need to create a new request
        const [existingHire] = await pool.query(
            "SELECT id FROM builder_agents WHERE builder_id = ? AND agent_id = ? AND status = 'active'",
            [builderId, agentId]
        );
        if (existingHire && existingHire.length > 0) {
            return res.json({ success: true, alreadyHired: true, message: 'Agent is already on your team' });
        }

        // Check if there is an active pending request in either direction
        const [existingReq] = await pool.query(
            `SELECT id, status, initiated_by FROM builder_agent_requests
             WHERE builder_id = ? AND agent_id = ? AND status = 'pending'
             ORDER BY id DESC LIMIT 1`,
            [builderId, agentId]
        );
        if (existingReq && existingReq.length > 0) {
            const incoming = existingReq[0].initiated_by === 'agent';
            return res.json({
                success: true,
                pending: true,
                requestId: existingReq[0].id,
                initiatedBy: existingReq[0].initiated_by,
                message: incoming
                    ? 'This agent has already sent you a pending connection request'
                    : 'Hire request is already pending with this agent'
            });
        }

        const [reqResult] = await pool.query(
            "INSERT INTO builder_agent_requests (builder_id, agent_id, initiated_by) VALUES (?, ?, 'builder')",
            [builderId, agentId]
        );

        const requestId = reqResult.insertId;

        // Fetch builder name for a friendly message
        const [builderRows] = await pool.query(
            'SELECT name FROM users WHERE id = ?',
            [builderId]
        );
        const builderName = builderRows && builderRows[0] && builderRows[0].name ? builderRows[0].name : 'A builder';

        await pool.query(
            'INSERT INTO notifications (user_id, type, title, body, related_entity_type, related_entity_id) VALUES (?, ?, ?, ?, ?, ?)',
            [
                agentId,
                'hire_request',
                'New hire request',
                `${builderName} wants to add you as their agent.`,
                'builder_agent_request',
                requestId,
            ]
        );

        res.json({
            success: true,
            message: 'Hire request sent to agent for approval',
            requestId,
        });
    } catch (err) {
        console.error('hireAgent error:', err);
        res.status(500).json({ success: false, message: err.message });
    }
};

// GET /api/builder/assign-agent/assignments — active property_id -> agent_id map for this builder
exports.getAssignments = async (req, res) => {
    try {
        const builderId = req.user.id;
        const [rows] = await pool.query(
            "SELECT property_id, agent_id FROM property_agent_assignments WHERE builder_id = ? AND status = 'active'",
            [builderId]
        );
        const assignments = {};
        (rows || []).forEach((r) => {
            assignments[String(r.property_id)] = String(r.agent_id);
        });
        res.json({ success: true, assignments });
    } catch (err) {
        console.error('getAssignments error:', err);
        res.status(500).json({ success: false, message: err.message });
    }
};

// POST /api/builder/assign-agent/properties/:propertyId/assign — assign agent to property (history-preserving)
exports.assignAgentToProperty = async (req, res) => {
    const connection = await pool.getConnection();
    try {
        const builderId = req.user.id;
        const propertyId = parseInt(req.params.propertyId, 10);
        const { agentId } = req.body;
        const agentIdNum = parseInt(agentId, 10);
        if (!propertyId || !agentIdNum) {
            return res.status(400).json({ success: false, message: 'propertyId and agentId required' });
        }

        await connection.beginTransaction();

        const [propRows] = await connection.query(
            'SELECT id, title FROM properties WHERE id = ? AND uploaded_by = ? FOR UPDATE',
            [propertyId, builderId]
        );
        if (!propRows || propRows.length === 0) {
            await connection.rollback();
            return res.status(404).json({ success: false, message: 'Property not found' });
        }
        const [agentInTeam] = await connection.query(
            "SELECT id FROM builder_agents WHERE builder_id = ? AND agent_id = ? AND status = 'active'",
            [builderId, agentIdNum]
        );
        if (!agentInTeam || agentInTeam.length === 0) {
            await connection.rollback();
            return res.status(400).json({ success: false, message: 'Agent must be hired first' });
        }

        const [activeRows] = await connection.query(
            "SELECT id, agent_id FROM property_agent_assignments WHERE property_id = ? AND status = 'active' FOR UPDATE",
            [propertyId]
        );

        if (activeRows.length > 0 && Number(activeRows[0].agent_id) === agentIdNum) {
            await connection.commit();
            return res.json({ success: true, message: 'Agent already assigned', alreadyAssigned: true });
        }

        if (activeRows.length > 0) {
            await connection.query(
                `UPDATE property_agent_assignments
                 SET status = 'ended', end_reason = 'reassigned', ended_at = CURRENT_TIMESTAMP, ended_by = ?
                 WHERE id = ?`,
                [builderId, activeRows[0].id]
            );
        }

        await connection.query(
            `INSERT INTO property_agent_assignments
             (property_id, agent_id, builder_id, assignment_origin, status, assigned_by)
             VALUES (?, ?, ?, 'builder_assigned', 'active', ?)`,
            [propertyId, agentIdNum, builderId, builderId]
        );

        const title = propRows[0].title || 'Property';
        await connection.query(
            'INSERT INTO notifications (user_id, type, title, body, related_entity_type, related_entity_id) VALUES (?, ?, ?, ?, ?, ?)',
            [agentIdNum, 'assignment', 'Assigned to property', `You have been assigned to "${title}".`, 'property', propertyId]
        );

        await connection.commit();
        res.json({ success: true, message: 'Agent assigned' });
    } catch (err) {
        try { await connection.rollback(); } catch (_) { }
        console.error('assignAgentToProperty error:', err);
        res.status(500).json({ success: false, message: err.message });
    } finally {
        connection.release();
    }
};

// DELETE /api/builder/assign-agent/properties/:propertyId/assign — soft-end active assignment (preserves history)
exports.unassignAgentFromProperty = async (req, res) => {
    try {
        const builderId = req.user.id;
        const propertyId = parseInt(req.params.propertyId, 10);
        if (!propertyId) {
            return res.status(400).json({ success: false, message: 'propertyId required' });
        }
        const [result] = await pool.query(
            `UPDATE property_agent_assignments
             SET status = 'ended', end_reason = 'unassigned', ended_at = CURRENT_TIMESTAMP, ended_by = ?
             WHERE property_id = ? AND builder_id = ? AND status = 'active'`,
            [builderId, propertyId, builderId]
        );
        res.json({ success: true, message: 'Assignment removed', removed: result.affectedRows > 0 });
    } catch (err) {
        console.error('unassignAgentFromProperty error:', err);
        res.status(500).json({ success: false, message: err.message });
    }
};

// GET /api/builder/hire-requests/:id
exports.getHireRequestById = async (req, res) => {
    try {
        const builderId = req.user.id;
        const requestId = parseInt(req.params.id, 10);

        if (!requestId) {
            return res.status(400).json({ success: false, message: "Invalid request ID" });
        }

        // Fetch request + agent info + professional details
        const [rows] = await pool.query(
            `SELECT 
                bar.id, bar.status, bar.initiated_by, bar.created_at, bar.decided_at,
                u.id as agent_id, u.name as agent_name, u.email as agent_email, u.phone as agent_phone, u.profile_image as agent_avatar,
                a.professional_title, a.agency_name, a.license_id, a.experience_years, a.city as agent_city, a.about_me
             FROM builder_agent_requests bar
             JOIN users u ON u.id = bar.agent_id
             LEFT JOIN agents a ON a.user_id = u.id
             WHERE bar.id = ? AND bar.builder_id = ?`,
            [requestId, builderId]
        );

        if (!rows || rows.length === 0) {
            return res.status(404).json({ success: false, message: "Hire request not found" });
        }

        res.json({ success: true, request: rows[0] });
    } catch (err) {
        console.error("getHireRequestById error:", err);
        res.status(500).json({ success: false, message: err.message });
    }
};

// GET /api/builder/agents — directory of all registered agents with connection/request status & builder-scoped metrics
exports.getAgentsDirectory = async (req, res) => {
    try {
        const builderId = req.user.id;
        const [rows] = await pool.query(
            `SELECT u.id, u.name, u.email, u.phone, u.profile_image,
                    a.professional_title, a.agency_name, a.license_id,
                    a.experience_years, a.city, a.about_me,
                    ba.id AS connected_id, ba.status AS relationship_status,
                    ba.hired_at AS connected_at, ba.removed_at, ba.reactivated_at,
                    bar.id AS request_id, bar.status AS request_status,
                    bar.initiated_by, bar.created_at AS request_created_at, bar.decided_at AS request_decided_at,
                    (SELECT COUNT(DISTINCT p.id)
                     FROM properties p
                     LEFT JOIN property_requests pr ON p.id = pr.property_id
                     WHERE (p.uploaded_by = u.id AND p.uploaded_by_role = 'agent')
                        OR (pr.agent_id = u.id AND pr.status = 'approved')) AS total_listings
             FROM users u
             LEFT JOIN agents a ON a.user_id = u.id
             LEFT JOIN builder_agents ba ON ba.agent_id = u.id AND ba.builder_id = ?
             LEFT JOIN builder_agent_requests bar ON bar.id = (
                 SELECT MAX(r.id)
                 FROM builder_agent_requests r
                 WHERE r.builder_id = ? AND r.agent_id = u.id
             )
             WHERE u.role = 'agent'
               AND (u.is_blocked = FALSE OR u.is_blocked IS NULL)
             ORDER BY u.name ASC`,
            [builderId, builderId]
        );

        const metricsMap = await perfService.getBuilderScopedAgentMetricsMap(
            builderId,
            (rows || []).map((r) => r.id)
        );

        const agents = (rows || []).map((r) => {
            const relationshipStatus = r.relationship_status || 'none';
            const isConnected = relationshipStatus === 'active';
            const isFormer = relationshipStatus === 'former';
            const requestStatus = isConnected ? 'accepted' : (r.request_status || 'none');
            const m = metricsMap.get(Number(r.id)) || {};
            return {
                id: r.id,
                name: r.name,
                email: r.email || '',
                phone: r.phone || '',
                profileImage: r.profile_image || null,
                professionalTitle: r.professional_title || 'Real Estate Agent',
                agencyName: r.agency_name || null,
                licenseId: r.license_id || null,
                experienceYears: r.experience_years ?? null,
                city: r.city || '',
                aboutMe: r.about_me || '',
                totalListings: Number(r.total_listings || 0),
                builderAssignedListingsCount: m.totalAssignedListings || 0,
                activeListingsCount: m.activeListingsCount || 0,
                soldListingsCount: m.soldListingsCount || 0,
                rentedListingsCount: m.rentedListingsCount || 0,
                dealsClosed: m.totalDealsClosed || 0,
                soldCount: m.soldDealsCount || 0,
                rentedCount: m.rentedDealsCount || 0,
                isConnected,
                isFormer,
                relationshipStatus,
                connectedAt: r.connected_at || null,
                removedAt: r.removed_at || null,
                reactivatedAt: r.reactivated_at || null,
                requestId: r.request_id || null,
                requestStatus,
                initiatedBy: r.initiated_by || null,
                requestCreatedAt: r.request_created_at || null,
                requestDecidedAt: r.request_decided_at || null,
            };
        });

        res.json({ success: true, agents });
    } catch (err) {
        console.error('getAgentsDirectory error:', err);
        res.status(500).json({ success: false, message: err.message });
    }
};

// GET /api/builder/agent-requests — incoming Agent -> Builder connection requests
exports.getIncomingAgentRequests = async (req, res) => {
    try {
        const builderId = req.user.id;
        const statusParam = req.query.status || 'pending';
        const filterByStatus = statusParam !== 'all';

        const [rows] = await pool.query(
            `SELECT bar.id, bar.builder_id, bar.agent_id, bar.status, bar.initiated_by,
                    bar.created_at, bar.decided_at,
                    u.name AS agent_name, u.email AS agent_email, u.phone AS agent_phone, u.profile_image AS agent_avatar,
                    a.professional_title, a.agency_name, a.license_id, a.experience_years, a.city AS agent_city, a.about_me
             FROM builder_agent_requests bar
             JOIN users u ON u.id = bar.agent_id
             LEFT JOIN agents a ON a.user_id = u.id
             WHERE bar.builder_id = ?
               AND bar.initiated_by = 'agent'
               ${filterByStatus ? 'AND bar.status = ?' : ''}
             ORDER BY bar.created_at DESC`,
            filterByStatus ? [builderId, statusParam] : [builderId]
        );

        res.json({ success: true, requests: rows || [] });
    } catch (err) {
        console.error('getIncomingAgentRequests error:', err);
        res.status(500).json({ success: false, message: err.message });
    }
};

// POST /api/builder/agent-requests/:id/accept — builder accepts an Agent -> Builder request (reactivates if former)
exports.acceptAgentRequest = async (req, res) => {
    const connection = await pool.getConnection();
    try {
        const builderId = req.user.id;
        const requestId = parseInt(req.params.id, 10);
        if (!requestId) {
            return res.status(400).json({ success: false, message: 'Invalid request ID' });
        }

        await connection.beginTransaction();

        const [rows] = await connection.query(
            'SELECT id, builder_id, agent_id, initiated_by, status FROM builder_agent_requests WHERE id = ? FOR UPDATE',
            [requestId]
        );
        if (!rows || rows.length === 0) {
            await connection.rollback();
            return res.status(404).json({ success: false, message: 'Connection request not found' });
        }

        const reqRow = rows[0];
        if (reqRow.builder_id !== builderId || reqRow.initiated_by !== 'agent') {
            await connection.rollback();
            return res.status(403).json({ success: false, message: 'You are not allowed to act on this request' });
        }
        if (reqRow.status !== 'pending') {
            await connection.rollback();
            return res.status(400).json({ success: false, message: `Request is already ${reqRow.status}` });
        }

        await connection.query(
            "UPDATE builder_agent_requests SET status = 'accepted', decided_at = CURRENT_TIMESTAMP WHERE id = ?",
            [requestId]
        );

        // NOTE: reactivated_at MUST precede status = 'active' because MySQL evaluates assignments left-to-right.
        await connection.query(
            `INSERT INTO builder_agents (builder_id, agent_id, status)
             VALUES (?, ?, 'active')
             ON DUPLICATE KEY UPDATE
               reactivated_at = IF(status = 'former', CURRENT_TIMESTAMP, reactivated_at),
               status = 'active',
               removed_at = NULL,
               removed_by = NULL`,
            [builderId, reqRow.agent_id]
        );

        await connection.query(
            `UPDATE notifications
             SET is_read = TRUE, read_at = CURRENT_TIMESTAMP
             WHERE user_id = ? AND related_entity_type = 'builder_agent_request' AND related_entity_id = ? AND is_read = FALSE`,
            [builderId, requestId]
        );

        const [builderRows] = await connection.query('SELECT name FROM users WHERE id = ?', [builderId]);
        const builderName = builderRows?.[0]?.name || 'A builder';

        await connection.query(
            `INSERT INTO notifications (user_id, type, title, body, related_entity_type, related_entity_id)
             VALUES (?, 'hire_response', ?, ?, 'builder_agent_request', ?)`,
            [
                reqRow.agent_id,
                'Connection request accepted',
                `${builderName} accepted your connection request.`,
                requestId,
            ]
        );

        await connection.commit();
        res.json({ success: true, message: 'Connection request accepted' });
    } catch (err) {
        try { await connection.rollback(); } catch (_) { }
        console.error('acceptAgentRequest error:', err);
        res.status(500).json({ success: false, message: err.message });
    } finally {
        connection.release();
    }
};

// POST /api/builder/agent-requests/:id/reject — builder declines an Agent -> Builder request
exports.rejectAgentRequest = async (req, res) => {
    try {
        const builderId = req.user.id;
        const requestId = parseInt(req.params.id, 10);
        if (!requestId) {
            return res.status(400).json({ success: false, message: 'Invalid request ID' });
        }

        const [rows] = await pool.query(
            'SELECT id, builder_id, agent_id, initiated_by, status FROM builder_agent_requests WHERE id = ?',
            [requestId]
        );
        if (!rows || rows.length === 0) {
            return res.status(404).json({ success: false, message: 'Connection request not found' });
        }

        const reqRow = rows[0];
        if (reqRow.builder_id !== builderId || reqRow.initiated_by !== 'agent') {
            return res.status(403).json({ success: false, message: 'You are not allowed to act on this request' });
        }
        if (reqRow.status !== 'pending') {
            return res.status(400).json({ success: false, message: `Request is already ${reqRow.status}` });
        }

        await pool.query(
            "UPDATE builder_agent_requests SET status = 'rejected', decided_at = CURRENT_TIMESTAMP WHERE id = ?",
            [requestId]
        );

        await pool.query(
            `UPDATE notifications
             SET is_read = TRUE, read_at = CURRENT_TIMESTAMP
             WHERE user_id = ? AND related_entity_type = 'builder_agent_request' AND related_entity_id = ? AND is_read = FALSE`,
            [builderId, requestId]
        );

        const [builderRows] = await pool.query('SELECT name FROM users WHERE id = ?', [builderId]);
        const builderName = builderRows?.[0]?.name || 'A builder';

        await pool.query(
            `INSERT INTO notifications (user_id, type, title, body, related_entity_type, related_entity_id)
             VALUES (?, 'hire_response', ?, ?, 'builder_agent_request', ?)`,
            [
                reqRow.agent_id,
                'Connection request declined',
                `${builderName} declined your connection request.`,
                requestId,
            ]
        );

        res.json({ success: true, message: 'Connection request rejected' });
    } catch (err) {
        console.error('rejectAgentRequest error:', err);
        res.status(500).json({ success: false, message: err.message });
    }
};

// ─── Phase 3: Builder Agent Performance, Listings, Lifecycle & Deal APIs ────

// GET /api/builder/agents/performance
exports.getAgentsPerformance = async (req, res) => {
    try {
        const result = await perfService.getBuilderAgentPerformanceList(req.user.id, req.query || {});
        return res.json({ success: true, ...result });
    } catch (err) {
        return handleServiceError(res, err, 'getAgentsPerformance');
    }
};

// GET /api/builder/agents/:agentId/performance
exports.getAgentPerformanceById = async (req, res) => {
    try {
        const result = await perfService.getBuilderAgentPerformanceById(req.user.id, req.params.agentId);
        return res.json({ success: true, ...result });
    } catch (err) {
        return handleServiceError(res, err, 'getAgentPerformanceById');
    }
};

// GET /api/builder/agents/:agentId/listings
exports.getAgentListings = async (req, res) => {
    try {
        const result = await perfService.getBuilderAgentListings(req.user.id, req.params.agentId, req.query || {});
        return res.json({ success: true, ...result });
    } catch (err) {
        return handleServiceError(res, err, 'getAgentListings');
    }
};

// POST /api/builder/agents/:agentId/remove
exports.removeAgent = async (req, res) => {
    try {
        const result = await perfService.removeAgentFromBuilderTeam(req.user.id, req.params.agentId);
        return res.json({
            success: true,
            message: 'Agent marked as former. Assignment and deal history preserved.',
            ...result,
        });
    } catch (err) {
        return handleServiceError(res, err, 'removeAgent');
    }
};

// POST /api/builder/deals
exports.createDeal = async (req, res) => {
    try {
        const deal = await perfService.recordPropertyDeal(req.user.id, req.body || {});
        return res.status(201).json({
            success: true,
            message: 'Deal recorded successfully',
            deal,
        });
    } catch (err) {
        return handleServiceError(res, err, 'createDeal');
    }
};

// GET /api/builder/deals
exports.getDeals = async (req, res) => {
    try {
        const result = await perfService.listBuilderDeals(req.user.id, req.query || {});
        return res.json({ success: true, ...result });
    } catch (err) {
        return handleServiceError(res, err, 'getDeals');
    }
};

// PATCH /api/builder/deals/:dealId/void
exports.voidDeal = async (req, res) => {
    try {
        const deal = await perfService.voidPropertyDeal(req.user.id, req.params.dealId, req.body || {});
        return res.json({
            success: true,
            message: 'Deal voided successfully',
            deal,
        });
    } catch (err) {
        return handleServiceError(res, err, 'voidDeal');
    }
};

