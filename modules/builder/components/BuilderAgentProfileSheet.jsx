import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  Image,
  Modal,
  StyleSheet,
  ActivityIndicator,
  Alert,
  Platform,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  X,
  MapPin,
  Mail,
  Phone,
  Building2,
  Award,
  Briefcase,
  CheckCircle2,
  Clock,
  ChevronRight,
  Layers,
  UserMinus,
  UserPlus,
  Calendar,
  TrendingUp,
  RefreshCw,
} from 'lucide-react-native';
import { API_BASE_URL, getImageUrl } from '../../../utils/api';
import { formatCurrencyPrice } from '../../../utils/currencyFormatter';
import {
  normalizeAgentProfilePayload,
  formatDealDate,
} from '../utils/agentPerformanceUtils';

const THEME = {
  primary: '#2D6A4F',
  primaryDark: '#1B5E3B',
  primaryLight: '#E8F5ED',
  primaryBorder: '#C6E8D4',
  text: '#111827',
  textSub: '#4B5563',
  textMuted: '#6B7280',
  border: '#E5E7EB',
  blue: '#1D4ED8',
  blueBg: '#EFF6FF',
  amber: '#B45309',
  amberBg: '#FEF3C7',
  slate: '#475569',
  slateBg: '#F1F5F9',
  red: '#DC2626',
  redBg: '#FEE2E2',
};

const SheetAvatar = ({ uri, name, size = 68 }) => {
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setFailed(false);
  }, [uri]);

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
        {(name || 'A').charAt(0).toUpperCase()}
      </Text>
    </View>
  );
};

export default function BuilderAgentProfileSheet({
  visible,
  agent,
  onClose,
  onViewListings,
  onAgentRemoved,
  onReappoint,
}) {
  const [detailAgent, setDetailAgent] = useState(null);
  const [recentDeals, setRecentDeals] = useState([]);
  const [loading, setLoading] = useState(false);
  const [fetchError, setFetchError] = useState('');
  const [removing, setRemoving] = useState(false);

  const loadPerformance = useCallback(async (agentId) => {
    if (!agentId) return;
    setLoading(true);
    setFetchError('');
    try {
      const token = await AsyncStorage.getItem('authToken');
      if (!token) {
        setFetchError('Authentication required.');
        return;
      }
      const resp = await fetch(`${API_BASE_URL}/builder/agents/${agentId}/performance`, {
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok || !data.success) {
        throw new Error(data.message || 'Unable to load performance metrics');
      }
      setDetailAgent(data.agent || null);
      setRecentDeals(Array.isArray(data.recentDeals) ? data.recentDeals : []);
    } catch (err) {
      setFetchError(err.message || 'Unable to load performance metrics');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    if (!visible || !agent?.id) {
      setDetailAgent(null);
      setRecentDeals([]);
      setFetchError('');
      setLoading(false);
      return;
    }

    setDetailAgent(null);
    setRecentDeals([]);
    setFetchError('');

    const run = async () => {
      setLoading(true);
      try {
        const token = await AsyncStorage.getItem('authToken');
        if (!token) {
          if (active) setFetchError('Authentication required.');
          return;
        }
        const resp = await fetch(`${API_BASE_URL}/builder/agents/${agent.id}/performance`, {
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
        });
        const data = await resp.json().catch(() => ({}));
        if (!active) return;
        if (!resp.ok || !data.success) {
          throw new Error(data.message || 'Unable to load performance metrics');
        }
        setDetailAgent(data.agent || null);
        setRecentDeals(Array.isArray(data.recentDeals) ? data.recentDeals : []);
      } catch (err) {
        if (active) {
          setFetchError(err.message || 'Unable to load performance metrics');
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    run();
    return () => {
      active = false;
    };
  }, [visible, agent?.id]);

  const mergedAgent = useMemo(() => {
    const base = normalizeAgentProfilePayload(detailAgent || agent);
    if (!base) return null;
    if (detailAgent) return base;
    return base;
  }, [detailAgent, agent]);

  const isFormer = mergedAgent?.relationshipStatus === 'former';
  const isActive = mergedAgent?.relationshipStatus === 'active';
  const metrics = mergedAgent?.metrics || {
    totalDeals: 0,
    soldDeals: 0,
    rentedDeals: 0,
    assignedListings: 0,
  };

  const handleOpenListings = useCallback(() => {
    if (!mergedAgent || typeof onViewListings !== 'function') return;
    onViewListings(mergedAgent);
  }, [mergedAgent, onViewListings]);

  const handleRemoveAgent = useCallback(() => {
    if (!mergedAgent?.id || removing) return;
    Alert.alert(
      'Remove Agent from Team',
      `Remove ${mergedAgent.name} from your active team? Their historical property assignments and closed deal records will be preserved under Former Agents.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: async () => {
            setRemoving(true);
            try {
              const token = await AsyncStorage.getItem('authToken');
              if (!token) throw new Error('Authentication required');
              const resp = await fetch(
                `${API_BASE_URL}/builder/agents/${mergedAgent.id}/remove`,
                {
                  method: 'POST',
                  headers: {
                    Authorization: `Bearer ${token}`,
                    'Content-Type': 'application/json',
                  },
                }
              );
              const data = await resp.json().catch(() => ({}));
              if (!resp.ok || !data.success) {
                throw new Error(data.message || 'Failed to remove agent');
              }
              Alert.alert(
                'Agent Removed',
                `${mergedAgent.name} has been moved to Former Agents. Historical listings and closed deals are preserved.`
              );
              onAgentRemoved?.();
            } catch (err) {
              Alert.alert('Error', err.message || 'Failed to remove agent');
            } finally {
              setRemoving(false);
            }
          },
        },
      ]
    );
  }, [mergedAgent, removing, onAgentRemoved]);

  return (
    <Modal
      visible={visible && !!agent}
      animationType="slide"
      transparent
      onRequestClose={onClose}
    >
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.handle} />
          <View style={styles.header}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
              <Text style={styles.headerTitle}>Agent Profile</Text>
              {loading && (
                <ActivityIndicator size="small" color={THEME.primary} />
              )}
            </View>
            <TouchableOpacity style={styles.closeBtn} onPress={onClose} activeOpacity={0.7}>
              <X size={19} color={THEME.text} />
            </TouchableOpacity>
          </View>

          {mergedAgent && (
            <ScrollView
              showsVerticalScrollIndicator={false}
              contentContainerStyle={styles.scrollContent}
            >
              {/* Profile Header */}
              <View style={styles.profileRow}>
                <SheetAvatar uri={mergedAgent.profileImage} name={mergedAgent.name} size={68} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.name}>{mergedAgent.name}</Text>
                  <Text style={styles.subName} numberOfLines={2}>
                    {[mergedAgent.professionalTitle, mergedAgent.agencyName]
                      .filter(Boolean)
                      .join(' · ')}
                  </Text>
                  <View style={styles.badgeRow}>
                    <View
                      style={[
                        styles.statusPill,
                        { backgroundColor: isActive ? THEME.primaryLight : THEME.slateBg },
                      ]}
                    >
                      {isActive ? (
                        <CheckCircle2 size={12} color={THEME.primaryDark} strokeWidth={2.5} />
                      ) : (
                        <Clock size={12} color={THEME.slate} strokeWidth={2.5} />
                      )}
                      <Text
                        style={[
                          styles.statusTxt,
                          { color: isActive ? THEME.primaryDark : THEME.slate },
                        ]}
                      >
                        {isActive ? 'Appointed' : isFormer ? 'Former Agent' : 'History'}
                      </Text>
                    </View>
                  </View>
                </View>
              </View>

              {/* Inline error banner with retry */}
              {!!fetchError && (
                <View style={styles.errorBanner}>
                  <Text style={styles.errorTxt} numberOfLines={2}>
                    {fetchError}
                  </Text>
                  <TouchableOpacity
                    style={styles.retryBtn}
                    onPress={() => loadPerformance(mergedAgent.id)}
                  >
                    <RefreshCw size={13} color={THEME.red} />
                    <Text style={styles.retryTxt}>Retry</Text>
                  </TouchableOpacity>
                </View>
              )}

              {/* Builder-scoped KPI Grid (2x2) */}
              <View style={styles.kpiGrid}>
                <TouchableOpacity
                  style={[styles.kpiCard, styles.kpiCardClickable]}
                  onPress={handleOpenListings}
                  activeOpacity={0.78}
                >
                  <View style={styles.kpiTopRow}>
                    <Layers size={15} color={THEME.primaryDark} />
                    <ChevronRight size={15} color={THEME.primaryDark} />
                  </View>
                  <Text style={[styles.kpiVal, { color: THEME.primaryDark }]}>
                    {metrics.assignedListings}
                  </Text>
                  <Text style={styles.kpiLbl}>Listings</Text>
                  <Text style={styles.kpiHint}>Tap to view</Text>
                </TouchableOpacity>

                <View style={styles.kpiCard}>
                  <View style={styles.kpiTopRow}>
                    <TrendingUp size={15} color={THEME.primary} />
                  </View>
                  <Text style={styles.kpiVal}>{metrics.totalDeals}</Text>
                  <Text style={styles.kpiLbl}>Total Deals</Text>
                  <Text style={styles.kpiHintMuted}>Attributed</Text>
                </View>

                <View style={[styles.kpiCard, { backgroundColor: THEME.blueBg, borderColor: '#DBEAFE' }]}>
                  <Text style={[styles.kpiVal, { color: THEME.blue }]}>
                    {metrics.soldDeals}
                  </Text>
                  <Text style={styles.kpiLbl}>Sold</Text>
                </View>

                <View style={[styles.kpiCard, { backgroundColor: THEME.amberBg, borderColor: '#FDE68A' }]}>
                  <Text style={[styles.kpiVal, { color: THEME.amber }]}>
                    {metrics.rentedDeals}
                  </Text>
                  <Text style={styles.kpiLbl}>Rented</Text>
                </View>
              </View>

              <Text style={styles.kpiFootnote}>
                Counts include only deals explicitly attributed to this agent. Builder-closed deals are excluded.
              </Text>

              {/* Recent Attributed Deals */}
              {recentDeals.length > 0 && (
                <View style={styles.infoBlock}>
                  <Text style={styles.infoBlockTitle}>Recent Attributed Deals</Text>
                  {recentDeals.slice(0, 5).map((deal, idx) => {
                    const isSold = String(deal.dealType || '').toLowerCase() === 'sold';
                    const priceText =
                      deal.dealPrice != null
                        ? formatCurrencyPrice(deal.dealPrice, deal.currencyCode || 'AED')
                        : '—';
                    return (
                      <View
                        key={String(deal.id)}
                        style={[
                          styles.dealRow,
                          idx > 0 && styles.dealRowBorder,
                        ]}
                      >
                        <View style={{ flex: 1 }}>
                          <Text style={styles.dealTitle} numberOfLines={1}>
                            {deal.propertyTitle || `Property #${deal.propertyId}`}
                          </Text>
                          <Text style={styles.dealMeta} numberOfLines={1}>
                            {[
                              deal.community || deal.city || deal.emirateLabel,
                              formatDealDate(deal.closedAt),
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </Text>
                        </View>
                        <View style={{ alignItems: 'flex-end', gap: 4 }}>
                          <View
                            style={[
                              styles.dealTypePill,
                              { backgroundColor: isSold ? THEME.blueBg : THEME.amberBg },
                            ]}
                          >
                            <Text
                              style={[
                                styles.dealTypeTxt,
                                { color: isSold ? THEME.blue : THEME.amber },
                              ]}
                            >
                              {isSold ? 'Sold' : 'Rented'}
                            </Text>
                          </View>
                          <Text style={styles.dealPrice}>{priceText}</Text>
                        </View>
                      </View>
                    );
                  })}
                </View>
              )}

              {/* About */}
              {!!mergedAgent.aboutMe && (
                <View style={styles.infoBlock}>
                  <Text style={styles.infoBlockTitle}>About</Text>
                  <Text style={styles.infoBlockBody}>{mergedAgent.aboutMe}</Text>
                </View>
              )}

              {/* Professional & Contact Info */}
              <View style={styles.infoBlock}>
                <Text style={styles.infoBlockTitle}>Professional & Contact Info</Text>
                {!!mergedAgent.agencyName && (
                  <View style={styles.detailRow}>
                    <Building2 size={15} color={THEME.primary} />
                    <Text style={styles.detailTxt}>Agency: {mergedAgent.agencyName}</Text>
                  </View>
                )}
                {!!mergedAgent.licenseId && (
                  <View style={styles.detailRow}>
                    <Award size={15} color={THEME.primary} />
                    <Text style={styles.detailTxt}>License: {mergedAgent.licenseId}</Text>
                  </View>
                )}
                {mergedAgent.experienceYears !== null && (
                  <View style={styles.detailRow}>
                    <Briefcase size={15} color={THEME.primary} />
                    <Text style={styles.detailTxt}>
                      {mergedAgent.experienceYears} years experience
                    </Text>
                  </View>
                )}
                {!!mergedAgent.city && (
                  <View style={styles.detailRow}>
                    <MapPin size={15} color={THEME.primary} />
                    <Text style={styles.detailTxt}>{mergedAgent.city}</Text>
                  </View>
                )}
                {!!mergedAgent.phone && (
                  <View style={styles.detailRow}>
                    <Phone size={15} color={THEME.primary} />
                    <Text style={styles.detailTxt}>{mergedAgent.phone}</Text>
                  </View>
                )}
                {!!mergedAgent.email && (
                  <View style={styles.detailRow}>
                    <Mail size={15} color={THEME.primary} />
                    <Text style={styles.detailTxt}>{mergedAgent.email}</Text>
                  </View>
                )}
                {!!mergedAgent.hiredAt && (
                  <View style={styles.detailRow}>
                    <Calendar size={15} color={THEME.primary} />
                    <Text style={styles.detailTxt}>
                      Appointed: {formatDealDate(mergedAgent.hiredAt)}
                    </Text>
                  </View>
                )}
                {isFormer && !!mergedAgent.removedAt && (
                  <View style={styles.detailRow}>
                    <Clock size={15} color={THEME.slate} />
                    <Text style={styles.detailTxt}>
                      Removed: {formatDealDate(mergedAgent.removedAt)}
                    </Text>
                  </View>
                )}
              </View>

              {/* Former info notice */}
              {isFormer && (
                <View style={styles.formerNotice}>
                  <Clock size={15} color={THEME.slate} />
                  <Text style={styles.formerNoticeTxt}>
                    Former agent · Historical listings and closed deals are preserved.
                  </Text>
                </View>
              )}

              {/* Actions */}
              <View style={styles.actions}>
                <TouchableOpacity
                  style={styles.primaryBtn}
                  onPress={handleOpenListings}
                  activeOpacity={0.82}
                >
                  <Layers size={16} color="#FFF" />
                  <Text style={styles.primaryBtnTxt}>
                    View Assigned Listings ({metrics.assignedListings})
                  </Text>
                </TouchableOpacity>

                {isActive && (
                  <TouchableOpacity
                    style={[styles.removeBtn, removing && { opacity: 0.6 }]}
                    onPress={handleRemoveAgent}
                    disabled={removing}
                    activeOpacity={0.82}
                  >
                    {removing ? (
                      <ActivityIndicator size="small" color={THEME.red} />
                    ) : (
                      <>
                        <UserMinus size={15} color={THEME.red} />
                        <Text style={styles.removeBtnTxt}>Remove from Team</Text>
                      </>
                    )}
                  </TouchableOpacity>
                )}

                {isFormer && typeof onReappoint === 'function' && (
                  <TouchableOpacity
                    style={styles.reappointBtn}
                    onPress={() => onReappoint(agent)}
                    activeOpacity={0.82}
                  >
                    <UserPlus size={15} color={THEME.primaryDark} />
                    <Text style={styles.reappointBtnTxt}>Reappoint Agent</Text>
                  </TouchableOpacity>
                )}
              </View>
            </ScrollView>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: '#FFF',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 20,
    paddingBottom: Platform.OS === 'ios' ? 30 : 18,
    maxHeight: '88%',
  },
  handle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#D1D5DB',
    alignSelf: 'center',
    marginTop: 10,
    marginBottom: 4,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: THEME.border,
  },
  headerTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: THEME.text,
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#F3F4F6',
    justifyContent: 'center',
    alignItems: 'center',
  },
  scrollContent: {
    paddingBottom: 14,
  },
  profileRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingVertical: 16,
  },
  name: {
    fontSize: 19,
    fontWeight: '800',
    color: THEME.text,
  },
  subName: {
    fontSize: 13,
    color: THEME.textSub,
    marginTop: 2,
  },
  badgeRow: {
    flexDirection: 'row',
    marginTop: 6,
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  statusTxt: {
    fontSize: 12,
    fontWeight: '700',
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: THEME.redBg,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    marginBottom: 12,
  },
  errorTxt: {
    flex: 1,
    fontSize: 12,
    color: THEME.red,
    fontWeight: '600',
  },
  retryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FFF',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  retryTxt: {
    fontSize: 12,
    fontWeight: '700',
    color: THEME.red,
  },
  kpiGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  kpiCard: {
    width: '48%',
    flexGrow: 1,
    backgroundColor: '#F9FAFB',
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: THEME.border,
  },
  kpiCardClickable: {
    backgroundColor: THEME.primaryLight,
    borderColor: THEME.primaryBorder,
  },
  kpiTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  kpiVal: {
    fontSize: 22,
    fontWeight: '800',
    color: THEME.text,
  },
  kpiLbl: {
    fontSize: 12,
    fontWeight: '700',
    color: THEME.textSub,
    marginTop: 2,
  },
  kpiHint: {
    fontSize: 10,
    fontWeight: '700',
    color: THEME.primaryDark,
    marginTop: 2,
  },
  kpiHintMuted: {
    fontSize: 10,
    fontWeight: '600',
    color: THEME.textMuted,
    marginTop: 2,
  },
  kpiFootnote: {
    fontSize: 11,
    color: THEME.textMuted,
    marginTop: 8,
    marginBottom: 14,
    lineHeight: 15,
  },
  infoBlock: {
    backgroundColor: '#F9FAFB',
    borderRadius: 14,
    padding: 14,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: THEME.border,
  },
  infoBlockTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: THEME.textMuted,
    marginBottom: 8,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  infoBlockBody: {
    fontSize: 13,
    color: THEME.textSub,
    lineHeight: 19,
  },
  dealRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 8,
  },
  dealRowBorder: {
    borderTopWidth: 1,
    borderTopColor: THEME.border,
  },
  dealTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: THEME.text,
  },
  dealMeta: {
    fontSize: 11,
    color: THEME.textMuted,
    marginTop: 2,
  },
  dealTypePill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 8,
  },
  dealTypeTxt: {
    fontSize: 10,
    fontWeight: '700',
  },
  dealPrice: {
    fontSize: 12,
    fontWeight: '700',
    color: THEME.text,
  },
  detailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 7,
  },
  detailTxt: {
    fontSize: 13,
    color: THEME.text,
    flex: 1,
  },
  formerNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: THEME.slateBg,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 12,
  },
  formerNoticeTxt: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: THEME.slate,
  },
  actions: {
    gap: 10,
    marginTop: 4,
    marginBottom: 6,
  },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: THEME.primaryDark,
    borderRadius: 12,
    paddingVertical: 13,
  },
  primaryBtnTxt: {
    color: '#FFF',
    fontSize: 14,
    fontWeight: '700',
  },
  removeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    backgroundColor: THEME.redBg,
    borderRadius: 12,
    paddingVertical: 12,
  },
  removeBtnTxt: {
    color: THEME.red,
    fontSize: 13,
    fontWeight: '700',
  },
  reappointBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    backgroundColor: THEME.primaryLight,
    borderRadius: 12,
    paddingVertical: 12,
    borderWidth: 1,
    borderColor: THEME.primaryBorder,
  },
  reappointBtnTxt: {
    color: THEME.primaryDark,
    fontSize: 13,
    fontWeight: '700',
  },
});
