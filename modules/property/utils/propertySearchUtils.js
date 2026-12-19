/**
 * Shared UAE Search & Filter state helpers, validation, and backend query builder.
 * Reuses Phase 4 constants and Phase 5 currency formatting.
 * Maps strictly to query parameters implemented in backend `GET /api/properties`.
 */

import {
  UAE_EMIRATES,
  EMIRATE_LABEL_MAP,
  UAE_COMMUNITY_SUGGESTIONS,
  RENTAL_PERIOD_OPTIONS,
  COMPLETION_STATUS_OPTIONS,
  OWNERSHIP_TYPE_OPTIONS,
  COMMERCIAL_SUBTYPE_OPTIONS,
  RESIDENTIAL_FURNISHING_OPTIONS,
  COMMERCIAL_FURNISHING_OPTIONS,
  FALLBACK_VIEW_OPTIONS,
  sanitizeIntInput,
} from './propertyFormUtils';
import { formatCurrencyPrice, formatStandardNumber } from '../../../utils/currencyFormatter';

export {
  UAE_EMIRATES,
  EMIRATE_LABEL_MAP,
  UAE_COMMUNITY_SUGGESTIONS,
  RENTAL_PERIOD_OPTIONS,
  COMPLETION_STATUS_OPTIONS,
  OWNERSHIP_TYPE_OPTIONS,
  COMMERCIAL_SUBTYPE_OPTIONS,
  RESIDENTIAL_FURNISHING_OPTIONS,
  COMMERCIAL_FURNISHING_OPTIONS,
  FALLBACK_VIEW_OPTIONS,
  sanitizeIntInput,
};

export const CURRENCY_SCOPE_OPTIONS = [
  { value: 'ALL', label: 'All Currencies' },
  { value: 'AED', label: 'AED (UAE)' },
  { value: 'INR', label: 'INR (Legacy)' },
];

export const LISTING_TYPE_FILTER_OPTIONS = [
  { value: '', label: 'All' },
  { value: 'sale', label: 'For Sale' },
  { value: 'rent', label: 'For Rent' },
];

export const PROPERTY_TYPE_FILTER_OPTIONS = [
  { value: '', label: 'All' },
  { value: 'apartment', label: 'Apartment' },
  { value: 'villa', label: 'Villa' },
  { value: 'plot', label: 'Plot' },
  { value: 'commercial', label: 'Commercial' },
];

export const BEDROOM_FILTER_OPTIONS = ['1', '2', '3', '4+', '5+'];
export const BATHROOM_FILTER_OPTIONS = ['1', '2', '3', '4'];
export const PARKING_FILTER_OPTIONS = ['1', '2', '3'];

export const SORT_OPTIONS = [
  { value: 'newest', label: 'Newest First' },
  { value: 'price_asc', label: 'Price: Low to High' },
  { value: 'price_desc', label: 'Price: High to Low' },
  { value: 'bua_desc', label: 'Area: Largest First' },
  { value: 'bua_asc', label: 'Area: Smallest First' },
  { value: 'oldest', label: 'Oldest First' },
];

export const INITIAL_SEARCH_FILTERS = {
  currencyCode: 'ALL',
  emirate: '',
  community: '',
  legacyCity: '',
  listingType: '',
  rentalPeriod: '',
  propertyType: '',
  commercialSubtype: '',
  minPrice: '',
  maxPrice: '',
  isStudio: false,
  bedrooms: '',
  bathrooms: '',
  maidsRoom: false,
  minBua: '',
  maxBua: '',
  minPlotArea: '',
  maxPlotArea: '',
  completionStatus: '',
  ownershipType: '',
  furnishingStatus: '',
  parkingSpaces: '',
  viewIds: [],
  sort: 'newest',
};

const COMMERCIAL_ONLY_FURNISHING = new Set(['bare_shell', 'warm_shell']);

export function handleCurrencyScopeChange(prev, nextCurrency) {
  const code = String(nextCurrency || 'ALL').toUpperCase();
  const updated = { ...prev, currencyCode: code };

  if (code !== prev.currencyCode) {
    // Never carry price ranges across currencies
    updated.minPrice = '';
    updated.maxPrice = '';
  }

  if (code === 'INR') {
    updated.emirate = '';
    updated.community = '';
    updated.completionStatus = '';
    updated.ownershipType = '';
    updated.viewIds = [];
  } else if (code === 'AED') {
    updated.legacyCity = '';
  }

  return updated;
}

export function handleEmirateChange(prev, nextEmirate) {
  const em = String(nextEmirate || '').trim().toLowerCase();
  const updated = { ...prev, emirate: em };

  if (em !== prev.emirate) {
    updated.community = '';
  }

  if (em && prev.currencyCode === 'INR') {
    updated.currencyCode = 'AED';
    updated.legacyCity = '';
  }

  return updated;
}

export function handleListingTypeChange(prev, nextListingType) {
  const lt = String(nextListingType || '').trim().toLowerCase();
  const updated = { ...prev, listingType: lt };

  if (lt !== 'rent') {
    updated.rentalPeriod = '';
  }
  if (lt === 'rent') {
    updated.ownershipType = '';
  }

  return updated;
}

export function handlePropertyTypeChange(prev, nextType) {
  const pt = String(nextType || '').trim().toLowerCase();
  const updated = { ...prev, propertyType: pt };

  if (pt !== 'commercial') {
    updated.commercialSubtype = '';
    if (COMMERCIAL_ONLY_FURNISHING.has(String(updated.furnishingStatus || '').toLowerCase())) {
      updated.furnishingStatus = '';
    }
  }

  if (pt === 'plot') {
    updated.isStudio = false;
    updated.bedrooms = '';
    updated.bathrooms = '';
    updated.maidsRoom = false;
    updated.minBua = '';
    updated.maxBua = '';
    updated.furnishingStatus = '';
    updated.parkingSpaces = '';
    updated.completionStatus = '';
  } else if (pt === 'commercial') {
    updated.isStudio = false;
    updated.bedrooms = '';
    updated.maidsRoom = false;
    updated.minPlotArea = '';
    updated.maxPlotArea = '';
  } else if (pt === 'apartment') {
    updated.minPlotArea = '';
    updated.maxPlotArea = '';
  } else if (pt === 'villa') {
    updated.isStudio = false;
  }

  return updated;
}

export function handleStudioFilterToggle(prev, nextIsStudio) {
  if (nextIsStudio) {
    const pt = prev.propertyType;
    return {
      ...prev,
      isStudio: true,
      bedrooms: '',
      propertyType: pt === 'villa' || pt === 'plot' || pt === 'commercial' ? 'apartment' : pt,
    };
  }
  return { ...prev, isStudio: false };
}

export function handleBedroomFilterSelect(prev, bedOpt) {
  const next = prev.bedrooms === bedOpt ? '' : bedOpt;
  return {
    ...prev,
    bedrooms: next,
    isStudio: false,
  };
}

export function handlePriceInputChange(prev, field, rawVal) {
  const clean = sanitizeIntInput(rawVal);
  const updated = { ...prev, [field]: clean };
  // Never allow ambiguous AED price range comparisons against INR records
  if (clean && prev.currencyCode === 'ALL') {
    updated.currencyCode = 'AED';
  }
  return updated;
}

export function matchEmirateSlug(text) {
  const normalized = String(text || '').trim().toLowerCase();
  if (!normalized) return null;
  for (const em of UAE_EMIRATES) {
    if (em.value === normalized || em.label.toLowerCase() === normalized) {
      return em.value;
    }
  }
  return null;
}

/**
 * Returns matching Emirate and Community suggestions from UAE constants.
 * When `emirate` is selected, scopes community suggestions to that emirate.
 */
export function getUaeLocationSuggestions(emirate = '', query = '') {
  const q = String(query || '').trim().toLowerCase();
  const emFilter = String(emirate || '').trim().toLowerCase();
  const results = [];

  if (!emFilter) {
    for (const em of UAE_EMIRATES) {
      if (!q || em.label.toLowerCase().includes(q) || em.value.includes(q)) {
        results.push({ type: 'emirate', emirate: em.value, label: em.label });
      }
    }
  }

  const emiratesToSearch = emFilter ? [emFilter] : UAE_EMIRATES.map((e) => e.value);
  const seen = new Set();

  for (const emSlug of emiratesToSearch) {
    const communities = UAE_COMMUNITY_SUGGESTIONS[emSlug] || [];
    for (const comm of communities) {
      const lower = comm.toLowerCase();
      if (seen.has(`${emSlug}:${lower}`)) continue;
      if (!q || lower.includes(q)) {
        seen.add(`${emSlug}:${lower}`);
        results.push({
          type: 'community',
          emirate: emSlug,
          label: comm,
        });
      }
    }
  }

  return results.slice(0, 12);
}

export function getCommunitySuggestionsForEmirate(emirate = '', query = '') {
  return getUaeLocationSuggestions(emirate, query)
    .filter((item) => item.type === 'community')
    .map((item) => item.label);
}

export function validateFilterRanges(filters) {
  const pairs = [
    { min: filters.minPrice, max: filters.maxPrice, label: 'Price' },
    { min: filters.minBua, max: filters.maxBua, label: 'Built-up Area (BUA)' },
    { min: filters.minPlotArea, max: filters.maxPlotArea, label: 'Plot Area' },
  ];

  for (const { min, max, label } of pairs) {
    const hasMin = String(min ?? '').trim() !== '';
    const hasMax = String(max ?? '').trim() !== '';
    if (hasMin && hasMax && Number(min) > Number(max)) {
      return {
        valid: false,
        error: `Minimum ${label} cannot be greater than Maximum ${label}.`,
      };
    }
  }

  return { valid: true };
}

/**
 * Builds strict backend-supported query parameters for `GET /api/properties`.
 * Ensures legacy INR prices are never compared against AED price ranges or mixed price sorts.
 */
export function buildPropertyFilterQueryParams(
  filters = INITIAL_SEARCH_FILTERS,
  { limit = 20, offset = 0 } = {}
) {
  const params = new URLSearchParams();
  const f = { ...INITIAL_SEARCH_FILTERS, ...(filters || {}) };
  const currency = String(f.currencyCode || 'ALL').toUpperCase();
  const pt = String(f.propertyType || '').toLowerCase();
  const lt = String(f.listingType || '').toLowerCase();

  const hasMinPrice = String(f.minPrice ?? '').trim() !== '';
  const hasMaxPrice = String(f.maxPrice ?? '').trim() !== '';
  const isPriceSort = f.sort === 'price_asc' || f.sort === 'price_desc';

  // Strict currency separation
  let effectiveCurrency = '';
  if (currency === 'AED' || currency === 'INR') {
    effectiveCurrency = currency;
  } else if (hasMinPrice || hasMaxPrice || isPriceSort) {
    effectiveCurrency = 'AED';
  }
  if (effectiveCurrency) {
    params.set('currency_code', effectiveCurrency);
  }

  // Location filters
  if (effectiveCurrency === 'INR') {
    if (String(f.legacyCity || '').trim()) {
      params.set('city', String(f.legacyCity).trim());
    }
  } else {
    if (f.emirate) params.set('emirate', f.emirate);
    if (String(f.community || '').trim()) {
      params.set('community', String(f.community).trim());
    }
  }

  // Listing & rental period
  if (lt === 'sale' || lt === 'rent') {
    params.set('listing_type', lt);
  }
  if (lt === 'rent' && (f.rentalPeriod === 'monthly' || f.rentalPeriod === 'yearly')) {
    params.set('rental_period', f.rentalPeriod);
  }

  // Property type & commercial subtype
  if (pt) {
    params.set('property_type', pt);
  }
  if (pt === 'commercial' && f.commercialSubtype) {
    params.set('commercial_subtype', f.commercialSubtype);
  }

  // Price bounds (numeric only)
  if (hasMinPrice) params.set('minPrice', String(f.minPrice).trim());
  if (hasMaxPrice) params.set('maxPrice', String(f.maxPrice).trim());

  // Residential config & rooms
  const canHaveStudio = pt === '' || pt === 'apartment';
  const canHaveBeds = pt === '' || pt === 'apartment' || pt === 'villa';
  if (canHaveStudio && f.isStudio) {
    params.set('is_studio', 'true');
  } else if (canHaveBeds && f.bedrooms) {
    if (String(f.bedrooms).endsWith('+')) {
      const minB = parseInt(f.bedrooms, 10);
      if (Number.isInteger(minB) && minB >= 0) {
        params.set('minBedrooms', String(minB));
      }
    } else {
      const exactB = parseInt(f.bedrooms, 10);
      if (Number.isInteger(exactB) && exactB >= 0) {
        params.set('bedrooms', String(exactB));
      }
    }
  }

  if (pt !== 'plot' && f.bathrooms) {
    params.set('bathrooms', String(f.bathrooms));
  }

  if (canHaveBeds && f.maidsRoom) {
    params.set('maids_room', 'true');
  }

  // Area filters — never map UAE BUA to legacy minArea/maxArea
  if (pt !== 'plot') {
    if (String(f.minBua ?? '').trim() !== '') params.set('minBua', String(f.minBua).trim());
    if (String(f.maxBua ?? '').trim() !== '') params.set('maxBua', String(f.maxBua).trim());
  }
  if (pt === 'plot' || pt === 'villa') {
    if (String(f.minPlotArea ?? '').trim() !== '') {
      params.set('minPlotArea', String(f.minPlotArea).trim());
    }
    if (String(f.maxPlotArea ?? '').trim() !== '') {
      params.set('maxPlotArea', String(f.maxPlotArea).trim());
    }
  }

  // UAE Completion, Ownership, Furnishing, Parking, Scenic Views
  if (effectiveCurrency !== 'INR') {
    if (pt !== 'plot' && f.completionStatus) {
      params.set('completion_status', f.completionStatus);
    }
    if (lt !== 'rent' && f.ownershipType) {
      params.set('ownership_type', f.ownershipType);
    }
  }

  if (pt !== 'plot') {
    if (f.furnishingStatus) params.set('furnishing_status', f.furnishingStatus);
    if (f.parkingSpaces) params.set('parking_spaces', String(f.parkingSpaces));
  }

  if (effectiveCurrency !== 'INR' && Array.isArray(f.viewIds) && f.viewIds.length > 0) {
    const cleanIds = [...new Set(f.viewIds.map(Number).filter((n) => Number.isInteger(n) && n > 0))];
    if (cleanIds.length > 0) {
      params.set('view_ids', cleanIds.join(','));
    }
  }

  // Sort mapping (for Plot / INR, map BUA sort to effective area sort)
  let sortParam = f.sort || 'newest';
  if ((pt === 'plot' || effectiveCurrency === 'INR') && sortParam === 'bua_desc') {
    sortParam = 'area_desc';
  } else if ((pt === 'plot' || effectiveCurrency === 'INR') && sortParam === 'bua_asc') {
    sortParam = 'area_asc';
  }
  params.set('sort', sortParam);

  params.set('limit', String(limit));
  params.set('offset', String(offset));

  return params;
}

export function buildPropertyFilterQueryString(filters, pagination) {
  return buildPropertyFilterQueryParams(filters, pagination).toString();
}

function getLabelFromOptions(options, value) {
  return options.find((o) => o.value === value)?.label || value;
}

export function getActiveFilterChips(filters = INITIAL_SEARCH_FILTERS, viewOptions = []) {
  const f = { ...INITIAL_SEARCH_FILTERS, ...(filters || {}) };
  const chips = [];
  const viewList = viewOptions.length > 0 ? viewOptions : FALLBACK_VIEW_OPTIONS;
  const currency = f.currencyCode === 'INR' ? 'INR' : 'AED';

  if (f.currencyCode === 'AED') {
    chips.push({
      id: 'currency',
      label: 'AED Only',
      onRemove: (prev) => handleCurrencyScopeChange(prev, 'ALL'),
    });
  } else if (f.currencyCode === 'INR') {
    chips.push({
      id: 'currency',
      label: 'INR (Legacy)',
      onRemove: (prev) => handleCurrencyScopeChange(prev, 'ALL'),
    });
  }

  if (f.emirate) {
    chips.push({
      id: 'emirate',
      label: EMIRATE_LABEL_MAP[f.emirate] || f.emirate,
      onRemove: (prev) => handleEmirateChange(prev, ''),
    });
  }

  if (String(f.community || '').trim()) {
    chips.push({
      id: 'community',
      label: f.community.trim(),
      onRemove: (prev) => ({ ...prev, community: '' }),
    });
  }

  if (String(f.legacyCity || '').trim()) {
    chips.push({
      id: 'legacyCity',
      label: `City: ${f.legacyCity.trim()}`,
      onRemove: (prev) => ({ ...prev, legacyCity: '' }),
    });
  }

  if (f.listingType) {
    chips.push({
      id: 'listingType',
      label: f.listingType === 'rent' ? 'For Rent' : 'For Sale',
      onRemove: (prev) => handleListingTypeChange(prev, ''),
    });
  }

  if (f.listingType === 'rent' && f.rentalPeriod) {
    chips.push({
      id: 'rentalPeriod',
      label: f.rentalPeriod === 'monthly' ? 'Monthly' : 'Yearly',
      onRemove: (prev) => ({ ...prev, rentalPeriod: '' }),
    });
  }

  if (f.propertyType) {
    chips.push({
      id: 'propertyType',
      label: getLabelFromOptions(PROPERTY_TYPE_FILTER_OPTIONS, f.propertyType),
      onRemove: (prev) => handlePropertyTypeChange(prev, ''),
    });
  }

  if (f.propertyType === 'commercial' && f.commercialSubtype) {
    chips.push({
      id: 'commercialSubtype',
      label: getLabelFromOptions(COMMERCIAL_SUBTYPE_OPTIONS, f.commercialSubtype),
      onRemove: (prev) => ({ ...prev, commercialSubtype: '' }),
    });
  }

  if (f.minPrice || f.maxPrice) {
    const minStr = f.minPrice ? formatCurrencyPrice(f.minPrice, currency) : null;
    const maxStr = f.maxPrice ? formatCurrencyPrice(f.maxPrice, currency) : null;
    const priceLabel =
      minStr && maxStr
        ? `${minStr} – ${maxStr}`
        : minStr
          ? `From ${minStr}`
          : `Up to ${maxStr}`;
    chips.push({
      id: 'price',
      label: priceLabel,
      onRemove: (prev) => ({ ...prev, minPrice: '', maxPrice: '' }),
    });
  }

  if (f.isStudio) {
    chips.push({
      id: 'studio',
      label: 'Studio',
      onRemove: (prev) => ({ ...prev, isStudio: false }),
    });
  } else if (f.bedrooms) {
    chips.push({
      id: 'bedrooms',
      label: `${f.bedrooms} BR`,
      onRemove: (prev) => ({ ...prev, bedrooms: '' }),
    });
  }

  if (f.bathrooms) {
    chips.push({
      id: 'bathrooms',
      label: `${f.bathrooms}+ ${f.propertyType === 'commercial' ? 'Washrooms' : 'Baths'}`,
      onRemove: (prev) => ({ ...prev, bathrooms: '' }),
    });
  }

  if (f.maidsRoom) {
    chips.push({
      id: 'maidsRoom',
      label: "Maid's Room",
      onRemove: (prev) => ({ ...prev, maidsRoom: false }),
    });
  }

  if (f.minBua || f.maxBua) {
    const minStr = f.minBua ? `${formatStandardNumber(Number(f.minBua))}` : null;
    const maxStr = f.maxBua ? `${formatStandardNumber(Number(f.maxBua))}` : null;
    const buaLabel =
      minStr && maxStr
        ? `BUA ${minStr}–${maxStr} sq ft`
        : minStr
          ? `BUA ${minStr}+ sq ft`
          : `BUA ≤ ${maxStr} sq ft`;
    chips.push({
      id: 'bua',
      label: buaLabel,
      onRemove: (prev) => ({ ...prev, minBua: '', maxBua: '' }),
    });
  }

  if (f.minPlotArea || f.maxPlotArea) {
    const minStr = f.minPlotArea ? `${formatStandardNumber(Number(f.minPlotArea))}` : null;
    const maxStr = f.maxPlotArea ? `${formatStandardNumber(Number(f.maxPlotArea))}` : null;
    const plotLabel =
      minStr && maxStr
        ? `Plot ${minStr}–${maxStr} sq ft`
        : minStr
          ? `Plot ${minStr}+ sq ft`
          : `Plot ≤ ${maxStr} sq ft`;
    chips.push({
      id: 'plotArea',
      label: plotLabel,
      onRemove: (prev) => ({ ...prev, minPlotArea: '', maxPlotArea: '' }),
    });
  }

  if (f.completionStatus) {
    chips.push({
      id: 'completionStatus',
      label: getLabelFromOptions(COMPLETION_STATUS_OPTIONS, f.completionStatus),
      onRemove: (prev) => ({ ...prev, completionStatus: '' }),
    });
  }

  if (f.ownershipType && f.listingType !== 'rent') {
    chips.push({
      id: 'ownershipType',
      label: getLabelFromOptions(OWNERSHIP_TYPE_OPTIONS, f.ownershipType),
      onRemove: (prev) => ({ ...prev, ownershipType: '' }),
    });
  }

  if (f.furnishingStatus) {
    const furnList =
      f.propertyType === 'commercial'
        ? COMMERCIAL_FURNISHING_OPTIONS
        : RESIDENTIAL_FURNISHING_OPTIONS;
    chips.push({
      id: 'furnishingStatus',
      label: getLabelFromOptions(furnList, f.furnishingStatus),
      onRemove: (prev) => ({ ...prev, furnishingStatus: '' }),
    });
  }

  if (f.parkingSpaces) {
    chips.push({
      id: 'parkingSpaces',
      label: `${f.parkingSpaces}+ Parking`,
      onRemove: (prev) => ({ ...prev, parkingSpaces: '' }),
    });
  }

  if (Array.isArray(f.viewIds) && f.viewIds.length > 0) {
    f.viewIds.forEach((vid) => {
      const numId = Number(vid);
      const match = viewList.find((v) => Number(v.id) === numId);
      chips.push({
        id: `view:${numId}`,
        label: match?.label || `View #${numId}`,
        onRemove: (prev) => ({
          ...prev,
          viewIds: (prev.viewIds || []).filter((id) => Number(id) !== numId),
        }),
      });
    });
  }

  return chips;
}

export function countActiveFilters(filters = INITIAL_SEARCH_FILTERS) {
  const f = { ...INITIAL_SEARCH_FILTERS, ...(filters || {}) };
  let count = 0;
  if (f.emirate) count += 1;
  if (String(f.community || '').trim()) count += 1;
  if (String(f.legacyCity || '').trim()) count += 1;
  if (f.listingType) count += 1;
  if (f.listingType === 'rent' && f.rentalPeriod) count += 1;
  if (f.propertyType) count += 1;
  if (f.propertyType === 'commercial' && f.commercialSubtype) count += 1;
  if (String(f.minPrice ?? '').trim() !== '' || String(f.maxPrice ?? '').trim() !== '') count += 1;
  if (f.isStudio || f.bedrooms) count += 1;
  if (f.bathrooms) count += 1;
  if (f.maidsRoom) count += 1;
  if (String(f.minBua ?? '').trim() !== '' || String(f.maxBua ?? '').trim() !== '') count += 1;
  if (String(f.minPlotArea ?? '').trim() !== '' || String(f.maxPlotArea ?? '').trim() !== '') {
    count += 1;
  }
  if (f.completionStatus) count += 1;
  if (f.ownershipType && f.listingType !== 'rent') count += 1;
  if (f.furnishingStatus) count += 1;
  if (f.parkingSpaces) count += 1;
  if (Array.isArray(f.viewIds) && f.viewIds.length > 0) count += f.viewIds.length;
  return count;
}

/**
 * Builds the backend payload for `POST /api/recommendations/activity/search`
 * from the applied search/filter state and actual returned result count.
 * Returns null if no search text or filter criterion is active.
 */
export function buildSearchActivityPayload(
  filters = INITIAL_SEARCH_FILTERS,
  { searchQuery = '', resultCount = 0, source = 'filter' } = {}
) {
  const f = { ...INITIAL_SEARCH_FILTERS, ...(filters || {}) };
  const trimmedQuery = String(searchQuery || '').trim();
  const pt = String(f.propertyType || '').trim().toLowerCase();
  const lt = String(f.listingType || '').trim().toLowerCase();
  const currency = String(f.currencyCode || 'ALL').trim().toUpperCase();

  const hasMinPrice = String(f.minPrice ?? '').trim() !== '';
  const hasMaxPrice = String(f.maxPrice ?? '').trim() !== '';
  const isPriceSort = f.sort === 'price_asc' || f.sort === 'price_desc';

  let effectiveCurrency = null;
  if (currency === 'AED' || currency === 'INR') {
    effectiveCurrency = currency;
  } else if (hasMinPrice || hasMaxPrice || isPriceSort) {
    effectiveCurrency = 'AED';
  }

  let bedrooms = null;
  let minBedrooms = null;
  let isStudio = null;
  const canHaveStudio = pt === '' || pt === 'apartment';
  const canHaveBeds = pt === '' || pt === 'apartment' || pt === 'villa';
  if (canHaveStudio && f.isStudio) {
    isStudio = true;
  } else if (canHaveBeds && f.bedrooms) {
    if (String(f.bedrooms).endsWith('+')) {
      const n = parseInt(f.bedrooms, 10);
      if (Number.isInteger(n) && n >= 0) minBedrooms = n;
    } else {
      const n = parseInt(f.bedrooms, 10);
      if (Number.isInteger(n) && n >= 0) bedrooms = n;
    }
  }

  const cleanViews =
    effectiveCurrency !== 'INR' && Array.isArray(f.viewIds) && f.viewIds.length > 0
      ? [...new Set(f.viewIds.map(Number).filter((n) => Number.isInteger(n) && n > 0))]
      : [];

  const extraFilters = {};
  if (f.sort && f.sort !== 'newest') extraFilters.sort = String(f.sort);
  if (effectiveCurrency === 'INR' && String(f.legacyCity || '').trim()) {
    extraFilters.city = String(f.legacyCity).trim();
  }
  if (source) extraFilters.source = String(source);

  const payload = {
    search_query: trimmedQuery || null,
    emirate: effectiveCurrency !== 'INR' && f.emirate ? f.emirate : null,
    community:
      effectiveCurrency !== 'INR' && String(f.community || '').trim()
        ? String(f.community).trim()
        : null,
    listing_type: lt === 'sale' || lt === 'rent' ? lt : null,
    rental_period:
      lt === 'rent' && (f.rentalPeriod === 'monthly' || f.rentalPeriod === 'yearly')
        ? f.rentalPeriod
        : null,
    property_type: pt || null,
    commercial_subtype: pt === 'commercial' && f.commercialSubtype ? f.commercialSubtype : null,
    currency_code: effectiveCurrency,
    min_price: hasMinPrice ? Number(f.minPrice) : null,
    max_price: hasMaxPrice ? Number(f.maxPrice) : null,
    is_studio: isStudio,
    bedrooms,
    min_bedrooms: minBedrooms,
    min_bathrooms: pt !== 'plot' && f.bathrooms ? Number(f.bathrooms) : null,
    min_bua_sqft: pt !== 'plot' && String(f.minBua ?? '').trim() !== '' ? Number(f.minBua) : null,
    max_bua_sqft: pt !== 'plot' && String(f.maxBua ?? '').trim() !== '' ? Number(f.maxBua) : null,
    min_plot_area_sqft:
      (pt === 'plot' || pt === 'villa') && String(f.minPlotArea ?? '').trim() !== ''
        ? Number(f.minPlotArea)
        : null,
    max_plot_area_sqft:
      (pt === 'plot' || pt === 'villa') && String(f.maxPlotArea ?? '').trim() !== ''
        ? Number(f.maxPlotArea)
        : null,
    completion_status:
      effectiveCurrency !== 'INR' && pt !== 'plot' && f.completionStatus
        ? f.completionStatus
        : null,
    ownership_type:
      effectiveCurrency !== 'INR' && lt !== 'rent' && f.ownershipType
        ? f.ownershipType
        : null,
    furnishing_status: pt !== 'plot' && f.furnishingStatus ? f.furnishingStatus : null,
    maids_room: canHaveBeds && f.maidsRoom ? true : null,
    min_parking_spaces: pt !== 'plot' && f.parkingSpaces ? Number(f.parkingSpaces) : null,
    view_ids: cleanViews,
    extra_filters: Object.keys(extraFilters).length > 0 ? extraFilters : null,
    result_count: Number.isInteger(resultCount) && resultCount >= 0 ? resultCount : 0,
  };

  const hasCriterion = Boolean(
    payload.search_query ||
    payload.emirate ||
    payload.community ||
    payload.listing_type ||
    payload.rental_period ||
    payload.property_type ||
    payload.commercial_subtype ||
    payload.currency_code ||
    payload.min_price !== null ||
    payload.max_price !== null ||
    payload.is_studio !== null ||
    payload.bedrooms !== null ||
    payload.min_bedrooms !== null ||
    payload.min_bathrooms !== null ||
    payload.min_bua_sqft !== null ||
    payload.max_bua_sqft !== null ||
    payload.min_plot_area_sqft !== null ||
    payload.max_plot_area_sqft !== null ||
    payload.completion_status ||
    payload.ownership_type ||
    payload.furnishing_status ||
    payload.maids_room !== null ||
    payload.min_parking_spaces !== null ||
    cleanViews.length > 0 ||
    (extraFilters && extraFilters.city)
  );

  return hasCriterion ? payload : null;
}

/**
 * Safely records an authenticated user's submitted search/filter activity.
 * Never throws and never blocks search results if tracking fails or user is unauthenticated.
 */
export async function trackSearchActivity({
  apiBaseUrl,
  token,
  filters,
  searchQuery = '',
  resultCount = 0,
  source = 'filter',
  fetchImpl = fetch,
}) {
  if (!token) {
    return { tracked: false, reason: 'unauthenticated' };
  }
  const payload = buildSearchActivityPayload(filters, {
    searchQuery,
    resultCount,
    source,
  });
  if (!payload) {
    return { tracked: false, reason: 'empty_criteria' };
  }
  try {
    const res = await fetchImpl(`${apiBaseUrl}/recommendations/activity/search`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });
    if (!res || !res.ok) {
      return { tracked: false, reason: 'error', status: res?.status };
    }
    return { tracked: true, payload };
  } catch {
    return { tracked: false, reason: 'error' };
  }
}
