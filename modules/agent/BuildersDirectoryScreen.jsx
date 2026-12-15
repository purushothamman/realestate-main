import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  FlatList,
  ScrollView,
  Image,
  Modal,
  StyleSheet,
  ActivityIndicator,
  RefreshControl,
  Alert,
  StatusBar,
  Platform,
  useWindowDimensions,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  ArrowLeft,
  Building2,
  Search,
  X,
  MapPin,
  Mail,
  Phone,
  Globe,
  Briefcase,
  CheckCircle2,
  Clock,
  XCircle,
  UserPlus,
  BadgeCheck,
  RefreshCw,
  ChevronRight,
  Layers,
} from 'lucide-react-native';
import { API_BASE_URL, getImageUrl } from '../../utils/api';
import { useNotifications } from '../../context/NotificationsContext';

const THEME = {
  primary: '#2D6A4F',
  primaryDark: '#1B5E3B',
  primaryLight: '#E8F5ED',
  primaryBorder: '#C6E8D4',
  bg: '#F8FAFC',
  card: '#FFFFFF',
  text: '#111827',
  textSub: '#4B5563',
  textMuted: '#6B7280',
  border: '#E5E7EB',
  amber: '#D97706',
  amberBg: '#FEF3C7',
  blue: '#2563EB',
  blueBg: '#EFF6FF',
  red: '#DC2626',
  redBg: '#FEE2E2',
};

const FILTERS = ['All', 'Available', 'Pending', 'Incoming', 'Connected'];

const getStatusConfig = (item) => {
  if (item.isConnected || item.requestStatus === 'accepted') {
    return {
      key: 'accepted',
      label: 'Connected',
      color: THEME.primaryDark,
      bg: THEME.primaryLight,
      Icon: CheckCircle2,
    };
  }
  if (item.requestStatus === 'pending' && item.initiatedBy === 'builder') {
    return {
      key: 'incoming',
      label: 'Invited You',
      color: THEME.blue,
      bg: THEME.blueBg,
      Icon: UserPlus,
    };
  }
  if (item.requestStatus === 'pending') {
    return {
      key: 'pending',
      label: 'Pending',
      color: THEME.amber,
      bg: THEME.amberBg,
      Icon: Clock,
    };
  }
  if (item.requestStatus === 'rejected') {
    return {
      key: 'rejected',
      label: item.initiatedBy === 'builder' ? 'Declined' : 'Rejected',
      color: THEME.red,
      bg: THEME.redBg,
      Icon: XCircle,
    };
  }
  return {
    key: 'available',
    label: 'Available',
    color: THEME.textMuted,
    bg: '#F3F4F6',
    Icon: Building2,
  };
};

const Avatar = ({ uri, name, size = 56 }) => {
  const [failed, setFailed] = useState(false);
  const resolved = uri && !failed ? getImageUrl(uri) : null;
  if (resolved) {
    return (
      <Image
        source={{ uri: resolved }}
        onError={() => setFailed(true)}
        style={{
          width: size,
          height: size,
          borderRadius: size / 2,
          borderWidth: 2,
          borderColor: THEME.primaryBorder,
          backgroundColor: '#E5E7EB',
        }}
      />
    );
  }
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: THEME.primary,
        justifyContent: 'center',
        alignItems: 'center',
      }}
    >
      <Text style={{ color: '#FFF', fontSize: Math.round(size * 0.4), fontWeight: '800' }}>
        {(name || 'B').charAt(0).toUpperCase()}
      </Text>
    </View>
  );
};

export default function BuildersDirectoryScreen({ navigation, onBack }) {
  const { refreshUnreadCount } = useNotifications();
  const { width } = useWindowDimensions();
  const isTablet = width >= 768;

  const [builders, setBuilders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('All');
  const [selectedBuilder, setSelectedBuilder] = useState(null);
  const [submittingId, setSubmittingId] = useState(null);

  const fetchBuilders = useCallback(async ({ silent = false } = {}) => {
    try {
      if (!silent) {
        setLoading(true);
        setError('');
      }
      const token = await AsyncStorage.getItem('authToken');
      if (!token) {
        setError('Authentication required. Please log in again.');
        return;
      }
      const resp = await fetch(`${API_BASE_URL}/agent/builders`, {
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
      });
      const data = await resp.json();
      if (!resp.ok || !data.success) {
        throw new Error(data.message || 'Failed to load builders');
      }
      const list = Array.isArray(data.builders) ? data.builders : [];
      setBuilders(list);
      setSelectedBuilder((prev) =>
        prev ? list.find((b) => String(b.id) === String(prev.id)) || prev : null
      );
      setError('');
    } catch (err) {
      console.error('fetchBuilders error:', err);
      if (!silent) setError(err.message || 'Unable to fetch builders');
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchBuilders();
  }, [fetchBuilders]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await fetchBuilders({ silent: true });
    setRefreshing(false);
  }, [fetchBuilders]);

  const handleSendRequest = useCallback(
    async (builder) => {
      if (!builder || submittingId) return;
      try {
        setSubmittingId(String(builder.id));
        const token = await AsyncStorage.getItem('authToken');
        if (!token) throw new Error('Authentication required');

        const resp = await fetch(`${API_BASE_URL}/agent/builders/${builder.id}/request`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
        });
        const data = await resp.json();
        if (!resp.ok || !data.success) {
          throw new Error(data.message || 'Failed to send request');
        }

        if (data.alreadyConnected) {
          Alert.alert('Already Connected', data.message);
        } else if (data.pending) {
          Alert.alert('Request Pending', data.message);
        } else {
          Alert.alert(
            'Request Sent',
            `Your connection request was sent to ${builder.companyName || builder.name}.`
          );
        }

        await fetchBuilders({ silent: true });
      } catch (err) {
        Alert.alert('Error', err.message || 'Could not send connection request');
      } finally {
        setSubmittingId(null);
      }
    },
    [submittingId, fetchBuilders]
  );

  const handleRespondInvite = useCallback(
    async (builder, action) => {
      if (!builder?.requestId || submittingId) return;
      try {
        setSubmittingId(String(builder.id));
        const token = await AsyncStorage.getItem('authToken');
        if (!token) throw new Error('Authentication required');

        const resp = await fetch(
          `${API_BASE_URL}/agent/hire-requests/${builder.requestId}/${action}`,
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${token}`,
              'Content-Type': 'application/json',
            },
          }
        );
        const data = await resp.json();
        if (!resp.ok || !data.success) {
          throw new Error(data.message || `Failed to ${action} invitation`);
        }

        Alert.alert(
          action === 'accept' ? 'Invitation Accepted' : 'Invitation Declined',
          action === 'accept'
            ? `You are now connected with ${builder.companyName || builder.name}.`
            : `You declined the invitation from ${builder.companyName || builder.name}.`
        );
        await Promise.all([fetchBuilders({ silent: true }), refreshUnreadCount()]);
      } catch (err) {
        Alert.alert('Error', err.message || 'Failed to process invitation');
      } finally {
        setSubmittingId(null);
      }
    },
    [submittingId, fetchBuilders, refreshUnreadCount]
  );

  const filteredBuilders = useMemo(() => {
    const q = search.trim().toLowerCase();
    return builders.filter((b) => {
      const st = getStatusConfig(b).key;
      if (filter === 'Available' && st !== 'available' && st !== 'rejected') return false;
      if (filter === 'Pending' && st !== 'pending') return false;
      if (filter === 'Incoming' && st !== 'incoming') return false;
      if (filter === 'Connected' && st !== 'accepted') return false;

      if (!q) return true;
      return (
        (b.name || '').toLowerCase().includes(q) ||
        (b.companyName || '').toLowerCase().includes(q) ||
        (b.city || '').toLowerCase().includes(q) ||
        (b.state || '').toLowerCase().includes(q)
      );
    });
  }, [builders, filter, search]);

  const counts = useMemo(() => {
    let connected = 0;
    let pending = 0;
    let incoming = 0;
    builders.forEach((b) => {
      const k = getStatusConfig(b).key;
      if (k === 'accepted') connected += 1;
      else if (k === 'pending') pending += 1;
      else if (k === 'incoming') incoming += 1;
    });
    return { total: builders.length, connected, pending, incoming };
  }, [builders]);

  const renderCard = ({ item }) => {
    const status = getStatusConfig(item);
    const SIcon = status.Icon;
    const isBusy = submittingId === String(item.id);
    const location = [item.city, item.state].filter(Boolean).join(', ');
    const displayName = item.companyName || item.name;

    return (
      <TouchableOpacity
        style={[styles.card, isTablet && { flex: 1, marginHorizontal: 6 }]}
        activeOpacity={0.85}
        onPress={() => setSelectedBuilder(item)}
      >
        <View style={styles.cardTop}>
          <Avatar uri={item.profileImage} name={displayName} size={56} />
          <View style={{ flex: 1 }}>
            <View style={styles.titleRow}>
              <Text style={styles.companyName} numberOfLines={1}>
                {displayName}
              </Text>
              {item.verificationStatus === 'verified' && (
                <BadgeCheck size={16} color={THEME.primary} strokeWidth={2.3} />
              )}
            </View>
            {item.companyName && item.name ? (
              <Text style={styles.personName} numberOfLines={1}>
                {item.name}
              </Text>
            ) : null}
            <View style={styles.metaLine}>
              {!!location && (
                <View style={styles.metaChip}>
                  <MapPin size={12} color={THEME.textMuted} />
                  <Text style={styles.metaTxt} numberOfLines={1}>
                    {location}
                  </Text>
                </View>
              )}
              {item.experienceYears != null && (
                <View style={styles.metaChip}>
                  <Briefcase size={12} color={THEME.textMuted} />
                  <Text style={styles.metaTxt}>{item.experienceYears} yrs</Text>
                </View>
              )}
            </View>
          </View>
          <ChevronRight size={18} color="#9CA3AF" />
        </View>

        <View style={styles.statsRow}>
          <View style={styles.statBadge}>
            <Layers size={12} color={THEME.primaryDark} />
            <Text style={styles.statBadgeTxt}>
              {item.totalListings || item.totalProjects || 0} Projects
            </Text>
          </View>
          <View style={[styles.statusPill, { backgroundColor: status.bg }]}>
            <SIcon size={12} color={status.color} strokeWidth={2.5} />
            <Text style={[styles.statusTxt, { color: status.color }]}>{status.label}</Text>
          </View>
        </View>

        <View style={styles.cardFooter}>
          {status.key === 'incoming' ? (
            <View style={styles.incomingRow}>
              <TouchableOpacity
                style={[styles.declineBtn, isBusy && styles.disabledBtn]}
                disabled={isBusy}
                onPress={() => handleRespondInvite(item, 'reject')}
              >
                <Text style={styles.declineBtnTxt}>Decline</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.acceptBtn, isBusy && styles.disabledBtn]}
                disabled={isBusy}
                onPress={() => handleRespondInvite(item, 'accept')}
              >
                {isBusy ? (
                  <ActivityIndicator size="small" color="#FFF" />
                ) : (
                  <Text style={styles.acceptBtnTxt}>Accept Invite</Text>
                )}
              </TouchableOpacity>
            </View>
          ) : status.key === 'accepted' ? (
            <TouchableOpacity
              style={styles.outlineBtn}
              onPress={() => setSelectedBuilder(item)}
            >
              <CheckCircle2 size={15} color={THEME.primaryDark} />
              <Text style={styles.outlineBtnTxt}>View Connected Profile</Text>
            </TouchableOpacity>
          ) : status.key === 'pending' ? (
            <View style={styles.pendingBanner}>
              <Clock size={14} color={THEME.amber} />
              <Text style={styles.pendingBannerTxt}>Connection request sent · Pending</Text>
            </View>
          ) : (
            <TouchableOpacity
              style={[styles.requestBtn, isBusy && styles.disabledBtn]}
              disabled={isBusy}
              onPress={() => handleSendRequest(item)}
            >
              {isBusy ? (
                <ActivityIndicator size="small" color="#FFF" />
              ) : (
                <>
                  <UserPlus size={15} color="#FFF" strokeWidth={2.3} />
                  <Text style={styles.requestBtnTxt}>
                    {status.key === 'rejected' ? 'Request Again' : 'Send Appointment Request'}
                  </Text>
                </>
              )}
            </TouchableOpacity>
          )}
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <View style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor={THEME.primaryDark} />

      <View style={styles.header}>
        <TouchableOpacity
          style={styles.headerBtn}
          onPress={() => navigation?.goBack?.() || onBack?.()}
          activeOpacity={0.7}
        >
          <ArrowLeft size={22} color="#FFF" strokeWidth={2.5} />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={styles.headerTitle}>Builders Directory</Text>
          <Text style={styles.headerSub}>
            {counts.total} Builders · {counts.connected} Connected · {counts.pending + counts.incoming} Pending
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

      <View style={styles.searchWrap}>
        <View style={styles.searchBox}>
          <Search size={17} color={THEME.textMuted} />
          <TextInput
            style={styles.searchInput}
            placeholder="Search builders by name, company, city..."
            placeholderTextColor="#9CA3AF"
            value={search}
            onChangeText={setSearch}
          />
          {search.length > 0 && (
            <TouchableOpacity onPress={() => setSearch('')}>
              <X size={16} color={THEME.textMuted} />
            </TouchableOpacity>
          )}
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterRow}
        >
          {FILTERS.map((f) => {
            const active = filter === f;
            return (
              <TouchableOpacity
                key={f}
                style={[styles.filterChip, active && styles.filterChipActive]}
                onPress={() => setFilter(f)}
              >
                <Text style={[styles.filterTxt, active && styles.filterTxtActive]}>{f}</Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {loading ? (
        <View style={styles.centerBox}>
          <ActivityIndicator size="large" color={THEME.primary} />
          <Text style={styles.centerTxt}>Loading registered builders...</Text>
        </View>
      ) : error ? (
        <View style={styles.centerBox}>
          <Text style={styles.errorTxt}>{error}</Text>
          <TouchableOpacity style={styles.retryBtn} onPress={() => fetchBuilders()}>
            <Text style={styles.retryTxt}>Retry</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <FlatList
          data={filteredBuilders}
          keyExtractor={(item) => String(item.id)}
          key={isTablet ? 'tablet-2col' : 'phone-1col'}
          numColumns={isTablet ? 2 : 1}
          renderItem={renderCard}
          contentContainerStyle={styles.listContent}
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
              <Building2 size={48} color="#D1D5DB" />
              <Text style={styles.emptyTitle}>No builders found</Text>
              <Text style={styles.centerTxt}>
                {search || filter !== 'All'
                  ? 'Try adjusting your search or filter.'
                  : 'No registered builders are available right now.'}
              </Text>
            </View>
          }
        />
      )}

      {/* Builder Profile Detail Modal */}
      <Modal
        visible={!!selectedBuilder}
        animationType="slide"
        transparent
        onRequestClose={() => setSelectedBuilder(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalHeaderTitle}>Builder Profile</Text>
              <TouchableOpacity
                style={styles.modalCloseBtn}
                onPress={() => setSelectedBuilder(null)}
              >
                <X size={20} color={THEME.text} />
              </TouchableOpacity>
            </View>

            {selectedBuilder && (() => {
              const st = getStatusConfig(selectedBuilder);
              const SIcon = st.Icon;
              const isBusy = submittingId === String(selectedBuilder.id);
              const location = [
                selectedBuilder.address,
                selectedBuilder.city,
                selectedBuilder.state,
              ]
                .filter(Boolean)
                .join(', ');

              return (
                <ScrollView showsVerticalScrollIndicator={false}>
                  <View style={styles.modalProfileHeader}>
                    <Avatar
                      uri={selectedBuilder.profileImage}
                      name={selectedBuilder.companyName || selectedBuilder.name}
                      size={74}
                    />
                    <View style={{ flex: 1 }}>
                      <View style={styles.titleRow}>
                        <Text style={styles.modalName}>
                          {selectedBuilder.companyName || selectedBuilder.name}
                        </Text>
                        {selectedBuilder.verificationStatus === 'verified' && (
                          <BadgeCheck size={18} color={THEME.primary} />
                        )}
                      </View>
                      {selectedBuilder.companyName && (
                        <Text style={styles.modalSubName}>Contact: {selectedBuilder.name}</Text>
                      )}
                      <View style={[styles.statusPill, { backgroundColor: st.bg, alignSelf: 'flex-start', marginTop: 6 }]}>
                        <SIcon size={12} color={st.color} strokeWidth={2.5} />
                        <Text style={[styles.statusTxt, { color: st.color }]}>{st.label}</Text>
                      </View>
                    </View>
                  </View>

                  <View style={styles.modalKpiRow}>
                    <View style={styles.modalKpiBox}>
                      <Text style={styles.modalKpiVal}>
                        {selectedBuilder.totalListings || selectedBuilder.totalProjects || 0}
                      </Text>
                      <Text style={styles.modalKpiLbl}>Properties</Text>
                    </View>
                    <View style={styles.modalKpiBox}>
                      <Text style={styles.modalKpiVal}>
                        {selectedBuilder.experienceYears ?? '—'}
                      </Text>
                      <Text style={styles.modalKpiLbl}>Years Exp.</Text>
                    </View>
                  </View>

                  {!!selectedBuilder.description && (
                    <View style={styles.infoBlock}>
                      <Text style={styles.infoBlockTitle}>About</Text>
                      <Text style={styles.infoBlockBody}>{selectedBuilder.description}</Text>
                    </View>
                  )}

                  <View style={styles.infoBlock}>
                    <Text style={styles.infoBlockTitle}>Details & Contact</Text>
                    {!!location && (
                      <View style={styles.detailRow}>
                        <MapPin size={15} color={THEME.primary} />
                        <Text style={styles.detailTxt}>{location}</Text>
                      </View>
                    )}
                    {!!selectedBuilder.phone && (
                      <View style={styles.detailRow}>
                        <Phone size={15} color={THEME.primary} />
                        <Text style={styles.detailTxt}>{selectedBuilder.phone}</Text>
                      </View>
                    )}
                    {!!selectedBuilder.email && (
                      <View style={styles.detailRow}>
                        <Mail size={15} color={THEME.primary} />
                        <Text style={styles.detailTxt}>{selectedBuilder.email}</Text>
                      </View>
                    )}
                    {!!selectedBuilder.website && (
                      <View style={styles.detailRow}>
                        <Globe size={15} color={THEME.primary} />
                        <Text style={styles.detailTxt}>{selectedBuilder.website}</Text>
                      </View>
                    )}
                  </View>

                  <View style={{ marginTop: 14, marginBottom: 18 }}>
                    {st.key === 'incoming' ? (
                      <View style={styles.incomingRow}>
                        <TouchableOpacity
                          style={[styles.declineBtn, { paddingVertical: 12 }, isBusy && styles.disabledBtn]}
                          disabled={isBusy}
                          onPress={() => handleRespondInvite(selectedBuilder, 'reject')}
                        >
                          <Text style={styles.declineBtnTxt}>Decline</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={[styles.acceptBtn, { paddingVertical: 12 }, isBusy && styles.disabledBtn]}
                          disabled={isBusy}
                          onPress={() => handleRespondInvite(selectedBuilder, 'accept')}
                        >
                          {isBusy ? (
                            <ActivityIndicator size="small" color="#FFF" />
                          ) : (
                            <Text style={styles.acceptBtnTxt}>Accept Invitation</Text>
                          )}
                        </TouchableOpacity>
                      </View>
                    ) : st.key === 'accepted' ? (
                      <View style={[styles.pendingBanner, { backgroundColor: THEME.primaryLight }]}>
                        <CheckCircle2 size={16} color={THEME.primaryDark} />
                        <Text style={[styles.pendingBannerTxt, { color: THEME.primaryDark }]}>
                          You are connected with this builder
                        </Text>
                      </View>
                    ) : st.key === 'pending' ? (
                      <View style={styles.pendingBanner}>
                        <Clock size={16} color={THEME.amber} />
                        <Text style={styles.pendingBannerTxt}>
                          Appointment request pending builder approval
                        </Text>
                      </View>
                    ) : (
                      <TouchableOpacity
                        style={[styles.requestBtn, { paddingVertical: 14 }, isBusy && styles.disabledBtn]}
                        disabled={isBusy}
                        onPress={() => handleSendRequest(selectedBuilder)}
                      >
                        {isBusy ? (
                          <ActivityIndicator size="small" color="#FFF" />
                        ) : (
                          <>
                            <UserPlus size={16} color="#FFF" />
                            <Text style={styles.requestBtnTxt}>
                              {st.key === 'rejected' ? 'Send Request Again' : 'Send Appointment Request'}
                            </Text>
                          </>
                        )}
                      </TouchableOpacity>
                    )}
                  </View>
                </ScrollView>
              );
            })()}
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: THEME.bg },
  header: {
    backgroundColor: THEME.primaryDark,
    paddingTop: Platform.OS === 'ios' ? 54 : 30,
    paddingBottom: 18,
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
  headerTitle: { fontSize: 19, fontWeight: '800', color: '#FFF' },
  headerSub: { fontSize: 12, color: 'rgba(255,255,255,0.78)', marginTop: 2 },
  searchWrap: {
    backgroundColor: '#FFF',
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 6,
    borderBottomWidth: 1,
    borderBottomColor: THEME.border,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#F3F4F6',
    borderRadius: 12,
    paddingHorizontal: 12,
    height: 42,
  },
  searchInput: { flex: 1, fontSize: 14, color: THEME.text },
  filterRow: { flexDirection: 'row', gap: 8, paddingVertical: 10 },
  filterChip: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 20,
    backgroundColor: '#F3F4F6',
  },
  filterChipActive: { backgroundColor: THEME.primary },
  filterTxt: { fontSize: 12, fontWeight: '600', color: THEME.textSub },
  filterTxtActive: { color: '#FFF' },
  listContent: { padding: 14, paddingBottom: 32 },
  card: {
    backgroundColor: THEME.card,
    borderRadius: 16,
    padding: 15,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: THEME.border,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 2,
  },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  companyName: { fontSize: 16, fontWeight: '700', color: THEME.text, flexShrink: 1 },
  personName: { fontSize: 13, color: THEME.textSub, marginTop: 2 },
  metaLine: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginTop: 5 },
  metaChip: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  metaTxt: { fontSize: 12, color: THEME.textMuted },
  statsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#F3F4F6',
  },
  statBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: THEME.primaryLight,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
  },
  statBadgeTxt: { fontSize: 12, fontWeight: '600', color: THEME.primaryDark },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  statusTxt: { fontSize: 12, fontWeight: '700' },
  cardFooter: { marginTop: 12 },
  requestBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    backgroundColor: THEME.primary,
    borderRadius: 12,
    paddingVertical: 10,
  },
  requestBtnTxt: { color: '#FFF', fontSize: 13, fontWeight: '700' },
  outlineBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: THEME.primaryLight,
    borderRadius: 12,
    paddingVertical: 10,
  },
  outlineBtnTxt: { color: THEME.primaryDark, fontSize: 13, fontWeight: '700' },
  pendingBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: THEME.amberBg,
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 12,
  },
  pendingBannerTxt: { color: THEME.amber, fontSize: 13, fontWeight: '700' },
  incomingRow: { flexDirection: 'row', gap: 10 },
  declineBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: THEME.redBg,
    borderRadius: 12,
    paddingVertical: 10,
  },
  declineBtnTxt: { color: THEME.red, fontSize: 13, fontWeight: '700' },
  acceptBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: THEME.primary,
    borderRadius: 12,
    paddingVertical: 10,
  },
  acceptBtnTxt: { color: '#FFF', fontSize: 13, fontWeight: '700' },
  disabledBtn: { opacity: 0.6 },
  centerBox: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32 },
  emptyTitle: { fontSize: 16, fontWeight: '700', color: THEME.text, marginTop: 12, marginBottom: 4 },
  centerTxt: { fontSize: 13, color: THEME.textMuted, textAlign: 'center', marginTop: 8 },
  errorTxt: { fontSize: 14, color: THEME.red, textAlign: 'center', marginBottom: 14 },
  retryBtn: {
    backgroundColor: THEME.primary,
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 10,
  },
  retryTxt: { color: '#FFF', fontWeight: '700', fontSize: 13 },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    backgroundColor: '#FFF',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 20,
    paddingTop: 18,
    maxHeight: '86%',
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: THEME.border,
  },
  modalHeaderTitle: { fontSize: 17, fontWeight: '800', color: THEME.text },
  modalCloseBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#F3F4F6',
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalProfileHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingVertical: 16,
  },
  modalName: { fontSize: 19, fontWeight: '800', color: THEME.text, flexShrink: 1 },
  modalSubName: { fontSize: 13, color: THEME.textSub, marginTop: 3 },
  modalKpiRow: { flexDirection: 'row', gap: 12, marginBottom: 14 },
  modalKpiBox: {
    flex: 1,
    backgroundColor: THEME.primaryLight,
    borderRadius: 14,
    paddingVertical: 12,
    alignItems: 'center',
  },
  modalKpiVal: { fontSize: 18, fontWeight: '800', color: THEME.primaryDark },
  modalKpiLbl: { fontSize: 11, color: THEME.textSub, marginTop: 2, fontWeight: '600' },
  infoBlock: {
    backgroundColor: '#F9FAFB',
    borderRadius: 14,
    padding: 14,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: THEME.border,
  },
  infoBlockTitle: { fontSize: 12, fontWeight: '700', color: THEME.textMuted, marginBottom: 8 },
  infoBlockBody: { fontSize: 14, color: THEME.textSub, lineHeight: 20 },
  detailRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 8 },
  detailTxt: { fontSize: 13, color: THEME.text, flex: 1 },
});
