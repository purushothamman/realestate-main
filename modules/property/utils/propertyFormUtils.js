export const DEFAULT_PROPERTY_TYPE_MAP = {
  apartment: 1,
  villa: 2,
  plot: 3,
  commercial: 4,
};

export const UAE_EMIRATES = [
  { value: 'dubai', label: 'Dubai' },
  { value: 'abu_dhabi', label: 'Abu Dhabi' },
  { value: 'sharjah', label: 'Sharjah' },
  { value: 'ajman', label: 'Ajman' },
  { value: 'ras_al_khaimah', label: 'Ras Al Khaimah' },
  { value: 'fujairah', label: 'Fujairah' },
  { value: 'umm_al_quwain', label: 'Umm Al Quwain' },
];

export const EMIRATE_LABEL_MAP = UAE_EMIRATES.reduce((acc, item) => {
  acc[item.value] = item.label;
  return acc;
}, {});

export const UAE_COMMUNITY_SUGGESTIONS = {
  dubai: [
    'Dubai Marina',
    'Downtown Dubai',
    'Palm Jumeirah',
    'Business Bay',
    'Jumeirah Village Circle (JVC)',
    'Arabian Ranches',
    'Dubai Hills Estate',
    'Jumeirah Lake Towers (JLT)',
    'Dubai Creek Harbour',
    'DAMAC Hills',
  ],
  abu_dhabi: [
    'Yas Island',
    'Saadiyat Island',
    'Al Reem Island',
    'Al Raha Beach',
    'Khalifa City',
    'Corniche Road',
    'Masdar City',
  ],
  sharjah: ['Aljada', 'Al Majaz', 'Al Khan', 'Tilal City', 'Muwaileh', 'Maryam Island'],
  ajman: ['Al Nuaimiya', 'Al Yasmeen', 'Al Zorah', 'Ajman Corniche', 'Al Rashidiya'],
  ras_al_khaimah: ['Al Hamra Village', 'Mina Al Arab', 'Al Marjan Island', 'Al Nakheel'],
  fujairah: ['Fujairah City Centre', 'Al Faseel', 'Dibba', 'Mereshed'],
  umm_al_quwain: ['Siniya Island', 'Al Salamah', 'Marina', 'Al Raudah'],
};

export const UAE_BUILDING_SUGGESTIONS = {
  'Dubai Marina': ['Marina Gate 1', 'Cayan Tower', 'Princess Tower', 'Emaar Beachfront', 'LIV Residence'],
  'Downtown Dubai': ['Burj Khalifa Residences', 'Address Boulevard', 'Forte', 'Opera Grand', 'Vida Residence'],
  'Palm Jumeirah': ['Shoreline Apartments', 'Oceana Residences', 'Tiara Residences', 'Royal Atlantis Residences'],
  'Business Bay': ['Executive Towers', 'Bay Square', 'Damac Maison', 'Opus Tower', 'UBORA Tower'],
  'Yas Island': ['Water Edge', 'Ansam', 'Mayan', 'Yas Acres'],
  'Al Reem Island': ['Sun & Sky Towers', 'Gate Towers', 'Marina Square', 'Shams Abu Dhabi'],
  Aljada: ['East Boulevard', 'Riff', 'Sokoon', 'Solo'],
};

export const RENTAL_PERIOD_OPTIONS = [
  { value: 'monthly', label: 'Monthly' },
  { value: 'yearly', label: 'Yearly' },
];

export const CHEQUE_COUNT_OPTIONS = [1, 2, 4, 6, 12];

export const COMPLETION_STATUS_OPTIONS = [
  { value: 'ready', label: 'Ready' },
  { value: 'off_plan', label: 'Off-plan' },
];

export const OWNERSHIP_TYPE_OPTIONS = [
  { value: 'freehold', label: 'Freehold' },
  { value: 'leasehold', label: 'Leasehold' },
];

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

export const OFFICE_FITOUT_OPTIONS = [
  { value: 'shell_and_core', label: 'Shell & Core' },
  { value: 'fitted', label: 'Fitted' },
  { value: 'fully_fitted', label: 'Fully Fitted' },
];

export const ZONING_OPTIONS = [
  { value: 'residential', label: 'Residential' },
  { value: 'commercial', label: 'Commercial' },
  { value: 'agricultural', label: 'Agricultural' },
  { value: 'mixed_use', label: 'Mixed Use' },
  { value: 'industrial', label: 'Industrial' },
];

export const FALLBACK_VIEW_OPTIONS = [
  { id: 1, slug: 'sea_view', label: 'Sea View' },
  { id: 2, slug: 'burj_khalifa_view', label: 'Burj Khalifa View' },
  { id: 3, slug: 'marina_view', label: 'Marina View' },
  { id: 4, slug: 'golf_course_view', label: 'Golf Course View' },
  { id: 5, slug: 'community_view', label: 'Community View' },
  { id: 6, slug: 'street_view', label: 'Street View' },
  { id: 7, slug: 'city_skyline_view', label: 'City Skyline View' },
  { id: 8, slug: 'pool_view', label: 'Pool View' },
  { id: 9, slug: 'park_view', label: 'Park View' },
  { id: 10, slug: 'canal_view', label: 'Canal View' },
];

// Canonical amenity catalogs matching backend uaePropertyUtils.js 1:1
const APARTMENT_AMENITY_OPTIONS = [
  { id: 'central_ac', label: 'Central A/C' },
  { id: 'chiller_free', label: 'Chiller Free' },
  { id: 'balcony', label: 'Balcony' },
  { id: 'covered_parking', label: 'Covered Parking' },
  { id: 'shared_pool', label: 'Shared Pool' },
  { id: 'shared_gym', label: 'Shared Gym' },
  { id: 'concierge', label: 'Concierge' },
  { id: 'security', label: '24/7 Security' },
  { id: 'cctv', label: 'CCTV' },
  { id: 'built_in_wardrobes', label: 'Built-in Wardrobes' },
  { id: 'kitchen_appliances', label: 'Kitchen Appliances' },
  { id: 'pets_allowed', label: 'Pets Allowed' },
  { id: 'childrens_play_area', label: "Children's Play Area" },
  { id: 'bbq_area', label: 'BBQ Area' },
  { id: 'lobby_in_building', label: 'Lobby in Building' },
  { id: 'lift', label: 'Lift' },
  { id: 'study_room', label: 'Study Room' },
  { id: 'storage_room', label: 'Storage Room' },
  { id: 'wifi', label: 'Wi-Fi' },
];

const VILLA_AMENITY_OPTIONS = [
  { id: 'private_pool', label: 'Private Pool' },
  { id: 'private_garden', label: 'Private Garden' },
  { id: 'central_ac', label: 'Central A/C' },
  { id: 'chiller_free', label: 'Chiller Free' },
  { id: 'covered_parking', label: 'Covered Parking' },
  { id: 'garage', label: 'Private Garage' },
  { id: 'security', label: '24/7 Security' },
  { id: 'cctv', label: 'CCTV' },
  { id: 'built_in_wardrobes', label: 'Built-in Wardrobes' },
  { id: 'kitchen_appliances', label: 'Kitchen Appliances' },
  { id: 'study_room', label: 'Study Room' },
  { id: 'drivers_room', label: "Driver's Room" },
  { id: 'bbq_area', label: 'BBQ Area' },
  { id: 'pets_allowed', label: 'Pets Allowed' },
  { id: 'private_gym', label: 'Private Gym' },
  { id: 'private_jacuzzi', label: 'Private Jacuzzi' },
  { id: 'shared_pool', label: 'Shared Pool' },
  { id: 'childrens_play_area', label: "Children's Play Area" },
];

const PLOT_AMENITY_OPTIONS = [
  { id: 'utilities_available', label: 'Utilities Available' },
  { id: 'water_connection', label: 'Water Connection' },
  { id: 'electricity_connection', label: 'Electricity Connection' },
  { id: 'sewage_connection', label: 'Sewage Connection' },
  { id: 'paved_road_access', label: 'Paved Road Access' },
  { id: 'security', label: '24/7 Security' },
];

const COMMERCIAL_AMENITIES_BY_SUBTYPE = {
  office: [
    { id: 'central_ac', label: 'Central A/C' },
    { id: 'chiller_free', label: 'Chiller Free' },
    { id: 'covered_parking', label: 'Covered Parking' },
    { id: 'visitor_parking', label: 'Visitor Parking' },
    { id: 'security', label: '24/7 Security' },
    { id: 'cctv', label: 'CCTV' },
    { id: 'concierge', label: 'Concierge' },
    { id: 'fire_fighting_system', label: 'Fire Fighting System' },
    { id: 'power_backup', label: 'Power Backup' },
    { id: 'lift', label: 'Lift' },
    { id: 'conference_room', label: 'Conference Room' },
    { id: 'raised_flooring', label: 'Raised Flooring' },
    { id: 'server_room', label: 'Server Room' },
    { id: 'lobby_in_building', label: 'Lobby in Building' },
    { id: 'wifi', label: 'Wi-Fi' },
  ],
  shop: [
    { id: 'central_ac', label: 'Central A/C' },
    { id: 'chiller_free', label: 'Chiller Free' },
    { id: 'covered_parking', label: 'Covered Parking' },
    { id: 'visitor_parking', label: 'Visitor Parking' },
    { id: 'security', label: '24/7 Security' },
    { id: 'cctv', label: 'CCTV' },
    { id: 'fire_fighting_system', label: 'Fire Fighting System' },
    { id: 'power_backup', label: 'Power Backup' },
    { id: 'mall_facing', label: 'Mall Facing' },
    { id: 'grease_trap', label: 'Grease Trap' },
    { id: 'exhaust_system', label: 'Exhaust System' },
    { id: 'display_windows', label: 'Display Windows' },
    { id: 'water_connection', label: 'Water Connection' },
    { id: 'electricity_connection', label: 'Electricity Connection' },
  ],
  warehouse: [
    { id: 'covered_parking', label: 'Covered Parking' },
    { id: 'security', label: '24/7 Security' },
    { id: 'cctv', label: 'CCTV' },
    { id: 'fire_fighting_system', label: 'Fire Fighting System' },
    { id: 'fire_sprinkler_system', label: 'Fire Sprinkler System' },
    { id: 'power_backup', label: 'Power Backup' },
    { id: 'three_phase_power', label: '3-Phase Power' },
    { id: 'cold_storage', label: 'Cold Storage' },
    { id: 'racking_available', label: 'Racking Available' },
    { id: 'loading_access', label: 'Loading Access' },
    { id: 'water_connection', label: 'Water Connection' },
    { id: 'electricity_connection', label: 'Electricity Connection' },
  ],
  showroom: [
    { id: 'central_ac', label: 'Central A/C' },
    { id: 'chiller_free', label: 'Chiller Free' },
    { id: 'covered_parking', label: 'Covered Parking' },
    { id: 'visitor_parking', label: 'Visitor Parking' },
    { id: 'security', label: '24/7 Security' },
    { id: 'cctv', label: 'CCTV' },
    { id: 'fire_fighting_system', label: 'Fire Fighting System' },
    { id: 'power_backup', label: 'Power Backup' },
    { id: 'lift', label: 'Lift' },
    { id: 'main_road_facing', label: 'Main Road Facing' },
    { id: 'display_windows', label: 'Display Windows' },
    { id: 'water_connection', label: 'Water Connection' },
    { id: 'electricity_connection', label: 'Electricity Connection' },
  ],
};

const COMMERCIAL_BASE_AMENITY_OPTIONS = [
  { id: 'central_ac', label: 'Central A/C' },
  { id: 'covered_parking', label: 'Covered Parking' },
  { id: 'visitor_parking', label: 'Visitor Parking' },
  { id: 'security', label: '24/7 Security' },
  { id: 'cctv', label: 'CCTV' },
  { id: 'fire_fighting_system', label: 'Fire Fighting System' },
  { id: 'power_backup', label: 'Power Backup' },
  { id: 'water_connection', label: 'Water Connection' },
  { id: 'electricity_connection', label: 'Electricity Connection' },
];

export function getAmenitiesForType(propertyType, commercialSubtype = '') {
  const type = String(propertyType || '').trim().toLowerCase();
  const subtype = String(commercialSubtype || '').trim().toLowerCase();
  if (type === 'apartment') return APARTMENT_AMENITY_OPTIONS;
  if (type === 'villa') return VILLA_AMENITY_OPTIONS;
  if (type === 'plot') return PLOT_AMENITY_OPTIONS;
  if (type === 'commercial') {
    return COMMERCIAL_AMENITIES_BY_SUBTYPE[subtype] || COMMERCIAL_BASE_AMENITY_OPTIONS;
  }
  return [];
}

// Structured feature keys managed directly by dedicated inputs (never duplicated in general amenities chips)
const MANAGED_FEATURE_KEYS = new Set([
  'plot_length_ft',
  'plot_width_ft',
  'road_width_ft',
  'gfa_sqft',
  'boundary_wall',
  'corner_plot',
  'zoning_type',
  'fitout_status',
  'cabins',
  'meeting_rooms',
  'pantry',
  'reception_area',
  'frontage_ft',
  'mezzanine_available',
  'food_beverage_approved',
  'street_facing',
  'power_load_kw',
  'ceiling_height_ft',
  'loading_bays',
  'insulated',
  'office_space_included',
  'truck_access',
  'glass_facade',
  'corner_unit',
]);

// All valid backend keys per type & subtype (used to sanitize amenities & preserved features)
const COMMON_BUILT_ALLOWED = [
  'wifi', 'internet', 'broadband_internet', 'parking', 'covered_parking', 'visitor_parking',
  'security', 'cctv', 'concierge', 'central_ac', 'chiller_free', 'power_backup',
  'fire_fighting_system', 'fire_sprinkler_system', 'maintenance_staff', 'waste_disposal',
  'lift', 'elevator', 'service_elevator', 'intercom', 'smart_home',
  'water_connection', 'electricity_connection',
];
const RESIDENTIAL_ALLOWED = [
  ...COMMON_BUILT_ALLOWED, 'gym', 'shared_gym', 'pool', 'shared_pool', 'shared_spa',
  'garden', 'balcony', 'built_in_wardrobes', 'walk_in_closet', 'kitchen_appliances',
  'study_room', 'storage_room', 'laundry_room', 'pets_allowed', 'childrens_play_area',
  'bbq_area', 'barbeque_area', 'lobby_in_building', 'clubhouse', 'maid_service',
  'sauna', 'steam_room', 'jacuzzi',
];
const ALLOWED_FEATURE_MAP = {
  apartment: new Set(RESIDENTIAL_ALLOWED),
  villa: new Set([...RESIDENTIAL_ALLOWED, 'private_garden', 'private_pool', 'private_gym', 'private_jacuzzi', 'drivers_room', 'garage', 'courtyard']),
  plot: new Set([
    'plot_length_ft', 'plot_width_ft', 'road_width_ft', 'boundary_wall', 'corner_plot',
    'zoning_type', 'permitted_height', 'gfa_sqft', 'far_ratio', 'utilities_available',
    'water_connection', 'electricity_connection', 'sewage_connection', 'paved_road_access',
    'security', 'parking', 'garden',
  ]),
  commercial: new Set([
    ...COMMON_BUILT_ALLOWED, 'pantry', 'reception_area', 'conference_room', 'meeting_rooms',
    'washroom_attached', 'storage_room', 'corner_unit', 'main_road_facing', 'street_facing', 'power_load_kw',
  ]),
};

export function isFeatureKeyAllowed(key, propertyType, commercialSubtype) {
  const k = String(key || '').trim().toLowerCase();
  const type = String(propertyType || '').trim().toLowerCase();
  const sub = String(commercialSubtype || '').trim().toLowerCase();
  if (!type) return true;
  if (type === 'commercial') {
    const subOpts = new Set((getAmenitiesForType('commercial', sub) || []).map((a) => a.id));
    if (subOpts.has(k) || ALLOWED_FEATURE_MAP.commercial.has(k)) return true;
    const subSpecific = {
      office: ['fitout_status', 'cabins', 'workstations', 'raised_flooring', 'server_room', 'lobby_in_building'],
      shop: ['frontage_ft', 'mezzanine_available', 'food_beverage_approved', 'grease_trap', 'exhaust_system', 'mall_facing', 'display_windows'],
      warehouse: ['ceiling_height_ft', 'eaves_height_ft', 'loading_bays', 'insulated', 'office_space_included', 'truck_access', 'cold_storage', 'racking_available', 'three_phase_power', 'loading_access'],
      showroom: ['frontage_ft', 'ceiling_height_ft', 'mezzanine_available', 'glass_facade', 'display_windows'],
    };
    return Boolean(sub && subSpecific[sub]?.includes(k));
  }
  return ALLOWED_FEATURE_MAP[type]?.has(k) ?? true;
}

export const INITIAL_SPEC_FIELDS = {
  // UAE Location
  emirate: '',
  community: '',
  buildingName: '',
  makaniNumber: '',
  // Rental & Service Charge
  rentalPeriod: '',
  securityDepositAed: '',
  numberOfCheques: null,
  agencyFeeAed: '',
  serviceChargeAedPerSqftYear: '',
  // Primary Areas & Legacy Area
  builtUpArea: '',
  plotArea: '',
  // Residential / Structural Specs
  isStudio: false,
  bedrooms: '',
  bathrooms: '',
  balconies: '',
  maidsRoom: null, // true | false | null
  furnishingStatus: '',
  yearBuilt: '',
  floorNumber: '',
  totalFloors: '',
  parkingSpaces: '',
  facing: '',
  // Completion & Ownership
  completionStatus: '',
  handoverDate: '',
  paymentPlan: '',
  ownershipType: '',
  reraPermitNumber: '',
  trakheesiQrUrl: '',
  // Commercial Subtype & Subtype-Specific Specs
  commercialSubtype: '',
  fitoutStatus: '',
  cabins: '',
  meetingRooms: '',
  pantryAvailable: null,
  receptionArea: null,
  frontageFt: '',
  mezzanineAvailable: null,
  foodBeverageApproved: null,
  streetFacing: null,
  powerLoadKw: '',
  ceilingHeightFt: '',
  loadingBays: '',
  insulated: null,
  officeSpaceIncluded: null,
  truckAccess: null,
  glassFacade: null,
  cornerUnit: null,
  // Plot-specific feature fields
  plotLength: '',
  plotWidth: '',
  roadWidth: '',
  gfaSqft: '',
  boundaryWall: null,
  cornerPlot: null,
  zoningType: '',
  // Scenic views
  viewIds: [],
};

export const INITIAL_UAE_FORM_STATE = {
  title: '',
  propertyType: '',
  status: 'sale',
  currencyCode: 'AED',
  address: '',
  city: '',
  state: '',
  pincode: '',
  price: '',
  area: '',
  description: '',
  amenities: [],
  images: [],
  ...INITIAL_SPEC_FIELDS,
};

export function sanitizeIntInput(text) {
  return String(text ?? '').replace(/[^0-9]/g, '');
}

export function sanitizeDecimalInput(text) {
  const cleaned = String(text ?? '').replace(/[^0-9.]/g, '');
  const parts = cleaned.split('.');
  if (parts.length <= 2) return cleaned;
  return `${parts[0]}.${parts.slice(1).join('')}`;
}

export function sanitizeMakaniInput(text) {
  return String(text ?? '').replace(/[^0-9\s-]/g, '');
}

function clearPlotFeatures(updated) {
  updated.plotLength = '';
  updated.plotWidth = '';
  updated.roadWidth = '';
  updated.gfaSqft = '';
  updated.boundaryWall = null;
  updated.cornerPlot = null;
  updated.zoningType = '';
}

function clearCommercialFeatures(updated) {
  updated.commercialSubtype = '';
  updated.fitoutStatus = '';
  updated.cabins = '';
  updated.meetingRooms = '';
  updated.pantryAvailable = null;
  updated.receptionArea = null;
  updated.frontageFt = '';
  updated.mezzanineAvailable = null;
  updated.foodBeverageApproved = null;
  updated.streetFacing = null;
  updated.powerLoadKw = '';
  updated.ceilingHeightFt = '';
  updated.loadingBays = '';
  updated.insulated = null;
  updated.officeSpaceIncluded = null;
  updated.truckAccess = null;
  updated.glassFacade = null;
  updated.cornerUnit = null;
}

/**
 * Clears fields irrelevant to the newly selected property type
 * and strips incompatible amenity selections.
 */
export function clearIrrelevantFieldsForType(prev, nextType) {
  const type = String(nextType || '').trim().toLowerCase();
  const updated = { ...prev, propertyType: type };

  if (type === 'apartment') {
    updated.plotArea = '';
    clearPlotFeatures(updated);
    clearCommercialFeatures(updated);
    if (updated.furnishingStatus === 'bare_shell' || updated.furnishingStatus === 'warm_shell') {
      updated.furnishingStatus = '';
    }
  } else if (type === 'villa') {
    updated.isStudio = false;
    if (String(updated.bedrooms) === '0') updated.bedrooms = '';
    updated.floorNumber = '';
    clearPlotFeatures(updated);
    clearCommercialFeatures(updated);
    if (updated.furnishingStatus === 'bare_shell' || updated.furnishingStatus === 'warm_shell') {
      updated.furnishingStatus = '';
    }
  } else if (type === 'plot') {
    updated.area = '';
    updated.builtUpArea = '';
    updated.isStudio = false;
    updated.bedrooms = '';
    updated.bathrooms = '';
    updated.balconies = '';
    updated.maidsRoom = null;
    updated.furnishingStatus = '';
    updated.yearBuilt = '';
    updated.floorNumber = '';
    updated.totalFloors = '';
    updated.parkingSpaces = '';
    updated.completionStatus = '';
    updated.handoverDate = '';
    updated.paymentPlan = '';
    updated.serviceChargeAedPerSqftYear = '';
    clearCommercialFeatures(updated);
  } else if (type === 'commercial') {
    updated.isStudio = false;
    updated.bedrooms = '';
    updated.balconies = '';
    updated.maidsRoom = null;
    updated.plotArea = '';
    clearPlotFeatures(updated);
  }

  updated.amenities = (prev.amenities || []).filter((id) =>
    isFeatureKeyAllowed(id, type, updated.commercialSubtype)
  );
  if (Array.isArray(prev.unmanagedFeatures)) {
    updated.unmanagedFeatures = prev.unmanagedFeatures.filter((f) =>
      isFeatureKeyAllowed(f?.name, type, updated.commercialSubtype)
    );
  }

  return updated;
}

export function clearIrrelevantFieldsForCommercialSubtype(prev, nextSubtype) {
  const subtype = String(nextSubtype || '').trim().toLowerCase();
  const updated = { ...prev, commercialSubtype: subtype };

  if (subtype !== 'office') {
    updated.fitoutStatus = '';
    updated.cabins = '';
    updated.meetingRooms = '';
    updated.pantryAvailable = null;
    updated.receptionArea = null;
  }
  if (subtype !== 'shop' && subtype !== 'showroom') {
    updated.frontageFt = '';
    updated.mezzanineAvailable = null;
  }
  if (subtype !== 'shop') {
    updated.foodBeverageApproved = null;
    updated.streetFacing = null;
  }
  if (subtype !== 'shop' && subtype !== 'warehouse') {
    updated.powerLoadKw = '';
  }
  if (subtype !== 'warehouse' && subtype !== 'showroom') {
    updated.ceilingHeightFt = '';
  }
  if (subtype !== 'warehouse') {
    updated.loadingBays = '';
    updated.insulated = null;
    updated.officeSpaceIncluded = null;
    updated.truckAccess = null;
  }
  if (subtype !== 'showroom') {
    updated.glassFacade = null;
    updated.cornerUnit = null;
  }

  updated.amenities = (prev.amenities || []).filter((id) =>
    isFeatureKeyAllowed(id, prev.propertyType || 'commercial', subtype)
  );
  if (Array.isArray(prev.unmanagedFeatures)) {
    updated.unmanagedFeatures = prev.unmanagedFeatures.filter((f) =>
      isFeatureKeyAllowed(f?.name, prev.propertyType || 'commercial', subtype)
    );
  }

  return updated;
}

export function handleListingStatusChange(prev, nextStatus) {
  const status = String(nextStatus || 'sale').trim().toLowerCase();
  const updated = { ...prev, status };
  if (status === 'sale') {
    updated.rentalPeriod = '';
    updated.securityDepositAed = '';
    updated.numberOfCheques = null;
    updated.agencyFeeAed = '';
  } else if (status === 'rent') {
    updated.ownershipType = '';
  }
  return updated;
}

export function handleCompletionStatusChange(prev, nextCompletion) {
  const updated = { ...prev, completionStatus: nextCompletion };
  if (nextCompletion !== 'off_plan') {
    updated.handoverDate = '';
    updated.paymentPlan = '';
  }
  return updated;
}

export function handleStudioChange(prev, nextIsStudio) {
  const isStudio = Boolean(nextIsStudio);
  return {
    ...prev,
    isStudio,
    bedrooms: isStudio ? '0' : String(prev.bedrooms) === '0' ? '' : prev.bedrooms,
  };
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

function parseNonNegFloat(raw, label, { allowZero = false, roundInt = false } = {}) {
  if (raw === undefined || raw === null || String(raw).trim() === '') {
    return { value: null };
  }
  const str = String(raw).replace(/,/g, '').trim();
  if (!/^-?\d+(\.\d+)?$/.test(str)) {
    return { error: `${label} must be a valid number without currency symbols or text` };
  }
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
  return { value: roundInt ? Math.round(num) : Number(num.toFixed(2)) };
}

function buildFeaturesList(propertyData, { isApartment, isVilla, isPlot, isCommercial }, numericChecks) {
  const featuresMap = new Map();
  const type = propertyData.propertyType;
  const subtype = propertyData.commercialSubtype;

  const addFeature = (name, value) => {
    const cleanName = String(name || '').trim().toLowerCase();
    if (!cleanName || value === null || value === undefined || String(value).trim() === '') return;
    if (!isFeatureKeyAllowed(cleanName, type, subtype)) return;
    featuresMap.set(cleanName, { name: cleanName, value: String(value).trim() });
  };

  // Preserve unmanaged existing features compatible with current type/subtype (for Edit)
  if (Array.isArray(propertyData.unmanagedFeatures)) {
    propertyData.unmanagedFeatures.forEach((f) => {
      if (f?.name) addFeature(f.name, f.value ?? 'true');
    });
  }

  // Dynamic canonical amenities
  (propertyData.amenities || []).forEach((id) => addFeature(id, 'true'));

  if (isPlot) {
    if (numericChecks.plotLengthCheck.value !== null) addFeature('plot_length_ft', numericChecks.plotLengthCheck.value);
    if (numericChecks.plotWidthCheck.value !== null) addFeature('plot_width_ft', numericChecks.plotWidthCheck.value);
    if (numericChecks.roadWidthCheck.value !== null) addFeature('road_width_ft', numericChecks.roadWidthCheck.value);
    if (numericChecks.gfaCheck.value !== null) addFeature('gfa_sqft', numericChecks.gfaCheck.value);
    if (propertyData.boundaryWall !== null && propertyData.boundaryWall !== undefined) {
      addFeature('boundary_wall', propertyData.boundaryWall ? 'true' : 'false');
    }
    if (propertyData.cornerPlot !== null && propertyData.cornerPlot !== undefined) {
      addFeature('corner_plot', propertyData.cornerPlot ? 'true' : 'false');
    }
    if (String(propertyData.zoningType || '').trim()) {
      addFeature('zoning_type', String(propertyData.zoningType).trim().toLowerCase());
    }
  }

  if (isCommercial) {
    if (subtype === 'office') {
      if (propertyData.fitoutStatus) addFeature('fitout_status', String(propertyData.fitoutStatus).trim().toLowerCase());
      if (numericChecks.cabinsCheck.value !== null) addFeature('cabins', numericChecks.cabinsCheck.value);
      if (numericChecks.meetingRoomsCheck.value !== null) addFeature('meeting_rooms', numericChecks.meetingRoomsCheck.value);
      if (propertyData.pantryAvailable !== null && propertyData.pantryAvailable !== undefined) {
        addFeature('pantry', propertyData.pantryAvailable ? 'true' : 'false');
      }
      if (propertyData.receptionArea !== null && propertyData.receptionArea !== undefined) {
        addFeature('reception_area', propertyData.receptionArea ? 'true' : 'false');
      }
    } else if (subtype === 'shop') {
      if (numericChecks.frontageCheck.value !== null) addFeature('frontage_ft', numericChecks.frontageCheck.value);
      if (numericChecks.powerLoadCheck.value !== null) addFeature('power_load_kw', numericChecks.powerLoadCheck.value);
      if (propertyData.mezzanineAvailable !== null && propertyData.mezzanineAvailable !== undefined) {
        addFeature('mezzanine_available', propertyData.mezzanineAvailable ? 'true' : 'false');
      }
      if (propertyData.foodBeverageApproved !== null && propertyData.foodBeverageApproved !== undefined) {
        addFeature('food_beverage_approved', propertyData.foodBeverageApproved ? 'true' : 'false');
      }
      if (propertyData.streetFacing !== null && propertyData.streetFacing !== undefined) {
        addFeature('street_facing', propertyData.streetFacing ? 'true' : 'false');
      }
    } else if (subtype === 'warehouse') {
      if (numericChecks.ceilingHeightCheck.value !== null) addFeature('ceiling_height_ft', numericChecks.ceilingHeightCheck.value);
      if (numericChecks.loadingBaysCheck.value !== null) addFeature('loading_bays', numericChecks.loadingBaysCheck.value);
      if (numericChecks.powerLoadCheck.value !== null) addFeature('power_load_kw', numericChecks.powerLoadCheck.value);
      if (propertyData.insulated !== null && propertyData.insulated !== undefined) {
        addFeature('insulated', propertyData.insulated ? 'true' : 'false');
      }
      if (propertyData.officeSpaceIncluded !== null && propertyData.officeSpaceIncluded !== undefined) {
        addFeature('office_space_included', propertyData.officeSpaceIncluded ? 'true' : 'false');
      }
      if (propertyData.truckAccess !== null && propertyData.truckAccess !== undefined) {
        addFeature('truck_access', propertyData.truckAccess ? 'true' : 'false');
      }
    } else if (subtype === 'showroom') {
      if (numericChecks.frontageCheck.value !== null) addFeature('frontage_ft', numericChecks.frontageCheck.value);
      if (numericChecks.ceilingHeightCheck.value !== null) addFeature('ceiling_height_ft', numericChecks.ceilingHeightCheck.value);
      if (propertyData.mezzanineAvailable !== null && propertyData.mezzanineAvailable !== undefined) {
        addFeature('mezzanine_available', propertyData.mezzanineAvailable ? 'true' : 'false');
      }
      if (propertyData.glassFacade !== null && propertyData.glassFacade !== undefined) {
        addFeature('glass_facade', propertyData.glassFacade ? 'true' : 'false');
      }
      if (propertyData.cornerUnit !== null && propertyData.cornerUnit !== undefined) {
        addFeature('corner_unit', propertyData.cornerUnit ? 'true' : 'false');
      }
    }
  }

  // Note: for Apartment/Villa, unused vars are ignored cleanly
  void isApartment;
  void isVilla;

  return Array.from(featuresMap.values());
}

export const FORM_FIELD_VISUAL_ORDER = [
  'builder',
  'title',
  'propertyType',
  'status',
  'emirate',
  'community',
  'buildingName',
  'city',
  'state',
  'address',
  'pincode',
  'makaniNumber',
  'price',
  'area',
  'rentalPeriod',
  'numberOfCheques',
  'securityDepositAed',
  'agencyFeeAed',
  'serviceChargeAedPerSqftYear',
  'commercialSubtype',
  'bedrooms',
  'bathrooms',
  'balconies',
  'plotArea',
  'gfaSqft',
  'plotLength',
  'plotWidth',
  'roadWidth',
  'floorNumber',
  'totalFloors',
  'cabins',
  'meetingRooms',
  'frontageFt',
  'ceilingHeightFt',
  'loadingBays',
  'powerLoadKw',
  'builtUpArea',
  'yearBuilt',
  'parkingSpaces',
  'trakheesiQrUrl',
];

function sortFieldsByVisualOrder(fieldKeys = []) {
  const unique = Array.from(new Set(fieldKeys.filter(Boolean)));
  return unique.sort((a, b) => {
    const idxA = FORM_FIELD_VISUAL_ORDER.indexOf(a);
    const idxB = FORM_FIELD_VISUAL_ORDER.indexOf(b);
    const rankA = idxA === -1 ? Number.MAX_SAFE_INTEGER : idxA;
    const rankB = idxB === -1 ? Number.MAX_SAFE_INTEGER : idxB;
    return rankA - rankB;
  });
}

function validateCommonAndTypeSpecs(propertyData, { isLegacyInr = false, isEdit = false } = {}) {
  const type = String(propertyData.propertyType || '').trim().toLowerCase();
  const isApartment = type === 'apartment';
  const isVilla = type === 'villa';
  const isPlot = type === 'plot';
  const isCommercial = type === 'commercial';
  const listingStatus = String(propertyData.status || 'sale').trim().toLowerCase();
  const isRent = listingStatus === 'rent';
  const isSale = listingStatus === 'sale';

  const missing = [];
  const missingFields = [];
  const addMissing = (fieldKey, label) => {
    missing.push(label);
    missingFields.push(fieldKey);
  };

  if (!String(propertyData.title || '').trim()) addMissing('title', 'Property Title');
  if (!type) addMissing('propertyType', 'Property Type');
  if (String(propertyData.price ?? '').trim() === '') {
    addMissing('price', isLegacyInr ? 'Price (₹)' : 'Price (AED)');
  }

  if (isLegacyInr) {
    if (!String(propertyData.city || '').trim()) addMissing('city', 'City');
    if (!String(propertyData.address || '').trim()) addMissing('address', 'Address');
  } else {
    if (!String(propertyData.emirate || '').trim()) addMissing('emirate', 'Emirate');
    if (!String(propertyData.community || '').trim()) addMissing('community', 'Community');
    if (!String(propertyData.address || '').trim()) addMissing('address', 'Address');
  }

  if (!isLegacyInr && isRent && !String(propertyData.rentalPeriod || '').trim()) {
    addMissing('rentalPeriod', 'Rental Period (Monthly / Yearly)');
  }

  if (!isLegacyInr) {
    if (isApartment) {
      if (!propertyData.isStudio && String(propertyData.bedrooms ?? '').trim() === '') {
        addMissing('bedrooms', 'Bedrooms (BR) or Studio');
      }
      if (String(propertyData.bathrooms ?? '').trim() === '') addMissing('bathrooms', 'Bathrooms');
    } else if (isVilla) {
      if (String(propertyData.bedrooms ?? '').trim() === '') addMissing('bedrooms', 'Bedrooms (BR)');
      if (String(propertyData.bathrooms ?? '').trim() === '') addMissing('bathrooms', 'Bathrooms');
    } else if (isPlot) {
      if (String(propertyData.plotArea ?? '').trim() === '') addMissing('plotArea', 'Plot Area (sq ft)');
    } else if (isCommercial) {
      if (!String(propertyData.commercialSubtype || '').trim()) addMissing('commercialSubtype', 'Commercial Subtype');
    }
  } else if (isPlot && String(propertyData.plotArea ?? '').trim() === '') {
    addMissing('plotArea', 'Plot Area (sq ft)');
  }

  if (missing.length > 0) {
    const orderedMissingFields = sortFieldsByVisualOrder(missingFields);
    return {
      errorTitle: 'Missing Fields',
      error: `Please fill in the following required fields:\n• ${missing.join('\n• ')}`,
      firstInvalidField: orderedMissingFields[0] || null,
      invalidFields: orderedMissingFields,
    };
  }

  const priceCheck = parseNonNegFloat(propertyData.price, 'Price', { allowZero: false });
  if (priceCheck.error) {
    return {
      errorTitle: 'Invalid Price',
      error: priceCheck.error,
      firstInvalidField: 'price',
      invalidFields: ['price'],
    };
  }

  // Makani optional validation (5-20 chars, digits/spaces/hyphens)
  const makaniStr = String(propertyData.makaniNumber || '').trim();
  if (makaniStr && !/^[0-9\s-]{5,20}$/.test(makaniStr)) {
    return {
      errorTitle: 'Invalid Makani Number',
      error: 'Makani number must contain only digits (5–20 characters, spaces/hyphens allowed).',
      firstInvalidField: 'makaniNumber',
      invalidFields: ['makaniNumber'],
    };
  }

  // Trakheesi QR URL optional validation
  const trakheesiStr = String(propertyData.trakheesiQrUrl || '').trim();
  if (trakheesiStr && !/^https?:\/\/\S+$/i.test(trakheesiStr)) {
    return {
      errorTitle: 'Invalid URL',
      error: 'Trakheesi QR URL must start with http:// or https://.',
      firstInvalidField: 'trakheesiQrUrl',
      invalidFields: ['trakheesiQrUrl'],
    };
  }

  // Rental fields validation
  const depositCheck =
    !isLegacyInr && isRent
      ? parseNonNegFloat(propertyData.securityDepositAed, 'Security Deposit (AED)', { allowZero: true })
      : { value: null };
  if (depositCheck.error) {
    return {
      errorTitle: 'Invalid Input',
      error: depositCheck.error,
      firstInvalidField: 'securityDepositAed',
      invalidFields: ['securityDepositAed'],
    };
  }

  const agencyFeeCheck =
    !isLegacyInr && isRent
      ? parseNonNegFloat(propertyData.agencyFeeAed, 'Agency Fee (AED)', { allowZero: true })
      : { value: null };
  if (agencyFeeCheck.error) {
    return {
      errorTitle: 'Invalid Input',
      error: agencyFeeCheck.error,
      firstInvalidField: 'agencyFeeAed',
      invalidFields: ['agencyFeeAed'],
    };
  }

  let chequesVal = null;
  if (!isLegacyInr && isRent && propertyData.numberOfCheques !== null && propertyData.numberOfCheques !== undefined && propertyData.numberOfCheques !== '') {
    const cNum = Number(propertyData.numberOfCheques);
    if (!CHEQUE_COUNT_OPTIONS.includes(cNum)) {
      return {
        errorTitle: 'Invalid Input',
        error: `Number of Cheques must be one of: ${CHEQUE_COUNT_OPTIONS.join(', ')}`,
        firstInvalidField: 'numberOfCheques',
        invalidFields: ['numberOfCheques'],
      };
    }
    chequesVal = cNum;
  }

  const serviceChargeCheck =
    !isPlot
      ? parseNonNegFloat(propertyData.serviceChargeAedPerSqftYear, 'Service Charge (AED/sqft/year)', { allowZero: true })
      : { value: null };
  if (serviceChargeCheck.error) {
    return {
      errorTitle: 'Invalid Input',
      error: serviceChargeCheck.error,
      firstInvalidField: 'serviceChargeAedPerSqftYear',
      invalidFields: ['serviceChargeAedPerSqftYear'],
    };
  }

  // Area checks — strictly independent! Never copy values between area_sqft, built_up_area_sqft, and plot_area_sqft.
  const buaCheck = !isPlot
    ? parseNonNegFloat(propertyData.builtUpArea, 'Built-up Area (BUA)', { allowZero: false, roundInt: true })
    : { value: null };
  if (buaCheck.error) {
    return {
      errorTitle: 'Invalid Input',
      error: buaCheck.error,
      firstInvalidField: 'builtUpArea',
      invalidFields: ['builtUpArea'],
    };
  }

  const plotAreaCheck =
    isPlot || isVilla
      ? parseNonNegFloat(propertyData.plotArea, 'Plot Area (sq ft)', { allowZero: false, roundInt: true })
      : { value: null };
  if (plotAreaCheck.error) {
    return {
      errorTitle: 'Invalid Input',
      error: plotAreaCheck.error,
      firstInvalidField: 'plotArea',
      invalidFields: ['plotArea'],
    };
  }

  const legacyAreaCheck =
    isLegacyInr && !isPlot
      ? parseNonNegFloat(propertyData.area, 'Area (sq ft)', { allowZero: false, roundInt: true })
      : { value: null };
  if (legacyAreaCheck.error) {
    return {
      errorTitle: 'Invalid Input',
      error: legacyAreaCheck.error,
      firstInvalidField: 'area',
      invalidFields: ['area'],
    };
  }

  // Studio & Bedrooms
  if (isApartment && propertyData.isStudio) {
    const rawBedStr = String(propertyData.bedrooms ?? '').trim();
    if (rawBedStr !== '' && Number(rawBedStr) > 0) {
      return {
        errorTitle: 'Incompatible Selection',
        error: 'Studio apartments cannot have a positive bedroom count.',
        firstInvalidField: 'bedrooms',
        invalidFields: ['bedrooms'],
      };
    }
  }

  let bedroomsVal = null;
  let isStudioVal = null;
  if (isApartment) {
    isStudioVal = Boolean(propertyData.isStudio);
    if (isStudioVal) {
      bedroomsVal = 0;
    } else {
      const bCheck = parseNonNegInt(propertyData.bedrooms, 'Bedrooms (BR)', {
        allowZero: isLegacyInr,
        max: 50,
      });
      if (bCheck.error) {
        return {
          errorTitle: 'Invalid Input',
          error: bCheck.error,
          firstInvalidField: 'bedrooms',
          invalidFields: ['bedrooms'],
        };
      }
      bedroomsVal = bCheck.value;
    }
  } else if (isVilla) {
    isStudioVal = false;
    const bCheck = parseNonNegInt(propertyData.bedrooms, 'Bedrooms (BR)', {
      allowZero: isLegacyInr,
      max: 50,
    });
    if (bCheck.error) {
      return {
        errorTitle: 'Invalid Input',
        error: bCheck.error,
        firstInvalidField: 'bedrooms',
        invalidFields: ['bedrooms'],
      };
    }
    bedroomsVal = bCheck.value;
  }

  const bathroomsCheck =
    isApartment || isVilla
      ? parseNonNegInt(propertyData.bathrooms, 'Bathrooms', { allowZero: isLegacyInr, max: 50 })
      : isCommercial
        ? parseNonNegInt(propertyData.bathrooms, 'Washrooms', { allowZero: true, max: 50 })
        : { value: null };
  if (bathroomsCheck.error) {
    return {
      errorTitle: 'Invalid Input',
      error: bathroomsCheck.error,
      firstInvalidField: 'bathrooms',
      invalidFields: ['bathrooms'],
    };
  }

  const balconiesCheck =
    isApartment || isVilla
      ? parseNonNegInt(propertyData.balconies, 'Balconies', { allowZero: true, max: 50 })
      : { value: null };
  if (balconiesCheck.error) {
    return {
      errorTitle: 'Invalid Input',
      error: balconiesCheck.error,
      firstInvalidField: 'balconies',
      invalidFields: ['balconies'],
    };
  }

  const currentYear = new Date().getFullYear();
  const yearBuiltCheck = !isPlot
    ? parseNonNegInt(propertyData.yearBuilt, 'Year Built', { allowZero: false, max: currentYear })
    : { value: null };
  if (yearBuiltCheck.error) {
    return {
      errorTitle: 'Invalid Input',
      error: yearBuiltCheck.error,
      firstInvalidField: 'yearBuilt',
      invalidFields: ['yearBuilt'],
    };
  }
  if (yearBuiltCheck.value !== null && yearBuiltCheck.value < 1800) {
    return {
      errorTitle: 'Invalid Input',
      error: `Year Built must be between 1800 and ${currentYear}`,
      firstInvalidField: 'yearBuilt',
      invalidFields: ['yearBuilt'],
    };
  }

  const floorNumberCheck =
    isApartment || isCommercial
      ? parseNonNegInt(propertyData.floorNumber, 'Floor Number', { allowZero: true, max: 300 })
      : { value: null };
  if (floorNumberCheck.error) {
    return {
      errorTitle: 'Invalid Input',
      error: floorNumberCheck.error,
      firstInvalidField: 'floorNumber',
      invalidFields: ['floorNumber'],
    };
  }

  const totalFloorsCheck =
    isApartment || isVilla || isCommercial
      ? parseNonNegInt(propertyData.totalFloors, 'Total Floors', { allowZero: false, max: 300 })
      : { value: null };
  if (totalFloorsCheck.error) {
    return {
      errorTitle: 'Invalid Input',
      error: totalFloorsCheck.error,
      firstInvalidField: 'totalFloors',
      invalidFields: ['totalFloors'],
    };
  }

  if (
    floorNumberCheck.value !== null &&
    totalFloorsCheck.value !== null &&
    floorNumberCheck.value > totalFloorsCheck.value
  ) {
    return {
      errorTitle: 'Invalid Floor Details',
      error: 'Floor Number cannot exceed Total Floors.',
      firstInvalidField: 'floorNumber',
      invalidFields: ['floorNumber', 'totalFloors'],
    };
  }

  const parkingCheck = !isPlot
    ? parseNonNegInt(propertyData.parkingSpaces, 'Parking Spaces', { allowZero: true, max: 100 })
    : { value: null };
  if (parkingCheck.error) {
    return {
      errorTitle: 'Invalid Input',
      error: parkingCheck.error,
      firstInvalidField: 'parkingSpaces',
      invalidFields: ['parkingSpaces'],
    };
  }

  // Plot numeric features
  const plotLengthCheck = isPlot
    ? parseNonNegFloat(propertyData.plotLength, 'Plot Length (ft)', { allowZero: false })
    : { value: null };
  if (plotLengthCheck.error) {
    return {
      errorTitle: 'Invalid Input',
      error: plotLengthCheck.error,
      firstInvalidField: 'plotLength',
      invalidFields: ['plotLength'],
    };
  }

  const plotWidthCheck = isPlot
    ? parseNonNegFloat(propertyData.plotWidth, 'Plot Width (ft)', { allowZero: false })
    : { value: null };
  if (plotWidthCheck.error) {
    return {
      errorTitle: 'Invalid Input',
      error: plotWidthCheck.error,
      firstInvalidField: 'plotWidth',
      invalidFields: ['plotWidth'],
    };
  }

  const roadWidthCheck = isPlot
    ? parseNonNegFloat(propertyData.roadWidth, 'Road Width (ft)', { allowZero: false })
    : { value: null };
  if (roadWidthCheck.error) {
    return {
      errorTitle: 'Invalid Input',
      error: roadWidthCheck.error,
      firstInvalidField: 'roadWidth',
      invalidFields: ['roadWidth'],
    };
  }

  const gfaCheck = isPlot
    ? parseNonNegFloat(propertyData.gfaSqft, 'GFA (sq ft)', { allowZero: false, roundInt: true })
    : { value: null };
  if (gfaCheck.error) {
    return {
      errorTitle: 'Invalid Input',
      error: gfaCheck.error,
      firstInvalidField: 'gfaSqft',
      invalidFields: ['gfaSqft'],
    };
  }

  // Commercial subtype numeric features
  const subtype = isCommercial ? String(propertyData.commercialSubtype || '').trim().toLowerCase() : '';
  const cabinsCheck =
    isCommercial && subtype === 'office'
      ? parseNonNegInt(propertyData.cabins, 'Cabins', { allowZero: true, max: 500 })
      : { value: null };
  if (cabinsCheck.error) {
    return {
      errorTitle: 'Invalid Input',
      error: cabinsCheck.error,
      firstInvalidField: 'cabins',
      invalidFields: ['cabins'],
    };
  }

  const meetingRoomsCheck =
    isCommercial && subtype === 'office'
      ? parseNonNegInt(propertyData.meetingRooms, 'Meeting Rooms', { allowZero: true, max: 100 })
      : { value: null };
  if (meetingRoomsCheck.error) {
    return {
      errorTitle: 'Invalid Input',
      error: meetingRoomsCheck.error,
      firstInvalidField: 'meetingRooms',
      invalidFields: ['meetingRooms'],
    };
  }

  const frontageCheck =
    isCommercial && (subtype === 'shop' || subtype === 'showroom')
      ? parseNonNegFloat(propertyData.frontageFt, 'Frontage (ft)', { allowZero: false })
      : { value: null };
  if (frontageCheck.error) {
    return {
      errorTitle: 'Invalid Input',
      error: frontageCheck.error,
      firstInvalidField: 'frontageFt',
      invalidFields: ['frontageFt'],
    };
  }

  const ceilingHeightCheck =
    isCommercial && (subtype === 'warehouse' || subtype === 'showroom')
      ? parseNonNegFloat(propertyData.ceilingHeightFt, 'Ceiling Height (ft)', { allowZero: false })
      : { value: null };
  if (ceilingHeightCheck.error) {
    return {
      errorTitle: 'Invalid Input',
      error: ceilingHeightCheck.error,
      firstInvalidField: 'ceilingHeightFt',
      invalidFields: ['ceilingHeightFt'],
    };
  }

  const loadingBaysCheck =
    isCommercial && subtype === 'warehouse'
      ? parseNonNegInt(propertyData.loadingBays, 'Loading Bays', { allowZero: true, max: 200 })
      : { value: null };
  if (loadingBaysCheck.error) {
    return {
      errorTitle: 'Invalid Input',
      error: loadingBaysCheck.error,
      firstInvalidField: 'loadingBays',
      invalidFields: ['loadingBays'],
    };
  }

  const powerLoadCheck =
    isCommercial && (subtype === 'shop' || subtype === 'warehouse')
      ? parseNonNegFloat(propertyData.powerLoadKw, 'Power Load (kW)', { allowZero: false })
      : { value: null };
  if (powerLoadCheck.error) {
    return {
      errorTitle: 'Invalid Input',
      error: powerLoadCheck.error,
      firstInvalidField: 'powerLoadKw',
      invalidFields: ['powerLoadKw'],
    };
  }

  const completionVal = !isPlot && propertyData.completionStatus
    ? String(propertyData.completionStatus).trim().toLowerCase()
    : null;
  const handoverVal =
    !isPlot && completionVal === 'off_plan' && String(propertyData.handoverDate || '').trim()
      ? String(propertyData.handoverDate).trim()
      : null;
  const paymentPlanVal =
    !isPlot && completionVal === 'off_plan' && String(propertyData.paymentPlan || '').trim()
      ? String(propertyData.paymentPlan).trim()
      : null;
  const ownershipVal =
    isSale && propertyData.ownershipType
      ? String(propertyData.ownershipType).trim().toLowerCase()
      : null;

  const features = buildFeaturesList(
    propertyData,
    { isApartment, isVilla, isPlot, isCommercial },
    {
      plotLengthCheck,
      plotWidthCheck,
      roadWidthCheck,
      gfaCheck,
      cabinsCheck,
      meetingRoomsCheck,
      frontageCheck,
      ceilingHeightCheck,
      loadingBaysCheck,
      powerLoadCheck,
    }
  );

  const viewIds = Array.from(
    new Set(
      (propertyData.viewIds || [])
        .map((id) => Number(id))
        .filter((n) => Number.isInteger(n) && n > 0)
    )
  );

  const emirateVal = !isLegacyInr && propertyData.emirate
    ? String(propertyData.emirate).trim().toLowerCase()
    : propertyData.emirate
      ? String(propertyData.emirate).trim().toLowerCase()
      : null;
  const communityVal = String(propertyData.community || '').trim() || null;
  const buildingVal = String(propertyData.buildingName || '').trim() || null;

  const emirateLabel = emirateVal ? EMIRATE_LABEL_MAP[emirateVal] || emirateVal : '';
  const cityForBackend = isLegacyInr
    ? String(propertyData.city || '').trim()
    : emirateLabel;
  const stateForBackend = isLegacyInr
    ? String(propertyData.state || '').trim()
    : 'UAE';

  const result = {
    title: String(propertyData.title).trim(),
    description: String(propertyData.description || '').trim() || 'No description provided',
    price: priceCheck.value,
    currency_code: isLegacyInr ? 'INR' : 'AED',
    listing_type: listingStatus,
    rental_period: isRent && propertyData.rentalPeriod ? String(propertyData.rentalPeriod).trim().toLowerCase() : null,
    security_deposit_aed: isRent ? depositCheck.value : null,
    number_of_cheques: isRent ? chequesVal : null,
    agency_fee_aed: isRent ? agencyFeeCheck.value : null,
    service_charge_aed_per_sqft_year: !isPlot ? serviceChargeCheck.value : null,
    propertyType: type,
    emirate: emirateVal,
    community: communityVal,
    building_name: buildingVal,
    makani_number: makaniStr || null,
    address: String(propertyData.address).trim(),
    city: cityForBackend,
    state: stateForBackend,
    pincode: isLegacyInr ? String(propertyData.pincode || '').trim() || null : null,
    built_up_area_sqft: !isPlot ? buaCheck.value : null,
    plot_area_sqft: isPlot || isVilla ? plotAreaCheck.value : null,
    bedrooms: bedroomsVal,
    is_studio: isStudioVal,
    maids_room:
      isApartment || isVilla
        ? propertyData.maidsRoom === true
          ? true
          : propertyData.maidsRoom === false
            ? false
            : null
        : null,
    bathrooms: isPlot ? null : bathroomsCheck.value,
    balconies: isApartment || isVilla ? balconiesCheck.value : null,
    furnishing_status:
      !isPlot && propertyData.furnishingStatus
        ? String(propertyData.furnishingStatus).trim().toLowerCase()
        : null,
    year_built: !isPlot ? yearBuiltCheck.value : null,
    floor_number: isApartment || isCommercial ? floorNumberCheck.value : null,
    total_floors: isApartment || isVilla || isCommercial ? totalFloorsCheck.value : null,
    parking_spaces: !isPlot ? parkingCheck.value : null,
    facing: String(propertyData.facing || '').trim() || null,
    completion_status: completionVal,
    handover_date: handoverVal,
    payment_plan: paymentPlanVal,
    ownership_type: ownershipVal,
    rera_permit_number: String(propertyData.reraPermitNumber || '').trim() || null,
    trakheesi_qr_url: trakheesiStr || null,
    commercial_subtype: isCommercial ? subtype || null : null,
    view_ids: viewIds,
    features,
  };

  if (isEdit && isLegacyInr) {
    result.area_sqft = isPlot ? null : legacyAreaCheck.value;
  }

  return { data: result };
}

/**
 * Uses the existing validation logic as the single source of truth to determine
 * whether a specific field is currently invalid (used to clear highlights as soon
 * as the field becomes valid or no longer applies).
 */
export function isPropertyFieldInvalid(fieldKey, propertyData, options = {}) {
  if (!fieldKey || !propertyData) return false;
  const checked = validateCommonAndTypeSpecs(propertyData, options);
  if (!checked.error) return false;
  if (Array.isArray(checked.invalidFields)) {
    return checked.invalidFields.includes(fieldKey);
  }
  return checked.firstInvalidField === fieldKey;
}

/**
 * Validates form inputs and builds the exact POST /api/properties/add UAE payload.
 */
export function validateAndBuildPropertyPayload({
  propertyData,
  uploadedImages = [],
  propertyTypeMap = DEFAULT_PROPERTY_TYPE_MAP,
  extraFields = {},
}) {
  const checked = validateCommonAndTypeSpecs(propertyData, { isLegacyInr: false, isEdit: false });
  if (checked.error) {
    return {
      errorTitle: checked.errorTitle,
      error: checked.error,
      firstInvalidField: checked.firstInvalidField || null,
      invalidFields: checked.invalidFields || [],
    };
  }

  const d = checked.data;
  const payload = {
    ...extraFields,
    title: d.title,
    description: d.description,
    price: d.price,
    currency_code: 'AED',
    listing_type: d.listing_type,
    rental_period: d.rental_period,
    security_deposit_aed: d.security_deposit_aed,
    number_of_cheques: d.number_of_cheques,
    agency_fee_aed: d.agency_fee_aed,
    service_charge_aed_per_sqft_year: d.service_charge_aed_per_sqft_year,
    property_type_id: propertyTypeMap[d.propertyType] || DEFAULT_PROPERTY_TYPE_MAP[d.propertyType] || 1,
    emirate: d.emirate,
    community: d.community,
    building_name: d.building_name,
    makani_number: d.makani_number,
    address: d.address,
    city: d.city,
    state: d.state,
    area_sqft: null,
    carpet_area_sqft: null,
    built_up_area_sqft: d.built_up_area_sqft,
    plot_area_sqft: d.plot_area_sqft,
    bedrooms: d.bedrooms,
    is_studio: d.is_studio,
    maids_room: d.maids_room,
    bathrooms: d.bathrooms,
    balconies: d.balconies,
    furnishing_status: d.furnishing_status,
    year_built: d.year_built,
    floor_number: d.floor_number,
    total_floors: d.total_floors,
    parking_spaces: d.parking_spaces,
    facing: d.facing,
    completion_status: d.completion_status,
    handover_date: d.handover_date,
    payment_plan: d.payment_plan,
    ownership_type: d.ownership_type,
    rera_permit_number: d.rera_permit_number,
    trakheesi_qr_url: d.trakheesi_qr_url,
    commercial_subtype: d.commercial_subtype,
    view_ids: d.view_ids,
    features: d.features,
    images: uploadedImages.map((url, index) => ({
      image_url: url,
      is_primary: index === 0,
      sort_order: index,
    })),
  };

  return { payload };
}

/**
 * Hydrates Edit form state from a backend/route property record (supports both UAE AED and legacy INR).
 */
export function hydrateEditFormFromProperty(prop = {}) {
  const typeIdToKey = { 1: 'apartment', 2: 'villa', 3: 'plot', 4: 'commercial' };
  let resolvedType = '';
  const rawType = prop.propertyType || prop.propertyTypeName || prop.property_type || prop.type;
  if (rawType && Object.values(typeIdToKey).includes(String(rawType).toLowerCase())) {
    resolvedType = String(rawType).toLowerCase();
  } else if (prop.property_type_id) {
    resolvedType = typeIdToKey[Number(prop.property_type_id)] || '';
  }

  const currencyCode = String(prop.currency_code || prop.currencyCode || 'AED').toUpperCase();
  const isLegacyInr = currencyCode === 'INR';

  const statusRaw = String(prop.listing_type || prop.listingType || prop.purpose || prop.status || 'sale').toLowerCase();
  const listingStatus = statusRaw === 'rent' ? 'rent' : 'sale';

  // Extract features (amenities vs structured type-specific features vs unmanaged legacy features)
  const rawFeatures = Array.isArray(prop.features) ? prop.features : [];
  const featureValMap = new Map();
  const amenitiesSet = new Set();
  const unmanagedFeatures = [];

  const subtype = String(prop.commercial_subtype || prop.commercialSubtype || '').trim().toLowerCase();
  const allowedChips = new Set((getAmenitiesForType(resolvedType, subtype) || []).map((a) => a.id));

  if (Array.isArray(prop.amenities)) {
    prop.amenities.forEach((a) => {
      const k = String(a || '').trim().toLowerCase();
      if (k) amenitiesSet.add(k);
    });
  }

  rawFeatures.forEach((f) => {
    if (!f) return;
    const key = String(f.name || f.feature_name || '').trim().toLowerCase();
    if (!key) return;
    const val = f.value ?? f.feature_value;
    featureValMap.set(key, val);

    if (MANAGED_FEATURE_KEYS.has(key)) return;
    const strVal = val === undefined || val === null ? 'true' : String(val).trim().toLowerCase();
    if (allowedChips.has(key)) {
      if (strVal !== 'false' && strVal !== '0' && strVal !== 'no') {
        amenitiesSet.add(key);
      }
    } else if (strVal !== 'false' && strVal !== '0' && strVal !== 'no') {
      unmanagedFeatures.push({ name: key, value: val !== undefined && val !== null ? String(val) : 'true' });
    }
  });

  const parseTriBool = (k) => {
    if (!featureValMap.has(k)) return null;
    const v = String(featureValMap.get(k) ?? '').trim().toLowerCase();
    if (v === 'true' || v === '1' || v === 'yes') return true;
    if (v === 'false' || v === '0' || v === 'no') return false;
    return null;
  };
  const getFeatStr = (k) => {
    const v = featureValMap.get(k);
    return v !== undefined && v !== null ? String(v) : '';
  };

  const viewIds = Array.isArray(prop.view_ids)
    ? prop.view_ids.map(Number).filter((n) => Number.isInteger(n) && n > 0)
    : Array.isArray(prop.views)
      ? prop.views.map((v) => Number(v?.id ?? v)).filter((n) => Number.isInteger(n) && n > 0)
      : [];

  const isStudioBool =
    prop.is_studio === true || prop.is_studio === 1 || prop.isStudio === true || prop.isStudio === 1;

  const numStr = (val) => (val !== null && val !== undefined && val !== '' ? String(val) : '');
  const cleanAreaNumStr = (val) => {
    if (val === null || val === undefined || val === '') return '';
    return String(val).replace(/[^0-9.]/g, '');
  };

  return {
    ...INITIAL_UAE_FORM_STATE,
    title: prop.title || prop.name || '',
    propertyType: resolvedType,
    status: listingStatus,
    currencyCode: isLegacyInr ? 'INR' : 'AED',
    description: prop.description || '',
    price: prop.price !== null && prop.price !== undefined ? cleanAreaNumStr(prop.price) : '',
    emirate: prop.emirate || '',
    community: prop.community || '',
    buildingName: prop.building_name || prop.buildingName || '',
    makaniNumber: prop.makani_number || prop.makaniNumber || '',
    address: prop.address || '',
    city: prop.city || '',
    state: prop.state || '',
    pincode: prop.pincode ? String(prop.pincode) : '',
    area: cleanAreaNumStr(prop.area_sqft ?? prop.areaSqft ?? prop.area),
    builtUpArea: cleanAreaNumStr(prop.built_up_area_sqft ?? prop.builtUpAreaSqft ?? prop.bua_sqft),
    plotArea: cleanAreaNumStr(prop.plot_area_sqft ?? prop.plotAreaSqft),
    rentalPeriod: prop.rental_period || prop.rentalPeriod || '',
    securityDepositAed: cleanAreaNumStr(prop.security_deposit_aed ?? prop.securityDepositAed),
    numberOfCheques:
      prop.number_of_cheques !== null && prop.number_of_cheques !== undefined
        ? Number(prop.number_of_cheques)
        : prop.numberOfCheques !== null && prop.numberOfCheques !== undefined
          ? Number(prop.numberOfCheques)
          : null,
    agencyFeeAed: cleanAreaNumStr(prop.agency_fee_aed ?? prop.agencyFeeAed),
    serviceChargeAedPerSqftYear: cleanAreaNumStr(
      prop.service_charge_aed_per_sqft_year ?? prop.serviceChargeAedPerSqftYear
    ),
    isStudio: isStudioBool,
    bedrooms: isStudioBool ? '0' : numStr(prop.bedrooms),
    bathrooms: numStr(prop.bathrooms),
    balconies: numStr(prop.balconies),
    maidsRoom:
      prop.maids_room === true || prop.maids_room === 1 || prop.maidsRoom === true
        ? true
        : prop.maids_room === false || prop.maids_room === 0 || prop.maidsRoom === false
          ? false
          : null,
    furnishingStatus: prop.furnishing_status || prop.furnishingStatus || '',
    yearBuilt: numStr(prop.year_built ?? prop.builtYear ?? prop.built_year),
    floorNumber: numStr(prop.floor_number ?? prop.floorNumber),
    totalFloors: numStr(prop.total_floors ?? prop.totalFloors),
    parkingSpaces: numStr(prop.parking_spaces ?? prop.parkingSpaces),
    facing: prop.facing || '',
    completionStatus: prop.completion_status || prop.completionStatus || '',
    handoverDate: prop.handover_date || prop.handoverDate || '',
    paymentPlan: prop.payment_plan || prop.paymentPlan || '',
    ownershipType: prop.ownership_type || prop.ownershipType || '',
    reraPermitNumber: prop.rera_permit_number || prop.reraPermitNumber || '',
    trakheesiQrUrl: prop.trakheesi_qr_url || prop.trakheesiQrUrl || '',
    commercialSubtype: subtype,
    fitoutStatus: getFeatStr('fitout_status'),
    cabins: getFeatStr('cabins'),
    meetingRooms: getFeatStr('meeting_rooms'),
    pantryAvailable: parseTriBool('pantry'),
    receptionArea: parseTriBool('reception_area'),
    frontageFt: getFeatStr('frontage_ft'),
    mezzanineAvailable: parseTriBool('mezzanine_available'),
    foodBeverageApproved: parseTriBool('food_beverage_approved'),
    streetFacing: parseTriBool('street_facing'),
    powerLoadKw: getFeatStr('power_load_kw'),
    ceilingHeightFt: getFeatStr('ceiling_height_ft'),
    loadingBays: getFeatStr('loading_bays'),
    insulated: parseTriBool('insulated'),
    officeSpaceIncluded: parseTriBool('office_space_included'),
    truckAccess: parseTriBool('truck_access'),
    glassFacade: parseTriBool('glass_facade'),
    cornerUnit: parseTriBool('corner_unit'),
    plotLength: getFeatStr('plot_length_ft'),
    plotWidth: getFeatStr('plot_width_ft'),
    roadWidth: getFeatStr('road_width_ft'),
    gfaSqft: getFeatStr('gfa_sqft'),
    boundaryWall: parseTriBool('boundary_wall'),
    cornerPlot: parseTriBool('corner_plot'),
    zoningType: getFeatStr('zoning_type'),
    viewIds,
    amenities: Array.from(amenitiesSet),
    unmanagedFeatures,
  };
}

/**
 * Validates and builds PUT /api/properties/:id payload for both UAE AED and legacy INR listings.
 * Sends explicit nulls for cleared optional fields while preserving legacy INR currency & Indian locations.
 */
export function validateAndBuildUpdatePayload({
  propertyData,
  originalProp = {},
  images = [],
  propertyTypeMap = DEFAULT_PROPERTY_TYPE_MAP,
}) {
  const isLegacyInr =
    String(originalProp?.currency_code || originalProp?.currencyCode || propertyData?.currencyCode || '').toUpperCase() === 'INR';

  const checked = validateCommonAndTypeSpecs(propertyData, { isLegacyInr, isEdit: true });
  if (checked.error) {
    return {
      errorTitle: checked.errorTitle,
      error: checked.error,
      firstInvalidField: checked.firstInvalidField || null,
      invalidFields: checked.invalidFields || [],
    };
  }

  const d = checked.data;
  const payload = {
    title: d.title,
    description: d.description,
    price: d.price,
    currency_code: isLegacyInr ? 'INR' : 'AED',
    listing_type: d.listing_type,
    rental_period: d.rental_period,
    security_deposit_aed: d.security_deposit_aed,
    number_of_cheques: d.number_of_cheques,
    agency_fee_aed: d.agency_fee_aed,
    service_charge_aed_per_sqft_year: d.service_charge_aed_per_sqft_year,
    property_type_id: propertyTypeMap[d.propertyType] || DEFAULT_PROPERTY_TYPE_MAP[d.propertyType] || 1,
    address: d.address,
    city: d.city,
    state: d.state,
    built_up_area_sqft: d.built_up_area_sqft,
    plot_area_sqft: d.plot_area_sqft,
    bedrooms: d.bedrooms,
    is_studio: d.is_studio,
    maids_room: d.maids_room,
    bathrooms: d.bathrooms,
    balconies: d.balconies,
    furnishing_status: d.furnishing_status,
    year_built: d.year_built,
    floor_number: d.floor_number,
    total_floors: d.total_floors,
    parking_spaces: d.parking_spaces,
    facing: d.facing,
    completion_status: d.completion_status,
    handover_date: d.handover_date,
    payment_plan: d.payment_plan,
    ownership_type: d.ownership_type,
    rera_permit_number: d.rera_permit_number,
    trakheesi_qr_url: d.trakheesi_qr_url,
    commercial_subtype: d.commercial_subtype,
    view_ids: d.view_ids,
    features: d.features,
    images: images.map((url, i) => ({
      image_url: url,
      is_primary: i === 0,
      sort_order: i,
    })),
  };

  if (isLegacyInr) {
    payload.pincode = d.pincode;
    payload.area_sqft = d.area_sqft ?? null;
  } else {
    payload.emirate = d.emirate;
    payload.community = d.community;
    payload.building_name = d.building_name;
    payload.makani_number = d.makani_number;
  }

  return { payload };
}
