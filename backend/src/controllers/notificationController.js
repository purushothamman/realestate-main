const pool = require("../config/db");
const { toNumericPrice, EMIRATE_LABELS } = require("../utils/uaePropertyUtils");

const WORKFLOW_INQUIRY_TYPES = new Set(["user_inquiry"]);
const WORKFLOW_BAR_TYPES = new Set([
    "hire_request",
    "hire_response",
    "agent_connection_request",
]);
const WORKFLOW_PR_TYPES = new Set([
    "property_submission",
    "property_upload",
]);

function formatRoleLabel(rawRole, fallback = "User") {
    const role = String(rawRole || "").trim().toLowerCase();
    if (!role) return fallback;
    if (role === "buyer" || role === "user") return "Buyer";
    if (role === "builder") return "Builder";
    if (role === "agent") return "Agent";
    return role.charAt(0).toUpperCase() + role.slice(1);
}

function resolveWorkflowStatus(type, { inquiryStatus, barStatus, prStatus } = {}) {
    if (WORKFLOW_INQUIRY_TYPES.has(type)) {
        return inquiryStatus || null;
    }
    if (WORKFLOW_BAR_TYPES.has(type)) {
        return barStatus || null;
    }
    if (WORKFLOW_PR_TYPES.has(type)) {
        return prStatus || null;
    }
    return null;
}

function buildPropertyPayload(row, prefix = "prop_", { extended = false } = {}) {
    const propId = row?.[`${prefix}id`];
    if (!propId) return null;

    const emirate = row[`${prefix}emirate`] || null;
    const listingType = row[`${prefix}listing_type`] || null;

    const base = {
        id: propId,
        title: row[`${prefix}title`] || null,
        price: toNumericPrice(row[`${prefix}price`]),
        currency_code: row[`${prefix}currency_code`] || "AED",
        listing_type: listingType,
        type: listingType,
        rental_period: row[`${prefix}rental_period`] || null,
        emirate,
        emirate_label: emirate ? EMIRATE_LABELS[emirate] || emirate : null,
        community: row[`${prefix}community`] || null,
        building_name: row[`${prefix}building_name`] || null,
        city: row[`${prefix}city`] || null,
        address: row[`${prefix}address`] || null,
        state: row[`${prefix}state`] || null,
        status: row[`${prefix}status`] || null,
        image: row[`${prefix}image`] || null,
    };

    if (extended) {
        const rawStudio = row[`${prefix}is_studio`];
        base.property_type_id = row[`${prefix}property_type_id`] ?? null;
        base.property_type_name = row[`${prefix}property_type_name`] || null;
        base.commercial_subtype = row[`${prefix}commercial_subtype`] || null;
        base.bedrooms = row[`${prefix}bedrooms`] ?? null;
        base.is_studio =
            rawStudio === null || rawStudio === undefined ? null : Boolean(rawStudio);
        base.bathrooms = row[`${prefix}bathrooms`] ?? null;
        base.area_sqft = row[`${prefix}area_sqft`] ?? null;
        base.built_up_area_sqft = row[`${prefix}built_up_area_sqft`] ?? null;
        base.plot_area_sqft = row[`${prefix}plot_area_sqft`] ?? null;
        base.description = row[`${prefix}description`] ?? null;
    }

    return base;
}

function buildSenderPayload(row, prefix = "sender_", fallbackRole = "User") {
    const senderId = row?.[`${prefix}id`];
    if (!senderId) return null;

    const rawRole = row[`${prefix}role`];
    const roleLabel = formatRoleLabel(rawRole, fallbackRole);
    const sender = {
        id: senderId,
        name: row[`${prefix}name`] || roleLabel,
        email: row[`${prefix}email`] || "",
        phone: row[`${prefix}phone`] || "",
        role: roleLabel,
        avatar: row[`${prefix}avatar`] || null,
    };

    if (row[`${prefix}company_name`]) {
        sender.companyName = row[`${prefix}company_name`];
    }

    return sender;
}

// GET /api/notifications — list notifications for the current user
exports.getNotifications = async (req, res) => {
    try {
        const userId = req.user.id;
        const limit = Math.min(parseInt(req.query.limit, 10) || 50, 100);
        const offset = Math.max(parseInt(req.query.offset, 10) || 0, 0);

        const [rows] = await pool.query(
            `SELECT n.id, n.type, n.title, n.body, n.related_entity_type, n.related_entity_id,
                    n.is_read, n.read_at, n.created_at,
                    i.id AS inquiry_id,
                    i.status AS inquiry_status,
                    i.initial_message AS inquiry_message,
                    i.rejection_reason AS inquiry_rejection_reason,
                    ch.id AS direct_chat_id,
                    ch.inquiry_id AS chat_inquiry_id,
                    i_chat.status AS chat_inquiry_status,
                    (SELECT c.id FROM chats c WHERE c.inquiry_id = i.id LIMIT 1) AS inquiry_chat_id,
                    bar.status AS bar_status,
                    bar.initiated_by AS bar_initiated_by,
                    bar.decided_at AS bar_decided_at,
                    pr.status AS pr_status,
                    pr.rejection_reason AS pr_rejection_reason,
                    p.id AS prop_id,
                    p.title AS prop_title,
                    p.price AS prop_price,
                    p.currency_code AS prop_currency_code,
                    p.rental_period AS prop_rental_period,
                    p.emirate AS prop_emirate,
                    p.community AS prop_community,
                    p.building_name AS prop_building_name,
                    p.city AS prop_city,
                    p.address AS prop_address,
                    p.state AS prop_state,
                    p.status AS prop_status,
                    p.listing_type AS prop_listing_type,
                    (SELECT pi.image_url
                     FROM property_images pi
                     WHERE pi.property_id = p.id
                     ORDER BY pi.is_primary DESC, pi.sort_order ASC, pi.id ASC
                     LIMIT 1) AS prop_image,
                    sender_u.id AS sender_id,
                    sender_u.name AS sender_name,
                    sender_u.email AS sender_email,
                    sender_u.phone AS sender_phone,
                    sender_u.role AS sender_role,
                    sender_u.profile_image AS sender_avatar,
                    sender_b.company_name AS sender_company_name
             FROM notifications n
             LEFT JOIN inquiries i
               ON n.related_entity_type = 'inquiry' AND n.related_entity_id = i.id
             LEFT JOIN chats ch
               ON n.related_entity_type = 'chat' AND n.related_entity_id = ch.id
             LEFT JOIN inquiries i_chat
               ON i_chat.id = ch.inquiry_id
             LEFT JOIN builder_agent_requests bar
               ON n.related_entity_type = 'builder_agent_request' AND n.related_entity_id = bar.id
             LEFT JOIN property_requests pr
               ON n.related_entity_type = 'property_request' AND n.related_entity_id = pr.id
             LEFT JOIN properties p
               ON p.id = COALESCE(
                   i.property_id,
                   CASE WHEN n.related_entity_type = 'property' THEN n.related_entity_id ELSE NULL END,
                   ch.property_id,
                   pr.property_id
               )
             LEFT JOIN users sender_u
               ON sender_u.id = CASE
                   WHEN n.related_entity_type = 'inquiry' AND n.type = 'deal_closed' THEN i.builder_id
                   WHEN n.related_entity_type = 'inquiry' THEN i.user_id
                   WHEN n.related_entity_type = 'builder_agent_request' THEN
                       CASE WHEN n.user_id = bar.builder_id THEN bar.agent_id ELSE bar.builder_id END
                   WHEN n.related_entity_type = 'chat' THEN
                       CASE WHEN n.user_id = ch.user1_id THEN ch.user2_id ELSE ch.user1_id END
                   WHEN n.related_entity_type = 'property_request' THEN pr.agent_id
                   WHEN n.related_entity_type = 'property' THEN p.uploaded_by
                   WHEN n.related_entity_type = 'builder' THEN n.related_entity_id
                   ELSE NULL
               END
             LEFT JOIN builders sender_b
               ON sender_b.user_id = sender_u.id
             WHERE n.user_id = ?
             ORDER BY n.created_at DESC, n.id DESC
             LIMIT ? OFFSET ?`,
            [userId, limit, offset]
        );

        const list = (rows || []).map((r) => {
            const property = buildPropertyPayload(r, "prop_");
            const fallbackRole =
                r.type === "user_inquiry"
                    ? "Buyer"
                    : r.type === "assignment" ||
                      r.type === "property_approved" ||
                      r.type === "hire_request" ||
                      r.type === "team_removal" ||
                      r.type === "deal_closed"
                        ? "Builder"
                        : "User";
            const sender = buildSenderPayload(r, "sender_", fallbackRole);
            const workflowStatus = resolveWorkflowStatus(r.type, {
                inquiryStatus: r.inquiry_status,
                barStatus: r.bar_status,
                prStatus: r.pr_status,
            });
            const resolvedInquiryStatus = r.inquiry_status || r.chat_inquiry_status || null;
            const resolvedRequestStatus = r.bar_status || r.pr_status || null;

            return {
                id: r.id,
                type: r.type,
                title: r.title,
                body: r.body,
                relatedEntityType: r.related_entity_type,
                relatedEntityId: r.related_entity_id,
                isRead: Boolean(r.is_read),
                readAt: r.read_at,
                createdAt: r.created_at,
                sender,
                property,
                offerAmount:
                    r.type === "user_inquiry" &&
                    r.prop_price !== null &&
                    r.prop_price !== undefined
                        ? toNumericPrice(r.prop_price)
                        : null,
                currencyCode: property ? property.currency_code : null,
                rentalPeriod: property ? property.rental_period : null,
                inquiryId: r.inquiry_id || r.chat_inquiry_id || null,
                inquiryStatus: resolvedInquiryStatus,
                inquiryMessage: r.inquiry_message || null,
                rejectionReason: r.inquiry_rejection_reason || r.pr_rejection_reason || null,
                chatId: r.inquiry_chat_id || r.direct_chat_id || null,
                requestStatus: resolvedRequestStatus,
                initiatedBy: r.bar_initiated_by || null,
                workflowStatus,
                hasWorkflowStatus: Boolean(workflowStatus),
            };
        });

        const [countRows] = await pool.query(
            "SELECT COUNT(*) AS unreadCount FROM notifications WHERE user_id = ? AND is_read = FALSE",
            [userId]
        );
        const unreadCount = Number(countRows?.[0]?.unreadCount || 0);

        res.json({ success: true, notifications: list, unreadCount });
    } catch (err) {
        console.error("getNotifications error:", err);
        res.status(500).json({ success: false, message: err.message });
    }
};

// PATCH /api/notifications/:id/read — mark as read
exports.markRead = async (req, res) => {
    try {
        const userId = req.user.id;
        const id = parseInt(req.params.id, 10);
        if (!id) {
            return res.status(400).json({ success: false, message: "Invalid notification ID" });
        }
        const [result] = await pool.query(
            "UPDATE notifications SET is_read = TRUE, read_at = CURRENT_TIMESTAMP WHERE id = ? AND user_id = ?",
            [id, userId]
        );
        if (result.affectedRows === 0) {
            return res.status(404).json({ success: false, message: "Notification not found" });
        }
        res.json({ success: true, message: "Marked as read" });
    } catch (err) {
        console.error("markRead error:", err);
        res.status(500).json({ success: false, message: err.message });
    }
};

// GET /api/notifications/unread-count — unread notification count for current user
exports.getUnreadCount = async (req, res) => {
    try {
        const userId = req.user.id;
        const [rows] = await pool.query(
            "SELECT COUNT(*) AS unreadCount FROM notifications WHERE user_id = ? AND is_read = FALSE",
            [userId]
        );
        res.json({ success: true, unreadCount: Number(rows?.[0]?.unreadCount || 0) });
    } catch (err) {
        console.error("getUnreadCount error:", err);
        res.status(500).json({ success: false, message: err.message });
    }
};

// PATCH /api/notifications/read-all — mark all notifications as read for current user
exports.markAllRead = async (req, res) => {
    try {
        const userId = req.user.id;
        await pool.query(
            "UPDATE notifications SET is_read = TRUE, read_at = CURRENT_TIMESTAMP WHERE user_id = ? AND is_read = FALSE",
            [userId]
        );
        res.json({ success: true, unreadCount: 0, message: "All notifications marked as read" });
    } catch (err) {
        console.error("markAllRead error:", err);
        res.status(500).json({ success: false, message: err.message });
    }
};

// GET /api/notifications/:id/detail — enriched notification for detail view
exports.getNotificationDetail = async (req, res) => {
    try {
        const userId = req.user.id;
        const id = parseInt(req.params.id, 10);
        if (!id) {
            return res.status(400).json({ success: false, message: "Invalid notification ID" });
        }

        // 1. Fetch the notification itself (strictly scoped to authenticated user)
        const [nRows] = await pool.query(
            `SELECT id, type, title, body, related_entity_type, related_entity_id,
                    is_read, read_at, created_at
             FROM notifications
             WHERE id = ? AND user_id = ?`,
            [id, userId]
        );
        if (!nRows || nRows.length === 0) {
            return res.status(404).json({ success: false, message: "Notification not found" });
        }

        const notif = nRows[0];
        const result = {
            id: notif.id,
            type: notif.type,
            title: notif.title,
            body: notif.body,
            relatedEntityType: notif.related_entity_type || null,
            relatedEntityId: notif.related_entity_id ?? null,
            isRead: Boolean(notif.is_read),
            readAt: notif.read_at || null,
            createdAt: notif.created_at,
            status: null,
            workflowStatus: null,
            hasWorkflowStatus: false,
            sender: null,
            property: null,
            chatId: null,
            inquiryId: null,
            inquiryStatus: null,
            initialMessage: null,
            rejectionReason: null,
            offerAmount: null,
            currency_code: null,
            currencyCode: null,
            rental_period: null,
            rentalPeriod: null,
            requestStatus: null,
            initiatedBy: null,
            decidedAt: null,
            builder: null,
            assignment: null,
        };

        // 2. Enrich strictly from verified related entities
        if (notif.type === "buyer_message" && notif.related_entity_type === "chat") {
            const chatId = notif.related_entity_id;
            result.chatId = chatId;

            const [chatRows] = await pool.query(
                `SELECT c.user1_id, c.user2_id, c.property_id, c.inquiry_id,
                        i.status AS inquiry_status,
                        p.id AS prop_id, p.title AS prop_title, p.price AS prop_price,
                        p.currency_code AS prop_currency_code, p.rental_period AS prop_rental_period,
                        p.emirate AS prop_emirate, p.community AS prop_community, p.building_name AS prop_building_name,
                        p.city AS prop_city, p.address AS prop_address, p.state AS prop_state,
                        p.listing_type AS prop_listing_type, p.property_type_id AS prop_property_type_id,
                        pt.name AS prop_property_type_name, p.commercial_subtype AS prop_commercial_subtype,
                        p.bedrooms AS prop_bedrooms, p.is_studio AS prop_is_studio,
                        p.bathrooms AS prop_bathrooms, p.area_sqft AS prop_area_sqft,
                        p.built_up_area_sqft AS prop_built_up_area_sqft, p.plot_area_sqft AS prop_plot_area_sqft,
                        p.description AS prop_description, p.status AS prop_status,
                        (SELECT pi.image_url FROM property_images pi WHERE pi.property_id = p.id ORDER BY pi.is_primary DESC, pi.sort_order ASC, pi.id ASC LIMIT 1) AS prop_image
                 FROM chats c
                 LEFT JOIN inquiries i ON i.id = c.inquiry_id
                 LEFT JOIN properties p ON p.id = c.property_id
                 LEFT JOIN property_types pt ON pt.id = p.property_type_id
                 WHERE c.id = ?
                 LIMIT 1`,
                [chatId]
            );
            if (chatRows && chatRows.length > 0) {
                const chat = chatRows[0];
                result.inquiryId = chat.inquiry_id || null;
                result.inquiryStatus = chat.inquiry_status || null;

                const senderId = chat.user1_id === userId ? chat.user2_id : chat.user1_id;
                const [senderRows] = await pool.query(
                    `SELECT u.id, u.name, u.email, u.phone, u.role, u.profile_image
                     FROM users u WHERE u.id = ? LIMIT 1`,
                    [senderId]
                );
                if (senderRows && senderRows.length > 0) {
                    const s = senderRows[0];
                    result.sender = {
                        id: s.id,
                        name: s.name,
                        email: s.email || "",
                        phone: s.phone || "",
                        role: formatRoleLabel(s.role, "Agent"),
                        avatar: s.profile_image || null,
                    };
                }

                const property = buildPropertyPayload(chat, "prop_", { extended: true });
                if (property) {
                    result.property = property;
                    result.currency_code = property.currency_code;
                    result.currencyCode = property.currency_code;
                    result.rental_period = property.rental_period;
                    result.rentalPeriod = property.rental_period;
                }
            }
        } else if (notif.type === "deal_closed" && notif.related_entity_type === "inquiry") {
            const inquiryId = notif.related_entity_id;
            result.inquiryId = inquiryId;

            const [inqRows] = await pool.query(
                `SELECT i.builder_id, i.property_id, i.status, i.rejection_reason,
                        p.id AS prop_id, p.title AS prop_title, p.price AS prop_price,
                        p.currency_code AS prop_currency_code, p.rental_period AS prop_rental_period,
                        p.emirate AS prop_emirate, p.community AS prop_community, p.building_name AS prop_building_name,
                        p.city AS prop_city, p.address AS prop_address, p.state AS prop_state,
                        p.listing_type AS prop_listing_type, p.property_type_id AS prop_property_type_id,
                        pt.name AS prop_property_type_name, p.commercial_subtype AS prop_commercial_subtype,
                        p.bedrooms AS prop_bedrooms, p.is_studio AS prop_is_studio,
                        p.bathrooms AS prop_bathrooms, p.area_sqft AS prop_area_sqft,
                        p.built_up_area_sqft AS prop_built_up_area_sqft, p.plot_area_sqft AS prop_plot_area_sqft,
                        p.description AS prop_description, p.status AS prop_status,
                        (SELECT pi.image_url FROM property_images pi WHERE pi.property_id = p.id ORDER BY pi.is_primary DESC, pi.sort_order ASC, pi.id ASC LIMIT 1) AS prop_image,
                        (SELECT c.id FROM chats c WHERE c.inquiry_id = i.id LIMIT 1) AS chat_id
                 FROM inquiries i
                 LEFT JOIN properties p ON p.id = i.property_id
                 LEFT JOIN property_types pt ON pt.id = p.property_type_id
                 WHERE i.id = ?
                 LIMIT 1`,
                [inquiryId]
            );
            if (inqRows && inqRows.length > 0) {
                const inq = inqRows[0];
                result.inquiryStatus = inq.status || "deal_closed";
                result.chatId = inq.chat_id || null;

                const [senderRows] = await pool.query(
                    `SELECT u.id, u.name, u.email, u.phone, u.role, u.profile_image
                     FROM users u WHERE u.id = ? LIMIT 1`,
                    [inq.builder_id]
                );
                if (senderRows && senderRows.length > 0) {
                    const s = senderRows[0];
                    result.sender = {
                        id: s.id,
                        name: s.name,
                        email: s.email || "",
                        phone: s.phone || "",
                        role: formatRoleLabel(s.role, "Builder"),
                        avatar: s.profile_image || null,
                    };
                }

                const property = buildPropertyPayload(inq, "prop_", { extended: true });
                if (property) {
                    result.property = property;
                    result.currency_code = property.currency_code;
                    result.currencyCode = property.currency_code;
                    result.rental_period = property.rental_period;
                    result.rentalPeriod = property.rental_period;
                }
            }
        } else if (notif.type === "user_inquiry" && notif.related_entity_type === "inquiry") {
            const inquiryId = notif.related_entity_id;
            result.inquiryId = inquiryId;

            const [inqRows] = await pool.query(
                `SELECT i.user_id, i.property_id, i.status, i.initial_message, i.rejection_reason,
                        p.id AS prop_id, p.title AS prop_title, p.price AS prop_price,
                        p.currency_code AS prop_currency_code, p.rental_period AS prop_rental_period,
                        p.emirate AS prop_emirate, p.community AS prop_community, p.building_name AS prop_building_name,
                        p.city AS prop_city, p.address AS prop_address, p.state AS prop_state,
                        p.listing_type AS prop_listing_type, p.property_type_id AS prop_property_type_id,
                        pt.name AS prop_property_type_name, p.commercial_subtype AS prop_commercial_subtype,
                        p.bedrooms AS prop_bedrooms, p.is_studio AS prop_is_studio,
                        p.bathrooms AS prop_bathrooms, p.area_sqft AS prop_area_sqft,
                        p.built_up_area_sqft AS prop_built_up_area_sqft, p.plot_area_sqft AS prop_plot_area_sqft,
                        p.description AS prop_description, p.status AS prop_status,
                        (SELECT pi.image_url FROM property_images pi WHERE pi.property_id = p.id ORDER BY pi.is_primary DESC, pi.sort_order ASC, pi.id ASC LIMIT 1) AS prop_image,
                        u.id AS buyer_id, u.name AS buyer_name, u.email AS buyer_email,
                        u.phone AS buyer_phone, u.profile_image AS buyer_avatar,
                        (SELECT c.id FROM chats c WHERE c.inquiry_id = i.id LIMIT 1) AS chat_id
                 FROM inquiries i
                 LEFT JOIN properties p ON p.id = i.property_id
                 LEFT JOIN property_types pt ON pt.id = p.property_type_id
                 LEFT JOIN users u ON u.id = i.user_id
                 WHERE i.id = ?
                 LIMIT 1`,
                [inquiryId]
            );

            if (inqRows && inqRows.length > 0) {
                const inq = inqRows[0];
                const actualStatus = inq.status || null;
                const currencyCode = inq.prop_currency_code || "AED";
                const rentalPeriod = inq.prop_rental_period || null;

                result.status = actualStatus;
                result.workflowStatus = actualStatus;
                result.hasWorkflowStatus = Boolean(actualStatus);
                result.inquiryStatus = actualStatus;
                result.rejectionReason = inq.rejection_reason || null;
                result.initialMessage = inq.initial_message || notif.body;
                result.chatId = inq.chat_id || null;
                result.offerAmount = toNumericPrice(inq.prop_price);
                result.currency_code = currencyCode;
                result.currencyCode = currencyCode;
                result.rental_period = rentalPeriod;
                result.rentalPeriod = rentalPeriod;

                if (inq.buyer_id) {
                    result.sender = {
                        id: inq.buyer_id,
                        name: inq.buyer_name || "Buyer",
                        email: inq.buyer_email || "",
                        phone: inq.buyer_phone || "",
                        role: "Buyer",
                        avatar: inq.buyer_avatar || null,
                    };
                }

                const property = buildPropertyPayload(inq, "prop_", { extended: true });
                if (property) {
                    result.property = property;
                }
            }
        } else if (
            WORKFLOW_BAR_TYPES.has(notif.type) &&
            notif.related_entity_type === "builder_agent_request"
        ) {
            const requestId = notif.related_entity_id;
            const [barRows] = await pool.query(
                `SELECT bar.id, bar.builder_id, bar.agent_id, bar.initiated_by,
                        bar.status, bar.created_at, bar.decided_at,
                        u.id AS other_id, u.name AS other_name, u.email AS other_email,
                        u.phone AS other_phone, u.role AS other_role, u.profile_image AS other_avatar,
                        b.company_name, b.city AS company_city, b.description AS company_description,
                        b.experience_years AS builder_experience_years, b.website AS builder_website,
                        b.verification_status AS builder_verification_status,
                        a.professional_title, a.agency_name, a.experience_years AS agent_experience_years,
                        a.city AS agent_city, a.about_me
                 FROM builder_agent_requests bar
                 JOIN users u ON u.id = CASE
                     WHEN ? = bar.builder_id THEN bar.agent_id
                     ELSE bar.builder_id
                 END
                 LEFT JOIN builders b ON b.user_id = u.id
                 LEFT JOIN agents a ON a.user_id = u.id
                 WHERE bar.id = ?
                 LIMIT 1`,
                [userId, requestId]
            );

            if (barRows && barRows.length > 0) {
                const bar = barRows[0];
                const barStatus = bar.status || null;
                result.requestStatus = barStatus;
                result.status = barStatus;
                result.workflowStatus = barStatus;
                result.hasWorkflowStatus = Boolean(barStatus);
                result.initiatedBy = bar.initiated_by || null;
                result.decidedAt = bar.decided_at || null;
                result.sender = {
                    id: bar.other_id,
                    name: bar.other_name || formatRoleLabel(bar.other_role, "User"),
                    email: bar.other_email || "",
                    phone: bar.other_phone || "",
                    role: formatRoleLabel(bar.other_role, "User"),
                    avatar: bar.other_avatar || null,
                    ...(bar.company_name ? { companyName: bar.company_name } : {}),
                };

                if (bar.other_role === "builder") {
                    const [propCountRows] = await pool.query(
                        "SELECT COUNT(*) AS total FROM properties WHERE uploaded_by = ?",
                        [bar.other_id]
                    );
                    result.builder = {
                        id: bar.other_id,
                        builder_name: bar.other_name || "Builder",
                        company_name: bar.company_name || null,
                        company_city: bar.company_city || null,
                        company_description: bar.company_description || null,
                        experience_years: bar.builder_experience_years ?? null,
                        website: bar.builder_website || null,
                        verification_status: bar.builder_verification_status || null,
                        total_properties: Number(propCountRows?.[0]?.total || 0),
                    };
                }
            }
        } else if (
            (notif.type === "assignment" || notif.type === "property_approved") &&
            notif.related_entity_type === "property"
        ) {
            const propertyId = notif.related_entity_id;
            const [propRows] = await pool.query(
                `SELECT p.id AS prop_id, p.title AS prop_title, p.price AS prop_price,
                        p.currency_code AS prop_currency_code, p.rental_period AS prop_rental_period,
                        p.emirate AS prop_emirate, p.community AS prop_community, p.building_name AS prop_building_name,
                        p.city AS prop_city, p.address AS prop_address, p.state AS prop_state,
                        p.listing_type AS prop_listing_type, p.property_type_id AS prop_property_type_id,
                        pt.name AS prop_property_type_name, p.commercial_subtype AS prop_commercial_subtype,
                        p.bedrooms AS prop_bedrooms, p.is_studio AS prop_is_studio,
                        p.bathrooms AS prop_bathrooms, p.area_sqft AS prop_area_sqft,
                        p.built_up_area_sqft AS prop_built_up_area_sqft, p.plot_area_sqft AS prop_plot_area_sqft,
                        p.description AS prop_description, p.status AS prop_status,
                        (SELECT pi.image_url FROM property_images pi WHERE pi.property_id = p.id ORDER BY pi.is_primary DESC, pi.sort_order ASC, pi.id ASC LIMIT 1) AS prop_image,
                        owner.id AS owner_id, owner.name AS owner_name, owner.email AS owner_email,
                        owner.phone AS owner_phone, owner.role AS owner_role, owner.profile_image AS owner_avatar,
                        b.company_name, b.city AS company_city, b.description AS company_description
                 FROM properties p
                 LEFT JOIN property_types pt ON pt.id = p.property_type_id
                 LEFT JOIN users owner ON owner.id = p.uploaded_by
                 LEFT JOIN builders b ON b.user_id = owner.id
                 WHERE p.id = ?
                 LIMIT 1`,
                [propertyId]
            );

            if (propRows && propRows.length > 0) {
                const row = propRows[0];
                const property = buildPropertyPayload(row, "prop_", { extended: true });
                if (property) {
                    result.property = property;
                    result.currency_code = property.currency_code;
                    result.currencyCode = property.currency_code;
                    result.rental_period = property.rental_period;
                    result.rentalPeriod = property.rental_period;
                }

                if (row.owner_id) {
                    result.sender = {
                        id: row.owner_id,
                        name: row.owner_name || "Builder",
                        email: row.owner_email || "",
                        phone: row.owner_phone || "",
                        role: formatRoleLabel(row.owner_role, "Builder"),
                        avatar: row.owner_avatar || null,
                        ...(row.company_name ? { companyName: row.company_name } : {}),
                    };
                    if (row.company_name || row.company_city || row.company_description) {
                        result.builder = {
                            id: row.owner_id,
                            builder_name: row.owner_name || "Builder",
                            company_name: row.company_name || null,
                            company_city: row.company_city || null,
                            company_description: row.company_description || null,
                        };
                    }
                }

                const [assignRows] = await pool.query(
                    `SELECT id, assignment_origin, status, assigned_at, ended_at, end_reason
                     FROM property_agent_assignments
                     WHERE property_id = ? AND agent_id = ?
                     ORDER BY assigned_at DESC, id DESC
                     LIMIT 1`,
                    [propertyId, userId]
                );
                if (assignRows && assignRows.length > 0) {
                    const asg = assignRows[0];
                    result.assignment = {
                        id: asg.id,
                        origin: asg.assignment_origin,
                        status: asg.status,
                        assignedAt: asg.assigned_at,
                        endedAt: asg.ended_at || null,
                        endReason: asg.end_reason || null,
                    };
                }
            }
        } else if (notif.type === "team_removal" && notif.related_entity_type === "builder") {
            const builderId = notif.related_entity_id;
            const [bRows] = await pool.query(
                `SELECT u.id, u.name, u.email, u.phone, u.role, u.profile_image,
                        b.company_name, b.city AS company_city, b.description AS company_description,
                        ba.status AS relationship_status, ba.removed_at
                 FROM users u
                 LEFT JOIN builders b ON b.user_id = u.id
                 LEFT JOIN builder_agents ba ON ba.builder_id = u.id AND ba.agent_id = ?
                 WHERE u.id = ?
                 LIMIT 1`,
                [userId, builderId]
            );

            if (bRows && bRows.length > 0) {
                const row = bRows[0];
                result.sender = {
                    id: row.id,
                    name: row.name || "Builder",
                    email: row.email || "",
                    phone: row.phone || "",
                    role: formatRoleLabel(row.role, "Builder"),
                    avatar: row.profile_image || null,
                    ...(row.company_name ? { companyName: row.company_name } : {}),
                };
                result.builder = {
                    id: row.id,
                    builder_name: row.name || "Builder",
                    company_name: row.company_name || null,
                    company_city: row.company_city || null,
                    company_description: row.company_description || null,
                    relationshipStatus: row.relationship_status || "former",
                    removedAt: row.removed_at || null,
                };
            }
        } else if (
            WORKFLOW_PR_TYPES.has(notif.type) &&
            notif.related_entity_type === "property_request"
        ) {
            const requestId = notif.related_entity_id;
            const [prRows] = await pool.query(
                `SELECT pr.id, pr.status, pr.rejection_reason,
                        p.id AS prop_id, p.title AS prop_title, p.price AS prop_price,
                        p.currency_code AS prop_currency_code, p.rental_period AS prop_rental_period,
                        p.emirate AS prop_emirate, p.community AS prop_community, p.building_name AS prop_building_name,
                        p.city AS prop_city, p.address AS prop_address, p.state AS prop_state,
                        p.listing_type AS prop_listing_type, p.property_type_id AS prop_property_type_id,
                        pt.name AS prop_property_type_name, p.commercial_subtype AS prop_commercial_subtype,
                        p.bedrooms AS prop_bedrooms, p.is_studio AS prop_is_studio,
                        p.bathrooms AS prop_bathrooms, p.area_sqft AS prop_area_sqft,
                        p.built_up_area_sqft AS prop_built_up_area_sqft, p.plot_area_sqft AS prop_plot_area_sqft,
                        p.description AS prop_description, p.status AS prop_status,
                        (SELECT pi.image_url FROM property_images pi WHERE pi.property_id = p.id ORDER BY pi.is_primary DESC, pi.sort_order ASC, pi.id ASC LIMIT 1) AS prop_image,
                        ag.id AS agent_id, ag.name AS agent_name, ag.email AS agent_email,
                        ag.phone AS agent_phone, ag.profile_image AS agent_avatar
                 FROM property_requests pr
                 LEFT JOIN properties p ON p.id = pr.property_id
                 LEFT JOIN property_types pt ON pt.id = p.property_type_id
                 LEFT JOIN users ag ON ag.id = pr.agent_id
                 WHERE pr.id = ?
                 LIMIT 1`,
                [requestId]
            );

            if (prRows && prRows.length > 0) {
                const pr = prRows[0];
                const prStatus = pr.status || null;
                result.requestStatus = prStatus;
                result.status = prStatus;
                result.workflowStatus = prStatus;
                result.hasWorkflowStatus = Boolean(prStatus);
                result.rejectionReason = pr.rejection_reason || null;

                if (pr.agent_id) {
                    result.sender = {
                        id: pr.agent_id,
                        name: pr.agent_name || "Agent",
                        email: pr.agent_email || "",
                        phone: pr.agent_phone || "",
                        role: "Agent",
                        avatar: pr.agent_avatar || null,
                    };
                }

                const property = buildPropertyPayload(pr, "prop_", { extended: true });
                if (property) {
                    result.property = property;
                    result.currency_code = property.currency_code;
                    result.currencyCode = property.currency_code;
                    result.rental_period = property.rental_period;
                    result.rentalPeriod = property.rental_period;
                }
            }
        }

        res.json({ success: true, detail: result });
    } catch (err) {
        console.error("getNotificationDetail error:", err);
        res.status(500).json({ success: false, message: err.message });
    }
};
