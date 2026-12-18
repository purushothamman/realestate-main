import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  Image,
  TouchableOpacity,
  StyleSheet,
  Animated,
} from 'react-native';
import {
  Heart,
  MapPin,
  Bed,
  Bath,
  Maximize2,
  Compass,
  Building2,
} from 'lucide-react-native';
import { getImageUrl, DEFAULT_PROPERTY_IMAGE } from '../../../utils/api';
import {
  getListingBadge,
  formatConfigAndTypeLine,
  formatLocationLine,
  getPropertyCardSpecs,
  formatPropertyPrice,
} from '../utils/propertyCardUtils';

export default function PropertyCard({
  property,
  isFavorited = false,
  onPress,
  onToggleFavorite,
  style,
  imageHeight = 175,
  heartScale = 1,
  children,
}) {
  const [imgError, setImgError] = useState(false);

  const rawImage =
    property?.image ||
    property?.imageUrl ||
    property?.primaryImage ||
    (Array.isArray(property?.images)
      ? typeof property.images[0] === 'object' && property.images[0] !== null
        ? property.images[0].url || property.images[0].image_url
        : property.images[0]
      : null);

  useEffect(() => {
    setImgError(false);
  }, [rawImage]);

  const resolvedImage = !imgError
    ? getImageUrl(rawImage) || DEFAULT_PROPERTY_IMAGE
    : DEFAULT_PROPERTY_IMAGE;

  const listingBadge = getListingBadge(property);
  const configTypeLine = formatConfigAndTypeLine(property);
  const title = property?.title || property?.name || 'Untitled Property';
  const locationLine = formatLocationLine(property);
  const specs = getPropertyCardSpecs(property);
  const priceText = formatPropertyPrice(property);

  const isSoldOrRented =
    property?.status === 'sold' || property?.status === 'rented';

  const renderSpecIcon = (iconType) => {
    if (iconType === 'bed') {
      return <Bed size={13} color="#6B7280" strokeWidth={2} />;
    }
    if (iconType === 'bath') {
      return <Bath size={13} color="#6B7280" strokeWidth={2} />;
    }
    if (iconType === 'facing') {
      return <Compass size={13} color="#6B7280" strokeWidth={2} />;
    }
    if (iconType === 'info') {
      return <Building2 size={13} color="#6B7280" strokeWidth={2} />;
    }
    return <Maximize2 size={13} color="#6B7280" strokeWidth={2} />;
  };

  return (
    <View style={[styles.card, style]}>
      <TouchableOpacity
        activeOpacity={0.9}
        onPress={() => onPress?.(property)}
      >
        {/* Property Image + Badges */}
        <View
          style={[
            styles.imageContainer,
            { height: imageHeight },
            isSoldOrRented && styles.imageDimmed,
          ]}
        >
          <Image
            source={{ uri: resolvedImage }}
            style={styles.image}
            resizeMode="cover"
            onError={() => setImgError(true)}
          />

          {/* Listing Badge: For Sale (Green) / For Rent (Blue) */}
          <View
            style={[
              styles.listingBadge,
              { backgroundColor: listingBadge.backgroundColor },
            ]}
          >
            <Text style={styles.listingBadgeText}>{listingBadge.label}</Text>
          </View>

          {/* Sold / Rented Status Pill (if applicable) */}
          {isSoldOrRented && (
            <View
              style={[
                styles.statusBadge,
                {
                  backgroundColor:
                    property.status === 'sold' ? '#EF4444' : '#3B82F6',
                },
              ]}
            >
              <Text style={styles.statusBadgeText}>
                {property.status === 'sold' ? 'Sold' : 'Rented'}
              </Text>
            </View>
          )}
        </View>

        {/* Card Body */}
        <View style={styles.body}>
          {/* 1. Small Muted Uppercase Configuration & Type Line */}
          {!!configTypeLine && (
            <Text style={styles.configTypeText} numberOfLines={1}>
              {configTypeLine}
            </Text>
          )}

          {/* 2. Bold Property Title */}
          <Text style={styles.title} numberOfLines={1}>
            {title}
          </Text>

          {/* 3. Location Line (address/area + city, deduplicated) */}
          {!!locationLine && (
            <View style={styles.locationRow}>
              <MapPin size={13} color="#6B7280" strokeWidth={2} />
              <Text style={styles.locationText} numberOfLines={1}>
                {locationLine}
              </Text>
            </View>
          )}

          {/* 4. Compact Specs Row */}
          {specs.length > 0 && (
            <View style={styles.specsRow}>
              {specs.map((spec, idx) => (
                <React.Fragment key={spec.key}>
                  {idx > 0 && <View style={styles.specDot} />}
                  <View style={styles.specItem}>
                    {renderSpecIcon(spec.icon)}
                    <Text style={styles.specText} numberOfLines={1}>
                      {spec.label}
                    </Text>
                  </View>
                </React.Fragment>
              ))}
            </View>
          )}

          {/* 5. Formatted Price (AED / Legacy INR) */}
          {!!priceText && (
            <Text style={styles.price} numberOfLines={1}>
              {priceText}
            </Text>
          )}

          {/* Optional extra footer content (e.g. saved date in Favorites) */}
          {children}
        </View>
      </TouchableOpacity>

      {/* Favorite Heart Button (sibling so taps never trigger card navigation) */}
      {onToggleFavorite && (
        <Animated.View
          style={[
            styles.favoriteWrapper,
            { transform: [{ scale: heartScale }] },
          ]}
        >
          <TouchableOpacity
            style={styles.favoriteButton}
            activeOpacity={0.85}
            onPress={() => onToggleFavorite(property?.id)}
            accessibilityLabel={
              isFavorited ? 'Remove from favorites' : 'Save to favorites'
            }
          >
            <Heart
              size={17}
              color={isFavorited ? '#EF4444' : '#374151'}
              fill={isFavorited ? '#EF4444' : 'none'}
              strokeWidth={2.2}
            />
          </TouchableOpacity>
        </Animated.View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#F3F4F6',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 3,
    position: 'relative',
  },
  imageContainer: {
    width: '100%',
    backgroundColor: '#E5E7EB',
    position: 'relative',
    overflow: 'hidden',
  },
  imageDimmed: {
    opacity: 0.65,
  },
  image: {
    width: '100%',
    height: '100%',
  },
  listingBadge: {
    position: 'absolute',
    top: 10,
    left: 10,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.18,
    shadowRadius: 3,
    elevation: 2,
  },
  listingBadgeText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  statusBadge: {
    position: 'absolute',
    bottom: 10,
    left: 10,
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 8,
  },
  statusBadgeText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
  },
  favoriteWrapper: {
    position: 'absolute',
    top: 10,
    right: 10,
    zIndex: 10,
  },
  favoriteButton: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(255, 255, 255, 0.94)',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.15,
    shadowRadius: 4,
    elevation: 3,
  },
  body: {
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  configTypeText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#6B7280',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    marginBottom: 3,
  },
  title: {
    fontSize: 16,
    fontWeight: '700',
    color: '#111827',
    marginBottom: 4,
  },
  locationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginBottom: 8,
  },
  locationText: {
    flex: 1,
    fontSize: 12,
    color: '#6B7280',
    fontWeight: '500',
  },
  specsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 8,
  },
  specItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  specText: {
    fontSize: 12,
    color: '#4B5563',
    fontWeight: '600',
  },
  specDot: {
    width: 3,
    height: 3,
    borderRadius: 1.5,
    backgroundColor: '#D1D5DB',
  },
  price: {
    fontSize: 17,
    fontWeight: '800',
    color: '#2D6A4F',
    letterSpacing: -0.2,
  },
});
