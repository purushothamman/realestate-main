/**
 * AgentNotificationsScreen.jsx
 *
 * Agent-facing notification centre (Phase 3 UI Redesign).
 * Uses:
 *  - utils/notificationDisplayUtils.js (Phase 2 shared logic)
 *  - modules/agent/components/NotificationVisuals.jsx
 *  - modules/agent/components/AgentNotificationCard.jsx
 *  - modules/agent/components/AgentNotificationDetailView.jsx
 *
 * Preserves existing navigation, read/unread sync, hire-request Accept/Decline,
 * inquiry chat, reply, and property detail navigation.
 */

import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  TouchableOpacity,
  FlatList,
  ScrollView,
  Modal,
  ActivityIndicator,
  RefreshControl,
  Platform,
  StatusBar,
  BackHandler,
  useWindowDimensions,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  ArrowLeft,
  BellOff,
  Search,
  X,
  CheckCheck,
  MoreVertical,
  RefreshCw,
  AlertCircle,
} from 'lucide-react-native';
import { API_BASE_URL, getImageUrl } from '../../utils/api';
import { useNotifications } from '../../context/NotificationsContext';
import {
  normalizeNotificationItem,
  normalizeNotificationDetail,
  matchesAgentNotificationFilter,
} from '../../utils/notificationDisplayUtils';
import { T } from './components/NotificationVisuals';
import AgentNotificationCard from './components/AgentNotificationCard';
import AgentNotificationDetailView from './components/AgentNotificationDetailView';

const FILTERS = [
  { key: 'All', label: 'All' },
  { key: 'Unread', label: 'Unread' },
  { key: 'Inquiries', label: 'Inquiries' },
  { key: 'Hire Requests', label: 'Hire Requests' },
  { key: 'Assignments', label: 'Assignments' },
];

export default function AgentNotificationsScreen({ navigation, onBack }) {
  const { width } = useWindowDimensions();
  const isTablet = width >= 768;
  const hPad = isTablet ? 24 : 16;

  const {
    setUnreadCount,
    markNotificationRead,
    markAllNotificationsRead,
    refreshUnreadCount,
  } = useNotifications();

  const [notifs, setNotifs] = useState([]);
  const [selected, setSelected] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState('');
  const detailReqSeqRef = useRef(0);

  const [filter, setFilter] = useState('All');
  const [search, setSearch] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  // Android hardware back: ONLY intercepts when Detail view is open.
  // When List view is active, no listener is attached so App.jsx handles back globally.
  useEffect(() => {
    if (!selected) return undefined;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      detailReqSeqRef.current += 1;
      setSelected(null);
      setDetailLoading(false);
      setDetailError('');
      return true;
    });
    return () => subscription.remove();
  }, [selected]);

  const fetchNotifications = useCallback(
    async ({ silent = false } = {}) => {
      try {
        if (!silent) {
          setLoading(true);
          setError('');
        }
        const token = await AsyncStorage.getItem('authToken');
        if (!token) {
          setError('Please log in again to view your notifications.');
          setNotifs([]);
          return;
        }
        const resp = await fetch(`${API_BASE_URL}/notifications`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const data = await resp.json().catch(() => ({}));
        if (!resp.ok || !data.success) {
          throw new Error(data.message || 'Unable to load notifications');
        }
        const mapped = (Array.isArray(data.notifications) ? data.notifications : [])
          .map((n) => normalizeNotificationItem(n, { resolveImageUrl: getImageUrl }))
          .filter(Boolean);
        setNotifs(mapped);
        setError('');
        const computedUnread =
          typeof data.unreadCount === 'number'
            ? data.unreadCount
            : mapped.filter((x) => !x.read).length;
        setUnreadCount(computedUnread);
      } catch (err) {
        console.error('fetchNotifications error:', err);
        setError(err.message || 'Failed to load notifications. Please try again.');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [setUnreadCount]
  );

  useEffect(() => {
    fetchNotifications();
  }, [fetchNotifications]);

  const handleRefresh = useCallback(() => {
    setRefreshing(true);
    fetchNotifications({ silent: true });
  }, [fetchNotifications]);

  const enrichNotification = useCallback(async (baseNotif) => {
    const seq = ++detailReqSeqRef.current;
    setDetailLoading(true);
    setDetailError('');
    try {
      const token = await AsyncStorage.getItem('authToken');
      if (!token) {
        if (seq === detailReqSeqRef.current) {
          setDetailError('Authentication required to load full details.');
        }
        return;
      }

      let rawDetail = null;
      if (
        (baseNotif.type === 'hire_request' || baseNotif.type === 'hire_response') &&
        baseNotif.relatedEntityId
      ) {
        const resp = await fetch(
          `${API_BASE_URL}/agent/hire-requests/${baseNotif.relatedEntityId}`,
          { headers: { Authorization: `Bearer ${token}` } }
        );
        const data = await resp.json().catch(() => ({}));
        if (resp.ok && data.success && data.request) {
          const r = data.request;
          rawDetail = {
            status: r.status,
            requestStatus: r.status,
            workflowStatus: r.status,
            hasWorkflowStatus: Boolean(r.status),
            initiatedBy: r.initiated_by,
            decidedAt: r.decided_at || null,
            builder: r,
            sender: {
              ...(baseNotif.sender || {}),
              id: r.builder_id || baseNotif.sender?.id,
              name: r.builder_name || baseNotif.sender?.name,
              email: r.builder_email || '',
              phone: r.builder_phone || '',
              role: 'Builder',
              avatar: r.builder_avatar || baseNotif.sender?.avatar || null,
            },
          };
        } else {
          // Fallback to /notifications/:id/detail if hire-requests lookup fails
          const fallbackResp = await fetch(
            `${API_BASE_URL}/notifications/${baseNotif.id}/detail`,
            { headers: { Authorization: `Bearer ${token}` } }
          );
          const fallbackData = await fallbackResp.json().catch(() => ({}));
          if (!fallbackResp.ok || !fallbackData.success) {
            throw new Error(fallbackData.message || 'Unable to load details');
          }
          rawDetail = fallbackData.detail;
        }
      } else {
        const resp = await fetch(
          `${API_BASE_URL}/notifications/${baseNotif.id}/detail`,
          { headers: { Authorization: `Bearer ${token}` } }
        );
        const data = await resp.json().catch(() => ({}));
        if (!resp.ok || !data.success) {
          throw new Error(data.message || 'Unable to load details');
        }
        rawDetail = data.detail;
      }

      if (seq !== detailReqSeqRef.current) return;

      if (rawDetail) {
        const enriched = normalizeNotificationDetail(baseNotif, rawDetail, {
          resolveImageUrl: getImageUrl,
        });
        setSelected(enriched);
        setNotifs((prev) =>
          prev.map((n) => (n.id === enriched.id ? enriched : n))
        );
      }
    } catch (err) {
      if (seq === detailReqSeqRef.current) {
        console.error('Failed to fetch notification details:', err);
        setDetailError(err.message || 'Unable to refresh notification details.');
      }
    } finally {
      if (seq === detailReqSeqRef.current) {
        setDetailLoading(false);
      }
    }
  }, []);

  const openDetail = useCallback(
    (notif) => {
      if (!notif.read) {
        markNotificationRead(notif.id, { wasUnread: true });
      }
      const optimistic = { ...notif, read: true, isRead: true };
      setNotifs((prev) => prev.map((n) => (n.id === notif.id ? optimistic : n)));
      // Open detail immediately with existing summary data while loading latest details
      setSelected(optimistic);
      enrichNotification(optimistic);
    },
    [markNotificationRead, enrichNotification]
  );

  const closeDetail = useCallback(() => {
    detailReqSeqRef.current += 1;
    setSelected(null);
    setDetailLoading(false);
    setDetailError('');
  }, []);

  const retryDetail = useCallback(() => {
    if (selected) enrichNotification(selected);
  }, [selected, enrichNotification]);

  const markAllRead = useCallback(async () => {
    setNotifs((prev) => prev.map((n) => ({ ...n, read: true, isRead: true })));
    await markAllNotificationsRead();
  }, [markAllNotificationsRead]);

  const handleAction = useCallback(
    (id, newStatus) => {
      setNotifs((prev) =>
        prev.map((n) =>
          n.id === id
            ? {
                ...n,
                status: newStatus,
                workflowStatus: newStatus,
                requestStatus: newStatus,
                hasWorkflowStatus: Boolean(newStatus),
                read: true,
                isRead: true,
              }
            : n
        )
      );
      setSelected((prev) =>
        prev && prev.id === id
          ? {
              ...prev,
              status: newStatus,
              workflowStatus: newStatus,
              requestStatus: newStatus,
              hasWorkflowStatus: Boolean(newStatus),
            }
          : prev
      );
      refreshUnreadCount();
    },
    [refreshUnreadCount]
  );

  const handleInquiryDecision = useCallback(
    (id, { status: newStatus, chatId, rejectionReason } = {}) => {
      setNotifs((prev) =>
        prev.map((n) =>
          n.id === id
            ? {
                ...n,
                status: newStatus,
                workflowStatus: newStatus,
                inquiryStatus: newStatus,
                hasWorkflowStatus: Boolean(newStatus),
                chatId: chatId ?? n.chatId,
                rejectionReason:
                  rejectionReason !== undefined ? rejectionReason : n.rejectionReason,
                read: true,
                isRead: true,
              }
            : n
        )
      );
      setSelected((prev) =>
        prev && prev.id === id
          ? {
              ...prev,
              status: newStatus,
              workflowStatus: newStatus,
              inquiryStatus: newStatus,
              hasWorkflowStatus: Boolean(newStatus),
              chatId: chatId ?? prev.chatId,
              rejectionReason:
                rejectionReason !== undefined ? rejectionReason : prev.rejectionReason,
              read: true,
              isRead: true,
            }
          : prev
      );
      refreshUnreadCount();
    },
    [refreshUnreadCount]
  );

  const unreadCount = useMemo(
    () => notifs.filter((n) => !n.read).length,
    [notifs]
  );

  const filterCounts = useMemo(() => {
    const counts = {};
    for (const f of FILTERS) {
      if (f.key === 'All') counts[f.key] = notifs.length;
      else counts[f.key] = notifs.filter((n) => matchesAgentNotificationFilter(n, f.key)).length;
    }
    return counts;
  }, [notifs]);

  const filtered = useMemo(() => {
    let list = notifs.filter((n) => matchesAgentNotificationFilter(n, filter));
    const q = search.trim().toLowerCase();
    if (q) {
      list = list.filter(
        (n) =>
          (n.sender?.name || '').toLowerCase().includes(q) ||
          (n.title || '').toLowerCase().includes(q) ||
          (n.summary || '').toLowerCase().includes(q) ||
          (n.property?.name || '').toLowerCase().includes(q) ||
          (n.property?.location || '').toLowerCase().includes(q)
      );
    }
    return list;
  }, [notifs, filter, search]);

  if (selected) {
    return (
      <AgentNotificationDetailView
        notif={selected}
        detailLoading={detailLoading}
        detailError={detailError}
        onRetryDetail={retryDetail}
        onBack={closeDetail}
        onAction={handleAction}
        onInquiryDecision={handleInquiryDecision}
        navigation={navigation}
      />
    );
  }

  const hasActiveSearch = search.trim().length > 0;
  const hasActiveFilter = filter !== 'All';
  const emptyTitle = hasActiveSearch
    ? 'No matching notifications'
    : filter === 'Unread'
      ? 'All caught up!'
      : hasActiveFilter
        ? `No ${filter.toLowerCase()}`
        : 'No notifications yet';
  const emptySubtitle = hasActiveSearch
    ? `No results found for "${search.trim()}".`
    : filter === 'Unread'
      ? 'You have read all of your notifications.'
      : hasActiveFilter
        ? 'Try switching to All to see other notifications.'
        : 'Inquiries, assignments, and builder updates will appear here.';

  return (
    <View style={styles.root}>
      <StatusBar barStyle="light-content" backgroundColor={T.g800} />

      {/* Header */}
      <View style={[styles.header, { paddingHorizontal: hPad }]}>
        <TouchableOpacity
          style={styles.headerBtn}
          onPress={() => navigation?.goBack?.() || onBack?.()}
          activeOpacity={0.7}
        >
          <ArrowLeft color={T.white} size={21} strokeWidth={2.5} />
        </TouchableOpacity>
        <View style={{ flex: 1, minWidth: 0 }}>
          <View style={styles.titleRow}>
            <Text style={styles.headerTitle} numberOfLines={1}>
              Notifications
            </Text>
            {unreadCount > 0 && (
              <View style={styles.unreadPill}>
                <Text style={styles.unreadPillTxt}>
                  {unreadCount > 99 ? '99+' : unreadCount}
                </Text>
              </View>
            )}
          </View>
          <Text style={styles.headerSub} numberOfLines={1}>
            {unreadCount > 0 ? `${unreadCount} unread` : 'All caught up'}
          </Text>
        </View>
        <TouchableOpacity
          style={styles.headerBtn}
          onPress={handleRefresh}
          activeOpacity={0.7}
        >
          <RefreshCw color={T.white} size={18} strokeWidth={2.2} />
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.headerBtn}
          onPress={() => setMenuOpen(true)}
          activeOpacity={0.7}
        >
          <MoreVertical color={T.white} size={20} strokeWidth={2.2} />
        </TouchableOpacity>
      </View>

      {/* Search + Filters */}
      <View style={[styles.toolbar, { paddingHorizontal: hPad }]}>
        <View style={styles.toolbarInner}>
          <View
            style={[
              styles.searchBox,
              searchFocused && styles.searchBoxFocused,
            ]}
          >
            <Search
              color={searchFocused ? T.g700 : T.n400}
              size={16}
              strokeWidth={2.2}
            />
            <TextInput
              style={styles.searchInput}
              placeholder="Search sender, property, or message…"
              placeholderTextColor={T.n400}
              value={search}
              onChangeText={setSearch}
              onFocus={() => setSearchFocused(true)}
              onBlur={() => setSearchFocused(false)}
              underlineColorAndroid="transparent"
              returnKeyType="search"
            />
            {hasActiveSearch && (
              <TouchableOpacity
                onPress={() => setSearch('')}
                style={styles.searchClear}
                activeOpacity={0.7}
              >
                <X color={T.n600} size={13} strokeWidth={2.5} />
              </TouchableOpacity>
            )}
          </View>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.chipsRow}
          >
            {FILTERS.map((f) => {
              const isActive = filter === f.key;
              const count = f.key === 'All' ? 0 : filterCounts[f.key] || 0;
              return (
                <TouchableOpacity
                  key={f.key}
                  style={[styles.chip, isActive && styles.chipActive]}
                  onPress={() => setFilter(f.key)}
                  activeOpacity={0.78}
                >
                  <Text
                    style={[
                      styles.chipTxt,
                      isActive && styles.chipTxtActive,
                    ]}
                  >
                    {f.label}
                  </Text>
                  {count > 0 && (
                    <View
                      style={[
                        styles.chipBadge,
                        isActive && styles.chipBadgeActive,
                      ]}
                    >
                      <Text
                        style={[
                          styles.chipBadgeTxt,
                          isActive && styles.chipBadgeTxtActive,
                        ]}
                      >
                        {count > 99 ? '99+' : count}
                      </Text>
                    </View>
                  )}
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>
      </View>

      {/* Inline error banner when refresh fails with cached items */}
      {!!error && notifs.length > 0 && (
        <View style={[styles.inlineErrorWrap, { paddingHorizontal: hPad }]}>
          <View style={styles.inlineError}>
            <AlertCircle color={T.red} size={15} strokeWidth={2.2} />
            <Text style={styles.inlineErrorTxt} numberOfLines={2}>
              {error}
            </Text>
            <TouchableOpacity onPress={handleRefresh}>
              <Text style={styles.inlineRetryTxt}>Retry</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}

      {/* States: Initial Loading / Initial Error / List */}
      {loading && !refreshing ? (
        <View style={styles.centerState}>
          <ActivityIndicator size="large" color={T.g800} />
          <Text style={styles.stateTitle}>Loading notifications…</Text>
        </View>
      ) : error && notifs.length === 0 ? (
        <View style={styles.centerState}>
          <View style={styles.errorIconWrap}>
            <AlertCircle color={T.red} size={34} strokeWidth={1.9} />
          </View>
          <Text style={styles.emptyTitle}>Could not load notifications</Text>
          <Text style={styles.emptySubtitle}>{error}</Text>
          <TouchableOpacity
            style={styles.retryBtn}
            onPress={() => fetchNotifications()}
            activeOpacity={0.85}
          >
            <RefreshCw color={T.white} size={15} strokeWidth={2.4} />
            <Text style={styles.retryBtnTxt}>Retry</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <FlatList
          data={filtered}
          keyExtractor={(item) => item.id}
          renderItem={({ item }) => (
            <AgentNotificationCard
              item={item}
              onPress={openDetail}
              isTablet={isTablet}
            />
          )}
          contentContainerStyle={[
            styles.listContent,
            {
              paddingHorizontal: hPad,
              maxWidth: 760,
              alignSelf: 'center',
              width: '100%',
            },
          ]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          ItemSeparatorComponent={() => <View style={{ height: 10 }} />}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={handleRefresh}
              colors={[T.g700]}
              tintColor={T.g700}
            />
          }
          ListEmptyComponent={
            <View style={styles.centerState}>
              <View style={styles.emptyIconWrap}>
                <BellOff color={T.g500} size={34} strokeWidth={1.7} />
              </View>
              <Text style={styles.emptyTitle}>{emptyTitle}</Text>
              <Text style={styles.emptySubtitle}>{emptySubtitle}</Text>
              {(hasActiveSearch || hasActiveFilter) && (
                <TouchableOpacity
                  style={styles.resetBtn}
                  onPress={() => {
                    setSearch('');
                    setFilter('All');
                  }}
                  activeOpacity={0.85}
                >
                  <Text style={styles.resetBtnTxt}>Show all notifications</Text>
                </TouchableOpacity>
              )}
            </View>
          }
        />
      )}

      {/* Overflow Menu (only working actions) */}
      <Modal
        visible={menuOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setMenuOpen(false)}
      >
        <TouchableOpacity
          style={styles.menuBackdrop}
          activeOpacity={1}
          onPress={() => setMenuOpen(false)}
        >
          <View style={[styles.menuBox, { right: hPad }]}>
            <TouchableOpacity
              style={[
                styles.menuItem,
                unreadCount === 0 && styles.menuItemDisabled,
              ]}
              disabled={unreadCount === 0}
              activeOpacity={0.8}
              onPress={() => {
                setMenuOpen(false);
                markAllRead();
              }}
            >
              <CheckCheck
                color={unreadCount > 0 ? T.g700 : T.n400}
                size={18}
                strokeWidth={2.2}
              />
              <Text
                style={[
                  styles.menuTxt,
                  unreadCount === 0 && { color: T.n400 },
                ]}
              >
                Mark all as read
              </Text>
            </TouchableOpacity>
            <View style={styles.menuDiv} />
            <TouchableOpacity
              style={styles.menuItem}
              activeOpacity={0.8}
              onPress={() => {
                setMenuOpen(false);
                handleRefresh();
              }}
            >
              <RefreshCw color={T.n700} size={17} strokeWidth={2.2} />
              <Text style={styles.menuTxt}>Refresh notifications</Text>
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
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
    gap: 10,
  },
  headerBtn: {
    width: 38,
    height: 38,
    borderRadius: 11,
    backgroundColor: 'rgba(255,255,255,0.16)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: T.white,
    letterSpacing: -0.4,
  },
  unreadPill: {
    backgroundColor: T.red,
    borderRadius: 10,
    paddingHorizontal: 7,
    paddingVertical: 2,
    minWidth: 22,
    alignItems: 'center',
  },
  unreadPillTxt: {
    fontSize: 10,
    fontWeight: '800',
    color: T.white,
  },
  headerSub: {
    fontSize: 12,
    color: 'rgba(255,255,255,0.75)',
    marginTop: 1,
  },
  toolbar: {
    backgroundColor: T.white,
    paddingTop: 12,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: T.n200,
  },
  toolbarInner: {
    maxWidth: 760,
    width: '100%',
    alignSelf: 'center',
    gap: 10,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: T.n100,
    borderWidth: 1.5,
    borderColor: T.n200,
    borderRadius: 12,
    paddingHorizontal: 12,
    height: 44,
  },
  searchBoxFocused: {
    backgroundColor: T.white,
    borderColor: T.g600,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    color: T.n900,
    height: '100%',
    outlineWidth: 0,
    outlineStyle: 'none',
  },
  searchClear: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: T.n200,
    justifyContent: 'center',
    alignItems: 'center',
  },
  chipsRow: {
    gap: 8,
    paddingVertical: 2,
    alignItems: 'center',
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: 20,
    backgroundColor: T.n100,
    borderWidth: 1,
    borderColor: T.n200,
  },
  chipActive: {
    backgroundColor: T.g800,
    borderColor: T.g800,
  },
  chipTxt: {
    fontSize: 12,
    fontWeight: '600',
    color: T.n700,
  },
  chipTxtActive: {
    color: T.white,
    fontWeight: '700',
  },
  chipBadge: {
    minWidth: 19,
    height: 19,
    borderRadius: 10,
    backgroundColor: T.g100,
    paddingHorizontal: 5,
    justifyContent: 'center',
    alignItems: 'center',
  },
  chipBadgeActive: {
    backgroundColor: 'rgba(255,255,255,0.22)',
  },
  chipBadgeTxt: {
    fontSize: 10,
    fontWeight: '800',
    color: T.g700,
  },
  chipBadgeTxtActive: {
    color: T.white,
  },
  inlineErrorWrap: {
    paddingTop: 10,
    maxWidth: 760,
    width: '100%',
    alignSelf: 'center',
  },
  inlineError: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: T.redBg,
    borderWidth: 1,
    borderColor: T.redBdr,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  inlineErrorTxt: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: T.red,
  },
  inlineRetryTxt: {
    fontSize: 12,
    fontWeight: '800',
    color: T.red,
  },
  listContent: {
    paddingTop: 12,
    paddingBottom: 36,
    flexGrow: 1,
  },
  centerState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
    paddingVertical: 64,
    gap: 10,
  },
  stateTitle: {
    fontSize: 14,
    color: T.n500,
    fontWeight: '600',
    marginTop: 4,
  },
  emptyIconWrap: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: T.g100,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 4,
  },
  errorIconWrap: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: T.redBg,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 4,
  },
  emptyTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: T.n800,
    textAlign: 'center',
  },
  emptySubtitle: {
    fontSize: 13,
    color: T.n500,
    textAlign: 'center',
    lineHeight: 19,
  },
  retryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: T.g800,
    borderRadius: 11,
    paddingHorizontal: 20,
    paddingVertical: 11,
    marginTop: 8,
  },
  retryBtnTxt: {
    color: T.white,
    fontSize: 13,
    fontWeight: '700',
  },
  resetBtn: {
    backgroundColor: T.g100,
    borderWidth: 1,
    borderColor: T.g200,
    borderRadius: 11,
    paddingHorizontal: 18,
    paddingVertical: 10,
    marginTop: 6,
  },
  resetBtnTxt: {
    color: T.g800,
    fontSize: 13,
    fontWeight: '700',
  },
  menuBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.18)',
  },
  menuBox: {
    position: 'absolute',
    top: Platform.OS === 'ios' ? 98 : 68,
    backgroundColor: T.white,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: T.n200,
    minWidth: 210,
    shadowColor: 'rgba(0,0,0,0.18)',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 1,
    shadowRadius: 14,
    elevation: 10,
    overflow: 'hidden',
  },
  menuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    paddingHorizontal: 16,
    paddingVertical: 13,
  },
  menuItemDisabled: {
    opacity: 0.55,
  },
  menuTxt: {
    fontSize: 14,
    fontWeight: '600',
    color: T.n800,
  },
  menuDiv: {
    height: 1,
    backgroundColor: T.n100,
  },
});
