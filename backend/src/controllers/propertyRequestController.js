const pool = require("../config/db");
const { toNumericPrice, EMIRATE_LABELS } = require("../utils/uaePropertyUtils");
const { triggerSimilarityRefreshAfterWrite } = require("../services/propertySimilarityService");

// List requests for a builder (default: pending)
exports.listBuilderRequests = async (req, res) => {
  try {
    const builderId = req.user.id;
    const { status = "pending" } = req.query;

    const allowed = ["pending", "approved", "rejected"];
    if (status && !allowed.includes(status)) {
      return res.status(400).json({
        success: false,
        message: `Invalid status. Must be one of: ${allowed.join(", ")}`
      });
    }

    const [rows] = await pool.query(
      `
      SELECT
        pr.id,
        pr.status,
        pr.created_at,
        pr.responded_at,

        p.id as property_id,
        p.title as property_title,
        p.address as property_address,
        p.emirate as property_emirate,
        p.community as property_community,
        p.building_name as property_building_name,
        p.city as property_city,
        p.state as property_state,
        p.price as property_price,
        p.currency_code as currency_code,
        p.listing_type as listing_type,
        p.rental_period as rental_period,
        p.built_up_area_sqft as built_up_area_sqft,
        p.plot_area_sqft as plot_area_sqft,
        p.is_studio as is_studio,
        p.bedrooms as bedrooms,
        p.completion_status as completion_status,
        p.ownership_type as ownership_type,
        p.description as property_description,
        p.status as property_status,
        (
          SELECT image_url
          FROM property_images pi
          WHERE pi.property_id = p.id
          ORDER BY pi.is_primary DESC, pi.sort_order ASC
          LIMIT 1
        ) as property_image,

        a.id as agent_id,
        a.name as agent_name,
        a.email as agent_email,
        a.phone as agent_phone,
        a.profile_image as agent_avatar
      FROM property_requests pr
      JOIN properties p ON pr.property_id = p.id
      JOIN users a ON pr.agent_id = a.id
      WHERE pr.builder_id = ?
        AND pr.status = ?
      ORDER BY pr.created_at DESC
      `,
      [builderId, status]
    );

    const formattedRequests = (rows || []).map((r) => ({
      ...r,
      property_price: toNumericPrice(r.property_price),
      currency_code: r.currency_code || "AED",
      emirate: r.property_emirate || null,
      emirate_label: r.property_emirate
        ? EMIRATE_LABELS[r.property_emirate] || r.property_emirate
        : null,
      community: r.property_community || null,
      building_name: r.property_building_name || null,
      is_studio: r.is_studio === null || r.is_studio === undefined ? null : Boolean(r.is_studio),
    }));

    res.json({
      success: true,
      requests: formattedRequests
    });
  } catch (error) {
    console.error("List builder requests error:", error);
    res.status(500).json({ success: false, message: error.message });
  }
};

// Get request detail (builder view)
exports.getBuilderRequestById = async (req, res) => {
  try {
    const builderId = req.user.id;
    const requestId = parseInt(req.params.id, 10);

    const [rows] = await pool.query(
      `
      SELECT
        pr.id,
        pr.status,
        pr.rejection_reason,
        pr.created_at,
        pr.updated_at,
        pr.responded_at,

        a.id as agent_id,
        a.name as agent_name,
        a.email as agent_email,
        a.phone as agent_phone,
        a.profile_image as agent_profile_image,

        p.id as property_id,
        p.title as title,
        p.description as description,
        p.price as price,
        p.currency_code as currency_code,
        p.listing_type as listing_type,
        p.rental_period as rental_period,
        p.security_deposit_aed as security_deposit_aed,
        p.number_of_cheques as number_of_cheques,
        p.agency_fee_aed as agency_fee_aed,
        p.property_type_id as property_type_id,
        pt.name as property_type_name,
        p.address as address,
        p.emirate as emirate,
        p.community as community,
        p.building_name as building_name,
        p.makani_number as makani_number,
        p.city as city,
        p.state as state,
        p.pincode as pincode,
        p.area_sqft as area_sqft,
        p.built_up_area_sqft as built_up_area_sqft,
        p.plot_area_sqft as plot_area_sqft,
        p.bedrooms as bedrooms,
        p.is_studio as is_studio,
        p.maids_room as maids_room,
        p.bathrooms as bathrooms,
        p.completion_status as completion_status,
        p.handover_date as handover_date,
        p.payment_plan as payment_plan,
        p.ownership_type as ownership_type,
        p.rera_permit_number as rera_permit_number,
        p.service_charge_aed_per_sqft_year as service_charge_aed_per_sqft_year,
        p.commercial_subtype as commercial_subtype,
        p.status as property_status,
        p.is_verified as is_verified,
        p.created_at as property_created_at,
        p.updated_at as property_updated_at,
        JSON_ARRAYAGG(pi.image_url) as images
      FROM property_requests pr
      JOIN users a ON pr.agent_id = a.id
      JOIN properties p ON pr.property_id = p.id
      LEFT JOIN property_types pt ON p.property_type_id = pt.id
      LEFT JOIN property_images pi ON p.id = pi.property_id
      WHERE pr.id = ? AND pr.builder_id = ?
      GROUP BY
        pr.id,
        pr.status,
        pr.rejection_reason,
        pr.created_at,
        pr.updated_at,
        pr.responded_at,
        a.id,
        a.name,
        a.email,
        a.phone,
        a.profile_image,
        p.id,
        p.title,
        p.description,
        p.price,
        p.currency_code,
        p.listing_type,
        p.rental_period,
        p.security_deposit_aed,
        p.number_of_cheques,
        p.agency_fee_aed,
        p.property_type_id,
        pt.name,
        p.address,
        p.emirate,
        p.community,
        p.building_name,
        p.makani_number,
        p.city,
        p.state,
        p.pincode,
        p.area_sqft,
        p.built_up_area_sqft,
        p.plot_area_sqft,
        p.bedrooms,
        p.is_studio,
        p.maids_room,
        p.bathrooms,
        p.completion_status,
        p.handover_date,
        p.payment_plan,
        p.ownership_type,
        p.rera_permit_number,
        p.service_charge_aed_per_sqft_year,
        p.commercial_subtype,
        p.status,
        p.is_verified,
        p.created_at,
        p.updated_at
      `,
      [requestId, builderId]
    );

    if (!rows || rows.length === 0) {
      return res.status(404).json({ success: false, message: "Request not found" });
    }

    const row = rows[0];
    const [viewRows] = await pool.query(
      `SELECT pvo.id, pvo.slug, pvo.label
       FROM property_view_mappings pvm
       JOIN property_view_options pvo ON pvo.id = pvm.view_option_id AND pvo.is_active = 1
       WHERE pvm.property_id = ?
       ORDER BY pvo.id ASC`,
      [row.property_id]
    );

    // Safely parse images aggregate – MySQL may return JSON string, array, or a single value
    let images = [];
    if (row.images) {
      try {
        if (typeof row.images === 'string') {
          // Typical case: JSON_ARRAYAGG(...) => '["url1","url2"]'
          images = JSON.parse(row.images);
        } else if (Array.isArray(row.images)) {
          images = row.images;
        } else {
          // Fallback: treat as single image string (e.g. blob/file URI)
          images = [String(row.images)];
        }
      } catch (e) {
        console.error('Failed to parse property request images:', e.message);
        images = [String(row.images)];
      }
    }
    images = images.filter((x) => x !== null && x !== undefined);

    res.json({
      success: true,
      request: {
        id: row.id,
        status: row.status,
        rejection_reason: row.rejection_reason,
        created_at: row.created_at,
        updated_at: row.updated_at,
        responded_at: row.responded_at,
        agent: {
          id: row.agent_id,
          name: row.agent_name,
          email: row.agent_email,
          phone: row.agent_phone,
          profile_image: row.agent_profile_image || null
        },
        property: {
          id: row.property_id,
          title: row.title,
          description: row.description,
          price: toNumericPrice(row.price),
          currency_code: row.currency_code || "AED",
          listing_type: row.listing_type,
          rental_period: row.rental_period || null,
          security_deposit_aed: toNumericPrice(row.security_deposit_aed),
          number_of_cheques: row.number_of_cheques ?? null,
          agency_fee_aed: toNumericPrice(row.agency_fee_aed),
          property_type_id: row.property_type_id,
          property_type: row.property_type_name || null,
          address: row.address,
          emirate: row.emirate || null,
          emirate_label: row.emirate ? EMIRATE_LABELS[row.emirate] || row.emirate : null,
          community: row.community || null,
          building_name: row.building_name || null,
          makani_number: row.makani_number || null,
          city: row.city,
          state: row.state,
          pincode: row.pincode,
          area_sqft: row.area_sqft,
          built_up_area_sqft: row.built_up_area_sqft ?? null,
          plot_area_sqft: row.plot_area_sqft ?? null,
          bedrooms: row.bedrooms,
          is_studio: row.is_studio === null || row.is_studio === undefined ? null : Boolean(row.is_studio),
          maids_room: row.maids_room === null || row.maids_room === undefined ? null : Boolean(row.maids_room),
          bathrooms: row.bathrooms,
          completion_status: row.completion_status || null,
          handover_date: row.handover_date || null,
          payment_plan: row.payment_plan || null,
          ownership_type: row.ownership_type || null,
          rera_permit_number: row.rera_permit_number || null,
          service_charge_aed_per_sqft_year: toNumericPrice(row.service_charge_aed_per_sqft_year),
          commercial_subtype: row.commercial_subtype || null,
          views: viewRows || [],
          view_ids: (viewRows || []).map(v => v.id),
          status: row.property_status,
          is_verified: !!row.is_verified,
          created_at: row.property_created_at,
          updated_at: row.property_updated_at,
          images
        }
      }
    });
  } catch (error) {
    console.error("Get builder request detail error:", error);
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.approveRequest = async (req, res) => {
  const connection = await pool.getConnection();
  try {
    const builderId = req.user.id;
    const requestId = parseInt(req.params.id, 10);

    await connection.beginTransaction();

    const [reqRows] = await connection.query(
      "SELECT id, agent_id, property_id, status FROM property_requests WHERE id = ? AND builder_id = ? FOR UPDATE",
      [requestId, builderId]
    );

    if (!reqRows || reqRows.length === 0) {
      await connection.rollback();
      return res.status(404).json({ success: false, message: "Request not found" });
    }

    if (reqRows[0].status !== "pending") {
      await connection.rollback();
      return res.status(400).json({ success: false, message: "Only pending requests can be approved" });
    }

    const propertyId = reqRows[0].property_id;

    await connection.query(
      "UPDATE property_requests SET status = 'approved', responded_at = NOW(), updated_at = NOW() WHERE id = ?",
      [requestId]
    );

    await connection.query(
      "UPDATE properties SET status = 'active', is_verified = TRUE, updated_at = NOW() WHERE id = ?",
      [propertyId]
    );

    // Record approved agent-submitted assignment with identifiable origin (if no active assignment exists)
    const agentId = reqRows[0].agent_id;
    if (agentId) {
      const [existingByReq] = await connection.query(
        "SELECT id FROM property_agent_assignments WHERE source_property_request_id = ? LIMIT 1",
        [requestId]
      );
      if (existingByReq.length === 0) {
        const [activeAssign] = await connection.query(
          "SELECT id FROM property_agent_assignments WHERE property_id = ? AND status = 'active' FOR UPDATE",
          [propertyId]
        );
        if (activeAssign.length === 0) {
          await connection.query(
            `INSERT INTO property_agent_assignments
             (property_id, agent_id, builder_id, assignment_origin, source_property_request_id, status, assigned_by)
             VALUES (?, ?, ?, 'agent_submission_approved', ?, 'active', ?)`,
            [propertyId, agentId, builderId, requestId, builderId]
          );
        }
      }

      // Notify the agent that their property was approved and is now live
      await connection.query(
        `INSERT INTO notifications (user_id, type, title, body, related_entity_type, related_entity_id)
         VALUES (?, 'property_approved', 'Property Approved', 'Your property has been approved and is now live!', 'property', ?)`,
        [agentId, propertyId]
      );
    }

    await connection.query(
      `UPDATE notifications
       SET is_read = TRUE, read_at = CURRENT_TIMESTAMP
       WHERE user_id = ? AND related_entity_type = 'property_request' AND related_entity_id = ? AND is_read = FALSE`,
      [builderId, requestId]
    );

    await connection.commit();
    await triggerSimilarityRefreshAfterWrite(propertyId);
    res.json({ success: true, message: "Request approved. Property is now active.", property_id: propertyId });
  } catch (error) {
    await connection.rollback();
    console.error("Approve request error:", error);
    res.status(500).json({ success: false, message: error.message });
  } finally {
    connection.release();
  }
};

exports.rejectRequest = async (req, res) => {
  const connection = await pool.getConnection();
  try {
    const builderId = req.user.id;
    const requestId = parseInt(req.params.id, 10);
    const { rejection_reason } = req.body || {};

    await connection.beginTransaction();

    const [reqRows] = await connection.query(
      "SELECT id, property_id, status FROM property_requests WHERE id = ? AND builder_id = ? FOR UPDATE",
      [requestId, builderId]
    );

    if (!reqRows || reqRows.length === 0) {
      await connection.rollback();
      return res.status(404).json({ success: false, message: "Request not found" });
    }

    if (reqRows[0].status !== "pending") {
      await connection.rollback();
      return res.status(400).json({ success: false, message: "Only pending requests can be rejected" });
    }

    await connection.query(
      "UPDATE property_requests SET status = 'rejected', rejection_reason = ?, responded_at = NOW(), updated_at = NOW() WHERE id = ?",
      [rejection_reason || null, requestId]
    );

    await connection.query(
      `UPDATE notifications
       SET is_read = TRUE, read_at = CURRENT_TIMESTAMP
       WHERE user_id = ? AND related_entity_type = 'property_request' AND related_entity_id = ? AND is_read = FALSE`,
      [builderId, requestId]
    );

    // Property remains blocked (as required)
    await connection.commit();
    res.json({ success: true, message: "Request rejected. Property remains blocked." });
  } catch (error) {
    await connection.rollback();
    console.error("Reject request error:", error);
    res.status(500).json({ success: false, message: error.message });
  } finally {
    connection.release();
  }
};

