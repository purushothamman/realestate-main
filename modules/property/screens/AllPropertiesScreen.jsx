import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  Image,
  StyleSheet,
  StatusBar,
  Platform,
  ActivityIndicator,
  RefreshControl,
  Alert,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  ArrowLeft,
  Heart,
  MapPin,
  Bed,
  Bath,
  Maximize,
  Home,
  AlertCircle,
  RefreshCw,
} from 'lucide-react-native';
import { API_BASE_URL, getImageUrl, DEFAULT_PROPERTY_IMAGE } from '../../../utils/api';

const formatPrice = (price, listingType) => {
  if (price === null || price === undefined || price === '') return 'Price on request';
  const raw = String(price).trim();
  if (!raw) return 'Price on request';

  let formatted = raw;
  if (!raw.startsWith('₹') && !raw.startsWith('$')) {
    const numeric = Number(raw.replace(/,/g, ''));
    formatted = Number.isFinite(numeric)
      ? `₹${numeric.toLocaleString('en-IN')}`
      : raw;
  }

  if (listingType === 'rent' && !/\/mo/i.test(formatted)) {
    return `${formatted} / month`;
  }
  return formatted;
};

const formatListingType = (property) => {
  const raw = property.listing_type || property.listingType || property.purpose || property.type;
  if (!raw) return 'For Sale';
  const normalized = String(raw).toLowerCase();
  if (normalized === 'rent') return 'For Rent';
  if (normalized === 'sale') return 'For Sale';
  return String(raw);
};

const formatArea = (property) => {
  if (property.area) return String(property.area);
  const sqft = property.area_sqft ?? property.sqft;
  if (sqft === null || sqft === undefined || sqft === '') return 'N/A';
  const numeric = Number(String(sqft).replace(/,/g, ''));
  return Number.isFinite(numeric) ? `${numeric.toLocaleString('en-IN')} sq ft` : `${sqft} sq ft`;
};

const PropertyListCard = ({ property, onPress, onToggleFavorite }) => {
  const [imgError, setImgError] = useState(false);

  const rawImage = property.image || property.imageUrl || property.images?.[0];
  const resolvedImage = !imgError
    ? getImageUrl(rawImage) || DEFAULT_PROPERTY_IMAGE
    : DEFAULT_PROPERTY_IMAGE;

  useEffect(() => {
    setImgError(false);
  }, [rawImage]);

  const title = property.title || property.name || 'Untitled Property';
  const location =
    [property.address, property.city, property.state].filter(Boolean).join(', ') ||
    property.location ||
    'Location not specified';
  const beds = property.bedrooms ?? property.beds ?? 0;
  const baths = property.bathrooms ?? property.baths ?? 0;
  const areaLabel = formatArea(property);
  const priceLabel = formatPrice(
    property.price,
    property.listing_type || property.listingType || property.purpose
  );
  const typeLabel = formatListingType(property);
  const isSoldOrRented = property.status === 'sold' || property.status === 'rented';

  return (
    <View style={styles.card}>
      <TouchableOpacity activeOpacity={0.9} onPress={() => onPress(property)}>
        {/* Large Airbnb-style Thumbnail */}
        <View style={[styles.imageContainer, isSoldOrRented && styles.imageDimmed]}>
          <Image
            source={{ uri: resolvedImage }}
            style={styles.thumbnail}
            resizeMode="cover"
            onError={() => setImgError(true)}
          />

          <View style={styles.typeBadge}>
            <Text style={styles.typeBadgeText}>{typeLabel}</Text>
          </View>

          {isSoldOrRented && (
            <View
              style={[
                styles.statusBadge,
                { backgroundColor: property.status === 'sold' ? '#EF4444' : '#3B82F6' },
              ]}
            >
              <Text style={styles.statusBadgeText}>
                {property.status === 'sold' ? 'Sold' : 'Rented'}
              </Text>
            </View>
          )}
        </View>

        {/* Property Details */}
        <View style={styles.cardBody}>
          <Text style={styles.propertyTitle} numberOfLines={1}>
            {title}
          </Text>

          <View style={styles.locationRow}>
            <MapPin color="#6B7280" size={14} strokeWidth={2} />
            <Text style={styles.locationText} numberOfLines={1}>
              {location}
            </Text>
          </View>

          <View style={styles.specsRow}>
            <View style={styles.specItem}>
              <Bed color="#6B7280" size={15} strokeWidth={2} />
              <Text style={styles.specText}>
                {beds} {Number(beds) === 1 ? 'Bed' : 'Beds'}
              </Text>
            </View>
            <View style={styles.specDot} />
            <View style={styles.specItem}>
              <Bath color="#6B7280" size={15} strokeWidth={2} />
              <Text style={styles.specText}>
                {baths} {Number(baths) === 1 ? 'Bath' : 'Baths'}
              </Text>
            </View>
            <View style={styles.specDot} />
            <View style={styles.specItem}>
              <Maximize color="#6B7280" size={15} strokeWidth={2} />
              <Text style={styles.specText}>{areaLabel}</Text>
            </View>
          </View>

          <Text style={styles.priceText}>{priceLabel}</Text>
        </View>
      </TouchableOpacity>

      {/* Favorite Button (sibling so heart taps never trigger card navigation) */}
      <TouchableOpacity
        style={styles.favoriteButton}
        onPress={() => onToggleFavorite(property.id)}
        activeOpacity={0.85}
        accessibilityLabel={property.isFavorited ? 'Remove from favorites' : 'Save to favorites'}
      >
        <Heart
          color={property.isFavorited ? '#EF4444' : '#374151'}
          size={19}
          strokeWidth={2}
          fill={property.isFavorited ? '#EF4444' : 'none'}
        />
      </TouchableOpacity>
    </View>
  );
};

export default function AllPropertiesScreen({ navigation, onBack, onPropertyClick }) {
  const insets = useSafeAreaInsets();
  const [properties, setProperties] = useState([]);
  const [authToken, setAuthToken] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState(null);

  const loadProperties = useCallback(async ({ refreshing = false } = {}) => {
    try {
      if (refreshing) setIsRefreshing(true);
      else setIsLoading(true);
      setError(null);

      const token = await AsyncStorage.getItem('authToken');
      setAuthToken(token);

      const headers = {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      };

      const requests = [fetch(`${API_BASE_URL}/properties`, { method: 'GET', headers })];
      if (token) {
        requests.push(fetch(`${API_BASE_URL}/properties/favorites`, { method: 'GET', headers }));
      }

      const [propsRes, favsRes] = await Promise.allSettled(requests);

      if (propsRes.status !== 'fulfilled' || !propsRes.value.ok) {
        const statusCode = propsRes.status === 'fulfilled' ? propsRes.value.status : 'Network';
        throw new Error(`Unable to load properties (${statusCode})`);
      }

      const propsData = await propsRes.value.json();
      let list = Array.isArray(propsData?.properties) ? propsData.properties : [];

      if (favsRes && favsRes.status === 'fulfilled' && favsRes.value.ok) {
        const favsData = await favsRes.value.json().catch(() => null);
        if (favsData?.success && Array.isArray(favsData.favorites)) {
          const favIds = new Set(favsData.favorites.map((item) => String(item.id)));
          list = list.map((prop) => ({
            ...prop,
            isFavorited: favIds.has(String(prop.id)) || Boolean(prop.isFavorited),
          }));
        }
      }

      setProperties(list);
    } catch (err) {
      console.error('Error loading all properties:', err);
      setError(err.message || 'Failed to load properties. Please try again.');
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadProperties();
  }, [loadProperties]);

  const toggleFavorite = async (propertyId) => {
    const token = authToken || (await AsyncStorage.getItem('authToken'));
    if (!token) {
      Alert.alert('Login Required', 'Please log in to save favorites.');
      return;
    }

    try {
      const response = await fetch(`${API_BASE_URL}/properties/${propertyId}/favorite`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
      });

      if (!response.ok) {
        throw new Error('Failed to toggle favorite');
      }

      const data = await response.json();
      setProperties((prev) =>
        prev.map((prop) =>
          prop.id === propertyId ? { ...prop, isFavorited: Boolean(data.isFavorited) } : prop
        )
      );
    } catch (err) {
      console.error('Toggle favorite error:', err);
      Alert.alert('Error', 'Failed to update favorite status.');
    }
  };

  const handlePropertyPress = async (property) => {
    const token = authToken || (await AsyncStorage.getItem('authToken'));
    if (token && property?.id) {
      fetch(`${API_BASE_URL}/properties/${property.id}/view`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
      }).catch((err) => console.error('Error tracking view:', err));
    }

    if (onPropertyClick) {
      onPropertyClick(property);
    } else if (navigation?.navigate) {
      navigation.navigate('propertyDetail', { property });
    }
  };

  const handleBack = () => {
    if (onBack) onBack();
    else if (navigation?.goBack) navigation.goBack();
  };

  const headerTopPadding = Math.max(
    insets.top,
    Platform.OS === 'android' ? StatusBar.currentHeight || 0 : 12
  );

  return (
    <View style={styles.container}>
      <StatusBar barStyle="dark-content" backgroundColor="#FFFFFF" />

      {/* Header */}
      <View style={[styles.header, { paddingTop: headerTopPadding }]}>
        <TouchableOpacity
          onPress={handleBack}
          style={styles.backButton}
          activeOpacity={0.7}
          accessibilityLabel="Go back"
        >
          <ArrowLeft color="#111827" size={22} strokeWidth={2.2} />
        </TouchableOpacity>

        <View style={styles.headerTitleWrap}>
          <Text style={styles.headerTitle}>All Properties</Text>
          {!isLoading && !error && (
            <Text style={styles.headerSubtitle}>
              {properties.length} {properties.length === 1 ? 'property' : 'properties'} available
            </Text>
          )}
        </View>

        <View style={styles.headerSpacer} />
      </View>

      {/* Body States */}
      {isLoading ? (
        <View style={styles.centerState}>
          <ActivityIndicator size="large" color="#2D6A4F" />
          <Text style={styles.centerStateText}>Loading properties...</Text>
        </View>
      ) : error ? (
        <View style={styles.centerState}>
          <View style={styles.errorIconCircle}>
            <AlertCircle color="#EF4444" size={32} strokeWidth={2} />
          </View>
          <Text style={styles.stateTitle}>Something went wrong</Text>
          <Text style={styles.centerStateText}>{error}</Text>
          <TouchableOpacity
            style={styles.retryButton}
            onPress={() => loadProperties()}
            activeOpacity={0.85}
          >
            <RefreshCw color="#FFFFFF" size={16} strokeWidth={2.2} />
            <Text style={styles.retryButtonText}>Try Again</Text>
          </TouchableOpacity>
        </View>
      ) : properties.length === 0 ? (
        <View style={styles.centerState}>
          <View style={styles.emptyIconCircle}>
            <Home color="#6B7280" size={32} strokeWidth={1.8} />
          </View>
          <Text style={styles.stateTitle}>No properties available</Text>
          <Text style={styles.centerStateText}>
            Check back soon for new listings in your area.
          </Text>
        </View>
      ) : (
        <FlatList
          data={properties}
          keyExtractor={(item, index) => String(item.id ?? index)}
          renderItem={({ item }) => (
            <PropertyListCard
              property={item}
              onPress={handlePropertyPress}
              onToggleFavorite={toggleFavorite}
            />
          )}
          contentContainerStyle={[
            styles.listContent,
            { paddingBottom: Math.max(insets.bottom + 24, 32) },
          ]}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={isRefreshing}
              onRefresh={() => loadProperties({ refreshing: true })}
              colors={['#2D6A4F']}
              tintColor="#2D6A4F"
            />
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F9FAFB',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 16,
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#E5E7EB',
  },
  backButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#F3F4F6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitleWrap: {
    flex: 1,
    alignItems: 'center',
    paddingHorizontal: 8,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#111827',
  },
  headerSubtitle: {
    fontSize: 12,
    fontWeight: '500',
    color: '#6B7280',
    marginTop: 2,
  },
  headerSpacer: {
    width: 40,
  },
  listContent: {
    paddingHorizontal: 18,
    paddingTop: 18,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    overflow: 'hidden',
    marginBottom: 20,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 3 },
        shadowOpacity: 0.08,
        shadowRadius: 8,
      },
      android: {
        elevation: 3,
      },
    }),
  },
  imageContainer: {
    position: 'relative',
    width: '100%',
    height: 225,
    backgroundColor: '#E5E7EB',
  },
  imageDimmed: {
    opacity: 0.65,
  },
  thumbnail: {
    width: '100%',
    height: '100%',
  },
  typeBadge: {
    position: 'absolute',
    top: 14,
    left: 14,
    backgroundColor: '#2D6A4F',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 12,
  },
  typeBadgeText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '600',
  },
  statusBadge: {
    position: 'absolute',
    bottom: 12,
    left: 14,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
  },
  statusBadgeText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  favoriteButton: {
    position: 'absolute',
    top: 14,
    right: 14,
    zIndex: 10,
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(255, 255, 255, 0.94)',
    alignItems: 'center',
    justifyContent: 'center',
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.14,
        shadowRadius: 4,
      },
      android: {
        elevation: 3,
      },
    }),
  },
  cardBody: {
    padding: 16,
  },
  propertyTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#111827',
    marginBottom: 6,
  },
  locationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginBottom: 12,
  },
  locationText: {
    flex: 1,
    fontSize: 13.5,
    color: '#6B7280',
  },
  specsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
    paddingTop: 10,
    paddingBottom: 12,
    borderTopWidth: 1,
    borderTopColor: '#F3F4F6',
  },
  specItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  specText: {
    fontSize: 13,
    fontWeight: '500',
    color: '#374151',
  },
  specDot: {
    width: 3,
    height: 3,
    borderRadius: 1.5,
    backgroundColor: '#D1D5DB',
  },
  priceText: {
    fontSize: 18,
    fontWeight: '700',
    color: '#2D6A4F',
  },
  centerState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
  },
  errorIconCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: '#FEE2E2',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  emptyIconCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: '#F3F4F6',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  stateTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#111827',
    marginBottom: 6,
    textAlign: 'center',
  },
  centerStateText: {
    fontSize: 14,
    color: '#6B7280',
    textAlign: 'center',
    marginTop: 6,
    lineHeight: 20,
  },
  retryButton: {
    marginTop: 18,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#2D6A4F',
    paddingHorizontal: 20,
    paddingVertical: 11,
    borderRadius: 12,
  },
  retryButtonText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '600',
  },
});
