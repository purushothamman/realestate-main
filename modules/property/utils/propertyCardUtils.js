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
 * Returns compact horizontal spec items relevant to the property type.
 * Never includes bedrooms (already shown as BHK above) and never invents fake defaults.
 */
export function getPropertyCardSpecs(property) {
  const { isPlot, isCommercial } = resolvePropertyTypeInfo(property);
  const specs = [];

  if (isPlot) {
    const plotArea =
      parsePositiveNumber(property?.plot_area_sqft ?? property?.plotAreaSqft) ??
      parsePositiveNumber(property?.area_sqft ?? property?.areaSqft ?? property?.area ?? property?.sqft);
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
    const commArea =
      parsePositiveNumber(property?.carpet_area_sqft ?? property?.carpetAreaSqft) ??
      parsePositiveNumber(property?.built_up_area_sqft ?? property?.builtUpAreaSqft) ??
      parsePositiveNumber(property?.area_sqft ?? property?.areaSqft ?? property?.area ?? property?.sqft);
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

  // Residential (Apartment / Villa) — NO bedrooms; show bathrooms & area only if genuinely present
  const baths = parsePositiveNumber(property?.bathrooms ?? property?.baths);
  if (baths !== null) {
    const count = Math.floor(baths);
    specs.push({
      key: 'baths',
      icon: 'bath',
      label: `${count} ${count === 1 ? 'Bath' : 'Baths'}`,
    });
  }

  const areaNum =
    parsePositiveNumber(property?.area_sqft ?? property?.areaSqft) ??
    parsePositiveNumber(property?.built_up_area_sqft ?? property?.builtUpAreaSqft) ??
    parsePositiveNumber(property?.carpet_area_sqft ?? property?.carpetAreaSqft) ??
    parsePositiveNumber(property?.plot_area_sqft ?? property?.plotAreaSqft) ??
    parsePositiveNumber(property?.area ?? property?.sqft);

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
