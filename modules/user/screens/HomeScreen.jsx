import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  TouchableOpacity,
  Animated,
  ImageBackground,
  Image,
  Alert,
  ActivityIndicator,
  RefreshControl,
  ScrollView,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  Home,
  Search,
  Heart,
  MessageCircle,
  User,
  Bell,
  MapPin,
  TrendingUp,
  Key,
  Users,
  Bed,
  Bath,
  Maximize,
  LogOut,
  AlertCircle,
  Sparkles,
  ThumbsUp,
  ThumbsDown,
} from 'lucide-react-native';

// Import UserNavigator component
import { API_BASE_URL, getImageUrl, DEFAULT_PROPERTY_IMAGE, DEFAULT_PROFILE_IMAGE } from '../../../utils/api';
import { useFavorites } from '../../../context/FavoritesContext';
import { useUser } from '../../../context/UserContext';
import { useNotifications } from '../../../context/NotificationsContext';
import NotificationRequestPopup from '../../../components/NotificationRequestPopup';
import PropertyCard from '../../property/components/PropertyCard';
import {
  RECOMMENDATIONS_PAGE_SIZE,
  buildRecommendationsQuery,
  extractRecommendationIds,
  mapFeedbackListToMap,
  mergeRecommendationPages,
} from '../utils/recommendationFeedUtils';



export default function HomeScreen({ navigation, onProfilePress }) {
  // Scroll-driven header animation
  const scrollY = useRef(new Animated.Value(0)).current;

  // Header compression interpolations (animate over first 100px of scroll)
  const COLLAPSE_RANGE = 100;
  const headerPaddingV = scrollY.interpolate({
    inputRange: [0, COLLAPSE_RANGE],
    outputRange: [12, 4],
    extrapolate: 'clamp',
  });
  const headerPaddingH = scrollY.interpolate({
    inputRange: [0, COLLAPSE_RANGE],
    outputRange: [20, 14],
    extrapolate: 'clamp',
  });
  const logoScale = scrollY.interpolate({
    inputRange: [0, COLLAPSE_RANGE],
    outputRange: [1, 0.75],
    extrapolate: 'clamp',
  });
  const appNameOpacity = scrollY.interpolate({
    inputRange: [0, COLLAPSE_RANGE * 0.5],
    outputRange: [1, 0],
    extrapolate: 'clamp',
  });
  const appNameWidth = scrollY.interpolate({
    inputRange: [0, COLLAPSE_RANGE * 0.5],
    outputRange: [80, 0],
    extrapolate: 'clamp',
  });

  // State Management
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedProperty, setSelectedProperty] = useState(null);


  // User State
  const [user, setUser] = useState(null);
  const [authToken, setAuthToken] = useState(null);
  const { user: contextUser, profileImageUrl, refreshUser } = useUser();
  const activeUser = contextUser || user;
  const { isFavorited, toggleFavorite: toggleFavoriteContext, refreshFavorites, favoriteCount } = useFavorites();
  const { unreadCount, refreshUnreadCount, activePopup, dismissPopup } = useNotifications();

  // Data State
  const [properties, setProperties] = useState([]);
  const [stats, setStats] = useState({
    viewed: 0,
    new: 0,
  });

  const safeStats = stats || { viewed: 0, new: 0 };
  const [notifications, setNotifications] = useState([]);
  const [messages, setMessages] = useState([]);

  // UI State
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState(null);

  // Personalized Recommendations State (Phase 7)
  const [recommendations, setRecommendations] = useState([]);
  const [isLoadingRecs, setIsLoadingRecs] = useState(false);
  const [isLoadingMoreRecs, setIsLoadingMoreRecs] = useState(false);
  const [recError, setRecError] = useState(null);
  const [recHasMore, setRecHasMore] = useState(false);
  const recInFlightRef = useRef(false);
  const recommendationsRef = useRef([]);
  recommendationsRef.current = recommendations;
  const [feedbackMap, setFeedbackMap] = useState({});
  const [feedbackBusyMap, setFeedbackBusyMap] = useState({});

  // Load user data and fetch initial data
  useEffect(() => {
    initializeData();
  }, []);

  const initializeData = async () => {
    try {
      setIsLoading(true);
      setError(null);

      // Load user data from AsyncStorage
      const token = await AsyncStorage.getItem('authToken');
      const userStr = await AsyncStorage.getItem('user');

      if (!token || !userStr) {
        // User not logged in, redirect to login
        console.log('❌ No auth token found, redirecting to login');
        navigation.replace('Login');
        return;
      }

      const userData = JSON.parse(userStr);
      setUser(userData);
      setAuthToken(token);

      console.log('✅ User loaded:', userData.name);

      // Fetch all initial data
      await Promise.all([
        fetchProperties(token),
        fetchRecommendations(token, { reset: true, refresh: false }),
        fetchFeedbackState(token),
        refreshFavorites(),
        // fetchUserStats(token, userData.id),
        // fetchNotifications(token, userData.id),
        // fetchMessages(token, userData.id),
      ]);

    } catch (err) {
      console.error('❌ Initialization error:', err);
      setError('Failed to load data. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  // Fetch Properties
  const fetchProperties = async (token) => {
    try {
      console.log('📥 Fetching properties...');

      const response = await fetch(`${API_BASE_URL}/properties`, {
        method: 'GET',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: Failed to fetch properties`);
      }

      const data = await response.json();
      console.log('✅ Properties loaded:', data.properties?.length || 0);

      setProperties(data.properties || []);
    } catch (err) {
      console.error('❌ Error fetching properties:', err);
      // Use fallback mock data if API fails
      // setProperties(mockProperties);
      setProperties([]);
    }
  };

  // Fetch Personalized Recommendations (Phase 7)
  const fetchRecommendations = useCallback(async (tokenOverride, { reset = true, refresh = false } = {}) => {
    const token = tokenOverride || authToken;
    if (!token || recInFlightRef.current) return;

    recInFlightRef.current = true;
    setRecError(null);
    if (reset) {
      if (!refresh) setIsLoadingRecs(true);
    } else {
      setIsLoadingMoreRecs(true);
    }

    try {
      const currentItems = recommendationsRef.current || [];
      const query = buildRecommendationsQuery({
        limit: RECOMMENDATIONS_PAGE_SIZE,
        offset: reset ? 0 : currentItems.length,
        excludeIds: reset ? [] : extractRecommendationIds(currentItems),
        refresh,
      });

      const response = await fetch(`${API_BASE_URL}/recommendations?${query}`, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: Failed to load recommendations`);
      }

      const data = await response.json();
      if (!data?.success || !Array.isArray(data.data)) {
        throw new Error(data?.message || 'Unexpected recommendation response');
      }

      setRecommendations((prev) =>
        mergeRecommendationPages(prev, data.data, { reset })
      );
      setRecHasMore(Boolean(data?.pagination?.has_more));
    } catch (err) {
      console.error('❌ Error fetching recommendations:', err);
      setRecError('Could not load recommendations. Please try again.');
      if (reset) {
        setRecHasMore(false);
      }
    } finally {
      recInFlightRef.current = false;
      setIsLoadingRecs(false);
      setIsLoadingMoreRecs(false);
    }
  }, [authToken]);

  // Restore active recommendation feedback state (Phase 8)
  const fetchFeedbackState = useCallback(async (tokenOverride) => {
    const token = tokenOverride || authToken;
    if (!token) return;

    try {
      const response = await fetch(`${API_BASE_URL}/recommendations/feedback`, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
      });
      if (!response.ok) return;
      const data = await response.json();
      if (data?.success && Array.isArray(data.feedback)) {
        setFeedbackMap(mapFeedbackListToMap(data.feedback));
      }
    } catch (err) {
      console.warn('⚠️ Could not restore recommendation feedback state:', err?.message || err);
    }
  }, [authToken]);

  const handleLoadMoreRecommendations = useCallback(() => {
    if (!recHasMore || isLoadingMoreRecs || isLoadingRecs) return;
    fetchRecommendations(authToken, { reset: false, refresh: false });
  }, [authToken, fetchRecommendations, isLoadingMoreRecs, isLoadingRecs, recHasMore]);

  const handleRetryRecommendations = useCallback(() => {
    fetchRecommendations(authToken, { reset: true, refresh: true });
    fetchFeedbackState(authToken);
  }, [authToken, fetchFeedbackState, fetchRecommendations]);

  const handleRecommendationFeedback = useCallback(async (propertyId, feedbackType) => {
    const token = authToken;
    if (!token || !propertyId) return;
    const key = String(propertyId);
    if (feedbackBusyMap[key]) return;

    const currentType = feedbackMap[key] || null;
    const isUndo = currentType === feedbackType || feedbackType === 'undo';

    setFeedbackBusyMap((prev) => ({ ...prev, [key]: true }));
    try {
      const response = isUndo
        ? await fetch(`${API_BASE_URL}/recommendations/feedback/${encodeURIComponent(propertyId)}`, {
            method: 'DELETE',
            headers: {
              Authorization: `Bearer ${token}`,
              'Content-Type': 'application/json',
            },
          })
        : await fetch(`${API_BASE_URL}/recommendations/feedback`, {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${token}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              property_id: Number(propertyId),
              feedback_type: feedbackType,
            }),
          });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }

      setFeedbackMap((prev) => {
        const next = { ...prev };
        if (isUndo) delete next[key];
        else next[key] = feedbackType;
        return next;
      });
    } catch (err) {
      console.error('❌ Feedback error:', err);
      Alert.alert('Error', 'Could not update feedback. Please try again.');
    } finally {
      setFeedbackBusyMap((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
    }
  }, [authToken, feedbackBusyMap, feedbackMap]);

  // Fetch User Stats
  // const fetchUserStats = async (token, userId) => {
  //   try {
  //     console.log('📊 Fetching user stats...');

  //     const response = await fetch(`${API_BASE_URL}/users/${userId}/stats`, {
  //       method: 'GET',
  //       headers: {
  //         'Authorization': `Bearer ${token}`,
  //         'Content-Type': 'application/json',
  //       },
  //     });

  //     if (!response.ok) {
  //       throw new Error('Failed to fetch stats');
  //     }

  //     const data = await response.json();
  //     console.log('✅ Stats loaded:', data.stats);

  //     setStats(data.stats || { saved: 0, viewed: 0, new: 0 });
  //   } catch (err) {
  //     console.error('❌ Error fetching stats:', err);
  //     // Keep default stats
  //   }
  // };

  // Fetch Notifications
  // const fetchNotifications = async (token, userId) => {
  //   try {
  //     console.log('🔔 Fetching notifications...');

  //     const response = await fetch(`${API_BASE_URL}/users/${userId}/notifications`, {
  //       method: 'GET',
  //       headers: {
  //         'Authorization': `Bearer ${token}`,
  //         'Content-Type': 'application/json',
  //       },
  //     });

  //     if (!response.ok) {
  //       throw new Error('Failed to fetch notifications');
  //     }

  //     const data = await response.json();
  //     console.log('✅ Notifications loaded:', data.notifications?.length || 0);

  //     setNotifications(data.notifications || []);
  //   } catch (err) {
  //     console.error('❌ Error fetching notifications:', err);
  //   }
  // };

  // Fetch Messages
  // const fetchMessages = async (token, userId) => {
  //   try {
  //     console.log('💬 Fetching messages...');

  //     const response = await fetch(`${API_BASE_URL}/users/${userId}/messages/unread`, {
  //       method: 'GET',
  //       headers: {
  //         'Authorization': `Bearer ${token}`,
  //         'Content-Type': 'application/json',
  //       },
  //     });

  //     if (!response.ok) {
  //       throw new Error('Failed to fetch messages');
  //     }

  //     const data = await response.json();
  //     console.log('✅ Unread messages:', data.unreadCount || 0);

  //     setMessages(data.messages || []);
  //   } catch (err) {
  //     console.error('❌ Error fetching messages:', err);
  //   }
  // };

  // Handle Pull to Refresh
  const onRefresh = useCallback(async () => {
    if (!authToken || !user) return;

    setIsRefreshing(true);
    try {
      await Promise.all([
        fetchProperties(authToken),
        fetchRecommendations(authToken, { reset: true, refresh: true }),
        fetchFeedbackState(authToken),
        refreshFavorites(),
        refreshUser(),
        refreshUnreadCount(),
        // fetchUserStats(authToken, user.id),
        // fetchNotifications(authToken, user.id),
        // fetchMessages(authToken, user.id),
      ]);
    } catch (err) {
      console.error('Refresh error:', err);
    } finally {
      setIsRefreshing(false);
    }
  }, [authToken, user, fetchFeedbackState, fetchRecommendations, refreshFavorites, refreshUser, refreshUnreadCount]);

  // Toggle Favorite (backed by shared FavoritesContext)
  const toggleFavorite = async (propertyId) => {
    await toggleFavoriteContext(propertyId);
  };

  // Handle Logout
  const handleLogout = async () => {
    Alert.alert(
      'Logout',
      'Are you sure you want to logout?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Logout',
          style: 'destructive',
          onPress: async () => {
            try {
              // Call logout API
              await fetch(`${API_BASE_URL}/auth/logout`, {
                method: 'POST',
                headers: {
                  'Authorization': `Bearer ${authToken}`,
                },
              });

              // Clear local storage
              await AsyncStorage.removeItem('authToken');
              await AsyncStorage.removeItem('user');

              console.log('✅ Logged out successfully');

              // Navigate to login
              navigation.replace('Login');
            } catch (err) {
              console.error('❌ Logout error:', err);
              Alert.alert('Error', 'Failed to logout');
            }
          },
        },
      ]
    );
  };

  // Handle Tab Press
  const handleTabPress = (tab) => {
    console.log('Tab pressed:', tab);
    setActiveTab(tab);
    setScreen(tab);
  };

  // Handle Property Click
  const handlePropertyClick = async (property) => {
    console.log('🏠 Property clicked:', property.title);

    try {
      // Track property view
      await fetch(`${API_BASE_URL}/properties/${property.id}/view`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${authToken}`,
          'Content-Type': 'application/json',
        },
      });

      // Update viewed count
      setStats(prev => ({ ...prev, viewed: prev.viewed + 1 }));
    } catch (err) {
      console.error('Error tracking view:', err);
    }

    if (navigation?.navigate) {
      navigation.navigate('propertyDetail', { property });
    }
  };


  // Handle Search
  const handleSearch = async () => {
    if (!searchQuery.trim()) {
      Alert.alert('Search', 'Please enter a search term');
      return;
    }

    try {
      console.log('🔍 Searching for:', searchQuery);

      const response = await fetch(
        `${API_BASE_URL}/properties/search?q=${encodeURIComponent(searchQuery)}`,
        {
          headers: {
            'Authorization': `Bearer ${authToken}`,
          },
        }
      );

      if (!response.ok) {
        throw new Error('Search failed');
      }

      const data = await response.json();
      console.log('✅ Search results:', data.properties?.length || 0);

      setProperties(data.properties || []);
    } catch (err) {
      console.error('❌ Search error:', err);
      Alert.alert('Error', 'Search failed. Please try again.');
    }
  };

  // Quick Actions Data
  const quickActions = [
    { id: 'buy', label: 'Buy', icon: Home, color: '#2D6A4F' },
    { id: 'rent', label: 'Rent', icon: Key, color: '#4A90E2' },
    { id: 'sell', label: 'Sell', icon: TrendingUp, color: '#E27D4A' },
    { id: 'agents', label: 'Agents', icon: Users, color: '#9B59B6' },
  ];

  // Loading State
  if (isLoading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color="#2D6A4F" />
        <Text style={styles.loadingText}>Loading your properties...</Text>
      </View>
    );
  }

  // Error State
  if (error && !user) {
    return (
      <View style={styles.errorContainer}>
        <AlertCircle color="#EF4444" size={36} />
        <Text style={styles.errorText}>{error}</Text>
        <TouchableOpacity style={styles.retryButton} onPress={initializeData}>
          <Text style={styles.retryButtonText}>Retry</Text>
        </TouchableOpacity>
      </View>
    );
  }

  // Otherwise render the home screen

  return (
    <View style={styles.container}>
      {/* Fixed Header — compresses on scroll */}
      <Animated.View style={[
        styles.header,
        {
          paddingVertical: headerPaddingV,
          paddingHorizontal: headerPaddingH,
        }
      ]}>
        <View style={styles.headerLeft}>
          <Animated.View style={[styles.logoBox, { transform: [{ scale: logoScale }] }]}>
            <Home color="#FFFFFF" size={16} strokeWidth={2} />
          </Animated.View>
          <Animated.View style={{ opacity: appNameOpacity, width: appNameWidth, overflow: 'hidden' }}>
            <Text style={styles.appName} numberOfLines={1}>EstateHub</Text>
          </Animated.View>
        </View>
        <View style={styles.headerRight}>
          <View style={styles.bellWrapper}>
            <TouchableOpacity
              style={styles.notificationButton}
              onPress={() => {
                dismissPopup();
                const role = activeUser?.role;
                if (role === 'agent') navigation.navigate('agentNotifications');
                else if (role === 'builder') navigation.navigate('builderNotifications');
                else navigation.navigate('buyerNotifications');
              }}
            >
              <Bell color="#374151" size={20} strokeWidth={2} />

              {unreadCount > 0 && !activePopup && (
                <View style={styles.notificationBadge}>
                  <Text style={styles.notificationBadgeText}>
                    {unreadCount > 99 ? '99+' : unreadCount}
                  </Text>
                </View>
              )}
            </TouchableOpacity>
            <NotificationRequestPopup
              popup={activePopup}
              onDismiss={dismissPopup}
              onPress={() => {
                const role = activeUser?.role;
                if (role === 'agent') navigation.navigate('agentNotifications');
                else if (role === 'builder') navigation.navigate('builderNotifications');
                else navigation.navigate('buyerNotifications');
              }}
            />
          </View>
          <TouchableOpacity
            style={styles.headerAvatarBtn}
            onPress={() => {
              if (onProfilePress) onProfilePress();
              else navigation?.navigate?.('profile');
            }}
            activeOpacity={0.8}
          >
            <Image
              key={profileImageUrl || activeUser?.profileImage || 'home-avatar'}
              source={{ uri: profileImageUrl || getImageUrl(activeUser?.profileImage) || DEFAULT_PROFILE_IMAGE }}
              style={styles.headerAvatarImage}
            />
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.logoutButton}
            onPress={handleLogout}
          >
            <LogOut color="#EF4444" size={18} strokeWidth={2} />
          </TouchableOpacity>
        </View>
      </Animated.View>

      {/* Scrollable Content — search bar sticks on scroll */}
      <Animated.ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.scrollViewContent}
        showsVerticalScrollIndicator={false}
        stickyHeaderIndices={[1]}
        onScroll={Animated.event(
          [{ nativeEvent: { contentOffset: { y: scrollY } } }],
          { useNativeDriver: false }
        )}
        scrollEventThrottle={16}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={onRefresh}
            colors={['#2D6A4F']}
            tintColor="#2D6A4F"
          />
        }
      >
        {/* Hero Section */}
        <View style={styles.heroSection}>
          <ImageBackground
            source={{
              uri: 'https://images.unsplash.com/photo-1757233451731-9a34e164b208?w=1080',
            }}
            style={styles.heroImage}
            resizeMode="cover"
          >
            <View style={styles.heroOverlay} />
            <View style={styles.heroTextContainer}>
              <Text style={styles.heroTitle}>
                Welcome Back, {activeUser?.name || 'User'}
              </Text>
              <Text style={styles.heroSubtitle}>
                Find your dream home from {properties.length}+ properties
              </Text>
            </View>
          </ImageBackground>
        </View>

        {/* Search Bar */}
        <View style={styles.searchContainer}>
          <View style={styles.searchWrapper}>
            <Search
              color="#9CA3AF"
              size={20}
              strokeWidth={2}
              style={styles.searchIcon}
            />
            <TextInput
              style={styles.searchInput}
              placeholder="Search by location, price, or type..."
              placeholderTextColor="#9CA3AF"
              value={searchQuery}
              onChangeText={setSearchQuery}
              onSubmitEditing={handleSearch}
              returnKeyType="search"
            />
          </View>
        </View>

        {/* Quick Stats */}
        <View style={styles.statsContainer}>
          <View style={styles.statBox}>
            <Text style={styles.statLabel}>Saved</Text>
            <Text style={styles.statValue}>{favoriteCount}</Text>
          </View>
          <View style={styles.statBox}>
            <Text style={styles.statLabel}>Viewed</Text>
            <Text style={styles.statValue}>{stats?.viewed ?? 0}</Text>
          </View>
          <View style={styles.statBox}>
            <Text style={styles.statLabel}>New</Text>
            <Text style={styles.statValue}>{stats?.new ?? 0}</Text>
          </View>
        </View>

        {/* Quick Actions */}
        <View style={styles.quickActionsContainer}>
          {quickActions
            .filter(action => {
              // Only show 'Sell' to builders and agents
              if (action.id === 'sell') {
                return user?.role === 'builder' || user?.role === 'agent';
              }
              return true;
            })
            .map((action) => {
              const IconComponent = action.icon;
              return (
                <TouchableOpacity
                  key={action.id}
                  style={styles.quickAction}
                  activeOpacity={0.7}
                  onPress={() => {
                    console.log('Quick action:', action.id);
                    // Navigate based on action
                    if (action.id === 'sell') {
                      // Navigate to sell property screen
                    }
                  }}
                >
                  <View
                    style={[
                      styles.quickActionIcon,
                      { backgroundColor: `${action.color}15` },
                    ]}
                  >
                    <IconComponent color={action.color} size={20} strokeWidth={2} />
                  </View>
                  <Text style={styles.quickActionLabel}>{action.label}</Text>
                </TouchableOpacity>
              );
            })}
        </View>

        {/* Featured Properties */}
        <View style={styles.featuredSection}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Featured Properties</Text>
            <TouchableOpacity onPress={() => navigation?.navigate('allProperties')}>
              <Text style={styles.seeAllButton}>See All</Text>
            </TouchableOpacity>

          </View>

          {properties.length === 0 ? (
            <View style={styles.emptyState}>
              <Home color="#9CA3AF" size={36} />
              <Text style={styles.emptyStateText}>No properties available</Text>
            </View>
          ) : (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.featuredScrollContent}
            >
              {properties.slice(0, 7).map((property) => (
                <PropertyCard
                  key={property.id}
                  property={property}
                  style={{ width: 270 }}
                  imageHeight={150}
                  isFavorited={isFavorited(property.id)}
                  onToggleFavorite={toggleFavorite}
                  onPress={handlePropertyClick}
                />
              ))}
            </ScrollView>
          )}
        </View>

        {/* Recommended for You (Phase 7 — Hybrid Recommendation API) */}
        <View style={styles.recommendedSection}>
          <View style={styles.recHeaderBlock}>
            <Text style={styles.sectionTitle}>Recommended for You</Text>
            <Text style={styles.recSubtitle}>Tailored to your preferences & activity</Text>
          </View>

          {isLoadingRecs && recommendations.length === 0 ? (
            <View style={styles.recStateCard}>
              <ActivityIndicator size="small" color="#2D6A4F" />
              <Text style={styles.recStateText}>Finding recommendations for you...</Text>
            </View>
          ) : recError && recommendations.length === 0 ? (
            <View style={styles.recStateCard}>
              <AlertCircle color="#EF4444" size={26} />
              <Text style={styles.recStateText}>{recError}</Text>
              <TouchableOpacity
                style={styles.recRetryButton}
                onPress={handleRetryRecommendations}
                activeOpacity={0.8}
              >
                <Text style={styles.recRetryButtonText}>Retry</Text>
              </TouchableOpacity>
            </View>
          ) : recommendations.length === 0 ? (
            <View style={styles.recStateCard}>
              <Home color="#9CA3AF" size={28} />
              <Text style={styles.recEmptyTitle}>No matching recommendations yet</Text>
              <Text style={styles.recStateText}>
                Update your saved preferences to see properties tailored to you.
              </Text>
              <TouchableOpacity
                style={styles.recRetryButton}
                onPress={() => navigation?.navigate?.('myPreferences')}
                activeOpacity={0.8}
              >
                <Text style={styles.recRetryButtonText}>Update Preferences</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <View style={styles.recommendedList}>
              {recommendations.map((property) => {
                const fbKey = String(property.id);
                const activeFeedback = feedbackMap[fbKey] || null;
                const isFbBusy = Boolean(feedbackBusyMap[fbKey]);

                if (activeFeedback === 'not_interested') {
                  return (
                    <View key={`rec-hidden-${property.id}`} style={styles.recHiddenBar}>
                      <Text style={styles.recHiddenText} numberOfLines={1}>
                        Hidden from your recommendations
                      </Text>
                      <TouchableOpacity
                        onPress={() => handleRecommendationFeedback(property.id, 'undo')}
                        disabled={isFbBusy}
                        activeOpacity={0.75}
                      >
                        <Text style={styles.recUndoText}>{isFbBusy ? '...' : 'Undo'}</Text>
                      </TouchableOpacity>
                    </View>
                  );
                }

                return (
                  <PropertyCard
                    key={`rec-${property.id}`}
                    property={property}
                    imageHeight={180}
                    isFavorited={isFavorited(property.id)}
                    onToggleFavorite={toggleFavorite}
                    onPress={handlePropertyClick}
                  >
                    {!!property.recommendation_reason && (
                      <View style={styles.recReasonPill}>
                        <Sparkles size={12} color="#2D6A4F" strokeWidth={2.2} />
                        <Text style={styles.recReasonText} numberOfLines={1}>
                          {property.recommendation_reason}
                        </Text>
                      </View>
                    )}

                    <View style={styles.recFeedbackRow}>
                      <TouchableOpacity
                        style={[
                          styles.recFeedbackBtn,
                          activeFeedback === 'more_like_this' && styles.recFeedbackBtnActive,
                        ]}
                        onPress={() => handleRecommendationFeedback(property.id, 'more_like_this')}
                        disabled={isFbBusy}
                        activeOpacity={0.75}
                      >
                        <ThumbsUp
                          size={12}
                          color={activeFeedback === 'more_like_this' ? '#FFFFFF' : '#2D6A4F'}
                          strokeWidth={2.2}
                        />
                        <Text
                          style={[
                            styles.recFeedbackText,
                            activeFeedback === 'more_like_this' && styles.recFeedbackTextActive,
                          ]}
                        >
                          {activeFeedback === 'more_like_this' ? 'Saved · Undo' : 'More like this'}
                        </Text>
                      </TouchableOpacity>

                      <TouchableOpacity
                        style={styles.recFeedbackBtnMuted}
                        onPress={() => handleRecommendationFeedback(property.id, 'not_interested')}
                        disabled={isFbBusy}
                        activeOpacity={0.75}
                      >
                        <ThumbsDown size={12} color="#6B7280" strokeWidth={2.2} />
                        <Text style={styles.recFeedbackTextMuted}>Not interested</Text>
                      </TouchableOpacity>
                    </View>
                  </PropertyCard>
                );
              })}

              {!!recError && (
                <View style={styles.recInlineError}>
                  <Text style={styles.recInlineErrorText}>{recError}</Text>
                  <TouchableOpacity onPress={handleLoadMoreRecommendations} activeOpacity={0.8}>
                    <Text style={styles.recInlineRetryText}>Retry</Text>
                  </TouchableOpacity>
                </View>
              )}

              {recHasMore && (
                <TouchableOpacity
                  style={[styles.recLoadMoreButton, isLoadingMoreRecs && styles.recLoadMoreDisabled]}
                  onPress={handleLoadMoreRecommendations}
                  disabled={isLoadingMoreRecs}
                  activeOpacity={0.8}
                >
                  {isLoadingMoreRecs ? (
                    <ActivityIndicator size="small" color="#2D6A4F" />
                  ) : (
                    <Text style={styles.recLoadMoreText}>Load More</Text>
                  )}
                </TouchableOpacity>
              )}
            </View>
          )}
        </View>

        {/* CTA Banner - Only show for Builders and Agents */}
        {(user?.role === 'builder' || user?.role === 'agent') && (
          <View style={styles.ctaBanner}>
            <Text style={styles.ctaTitle}>Looking to Sell?</Text>
            <Text style={styles.ctaSubtitle}>
              Get a free property valuation and connect with top agents
            </Text>
            <TouchableOpacity style={styles.ctaButton} activeOpacity={0.8}>
              <Text style={styles.ctaButtonText}>Get Started</Text>
            </TouchableOpacity>
          </View>
        )}
      </Animated.ScrollView>
    </View>


  );
}

// Mock data fallback
const mockProperties = [
  {
    id: '1',
    title: 'Modern Luxury Villa',
    price: 2450000,
    location: 'Beverly Hills, CA',
    image: 'https://images.unsplash.com/photo-1638369022547-1c763b1b9b3b?w=1080',
    bedrooms: 5,
    bathrooms: 4,
    area: '4,200 sq ft',
    type: 'For Sale',
    isFavorited: false,
  },
  {
    id: '2',
    title: 'Luxury Apartment',
    price: 3800,
    location: 'Manhattan, NY',
    image: 'https://images.unsplash.com/photo-1654506012740-09321c969dc2?w=1080',
    bedrooms: 2,
    bathrooms: 2,
    area: '1,450 sq ft',
    type: 'For Rent',
    isFavorited: false,
  },
];

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F9FAFB',
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#F9FAFB',
  },
  loadingText: {
    marginTop: 16,
    fontSize: 16,
    color: '#6B7280',
  },
  errorContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#F9FAFB',
    paddingHorizontal: 24,
  },
  errorText: {
    marginTop: 16,
    fontSize: 16,
    color: '#6B7280',
    textAlign: 'center',
  },
  retryButton: {
    marginTop: 24,
    paddingHorizontal: 32,
    paddingVertical: 12,
    backgroundColor: '#2D6A4F',
    borderRadius: 12,
  },
  retryButtonText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '600',
  },
  header: {
    backgroundColor: '#FFFFFF',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 12,
    zIndex: 30,
    overflow: 'visible',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 3,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    zIndex: 40,
  },
  bellWrapper: {
    position: 'relative',
    alignItems: 'center',
    zIndex: 50,
  },
  logoBox: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: '#2D6A4F',
    justifyContent: 'center',
    alignItems: 'center',
  },
  appName: {
    color: '#2D6A4F',
    fontSize: 16,
    fontWeight: '600',
  },
  logoutButton: {
    padding: 4,
  },
  headerAvatarBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    overflow: 'hidden',
    borderWidth: 1.5,
    borderColor: '#2D6A4F',
    backgroundColor: '#E5E7EB',
  },
  headerAvatarImage: {
    width: '100%',
    height: '100%',
  },
  notificationButton: {
    position: 'relative',
  },
  notificationBadge: {
    position: 'absolute',
    top: -4,
    right: -4,
    width: 18,
    height: 18,
    backgroundColor: '#2D6A4F',
    borderRadius: 9,
    justifyContent: 'center',
    alignItems: 'center',
  },
  notificationBadgeText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '600',
  },
  scrollView: {
    flex: 1,
  },
  scrollViewContent: {
    paddingBottom: 90,
  },
  heroSection: {
    height: 160,
    overflow: 'hidden',
  },
  heroImage: {
    width: '100%',
    height: '100%',
  },
  heroOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0, 0, 0, 0.4)',
  },
  heroTextContainer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  heroTitle: {
    color: '#FFFFFF',
    fontSize: 22,
    fontWeight: '700',
    marginBottom: 6,
  },
  heroSubtitle: {
    color: 'rgba(255, 255, 255, 0.9)',
    fontSize: 13,
  },
  searchContainer: {
    paddingHorizontal: 24,
    marginTop: -24,
    marginBottom: 24,
    zIndex: 10,
  },
  searchWrapper: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
  },
  searchIcon: {
    position: 'absolute',
    left: 16,
    zIndex: 1,
  },
  searchInput: {
    flex: 1,
    height: 46,
    backgroundColor: '#FFFFFF',
    borderRadius: 13,
    paddingLeft: 44,
    paddingRight: 16,
    fontSize: 13.5,
    color: '#111827',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.08,
    shadowRadius: 8,
    elevation: 6,
  },
  statsContainer: {
    flexDirection: 'row',
    paddingHorizontal: 24,
    marginBottom: 24,
    gap: 12,
  },
  statBox: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 2,
    elevation: 2,
  },
  statLabel: {
    color: '#6B7280',
    fontSize: 12,
    marginBottom: 4,
  },
  statValue: {
    color: '#111827',
    fontSize: 17,
    fontWeight: '700',
  },
  quickActionsContainer: {
    flexDirection: 'row',
    paddingHorizontal: 24,
    marginBottom: 24,
    gap: 16,
  },
  quickAction: {
    flex: 1,
    alignItems: 'center',
    gap: 8,
  },
  quickActionIcon: {
    width: 48,
    height: 48,
    borderRadius: 14,
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 3,
    elevation: 3,
  },
  quickActionLabel: {
    color: '#374151',
    fontSize: 12,
  },
  featuredSection: {
    marginBottom: 24,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 24,
    marginBottom: 16,
  },
  sectionTitle: {
    color: '#111827',
    fontSize: 17,
    fontWeight: '700',
  },
  seeAllButton: {
    color: '#2D6A4F',
    fontSize: 14,
    fontWeight: '500',
  },
  emptyState: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 48,
  },
  emptyStateText: {
    marginTop: 16,
    fontSize: 16,
    color: '#9CA3AF',
  },
  featuredScrollContent: {
    paddingHorizontal: 24,
    gap: 16,
  },
  propertyCard: {
    width: 220,
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 6,
    elevation: 3,
  },
  propertyImageContainer: {
    position: 'relative',
    height: 130,
  },
  propertyImage: {
    width: '100%',
    height: '100%',
  },
  typeBadge: {
    position: 'absolute',
    top: 12,
    left: 12,
    backgroundColor: '#2D6A4F',
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 12,
  },
  typeBadgeText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '500',
  },
  statusBadge: {
    position: 'absolute',
    top: 12,
    right: 12,
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 12,
    zIndex: 2,
  },
  statusBadgeText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  favoriteButton: {
    position: 'absolute',
    top: 12,
    right: 12,
    width: 32,
    height: 32,
    backgroundColor: 'rgba(255, 255, 255, 0.9)',
    borderRadius: 16,
    justifyContent: 'center',
    alignItems: 'center',
  },
  propertyDetails: {
    padding: 16,
  },
  propertyTitle: {
    color: '#111827',
    fontSize: 16,
    fontWeight: '600',
    marginBottom: 4,
  },
  propertyLocation: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginBottom: 12,
  },
  propertyLocationText: {
    color: '#6B7280',
    fontSize: 12,
    flex: 1,
  },
  propertyStats: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 12,
  },
  propertyStat: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  propertyStatText: {
    color: '#6B7280',
    fontSize: 12,
  },
  propertyPrice: {
    color: '#2D6A4F',
    fontSize: 16,
    fontWeight: '700',
  },
  recommendedSection: {
    paddingHorizontal: 24,
    marginBottom: 24,
  },
  recommendedList: {
    marginTop: 16,
    gap: 12,
  },
  recommendedCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    overflow: 'hidden',
    flexDirection: 'row',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 2,
  },
  recommendedImageContainer: {
    width: 90,
    height: 90,
    position: 'relative',
  },
  recommendedImage: {
    width: '100%',
    height: '100%',
  },
  statusBadgeSmall: {
    position: 'absolute',
    top: 6,
    left: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 8,
    zIndex: 2,
  },
  statusBadgeTextSmall: {
    color: '#FFFFFF',
    fontSize: 8,
    fontWeight: '800',
    textTransform: 'uppercase',
  },
  recommendedDetails: {
    flex: 1,
    padding: 12,
    justifyContent: 'space-between',
  },
  recommendedTop: {
    flex: 1,
  },
  recommendedTitle: {
    color: '#111827',
    fontSize: 14,
    fontWeight: '600',
    marginBottom: 4,
  },
  recommendedLocation: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  recommendedLocationText: {
    color: '#6B7280',
    fontSize: 12,
    flex: 1,
  },
  recommendedBottom: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  recommendedPrice: {
    color: '#2D6A4F',
    fontSize: 14,
    fontWeight: '700',
  },
  recommendedStats: {
    flexDirection: 'row',
    gap: 8,
  },
  recommendedStat: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  recommendedStatText: {
    color: '#6B7280',
    fontSize: 12,
  },
  ctaBanner: {
    marginHorizontal: 24,
    marginBottom: 24,
    backgroundColor: '#2D6A4F',
    borderRadius: 16,
    padding: 24,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 8,
    elevation: 8,
  },
  ctaTitle: {
    color: '#FFFFFF',
    fontSize: 20,
    fontWeight: '700',
    marginBottom: 8,
  },
  ctaSubtitle: {
    color: 'rgba(255, 255, 255, 0.9)',
    fontSize: 14,
    marginBottom: 16,
  },
  ctaButton: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 24,
    paddingVertical: 8,
    borderRadius: 12,
    alignSelf: 'flex-start',
  },
  ctaButtonText: {
    color: '#2D6A4F',
    fontSize: 14,
    fontWeight: '600',
  },
  recHeaderBlock: {
    marginBottom: 12,
  },
  recSubtitle: {
    marginTop: 2,
    fontSize: 12.5,
    color: '#6B7280',
  },
  recStateCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    paddingVertical: 22,
    paddingHorizontal: 18,
    alignItems: 'center',
    gap: 8,
  },
  recEmptyTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: '#111827',
  },
  recStateText: {
    fontSize: 12.5,
    color: '#6B7280',
    textAlign: 'center',
  },
  recRetryButton: {
    marginTop: 6,
    backgroundColor: '#2D6A4F',
    paddingHorizontal: 18,
    paddingVertical: 8,
    borderRadius: 10,
  },
  recRetryButtonText: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontWeight: '600',
  },
  recReasonPill: {
    marginTop: 8,
    paddingVertical: 5,
    paddingHorizontal: 9,
    borderRadius: 8,
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#D1FAE5',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    alignSelf: 'flex-start',
  },
  recReasonText: {
    fontSize: 11.5,
    fontWeight: '600',
    color: '#2D6A4F',
    flexShrink: 1,
  },
  recInlineError: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#FEF2F2',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: '#FECACA',
  },
  recInlineErrorText: {
    fontSize: 12,
    color: '#991B1B',
    flex: 1,
    marginRight: 8,
  },
  recInlineRetryText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#DC2626',
  },
  recLoadMoreButton: {
    marginTop: 4,
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#2D6A4F',
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  recLoadMoreDisabled: {
    opacity: 0.6,
  },
  recLoadMoreText: {
    fontSize: 13.5,
    fontWeight: '600',
    color: '#2D6A4F',
  },
  recFeedbackRow: {
    marginTop: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  recFeedbackBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#D1FAE5',
    backgroundColor: '#F0FDF4',
  },
  recFeedbackBtnActive: {
    backgroundColor: '#2D6A4F',
    borderColor: '#2D6A4F',
  },
  recFeedbackText: {
    fontSize: 11.5,
    fontWeight: '600',
    color: '#2D6A4F',
  },
  recFeedbackTextActive: {
    color: '#FFFFFF',
  },
  recFeedbackBtnMuted: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    backgroundColor: '#F9FAFB',
  },
  recFeedbackTextMuted: {
    fontSize: 11.5,
    fontWeight: '500',
    color: '#6B7280',
  },
  recHiddenBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#F3F4F6',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  recHiddenText: {
    fontSize: 12.5,
    color: '#4B5563',
    flex: 1,
    marginRight: 12,
  },
  recUndoText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#2D6A4F',
  },
});