/**
 * Validation, normalization, and formatting helpers for Explicit User Preferences (Phase 1).
 * Reuses canonical UAE constants and feature allowlists from uaePropertyUtils.js.
 */

const {
  VALID_LISTING_TYPES,
  VALID_RENTAL_PERIODS,
  VALID_EMIRATES,
  EMIRATE_LABELS,
  VALID_COMPLETION_STATUSES,
  VALID_OWNERSHIP_TYPES,
  VALID_COMMERCIAL_SUBTYPES,
  VALID_FURNISHING_STATUSES,
  APARTMENT_FEATURES,
  VILLA_FEATURES,
  PLOT_FEATURES,
  COMMERCIAL_COMMON_FEATURES,
  COMMERCIAL_SUBTYPE_FEATURES,
  ALL_CANONICAL_FEATURE_KEYS,
  normalizeEmirate,
  parseOptionalBoolean,
  parseOptionalNumber,
  toNumericPrice,
} = require('./uaePropertyUtils');

const VALID_PRIORITIES = ['must_have', 'preferred'];
const RESIDENTIAL_FURNISHING = ['unfurnished', 'semi_furnished', 'furnished'];
const COMMERCIAL_ONLY_FURNISHING = new Set(['bare_shell', 'warm_shell']);

const PRIORITY_FIELDS = [
  'listing_type_priority',
  'budget_priority',
  'bathrooms_priority',
  'area_priority',
  'furnishing_priority',
  'maids_room_priority',
  'parking_priority',
  'completion_priority',
  'ownership_priority',
];

function normalizePriority(raw, fieldName, defaultPriority = 'preferred') {
  if (raw === undefined) {
    return { present: false, value: defaultPriority };
  }
  if (raw === null || raw === '') {
    return { present: false, value: defaultPriority };
  }
  const val = String(raw).trim().toLowerCase().replace(/[\s-]+/g, '_');
  if (!VALID_PRIORITIES.includes(val)) {
    return {
      error: `Invalid priority '${raw}' for ${fieldName}. Allowed values: ${VALID_PRIORITIES.join(', ')}`,
    };
  }
  return { present: true, value: val };
}

/**
 * Strict AED numeric budget parser: rejects currency symbols, text, commas-mixed text, negatives, NaN.
 */
function parseBudgetAed(raw, fieldName) {
  if (raw === undefined) return { present: false, value: undefined };
  if (raw === null || raw === '') return { present: true, value: null };
  if (typeof raw === 'boolean' || typeof raw === 'object') {
    return { error: `Invalid numeric value for ${fieldName}` };
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return { present: true, value: null };
    if (!/^\d+(\.\d{1,2})?$/.test(trimmed)) {
      return {
        error: `Invalid ${fieldName}: '${raw}'. Provide a positive numeric amount without currency symbols or text.`,
      };
    }
    const num = Number(trimmed);
    if (!Number.isFinite(num) || num < 0) {
      return { error: `${fieldName} must be a non-negative number` };
    }
    return { present: true, value: Number(num.toFixed(2)) };
  }
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw) || raw < 0) {
      return { error: `${fieldName} must be a non-negative finite number` };
    }
    return { present: true, value: Number(raw.toFixed(2)) };
  }
  return { error: `Invalid numeric value for ${fieldName}` };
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

function getAllowedFeaturesForType(typeName, subtype) {
  const t = String(typeName || '').trim().toLowerCase();
  const s = String(subtype || '').trim().toLowerCase();
  if (t === 'apartment') return APARTMENT_FEATURES;
  if (t === 'villa') return VILLA_FEATURES;
  if (t === 'plot') return PLOT_FEATURES;
  if (t === 'commercial') {
    if (s && COMMERCIAL_SUBTYPE_FEATURES[s]) {
      return COMMERCIAL_SUBTYPE_FEATURES[s];
    }
    return new Set([
      ...COMMERCIAL_COMMON_FEATURES,
      ...Object.values(COMMERCIAL_SUBTYPE_FEATURES).flatMap((set) => [...set]),
    ]);
  }
  return ALL_CANONICAL_FEATURE_KEYS;
}

/**
 * Validates and normalizes `locations` collection.
 * Accepts `locations: [{ emirate, community?, priority? }]`
 * and/or convenience arrays `emirates: ['dubai', ...]` and `communities: [{ emirate, community, priority? }]`.
 */
function parseLocationsCollection(body) {
  const hasAny =
    body.locations !== undefined ||
    body.emirates !== undefined ||
    body.communities !== undefined;
  if (!hasAny) return { present: false, items: null };

  const itemsMap = new Map();

  const addLoc = (rawEmirate, rawCommunity, rawPriority, fieldLabel) => {
    const emCheck = normalizeEmirate(rawEmirate);
    if (emCheck.error || !emCheck.value) {
      return emCheck.error || `Emirate is required for ${fieldLabel}`;
    }
    let community = '';
    if (rawCommunity !== undefined && rawCommunity !== null && String(rawCommunity).trim() !== '') {
      community = String(rawCommunity).trim();
      if (community.length > 150) {
        return `Community name exceeds 150 characters: '${community.slice(0, 40)}...'`;
      }
    }
    const prioCheck = normalizePriority(rawPriority, `${fieldLabel}.priority`, 'preferred');
    if (prioCheck.error) return prioCheck.error;

    const key = `${emCheck.value}::${community.toLowerCase()}`;
    if (itemsMap.has(key)) {
      const existing = itemsMap.get(key);
      if (existing.priority !== prioCheck.value) {
        return `Conflicting priorities ('${existing.priority}' vs '${prioCheck.value}') for location ${emCheck.value}${community ? ` / ${community}` : ''}`;
      }
      return null;
    }
    itemsMap.set(key, {
      emirate: emCheck.value,
      community,
      priority: prioCheck.value,
    });
    return null;
  };

  if (body.locations !== undefined) {
    if (body.locations === null) {
      return { present: true, items: [] };
    }
    if (!Array.isArray(body.locations)) {
      return { error: 'locations must be an array' };
    }
    for (let i = 0; i < body.locations.length; i += 1) {
      const entry = body.locations[i];
      if (typeof entry === 'string') {
        const err = addLoc(entry, '', undefined, `locations[${i}]`);
        if (err) return { error: err };
      } else if (entry && typeof entry === 'object') {
        const err = addLoc(entry.emirate, entry.community, entry.priority, `locations[${i}]`);
        if (err) return { error: err };
      } else {
        return { error: `Invalid entry at locations[${i}]` };
      }
    }
  }

  if (body.emirates !== undefined) {
    if (body.emirates !== null && !Array.isArray(body.emirates)) {
      return { error: 'emirates must be an array' };
    }
    (body.emirates || []).forEach((em, i) => {
      if (itemsMap._err) return;
      if (typeof em === 'string') {
        itemsMap._err = addLoc(em, '', undefined, `emirates[${i}]`);
      } else if (em && typeof em === 'object') {
        itemsMap._err = addLoc(em.emirate || em.value, '', em.priority, `emirates[${i}]`);
      } else {
        itemsMap._err = `Invalid entry at emirates[${i}]`;
      }
    });
    if (itemsMap._err) return { error: itemsMap._err };
  }

  if (body.communities !== undefined) {
    if (body.communities !== null && !Array.isArray(body.communities)) {
      return { error: 'communities must be an array' };
    }
    (body.communities || []).forEach((c, i) => {
      if (itemsMap._err) return;
      if (c && typeof c === 'object') {
        itemsMap._err = addLoc(c.emirate, c.community || c.name, c.priority, `communities[${i}]`);
      } else {
        itemsMap._err = `communities[${i}] must be an object with { emirate, community, priority? }`;
      }
    });
    if (itemsMap._err) return { error: itemsMap._err };
  }

  return { present: true, items: Array.from(itemsMap.values()) };
}

/**
 * Validates and normalizes `property_types` collection against live `property_types` DB rows.
 */
function parsePropertyTypesCollection(body, activePropertyTypes) {
  const hasAny =
    body.property_types !== undefined || body.commercial_subtypes !== undefined;
  if (!hasAny) return { present: false, items: null };

  const byId = new Map();
  const byName = new Map();
  for (const pt of activePropertyTypes) {
    byId.set(Number(pt.id), pt);
    byName.set(String(pt.name).trim().toLowerCase(), pt);
  }
  const commercialTypeRow = byName.get('commercial');
  const itemsMap = new Map();

  const addType = (rawEntry, fieldLabel) => {
    let typeRow = null;
    let subtype = '';
    let rawPriority;

    if (typeof rawEntry === 'number' || (typeof rawEntry === 'string' && /^\d+$/.test(rawEntry.trim()))) {
      typeRow = byId.get(Number(rawEntry));
    } else if (typeof rawEntry === 'string') {
      typeRow = byName.get(rawEntry.trim().toLowerCase());
    } else if (rawEntry && typeof rawEntry === 'object') {
      rawPriority = rawEntry.priority;
      if (rawEntry.property_type_id !== undefined && rawEntry.property_type_id !== null && rawEntry.property_type_id !== '') {
        typeRow = byId.get(Number(rawEntry.property_type_id));
      } else if (rawEntry.property_type || rawEntry.type || rawEntry.name) {
        const token = String(rawEntry.property_type || rawEntry.type || rawEntry.name).trim().toLowerCase();
        typeRow = byName.get(token);
      }
      if (rawEntry.commercial_subtype !== undefined && rawEntry.commercial_subtype !== null && String(rawEntry.commercial_subtype).trim() !== '') {
        subtype = String(rawEntry.commercial_subtype).trim().toLowerCase();
      }
    } else {
      return `Invalid entry at ${fieldLabel}`;
    }

    if (!typeRow) {
      return `Invalid or inactive property type at ${fieldLabel}`;
    }

    const typeNameLower = String(typeRow.name).trim().toLowerCase();
    if (subtype) {
      if (typeNameLower !== 'commercial') {
        return `commercial_subtype '${subtype}' can only be specified for Commercial property type (${fieldLabel})`;
      }
      if (!VALID_COMMERCIAL_SUBTYPES.includes(subtype)) {
        return `Invalid commercial_subtype '${subtype}'. Allowed values: ${VALID_COMMERCIAL_SUBTYPES.join(', ')}`;
      }
    }

    const prioCheck = normalizePriority(rawPriority, `${fieldLabel}.priority`, 'must_have');
    if (prioCheck.error) return prioCheck.error;

    const key = `${typeRow.id}::${subtype}`;
    if (itemsMap.has(key)) {
      const existing = itemsMap.get(key);
      if (existing.priority !== prioCheck.value) {
        return `Conflicting priorities ('${existing.priority}' vs '${prioCheck.value}') for property type ${typeRow.name}${subtype ? ` (${subtype})` : ''}`;
      }
      return null;
    }
    itemsMap.set(key, {
      property_type_id: Number(typeRow.id),
      property_type_name: typeRow.name,
      commercial_subtype: subtype,
      priority: prioCheck.value,
    });
    return null;
  };

  if (body.property_types !== undefined) {
    if (body.property_types === null) {
      return { present: true, items: [] };
    }
    if (!Array.isArray(body.property_types)) {
      return { error: 'property_types must be an array' };
    }
    for (let i = 0; i < body.property_types.length; i += 1) {
      const err = addType(body.property_types[i], `property_types[${i}]`);
      if (err) return { error: err };
    }
  }

  if (body.commercial_subtypes !== undefined) {
    if (body.commercial_subtypes !== null && !Array.isArray(body.commercial_subtypes)) {
      return { error: 'commercial_subtypes must be an array' };
    }
    if (body.commercial_subtypes && body.commercial_subtypes.length > 0) {
      if (!commercialTypeRow) {
        return { error: 'Commercial property type is not active in database' };
      }
      for (let i = 0; i < body.commercial_subtypes.length; i += 1) {
        const entry = body.commercial_subtypes[i];
        const sub = typeof entry === 'string' ? entry : entry?.commercial_subtype || entry?.subtype || entry?.value;
        const prio = typeof entry === 'object' ? entry?.priority : undefined;
        const err = addType(
          { property_type_id: commercialTypeRow.id, commercial_subtype: sub, priority: prio },
          `commercial_subtypes[${i}]`
        );
        if (err) return { error: err };
      }
    }
  }

  return { present: true, items: Array.from(itemsMap.values()) };
}

/**
 * Validates and normalizes `bedrooms` collection (supports explicit Studio and BR counts 1..20).
 */
function parseBedroomsCollection(body) {
  if (body.bedrooms === undefined) return { present: false, items: null };
  if (body.bedrooms === null) return { present: true, items: [] };
  if (!Array.isArray(body.bedrooms)) {
    return { error: 'bedrooms must be an array' };
  }

  const itemsMap = new Map();
  for (let i = 0; i < body.bedrooms.length; i += 1) {
    const entry = body.bedrooms[i];
    let isStudio = 0;
    let beds = 0;
    let rawPriority;

    if (typeof entry === 'string') {
      const token = entry.trim().toLowerCase();
      if (token === 'studio' || token === '0') {
        isStudio = 1;
        beds = 0;
      } else if (/^\d+$/.test(token)) {
        isStudio = 0;
        beds = Number(token);
      } else {
        return { error: `Invalid bedrooms entry '${entry}' at bedrooms[${i}]. Use 'studio' or integer 1..20.` };
      }
    } else if (typeof entry === 'number') {
      if (!Number.isInteger(entry) || entry < 1 || entry > 20) {
        return { error: `Invalid bedrooms count ${entry} at bedrooms[${i}]. Allowed: integer 1..20 or { is_studio: true }.` };
      }
      isStudio = 0;
      beds = entry;
    } else if (entry && typeof entry === 'object') {
      rawPriority = entry.priority;
      const studioCheck = parseOptionalBoolean(entry.is_studio, `bedrooms[${i}].is_studio`);
      if (studioCheck.error) return { error: studioCheck.error };
      isStudio = studioCheck.value === 1 ? 1 : 0;

      const rawBeds = entry.bedrooms;
      if (isStudio === 1) {
        if (rawBeds !== undefined && rawBeds !== null && rawBeds !== '' && Number(rawBeds) > 0) {
          return {
            error: `Invalid bedrooms[${i}]: Studio (is_studio: true) cannot have a positive bedroom count (${rawBeds}).`,
          };
        }
        beds = 0;
      } else {
        const bNum = Number(rawBeds);
        if (!Number.isInteger(bNum) || bNum < 1 || bNum > 20) {
          return {
            error: `Invalid bedrooms[${i}].bedrooms '${rawBeds}'. Non-studio entries require integer 1..20.`,
          };
        }
        beds = bNum;
      }
    } else {
      return { error: `Invalid entry at bedrooms[${i}]` };
    }

    const prioCheck = normalizePriority(rawPriority, `bedrooms[${i}].priority`, 'preferred');
    if (prioCheck.error) return { error: prioCheck.error };

    const key = `${isStudio}::${beds}`;
    if (itemsMap.has(key)) {
      const existing = itemsMap.get(key);
      if (existing.priority !== prioCheck.value) {
        return {
          error: `Conflicting priorities ('${existing.priority}' vs '${prioCheck.value}') for ${isStudio ? 'Studio' : `${beds} BR`}`,
        };
      }
      continue;
    }
    itemsMap.set(key, { is_studio: isStudio, bedrooms: beds, priority: prioCheck.value });
  }

  return { present: true, items: Array.from(itemsMap.values()) };
}

/**
 * Validates and normalizes `features` collection against canonical feature allowlists.
 */
function parseFeaturesCollection(body) {
  if (body.features === undefined) return { present: false, items: null };
  if (body.features === null) return { present: true, items: [] };
  if (!Array.isArray(body.features)) {
    return { error: 'features must be an array' };
  }

  const itemsMap = new Map();
  for (let i = 0; i < body.features.length; i += 1) {
    const entry = body.features[i];
    let rawName = '';
    let rawPriority;

    if (typeof entry === 'string') {
      rawName = entry;
    } else if (entry && typeof entry === 'object') {
      rawName = entry.feature_name || entry.name || '';
      rawPriority = entry.priority;
    } else {
      return { error: `Invalid entry at features[${i}]` };
    }

    const key = String(rawName || '').trim().toLowerCase().replace(/[\s-]+/g, '_');
    if (!key) {
      return { error: `feature_name is required at features[${i}]` };
    }
    if (!ALL_CANONICAL_FEATURE_KEYS.has(key)) {
      return { error: `Unsupported feature/amenity '${rawName}' at features[${i}]` };
    }

    const prioCheck = normalizePriority(rawPriority, `features[${i}].priority`, 'preferred');
    if (prioCheck.error) return { error: prioCheck.error };

    if (itemsMap.has(key)) {
      const existing = itemsMap.get(key);
      if (existing.priority !== prioCheck.value) {
        return {
          error: `Conflicting priorities ('${existing.priority}' vs '${prioCheck.value}') for feature '${key}'`,
        };
      }
      continue;
    }
    itemsMap.set(key, { feature_name: key, priority: prioCheck.value });
  }

  return { present: true, items: Array.from(itemsMap.values()) };
}

/**
 * Validates and normalizes `views` collection against live active `property_view_options`.
 */
function parseViewsCollection(body, activeViewOptions) {
  if (body.views === undefined && body.view_ids === undefined) {
    return { present: false, items: null };
  }

  const byId = new Map(activeViewOptions.map((v) => [Number(v.id), v]));
  const bySlug = new Map(activeViewOptions.map((v) => [String(v.slug).toLowerCase(), v]));
  const itemsMap = new Map();

  const source = body.views !== undefined ? body.views : body.view_ids;
  if (source === null) {
    return { present: true, items: [] };
  }
  if (!Array.isArray(source)) {
    return { error: 'views must be an array' };
  }

  for (let i = 0; i < source.length; i += 1) {
    const entry = source[i];
    let viewRow = null;
    let rawPriority;

    if (typeof entry === 'number' || (typeof entry === 'string' && /^\d+$/.test(entry.trim()))) {
      viewRow = byId.get(Number(entry));
    } else if (typeof entry === 'string') {
      viewRow = bySlug.get(entry.trim().toLowerCase());
    } else if (entry && typeof entry === 'object') {
      rawPriority = entry.priority;
      if (entry.view_option_id !== undefined && entry.view_option_id !== null && entry.view_option_id !== '') {
        viewRow = byId.get(Number(entry.view_option_id));
      } else if (entry.id !== undefined && entry.id !== null && entry.id !== '') {
        viewRow = byId.get(Number(entry.id));
      } else if (entry.slug) {
        viewRow = bySlug.get(String(entry.slug).trim().toLowerCase());
      }
    } else {
      return { error: `Invalid entry at views[${i}]` };
    }

    if (!viewRow) {
      return { error: `Invalid or inactive view option at views[${i}]` };
    }

    const prioCheck = normalizePriority(rawPriority, `views[${i}].priority`, 'preferred');
    if (prioCheck.error) return { error: prioCheck.error };

    const vid = Number(viewRow.id);
    if (itemsMap.has(vid)) {
      const existing = itemsMap.get(vid);
      if (existing.priority !== prioCheck.value) {
        return {
          error: `Conflicting priorities ('${existing.priority}' vs '${prioCheck.value}') for view '${viewRow.label}'`,
        };
      }
      continue;
    }
    itemsMap.set(vid, { view_option_id: vid, slug: viewRow.slug, label: viewRow.label, priority: prioCheck.value });
  }

  return { present: true, items: Array.from(itemsMap.values()) };
}

/**
 * Full scalar + collection + cross-field validation for POST / PUT / PATCH /api/preferences.
 */
function parseAndValidatePreferences(body = {}, { activePropertyTypes = [], activeViewOptions = [], existing = null, isUpdate = false } = {}) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { error: 'Request body must be a JSON object' };
  }

  // Reject INR or non-AED currency on UAE recommendation preferences
  if (body.currency_code !== undefined && body.currency_code !== null && body.currency_code !== '') {
    const cur = String(body.currency_code).trim().toUpperCase();
    if (cur !== 'AED') {
      return { error: `Unsupported currency_code '${body.currency_code}'. User preferences must be stored in AED.` };
    }
  }

  const scalarChecks = {
    listing_type: parseOptionalEnum(body.listing_type, VALID_LISTING_TYPES, 'listing_type'),
    rental_period: parseOptionalEnum(body.rental_period, VALID_RENTAL_PERIODS, 'rental_period'),
    min_budget_aed: parseBudgetAed(body.min_budget_aed, 'min_budget_aed'),
    max_budget_aed: parseBudgetAed(body.max_budget_aed, 'max_budget_aed'),
    min_bathrooms: parseOptionalNumber(body.min_bathrooms, 'min_bathrooms', { integer: true, min: 0, max: 50 }),
    min_bua_sqft: parseOptionalNumber(body.min_bua_sqft, 'min_bua_sqft', { integer: true, min: 0, max: 10000000 }),
    max_bua_sqft: parseOptionalNumber(body.max_bua_sqft, 'max_bua_sqft', { integer: true, min: 0, max: 10000000 }),
    min_plot_area_sqft: parseOptionalNumber(body.min_plot_area_sqft, 'min_plot_area_sqft', { integer: true, min: 0, max: 100000000 }),
    max_plot_area_sqft: parseOptionalNumber(body.max_plot_area_sqft, 'max_plot_area_sqft', { integer: true, min: 0, max: 100000000 }),
    furnishing_status: parseOptionalEnum(body.furnishing_status, VALID_FURNISHING_STATUSES, 'furnishing_status'),
    maids_room: parseOptionalBoolean(body.maids_room, 'maids_room'),
    min_parking_spaces: parseOptionalNumber(body.min_parking_spaces, 'min_parking_spaces', { integer: true, min: 0, max: 50 }),
    completion_status: parseOptionalEnum(body.completion_status, VALID_COMPLETION_STATUSES, 'completion_status'),
    ownership_type: parseOptionalEnum(body.ownership_type, VALID_OWNERSHIP_TYPES, 'ownership_type'),
  };

  for (const check of Object.values(scalarChecks)) {
    if (check.error) return { error: check.error };
  }

  const priorityDefaults = {
    listing_type_priority: 'must_have',
    budget_priority: 'must_have',
    bathrooms_priority: 'preferred',
    area_priority: 'preferred',
    furnishing_priority: 'preferred',
    maids_room_priority: 'preferred',
    parking_priority: 'preferred',
    completion_priority: 'preferred',
    ownership_priority: 'preferred',
  };

  const priorityChecks = {};
  for (const pf of PRIORITY_FIELDS) {
    priorityChecks[pf] = normalizePriority(body[pf], pf, priorityDefaults[pf]);
    if (priorityChecks[pf].error) return { error: priorityChecks[pf].error };
  }

  // Parse multi-value collections
  const locCheck = parseLocationsCollection(body);
  if (locCheck.error) return { error: locCheck.error };

  const ptCheck = parsePropertyTypesCollection(body, activePropertyTypes);
  if (ptCheck.error) return { error: ptCheck.error };

  const bedCheck = parseBedroomsCollection(body);
  if (bedCheck.error) return { error: bedCheck.error };

  const featCheck = parseFeaturesCollection(body);
  if (featCheck.error) return { error: featCheck.error };

  const viewCheck = parseViewsCollection(body, activeViewOptions);
  if (viewCheck.error) return { error: viewCheck.error };

  // Build effective merged state (for cross-field checks across partial updates)
  const existingRow = existing?.row || null;
  const effScalar = (key) => {
    if (scalarChecks[key].present) return scalarChecks[key].value;
    if (isUpdate && existingRow) return existingRow[key] ?? null;
    return null;
  };
  const effPriority = (key) => {
    if (priorityChecks[key].present) return priorityChecks[key].value;
    if (isUpdate && existingRow && existingRow[key]) return existingRow[key];
    return priorityDefaults[key];
  };

  let listingType = effScalar('listing_type');
  let rentalPeriod = effScalar('rental_period');
  let ownershipType = effScalar('ownership_type');

  // Auto-clear stale incompatible rental/ownership fields only on update switch when caller didn't explicitly set them
  if (isUpdate && existingRow && scalarChecks.listing_type.present && existingRow.listing_type !== listingType) {
    if (listingType === 'sale' && !scalarChecks.rental_period.present) {
      rentalPeriod = null;
    } else if (listingType === 'rent' && !scalarChecks.ownership_type.present) {
      ownershipType = null;
    }
  }

  // Cross-field Listing Type rules
  if (listingType === 'sale' && rentalPeriod !== null) {
    return { error: 'rental_period cannot be set when listing_type is sale' };
  }
  if (listingType === 'rent' && ownershipType !== null) {
    return { error: 'ownership_type cannot be set when listing_type is rent' };
  }

  // Numeric range checks
  const minBudget = effScalar('min_budget_aed');
  const maxBudget = effScalar('max_budget_aed');
  if (minBudget !== null && maxBudget !== null && Number(minBudget) > Number(maxBudget)) {
    return { error: 'min_budget_aed cannot be greater than max_budget_aed' };
  }

  const minBua = effScalar('min_bua_sqft');
  const maxBua = effScalar('max_bua_sqft');
  if (minBua !== null && maxBua !== null && Number(minBua) > Number(maxBua)) {
    return { error: 'min_bua_sqft cannot be greater than max_bua_sqft' };
  }

  const minPlot = effScalar('min_plot_area_sqft');
  const maxPlot = effScalar('max_plot_area_sqft');
  if (minPlot !== null && maxPlot !== null && Number(minPlot) > Number(maxPlot)) {
    return { error: 'min_plot_area_sqft cannot be greater than max_plot_area_sqft' };
  }

  const minBathrooms = effScalar('min_bathrooms');
  const furnishingStatus = effScalar('furnishing_status');
  const maidsRoom = effScalar('maids_room');
  const minParking = effScalar('min_parking_spaces');
  const completionStatus = effScalar('completion_status');

  // Reject explicit 'must_have' priority when the corresponding scalar value is null
  const mustHaveRequirements = [
    ['listing_type_priority', listingType !== null, 'listing_type'],
    ['budget_priority', minBudget !== null || maxBudget !== null, 'min_budget_aed/max_budget_aed'],
    ['bathrooms_priority', minBathrooms !== null, 'min_bathrooms'],
    ['area_priority', minBua !== null || maxBua !== null || minPlot !== null || maxPlot !== null, 'BUA or Plot Area'],
    ['furnishing_priority', furnishingStatus !== null, 'furnishing_status'],
    ['maids_room_priority', maidsRoom !== null, 'maids_room'],
    ['parking_priority', minParking !== null, 'min_parking_spaces'],
    ['completion_priority', completionStatus !== null, 'completion_status'],
    ['ownership_priority', ownershipType !== null, 'ownership_type'],
  ];

  for (const [prioKey, hasVal, label] of mustHaveRequirements) {
    if (priorityChecks[prioKey].present && priorityChecks[prioKey].value === 'must_have' && !hasVal) {
      return {
        error: `Cannot set ${prioKey} to 'must_have' when ${label} is empty`,
      };
    }
  }

  // Effective collections for cross-field type compatibility checks
  const effPropertyTypes = ptCheck.present
    ? ptCheck.items
    : isUpdate && existing?.propertyTypes
      ? existing.propertyTypes
      : [];
  const effBedrooms = bedCheck.present
    ? bedCheck.items
    : isUpdate && existing?.bedrooms
      ? existing.bedrooms
      : [];
  const effFeatures = featCheck.present
    ? featCheck.items
    : isUpdate && existing?.features
      ? existing.features
      : [];

  if (effPropertyTypes.length > 0) {
    const typeNames = new Set(
      effPropertyTypes.map((pt) => {
        const name = pt.property_type_name || pt.property_type || '';
        return String(name).trim().toLowerCase();
      })
    );
    const onlyPlot = typeNames.size === 1 && typeNames.has('plot');
    const onlyCommercial = typeNames.size === 1 && typeNames.has('commercial');
    const onlyResidential = [...typeNames].every((n) => n === 'apartment' || n === 'villa');

    if (onlyPlot) {
      if (effBedrooms.length > 0) {
        return { error: 'Studio/bedroom preferences are not compatible with Plot-only preferences' };
      }
      if (maidsRoom === 1) {
        return { error: 'maids_room preference is not compatible with Plot-only preferences' };
      }
      if (furnishingStatus !== null) {
        return { error: 'furnishing_status preference is not compatible with Plot-only preferences' };
      }
      if (minBathrooms !== null && Number(minBathrooms) > 0) {
        return { error: 'min_bathrooms preference is not compatible with Plot-only preferences' };
      }
      if (minParking !== null && Number(minParking) > 0) {
        return { error: 'min_parking_spaces preference is not compatible with Plot-only preferences' };
      }
      if (minBua !== null || maxBua !== null) {
        return { error: 'BUA range preferences are not compatible with Plot-only preferences; use plot area instead' };
      }
    }

    if (onlyCommercial) {
      if (effBedrooms.length > 0) {
        return { error: 'Studio/bedroom preferences are not compatible with Commercial-only preferences' };
      }
      if (maidsRoom === 1) {
        return { error: 'maids_room preference is not compatible with Commercial-only preferences' };
      }
    }

    if (onlyResidential && furnishingStatus && COMMERCIAL_ONLY_FURNISHING.has(furnishingStatus)) {
      return {
        error: `furnishing_status '${furnishingStatus}' is only valid for Commercial property preferences`,
      };
    }

    // Validate selected features against at least one selected property type/subtype
    if (effFeatures.length > 0 && (featCheck.present || ptCheck.present)) {
      for (const feat of effFeatures) {
        const allowed = effPropertyTypes.some((pt) => {
          const tName = pt.property_type_name || pt.property_type || '';
          return getAllowedFeaturesForType(tName, pt.commercial_subtype).has(feat.feature_name);
        });
        if (!allowed) {
          return {
            error: `Feature '${feat.feature_name}' is not applicable to any of the selected property types`,
          };
        }
      }
    }
  }

  const scalars = {
    listing_type: listingType,
    listing_type_priority: effPriority('listing_type_priority'),
    rental_period: rentalPeriod,
    currency_code: 'AED',
    min_budget_aed: minBudget,
    max_budget_aed: maxBudget,
    budget_priority: effPriority('budget_priority'),
    min_bathrooms: minBathrooms,
    bathrooms_priority: effPriority('bathrooms_priority'),
    min_bua_sqft: minBua,
    max_bua_sqft: maxBua,
    min_plot_area_sqft: minPlot,
    max_plot_area_sqft: maxPlot,
    area_priority: effPriority('area_priority'),
    furnishing_status: furnishingStatus,
    furnishing_priority: effPriority('furnishing_priority'),
    maids_room: maidsRoom,
    maids_room_priority: effPriority('maids_room_priority'),
    min_parking_spaces: minParking,
    parking_priority: effPriority('parking_priority'),
    completion_status: completionStatus,
    completion_priority: effPriority('completion_priority'),
    ownership_type: ownershipType,
    ownership_priority: effPriority('ownership_priority'),
  };

  return {
    scalars,
    collections: {
      locations: locCheck,
      property_types: ptCheck,
      bedrooms: bedCheck,
      features: featCheck,
      views: viewCheck,
    },
  };
}

function formatPreferenceResponse(prefRow, { locations = [], propertyTypes = [], bedrooms = [], features = [], views = [] } = {}) {
  if (!prefRow) return null;

  return {
    id: prefRow.id,
    user_id: prefRow.user_id,
    currency_code: prefRow.currency_code || 'AED',
    listing_type: prefRow.listing_type ?? null,
    listing_type_priority: prefRow.listing_type_priority,
    rental_period: prefRow.rental_period ?? null,
    min_budget_aed: toNumericPrice(prefRow.min_budget_aed),
    max_budget_aed: toNumericPrice(prefRow.max_budget_aed),
    budget_priority: prefRow.budget_priority,
    min_bathrooms: prefRow.min_bathrooms ?? null,
    bathrooms_priority: prefRow.bathrooms_priority,
    min_bua_sqft: prefRow.min_bua_sqft ?? null,
    max_bua_sqft: prefRow.max_bua_sqft ?? null,
    min_plot_area_sqft: prefRow.min_plot_area_sqft ?? null,
    max_plot_area_sqft: prefRow.max_plot_area_sqft ?? null,
    area_priority: prefRow.area_priority,
    furnishing_status: prefRow.furnishing_status ?? null,
    furnishing_priority: prefRow.furnishing_priority,
    maids_room: prefRow.maids_room === null || prefRow.maids_room === undefined ? null : Boolean(prefRow.maids_room),
    maids_room_priority: prefRow.maids_room_priority,
    min_parking_spaces: prefRow.min_parking_spaces ?? null,
    parking_priority: prefRow.parking_priority,
    completion_status: prefRow.completion_status ?? null,
    completion_priority: prefRow.completion_priority,
    ownership_type: prefRow.ownership_type ?? null,
    ownership_priority: prefRow.ownership_priority,
    locations: locations.map((l) => ({
      id: l.id,
      emirate: l.emirate,
      emirate_label: EMIRATE_LABELS[l.emirate] || l.emirate,
      community: l.community || null,
      priority: l.priority,
    })),
    property_types: propertyTypes.map((pt) => ({
      id: pt.id,
      property_type_id: pt.property_type_id,
      property_type: pt.property_type_name || null,
      category: pt.property_category || null,
      commercial_subtype: pt.commercial_subtype || null,
      priority: pt.priority,
    })),
    bedrooms: bedrooms.map((b) => ({
      id: b.id,
      is_studio: Boolean(b.is_studio),
      bedrooms: b.is_studio ? 0 : b.bedrooms,
      label: b.is_studio ? 'Studio' : `${b.bedrooms} BR`,
      priority: b.priority,
    })),
    features: features.map((f) => ({
      id: f.id,
      feature_name: f.feature_name,
      priority: f.priority,
    })),
    views: views.map((v) => ({
      id: v.id,
      view_option_id: v.view_option_id,
      slug: v.slug,
      label: v.label,
      priority: v.priority,
    })),
    created_at: prefRow.created_at,
    updated_at: prefRow.updated_at,
  };
}

module.exports = {
  VALID_PRIORITIES,
  VALID_EMIRATES,
  RESIDENTIAL_FURNISHING,
  parseAndValidatePreferences,
  formatPreferenceResponse,
};
