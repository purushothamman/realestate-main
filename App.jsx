import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { View, StyleSheet, Platform, BackHandler, useColorScheme } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import * as NavigationBar from 'expo-navigation-bar';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { SplashScreen } from './modules/user/screens/SplashScreen';
import { WelcomeScreen } from './modules/user/screens/WelcomeScreen';
import LoginScreen from './modules/auth/screens/LoginScreen';
import RegisterScreen from './modules/auth/screens/RegisterScreen';
import OTPVerificationScreen from './modules/auth/screens/OTPVerificationScreen';
import ForgotPassword from './modules/auth/screens/ForgotPassword';
import HomeScreen from './modules/user/screens/HomeScreen';
import ProfileScreen from './modules/user/screens/ProfileScreen';
import MyPreferencesScreen from './modules/user/screens/MyPreferencesScreen';
import EditScreen from './modules/user/screens/EditScreen';
import PropertyDetailScreen from './modules/property/screens/PropertyDetailScreen';
import SearchResultsScreen from './modules/property/screens/SearchResultsScreen';
import FilterScreen from './modules/property/screens/FilterScreen';
import { INITIAL_SEARCH_FILTERS } from './modules/property/utils/propertySearchUtils';
import AllPropertiesScreen from './modules/property/screens/AllPropertiesScreen';
import ExploreProperties from './modules/property/screens/ExploreProperties';
import BuilderDashboard from './modules/builder/screens/BuilderDashboard';
import BuilderRequestListScreen from './modules/builder/screens/BuilderRequestListScreen';
import BuilderRequestDetailScreen from './modules/builder/screens/BuilderRequestDetailScreen';
import ReportPropertyScreen from './modules/property/screens/ReportPropertyScreen';
import AddProperty from './modules/property/screens/AddProperties';
import BuilderInquiriesScreen from './modules/builder/screens/BuilderInquiriesScreen';
import PaymentScreen from './store/PaymentScreen';
import ChatScreen from './modules/chat/screens/ChatScreen';
import ChatListScreen from './modules/chat/screens/ChatListScreen';
import AddPropertiesAgent from './modules/property/screens/AddPropertiesAgent';
import AgentDashboard from './modules/agent/AgentDashboardScreen';
import BuildersDirectoryScreen from './modules/agent/BuildersDirectoryScreen';
import AgentsDirectoryScreen from './modules/builder/screens/AgentsDirectoryScreen';
import BuilderAgentListingsScreen from './modules/builder/screens/BuilderAgentListingsScreen';
import MyListingsScreen from './modules/property/screens/MyListingsScreen';
import PropertyEditScreen from './modules/property/screens/PropertyEditScreen';
import OwnerProfileScreen from './modules/property/screens/OwnerProfileScreen';

import UserNavigator from './navigation/UserNavigator';
import FavoritesScreen from './modules/user/screens/FavoritesScreen';
import AssignAgentScreen from './modules/builder/screens/AssignAgentScreen';
import AgentNotificationsScreen from './modules/agent/AgentNotificationsScreen';
import BuilderNotificationsScreen from './modules/builder/screens/BuilderNotificationsScreen';
import AgentInquiriesScreen from './modules/agent/AgentInquiriesScreen';
import BuyerNotificationsScreen from './modules/user/screens/BuyerNotificationsScreen';
import ScheduleViewingScreen from './modules/property/screens/ScheduleViewingScreen';
import VirtualTourScreen from './modules/property/screens/VirtualTourScreen';

import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { API_BASE_URL, bumpProfileImageVersion } from './utils/api';
import { FavoritesProvider } from './context/FavoritesContext';
import { UserProvider } from './context/UserContext';
import { NotificationsProvider } from './context/NotificationsContext';

// 🔹 Screens that should always go back to 'home' when back is pressed
const SCREENS_BACK_TO_HOME = [
  'agentNotifications',
  'builderNotifications',
  'buyerNotifications',
];

export default function App() {
  const [currentScreen, setCurrentScreen] = useState('splash');
  const [screenStack, setScreenStack] = useState([]);
  const [selectedProperty, setSelectedProperty] = useState(null);
  const [selectedRequestId, setSelectedRequestId] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchFilters, setSearchFilters] = useState(INITIAL_SEARCH_FILTERS);
  const [pendingSearchTrack, setPendingSearchTrack] = useState(null);
  const [messageCount, setMessageCount] = useState(0);

  const [reportPropertyData, setReportPropertyData] = useState(null);
  const [paymentData, setPaymentData] = useState(null);
  const [chatData, setChatData] = useState(null);
  const [userData, setUserData] = useState(null);
  const [editPropertyData, setEditPropertyData] = useState(null);

  const [scheduleViewingData, setScheduleViewingData] = useState(null);
  const [virtualTourData, setVirtualTourData] = useState(null);
  const [ownerProfileData, setOwnerProfileData] = useState(null);
  const [builderAgentListingsData, setBuilderAgentListingsData] = useState(null);

  // 🔹 Navigation handler (Stack based)
  const navigateTo = useCallback((screen, params = {}) => {
    const normalizedScreen =
      screen === 'PropertyDetailScreen' ? 'propertyDetail' : screen;

    if (normalizedScreen === 'propertyDetail' && !params.property) {
      console.warn("⚠️ Tried to open propertyDetail without property.");
      return;
    }

    const preserveSelectedPropertyScreens = [
      'propertyDetail',
      'ownerProfile',
      'PropertyEditScreen',
      'ReportPropertyScreen',
      'ScheduleViewingScreen',
      'VirtualTourScreen',
    ];
    if (!preserveSelectedPropertyScreens.includes(normalizedScreen)) {
      setSelectedProperty(null);
    }

    setScreenStack(prev => [...prev, currentScreen]);
    setCurrentScreen(normalizedScreen);

    if (normalizedScreen === 'propertyDetail') {
      setSelectedProperty(params.property);
    }

    if (params.requestId !== undefined)
      setSelectedRequestId(params.requestId);

    if (params.query !== undefined)
      setSearchQuery(params.query);

    if (normalizedScreen === 'searchResults' && String(params.query || '').trim()) {
      setPendingSearchTrack({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        searchQuery: String(params.query).trim(),
        source: 'home_search',
      });
    }

    if (
      params.propertyId ||
      params.propertyName ||
      params.propertyAddress ||
      params.propertyPrice ||
      params.propertyImage
    ) {
      setReportPropertyData({
        propertyId: params.propertyId,
        propertyName: params.propertyName,
        propertyAddress: params.propertyAddress,
        propertyPrice: params.propertyPrice,
        propertyImage: params.propertyImage,
      });
    }

    if (params.propertyPrice) {
      setPaymentData({
        propertyId: params.propertyId,
        propertyName: params.propertyName,
        propertyPrice: params.propertyPrice,
      });
    }

    if (normalizedScreen === 'chat') {
      setChatData({
        chatId: params.chatId,
        inquiryId: params.inquiryId,
      });
    }

    if (normalizedScreen === 'PropertyEditScreen') {
      setEditPropertyData({
        property: params.property,
        userRole: params.userRole,
        onSaved: params.onSaved,
      });
    }

    if (normalizedScreen === 'ownerProfile') {
      setOwnerProfileData({
        ownerId: params.ownerId || params.owner?.id || null,
        owner: params.owner || null,
      });
    }

    if (normalizedScreen === 'builderAgentListings') {
      setBuilderAgentListingsData({
        agent: params.agent || null,
        initialStatus: params.initialStatus || 'all',
      });
    }

    if (normalizedScreen === 'ScheduleViewingScreen') {
      setScheduleViewingData({
        propertyId: params.propertyId,
        propertyName: params.propertyName,
        propertyAddress: params.propertyAddress,
        propertyPrice: params.propertyPrice,
        propertyImage: params.propertyImage,
        property: params.property,
      });
    }

    if (normalizedScreen === 'VirtualTourScreen') {
      setVirtualTourData({
        propertyId: params.propertyId,
        propertyName: params.propertyName,
        propertyAddress: params.propertyAddress,
        propertyPrice: params.propertyPrice,
        propertyImages: params.propertyImages,
        property: params.property,
      });
    }
  }, [currentScreen]);

  const goBack = useCallback(() => {
    if (SCREENS_BACK_TO_HOME.includes(currentScreen)) {
      setScreenStack([]);
      setCurrentScreen('home');
      return;
    }

    setScreenStack(prev => {
      if (prev.length === 0) {
        if (userData) {
          setCurrentScreen('home');
        } else {
          setCurrentScreen('welcome');
        }
        return prev;
      }

      const last = prev[prev.length - 1];
      const preAuthScreens = ['splash', 'welcome', 'login', 'register', 'otp', 'forgotPassword'];

      if (preAuthScreens.includes(last)) {
        if (userData && !preAuthScreens.includes(currentScreen)) {
          setCurrentScreen('home');
          return [];
        } else {
          setCurrentScreen(last);
          return prev.slice(0, -1);
        }
      }

      setCurrentScreen(last);
      return prev.slice(0, -1);
    });
  }, [currentScreen, userData]);

  const resetApp = async () => {
    try {
      await AsyncStorage.multiRemove(['authToken', 'user', 'userRole', 'userId', 'loginMethod']);
      setUserData(null);
      setScreenStack([]);
      setCurrentScreen('welcome');
      setSelectedProperty(null);
      setSelectedRequestId(null);
      setReportPropertyData(null);
      setPaymentData(null);
      setChatData(null);
      setScheduleViewingData(null);
      setVirtualTourData(null);
      setOwnerProfileData(null);
      setBuilderAgentListingsData(null);
      setSearchFilters(INITIAL_SEARCH_FILTERS);
      setPendingSearchTrack(null);
    } catch (e) {
      console.error('Error during logout:', e);
    }
  };

  const replaceScreen = useCallback((screen, params = {}) => {
    const normalizedScreen =
      screen === 'PropertyDetailScreen' ? 'propertyDetail' :
      screen === 'Login' ? 'login' :
      screen === 'Home' ? 'home' :
      screen;

    if (normalizedScreen === 'propertyDetail' && !params.property) {
      console.warn('⚠️ Tried to replace propertyDetail without property.');
      return;
    }

    setScreenStack([]);
    setCurrentScreen(normalizedScreen);

    if (normalizedScreen === 'propertyDetail') {
      setSelectedProperty(params.property);
    }

    if (params.requestId !== undefined) setSelectedRequestId(params.requestId);
    if (params.query !== undefined) setSearchQuery(params.query);

    if (
      params.propertyId ||
      params.propertyName ||
      params.propertyAddress ||
      params.propertyPrice ||
      params.propertyImage
    ) {
      setReportPropertyData({
        propertyId: params.propertyId,
        propertyName: params.propertyName,
        propertyAddress: params.propertyAddress,
        propertyPrice: params.propertyPrice,
        propertyImage: params.propertyImage,
      });
    }

    if (params.propertyPrice) {
      setPaymentData({
        propertyId: params.propertyId,
        propertyName: params.propertyName,
        propertyPrice: params.propertyPrice,
      });
    }

    if (normalizedScreen === 'chat') {
      setChatData({
        chatId: params.chatId,
        inquiryId: params.inquiryId,
      });
    }

    if (normalizedScreen === 'PropertyEditScreen') {
      setEditPropertyData({
        property: params.property,
        userRole: params.userRole,
      });
    }

    if (normalizedScreen === 'ScheduleViewingScreen') {
      setScheduleViewingData({
        propertyId: params.propertyId,
        propertyName: params.propertyName,
        propertyAddress: params.propertyAddress,
        propertyPrice: params.propertyPrice,
        propertyImage: params.propertyImage,
        property: params.property,
      });
    }

    if (normalizedScreen === 'VirtualTourScreen') {
      setVirtualTourData({
        propertyId: params.propertyId,
        propertyName: params.propertyName,
        propertyAddress: params.propertyAddress,
        propertyPrice: params.propertyPrice,
        propertyImages: params.propertyImages,
        property: params.property,
      });
    }
  }, []);

  const navigation = useMemo(() => ({
    navigate: navigateTo,
    goBack,
    replace: replaceScreen,
  }), [navigateTo, goBack, replaceScreen]);

  const handleRegisterSuccess = useCallback((user) => {
    if (user) setUserData(user);
    navigateTo('home');
  }, [navigateTo]);

  const handleNavigateToLogin = useCallback(() => navigateTo('login'), [navigateTo]);

  const handleTabPress = useCallback((tab) => {
    console.log('📱 Tab pressed on global navbar:', tab);

    if (tab === 'home') {
      setScreenStack([]);
      setCurrentScreen('home');
      return;
    }

    const targetScreen =
      tab === 'search' ? 'searchResults' :
      tab === 'favorites' ? 'favorites' :
      tab === 'messages' ? 'messages' :
      tab === 'profile' ? 'profile' : tab;

    if (currentScreen === targetScreen) return;

    setScreenStack(prev => {
      if (prev.length === 0 || prev[0] !== 'home') {
        return ['home'];
      }
      return [prev[0]];
    });
    setCurrentScreen(targetScreen);
  }, [currentScreen]);

  const systemColorScheme = useColorScheme();

  // 🔹 Android Status Bar & Navigation Bar Dynamic Sync
  useEffect(() => {
    const applySystemUI = async () => {
      if (Platform.OS !== 'android') return;

      const isDark = systemColorScheme === 'dark';

      const greenHeaderScreens = [
        'splash',
        'builderDashboard',
        'agentDashboard',
        'addProperty',
        'addPropertyAgent',
        'editProfile',
        'myListings',
        'builderNotifications',
        'agentNotifications',
        'buyerNotifications',
        'assignAgent',
        'buildersDirectory',
        'agentsDirectory',
        'builderAgentListings',
        'PropertyEditScreen',
      ];

      const isGreenHeader = greenHeaderScreens.includes(currentScreen);

      const statusBarColor = '#FFFFFF';

      const navBarButtonStyle = 'dark';

      try {
        NavigationBar.setStyle(navBarButtonStyle);
      } catch (err) {
        console.warn('⚠️ NavigationBar style update error:', err);
      }
    };

    applySystemUI();
  }, [currentScreen, systemColorScheme]);

  // 🔹 Android Hardware Back Button Handler
  useEffect(() => {
    const onBackPress = () => {
      console.log('📱 Physical Back button pressed. currentScreen:', currentScreen, 'stack:', screenStack);

      if (screenStack.length > 0) {
        goBack();
        return true;
      }

      const rootScreens = ['home', 'welcome', 'splash'];
      if (!rootScreens.includes(currentScreen)) {
        if (userData) {
          setCurrentScreen('home');
          setScreenStack([]);
        } else {
          setCurrentScreen('welcome');
          setScreenStack([]);
        }
        return true;
      }

      return false;
    };

    const subscription = BackHandler.addEventListener('hardwareBackPress', onBackPress);
    return () => subscription.remove();
  }, [screenStack, currentScreen, userData, goBack]);

  // 🔹 Fetch Unread Messages Count
  const fetchUnreadCount = async () => {
    try {
      const token = await AsyncStorage.getItem('authToken');
      if (!token) {
        setMessageCount(0);
        return;
      }

      const response = await fetch(`${API_BASE_URL}/chats`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });

      if (!response.ok) {
        if (response.status === 401) {
          setMessageCount(0);
          return;
        }

        console.warn('Unread count request failed:', response.status, response.statusText);
        setMessageCount(0);
        return;
      }

      const data = await response.json();
      const chats = Array.isArray(data) ? data : [];
      const totalUnread = chats.reduce((sum, chat) => sum + (Number(chat.unread) || 0), 0);
      setMessageCount(totalUnread);
    } catch (err) {
      console.warn('Unread count unavailable; backend is unreachable:', err?.message || err);
      setMessageCount(0);
    }
  };

  useEffect(() => {
    if (userData) {
      fetchUnreadCount();
      const interval = setInterval(fetchUnreadCount, 30000);
      return () => clearInterval(interval);
    }
  }, [userData]);

  // 🔹 Load User Data on mount — does NOT auto-navigate to home.
  // userData is only used to inform goBack() whether the user is authenticated.
  useEffect(() => {
    const loadUser = async () => {
      try {
        const savedUser = await AsyncStorage.getItem('user');
        if (savedUser) {
          setUserData(JSON.parse(savedUser));
        }
      } catch (e) {
        console.error('Failed to load user session:', e);
      }
    };
    loadUser();
  }, []);

  const refreshUserData = async () => {
    try {
      const token = await AsyncStorage.getItem('authToken');
      if (!token) return null;

      const response = await fetch(`${API_BASE_URL}/auth/me`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });

      if (response.ok) {
        bumpProfileImageVersion();
        const fullProfile = await response.json();
        setUserData(fullProfile);
        await AsyncStorage.setItem('user', JSON.stringify(fullProfile));
        return fullProfile;
      }
    } catch (err) {
      console.error('Error refreshing user data:', err);
    }
    return null;
  };

  // 🔹 Splash Screen Timeout (fallback)
  useEffect(() => {
    if (currentScreen === 'splash') {
      const splashTimer = setTimeout(() => {
        console.log('⏱️ Splash timeout - auto-navigate to welcome');
        setCurrentScreen('welcome');
      }, 5000);
      return () => clearTimeout(splashTimer);
    }
  }, [currentScreen]);

  const showNavbarScreens = ['home', 'messages', 'profile', 'searchResults', 'favorites', 'builderDashboard', 'agentDashboard'];

  // 🔹 Render Screens
  const renderScreen = () => {
    console.log('🎬 Rendering screen:', currentScreen);

    switch (currentScreen) {

      case 'splash':
        return <SplashScreen onComplete={() => setCurrentScreen('welcome')} />;

      case 'welcome':
        return (
          <WelcomeScreen
            onGetStarted={() => navigateTo('register')}
            onExploreAsBuilder={() => navigateTo('exploreProperties')}
            onNavigateToLogin={() => navigateTo('login')}
          />
        );

      case 'login':
        return (
          <LoginScreen
            navigation={navigation}
            onBack={goBack}
            onNavigateToLoginSuccess={(user) => {
              if (user) setUserData(user);
              navigateTo('home');
            }}
            onForgotPassword={() => navigateTo('forgotPassword')}
            onRegister={() => navigateTo('register')}
          />
        );

      case 'register':
        return (
          <RegisterScreen
            navigation={navigation}
            onBack={goBack}
            onRegisterSuccess={handleRegisterSuccess}
            onNavigateToLogin={handleNavigateToLogin}
          />
        );

      case 'otp':
        return (
          <OTPVerificationScreen
            navigation={navigation}
            onBack={goBack}
            onVerifySuccess={() => navigateTo('home')}
          />
        );

      case 'forgotPassword':
        return (
          <ForgotPassword
            navigation={navigation}
            onBack={goBack}
            // ✅ FIX: Pass onBackToLogin so that after OTP verification on the
            // forgot-password flow, the user is taken to login — not home.
            onBackToLogin={() => navigateTo('login')}
            onResetSuccess={() => navigateTo('login')}
          />
        );

      case 'home':
        return (
          <HomeScreen
            navigation={navigation}
            userName={userData?.name}
            onProfilePress={() => navigateTo('profile')}
            onLogout={resetApp}
            onSearch={(query) => navigateTo('searchResults', { query })}
            onPropertyClick={(property) => navigateTo('propertyDetail', { property })}
          />
        );

      case 'profile':
        return (
          <ProfileScreen
            navigation={navigation}
            userData={userData}
            onBack={goBack}
            onLogout={resetApp}
            onEditProfile={() => navigateTo('editProfile')}
            onMyPreferences={() => navigateTo('myPreferences')}
            onDashboard={() => {
              if (userData?.role === 'builder') navigateTo('builderDashboard');
              else if (userData?.role === 'agent') navigateTo('agentDashboard');
            }}
          />
        );

      case 'myPreferences':
        return (
          <MyPreferencesScreen
            navigation={navigation}
            onBack={goBack}
          />
        );

      case 'propertyDetail':
        return (
          <PropertyDetailScreen
            key={selectedProperty?.id || selectedProperty?.property_id || 'detail'}
            navigation={navigation}
            onBack={goBack}
            user={userData}
            route={{
              params: {
                property: selectedProperty,
              }
            }}
          />
        );

      case 'ownerProfile':
        return (
          <OwnerProfileScreen
            navigation={navigation}
            onBack={goBack}
            route={{
              params: {
                ownerId: ownerProfileData?.ownerId,
                owner: ownerProfileData?.owner,
              },
            }}
            onPropertyClick={(property) => navigateTo('propertyDetail', { property })}
          />
        );

      case 'searchResults':
        return (
          <SearchResultsScreen
            navigation={navigation}
            searchQuery={searchQuery}
            filters={searchFilters}
            onFiltersChange={setSearchFilters}
            pendingSearchTrack={pendingSearchTrack}
            onConsumeSearchTrack={(id) =>
              setPendingSearchTrack((prev) => (prev && prev.id === id ? null : prev))
            }
            onOpenFilters={() => navigateTo('filter')}
            onBack={goBack}
            onPropertyClick={(property) => navigateTo('propertyDetail', { property })}
          />
        );

      case 'filter':
        return (
          <FilterScreen
            navigation={navigation}
            initialFilters={searchFilters}
            onBack={goBack}
            onApplyFilters={(nextFilters) => {
              setSearchFilters(nextFilters);
              setPendingSearchTrack({
                id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
                searchQuery: '',
                source: 'filter_apply',
              });
              goBack();
            }}
          />
        );

      case 'allProperties':
        return (
          <AllPropertiesScreen
            navigation={navigation}
            onBack={goBack}
            onPropertyClick={(property) => navigateTo('propertyDetail', { property })}
          />
        );

      case 'exploreProperties':
        return (
          <ExploreProperties
            navigation={navigation}
            onBack={goBack}
            onPropertyClick={(property) => navigateTo('propertyDetail', { property })}
          />
        );

      case 'builderDashboard':
        return (
          <BuilderDashboard
            navigation={navigation}
            builderName={userData?.name}
            onBack={goBack}
            onPropertyClick={(property) => navigateTo('propertyDetail', { property })}
            onAddProperty={() => navigateTo('addProperty')}
            onAssignAgent={() => navigateTo('assignAgent')}
          />
        );

      case 'assignAgent':
        return (
          <AssignAgentScreen
            navigation={navigation}
            onBack={goBack}
          />
        );

      case 'builderInquiries':
        return (
          <BuilderInquiriesScreen
            navigation={navigation}
            onBack={goBack}
          />
        );

      case 'builderRequests':
        return (
          <BuilderRequestListScreen
            navigation={navigation}
            onBack={goBack}
          />
        );

      case 'builderRequestDetail':
        return (
          <BuilderRequestDetailScreen
            navigation={navigation}
            onBack={goBack}
            requestId={selectedRequestId}
          />
        );

      case 'agentDashboard':
        return (
          <AgentDashboard
            navigation={navigation}
            agentName={userData?.name}
            onBack={goBack}
          />
        );

      case 'buildersDirectory':
        return (
          <BuildersDirectoryScreen
            navigation={navigation}
            onBack={goBack}
          />
        );

      case 'agentsDirectory':
        return (
          <AgentsDirectoryScreen
            navigation={navigation}
            onBack={goBack}
          />
        );

      case 'builderAgentListings':
        return (
          <BuilderAgentListingsScreen
            navigation={navigation}
            onBack={goBack}
            agent={builderAgentListingsData?.agent}
            initialStatus={builderAgentListingsData?.initialStatus || 'all'}
            onPropertyClick={(property) => navigateTo('propertyDetail', { property })}
          />
        );

      case 'agentInquiries':
        return (
          <AgentInquiriesScreen
            navigation={navigation}
            onBack={goBack}
          />
        );

      case 'editProfile':
        return (
          <EditScreen
            navigation={navigation}
            onBack={goBack}
            userData={userData}
            onUpdate={refreshUserData}
          />
        );

      case 'agentNotifications':
        return (
          <AgentNotificationsScreen
            navigation={navigation}
            onBack={goBack}
          />
        );

      case 'builderNotifications':
        return (
          <BuilderNotificationsScreen
            navigation={navigation}
            onBack={goBack}
          />
        );

      case 'buyerNotifications':
        return (
          <BuyerNotificationsScreen
            navigation={navigation}
            onBack={goBack}
          />
        );

      case 'addProperty':
        return (
          <AddProperty
            onBack={goBack}
            onPropertyAdded={() => navigateTo('builderDashboard')}
          />
        );

      case 'addPropertyAgent':
        return (
          <AddPropertiesAgent
            onBack={goBack}
            onPropertyAdded={() => navigateTo('agentDashboard')}
          />
        );

      case 'myListings':
        return (
          <MyListingsScreen
            navigation={{
              navigate: navigateTo,
              goBack: goBack
            }}
          />
        );

      case 'PropertyEditScreen':
        return (
          <PropertyEditScreen
            navigation={navigation}
            onBack={goBack}
            property={editPropertyData?.property}
            userRole={editPropertyData?.userRole}
            onSaved={(updatedProperty) => {
              if (updatedProperty) {
                setSelectedProperty(prev => (prev ? { ...prev, ...updatedProperty } : updatedProperty));
              }
              if (typeof editPropertyData?.onSaved === 'function') {
                editPropertyData.onSaved(updatedProperty);
              }
              setEditPropertyData(prev => ({ ...prev, savedAt: Date.now() }));
            }}
          />
        );

      case 'ReportPropertyScreen':
        return (
          <ReportPropertyScreen
            navigation={navigation}
            onBack={goBack}
            route={{
              params: {
                propertyId: reportPropertyData?.propertyId || 'property-001',
                propertyName: reportPropertyData?.propertyName || 'Modern Luxury Villa',
                propertyAddress: reportPropertyData?.propertyAddress || '1245 Sunset Boulevard, Beverly Hills, CA 90210',
                propertyPrice: reportPropertyData?.propertyPrice || '$789,000',
                propertyImage: reportPropertyData?.propertyImage || 'https://images.unsplash.com/photo-1706808849780-7a04fbac83ef',
              },
            }}
          />
        );

      case 'PaymentScreen':
        return (
          <PaymentScreen
            navigation={navigation}
            onBack={goBack}
            route={{
              params: {
                propertyId: paymentData?.propertyId || 'property-001',
                propertyName: paymentData?.propertyName || 'Modern Luxury Villa',
                propertyPrice: paymentData?.propertyPrice || '$789,000',
              },
            }}
          />
        );

      case 'chat':
        return (
          <ChatScreen
            navigation={navigation}
            onBack={goBack}
            route={{
              params: {
                chatId: chatData?.chatId,
                inquiryId: chatData?.inquiryId,
              }
            }}
            user={userData}
          />
        );

      case 'messages':
        return (
          <ChatListScreen
            navigation={navigation}
            onBack={goBack}
            user={userData}
          />
        );

      case 'favorites':
        return (
          <FavoritesScreen
            navigation={navigation}
            onBack={goBack}
            onPropertyClick={(property) => navigateTo('propertyDetail', { property })}
          />
        );

      case 'ScheduleViewingScreen':
        return (
          <ScheduleViewingScreen
            navigation={navigation}
            onBack={goBack}
            route={{
              params: {
                propertyId: scheduleViewingData?.propertyId,
                propertyName: scheduleViewingData?.propertyName,
                propertyAddress: scheduleViewingData?.propertyAddress,
                propertyPrice: scheduleViewingData?.propertyPrice,
                propertyImage: scheduleViewingData?.propertyImage,
                property: scheduleViewingData?.property,
              },
            }}
            user={userData}
          />
        );

      case 'VirtualTourScreen':
        return (
          <VirtualTourScreen
            navigation={navigation}
            onBack={goBack}
            route={{
              params: {
                propertyId: virtualTourData?.propertyId,
                propertyName: virtualTourData?.propertyName,
                propertyAddress: virtualTourData?.propertyAddress,
                propertyPrice: virtualTourData?.propertyPrice,
                propertyImages: virtualTourData?.propertyImages,
                property: virtualTourData?.property,
              },
            }}
            user={userData}
          />
        );

      default:
        console.warn('⚠️ Unknown screen:', currentScreen);
        return (
          <WelcomeScreen
            onGetStarted={() => navigateTo('register')}
            onExploreAsBuilder={() => navigateTo('exploreProperties')}
            onNavigateToLogin={() => navigateTo('login')}
          />
        );
    }
  };

  const styles = StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: '#fff',
    },
  });

  const isDarkTheme = systemColorScheme === 'dark';
  const greenHeaderScreens = [
    'splash',
    'builderDashboard',
    'agentDashboard',
    'addProperty',
    'addPropertyAgent',
    'editProfile',
    'myListings',
    'builderNotifications',
    'agentNotifications',
    'buyerNotifications',
    'assignAgent',
    'buildersDirectory',
    'agentsDirectory',
    'builderAgentListings',
    'PropertyEditScreen',
    'ownerProfile',
    'myPreferences',
  ];
  const isGreenHeader = greenHeaderScreens.includes(currentScreen);

  // const statusBgColor = isGreenHeader ? '#2D6A4F' : (isDarkTheme ? '#111827' : '#FFFFFF');
  // const statusStyle = isGreenHeader ? 'light' : (isDarkTheme ? 'light' : 'dark');
  const statusBgColor = isGreenHeader ? '#2D6A4F' : '#FFFFFF';
  const statusStyle = isGreenHeader ? 'light' : 'dark';

  return (
    <SafeAreaProvider>
      <UserProvider user={userData} setUser={setUserData}>
        <NotificationsProvider userId={userData?.id}>
          <FavoritesProvider userId={userData?.id}>
            <StatusBar style={statusStyle} backgroundColor={statusBgColor} />
            <SafeAreaView style={{ flex: 1, backgroundColor: statusBgColor }} edges={['top', 'left', 'right']}>
              <View style={styles.container}>
                {renderScreen()}

                {showNavbarScreens.includes(currentScreen) && (
                  <UserNavigator
                    activeTab={currentScreen}
                    onTabPress={handleTabPress}
                    messageCount={messageCount}
                    userRole={userData?.role}
                  />
                )}
              </View>
            </SafeAreaView>
          </FavoritesProvider>
        </NotificationsProvider>
      </UserProvider>
    </SafeAreaProvider>
  );
}