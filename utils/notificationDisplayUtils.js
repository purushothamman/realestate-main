/**
 * Shared Notification Display & Normalization Utilities (Phase 2).
 *
 * Pure JS module (zero React Native / Expo imports) so it can be reused by
 * notification screens and tested directly under Node.js.
 *
 * Reuses existing helpers from:
 *   - utils/currencyFormatter.js
 *   - modules/property/utils/propertyCardUtils.js
 */

import {
  parseSafePrice,
  formatStandardNumber,
  formatCurrencyPrice,
  isRentListing,
} from './currencyFormatter';
import {
  formatEmirateLabel,
  isLegacyInrProperty,
} from '../modules/property/utils/propertyCardUtils';

/* ═══════════════════════════════════════════════════════════
   1. NOTIFICATION TYPE NORMALIZATION & METADATA
═══════════════════════════════════════════════════════════ */

export const NOTIFICATION_TYPE_ALIASES = {
  property_assignment: 'assignment',
  agent_hire_response: 'hire_response',
  agent_assignment_response: 'assignment',
};

export const NOTIFICATION_TYPE_META = {
  user_inquiry: {
    type: 'user_inquiry',
    label: 'Offer / Inquiry',
    description: 'Buyer inquiry or offer on a property',
    category: 'inquiries',
    iconKey: 'message-square',
    tone: 'blue',
    hasWorkflow: true,
  },
  assignment: {
    type: 'assignment',
    label: 'Assignment',
    description: 'Property assignment update',
    category: 'assignments',
    iconKey: 'building',
    tone: 'green',
    hasWorkflow: false,
  },
  property_approved: {
    type: 'property_approved',
    label: 'Property Approved',
    description: 'Submitted property listing was approved',
    category: 'assignments',
    iconKey: 'check-circle',
    tone: 'green',
    hasWorkflow: false,
  },
  hire_request: {
    type: 'hire_request',
    label: 'Hire Request',
    description: 'Builder invitation to join their team',
    category: 'hire_requests',
    iconKey: 'briefcase',
    tone: 'purple',
    hasWorkflow: true,
  },
  hire_response: {
    type: 'hire_response',
    label: 'Hire Response',
    description: 'Response to a hire or connection request',
    category: 'hire_requests',
    iconKey: 'briefcase',
    tone: 'purple',
    hasWorkflow: true,
  },
  buyer_message: {
    type: 'buyer_message',
    label: 'New Message',
    description: 'New message in an active chat',
    category: 'messages',
    iconKey: 'message-circle',
    tone: 'blue',
    hasWorkflow: false,
  },
  team_removal: {
    type: 'team_removal',
    label: 'Team Update',
    description: 'Removed from a builder team',
    category: 'team',
    iconKey: 'user-minus',
    tone: 'red',
    hasWorkflow: false,
  },
  deal_closed: {
    type: 'deal_closed',
    label: 'Deal Closed',
    description: 'Property deal has been closed',
    category: 'deals',
    iconKey: 'award',
    tone: 'amber',
    hasWorkflow: false,
  },
  agent_connection_request: {
    type: 'agent_connection_request',
    label: 'Connection Request',
    description: 'Agent request to connect with a builder',
    category: 'hire_requests',
    iconKey: 'user-plus',
    tone: 'blue',
    hasWorkflow: true,
  },
  property_submission: {
    type: 'property_submission',
    label: 'Property Submission',
    description: 'Agent submitted a property listing for approval',
    category: 'submissions',
    iconKey: 'file-text',
    tone: 'blue',
    hasWorkflow: true,
  },
  property_upload: {
    type: 'property_upload',
    label: 'Property Upload',
    description: 'Agent uploaded a property on behalf of a builder',
    category: 'submissions',
    iconKey: 'home',
    tone: 'green',
    hasWorkflow: true,
  },
  _default: {
    type: 'unknown',
    label: 'Notification',
    description: 'Account notification',
    category: 'other',
    iconKey: 'bell',
    tone: 'neutral',
    hasWorkflow: false,
  },
};

export function normalizeNotificationType(rawType) {
  const normalized = String(rawType || '').trim().toLowerCase();
  if (!normalized) return 'unknown';
  return NOTIFICATION_TYPE_ALIASES[normalized] || normalized;
}

export function getNotificationTypeMeta(rawType) {
  const type = normalizeNotificationType(rawType);
  return NOTIFICATION_TYPE_META[type] || NOTIFICATION_TYPE_META._default;
}

export function getNotificationCategory(rawType) {
  return getNotificationTypeMeta(rawType).category;
}

const AGENT_FILTER_TYPES = {
  'Hire Requests': new Set([
    'hire_request',
    'hire_response',
    'agent_connection_request',
  ]),
  Assignments: new Set(['assignment', 'property_approved']),
  Inquiries: new Set(['user_inquiry']),
};

/**
 * Evaluates Agent notification category filters consistently.
 * - 'Unread' checks read/isRead strictly (never workflow status).
 * - 'Assignments' matches both 'assignment' and 'property_approved'.
 * - 'Hire Requests' matches 'hire_request', 'hire_response', and 'agent_connection_request'.
 * - 'Inquiries' matches 'user_inquiry'.
 */
export function matchesAgentNotificationFilter(notif, filterKey) {
  if (!notif) return false;
  if (!filterKey || filterKey === 'All') return true;
  if (filterKey === 'Unread') {
    const isRead = Boolean(notif.read ?? notif.isRead);
    return !isRead;
  }
  const allowed = AGENT_FILTER_TYPES[filterKey];
  if (!allowed) return true;
  return allowed.has(normalizeNotificationType(notif.type));
}

/* ═══════════════════════════════════════════════════════════
   2. WORKFLOW STATUS RESOLUTION (SEPARATE FROM READ/UNREAD)
═══════════════════════════════════════════════════════════ */

export const WORKFLOW_STATUS_META = {
  pending: { key: 'pending', label: 'Pending', tone: 'amber' },
  accepted: { key: 'accepted', label: 'Accepted', tone: 'green' },
  rejected: { key: 'rejected', label: 'Rejected', tone: 'red' },
  deal_closed: { key: 'deal_closed', label: 'Deal Closed', tone: 'blue' },
  approved: { key: 'approved', label: 'Approved', tone: 'green' },
};

export const INFORMATIONAL_NOTIFICATION_TYPES = new Set([
  'assignment',
  'property_approved',
  'buyer_message',
  'team_removal',
  'deal_closed',
]);

/**
 * Resolves the authoritative business workflow status for a notification.
 *
 * Guarantees:
 * - Never defaults missing/null/unknown statuses to 'pending'.
 * - Never reads `isRead` / `read` as a workflow status.
 * - Always returns `null` for informational notification types.
 * - Prioritizes `inquiryStatus` for `user_inquiry`.
 */
export function resolveNotificationWorkflowStatus(raw) {
  if (!raw || raw.hasWorkflowStatus === false) return null;

  const type = normalizeNotificationType(raw.type);
  if (INFORMATIONAL_NOTIFICATION_TYPES.has(type)) return null;

  let candidate = null;
  if (type === 'user_inquiry') {
    candidate = raw.inquiryStatus ?? raw.workflowStatus ?? raw.status ?? null;
  } else if (
    type === 'hire_request' ||
    type === 'hire_response' ||
    type === 'agent_connection_request' ||
    type === 'property_submission' ||
    type === 'property_upload'
  ) {
    candidate = raw.requestStatus ?? raw.workflowStatus ?? raw.status ?? null;
  } else {
    candidate =
      raw.hasWorkflowStatus === true
        ? (raw.workflowStatus ?? raw.status ?? null)
        : null;
  }

  if (candidate === null || candidate === undefined) return null;
  const normalized = String(candidate).trim().toLowerCase();
  if (!normalized || !WORKFLOW_STATUS_META[normalized]) return null;
  return normalized;
}

/**
 * Returns status display metadata or `null` (never falls back to 'pending').
 */
export function getWorkflowStatusMeta(status) {
  if (status === null || status === undefined) return null;
  const normalized = String(status).trim().toLowerCase();
  if (!normalized) return null;
  return WORKFLOW_STATUS_META[normalized] || null;
}

/* ═══════════════════════════════════════════════════════════
   3. CURRENCY, RENTAL PERIOD & UAE/LEGACY LOCATION FORMATTING
═══════════════════════════════════════════════════════════ */

function parseValidCurrencyCode(value) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim().toUpperCase();
  return /^[A-Z]{3}$/.test(trimmed) ? trimmed : null;
}

/**
 * Extracts an explicit 3-letter ISO currency code from objects or strings.
 * Checks both `currency_code` and `currencyCode`.
 * Returns `null` when unsupplied — NEVER assumes AED or INR.
 */
export function extractCurrencyCode(...sources) {
  for (const src of sources) {
    if (!src) continue;
    if (typeof src === 'string') {
      const code = parseValidCurrencyCode(src);
      if (code) return code;
    } else if (typeof src === 'object') {
      const code =
        parseValidCurrencyCode(src.currency_code) ||
        parseValidCurrencyCode(src.currencyCode);
      if (code) return code;
    }
  }
  return null;
}

export function normalizeRentalPeriod(raw) {
  if (raw === null || raw === undefined) return null;
  const val = String(raw).trim().toLowerCase();
  if (val === 'monthly' || val === 'month') return 'monthly';
  if (val === 'yearly' || val === 'year' || val === 'annual' || val === 'annually') {
    return 'yearly';
  }
  return null;
}

export function formatRentalPeriod(raw) {
  const normalized = normalizeRentalPeriod(raw);
  if (normalized === 'monthly') return 'Monthly';
  if (normalized === 'yearly') return 'Yearly';
  return null;
}

/**
 * Formats a numeric amount using the explicitly supplied currency code and rental period.
 * - When `currencyCode` is supplied (e.g. 'AED', 'INR'), delegates to `formatCurrencyPrice`.
 * - When `currencyCode` is missing/null, formats the number without assuming AED or INR.
 */
export function formatNotificationAmount(
  amount,
  currencyCode = null,
  rentalPeriod = null,
  options = {}
) {
  const num = parseSafePrice(amount, { allowZero: Boolean(options.allowZero) });
  if (num === null) return options.fallback ?? null;

  const code = extractCurrencyCode(currencyCode);
  const period = normalizeRentalPeriod(rentalPeriod);

  if (code) {
    return formatCurrencyPrice(num, code, period, options);
  }

  const plain = formatStandardNumber(num);
  if (period === 'monthly') return `${plain}/month`;
  if (period === 'yearly') return `${plain}/year`;
  return plain;
}

function appendUniqueLocationSegments(target, seen, rawText) {
  if (rawText === null || rawText === undefined) return;
  const segments = String(rawText)
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  for (const seg of segments) {
    const key = seg.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      target.push(seg);
    }
  }
}

/**
 * Formats a notification property location:
 * - Prefers UAE fields (`building_name`, `community`, `emirate_label` / `emirate`).
 * - Falls back to legacy fields (`address`, `city`, `state`) or precomputed `location`.
 * - Deduplicates segments case-insensitively and removes empty items.
 */
export function formatNotificationLocation(property) {
  if (!property) return null;

  const buildingName = String(
    property.building_name ?? property.buildingName ?? ''
  ).trim();
  const community = String(property.community ?? '').trim();
  const emirateLabel =
    formatEmirateLabel(
      property.emirate_label ?? property.emirateLabel ?? property.emirate
    ) || '';

  const hasUaeFields = Boolean(buildingName || community || emirateLabel);
  const legacyInrOnly = isLegacyInrProperty(property) && !hasUaeFields;

  const parts = [];
  const seen = new Set();

  if (hasUaeFields && !legacyInrOnly) {
    appendUniqueLocationSegments(parts, seen, buildingName);
    appendUniqueLocationSegments(parts, seen, community);
    appendUniqueLocationSegments(parts, seen, emirateLabel);
    if (parts.length > 0) return parts.join(', ');
  }

  appendUniqueLocationSegments(parts, seen, property.address);
  appendUniqueLocationSegments(parts, seen, property.city);
  appendUniqueLocationSegments(parts, seen, property.state);
  if (parts.length > 0) return parts.join(', ');

  appendUniqueLocationSegments(parts, seen, property.location);
  return parts.length > 0 ? parts.join(', ') : null;
}

/* ═══════════════════════════════════════════════════════════
   4. PROPERTY, SENDER, LIST ITEM & DETAIL NORMALIZATION
═══════════════════════════════════════════════════════════ */

function applyImageResolver(rawUrl, resolveImageUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  if (typeof resolveImageUrl === 'function') {
    return resolveImageUrl(trimmed) || trimmed;
  }
  return trimmed;
}

export function normalizeNotificationProperty(rawProp, options = {}) {
  if (!rawProp || typeof rawProp !== 'object') return null;
  const title = rawProp.title ?? rawProp.name ?? null;
  if (!rawProp.id && !title) return null;

  const { resolveImageUrl } = options;
  const price = parseSafePrice(rawProp.price, { allowZero: false });
  const currencyCode = extractCurrencyCode(rawProp);
  const listingType = rawProp.listing_type ?? rawProp.listingType ?? rawProp.type ?? null;
  const isRent = isRentListing({ ...rawProp, listing_type: listingType });
  const rentalPeriod = normalizeRentalPeriod(
    rawProp.rental_period ?? rawProp.rentalPeriod ?? null
  );
  const emirate = rawProp.emirate || null;
  const emirateLabel =
    formatEmirateLabel(rawProp.emirate_label ?? rawProp.emirateLabel ?? emirate) || null;
  const buildingName = rawProp.building_name ?? rawProp.buildingName ?? null;
  const community = rawProp.community ?? null;
  const city = rawProp.city ?? null;
  const address = rawProp.address ?? null;
  const state = rawProp.state ?? null;

  const formattedPrice = formatNotificationAmount(
    price,
    currencyCode,
    rentalPeriod,
    isRent && currencyCode === 'INR' ? { isRent: true } : {}
  );

  const location = formatNotificationLocation({
    building_name: buildingName,
    community,
    emirate,
    emirate_label: emirateLabel,
    address,
    city,
    state,
    location: rawProp.location,
    currency_code: currencyCode,
  });

  const rawImage =
    rawProp.image ||
    rawProp.primaryImage ||
    (Array.isArray(rawProp.images) ? rawProp.images[0] : null);
  const resolvedImage = applyImageResolver(rawImage, resolveImageUrl);

  const rawStudio = rawProp.is_studio ?? rawProp.isStudio;
  const isStudio =
    rawStudio === null || rawStudio === undefined ? null : Boolean(rawStudio);

  return {
    id: rawProp.id ?? null,
    title: title || null,
    name: title || null,
    price,
    currency_code: currencyCode,
    currencyCode,
    rental_period: rentalPeriod,
    rentalPeriod,
    rentalPeriodLabel: formatRentalPeriod(rentalPeriod),
    formattedPrice,
    listing_type: listingType,
    type: listingType,
    emirate,
    emirate_label: emirateLabel,
    community,
    building_name: buildingName,
    city,
    address,
    state,
    location,
    status: rawProp.status ?? null,
    image: resolvedImage,
    property_type_id: rawProp.property_type_id ?? null,
    property_type_name: rawProp.property_type_name ?? null,
    commercial_subtype: rawProp.commercial_subtype ?? null,
    bedrooms: rawProp.bedrooms ?? null,
    is_studio: isStudio,
    bathrooms: rawProp.bathrooms ?? null,
    area_sqft: rawProp.area_sqft ?? null,
    built_up_area_sqft: rawProp.built_up_area_sqft ?? null,
    plot_area_sqft: rawProp.plot_area_sqft ?? null,
    description: rawProp.description ?? null,
    units: rawProp.units ?? 0,
  };
}

export function normalizeNotificationSender(rawSender, options = {}) {
  if (!rawSender || typeof rawSender !== 'object') return null;
  if (!rawSender.id && !rawSender.name) return null;

  const { resolveImageUrl } = options;
  return {
    id: rawSender.id ?? null,
    name: rawSender.name || null,
    email: rawSender.email || '',
    phone: rawSender.phone || '',
    role: rawSender.role || null,
    avatar: applyImageResolver(rawSender.avatar ?? rawSender.profile_image, resolveImageUrl),
    companyName: rawSender.companyName ?? rawSender.company_name ?? null,
  };
}

export function buildFullPropertyForNavigation(normalizedProp, rawProp = null) {
  if (!normalizedProp || !normalizedProp.id) return null;
  const rawImages = Array.isArray(rawProp?.images) ? rawProp.images : null;
  const images = rawImages && rawImages.length > 0
    ? rawImages
    : normalizedProp.image
      ? [normalizedProp.image]
      : [];

  return {
    id: normalizedProp.id,
    title: normalizedProp.title || normalizedProp.name || '',
    price: normalizedProp.price,
    currency_code: normalizedProp.currency_code || undefined,
    rental_period: normalizedProp.rental_period || null,
    listing_type: normalizedProp.listing_type || normalizedProp.type || null,
    emirate: normalizedProp.emirate || null,
    emirate_label: normalizedProp.emirate_label || null,
    community: normalizedProp.community || null,
    building_name: normalizedProp.building_name || null,
    city: normalizedProp.city || null,
    address: normalizedProp.address || null,
    state: normalizedProp.state || null,
    bedrooms: normalizedProp.bedrooms,
    is_studio: normalizedProp.is_studio,
    bathrooms: normalizedProp.bathrooms,
    area_sqft: normalizedProp.area_sqft,
    built_up_area_sqft: normalizedProp.built_up_area_sqft,
    plot_area_sqft: normalizedProp.plot_area_sqft,
    property_type_id: normalizedProp.property_type_id,
    property_type_name: normalizedProp.property_type_name,
    commercial_subtype: normalizedProp.commercial_subtype,
    description: normalizedProp.description,
    status: normalizedProp.status,
    images,
  };
}

/**
 * Normalizes a notification item from `GET /api/notifications`.
 */
export function normalizeNotificationItem(raw, options = {}) {
  if (!raw || typeof raw !== 'object') return null;

  const type = normalizeNotificationType(raw.type);
  const typeMeta = getNotificationTypeMeta(type);
  const isRead = Boolean(raw.isRead ?? raw.is_read ?? raw.read);
  const property = normalizeNotificationProperty(raw.property, options);
  const sender = normalizeNotificationSender(raw.sender, options);

  const currencyCode = extractCurrencyCode(raw, property);
  const rentalPeriod = normalizeRentalPeriod(
    raw.rentalPeriod ?? raw.rental_period ?? property?.rental_period ?? null
  );
  const offerAmount =
    raw.offerAmount !== null && raw.offerAmount !== undefined
      ? parseSafePrice(raw.offerAmount, { allowZero: false })
      : type === 'user_inquiry'
        ? (property?.price ?? null)
        : null;
  const formattedOffer = formatNotificationAmount(
    offerAmount,
    currencyCode,
    rentalPeriod
  );

  const workflowStatus = resolveNotificationWorkflowStatus({
    ...raw,
    type,
  });

  const relatedEntityType = raw.relatedEntityType ?? raw.related_entity_type ?? null;
  const relatedEntityId = raw.relatedEntityId ?? raw.related_entity_id ?? null;

  return {
    id: raw.id !== undefined && raw.id !== null ? String(raw.id) : '',
    type,
    rawType: raw.type || null,
    typeMeta,
    category: typeMeta.category,
    title: raw.title || typeMeta.label,
    body: raw.body || '',
    summary: raw.summary || raw.body || raw.title || '',
    message: raw.inquiryMessage || raw.initialMessage || raw.message || raw.body || '',
    read: isRead,
    isRead,
    readAt: raw.readAt ?? raw.read_at ?? null,
    createdAt: raw.createdAt ?? raw.created_at ?? null,
    workflowStatus,
    hasWorkflowStatus: Boolean(workflowStatus),
    status: workflowStatus,
    inquiryStatus: raw.inquiryStatus ?? null,
    requestStatus: raw.requestStatus ?? null,
    initiatedBy: raw.initiatedBy ?? null,
    relatedEntityType,
    relatedEntityId,
    inquiryId:
      raw.inquiryId ??
      (relatedEntityType === 'inquiry' ? relatedEntityId : null),
    chatId:
      raw.chatId ??
      (relatedEntityType === 'chat' ? relatedEntityId : null),
    property,
    offerAmount,
    currencyCode,
    currency_code: currencyCode,
    rentalPeriod,
    rental_period: rentalPeriod,
    rentalPeriodLabel: formatRentalPeriod(rentalPeriod),
    formattedOffer,
    rejectionReason: raw.rejectionReason ?? raw.rejection_reason ?? null,
    sender,
    buyer: type === 'user_inquiry' ? sender : null,
    builder: null,
    assignment: null,
    offer: null,
    _fullProperty: buildFullPropertyForNavigation(property, raw.property),
  };
}

/**
 * Merges and normalizes detail payload from `GET /api/notifications/:id/detail`
 * (or legacy `/agent/hire-requests/:id`) onto a normalized list item.
 */
export function normalizeNotificationDetail(baseItem, rawDetail, options = {}) {
  const base =
    baseItem && baseItem.typeMeta
      ? baseItem
      : normalizeNotificationItem(baseItem || {}, options) || {};
  if (!rawDetail || typeof rawDetail !== 'object') {
    return base;
  }

  const { resolveImageUrl } = options;
  const type = normalizeNotificationType(rawDetail.type || base.type);
  const typeMeta = getNotificationTypeMeta(type);

  const mergedPropertyRaw = rawDetail.property
    ? { ...(base.property || {}), ...rawDetail.property }
    : base.property;
  const property = normalizeNotificationProperty(mergedPropertyRaw, options);

  const sender = rawDetail.sender
    ? normalizeNotificationSender(
        { ...(base.sender || {}), ...rawDetail.sender },
        options
      )
    : base.sender || null;

  const currencyCode = extractCurrencyCode(rawDetail, property, base);
  const rentalPeriod = normalizeRentalPeriod(
    rawDetail.rentalPeriod ??
      rawDetail.rental_period ??
      property?.rental_period ??
      base.rentalPeriod ??
      null
  );
  const offerAmount =
    rawDetail.offerAmount !== null && rawDetail.offerAmount !== undefined
      ? parseSafePrice(rawDetail.offerAmount, { allowZero: false })
      : base.offerAmount ?? (type === 'user_inquiry' ? property?.price ?? null : null);
  const formattedOffer = formatNotificationAmount(
    offerAmount,
    currencyCode,
    rentalPeriod
  );

  const mergedStatusSource = {
    type,
    hasWorkflowStatus:
      rawDetail.hasWorkflowStatus !== undefined
        ? rawDetail.hasWorkflowStatus
        : base.hasWorkflowStatus,
    inquiryStatus:
      rawDetail.inquiryStatus !== undefined
        ? rawDetail.inquiryStatus
        : base.inquiryStatus,
    requestStatus:
      rawDetail.requestStatus !== undefined
        ? rawDetail.requestStatus
        : base.requestStatus,
    workflowStatus:
      rawDetail.workflowStatus !== undefined
        ? rawDetail.workflowStatus
        : base.workflowStatus,
    status:
      rawDetail.status !== undefined ? rawDetail.status : base.status,
  };
  const workflowStatus = resolveNotificationWorkflowStatus(mergedStatusSource);

  const isRead =
    rawDetail.isRead !== undefined
      ? Boolean(rawDetail.isRead)
      : Boolean(base.isRead ?? base.read);

  const message =
    rawDetail.initialMessage ||
    rawDetail.message ||
    base.message ||
    rawDetail.body ||
    base.body ||
    '';

  const rejectionReason =
    rawDetail.rejectionReason ??
    rawDetail.rejection_reason ??
    base.rejectionReason ??
    null;

  const chatId = rawDetail.chatId ?? base.chatId ?? null;
  const inquiryId = rawDetail.inquiryId ?? base.inquiryId ?? null;

  const builder = rawDetail.builder
    ? {
        ...rawDetail.builder,
        builder_name: rawDetail.builder.builder_name || sender?.name || null,
      }
    : base.builder || null;

  const assignment = rawDetail.assignment || base.assignment || null;

  const senderWithFallback =
    sender && resolveImageUrl
      ? {
          ...sender,
          avatar: sender.avatar ? applyImageResolver(sender.avatar, resolveImageUrl) : null,
        }
      : sender;

  return {
    ...base,
    id:
      rawDetail.id !== undefined && rawDetail.id !== null
        ? String(rawDetail.id)
        : base.id,
    type,
    typeMeta,
    category: typeMeta.category,
    title: rawDetail.title || base.title,
    body: rawDetail.body || base.body,
    summary: base.summary || rawDetail.body || rawDetail.title || '',
    message,
    initialMessage: rawDetail.initialMessage ?? base.initialMessage ?? null,
    read: isRead,
    isRead,
    readAt: rawDetail.readAt ?? base.readAt ?? null,
    createdAt: rawDetail.createdAt ?? base.createdAt ?? null,
    workflowStatus,
    hasWorkflowStatus: Boolean(workflowStatus),
    status: workflowStatus,
    inquiryStatus: mergedStatusSource.inquiryStatus ?? null,
    requestStatus: mergedStatusSource.requestStatus ?? null,
    initiatedBy: rawDetail.initiatedBy ?? base.initiatedBy ?? null,
    decidedAt: rawDetail.decidedAt ?? base.decidedAt ?? null,
    chatId,
    inquiryId,
    property,
    offerAmount,
    currencyCode,
    currency_code: currencyCode,
    rentalPeriod,
    rental_period: rentalPeriod,
    rentalPeriodLabel: formatRentalPeriod(rentalPeriod),
    formattedOffer,
    rejectionReason,
    sender: senderWithFallback,
    buyer: type === 'user_inquiry' ? senderWithFallback : null,
    builder,
    assignment,
    _fullProperty: buildFullPropertyForNavigation(property, rawDetail.property),
  };
}
