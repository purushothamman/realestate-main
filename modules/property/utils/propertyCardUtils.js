/**
 * Shared formatting and display helpers for PropertyCard.
 * Derives all displayed values strictly from actual property data without fake defaults.
 */

const LISTING_TYPE_VALUES = new Set(['sale', 'rent', 'for sale', 'for rent']);

const LABEL_MAP = {
  unfurnished: 'Unfurnished',
  semi_furnished: 'Semi-Furnished',
  furnished: 'Furnished',
  bare_shell: 'Bare Shell',
  warm_shell: 'Warm Shell',
  ready_to_move: 'Ready to Move',
  under_construction: 'Under Construction',
  office: 'Office',
  shop: 'Shop',
  warehouse: 'Warehouse',
  showroom: 'Showroom',
  residential: 'Residential',
  commercial: 'Commercial',
  agricultural: 'Agricultural',
  mixed_use: 'Mixed Use',
  industrial: 'Industrial',
};

const FEATURE_META_MAP = {
  wifi: { label: 'Wi-Fi' },
  internet: { label: 'High-Speed Internet' },
  parking: { label: 'Parking' },
  gym: { label: 'Gym' },
  garden: { label: 'Garden' },
  security: { label: '24/7 Security' },
  pool: { label: 'Swimming Pool' },
  lift: { label: 'Lift' },
  elevator: { label: 'Lift' },
  private_garden: { label: 'Private Garden' },
  boundary_wall: { label: 'Boundary Wall' },
  corner_plot: { label: 'Corner Plot' },
  pantry: { label: 'Pantry' },
  power_backup: { label: 'Power Backup' },
  water_supply: { label: '24/7 Water Supply' },
  cctv: { label: 'CCTV Surveillance' },
  clubhouse: { label: 'Clubhouse' },
  plot_length_ft: { label: 'Plot Length', unit: 'ft' },
  plot_width_ft: { label: 'Plot Width', unit: 'ft' },
  road_width_ft: { label: 'Road Width', unit: 'ft' },
  zoning_type: { label: 'Zoning' },
};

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

/**
 * Formats a property_features record ({ name, value }) for UI display without modifying DB keys.
 * - Hides disabled boolean features (returns null for 'false'/'0'/'no').
 * - Formats enabled boolean features cleanly without ': true' (e.g. "Boundary Wall", "Corner Plot").
 * - Converts snake_case keys and values to readable labels (e.g. "Plot Length: 60 ft", "Zoning: Mixed Use").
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
  if (rawVal === true || rawVal === null || rawVal === undefined || String(rawVal).trim() === '') {
    return { key, label, isBoolean: true, valueText: null, fullLabel: label };
  }

  const trimmedVal = String(rawVal).trim();
  const lowerVal = trimmedVal.toLowerCase();

  if (FALSY_FEATURE_VALUES.has(lowerVal)) {
    return null;
  }

  if (TRUTHY_FEATURE_VALUES.has(lowerVal)) {
    return { key, label, isBoolean: true, valueText: null, fullLabel: label };
  }

  let valueText = LABEL_MAP[lowerVal] || (trimmedVal.includes('_') ? humanizeKey(trimmedVal) : trimmedVal);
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
  const match = features.find((f) => f && String(f.name || f.feature_name || '').toLowerCase() === target);
  if (!match) return null;
  const val = match.value ?? match.feature_value;
  return val !== undefined && val !== null && String(val).trim() !== '' ? String(val).trim() : null;
}

/**
 * Returns { isRent, label, backgroundColor } for the image listing badge.
 */
export function getListingBadge(property) {
  const raw =
    property?.listing_type ||
    property?.listingType ||
    property?.purpose ||
    property?.tag ||
    (LISTING_TYPE_VALUES.has(String(property?.type || '').trim().toLowerCase()) ? property.type : '');

  const normalized = String(raw || '').trim().toLowerCase();
  const isRent = normalized === 'rent' || normalized === 'for rent';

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
    (!LISTING_TYPE_VALUES.has(String(property?.type || '').trim().toLowerCase()) ? property?.type : null);

  const typeIdFallback = {
    1: { name: 'Apartment', category: 'residential' },
    2: { name: 'Villa', category: 'residential' },
    3: { name: 'Plot', category: 'land' },
    4: { name: 'Commercial', category: 'commercial' },
  };

  const fallback = property?.property_type_id ? typeIdFallback[Number(property.property_type_id)] : null;
  const displayName = rawName ? String(rawName).trim() : fallback?.name || null;
  const key = displayName ? displayName.toLowerCase() : '';
  const category = String(
    property?.propertyCategory || property?.property_category || fallback?.category || ''
  )
    .trim()
    .toLowerCase();

  const isPlot = key === 'plot' || category === 'land';
  const isCommercial = key === 'commercial' || category === 'commercial';
  const isResidential = !isPlot && !isCommercial && (key === 'apartment' || key === 'villa' || category === 'residential');

  return { displayName, key, category, isPlot, isCommercial, isResidential };
}

/**
 * Builds the small uppercase configuration & type line above the property name:
 *  - Residential: "3 BHK · APARTMENT", "4 BHK · VILLA" (or "2 RK · APARTMENT" only if explicit config exists)
 *  - Plot: "RESIDENTIAL · PLOT" or "PLOT" (never BHK)
 *  - Commercial: "OFFICE · COMMERCIAL" or "COMMERCIAL" (never BHK)
 * Returns null if no reliable data exists.
 */
export function formatConfigAndTypeLine(property) {
  const { displayName, isPlot, isCommercial } = resolvePropertyTypeInfo(property);

  if (isPlot) {
    const zoning = getFeatureValue(property, 'zoning_type');
    const zoningLabel = zoning ? (LABEL_MAP[zoning.toLowerCase()] || zoning).toUpperCase() : null;
    const typeLabel = (displayName || 'Plot').toUpperCase();
    return zoningLabel ? `${zoningLabel} · ${typeLabel}` : typeLabel;
  }

  if (isCommercial) {
    const subtype = property?.commercial_subtype || property?.commercialSubtype;
    const subtypeLabel = subtype ? (LABEL_MAP[String(subtype).toLowerCase()] || String(subtype)).toUpperCase() : null;
    const typeLabel = (displayName || 'Commercial').toUpperCase();
    return subtypeLabel ? `${subtypeLabel} · ${typeLabel}` : typeLabel;
  }

  // Residential (Apartment / Villa / unknown non-plot/non-commercial)
  const parts = [];
  const explicitConfig = property?.configuration || property?.bhk_type || getFeatureValue(property, 'configuration');
  if (explicitConfig && String(explicitConfig).trim()) {
    parts.push(String(explicitConfig).trim().toUpperCase());
  } else {
    const beds = parsePositiveNumber(property?.bedrooms ?? property?.beds);
    if (beds !== null) {
      parts.push(`${Math.floor(beds)} BHK`);
    }
  }

  if (displayName) {
    parts.push(displayName.toUpperCase());
  }

  return parts.length > 0 ? parts.join(' · ') : null;
}

/**
 * Combines address/area and city without duplicating city names.
 * Example: ("Main Street", "Mumbai") -> "Main Street, Mumbai"
 *          ("Main Street, Mumbai", "Mumbai") -> "Main Street, Mumbai"
 */
export function formatLocationLine(property) {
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
    // Deduplicate comma-separated segments in fallback location string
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
 * Resolves the primary area (in sq ft) strictly from the canonical database column:
 *  - Plot: uses `plot_area_sqft` (falling back to legacy `area_sqft` only for existing pre-migration plots).
 *  - Non-Plot (Apartment / Villa / Commercial): uses ONLY `area_sqft` (and its aliases `areaSqft` / `area` / `sqft`).
 *    Never substitutes `carpet_area_sqft`, `built_up_area_sqft`, or `plot_area_sqft` when `area_sqft` is missing.
 */
export function getPrimaryAreaSqft(property) {
  const { isPlot } = resolvePropertyTypeInfo(property);
  if (isPlot) {
    return (
      parsePositiveNumber(property?.plot_area_sqft ?? property?.plotAreaSqft) ??
      parsePositiveNumber(property?.area_sqft ?? property?.areaSqft ?? property?.area ?? property?.sqft)
    );
  }
  return parsePositiveNumber(
    property?.area_sqft ?? property?.areaSqft ?? property?.area ?? property?.sqft
  );
}

/**
 * Returns compact horizontal spec items relevant to the property type.
 * Never includes bedrooms (already shown as BHK above) and never invents fake defaults.
 */
export function getPropertyCardSpecs(property) {
  const { isPlot, isCommercial } = resolvePropertyTypeInfo(property);
  const specs = [];

  if (isPlot) {
    const plotArea = getPrimaryAreaSqft(property);
    if (plotArea !== null) {
      specs.push({ key: 'area', icon: 'area', label: `${Math.round(plotArea).toLocaleString('en-IN')} sq ft` });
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
    const commArea = getPrimaryAreaSqft(property);
    if (commArea !== null) {
      specs.push({ key: 'area', icon: 'area', label: `${Math.round(commArea).toLocaleString('en-IN')} sq ft` });
    }
    if (specs.length < 2) {
      const furn = String(property?.furnishing_status || property?.furnishingStatus || '').toLowerCase();
      if (furn && LABEL_MAP[furn]) {
        specs.push({ key: 'furnishing', icon: 'info', label: LABEL_MAP[furn] });
      }
    }
    return specs;
  }

  // Residential (Apartment / Villa) — NO bedrooms; show bathrooms & primary area_sqft only if genuinely present
  const baths = parsePositiveNumber(property?.bathrooms ?? property?.baths);
  if (baths !== null) {
    const count = Math.floor(baths);
    specs.push({
      key: 'baths',
      icon: 'bath',
      label: `${count} ${count === 1 ? 'Bath' : 'Baths'}`,
    });
  }

  const areaNum = getPrimaryAreaSqft(property);
  if (areaNum !== null) {
    specs.push({ key: 'area', icon: 'area', label: `${Math.round(areaNum).toLocaleString('en-IN')} sq ft` });
  }

  return specs;
}

/**
 * Formats price in INR (₹) using Indian compact notation:
 *  - >= 1 Cr  -> ₹1.2 Cr
 *  - >= 1 L   -> ₹45 L
 *  - < 1 L    -> ₹45,000
 * Appends '/month' for rental listings.
 */
export function formatIndianPrice(property) {
  const rawPrice = property?.price;
  const num = parsePositiveNumber(rawPrice);
  if (num === null) return null;

  const { isRent } = getListingBadge(property);

  const trimDecimals = (val) => {
    const fixed = val.toFixed(2);
    return fixed.replace(/\.00$/, '').replace(/(\.\d)0$/, '$1');
  };

  let formatted;
  if (num >= 10000000) {
    formatted = `₹${trimDecimals(num / 10000000)} Cr`;
  } else if (num >= 100000) {
    formatted = `₹${trimDecimals(num / 100000)} L`;
  } else {
    formatted = `₹${Math.round(num).toLocaleString('en-IN')}`;
  }

  return isRent ? `${formatted}/month` : formatted;
}
