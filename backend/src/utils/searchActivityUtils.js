/**
 * Validation and normalization helpers for explicit submitted search & filter activity tracking.
 * Reuses UAE constants and parsers from uaePropertyUtils.js.
 */

const {
  VALID_LISTING_TYPES,
  VALID_RENTAL_PERIODS,
  VALID_COMPLETION_STATUSES,
  VALID_OWNERSHIP_TYPES,
  VALID_COMMERCIAL_SUBTYPES,
  VALID_FURNISHING_STATUSES,
  normalizeEmirate,
  normalizeCurrency,
  parseOptionalBoolean,
  parseOptionalNumber,
  resolveAndValidateViewIds,
} = require('./uaePropertyUtils');

function parseStrictNumeric(raw, fieldName, { max = null, decimals = 2 } = {}) {
  if (raw === undefined) return { present: false, value: undefined };
  if (raw === null || raw === '') return { present: true, value: null };
  if (typeof raw === 'boolean' || typeof raw === 'object') {
    return { error: `Invalid numeric value for ${fieldName}` };
  }
  let num;
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return { present: true, value: null };
    if (!/^\d+(\.\d{1,2})?$/.test(trimmed)) {
      return {
        error: `Invalid ${fieldName}: '${raw}'. Provide a non-negative numeric value without currency symbols or text.`,
      };
    }
    num = Number(trimmed);
  } else if (typeof raw === 'number') {
    num = raw;
  } else {
    return { error: `Invalid numeric value for ${fieldName}` };
  }

  if (!Number.isFinite(num) || num < 0) {
    return { error: `${fieldName} must be a non-negative finite number` };
  }
  if (max !== null && num > max) {
    return { error: `${fieldName} exceeds maximum allowed value (${max})` };
  }
  return { present: true, value: Number(num.toFixed(decimals)) };
}

function parseOptionalEnum(raw, allowed, fieldName) {
  if (raw === undefined) return { present: false, value: undefined };
  if (raw === null || raw === '') return { present: true, value: null };
  const val = String(raw).trim().toLowerCase().replace(/[\s-]+/g, '_');
  if (!allowed.includes(val)) {
    return {
      error: `Invalid ${fieldName} '${raw}'. Allowed values: ${allowed.join(', ')}`,
    };
  }
  return { present: true, value: val };
}

function sanitizeExtraFilters(raw) {
  if (raw === undefined || raw === null) return null;
  if (typeof raw !== 'object' || Array.isArray(raw)) {
    return { error: 'extra_filters must be a plain object' };
  }
  const allowed = {};
  if (raw.sort !== undefined && raw.sort !== null && String(raw.sort).trim() !== '') {
    allowed.sort = String(raw.sort).trim().slice(0, 40);
  }
  if (raw.city !== undefined && raw.city !== null && String(raw.city).trim() !== '') {
    allowed.city = String(raw.city).trim().slice(0, 100);
  }
  if (raw.source !== undefined && raw.source !== null && String(raw.source).trim() !== '') {
    allowed.source = String(raw.source).trim().slice(0, 40);
  }
  return { value: Object.keys(allowed).length > 0 ? allowed : null };
}

/**
 * Validates and normalizes POST /api/recommendations/activity/search request body.
 * Never reads `user_id` from client payload.
 */
async function parseAndValidateSearchActivity(body, dbPool) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { error: 'Request body must be a JSON object' };
  }

  // Search query text
  let searchQuery = null;
  if (body.search_query !== undefined && body.search_query !== null) {
    const trimmed = String(body.search_query).trim();
    if (trimmed.length > 255) {
      return { error: 'search_query cannot exceed 255 characters' };
    }
    searchQuery = trimmed || null;
  }

  // Emirate & community
  const emCheck = normalizeEmirate(body.emirate);
  if (emCheck.error) return { error: emCheck.error };
  const emirate = emCheck.present ? emCheck.value : null;

  let community = null;
  if (body.community !== undefined && body.community !== null) {
    const trimmed = String(body.community).trim();
    if (trimmed.length > 150) {
      return { error: 'community cannot exceed 150 characters' };
    }
    community = trimmed || null;
  }

  // Enums
  const ltCheck = parseOptionalEnum(body.listing_type, VALID_LISTING_TYPES, 'listing_type');
  if (ltCheck.error) return { error: ltCheck.error };
  const listingType = ltCheck.present ? ltCheck.value : null;

  const rpCheck = parseOptionalEnum(body.rental_period, VALID_RENTAL_PERIODS, 'rental_period');
  if (rpCheck.error) return { error: rpCheck.error };
  const rentalPeriod = rpCheck.present ? rpCheck.value : null;

  const otCheck = parseOptionalEnum(body.ownership_type, VALID_OWNERSHIP_TYPES, 'ownership_type');
  if (otCheck.error) return { error: otCheck.error };
  const ownershipType = otCheck.present ? otCheck.value : null;

  const csCheck = parseOptionalEnum(body.completion_status, VALID_COMPLETION_STATUSES, 'completion_status');
  if (csCheck.error) return { error: csCheck.error };
  const completionStatus = csCheck.present ? csCheck.value : null;

  const fsCheck = parseOptionalEnum(body.furnishing_status, VALID_FURNISHING_STATUSES, 'furnishing_status');
  if (fsCheck.error) return { error: fsCheck.error };
  const furnishingStatus = fsCheck.present ? fsCheck.value : null;

  const subCheck = parseOptionalEnum(body.commercial_subtype, VALID_COMMERCIAL_SUBTYPES, 'commercial_subtype');
  if (subCheck.error) return { error: subCheck.error };
  const commercialSubtype = subCheck.present ? subCheck.value : null;

  if (listingType === 'sale' && rentalPeriod !== null) {
    return { error: 'rental_period cannot be specified when listing_type is sale' };
  }
  if (listingType === 'rent' && ownershipType !== null) {
    return { error: 'ownership_type cannot be specified when listing_type is rent' };
  }

  // Currency
  const rawCurrency = body.currency_code !== undefined ? body.currency_code : body.currency;
  const curCheck = normalizeCurrency(rawCurrency);
  if (curCheck.error) return { error: curCheck.error };
  const currencyCode = curCheck.present ? curCheck.value : null;

  // Property type lookup against active DB rows
  let propertyTypeId = null;
  let resolvedTypeName = null;
  const rawTypeId = body.property_type_id;
  const rawTypeName = body.property_type;

  if (
    (rawTypeId !== undefined && rawTypeId !== null && rawTypeId !== '') ||
    (rawTypeName !== undefined && rawTypeName !== null && String(rawTypeName).trim() !== '')
  ) {
    const [activeTypes] = await dbPool.query(
      'SELECT id, name FROM property_types WHERE is_active = 1'
    );
    let matched = null;
    if (rawTypeId !== undefined && rawTypeId !== null && rawTypeId !== '') {
      const idNum = Number(rawTypeId);
      if (!Number.isInteger(idNum) || idNum <= 0) {
        return { error: `Invalid property_type_id '${rawTypeId}'` };
      }
      matched = activeTypes.find((pt) => Number(pt.id) === idNum);
    } else {
      const token = String(rawTypeName).trim().toLowerCase();
      matched = activeTypes.find((pt) => String(pt.name).trim().toLowerCase() === token);
    }
    if (!matched) {
      return { error: 'Invalid or inactive property type specified' };
    }
    propertyTypeId = Number(matched.id);
    resolvedTypeName = String(matched.name).trim().toLowerCase();
  }

  if (commercialSubtype && resolvedTypeName && resolvedTypeName !== 'commercial') {
    return {
      error: `commercial_subtype '${commercialSubtype}' is only valid for Commercial property type`,
    };
  }

  // Price bounds
  const rawMinPrice = body.min_price !== undefined ? body.min_price : body.minPrice;
  const rawMaxPrice = body.max_price !== undefined ? body.max_price : body.maxPrice;
  const minPriceCheck = parseStrictNumeric(rawMinPrice, 'min_price', { max: 999999999999 });
  if (minPriceCheck.error) return { error: minPriceCheck.error };
  const maxPriceCheck = parseStrictNumeric(rawMaxPrice, 'max_price', { max: 999999999999 });
  if (maxPriceCheck.error) return { error: maxPriceCheck.error };
  const minPrice = minPriceCheck.present ? minPriceCheck.value : null;
  const maxPrice = maxPriceCheck.present ? maxPriceCheck.value : null;
  if (minPrice !== null && maxPrice !== null && minPrice > maxPrice) {
    return { error: 'min_price cannot be greater than max_price' };
  }

  // Studio & Bedrooms
  const studioCheck = parseOptionalBoolean(body.is_studio, 'is_studio');
  if (studioCheck.error) return { error: studioCheck.error };
  const isStudio = studioCheck.present ? studioCheck.value : null;

  const bedsCheck = parseOptionalNumber(body.bedrooms, 'bedrooms', { integer: true, min: 0, max: 20 });
  if (bedsCheck.error) return { error: bedsCheck.error };
  const bedrooms = bedsCheck.present ? bedsCheck.value : null;

  const rawMinBeds = body.min_bedrooms !== undefined ? body.min_bedrooms : body.minBedrooms;
  const minBedsCheck = parseOptionalNumber(rawMinBeds, 'min_bedrooms', { integer: true, min: 0, max: 20 });
  if (minBedsCheck.error) return { error: minBedsCheck.error };
  const minBedrooms = minBedsCheck.present ? minBedsCheck.value : null;

  if (isStudio === 1 && ((bedrooms !== null && bedrooms > 0) || (minBedrooms !== null && minBedrooms > 0))) {
    return { error: 'Studio (is_studio: true) cannot be combined with a positive bedrooms or min_bedrooms filter' };
  }

  // Bathrooms, Parking, Maid's room
  const rawBaths = body.min_bathrooms !== undefined ? body.min_bathrooms : body.bathrooms;
  const bathCheck = parseOptionalNumber(rawBaths, 'min_bathrooms', { integer: true, min: 0, max: 50 });
  if (bathCheck.error) return { error: bathCheck.error };
  const minBathrooms = bathCheck.present ? bathCheck.value : null;

  const rawParking = body.min_parking_spaces !== undefined ? body.min_parking_spaces : body.parking_spaces;
  const parkCheck = parseOptionalNumber(rawParking, 'min_parking_spaces', { integer: true, min: 0, max: 50 });
  if (parkCheck.error) return { error: parkCheck.error };
  const minParkingSpaces = parkCheck.present ? parkCheck.value : null;

  const maidsCheck = parseOptionalBoolean(body.maids_room, 'maids_room');
  if (maidsCheck.error) return { error: maidsCheck.error };
  const maidsRoom = maidsCheck.present ? maidsCheck.value : null;

  // Area ranges
  const rawMinBua = body.min_bua_sqft !== undefined ? body.min_bua_sqft : body.minBua;
  const rawMaxBua = body.max_bua_sqft !== undefined ? body.max_bua_sqft : body.maxBua;
  const minBuaCheck = parseOptionalNumber(rawMinBua, 'min_bua_sqft', { integer: true, min: 0, max: 10000000 });
  if (minBuaCheck.error) return { error: minBuaCheck.error };
  const maxBuaCheck = parseOptionalNumber(rawMaxBua, 'max_bua_sqft', { integer: true, min: 0, max: 10000000 });
  if (maxBuaCheck.error) return { error: maxBuaCheck.error };
  const minBuaSqft = minBuaCheck.present ? minBuaCheck.value : null;
  const maxBuaSqft = maxBuaCheck.present ? maxBuaCheck.value : null;
  if (minBuaSqft !== null && maxBuaSqft !== null && minBuaSqft > maxBuaSqft) {
    return { error: 'min_bua_sqft cannot be greater than max_bua_sqft' };
  }

  const rawMinPlot = body.min_plot_area_sqft !== undefined ? body.min_plot_area_sqft : body.minPlotArea;
  const rawMaxPlot = body.max_plot_area_sqft !== undefined ? body.max_plot_area_sqft : body.maxPlotArea;
  const minPlotCheck = parseOptionalNumber(rawMinPlot, 'min_plot_area_sqft', { integer: true, min: 0, max: 100000000 });
  if (minPlotCheck.error) return { error: minPlotCheck.error };
  const maxPlotCheck = parseOptionalNumber(rawMaxPlot, 'max_plot_area_sqft', { integer: true, min: 0, max: 100000000 });
  if (maxPlotCheck.error) return { error: maxPlotCheck.error };
  const minPlotAreaSqft = minPlotCheck.present ? minPlotCheck.value : null;
  const maxPlotAreaSqft = maxPlotCheck.present ? maxPlotCheck.value : null;
  if (minPlotAreaSqft !== null && maxPlotAreaSqft !== null && minPlotAreaSqft > maxPlotAreaSqft) {
    return { error: 'min_plot_area_sqft cannot be greater than max_plot_area_sqft' };
  }

  // Scenic views validated against active DB rows
  const rawViews = body.view_ids !== undefined ? body.view_ids : body.views;
  let viewIds = null;
  if (rawViews !== undefined && rawViews !== null) {
    const viewCheck = await resolveAndValidateViewIds(dbPool, { view_ids: rawViews });
    if (viewCheck.error) return { error: viewCheck.error };
    viewIds = viewCheck.viewIds.length > 0 ? viewCheck.viewIds : null;
  }

  // Allowlisted extra filters (city for legacy INR, sort, source)
  const extraResult = sanitizeExtraFilters(body.extra_filters);
  if (extraResult && extraResult.error) return { error: extraResult.error };
  const extraFilters = extraResult ? extraResult.value : null;

  // Result count (0 is explicitly valid)
  let resultCount = 0;
  if (body.result_count !== undefined && body.result_count !== null && body.result_count !== '') {
    const rc = Number(body.result_count);
    if (!Number.isInteger(rc) || rc < 0) {
      return { error: 'result_count must be a non-negative integer' };
    }
    resultCount = rc;
  }

  // Require at least one actual search criterion or search text
  const hasAnyCriterion = Boolean(
    searchQuery ||
    emirate ||
    community ||
    listingType ||
    rentalPeriod ||
    propertyTypeId ||
    commercialSubtype ||
    currencyCode ||
    minPrice !== null ||
    maxPrice !== null ||
    isStudio !== null ||
    bedrooms !== null ||
    minBedrooms !== null ||
    minBathrooms !== null ||
    minBuaSqft !== null ||
    maxBuaSqft !== null ||
    minPlotAreaSqft !== null ||
    maxPlotAreaSqft !== null ||
    completionStatus ||
    ownershipType ||
    furnishingStatus ||
    maidsRoom !== null ||
    minParkingSpaces !== null ||
    (viewIds && viewIds.length > 0) ||
    (extraFilters && extraFilters.city)
  );

  if (!hasAnyCriterion) {
    return { error: 'At least one search query or filter criterion is required to record search activity' };
  }

  return {
    data: {
      search_query: searchQuery,
      emirate,
      community,
      listing_type: listingType,
      rental_period: rentalPeriod,
      property_type_id: propertyTypeId,
      commercial_subtype: commercialSubtype,
      currency_code: currencyCode,
      min_price: minPrice,
      max_price: maxPrice,
      is_studio: isStudio,
      bedrooms,
      min_bedrooms: minBedrooms,
      min_bathrooms: minBathrooms,
      min_bua_sqft: minBuaSqft,
      max_bua_sqft: maxBuaSqft,
      min_plot_area_sqft: minPlotAreaSqft,
      max_plot_area_sqft: maxPlotAreaSqft,
      completion_status: completionStatus,
      ownership_type: ownershipType,
      furnishing_status: furnishingStatus,
      maids_room: maidsRoom,
      min_parking_spaces: minParkingSpaces,
      view_ids_json: viewIds ? JSON.stringify(viewIds) : null,
      extra_filters_json: extraFilters ? JSON.stringify(extraFilters) : null,
      result_count: resultCount,
    },
  };
}

module.exports = {
  parseAndValidateSearchActivity,
};
