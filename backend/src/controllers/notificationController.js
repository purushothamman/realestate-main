const pool = require("../config/db");
const { toNumericPrice, EMIRATE_LABELS } = require("../utils/uaePropertyUtils");

// GET /api/notifications — list notifications for the current user (e.g. agent)
exports.getNotifications = async (req, res) => {
    try {
        const userId = req.user.id;
        const limit = Math.min(parseInt(req.query.limit, 10) || 50, 100);
        const offset = Math.max(parseInt(req.query.offset, 10) || 0, 0);

        const [rows] = await pool.query(
            `SELECT n.id, n.type, n.title, n.body, n.related_entity_type, n.related_entity_id,
                    n.is_read, n.read_at, n.created_at,
                    i.status AS inquiry_status, i.initial_message AS inquiry_message,
                    buyer.id AS buyer_id, buyer.name AS buyer_name, buyer.email AS buyer_email,
                    buyer.phone AS buyer_phone, buyer.profile_image AS buyer_avatar,
                    p.id AS prop_id, p.title AS prop_title, p.price AS prop_price,
                    p.currency_code AS prop_currency_code, p.rental_period AS prop_rental_period,
                    p.emirate AS prop_emirate, p.community AS prop_community, p.building_name AS prop_building_name,
                    p.city AS prop_city, p.address AS prop_address, p.listing_type AS prop_listing_type,
                    (SELECT image_url FROM property_images pi WHERE pi.property_id = p.id ORDER BY pi.is_primary DESC, pi.sort_order ASC LIMIT 1) AS prop_image,
                    (SELECT c.id FROM chats c WHERE c.inquiry_id = i.id LIMIT 1) AS chat_id,
                    bar.status AS bar_status, bar.initiated_by AS bar_initiated_by,
                    bar_other.id AS bar_other_id, bar_other.name AS bar_other_name,
                    bar_other.email AS bar_other_email, bar_other.phone AS bar_other_phone,
                    bar_other.role AS bar_other_role, bar_other.profile_image AS bar_other_avatar
             FROM notifications n
             LEFT JOIN inquiries i ON n.related_entity_type = 'inquiry' AND n.related_entity_id = i.id
             LEFT JOIN users buyer ON buyer.id = i.user_id
             LEFT JOIN properties p ON p.id = i.property_id
             LEFT JOIN builder_agent_requests bar ON n.related_entity_type = 'builder_agent_request' AND n.related_entity_id = bar.id
             LEFT JOIN users bar_other ON bar_other.id = CASE
                 WHEN bar.id IS NULL THEN NULL
                 WHEN n.user_id = bar.builder_id THEN bar.agent_id
                 ELSE bar.builder_id
             END
             WHERE n.user_id = ?
             ORDER BY n.created_at DESC
             LIMIT ? OFFSET ?`,
            [userId, limit, offset]
        );

        const list = (rows || []).map((r) => {
            let sender = null;
            if (r.buyer_id) {
                sender = {
                    id: r.buyer_id,
                    name: r.buyer_name || 'Buyer',
                    email: r.buyer_email || '',
                    phone: r.buyer_phone || '',
                    role: 'Buyer',
                    avatar: r.buyer_avatar || null,
                };
            } else if (r.bar_other_id) {
                sender = {
                    id: r.bar_other_id,
                    name: r.bar_other_name || (r.bar_other_role === 'builder' ? 'Builder' : 'Agent'),
                    email: r.bar_other_email || '',
                    phone: r.bar_other_phone || '',
                    role: r.bar_other_role === 'builder' ? 'Builder' : 'Agent',
                    avatar: r.bar_other_avatar || null,
                };
            }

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
                property: r.prop_id
                    ? {
                        id: r.prop_id,
                        title: r.prop_title,
                        price: toNumericPrice(r.prop_price),
                        currency_code: r.prop_currency_code || "AED",
                        rental_period: r.prop_rental_period || null,
                        emirate: r.prop_emirate || null,
                        emirate_label: r.prop_emirate ? EMIRATE_LABELS[r.prop_emirate] || r.prop_emirate : null,
                        community: r.prop_community || null,
                        building_name: r.prop_building_name || null,
                        city: r.prop_city,
                        address: r.prop_address,
                        type: r.prop_listing_type,
                        image: r.prop_image || null,
                    }
                    : null,
                offerAmount:
                    r.type === 'user_inquiry' && r.prop_price !== null && r.prop_price !== undefined
                        ? Number(r.prop_price)
                        : null,
                inquiryStatus: r.inquiry_status || null,
                inquiryMessage: r.inquiry_message || null,
                chatId: r.chat_id || null,
                requestStatus: r.bar_status || null,
                initiatedBy: r.bar_initiated_by || null,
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

        // 1. Fetch the notification itself
        const [nRows] = await pool.query(
            `SELECT id, type, title, body, related_entity_type, related_entity_id, is_read, created_at
             FROM notifications WHERE id = ? AND user_id = ?`,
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
            createdAt: notif.created_at,
            sender: null,
            property: null,
            chatId: null,
            inquiryId: null,
        };

        // 2. Enrich based on type
        if (notif.type === 'buyer_message' && notif.related_entity_type === 'chat') {
            // Chat-based notification → get sender, property, and chatId
            const chatId = notif.related_entity_id;
            result.chatId = chatId;

            // Get chat details + property + last message sender
            const [chatRows] = await pool.query(
                `SELECT c.user1_id, c.user2_id, c.property_id, c.inquiry_id,
                        p.id as prop_id, p.title as prop_title, p.price as prop_price,
                        p.currency_code as prop_currency_code, p.rental_period as prop_rental_period,
                        p.emirate as prop_emirate, p.community as prop_community, p.building_name as prop_building_name,
                        p.city as prop_city, p.address as prop_address,
                        (SELECT image_url FROM property_images pi WHERE pi.property_id = p.id ORDER BY pi.is_primary DESC, pi.sort_order ASC LIMIT 1) as prop_image
                 FROM chats c
                 LEFT JOIN properties p ON p.id = c.property_id
                 WHERE c.id = ?`,
                [chatId]
            );
            if (chatRows && chatRows.length > 0) {
                const chat = chatRows[0];
                result.inquiryId = chat.inquiry_id;
                // The sender is the other participant (not this user)
                const senderId = chat.user1_id === userId ? chat.user2_id : chat.user1_id;
                const [senderRows] = await pool.query(
                    `SELECT u.id, u.name, u.email, u.phone, u.role, u.profile_image
                     FROM users u WHERE u.id = ?`,
                    [senderId]
                );
                if (senderRows && senderRows.length > 0) {
                    const s = senderRows[0];
                    result.sender = {
                        id: s.id,
                        name: s.name,
                        email: s.email || '',
                        phone: s.phone || '',
                        role: s.role || 'Agent',
                        avatar: s.profile_image || null,
                    };
                }
                if (chat.prop_id) {
                    result.property = {
                        id: chat.prop_id,
                        title: chat.prop_title,
                        price: toNumericPrice(chat.prop_price),
                        currency_code: chat.prop_currency_code || "AED",
                        rental_period: chat.prop_rental_period || null,
                        emirate: chat.prop_emirate || null,
                        emirate_label: chat.prop_emirate ? EMIRATE_LABELS[chat.prop_emirate] || chat.prop_emirate : null,
                        community: chat.prop_community || null,
                        building_name: chat.prop_building_name || null,
                        city: chat.prop_city,
                        address: chat.prop_address,
                        image: chat.prop_image || null,
                    };
                }
            }
        } else if (notif.type === 'deal_closed' && notif.related_entity_type === 'inquiry') {
            // Inquiry-based notification → get builder/agent who closed + property
            const inquiryId = notif.related_entity_id;
            result.inquiryId = inquiryId;

            const [inqRows] = await pool.query(
                `SELECT i.builder_id, i.property_id, i.status,
                        p.id as prop_id, p.title as prop_title, p.price as prop_price,
                        p.currency_code as prop_currency_code, p.rental_period as prop_rental_period,
                        p.emirate as prop_emirate, p.community as prop_community, p.building_name as prop_building_name,
                        p.city as prop_city, p.address as prop_address,
                        (SELECT image_url FROM property_images pi WHERE pi.property_id = p.id ORDER BY pi.is_primary DESC, pi.sort_order ASC LIMIT 1) as prop_image
                 FROM inquiries i
                 LEFT JOIN properties p ON p.id = i.property_id
                 WHERE i.id = ?`,
                [inquiryId]
            );
            if (inqRows && inqRows.length > 0) {
                const inq = inqRows[0];
                // Sender is the builder/agent who closed the deal
                const [senderRows] = await pool.query(
                    `SELECT u.id, u.name, u.email, u.phone, u.role, u.profile_image
                     FROM users u WHERE u.id = ?`,
                    [inq.builder_id]
                );
                if (senderRows && senderRows.length > 0) {
                    const s = senderRows[0];
                    result.sender = {
                        id: s.id,
                        name: s.name,
                        email: s.email || '',
                        phone: s.phone || '',
                        role: s.role || 'Builder',
                        avatar: s.profile_image || null,
                    };
                }
                if (inq.prop_id) {
                    result.property = {
                        id: inq.prop_id,
                        title: inq.prop_title,
                        price: toNumericPrice(inq.prop_price),
                        currency_code: inq.prop_currency_code || "AED",
                        rental_period: inq.prop_rental_period || null,
                        emirate: inq.prop_emirate || null,
                        emirate_label: inq.prop_emirate ? EMIRATE_LABELS[inq.prop_emirate] || inq.prop_emirate : null,
                        community: inq.prop_community || null,
                        building_name: inq.prop_building_name || null,
                        city: inq.prop_city,
                        address: inq.prop_address,
                        image: inq.prop_image || null,
                    };
                }

                // Also get chatId for navigation
                const [chatRows] = await pool.query(
                    'SELECT id FROM chats WHERE inquiry_id = ? LIMIT 1',
                    [inquiryId]
                );
                if (chatRows && chatRows.length > 0) {
                    result.chatId = chatRows[0].id;
                }
            }
        } else if (notif.type === 'user_inquiry' && notif.related_entity_type === 'inquiry') {
            const inquiryId = notif.related_entity_id;
            result.inquiryId = inquiryId;

            const [inqRows] = await pool.query(
                `SELECT i.user_id, i.property_id, i.status, i.initial_message,
                        p.id as prop_id, p.title as prop_title, p.price as prop_price,
                        p.currency_code as prop_currency_code, p.rental_period as prop_rental_period,
                        p.emirate as prop_emirate, p.community as prop_community, p.building_name as prop_building_name,
                        p.city as prop_city, p.address as prop_address, p.state as prop_state,
                        p.listing_type as prop_listing_type, p.bedrooms as prop_bedrooms,
                        p.bathrooms as prop_bathrooms, p.area_sqft as prop_area_sqft,
                        p.built_up_area_sqft as prop_built_up_area_sqft, p.plot_area_sqft as prop_plot_area_sqft,
                        p.description as prop_description, p.status as prop_status,
                        (SELECT image_url FROM property_images pi WHERE pi.property_id = p.id ORDER BY pi.is_primary DESC, pi.sort_order ASC LIMIT 1) as prop_image,
                        u.id as buyer_id, u.name as buyer_name, u.email as buyer_email, u.phone as buyer_phone, u.profile_image as buyer_avatar,
                        (SELECT id FROM chats c WHERE c.inquiry_id = i.id LIMIT 1) as chat_id
                 FROM inquiries i
                 LEFT JOIN properties p ON p.id = i.property_id
                 LEFT JOIN users u ON u.id = i.user_id
                 WHERE i.id = ?
                 LIMIT 1`,
                [inquiryId]
            );

            if (inqRows && inqRows.length > 0) {
                const inq = inqRows[0];
                result.status = inq.status || 'pending';
                result.initialMessage = inq.initial_message || notif.body;
                result.chatId = inq.chat_id || null;
                result.offerAmount = toNumericPrice(inq.prop_price);
                result.currency_code = inq.prop_currency_code || "AED";

                if (inq.buyer_id) {
                    result.sender = {
                        id: inq.buyer_id,
                        name: inq.buyer_name || 'Buyer',
                        email: inq.buyer_email || '',
                        phone: inq.buyer_phone || '',
                        role: 'Buyer',
                        avatar: inq.buyer_avatar || null,
                    };
                }
                if (inq.prop_id) {
                    result.property = {
                        id: inq.prop_id,
                        title: inq.prop_title,
                        price: toNumericPrice(inq.prop_price),
                        currency_code: inq.prop_currency_code || "AED",
                        rental_period: inq.prop_rental_period || null,
                        emirate: inq.prop_emirate || null,
                        emirate_label: inq.prop_emirate ? EMIRATE_LABELS[inq.prop_emirate] || inq.prop_emirate : null,
                        community: inq.prop_community || null,
                        building_name: inq.prop_building_name || null,
                        city: inq.prop_city,
                        address: inq.prop_address,
                        state: inq.prop_state,
                        bedrooms: inq.prop_bedrooms,
                        bathrooms: inq.prop_bathrooms,
                        area_sqft: inq.prop_area_sqft,
                        built_up_area_sqft: inq.prop_built_up_area_sqft ?? null,
                        plot_area_sqft: inq.prop_plot_area_sqft ?? null,
                        description: inq.prop_description,
                        status: inq.prop_status,
                        type: inq.prop_listing_type,
                        image: inq.prop_image || null,
                    };
                }
            }
        }

        res.json({ success: true, detail: result });
    } catch (err) {
        console.error("getNotificationDetail error:", err);
        res.status(500).json({ success: false, message: err.message });
    }
};
