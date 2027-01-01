import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  Image,
  StyleSheet,
  StatusBar,
  Platform,
  KeyboardAvoidingView,
  Keyboard,
  Alert,
  ActivityIndicator,
  Modal,
  Pressable,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  ArrowLeft,
  MoreVertical,
  ChevronRight,
  MapPin,
  Send,
  Check,
  CheckCheck,
  CheckCircle2,
  Building2,
  ExternalLink,
  Flag,
  MessageSquare,
  Users,
  User,
  X,
  AlertCircle,
  RefreshCw,
} from 'lucide-react-native';
import { API_BASE_URL, getImageUrl, DEFAULT_PROPERTY_IMAGE } from '../../../utils/api';
import {
  normalizeActorRole,
  canConfirmDealClosure,
  buildCloseDealPayload,
  fetchEligibleAgentsForProperty,
} from '../utils/dealAttributionUtils';
import {
  canShowChatInquiryActions,
  submitInquiryDecision,
} from '../utils/inquiryDecisionUtils';
import { useNotifications } from '../../../context/NotificationsContext';

// ─── Formatting & Context Helpers ─────────────────────────────────────────────

const formatPropertyPrice = (price, listingType) => {
  if (price === null || price === undefined || price === '') return '';
  const raw = String(price).trim();
  if (!raw) return '';

  let formatted = raw;
  if (!raw.startsWith('₹') && !raw.startsWith('$')) {
    const numeric = Number(raw.replace(/,/g, ''));
    formatted = Number.isFinite(numeric)
      ? `₹${numeric.toLocaleString('en-IN')}`
      : raw;
  }

  if (listingType === 'rent' && !/\/mo/i.test(formatted)) {
    return `${formatted}/mo`;
  }
  return formatted;
};

const formatRoleLabel = (role) => {
  if (!role) return '';
  const normalized = String(role).toLowerCase();
  if (normalized === 'builder' || normalized === 'developer') return 'Builder';
  if (normalized === 'agent') return 'Real Estate Agent';
  if (normalized === 'buyer' || normalized === 'user') return 'Buyer';
  if (normalized === 'admin') return 'Admin';
  return String(role).charAt(0).toUpperCase() + String(role).slice(1);
};

const formatInquiryStatus = (status) => {
  if (!status) return null;
  const map = {
    pending: { label: 'Pending', bg: '#FEF3C7', color: '#B45309' },
    accepted: { label: 'Accepted', bg: '#DCFCE7', color: '#15803D' },
    deal_closed: { label: 'Deal Closed', bg: '#DBEAFE', color: '#1D4ED8' },
    rejected: { label: 'Rejected', bg: '#FEE2E2', color: '#B91C1C' },
  };
  return map[status] || null;
};

const getDateKey = (timestamp) => {
  if (!timestamp) return '';
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return '';
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

const getDateLabel = (timestamp) => {
  if (!timestamp) return '';
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return '';

  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const startOfMsgDay = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const diffDays = Math.round((startOfToday - startOfMsgDay) / (1000 * 60 * 60 * 24));

  if (diffDays === 0) return 'Today';
  if (diffDays === 1) return 'Yesterday';

  return date.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
};

const formatMessageTime = (timestamp) => {
  if (!timestamp) return '';
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
};

const isInitialEnquiryMessage = (msg, index, chatContext) => {
  if (index !== 0 || !chatContext?.inquiry_id) return false;
  const msgText = (msg?.message || '').trim();
  if (!msgText) return false;

  const initialMsg = (chatContext?.inquiry_initial_message || '').trim();
  if (initialMsg && msgText === initialMsg) return true;
  return /^I am interested in /i.test(msgText);
};

// ─── Sub-Components ───────────────────────────────────────────────────────────

const HeaderAvatar = ({ src, name, cacheBust }) => {
  const [imgError, setImgError] = useState(false);
  const resolvedUri = useMemo(() => {
    const cleaned = typeof src === 'string' ? src.trim() : src;
    return cleaned ? getImageUrl(cleaned, cacheBust ? { cacheBust } : undefined) : null;
  }, [src, cacheBust]);

  useEffect(() => {
    setImgError(false);
  }, [resolvedUri]);

  if (!resolvedUri || imgError) {
    const initial = name ? String(name).trim().charAt(0).toUpperCase() : 'U';
    return (
      <View style={styles.headerAvatarFallback}>
        <Text style={styles.headerAvatarInitial}>{initial || 'U'}</Text>
      </View>
    );
  }

  return (
    <Image
      key={resolvedUri}
      source={{ uri: resolvedUri }}
      style={styles.headerAvatar}
      onError={() => setImgError(true)}
    />
  );
};

const MessageBubble = ({ message, isUser, isEnquiry }) => {
  const timeText = formatMessageTime(message.timestamp);
  const isRead = Boolean(message.is_read);

  return (
    <View
      style={[
        styles.messageRow,
        isUser ? styles.userMessageRow : styles.otherMessageRow,
      ]}
    >
      <View
        style={[
          styles.messageBubble,
          isUser ? styles.userBubble : styles.otherBubble,
        ]}
      >
        {isEnquiry && (
          <View
            style={[
              styles.enquiryTag,
              isUser ? styles.enquiryTagUser : styles.enquiryTagOther,
            ]}
          >
            <Building2
              size={12}
              color={isUser ? '#DBEAFE' : '#1D4ED8'}
              strokeWidth={2.2}
            />
            <Text
              style={[
                styles.enquiryTagText,
                isUser ? styles.enquiryTagTextUser : styles.enquiryTagTextOther,
              ]}
            >
              Property Enquiry
            </Text>
          </View>
        )}

        <Text style={[styles.messageText, isUser ? styles.userText : styles.otherText]}>
          {message.message}
        </Text>

        <View style={styles.bubbleMetaRow}>
          {!!timeText && (
            <Text style={[styles.timestamp, isUser ? styles.userTimestamp : styles.otherTimestamp]}>
              {timeText}
            </Text>
          )}
          {isUser && (
            isRead ? (
              <CheckCheck size={14} color="#BFDBFE" strokeWidth={2.2} />
            ) : (
              <Check size={14} color="rgba(255,255,255,0.75)" strokeWidth={2.2} />
            )
          )}
        </View>
      </View>
    </View>
  );
};

// ─── Main Screen ──────────────────────────────────────────────────────────────

export default function ChatScreen({ navigation, onBack, route, user: propUser }) {
  const { chatId, inquiryId } = route.params || {};
  const insets = useSafeAreaInsets();
  const [user, setUser] = useState(propUser);

  useEffect(() => {
    if (propUser) setUser(propUser);
  }, [propUser]);

  useEffect(() => {
    const ensureUser = async () => {
      if (!user) {
        try {
          const savedUser = await AsyncStorage.getItem('user');
          if (savedUser) {
            const parsed = JSON.parse(savedUser);
            setUser(parsed);
          }
        } catch (e) {
          console.error('Failed to restore user:', e);
        }
      }
    };
    ensureUser();
  }, [user]);

  const [message, setMessage] = useState('');
  const [messages, setMessages] = useState([]);
  const [chatContext, setChatContext] = useState(null);
  const [loading, setLoading] = useState(true);
  const [isSending, setIsSending] = useState(false);
  const [keyboardVisible, setKeyboardVisible] = useState(false);
  const [menuVisible, setMenuVisible] = useState(false);
  const [propertyImgError, setPropertyImgError] = useState(false);
  const [avatarCacheBust, setAvatarCacheBust] = useState(() => Date.now());

  // Close-deal attribution modal state
  const [closeDealModalVisible, setCloseDealModalVisible] = useState(false);
  const [selectedAttributionRole, setSelectedAttributionRole] = useState(null);
  const [selectedAgentId, setSelectedAgentId] = useState(null);
  const [eligibleAgents, setEligibleAgents] = useState([]);
  const [loadingEligibleAgents, setLoadingEligibleAgents] = useState(false);
  const [eligibleAgentsLoaded, setEligibleAgentsLoaded] = useState(false);
  const [eligibleAgentsError, setEligibleAgentsError] = useState('');
  const [isClosingDeal, setIsClosingDeal] = useState(false);
  const [closeDealError, setCloseDealError] = useState('');
  const closingDealLockRef = useRef(false);

  // Phase 4: Agent inquiry Accept / Reject state (strictly separate from close-deal attribution)
  const { refreshUnreadCount } = useNotifications();
  const [inquiryDecisionActioning, setInquiryDecisionActioning] = useState(null); // 'accept' | 'reject'
  const [rejectInquiryModalVisible, setRejectInquiryModalVisible] = useState(false);
  const [rejectInquiryReason, setRejectInquiryReason] = useState('');
  const [rejectInquiryError, setRejectInquiryError] = useState('');
  const inquiryDecisionLockRef = useRef(false);

  useEffect(() => {
    setAvatarCacheBust(Date.now());
  }, [chatId]);

  const scrollViewRef = useRef(null);
  const inputRef = useRef(null);
  const prevMessageCountRef = useRef(0);
  const isNearBottomRef = useRef(true);
  const forceScrollNextRef = useRef(true);

  useEffect(() => {
    setPropertyImgError(false);
  }, [chatContext?.property_image]);

  useEffect(() => {
    const showSub = Keyboard.addListener('keyboardDidShow', () => {
      setKeyboardVisible(true);
      if (isNearBottomRef.current) {
        setTimeout(() => {
          scrollViewRef.current?.scrollToEnd({ animated: true });
        }, 120);
      }
    });
    const hideSub = Keyboard.addListener('keyboardDidHide', () => {
      setKeyboardVisible(false);
    });

    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  const fetchMessages = useCallback(async () => {
    if (!chatId) {
      console.warn('⚠️ fetchMessages called without chatId');
      setLoading(false);
      return;
    }
    try {
      const token = await AsyncStorage.getItem('authToken');
      if (!token) {
        setLoading(false);
        return;
      }

      const response = await fetch(`${API_BASE_URL}/chats/${chatId}`, {
        headers: { Authorization: `Bearer ${token}` },
      });

      const data = await response.json();
      if (data.success || Array.isArray(data)) {
        const msgs = Array.isArray(data) ? data : (data.messages || []);
        if (data.chatContext) setChatContext(data.chatContext);
        setMessages(msgs);
      }
    } catch (error) {
      console.error('Error fetching messages:', error);
    } finally {
      setLoading(false);
    }
  }, [chatId]);

  useEffect(() => {
    if (!chatId) {
      setLoading(false);
      return;
    }

    let isMounted = true;
    forceScrollNextRef.current = true;
    prevMessageCountRef.current = 0;

    const loadMessages = async () => {
      if (isMounted) await fetchMessages();
    };

    loadMessages();
    const interval = setInterval(loadMessages, 5000);

    return () => {
      isMounted = false;
      clearInterval(interval);
    };
  }, [chatId, fetchMessages]);

  useEffect(() => {
    const prevCount = prevMessageCountRef.current;
    const nextCount = messages.length;
    if (nextCount > prevCount && (forceScrollNextRef.current || isNearBottomRef.current)) {
      forceScrollNextRef.current = false;
      setTimeout(() => {
        scrollViewRef.current?.scrollToEnd({ animated: prevCount > 0 });
      }, 80);
    }
    prevMessageCountRef.current = nextCount;
  }, [messages]);

  const handleSend = async () => {
    const trimmed = message.trim();
    if (!trimmed || isSending || !chatId) return;

    setIsSending(true);
    try {
      const token = await AsyncStorage.getItem('authToken');
      const response = await fetch(`${API_BASE_URL}/chats/${chatId}`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ message: trimmed }),
      });

      if (response.ok) {
        setMessage('');
        forceScrollNextRef.current = true;
        await fetchMessages();
      } else {
        const errData = await response.json().catch(() => ({}));
        Alert.alert('Error', errData.message || 'Failed to send message');
      }
    } catch (error) {
      Alert.alert('Error', 'Failed to send message');
    } finally {
      setIsSending(false);
    }
  };

  const loadEligibleAgentsForModal = useCallback(async (propId) => {
    if (!propId) {
      setEligibleAgents([]);
      setEligibleAgentsLoaded(true);
      setEligibleAgentsError('');
      return;
    }
    setLoadingEligibleAgents(true);
    setEligibleAgentsError('');
    try {
      const token = await AsyncStorage.getItem('authToken');
      const list = await fetchEligibleAgentsForProperty({
        apiBaseUrl: API_BASE_URL,
        token,
        propertyId: propId,
      });
      setEligibleAgents(list);
      setEligibleAgentsLoaded(true);
    } catch (err) {
      setEligibleAgents([]);
      setEligibleAgentsLoaded(false);
      setEligibleAgentsError(err.message || 'Unable to load eligible agents');
    } finally {
      setLoadingEligibleAgents(false);
    }
  }, []);

  const handleCloseDeal = () => {
    if (isClosingDeal || closingDealLockRef.current) return;

    const effectiveInquiryId = inquiryId || chatContext?.inquiry_id;
    if (!effectiveInquiryId) {
      Alert.alert('Error', 'Inquiry information missing');
      return;
    }

    const currentActorId = user?.id || propUser?.id;
    const currentActorRole = normalizeActorRole(user?.role || propUser?.role);

    setCloseDealError('');

    if (currentActorRole === 'agent') {
      // Agent closing their own inquiry: locked to explicit self-attribution
      setSelectedAttributionRole('agent');
      setSelectedAgentId(currentActorId ? Number(currentActorId) : null);
      setCloseDealModalVisible(true);
      return;
    }

    if (currentActorRole === 'builder') {
      // Builder must explicitly select Builder or Agent (never silently defaulted)
      setSelectedAttributionRole(null);
      setSelectedAgentId(null);
      setEligibleAgents([]);
      setEligibleAgentsLoaded(false);
      setEligibleAgentsError('');
      setCloseDealModalVisible(true);
      if (chatContext?.property_id) {
        loadEligibleAgentsForModal(chatContext.property_id);
      } else {
        setEligibleAgentsLoaded(true);
      }
      return;
    }

    Alert.alert('Error', 'Only builders and agents can close deals');
  };

  const handleCancelCloseDeal = () => {
    if (isClosingDeal || closingDealLockRef.current) return;
    setCloseDealModalVisible(false);
    setCloseDealError('');
    setSelectedAttributionRole(null);
    setSelectedAgentId(null);
  };

  const handleSelectAttributionRole = (role) => {
    if (isClosingDeal) return;
    setCloseDealError('');
    setSelectedAttributionRole(role);
    if (role === 'builder') {
      setSelectedAgentId(null);
    } else if (role === 'agent' && !eligibleAgentsLoaded && !loadingEligibleAgents && chatContext?.property_id) {
      loadEligibleAgentsForModal(chatContext.property_id);
    }
  };

  const handleConfirmCloseDeal = async () => {
    if (isClosingDeal || closingDealLockRef.current) return;

    const effectiveInquiryId = inquiryId || chatContext?.inquiry_id;
    if (!effectiveInquiryId) {
      setCloseDealError('Inquiry information missing');
      return;
    }

    const currentActorId = user?.id || propUser?.id;
    const currentActorRole = normalizeActorRole(user?.role || propUser?.role);

    let payload;
    try {
      payload = buildCloseDealPayload({
        actorRole: currentActorRole,
        actorUserId: currentActorId,
        selectedAttributionRole,
        selectedAgentId,
      });
    } catch (validationErr) {
      setCloseDealError(validationErr.message || 'Please complete deal attribution');
      return;
    }

    closingDealLockRef.current = true;
    setIsClosingDeal(true);
    setCloseDealError('');

    try {
      const token = await AsyncStorage.getItem('authToken');
      if (!token) {
        setCloseDealError('Authentication required. Please log in again.');
        return;
      }

      const response = await fetch(`${API_BASE_URL}/inquiries/${effectiveInquiryId}/close-deal`, {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      });

      const data = await response.json().catch(() => ({}));

      if (response.ok && data.success) {
        setCloseDealModalVisible(false);
        setSelectedAttributionRole(null);
        setSelectedAgentId(null);
        setChatContext((prev) =>
          prev
            ? {
                ...prev,
                inquiry_status: 'deal_closed',
                property_status: data.status || prev.property_status,
              }
            : prev
        );
        await fetchMessages();
        Alert.alert('Success', data.message || 'Deal closed successfully!');
      } else {
        if (response.status === 409 && data?.code === 'DEAL_ALREADY_CLOSED') {
          await fetchMessages();
        }
        setCloseDealError(data.message || 'Failed to close deal');
      }
    } catch (error) {
      console.error('Close deal error:', error);
      setCloseDealError('Failed to connect to server. Please try again.');
    } finally {
      closingDealLockRef.current = false;
      setIsClosingDeal(false);
    }
  };

  const handleBack = () => {
    if (onBack) {
      onBack();
    } else if (navigation?.goBack) {
      navigation.goBack();
    } else if (navigation?.navigate) {
      navigation.navigate('messages');
    }
  };

  const handleScroll = (event) => {
    const { layoutMeasurement, contentOffset, contentSize } = event.nativeEvent;
    const distanceFromBottom = contentSize.height - (contentOffset.y + layoutMeasurement.height);
    isNearBottomRef.current = distanceFromBottom < 120;
  };

  const propertyLocation = useMemo(() => {
    return [
      chatContext?.property_address,
      chatContext?.property_city,
      chatContext?.property_state,
    ]
      .filter(Boolean)
      .join(', ');
  }, [chatContext]);

  const formattedPrice = useMemo(() => {
    return formatPropertyPrice(chatContext?.property_price, chatContext?.property_listing_type);
  }, [chatContext?.property_price, chatContext?.property_listing_type]);

  const resolvedPropertyThumb = useMemo(() => {
    if (propertyImgError) return DEFAULT_PROPERTY_IMAGE;
    return getImageUrl(chatContext?.property_image) || DEFAULT_PROPERTY_IMAGE;
  }, [chatContext?.property_image, propertyImgError]);

  const handleOpenPropertyDetail = () => {
    setMenuVisible(false);
    const propertyId = chatContext?.property_id;
    if (!propertyId || !navigation?.navigate) return;

    const propertyPayload = {
      id: propertyId,
      property_id: propertyId,
      title: chatContext.property_title || 'Property',
      price:
        chatContext.property_price !== null && chatContext.property_price !== undefined
          ? Number(chatContext.property_price) || chatContext.property_price
          : undefined,
      address: chatContext.property_address || '',
      city: chatContext.property_city || '',
      state: chatContext.property_state || '',
      pincode: chatContext.property_pincode || '',
      listing_type: chatContext.property_listing_type || 'sale',
      bedrooms: chatContext.property_bedrooms ?? undefined,
      bathrooms: chatContext.property_bathrooms ?? undefined,
      area_sqft: chatContext.property_area_sqft ?? undefined,
      description: chatContext.property_description || '',
      status: chatContext.property_status || 'active',
      image: chatContext.property_image || null,
      images: chatContext.property_image ? [chatContext.property_image] : [],
    };

    navigation.navigate('PropertyDetailScreen', { property: propertyPayload });
  };

  const handleReportProperty = () => {
    setMenuVisible(false);
    const propertyId = chatContext?.property_id;
    if (!propertyId || !navigation?.navigate) return;

    navigation.navigate('ReportPropertyScreen', {
      propertyId,
      propertyName: chatContext.property_title || 'Property',
      propertyAddress: propertyLocation,
      propertyPrice: formattedPrice,
      propertyImage: resolvedPropertyThumb,
    });
  };

  // Determine other participant display info
  const myId = user?.id || propUser?.id;
  const normalizedActorRole = normalizeActorRole(user?.role || propUser?.role);
  const isBuilderActor = normalizedActorRole === 'builder';
  const isAgentActor = normalizedActorRole === 'agent';
  const isResponsibleParty = isBuilderActor || isAgentActor;
  const dealOutcomeLabel =
    chatContext?.property_listing_type === 'rent' ? 'Mark as Rented' : 'Mark as Sold';
  const canConfirmCloseDeal = canConfirmDealClosure({
    actorRole: normalizedActorRole,
    actorUserId: myId,
    selectedAttributionRole,
    selectedAgentId,
    eligibleAgents,
    isSubmitting: isClosingDeal,
  });

  const fallbackParticipant = useMemo(() => {
    const found = messages.find((m) => myId && String(m.sender_id) !== String(myId));
    return found ? { name: found.sender_name, role: found.sender_role } : null;
  }, [messages, myId]);

  const otherPartyName =
    chatContext?.other_user_name ||
    fallbackParticipant?.name ||
    'Conversation';

  const otherPartyRole = formatRoleLabel(
    chatContext?.other_user_role || fallbackParticipant?.role
  );

  const otherPartyOrg =
    chatContext?.other_user_company ||
    chatContext?.other_user_agency ||
    chatContext?.other_user_title ||
    '';

  const otherPartySubtitle = [otherPartyRole, otherPartyOrg]
    .filter(Boolean)
    .join(' · ');

  const showCloseDeal = isResponsibleParty && chatContext?.inquiry_status === 'accepted';
  const showInquiryDecisionBar = canShowChatInquiryActions({
    actorRole: normalizedActorRole,
    actorUserId: myId,
    chatContext,
    routeInquiryId: inquiryId,
  });
  const inquiryBadge = formatInquiryStatus(chatContext?.inquiry_status);

  const handleAcceptChatInquiry = useCallback(async () => {
    if (!showInquiryDecisionBar || inquiryDecisionLockRef.current || inquiryDecisionActioning) {
      return;
    }
    const effectiveInquiryId = chatContext?.inquiry_id || inquiryId;
    if (!effectiveInquiryId) {
      Alert.alert('Error', 'Inquiry information missing');
      return;
    }

    inquiryDecisionLockRef.current = true;
    setInquiryDecisionActioning('accept');
    try {
      const token = await AsyncStorage.getItem('authToken');
      const res = await submitInquiryDecision({
        apiBaseUrl: API_BASE_URL,
        token,
        inquiryId: effectiveInquiryId,
        action: 'accept',
      });
      if (res.ok) {
        setChatContext((prev) =>
          prev ? { ...prev, inquiry_status: 'accepted' } : prev
        );
        await fetchMessages();
        refreshUnreadCount();
        Alert.alert(
          'Inquiry Accepted',
          'The buyer inquiry has been accepted.'
        );
      } else if (res.alreadyDecided) {
        await fetchMessages();
        refreshUnreadCount();
        Alert.alert(
          'Already Decided',
          'This inquiry has already been responded to. Status refreshed.'
        );
      } else {
        Alert.alert('Error', res.message || 'Failed to accept inquiry');
      }
    } catch (err) {
      console.error('handleAcceptChatInquiry error:', err);
      Alert.alert('Error', 'Unable to connect to server. Please try again.');
    } finally {
      inquiryDecisionLockRef.current = false;
      setInquiryDecisionActioning(null);
    }
  }, [
    showInquiryDecisionBar,
    inquiryDecisionActioning,
    chatContext?.inquiry_id,
    inquiryId,
    fetchMessages,
    refreshUnreadCount,
  ]);

  const handleOpenRejectInquiryModal = useCallback(() => {
    if (!showInquiryDecisionBar || inquiryDecisionLockRef.current || inquiryDecisionActioning) {
      return;
    }
    setRejectInquiryReason('');
    setRejectInquiryError('');
    setRejectInquiryModalVisible(true);
  }, [showInquiryDecisionBar, inquiryDecisionActioning]);

  const handleCancelRejectInquiryModal = useCallback(() => {
    if (inquiryDecisionActioning || inquiryDecisionLockRef.current) return;
    setRejectInquiryModalVisible(false);
    setRejectInquiryReason('');
    setRejectInquiryError('');
  }, [inquiryDecisionActioning]);

  const handleConfirmRejectChatInquiry = useCallback(async () => {
    if (!showInquiryDecisionBar || inquiryDecisionLockRef.current || inquiryDecisionActioning) {
      return;
    }
    const effectiveInquiryId = chatContext?.inquiry_id || inquiryId;
    if (!effectiveInquiryId) {
      setRejectInquiryError('Inquiry information missing');
      return;
    }

    inquiryDecisionLockRef.current = true;
    setInquiryDecisionActioning('reject');
    setRejectInquiryError('');
    try {
      const token = await AsyncStorage.getItem('authToken');
      const res = await submitInquiryDecision({
        apiBaseUrl: API_BASE_URL,
        token,
        inquiryId: effectiveInquiryId,
        action: 'reject',
        rejectionReason: rejectInquiryReason,
      });
      if (res.ok) {
        setRejectInquiryModalVisible(false);
        setRejectInquiryReason('');
        setChatContext((prev) =>
          prev
            ? {
                ...prev,
                inquiry_status: 'rejected',
                inquiry_rejection_reason: res.rejectionReason,
              }
            : prev
        );
        await fetchMessages();
        refreshUnreadCount();
        Alert.alert('Inquiry Rejected', 'The buyer inquiry has been rejected.');
      } else if (res.alreadyDecided) {
        setRejectInquiryModalVisible(false);
        await fetchMessages();
        refreshUnreadCount();
        Alert.alert(
          'Already Decided',
          'This inquiry has already been responded to. Status refreshed.'
        );
      } else {
        setRejectInquiryError(res.message || 'Failed to reject inquiry');
      }
    } catch (err) {
      console.error('handleConfirmRejectChatInquiry error:', err);
      setRejectInquiryError('Unable to connect to server. Please try again.');
    } finally {
      inquiryDecisionLockRef.current = false;
      setInquiryDecisionActioning(null);
    }
  }, [
    showInquiryDecisionBar,
    inquiryDecisionActioning,
    chatContext?.inquiry_id,
    inquiryId,
    rejectInquiryReason,
    fetchMessages,
    refreshUnreadCount,
  ]);
  const hasPropertyCard = Boolean(chatContext?.property_id || chatContext?.property_title);
  const canSend = Boolean(message.trim()) && !isSending;

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      style={styles.container}
      keyboardVerticalOffset={0}
    >
      <StatusBar barStyle="light-content" backgroundColor="#2563EB" />

      {/* Top Chat Header */}
      <View
        style={[
          styles.header,
          {
            paddingTop: Math.max(
              insets.top,
              Platform.OS === 'android' ? StatusBar.currentHeight || 0 : 12
            ),
          },
        ]}
      >
        <View style={styles.headerRow}>
          <TouchableOpacity
            onPress={handleBack}
            style={styles.headerIconBtn}
            activeOpacity={0.7}
            accessibilityLabel="Go back"
          >
            <ArrowLeft size={22} color="#FFFFFF" strokeWidth={2.2} />
          </TouchableOpacity>

          <View style={styles.headerProfile}>
            <HeaderAvatar
              src={chatContext?.other_user_image}
              name={otherPartyName}
              cacheBust={avatarCacheBust}
            />
            <View style={styles.headerTextWrap}>
              <Text style={styles.headerName} numberOfLines={1}>
                {otherPartyName}
              </Text>
              {!!otherPartySubtitle && (
                <Text style={styles.headerSubtitle} numberOfLines={1}>
                  {otherPartySubtitle}
                </Text>
              )}
            </View>
          </View>

          <View style={styles.headerActions}>
            {chatContext?.inquiry_status === 'deal_closed' ? (
              <View style={styles.dealClosedBadge}>
                <CheckCircle2 size={13} color="#1E3A8A" strokeWidth={2.4} />
                <Text style={styles.dealClosedText}>Deal Closed</Text>
              </View>
            ) : (
              showCloseDeal && (
                <TouchableOpacity
                  style={[styles.closeDealButton, isClosingDeal && styles.closeDealButtonDisabled]}
                  onPress={handleCloseDeal}
                  disabled={isClosingDeal}
                  activeOpacity={0.85}
                >
                  <Text style={styles.closeDealText}>Close Deal</Text>
                </TouchableOpacity>
              )
            )}

            {chatContext?.property_id && (
              <TouchableOpacity
                onPress={() => setMenuVisible(true)}
                style={styles.headerIconBtn}
                activeOpacity={0.7}
                accessibilityLabel="Conversation options"
              >
                <MoreVertical size={20} color="#FFFFFF" strokeWidth={2.2} />
              </TouchableOpacity>
            )}
          </View>
        </View>
      </View>

      {/* Clickable Property Summary Card */}
      {hasPropertyCard && (
        <View style={styles.propertyBanner}>
          <TouchableOpacity
            style={styles.propertyCard}
            onPress={handleOpenPropertyDetail}
            disabled={!chatContext?.property_id}
            activeOpacity={0.75}
          >
            <Image
              source={{ uri: resolvedPropertyThumb }}
              style={styles.propertyThumb}
              onError={() => setPropertyImgError(true)}
            />

            <View style={styles.propertyInfo}>
              <View style={styles.propertyTagRow}>
                {chatContext?.inquiry_id ? (
                  <View style={styles.enquiryPill}>
                    <Text style={styles.enquiryPillText}>Property Enquiry</Text>
                  </View>
                ) : null}
                {inquiryBadge ? (
                  <View style={[styles.statusPill, { backgroundColor: inquiryBadge.bg }]}>
                    <Text style={[styles.statusPillText, { color: inquiryBadge.color }]}>
                      {inquiryBadge.label}
                    </Text>
                  </View>
                ) : null}
              </View>

              <Text style={styles.propertyTitle} numberOfLines={1}>
                {chatContext?.property_title || 'Property'}
              </Text>

              <View style={styles.propertyMetaRow}>
                {!!formattedPrice && (
                  <Text style={styles.propertyPrice}>{formattedPrice}</Text>
                )}
                {!!propertyLocation && (
                  <View style={styles.propertyLocationWrap}>
                    <MapPin size={12} color="#64748B" strokeWidth={2} />
                    <Text style={styles.propertyLocationText} numberOfLines={1}>
                      {propertyLocation}
                    </Text>
                  </View>
                )}
              </View>
            </View>

            {chatContext?.property_id && (
              <View style={styles.propertyChevronWrap}>
                <ChevronRight size={18} color="#64748B" strokeWidth={2.2} />
              </View>
            )}
          </TouchableOpacity>
        </View>
      )}

      {/* Pending Buyer Inquiry Action Bar (Agent-owned pending inquiries only) */}
      {showInquiryDecisionBar && (
        <View style={styles.inquiryActionBar}>
          <View style={styles.inquiryActionTop}>
            <AlertCircle size={15} color="#B45309" strokeWidth={2.3} />
            <Text style={styles.inquiryActionPrompt}>
              Buyer inquiry is pending your decision
            </Text>
          </View>
          <View style={styles.inquiryActionBtns}>
            <TouchableOpacity
              style={[
                styles.inquiryRejectBtn,
                !!inquiryDecisionActioning && styles.attrBtnDisabled,
              ]}
              onPress={handleOpenRejectInquiryModal}
              disabled={!!inquiryDecisionActioning}
              activeOpacity={0.82}
            >
              {inquiryDecisionActioning === 'reject' ? (
                <ActivityIndicator size="small" color="#DC2626" />
              ) : (
                <>
                  <X size={15} color="#DC2626" strokeWidth={2.4} />
                  <Text style={styles.inquiryRejectBtnText}>Reject</Text>
                </>
              )}
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.inquiryAcceptBtn,
                !!inquiryDecisionActioning && styles.attrBtnDisabled,
              ]}
              onPress={handleAcceptChatInquiry}
              disabled={!!inquiryDecisionActioning}
              activeOpacity={0.82}
            >
              {inquiryDecisionActioning === 'accept' ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <>
                  <Check size={15} color="#FFFFFF" strokeWidth={2.6} />
                  <Text style={styles.inquiryAcceptBtnText}>Accept</Text>
                </>
              )}
            </TouchableOpacity>
          </View>
        </View>
      )}

      {/* Rejected reason note when inquiry was rejected */}
      {Boolean(
        chatContext?.inquiry_id &&
          chatContext?.inquiry_status === 'rejected' &&
          chatContext?.inquiry_rejection_reason
      ) && (
        <View style={styles.inquiryRejectedNote}>
          <AlertCircle size={14} color="#B91C1C" strokeWidth={2.2} />
          <Text style={styles.inquiryRejectedNoteText} numberOfLines={2}>
            {`Inquiry rejected: ${chatContext.inquiry_rejection_reason}`}
          </Text>
        </View>
      )}

      {/* Messages Area */}
      <ScrollView
        ref={scrollViewRef}
        style={styles.messagesArea}
        contentContainerStyle={[
          styles.messagesContent,
          messages.length === 0 && styles.messagesContentEmpty,
        ]}
        onScroll={handleScroll}
        scrollEventThrottle={100}
        onContentSizeChange={() => {
          if (forceScrollNextRef.current || isNearBottomRef.current) {
            scrollViewRef.current?.scrollToEnd({ animated: false });
          }
        }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {loading && messages.length === 0 ? (
          <View style={styles.centeredState}>
            <ActivityIndicator size="small" color="#2563EB" />
            <Text style={styles.stateText}>Loading conversation...</Text>
          </View>
        ) : messages.length === 0 ? (
          <View style={styles.centeredState}>
            <View style={styles.emptyIconCircle}>
              <MessageSquare size={26} color="#2563EB" strokeWidth={1.8} />
            </View>
            <Text style={styles.emptyTitle}>Start the conversation</Text>
            <Text style={styles.stateText}>
              Send a message to discuss this property directly.
            </Text>
          </View>
        ) : (
          messages.map((msg, index) => {
            const isUser = Boolean(myId) && String(msg.sender_id) === String(myId);
            const currentKey = getDateKey(msg.timestamp);
            const prevKey = index > 0 ? getDateKey(messages[index - 1].timestamp) : '';
            const showDateSeparator = Boolean(currentKey) && currentKey !== prevKey;
            const dateLabel = showDateSeparator ? getDateLabel(msg.timestamp) : '';

            return (
              <React.Fragment key={msg.id || `msg-${index}`}>
                {!!dateLabel && (
                  <View style={styles.dateSeparatorWrap}>
                    <View style={styles.dateSeparatorPill}>
                      <Text style={styles.dateSeparatorText}>{dateLabel}</Text>
                    </View>
                  </View>
                )}
                <MessageBubble
                  message={msg}
                  isUser={isUser}
                  isEnquiry={isInitialEnquiryMessage(msg, index, chatContext)}
                />
              </React.Fragment>
            );
          })
        )}
      </ScrollView>

      {/* Message Composer */}
      <View
        style={[
          styles.composerBar,
          { paddingBottom: keyboardVisible ? 10 : Math.max(insets.bottom, 10) },
        ]}
      >
        <View style={styles.composerRow}>
          <View style={styles.inputContainer}>
            <TextInput
              ref={inputRef}
              style={styles.input}
              placeholder="Write a message..."
              placeholderTextColor="#94A3B8"
              value={message}
              onChangeText={setMessage}
              multiline
              maxLength={2000}
              textAlignVertical="center"
            />
          </View>

          <TouchableOpacity
            onPress={handleSend}
            disabled={!canSend}
            activeOpacity={0.8}
            style={[
              styles.sendButton,
              canSend ? styles.sendButtonActive : styles.sendButtonDisabled,
            ]}
            accessibilityLabel="Send message"
          >
            {isSending ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <Send size={18} color="#FFFFFF" strokeWidth={2.2} />
            )}
          </TouchableOpacity>
        </View>
      </View>

      {/* Action Menu Modal */}
      <Modal
        visible={menuVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setMenuVisible(false)}
      >
        <Pressable style={styles.menuBackdrop} onPress={() => setMenuVisible(false)}>
          <View
            style={[
              styles.menuCard,
              {
                top:
                  Math.max(
                    insets.top,
                    Platform.OS === 'android' ? StatusBar.currentHeight || 0 : 12
                  ) + 52,
              },
            ]}
          >
            {chatContext?.property_id && (
              <TouchableOpacity
                style={styles.menuItem}
                onPress={handleOpenPropertyDetail}
                activeOpacity={0.7}
              >
                <ExternalLink size={17} color="#1E293B" strokeWidth={2} />
                <Text style={styles.menuItemText}>View Property Details</Text>
              </TouchableOpacity>
            )}

            {chatContext?.property_id && (
              <TouchableOpacity
                style={[styles.menuItem, styles.menuItemBorder]}
                onPress={handleReportProperty}
                activeOpacity={0.7}
              >
                <Flag size={17} color="#DC2626" strokeWidth={2} />
                <Text style={[styles.menuItemText, styles.menuItemDangerText]}>
                  Report Property
                </Text>
              </TouchableOpacity>
            )}
          </View>
        </Pressable>
      </Modal>

      {/* Close Deal & Explicit Attribution Modal */}
      <Modal
        visible={closeDealModalVisible}
        transparent
        animationType="slide"
        onRequestClose={handleCancelCloseDeal}
      >
        <View style={styles.attrBackdrop}>
          <View
            style={[
              styles.attrSheet,
              { paddingBottom: Math.max(insets.bottom, 18) },
            ]}
          >
            {/* Modal Header */}
            <View style={styles.attrHeader}>
              <View style={{ flex: 1, marginRight: 10 }}>
                <Text style={styles.attrTitle}>Close Deal</Text>
                <Text style={styles.attrSubtitle} numberOfLines={1}>
                  {chatContext?.property_title || 'Property'} · {dealOutcomeLabel}
                </Text>
              </View>
              <TouchableOpacity
                style={styles.attrCloseIconBtn}
                onPress={handleCancelCloseDeal}
                disabled={isClosingDeal}
                accessibilityLabel="Cancel deal closure"
              >
                <X size={18} color="#475569" strokeWidth={2.3} />
              </TouchableOpacity>
            </View>

            <ScrollView
              style={styles.attrBodyScroll}
              contentContainerStyle={styles.attrBodyContent}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              {isBuilderActor ? (
                <>
                  <Text style={styles.attrSectionLabel}>
                    Who closed this deal? <Text style={styles.attrRequiredStar}>*</Text>
                  </Text>
                  <Text style={styles.attrHelperText}>
                    Choose explicit attribution before closing. Deals are never automatically credited.
                  </Text>

                  {/* Role Choice Cards */}
                  <View style={styles.attrRoleList}>
                    <TouchableOpacity
                      style={[
                        styles.attrRoleCard,
                        selectedAttributionRole === 'builder' && styles.attrRoleCardActive,
                      ]}
                      onPress={() => handleSelectAttributionRole('builder')}
                      disabled={isClosingDeal}
                      activeOpacity={0.8}
                    >
                      <View
                        style={[
                          styles.attrRoleIconWrap,
                          selectedAttributionRole === 'builder' && styles.attrRoleIconWrapActive,
                        ]}
                      >
                        <Building2
                          size={19}
                          color={selectedAttributionRole === 'builder' ? '#1D4ED8' : '#475569'}
                          strokeWidth={2.2}
                        />
                      </View>
                      <View style={styles.attrRoleTextWrap}>
                        <Text
                          style={[
                            styles.attrRoleTitle,
                            selectedAttributionRole === 'builder' && styles.attrRoleTitleActive,
                          ]}
                        >
                          Builder
                        </Text>
                        <Text style={styles.attrRoleDesc}>
                          Closed directly by you. No agent deal count is incremented.
                        </Text>
                      </View>
                      <View
                        style={[
                          styles.attrRadioOuter,
                          selectedAttributionRole === 'builder' && styles.attrRadioOuterActive,
                        ]}
                      >
                        {selectedAttributionRole === 'builder' && (
                          <View style={styles.attrRadioInner} />
                        )}
                      </View>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={[
                        styles.attrRoleCard,
                        selectedAttributionRole === 'agent' && styles.attrRoleCardActive,
                      ]}
                      onPress={() => handleSelectAttributionRole('agent')}
                      disabled={isClosingDeal}
                      activeOpacity={0.8}
                    >
                      <View
                        style={[
                          styles.attrRoleIconWrap,
                          selectedAttributionRole === 'agent' && styles.attrRoleIconWrapActive,
                        ]}
                      >
                        <Users
                          size={19}
                          color={selectedAttributionRole === 'agent' ? '#1D4ED8' : '#475569'}
                          strokeWidth={2.2}
                        />
                      </View>
                      <View style={styles.attrRoleTextWrap}>
                        <Text
                          style={[
                            styles.attrRoleTitle,
                            selectedAttributionRole === 'agent' && styles.attrRoleTitleActive,
                          ]}
                        >
                          Agent
                        </Text>
                        <Text style={styles.attrRoleDesc}>
                          Credit an eligible agent assigned to this property.
                        </Text>
                      </View>
                      <View
                        style={[
                          styles.attrRadioOuter,
                          selectedAttributionRole === 'agent' && styles.attrRadioOuterActive,
                        ]}
                      >
                        {selectedAttributionRole === 'agent' && (
                          <View style={styles.attrRadioInner} />
                        )}
                      </View>
                    </TouchableOpacity>
                  </View>

                  {/* Eligible Agent Picker */}
                  {selectedAttributionRole === 'agent' && (
                    <View style={styles.attrAgentSection}>
                      <Text style={styles.attrSectionLabel}>
                        Select Eligible Agent <Text style={styles.attrRequiredStar}>*</Text>
                      </Text>

                      {loadingEligibleAgents ? (
                        <View style={styles.attrStateBox}>
                          <ActivityIndicator size="small" color="#2563EB" />
                          <Text style={styles.attrStateText}>
                            Loading eligible agents for this property...
                          </Text>
                        </View>
                      ) : eligibleAgentsError ? (
                        <View style={styles.attrStateBox}>
                          <AlertCircle size={20} color="#DC2626" strokeWidth={2} />
                          <Text style={styles.attrErrorBoxText}>{eligibleAgentsError}</Text>
                          <TouchableOpacity
                            style={styles.attrRetryBtn}
                            onPress={() => loadEligibleAgentsForModal(chatContext?.property_id)}
                            disabled={isClosingDeal}
                          >
                            <RefreshCw size={13} color="#1D4ED8" strokeWidth={2.3} />
                            <Text style={styles.attrRetryBtnText}>Retry</Text>
                          </TouchableOpacity>
                        </View>
                      ) : eligibleAgents.length === 0 ? (
                        <View style={styles.attrStateBox}>
                          <Users size={22} color="#94A3B8" strokeWidth={1.8} />
                          <Text style={styles.attrEmptyTitle}>
                            No eligible agents for this property
                          </Text>
                          <Text style={styles.attrStateText}>
                            Only agents with a valid assignment on this property can be credited. Select Builder to close directly, or assign an agent first.
                          </Text>
                        </View>
                      ) : (
                        <View style={styles.attrAgentList}>
                          {eligibleAgents.map((ag) => {
                            const isSelected = Number(selectedAgentId) === Number(ag.id);
                            const avatarUri = ag.profileImage ? getImageUrl(ag.profileImage) : null;
                            const initial = String(ag.name || 'A').trim().charAt(0).toUpperCase() || 'A';
                            const subLine = [ag.professionalTitle, ag.agencyName]
                              .filter(Boolean)
                              .join(' · ');

                            return (
                              <TouchableOpacity
                                key={String(ag.id)}
                                style={[
                                  styles.attrAgentRow,
                                  isSelected && styles.attrAgentRowSelected,
                                ]}
                                onPress={() => {
                                  if (!isClosingDeal) {
                                    setSelectedAgentId(Number(ag.id));
                                    setCloseDealError('');
                                  }
                                }}
                                disabled={isClosingDeal}
                                activeOpacity={0.8}
                              >
                                {avatarUri ? (
                                  <Image source={{ uri: avatarUri }} style={styles.attrAgentAvatar} />
                                ) : (
                                  <View style={styles.attrAgentAvatarFallback}>
                                    <Text style={styles.attrAgentAvatarInitial}>{initial}</Text>
                                  </View>
                                )}

                                <View style={styles.attrAgentInfo}>
                                  <Text style={styles.attrAgentName} numberOfLines={1}>
                                    {ag.name}
                                  </Text>
                                  {!!subLine && (
                                    <Text style={styles.attrAgentSub} numberOfLines={1}>
                                      {subLine}
                                    </Text>
                                  )}
                                  <View style={styles.attrBadgeRow}>
                                    <View
                                      style={[
                                        styles.attrAssignBadge,
                                        ag.isCurrentlyAssigned
                                          ? styles.attrAssignBadgeActive
                                          : styles.attrAssignBadgeHist,
                                      ]}
                                    >
                                      <Text
                                        style={[
                                          styles.attrAssignBadgeText,
                                          ag.isCurrentlyAssigned
                                            ? styles.attrAssignBadgeTextActive
                                            : styles.attrAssignBadgeTextHist,
                                        ]}
                                      >
                                        {ag.isCurrentlyAssigned
                                          ? 'Currently Assigned'
                                          : 'Historical Assignment'}
                                      </Text>
                                    </View>
                                    {ag.assignmentOrigin === 'agent_submission_approved' && (
                                      <View style={styles.attrOriginBadge}>
                                        <Text style={styles.attrOriginBadgeText}>
                                          Agent Submitted
                                        </Text>
                                      </View>
                                    )}
                                  </View>
                                </View>

                                <View
                                  style={[
                                    styles.attrRadioOuter,
                                    isSelected && styles.attrRadioOuterActive,
                                  ]}
                                >
                                  {isSelected && <View style={styles.attrRadioInner} />}
                                </View>
                              </TouchableOpacity>
                            );
                          })}
                        </View>
                      )}
                    </View>
                  )}
                </>
              ) : (
                /* Agent Self-Attribution Confirmation */
                <View style={styles.attrAgentSelfCard}>
                  <View style={styles.attrRoleIconWrapActive}>
                    <User size={20} color="#1D4ED8" strokeWidth={2.2} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.attrRoleTitle}>
                      Confirm Deal Closure ({user?.name || 'Your Account'})
                    </Text>
                    <Text style={styles.attrRoleDesc}>
                      This inquiry deal will be closed, the property will be updated ({dealOutcomeLabel.toLowerCase()}), and the deal will be explicitly attributed to your agent account.
                    </Text>
                  </View>
                </View>
              )}

              {!!closeDealError && (
                <View style={styles.attrErrorBanner}>
                  <AlertCircle size={16} color="#B91C1C" strokeWidth={2.2} />
                  <Text style={styles.attrErrorBannerText}>{closeDealError}</Text>
                </View>
              )}
            </ScrollView>

            {/* Footer Actions */}
            <View style={styles.attrFooter}>
              <TouchableOpacity
                style={[styles.attrCancelBtn, isClosingDeal && styles.attrBtnDisabled]}
                onPress={handleCancelCloseDeal}
                disabled={isClosingDeal}
                activeOpacity={0.75}
              >
                <Text style={styles.attrCancelBtnText}>Cancel</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  styles.attrConfirmBtn,
                  !canConfirmCloseDeal && styles.attrConfirmBtnDisabled,
                ]}
                onPress={handleConfirmCloseDeal}
                disabled={!canConfirmCloseDeal}
                activeOpacity={0.85}
              >
                {isClosingDeal ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <>
                    <Check size={16} color="#FFFFFF" strokeWidth={2.6} />
                    <Text style={styles.attrConfirmBtnText}>Confirm & Close Deal</Text>
                  </>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Reject Inquiry Confirmation Modal (Agent-owned pending inquiry chats) */}
      <Modal
        visible={rejectInquiryModalVisible}
        transparent
        animationType="fade"
        onRequestClose={handleCancelRejectInquiryModal}
      >
        <View style={styles.inqModalBackdrop}>
          <View style={styles.inqModalCard}>
            <Text style={styles.inqModalTitle}>Reject Inquiry</Text>
            <Text style={styles.inqModalSub}>
              Are you sure you want to reject this buyer inquiry? You can optionally provide a reason.
            </Text>
            <TextInput
              style={styles.inqModalInput}
              placeholder="Reason for rejection (optional)"
              placeholderTextColor="#94A3B8"
              value={rejectInquiryReason}
              onChangeText={(txt) => {
                setRejectInquiryReason(txt);
                if (rejectInquiryError) setRejectInquiryError('');
              }}
              multiline
              numberOfLines={3}
              textAlignVertical="top"
              maxLength={400}
              editable={!inquiryDecisionActioning}
              underlineColorAndroid="transparent"
            />
            {!!rejectInquiryError && (
              <Text style={styles.inqModalError}>{rejectInquiryError}</Text>
            )}
            <View style={styles.inqModalBtns}>
              <TouchableOpacity
                style={[
                  styles.inqModalCancelBtn,
                  !!inquiryDecisionActioning && styles.attrBtnDisabled,
                ]}
                onPress={handleCancelRejectInquiryModal}
                disabled={!!inquiryDecisionActioning}
                activeOpacity={0.8}
              >
                <Text style={styles.inqModalCancelTxt}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[
                  styles.inqModalConfirmBtn,
                  !!inquiryDecisionActioning && styles.attrBtnDisabled,
                ]}
                onPress={handleConfirmRejectChatInquiry}
                disabled={!!inquiryDecisionActioning}
                activeOpacity={0.85}
              >
                {inquiryDecisionActioning === 'reject' ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={styles.inqModalConfirmTxt}>Confirm Reject</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </KeyboardAvoidingView>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },

  // Header
  header: {
    backgroundColor: '#2563EB',
    paddingBottom: 12,
    paddingHorizontal: 12,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 44,
  },
  headerIconBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerProfile: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 6,
  },
  headerAvatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.4)',
    backgroundColor: '#1D4ED8',
  },
  headerAvatarFallback: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.2)',
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.35)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerAvatarInitial: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
  },
  headerTextWrap: {
    flex: 1,
    marginLeft: 10,
  },
  headerName: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  headerSubtitle: {
    color: 'rgba(255,255,255,0.85)',
    fontSize: 12,
    fontWeight: '500',
    marginTop: 1,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  closeDealButton: {
    backgroundColor: '#10B981',
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 16,
  },
  closeDealButtonDisabled: {
    opacity: 0.65,
  },
  closeDealText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 12,
  },
  dealClosedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FDE047',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 16,
  },
  dealClosedText: {
    color: '#1E3A8A',
    fontWeight: '700',
    fontSize: 11.5,
  },

  // Clickable Property Information Card
  propertyBanner: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  propertyCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 8,
    ...Platform.select({
      ios: {
        shadowColor: '#0F172A',
        shadowOffset: { width: 0, height: 1 },
        shadowOpacity: 0.05,
        shadowRadius: 3,
      },
      android: {
        elevation: 1,
      },
    }),
  },
  propertyThumb: {
    width: 54,
    height: 54,
    borderRadius: 9,
    backgroundColor: '#E2E8F0',
  },
  propertyInfo: {
    flex: 1,
    marginLeft: 10,
    marginRight: 6,
  },
  propertyTagRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 3,
  },
  enquiryPill: {
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  enquiryPillText: {
    fontSize: 10.5,
    fontWeight: '600',
    color: '#1D4ED8',
  },
  statusPill: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  statusPillText: {
    fontSize: 10.5,
    fontWeight: '600',
  },
  propertyTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0F172A',
    marginBottom: 2,
  },
  propertyMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  propertyPrice: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#2563EB',
  },
  propertyLocationWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  propertyLocationText: {
    flex: 1,
    fontSize: 12,
    color: '#64748B',
  },
  propertyChevronWrap: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
  },

  // Messages Area
  messagesArea: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
  messagesContent: {
    paddingHorizontal: 14,
    paddingTop: 14,
    paddingBottom: 16,
  },
  messagesContentEmpty: {
    flexGrow: 1,
    justifyContent: 'center',
  },
  centeredState: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
    paddingVertical: 40,
    gap: 8,
  },
  emptyIconCircle: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: '#EFF6FF',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0F172A',
  },
  stateText: {
    fontSize: 13.5,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 19,
  },
  dateSeparatorWrap: {
    alignItems: 'center',
    marginVertical: 10,
  },
  dateSeparatorPill: {
    backgroundColor: '#E2E8F0',
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 12,
  },
  dateSeparatorText: {
    fontSize: 11.5,
    fontWeight: '600',
    color: '#475569',
  },
  messageRow: {
    marginBottom: 8,
    flexDirection: 'row',
  },
  userMessageRow: {
    justifyContent: 'flex-end',
  },
  otherMessageRow: {
    justifyContent: 'flex-start',
  },
  messageBubble: {
    maxWidth: '80%',
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 8,
    borderRadius: 18,
  },
  userBubble: {
    backgroundColor: '#2563EB',
    borderBottomRightRadius: 4,
  },
  otherBubble: {
    backgroundColor: '#FFFFFF',
    borderBottomLeftRadius: 4,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    ...Platform.select({
      ios: {
        shadowColor: '#0F172A',
        shadowOffset: { width: 0, height: 1 },
        shadowOpacity: 0.04,
        shadowRadius: 2,
      },
      android: {
        elevation: 1,
      },
    }),
  },
  enquiryTag: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    marginBottom: 6,
  },
  enquiryTagUser: {
    backgroundColor: 'rgba(255,255,255,0.18)',
  },
  enquiryTagOther: {
    backgroundColor: '#EFF6FF',
  },
  enquiryTagText: {
    fontSize: 11,
    fontWeight: '600',
  },
  enquiryTagTextUser: {
    color: '#EFF6FF',
  },
  enquiryTagTextOther: {
    color: '#1D4ED8',
  },
  messageText: {
    fontSize: 14.5,
    lineHeight: 20,
  },
  userText: {
    color: '#FFFFFF',
  },
  otherText: {
    color: '#0F172A',
  },
  bubbleMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 4,
    marginTop: 4,
  },
  timestamp: {
    fontSize: 10.5,
    fontWeight: '500',
  },
  userTimestamp: {
    color: 'rgba(255,255,255,0.78)',
  },
  otherTimestamp: {
    color: '#94A3B8',
  },

  // Bottom Composer
  composerBar: {
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
    paddingTop: 10,
    paddingHorizontal: 12,
  },
  composerRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 10,
  },
  inputContainer: {
    flex: 1,
    backgroundColor: '#F1F5F9',
    borderRadius: 22,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    paddingHorizontal: 16,
    paddingVertical: Platform.OS === 'ios' ? 9 : 6,
    minHeight: 42,
    maxHeight: 110,
    justifyContent: 'center',
  },
  input: {
    fontSize: 14.5,
    color: '#0F172A',
    maxHeight: 96,
    padding: 0,
    margin: 0,
    ...Platform.select({
      web: {
        outlineStyle: 'none',
      },
    }),
  },
  sendButton: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendButtonActive: {
    backgroundColor: '#2563EB',
  },
  sendButtonDisabled: {
    backgroundColor: '#CBD5E1',
  },

  // Action Menu Modal
  menuBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.25)',
  },
  menuCard: {
    position: 'absolute',
    right: 12,
    minWidth: 205,
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    overflow: 'hidden',
    ...Platform.select({
      ios: {
        shadowColor: '#0F172A',
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.14,
        shadowRadius: 12,
      },
      android: {
        elevation: 8,
      },
    }),
  },
  menuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 13,
  },
  menuItemBorder: {
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  menuItemText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#1E293B',
  },
  menuItemDangerText: {
    color: '#DC2626',
  },

  // Close Deal & Attribution Modal
  attrBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
    justifyContent: 'flex-end',
  },
  attrSheet: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    maxHeight: '84%',
    paddingTop: 16,
    paddingHorizontal: 18,
    ...Platform.select({
      ios: {
        shadowColor: '#0F172A',
        shadowOffset: { width: 0, height: -4 },
        shadowOpacity: 0.12,
        shadowRadius: 14,
      },
      android: {
        elevation: 12,
      },
    }),
  },
  attrHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  attrTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: '#0F172A',
  },
  attrSubtitle: {
    fontSize: 12.5,
    fontWeight: '600',
    color: '#64748B',
    marginTop: 2,
  },
  attrCloseIconBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  attrBodyScroll: {
    flexShrink: 1,
  },
  attrBodyContent: {
    paddingVertical: 14,
  },
  attrSectionLabel: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#0F172A',
  },
  attrRequiredStar: {
    color: '#DC2626',
  },
  attrHelperText: {
    fontSize: 12.5,
    color: '#64748B',
    marginTop: 3,
    marginBottom: 12,
    lineHeight: 18,
  },
  attrRoleList: {
    gap: 10,
  },
  attrRoleCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 13,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
    backgroundColor: '#F8FAFC',
  },
  attrRoleCardActive: {
    borderColor: '#2563EB',
    backgroundColor: '#EFF6FF',
  },
  attrRoleIconWrap: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  attrRoleIconWrapActive: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: '#DBEAFE',
    alignItems: 'center',
    justifyContent: 'center',
  },
  attrRoleTextWrap: {
    flex: 1,
  },
  attrRoleTitle: {
    fontSize: 14.5,
    fontWeight: '700',
    color: '#0F172A',
  },
  attrRoleTitleActive: {
    color: '#1E3A8A',
  },
  attrRoleDesc: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 2,
    lineHeight: 17,
  },
  attrRadioOuter: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: '#CBD5E1',
    alignItems: 'center',
    justifyContent: 'center',
  },
  attrRadioOuterActive: {
    borderColor: '#2563EB',
  },
  attrRadioInner: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#2563EB',
  },
  attrAgentSection: {
    marginTop: 16,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  attrStateBox: {
    marginTop: 10,
    padding: 18,
    borderRadius: 14,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    alignItems: 'center',
    gap: 8,
  },
  attrEmptyTitle: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#334155',
  },
  attrStateText: {
    fontSize: 12.5,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 18,
  },
  attrErrorBoxText: {
    fontSize: 12.5,
    color: '#B91C1C',
    textAlign: 'center',
    fontWeight: '600',
  },
  attrRetryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 4,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 10,
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
  },
  attrRetryBtnText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#1D4ED8',
  },
  attrAgentList: {
    marginTop: 10,
    gap: 8,
  },
  attrAgentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    padding: 11,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
    backgroundColor: '#FFFFFF',
  },
  attrAgentRowSelected: {
    borderColor: '#2563EB',
    backgroundColor: '#EFF6FF',
  },
  attrAgentAvatar: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: '#E2E8F0',
  },
  attrAgentAvatarFallback: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: '#2563EB',
    alignItems: 'center',
    justifyContent: 'center',
  },
  attrAgentAvatarInitial: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  attrAgentInfo: {
    flex: 1,
  },
  attrAgentName: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0F172A',
  },
  attrAgentSub: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 1,
  },
  attrBadgeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 5,
  },
  attrAssignBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  attrAssignBadgeActive: {
    backgroundColor: '#DCFCE7',
  },
  attrAssignBadgeHist: {
    backgroundColor: '#F1F5F9',
  },
  attrAssignBadgeText: {
    fontSize: 10.5,
    fontWeight: '700',
  },
  attrAssignBadgeTextActive: {
    color: '#15803D',
  },
  attrAssignBadgeTextHist: {
    color: '#475569',
  },
  attrOriginBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
    backgroundColor: '#DBEAFE',
  },
  attrOriginBadgeText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#1D4ED8',
  },
  attrAgentSelfCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    padding: 14,
    borderRadius: 14,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  attrErrorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 14,
    padding: 11,
    borderRadius: 12,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
  },
  attrErrorBannerText: {
    flex: 1,
    fontSize: 12.5,
    fontWeight: '600',
    color: '#B91C1C',
    lineHeight: 17,
  },
  attrFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
  },
  attrCancelBtn: {
    flex: 1,
    height: 46,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    backgroundColor: '#F8FAFC',
    alignItems: 'center',
    justifyContent: 'center',
  },
  attrCancelBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#475569',
  },
  attrConfirmBtn: {
    flex: 1.4,
    height: 46,
    borderRadius: 12,
    backgroundColor: '#10B981',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
  },
  attrConfirmBtnDisabled: {
    backgroundColor: '#94A3B8',
  },
  attrConfirmBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  attrBtnDisabled: {
    opacity: 0.6,
  },

  // Phase 4: Pending Buyer Inquiry Action Bar & Reject Modal
  inquiryActionBar: {
    backgroundColor: '#FFFBEB',
    borderBottomWidth: 1,
    borderBottomColor: '#FDE68A',
    paddingHorizontal: 14,
    paddingVertical: 10,
    gap: 8,
  },
  inquiryActionTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  inquiryActionPrompt: {
    flex: 1,
    fontSize: 12.5,
    fontWeight: '700',
    color: '#92400E',
  },
  inquiryActionBtns: {
    flexDirection: 'row',
    gap: 10,
  },
  inquiryRejectBtn: {
    flex: 1,
    height: 38,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: '#FECACA',
    backgroundColor: '#FEF2F2',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  inquiryRejectBtnText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#DC2626',
  },
  inquiryAcceptBtn: {
    flex: 1,
    height: 38,
    borderRadius: 10,
    backgroundColor: '#1B5E3B',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  inquiryAcceptBtnText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  inquiryRejectedNote: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: '#FEF2F2',
    borderBottomWidth: 1,
    borderBottomColor: '#FECACA',
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  inquiryRejectedNoteText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: '#B91C1C',
  },
  inqModalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.48)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  inqModalCard: {
    width: '100%',
    maxWidth: 420,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 18,
    gap: 12,
  },
  inqModalTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: '#0F172A',
  },
  inqModalSub: {
    fontSize: 13,
    color: '#475569',
    lineHeight: 19,
  },
  inqModalInput: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1.5,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    padding: 11,
    fontSize: 14,
    color: '#0F172A',
    minHeight: 82,
    ...Platform.select({ web: { outlineStyle: 'none' } }),
  },
  inqModalError: {
    fontSize: 12.5,
    fontWeight: '600',
    color: '#DC2626',
  },
  inqModalBtns: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 2,
  },
  inqModalCancelBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F1F5F9',
    borderRadius: 10,
    paddingVertical: 11,
  },
  inqModalCancelTxt: {
    fontSize: 14,
    fontWeight: '700',
    color: '#475569',
  },
  inqModalConfirmBtn: {
    flex: 1.2,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#DC2626',
    borderRadius: 10,
    paddingVertical: 11,
  },
  inqModalConfirmTxt: {
    fontSize: 14,
    fontWeight: '700',
    color: '#FFFFFF',
  },
});
