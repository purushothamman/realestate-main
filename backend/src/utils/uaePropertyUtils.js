/**
 * Shared UAE Property Model constants, validators, canonical feature rules,
 * and formatting helpers (for notification prose ONLY — API `price` is always numeric).
 */

const VALID_CURRENCIES = ['AED', 'INR'];
const VALID_LISTING_TYPES = ['sale', 'rent'];
const VALID_RENTAL_PERIODS = ['monthly', 'yearly'];
const VALID_CHEQUE_COUNTS = [1, 2, 4, 6, 12];
const VALID_COMPLETION_STATUSES = ['ready', 'off_plan'];
const VALID_OWNERSHIP_TYPES = ['freehold', 'leasehold'];
const VALID_COMMERCIAL_SUBTYPES = ['office', 'shop', 'warehouse', 'showroom'];
const VALID_FURNISHING_STATUSES = [
  'unfurnished',
  'semi_furnished',
  'furnished',
  'bare_shell',
  'warm_shell',
];
const VALID_POSSESSION_STATUSES = ['ready_to_move', 'under_construction'];

const VALID_EMIRATES = [
  'abu_dhabi',
  'dubai',
  'sharjah',
  'ajman',
  'umm_al_quwain',
  'ras_al_khaimah',
  'fujairah',
];

const EMIRATE_LABELS = {
  abu_dhabi: 'Abu Dhabi',
  dubai: 'Dubai',
  sharjah: 'Sharjah',
  ajman: 'Ajman',
  umm_al_quwain: 'Umm Al Quwain',
  ras_al_khaimah: 'Ras Al Khaimah',
  fujairah: 'Fujairah',
};

// Map display names or aliases -> canonical emirate enum slug
const EMIRATE_ALIAS_MAP = {
  'abu dhabi': 'abu_dhabi',
  'abu_dhabi': 'abu_dhabi',
  'abu-dhabi': 'abu_dhabi',
  dubai: 'dubai',
  sharjah: 'sharjah',
  ajman: 'ajman',
  'umm al quwain': 'umm_al_quwain',
  'umm_al_quwain': 'umm_al_quwain',
  'umm-al-quwain': 'umm_al_quwain',
  'umm al-quwain': 'umm_al_quwain',
  'ras al khaimah': 'ras_al_khaimah',
  'ras_al_khaimah': 'ras_al_khaimah',
  'ras-al-khaimah': 'ras_al_khaimah',
  rak: 'ras_al_khaimah',
  fujairah: 'fujairah',
};

// Canonical feature keys by property type & commercial subtype (includes legacy keys for backward compatibility)
const COMMON_BUILT_FEATURES = new Set([
  'wifi',
  'internet',
  'broadband_internet',
  'parking',
  'covered_parking',
  'visitor_parking',
  'security',
  'cctv',
  'concierge',
  'central_ac',
  'chiller_free',
  'power_backup',
  'fire_fighting_system',
  'fire_sprinkler_system',
  'maintenance_staff',
  'waste_disposal',
  'lift',
  'elevator',
  'service_elevator',
  'intercom',
  'smart_home',
  'water_connection',
  'electricity_connection',
]);

const RESIDENTIAL_FEATURES = new Set([
  ...COMMON_BUILT_FEATURES,
  'gym',
  'shared_gym',
  'pool',
  'shared_pool',
  'shared_spa',
  'garden',
  'balcony',
  'built_in_wardrobes',
  'walk_in_closet',
  'kitchen_appliances',
  'study_room',
  'storage_room',
  'laundry_room',
  'pets_allowed',
  'childrens_play_area',
  'bbq_area',
  'barbeque_area',
  'lobby_in_building',
  'clubhouse',
  'maid_service',
  'sauna',
  'steam_room',
  'jacuzzi',
]);

const APARTMENT_FEATURES = new Set([...RESIDENTIAL_FEATURES]);

const VILLA_FEATURES = new Set([
  ...RESIDENTIAL_FEATURES,
  'private_garden',
  'private_pool',
  'private_gym',
  'private_jacuzzi',
  'drivers_room',
  'garage',
  'courtyard',
]);

const PLOT_FEATURES = new Set([
  'plot_length_ft',
  'plot_width_ft',
  'road_width_ft',
  'boundary_wall',
  'corner_plot',
  'zoning_type',
  'permitted_height',
  'gfa_sqft',
  'far_ratio',
  'utilities_available',
  'water_connection',
  'electricity_connection',
  'sewage_connection',
  'paved_road_access',
  'security',
  'parking',
  'garden',
]);

const COMMERCIAL_COMMON_FEATURES = new Set([
  ...COMMON_BUILT_FEATURES,
  'pantry',
  'reception_area',
  'conference_room',
  'meeting_rooms',
  'washroom_attached',
  'storage_room',
  'corner_unit',
  'main_road_facing',
  'street_facing',
  'power_load_kw',
]);

const COMMERCIAL_SUBTYPE_FEATURES = {
  office: new Set([
    ...COMMERCIAL_COMMON_FEATURES,
    'fitout_status',
    'cabins',
    'workstations',
    'raised_flooring',
    'server_room',
    'lobby_in_building',
  ]),
  shop: new Set([
    ...COMMERCIAL_COMMON_FEATURES,
    'frontage_ft',
    'mezzanine_available',
    'food_beverage_approved',
    'grease_trap',
    'exhaust_system',
    'mall_facing',
    'display_windows',
  ]),
  warehouse: new Set([
    ...COMMERCIAL_COMMON_FEATURES,
    'ceiling_height_ft',
    'eaves_height_ft',
    'loading_bays',
    'insulated',
    'office_space_included',
    'truck_access',
    'cold_storage',
    'racking_available',
    'three_phase_power',
    'loading_access',
  ]),
  showroom: new Set([
    ...COMMERCIAL_COMMON_FEATURES,
    'frontage_ft',
    'ceiling_height_ft',
    'mezzanine_available',
    'glass_facade',
    'display_windows',
  ]),
};

function normalizeEmirate(raw) {
  if (raw === undefined) return { present: false, value: undefined };
  if (raw === null || raw === '') return { present: true, value: null };
  const cleaned = String(raw).trim().toLowerCase().replace(/\s+/g, ' ');
  if (!cleaned) return { present: true, value: null };
  const mapped = EMIRATE_ALIAS_MAP[cleaned];
  if (!mapped) {
    return {
      error: `Invalid emirate '${raw}'. Allowed values: ${VALID_EMIRATES.join(', ')}`,
    };
  }
  return { present: true, value: mapped };
}

function normalizeCurrency(raw) {
  if (raw === undefined) return { present: false, value: undefined };
  if (raw === null || raw === '') return { present: true, value: null };
  const val = String(raw).trim().toUpperCase();
  if (!VALID_CURRENCIES.includes(val)) {
    return {
      error: `Invalid currency_code '${raw}'. Allowed values: ${VALID_CURRENCIES.join(', ')}`,
    };
  }
  return { present: true, value: val };
}

function parseOptionalBoolean(raw, fieldName) {
  if (raw === undefined) return { present: false, value: undefined };
  if (raw === null || raw === '') return { present: true, value: null };
  if (typeof raw === 'boolean') return { present: true, value: raw ? 1 : 0 };
  if (raw === 1 || raw === 0) return { present: true, value: raw };
  const str = String(raw).trim().toLowerCase();
  if (['true', '1', 'yes'].includes(str)) return { present: true, value: 1 };
  if (['false', '0', 'no'].includes(str)) return { present: true, value: 0 };
  return { error: `Invalid boolean value for ${fieldName}` };
}

function parseOptionalNumber(
  raw,
  fieldName,
  { integer = true, min = 0, max = null, zeroAsNull = false, decimals = 2 } = {}
) {
  if (raw === undefined) return { present: false, value: undefined };
  if (raw === null || raw === '') return { present: true, value: null };
  const cleaned = typeof raw === 'string' ? raw.replace(/,/g, '').trim() : raw;
  if (cleaned === '') return { present: true, value: null };
  const num = Number(cleaned);
  if (!Number.isFinite(num)) {
    return { error: `Invalid numeric value for ${fieldName}` };
  }
  if (integer && !Number.isInteger(num)) {
    return { error: `${fieldName} must be an integer` };
  }
  const normalized = integer ? num : Number(num.toFixed(decimals));
  if (zeroAsNull && normalized === 0) {
    return { present: true, value: null };
  }
  if (min !== null && normalized < min) {
    return { error: `${fieldName} must be at least ${min}` };
  }
  if (max !== null && normalized > max) {
    return { error: `${fieldName} must be at most ${max}` };
  }
  return { present: true, value: normalized };
}

function parseOptionalEnum(raw, fieldName, allowed) {
  if (raw === undefined) return { present: false, value: undefined };
  if (raw === null || raw === '') return { present: true, value: null };
  const val = String(raw).trim().toLowerCase();
  if (!val) return { present: true, value: null };
  if (!allowed.includes(val)) {
    return { error: `Invalid ${fieldName}. Allowed values: ${allowed.join(', ')}` };
  }
  return { present: true, value: val };
}

function parseOptionalString(raw, fieldName, maxLen = 100) {
  if (raw === undefined) return { present: false, value: undefined };
  if (raw === null) return { present: true, value: null };
  const val = String(raw).trim();
  if (!val) return { present: true, value: null };
  if (val.length > maxLen) {
    return { error: `${fieldName} must not exceed ${maxLen} characters` };
  }
  return { present: true, value: val };
}

function parseOptionalUrl(raw, fieldName, maxLen = 500) {
  const strRes = parseOptionalString(raw, fieldName, maxLen);
  if (strRes.error || !strRes.present || strRes.value === null) return strRes;
  if (!/^https?:\/\/\S+$/i.test(strRes.value)) {
    return { error: `${fieldName} must be a valid http(s) URL` };
  }
  return strRes;
}

function parseOptionalMakani(raw) {
  const strRes = parseOptionalString(raw, 'makani_number', 20);
  if (strRes.error || !strRes.present || strRes.value === null) return strRes;
  if (!/^[0-9\s-]{5,20}$/.test(strRes.value)) {
    return { error: 'makani_number must contain only digits (spaces/hyphens allowed)' };
  }
  return strRes;
}

function toNumericPrice(raw) {
  if (raw === null || raw === undefined || raw === '') return null;
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? raw : null;
  }
  if (typeof raw !== 'string') return null;
  const cleaned = raw.replace(/,/g, '').trim();
  if (!cleaned || !/^-?\d+(\.\d+)?$/.test(cleaned)) return null;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

/**
 * Formats a human-readable amount for notification prose ONLY.
 * Never use this to format API `price` fields (which must remain numeric alongside `currency_code`).
 */
function formatNotificationAmount(amount, currencyCode, listingType, rentalPeriod) {
  const num = toNumericPrice(amount);
  if (num === null || num <= 0) return null;
  const currency = String(currencyCode || 'AED').trim().toUpperCase();
  const base =
    currency === 'INR'
      ? `₹${Math.round(num).toLocaleString('en-IN')}`
      : `${currency} ${Math.round(num).toLocaleString('en-US')}`;

  if (String(listingType || '').toLowerCase() === 'rent') {
    const period = String(rentalPeriod || '').toLowerCase();
    if (period === 'yearly') return `${base}/year`;
    if (period === 'monthly') return `${base}/month`;
    if (currency === 'INR') return `${base}/month`;
  }
  return base;
}

function dedupeFeatures(features = []) {
  if (!Array.isArray(features)) return [];
  const map = new Map();
  for (const f of features) {
    if (!f || !f.name) continue;
    const cleanName = String(f.name).trim().toLowerCase();
    if (!cleanName) continue;
    map.set(cleanName, {
      name: cleanName,
      value: f.value !== undefined && f.value !== null ? String(f.value).trim() : null,
    });
  }
  return Array.from(map.values());
}

/**
 * Validates canonical UAE feature keys against property type and commercial subtype.
 */
function validateFeaturesForProperty(features, propertyTypeName, commercialSubtype) {
  if (features === undefined) return { present: false, features: [] };
  if (!Array.isArray(features)) {
    return { error: 'features must be an array of { name, value } objects' };
  }

  const deduped = dedupeFeatures(features);
  const typeKey = String(propertyTypeName || '').trim().toLowerCase();
  const subKey = String(commercialSubtype || '').trim().toLowerCase();

  let allowedSet = null;
  if (typeKey === 'apartment') {
    allowedSet = APARTMENT_FEATURES;
  } else if (typeKey === 'villa') {
    allowedSet = VILLA_FEATURES;
  } else if (typeKey === 'plot') {
    allowedSet = PLOT_FEATURES;
  } else if (typeKey === 'commercial') {
    allowedSet =
      subKey && COMMERCIAL_SUBTYPE_FEATURES[subKey]
        ? COMMERCIAL_SUBTYPE_FEATURES[subKey]
        : COMMERCIAL_COMMON_FEATURES;
  }

  if (allowedSet) {
    for (const feat of deduped) {
      if (!allowedSet.has(feat.name)) {
        const contextLabel =
          typeKey === 'commercial' && subKey ? `commercial (${subKey})` : typeKey || 'this property type';
        return {
          error: `Feature '${feat.name}' is not valid for ${contextLabel}`,
        };
      }
    }
  }

  return { present: true, features: deduped };
}

/**
 * Parses and validates all property specifications + UAE fields,
 * including cross-field compatibility checks for create and partial update.
 */
function parseAndValidatePropertyFields(body = {}, context = {}) {
  const {
    isUpdate = false,
    propertyTypeName = '',
    listingType = 'sale',
    existingRow = null,
  } = context;

  const maxYear = new Date().getFullYear();

  const rawCurrency = body.currency_code !== undefined ? body.currency_code : body.currency;
  const checks = {
    currency_code: normalizeCurrency(rawCurrency),
    rental_period: parseOptionalEnum(body.rental_period, 'rental_period', VALID_RENTAL_PERIODS),
    security_deposit_aed: parseOptionalNumber(body.security_deposit_aed, 'security_deposit_aed', {
      integer: false,
      min: 0,
      decimals: 2,
    }),
    number_of_cheques: parseOptionalNumber(body.number_of_cheques, 'number_of_cheques', {
      integer: true,
      min: 1,
      max: 12,
    }),
    agency_fee_aed: parseOptionalNumber(body.agency_fee_aed, 'agency_fee_aed', {
      integer: false,
      min: 0,
      decimals: 2,
    }),
    area_sqft: parseOptionalNumber(body.area_sqft, 'area_sqft', {
      integer: false,
      min: 0,
      zeroAsNull: true,
      decimals: 0,
    }),
    carpet_area_sqft: parseOptionalNumber(body.carpet_area_sqft, 'carpet_area_sqft', {
      integer: false,
      min: 0,
      zeroAsNull: true,
      decimals: 0,
    }),
    built_up_area_sqft: parseOptionalNumber(
      body.built_up_area_sqft !== undefined ? body.built_up_area_sqft : body.bua_sqft,
      'built_up_area_sqft',
      { integer: false, min: 0, zeroAsNull: true, decimals: 0 }
    ),
    plot_area_sqft: parseOptionalNumber(body.plot_area_sqft, 'plot_area_sqft', {
      integer: false,
      min: 0,
      zeroAsNull: true,
      decimals: 0,
    }),
    bedrooms: parseOptionalNumber(body.bedrooms, 'bedrooms', { integer: true, min: 0, max: 50 }),
    is_studio: parseOptionalBoolean(body.is_studio, 'is_studio'),
    maids_room: parseOptionalBoolean(body.maids_room, 'maids_room'),
    bathrooms: parseOptionalNumber(body.bathrooms, 'bathrooms', { integer: true, min: 0, max: 50 }),
    balconies: parseOptionalNumber(body.balconies, 'balconies', { integer: true, min: 0, max: 50 }),
    furnishing_status: parseOptionalEnum(
      body.furnishing_status,
      'furnishing_status',
      VALID_FURNISHING_STATUSES
    ),
    year_built: parseOptionalNumber(
      body.year_built !== undefined ? body.year_built : body.built_year,
      'year_built',
      { integer: true, min: 1800, max: maxYear }
    ),
    floor_number: parseOptionalNumber(body.floor_number, 'floor_number', {
      integer: true,
      min: -10,
      max: 300,
    }),
    total_floors: parseOptionalNumber(body.total_floors, 'total_floors', {
      integer: true,
      min: 0,
      max: 300,
    }),
    parking_spaces: parseOptionalNumber(body.parking_spaces, 'parking_spaces', {
      integer: true,
      min: 0,
      max: 100,
    }),
    facing: parseOptionalString(body.facing, 'facing', 30),
    possession_status: parseOptionalEnum(
      body.possession_status,
      'possession_status',
      VALID_POSSESSION_STATUSES
    ),
    emirate: normalizeEmirate(body.emirate),
    community: parseOptionalString(body.community, 'community', 150),
    building_name: parseOptionalString(body.building_name, 'building_name', 150),
    makani_number: parseOptionalMakani(body.makani_number),
    completion_status: parseOptionalEnum(
      body.completion_status,
      'completion_status',
      VALID_COMPLETION_STATUSES
    ),
    handover_date: parseOptionalString(body.handover_date, 'handover_date', 20),
    payment_plan: parseOptionalString(body.payment_plan, 'payment_plan', 100),
    ownership_type: parseOptionalEnum(
      body.ownership_type,
      'ownership_type',
      VALID_OWNERSHIP_TYPES
    ),
    rera_permit_number: parseOptionalString(body.rera_permit_number, 'rera_permit_number', 60),
    trakheesi_qr_url: parseOptionalUrl(body.trakheesi_qr_url, 'trakheesi_qr_url', 500),
    service_charge_aed_per_sqft_year: parseOptionalNumber(
      body.service_charge_aed_per_sqft_year,
      'service_charge_aed_per_sqft_year',
      { integer: false, min: 0, decimals: 2 }
    ),
    commercial_subtype: parseOptionalEnum(
      body.commercial_subtype,
      'commercial_subtype',
      VALID_COMMERCIAL_SUBTYPES
    ),
  };

  for (const result of Object.values(checks)) {
    if (result.error) return { error: result.error };
  }

  // Validate number_of_cheques against allowed set: 1, 2, 4, 6, 12
  if (
    checks.number_of_cheques.present &&
    checks.number_of_cheques.value !== null &&
    !VALID_CHEQUE_COUNTS.includes(checks.number_of_cheques.value)
  ) {
    return {
      error: `number_of_cheques must be one of: ${VALID_CHEQUE_COUNTS.join(', ')}`,
    };
  }

  // Enforce UAE launch currency rule:
  // - New properties must use AED (reject explicit INR or other non-AED currency on create).
  // - Existing legacy INR properties retain INR on update; AED properties cannot be switched to INR.
  if (!isUpdate) {
    if (checks.currency_code.present && checks.currency_code.value !== null && checks.currency_code.value !== 'AED') {
      return { error: "New properties must use currency_code 'AED'" };
    }
  } else if (
    checks.currency_code.present &&
    checks.currency_code.value === 'INR' &&
    existingRow &&
    existingRow.currency_code !== 'INR'
  ) {
    return { error: "Cannot change an AED property's currency_code to 'INR'" };
  }

  // Compute effective values (merging incoming fields over existingRow on partial updates)
  const eff = (col, fallback = null) => {
    if (checks[col]?.present) return checks[col].value;
    if (isUpdate && existingRow && existingRow[col] !== undefined) return existingRow[col];
    return fallback;
  };

  const effectiveCurrency =
    eff('currency_code', isUpdate ? existingRow?.currency_code || 'AED' : 'AED') || 'AED';
  const isUaeListing = effectiveCurrency === 'AED';
  const typeKey = String(propertyTypeName || '').trim().toLowerCase();
  const isPlot = typeKey === 'plot';
  const isCommercial = typeKey === 'commercial';
  const isResidential = typeKey === 'apartment' || typeKey === 'villa';
  const isRent = listingType === 'rent';
  const isSale = listingType === 'sale';

  const effEmirate = eff('emirate');
  const effCommunity = eff('community');
  const effRentalPeriod = eff('rental_period');
  const effSecurityDeposit = eff('security_deposit_aed');
  const effCheques = eff('number_of_cheques');
  const effAgencyFee = eff('agency_fee_aed');
  const effIsStudio = eff('is_studio');
  const effBedrooms = eff('bedrooms');
  const effMaidsRoom = eff('maids_room');
  const effCompletion = eff('completion_status');
  const effHandover = eff('handover_date');
  const effPaymentPlan = eff('payment_plan');
  const effOwnership = eff('ownership_type');
  const effCommercialSubtype = eff('commercial_subtype');
  const effFloor = eff('floor_number');
  const effTotalFloors = eff('total_floors');

  // 1. UAE Location requirements on create (and cannot null out required UAE location on UAE updates)
  if (isUaeListing) {
    if (!isUpdate && !effEmirate) {
      return { error: 'emirate is required for new UAE listings' };
    }
    if (!isUpdate && !effCommunity) {
      return { error: 'community is required for new UAE listings' };
    }
    if (isUpdate && checks.emirate.present && checks.emirate.value === null) {
      return { error: 'emirate cannot be null for UAE listings' };
    }
    if (isUpdate && checks.community.present && checks.community.value === null) {
      return { error: 'community cannot be null for UAE listings' };
    }
  }

  // 2. Listing type <-> Rental / Ownership rules
  if (isRent) {
    if (isUaeListing && !effRentalPeriod) {
      return { error: "rental_period ('monthly' or 'yearly') is required for UAE rent listings" };
    }
    if (checks.ownership_type.present && checks.ownership_type.value !== null) {
      return { error: 'ownership_type applies only to sale listings' };
    }
  }

  if (isSale) {
    if (checks.rental_period.present && checks.rental_period.value !== null) {
      return { error: 'rental_period must be null for sale listings' };
    }
    if (checks.security_deposit_aed.present && checks.security_deposit_aed.value !== null) {
      return { error: 'security_deposit_aed applies only to rent listings' };
    }
    if (checks.number_of_cheques.present && checks.number_of_cheques.value !== null) {
      return { error: 'number_of_cheques applies only to rent listings' };
    }
    if (checks.agency_fee_aed.present && checks.agency_fee_aed.value !== null) {
      return { error: 'agency_fee_aed applies only to rent listings' };
    }
  }

  // 3. Property-type compatibility rules
  if (isPlot) {
    if (checks.bedrooms.present && checks.bedrooms.value !== null) {
      return { error: 'bedrooms is not applicable to Plot properties' };
    }
    if (checks.bathrooms.present && checks.bathrooms.value !== null) {
      return { error: 'bathrooms is not applicable to Plot properties' };
    }
    if (checks.is_studio.present && checks.is_studio.value === 1) {
      return { error: 'is_studio is not applicable to Plot properties' };
    }
    if (checks.maids_room.present && checks.maids_room.value === 1) {
      return { error: 'maids_room is not applicable to Plot properties' };
    }
    if (checks.commercial_subtype.present && checks.commercial_subtype.value !== null) {
      return { error: 'commercial_subtype is not applicable to Plot properties' };
    }
  }

  if (isCommercial) {
    if (checks.bedrooms.present && checks.bedrooms.value !== null) {
      return { error: 'bedrooms is not applicable to Commercial properties' };
    }
    if (checks.is_studio.present && checks.is_studio.value === 1) {
      return { error: 'is_studio is not applicable to Commercial properties' };
    }
    if (checks.maids_room.present && checks.maids_room.value === 1) {
      return { error: 'maids_room is not applicable to Commercial properties' };
    }
  }

  if (isResidential) {
    if (checks.commercial_subtype.present && checks.commercial_subtype.value !== null) {
      return { error: 'commercial_subtype is only valid for Commercial properties' };
    }
  }

  // 4. Studio <-> Bedrooms rule (explicit is_studio = 1; never inferred; cannot have positive bedrooms)
  if (
    Number(effIsStudio) === 1 &&
    effBedrooms !== null &&
    effBedrooms !== undefined &&
    Number(effBedrooms) > 0
  ) {
    return { error: 'Studio listings (is_studio = 1) cannot have a positive bedroom count' };
  }

  // 5. Completion status <-> Off-plan fields (handover_date & payment_plan relevant to off_plan)
  if (effCompletion === 'ready') {
    if (checks.handover_date.present && checks.handover_date.value !== null) {
      return { error: 'handover_date applies only to off_plan listings' };
    }
    if (checks.payment_plan.present && checks.payment_plan.value !== null) {
      return { error: 'payment_plan applies only to off_plan listings' };
    }
  }

  // 6. Floor validation
  if (
    effFloor !== null &&
    effFloor !== undefined &&
    effTotalFloors !== null &&
    effTotalFloors !== undefined &&
    Number(effTotalFloors) > 0 &&
    Number(effFloor) > Number(effTotalFloors)
  ) {
    return { error: 'floor_number cannot be greater than total_floors' };
  }

  // Build final values & presentFields
  const values = {};
  const presentFields = {};
  for (const [key, info] of Object.entries(checks)) {
    values[key] = info.present ? info.value : null;
    if (info.present) {
      presentFields[key] = info.value;
    }
  }

  // Ensure default currency_code = 'AED' on create when omitted
  if (!isUpdate && !checks.currency_code.present) {
    values.currency_code = 'AED';
  }
  if (checks.currency_code.present && checks.currency_code.value === null) {
    if (!isUpdate) {
      values.currency_code = 'AED';
    } else {
      delete presentFields.currency_code;
    }
  }

  // When switching listing_type on update, clear stale incompatible fields if not explicitly passed
  if (isUpdate && existingRow && existingRow.listing_type !== listingType) {
    if (isSale) {
      presentFields.rental_period = null;
      presentFields.security_deposit_aed = null;
      presentFields.number_of_cheques = null;
      presentFields.agency_fee_aed = null;
    } else if (isRent) {
      presentFields.ownership_type = null;
    }
  }

  // When switching completion_status to 'ready' on update, clear stale off-plan fields
  if (isUpdate && checks.completion_status.present && checks.completion_status.value === 'ready') {
    if (!checks.handover_date.present) presentFields.handover_date = null;
    if (!checks.payment_plan.present) presentFields.payment_plan = null;
  }

  // Normalize sale rental fields to NULL on create
  if (!isUpdate && isSale) {
    values.rental_period = null;
    values.security_deposit_aed = null;
    values.number_of_cheques = null;
    values.agency_fee_aed = null;
  }

  return {
    values,
    presentFields,
    effective: {
      currency_code: effectiveCurrency,
      emirate: effEmirate,
      community: effCommunity,
      commercial_subtype: effCommercialSubtype,
      is_studio: effIsStudio,
      maids_room: effMaidsRoom,
      ownership_type: effOwnership,
      completion_status: effCompletion,
      handover_date: effHandover,
      payment_plan: effPaymentPlan,
      rental_period: effRentalPeriod,
      security_deposit_aed: effSecurityDeposit,
      number_of_cheques: effCheques,
      agency_fee_aed: effAgencyFee,
    },
  };
}

/**
 * Resolves and validates view_ids / viewIds / views against active rows in `property_view_options`.
 */
async function resolveAndValidateViewIds(connection, body = {}) {
  const hasViewsField =
    body.view_ids !== undefined || body.viewIds !== undefined || body.views !== undefined;
  if (!hasViewsField) {
    return { present: false, viewIds: [] };
  }

  const raw =
    body.view_ids !== undefined
      ? body.view_ids
      : body.viewIds !== undefined
        ? body.viewIds
        : body.views;

  if (raw === null) {
    return { present: true, viewIds: [] };
  }

  if (!Array.isArray(raw)) {
    return { error: 'view_ids must be an array of active view option IDs or slugs' };
  }

  if (raw.length === 0) {
    return { present: true, viewIds: [] };
  }

  const [activeOptions] = await connection.query(
    'SELECT id, slug FROM property_view_options WHERE is_active = 1'
  );
  const byId = new Map(activeOptions.map((o) => [Number(o.id), Number(o.id)]));
  const bySlug = new Map(activeOptions.map((o) => [String(o.slug).toLowerCase(), Number(o.id)]));

  const resolvedSet = new Set();
  for (const item of raw) {
    if (item === null || item === undefined || item === '') continue;
    let id = null;
    if (typeof item === 'number' || /^\d+$/.test(String(item).trim())) {
      const numId = Number(item);
      if (byId.has(numId)) id = byId.get(numId);
    } else if (typeof item === 'string') {
      const slug = item.trim().toLowerCase();
      if (bySlug.has(slug)) id = bySlug.get(slug);
    } else if (typeof item === 'object' && item.id !== undefined) {
      const numId = Number(item.id);
      if (byId.has(numId)) id = byId.get(numId);
    }

    if (id === null) {
      return {
        error: `Invalid or inactive property view option: '${typeof item === 'object' ? JSON.stringify(item) : item}'`,
      };
    }
    resolvedSet.add(id);
  }

  return { present: true, viewIds: Array.from(resolvedSet) };
}

function parseViewsJson(raw) {
  if (!raw) return [];
  try {
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!Array.isArray(parsed)) return [];
    const seen = new Set();
    return parsed
      .filter((v) => v && v.id !== null && v.id !== undefined)
      .filter((v) => {
        if (seen.has(v.id)) return false;
        seen.add(v.id);
        return true;
      });
  } catch {
    return [];
  }
}

const ALL_CANONICAL_FEATURE_KEYS = new Set([
  ...APARTMENT_FEATURES,
  ...VILLA_FEATURES,
  ...PLOT_FEATURES,
  ...COMMERCIAL_COMMON_FEATURES,
  ...Object.values(COMMERCIAL_SUBTYPE_FEATURES).flatMap((s) => [...s]),
]);

module.exports = {
  VALID_CURRENCIES,
  VALID_LISTING_TYPES,
  VALID_RENTAL_PERIODS,
  VALID_CHEQUE_COUNTS,
  VALID_EMIRATES,
  EMIRATE_LABELS,
  VALID_COMPLETION_STATUSES,
  VALID_OWNERSHIP_TYPES,
  VALID_COMMERCIAL_SUBTYPES,
  VALID_FURNISHING_STATUSES,
  VALID_POSSESSION_STATUSES,
  APARTMENT_FEATURES,
  VILLA_FEATURES,
  PLOT_FEATURES,
  COMMERCIAL_COMMON_FEATURES,
  COMMERCIAL_SUBTYPE_FEATURES,
  ALL_CANONICAL_FEATURE_KEYS,
  normalizeEmirate,
  normalizeCurrency,
  parseOptionalBoolean,
  parseOptionalNumber,
  toNumericPrice,
  formatNotificationAmount,
  dedupeFeatures,
  validateFeaturesForProperty,
  parseAndValidatePropertyFields,
  resolveAndValidateViewIds,
  parseViewsJson,
};
