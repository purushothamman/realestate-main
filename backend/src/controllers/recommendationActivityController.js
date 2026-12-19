/**
 * Controller for Recommendation Activity Tracking (Phase 3: Search & Filter Activity).
 * Stores explicit submitted search criteria separately from `user_preferences`,
 * `property_views`, `favorites`, and `inquiries`.
 */

const pool = require('../config/db');
const { parseAndValidateSearchActivity } = require('../utils/searchActivityUtils');
const {
  markUserInterestProfileStale,
  getUserInferredInterests,
  recalculateUserInterests,
} = require('../services/behaviourAnalysisService');
const { invalidateUserRecommendationCache } = require('../utils/recommendationCache');

// POST /api/recommendations/activity/search
exports.recordSearchActivity = async (req, res) => {
  try {
    // Strictly use authenticated JWT user ID — never trust client-supplied user_id
    const userId = req.user.id;

    const validated = await parseAndValidateSearchActivity(req.body, pool);
    if (validated.error) {
      return res.status(400).json({
        success: false,
        message: validated.error,
      });
    }

    const d = validated.data;
    const [result] = await pool.query(
      `INSERT INTO user_search_activities (
        user_id,
        search_query,
        emirate,
        community,
        listing_type,
        rental_period,
        property_type_id,
        commercial_subtype,
        currency_code,
        min_price,
        max_price,
        is_studio,
        bedrooms,
        min_bedrooms,
        min_bathrooms,
        min_bua_sqft,
        max_bua_sqft,
        min_plot_area_sqft,
        max_plot_area_sqft,
        completion_status,
        ownership_type,
        furnishing_status,
        maids_room,
        min_parking_spaces,
        view_ids_json,
        extra_filters_json,
        result_count
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        userId,
        d.search_query,
        d.emirate,
        d.community,
        d.listing_type,
        d.rental_period,
        d.property_type_id,
        d.commercial_subtype,
        d.currency_code,
        d.min_price,
        d.max_price,
        d.is_studio,
        d.bedrooms,
        d.min_bedrooms,
        d.min_bathrooms,
        d.min_bua_sqft,
        d.max_bua_sqft,
        d.min_plot_area_sqft,
        d.max_plot_area_sqft,
        d.completion_status,
        d.ownership_type,
        d.furnishing_status,
        d.maids_room,
        d.min_parking_spaces,
        d.view_ids_json,
        d.extra_filters_json,
        d.result_count,
      ]
    );

    await markUserInterestProfileStale(userId);
    invalidateUserRecommendationCache(userId);

    return res.status(201).json({
      success: true,
      message: 'Search activity recorded',
      activity: {
        id: result.insertId,
        user_id: userId,
        search_query: d.search_query,
        emirate: d.emirate,
        community: d.community,
        listing_type: d.listing_type,
        rental_period: d.rental_period,
        property_type_id: d.property_type_id,
        commercial_subtype: d.commercial_subtype,
        currency_code: d.currency_code,
        min_price: d.min_price,
        max_price: d.max_price,
        is_studio: d.is_studio === null ? null : Boolean(d.is_studio),
        bedrooms: d.bedrooms,
        min_bedrooms: d.min_bedrooms,
        min_bathrooms: d.min_bathrooms,
        min_bua_sqft: d.min_bua_sqft,
        max_bua_sqft: d.max_bua_sqft,
        min_plot_area_sqft: d.min_plot_area_sqft,
        max_plot_area_sqft: d.max_plot_area_sqft,
        completion_status: d.completion_status,
        ownership_type: d.ownership_type,
        furnishing_status: d.furnishing_status,
        maids_room: d.maids_room === null ? null : Boolean(d.maids_room),
        min_parking_spaces: d.min_parking_spaces,
        view_ids: d.view_ids_json ? JSON.parse(d.view_ids_json) : [],
        extra_filters: d.extra_filters_json ? JSON.parse(d.extra_filters_json) : null,
        result_count: d.result_count,
      },
    });
  } catch (err) {
    console.error('recordSearchActivity error:', err);
    return res.status(500).json({
      success: false,
      message: 'Failed to record search activity',
      error: err.message,
    });
  }
};

// GET /api/recommendations/interests
exports.getInferredInterests = async (req, res) => {
  try {
    // Strictly use authenticated JWT user ID — never trust client-supplied user_id
    const userId = req.user.id;
    const data = await getUserInferredInterests(userId, { autoRecalculateIfStale: false });

    return res.json({
      success: true,
      profile: data.profile,
      interests: data.interests,
      grouped: data.grouped,
    });
  } catch (err) {
    console.error('getInferredInterests error:', err);
    return res.status(500).json({
      success: false,
      message: 'Failed to retrieve inferred interests',
      error: err.message,
    });
  }
};

// POST /api/recommendations/interests/recalculate
exports.recalculateInferredInterests = async (req, res) => {
  try {
    // Strictly use authenticated JWT user ID — never trust client-supplied user_id
    const userId = req.user.id;
    const data = await recalculateUserInterests(userId);

    return res.json({
      success: true,
      message: 'Inferred interests recalculated',
      profile: data.profile,
      interests: data.interests,
      grouped: data.grouped,
    });
  } catch (err) {
    if (err && err.statusCode === 409) {
      return res.status(409).json({
        success: false,
        message: err.message,
      });
    }
    console.error('recalculateInferredInterests error:', err);
    return res.status(500).json({
      success: false,
      message: 'Failed to recalculate inferred interests',
      error: err.message,
    });
  }
};
