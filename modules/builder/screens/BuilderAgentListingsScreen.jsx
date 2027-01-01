import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  FlatList,
  Image,
  StyleSheet,
  ActivityIndicator,
  RefreshControl,
  StatusBar,
  Platform,
  ScrollView,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  ArrowLeft,
  RefreshCw,
  MapPin,
  BedDouble,
  Bath,
  Maximize2,
  Building2,
  Clock,
  CheckCircle2,
  AlertCircle,
  Info,
} from 'lucide-react-native';
import { API_BASE_URL, getImageUrl, DEFAULT_PROPERTY_IMAGE } from '../../../utils/api';
import {
  formatPropertyPrice,
  formatConfigAndTypeLine,
  formatLocationLine,
  getPropertyCardSpecs,
} from '../../property/utils/propertyCardUtils';
import {
  resolveListingDisplayStatus,
  formatAssignmentOrigin,
  formatDealDate,
} from '../utils/agentPerformanceUtils';

const THEME = {
  primary: '#2D6A4F',
  primaryDark: '#1B5E3B',
  primaryLight: '#E8F5ED',
  bg: '#F8FAFC',
  card: '#FFFFFF',
  text: '#111827',
  textSub: '#4B5563',
  textMuted: '#6B7280',
  border: '#E5E7EB',
  blue: '#1D4ED8',
  blueBg: '#EFF6FF',
  amber: '#B45309',
  amberBg: '#FEF3C7',
  red: '#DC2626',
  redBg: '#FEE2E2',
  slate: '#475569',
  slateBg: '#F1F5F9',
};

const STATUS_TABS = [
  { key: 'all', label: 'All' },
  { key: 'active', label: 'Active' },
  { key: 'sold', label: 'Sold' },
  { key: 'rented', label: 'Rented' },
];

const PAGE_SIZE = 20;

const TONE_STYLES = {
  green: { bg: THEME.primaryLight, color: THEME.primaryDark },
  blue: { bg: THEME.blueBg, color: THEME.blue },
  amber: { bg: THEME.amberBg, color: THEME.amber },
  neutral: { bg: THEME.slateBg, color: THEME.slate },
};

const SpecIcon = ({ type }) => {
  if (type === 'bed') return <BedDouble size={13} color={THEME.textMuted} />;
  if (type === 'bath') return <Bath size={13} color={THEME.textMuted} />;
  return <Maximize2 size={13} color={THEME.textMuted} />;
};

export default function BuilderAgentListingsScreen({
  navigation,
  onBack,
  agent,
  initialStatus = 'all',
  onPropertyClick,
}) {
  const agentId = agent?.id;
  const agentName = agent?.name || 'Agent';
  const isFormer = agent?.relationshipStatus === 'former';

  const [statusFilter, setStatusFilter] = useState(
    STATUS_TABS.some((t) => t.key === initialStatus) ? initialStatus : 'all'
  );
  const [listings, setListings] = useState([]);
  const [counts, setCounts] = useState({ all: 0, active: 0, sold: 0, rented: 0 });
  const [pagination, setPagination] = useState({
    page: 1,
    limit: PAGE_SIZE,
    total: 0,
    totalPages: 1,
    hasMore: false,
  });
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');

  const reqSeqRef = useRef(0);

  const fetchListings = useCallback(
    async ({ page = 1, append = false, silent = false, status = statusFilter } = {}) => {
      if (!agentId) {
        setError('Missing agent information.');
        setLoading(false);
        return;
      }

      const seq = ++reqSeqRef.current;
      try {
        if (append) {
          setLoadingMore(true);
        } else if (!silent) {
          setLoading(true);
          setError('');
        }

        const token = await AsyncStorage.getItem('authToken');
        if (!token) {
          if (seq === reqSeqRef.current) {
            setError('Authentication required. Please log in again.');
          }
          return;
        }

        const url = `${API_BASE_URL}/builder/agents/${agentId}/listings?status=${encodeURIComponent(
          status
        )}&page=${page}&limit=${PAGE_SIZE}`;
        const resp = await fetch(url, {
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
        });
        const data = await resp.json().catch(() => ({}));
        if (seq !== reqSeqRef.current) return;

        if (!resp.ok || !data.success) {
          throw new Error(data.message || 'Failed to load agent listings');
        }

        const incoming = Array.isArray(data.listings) ? data.listings : [];
        setCounts({
          all: Number(data.counts?.all || 0),
          active: Number(data.counts?.active || 0),
          sold: Number(data.counts?.sold || 0),
          rented: Number(data.counts?.rented || 0),
        });
        setPagination(
          data.pagination || {
            page,
            limit: PAGE_SIZE,
            total: incoming.length,
            totalPages: 1,
            hasMore: false,
          }
        );

        if (append) {
          setListings((prev) => {
            const seen = new Set(prev.map((p) => String(p.id)));
            const uniqueNew = incoming.filter((p) => !seen.has(String(p.id)));
            return [...prev, ...uniqueNew];
          });
        } else {
          setListings(incoming);
        }
        setError('');
      } catch (err) {
        if (seq === reqSeqRef.current) {
          if (!append) setError(err.message || 'Unable to load listings');
        }
      } finally {
        if (seq === reqSeqRef.current) {
          setLoading(false);
          setLoadingMore(false);
          setRefreshing(false);
        }
      }
    },
    [agentId, statusFilter]
  );

  useEffect(() => {
    fetchListings({ page: 1, append: false, status: statusFilter });
  }, [fetchListings, statusFilter]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    fetchListings({ page: 1, append: false, silent: true, status: statusFilter });
  }, [fetchListings, statusFilter]);

  const handleLoadMore = useCallback(() => {
    if (loading || loadingMore || refreshing || !pagination.hasMore) return;
    fetchListings({
      page: (pagination.page || 1) + 1,
      append: true,
      silent: true,
      status: statusFilter,
    });
  }, [loading, loadingMore, refreshing, pagination, fetchListings, statusFilter]);

  const handleOpenProperty = useCallback(
    (property) => {
      if (typeof onPropertyClick === 'function') {
        onPropertyClick(property);
        return;
      }
      navigation?.navigate?.('propertyDetail', { property });
    },
    [onPropertyClick, navigation]
  );

  const renderListingCard = useCallback(
    ({ item }) => {
      const statusInfo = resolveListingDisplayStatus(item);
      const statusTone = TONE_STYLES[statusInfo.tone] || TONE_STYLES.neutral;
      const attrTone =
        TONE_STYLES[statusInfo.attribution.badgeTone] || TONE_STYLES.neutral;
      const isSale = String(item.listing_type || item.listingType || '').toLowerCase() === 'sale';
      const priceText = formatPropertyPrice(item);
      const configLine = formatConfigAndTypeLine(item);
      const locationLine = formatLocationLine(item);
      const specs = getPropertyCardSpecs(item).slice(0, 3);
      const imageUri = getImageUrl(item.image || item.primaryImage) || DEFAULT_PROPERTY_IMAGE;
      const originLabel = formatAssignmentOrigin(item.assignment?.origin);
      const isCurrentlyAssigned = item.assignment?.status === 'active';
      const assignedDate = formatDealDate(item.assignment?.assignedAt);

      return (
        <TouchableOpacity
          style={styles.card}
          activeOpacity={0.85}
          onPress={() => handleOpenProperty(item)}
        >
          <View style={styles.imageWrap}>
            <Image source={{ uri: imageUri }} style={styles.image} resizeMode="cover" />
            <View style={[styles.statusOverlayPill, { backgroundColor: statusTone.bg }]}>
              <Text style={[styles.statusOverlayTxt, { color: statusTone.color }]}>
                {statusInfo.label}
              </Text>
            </View>
            <View style={styles.listingTypePill}>
              <Text style={styles.listingTypeTxt}>
                {isSale ? 'For Sale' : 'For Rent'}
              </Text>
            </View>
          </View>

          <View style={styles.cardBody}>
            {!!priceText && <Text style={styles.price}>{priceText}</Text>}
            <Text style={styles.title} numberOfLines={1}>
              {item.title || 'Untitled Property'}
            </Text>
            {!!configLine && (
              <Text style={styles.configLine} numberOfLines={1}>
                {configLine}
              </Text>
            )}
            {!!locationLine && (
              <View style={styles.locRow}>
                <MapPin size={13} color={THEME.textMuted} />
                <Text style={styles.locTxt} numberOfLines={1}>
                  {locationLine}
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

            {/* Assignment & Deal Attribution Metadata */}
            <View style={styles.metaSection}>
              <View style={styles.tagRow}>
                <View style={styles.originPill}>
                  <Text style={styles.originTxt}>{originLabel}</Text>
                </View>
                <View
                  style={[
                    styles.assignStatePill,
                    {
                      backgroundColor: isCurrentlyAssigned
                        ? THEME.primaryLight
                        : THEME.slateBg,
                    },
                  ]}
                >
                  {isCurrentlyAssigned ? (
                    <CheckCircle2 size={11} color={THEME.primaryDark} />
                  ) : (
                    <Clock size={11} color={THEME.slate} />
                  )}
                  <Text
                    style={[
                      styles.assignStateTxt,
                      {
                        color: isCurrentlyAssigned ? THEME.primaryDark : THEME.slate,
                      },
                    ]}
                  >
                    {isCurrentlyAssigned ? 'Currently Assigned' : 'Historical'}
                  </Text>
                </View>
                {!!assignedDate && (
                  <Text style={styles.assignedDate}>{assignedDate}</Text>
                )}
              </View>

              {!!statusInfo.attribution.badgeText && (
                <View
                  style={[
                    styles.attrBanner,
                    { backgroundColor: attrTone.bg },
                  ]}
                >
                  <Info size={12} color={attrTone.color} />
                  <Text style={[styles.attrBannerTxt, { color: attrTone.color }]}>
                    {statusInfo.attribution.badgeText}
                  </Text>
                </View>
              )}

              {!!statusInfo.attribution.historySummary && (
                <Text style={styles.historySummary}>
                  {statusInfo.attribution.historySummary}
                </Text>
              )}
            </View>
          </View>
        </TouchableOpacity>
      );
    },
    [handleOpenProperty]
  );

  const emptyMessage =
    statusFilter === 'all'
      ? `No properties are assigned to ${agentName} under your account yet.`
      : `No ${statusFilter} properties found for ${agentName}.`;

  return (
    <View style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor={THEME.primaryDark} />

      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.headerBtn}
          onPress={() => onBack?.() || navigation?.goBack?.()}
          activeOpacity={0.7}
        >
          <ArrowLeft size={21} color="#FFF" strokeWidth={2.5} />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={styles.headerTitle} numberOfLines={1}>
            {`${agentName}'s Listings`}
          </Text>
          <Text style={styles.headerSub} numberOfLines={1}>
            {`Assigned by you · ${counts.all} total${isFormer ? ' · Former' : ''}`}
          </Text>
        </View>
        <TouchableOpacity
          style={styles.headerBtn}
          onPress={onRefresh}
          activeOpacity={0.7}
        >
          <RefreshCw size={18} color="#FFF" />
        </TouchableOpacity>
      </View>

      {/* Filter Pills */}
      <View style={styles.filterWrap}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterRow}
        >
          {STATUS_TABS.map((tab) => {
            const active = statusFilter === tab.key;
            const count = counts[tab.key] ?? 0;
            return (
              <TouchableOpacity
                key={tab.key}
                style={[styles.filterChip, active && styles.filterChipActive]}
                onPress={() => {
                  if (statusFilter !== tab.key) setStatusFilter(tab.key);
                }}
                activeOpacity={0.8}
              >
                <Text style={[styles.filterTxt, active && styles.filterTxtActive]}>
                  {`${tab.label} (${count})`}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {/* Content */}
      {loading && !refreshing ? (
        <View style={styles.centerBox}>
          <ActivityIndicator size="large" color={THEME.primary} />
          <Text style={styles.centerTxt}>Loading listings...</Text>
        </View>
      ) : error ? (
        <View style={styles.centerBox}>
          <AlertCircle size={40} color={THEME.red} />
          <Text style={styles.errorTxt}>{error}</Text>
          <TouchableOpacity
            style={styles.retryBtn}
            onPress={() => fetchListings({ page: 1, append: false, status: statusFilter })}
          >
            <Text style={styles.retryTxt}>Retry</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <FlatList
          data={listings}
          keyExtractor={(item) => String(item.id)}
          renderItem={renderListingCard}
          contentContainerStyle={styles.listContent}
          onEndReached={handleLoadMore}
          onEndReachedThreshold={0.35}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              colors={[THEME.primary]}
              tintColor={THEME.primary}
            />
          }
          ListEmptyComponent={
            <View style={styles.centerBox}>
              <Building2 size={46} color="#D1D5DB" />
              <Text style={styles.emptyTitle}>No listings found</Text>
              <Text style={styles.centerTxt}>{emptyMessage}</Text>
            </View>
          }
          ListFooterComponent={
            pagination.hasMore ? (
              <TouchableOpacity
                style={styles.loadMoreBtn}
                onPress={handleLoadMore}
                disabled={loadingMore}
                activeOpacity={0.8}
              >
                {loadingMore ? (
                  <ActivityIndicator size="small" color={THEME.primaryDark} />
                ) : (
                  <Text style={styles.loadMoreTxt}>Load More</Text>
                )}
              </TouchableOpacity>
            ) : listings.length > 0 ? (
              <Text style={styles.endTxt}>
                {`Showing ${listings.length} of ${pagination.total || listings.length} listings`}
              </Text>
            ) : null
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: THEME.bg },
  header: {
    backgroundColor: THEME.primaryDark,
    paddingTop: Platform.OS === 'ios' ? 54 : 28,
    paddingBottom: 16,
    paddingHorizontal: 16,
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
  headerTitle: { fontSize: 18, fontWeight: '800', color: '#FFF' },
  headerSub: { fontSize: 12, color: 'rgba(255,255,255,0.8)', marginTop: 2 },
  filterWrap: {
    backgroundColor: '#FFF',
    borderBottomWidth: 1,
    borderBottomColor: THEME.border,
  },
  filterRow: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  filterChip: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 20,
    backgroundColor: '#F3F4F6',
  },
  filterChipActive: { backgroundColor: THEME.primary },
  filterTxt: { fontSize: 12, fontWeight: '700', color: THEME.textSub },
  filterTxtActive: { color: '#FFF' },
  listContent: { padding: 14, paddingBottom: 32 },
  card: {
    backgroundColor: THEME.card,
    borderRadius: 16,
    overflow: 'hidden',
    marginBottom: 14,
    borderWidth: 1,
    borderColor: THEME.border,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 2,
  },
  imageWrap: {
    position: 'relative',
    width: '100%',
    height: 168,
    backgroundColor: '#E5E7EB',
  },
  image: { width: '100%', height: '100%' },
  statusOverlayPill: {
    position: 'absolute',
    top: 10,
    left: 10,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 10,
  },
  statusOverlayTxt: { fontSize: 12, fontWeight: '800' },
  listingTypePill: {
    position: 'absolute',
    top: 10,
    right: 10,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 10,
    backgroundColor: 'rgba(17,24,39,0.72)',
  },
  listingTypeTxt: { fontSize: 11, fontWeight: '700', color: '#FFF' },
  cardBody: { padding: 13 },
  price: { fontSize: 18, fontWeight: '800', color: THEME.primaryDark, marginBottom: 2 },
  title: { fontSize: 15, fontWeight: '700', color: THEME.text },
  configLine: {
    fontSize: 11,
    fontWeight: '700',
    color: THEME.textMuted,
    marginTop: 3,
    letterSpacing: 0.3,
  },
  locRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 5 },
  locTxt: { fontSize: 12, color: THEME.textSub, flex: 1 },
  specsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 9 },
  specChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#F3F4F6',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 7,
  },
  specTxt: { fontSize: 11, fontWeight: '600', color: THEME.textSub },
  metaSection: {
    marginTop: 11,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#F3F4F6',
    gap: 7,
  },
  tagRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  originPill: {
    backgroundColor: '#EEF2FF',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  originTxt: { fontSize: 10, fontWeight: '700', color: '#3730A3' },
  assignStatePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  assignStateTxt: { fontSize: 10, fontWeight: '700' },
  assignedDate: { fontSize: 10, color: THEME.textMuted, marginLeft: 'auto' },
  attrBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 8,
  },
  attrBannerTxt: { fontSize: 11, fontWeight: '700', flex: 1 },
  historySummary: {
    fontSize: 11,
    color: THEME.textMuted,
    fontWeight: '600',
  },
  centerBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 32,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: THEME.text,
    marginTop: 12,
    marginBottom: 4,
  },
  centerTxt: {
    fontSize: 13,
    color: THEME.textMuted,
    textAlign: 'center',
    marginTop: 6,
  },
  errorTxt: {
    fontSize: 14,
    color: THEME.red,
    textAlign: 'center',
    marginTop: 10,
    marginBottom: 14,
  },
  retryBtn: {
    backgroundColor: THEME.primary,
    paddingHorizontal: 22,
    paddingVertical: 10,
    borderRadius: 10,
  },
  retryTxt: { color: '#FFF', fontWeight: '700', fontSize: 13 },
  loadMoreBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: THEME.primaryLight,
    borderRadius: 12,
    paddingVertical: 12,
    marginTop: 4,
  },
  loadMoreTxt: { color: THEME.primaryDark, fontSize: 13, fontWeight: '700' },
  endTxt: {
    textAlign: 'center',
    fontSize: 12,
    color: THEME.textMuted,
    paddingVertical: 12,
  },
});
