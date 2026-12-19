/**
 * Phase 2 — My Preferences: Authenticated API client, state hydration,
 * validation, and payload builder aligned strictly with Phase 1 backend APIs.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import { API_BASE_URL } from '../../../utils/api';
import {
  UAE_COMMUNITY_SUGGESTIONS,
  sanitizeIntInput,
} from '../../property/utils/propertyFormUtils';
import { humanizeKey } from '../../property/utils/propertyCardUtils';

export { UAE_COMMUNITY_SUGGESTIONS, sanitizeIntInput, humanizeKey };

const COMMERCIAL_ONLY_FURNISHING = new Set(['bare_shell', 'warm_shell']);

export const INITIAL_PREFERENCES_STATE = {
  id: null,
  listing_type: null,
  listing_type_priority: 'must_have',
  rental_period: null,
  min_budget_aed: '',
  max_budget_aed: '',
  budget_priority: 'must_have',
  min_bathrooms: '',
  bathrooms_priority: 'preferred',
  min_bua_sqft: '',
  max_bua_sqft: '',
  min_plot_area_sqft: '',
  max_plot_area_sqft: '',
  area_priority: 'preferred',
  furnishing_status: null,
  furnishing_priority: 'preferred',
  maids_room: null, // null | true | false
  maids_room_priority: 'preferred',
  min_parking_spaces: '',
  parking_priority: 'preferred',
  completion_status: null,
  completion_priority: 'preferred',
  ownership_type: null,
  ownership_priority: 'preferred',
  locations: [], // [{ id?, emirate, emirate_label?, community, priority }]
  property_types: [], // [{ id?, property_type_id, property_type?, commercial_subtype, priority }]
  bedrooms: [], // [{ id?, is_studio, bedrooms, label?, priority }]
  features: [], // [{ id?, feature_name, priority }]
  views: [], // [{ id?, view_option_id, slug?, label?, priority }]
};

async function authFetch(path, { method = 'GET', body } = {}) {
  const token = await AsyncStorage.getItem('authToken');
  if (!token) {
    const err = new Error('Please log in to manage your preferences.');
    err.status = 401;
    throw err;
  }

  const headers = {
    Authorization: `Bearer ${token}`,
  };
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  const res = await fetch(`${API_BASE_URL}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  let data = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }

  if (!res.ok || !data?.success) {
    const err = new Error(
      data?.message || data?.error || `Request failed (${res.status})`
    );
    err.status = res.status;
    err.data = data;
    throw err;
  }

  return data;
}

export async function fetchPreferenceOptions() {
  const data = await authFetch('/preferences/options');
  return data.options || {};
}

export async function fetchMyPreferences() {
  return authFetch('/preferences');
}

export async function saveMyPreferences(payload) {
  return authFetch('/preferences', { method: 'POST', body: payload });
}

export async function updateMyPreferences(payload) {
  return authFetch('/preferences', { method: 'PATCH', body: payload });
}

export async function deletePreferenceItem(category, itemId) {
  return authFetch(`/preferences/items/${encodeURIComponent(category)}/${encodeURIComponent(itemId)}`, {
    method: 'DELETE',
  });
}

export async function deleteMyPreferences() {
  return authFetch('/preferences', { method: 'DELETE' });
}

const numToStr = (v) => (v !== null && v !== undefined && v !== '' ? String(v) : '');

/**
 * Hydrates UI state from a backend GET/POST/PATCH `/api/preferences` response object.
 */
export function hydratePreferencesState(prefs) {
  if (!prefs || typeof prefs !== 'object') {
    return { ...INITIAL_PREFERENCES_STATE };
  }

  return {
    id: prefs.id ?? null,
    listing_type: prefs.listing_type ?? null,
    listing_type_priority: prefs.listing_type_priority || 'must_have',
    rental_period: prefs.rental_period ?? null,
    min_budget_aed: numToStr(prefs.min_budget_aed),
    max_budget_aed: numToStr(prefs.max_budget_aed),
    budget_priority: prefs.budget_priority || 'must_have',
    min_bathrooms: numToStr(prefs.min_bathrooms),
    bathrooms_priority: prefs.bathrooms_priority || 'preferred',
    min_bua_sqft: numToStr(prefs.min_bua_sqft),
    max_bua_sqft: numToStr(prefs.max_bua_sqft),
    min_plot_area_sqft: numToStr(prefs.min_plot_area_sqft),
    max_plot_area_sqft: numToStr(prefs.max_plot_area_sqft),
    area_priority: prefs.area_priority || 'preferred',
    furnishing_status: prefs.furnishing_status ?? null,
    furnishing_priority: prefs.furnishing_priority || 'preferred',
    maids_room:
      prefs.maids_room === null || prefs.maids_room === undefined
        ? null
        : Boolean(prefs.maids_room),
    maids_room_priority: prefs.maids_room_priority || 'preferred',
    min_parking_spaces: numToStr(prefs.min_parking_spaces),
    parking_priority: prefs.parking_priority || 'preferred',
    completion_status: prefs.completion_status ?? null,
    completion_priority: prefs.completion_priority || 'preferred',
    ownership_type: prefs.ownership_type ?? null,
    ownership_priority: prefs.ownership_priority || 'preferred',
    locations: Array.isArray(prefs.locations)
      ? prefs.locations.map((l) => ({
          id: l.id ?? null,
          emirate: l.emirate,
          emirate_label: l.emirate_label || humanizeKey(l.emirate),
          community: l.community || '',
          priority: l.priority || 'preferred',
        }))
      : [],
    property_types: Array.isArray(prefs.property_types)
      ? prefs.property_types.map((pt) => ({
          id: pt.id ?? null,
          property_type_id: Number(pt.property_type_id),
          property_type: pt.property_type || '',
          commercial_subtype: pt.commercial_subtype || '',
          priority: pt.priority || 'must_have',
        }))
      : [],
    bedrooms: Array.isArray(prefs.bedrooms)
      ? prefs.bedrooms.map((b) => ({
          id: b.id ?? null,
          is_studio: Boolean(b.is_studio),
          bedrooms: b.is_studio ? 0 : Number(b.bedrooms),
          label: b.label || (b.is_studio ? 'Studio' : `${b.bedrooms} BR`),
          priority: b.priority || 'preferred',
        }))
      : [],
    features: Array.isArray(prefs.features)
      ? prefs.features.map((f) => ({
          id: f.id ?? null,
          feature_name: f.feature_name,
          priority: f.priority || 'preferred',
        }))
      : [],
    views: Array.isArray(prefs.views)
      ? prefs.views.map((v) => ({
          id: v.id ?? null,
          view_option_id: Number(v.view_option_id),
          slug: v.slug || '',
          label: v.label || humanizeKey(v.slug || ''),
          priority: v.priority || 'preferred',
        }))
      : [],
  };
}

/**
 * Derives dynamic UI visibility flags from currently selected property types and listing type.
 */
export function getPreferenceTypeCapabilities(state) {
  const pts = Array.isArray(state?.property_types) ? state.property_types : [];
  const names = new Set(
    pts.map((pt) => String(pt.property_type || '').trim().toLowerCase()).filter(Boolean)
  );
  const hasSelection = names.size > 0;
  const onlyPlot = hasSelection && names.size === 1 && names.has('plot');
  const onlyCommercial = hasSelection && names.size === 1 && names.has('commercial');
  const onlyResidential =
    hasSelection && [...names].every((n) => n === 'apartment' || n === 'villa');
  const hasPlotOrVilla = !hasSelection || names.has('plot') || names.has('villa');
  const isRent = state?.listing_type === 'rent';
  const isSale = state?.listing_type === 'sale';

  return {
    onlyPlot,
    onlyCommercial,
    onlyResidential,
    showBedrooms: !onlyPlot && !onlyCommercial,
    showStudio: !onlyPlot && !onlyCommercial,
    showBathrooms: !onlyPlot,
    showMaidsRoom: !onlyPlot && !onlyCommercial,
    showBua: !onlyPlot,
    showPlotArea: hasPlotOrVilla,
    showFurnishing: !onlyPlot,
    allowCommercialFurnishing: !onlyResidential,
    showParking: !onlyPlot,
    showCompletion: !onlyPlot,
    showRentalPeriod: isRent,
    showOwnership: !isRent,
    isSale,
    isRent,
  };
}

/**
 * Validates preferences form state before submission (mirrors Phase 1 backend rules).
 */
export function validatePreferencesForm(state) {
  const caps = getPreferenceTypeCapabilities(state);

  const minBudget = String(state.min_budget_aed ?? '').trim();
  const maxBudget = String(state.max_budget_aed ?? '').trim();
  if (minBudget && !/^\d+(\.\d{1,2})?$/.test(minBudget)) {
    return { valid: false, error: 'Minimum budget must be a valid positive number in AED.' };
  }
  if (maxBudget && !/^\d+(\.\d{1,2})?$/.test(maxBudget)) {
    return { valid: false, error: 'Maximum budget must be a valid positive number in AED.' };
  }
  if (minBudget && maxBudget && Number(minBudget) > Number(maxBudget)) {
    return { valid: false, error: 'Minimum budget cannot be greater than maximum budget.' };
  }

  const minBua = String(state.min_bua_sqft ?? '').trim();
  const maxBua = String(state.max_bua_sqft ?? '').trim();
  if (caps.showBua && minBua && maxBua && Number(minBua) > Number(maxBua)) {
    return { valid: false, error: 'Minimum BUA cannot be greater than maximum BUA.' };
  }

  const minPlot = String(state.min_plot_area_sqft ?? '').trim();
  const maxPlot = String(state.max_plot_area_sqft ?? '').trim();
  if (caps.showPlotArea && minPlot && maxPlot && Number(minPlot) > Number(maxPlot)) {
    return { valid: false, error: 'Minimum Plot Area cannot be greater than maximum Plot Area.' };
  }

  if (state.listing_type === 'sale' && state.rental_period) {
    return { valid: false, error: 'Rental period cannot be selected for Sale preferences.' };
  }
  if (state.listing_type === 'rent' && state.ownership_type) {
    return { valid: false, error: 'Ownership type cannot be selected for Rent preferences.' };
  }

  if (
    caps.onlyResidential &&
    state.furnishing_status &&
    COMMERCIAL_ONLY_FURNISHING.has(state.furnishing_status)
  ) {
    return {
      valid: false,
      error: `${humanizeKey(state.furnishing_status)} furnishing applies only to Commercial properties.`,
    };
  }

  for (const b of state.bedrooms || []) {
    if (b.is_studio && Number(b.bedrooms) > 0) {
      return { valid: false, error: 'Studio cannot have a positive bedroom count.' };
    }
    if (!b.is_studio && (!Number.isInteger(Number(b.bedrooms)) || Number(b.bedrooms) < 1 || Number(b.bedrooms) > 20)) {
      return { valid: false, error: 'Bedrooms must be between 1 and 20 BR.' };
    }
  }

  return { valid: true };
}

const parseIntOrNull = (v) => {
  const s = String(v ?? '').trim();
  return s === '' ? null : Number(s);
};

const parseNumOrNull = (v) => {
  const s = String(v ?? '').trim();
  return s === '' ? null : Number(s);
};

/**
 * Builds the exact Phase 1 API payload from form state.
 * Cleared scalar fields are sent as explicit `null`, empty collections as `[]`,
 * and unset scalar priorities are normalized to `'preferred'` so backend never rejects empty must-haves.
 */
export function buildPreferencesPayload(state) {
  const caps = getPreferenceTypeCapabilities(state);

  const minBudget = parseNumOrNull(state.min_budget_aed);
  const maxBudget = parseNumOrNull(state.max_budget_aed);
  const minBathrooms = caps.showBathrooms ? parseIntOrNull(state.min_bathrooms) : null;
  const minBua = caps.showBua ? parseIntOrNull(state.min_bua_sqft) : null;
  const maxBua = caps.showBua ? parseIntOrNull(state.max_bua_sqft) : null;
  const minPlot = caps.showPlotArea ? parseIntOrNull(state.min_plot_area_sqft) : null;
  const maxPlot = caps.showPlotArea ? parseIntOrNull(state.max_plot_area_sqft) : null;
  const furnishing =
    caps.showFurnishing &&
    !(caps.onlyResidential && COMMERCIAL_ONLY_FURNISHING.has(state.furnishing_status))
      ? state.furnishing_status || null
      : null;
  const maidsRoom = caps.showMaidsRoom ? state.maids_room : null;
  const minParking = caps.showParking ? parseIntOrNull(state.min_parking_spaces) : null;
  const completion = caps.showCompletion ? state.completion_status || null : null;
  const ownership = caps.showOwnership ? state.ownership_type || null : null;
  const rentalPeriod = caps.showRentalPeriod ? state.rental_period || null : null;

  const hasBudget = minBudget !== null || maxBudget !== null;
  const hasArea = minBua !== null || maxBua !== null || minPlot !== null || maxPlot !== null;

  return {
    currency_code: 'AED',
    listing_type: state.listing_type || null,
    listing_type_priority: state.listing_type ? state.listing_type_priority || 'must_have' : 'preferred',
    rental_period: rentalPeriod,
    min_budget_aed: minBudget,
    max_budget_aed: maxBudget,
    budget_priority: hasBudget ? state.budget_priority || 'must_have' : 'preferred',
    min_bathrooms: minBathrooms,
    bathrooms_priority: minBathrooms !== null ? state.bathrooms_priority || 'preferred' : 'preferred',
    min_bua_sqft: minBua,
    max_bua_sqft: maxBua,
    min_plot_area_sqft: minPlot,
    max_plot_area_sqft: maxPlot,
    area_priority: hasArea ? state.area_priority || 'preferred' : 'preferred',
    furnishing_status: furnishing,
    furnishing_priority: furnishing ? state.furnishing_priority || 'preferred' : 'preferred',
    maids_room: maidsRoom,
    maids_room_priority: maidsRoom !== null ? state.maids_room_priority || 'preferred' : 'preferred',
    min_parking_spaces: minParking,
    parking_priority: minParking !== null ? state.parking_priority || 'preferred' : 'preferred',
    completion_status: completion,
    completion_priority: completion ? state.completion_priority || 'preferred' : 'preferred',
    ownership_type: ownership,
    ownership_priority: ownership ? state.ownership_priority || 'preferred' : 'preferred',
    locations: (state.locations || []).map((l) => ({
      emirate: l.emirate,
      community: String(l.community || '').trim(),
      priority: l.priority || 'preferred',
    })),
    property_types: (state.property_types || []).map((pt) => ({
      property_type_id: Number(pt.property_type_id),
      commercial_subtype: pt.commercial_subtype || '',
      priority: pt.priority || 'must_have',
    })),
    bedrooms: caps.showBedrooms
      ? (state.bedrooms || []).map((b) => ({
          is_studio: Boolean(b.is_studio),
          bedrooms: b.is_studio ? 0 : Number(b.bedrooms),
          priority: b.priority || 'preferred',
        }))
      : [],
    features: (state.features || []).map((f) => ({
      feature_name: f.feature_name,
      priority: f.priority || 'preferred',
    })),
    views: (state.views || []).map((v) => ({
      view_option_id: Number(v.view_option_id),
      priority: v.priority || 'preferred',
    })),
  };
}
