const pool = require('../config/db');
const { toNumericPrice, formatNotificationAmount, EMIRATE_LABELS } = require('../utils/uaePropertyUtils');
const { markUserInterestProfileStale } = require('../services/behaviourAnalysisService');
const { triggerSimilarityRefreshAfterWrite } = require('../services/propertySimilarityService');
const {
    invalidateUserRecommendationCache,
    invalidateInventoryRecommendationCache,
} = require('../utils/recommendationCache');
const {
    insertPropertyDealWithinTransaction,
} = require('../services/builderAgentPerformanceService');

// Create Inquiry
exports.createInquiry = async (req, res) => {
    try {
        const userId = req.user.id;
        const { property_id, initial_message } = req.body;

        // Validate inputs
        if (!property_id) {
            return res.status(400).json({ success: false, message: 'Property ID is required' });
        }

        if (req.body.offer_amount !== undefined && req.body.offer_amount !== null && req.body.offer_amount !== '') {
            const parsedOffer = toNumericPrice(req.body.offer_amount);
            if (parsedOffer === null || parsedOffer <= 0) {
                return res.status(400).json({
                    success: false,
                    message: 'offer_amount must be a positive number without currency symbols or text',
                });
            }
        }

        // Get property and check if it was uploaded by an agent on behalf of a builder
        const [propertyData] = await pool.query(
            `SELECT p.id, p.title, p.price, p.currency_code, p.listing_type, p.rental_period,
                    p.emirate, p.community, p.building_name,
                    p.uploaded_by as builder_owned_id, pr.agent_id 
             FROM properties p 
             LEFT JOIN property_requests pr ON p.id = pr.property_id 
             WHERE p.id = ?
             ORDER BY FIELD(pr.status, 'approved', 'pending', 'rejected'), pr.id DESC
             LIMIT 1`,
            [property_id]
        );

        if (!propertyData || propertyData.length === 0) {
            return res.status(404).json({ success: false, message: 'Property not found' });
        }

        const prop = propertyData[0];
        const propertyName = prop.title;
        // If agent_id exists in property_requests, the inquiry goes to the Agent.
        // Otherwise, it goes to the Builder (uploaded_by).
        const recipientId = prop.agent_id || prop.builder_owned_id;

        // Check if user already has a pending inquiry for this property
        const [existingInquiry] = await pool.query(
            'SELECT id FROM inquiries WHERE property_id = ? AND user_id = ? AND status IN ("pending", "accepted")',
            [property_id, userId]
        );

        // if (existingInquiry && existingInquiry.length > 0) {
        //     return res.status(400).json({
        //         success: false,
        //         message: 'You already have an active inquiry for this property'
        //     });
        // }

        if (existingInquiry && existingInquiry.length > 0) {

            // Get existing chat
            const [existingChat] = await pool.query(
                'SELECT id FROM chats WHERE inquiry_id = ? LIMIT 1',
                [existingInquiry[0].id]
            );

            return res.json({
                success: true,
                message: 'Inquiry already exists',
                inquiry_id: existingInquiry[0].id,
                chat_id: existingChat[0]?.id
            });
        }




        // Create inquiry
        const [result] = await pool.query(
            'INSERT INTO inquiries (property_id, user_id, builder_id, initial_message, status) VALUES (?, ?, ?, ?, "pending")',
            [property_id, userId, recipientId, initial_message || 'I am interested in this property']
        );

        await markUserInterestProfileStale(userId);
        invalidateUserRecommendationCache(userId);

        const inquiryId = result.insertId;

        // Create chat room for this inquiry
        const [chatResult] = await pool.query(
            'INSERT INTO chats (user1_id, user2_id, inquiry_id, property_id, created_at) VALUES (?, ?, ?, ?, NOW())',
            [userId, recipientId, inquiryId, property_id]
        );

        const chatId = chatResult.insertId;

        // Send initial message to chat
        if (initial_message) {
            await pool.query(
                'INSERT INTO messages (chat_id, sender_id, message, sent_at) VALUES (?, ?, ?, NOW())',
                [chatId, userId, initial_message]
            );
        }

        // Notify the recipient (builder or agent) about the new user inquiry / offer
        try {
            if (recipientId && String(recipientId) !== String(userId)) {
                const [existingNotif] = await pool.query(
                    `SELECT id FROM notifications
                     WHERE user_id = ? AND related_entity_type = 'inquiry' AND related_entity_id = ?
                     LIMIT 1`,
                    [recipientId, inquiryId]
                );

                if (!existingNotif || existingNotif.length === 0) {
                    const [buyerRows] = await pool.query(
                        'SELECT name FROM users WHERE id = ?',
                        [userId]
                    );
                    const buyerName = buyerRows?.[0]?.name || 'A buyer';
                    const rawOfferAmount = req.body.offer_amount ?? prop.price;
                    const numericOffer = toNumericPrice(rawOfferAmount);
                    const formattedOffer = formatNotificationAmount(
                        numericOffer,
                        prop.currency_code,
                        prop.listing_type,
                        prop.rental_period
                    );

                    await pool.query(
                        `INSERT INTO notifications (user_id, type, title, body, related_entity_type, related_entity_id)
                         VALUES (?, 'user_inquiry', ?, ?, 'inquiry', ?)`,
                        [
                            recipientId,
                            `New offer from ${buyerName}`,
                            formattedOffer
                                ? `${buyerName} submitted an offer of ${formattedOffer} on "${propertyName}".`
                                : `${buyerName} submitted an offer on "${propertyName}".`,
                            inquiryId,
                        ]
                    );
                }
            }
        } catch (notifErr) {
            console.error('Create inquiry notification error (non-fatal):', notifErr.message);
        }

        res.json({
            success: true,
            message: 'Inquiry created successfully',
            inquiry_id: inquiryId,
            chat_id: chatId,
            offer_amount: toNumericPrice(req.body.offer_amount ?? prop.price),
            currency_code: prop.currency_code || 'AED',
            rental_period: prop.rental_period || null
        });

    } catch (error) {
        console.error('Create inquiry error:', error);
        res.status(500).json({ success: false, message: error.message });
    }
};

// Get Builder Inquiries
exports.getBuilderInquiries = async (req, res) => {
    try {
        const builderId = req.user.id;
        const { status } = req.query;

        let query = `
      SELECT 
        i.id,
        i.property_id,
        i.status,
        i.initial_message,
        i.created_at,
        i.updated_at,
        p.title as property_title,
        p.city as property_city,
        p.emirate as property_emirate,
        p.community as property_community,
        p.building_name as property_building_name,
        p.price as property_price,
        p.currency_code as currency_code,
        p.listing_type as listing_type,
        p.rental_period as rental_period,
        JSON_ARRAYAGG(pi.image_url) as property_images,
        u.id as user_id,
        u.name as user_name,
        u.email as user_email,
        u.phone as user_phone,
        MAX(c.id) as chat_id
      FROM inquiries i
      JOIN properties p ON i.property_id = p.id
      LEFT JOIN property_images pi ON p.id = pi.property_id
      JOIN users u ON i.user_id = u.id
      LEFT JOIN chats c ON i.id = c.inquiry_id
      WHERE i.builder_id = ?
    `;

        const params = [builderId];

        if (status) {
            query += ' AND i.status = ?';
            params.push(status);
        }

        query += ' GROUP BY i.id ORDER BY i.created_at DESC';

        const [inquiries] = await pool.query(query, params);

        // Parse JSON aggregated images
        //         const formattedInquiries = inquiries.map(inquiry => ({
        //             ...inquiry,
        //             property_images: inquiry.property_images ? JSON.parse(inquiry.property_images).filter(img => img !== null) : []
        //         }));

        //         res.json({
        //             success: true,
        //             inquiries: formattedInquiries
        //         });

        //     } catch (error) {
        //         console.error('Get builder inquiries error:', error);
        //         res.status(500).json({ success: false, message: error.message });
        //     }
        // };

        const formattedInquiries = inquiries.map(inquiry => {
            let images = [];

            try {
                if (inquiry.property_images) {
                    const parsed = typeof inquiry.property_images === 'string'
                        ? JSON.parse(inquiry.property_images)
                        : inquiry.property_images;

                    if (Array.isArray(parsed)) {
                        images = parsed.filter(img => img !== null);
                    }
                }
            } catch (err) {
                console.log("⚠️ Image parse error for inquiry:", inquiry.id);
                images = [];
            }

            return {
                ...inquiry,
                property_price: toNumericPrice(inquiry.property_price),
                currency_code: inquiry.currency_code || 'AED',
                property_emirate_label: inquiry.property_emirate
                    ? EMIRATE_LABELS[inquiry.property_emirate] || inquiry.property_emirate
                    : null,
                property_images: images
            };
        });

        res.json({
            success: true,
            inquiries: formattedInquiries
        });

    } catch (error) {
        console.error('Get builder inquiries error:', error);
        res.status(500).json({ success: false, message: error.message });
    }
};

// Get User Inquiries
exports.getUserInquiries = async (req, res) => {
    try {
        const userId = req.user.id;

        const query = `
      SELECT 
        i.id,
        i.property_id,
        i.status,
        i.initial_message,
        i.rejection_reason,
        i.created_at,
        i.updated_at,
        p.title as property_title,
        p.city as property_city,
        p.emirate as property_emirate,
        p.community as property_community,
        p.building_name as property_building_name,
        p.price as property_price,
        p.currency_code as currency_code,
        p.listing_type as listing_type,
        p.rental_period as rental_period,
        JSON_ARRAYAGG(pi.image_url) as property_images,
        b.id as builder_id,
        b.name as builder_name,
        b.email as builder_email,
        c.id as chat_id
      FROM inquiries i
      JOIN properties p ON i.property_id = p.id
      LEFT JOIN property_images pi ON p.id = pi.property_id
      JOIN users b ON i.builder_id = b.id
      LEFT JOIN chats c ON i.id = c.inquiry_id
      WHERE i.user_id = ?
      GROUP BY i.id
      ORDER BY i.created_at DESC
    `;

        const [inquiries] = await pool.query(query, [userId]);

        // Parse JSON aggregated images
        const formattedInquiries = inquiries.map(inquiry => ({
            ...inquiry,
            property_price: toNumericPrice(inquiry.property_price),
            currency_code: inquiry.currency_code || 'AED',
            property_emirate_label: inquiry.property_emirate
                ? EMIRATE_LABELS[inquiry.property_emirate] || inquiry.property_emirate
                : null,
            property_images: inquiry.property_images ? JSON.parse(inquiry.property_images).filter(img => img !== null) : []
        }));

        res.json({
            success: true,
            inquiries: formattedInquiries
        });

    } catch (error) {
        console.error('Get user inquiries error:', error);
        res.status(500).json({ success: false, message: error.message });
    }
};

// Accept Inquiry
exports.acceptInquiry = async (req, res) => {
    try {
        const builderId = req.user.id;
        const inquiryId = req.params.id;

        // Verify builder owns this inquiry
        const [inquiry] = await pool.query(
            'SELECT * FROM inquiries WHERE id = ? AND builder_id = ?',
            [inquiryId, builderId]
        );

        if (!inquiry || inquiry.length === 0) {
            return res.status(404).json({ success: false, message: 'Inquiry not found' });
        }

        if (inquiry[0].status !== 'pending') {
            return res.status(400).json({ success: false, message: 'Inquiry is not pending' });
        }

        // Update inquiry status atomically (prevents concurrent double-accept/reject races)
        const [updateResult] = await pool.query(
            'UPDATE inquiries SET status = "accepted", updated_at = NOW() WHERE id = ? AND builder_id = ? AND status = "pending"',
            [inquiryId, builderId]
        );
        if (updateResult.affectedRows === 0) {
            return res.status(400).json({ success: false, message: 'Inquiry is not pending' });
        }

        // Mark corresponding unread inquiry notification as read
        try {
            await pool.query(
                `UPDATE notifications
                 SET is_read = TRUE, read_at = CURRENT_TIMESTAMP
                 WHERE user_id = ? AND related_entity_type = 'inquiry' AND related_entity_id = ? AND is_read = FALSE`,
                [builderId, inquiryId]
            );
        } catch (notifErr) {
            console.error('Accept inquiry markRead error (non-fatal):', notifErr.message);
        }

        // Get chat_id associated with this inquiry
        const [chat] = await pool.query(
            'SELECT id FROM chats WHERE inquiry_id = ?',
            [inquiryId]
        );

        // Get user info to send notification
        const [user] = await pool.query('SELECT name, email FROM users WHERE id = ?', [inquiry[0].user_id]);

        res.json({
            success: true,
            message: 'Inquiry accepted successfully',
            user_name: user[0]?.name,
            chat_id: chat[0]?.id
        });

    } catch (error) {
        console.error('Accept inquiry error:', error);
        res.status(500).json({ success: false, message: error.message });
    }
};

// Reject Inquiry
exports.rejectInquiry = async (req, res) => {
    try {
        const builderId = req.user.id;
        const inquiryId = req.params.id;
        const { rejection_reason } = req.body;

        // Verify builder owns this inquiry
        const [inquiry] = await pool.query(
            'SELECT * FROM inquiries WHERE id = ? AND builder_id = ?',
            [inquiryId, builderId]
        );

        if (!inquiry || inquiry.length === 0) {
            return res.status(404).json({ success: false, message: 'Inquiry not found' });
        }

        if (inquiry[0].status !== 'pending') {
            return res.status(400).json({ success: false, message: 'Inquiry is not pending' });
        }

        // Update inquiry status atomically (prevents concurrent double-accept/reject races)
        const [updateResult] = await pool.query(
            'UPDATE inquiries SET status = "rejected", rejection_reason = ?, updated_at = NOW() WHERE id = ? AND builder_id = ? AND status = "pending"',
            [rejection_reason ?? null, inquiryId, builderId]
        );
        if (updateResult.affectedRows === 0) {
            return res.status(400).json({ success: false, message: 'Inquiry is not pending' });
        }

        // Mark corresponding unread inquiry notification as read
        try {
            await pool.query(
                `UPDATE notifications
                 SET is_read = TRUE, read_at = CURRENT_TIMESTAMP
                 WHERE user_id = ? AND related_entity_type = 'inquiry' AND related_entity_id = ? AND is_read = FALSE`,
                [builderId, inquiryId]
            );
        } catch (notifErr) {
            console.error('Reject inquiry markRead error (non-fatal):', notifErr.message);
        }

        res.json({
            success: true,
            message: 'Inquiry rejected'
        });

    } catch (error) {
        console.error('Reject inquiry error:', error);
        res.status(500).json({ success: false, message: error.message });
    }
};

// Close Deal (transactional with explicit deal attribution)
exports.closeDeal = async (req, res) => {
    const actorUserId = req.user.id;
    const actorRole = req.user.role;
    const inquiryId = Number(req.params.id);

    if (!Number.isInteger(inquiryId) || inquiryId <= 0) {
        return res.status(400).json({ success: false, message: 'Invalid inquiry ID' });
    }

    const body = req.body || {};
    const rawRole = body.attributedToRole ?? body.attributed_to_role;
    const normalizedRole =
        rawRole === undefined || rawRole === null ? '' : String(rawRole).trim().toLowerCase();

    // Never silently default to builder or agent attribution (protects against legacy callers)
    if (!normalizedRole) {
        return res.status(400).json({
            success: false,
            code: 'ATTRIBUTION_REQUIRED',
            message:
                "Explicit deal attribution is required. Specify attributedToRole ('builder' or 'agent') and attributedAgentId when attributing to an agent.",
        });
    }

    const connection = await pool.getConnection();
    let propTitle = 'a property';
    let buyerId = null;
    let propertyId = null;
    let newStatus = null;
    let deal = null;
    let chatFound = 0;
    let messageSent = false;

    try {
        await connection.beginTransaction();

        // Lock inquiry row and verify actor owns this inquiry
        const [inquiryRows] = await connection.query(
            'SELECT * FROM inquiries WHERE id = ? AND builder_id = ? FOR UPDATE',
            [inquiryId, actorUserId]
        );

        if (!inquiryRows || inquiryRows.length === 0) {
            await connection.rollback();
            return res.status(404).json({ success: false, message: 'Inquiry not found' });
        }

        const inquiry = inquiryRows[0];
        if (inquiry.status === 'deal_closed') {
            await connection.rollback();
            return res.status(409).json({
                success: false,
                code: 'DEAL_ALREADY_CLOSED',
                message: 'Deal has already been closed for this inquiry',
            });
        }
        if (inquiry.status !== 'accepted') {
            await connection.rollback();
            return res.status(400).json({ success: false, message: 'Can only close accepted inquiries' });
        }

        propertyId = inquiry.property_id;
        buyerId = inquiry.user_id;

        // Lock property row
        const [propRows] = await connection.query(
            'SELECT id, title, price, currency_code, listing_type, status, uploaded_by FROM properties WHERE id = ? FOR UPDATE',
            [propertyId]
        );
        if (!propRows || propRows.length === 0) {
            await connection.rollback();
            return res.status(404).json({ success: false, message: 'Property not found' });
        }

        const prop = propRows[0];
        propTitle = prop.title || 'a property';

        if (actorRole === 'builder' && Number(prop.uploaded_by) !== Number(actorUserId)) {
            await connection.rollback();
            return res.status(403).json({
                success: false,
                message: 'Not authorized to close deal for this property',
            });
        }

        newStatus = prop.listing_type === 'rent' ? 'rented' : 'sold';

        // Insert property_deals record atomically inside the SAME transaction
        // Never trust client-supplied builderId/builder_id; always use prop.uploaded_by
        deal = await insertPropertyDealWithinTransaction(connection, {
            owningBuilderId: prop.uploaded_by,
            actorUserId,
            actorRole,
            prop,
            payload: {
                dealType: newStatus,
                attributedToRole: body.attributedToRole ?? body.attributed_to_role,
                attributedAgentId: body.attributedAgentId ?? body.attributed_agent_id,
                assignmentId: body.assignmentId ?? body.assignment_id,
                dealPrice: body.dealPrice ?? body.deal_price,
                currencyCode: body.currencyCode ?? body.currency_code,
                closedAt: body.closedAt ?? body.closed_at,
                notes: body.notes,
                inquiryId,
            },
            requirePropertyAssignment: true,
            defaultDealPriceToProperty: true,
        });

        // Update inquiry status to deal_closed
        await connection.query(
            'UPDATE inquiries SET status = "deal_closed", updated_at = NOW() WHERE id = ?',
            [inquiryId]
        );

        // Update property status
        await connection.query(
            'UPDATE properties SET status = ?, updated_at = NOW() WHERE id = ?',
            [newStatus, propertyId]
        );
        deal.propertyStatus = newStatus;

        // Find the chat_id for this inquiry and post automated message inside the same transaction
        const [chatRows] = await connection.query(
            'SELECT id FROM chats WHERE inquiry_id = ?',
            [inquiryId]
        );
        chatFound = chatRows.length;

        if (chatRows && chatRows.length > 0) {
            const chatId = chatRows[0].id;
            const automatedMessage =
                'Congratulations! The deal has been closed. We appreciate your interest and look forward to completing the process with you. Thank you!';

            await connection.query(
                'INSERT INTO messages (chat_id, sender_id, message, sent_at) VALUES (?, ?, ?, NOW())',
                [chatId, actorUserId, automatedMessage]
            );
            messageSent = true;
        }

        await connection.commit();
    } catch (error) {
        try {
            await connection.rollback();
        } catch (_) {
            // Ignore rollback error
        }
        if (error && error.status) {
            return res.status(error.status).json({
                success: false,
                ...(error.code ? { code: error.code } : {}),
                message: error.message,
            });
        }
        if (error && error.code === 'ER_DUP_ENTRY') {
            return res.status(409).json({
                success: false,
                code: 'DEAL_ALREADY_EXISTS',
                message: 'A deal has already been recorded for this inquiry',
            });
        }
        console.error('Close deal error:', error);
        return res.status(500).json({ success: false, message: error.message });
    } finally {
        connection.release();
    }

    // Post-commit side effects (non-fatal)
    try {
        invalidateInventoryRecommendationCache();
        await triggerSimilarityRefreshAfterWrite(propertyId);
    } catch (cacheErr) {
        console.error('Close deal cache/similarity refresh error (non-fatal):', cacheErr.message);
    }

    try {
        await pool.query(
            `INSERT INTO notifications (user_id, type, title, body, related_entity_type, related_entity_id)
             VALUES (?, 'deal_closed', ?, ?, 'inquiry', ?)`,
            [
                buyerId,
                `Deal closed for ${propTitle}`,
                `Your deal for ${propTitle} has been successfully closed.`,
                inquiryId,
            ]
        );
    } catch (notifErr) {
        console.error('Deal closed notification error (non-fatal):', notifErr.message);
    }

    return res.json({
        success: true,
        message: `Deal closed successfully! Property marked as ${newStatus}.`,
        status: newStatus,
        deal,
        messageSent,
        debug: { chatFound, inquiryId },
    });
};
