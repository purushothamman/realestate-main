export const DEFAULT_PROPERTY_TYPE_MAP = {
  apartment: 1,
  villa: 2,
  plot: 3,
  commercial: 4,
};

export const INITIAL_SPEC_FIELDS = {
  carpetArea: '',
  builtUpArea: '',
  plotArea: '',
  bedrooms: '',
  bathrooms: '',
  balconies: '',
  furnishingStatus: '',
  yearBuilt: '',
  floorNumber: '',
  totalFloors: '',
  parkingSpaces: '',
  facing: '',
  possessionStatus: '',
  commercialSubtype: '',
  // Type-specific feature fields (stored in property_features)
  liftAvailable: null, // true | false | null
  privateGarden: null, // true | false | null
  plotLength: '',
  plotWidth: '',
  roadWidth: '',
  boundaryWall: null, // true | false | null
  cornerPlot: null, // true | false | null
  zoningType: '',
  pantryAvailable: null, // true | false | null
};

export const FACING_OPTIONS = [
  'North',
  'South',
  'East',
  'West',
  'North-East',
  'North-West',
  'South-East',
  'South-West',
];

export const POSSESSION_OPTIONS = [
  { value: 'ready_to_move', label: 'Ready to Move' },
  { value: 'under_construction', label: 'Under Construction' },
];

export const RESIDENTIAL_FURNISHING_OPTIONS = [
  { value: 'unfurnished', label: 'Unfurnished' },
  { value: 'semi_furnished', label: 'Semi-furnished' },
  { value: 'furnished', label: 'Furnished' },
];

export const COMMERCIAL_FURNISHING_OPTIONS = [
  { value: 'unfurnished', label: 'Unfurnished' },
  { value: 'semi_furnished', label: 'Semi-furnished' },
  { value: 'furnished', label: 'Furnished' },
  { value: 'bare_shell', label: 'Bare Shell' },
  { value: 'warm_shell', label: 'Warm Shell' },
];

export const COMMERCIAL_SUBTYPE_OPTIONS = [
  { value: 'office', label: 'Office' },
  { value: 'shop', label: 'Shop' },
  { value: 'warehouse', label: 'Warehouse' },
  { value: 'showroom', label: 'Showroom' },
];

export const ZONING_OPTIONS = [
  { value: 'residential', label: 'Residential' },
  { value: 'commercial', label: 'Commercial' },
  { value: 'agricultural', label: 'Agricultural' },
  { value: 'mixed_use', label: 'Mixed Use' },
  { value: 'industrial', label: 'Industrial' },
];

export function sanitizeIntInput(text) {
  return String(text ?? '').replace(/[^0-9]/g, '');
}

export function sanitizeDecimalInput(text) {
  const cleaned = String(text ?? '').replace(/[^0-9.]/g, '');
  const parts = cleaned.split('.');
  if (parts.length <= 2) return cleaned;
  return `${parts[0]}.${parts.slice(1).join('')}`;
}

/**
 * Clears fields irrelevant to the newly selected property type
 * while keeping fields that remain relevant.
 */
export function clearIrrelevantFieldsForType(prev, nextType) {
  const updated = { ...prev, propertyType: nextType };

  if (nextType === 'apartment') {
    updated.plotArea = '';
    updated.commercialSubtype = '';
    updated.privateGarden = null;
    updated.plotLength = '';
    updated.plotWidth = '';
    updated.roadWidth = '';
    updated.boundaryWall = null;
    updated.cornerPlot = null;
    updated.zoningType = '';
    updated.pantryAvailable = null;
    if (
      updated.furnishingStatus === 'bare_shell' ||
      updated.furnishingStatus === 'warm_shell'
    ) {
      updated.furnishingStatus = '';
    }
  } else if (nextType === 'villa') {
    updated.floorNumber = '';
    updated.commercialSubtype = '';
    updated.liftAvailable = null;
    updated.plotLength = '';
    updated.plotWidth = '';
    updated.roadWidth = '';
    updated.boundaryWall = null;
    updated.cornerPlot = null;
    updated.zoningType = '';
    updated.pantryAvailable = null;
    if (
      updated.furnishingStatus === 'bare_shell' ||
      updated.furnishingStatus === 'warm_shell'
    ) {
      updated.furnishingStatus = '';
    }
  } else if (nextType === 'plot') {
    updated.area = '';
    updated.carpetArea = '';
    updated.builtUpArea = '';
    updated.bedrooms = '';
    updated.bathrooms = '';
    updated.balconies = '';
    updated.furnishingStatus = '';
    updated.yearBuilt = '';
    updated.floorNumber = '';
    updated.totalFloors = '';
    updated.parkingSpaces = '';
    updated.possessionStatus = '';
    updated.commercialSubtype = '';
    updated.liftAvailable = null;
    updated.privateGarden = null;
    updated.pantryAvailable = null;
  } else if (nextType === 'commercial') {
    updated.bedrooms = '';
    updated.balconies = '';
    updated.plotArea = '';
    updated.liftAvailable = null;
    updated.privateGarden = null;
    updated.plotLength = '';
    updated.plotWidth = '';
    updated.roadWidth = '';
    updated.boundaryWall = null;
    updated.cornerPlot = null;
    updated.zoningType = '';
  }

  return updated;
}

function parseNonNegInt(raw, label, { allowZero = true, max = null } = {}) {
  if (raw === undefined || raw === null || String(raw).trim() === '') {
    return { value: null };
  }
  const str = String(raw).replace(/,/g, '').trim();
  if (!/^-?\d+$/.test(str)) {
    return { error: `${label} must be a whole number` };
  }
  const num = parseInt(str, 10);
  if (!Number.isFinite(num) || num < 0) {
    return { error: `${label} cannot be negative` };
  }
  if (!allowZero && num === 0) {
    return { error: `${label} must be greater than 0` };
  }
  if (max !== null && num > max) {
    return { error: `${label} must be at most ${max}` };
  }
  return { value: num };
}

function parseNonNegFloat(raw, label, { allowZero = false } = {}) {
  if (raw === undefined || raw === null || String(raw).trim() === '') {
    return { value: null };
  }
  const str = String(raw).replace(/,/g, '').trim();
  const num = Number(str);
  if (!Number.isFinite(num)) {
    return { error: `${label} must be a valid number` };
  }
  if (num < 0) {
    return { error: `${label} cannot be negative` };
  }
  if (!allowZero && num === 0) {
    return { error: `${label} must be greater than 0` };
  }
  return { value: num };
}

/**
 * Validates form inputs and builds the exact POST /api/properties/add payload
 * with strict per-property-type nulling of irrelevant fields.
 */
export function validateAndBuildPropertyPayload({
  propertyData,
  effectiveCity,
  uploadedImages = [],
  propertyTypeMap = DEFAULT_PROPERTY_TYPE_MAP,
  defaultState = 'N/A',
  defaultPincode = '',
  extraFields = {},
}) {
  const type = String(propertyData.propertyType || '').trim().toLowerCase();
  const missing = [];

  if (!String(propertyData.title || '').trim()) missing.push('Property Title');
  if (!type) missing.push('Property Type');
  if (!String(propertyData.price || '').trim()) missing.push('Price');
  if (!String(effectiveCity || '').trim()) missing.push('City / Area');
  if (!String(propertyData.address || '').trim()) missing.push('Address');

  if (type === 'apartment' || type === 'villa') {
    if (String(propertyData.bedrooms ?? '').trim() === '') missing.push('BHK / Bedrooms');
    if (String(propertyData.bathrooms ?? '').trim() === '') missing.push('Bathrooms');
  } else if (type === 'plot') {
    if (String(propertyData.plotArea ?? '').trim() === '') missing.push('Plot Area (sq ft)');
  } else if (type === 'commercial') {
    if (!String(propertyData.commercialSubtype || '').trim()) missing.push('Commercial Subtype');
  }

  if (missing.length > 0) {
    return {
      errorTitle: 'Missing Fields',
      error: `Please fill in the following required fields:\n• ${missing.join('\n• ')}`,
    };
  }

  // Price validation
  const priceCheck = parseNonNegFloat(propertyData.price, 'Price', { allowZero: false });
  if (priceCheck.error) return { errorTitle: 'Invalid Input', error: priceCheck.error };

  const currentYear = new Date().getFullYear();
  const isApartment = type === 'apartment';
  const isVilla = type === 'villa';
  const isPlot = type === 'plot';
  const isCommercial = type === 'commercial';

  // Area (kept strictly independent of carpet/built-up/plot area; not used for Plot where plot_area_sqft is primary)
  const areaCheck = !isPlot
    ? parseNonNegFloat(propertyData.area, 'Area (sq ft)', { allowZero: false })
    : { value: null };
  if (areaCheck.error) return { errorTitle: 'Invalid Input', error: areaCheck.error };

  const carpetAreaCheck = !isPlot
    ? parseNonNegFloat(propertyData.carpetArea, 'Carpet Area (sq ft)', { allowZero: false })
    : { value: null };
  if (carpetAreaCheck.error) return { errorTitle: 'Invalid Input', error: carpetAreaCheck.error };

  const builtUpAreaCheck = !isPlot
    ? parseNonNegFloat(propertyData.builtUpArea, 'Built-up Area (sq ft)', { allowZero: false })
    : { value: null };
  if (builtUpAreaCheck.error) return { errorTitle: 'Invalid Input', error: builtUpAreaCheck.error };

  const plotAreaCheck =
    isPlot || isVilla
      ? parseNonNegFloat(propertyData.plotArea, 'Plot Area (sq ft)', { allowZero: false })
      : { value: null };
  if (plotAreaCheck.error) return { errorTitle: 'Invalid Input', error: plotAreaCheck.error };

  const bedroomsCheck =
    isApartment || isVilla
      ? parseNonNegInt(propertyData.bedrooms, 'BHK / Bedrooms', { allowZero: false, max: 50 })
      : { value: null };
  if (bedroomsCheck.error) return { errorTitle: 'Invalid Input', error: bedroomsCheck.error };

  const bathroomsCheck =
    isApartment || isVilla
      ? parseNonNegInt(propertyData.bathrooms, 'Bathrooms', { allowZero: false, max: 50 })
      : isCommercial
        ? parseNonNegInt(propertyData.bathrooms, 'Washrooms', { allowZero: true, max: 50 })
        : { value: null };
  if (bathroomsCheck.error) return { errorTitle: 'Invalid Input', error: bathroomsCheck.error };

  const balconiesCheck =
    isApartment || isVilla
      ? parseNonNegInt(propertyData.balconies, 'Balconies', { allowZero: true, max: 50 })
      : { value: null };
  if (balconiesCheck.error) return { errorTitle: 'Invalid Input', error: balconiesCheck.error };

  const yearBuiltCheck = !isPlot
    ? parseNonNegInt(propertyData.yearBuilt, 'Year Built', { allowZero: false, max: currentYear })
    : { value: null };
  if (yearBuiltCheck.error) return { errorTitle: 'Invalid Input', error: yearBuiltCheck.error };
  if (yearBuiltCheck.value !== null && yearBuiltCheck.value < 1800) {
    return {
      errorTitle: 'Invalid Input',
      error: `Year Built must be between 1800 and ${currentYear}`,
    };
  }

  const floorNumberCheck =
    isApartment || isCommercial
      ? parseNonNegInt(propertyData.floorNumber, 'Floor Number', { allowZero: true, max: 300 })
      : { value: null };
  if (floorNumberCheck.error) return { errorTitle: 'Invalid Input', error: floorNumberCheck.error };

  const totalFloorsCheck =
    isApartment || isVilla || isCommercial
      ? parseNonNegInt(propertyData.totalFloors, 'Total Floors', { allowZero: false, max: 300 })
      : { value: null };
  if (totalFloorsCheck.error) return { errorTitle: 'Invalid Input', error: totalFloorsCheck.error };

  if (
    floorNumberCheck.value !== null &&
    totalFloorsCheck.value !== null &&
    floorNumberCheck.value > totalFloorsCheck.value
  ) {
    return {
      errorTitle: 'Invalid Floor Details',
      error: 'Floor Number cannot exceed Total Floors.',
    };
  }

  const parkingCheck = !isPlot
    ? parseNonNegInt(propertyData.parkingSpaces, 'Parking Spaces', { allowZero: true, max: 100 })
    : { value: null };
  if (parkingCheck.error) return { errorTitle: 'Invalid Input', error: parkingCheck.error };

  // Plot-specific numeric features
  const plotLengthCheck = isPlot
    ? parseNonNegFloat(propertyData.plotLength, 'Plot Length (ft)', { allowZero: false })
    : { value: null };
  if (plotLengthCheck.error) return { errorTitle: 'Invalid Input', error: plotLengthCheck.error };

  const plotWidthCheck = isPlot
    ? parseNonNegFloat(propertyData.plotWidth, 'Plot Width (ft)', { allowZero: false })
    : { value: null };
  if (plotWidthCheck.error) return { errorTitle: 'Invalid Input', error: plotWidthCheck.error };

  const roadWidthCheck = isPlot
    ? parseNonNegFloat(propertyData.roadWidth, 'Road Width (ft)', { allowZero: false })
    : { value: null };
  if (roadWidthCheck.error) return { errorTitle: 'Invalid Input', error: roadWidthCheck.error };

  // Build deduplicated features list (base amenities + type-specific features)
  const featuresMap = new Map();
  const addFeature = (name, value) => {
    if (!name || value === null || value === undefined || value === '') return;
    featuresMap.set(name.toLowerCase(), { name, value: String(value) });
  };

  (propertyData.amenities || []).forEach((a) => addFeature(a, 'true'));

  if (isApartment && propertyData.liftAvailable !== null) {
    addFeature('lift', propertyData.liftAvailable ? 'true' : 'false');
  }
  if (isVilla && propertyData.privateGarden !== null) {
    addFeature('private_garden', propertyData.privateGarden ? 'true' : 'false');
  }
  if (isPlot) {
    if (plotLengthCheck.value !== null) addFeature('plot_length_ft', plotLengthCheck.value);
    if (plotWidthCheck.value !== null) addFeature('plot_width_ft', plotWidthCheck.value);
    if (roadWidthCheck.value !== null) addFeature('road_width_ft', roadWidthCheck.value);
    if (propertyData.boundaryWall !== null) {
      addFeature('boundary_wall', propertyData.boundaryWall ? 'true' : 'false');
    }
    if (propertyData.cornerPlot !== null) {
      addFeature('corner_plot', propertyData.cornerPlot ? 'true' : 'false');
    }
    if (String(propertyData.zoningType || '').trim()) {
      addFeature('zoning_type', String(propertyData.zoningType).trim().toLowerCase());
    }
  }
  if (isCommercial && propertyData.pantryAvailable !== null) {
    addFeature('pantry', propertyData.pantryAvailable ? 'true' : 'false');
  }

  const furnishingValue = !isPlot && propertyData.furnishingStatus
    ? String(propertyData.furnishingStatus).trim().toLowerCase()
    : null;
  const possessionValue = !isPlot && propertyData.possessionStatus
    ? String(propertyData.possessionStatus).trim().toLowerCase()
    : null;
  const facingValue = propertyData.facing ? String(propertyData.facing).trim() : null;
  const commercialSubtypeValue = isCommercial && propertyData.commercialSubtype
    ? String(propertyData.commercialSubtype).trim().toLowerCase()
    : null;

  const payload = {
    ...extraFields,
    title: String(propertyData.title).trim(),
    description: String(propertyData.description || '').trim() || 'No description provided',
    price: priceCheck.value,
    listing_type: propertyData.status || 'sale',
    property_type_id: propertyTypeMap[type] || DEFAULT_PROPERTY_TYPE_MAP[type] || 1,
    address: String(propertyData.address).trim(),
    city: String(effectiveCity).trim(),
    state: String(propertyData.state || '').trim() || defaultState,
    pincode: String(propertyData.pincode || '').trim() || defaultPincode || null,
    area_sqft: areaCheck.value !== null ? Math.round(areaCheck.value) : null,
    carpet_area_sqft: carpetAreaCheck.value !== null ? Math.round(carpetAreaCheck.value) : null,
    built_up_area_sqft: builtUpAreaCheck.value !== null ? Math.round(builtUpAreaCheck.value) : null,
    plot_area_sqft: plotAreaCheck.value !== null ? Math.round(plotAreaCheck.value) : null,
    bedrooms: isApartment || isVilla ? bedroomsCheck.value : null,
    bathrooms: isPlot ? null : bathroomsCheck.value,
    balconies: isApartment || isVilla ? balconiesCheck.value : null,
    furnishing_status: furnishingValue,
    year_built: yearBuiltCheck.value,
    floor_number: isApartment || isCommercial ? floorNumberCheck.value : null,
    total_floors: isApartment || isVilla || isCommercial ? totalFloorsCheck.value : null,
    parking_spaces: !isPlot ? parkingCheck.value : null,
    facing: facingValue,
    possession_status: possessionValue,
    commercial_subtype: commercialSubtypeValue,
    features: Array.from(featuresMap.values()),
    images: uploadedImages.map((url, index) => ({
      image_url: url,
      is_primary: index === 0,
      sort_order: index,
    })),
  };

  return { payload };
}
