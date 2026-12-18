/**
 * Shared formatting and display helpers for PropertyCard and PropertyDetailScreen.
 * Supports UAE (AED) properties and preserves legacy Indian (INR) listings.
 * Derives all displayed values strictly from actual property data without fake defaults.
 */

import {
  formatCurrencyPrice,
  formatPropertyPrice,
  formatStandardNumber,
  formatIndianNumber,
  isRentListing,
} from '../../../utils/currencyFormatter';

export {
  formatCurrencyPrice,
  formatPropertyPrice,
  formatStandardNumber,
  formatIndianNumber,
  isRentListing,
};

/**
 * Backward-compatible alias delegating to the shared currency formatter.
 */
export function formatIndianPrice(property) {
  return formatPropertyPrice(property);
}

const LISTING_TYPE_VALUES = new Set(['sale', 'rent', 'for sale', 'for rent']);

export const EMIRATE_LABELS = {
  dubai: 'Dubai',
  abu_dhabi: 'Abu Dhabi',
  sharjah: 'Sharjah',
  ajman: 'Ajman',
  umm_al_quwain: 'Umm Al Quwain',
  ras_al_khaimah: 'Ras Al Khaimah',
  fujairah: 'Fujairah',
};

const LABEL_MAP = {
  // Furnishing & Fitout
  unfurnished: 'Unfurnished',
  semi_furnished: 'Semi-Furnished',
  furnished: 'Furnished',
  bare_shell: 'Bare Shell',
  warm_shell: 'Warm Shell',
  fitted: 'Fitted',
  semi_fitted: 'Semi-Fitted',
  fully_fitted: 'Fully Fitted',
  shell_and_core: 'Shell & Core',
  cat_a: 'Cat A',
  cat_b: 'Cat B',
  // Completion / Possession / Ownership / Rental
  ready: 'Ready',
  off_plan: 'Off-plan',
  freehold: 'Freehold',
  leasehold: 'Leasehold',
  monthly: 'Monthly',
  yearly: 'Yearly',
  ready_to_move: 'Ready to Move',
  under_construction: 'Under Construction',
  // Commercial Subtypes
  office: 'Office',
  shop: 'Shop',
  warehouse: 'Warehouse',
  showroom: 'Showroom',
  // Zoning
  residential: 'Residential',
  commercial: 'Commercial',
  agricultural: 'Agricultural',
  mixed_use: 'Mixed Use',
  industrial: 'Industrial',
};

const FEATURE_META_MAP = {
  // General & Connectivity
  wifi: { label: 'Wi-Fi' },
  internet: { label: 'High-Speed Internet' },
  broadband_internet: { label: 'Broadband Internet' },
  intercom: { label: 'Intercom' },
  smart_home: { label: 'Smart Home' },
  // Cooling, Utilities & Maintenance
  central_ac: { label: 'Central A/C' },
  chiller_free: { label: 'Chiller Free' },
  power_backup: { label: 'Power Backup' },
  maintenance_staff: { label: 'Maintenance Staff' },
  waste_disposal: { label: 'Waste Disposal' },
  utilities_available: { label: 'Utilities Available' },
  water_connection: { label: 'Water Connection' },
  electricity_connection: { label: 'Electricity Connection' },
  sewage_connection: { label: 'Sewage Connection' },
  paved_road_access: { label: 'Paved Road Access' },
  water_supply: { label: '24/7 Water Supply' },
  // Security & Access
  security: { label: '24/7 Security' },
  cctv: { label: 'CCTV Surveillance' },
  concierge: { label: 'Concierge' },
  lobby_in_building: { label: 'Lobby in Building' },
  lift: { label: 'Lift' },
  elevator: { label: 'Lift' },
  service_elevator: { label: 'Service Elevator' },
  fire_fighting_system: { label: 'Fire Fighting System' },
  fire_sprinkler_system: { label: 'Fire Sprinkler System' },
  // Parking
  parking: { label: 'Parking' },
  covered_parking: { label: 'Covered Parking' },
  visitor_parking: { label: 'Visitor Parking' },
  garage: { label: 'Private Garage' },
  // Residential Lifestyle & Interiors
  balcony: { label: 'Balcony' },
  built_in_wardrobes: { label: 'Built-in Wardrobes' },
  walk_in_closet: { label: 'Walk-in Closet' },
  kitchen_appliances: { label: 'Kitchen Appliances' },
  maid_service: { label: 'Maid Service' },
  drivers_room: { label: "Driver's Room" },
  study_room: { label: 'Study Room' },
  storage_room: { label: 'Storage Room' },
  laundry_room: { label: 'Laundry Room' },
  pets_allowed: { label: 'Pets Allowed' },
  childrens_play_area: { label: "Children's Play Area" },
  bbq_area: { label: 'BBQ Area' },
  barbeque_area: { label: 'BBQ Area' },
  clubhouse: { label: 'Clubhouse' },
  courtyard: { label: 'Courtyard' },
  garden: { label: 'Garden' },
  private_garden: { label: 'Private Garden' },
  pool: { label: 'Swimming Pool' },
  shared_pool: { label: 'Shared Pool' },
  private_pool: { label: 'Private Pool' },
  gym: { label: 'Gym' },
  shared_gym: { label: 'Shared Gym' },
  private_gym: { label: 'Private Gym' },
  shared_spa: { label: 'Shared Spa' },
  sauna: { label: 'Sauna' },
  steam_room: { label: 'Steam Room' },
  jacuzzi: { label: 'Jacuzzi' },
  private_jacuzzi: { label: 'Private Jacuzzi' },
  // Plot Specs
  plot_length_ft: { label: 'Plot Length', unit: 'ft' },
  plot_width_ft: { label: 'Plot Width', unit: 'ft' },
  road_width_ft: { label: 'Road Width', unit: 'ft' },
  gfa_sqft: { label: 'GFA', unit: 'sq ft' },
  far_ratio: { label: 'FAR Ratio' },
  permitted_height: { label: 'Permitted Height' },
  boundary_wall: { label: 'Boundary Wall' },
  corner_plot: { label: 'Corner Plot' },
  zoning_type: { label: 'Zoning' },
  // Commercial Subtype Specs & Amenities
  fitout_status: { label: 'Fitout Status' },
  cabins: { label: 'Cabins' },
  workstations: { label: 'Workstations' },
  meeting_rooms: { label: 'Meeting Rooms' },
  pantry: { label: 'Pantry' },
  reception_area: { label: 'Reception Area' },
  conference_room: { label: 'Conference Room' },
  raised_flooring: { label: 'Raised Flooring' },
  server_room: { label: 'Server Room' },
  washroom_attached: { label: 'Attached Washroom' },
  frontage_ft: { label: 'Frontage', unit: 'ft' },
  power_load_kw: { label: 'Power Load', unit: 'kW' },
  ceiling_height_ft: { label: 'Ceiling Height', unit: 'ft' },
  eaves_height_ft: { label: 'Eaves Height', unit: 'ft' },
  loading_bays: { label: 'Loading Bays' },
  mezzanine_available: { label: 'Mezzanine' },
  food_beverage_approved: { label: 'F&B Approved' },
  grease_trap: { label: 'Grease Trap' },
  exhaust_system: { label: 'Exhaust System' },
  mall_facing: { label: 'Mall Facing' },
  street_facing: { label: 'Street Facing' },
  main_road_facing: { label: 'Main Road Facing' },
  display_windows: { label: 'Display Windows' },
  insulated: { label: 'Insulated' },
  office_space_included: { label: 'Office Space Included' },
  truck_access: { label: 'Truck Access' },
  cold_storage: { label: 'Cold Storage' },
  racking_available: { label: 'Racking Available' },
  three_phase_power: { label: '3-Phase Power' },
  loading_access: { label: 'Loading Access' },
  glass_facade: { label: 'Glass Facade' },
  corner_unit: { label: 'Corner Unit' },
};

export const PLOT_SPEC_FEATURE_KEYS = new Set([
  'plot_length_ft',
  'plot_width_ft',
  'road_width_ft',
  'gfa_sqft',
  'far_ratio',
  'permitted_height',
  'boundary_wall',
  'corner_plot',
  'zoning_type',
]);

export const COMMERCIAL_SPEC_FEATURE_KEYS = new Set([
  'fitout_status',
  'cabins',
  'workstations',
  'meeting_rooms',
  'pantry',
  'reception_area',
  'washroom_attached',
  'frontage_ft',
  'mezzanine_available',
  'food_beverage_approved',
  'street_facing',
  'power_load_kw',
  'ceiling_height_ft',
  'eaves_height_ft',
  'loading_bays',
  'insulated',
  'office_space_included',
  'truck_access',
  'glass_facade',
  'corner_unit',
]);

const FALSY_FEATURE_VALUES = new Set(['false', '0', 'no', 'off', 'disabled', 'none', 'n/a']);
const TRUTHY_FEATURE_VALUES = new Set(['true', '1', 'yes', 'on', 'enabled', 'available']);

export function humanizeKey(raw) {
  const str = String(raw || '').trim();
  if (!str) return '';
  const lower = str.toLowerCase();
  if (LABEL_MAP[lower]) return LABEL_MAP[lower];
  if (FEATURE_META_MAP[lower]?.label) return FEATURE_META_MAP[lower].label;
  return str
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

export function formatEmirateLabel(raw) {
  const str = String(raw || '').trim();
  if (!str) return null;
  const slug = str.toLowerCase().replace(/\s+/g, '_');
  if (EMIRATE_LABELS[slug]) return EMIRATE_LABELS[slug];
  return humanizeKey(str);
}

export function isLegacyInrProperty(property) {
  const code = String(property?.currency_code ?? property?.currencyCode ?? '')
    .trim()
    .toUpperCase();
  return code === 'INR';
}

export function hasUaeLocation(property) {
  return Boolean(
    String(property?.emirate || '').trim() ||
      String(property?.emirateLabel || '').trim() ||
      String(property?.community || '').trim() ||
      String(property?.building_name || property?.buildingName || '').trim()
  );
}

/**
 * Explicit Studio flag check. Never infers Studio from missing/zero bedrooms.
 */
export function isStudioProperty(property) {
  const raw = property?.is_studio ?? property?.isStudio;
  return raw === true || raw === 1 || raw === '1' || raw === 'true';
}

/**
 * Formats a property_features record ({ name, value }) for UI display without modifying DB keys.
 * - Hides disabled boolean features (returns null for 'false'/'0'/'no').
 * - Skips raw JSON values so JSON strings are never exposed.
 * - Formats enabled boolean features cleanly without ': true'.
 */
export function formatFeatureForDisplay(feature) {
  if (!feature) return null;
  const rawName = String(feature.name ?? feature.feature_name ?? '').trim();
  if (!rawName) return null;

  const key = rawName.toLowerCase();
  const meta = FEATURE_META_MAP[key];
  const label = meta?.label || humanizeKey(rawName);
  const rawVal = feature.value ?? feature.feature_value;

  if (rawVal === false) return null;
  if (rawVal !== null && typeof rawVal === 'object') return null;
  if (rawVal === true || rawVal === null || rawVal === undefined || String(rawVal).trim() === '') {
    return { key, label, isBoolean: true, valueText: null, fullLabel: label };
  }

  const trimmedVal = String(rawVal).trim();
  if (
    (trimmedVal.startsWith('{') && trimmedVal.endsWith('}')) ||
    (trimmedVal.startsWith('[') && trimmedVal.endsWith(']'))
  ) {
    return null;
  }

  const lowerVal = trimmedVal.toLowerCase();

  if (FALSY_FEATURE_VALUES.has(lowerVal)) {
    return null;
  }

  if (TRUTHY_FEATURE_VALUES.has(lowerVal)) {
    return { key, label, isBoolean: true, valueText: null, fullLabel: label };
  }

  let valueText;
  if (LABEL_MAP[lowerVal]) {
    valueText = LABEL_MAP[lowerVal];
  } else if (/^\d+(\.\d+)?$/.test(trimmedVal)) {
    valueText = formatStandardNumber(Number(trimmedVal));
  } else if (trimmedVal.includes('_')) {
    valueText = humanizeKey(trimmedVal);
  } else {
    valueText = trimmedVal;
  }

  if (meta?.unit && !lowerVal.endsWith(meta.unit.toLowerCase())) {
    valueText = `${valueText} ${meta.unit}`;
  }

  return {
    key,
    label,
    isBoolean: false,
    valueText,
    fullLabel: `${label}: ${valueText}`,
  };
}

export function formatEnumLabel(raw) {
  if (!raw) return null;
  const key = String(raw).trim().toLowerCase();
  if (!key) return null;
  return LABEL_MAP[key] || humanizeKey(key);
}

function parsePositiveNumber(raw) {
  if (raw === null || raw === undefined || raw === '') return null;
  if (typeof raw === 'number') return Number.isFinite(raw) && raw > 0 ? raw : null;
  const cleaned = String(raw).replace(/sq\s*ft/gi, '').replace(/[^0-9.]/g, '').trim();
  if (!cleaned) return null;
  const num = Number(cleaned);
  return Number.isFinite(num) && num > 0 ? num : null;
}

function getFeatureValue(property, key) {
  const features = property?.features;
  if (!Array.isArray(features)) return null;
  const target = key.toLowerCase();
  const match = features.find(
    (f) => f && String(f.name || f.feature_name || '').toLowerCase() === target
  );
  if (!match) return null;
  const val = match.value ?? match.feature_value;
  return val !== undefined && val !== null && String(val).trim() !== ''
    ? String(val).trim()
    : null;
}

/**
 * Returns { isRent, label, backgroundColor } for the image listing badge.
 */
export function getListingBadge(property) {
  const isRent = isRentListing(property);
  return {
    isRent,
    label: isRent ? 'For Rent' : 'For Sale',
    backgroundColor: isRent ? '#2563EB' : '#2D6A4F',
  };
}

/**
 * Resolves normalized property type key ('apartment' | 'villa' | 'plot' | 'commercial' | '')
 * and human-readable display name from actual DB-backed fields.
 */
export function resolvePropertyTypeInfo(property) {
  const rawName =
    property?.propertyTypeName ||
    property?.property_type ||
    property?.propertyType ||
    (!LISTING_TYPE_VALUES.has(String(property?.type || '').trim().toLowerCase())
      ? property?.type
      : null);

  const typeIdFallback = {
    1: { name: 'Apartment', category: 'residential' },
    2: { name: 'Villa', category: 'residential' },
    3: { name: 'Plot', category: 'land' },
    4: { name: 'Commercial', category: 'commercial' },
  };

  const fallback = property?.property_type_id
    ? typeIdFallback[Number(property.property_type_id)]
    : null;
  const displayName = rawName ? humanizeKey(String(rawName).trim()) : fallback?.name || null;
  const key = displayName ? displayName.toLowerCase() : '';
  const category = String(
    property?.propertyCategory || property?.property_category || fallback?.category || ''
  )
    .trim()
    .toLowerCase();

  const isPlot = key === 'plot' || category === 'land';
  const isCommercial = key === 'commercial' || category === 'commercial';
  const isResidential =
    !isPlot &&
    !isCommercial &&
    (key === 'apartment' || key === 'villa' || category === 'residential');

  return { displayName, key, category, isPlot, isCommercial, isResidential };
}

/**
 * Builds the small uppercase configuration & type line above the property name:
 *  - Apartment: "STUDIO · APARTMENT" | "2 BR · APARTMENT" | "APARTMENT"
 *  - Villa: "4 BR · VILLA" | "VILLA"
 *  - Plot: "RESIDENTIAL · PLOT" | "PLOT"
 *  - Commercial: "OFFICE · COMMERCIAL" | "COMMERCIAL"
 * Never outputs BHK or RK. Returns null if no reliable data exists.
 */
export function formatConfigAndTypeLine(property) {
  const { displayName, key, isPlot, isCommercial } = resolvePropertyTypeInfo(property);

  if (isPlot) {
    const zoning = getFeatureValue(property, 'zoning_type');
    const zoningLabel = zoning
      ? (LABEL_MAP[zoning.toLowerCase()] || humanizeKey(zoning)).toUpperCase()
      : null;
    const typeLabel = (displayName || 'Plot').toUpperCase();
    return zoningLabel ? `${zoningLabel} · ${typeLabel}` : typeLabel;
  }

  if (isCommercial) {
    const subtype = property?.commercial_subtype || property?.commercialSubtype;
    const subtypeLabel = subtype
      ? (LABEL_MAP[String(subtype).toLowerCase()] || humanizeKey(subtype)).toUpperCase()
      : null;
    const typeLabel = (displayName || 'Commercial').toUpperCase();
    return subtypeLabel ? `${subtypeLabel} · ${typeLabel}` : typeLabel;
  }

  const parts = [];
  if (key !== 'villa' && isStudioProperty(property)) {
    parts.push('STUDIO');
  } else {
    const beds = parsePositiveNumber(property?.bedrooms ?? property?.beds);
    if (beds !== null) {
      parts.push(`${Math.floor(beds)} BR`);
    }
  }

  if (displayName) {
    parts.push(displayName.toUpperCase());
  }

  return parts.length > 0 ? parts.join(' · ') : null;
}

/**
 * Formats location line:
 *  - UAE listings: "Community, Emirate" (deduplicated; never shows Pincode).
 *  - Legacy INR listings: existing "Address, City" (deduplicated).
 */
export function formatLocationLine(property) {
  if (hasUaeLocation(property) && !isLegacyInrProperty(property)) {
    const community = String(property?.community || '').trim();
    const emirateLabel =
      formatEmirateLabel(property?.emirateLabel || property?.emirate) || '';

    if (community && emirateLabel) {
      const emLower = emirateLabel.toLowerCase();
      const commSegments = community
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const alreadyHasEmirate = commSegments.some(
        (seg) => seg.toLowerCase() === emLower
      );
      return alreadyHasEmirate
        ? commSegments.join(', ')
        : `${commSegments.join(', ')}, ${emirateLabel}`;
    }
    if (community) return community;
    if (emirateLabel) return emirateLabel;

    const uaeAddress = String(property?.address || '').trim();
    return uaeAddress || null;
  }

  const rawAddress = String(property?.address || '').trim();
  const rawCity = String(property?.city || '').trim();
  const rawLocation = String(property?.location || '').trim();

  if (rawAddress && rawCity) {
    const addrParts = rawAddress
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const cityLower = rawCity.toLowerCase();
    const alreadyHasCity = addrParts.some((seg) => seg.toLowerCase() === cityLower);
    return alreadyHasCity ? addrParts.join(', ') : `${addrParts.join(', ')}, ${rawCity}`;
  }

  if (rawAddress) return rawAddress;
  if (rawCity) return rawCity;
  if (rawLocation) {
    const seen = new Set();
    const deduped = rawLocation
      .split(',')
      .map((s) => s.trim())
      .filter((seg) => {
        if (!seg) return false;
        const lower = seg.toLowerCase();
        if (seen.has(lower)) return false;
        seen.add(lower);
        return true;
      });
    return deduped.join(', ') || null;
  }

  return null;
}

/**
 * Resolves the primary area metadata:
 *  - Plot: `plot_area_sqft` (legacy INR plots fall back to `area_sqft` only when `plot_area_sqft` is null).
 *  - Legacy INR built properties: `area_sqft` labeled `'Area'` (never treated as UAE BUA).
 *  - UAE built properties: `built_up_area_sqft` labeled `'BUA'` (never falls back to `area_sqft` or `carpet_area_sqft`).
 */
export function getPrimaryAreaInfo(property) {
  const { isPlot } = resolvePropertyTypeInfo(property);
  const legacyInr = isLegacyInrProperty(property);

  if (isPlot) {
    let val = parsePositiveNumber(property?.plot_area_sqft ?? property?.plotAreaSqft);
    if (val === null && legacyInr) {
      val = parsePositiveNumber(
        property?.area_sqft ?? property?.areaSqft ?? property?.area ?? property?.sqft
      );
    }
    return val !== null
      ? { value: val, label: 'Plot Area', isBua: false, isPlotArea: true }
      : null;
  }

  if (legacyInr) {
    const val = parsePositiveNumber(
      property?.area_sqft ?? property?.areaSqft ?? property?.area ?? property?.sqft
    );
    return val !== null
      ? { value: val, label: 'Area', isBua: false, isPlotArea: false }
      : null;
  }

  const buaVal = parsePositiveNumber(
    property?.built_up_area_sqft ?? property?.builtUpAreaSqft ?? property?.bua_sqft
  );
  return buaVal !== null
    ? { value: buaVal, label: 'BUA', isBua: true, isPlotArea: false }
    : null;
}

export function getPrimaryAreaSqft(property) {
  return getPrimaryAreaInfo(property)?.value ?? null;
}

function fmtSqft(num) {
  return formatStandardNumber(Math.round(num));
}

/**
 * Returns compact horizontal spec items relevant to the property type.
 * Never invents fake defaults and hides missing/null/zero specifications.
 */
export function getPropertyCardSpecs(property) {
  const { key, isPlot, isCommercial } = resolvePropertyTypeInfo(property);
  const specs = [];

  if (isPlot) {
    const areaInfo = getPrimaryAreaInfo(property);
    if (areaInfo !== null) {
      specs.push({
        key: 'plot_area',
        icon: 'area',
        label: `${fmtSqft(areaInfo.value)} sq ft Plot`,
      });
    }
    const facing = String(property?.facing || '').trim();
    if (facing) {
      specs.push({ key: 'facing', icon: 'facing', label: `${facing} Facing` });
    }
    if (specs.length < 2) {
      const roadWidth = parsePositiveNumber(getFeatureValue(property, 'road_width_ft'));
      if (roadWidth !== null) {
        specs.push({ key: 'road', icon: 'area', label: `${roadWidth} ft Road` });
      }
    }
    return specs;
  }

  if (isCommercial) {
    const washrooms = parsePositiveNumber(property?.bathrooms ?? property?.baths);
    if (washrooms !== null) {
      const count = Math.floor(washrooms);
      specs.push({
        key: 'washrooms',
        icon: 'bath',
        label: `${count} ${count === 1 ? 'Washroom' : 'Washrooms'}`,
      });
    }
    const areaInfo = getPrimaryAreaInfo(property);
    if (areaInfo !== null) {
      specs.push({
        key: areaInfo.isBua ? 'bua' : 'area',
        icon: 'area',
        label: areaInfo.isBua
          ? `${fmtSqft(areaInfo.value)} sq ft BUA`
          : `${fmtSqft(areaInfo.value)} sq ft`,
      });
    }
    if (specs.length < 2) {
      const furn = String(
        property?.furnishing_status || property?.furnishingStatus || ''
      ).toLowerCase();
      if (furn && LABEL_MAP[furn]) {
        specs.push({ key: 'furnishing', icon: 'info', label: LABEL_MAP[furn] });
      }
    }
    return specs;
  }

  // Residential (Apartment / Villa)
  if (key !== 'villa' && isStudioProperty(property)) {
    specs.push({ key: 'beds', icon: 'bed', label: 'Studio' });
  } else {
    const beds = parsePositiveNumber(property?.bedrooms ?? property?.beds);
    if (beds !== null) {
      specs.push({ key: 'beds', icon: 'bed', label: `${Math.floor(beds)} BR` });
    }
  }

  const baths = parsePositiveNumber(property?.bathrooms ?? property?.baths);
  if (baths !== null) {
    const count = Math.floor(baths);
    specs.push({
      key: 'baths',
      icon: 'bath',
      label: `${count} ${count === 1 ? 'Bath' : 'Baths'}`,
    });
  }

  const areaInfo = getPrimaryAreaInfo(property);
  if (areaInfo !== null) {
    specs.push({
      key: areaInfo.isBua ? 'bua' : 'area',
      icon: 'area',
      label: areaInfo.isBua
        ? `${fmtSqft(areaInfo.value)} sq ft BUA`
        : `${fmtSqft(areaInfo.value)} sq ft`,
    });
  }

  if (key === 'villa') {
    const plotVal = parsePositiveNumber(property?.plot_area_sqft ?? property?.plotAreaSqft);
    if (plotVal !== null) {
      specs.push({
        key: 'plot_area',
        icon: 'area',
        label: `${fmtSqft(plotVal)} sq ft Plot`,
      });
    }
  }

  return specs;
}

/**
 * Extracts scenic property view labels (e.g. "Sea View", "Burj Khalifa View")
 * from `property.views`, strictly separate from user analytics `viewCount`.
 */
export function getScenicViews(property) {
  let rawViews = property?.views;
  if (!rawViews) return [];
  if (typeof rawViews === 'string') {
    try {
      rawViews = JSON.parse(rawViews);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(rawViews)) return [];

  const seen = new Set();
  const labels = [];
  for (const item of rawViews) {
    let label = '';
    if (typeof item === 'string') {
      label = item.trim();
    } else if (item && typeof item === 'object') {
      label = String(item.label || item.name || (item.slug ? humanizeKey(item.slug) : '')).trim();
    }
    if (!label) continue;
    const norm = label.toLowerCase();
    if (!seen.has(norm)) {
      seen.add(norm);
      labels.push(label);
    }
  }
  return labels;
}
