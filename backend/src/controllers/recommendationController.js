/**
 * Phase 7 — Authenticated Hybrid Recommendation API Controller.
 *
 * Route: GET /api/recommendations
 *   - Strictly derives authenticated user ID from JWT (`req.user.id`).
 *   - Reuses Phase 6 `getHybridRecommendations()` without modifying scoring or
 *     recalculating Phase 4 inferred interests or Phase 5 similarities inline.
 *   - Hydrates full PropertyCard/PropertyDetail fields in a single batched query set.
 */

const pool = require('../config/db');
const { EMIRATE_LABELS, toNumericPrice } = require('../utils/uaePropertyUtils');
const { getHybridRecommendations } = require('../services/hybridRecommendationService');
const { getOrComputeRecommendationCache } = require('../utils/recommendationCache');

const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 20;
const MAX_EXCLUDE_IDS = 500;

function parsePositiveIntStrict(raw, fieldName) {
  const s = String(raw).trim();
  if (!/^\d+$/.test(s)) {
    return { error: `${fieldName} must be a positive integer` };
  }
  const num = Number(s);
  if (!Number.isSafeInteger(num) || num < 1) {
    return { error: `${fieldName} must be a positive integer` };
  }
  return { value: num };
}

function parseNonNegativeIntStrict(raw, fieldName) {
  const s = String(raw).trim();
  if (!/^\d+$/.test(s)) {
    return { error: `${fieldName} must be a non-negative integer` };
  }
  const num = Number(s);
  if (!Number.isSafeInteger(num) || num < 0) {
    return { error: `${fieldName} must be a non-negative integer` };
  }
  return { value: num };
}

function parseExcludeIds(raw) {
  if (raw === undefined || raw === null || String(raw).trim() === '') {
    return { value: [] };
  }
  const tokens = (Array.isArray(raw) ? raw : String(raw).split(','))
    .map((t) => String(t).trim())
    .filter(Boolean);

  const unique = new Set();
  for (const token of tokens) {
    if (!/^\d+$/.test(token)) {
      return { error: `Invalid exclude_ids value '${token}'. Expected comma-separated positive integers.` };
    }
    const num = Number(token);
    if (!Number.isSafeInteger(num) || num <= 0) {
      return { error: `Invalid exclude_ids value '${token}'. Expected positive integers.` };
    }
    unique.add(num);
  }
  return { value: Array.from(unique).slice(0, MAX_EXCLUDE_IDS) };
}

function parseBooleanFlag(raw) {
  if (raw === undefined || raw === null || raw === '') return false;
  const s = String(raw).trim().toLowerCase();
  return s === 'true' || s === '1' || s === 'yes';
}

function buildOwnerPayload(row) {
  const ownerId = row.lister_id ?? row.uploaded_by ?? null;
  const ownerRole =
    row.lister_role || (row.request_agent_id ? 'agent' : row.uploaded_by_role) || null;
  return {
    id: ownerId,
    name: row.lister_name || null,
    email: row.lister_email || null,
    phone: row.lister_phone || null,
    image: row.lister_image || null,
    profileImage: row.lister_image || null,
    profile_image: row.lister_image || null,
    role: ownerRole,
    type: ownerRole,
    companyName: row.builder_company_name || null,
    agencyName: row.agent_agency_name || null,
    professionalTitle: row.agent_professional_title || null,
    city: row.lister_city || null,
    experienceYears: row.lister_experience_years ?? null,
    verificationStatus: row.builder_verification_status || null,
    isVerified: Boolean(row.lister_is_verified || row.builder_verification_status === 'verified'),
  };
}

/**
 * Batch-hydrate full PropertyCard + PropertyDetail fields for the ranked IDs
 * in 1 primary query + 3 parallel relation queries (zero N+1).
 */
async function hydratePropertiesForCards(propertyIds, userId) {
  if (!Array.isArray(propertyIds) || propertyIds.length === 0) return new Map();

  const [propRows] = await pool.query(
    `SELECT p.*,
            pt.name AS property_type_name,
            pt.category AS property_category,
            pr.agent_id AS request_agent_id,
            u.id AS lister_id,
            u.name AS lister_name,
            u.email AS lister_email,
            u.phone AS lister_phone,
            u.profile_image AS lister_image,
            u.role AS lister_role,
            u.is_verified AS lister_is_verified,
            lb.company_name AS builder_company_name,
            lb.verification_status AS builder_verification_status,
            la.agency_name AS agent_agency_name,
            la.professional_title AS agent_professional_title,
            COALESCE(la.city, lb.city) AS lister_city,
            COALESCE(la.experience_years, lb.experience_years) AS lister_experience_years,
            EXISTS(
              SELECT 1 FROM favorites f
              WHERE f.property_id = p.id AND f.user_id = ?
            ) AS is_favorited
     FROM properties p
     LEFT JOIN property_types pt ON pt.id = p.property_type_id
     LEFT JOIN property_requests pr ON pr.property_id = p.id
     LEFT JOIN users u ON u.id = COALESCE(pr.agent_id, p.uploaded_by)
     LEFT JOIN builders lb ON lb.user_id = u.id
     LEFT JOIN agents la ON la.user_id = u.id
     WHERE p.id IN (?)`,
    [userId, propertyIds]
  );

  const [[imageRows], [featureRows], [viewRows]] = await Promise.all([
    pool.query(
      `SELECT property_id, image_url, is_primary, sort_order
       FROM property_images
       WHERE property_id IN (?)
       ORDER BY is_primary DESC, sort_order ASC, id ASC`,
      [propertyIds]
    ),
    pool.query(
      `SELECT property_id, feature_name, feature_value
       FROM property_features
       WHERE property_id IN (?)`,
      [propertyIds]
    ),
    pool.query(
      `SELECT pvm.property_id, pvo.id, pvo.slug, pvo.label
       FROM property_view_mappings pvm
       JOIN property_view_options pvo ON pvo.id = pvm.view_option_id AND pvo.is_active = 1
       WHERE pvm.property_id IN (?)`,
      [propertyIds]
    ),
  ]);

  const imagesByProp = new Map();
  for (const img of imageRows) {
    const pid = Number(img.property_id);
    if (!imagesByProp.has(pid)) imagesByProp.set(pid, []);
    if (img.image_url) imagesByProp.get(pid).push(img.image_url);
  }

  const featuresByProp = new Map();
  for (const f of featureRows) {
    const pid = Number(f.property_id);
    if (!featuresByProp.has(pid)) featuresByProp.set(pid, []);
    featuresByProp.get(pid).push({ name: f.feature_name, value: f.feature_value });
  }

  const viewsByProp = new Map();
  for (const v of viewRows) {
    const pid = Number(v.property_id);
    if (!viewsByProp.has(pid)) viewsByProp.set(pid, []);
    viewsByProp.get(pid).push({ id: v.id, slug: v.slug, label: v.label });
  }

  const result = new Map();
  for (const row of propRows) {
    const pid = Number(row.id);
    const images = imagesByProp.get(pid) || [];
    const primaryImage = images[0] || null;
    const typeName = row.property_type_name || null;
    const currencyCode = row.currency_code || 'AED';

    result.set(pid, {
      id: pid,
      title: row.title,
      description: row.description,
      price: toNumericPrice(row.price),
      currency_code: currencyCode,
      currencyCode,
      purpose: row.listing_type,
      listing_type: row.listing_type,
      listingType: row.listing_type,
      rental_period: row.rental_period ?? null,
      rentalPeriod: row.rental_period ?? null,
      security_deposit_aed: toNumericPrice(row.security_deposit_aed),
      number_of_cheques: row.number_of_cheques ?? null,
      agency_fee_aed: toNumericPrice(row.agency_fee_aed),
      service_charge_aed_per_sqft_year: toNumericPrice(row.service_charge_aed_per_sqft_year),
      address: row.address,
      emirate: row.emirate ?? null,
      emirateLabel: row.emirate ? EMIRATE_LABELS[row.emirate] || row.emirate : null,
      community: row.community ?? null,
      building_name: row.building_name ?? null,
      buildingName: row.building_name ?? null,
      makani_number: row.makani_number ?? null,
      city: row.city,
      state: row.state,
      pincode: row.pincode,
      latitude: row.latitude ?? null,
      longitude: row.longitude ?? null,
      property_type_id: row.property_type_id ?? null,
      propertyType: typeName ? typeName.toLowerCase() : null,
      property_type: typeName,
      property_type_name: typeName,
      propertyTypeName: typeName,
      type: typeName,
      property_category: row.property_category ?? null,
      propertyCategory: row.property_category ?? null,
      commercial_subtype: row.commercial_subtype ?? null,
      commercialSubtype: row.commercial_subtype ?? null,
      area_sqft: row.area_sqft ?? null,
      areaSqft: row.area_sqft ?? null,
      area: row.area_sqft != null ? `${row.area_sqft} sq ft` : null,
      carpet_area_sqft: row.carpet_area_sqft ?? null,
      built_up_area_sqft: row.built_up_area_sqft ?? null,
      builtUpAreaSqft: row.built_up_area_sqft ?? null,
      bua_sqft: row.built_up_area_sqft ?? null,
      plot_area_sqft: row.plot_area_sqft ?? null,
      plotAreaSqft: row.plot_area_sqft ?? null,
      is_studio: row.is_studio === null || row.is_studio === undefined ? null : Boolean(row.is_studio),
      isStudio: row.is_studio === null || row.is_studio === undefined ? null : Boolean(row.is_studio),
      bedrooms: row.bedrooms ?? null,
      bathrooms: row.bathrooms ?? null,
      balconies: row.balconies ?? null,
      maids_room: row.maids_room === null || row.maids_room === undefined ? null : Boolean(row.maids_room),
      maidsRoom: row.maids_room === null || row.maids_room === undefined ? null : Boolean(row.maids_room),
      furnishing_status: row.furnishing_status ?? null,
      furnishingStatus: row.furnishing_status ?? null,
      year_built: row.year_built ?? null,
      built_year: row.year_built ?? null,
      floor_number: row.floor_number ?? null,
      total_floors: row.total_floors ?? null,
      parking_spaces: row.parking_spaces ?? null,
      facing: row.facing ?? null,
      possession_status: row.possession_status ?? null,
      completion_status: row.completion_status ?? null,
      completionStatus: row.completion_status ?? null,
      handover_date: row.handover_date ?? null,
      payment_plan: row.payment_plan ?? null,
      ownership_type: row.ownership_type ?? null,
      ownershipType: row.ownership_type ?? null,
      rera_permit_number: row.rera_permit_number ?? null,
      trakheesi_qr_url: row.trakheesi_qr_url ?? null,
      status: row.status,
      isVerified: Boolean(row.is_verified),
      isFavorited: Boolean(row.is_favorited),
      image: primaryImage,
      imageUrl: primaryImage,
      images,
      features: featuresByProp.get(pid) || [],
      views: viewsByProp.get(pid) || [],
      uploaded_by: row.uploaded_by,
      uploaded_by_role: row.uploaded_by_role,
      owner: buildOwnerPayload(row),
    });
  }

  return result;
}

// GET /api/recommendations
exports.getRecommendations = async (req, res) => {
  try {
    // Strictly derive user ID from authenticated JWT — never trust client-supplied user_id
    const userId = req.user.id;

    let limit = DEFAULT_LIMIT;
    if (req.query.limit !== undefined && req.query.limit !== '') {
      const parsedLimit = parsePositiveIntStrict(req.query.limit, 'limit');
      if (parsedLimit.error) {
        return res.status(400).json({ success: false, message: parsedLimit.error });
      }
      limit = Math.min(parsedLimit.value, MAX_LIMIT);
    }

    let offset = 0;
    if (req.query.offset !== undefined && req.query.offset !== '') {
      const parsedOffset = parseNonNegativeIntStrict(req.query.offset, 'offset');
      if (parsedOffset.error) {
        return res.status(400).json({ success: false, message: parsedOffset.error });
      }
      offset = parsedOffset.value;
    }

    const parsedExclude = parseExcludeIds(req.query.exclude_ids);
    if (parsedExclude.error) {
      return res.status(400).json({ success: false, message: parsedExclude.error });
    }
    const excludeIds = parsedExclude.value;

    const refresh = parseBooleanFlag(req.query.refresh);

    let currencyCode = null;
    if (req.query.currency_code !== undefined && req.query.currency_code !== '') {
      const c = String(req.query.currency_code).trim().toUpperCase();
      if (c !== 'AED' && c !== 'INR') {
        return res.status(400).json({
          success: false,
          message: "Invalid currency_code. Allowed values: AED, INR",
        });
      }
      currencyCode = c;
    }

    const { payload, cacheHit } = await getOrComputeRecommendationCache({
      userId,
      currencyCode,
      limit,
      offset,
      excludeIds,
      bypassCache: refresh,
      computeFn: async () => {
        // Prevent double-offsetting when exclude_ids is provided:
        // exclude_ids already removes previously returned pages, so slice from offset 0.
        const hasExcludeIds = excludeIds.length > 0;
        const engineOffset = hasExcludeIds ? 0 : offset;

        const engineResult = await getHybridRecommendations(userId, {
          limit,
          offset: engineOffset,
          excludePropertyIds: excludeIds,
          currencyCode,
        });

        const rankedIds = engineResult.recommendations.map((r) => r.property_id);
        const hydratedMap = await hydratePropertiesForCards(rankedIds, userId);

        const data = engineResult.recommendations
          .map((rec) => {
            const property = hydratedMap.get(Number(rec.property_id));
            if (!property) return null;
            return {
              ...property,
              recommendation_reason: rec.explanation,
              recommendation_source: rec.explanation_source,
              recommendation_score: rec.overall_score,
            };
          })
          .filter(Boolean);

        const consumed = engineResult.recommendations.length;
        const returned = data.length;
        const hasMore = hasExcludeIds
          ? consumed < engineResult.total_eligible
          : engineOffset + consumed < engineResult.total_eligible;
        const remainingEligible = Math.max(
          0,
          engineResult.total_eligible - (engineOffset + consumed)
        );

        return {
          success: true,
          data,
          pagination: {
            limit,
            offset,
            applied_offset: engineOffset,
            excluded_count: excludeIds.length,
            returned,
            has_more: hasMore,
            total_eligible: engineResult.total_eligible,
            remaining_eligible: remainingEligible,
          },
          meta: {
            currency_scope: engineResult.currency_scope,
            refreshed: refresh,
            personalization_enabled: engineResult.meta.personalization_enabled !== false,
            active_feedback_count: engineResult.meta.active_feedback_count || 0,
            available_components: engineResult.meta.available_components,
            inferred_profile_exists: engineResult.meta.inferred_profile_exists,
            inferred_profile_stale: engineResult.meta.inferred_profile_stale,
            anchor_count: engineResult.meta.anchor_count,
            generated_at: engineResult.meta.generated_at,
          },
        };
      },
    });

    return res.json({
      ...payload,
      meta: {
        ...payload.meta,
        refreshed: refresh,
        cache_hit: cacheHit,
      },
    });
  } catch (err) {
    console.error('getRecommendations error:', err);
    return res.status(500).json({
      success: false,
      message: 'Failed to load recommendations',
      error: err.message,
    });
  }
};
