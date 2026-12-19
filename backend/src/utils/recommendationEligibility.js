/**
 * Phase 6 — Hard Eligibility & Must-Have Constraint Evaluator.
 *
 * Rules:
 *   - Only `status = 'active'` properties are eligible.
 *   - Excludes reference property itself, explicit exclusions, and already-favourited properties.
 *   - Keeps AED and INR strictly separated.
 *   - Every explicit Must-have preference is enforced as a hard constraint.
 *   - Multiple Must-have locations, property types, bedrooms, and scenic views use OR semantics.
 *   - Multiple Must-have features use AND semantics (all must be enabled).
 *   - Missing attributes NEVER count as 0 and NEVER satisfy a Must-have requirement.
 *   - Never silently relaxes Must-have rules.
 */

const { EMIRATE_ALIAS_MAP, VALID_EMIRATES } = require('./uaePropertyUtils');
const { RECOMMENDATION_ENGINE_CONFIG } = require('./recommendationEngineConfig');

const VALID_EMIRATE_SET = new Set(VALID_EMIRATES);
const FALSY_FEATURE_VALUES = new Set(['false', '0', 'no', 'n', 'off', 'disabled', 'none', 'null', '']);

function normStr(val) {
  if (val === null || val === undefined) return null;
  const s = String(val).trim().toLowerCase();
  return s.length > 0 ? s : null;
}

function normEmirate(val) {
  const s = normStr(val);
  if (!s) return null;
  if (VALID_EMIRATE_SET.has(s)) return s;
  return EMIRATE_ALIAS_MAP[s] || null;
}

function normPositiveNumber(val) {
  if (val === null || val === undefined || val === '') return null;
  const num = Number(val);
  return Number.isFinite(num) && num > 0 ? num : null;
}

function normNonNegativeNumber(val) {
  if (val === null || val === undefined || val === '') return null;
  const num = Number(val);
  return Number.isFinite(num) && num >= 0 ? num : null;
}

function getCanonicalPropertyType(property) {
  const name = normStr(property?.property_type_name);
  if (name === 'apartment' || name === 'villa' || name === 'plot' || name === 'commercial') {
    return name;
  }
  const cat = normStr(property?.property_category);
  if (cat === 'land') return 'plot';
  if (cat === 'commercial') return 'commercial';
  return name || 'unknown';
}

function getEnabledFeatureSet(property) {
  const set = new Set();
  if (!Array.isArray(property?.features)) return set;
  for (const f of property.features) {
    if (!f) continue;
    const rawName = f.feature_name ?? f.name;
    const rawVal = f.feature_value ?? f.value;
    if (!rawName || rawVal === null || rawVal === undefined) continue;
    if (typeof rawVal === 'boolean' && !rawVal) continue;
    if (typeof rawVal === 'number' && rawVal === 0) continue;
    if (typeof rawVal === 'string' && FALSY_FEATURE_VALUES.has(rawVal.trim().toLowerCase())) continue;
    const key = normStr(rawName);
    if (key) set.add(key);
  }
  return set;
}

function getScenicViewSlugSet(property) {
  const set = new Set();
  if (!Array.isArray(property?.scenic_views)) return set;
  for (const v of property.scenic_views) {
    const slug = normStr(typeof v === 'object' && v !== null ? v.slug : v);
    if (slug) set.add(slug);
  }
  return set;
}

function getScenicViewIdSet(property) {
  const set = new Set();
  if (!Array.isArray(property?.scenic_views)) return set;
  for (const v of property.scenic_views) {
    if (typeof v === 'object' && v !== null && v.id !== undefined && v.id !== null) {
      set.add(Number(v.id));
    }
  }
  return set;
}

/**
 * Determine strict currency scope ('AED' or 'INR') without ever mixing currencies.
 */
function resolveTargetCurrency(preferences, inferredInterests = [], context = {}) {
  const explicitCtx = normStr(context?.currencyCode || context?.currency_code);
  if (explicitCtx === 'aed' || explicitCtx === 'inr') {
    return explicitCtx.toUpperCase();
  }

  const prefCurr = normStr(preferences?.currency_code);
  if (prefCurr === 'aed' || prefCurr === 'inr') {
    return prefCurr.toUpperCase();
  }

  if (Array.isArray(inferredInterests) && inferredInterests.length > 0) {
    const hasBudgetInr = inferredInterests.some((i) => i.dimension === 'budget_inr');
    const hasBudgetAed = inferredInterests.some((i) => i.dimension === 'budget_aed');
    const hasUaeEmirate = inferredInterests.some((i) => i.dimension === 'emirate');
    if (hasBudgetInr && !hasBudgetAed && !hasUaeEmirate) {
      return 'INR';
    }
  }

  return RECOMMENDATION_ENGINE_CONFIG.DEFAULT_CURRENCY_SCOPE;
}

function matchesLocationEntry(property, loc) {
  const propEmirate = normEmirate(property.emirate);
  const locEmirate = normEmirate(loc.emirate);
  if (!propEmirate || !locEmirate || propEmirate !== locEmirate) return false;

  const locCommunity = normStr(loc.community);
  if (!locCommunity) return true; // Emirate-wide preference

  const propCommunity = normStr(property.community);
  return Boolean(propCommunity && propCommunity === locCommunity);
}

function matchesPropertyTypeEntry(property, ptEntry) {
  if (Number(property.property_type_id) !== Number(ptEntry.property_type_id)) return false;

  const reqSubtype = normStr(ptEntry.commercial_subtype);
  if (!reqSubtype) return true; // Any subtype of that type

  const propSubtype = normStr(property.commercial_subtype);
  return Boolean(propSubtype && propSubtype === reqSubtype);
}

function matchesBedroomEntry(property, brEntry) {
  const isReqStudio = Number(brEntry.is_studio) === 1;
  const isPropStudio = Number(property.is_studio) === 1;

  if (isReqStudio) {
    return isPropStudio;
  }

  // Non-studio BR requirement must NEVER match a studio or missing bedrooms
  if (isPropStudio) return false;
  if (property.bedrooms === null || property.bedrooms === undefined || property.bedrooms === '') {
    return false;
  }
  const propBr = Number(property.bedrooms);
  const reqBr = Number(brEntry.bedrooms);
  if (!Number.isFinite(propBr) || !Number.isFinite(reqBr) || propBr <= 0) return false;
  return Math.floor(propBr) === Math.floor(reqBr);
}

function isMustHaveTypeExplicitlyPlot(mustHaveTypes) {
  return mustHaveTypes.some(
    (pt) => normStr(pt.property_type_name) === 'plot' || normStr(pt.property_category) === 'land'
  );
}

function isMustHaveTypeExplicitlyCommercial(mustHaveTypes) {
  return mustHaveTypes.some(
    (pt) =>
      normStr(pt.property_type_name) === 'commercial' ||
      normStr(pt.property_category) === 'commercial'
  );
}

function isMustHaveTypeExplicitlyAptOrComm(mustHaveTypes) {
  return mustHaveTypes.some((pt) => {
    const name = normStr(pt.property_type_name);
    const cat = normStr(pt.property_category);
    return name === 'apartment' || name === 'commercial' || cat === 'commercial';
  });
}

/**
 * Evaluate whether `property` satisfies all hard eligibility constraints and
 * every explicit Must-have preference.
 */
function evaluateCandidateEligibility(
  property,
  {
    preferences = null,
    targetCurrency = 'AED',
    referencePropertyId = null,
    favoritedPropertyIds = new Set(),
    excludePropertyIds = new Set(),
    excludeFavorited = true,
  } = {}
) {
  const reasons = [];
  if (!property) return { eligible: false, reasons: ['missing_property'] };

  const propId = Number(property.id);

  // 1. Active listings only
  if (normStr(property.status) !== 'active') {
    reasons.push('inactive_property');
    return { eligible: false, reasons };
  }

  // 2. Exclude reference property
  if (referencePropertyId !== null && propId === Number(referencePropertyId)) {
    reasons.push('reference_property');
    return { eligible: false, reasons };
  }

  // 3. Explicit exclusions
  if (excludePropertyIds && excludePropertyIds.has(propId)) {
    reasons.push('excluded_property');
    return { eligible: false, reasons };
  }

  // 4. Exclude already-favourited properties from main recommendation feed
  if (excludeFavorited && favoritedPropertyIds && favoritedPropertyIds.has(propId)) {
    reasons.push('already_favorited');
    return { eligible: false, reasons };
  }

  // 5. Strict currency isolation (never mix AED and INR)
  const propCurrency = normStr(property.currency_code)?.toUpperCase() || null;
  if (!propCurrency || propCurrency !== String(targetCurrency).toUpperCase()) {
    reasons.push('currency_mismatch');
    return { eligible: false, reasons };
  }

  // If no explicit preferences exist, base eligibility passes
  if (!preferences) {
    return { eligible: true, reasons: [] };
  }

  const canonicalType = getCanonicalPropertyType(property);
  const isPlot = canonicalType === 'plot';
  const isCommercial = canonicalType === 'commercial';
  const isResidential = canonicalType === 'apartment' || canonicalType === 'villa';
  const propListing = normStr(property.listing_type);

  const locations = Array.isArray(preferences.locations) ? preferences.locations : [];
  const propertyTypes = Array.isArray(preferences.propertyTypes) ? preferences.propertyTypes : [];
  const bedrooms = Array.isArray(preferences.bedrooms) ? preferences.bedrooms : [];
  const features = Array.isArray(preferences.features) ? preferences.features : [];
  const views = Array.isArray(preferences.views) ? preferences.views : [];

  const mustHaveLocations = locations.filter((l) => l.priority === 'must_have');
  const mustHaveTypes = propertyTypes.filter((pt) => pt.priority === 'must_have');
  const mustHaveBedrooms = bedrooms.filter((b) => b.priority === 'must_have');
  const mustHaveFeatures = features.filter((f) => f.priority === 'must_have');
  const mustHaveViews = views.filter((v) => v.priority === 'must_have');

  // 6a. Must-have Listing Type (+ rental_period when rent)
  if (preferences.listing_type && preferences.listing_type_priority === 'must_have') {
    const reqListing = normStr(preferences.listing_type);
    if (!propListing || propListing !== reqListing) {
      reasons.push('must_have_listing_type');
    } else if (reqListing === 'rent' && preferences.rental_period) {
      const reqPeriod = normStr(preferences.rental_period);
      const propPeriod = normStr(property.rental_period);
      if (!propPeriod || propPeriod !== reqPeriod) {
        reasons.push('must_have_rental_period');
      }
    }
  }

  // 6b. Must-have Locations (OR semantics across multiple Must-have entries)
  if (mustHaveLocations.length > 0) {
    const matchedLoc = mustHaveLocations.some((loc) => matchesLocationEntry(property, loc));
    if (!matchedLoc) {
      reasons.push('must_have_location');
    }
  }

  // 6c. Must-have Property Types (OR semantics across multiple Must-have entries)
  if (mustHaveTypes.length > 0) {
    const matchedType = mustHaveTypes.some((pt) => matchesPropertyTypeEntry(property, pt));
    if (!matchedType) {
      reasons.push('must_have_property_type');
    }
  }

  // 6d. Must-have Bedrooms / Studio (OR semantics across multiple Must-have entries)
  if (mustHaveBedrooms.length > 0) {
    if (isResidential) {
      const matchedBr = mustHaveBedrooms.some((b) => matchesBedroomEntry(property, b));
      if (!matchedBr) {
        reasons.push('must_have_bedrooms');
      }
    } else {
      // Allow Plot/Commercial only if explicitly listed in Must-have propertyTypes alongside residential
      const explicitlyAllowed =
        (isPlot && isMustHaveTypeExplicitlyPlot(mustHaveTypes)) ||
        (isCommercial && isMustHaveTypeExplicitlyCommercial(mustHaveTypes));
      if (!explicitlyAllowed) {
        reasons.push('must_have_bedrooms_type_incompatible');
      }
    }
  }

  // 6e. Must-have Budget (strict range; never interpret missing price as 0)
  const hasMinBudget =
    preferences.min_budget_aed !== null && preferences.min_budget_aed !== undefined;
  const hasMaxBudget =
    preferences.max_budget_aed !== null && preferences.max_budget_aed !== undefined;
  if (preferences.budget_priority === 'must_have' && (hasMinBudget || hasMaxBudget)) {
    const price = normPositiveNumber(property.price);
    if (price === null) {
      reasons.push('must_have_budget_missing_price');
    } else {
      if (hasMinBudget && price < Number(preferences.min_budget_aed)) {
        reasons.push('must_have_budget_below_min');
      }
      if (hasMaxBudget && price > Number(preferences.max_budget_aed)) {
        reasons.push('must_have_budget_above_max');
      }
    }
  }

  // 6f. Must-have Minimum Bathrooms
  if (
    preferences.bathrooms_priority === 'must_have' &&
    preferences.min_bathrooms !== null &&
    preferences.min_bathrooms !== undefined
  ) {
    if (isPlot) {
      if (!isMustHaveTypeExplicitlyPlot(mustHaveTypes)) {
        reasons.push('must_have_bathrooms_plot');
      }
    } else {
      const propBath = normNonNegativeNumber(property.bathrooms);
      if (propBath === null || propBath < Number(preferences.min_bathrooms)) {
        reasons.push('must_have_bathrooms');
      }
    }
  }

  // 6g. Must-have Area (BUA strictly for non-Plot; Plot Area strictly for Plot/Villa)
  if (preferences.area_priority === 'must_have') {
    const hasMinBua =
      preferences.min_bua_sqft !== null && preferences.min_bua_sqft !== undefined;
    const hasMaxBua =
      preferences.max_bua_sqft !== null && preferences.max_bua_sqft !== undefined;
    if (hasMinBua || hasMaxBua) {
      if (isPlot) {
        if (!isMustHaveTypeExplicitlyPlot(mustHaveTypes)) {
          reasons.push('must_have_bua_plot');
        }
      } else {
        const bua = normPositiveNumber(property.built_up_area_sqft);
        if (bua === null) {
          reasons.push('must_have_bua_missing');
        } else {
          if (hasMinBua && bua < Number(preferences.min_bua_sqft)) {
            reasons.push('must_have_bua_below_min');
          }
          if (hasMaxBua && bua > Number(preferences.max_bua_sqft)) {
            reasons.push('must_have_bua_above_max');
          }
        }
      }
    }

    const hasMinPlot =
      preferences.min_plot_area_sqft !== null && preferences.min_plot_area_sqft !== undefined;
    const hasMaxPlot =
      preferences.max_plot_area_sqft !== null && preferences.max_plot_area_sqft !== undefined;
    if (hasMinPlot || hasMaxPlot) {
      if (canonicalType === 'apartment' || isCommercial) {
        if (!isMustHaveTypeExplicitlyAptOrComm(mustHaveTypes)) {
          reasons.push('must_have_plot_area_type_incompatible');
        }
      } else {
        const plotArea = normPositiveNumber(property.plot_area_sqft);
        if (plotArea === null) {
          reasons.push('must_have_plot_area_missing');
        } else {
          if (hasMinPlot && plotArea < Number(preferences.min_plot_area_sqft)) {
            reasons.push('must_have_plot_area_below_min');
          }
          if (hasMaxPlot && plotArea > Number(preferences.max_plot_area_sqft)) {
            reasons.push('must_have_plot_area_above_max');
          }
        }
      }
    }
  }

  // 6h. Must-have Furnishing
  if (preferences.furnishing_priority === 'must_have' && preferences.furnishing_status) {
    if (isPlot) {
      if (!isMustHaveTypeExplicitlyPlot(mustHaveTypes)) {
        reasons.push('must_have_furnishing_plot');
      }
    } else {
      const propFurn = normStr(property.furnishing_status);
      if (!propFurn || propFurn !== normStr(preferences.furnishing_status)) {
        reasons.push('must_have_furnishing');
      }
    }
  }

  // 6i. Must-have Maid's room (only enforced when explicitly required = 1)
  if (
    preferences.maids_room_priority === 'must_have' &&
    Number(preferences.maids_room) === 1
  ) {
    if (isResidential) {
      if (Number(property.maids_room) !== 1) {
        reasons.push('must_have_maids_room');
      }
    } else if (
      !(isPlot && isMustHaveTypeExplicitlyPlot(mustHaveTypes)) &&
      !(isCommercial && isMustHaveTypeExplicitlyCommercial(mustHaveTypes))
    ) {
      reasons.push('must_have_maids_room_type_incompatible');
    }
  }

  // 6j. Must-have Parking Spaces
  if (
    preferences.parking_priority === 'must_have' &&
    preferences.min_parking_spaces !== null &&
    preferences.min_parking_spaces !== undefined
  ) {
    if (isPlot) {
      if (!isMustHaveTypeExplicitlyPlot(mustHaveTypes)) {
        reasons.push('must_have_parking_plot');
      }
    } else {
      const parking = normNonNegativeNumber(property.parking_spaces);
      if (parking === null || parking < Number(preferences.min_parking_spaces)) {
        reasons.push('must_have_parking');
      }
    }
  }

  // 6k. Must-have Completion Status
  if (preferences.completion_priority === 'must_have' && preferences.completion_status) {
    const propComp = normStr(property.completion_status);
    if (!propComp || propComp !== normStr(preferences.completion_status)) {
      reasons.push('must_have_completion_status');
    }
  }

  // 6l. Must-have Ownership Type (applicable to Sale listings)
  if (preferences.ownership_priority === 'must_have' && preferences.ownership_type) {
    if (propListing !== 'sale') {
      reasons.push('must_have_ownership_not_sale');
    } else {
      const propOwn = normStr(property.ownership_type);
      if (!propOwn || propOwn !== normStr(preferences.ownership_type)) {
        reasons.push('must_have_ownership_type');
      }
    }
  }

  // 6m. Must-have Features (AND semantics — all must be enabled)
  if (mustHaveFeatures.length > 0) {
    const enabled = getEnabledFeatureSet(property);
    for (const reqFeat of mustHaveFeatures) {
      const key = normStr(reqFeat.feature_name);
      if (!key || !enabled.has(key)) {
        reasons.push(`must_have_feature:${key}`);
        break;
      }
    }
  }

  // 6n. Must-have Scenic Views (OR semantics — at least one must match)
  if (mustHaveViews.length > 0) {
    const propSlugs = getScenicViewSlugSet(property);
    const propIds = getScenicViewIdSet(property);
    const matchedView = mustHaveViews.some((v) => {
      const slug = normStr(v.slug);
      return (slug && propSlugs.has(slug)) || propIds.has(Number(v.view_option_id));
    });
    if (!matchedView) {
      reasons.push('must_have_scenic_view');
    }
  }

  return {
    eligible: reasons.length === 0,
    reasons,
  };
}

module.exports = {
  normStr,
  normEmirate,
  normPositiveNumber,
  normNonNegativeNumber,
  getCanonicalPropertyType,
  getEnabledFeatureSet,
  getScenicViewSlugSet,
  resolveTargetCurrency,
  matchesLocationEntry,
  matchesPropertyTypeEntry,
  matchesBedroomEntry,
  evaluateCandidateEligibility,
};
