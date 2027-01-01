/**
 * Shared pure helpers for Agent Inquiry Accept / Reject actions (Phase 4).
 *
 * Reuses the existing backend endpoints verbatim:
 *   - PUT /api/inquiries/:id/accept
 *   - PUT /api/inquiries/:id/reject
 *
 * Pure JS (zero React Native imports) so it can be imported by both screens
 * and unit/integration tested directly under Node.js.
 */

const VALID_INQUIRY_STATUSES = new Set([
  'pending',
  'accepted',
  'rejected',
  'deal_closed',
]);

export function normalizeInquiryStatus(status) {
  if (status === null || status === undefined) return null;
  const normalized = String(status).trim().toLowerCase();
  return VALID_INQUIRY_STATUSES.has(normalized) ? normalized : null;
}

/**
 * Inquiry Accept / Reject buttons are shown on Notification Detail ONLY when:
 *   - Notification type is 'user_inquiry'
 *   - A valid inquiryId is available
 *   - The actual inquiry workflow status is 'pending'
 */
export function canShowNotificationInquiryActions({
  notificationType,
  inquiryId,
  workflowStatus,
} = {}) {
  const type = String(notificationType || '').trim().toLowerCase();
  if (type !== 'user_inquiry') return false;
  if (!inquiryId) return false;
  return normalizeInquiryStatus(workflowStatus) === 'pending';
}

/**
 * Inquiry Accept / Reject buttons are shown on ChatScreen ONLY when:
 *   - Logged-in actor role is 'agent'
 *   - The chat is explicitly linked to a buyer inquiry (`chatContext.inquiry_id`)
 *   - The logged-in agent is the inquiry recipient (`chatContext.builder_id === actorUserId`)
 *   - The inquiry's current status is 'pending'
 */
export function canShowChatInquiryActions({
  actorRole,
  actorUserId,
  chatContext,
  routeInquiryId,
} = {}) {
  const role = String(actorRole || '').trim().toLowerCase();
  if (role !== 'agent') return false;
  if (!chatContext?.inquiry_id) return false;
  if (!actorUserId || chatContext?.builder_id === null || chatContext?.builder_id === undefined) {
    return false;
  }
  if (String(chatContext.builder_id) !== String(actorUserId)) return false;
  const effectiveInquiryId = chatContext.inquiry_id || routeInquiryId;
  if (!effectiveInquiryId) return false;
  return normalizeInquiryStatus(chatContext.inquiry_status) === 'pending';
}

/**
 * Builds the exact HTTP request descriptor for accepting or rejecting an inquiry.
 */
export function buildInquiryDecisionRequest({
  apiBaseUrl,
  inquiryId,
  action,
  rejectionReason = '',
} = {}) {
  const normalizedAction = String(action || '').trim().toLowerCase();
  if (normalizedAction !== 'accept' && normalizedAction !== 'reject') {
    throw new Error(`Invalid inquiry action: ${action}`);
  }
  const idNum = Number(inquiryId);
  if (!Number.isInteger(idNum) || idNum <= 0) {
    throw new Error('Invalid inquiry ID');
  }
  const base = String(apiBaseUrl || '').replace(/\/+$/, '');
  const trimmedReason = String(rejectionReason || '').trim();

  return {
    url: `${base}/inquiries/${idNum}/${normalizedAction}`,
    method: 'PUT',
    body:
      normalizedAction === 'reject'
        ? { rejection_reason: trimmedReason || null }
        : undefined,
  };
}

/**
 * Calls the existing `PUT /api/inquiries/:id/accept|reject` endpoint.
 */
export async function submitInquiryDecision({
  apiBaseUrl,
  token,
  inquiryId,
  action,
  rejectionReason = '',
  fetchImpl = fetch,
} = {}) {
  if (!token) {
    return {
      ok: false,
      status: 401,
      alreadyDecided: false,
      message: 'Authentication required. Please log in again.',
      data: null,
    };
  }

  const req = buildInquiryDecisionRequest({
    apiBaseUrl,
    inquiryId,
    action,
    rejectionReason,
  });

  const headers = {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
  };

  const resp = await fetchImpl(req.url, {
    method: req.method,
    headers,
    ...(req.body !== undefined ? { body: JSON.stringify(req.body) } : {}),
  });

  const data = await resp.json().catch(() => ({}));
  if (resp.ok && data.success) {
    const normalizedAction = String(action).trim().toLowerCase();
    return {
      ok: true,
      status: resp.status,
      nextStatus: normalizedAction === 'accept' ? 'accepted' : 'rejected',
      chatId: data.chat_id ?? null,
      rejectionReason:
        normalizedAction === 'reject'
          ? (String(rejectionReason || '').trim() || null)
          : null,
      message: data.message || '',
      data,
    };
  }

  const errorMessage = data.message || `Failed to ${action} inquiry`;
  return {
    ok: false,
    status: resp.status,
    alreadyDecided: resp.status === 400 && /not pending/i.test(errorMessage),
    message: errorMessage,
    data,
  };
}
