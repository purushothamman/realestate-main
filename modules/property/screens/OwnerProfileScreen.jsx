import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  ScrollView,
  Image,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  Alert,
  Linking,
  RefreshControl,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LinearGradient } from 'expo-linear-gradient';
import {
  ArrowLeft,
  Building2,
  MapPin,
  Briefcase,
  Phone,
  Mail,
  Globe,
  CheckCircle2,
  Award,
  Home,
  Calendar,
} from 'lucide-react-native';
import { API_BASE_URL, getImageUrl } from '../../../utils/api';
import PropertyCard from '../components/PropertyCard';

const GREEN = '#2D6A4F';
const GREEN_DARK = '#1E4D38';
const GREEN_LIGHT = '#E8F5E9';

function getInitials(name) {
  return (
    String(name || '')
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase())
      .join('') || 'EH'
  );
}

export default function OwnerProfileScreen({
  navigation,
  onBack,
  route,
  onPropertyClick,
}) {
  const passedOwner = route?.params?.owner || null;
  const ownerId = route?.params?.ownerId || passedOwner?.id || null;

  const [owner, setOwner] = useState(passedOwner);
  const [properties, setProperties] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);
  const [avatarFailed, setAvatarFailed] = useState(false);

  const fetchOwnerProfile = useCallback(
    async (isRefresh = false) => {
      if (!ownerId) {
        setLoading(false);
        setError('Profile information is unavailable.');
        return;
      }
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      setError(null);

      try {
        const token = await AsyncStorage.getItem('authToken');
        const res = await fetch(`${API_BASE_URL}/properties/owner/${ownerId}`, {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        });
        const data = await res.json();
        if (!res.ok || !data.success) {
          throw new Error(data.message || 'Could not load profile');
        }
        if (data.owner) {
          setOwner(data.owner);
          setAvatarFailed(false);
        }
        setProperties(Array.isArray(data.properties) ? data.properties : []);
      } catch (err) {
        setError(err.message || 'Unable to load profile details');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [ownerId]
  );

  useEffect(() => {
    fetchOwnerProfile(false);
  }, [fetchOwnerProfile]);

  const handleBack = () => {
    if (onBack) onBack();
    else if (navigation?.goBack) navigation.goBack();
  };

  const roleKey = String(owner?.role || owner?.type || '').toLowerCase();
  const isBuilder = roleKey === 'builder';
  const roleLabel = isBuilder ? 'Builder' : roleKey === 'agent' ? 'Agent' : 'Listing Owner';
  const displayName = owner?.name || (isBuilder ? 'Registered Builder' : 'Registered Agent');
  const avatarUrl = !avatarFailed
    ? getImageUrl(owner?.image || owner?.profileImage || owner?.profile_image)
    : null;

  const locationText = [owner?.city, owner?.state].filter(Boolean).join(', ');
  const memberYear = owner?.memberSince ? new Date(owner.memberSince).getFullYear() : null;
  const orgName = isBuilder ? owner?.companyName : owner?.agencyName;

  const handleCall = () => {
    if (!owner?.phone) {
      Alert.alert('Unavailable', 'Phone number is not listed.');
      return;
    }
    Linking.openURL(`tel:${owner.phone}`).catch(() => {
      Alert.alert('Phone', owner.phone);
    });
  };

  const handleEmail = () => {
    if (!owner?.email) {
      Alert.alert('Unavailable', 'Email address is not listed.');
      return;
    }
    Linking.openURL(`mailto:${owner.email}`).catch(() => {
      Alert.alert('Email', owner.email);
    });
  };

  const handleWebsite = () => {
    if (!owner?.website) return;
    const url = /^https?:\/\//i.test(owner.website) ? owner.website : `https://${owner.website}`;
    Linking.openURL(url).catch(() => {
      Alert.alert('Website', owner.website);
    });
  };

  const handleOpenProperty = (prop) => {
    if (onPropertyClick) {
      onPropertyClick(prop);
    } else if (navigation?.navigate) {
      navigation.navigate('propertyDetail', { property: prop });
    }
  };

  return (
    <View style={s.container}>
      {/* Header */}
      <LinearGradient colors={[GREEN, GREEN_DARK]} style={s.header}>
        <TouchableOpacity
          style={s.backBtn}
          onPress={handleBack}
          activeOpacity={0.75}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
        >
          <ArrowLeft size={20} color="#FFFFFF" strokeWidth={2.5} />
        </TouchableOpacity>
        <Text style={s.headerTitle} numberOfLines={1}>
          {isBuilder ? 'Builder Profile' : roleKey === 'agent' ? 'Agent Profile' : 'Profile'}
        </Text>
        <View style={{ width: 40 }} />
      </LinearGradient>

      <ScrollView
        style={s.scroll}
        contentContainerStyle={s.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => fetchOwnerProfile(true)}
            tintColor={GREEN}
          />
        }
      >
        {/* Profile Summary Card */}
        <View style={s.profileCard}>
          <View style={s.profileTopRow}>
            {avatarUrl ? (
              <Image
                source={{ uri: avatarUrl }}
                style={s.avatarImg}
                onError={() => setAvatarFailed(true)}
              />
            ) : (
              <LinearGradient colors={[GREEN, GREEN_DARK]} style={s.avatarFallback}>
                <Text style={s.avatarInitials}>{getInitials(displayName)}</Text>
              </LinearGradient>
            )}

            <View style={s.profileMeta}>
              <Text style={s.name}>{displayName}</Text>
              <View style={s.badgeRow}>
                <View style={s.rolePill}>
                  <Text style={s.rolePillText}>{roleLabel}</Text>
                </View>
                {owner?.isVerified && (
                  <View style={s.verifiedPill}>
                    <CheckCircle2 size={13} color={GREEN} strokeWidth={2.5} />
                    <Text style={s.verifiedPillText}>Verified</Text>
                  </View>
                )}
              </View>
              {orgName ? (
                <Text style={s.orgText} numberOfLines={2}>
                  {orgName}
                </Text>
              ) : null}
              {!isBuilder && owner?.professionalTitle ? (
                <Text style={s.subtitleText} numberOfLines={1}>
                  {owner.professionalTitle}
                </Text>
              ) : null}
            </View>
          </View>

          {/* Key Public Details */}
          {(locationText ||
            owner?.experienceYears != null ||
            (isBuilder && owner?.totalProjects > 0) ||
            memberYear) && (
            <View style={s.infoList}>
              {locationText ? (
                <View style={s.infoRow}>
                  <MapPin size={16} color={GREEN} strokeWidth={2.2} />
                  <Text style={s.infoText}>{locationText}</Text>
                </View>
              ) : null}
              {owner?.experienceYears != null && owner.experienceYears > 0 ? (
                <View style={s.infoRow}>
                  <Briefcase size={16} color={GREEN} strokeWidth={2.2} />
                  <Text style={s.infoText}>
                    {owner.experienceYears} {owner.experienceYears === 1 ? 'Year' : 'Years'} Experience
                  </Text>
                </View>
              ) : null}
              {isBuilder && owner?.totalProjects != null && owner.totalProjects > 0 ? (
                <View style={s.infoRow}>
                  <Building2 size={16} color={GREEN} strokeWidth={2.2} />
                  <Text style={s.infoText}>{owner.totalProjects} Projects Delivered</Text>
                </View>
              ) : null}
              {memberYear && Number.isFinite(memberYear) ? (
                <View style={s.infoRow}>
                  <Calendar size={16} color={GREEN} strokeWidth={2.2} />
                  <Text style={s.infoText}>Member since {memberYear}</Text>
                </View>
              ) : null}
              {isBuilder && owner?.website ? (
                <TouchableOpacity style={s.infoRow} onPress={handleWebsite} activeOpacity={0.7}>
                  <Globe size={16} color={GREEN} strokeWidth={2.2} />
                  <Text style={[s.infoText, s.linkText]} numberOfLines={1}>
                    {owner.website}
                  </Text>
                </TouchableOpacity>
              ) : null}
            </View>
          )}

          {/* About / Bio */}
          {owner?.about ? (
            <View style={s.aboutBox}>
              <Text style={s.aboutLabel}>About</Text>
              <Text style={s.aboutText}>{owner.about}</Text>
            </View>
          ) : null}

          {/* Contact Actions */}
          {(owner?.phone || owner?.email) && (
            <View style={s.actionRow}>
              {owner?.phone ? (
                <TouchableOpacity style={s.actionBtnPrimary} onPress={handleCall} activeOpacity={0.8}>
                  <Phone size={16} color="#FFFFFF" strokeWidth={2.3} />
                  <Text style={s.actionBtnPrimaryText}>Call</Text>
                </TouchableOpacity>
              ) : null}
              {owner?.email ? (
                <TouchableOpacity style={s.actionBtnSecondary} onPress={handleEmail} activeOpacity={0.8}>
                  <Mail size={16} color={GREEN} strokeWidth={2.3} />
                  <Text style={s.actionBtnSecondaryText}>Email</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          )}
        </View>

        {/* Active Listings */}
        <View style={s.listingsSection}>
          <View style={s.listingsHeader}>
            <View style={s.listingsTitleRow}>
              <Home size={18} color={GREEN} strokeWidth={2.4} />
              <Text style={s.listingsTitle}>
                Active Listings {!loading ? `(${properties.length})` : ''}
              </Text>
            </View>
          </View>

          {loading ? (
            <View style={s.stateBox}>
              <ActivityIndicator size="small" color={GREEN} />
              <Text style={s.stateText}>Loading profile and listings...</Text>
            </View>
          ) : error && !owner ? (
            <View style={s.stateBox}>
              <Award size={26} color="#9CA3AF" />
              <Text style={s.stateText}>{error}</Text>
            </View>
          ) : properties.length === 0 ? (
            <View style={s.stateBox}>
              <Text style={s.stateText}>No active property listings available right now.</Text>
            </View>
          ) : (
            <View style={s.cardsWrap}>
              {properties.map((prop) => (
                <PropertyCard
                  key={prop.id}
                  property={prop}
                  variant="full"
                  onPress={handleOpenProperty}
                />
              ))}
            </View>
          )}
        </View>
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAFC' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.18)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerTitle: {
    flex: 1,
    fontSize: 18,
    fontWeight: '700',
    color: '#FFFFFF',
    textAlign: 'center',
  },
  scroll: { flex: 1 },
  scrollContent: { padding: 16, paddingBottom: 36 },
  profileCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 18,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
    marginBottom: 20,
  },
  profileTopRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  avatarImg: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: '#E5E7EB',
  },
  avatarFallback: {
    width: 72,
    height: 72,
    borderRadius: 36,
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarInitials: { fontSize: 24, fontWeight: '800', color: '#FFFFFF' },
  profileMeta: { flex: 1, gap: 4 },
  name: { fontSize: 20, fontWeight: '800', color: '#111827' },
  badgeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 2 },
  rolePill: {
    backgroundColor: GREEN_LIGHT,
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 10,
  },
  rolePillText: { fontSize: 12, fontWeight: '700', color: GREEN },
  verifiedPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 10,
  },
  verifiedPillText: { fontSize: 12, fontWeight: '700', color: GREEN },
  orgText: { fontSize: 14, fontWeight: '600', color: '#374151', marginTop: 2 },
  subtitleText: { fontSize: 13, color: '#6B7280' },
  infoList: {
    marginTop: 16,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: '#F3F4F6',
    gap: 10,
  },
  infoRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  infoText: { fontSize: 14, color: '#374151', fontWeight: '500', flex: 1 },
  linkText: { color: '#2563EB', textDecorationLine: 'underline' },
  aboutBox: {
    marginTop: 14,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: '#F3F4F6',
  },
  aboutLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: '#111827',
    marginBottom: 6,
  },
  aboutText: { fontSize: 14, color: '#4B5563', lineHeight: 21 },
  actionRow: { flexDirection: 'row', gap: 10, marginTop: 16 },
  actionBtnPrimary: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: GREEN,
    paddingVertical: 12,
    borderRadius: 12,
  },
  actionBtnPrimaryText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
  actionBtnSecondary: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: GREEN_LIGHT,
    paddingVertical: 12,
    borderRadius: 12,
  },
  actionBtnSecondaryText: { color: GREEN, fontSize: 14, fontWeight: '700' },
  listingsSection: { gap: 12 },
  listingsHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  listingsTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  listingsTitle: { fontSize: 17, fontWeight: '800', color: '#111827' },
  stateBox: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 24,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  stateText: { fontSize: 14, color: '#6B7280', textAlign: 'center' },
  cardsWrap: { gap: 14 },
});
