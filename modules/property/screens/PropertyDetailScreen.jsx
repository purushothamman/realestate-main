import React, { useState, useEffect, useRef } from 'react';
import {
    View,
    Text,
    ScrollView,
    Image,
    TouchableOpacity,
    StyleSheet,
    Dimensions,
    StatusBar,
    Alert,
    Platform,
    Animated,
    useWindowDimensions,
    FlatList,
    Linking,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LinearGradient } from 'expo-linear-gradient';
import {
    ArrowLeft,
    Heart,
    Share2,
    MapPin,
    Bed,
    Bath,
    Maximize,
    Calendar,
    Car,
    Droplet,
    Flame,
    Wifi,
    Dumbbell,
    Trees,
    ShieldCheck,
    Camera,
    Phone,
    Mail,
    MessageCircle,
    Video,
    Navigation,
    Star,
    Home,
    Flag,
    TrendingUp,
    Award,
    CheckCircle,
    AlertCircle,
    Edit,
    ChevronLeft,
    ChevronRight,
    Building2,
    Compass,
    Layers,
    Check,
    Briefcase,
    Eye,
    KeyRound,
    FileCheck,
    ExternalLink,
    Clock,
} from 'lucide-react-native';
import { API_BASE_URL, getImageUrl, DEFAULT_PROPERTY_IMAGE } from '../../../utils/api';
import { useFavorites } from '../../../context/FavoritesContext';
import {
    getListingBadge,
    resolvePropertyTypeInfo,
    formatConfigAndTypeLine,
    formatLocationLine,
    formatPropertyPrice,
    formatCurrencyPrice,
    formatStandardNumber,
    formatFeatureForDisplay,
    formatEnumLabel,
    formatEmirateLabel,
    getPrimaryAreaInfo,
    isLegacyInrProperty,
    hasUaeLocation,
    isStudioProperty,
    getScenicViews,
    PLOT_SPEC_FEATURE_KEYS,
    COMMERCIAL_SPEC_FEATURE_KEYS,
} from '../utils/propertyCardUtils';

// ─── Responsive Helpers ──────────────────────────────────────────────────────

const BASE_WIDTH = 375;

const scale = (size, min, max) => {
    const { width } = Dimensions.get('window');
    const scaled = (width / BASE_WIDTH) * size;
    if (min !== undefined && scaled < min) return min;
    if (max !== undefined && scaled > max) return max;
    return scaled;
};

const getDeviceClass = (width) => {
    if (width < 480) return 'phone';
    if (width < 768) return 'phablet';
    if (width < 1024) return 'tablet';
    return 'desktop';
};

// ─── Sub-components ──────────────────────────────────────────────────────────

const FeatureChip = ({ icon, label }) => {
    const { width } = useWindowDimensions();
    const isTablet = width >= 768;
    return (
        <View style={[styles.featureChip, isTablet && styles.featureChipTablet]}>
            <View style={styles.featureIconWrapper}>{icon}</View>
            <Text style={[styles.featureChipText, isTablet && styles.featureChipTextTablet]}>
                {label}
            </Text>
        </View>
    );
};

const SpecCard = ({ icon, label, value }) => {
    const scaleAnim = useState(new Animated.Value(0))[0];
    const { width } = useWindowDimensions();
    const isTablet = width >= 768;

    useEffect(() => {
        Animated.spring(scaleAnim, {
            toValue: 1,
            tension: 50,
            friction: 7,
            useNativeDriver: true,
        }).start();
    }, []);

    return (
        <Animated.View
            style={[
                styles.specCard,
                isTablet && styles.specCardTablet,
                { transform: [{ scale: scaleAnim }] },
            ]}
        >
            <View style={styles.specIconContainer}>
                <View style={[styles.specIconCircle, isTablet && styles.specIconCircleTablet]}>
                    {icon}
                </View>
            </View>
            <Text style={[styles.specValue, isTablet && styles.specValueTablet]}>{value}</Text>
            <Text style={[styles.specLabel, isTablet && styles.specLabelTablet]}>{label}</Text>
        </Animated.View>
    );
};

// ─── Image Gallery ────────────────────────────────────────────────────────────

const ImageGallery = ({
    images,
    heroHeight,
    horizontalPad,
    isTablet,
    onBack,
    isSaved,
    onToggleSave,
    topNavInteractive = true,
}) => {
    const [currentIndex, setCurrentIndex] = useState(0);
    const flatListRef = useRef(null);
    const { width } = useWindowDimensions();

    const goNext = () => {
        if (currentIndex < images.length - 1) {
            const next = currentIndex + 1;
            setCurrentIndex(next);
            flatListRef.current?.scrollToIndex({ index: next, animated: true });
        }
    };

    const goPrev = () => {
        if (currentIndex > 0) {
            const prev = currentIndex - 1;
            setCurrentIndex(prev);
            flatListRef.current?.scrollToIndex({ index: prev, animated: true });
        }
    };

    const viewabilityConfig = useRef({
        itemVisiblePercentThreshold: 50,
        minimumViewTime: 100,
    }).current;

    const onViewableItemsChanged = useRef(({ viewableItems }) => {
        if (viewableItems.length > 0) {
            setCurrentIndex(viewableItems[0].index || 0);
        }
    }).current;

    const getItemLayout = (_, index) => ({
        length: width,
        offset: width * index,
        index,
    });

    return (
        <View style={{ height: heroHeight }}>
            <FlatList
                ref={flatListRef}
                data={images}
                horizontal
                pagingEnabled
                showsHorizontalScrollIndicator={false}
                keyExtractor={(_, i) => String(i)}
                getItemLayout={getItemLayout}
                snapToInterval={width}
                snapToAlignment="center"
                decelerationRate="fast"
                viewabilityConfig={viewabilityConfig}
                onViewableItemsChanged={onViewableItemsChanged}
                renderItem={({ item }) => (
                    <View style={{ width, height: heroHeight }}>
                        <Image
                            source={{ uri: item }}
                            style={{ width: '100%', height: '100%' }}
                            resizeMode="cover"
                        />
                        <LinearGradient
                            colors={['rgba(0,0,0,0.55)', 'transparent', 'rgba(0,0,0,0.3)']}
                            style={StyleSheet.absoluteFill}
                        />
                    </View>
                )}
            />

            {/* Top Nav */}
            <View
                style={[styles.topNav, { paddingHorizontal: horizontalPad }]}
                pointerEvents={topNavInteractive ? 'box-none' : 'none'}
            >
                <TouchableOpacity
                    style={styles.navButton}
                    onPress={onBack}
                    activeOpacity={0.8}
                    hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                >
                    <ArrowLeft size={isTablet ? 24 : 22} color="#111827" strokeWidth={2.5} />
                </TouchableOpacity>
                <View style={styles.navCenter}>
                    <View style={styles.homeIconContainer}>
                        <LinearGradient colors={['#2D6A4F', '#1e4d38']} style={styles.homeIconGradient}>
                            <Home size={isTablet ? 20 : 18} color="#fff" strokeWidth={2.5} />
                        </LinearGradient>
                    </View>
                </View>
                <View style={styles.navRight}>
                    <TouchableOpacity
                        style={styles.navButton}
                        onPress={onToggleSave}
                        activeOpacity={0.8}
                    >
                        <Heart
                            size={isTablet ? 24 : 22}
                            color={isSaved ? '#EF4444' : '#111827'}
                            fill={isSaved ? '#EF4444' : 'none'}
                            strokeWidth={2.5}
                        />
                    </TouchableOpacity>
                    <TouchableOpacity style={styles.navButton} activeOpacity={0.8}>
                        <Share2 size={isTablet ? 24 : 22} color="#111827" strokeWidth={2.5} />
                    </TouchableOpacity>
                </View>
            </View>

            {/* Prev / Next arrows */}
            {images.length > 1 && (
                <>
                    {currentIndex > 0 && (
                        <TouchableOpacity style={styles.arrowLeft} onPress={goPrev} activeOpacity={0.8}>
                            <ChevronLeft size={22} color="#fff" strokeWidth={2.5} />
                        </TouchableOpacity>
                    )}
                    {currentIndex < images.length - 1 && (
                        <TouchableOpacity style={styles.arrowRight} onPress={goNext} activeOpacity={0.8}>
                            <ChevronRight size={22} color="#fff" strokeWidth={2.5} />
                        </TouchableOpacity>
                    )}
                </>
            )}

            {/* Dot indicators */}
            {images.length > 1 && (
                <View style={styles.dotsRow}>
                    {images.map((_, i) => (
                        <TouchableOpacity
                            key={i}
                            onPress={() => {
                                setCurrentIndex(i);
                                flatListRef.current?.scrollToIndex({ index: i, animated: true });
                            }}
                            style={[styles.dot, i === currentIndex && styles.dotActive]}
                        />
                    ))}
                </View>
            )}

            {/* Counter badge */}
            <View style={styles.imageCounter}>
                <Camera size={14} color="#fff" strokeWidth={2.5} />
                <Text style={styles.imageCounterText}>
                    {currentIndex + 1} / {images.length}
                </Text>
            </View>
        </View>
    );
};

// ─── Main Screen ─────────────────────────────────────────────────────────────

export default function PropertyDetailScreen({ navigation, onBack, route, user }) {
    const { width, height } = useWindowDimensions();
    const isTablet = width >= 768;
    const isDesktop = width >= 1024;

    const heroHeight = isDesktop
        ? Math.min(height * 0.55, 520)
        : isTablet
            ? Math.min(height * 0.5, 460)
            : Math.min(height * 0.45, 400);

    const horizontalPad = isDesktop ? 48 : isTablet ? 32 : 20;

    const { isFavorited, toggleFavorite } = useFavorites();
    const [scrollY] = useState(new Animated.Value(0));
    const [isStickyActive, setIsStickyActive] = useState(false);
    const isStickyRef = useRef(false);
    const fadeAnim = useState(new Animated.Value(0))[0];
    const slideAnim = useState(new Animated.Value(30))[0];
    const routeProperty = route?.params?.property || {};
    const routePropertyId = routeProperty?.id || routeProperty?.property_id || null;
    const [fullProperty, setFullProperty] = useState(routeProperty);
    const property = fullProperty;
    const propertyId = property.id || property.property_id;
    const isSaved = propertyId ? isFavorited(propertyId) : false;
    const handleToggleFavorite = () => {
        if (propertyId) toggleFavorite(propertyId);
    };
    const userRole = user?.role ? String(user.role).toLowerCase() : null;
    const isBuyer = userRole === 'buyer';
    const canEdit = property?.can_edit;

    // Track scroll threshold so stickyHeader & hero topNav have mutually exclusive touch handling
    useEffect(() => {
        const threshold = Math.max(heroHeight - 90, 120);
        const listenerId = scrollY.addListener(({ value }) => {
            const nextActive = value >= threshold;
            if (nextActive !== isStickyRef.current) {
                isStickyRef.current = nextActive;
                setIsStickyActive(nextActive);
            }
        });
        return () => {
            scrollY.removeListener(listenerId);
        };
    }, [scrollY, heroHeight]);

    useEffect(() => {
        if (routeProperty && Object.keys(routeProperty).length > 0) {
            setFullProperty(routeProperty);
        }
        if (routePropertyId) {
            let cancelled = false;
            (async () => {
                try {
                    const token = await AsyncStorage.getItem('authToken');
                    const res = await fetch(`${API_BASE_URL}/properties/${routePropertyId}`, {
                        headers: token ? { Authorization: `Bearer ${token}` } : {},
                    });
                    if (res.ok && !cancelled) {
                        const data = await res.json();
                        if (data.success && data.property) {
                            setFullProperty((prev) => ({ ...prev, ...data.property }));
                        }
                    }
                } catch (e) { }
            })();
            return () => {
                cancelled = true;
            };
        }
    }, [routePropertyId]);

    useEffect(() => {
        Animated.parallel([
            Animated.timing(fadeAnim, { toValue: 1, duration: 600, useNativeDriver: true }),
            Animated.timing(slideAnim, { toValue: 0, duration: 600, useNativeDriver: true }),
        ]).start();
    }, []);

    const propertyName = property.title || property.name || 'Property';
    const propertyAddress =
        formatLocationLine(property) ||
        [property.address, property.city, property.state].filter(Boolean).join(', ');
    const listingBadge = getListingBadge(property);
    const typeInfo = resolvePropertyTypeInfo(property);
    const configTypeLine = formatConfigAndTypeLine(property);
    const propertyPrice = formatPropertyPrice(property);
    const scenicViews = getScenicViews(property);
    const propertyStatus = property.status || 'active';
    const description = property.description ? String(property.description).trim() : '';

    // Parse features once for both SpecsSection (Plot specs) and FeaturesSection
    let parsedFeatures = [];
    try {
        const rawF = property.features;
        if (rawF) {
            const parsed = typeof rawF === 'string' ? JSON.parse(rawF) : rawF;
            if (Array.isArray(parsed)) parsedFeatures = parsed.filter((f) => f && (f.name || f.feature_name));
        }
    } catch (e) { }

    // Real Listing Owner (Agent or Builder from backend `owner`, with safe fallbacks)
    const listingOwner =
        property.owner ||
        property.agent ||
        route?.params?.agent ||
        property.listingAgent ||
        property.agentDetails ||
        null;

    const ownerId = listingOwner?.id || property.uploaded_by || null;
    const ownerRoleKey = String(
        listingOwner?.role || listingOwner?.type || property.uploaded_by_role || ''
    )
        .trim()
        .toLowerCase();
    const isOwnerBuilder = ownerRoleKey === 'builder';
    const isOwnerAgent = ownerRoleKey === 'agent';
    const ownerName =
        listingOwner?.name ||
        listingOwner?.agent_name ||
        listingOwner?.fullName ||
        (isOwnerBuilder ? 'Property Builder' : isOwnerAgent ? 'Property Agent' : 'Listing Owner');
    const ownerEmail = listingOwner?.email || listingOwner?.agent_email || null;
    const ownerPhone = listingOwner?.phone || listingOwner?.agent_phone || null;
    const ownerImageUrl = getImageUrl(
        listingOwner?.image || listingOwner?.profileImage || listingOwner?.profile_image
    );
    const ownerRoleLabel = isOwnerBuilder
        ? 'Builder'
        : isOwnerAgent
            ? 'Agent'
            : listingOwner?.role
                ? String(listingOwner.role)
                : 'Listing Owner';
    const ownerOrgLabel = isOwnerBuilder
        ? listingOwner?.companyName || null
        : listingOwner?.agencyName || listingOwner?.professionalTitle || null;
    const ownerCity = listingOwner?.city || null;
    const ownerIsVerified = Boolean(listingOwner?.isVerified);
    const ownerInitials =
        String(ownerName || '')
            .trim()
            .split(/\s+/)
            .filter(Boolean)
            .slice(0, 2)
            .map((p) => p[0]?.toUpperCase())
            .join('') || (isOwnerBuilder ? 'BL' : 'AG');

    // Images
    let propertyImages = [];
    if (property.images) {
        try {
            const parsedImages =
                typeof property.images === 'string' ? JSON.parse(property.images) : property.images;
            if (Array.isArray(parsedImages) && parsedImages.length > 0) {
                propertyImages = parsedImages
                    .map((img) => {
                        const path =
                            typeof img === 'object' && img !== null ? img.url || img.image_url : img;
                        return getImageUrl(path);
                    })
                    .filter(Boolean);
            }
        } catch (e) { }
    }
    if (propertyImages.length === 0) {
        const single = property.primaryImage || property.imageUrl || property.image;
        if (single) {
            const url = getImageUrl(single);
            if (url) propertyImages = [url];
        }
    }
    if (propertyImages.length === 0) propertyImages = [DEFAULT_PROPERTY_IMAGE];

    // ── Handlers ──────────────────────────────────────────────────────────────
    const handleBack = () => {
        if (navigation?.goBack) navigation.goBack();
        else if (onBack) onBack();
    };

    const handleOwnerCall = () => {
        if (!ownerPhone) return Alert.alert(ownerRoleLabel, 'Phone number is not available.');
        Linking.openURL(`tel:${ownerPhone}`).catch(() => {
            Alert.alert(`Call ${ownerRoleLabel}`, ownerPhone);
        });
    };
    const handleOwnerEmail = () => {
        if (!ownerEmail) return Alert.alert(ownerRoleLabel, 'Email address is not available.');
        Linking.openURL(`mailto:${ownerEmail}`).catch(() => {
            Alert.alert(`Email ${ownerRoleLabel}`, ownerEmail);
        });
    };
    const handleOwnerChat = () => {
        if (isBuyer) {
            handleMakeOffer();
        } else {
            Alert.alert('Chat', 'Only buyers can start a property inquiry chat.');
        }
    };
    const handleOpenOwnerProfile = () => {
        if (!ownerId) return;
        navigation?.navigate?.('ownerProfile', {
            ownerId,
            owner: {
                id: ownerId,
                name: ownerName,
                email: ownerEmail,
                phone: ownerPhone,
                image: listingOwner?.image || listingOwner?.profileImage || null,
                profileImage: listingOwner?.image || listingOwner?.profileImage || null,
                role: ownerRoleKey || null,
                type: ownerRoleKey || null,
                companyName: listingOwner?.companyName || null,
                agencyName: listingOwner?.agencyName || null,
                professionalTitle: listingOwner?.professionalTitle || null,
                city: ownerCity,
                isVerified: ownerIsVerified,
            },
        });
    };

    const handleMakeOffer = async () => {
        try {
            const prop = route?.params?.property || {};
            const pid = prop.id || prop.property_id;
            if (!pid) return Alert.alert('Error', 'Property information is missing');
            const token = await AsyncStorage.getItem('authToken');
            if (!token) return Alert.alert('Authentication Required', 'Please log in to make an offer');
            const response = await fetch(`${API_BASE_URL}/inquiries/create`, {
                method: 'POST',
                headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    property_id: pid,
                    initial_message: `I am interested in ${propertyName}. I would like to discuss this property with you.`,
                }),
            });
            const data = await response.json();
            if (response.ok && data.success) {
                if (!data.chat_id) return Alert.alert('Error', 'Chat not created properly');
                navigation.navigate('messages', { chatId: data.chat_id, inquiryId: data.inquiry_id });
            } else {
                Alert.alert('Error', data.message || 'Failed to send inquiry');
            }
        } catch (error) {
            Alert.alert('Error', 'Failed to send inquiry. Please try again.');
        }
    };

    const handleReportProperty = () => {
        if (navigation?.navigate) {
            try {
                navigation.navigate('ReportPropertyScreen', {
                    propertyId,
                    propertyName,
                    propertyAddress,
                    propertyPrice,
                    propertyImage: propertyImages[0],
                });
            } catch (error) {
                Alert.alert('Navigation Error', 'Unable to open Report Property screen.', [{ text: 'OK' }]);
            }
        } else {
            Alert.alert('Error', 'Navigation is not available.', [{ text: 'OK' }]);
        }
    };

    const handleScheduleViewing = () => {
        Alert.alert('Schedule Viewing', 'When would you like to schedule a viewing?', [
            { text: 'This Week', onPress: () => Alert.alert('Confirmed', 'Viewing scheduled for this week.') },
            { text: 'Next Week', onPress: () => Alert.alert('Confirmed', 'Viewing scheduled for next week.') },
            { text: 'Choose Date', onPress: () => Alert.alert('Coming Soon', 'Calendar picker coming soon.') },
            { text: 'Cancel', style: 'cancel' },
        ]);
    };

    const handleVirtualTour = () => {
        Alert.alert('Virtual Tour', 'Experience this property in 360° virtual reality', [
            { text: 'Start Tour', onPress: () => Alert.alert('Success', 'Virtual tour is loading...') },
            { text: 'Cancel', style: 'cancel' },
        ]);
    };

    const handleEditProperty = () => {
        navigation.navigate('PropertyEditScreen', {
            property,
            onSaved: (updatedProperty) => {
                if (updatedProperty) setFullProperty((prev) => ({ ...prev, ...updatedProperty }));
            },
        });
    };

    // ── Sticky header opacity ─────────────────────────────────────────────────
    const stickyHeaderOpacity = scrollY.interpolate({
        inputRange: [heroHeight - 80, heroHeight],
        outputRange: [0, 1],
        extrapolate: 'clamp',
    });

    // ── CTA Section (rendered inside scroll) ─────────────────────────────────
    const renderCTA = () => {
        if (!isBuyer && !canEdit) return null;

        return (
            <View style={[styles.ctaSection, { paddingHorizontal: horizontalPad }]}>
                {isBuyer && (
                    <>
                        {property.status === 'sold' || property.status === 'rented' ? (
                            <View style={styles.unavailableContainer}>
                                <AlertCircle color="#DC2626" size={20} />
                                <Text style={styles.unavailableText}>
                                    This property is no longer available
                                </Text>
                            </View>
                        ) : (
                            <>
                                <View style={[styles.ctaRow, isTablet && styles.ctaRowTablet]}>
                                    <TouchableOpacity
                                        style={styles.ctaButtonGreen}
                                        onPress={handleScheduleViewing}
                                        activeOpacity={0.85}
                                    >
                                        <LinearGradient
                                            colors={['#2D6A4F', '#1e4d38']}
                                            style={styles.ctaButtonGradient}
                                        >
                                            <Calendar size={18} color="#fff" strokeWidth={2.5} />
                                            <Text style={[styles.ctaButtonText, isTablet && styles.ctaButtonTextTablet]}>
                                                Schedule Viewing
                                            </Text>
                                        </LinearGradient>
                                    </TouchableOpacity>
                                    <TouchableOpacity
                                        style={styles.ctaButtonDark}
                                        onPress={handleMakeOffer}
                                        activeOpacity={0.85}
                                    >
                                        <LinearGradient
                                            colors={['#111827', '#000000']}
                                            style={styles.ctaButtonGradient}
                                        >
                                            <TrendingUp size={18} color="#fff" strokeWidth={2.5} />
                                            <Text style={[styles.ctaButtonText, isTablet && styles.ctaButtonTextTablet]}>
                                                Make an Offer
                                            </Text>
                                        </LinearGradient>
                                    </TouchableOpacity>
                                </View>
                                <View style={[styles.ctaRow, isTablet && styles.ctaRowTablet]}>
                                    <TouchableOpacity
                                        style={styles.ctaButtonOutline}
                                        onPress={handleVirtualTour}
                                        activeOpacity={0.7}
                                    >
                                        <Video size={isTablet ? 20 : 18} color="#2D6A4F" strokeWidth={2.5} />
                                        <Text style={[styles.ctaButtonOutlineText, isTablet && styles.ctaButtonTextTablet]}>
                                            Virtual Tour
                                        </Text>
                                    </TouchableOpacity>
                                    <TouchableOpacity
                                        style={styles.ctaButtonReport}
                                        onPress={handleReportProperty}
                                        activeOpacity={0.7}
                                    >
                                        <Flag size={isTablet ? 20 : 18} color="#DC2626" strokeWidth={2.5} />
                                        <Text style={[styles.ctaButtonReportText, isTablet && styles.ctaButtonTextTablet]}>
                                            Report
                                        </Text>
                                    </TouchableOpacity>
                                </View>
                            </>
                        )}
                    </>
                )}

                {canEdit && (
                    <TouchableOpacity
                        style={styles.ctaButtonGreen}
                        onPress={handleEditProperty}
                        activeOpacity={0.85}
                    >
                        <LinearGradient
                            colors={['#2D6A4F', '#1e4d38']}
                            style={[styles.ctaButtonGradient, { gap: 8 }]}
                        >
                            <Edit size={20} color="#fff" strokeWidth={2.5} />
                            <Text style={styles.ctaButtonText}>Edit Property Listing</Text>
                        </LinearGradient>
                    </TouchableOpacity>
                )}
            </View>
        );
    };

    return (
        <View style={styles.container}>
            <StatusBar barStyle="dark-content" backgroundColor="#FFFFFF" />

            {/* ── Sticky Header (appears on scroll) ─────────────────────── */}
            <Animated.View
                style={[
                    styles.stickyHeader,
                    {
                        opacity: stickyHeaderOpacity,
                        paddingHorizontal: horizontalPad,
                        elevation: isStickyActive ? 10 : 0,
                    },
                ]}
                pointerEvents={isStickyActive ? 'auto' : 'none'}
            >
                <TouchableOpacity
                    style={styles.stickyBackBtn}
                    onPress={handleBack}
                    activeOpacity={0.8}
                    hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                >
                    <ArrowLeft size={20} color="#111827" strokeWidth={2.5} />
                </TouchableOpacity>
                <Text style={styles.stickyTitle} numberOfLines={1}>
                    {propertyName}
                </Text>
                <TouchableOpacity
                    style={styles.stickyBackBtn}
                    onPress={handleToggleFavorite}
                    activeOpacity={0.8}
                    hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                >
                    <Heart
                        size={20}
                        color={isSaved ? '#EF4444' : '#111827'}
                        fill={isSaved ? '#EF4444' : 'none'}
                        strokeWidth={2.5}
                    />
                </TouchableOpacity>
            </Animated.View>

            {/* ── Main Scroll View ───────────────────────────────────────── */}
            <Animated.ScrollView
                showsVerticalScrollIndicator={false}
                onScroll={Animated.event(
                    [{ nativeEvent: { contentOffset: { y: scrollY } } }],
                    { useNativeDriver: true }
                )}
                scrollEventThrottle={16}
                bounces
            >
                {/* Image Gallery — full bleed, part of scroll */}
                <ImageGallery
                    images={propertyImages}
                    heroHeight={heroHeight}
                    horizontalPad={horizontalPad}
                    isTablet={isTablet}
                    onBack={handleBack}
                    isSaved={isSaved}
                    onToggleSave={handleToggleFavorite}
                    topNavInteractive={!isStickyActive}
                />

                {/* Content */}
                <Animated.View
                    style={[
                        { opacity: fadeAnim, transform: [{ translateY: slideAnim }] },
                        isDesktop && { maxWidth: 1200, alignSelf: 'center', width: '100%' },
                    ]}
                >
                    {isDesktop ? (
                        <View style={styles.desktopLayout}>
                            <View style={styles.desktopLeft}>
                                <PropertyHeader
                                    property={property}
                                    propertyName={propertyName}
                                    propertyAddress={propertyAddress}
                                    propertyPrice={propertyPrice}
                                    propertyStatus={propertyStatus}
                                    listingBadge={listingBadge}
                                    typeInfo={typeInfo}
                                    configTypeLine={configTypeLine}
                                    horizontalPad={horizontalPad}
                                    isTablet={isTablet}
                                    isDesktop={isDesktop}
                                />
                                <SpecsSection
                                    property={property}
                                    typeInfo={typeInfo}
                                    parsedFeatures={parsedFeatures}
                                    horizontalPad={horizontalPad}
                                    isTablet={isTablet}
                                />
                                <CompletionOwnershipSection
                                    property={property}
                                    listingBadge={listingBadge}
                                    horizontalPad={horizontalPad}
                                    isTablet={isTablet}
                                />
                                <PropertyViewsSection
                                    scenicViews={scenicViews}
                                    horizontalPad={horizontalPad}
                                    isTablet={isTablet}
                                />
                                {description ? (
                                    <DescriptionSection
                                        description={description}
                                        horizontalPad={horizontalPad}
                                        isTablet={isTablet}
                                    />
                                ) : null}
                                <FeaturesSection
                                    parsedFeatures={parsedFeatures}
                                    typeInfo={typeInfo}
                                    horizontalPad={horizontalPad}
                                    isTablet={isTablet}
                                />
                            </View>
                            <View style={styles.desktopRight}>
                                <LocationSection
                                    property={property}
                                    propertyAddress={propertyAddress}
                                    propertyImages={propertyImages}
                                    horizontalPad={horizontalPad}
                                    isTablet={isTablet}
                                    width={width}
                                />
                                <AgentSection
                                    ownerInitials={ownerInitials}
                                    ownerName={ownerName}
                                    ownerRoleLabel={ownerRoleLabel}
                                    ownerOrgLabel={ownerOrgLabel}
                                    ownerCity={ownerCity}
                                    ownerImageUrl={ownerImageUrl}
                                    ownerIsVerified={ownerIsVerified}
                                    isOwnerBuilder={isOwnerBuilder}
                                    canOpenProfile={Boolean(ownerId)}
                                    onOpenProfile={handleOpenOwnerProfile}
                                    handleOwnerCall={handleOwnerCall}
                                    handleOwnerEmail={handleOwnerEmail}
                                    handleOwnerChat={handleOwnerChat}
                                    horizontalPad={horizontalPad}
                                    isTablet={isTablet}
                                />
                            </View>
                        </View>
                    ) : (
                        <>
                            <PropertyHeader
                                property={property}
                                propertyName={propertyName}
                                propertyAddress={propertyAddress}
                                propertyPrice={propertyPrice}
                                propertyStatus={propertyStatus}
                                listingBadge={listingBadge}
                                typeInfo={typeInfo}
                                configTypeLine={configTypeLine}
                                horizontalPad={horizontalPad}
                                isTablet={isTablet}
                                isDesktop={isDesktop}
                            />
                            <SpecsSection
                                property={property}
                                typeInfo={typeInfo}
                                parsedFeatures={parsedFeatures}
                                horizontalPad={horizontalPad}
                                isTablet={isTablet}
                            />
                            <CompletionOwnershipSection
                                property={property}
                                listingBadge={listingBadge}
                                horizontalPad={horizontalPad}
                                isTablet={isTablet}
                            />
                            <PropertyViewsSection
                                scenicViews={scenicViews}
                                horizontalPad={horizontalPad}
                                isTablet={isTablet}
                            />
                            {description ? (
                                <DescriptionSection
                                    description={description}
                                    horizontalPad={horizontalPad}
                                    isTablet={isTablet}
                                />
                            ) : null}
                            <FeaturesSection
                                parsedFeatures={parsedFeatures}
                                typeInfo={typeInfo}
                                horizontalPad={horizontalPad}
                                isTablet={isTablet}
                            />
                            <LocationSection
                                property={property}
                                propertyAddress={propertyAddress}
                                propertyImages={propertyImages}
                                horizontalPad={horizontalPad}
                                isTablet={isTablet}
                                width={width}
                            />
                            <AgentSection
                                ownerInitials={ownerInitials}
                                ownerName={ownerName}
                                ownerRoleLabel={ownerRoleLabel}
                                ownerOrgLabel={ownerOrgLabel}
                                ownerCity={ownerCity}
                                ownerImageUrl={ownerImageUrl}
                                ownerIsVerified={ownerIsVerified}
                                isOwnerBuilder={isOwnerBuilder}
                                canOpenProfile={Boolean(ownerId)}
                                onOpenProfile={handleOpenOwnerProfile}
                                handleOwnerCall={handleOwnerCall}
                                handleOwnerEmail={handleOwnerEmail}
                                handleOwnerChat={handleOwnerChat}
                                horizontalPad={horizontalPad}
                                isTablet={isTablet}
                            />
                        </>
                    )}

                    {/* CTA inline — no absolute positioning */}
                    {renderCTA()}

                    {/* Safe-area bottom spacing */}
                    <View style={{ height: Platform.OS === 'ios' ? 40 : 28 }} />
                </Animated.View>
            </Animated.ScrollView>
        </View>
    );
}

// ─── Section Sub-Components ───────────────────────────────────────────────────

function PropertyHeader({
    property,
    propertyName,
    propertyAddress,
    propertyPrice,
    propertyStatus,
    listingBadge,
    typeInfo,
    configTypeLine,
    horizontalPad,
    isTablet,
    isDesktop,
}) {
    const listingColors = listingBadge.isRent
        ? ['#2563EB', '#1D4ED8']
        : ['#2D6A4F', '#1e4d38'];
    const isVerified = Boolean(property.isVerified || property.is_verified);
    const legacyInr = isLegacyInrProperty(property);

    const subtypeLabel = typeInfo?.isCommercial
        ? formatEnumLabel(property.commercial_subtype || property.commercialSubtype)
        : null;
    const typeBadgeLabel =
        typeInfo?.displayName && subtypeLabel
            ? `${typeInfo.displayName} · ${subtypeLabel}`
            : typeInfo?.displayName || null;

    const completionLabel = formatEnumLabel(
        property.completion_status || property.completionStatus
    );
    const ownershipLabel = !listingBadge.isRent
        ? formatEnumLabel(property.ownership_type || property.ownershipType)
        : null;

    const financialPills = [];
    if (!legacyInr) {
        if (listingBadge.isRent) {
            const cheques = parsePositiveNum(
                property.number_of_cheques ?? property.numberOfCheques
            );
            if (cheques !== null) {
                const c = Math.floor(cheques);
                financialPills.push(`${c} ${c === 1 ? 'Cheque' : 'Cheques'}`);
            }
            const depositText = formatCurrencyPrice(
                property.security_deposit_aed ?? property.securityDepositAed,
                'AED'
            );
            if (depositText) financialPills.push(`Deposit: ${depositText}`);

            const agencyFeeText = formatCurrencyPrice(
                property.agency_fee_aed ?? property.agencyFeeAed,
                'AED'
            );
            if (agencyFeeText) financialPills.push(`Agency Fee: ${agencyFeeText}`);
        }

        const serviceCharge = parsePositiveNum(
            property.service_charge_aed_per_sqft_year ?? property.serviceChargeAedPerSqftYear
        );
        if (serviceCharge !== null) {
            financialPills.push(
                `Service Charge: AED ${formatStandardNumber(serviceCharge)}/sq ft/yr`
            );
        }
    }

    return (
        <View style={[styles.propertyHeader, { paddingHorizontal: horizontalPad }]}>
            <View style={styles.badgeRow}>
                <LinearGradient colors={listingColors} style={styles.badgeGreen}>
                    <Text style={[styles.badgeGreenText, isTablet && styles.badgeTextTablet]}>
                        {listingBadge.label}
                    </Text>
                </LinearGradient>
                {typeBadgeLabel ? (
                    <View style={styles.propertyTypeBadge}>
                        <Building2 size={isTablet ? 15 : 13} color="#1F2937" strokeWidth={2.2} />
                        <Text style={[styles.propertyTypeBadgeText, isTablet && styles.badgeTextTablet]}>
                            {typeBadgeLabel}
                        </Text>
                    </View>
                ) : null}
                {completionLabel ? (
                    <View style={styles.completionPillBadge}>
                        <Clock size={12} color="#1D4ED8" strokeWidth={2.3} />
                        <Text style={styles.completionPillText}>{completionLabel}</Text>
                    </View>
                ) : null}
                {ownershipLabel ? (
                    <View style={styles.ownershipPillBadge}>
                        <KeyRound size={12} color="#2D6A4F" strokeWidth={2.3} />
                        <Text style={styles.ownershipPillText}>{ownershipLabel}</Text>
                    </View>
                ) : null}
                {(property.status === 'sold' || property.status === 'rented') && (
                    <View
                        style={[
                            styles.statusBadgeDetail,
                            { backgroundColor: property.status === 'sold' ? '#EF4444' : '#2563EB' },
                        ]}
                    >
                        <Text style={styles.statusBadgeDetailText}>
                            {property.status === 'sold' ? 'Sold' : 'Rented'}
                        </Text>
                    </View>
                )}
                {propertyStatus === 'active' && (
                    <View style={styles.badgeBlue}>
                        <View style={styles.statusDot} />
                        <Text style={[styles.badgeBlueText, isTablet && styles.badgeTextTablet]}>
                            Active
                        </Text>
                    </View>
                )}
                {isVerified && (
                    <View style={styles.verifiedBadge}>
                        <Award size={isTablet ? 16 : 14} color="#2D6A4F" strokeWidth={2} />
                        <Text style={[styles.verifiedText, isTablet && styles.badgeTextTablet]}>Verified</Text>
                    </View>
                )}
            </View>

            {configTypeLine ? (
                <Text style={styles.overviewConfigLine}>{configTypeLine}</Text>
            ) : null}

            <Text
                style={[
                    styles.title,
                    isTablet && styles.titleTablet,
                    isDesktop && styles.titleDesktop,
                ]}
            >
                {propertyName}
            </Text>

            {propertyAddress ? (
                <View style={styles.addressRow}>
                    <View style={styles.addressIconCircle}>
                        <MapPin size={isTablet ? 16 : 14} color="#2D6A4F" strokeWidth={2} />
                    </View>
                    <Text style={[styles.address, isTablet && styles.addressTablet]}>
                        {propertyAddress}
                    </Text>
                </View>
            ) : null}

            {propertyPrice ? (
                <View style={styles.priceContainer}>
                    <Text style={[styles.price, isTablet && styles.priceTablet]}>{propertyPrice}</Text>
                </View>
            ) : null}

            {financialPills.length > 0 ? (
                <View style={styles.financialMetaRow}>
                    {financialPills.map((text, idx) => (
                        <View key={idx} style={styles.financialMetaPill}>
                            <Text style={styles.financialMetaText}>{text}</Text>
                        </View>
                    ))}
                </View>
            ) : null}
        </View>
    );
}

function parsePositiveNum(raw) {
    if (raw === null || raw === undefined || raw === '') return null;
    if (typeof raw === 'number') return Number.isFinite(raw) && raw > 0 ? raw : null;
    const cleaned = String(raw).replace(/sq\s*ft/gi, '').replace(/[^0-9.]/g, '').trim();
    if (!cleaned) return null;
    const num = Number(cleaned);
    return Number.isFinite(num) && num > 0 ? num : null;
}

function SpecsSection({ property, typeInfo, parsedFeatures, horizontalPad, isTablet }) {
    const iconSize = isTablet ? 24 : 20;
    const currentYear = new Date().getFullYear();
    const legacyInr = isLegacyInrProperty(property);
    const fmtInt = (val) => formatStandardNumber(Math.round(val));

    const getRawFeatureVal = (key) => {
        const target = key.toLowerCase();
        const found = (parsedFeatures || []).find(
            (f) => String(f.name || f.feature_name || '').trim().toLowerCase() === target
        );
        if (!found) return null;
        const val = found.value ?? found.feature_value;
        return val !== undefined && val !== null && String(val).trim() !== '' ? String(val).trim() : null;
    };

    const rawYearBuilt = property.year_built ?? property.builtYear ?? property.built_year;
    const validYearBuilt =
        rawYearBuilt !== null &&
        rawYearBuilt !== undefined &&
        rawYearBuilt !== '' &&
        Number.isFinite(Number(rawYearBuilt)) &&
        Number(rawYearBuilt) >= 1800 &&
        Number(rawYearBuilt) <= currentYear
            ? Math.floor(Number(rawYearBuilt))
            : null;

    const maidsRoomRaw = property.maids_room ?? property.maidsRoom;
    const hasMaidsRoom =
        maidsRoomRaw === true ||
        maidsRoomRaw === 1 ||
        maidsRoomRaw === '1' ||
        String(maidsRoomRaw || '').toLowerCase() === 'true';

    const areaInfo = getPrimaryAreaInfo(property);
    const primaryCards = [];
    const detailPills = [];

    if (typeInfo.isPlot) {
        if (areaInfo !== null) {
            primaryCards.push({
                key: 'plot_area',
                icon: <Maximize size={iconSize} color="#2D6A4F" strokeWidth={2.5} />,
                label: 'Plot Area',
                value: `${fmtInt(areaInfo.value)} sq ft`,
            });
        }
        const gfa = parsePositiveNum(getRawFeatureVal('gfa_sqft'));
        if (gfa !== null) {
            primaryCards.push({
                key: 'gfa',
                icon: <Layers size={iconSize} color="#2D6A4F" strokeWidth={2.5} />,
                label: 'GFA',
                value: `${fmtInt(gfa)} sq ft`,
            });
        }
        const zoning = formatEnumLabel(getRawFeatureVal('zoning_type'));
        if (zoning) {
            primaryCards.push({
                key: 'zoning',
                icon: <Trees size={iconSize} color="#2D6A4F" strokeWidth={2.5} />,
                label: 'Zoning',
                value: zoning,
            });
        }
        const facing = String(property.facing || '').trim();
        if (facing) {
            primaryCards.push({
                key: 'facing',
                icon: <Compass size={iconSize} color="#2D6A4F" strokeWidth={2.5} />,
                label: 'Facing',
                value: facing,
            });
        }

        const plotLen = parsePositiveNum(getRawFeatureVal('plot_length_ft'));
        const plotWid = parsePositiveNum(getRawFeatureVal('plot_width_ft'));
        if (plotLen !== null && plotWid !== null) {
            detailPills.push(
                `Dimensions: ${formatStandardNumber(plotLen)} × ${formatStandardNumber(plotWid)} ft`
            );
        } else {
            if (plotLen !== null) detailPills.push(`Length: ${formatStandardNumber(plotLen)} ft`);
            if (plotWid !== null) detailPills.push(`Width: ${formatStandardNumber(plotWid)} ft`);
        }
        const roadWidth = parsePositiveNum(getRawFeatureVal('road_width_ft'));
        if (roadWidth !== null) detailPills.push(`Road Width: ${formatStandardNumber(roadWidth)} ft`);
        const farRatio = getRawFeatureVal('far_ratio');
        if (farRatio) detailPills.push(`FAR Ratio: ${farRatio}`);
        const permittedHeight = getRawFeatureVal('permitted_height');
        if (permittedHeight) detailPills.push(`Permitted Height: ${permittedHeight}`);

        (parsedFeatures || []).forEach((f) => {
            const fk = String(f.name || f.feature_name || '').trim().toLowerCase();
            if (fk === 'boundary_wall' || fk === 'corner_plot') {
                const formatted = formatFeatureForDisplay(f);
                if (formatted) detailPills.push(formatted.fullLabel);
            }
        });
    } else if (typeInfo.isCommercial) {
        const subtypeLabel = formatEnumLabel(property.commercial_subtype || property.commercialSubtype);
        if (subtypeLabel) {
            primaryCards.push({
                key: 'subtype',
                icon: <Briefcase size={iconSize} color="#2D6A4F" strokeWidth={2.5} />,
                label: 'Type',
                value: subtypeLabel,
            });
        }
        if (areaInfo !== null) {
            primaryCards.push({
                key: 'area',
                icon: <Maximize size={iconSize} color="#2D6A4F" strokeWidth={2.5} />,
                label: areaInfo.label,
                value: `${fmtInt(areaInfo.value)} sq ft`,
            });
        }
        const washrooms = parsePositiveNum(property.bathrooms ?? property.baths);
        if (washrooms !== null) {
            primaryCards.push({
                key: 'washrooms',
                icon: <Bath size={iconSize} color="#2D6A4F" strokeWidth={2.5} />,
                label: 'Washrooms',
                value: String(Math.floor(washrooms)),
            });
        }
        if (validYearBuilt !== null) {
            primaryCards.push({
                key: 'built',
                icon: <Calendar size={iconSize} color="#2D6A4F" strokeWidth={2.5} />,
                label: 'Year Built',
                value: String(validYearBuilt),
            });
        }
    } else {
        // Residential (Apartment / Villa) — show only genuine values
        if (typeInfo.key !== 'villa' && isStudioProperty(property)) {
            primaryCards.push({
                key: 'config',
                icon: <Bed size={iconSize} color="#2D6A4F" strokeWidth={2.5} />,
                label: 'Configuration',
                value: 'Studio',
            });
        } else {
            const beds = parsePositiveNum(property.bedrooms ?? property.beds);
            if (beds !== null) {
                primaryCards.push({
                    key: 'bedrooms',
                    icon: <Bed size={iconSize} color="#2D6A4F" strokeWidth={2.5} />,
                    label: 'Bedrooms',
                    value: `${Math.floor(beds)} BR`,
                });
            }
        }
        const baths = parsePositiveNum(property.bathrooms ?? property.baths);
        if (baths !== null) {
            primaryCards.push({
                key: 'bathrooms',
                icon: <Bath size={iconSize} color="#2D6A4F" strokeWidth={2.5} />,
                label: 'Bathrooms',
                value: String(Math.floor(baths)),
            });
        }
        if (areaInfo !== null) {
            primaryCards.push({
                key: 'area',
                icon: <Maximize size={iconSize} color="#2D6A4F" strokeWidth={2.5} />,
                label: areaInfo.label,
                value: `${fmtInt(areaInfo.value)} sq ft`,
            });
        }
        if (typeInfo.key === 'villa') {
            const villaPlot = parsePositiveNum(property.plot_area_sqft ?? property.plotAreaSqft);
            if (villaPlot !== null) {
                primaryCards.push({
                    key: 'plot_area',
                    icon: <Trees size={iconSize} color="#2D6A4F" strokeWidth={2.5} />,
                    label: 'Plot Area',
                    value: `${fmtInt(villaPlot)} sq ft`,
                });
            }
        }
        if (validYearBuilt !== null) {
            primaryCards.push({
                key: 'built',
                icon: <Calendar size={iconSize} color="#2D6A4F" strokeWidth={2.5} />,
                label: 'Year Built',
                value: String(validYearBuilt),
            });
        }
    }

    // Secondary structured spec pills for built properties (Apartment, Villa, Commercial)
    if (!typeInfo.isPlot) {
        if (legacyInr) {
            const carpet = parsePositiveNum(property.carpet_area_sqft ?? property.carpetAreaSqft);
            const builtUp = parsePositiveNum(property.built_up_area_sqft ?? property.builtUpAreaSqft);
            if (carpet !== null) detailPills.push(`Carpet: ${fmtInt(carpet)} sq ft`);
            if (builtUp !== null) detailPills.push(`Built-up: ${fmtInt(builtUp)} sq ft`);
        }

        if (typeInfo.isResidential && property.balconies != null && Number(property.balconies) > 0) {
            const b = Math.floor(Number(property.balconies));
            detailPills.push(`${b} ${b === 1 ? 'Balcony' : 'Balconies'}`);
        }
        if (typeInfo.isResidential && hasMaidsRoom) {
            detailPills.push("Maid's Room");
        }

        const floorNum = property.floor_number ?? property.floorNumber;
        const totalFloors = property.total_floors ?? property.totalFloors;
        if (floorNum !== null && floorNum !== undefined && floorNum !== '') {
            const floorText = Number(floorNum) === 0 ? 'Ground Floor' : `Floor ${floorNum}`;
            detailPills.push(totalFloors ? `${floorText} of ${totalFloors}` : floorText);
        } else if (totalFloors != null && Number(totalFloors) > 0) {
            detailPills.push(`${totalFloors} ${Number(totalFloors) === 1 ? 'Floor' : 'Floors'}`);
        }

        const furnishing = formatEnumLabel(property.furnishing_status || property.furnishingStatus);
        if (furnishing) detailPills.push(furnishing);

        if (legacyInr && !(property.completion_status || property.completionStatus)) {
            const possession = formatEnumLabel(property.possession_status || property.possessionStatus);
            if (possession) detailPills.push(possession);
        }

        if (property.parking_spaces != null && Number(property.parking_spaces) > 0) {
            const p = Math.floor(Number(property.parking_spaces));
            detailPills.push(`${p} Parking`);
        }
        if (property.facing) detailPills.push(`${property.facing} Facing`);

        if (typeInfo.isCommercial) {
            (parsedFeatures || []).forEach((f) => {
                const fk = String(f.name || f.feature_name || '').trim().toLowerCase();
                if (COMMERCIAL_SPEC_FEATURE_KEYS.has(fk)) {
                    const formatted = formatFeatureForDisplay(f);
                    if (formatted) detailPills.push(formatted.fullLabel);
                }
            });
        }
    }

    if (primaryCards.length === 0 && detailPills.length === 0) {
        return null;
    }

    return (
        <View style={[styles.specsSection, { paddingHorizontal: horizontalPad }]}>
            {primaryCards.length > 0 && (
                <View style={styles.specsGrid}>
                    {primaryCards.map((item) => (
                        <SpecCard
                            key={item.key}
                            icon={item.icon}
                            label={item.label}
                            value={item.value}
                        />
                    ))}
                </View>
            )}
            {detailPills.length > 0 && (
                <View style={styles.extraSpecsRow}>
                    {detailPills.map((text, i) => (
                        <View key={i} style={styles.extraSpecPill}>
                            <Layers size={13} color="#2D6A4F" strokeWidth={2.2} />
                            <Text style={styles.extraSpecText}>{text}</Text>
                        </View>
                    ))}
                </View>
            )}
        </View>
    );
}

function CompletionOwnershipSection({ property, listingBadge, horizontalPad, isTablet }) {
    const rawCompletion = String(
        property.completion_status || property.completionStatus || ''
    )
        .trim()
        .toLowerCase();
    const completionLabel = formatEnumLabel(rawCompletion);
    const isOffPlan = rawCompletion === 'off_plan';
    const handoverDate = isOffPlan
        ? String(property.handover_date || property.handoverDate || '').trim()
        : '';
    const paymentPlan = isOffPlan
        ? String(property.payment_plan || property.paymentPlan || '').trim()
        : '';
    const ownershipLabel = !listingBadge.isRent
        ? formatEnumLabel(property.ownership_type || property.ownershipType)
        : null;
    const reraPermit = String(
        property.rera_permit_number || property.reraPermitNumber || ''
    ).trim();
    const trakheesiUrl = String(
        property.trakheesi_qr_url || property.trakheesiQrUrl || ''
    ).trim();

    const rows = [];
    if (completionLabel) {
        rows.push({ key: 'completion', label: 'Completion Status', value: completionLabel });
    }
    if (handoverDate) {
        rows.push({ key: 'handover', label: 'Handover Date', value: handoverDate });
    }
    if (paymentPlan) {
        rows.push({ key: 'payment_plan', label: 'Payment Plan', value: paymentPlan });
    }
    if (ownershipLabel) {
        rows.push({ key: 'ownership', label: 'Ownership Type', value: ownershipLabel });
    }
    if (reraPermit) {
        rows.push({ key: 'rera', label: 'RERA Permit No.', value: reraPermit });
    }

    if (rows.length === 0 && !trakheesiUrl) return null;

    const isHttpUrl = /^https?:\/\//i.test(trakheesiUrl);
    const sectionHeading =
        reraPermit || trakheesiUrl
            ? 'Completion, Ownership & Regulatory'
            : 'Completion & Ownership';

    return (
        <View style={[styles.section, { paddingHorizontal: horizontalPad }]}>
            <View style={styles.sectionHeader}>
                <Text style={[styles.sectionTitle, isTablet && styles.sectionTitleTablet]}>
                    {sectionHeading}
                </Text>
                <View style={styles.sectionDivider} />
            </View>

            {rows.length > 0 && (
                <View style={styles.infoGrid}>
                    {rows.map((row) => (
                        <View key={row.key} style={styles.infoTile}>
                            <Text style={styles.infoTileLabel}>{row.label}</Text>
                            <Text style={styles.infoTileValue}>{row.value}</Text>
                        </View>
                    ))}
                </View>
            )}

            {trakheesiUrl ? (
                isHttpUrl ? (
                    <TouchableOpacity
                        style={styles.trakheesiRow}
                        activeOpacity={0.75}
                        onPress={() =>
                            Linking.openURL(trakheesiUrl).catch(() =>
                                Alert.alert('Trakheesi Verification', trakheesiUrl)
                            )
                        }
                    >
                        <View style={styles.trakheesiLeft}>
                            <FileCheck size={17} color="#2D6A4F" strokeWidth={2.3} />
                            <View style={{ flex: 1 }}>
                                <Text style={styles.trakheesiTitle}>Trakheesi Verification</Text>
                                <Text style={styles.trakheesiSub} numberOfLines={1}>
                                    {trakheesiUrl}
                                </Text>
                            </View>
                        </View>
                        <ExternalLink size={16} color="#2D6A4F" strokeWidth={2.3} />
                    </TouchableOpacity>
                ) : (
                    <View style={styles.trakheesiRow}>
                        <View style={styles.trakheesiLeft}>
                            <FileCheck size={17} color="#2D6A4F" strokeWidth={2.3} />
                            <View style={{ flex: 1 }}>
                                <Text style={styles.trakheesiTitle}>Trakheesi Info</Text>
                                <Text style={styles.trakheesiSub}>{trakheesiUrl}</Text>
                            </View>
                        </View>
                    </View>
                )
            ) : null}
        </View>
    );
}

function PropertyViewsSection({ scenicViews, horizontalPad, isTablet }) {
    if (!Array.isArray(scenicViews) || scenicViews.length === 0) {
        return null;
    }

    return (
        <View style={[styles.section, { paddingHorizontal: horizontalPad }]}>
            <View style={styles.sectionHeader}>
                <Text style={[styles.sectionTitle, isTablet && styles.sectionTitleTablet]}>
                    Property Views
                </Text>
                <View style={styles.sectionDivider} />
            </View>
            <View style={styles.featuresGrid}>
                {scenicViews.map((viewLabel, idx) => (
                    <FeatureChip
                        key={`${viewLabel}-${idx}`}
                        icon={<Eye size={15} color="#2D6A4F" strokeWidth={2.4} />}
                        label={viewLabel}
                    />
                ))}
            </View>
        </View>
    );
}

function DescriptionSection({ description, horizontalPad, isTablet }) {
    const [expanded, setExpanded] = useState(false);
    const TRUNCATE = 180;
    const shouldTruncate = description.length > TRUNCATE;

    return (
        <View style={[styles.section, { paddingHorizontal: horizontalPad }]}>
            <View style={styles.sectionHeader}>
                <Text style={[styles.sectionTitle, isTablet && styles.sectionTitleTablet]}>
                    Description
                </Text>
                <View style={styles.sectionDivider} />
            </View>
            <Text style={[styles.description, isTablet && styles.descriptionTablet]}>
                {shouldTruncate && !expanded
                    ? description.slice(0, TRUNCATE) + '…'
                    : description}
            </Text>
            {shouldTruncate && (
                <TouchableOpacity
                    onPress={() => setExpanded(!expanded)}
                    style={styles.readMoreBtn}
                    activeOpacity={0.7}
                >
                    <Text style={styles.readMoreText}>
                        {expanded ? 'Show Less' : 'Read More'}
                    </Text>
                </TouchableOpacity>
            )}
        </View>
    );
}

function FeaturesSection({ parsedFeatures, typeInfo, horizontalPad, isTablet }) {
    const iconMap = {
        pool: <Droplet size={15} color="#2D6A4F" strokeWidth={2.5} />,
        garage: <Car size={15} color="#2D6A4F" strokeWidth={2.5} />,
        parking: <Car size={15} color="#2D6A4F" strokeWidth={2.5} />,
        fireplace: <Flame size={15} color="#2D6A4F" strokeWidth={2.5} />,
        wifi: <Wifi size={15} color="#2D6A4F" strokeWidth={2.5} />,
        internet: <Wifi size={15} color="#2D6A4F" strokeWidth={2.5} />,
        gym: <Dumbbell size={15} color="#2D6A4F" strokeWidth={2.5} />,
        garden: <Trees size={15} color="#2D6A4F" strokeWidth={2.5} />,
        security: <ShieldCheck size={15} color="#2D6A4F" strokeWidth={2.5} />,
        theater: <Video size={15} color="#2D6A4F" strokeWidth={2.5} />,
        home: <Home size={15} color="#2D6A4F" strokeWidth={2.5} />,
    };
    const getIcon = (key, isBoolean) => {
        const lower = (key || '').toLowerCase();
        for (const k of Object.keys(iconMap)) {
            if (lower.includes(k)) return iconMap[k];
        }
        return isBoolean ? (
            <Check size={15} color="#2D6A4F" strokeWidth={3} />
        ) : (
            <CheckCircle size={15} color="#2D6A4F" strokeWidth={2.5} />
        );
    };

    const excludedKeys = typeInfo?.isPlot
        ? PLOT_SPEC_FEATURE_KEYS
        : typeInfo?.isCommercial
            ? COMMERCIAL_SPEC_FEATURE_KEYS
            : null;

    const displayFeatures = (parsedFeatures || [])
        .filter((f) => {
            if (!excludedKeys) return true;
            const k = String(f?.name || f?.feature_name || '').trim().toLowerCase();
            return !excludedKeys.has(k);
        })
        .map((feature) => formatFeatureForDisplay(feature))
        .filter(Boolean);

    return (
        <View style={[styles.featuresSection, { paddingHorizontal: horizontalPad }]}>
            <View style={styles.sectionHeader}>
                <Text style={[styles.sectionTitle, isTablet && styles.sectionTitleTablet]}>
                    Amenities & Features
                </Text>
                <View style={styles.sectionDivider} />
            </View>
            <View style={styles.featuresGrid}>
                {displayFeatures.length > 0 ? (
                    displayFeatures.map((feature, idx) => (
                        <FeatureChip
                            key={`${feature.key}-${idx}`}
                            icon={getIcon(feature.key, feature.isBoolean)}
                            label={feature.fullLabel}
                        />
                    ))
                ) : (
                    <Text
                        style={{
                            color: '#9CA3AF',
                            fontSize: isTablet ? 16 : 14,
                            paddingVertical: 8,
                        }}
                    >
                        No amenities listed for this property.
                    </Text>
                )}
            </View>
        </View>
    );
}

function LocationSection({ property = {}, propertyAddress, propertyImages, horizontalPad, isTablet, width }) {
    const mapHeight = isTablet ? 280 : 200;
    const legacyInr = isLegacyInrProperty(property);
    const uaeLoc = hasUaeLocation(property) && !legacyInr;

    const locationRows = [];
    if (uaeLoc) {
        const emirateLabel = formatEmirateLabel(property.emirateLabel || property.emirate);
        const community = String(property.community || '').trim();
        const building = String(property.building_name || property.buildingName || '').trim();
        const streetAddress = String(property.address || '').trim();
        const makani = String(property.makani_number || property.makaniNumber || '').trim();

        if (community) locationRows.push({ key: 'community', label: 'Community', value: community });
        if (building) locationRows.push({ key: 'building', label: 'Building / Tower', value: building });
        if (emirateLabel) locationRows.push({ key: 'emirate', label: 'Emirate', value: emirateLabel });
        if (streetAddress) locationRows.push({ key: 'address', label: 'Address', value: streetAddress });
        if (makani) locationRows.push({ key: 'makani', label: 'Makani Number', value: makani });
    } else {
        const streetAddress = String(property.address || '').trim();
        const city = String(property.city || '').trim();
        const state = String(property.state || '').trim();
        const pincode = String(property.pincode || '').trim();

        if (streetAddress) locationRows.push({ key: 'address', label: 'Address', value: streetAddress });
        if (city) locationRows.push({ key: 'city', label: 'City', value: city });
        if (state) locationRows.push({ key: 'state', label: 'State', value: state });
        if (pincode) locationRows.push({ key: 'pincode', label: 'Pincode', value: pincode });
    }

    return (
        <View style={[styles.section, { paddingHorizontal: horizontalPad }]}>
            <View style={styles.locationHeader}>
                <View style={[styles.sectionHeader, { flex: 1, marginBottom: 0 }]}>
                    <Text style={[styles.sectionTitle, isTablet && styles.sectionTitleTablet]}>
                        Location
                    </Text>
                    <View style={styles.sectionDivider} />
                </View>
                <TouchableOpacity style={styles.directionsButton} activeOpacity={0.7}>
                    <Navigation size={isTablet ? 18 : 16} color="#2D6A4F" strokeWidth={2.5} />
                    <Text style={[styles.directionsText, isTablet && styles.directionsTextTablet]}>
                        Get Directions
                    </Text>
                </TouchableOpacity>
            </View>

            {locationRows.length > 0 && (
                <View style={styles.infoGrid}>
                    {locationRows.map((row) => (
                        <View key={row.key} style={styles.infoTile}>
                            <Text style={styles.infoTileLabel}>{row.label}</Text>
                            <Text style={styles.infoTileValue}>{row.value}</Text>
                        </View>
                    ))}
                </View>
            )}

            <View style={[styles.mapPlaceholder, { height: mapHeight, marginTop: 16 }]}>
                <Image
                    source={{ uri: propertyImages[0] }}
                    style={styles.mapImage}
                    blurRadius={10}
                />
                <LinearGradient
                    colors={['rgba(0,0,0,0.3)', 'rgba(0,0,0,0.6)']}
                    style={styles.mapOverlay}
                >
                    <View style={[styles.mapLabel, { maxWidth: width - horizontalPad * 2 - 40 }]}>
                        <MapPin size={isTablet ? 22 : 20} color="#2D6A4F" strokeWidth={2.5} />
                        <Text
                            style={[styles.mapLabelText, isTablet && styles.mapLabelTextTablet]}
                            numberOfLines={1}
                        >
                            {propertyAddress}
                        </Text>
                    </View>
                </LinearGradient>
            </View>

            <View style={styles.scoreGrid}>
                {[
                    { value: '9.5', label: 'Walkability' },
                    { value: '8.7', label: 'Transit' },
                    { value: '9.2', label: 'Schools' },
                ].map((s) => (
                    <View
                        key={s.label}
                        style={[styles.scoreCard, isTablet && styles.scoreCardTablet]}
                    >
                        <View
                            style={[styles.scoreCircle, isTablet && styles.scoreCircleTablet]}
                        >
                            <Text
                                style={[
                                    styles.scoreValue,
                                    isTablet && styles.scoreValueTablet,
                                ]}
                            >
                                {s.value}
                            </Text>
                        </View>
                        <Text
                            style={[styles.scoreLabel, isTablet && styles.scoreLabelTablet]}
                        >
                            {s.label}
                        </Text>
                    </View>
                ))}
            </View>
        </View>
    );
}

function AgentSection({
    ownerInitials,
    ownerName,
    ownerRoleLabel,
    ownerOrgLabel,
    ownerCity,
    ownerImageUrl,
    ownerIsVerified,
    isOwnerBuilder,
    canOpenProfile,
    onOpenProfile,
    handleOwnerCall,
    handleOwnerEmail,
    handleOwnerChat,
    horizontalPad,
    isTablet,
}) {
    const [imgError, setImgError] = useState(false);

    useEffect(() => {
        setImgError(false);
    }, [ownerImageUrl]);

    const showAvatarPhoto = Boolean(ownerImageUrl) && !imgError;
    const secondaryLine = [ownerOrgLabel, ownerCity].filter(Boolean).join(' · ');

    return (
        <View style={[styles.agentSection, { paddingHorizontal: horizontalPad }]}>
            <View style={styles.sectionHeader}>
                <Text style={[styles.sectionTitle, isTablet && styles.sectionTitleTablet]}>
                    {isOwnerBuilder ? 'Contact Builder' : 'Contact Agent'}
                </Text>
                <View style={styles.sectionDivider} />
            </View>
            <View style={styles.agentCard}>
                <TouchableOpacity
                    style={styles.agentHeader}
                    activeOpacity={canOpenProfile ? 0.75 : 1}
                    disabled={!canOpenProfile}
                    onPress={onOpenProfile}
                >
                    {showAvatarPhoto ? (
                        <Image
                            source={{ uri: ownerImageUrl }}
                            style={[styles.agentAvatarImage, isTablet && styles.agentAvatarTablet]}
                            onError={() => setImgError(true)}
                        />
                    ) : (
                        <LinearGradient
                            colors={['#2D6A4F', '#1e4d38']}
                            style={[styles.agentAvatar, isTablet && styles.agentAvatarTablet]}
                        >
                            <Text
                                style={[
                                    styles.agentInitials,
                                    isTablet && styles.agentInitialsTablet,
                                ]}
                            >
                                {ownerInitials}
                            </Text>
                        </LinearGradient>
                    )}
                    <View style={styles.agentInfo}>
                        <Text style={[styles.agentName, isTablet && styles.agentNameTablet]} numberOfLines={1}>
                            {ownerName}
                        </Text>
                        <View style={styles.ownerRoleRow}>
                            <View style={styles.ownerRolePill}>
                                <Text style={styles.ownerRolePillText}>{ownerRoleLabel}</Text>
                            </View>
                            {ownerIsVerified && (
                                <View style={styles.ownerVerifiedPill}>
                                    <CheckCircle size={12} color="#2D6A4F" strokeWidth={2.5} />
                                    <Text style={styles.ownerVerifiedText}>Verified</Text>
                                </View>
                            )}
                        </View>
                        {secondaryLine ? (
                            <Text style={[styles.agentRole, isTablet && styles.agentRoleTablet]} numberOfLines={1}>
                                {secondaryLine}
                            </Text>
                        ) : null}
                        {canOpenProfile && (
                            <Text style={styles.viewProfileHint}>Tap to view profile</Text>
                        )}
                    </View>
                    {canOpenProfile && (
                        <View style={styles.ownerChevronWrap}>
                            <ChevronRight size={20} color="#6B7280" strokeWidth={2.2} />
                        </View>
                    )}
                </TouchableOpacity>
                <View style={styles.contactButtons}>
                    {[
                        {
                            label: 'Call',
                            icon: (
                                <Phone
                                    size={isTablet ? 20 : 18}
                                    color="#2D6A4F"
                                    strokeWidth={2.5}
                                />
                            ),
                            onPress: handleOwnerCall,
                        },
                        {
                            label: 'Email',
                            icon: (
                                <Mail
                                    size={isTablet ? 20 : 18}
                                    color="#2D6A4F"
                                    strokeWidth={2.5}
                                />
                            ),
                            onPress: handleOwnerEmail,
                        },
                        {
                            label: 'Chat',
                            icon: (
                                <MessageCircle
                                    size={isTablet ? 20 : 18}
                                    color="#2D6A4F"
                                    strokeWidth={2.5}
                                />
                            ),
                            onPress: handleOwnerChat,
                        },
                    ].map(({ label, icon, onPress }) => (
                        <TouchableOpacity
                            key={label}
                            style={[
                                styles.contactButton,
                                isTablet && styles.contactButtonTablet,
                            ]}
                            activeOpacity={0.7}
                            onPress={onPress}
                        >
                            <View
                                style={[
                                    styles.contactIconCircle,
                                    isTablet && styles.contactIconCircleTablet,
                                ]}
                            >
                                {icon}
                            </View>
                            <Text
                                style={[
                                    styles.contactButtonText,
                                    isTablet && styles.contactButtonTextTablet,
                                ]}
                            >
                                {label}
                            </Text>
                        </TouchableOpacity>
                    ))}
                </View>
            </View>
        </View>
    );
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: '#F9FAFB' },

    // Sticky Header
    stickyHeader: {
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        zIndex: 100,
        backgroundColor: '#FFFFFF',
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingTop: 12,
        paddingBottom: 12,
        borderBottomWidth: 1,
        borderBottomColor: '#E5E7EB',
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.08,
        shadowRadius: 8,
    },
    stickyBackBtn: {
        width: 40,
        height: 40,
        borderRadius: 20,
        backgroundColor: '#F3F4F6',
        justifyContent: 'center',
        alignItems: 'center',
    },
    stickyTitle: {
        flex: 1,
        fontSize: 16,
        fontWeight: '700',
        color: '#111827',
        textAlign: 'center',
        marginHorizontal: 12,
    },

    // Top Nav (over hero)
    topNav: {
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        paddingTop: 16,
        paddingBottom: 16,
        zIndex: 10,
    },
    navButton: {
        width: 44,
        height: 44,
        borderRadius: 22,
        backgroundColor: 'rgba(255,255,255,0.95)',
        justifyContent: 'center',
        alignItems: 'center',
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.15,
        shadowRadius: 8,
        elevation: 5,
    },
    navCenter: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    homeIconContainer: {
        borderRadius: 10,
        overflow: 'hidden',
        shadowColor: '#2D6A4F',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.3,
        shadowRadius: 8,
        elevation: 5,
    },
    homeIconGradient: { width: 36, height: 36, justifyContent: 'center', alignItems: 'center' },
    navRight: { flexDirection: 'row', gap: 10 },

    // Gallery arrows
    arrowLeft: {
        position: 'absolute',
        left: 16,
        top: '50%',
        marginTop: -20,
        width: 40,
        height: 40,
        borderRadius: 20,
        backgroundColor: 'rgba(0,0,0,0.45)',
        justifyContent: 'center',
        alignItems: 'center',
        zIndex: 10,
    },
    arrowRight: {
        position: 'absolute',
        right: 16,
        top: '50%',
        marginTop: -20,
        width: 40,
        height: 40,
        borderRadius: 20,
        backgroundColor: 'rgba(0,0,0,0.45)',
        justifyContent: 'center',
        alignItems: 'center',
        zIndex: 10,
    },

    // Dot indicators
    dotsRow: {
        position: 'absolute',
        bottom: 16,
        left: 0,
        right: 0,
        flexDirection: 'row',
        justifyContent: 'center',
        alignItems: 'center',
        gap: 6,
        zIndex: 10,
    },
    dot: {
        width: 7,
        height: 7,
        borderRadius: 4,
        backgroundColor: 'rgba(255,255,255,0.5)',
    },
    dotActive: {
        backgroundColor: '#fff',
        width: 20,
    },

    // Image Counter
    imageCounter: {
        position: 'absolute',
        bottom: 16,
        right: 20,
        backgroundColor: 'rgba(0,0,0,0.7)',
        paddingHorizontal: 12,
        paddingVertical: 6,
        borderRadius: 20,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 5,
        zIndex: 10,
    },
    imageCounterText: { color: '#FFF', fontSize: 13, fontWeight: '700' },

    // Desktop layout
    desktopLayout: {
        flexDirection: 'row',
        gap: 0,
        alignItems: 'flex-start',
    },
    desktopLeft: { flex: 1.4 },
    desktopRight: { flex: 1, borderLeftWidth: 1, borderLeftColor: '#F3F4F6' },

    // Property Header
    propertyHeader: {
        backgroundColor: '#FFFFFF',
        paddingTop: 24,
        paddingBottom: 24,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 1 },
        shadowOpacity: 0.06,
        shadowRadius: 4,
        elevation: 2,
    },
    badgeRow: { flexDirection: 'row', gap: 8, marginBottom: 16, flexWrap: 'wrap' },
    badgeGreen: {
        paddingHorizontal: 14,
        paddingVertical: 7,
        borderRadius: 14,
    },
    badgeGreenText: { color: '#FFF', fontSize: 12, fontWeight: '700', letterSpacing: 0.5 },
    badgeTextTablet: { fontSize: 14 },
    propertyTypeBadge: {
        backgroundColor: '#F3F4F6',
        paddingHorizontal: 12,
        paddingVertical: 7,
        borderRadius: 14,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 5,
        borderWidth: 1,
        borderColor: '#E5E7EB',
    },
    propertyTypeBadgeText: {
        color: '#1F2937',
        fontSize: 12,
        fontWeight: '700',
        letterSpacing: 0.3,
    },
    badgeBlue: {
        backgroundColor: '#E8F5E9',
        paddingHorizontal: 14,
        paddingVertical: 7,
        borderRadius: 14,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
    },
    statusDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#2D6A4F' },
    badgeBlueText: { color: '#2D6A4F', fontSize: 12, fontWeight: '700', letterSpacing: 0.5 },
    verifiedBadge: {
        backgroundColor: 'rgba(45,106,79,0.1)',
        paddingHorizontal: 12,
        paddingVertical: 7,
        borderRadius: 14,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
    },
    verifiedText: { color: '#2D6A4F', fontSize: 12, fontWeight: '700', letterSpacing: 0.5 },
    completionPillBadge: {
        backgroundColor: '#EFF6FF',
        paddingHorizontal: 11,
        paddingVertical: 7,
        borderRadius: 14,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 5,
        borderWidth: 1,
        borderColor: '#BFDBFE',
    },
    completionPillText: { color: '#1D4ED8', fontSize: 12, fontWeight: '700' },
    ownershipPillBadge: {
        backgroundColor: '#ECFDF5',
        paddingHorizontal: 11,
        paddingVertical: 7,
        borderRadius: 14,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 5,
        borderWidth: 1,
        borderColor: '#A7F3D0',
    },
    ownershipPillText: { color: '#2D6A4F', fontSize: 12, fontWeight: '700' },
    overviewConfigLine: {
        fontSize: 12,
        fontWeight: '700',
        color: '#6B7280',
        letterSpacing: 0.7,
        textTransform: 'uppercase',
        marginBottom: 4,
    },
    financialMetaRow: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: 8,
        marginTop: 12,
    },
    financialMetaPill: {
        backgroundColor: '#F3F4F6',
        paddingHorizontal: 11,
        paddingVertical: 6,
        borderRadius: 10,
        borderWidth: 1,
        borderColor: '#E5E7EB',
    },
    financialMetaText: {
        fontSize: 12.5,
        fontWeight: '600',
        color: '#374151',
    },
    infoGrid: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: 10,
        marginTop: 12,
    },
    infoTile: {
        flexGrow: 1,
        flexBasis: '46%',
        minWidth: 140,
        backgroundColor: '#F9FAFB',
        borderRadius: 14,
        paddingHorizontal: 14,
        paddingVertical: 11,
        borderWidth: 1,
        borderColor: '#E5E7EB',
    },
    infoTileLabel: {
        fontSize: 11.5,
        fontWeight: '600',
        color: '#6B7280',
        marginBottom: 3,
    },
    infoTileValue: {
        fontSize: 14,
        fontWeight: '700',
        color: '#111827',
    },
    trakheesiRow: {
        marginTop: 12,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        backgroundColor: '#ECFDF5',
        borderRadius: 14,
        paddingHorizontal: 14,
        paddingVertical: 12,
        borderWidth: 1,
        borderColor: '#A7F3D0',
        gap: 10,
    },
    trakheesiLeft: {
        flex: 1,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
    },
    trakheesiTitle: {
        fontSize: 13.5,
        fontWeight: '700',
        color: '#1F2937',
    },
    trakheesiSub: {
        fontSize: 12,
        color: '#2D6A4F',
        marginTop: 2,
    },
    title: {
        fontSize: 24,
        fontWeight: '800',
        color: '#111827',
        marginBottom: 10,
        letterSpacing: -0.5,
        lineHeight: 32,
    },
    titleTablet: { fontSize: 30, lineHeight: 38 },
    titleDesktop: { fontSize: 34, lineHeight: 42 },
    addressRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, marginBottom: 16 },
    addressIconCircle: {
        width: 28,
        height: 28,
        borderRadius: 14,
        backgroundColor: 'rgba(45,106,79,0.1)',
        justifyContent: 'center',
        alignItems: 'center',
        flexShrink: 0,
    },
    address: { flex: 1, fontSize: 14, color: '#6B7280', lineHeight: 22, fontWeight: '500' },
    addressTablet: { fontSize: 16, lineHeight: 24 },
    priceContainer: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: 8,
    },
    price: { fontSize: 32, fontWeight: '900', color: '#2D6A4F', letterSpacing: -1 },
    priceTablet: { fontSize: 40 },
    priceTag: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: 'rgba(16,185,129,0.1)',
        paddingHorizontal: 10,
        paddingVertical: 6,
        borderRadius: 12,
        gap: 4,
    },
    priceChange: { fontSize: 13, fontWeight: '700', color: '#10b981' },
    priceChangeTablet: { fontSize: 15 },

    // Specs
    specsSection: {
        paddingVertical: 20,
        backgroundColor: '#F9FAFB',
        borderTopWidth: 1,
        borderTopColor: '#F3F4F6',
    },
    specsGrid: { flexDirection: 'row', gap: 10, flexWrap: 'wrap' },
    specCard: {
        flexGrow: 1,
        flexBasis: '22%',
        minWidth: 78,
        backgroundColor: '#FFFFFF',
        borderRadius: 16,
        padding: 14,
        borderWidth: 1.5,
        borderColor: '#E5E7EB',
        alignItems: 'center',
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.05,
        shadowRadius: 6,
        elevation: 3,
    },
    extraSpecsRow: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: 8,
        marginTop: 12,
    },
    extraSpecPill: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        backgroundColor: '#FFFFFF',
        paddingHorizontal: 12,
        paddingVertical: 7,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: '#E5E7EB',
    },
    extraSpecText: {
        fontSize: 12.5,
        fontWeight: '600',
        color: '#374151',
    },
    specCardTablet: { padding: 20, borderRadius: 20 },
    specIconContainer: { marginBottom: 8 },
    specIconCircle: {
        width: 38,
        height: 38,
        borderRadius: 19,
        backgroundColor: 'rgba(45,106,79,0.1)',
        justifyContent: 'center',
        alignItems: 'center',
    },
    specIconCircleTablet: { width: 48, height: 48, borderRadius: 24 },
    specValue: {
        fontSize: 17,
        fontWeight: '800',
        color: '#111827',
        marginBottom: 2,
        letterSpacing: -0.3,
        textAlign: 'center',
    },
    specValueTablet: { fontSize: 22 },
    specLabel: {
        fontSize: 11,
        color: '#6B7280',
        fontWeight: '600',
        letterSpacing: 0.2,
        textAlign: 'center',
    },
    specLabelTablet: { fontSize: 13 },

    // Generic Section
    section: {
        backgroundColor: '#FFFFFF',
        paddingVertical: 24,
        marginTop: 8,
        borderRadius: 0,
    },
    sectionHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        marginBottom: 16,
        gap: 12,
    },
    sectionTitle: { fontSize: 18, fontWeight: '800', color: '#111827', letterSpacing: -0.3 },
    sectionTitleTablet: { fontSize: 22 },
    sectionDivider: { flex: 1, height: 2, backgroundColor: '#E5E7EB', borderRadius: 1 },
    description: { fontSize: 15, color: '#4B5563', lineHeight: 26, fontWeight: '400' },
    descriptionTablet: { fontSize: 16, lineHeight: 28 },

    // Read More
    readMoreBtn: { marginTop: 10, alignSelf: 'flex-start' },
    readMoreText: { color: '#2D6A4F', fontSize: 14, fontWeight: '700', letterSpacing: 0.2 },

    // Features
    featuresSection: { backgroundColor: '#FFFFFF', paddingVertical: 24, marginTop: 8 },
    featuresGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
    featureChip: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        backgroundColor: '#F9FAFB',
        paddingHorizontal: 14,
        paddingVertical: 10,
        borderRadius: 14,
        borderWidth: 1.5,
        borderColor: '#E5E7EB',
    },
    featureChipTablet: { paddingHorizontal: 18, paddingVertical: 14, borderRadius: 16 },
    featureIconWrapper: {
        width: 24,
        height: 24,
        borderRadius: 12,
        backgroundColor: 'rgba(45,106,79,0.1)',
        justifyContent: 'center',
        alignItems: 'center',
    },
    featureChipText: { fontSize: 13, color: '#374151', fontWeight: '600' },
    featureChipTextTablet: { fontSize: 15 },

    // Location
    locationHeader: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
    },
    directionsButton: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        backgroundColor: 'rgba(45,106,79,0.1)',
        paddingHorizontal: 12,
        paddingVertical: 8,
        borderRadius: 12,
        marginLeft: 8,
        flexShrink: 0,
    },
    directionsText: { fontSize: 13, color: '#2D6A4F', fontWeight: '700' },
    directionsTextTablet: { fontSize: 15 },
    mapPlaceholder: {
        borderRadius: 20,
        overflow: 'hidden',
        backgroundColor: '#E5E7EB',
        marginBottom: 20,
        position: 'relative',
        width: '100%',
    },
    mapImage: { width: '100%', height: '100%', opacity: 0.5 },
    mapOverlay: {
        ...StyleSheet.absoluteFillObject,
        justifyContent: 'center',
        alignItems: 'center',
    },
    mapLabel: {
        backgroundColor: '#FFFFFF',
        paddingHorizontal: 20,
        paddingVertical: 12,
        borderRadius: 16,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.15,
        shadowRadius: 12,
        elevation: 6,
    },
    mapLabelText: { fontSize: 14, color: '#111827', fontWeight: '700', flex: 1 },
    mapLabelTextTablet: { fontSize: 16 },
    scoreGrid: { flexDirection: 'row', gap: 12 },
    scoreCard: {
        flex: 1,
        backgroundColor: '#F9FAFB',
        borderRadius: 16,
        padding: 16,
        alignItems: 'center',
        borderWidth: 1.5,
        borderColor: '#E5E7EB',
    },
    scoreCardTablet: { padding: 20, borderRadius: 20 },
    scoreCircle: {
        width: 52,
        height: 52,
        borderRadius: 26,
        backgroundColor: 'rgba(45,106,79,0.1)',
        justifyContent: 'center',
        alignItems: 'center',
        marginBottom: 8,
    },
    scoreCircleTablet: { width: 68, height: 68, borderRadius: 34 },
    scoreValue: { fontSize: 20, fontWeight: '800', color: '#2D6A4F', letterSpacing: -0.5 },
    scoreValueTablet: { fontSize: 24 },
    scoreLabel: { fontSize: 12, color: '#6B7280', fontWeight: '600' },
    scoreLabelTablet: { fontSize: 14 },

    // Agent
    agentSection: { backgroundColor: '#FFFFFF', paddingVertical: 24, marginTop: 8 },
    agentCard: {
        backgroundColor: '#F9FAFB',
        borderRadius: 20,
        padding: 20,
        borderWidth: 1.5,
        borderColor: '#E5E7EB',
    },
    agentHeader: { flexDirection: 'row', alignItems: 'center', gap: 14, marginBottom: 20 },
    agentAvatar: {
        width: 64,
        height: 64,
        borderRadius: 32,
        justifyContent: 'center',
        alignItems: 'center',
        flexShrink: 0,
    },
    agentAvatarImage: {
        width: 64,
        height: 64,
        borderRadius: 32,
        backgroundColor: '#E5E7EB',
        flexShrink: 0,
    },
    agentAvatarTablet: { width: 80, height: 80, borderRadius: 40 },
    agentInitials: { fontSize: 20, fontWeight: '800', color: '#FFF', letterSpacing: 1 },
    agentInitialsTablet: { fontSize: 26 },
    agentInfo: { flex: 1, justifyContent: 'center' },
    agentName: { fontSize: 17, fontWeight: '700', color: '#111827', marginBottom: 4 },
    agentNameTablet: { fontSize: 21 },
    ownerRoleRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6, marginBottom: 4 },
    ownerRolePill: {
        backgroundColor: '#E8F5E9',
        paddingHorizontal: 9,
        paddingVertical: 2,
        borderRadius: 9,
    },
    ownerRolePillText: { fontSize: 11.5, fontWeight: '700', color: '#2D6A4F' },
    ownerVerifiedPill: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 3,
        backgroundColor: '#ECFDF5',
        paddingHorizontal: 8,
        paddingVertical: 2,
        borderRadius: 9,
    },
    ownerVerifiedText: { fontSize: 11.5, fontWeight: '700', color: '#2D6A4F' },
    agentRole: { fontSize: 13, color: '#6B7280', marginBottom: 2, fontWeight: '500' },
    agentRoleTablet: { fontSize: 15 },
    viewProfileHint: { fontSize: 12, color: '#2D6A4F', fontWeight: '600', marginTop: 2 },
    ownerChevronWrap: { justifyContent: 'center', alignItems: 'center', paddingLeft: 4 },
    agentRatingRow: { flexDirection: 'row', alignItems: 'center', gap: 3 },
    agentRatingText: { fontSize: 12, color: '#6B7280', marginLeft: 4, fontWeight: '600' },
    contactButtons: { flexDirection: 'row', gap: 10 },
    contactButton: {
        flex: 1,
        backgroundColor: '#FFFFFF',
        borderRadius: 14,
        paddingVertical: 14,
        alignItems: 'center',
        gap: 6,
        borderWidth: 1.5,
        borderColor: '#E5E7EB',
    },
    contactButtonTablet: { paddingVertical: 18, borderRadius: 16 },
    contactIconCircle: {
        width: 32,
        height: 32,
        borderRadius: 16,
        backgroundColor: 'rgba(45,106,79,0.1)',
        justifyContent: 'center',
        alignItems: 'center',
    },
    contactIconCircleTablet: { width: 40, height: 40, borderRadius: 20 },
    contactButtonText: { fontSize: 12, color: '#374151', fontWeight: '700' },
    contactButtonTextTablet: { fontSize: 14 },

    // CTA Section (inline in scroll)
    ctaSection: {
        backgroundColor: '#FFFFFF',
        paddingVertical: 24,
        marginTop: 8,
        borderTopWidth: 1,
        borderTopColor: '#F3F4F6',
    },
    ctaRow: { flexDirection: 'row', gap: 12, marginBottom: 10 },
    ctaRowTablet: { gap: 16, marginBottom: 14 },
    ctaButtonGreen: {
        flex: 1,
        borderRadius: 14,
        overflow: 'hidden',
        shadowColor: '#2D6A4F',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.25,
        shadowRadius: 8,
        elevation: 5,
    },
    ctaButtonDark: {
        flex: 1,
        borderRadius: 14,
        overflow: 'hidden',
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.2,
        shadowRadius: 8,
        elevation: 5,
    },
    ctaButtonGradient: {
        paddingVertical: 16,
        alignItems: 'center',
        justifyContent: 'center',
        flexDirection: 'row',
        gap: 8,
    },
    ctaButtonText: { color: '#FFF', fontSize: 15, fontWeight: '700', letterSpacing: 0.3 },
    ctaButtonTextTablet: { fontSize: 17 },
    ctaButtonOutline: {
        flex: 1,
        borderWidth: 2,
        borderColor: '#2D6A4F',
        borderRadius: 14,
        paddingVertical: 14,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
        backgroundColor: 'rgba(45,106,79,0.05)',
    },
    ctaButtonOutlineText: { color: '#2D6A4F', fontSize: 15, fontWeight: '700' },
    ctaButtonReport: {
        flex: 1,
        borderWidth: 2,
        borderColor: '#DC2626',
        borderRadius: 14,
        paddingVertical: 14,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
        backgroundColor: 'rgba(220,38,38,0.05)',
    },
    ctaButtonReportText: { color: '#DC2626', fontSize: 15, fontWeight: '700' },

    // Unavailable
    statusBadgeDetail: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 12 },
    statusBadgeDetailText: {
        color: '#FFF',
        fontSize: 12,
        fontWeight: '800',
        textTransform: 'uppercase',
    },
    unavailableContainer: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: '#FEF2F2',
        padding: 16,
        borderRadius: 14,
        gap: 10,
        borderWidth: 1,
        borderColor: '#FEE2E2',
    },
    unavailableText: { color: '#DC2626', fontSize: 15, fontWeight: '700' },
});