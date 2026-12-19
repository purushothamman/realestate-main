const pool = require('../config/db');
const { toNumericPrice, formatNotificationAmount, EMIRATE_LABELS } = require('../utils/uaePropertyUtils');
const { markUserInterestProfileStale } = require('../services/behaviourAnalysisService');
const { triggerSimilarityRefreshAfterWrite } = require('../services/propertySimilarityService');
const { invalidateUserRecommendationCache } = require('../utils/recommendationCache');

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

        // Update inquiry status
        await pool.query(
            'UPDATE inquiries SET status = "accepted", updated_at = NOW() WHERE id = ?',
            [inquiryId]
        );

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

        // Update inquiry status
        await pool.query(
            'UPDATE inquiries SET status = "rejected", rejection_reason = ?, updated_at = NOW() WHERE id = ?',
            [rejection_reason, inquiryId]
        );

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

// Close Deal
exports.closeDeal = async (req, res) => {
    try {
        const builderId = req.user.id;
        const inquiryId = req.params.id;

        // Verify builder owns this inquiry and it's accepted
        const [inquiry] = await pool.query(
            'SELECT * FROM inquiries WHERE id = ? AND builder_id = ?',
            [inquiryId, builderId]
        );

        if (!inquiry || inquiry.length === 0) {
            return res.status(404).json({ success: false, message: 'Inquiry not found' });
        }

        if (inquiry[0].status !== 'accepted') {
            return res.status(400).json({ success: false, message: 'Can only close accepted inquiries' });
        }

        // Update inquiry status to deal_closed
        await pool.query(
            'UPDATE inquiries SET status = "deal_closed", updated_at = NOW() WHERE id = ?',
            [inquiryId]
        );

        // Get property listing type to determine status (sold vs rented)
        const [propertyTypeInfo] = await pool.query(
            'SELECT listing_type FROM properties WHERE id = ?',
            [inquiry[0].property_id]
        );
        const newStatus = propertyTypeInfo[0]?.listing_type === 'rent' ? 'rented' : 'sold';

        // Update property status
        await pool.query(
            'UPDATE properties SET status = ?, updated_at = NOW() WHERE id = ?',
            [newStatus, inquiry[0].property_id]
        );

        await triggerSimilarityRefreshAfterWrite(inquiry[0].property_id);

        // Find the chat_id for this inquiry
        const [chatRows] = await pool.query(
            'SELECT id FROM chats WHERE inquiry_id = ?',
            [inquiryId]
        );

        let messageSent = false;
        if (chatRows && chatRows.length > 0) {
            const chatId = chatRows[0].id;
            const automatedMessage = "Congratulations! The deal has been closed. We appreciate your interest and look forward to completing the process with you. Thank you!";

            // Insert automated message from the person who closed the deal (Builder/Agent)
            await pool.query(
                'INSERT INTO messages (chat_id, sender_id, message, sent_at) VALUES (?, ?, ?, NOW())',
                [chatId, builderId, automatedMessage]
            );
            messageSent = true;
        }

        // --- Notify the buyer about the deal closure ---
        try {
            const [propInfo] = await pool.query(
                'SELECT title FROM properties WHERE id = ?',
                [inquiry[0].property_id]
            );
            const propTitle = propInfo?.[0]?.title || 'a property';
            const buyerId = inquiry[0].user_id;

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
            console.error("Deal closed notification error (non-fatal):", notifErr);
        }

        res.json({
            success: true,
            message: 'Deal closed successfully! Property marked as sold.',
            messageSent,
            debug: { chatFound: chatRows.length, inquiryId }
        });

    } catch (error) {
        console.error('Close deal error:', error);
        res.status(500).json({ success: false, message: error.message });
    }
};
