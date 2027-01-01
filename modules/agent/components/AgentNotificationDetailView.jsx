import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  Image,
  Modal,
  StyleSheet,
  ActivityIndicator,
  Alert,
  Platform,
  StatusBar,
  useWindowDimensions,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  ArrowLeft,
  Building2,
  MapPin,
  Phone,
  Mail,
  Home,
  MessageSquare,
  MessageCircle,
  Send,
  CheckCircle2,
  XCircle,
  Clock,
  CalendarDays,
  BadgeCheck,
  TrendingUp,
  ChevronRight,
  Eye,
  AlertCircle,
  RefreshCw,
  BedDouble,
  Bath,
  Maximize2,
  Award,
  Briefcase,
  UserMinus,
  Info,
} from 'lucide-react-native';
import { API_BASE_URL, DEFAULT_PROPERTY_IMAGE } from '../../../utils/api';
import {
  formatNotificationAmount,
  formatRentalPeriod,
  getWorkflowStatusMeta,
} from '../../../utils/notificationDisplayUtils';
import {
  getPropertyCardSpecs,
  humanizeKey,
} from '../../property/utils/propertyCardUtils';
import {
  canShowNotificationInquiryActions,
  submitInquiryDecision,
} from '../../chat/utils/inquiryDecisionUtils';
import {
  T,
  resolveTypeVisual,
  resolveStatusVisual,
  NotificationAvatar,
  NotificationTypeBadge,
  WorkflowStatusPill,
  SectionLabel,
  fmtFullDateTime,
  fmtShortDate,
} from './NotificationVisuals';

/* ═══════════════════════════════════════════════════════════
   REUSABLE DETAIL SUB-COMPONENTS
═══════════════════════════════════════════════════════════ */

function SpecIcon({ type }) {
  if (type === 'bed') return <BedDouble size={13} color={T.n600} />;
  if (type === 'bath') return <Bath size={13} color={T.n600} />;
  return <Maximize2 size={13} color={T.n600} />;
}

/**
 * Fixed ReplyInput:
 * - No React.memo(..., () => true) stale-closure trap.
 * - No artificial delay — awaits the real chat API call.
 * - Clears input only after a successful send (`ok === true`).
 */
function ReplyInput({ onSend, placeholder = 'Type your reply…' }) {
  const [val, setVal] = useState('');
  const [sending, setSending] = useState(false);
  const [focused, setFocused] = useState(false);

  const handleSend = useCallback(async () => {
    const trimmed = val.trim();
    if (!trimmed) {
      Alert.alert('Empty Reply', 'Please type a message before sending.');
      return;
    }
    if (sending) return;
    setSending(true);
    try {
      const ok = await onSend?.(trimmed);
      if (ok === true) {
        setVal('');
      }
    } finally {
      setSending(false);
    }
  }, [val, sending, onSend]);

  return (
    <View style={styles.replyOuter}>
      <View style={[styles.replyWrap, focused && styles.replyWrapFocused]}>
        <TextInput
          style={styles.replyInput}
          placeholder={placeholder}
          placeholderTextColor={T.n400}
          value={val}
          onChangeText={setVal}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          multiline
          numberOfLines={3}
          textAlignVertical="top"
          blurOnSubmit={false}
          underlineColorAndroid="transparent"
        />
      </View>
      <TouchableOpacity
        style={[styles.replySendBtn, sending && styles.btnDisabled]}
        onPress={handleSend}
        disabled={sending}
        activeOpacity={0.85}
      >
        {sending ? (
          <ActivityIndicator color={T.white} size="small" />
        ) : (
          <>
            <Send color={T.white} size={16} strokeWidth={2.4} />
            <Text style={styles.replySendTxt}>Send Reply</Text>
          </>
        )}
      </TouchableOpacity>
    </View>
  );
}

function SenderCard({ label, sender, builder, accentColor, fallbackRole }) {
  const hasSender = Boolean(sender && (sender.name || sender.email || sender.phone || sender.companyName));
  const hasBuilder = Boolean(
    builder &&
      (builder.company_name ||
        builder.company_city ||
        builder.company_description ||
        typeof builder.total_properties === 'number' ||
        typeof builder.experience_years === 'number')
  );
  if (!hasSender && !hasBuilder) return null;

  const displayName = sender?.name || builder?.builder_name || builder?.company_name || 'Contact';
  const companyName = sender?.companyName || builder?.company_name || null;
  const roleLabel = sender?.role || fallbackRole || null;
  const isVerified = builder?.verification_status === 'verified';

  const stats = [];
  if (typeof builder?.total_properties === 'number') {
    stats.push({
      label: 'Properties',
      value: String(builder.total_properties),
    });
  }
  if (typeof builder?.experience_years === 'number' && builder.experience_years > 0) {
    stats.push({
      label: 'Experience',
      value: `${builder.experience_years} yrs`,
    });
  }

  return (
    <View style={styles.section}>
      <SectionLabel text={label} />
      <View
        style={[
          styles.card,
          accentColor ? { borderLeftWidth: 4, borderLeftColor: accentColor } : null,
        ]}
      >
        <View style={styles.senderTopRow}>
          <NotificationAvatar
            uri={sender?.avatar}
            name={displayName}
            size={56}
            borderColor={T.g400}
          />
          <View style={{ flex: 1, minWidth: 0 }}>
            <View style={styles.nameBadgeRow}>
              <Text style={styles.senderName} numberOfLines={2}>
                {displayName}
              </Text>
              {isVerified && (
                <View style={styles.verifiedBadge}>
                  <BadgeCheck color={T.g700} size={13} strokeWidth={2.5} />
                  <Text style={styles.verifiedTxt}>Verified</Text>
                </View>
              )}
            </View>
            {!!roleLabel && <Text style={styles.senderRole}>{roleLabel}</Text>}
            {!!companyName && companyName !== displayName && (
              <View style={styles.contactRow}>
                <Building2 color={T.g700} size={13} strokeWidth={2} />
                <Text style={[styles.contactTxt, styles.companyTxt]} numberOfLines={1}>
                  {companyName}
                </Text>
              </View>
            )}
          </View>
        </View>

        {(!!sender?.phone || !!sender?.email || !!builder?.company_city) && (
          <View style={styles.contactList}>
            {!!sender?.phone && (
              <View style={styles.contactRow}>
                <Phone color={T.n500} size={14} strokeWidth={2} />
                <Text style={styles.contactTxt}>{sender.phone}</Text>
              </View>
            )}
            {!!sender?.email && (
              <View style={styles.contactRow}>
                <Mail color={T.n500} size={14} strokeWidth={2} />
                <Text style={styles.contactTxt}>{sender.email}</Text>
              </View>
            )}
            {!!builder?.company_city && (
              <View style={styles.contactRow}>
                <MapPin color={T.n500} size={14} strokeWidth={2} />
                <Text style={styles.contactTxt}>{builder.company_city}</Text>
              </View>
            )}
          </View>
        )}

        {stats.length > 0 && (
          <View style={styles.statGrid}>
            {stats.map((st) => (
              <View key={st.label} style={styles.statChip}>
                <Text style={styles.statVal}>{st.value}</Text>
                <Text style={styles.statLbl}>{st.label}</Text>
              </View>
            ))}
          </View>
        )}

        {!!builder?.company_description && (
          <Text style={styles.companyDesc}>{builder.company_description}</Text>
        )}
      </View>
    </View>
  );
}

function PropertyDetailCard({ property, sectionTitle = 'RELATED PROPERTY', isTablet }) {
  const [imgFailed, setImgFailed] = useState(false);
  useEffect(() => {
    setImgFailed(false);
  }, [property?.image]);

  if (!property) return null;

  const imgUri = !imgFailed && property.image ? property.image : DEFAULT_PROPERTY_IMAGE;
  const formattedPrice =
    property.formattedPrice ||
    formatNotificationAmount(
      property.price,
      property.currency_code ?? property.currencyCode,
      property.rental_period ?? property.rentalPeriod
    );
  const listingTypeLabel =
    property.listing_type === 'rent'
      ? 'For Rent'
      : property.listing_type === 'sale'
        ? 'For Sale'
        : property.property_type_name || null;
  const specs = getPropertyCardSpecs(property).slice(0, 4);
  const statusLabel = property.status ? humanizeKey(property.status) : null;

  return (
    <View style={styles.section}>
      <SectionLabel text={sectionTitle} />
      <View style={styles.propCard}>
        <View style={[styles.propImgWrap, isTablet && { height: 210 }]}>
          {imgUri ? (
            <Image
              source={{ uri: imgUri }}
              onError={() => setImgFailed(true)}
              style={styles.propImg}
              resizeMode="cover"
            />
          ) : (
            <View style={[styles.propImg, styles.propImgFallback]}>
              <Home color={T.g700} size={36} strokeWidth={1.6} />
            </View>
          )}
          {!!listingTypeLabel && (
            <View style={styles.propTypeOverlay}>
              <Text style={styles.propTypeOverlayTxt}>{listingTypeLabel}</Text>
            </View>
          )}
          {!!statusLabel && (
            <View style={styles.propStatusOverlay}>
              <Text style={styles.propStatusOverlayTxt}>{statusLabel}</Text>
            </View>
          )}
        </View>

        <View style={styles.propBody}>
          {!!formattedPrice && <Text style={styles.propPrice}>{formattedPrice}</Text>}
          <Text style={styles.propName}>
            {property.name || property.title || 'Property'}
          </Text>
          {!!property.property_type_name && (
            <Text style={styles.propSubtype}>
              {[
                property.commercial_subtype ? humanizeKey(property.commercial_subtype) : null,
                property.property_type_name,
              ]
                .filter(Boolean)
                .join(' · ')}
            </Text>
          )}
          {!!property.location && (
            <View style={styles.contactRow}>
              <MapPin color={T.n500} size={13} strokeWidth={2} />
              <Text style={styles.propLoc} numberOfLines={2}>
                {property.location}
              </Text>
            </View>
          )}
          {specs.length > 0 && (
            <View style={styles.specsRow}>
              {specs.map((spec) => (
                <View key={spec.key} style={styles.specChip}>
                  <SpecIcon type={spec.icon} />
                  <Text style={styles.specTxt}>{spec.label}</Text>
                </View>
              ))}
            </View>
          )}
        </View>
      </View>
    </View>
  );
}

function MessageCard({ label = 'MESSAGE', text, accentColor = T.g600 }) {
  const cleaned = String(text || '').trim();
  if (!cleaned) return null;
  return (
    <View style={styles.section}>
      <SectionLabel text={label} />
      <View style={[styles.card, styles.msgCard, { borderLeftColor: accentColor }]}>
        <Text style={styles.msgTxt}>{cleaned}</Text>
      </View>
    </View>
  );
}

function KeyValueRow({ Icon, label, value }) {
  if (!value) return null;
  return (
    <View style={styles.kvRow}>
      <View style={styles.kvIconBox}>
        <Icon color={T.g700} size={15} strokeWidth={2.2} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.kvLabel}>{label}</Text>
        <Text style={styles.kvValue}>{value}</Text>
      </View>
    </View>
  );
}

function StatusOutcomeBanner({ tone, Icon, title, subtitle }) {
  const palette =
    tone === 'green'
      ? { bg: T.g100, border: T.g200, color: T.g800, sub: T.g700 }
      : tone === 'red'
        ? { bg: T.redBg, border: T.redBdr, color: T.red, sub: T.n700 }
        : tone === 'amber'
          ? { bg: T.amberBg, border: T.amberBdr, color: T.amber, sub: T.n700 }
          : tone === 'blue'
            ? { bg: T.blueBg, border: T.blueBdr, color: T.blue, sub: T.n700 }
            : { bg: T.n100, border: T.n200, color: T.n700, sub: T.n600 };

  return (
    <View
      style={[
        styles.banner,
        { backgroundColor: palette.bg, borderColor: palette.border },
      ]}
    >
      <Icon color={palette.color} size={20} strokeWidth={2.4} />
      <View style={{ flex: 1 }}>
        <Text style={[styles.bannerTitle, { color: palette.color }]}>{title}</Text>
        {!!subtitle && (
          <Text style={[styles.bannerSub, { color: palette.sub }]}>{subtitle}</Text>
        )}
      </View>
    </View>
  );
}

/* ═══════════════════════════════════════════════════════════
   MAIN DETAIL VIEW
═══════════════════════════════════════════════════════════ */
export default function AgentNotificationDetailView({
  notif,
  detailLoading = false,
  detailError = '',
  onRetryDetail,
  onBack,
  onAction,
  onInquiryDecision,
  navigation,
}) {
  const { width } = useWindowDimensions();
  const isTablet = width >= 768;
  const hPad = isTablet ? 24 : 16;

  const [localStatus, setLocalStatus] = useState(
    notif?.workflowStatus ?? notif?.status ?? null
  );
  const [localRejectionReason, setLocalRejectionReason] = useState(
    notif?.rejectionReason || null
  );
  const [localChatId, setLocalChatId] = useState(notif?.chatId || null);
  const [actioning, setActioning] = useState(null); // hire_request: 'accept' | 'reject'

  // Phase 4: Inquiry Accept / Reject state (strictly separate from hire_request)
  const [inquiryActioning, setInquiryActioning] = useState(null); // 'accept' | 'reject'
  const [rejectModalVisible, setRejectModalVisible] = useState(false);
  const [rejectReasonInput, setRejectReasonInput] = useState('');
  const inquiryActionLockRef = useRef(false);

  useEffect(() => {
    setLocalStatus(notif?.workflowStatus ?? notif?.status ?? null);
    setLocalRejectionReason(notif?.rejectionReason || null);
    setLocalChatId(notif?.chatId || null);
  }, [notif?.id, notif?.workflowStatus, notif?.status, notif?.rejectionReason, notif?.chatId]);

  const isInquiry = notif?.type === 'user_inquiry';
  const effectiveInquiryId =
    notif?.inquiryId || (isInquiry ? notif?.relatedEntityId : null);
  const showInquiryActions = canShowNotificationInquiryActions({
    notificationType: notif?.type,
    inquiryId: effectiveInquiryId,
    workflowStatus: localStatus,
  });
  const senderName =
    notif?.sender?.name ||
    notif?.title ||
    (notif ? resolveTypeVisual(notif.type).label : 'Notification');

  const openChat = useCallback(() => {
    const chatId = localChatId || notif?.chatId;
    const inquiryId = effectiveInquiryId;
    if (!chatId && !inquiryId) {
      Alert.alert('Chat Unavailable', 'No active chat session was found.');
      return;
    }
    navigation?.navigate('chat', { chatId, inquiryId });
  }, [navigation, localChatId, notif?.chatId, effectiveInquiryId]);

  const openProperty = useCallback(() => {
    if (!notif?.property) return;
    if (navigation) {
      navigation.navigate('propertyDetail', {
        property: notif._fullProperty || {
          id: notif.property.id,
          title: notif.property.name || notif.property.title,
          price: notif.property.price,
          currency_code: notif.property.currency_code || undefined,
          rental_period: notif.property.rental_period || null,
          emirate: notif.property.emirate || null,
          community: notif.property.community || null,
          building_name: notif.property.building_name || null,
          city: notif.property.city || null,
          address: notif.property.address || notif.property.location || null,
          listing_type: notif.property.listing_type || notif.property.type || null,
          images: notif.property.image ? [notif.property.image] : [],
        },
      });
    } else {
      Alert.alert('Property Details', notif.property.name || 'Property');
    }
  }, [navigation, notif]);

  // Preserved existing Hire Request Accept / Decline flow
  const handleHireRespond = useCallback(
    async (action) => {
      if (!notif || localStatus !== 'pending' || actioning) return;
      setActioning(action);
      try {
        const token = await AsyncStorage.getItem('authToken');
        const requestId = notif.relatedEntityId;
        if (requestId && token) {
          const endpoint =
            action === 'accept'
              ? `${API_BASE_URL}/agent/hire-requests/${requestId}/accept`
              : `${API_BASE_URL}/agent/hire-requests/${requestId}/reject`;
          const resp = await fetch(endpoint, {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${token}`,
              'Content-Type': 'application/json',
            },
          });
          const data = await resp.json().catch(() => ({}));
          if (!resp.ok) throw new Error(data.message || 'Request failed');
        }
        const next = action === 'accept' ? 'accepted' : 'rejected';
        setLocalStatus(next);
        onAction?.(notif.id, next);
        Alert.alert(
          action === 'accept' ? 'Accepted' : 'Declined',
          action === 'accept'
            ? `You accepted the request from ${senderName}.`
            : `You declined the request from ${senderName}.`
        );
      } catch (err) {
        console.error('handleHireRespond error:', err);
        Alert.alert('Error', err.message || 'Failed to process request');
      } finally {
        setActioning(null);
      }
    },
    [notif, localStatus, actioning, onAction, senderName]
  );

  // Phase 4: Accept buyer inquiry via existing PUT /api/inquiries/:id/accept
  const handleAcceptInquiry = useCallback(async () => {
    if (!showInquiryActions || inquiryActionLockRef.current || inquiryActioning) return;
    inquiryActionLockRef.current = true;
    setInquiryActioning('accept');
    try {
      const token = await AsyncStorage.getItem('authToken');
      const res = await submitInquiryDecision({
        apiBaseUrl: API_BASE_URL,
        token,
        inquiryId: effectiveInquiryId,
        action: 'accept',
      });
      if (res.ok) {
        const nextChatId = res.chatId || localChatId || notif?.chatId || null;
        setLocalStatus('accepted');
        setLocalChatId(nextChatId);
        onInquiryDecision?.(notif.id, {
          status: 'accepted',
          chatId: nextChatId,
        });
        Alert.alert(
          'Inquiry Accepted',
          `You accepted ${senderName}'s inquiry. You can now continue the conversation in Offer Chat.`,
          nextChatId
            ? [
                {
                  text: 'Open Chat',
                  onPress: () =>
                    navigation?.navigate('chat', {
                      chatId: nextChatId,
                      inquiryId: effectiveInquiryId,
                    }),
                },
                { text: 'OK', style: 'cancel' },
              ]
            : [{ text: 'OK' }]
        );
      } else if (res.alreadyDecided) {
        Alert.alert(
          'Already Decided',
          'This inquiry is no longer pending. Refreshing latest status.'
        );
        onRetryDetail?.();
      } else {
        Alert.alert('Error', res.message || 'Failed to accept inquiry');
      }
    } catch (err) {
      console.error('handleAcceptInquiry error:', err);
      Alert.alert('Error', 'Unable to connect to server. Please try again.');
    } finally {
      inquiryActionLockRef.current = false;
      setInquiryActioning(null);
    }
  }, [
    showInquiryActions,
    inquiryActioning,
    effectiveInquiryId,
    localChatId,
    notif,
    senderName,
    onInquiryDecision,
    onRetryDetail,
    navigation,
  ]);

  const handleOpenRejectModal = useCallback(() => {
    if (!showInquiryActions || inquiryActionLockRef.current || inquiryActioning) return;
    setRejectReasonInput('');
    setRejectModalVisible(true);
  }, [showInquiryActions, inquiryActioning]);

  const handleCancelRejectModal = useCallback(() => {
    if (inquiryActioning || inquiryActionLockRef.current) return;
    setRejectModalVisible(false);
    setRejectReasonInput('');
  }, [inquiryActioning]);

  // Phase 4: Reject buyer inquiry via existing PUT /api/inquiries/:id/reject
  const handleConfirmRejectInquiry = useCallback(async () => {
    if (!showInquiryActions || inquiryActionLockRef.current || inquiryActioning) return;
    inquiryActionLockRef.current = true;
    setInquiryActioning('reject');
    try {
      const token = await AsyncStorage.getItem('authToken');
      const res = await submitInquiryDecision({
        apiBaseUrl: API_BASE_URL,
        token,
        inquiryId: effectiveInquiryId,
        action: 'reject',
        rejectionReason: rejectReasonInput,
      });
      if (res.ok) {
        setRejectModalVisible(false);
        setRejectReasonInput('');
        setLocalStatus('rejected');
        setLocalRejectionReason(res.rejectionReason);
        onInquiryDecision?.(notif.id, {
          status: 'rejected',
          rejectionReason: res.rejectionReason,
        });
        Alert.alert('Inquiry Rejected', `You rejected ${senderName}'s inquiry.`);
      } else if (res.alreadyDecided) {
        setRejectModalVisible(false);
        Alert.alert(
          'Already Decided',
          'This inquiry is no longer pending. Refreshing latest status.'
        );
        onRetryDetail?.();
      } else {
        Alert.alert('Error', res.message || 'Failed to reject inquiry');
      }
    } catch (err) {
      console.error('handleConfirmRejectInquiry error:', err);
      Alert.alert('Error', 'Unable to connect to server. Please try again.');
    } finally {
      inquiryActionLockRef.current = false;
      setInquiryActioning(null);
    }
  }, [
    showInquiryActions,
    inquiryActioning,
    effectiveInquiryId,
    rejectReasonInput,
    notif,
    senderName,
    onInquiryDecision,
    onRetryDetail,
  ]);

  // Preserved existing chat reply flow (fixed stale closure, no fake delay)
  const handleReply = useCallback(
    async (text) => {
      const trimmed = (text || '').trim();
      if (!trimmed || !notif) return false;
      if (!notif.chatId) {
        if (notif.inquiryId || notif.relatedEntityId) {
          openChat();
        } else {
          Alert.alert('Error', 'Chat session not found for this offer.');
        }
        return false;
      }
      try {
        const token = await AsyncStorage.getItem('authToken');
        if (!token) {
          Alert.alert('Error', 'Please log in again to reply.');
          return false;
        }
        const resp = await fetch(`${API_BASE_URL}/chats/${notif.chatId}`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ message: trimmed }),
        });
        const data = await resp.json().catch(() => ({}));
        if (!resp.ok) throw new Error(data.message || 'Failed to send reply');
        Alert.alert('Reply Sent', `Your message was sent to ${senderName}.`, [
          { text: 'Open Chat', onPress: openChat },
          { text: 'OK', style: 'cancel' },
        ]);
        return true;
      } catch (err) {
        console.error('handleReply error:', err);
        Alert.alert('Error', err.message || 'Failed to send reply');
        return false;
      }
    },
    [notif, senderName, openChat]
  );

  if (!notif) return null;

  const meta = resolveTypeVisual(notif.type);
  const TypeIcon = meta.Icon;
  const statusMeta = resolveStatusVisual(localStatus);
  const fullTimestamp = fmtFullDateTime(notif.createdAt);

  const isAssignment = notif.type === 'assignment';
  const isPropertyApproved = notif.type === 'property_approved';
  const isHireRequest = notif.type === 'hire_request';
  const isHireResponse = notif.type === 'hire_response';
  const isConnectionReq = notif.type === 'agent_connection_request';
  const isBuyerMessage = notif.type === 'buyer_message';
  const isTeamRemoval = notif.type === 'team_removal';
  const isDealClosed = notif.type === 'deal_closed';
  const isSubmission =
    notif.type === 'property_submission' || notif.type === 'property_upload';

  const formattedOffer =
    notif.formattedOffer ||
    formatNotificationAmount(
      notif.offerAmount ?? notif.property?.price,
      notif.currencyCode ?? notif.property?.currency_code,
      notif.rentalPeriod ?? notif.property?.rental_period
    );
  const rentalPeriodLabel =
    notif.rentalPeriodLabel ||
    formatRentalPeriod(notif.rentalPeriod ?? notif.property?.rental_period);

  const relatedInquiryStatusMeta = notif.inquiryStatus
    ? getWorkflowStatusMeta(notif.inquiryStatus)
    : null;

  const hasDistinctMessage =
    String(notif.message || '').trim().length > 0 &&
    String(notif.message || '').trim() !== String(notif.title || '').trim();

  return (
    <View style={styles.root}>
      <StatusBar barStyle="light-content" backgroundColor={T.g800} />

      {/* Header */}
      <View
        style={[
          styles.header,
          { paddingHorizontal: hPad },
        ]}
      >
        <TouchableOpacity
          style={styles.headerBtn}
          onPress={onBack}
          activeOpacity={0.7}
        >
          <ArrowLeft color={T.white} size={21} strokeWidth={2.5} />
        </TouchableOpacity>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.headerTitle} numberOfLines={1}>
            Notification Detail
          </Text>
          <Text style={styles.headerSub} numberOfLines={1}>
            {meta.label}
          </Text>
        </View>
        {statusMeta && <WorkflowStatusPill status={localStatus} size="md" />}
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          { paddingHorizontal: hPad, maxWidth: 740, alignSelf: 'center', width: '100%' },
        ]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {/* Non-blocking background enrichment loading / error */}
        {detailLoading && (
          <View style={styles.loadingBar}>
            <ActivityIndicator size="small" color={T.g700} />
            <Text style={styles.loadingBarTxt}>Loading latest details…</Text>
          </View>
        )}

        {!!detailError && (
          <View style={styles.errorBanner}>
            <AlertCircle color={T.red} size={16} strokeWidth={2.2} />
            <Text style={styles.errorBannerTxt} numberOfLines={2}>
              {detailError}
            </Text>
            {typeof onRetryDetail === 'function' && (
              <TouchableOpacity
                style={styles.retryPill}
                onPress={onRetryDetail}
                activeOpacity={0.8}
              >
                <RefreshCw color={T.red} size={12} strokeWidth={2.4} />
                <Text style={styles.retryPillTxt}>Retry</Text>
              </TouchableOpacity>
            )}
          </View>
        )}

        {/* Hero Summary Card */}
        <View style={styles.heroCard}>
          <View style={[styles.heroIconBox, { backgroundColor: meta.bg, borderColor: meta.border }]}>
            <TypeIcon color={meta.color} size={22} strokeWidth={2.3} />
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <View style={styles.heroBadges}>
              <NotificationTypeBadge type={notif.type} compact />
              <WorkflowStatusPill status={localStatus} size="sm" />
            </View>
            <Text style={styles.heroTitle}>{notif.title || meta.label}</Text>
            {!!fullTimestamp && (
              <View style={styles.heroTimeRow}>
                <CalendarDays color={T.n400} size={12} strokeWidth={2} />
                <Text style={styles.heroTime}>{fullTimestamp}</Text>
              </View>
            )}
          </View>
        </View>

        {/* ── TYPE: USER INQUIRY ── */}
        {isInquiry && (
          <>
            {localStatus === 'rejected' && (
              <View style={styles.section}>
                <StatusOutcomeBanner
                  tone="red"
                  Icon={XCircle}
                  title="Inquiry Rejected"
                  subtitle={
                    localRejectionReason
                      ? `Reason: ${localRejectionReason}`
                      : 'This buyer inquiry has been rejected.'
                  }
                />
              </View>
            )}
            {localStatus === 'accepted' && (
              <View style={styles.section}>
                <StatusOutcomeBanner
                  tone="green"
                  Icon={CheckCircle2}
                  title="Inquiry Accepted"
                  subtitle="You accepted this inquiry. Continue the conversation in Offer Chat."
                />
              </View>
            )}
            {localStatus === 'deal_closed' && (
              <View style={styles.section}>
                <StatusOutcomeBanner
                  tone="blue"
                  Icon={Award}
                  title="Deal Closed"
                  subtitle="This inquiry has already been closed as a completed deal."
                />
              </View>
            )}
            {localStatus === 'pending' && (
              <View style={styles.section}>
                <StatusOutcomeBanner
                  tone="amber"
                  Icon={Clock}
                  title="Inquiry Pending Review"
                  subtitle="Accept or reject this buyer inquiry directly below."
                />
                {showInquiryActions && (
                  <View style={[styles.actionRow, { marginTop: 12 }]}>
                    <TouchableOpacity
                      style={[
                        styles.declineBtn,
                        !!inquiryActioning && styles.btnDisabled,
                      ]}
                      onPress={handleOpenRejectModal}
                      disabled={!!inquiryActioning}
                      activeOpacity={0.85}
                    >
                      {inquiryActioning === 'reject' ? (
                        <ActivityIndicator color={T.red} size="small" />
                      ) : (
                        <>
                          <XCircle color={T.red} size={18} strokeWidth={2.5} />
                          <Text style={styles.declineTxt}>Reject</Text>
                        </>
                      )}
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[
                        styles.acceptBtn,
                        !!inquiryActioning && styles.btnDisabled,
                      ]}
                      onPress={handleAcceptInquiry}
                      disabled={!!inquiryActioning}
                      activeOpacity={0.85}
                    >
                      {inquiryActioning === 'accept' ? (
                        <ActivityIndicator color={T.white} size="small" />
                      ) : (
                        <>
                          <CheckCircle2 color={T.white} size={18} strokeWidth={2.5} />
                          <Text style={styles.acceptTxt}>Accept</Text>
                        </>
                      )}
                    </TouchableOpacity>
                  </View>
                )}
              </View>
            )}

            <View style={styles.section}>
              <SectionLabel text="OFFER & INQUIRY SUMMARY" />
              <View style={styles.card}>
                <KeyValueRow
                  Icon={TrendingUp}
                  label="Offer Amount"
                  value={formattedOffer || 'Not specified'}
                />
                {!!rentalPeriodLabel && (
                  <KeyValueRow
                    Icon={CalendarDays}
                    label="Rental Period"
                    value={rentalPeriodLabel}
                  />
                )}
                {!!(notif.property?.name || notif.property?.title) && (
                  <KeyValueRow
                    Icon={Home}
                    label="Property"
                    value={notif.property.name || notif.property.title}
                  />
                )}
                {!!fullTimestamp && (
                  <KeyValueRow
                    Icon={Clock}
                    label="Submitted"
                    value={fullTimestamp}
                  />
                )}
              </View>
            </View>

            <SenderCard
              label="BUYER INFORMATION"
              sender={notif.buyer || notif.sender}
              fallbackRole="Buyer"
            />

            <MessageCard
              label="INITIAL MESSAGE"
              text={notif.message}
              accentColor={T.blue}
            />

            <PropertyDetailCard
              property={notif.property}
              sectionTitle="RELATED PROPERTY"
              isTablet={isTablet}
            />

            {/* Preserved existing Offer Chat & Reply functionality (Phase 3 boundary: no Accept/Reject inquiry buttons) */}
            {(localChatId || notif.chatId || effectiveInquiryId) && (
              <TouchableOpacity
                style={styles.primaryCta}
                onPress={openChat}
                activeOpacity={0.85}
              >
                <MessageSquare color={T.white} size={17} strokeWidth={2.4} />
                <Text style={styles.primaryCtaTxt}>Open Offer Chat</Text>
                <ChevronRight color={T.white} size={17} strokeWidth={2.4} />
              </TouchableOpacity>
            )}

            <View style={[styles.section, { marginTop: 18 }]}>
              <SectionLabel text="REPLY TO OFFER" />
              <ReplyInput
                onSend={handleReply}
                placeholder="Type your reply to the buyer…"
              />
            </View>
          </>
        )}

        {/* ── TYPE: ASSIGNMENT ── */}
        {isAssignment && (
          <>
            {notif.assignment && (
              <View style={styles.section}>
                <SectionLabel text="ASSIGNMENT DETAILS" />
                <View style={styles.card}>
                  <KeyValueRow
                    Icon={Briefcase}
                    label="Assignment Origin"
                    value={
                      notif.assignment.origin === 'agent_submission_approved'
                        ? 'Agent Submitted & Approved'
                        : 'Builder Assigned'
                    }
                  />
                  <KeyValueRow
                    Icon={Info}
                    label="Assignment Status"
                    value={
                      notif.assignment.status === 'active'
                        ? 'Currently Assigned'
                        : notif.assignment.status === 'ended'
                          ? 'Ended'
                          : humanizeKey(notif.assignment.status)
                    }
                  />
                  {!!fmtShortDate(notif.assignment.assignedAt) && (
                    <KeyValueRow
                      Icon={CalendarDays}
                      label="Assigned On"
                      value={fmtShortDate(notif.assignment.assignedAt)}
                    />
                  )}
                  {notif.assignment.status === 'ended' &&
                    !!fmtShortDate(notif.assignment.endedAt) && (
                      <KeyValueRow
                        Icon={Clock}
                        label="Ended On"
                        value={fmtShortDate(notif.assignment.endedAt)}
                      />
                    )}
                  {notif.assignment.status === 'ended' &&
                    !!notif.assignment.endReason && (
                      <KeyValueRow
                        Icon={Info}
                        label="Reason"
                        value={humanizeKey(notif.assignment.endReason)}
                      />
                    )}
                </View>
              </View>
            )}

            <PropertyDetailCard
              property={notif.property}
              sectionTitle="ASSIGNED PROPERTY"
              isTablet={isTablet}
            />

            <SenderCard
              label="ASSIGNING BUILDER"
              sender={notif.sender}
              builder={notif.builder}
              fallbackRole="Builder"
            />

            {hasDistinctMessage && (
              <MessageCard
                label="DETAILS"
                text={notif.message}
                accentColor={T.g600}
              />
            )}
          </>
        )}

        {/* ── TYPE: PROPERTY APPROVED ── */}
        {isPropertyApproved && (
          <>
            <View style={styles.section}>
              <StatusOutcomeBanner
                tone="green"
                Icon={CheckCircle2}
                title="Listing Approved"
                subtitle="Your submitted property listing has been approved and is now live."
              />
            </View>

            <PropertyDetailCard
              property={notif.property}
              sectionTitle="APPROVED PROPERTY"
              isTablet={isTablet}
            />

            {notif.assignment && (
              <View style={styles.section}>
                <SectionLabel text="ASSIGNMENT DETAILS" />
                <View style={styles.card}>
                  <KeyValueRow
                    Icon={Briefcase}
                    label="Origin"
                    value={
                      notif.assignment.origin === 'agent_submission_approved'
                        ? 'Agent Submitted & Approved'
                        : 'Builder Assigned'
                    }
                  />
                  {!!fmtShortDate(notif.assignment.assignedAt) && (
                    <KeyValueRow
                      Icon={CalendarDays}
                      label="Recorded On"
                      value={fmtShortDate(notif.assignment.assignedAt)}
                    />
                  )}
                </View>
              </View>
            )}

            <SenderCard
              label="APPROVING BUILDER"
              sender={notif.sender}
              builder={notif.builder}
              fallbackRole="Builder"
            />

            {hasDistinctMessage && (
              <MessageCard
                label="MESSAGE"
                text={notif.message}
                accentColor={T.g600}
              />
            )}
          </>
        )}

        {/* ── TYPE: HIRE REQUEST ── */}
        {isHireRequest && (
          <>
            {(notif.initiatedBy || notif.decidedAt || statusMeta) && (
              <View style={styles.section}>
                <SectionLabel text="REQUEST OVERVIEW" />
                <View style={styles.card}>
                  {!!statusMeta && (
                    <KeyValueRow
                      Icon={Clock}
                      label="Request Status"
                      value={statusMeta.label}
                    />
                  )}
                  {!!notif.initiatedBy && (
                    <KeyValueRow
                      Icon={Briefcase}
                      label="Initiated By"
                      value={humanizeKey(notif.initiatedBy)}
                    />
                  )}
                  {!!fmtShortDate(notif.decidedAt) && (
                    <KeyValueRow
                      Icon={CalendarDays}
                      label="Decided On"
                      value={fmtShortDate(notif.decidedAt)}
                    />
                  )}
                </View>
              </View>
            )}

            <SenderCard
              label="BUILDER PROFILE"
              sender={notif.sender}
              builder={notif.builder}
              accentColor={T.purple}
              fallbackRole="Builder"
            />

            {hasDistinctMessage && (
              <MessageCard
                label="MESSAGE"
                text={notif.message}
                accentColor={T.purple}
              />
            )}

            {/* Preserved existing Hire Request Accept / Decline actions */}
            <View style={styles.section}>
              <SectionLabel text="RESPOND" />
              {localStatus === 'pending' ? (
                <View style={styles.actionRow}>
                  <TouchableOpacity
                    style={[styles.declineBtn, !!actioning && styles.btnDisabled]}
                    onPress={() => handleHireRespond('reject')}
                    disabled={!!actioning}
                    activeOpacity={0.85}
                  >
                    {actioning === 'reject' ? (
                      <ActivityIndicator color={T.red} size="small" />
                    ) : (
                      <>
                        <XCircle color={T.red} size={18} strokeWidth={2.5} />
                        <Text style={styles.declineTxt}>Decline</Text>
                      </>
                    )}
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.acceptBtn, !!actioning && styles.btnDisabled]}
                    onPress={() => handleHireRespond('accept')}
                    disabled={!!actioning}
                    activeOpacity={0.85}
                  >
                    {actioning === 'accept' ? (
                      <ActivityIndicator color={T.white} size="small" />
                    ) : (
                      <>
                        <CheckCircle2 color={T.white} size={18} strokeWidth={2.5} />
                        <Text style={styles.acceptTxt}>Accept</Text>
                      </>
                    )}
                  </TouchableOpacity>
                </View>
              ) : localStatus === 'accepted' ? (
                <StatusOutcomeBanner
                  tone="green"
                  Icon={CheckCircle2}
                  title="Hire Request Accepted"
                  subtitle="You accepted this request. The builder has been notified."
                />
              ) : localStatus === 'rejected' ? (
                <StatusOutcomeBanner
                  tone="red"
                  Icon={XCircle}
                  title="Hire Request Declined"
                  subtitle="You declined this request. The builder has been notified."
                />
              ) : null}
            </View>
          </>
        )}

        {/* ── TYPE: HIRE RESPONSE ── */}
        {isHireResponse && (
          <>
            <View style={styles.section}>
              <StatusOutcomeBanner
                tone={
                  localStatus === 'accepted'
                    ? 'green'
                    : localStatus === 'rejected'
                      ? 'red'
                      : 'neutral'
                }
                Icon={
                  localStatus === 'accepted'
                    ? CheckCircle2
                    : localStatus === 'rejected'
                      ? XCircle
                      : Info
                }
                title={
                  localStatus === 'accepted'
                    ? 'Connection Accepted'
                    : localStatus === 'rejected'
                      ? 'Connection Declined'
                      : 'Hire Response Update'
                }
                subtitle={
                  fmtShortDate(notif.decidedAt)
                    ? `Updated on ${fmtShortDate(notif.decidedAt)}`
                    : undefined
                }
              />
            </View>

            <SenderCard
              label="BUILDER DETAILS"
              sender={notif.sender}
              builder={notif.builder}
              accentColor={T.purple}
              fallbackRole="Builder"
            />

            {hasDistinctMessage && (
              <MessageCard
                label="MESSAGE"
                text={notif.message}
                accentColor={T.purple}
              />
            )}
          </>
        )}

        {/* ── TYPE: AGENT CONNECTION REQUEST ── */}
        {isConnectionReq && (
          <>
            {statusMeta && (
              <View style={styles.section}>
                <StatusOutcomeBanner
                  tone={statusMeta.tone}
                  Icon={resolveStatusVisual(localStatus)?.Icon || Info}
                  title={`Connection Request · ${statusMeta.label}`}
                  subtitle={
                    notif.initiatedBy
                      ? `Initiated by ${humanizeKey(notif.initiatedBy)}`
                      : undefined
                  }
                />
              </View>
            )}

            <SenderCard
              label="SENDER INFORMATION"
              sender={notif.sender}
              builder={notif.builder}
              accentColor={T.blue}
              fallbackRole="Builder"
            />

            {hasDistinctMessage && (
              <MessageCard
                label="MESSAGE"
                text={notif.message}
                accentColor={T.blue}
              />
            )}
          </>
        )}

        {/* ── TYPE: BUYER MESSAGE ── */}
        {isBuyerMessage && (
          <>
            <SenderCard
              label="FROM"
              sender={notif.sender}
              accentColor={T.blue}
              fallbackRole="Buyer"
            />

            <MessageCard
              label="MESSAGE"
              text={notif.message}
              accentColor={T.blue}
            />

            {relatedInquiryStatusMeta && (
              <View style={styles.contextNote}>
                <Info color={T.n500} size={14} strokeWidth={2} />
                <Text style={styles.contextNoteTxt}>
                  {`Related inquiry status: ${relatedInquiryStatusMeta.label}`}
                </Text>
              </View>
            )}

            <PropertyDetailCard
              property={notif.property}
              sectionTitle="RELATED PROPERTY"
              isTablet={isTablet}
            />

            {!!notif.chatId && (
              <TouchableOpacity
                style={styles.primaryCta}
                onPress={openChat}
                activeOpacity={0.85}
              >
                <MessageCircle color={T.white} size={17} strokeWidth={2.4} />
                <Text style={styles.primaryCtaTxt}>Open Chat</Text>
                <ChevronRight color={T.white} size={17} strokeWidth={2.4} />
              </TouchableOpacity>
            )}
          </>
        )}

        {/* ── TYPE: TEAM REMOVAL ── */}
        {isTeamRemoval && (
          <>
            <View style={styles.section}>
              <StatusOutcomeBanner
                tone="red"
                Icon={UserMinus}
                title="Removed from Builder Team"
                subtitle="Your historical property assignments and attributed deals remain preserved."
              />
            </View>

            {notif.builder && (
              <View style={styles.section}>
                <SectionLabel text="RELATIONSHIP DETAILS" />
                <View style={styles.card}>
                  <KeyValueRow
                    Icon={Info}
                    label="Status"
                    value={
                      notif.builder.relationshipStatus
                        ? `${humanizeKey(notif.builder.relationshipStatus)} Agent`
                        : 'Former Agent'
                    }
                  />
                  {!!fmtShortDate(notif.builder.removedAt) && (
                    <KeyValueRow
                      Icon={CalendarDays}
                      label="Removed On"
                      value={fmtShortDate(notif.builder.removedAt)}
                    />
                  )}
                </View>
              </View>
            )}

            <SenderCard
              label="BUILDER"
              sender={notif.sender}
              builder={notif.builder}
              accentColor={T.red}
              fallbackRole="Builder"
            />

            {hasDistinctMessage && (
              <MessageCard
                label="DETAILS"
                text={notif.message}
                accentColor={T.red}
              />
            )}
          </>
        )}

        {/* ── TYPE: DEAL CLOSED ── */}
        {isDealClosed && (
          <>
            <View style={styles.section}>
              <StatusOutcomeBanner
                tone="amber"
                Icon={Award}
                title="Deal Successfully Closed"
                subtitle="This property transaction has been completed."
              />
            </View>

            <PropertyDetailCard
              property={notif.property}
              sectionTitle="CLOSED PROPERTY"
              isTablet={isTablet}
            />

            <SenderCard
              label="CLOSED BY"
              sender={notif.sender}
              builder={notif.builder}
              accentColor={T.amber}
              fallbackRole="Builder"
            />

            {hasDistinctMessage && (
              <MessageCard
                label="DETAILS"
                text={notif.message}
                accentColor={T.amber}
              />
            )}

            {!!notif.chatId && (
              <TouchableOpacity
                style={styles.primaryCta}
                onPress={openChat}
                activeOpacity={0.85}
              >
                <MessageSquare color={T.white} size={17} strokeWidth={2.4} />
                <Text style={styles.primaryCtaTxt}>Open Chat</Text>
                <ChevronRight color={T.white} size={17} strokeWidth={2.4} />
              </TouchableOpacity>
            )}
          </>
        )}

        {/* ── TYPE: PROPERTY SUBMISSION / UPLOAD ── */}
        {isSubmission && (
          <>
            {statusMeta && (
              <View style={styles.section}>
                <StatusOutcomeBanner
                  tone={statusMeta.tone}
                  Icon={resolveStatusVisual(localStatus)?.Icon || Info}
                  title={`Submission · ${statusMeta.label}`}
                  subtitle={
                    localStatus === 'rejected' && notif.rejectionReason
                      ? `Reason: ${notif.rejectionReason}`
                      : undefined
                  }
                />
              </View>
            )}

            <PropertyDetailCard
              property={notif.property}
              sectionTitle="SUBMITTED PROPERTY"
              isTablet={isTablet}
            />

            <SenderCard
              label="SENDER"
              sender={notif.sender}
              builder={notif.builder}
            />

            {hasDistinctMessage && (
              <MessageCard
                label="DETAILS"
                text={notif.message}
                accentColor={meta.color}
              />
            )}
          </>
        )}

        {/* ── FALLBACK FOR ANY OTHER TYPE ── */}
        {!isInquiry &&
          !isAssignment &&
          !isPropertyApproved &&
          !isHireRequest &&
          !isHireResponse &&
          !isConnectionReq &&
          !isBuyerMessage &&
          !isTeamRemoval &&
          !isDealClosed &&
          !isSubmission && (
            <>
              <SenderCard label="FROM" sender={notif.sender} builder={notif.builder} />
              <MessageCard label="MESSAGE" text={notif.message} accentColor={T.g600} />
              <PropertyDetailCard property={notif.property} isTablet={isTablet} />
            </>
          )}

        {/* Shared View Full Property CTA */}
        {notif.property && (
          <TouchableOpacity
            style={styles.viewPropBtn}
            onPress={openProperty}
            activeOpacity={0.85}
          >
            <Eye color={T.g800} size={17} strokeWidth={2.4} />
            <Text style={styles.viewPropTxt}>View Full Property Details</Text>
            <ChevronRight color={T.g800} size={17} strokeWidth={2.4} />
          </TouchableOpacity>
        )}

        <View style={{ height: 32 }} />
      </ScrollView>

      {/* Reject Inquiry Reason Modal */}
      <Modal
        visible={rejectModalVisible}
        transparent
        animationType="fade"
        onRequestClose={handleCancelRejectModal}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Reject Inquiry</Text>
            <Text style={styles.modalSub}>
              {`Are you sure you want to reject ${senderName}'s inquiry? You can optionally share a reason.`}
            </Text>
            <TextInput
              style={styles.modalInput}
              placeholder="Reason for rejection (optional)"
              placeholderTextColor={T.n400}
              value={rejectReasonInput}
              onChangeText={setRejectReasonInput}
              multiline
              numberOfLines={3}
              textAlignVertical="top"
              maxLength={400}
              editable={!inquiryActioning}
              underlineColorAndroid="transparent"
            />
            <View style={styles.modalBtnRow}>
              <TouchableOpacity
                style={[styles.modalCancelBtn, !!inquiryActioning && styles.btnDisabled]}
                onPress={handleCancelRejectModal}
                disabled={!!inquiryActioning}
                activeOpacity={0.8}
              >
                <Text style={styles.modalCancelTxt}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modalRejectBtn, !!inquiryActioning && styles.btnDisabled]}
                onPress={handleConfirmRejectInquiry}
                disabled={!!inquiryActioning}
                activeOpacity={0.85}
              >
                {inquiryActioning === 'reject' ? (
                  <ActivityIndicator color={T.white} size="small" />
                ) : (
                  <Text style={styles.modalRejectTxt}>Confirm Reject</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: T.g50 },
  header: {
    backgroundColor: T.g800,
    paddingTop: Platform.OS === 'ios' ? 54 : 26,
    paddingBottom: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  headerBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.16)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: T.white,
    letterSpacing: -0.3,
  },
  headerSub: {
    fontSize: 12,
    color: 'rgba(255,255,255,0.75)',
    marginTop: 1,
  },
  scrollContent: {
    paddingTop: 16,
    paddingBottom: 24,
  },
  loadingBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: T.g100,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginBottom: 12,
  },
  loadingBarTxt: {
    fontSize: 12,
    fontWeight: '600',
    color: T.g800,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: T.redBg,
    borderWidth: 1,
    borderColor: T.redBdr,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 12,
  },
  errorBannerTxt: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: T.red,
  },
  retryPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: T.white,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  retryPillTxt: {
    fontSize: 11,
    fontWeight: '700',
    color: T.red,
  },
  heroCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    backgroundColor: T.white,
    borderRadius: 16,
    padding: 15,
    borderWidth: 1,
    borderColor: T.n200,
    marginBottom: 16,
    shadowColor: T.shadow,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.6,
    shadowRadius: 6,
    elevation: 2,
  },
  heroIconBox: {
    width: 44,
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
    flexShrink: 0,
  },
  heroBadges: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 6,
  },
  heroTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: T.n900,
    lineHeight: 22,
    letterSpacing: -0.2,
  },
  heroTimeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 5,
  },
  heroTime: {
    fontSize: 12,
    color: T.n500,
    fontWeight: '500',
  },
  section: {
    marginBottom: 16,
  },
  card: {
    backgroundColor: T.white,
    borderRadius: 14,
    padding: 15,
    borderWidth: 1,
    borderColor: T.n200,
    gap: 12,
  },
  senderTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  nameBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  senderName: {
    fontSize: 16,
    fontWeight: '800',
    color: T.n900,
    flexShrink: 1,
  },
  verifiedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: T.g100,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 10,
  },
  verifiedTxt: {
    fontSize: 10,
    fontWeight: '700',
    color: T.g700,
  },
  senderRole: {
    fontSize: 12,
    color: T.n500,
    fontWeight: '600',
    marginTop: 2,
  },
  contactList: {
    gap: 7,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: T.n100,
  },
  contactRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    marginTop: 2,
  },
  contactTxt: {
    fontSize: 13,
    color: T.n700,
    flex: 1,
  },
  companyTxt: {
    fontWeight: '700',
    color: T.g800,
  },
  statGrid: {
    flexDirection: 'row',
    gap: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: T.n100,
  },
  statChip: {
    flex: 1,
    backgroundColor: T.g50,
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 12,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: T.g200,
  },
  statVal: {
    fontSize: 16,
    fontWeight: '800',
    color: T.g800,
  },
  statLbl: {
    fontSize: 11,
    fontWeight: '600',
    color: T.n500,
    marginTop: 2,
  },
  companyDesc: {
    fontSize: 13,
    color: T.n600,
    lineHeight: 19,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: T.n100,
  },
  msgCard: {
    borderLeftWidth: 4,
  },
  msgTxt: {
    fontSize: 14,
    color: T.n800,
    lineHeight: 22,
  },
  contextNote: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: T.n100,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    marginBottom: 16,
  },
  contextNoteTxt: {
    fontSize: 12,
    color: T.n600,
    fontWeight: '600',
  },
  kvRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  kvIconBox: {
    width: 34,
    height: 34,
    borderRadius: 9,
    backgroundColor: T.g100,
    justifyContent: 'center',
    alignItems: 'center',
    flexShrink: 0,
  },
  kvLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: T.n500,
  },
  kvValue: {
    fontSize: 14,
    fontWeight: '700',
    color: T.n900,
    marginTop: 1,
  },
  banner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    borderRadius: 12,
    borderWidth: 1,
    padding: 13,
  },
  bannerTitle: {
    fontSize: 14,
    fontWeight: '800',
  },
  bannerSub: {
    fontSize: 12,
    lineHeight: 17,
    marginTop: 2,
    fontWeight: '500',
  },
  propCard: {
    backgroundColor: T.white,
    borderRadius: 16,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: T.n200,
    shadowColor: T.shadow,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.6,
    shadowRadius: 6,
    elevation: 2,
  },
  propImgWrap: {
    position: 'relative',
    width: '100%',
    height: 168,
    backgroundColor: T.n100,
  },
  propImg: { width: '100%', height: '100%' },
  propImgFallback: {
    backgroundColor: T.g100,
    justifyContent: 'center',
    alignItems: 'center',
  },
  propTypeOverlay: {
    position: 'absolute',
    top: 10,
    left: 10,
    backgroundColor: 'rgba(27,94,59,0.9)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
  },
  propTypeOverlayTxt: {
    color: T.white,
    fontSize: 11,
    fontWeight: '700',
  },
  propStatusOverlay: {
    position: 'absolute',
    top: 10,
    right: 10,
    backgroundColor: 'rgba(255,255,255,0.92)',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 8,
  },
  propStatusOverlayTxt: {
    color: T.n800,
    fontSize: 11,
    fontWeight: '700',
  },
  propBody: {
    padding: 14,
  },
  propPrice: {
    fontSize: 18,
    fontWeight: '800',
    color: T.g800,
    marginBottom: 2,
  },
  propName: {
    fontSize: 15,
    fontWeight: '700',
    color: T.n900,
  },
  propSubtype: {
    fontSize: 11,
    fontWeight: '700',
    color: T.n500,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
    marginTop: 3,
  },
  propLoc: {
    fontSize: 12,
    color: T.n600,
    flex: 1,
  },
  specsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
    marginTop: 10,
  },
  specChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: T.n100,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 7,
  },
  specTxt: {
    fontSize: 11,
    fontWeight: '600',
    color: T.n700,
  },
  actionRow: {
    flexDirection: 'row',
    gap: 12,
  },
  declineBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    backgroundColor: T.redBg,
    borderWidth: 1.5,
    borderColor: T.redBdr,
    borderRadius: 12,
    paddingVertical: 13,
  },
  declineTxt: {
    color: T.red,
    fontSize: 15,
    fontWeight: '700',
  },
  acceptBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    backgroundColor: T.g800,
    borderRadius: 12,
    paddingVertical: 13,
  },
  acceptTxt: {
    color: T.white,
    fontSize: 15,
    fontWeight: '700',
  },
  primaryCta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: T.g800,
    borderRadius: 13,
    paddingVertical: 13,
    paddingHorizontal: 16,
    marginTop: 2,
  },
  primaryCtaTxt: {
    flex: 1,
    color: T.white,
    fontSize: 14,
    fontWeight: '700',
    textAlign: 'center',
  },
  replyOuter: {
    gap: 10,
  },
  replyWrap: {
    backgroundColor: T.white,
    borderWidth: 1.5,
    borderColor: T.n200,
    borderRadius: 12,
    padding: 12,
    minHeight: 88,
  },
  replyWrapFocused: {
    borderColor: T.g600,
  },
  replyInput: {
    fontSize: 14,
    color: T.n900,
    minHeight: 62,
    outlineWidth: 0,
  },
  replySendBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: T.g700,
    borderRadius: 12,
    paddingVertical: 13,
  },
  replySendTxt: {
    color: T.white,
    fontSize: 14,
    fontWeight: '700',
  },
  viewPropBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    backgroundColor: T.g100,
    borderWidth: 1.5,
    borderColor: T.g200,
    borderRadius: 13,
    paddingVertical: 14,
    paddingHorizontal: 15,
    marginTop: 4,
  },
  viewPropTxt: {
    flex: 1,
    fontSize: 14,
    fontWeight: '700',
    color: T.g800,
  },
  btnDisabled: {
    opacity: 0.55,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(17,24,39,0.48)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  modalCard: {
    width: '100%',
    maxWidth: 420,
    backgroundColor: T.white,
    borderRadius: 16,
    padding: 18,
    gap: 12,
  },
  modalTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: T.n900,
  },
  modalSub: {
    fontSize: 13,
    color: T.n600,
    lineHeight: 19,
  },
  modalInput: {
    backgroundColor: T.n50,
    borderWidth: 1.5,
    borderColor: T.n200,
    borderRadius: 10,
    padding: 11,
    fontSize: 14,
    color: T.n900,
    minHeight: 82,
    outlineWidth: 0,
  },
  modalBtnRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 4,
  },
  modalCancelBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: T.n100,
    borderRadius: 10,
    paddingVertical: 12,
  },
  modalCancelTxt: {
    fontSize: 14,
    fontWeight: '700',
    color: T.n700,
  },
  modalRejectBtn: {
    flex: 1.2,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: T.red,
    borderRadius: 10,
    paddingVertical: 12,
  },
  modalRejectTxt: {
    fontSize: 14,
    fontWeight: '700',
    color: T.white,
  },
});
