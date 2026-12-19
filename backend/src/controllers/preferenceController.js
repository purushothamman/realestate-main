/**
 * Controller for Explicit User Preferences (Phase 1 of Personalised Recommendations).
 * All endpoints strictly use authenticated `req.user.id` — client-supplied user IDs are ignored.
 */

const pool = require('../config/db');
const {
  VALID_LISTING_TYPES,
  VALID_RENTAL_PERIODS,
  VALID_EMIRATES,
  EMIRATE_LABELS,
  VALID_COMPLETION_STATUSES,
  VALID_OWNERSHIP_TYPES,
  VALID_COMMERCIAL_SUBTYPES,
  VALID_FURNISHING_STATUSES,
  ALL_CANONICAL_FEATURE_KEYS,
} = require('../utils/uaePropertyUtils');
const {
  VALID_PRIORITIES,
  parseAndValidatePreferences,
  formatPreferenceResponse,
} = require('../utils/userPreferenceUtils');
const { invalidateUserRecommendationCache } = require('../utils/recommendationCache');

const CATEGORY_TABLE_MAP = {
  locations: 'user_preference_locations',
  property_types: 'user_preference_property_types',
  bedrooms: 'user_preference_bedrooms',
  features: 'user_preference_features',
  views: 'user_preference_views',
};

async function loadReferenceData(conn) {
  const [activePropertyTypes] = await conn.query(
    'SELECT id, name, category FROM property_types WHERE is_active = 1 ORDER BY id ASC'
  );
  const [activeViewOptions] = await conn.query(
    'SELECT id, slug, label FROM property_view_options WHERE is_active = 1 ORDER BY id ASC'
  );
  return { activePropertyTypes, activeViewOptions };
}

async function fetchPreferenceBundle(conn, userId) {
  const [prefRows] = await conn.query(
    'SELECT * FROM user_preferences WHERE user_id = ? LIMIT 1',
    [userId]
  );
  if (prefRows.length === 0) return null;

  const row = prefRows[0];
  const prefId = row.id;

  const [locations] = await conn.query(
    `SELECT id, emirate, community, priority
     FROM user_preference_locations
     WHERE preference_id = ?
     ORDER BY priority = 'must_have' DESC, id ASC`,
    [prefId]
  );

  const [propertyTypes] = await conn.query(
    `SELECT uppt.id, uppt.property_type_id, uppt.commercial_subtype, uppt.priority,
            pt.name AS property_type_name, pt.category AS property_category
     FROM user_preference_property_types uppt
     JOIN property_types pt ON pt.id = uppt.property_type_id
     WHERE uppt.preference_id = ?
     ORDER BY uppt.priority = 'must_have' DESC, uppt.id ASC`,
    [prefId]
  );

  const [bedrooms] = await conn.query(
    `SELECT id, is_studio, bedrooms, priority
     FROM user_preference_bedrooms
     WHERE preference_id = ?
     ORDER BY is_studio DESC, bedrooms ASC`,
    [prefId]
  );

  const [features] = await conn.query(
    `SELECT id, feature_name, priority
     FROM user_preference_features
     WHERE preference_id = ?
     ORDER BY priority = 'must_have' DESC, feature_name ASC`,
    [prefId]
  );

  const [views] = await conn.query(
    `SELECT upv.id, upv.view_option_id, upv.priority, pvo.slug, pvo.label
     FROM user_preference_views upv
     JOIN property_view_options pvo ON pvo.id = upv.view_option_id
     WHERE upv.preference_id = ?
     ORDER BY upv.priority = 'must_have' DESC, pvo.id ASC`,
    [prefId]
  );

  return { row, locations, propertyTypes, bedrooms, features, views };
}

async function replaceChildCollections(conn, prefId, collections, replaceAllIfOmitted) {
  // Locations
  if (collections.locations.present || replaceAllIfOmitted) {
    await conn.query('DELETE FROM user_preference_locations WHERE preference_id = ?', [prefId]);
    const items = collections.locations.items || [];
    if (items.length > 0) {
      const vals = items.map((l) => [prefId, l.emirate, l.community || '', l.priority]);
      await conn.query(
        `INSERT INTO user_preference_locations (preference_id, emirate, community, priority)
         VALUES ?`,
        [vals]
      );
    }
  }

  // Property Types
  if (collections.property_types.present || replaceAllIfOmitted) {
    await conn.query('DELETE FROM user_preference_property_types WHERE preference_id = ?', [prefId]);
    const items = collections.property_types.items || [];
    if (items.length > 0) {
      const vals = items.map((pt) => [
        prefId,
        pt.property_type_id,
        pt.commercial_subtype || '',
        pt.priority,
      ]);
      await conn.query(
        `INSERT INTO user_preference_property_types (preference_id, property_type_id, commercial_subtype, priority)
         VALUES ?`,
        [vals]
      );
    }
  }

  // Bedrooms / Studio
  if (collections.bedrooms.present || replaceAllIfOmitted) {
    await conn.query('DELETE FROM user_preference_bedrooms WHERE preference_id = ?', [prefId]);
    const items = collections.bedrooms.items || [];
    if (items.length > 0) {
      const vals = items.map((b) => [prefId, b.is_studio, b.bedrooms, b.priority]);
      await conn.query(
        `INSERT INTO user_preference_bedrooms (preference_id, is_studio, bedrooms, priority)
         VALUES ?`,
        [vals]
      );
    }
  }

  // Features / Amenities
  if (collections.features.present || replaceAllIfOmitted) {
    await conn.query('DELETE FROM user_preference_features WHERE preference_id = ?', [prefId]);
    const items = collections.features.items || [];
    if (items.length > 0) {
      const vals = items.map((f) => [prefId, f.feature_name, f.priority]);
      await conn.query(
        `INSERT INTO user_preference_features (preference_id, feature_name, priority)
         VALUES ?`,
        [vals]
      );
    }
  }

  // Scenic Views
  if (collections.views.present || replaceAllIfOmitted) {
    await conn.query('DELETE FROM user_preference_views WHERE preference_id = ?', [prefId]);
    const items = collections.views.items || [];
    if (items.length > 0) {
      const vals = items.map((v) => [prefId, v.view_option_id, v.priority]);
      await conn.query(
        `INSERT INTO user_preference_views (preference_id, view_option_id, priority)
         VALUES ?`,
        [vals]
      );
    }
  }
}

async function upsertScalarRow(conn, userId, existingId, s) {
  const fields = [
    s.listing_type,
    s.listing_type_priority,
    s.rental_period,
    s.currency_code,
    s.min_budget_aed,
    s.max_budget_aed,
    s.budget_priority,
    s.min_bathrooms,
    s.bathrooms_priority,
    s.min_bua_sqft,
    s.max_bua_sqft,
    s.min_plot_area_sqft,
    s.max_plot_area_sqft,
    s.area_priority,
    s.furnishing_status,
    s.furnishing_priority,
    s.maids_room,
    s.maids_room_priority,
    s.min_parking_spaces,
    s.parking_priority,
    s.completion_status,
    s.completion_priority,
    s.ownership_type,
    s.ownership_priority,
  ];

  if (existingId) {
    await conn.query(
      `UPDATE user_preferences SET
        listing_type = ?,
        listing_type_priority = ?,
        rental_period = ?,
        currency_code = ?,
        min_budget_aed = ?,
        max_budget_aed = ?,
        budget_priority = ?,
        min_bathrooms = ?,
        bathrooms_priority = ?,
        min_bua_sqft = ?,
        max_bua_sqft = ?,
        min_plot_area_sqft = ?,
        max_plot_area_sqft = ?,
        area_priority = ?,
        furnishing_status = ?,
        furnishing_priority = ?,
        maids_room = ?,
        maids_room_priority = ?,
        min_parking_spaces = ?,
        parking_priority = ?,
        completion_status = ?,
        completion_priority = ?,
        ownership_type = ?,
        ownership_priority = ?
       WHERE id = ? AND user_id = ?`,
      [...fields, existingId, userId]
    );
    return existingId;
  }

  const [insertRes] = await conn.query(
    `INSERT INTO user_preferences (
      user_id,
      listing_type,
      listing_type_priority,
      rental_period,
      currency_code,
      min_budget_aed,
      max_budget_aed,
      budget_priority,
      min_bathrooms,
      bathrooms_priority,
      min_bua_sqft,
      max_bua_sqft,
      min_plot_area_sqft,
      max_plot_area_sqft,
      area_priority,
      furnishing_status,
      furnishing_priority,
      maids_room,
      maids_room_priority,
      min_parking_spaces,
      parking_priority,
      completion_status,
      completion_priority,
      ownership_type,
      ownership_priority
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [userId, ...fields]
  );
  return insertRes.insertId;
}

// GET /api/preferences/options
exports.getPreferenceOptions = async (req, res) => {
  try {
    const { activePropertyTypes, activeViewOptions } = await loadReferenceData(pool);
    return res.json({
      success: true,
      options: {
        emirates: VALID_EMIRATES.map((value) => ({ value, label: EMIRATE_LABELS[value] || value })),
        property_types: activePropertyTypes,
        commercial_subtypes: VALID_COMMERCIAL_SUBTYPES,
        listing_types: VALID_LISTING_TYPES,
        rental_periods: VALID_RENTAL_PERIODS,
        furnishing_statuses: VALID_FURNISHING_STATUSES,
        completion_statuses: VALID_COMPLETION_STATUSES,
        ownership_types: VALID_OWNERSHIP_TYPES,
        priorities: VALID_PRIORITIES,
        features: Array.from(ALL_CANONICAL_FEATURE_KEYS).sort(),
        views: activeViewOptions,
      },
    });
  } catch (err) {
    console.error('getPreferenceOptions error:', err);
    return res.status(500).json({
      success: false,
      message: 'Failed to load preference options',
      error: err.message,
    });
  }
};

// GET /api/preferences
exports.getMyPreferences = async (req, res) => {
  try {
    const userId = req.user.id;
    const bundle = await fetchPreferenceBundle(pool, userId);
    if (!bundle) {
      return res.json({
        success: true,
        has_preferences: false,
        preferences: null,
      });
    }
    return res.json({
      success: true,
      has_preferences: true,
      preferences: formatPreferenceResponse(bundle.row, bundle),
    });
  } catch (err) {
    console.error('getMyPreferences error:', err);
    return res.status(500).json({
      success: false,
      message: 'Failed to fetch preferences',
      error: err.message,
    });
  }
};

// POST /api/preferences (full transactional save/replace for authenticated user)
exports.savePreferences = async (req, res) => {
  const connection = await pool.getConnection();
  try {
    const userId = req.user.id;
    await connection.beginTransaction();

    const { activePropertyTypes, activeViewOptions } = await loadReferenceData(connection);
    const existing = await fetchPreferenceBundle(connection, userId);

    const validated = parseAndValidatePreferences(req.body, {
      activePropertyTypes,
      activeViewOptions,
      existing: null,
      isUpdate: false,
    });
    if (validated.error) {
      await connection.rollback();
      return res.status(400).json({
        success: false,
        message: validated.error,
      });
    }

    const prefId = await upsertScalarRow(
      connection,
      userId,
      existing?.row?.id || null,
      validated.scalars
    );
    await replaceChildCollections(connection, prefId, validated.collections, true);

    await connection.commit();

    invalidateUserRecommendationCache(userId);

    const savedBundle = await fetchPreferenceBundle(pool, userId);
    const statusCode = existing ? 200 : 201;
    return res.status(statusCode).json({
      success: true,
      message: existing ? 'Preferences updated successfully' : 'Preferences saved successfully',
      preferences: formatPreferenceResponse(savedBundle.row, savedBundle),
    });
  } catch (err) {
    await connection.rollback();
    console.error('savePreferences error:', err);
    return res.status(500).json({
      success: false,
      message: 'Failed to save preferences',
      error: err.message,
    });
  } finally {
    connection.release();
  }
};

// PUT / PATCH /api/preferences (partial update preserving omitted fields & collections)
exports.updatePreferences = async (req, res) => {
  const connection = await pool.getConnection();
  try {
    const userId = req.user.id;
    await connection.beginTransaction();

    const { activePropertyTypes, activeViewOptions } = await loadReferenceData(connection);
    const existing = await fetchPreferenceBundle(connection, userId);

    const validated = parseAndValidatePreferences(req.body, {
      activePropertyTypes,
      activeViewOptions,
      existing,
      isUpdate: true,
    });
    if (validated.error) {
      await connection.rollback();
      return res.status(400).json({
        success: false,
        message: validated.error,
      });
    }

    const prefId = await upsertScalarRow(
      connection,
      userId,
      existing?.row?.id || null,
      validated.scalars
    );
    await replaceChildCollections(connection, prefId, validated.collections, false);

    await connection.commit();

    invalidateUserRecommendationCache(userId);

    const updatedBundle = await fetchPreferenceBundle(pool, userId);
    return res.status(200).json({
      success: true,
      message: 'Preferences updated successfully',
      preferences: formatPreferenceResponse(updatedBundle.row, updatedBundle),
    });
  } catch (err) {
    await connection.rollback();
    console.error('updatePreferences error:', err);
    return res.status(500).json({
      success: false,
      message: 'Failed to update preferences',
      error: err.message,
    });
  } finally {
    connection.release();
  }
};

// DELETE /api/preferences/items/:category/:itemId
exports.deletePreferenceItem = async (req, res) => {
  try {
    const userId = req.user.id;
    const category = String(req.params.category || '').trim().toLowerCase();
    const tableName = CATEGORY_TABLE_MAP[category];
    if (!tableName) {
      return res.status(400).json({
        success: false,
        message: `Invalid preference category '${category}'. Allowed: ${Object.keys(CATEGORY_TABLE_MAP).join(', ')}`,
      });
    }

    const itemId = Number(req.params.itemId);
    if (!Number.isInteger(itemId) || itemId <= 0) {
      return res.status(400).json({
        success: false,
        message: 'Invalid preference item ID',
      });
    }

    const [prefRows] = await pool.query(
      'SELECT id FROM user_preferences WHERE user_id = ? LIMIT 1',
      [userId]
    );
    if (prefRows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Preference item not found',
      });
    }

    const prefId = prefRows[0].id;
    const [delRes] = await pool.query(
      `DELETE FROM \`${tableName}\` WHERE id = ? AND preference_id = ?`,
      [itemId, prefId]
    );
    if (delRes.affectedRows === 0) {
      return res.status(404).json({
        success: false,
        message: 'Preference item not found',
      });
    }

    invalidateUserRecommendationCache(userId);

    const bundle = await fetchPreferenceBundle(pool, userId);
    return res.json({
      success: true,
      message: 'Preference item removed successfully',
      preferences: bundle ? formatPreferenceResponse(bundle.row, bundle) : null,
    });
  } catch (err) {
    console.error('deletePreferenceItem error:', err);
    return res.status(500).json({
      success: false,
      message: 'Failed to remove preference item',
      error: err.message,
    });
  }
};

// DELETE /api/preferences (delete/reset all preferences for authenticated user)
exports.deleteMyPreferences = async (req, res) => {
  try {
    const userId = req.user.id;
    const [result] = await pool.query(
      'DELETE FROM user_preferences WHERE user_id = ?',
      [userId]
    );
    invalidateUserRecommendationCache(userId);
    return res.json({
      success: true,
      message: result.affectedRows > 0
        ? 'Preferences cleared successfully'
        : 'No saved preferences found to clear',
      deleted: result.affectedRows > 0,
    });
  } catch (err) {
    console.error('deleteMyPreferences error:', err);
    return res.status(500).json({
      success: false,
      message: 'Failed to clear preferences',
      error: err.message,
    });
  }
};
