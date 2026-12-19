/**
 * Phase 8 — Recommendation Feedback & Privacy Controls Controller.
 *
 * All endpoints require JWT authentication (`req.user.id`). Client-supplied
 * user IDs are strictly ignored.
 *
 * Strict Data Separation:
 *   - Clear Activity History deletes ONLY recommendation-tracking rows
 *     (`property_views`, `user_search_activities`, `user_recommendation_feedback`).
 *     It NEVER deletes `favorites`, `inquiries`, `chats`, `messages`,
 *     `property_requests`, or explicit `user_preferences*`.
 *   - Reset Inferred Interests deletes ONLY `user_inferred_interests` and
 *     resets `user_interest_profiles`, preserving explicit preferences and
 *     all business records.
 */

const pool = require('../config/db');
const { RECOMMENDATION_ENGINE_CONFIG } = require('../utils/recommendationEngineConfig');
const { invalidateUserRecommendationCache } = require('../utils/recommendationCache');

const VALID_FEEDBACK_TYPES = new Set(['not_interested', 'more_like_this']);

function parsePositiveInt(raw) {
  const s = String(raw ?? '').trim();
  if (!/^\d+$/.test(s)) return null;
  const num = Number(s);
  return Number.isSafeInteger(num) && num > 0 ? num : null;
}

function computeExpiryDate(feedbackType, now = new Date()) {
  const cfg = RECOMMENDATION_ENGINE_CONFIG.FEEDBACK_CONFIG;
  const days =
    feedbackType === 'not_interested'
      ? cfg.NOT_INTERESTED_SUPPRESSION_DAYS
      : cfg.MORE_LIKE_THIS_TTL_DAYS;
  return new Date(now.getTime() + days * 24 * 60 * 60 * 1000);
}

// GET /api/recommendations/feedback
exports.getMyFeedback = async (req, res) => {
  try {
    const userId = req.user.id;
    const now = new Date();
    const [rows] = await pool.query(
      `SELECT id, property_id, feedback_type, expires_at, created_at, updated_at
       FROM user_recommendation_feedback
       WHERE user_id = ?
         AND (expires_at IS NULL OR expires_at > ?)
       ORDER BY updated_at DESC`,
      [userId, now]
    );

    return res.json({
      success: true,
      feedback: rows.map((r) => ({
        id: r.id,
        property_id: Number(r.property_id),
        feedback_type: r.feedback_type,
        expires_at: r.expires_at,
        created_at: r.created_at,
        updated_at: r.updated_at,
      })),
    });
  } catch (err) {
    console.error('getMyFeedback error:', err);
    return res.status(500).json({
      success: false,
      message: 'Failed to retrieve recommendation feedback',
      error: err.message,
    });
  }
};

// POST /api/recommendations/feedback
exports.submitFeedback = async (req, res) => {
  try {
    const userId = req.user.id;
    const propertyId = parsePositiveInt(req.body?.property_id);
    const feedbackType = String(req.body?.feedback_type || '').trim().toLowerCase();

    if (!propertyId) {
      return res.status(400).json({
        success: false,
        message: 'A valid positive integer property_id is required',
      });
    }

    if (!VALID_FEEDBACK_TYPES.has(feedbackType)) {
      return res.status(400).json({
        success: false,
        message: "Invalid feedback_type. Allowed values: not_interested, more_like_this",
      });
    }

    const [propRows] = await pool.query(
      'SELECT id, status FROM properties WHERE id = ? LIMIT 1',
      [propertyId]
    );
    if (propRows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Property not found',
      });
    }
    if (String(propRows[0].status || '').toLowerCase() !== 'active') {
      return res.status(400).json({
        success: false,
        message: 'Feedback can only be recorded for active properties',
      });
    }

    const expiresAt = computeExpiryDate(feedbackType);
    await pool.query(
      `INSERT INTO user_recommendation_feedback (user_id, property_id, feedback_type, expires_at)
       VALUES (?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         feedback_type = VALUES(feedback_type),
         expires_at = VALUES(expires_at),
         updated_at = NOW()`,
      [userId, propertyId, feedbackType, expiresAt]
    );

    invalidateUserRecommendationCache(userId);

    const [[saved]] = await pool.query(
      `SELECT id, property_id, feedback_type, expires_at, created_at, updated_at
       FROM user_recommendation_feedback
       WHERE user_id = ? AND property_id = ?
       LIMIT 1`,
      [userId, propertyId]
    );

    return res.status(200).json({
      success: true,
      message: 'Recommendation feedback saved',
      feedback: {
        id: saved.id,
        property_id: Number(saved.property_id),
        feedback_type: saved.feedback_type,
        expires_at: saved.expires_at,
        created_at: saved.created_at,
        updated_at: saved.updated_at,
      },
    });
  } catch (err) {
    console.error('submitFeedback error:', err);
    return res.status(500).json({
      success: false,
      message: 'Failed to save recommendation feedback',
      error: err.message,
    });
  }
};

// DELETE /api/recommendations/feedback/:propertyId
exports.undoFeedback = async (req, res) => {
  try {
    const userId = req.user.id;
    const propertyId = parsePositiveInt(req.params.propertyId);
    if (!propertyId) {
      return res.status(400).json({
        success: false,
        message: 'A valid positive integer propertyId is required',
      });
    }

    const [result] = await pool.query(
      'DELETE FROM user_recommendation_feedback WHERE user_id = ? AND property_id = ?',
      [userId, propertyId]
    );

    invalidateUserRecommendationCache(userId);

    return res.json({
      success: true,
      message: result.affectedRows > 0 ? 'Feedback removed' : 'No active feedback found for property',
      removed: result.affectedRows > 0,
      property_id: propertyId,
    });
  } catch (err) {
    console.error('undoFeedback error:', err);
    return res.status(500).json({
      success: false,
      message: 'Failed to remove recommendation feedback',
      error: err.message,
    });
  }
};

// GET /api/recommendations/privacy
exports.getPrivacySettings = async (req, res) => {
  try {
    const userId = req.user.id;
    const now = new Date();

    const [[settingsRows], [feedbackCountRows]] = await Promise.all([
      pool.query(
        `SELECT personalization_enabled, activity_cleared_at, inferred_reset_at, updated_at
         FROM user_recommendation_settings
         WHERE user_id = ?
         LIMIT 1`,
        [userId]
      ),
      pool.query(
        `SELECT COUNT(*) AS cnt
         FROM user_recommendation_feedback
         WHERE user_id = ? AND (expires_at IS NULL OR expires_at > ?)`,
        [userId, now]
      ),
    ]);

    const row = settingsRows[0] || null;
    return res.json({
      success: true,
      settings: {
        personalization_enabled: row ? Number(row.personalization_enabled) === 1 : true,
        activity_cleared_at: row?.activity_cleared_at || null,
        inferred_reset_at: row?.inferred_reset_at || null,
        active_feedback_count: Number(feedbackCountRows[0]?.cnt || 0),
        updated_at: row?.updated_at || null,
      },
    });
  } catch (err) {
    console.error('getPrivacySettings error:', err);
    return res.status(500).json({
      success: false,
      message: 'Failed to load recommendation privacy settings',
      error: err.message,
    });
  }
};

// PUT / PATCH /api/recommendations/privacy
exports.updatePrivacySettings = async (req, res) => {
  try {
    const userId = req.user.id;
    const rawVal = req.body?.personalization_enabled;
    if (typeof rawVal !== 'boolean') {
      return res.status(400).json({
        success: false,
        message: 'personalization_enabled must be a boolean (true or false)',
      });
    }

    const enabledInt = rawVal ? 1 : 0;
    await pool.query(
      `INSERT INTO user_recommendation_settings (user_id, personalization_enabled)
       VALUES (?, ?)
       ON DUPLICATE KEY UPDATE
         personalization_enabled = VALUES(personalization_enabled),
         updated_at = NOW()`,
      [userId, enabledInt]
    );

    invalidateUserRecommendationCache(userId);

    const [[row]] = await pool.query(
      `SELECT personalization_enabled, activity_cleared_at, inferred_reset_at, updated_at
       FROM user_recommendation_settings
       WHERE user_id = ?
       LIMIT 1`,
      [userId]
    );

    return res.json({
      success: true,
      message: rawVal
        ? 'Personalised recommendations enabled'
        : 'Personalised recommendations disabled',
      settings: {
        personalization_enabled: Number(row.personalization_enabled) === 1,
        activity_cleared_at: row.activity_cleared_at || null,
        inferred_reset_at: row.inferred_reset_at || null,
        updated_at: row.updated_at,
      },
    });
  } catch (err) {
    console.error('updatePrivacySettings error:', err);
    return res.status(500).json({
      success: false,
      message: 'Failed to update recommendation privacy settings',
      error: err.message,
    });
  }
};

// POST /api/recommendations/privacy/clear-activity
exports.clearActivityHistory = async (req, res) => {
  const connection = await pool.getConnection();
  try {
    const userId = req.user.id;
    await connection.beginTransaction();

    // Delete ONLY recommendation-tracking data (NEVER favorites, inquiries, chats, messages, property_requests, or user_preferences)
    const [viewsDel] = await connection.query('DELETE FROM property_views WHERE user_id = ?', [
      userId,
    ]);
    const [searchDel] = await connection.query(
      'DELETE FROM user_search_activities WHERE user_id = ?',
      [userId]
    );
    const [feedbackDel] = await connection.query(
      'DELETE FROM user_recommendation_feedback WHERE user_id = ?',
      [userId]
    );

    // Mark inferred-interest profile stale so next refresh reflects cleared activity
    await connection.query(
      `INSERT INTO user_interest_profiles (user_id, is_stale, last_activity_at)
       VALUES (?, 1, NULL)
       ON DUPLICATE KEY UPDATE
         is_stale = 1,
         last_activity_at = NULL`,
      [userId]
    );

    // Record privacy timestamp without deleting personalization setting
    await connection.query(
      `INSERT INTO user_recommendation_settings (user_id, activity_cleared_at)
       VALUES (?, NOW())
       ON DUPLICATE KEY UPDATE
         activity_cleared_at = NOW()`,
      [userId]
    );

    const [[settingsRow]] = await connection.query(
      `SELECT activity_cleared_at
       FROM user_recommendation_settings
       WHERE user_id = ?
       LIMIT 1`,
      [userId]
    );

    await connection.commit();
    invalidateUserRecommendationCache(userId);

    return res.json({
      success: true,
      message: 'Recommendation activity history cleared',
      activity_cleared_at: settingsRow?.activity_cleared_at || null,
      cleared: {
        property_views: Number(viewsDel.affectedRows || 0),
        search_activities: Number(searchDel.affectedRows || 0),
        recommendation_feedback: Number(feedbackDel.affectedRows || 0),
      },
      preserved: ['favorites', 'inquiries', 'chats', 'messages', 'preferences'],
    });
  } catch (err) {
    await connection.rollback();
    console.error('clearActivityHistory error:', err);
    return res.status(500).json({
      success: false,
      message: 'Failed to clear activity history',
      error: err.message,
    });
  } finally {
    connection.release();
  }
};

// POST /api/recommendations/privacy/reset-interests
exports.resetInferredInterests = async (req, res) => {
  const connection = await pool.getConnection();
  try {
    const userId = req.user.id;
    await connection.beginTransaction();

    const [delInterests] = await connection.query(
      'DELETE FROM user_inferred_interests WHERE user_id = ?',
      [userId]
    );

    await connection.query(
      `INSERT INTO user_interest_profiles (user_id, is_stale, last_calculated_at, activity_signal_count)
       VALUES (?, 0, NULL, 0)
       ON DUPLICATE KEY UPDATE
         is_stale = 0,
         last_calculated_at = NULL,
         activity_signal_count = 0`,
      [userId]
    );

    await connection.query(
      `INSERT INTO user_recommendation_settings (user_id, inferred_reset_at)
       VALUES (?, NOW())
       ON DUPLICATE KEY UPDATE
         inferred_reset_at = NOW()`,
      [userId]
    );

    await connection.commit();
    invalidateUserRecommendationCache(userId);

    return res.json({
      success: true,
      message: 'Inferred interests reset successfully',
      deleted_interests: Number(delInterests.affectedRows || 0),
      preserved: ['preferences', 'favorites', 'inquiries'],
    });
  } catch (err) {
    await connection.rollback();
    console.error('resetInferredInterests error:', err);
    return res.status(500).json({
      success: false,
      message: 'Failed to reset inferred interests',
      error: err.message,
    });
  } finally {
    connection.release();
  }
};
