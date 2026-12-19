import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  FlatList,
  Modal,
  StatusBar,
  Platform,
  ActivityIndicator,
  KeyboardAvoidingView,
  useWindowDimensions,
} from 'react-native';
import {
  Search,
  Home,
  ArrowLeft,
  SlidersHorizontal,
  MapPin,
  X,
  ChevronDown,
  Check,
  AlertCircle,
  RefreshCw,
} from 'lucide-react-native';
import { API_BASE_URL } from '../../../utils/api';
import { useFavorites } from '../../../context/FavoritesContext';
import PropertyCard from '../components/PropertyCard';
import {
  INITIAL_SEARCH_FILTERS,
  EMIRATE_LABEL_MAP,
  SORT_OPTIONS,
  CURRENCY_SCOPE_OPTIONS,
  LISTING_TYPE_FILTER_OPTIONS,
  FALLBACK_VIEW_OPTIONS,
  handleCurrencyScopeChange,
  handleEmirateChange,
  handleListingTypeChange,
  matchEmirateSlug,
  getUaeLocationSuggestions,
  buildPropertyFilterQueryString,
  getActiveFilterChips,
  countActiveFilters,
  trackSearchActivity,
} from '../utils/propertySearchUtils';

const BRAND_GREEN = '#2D6A4F';
const BRAND_BLUE = '#2563EB';
const PAGE_SIZE = 20;

export default function SearchResultsScreen({
  navigation,
  searchQuery: initialQuery = '',
  filters: externalFilters,
  onFiltersChange,
  pendingSearchTrack = null,
  onConsumeSearchTrack,
  onOpenFilters,
  onPropertyClick,
  onBack,
}) {
  const { width: screenWidth } = useWindowDimensions();
  const isTablet = screenWidth >= 768 && screenWidth < 1024;
  const isDesktop = screenWidth >= 1024;
  const numColumns = isDesktop ? 3 : isTablet ? 2 : 1;
  const horizontalPad = isDesktop ? 32 : isTablet ? 24 : 16;
  const cardGap = 14;
  const cardWidth =
    numColumns === 1
      ? screenWidth - horizontalPad * 2
      : (screenWidth - horizontalPad * 2 - cardGap * (numColumns - 1)) / numColumns;

  const { isFavorited, toggleFavorite } = useFavorites();

  // Single source of truth: use external filters from App.jsx when provided
  const [localFilters, setLocalFilters] = useState(() => ({
    ...INITIAL_SEARCH_FILTERS,
    ...(externalFilters || {}),
  }));
  const filters = externalFilters !== undefined ? externalFilters : localFilters;

  const setFilters = useCallback(
    (updater) => {
      if (typeof onFiltersChange === 'function') {
        onFiltersChange((prev) => {
          const base = { ...INITIAL_SEARCH_FILTERS, ...(prev ?? filters) };
          return typeof updater === 'function' ? updater(base) : updater;
        });
      } else {
        setLocalFilters((prev) => {
          const base = { ...INITIAL_SEARCH_FILTERS, ...prev };
          return typeof updater === 'function' ? updater(base) : updater;
        });
      }
    },
    [onFiltersChange, filters]
  );

  // Sync initialQuery param once if supplied from Home search
  const appliedInitialQueryRef = useRef('');
  useEffect(() => {
    const trimmed = String(initialQuery || '').trim();
    if (!trimmed || appliedInitialQueryRef.current === trimmed) return;
    appliedInitialQueryRef.current = trimmed;
    const emSlug = matchEmirateSlug(trimmed);
    setFilters((prev) =>
      emSlug
        ? handleEmirateChange(prev, emSlug)
        : prev.currencyCode === 'INR'
          ? { ...prev, legacyCity: trimmed }
          : { ...prev, community: trimmed }
    );
  }, [initialQuery, setFilters]);

  const authTokenRef = useRef(null);
  const localSubmissionRef = useRef(null);
  const trackedIdsRef = useRef(new Set());
  const pendingTrackRef = useRef(pendingSearchTrack);
  useEffect(() => {
    pendingTrackRef.current = pendingSearchTrack;
  }, [pendingSearchTrack]);

  const [viewOptions, setViewOptions] = useState(FALLBACK_VIEW_OPTIONS);
  const [locationInput, setLocationInput] = useState(
    () =>
      filters.community ||
      (filters.emirate ? EMIRATE_LABEL_MAP[filters.emirate] || filters.emirate : '') ||
      filters.legacyCity ||
      ''
  );
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [sortModalVisible, setSortModalVisible] = useState(false);

  // Keep search input synchronized with applied filter state when returning from FilterScreen
  useEffect(() => {
    if (filters.currencyCode === 'INR') {
      setLocationInput(filters.legacyCity || '');
    } else if (filters.community) {
      setLocationInput(filters.community);
    } else if (filters.emirate) {
      setLocationInput(EMIRATE_LABEL_MAP[filters.emirate] || filters.emirate);
    } else {
      setLocationInput('');
    }
  }, [filters.currencyCode, filters.emirate, filters.community, filters.legacyCity]);

  // Fetch auth token and active scenic view options
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const token = await AsyncStorage.getItem('authToken');
        if (!cancelled) authTokenRef.current = token;
      } catch {
        // ignore
      }
      try {
        const res = await fetch(`${API_BASE_URL}/properties/views`);
        if (!res.ok) return;
        const data = await res.json();
        if (!cancelled && data?.success && Array.isArray(data.views) && data.views.length > 0) {
          setViewOptions(data.views);
        }
      } catch {
        // keep fallback
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Backend search results + pagination state
  const [properties, setProperties] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState(null);
  const fetchSeqRef = useRef(0);

  const queryKey = useMemo(
    () => buildPropertyFilterQueryString(filters, { limit: PAGE_SIZE, offset: 0 }),
    [filters]
  );

  const fetchProperties = useCallback(
    async ({ offset = 0, append = false } = {}) => {
      const seq = ++fetchSeqRef.current;
      if (append) setIsLoadingMore(true);
      else setIsLoading(true);
      setError(null);

      try {
        const qs = buildPropertyFilterQueryString(filters, { limit: PAGE_SIZE, offset });
        const token = authTokenRef.current || (await AsyncStorage.getItem('authToken'));
        authTokenRef.current = token;
        const headers = token ? { Authorization: `Bearer ${token}` } : {};
        const res = await fetch(`${API_BASE_URL}/properties?${qs}`, { headers });
        const data = await res.json();

        if (seq !== fetchSeqRef.current) return;
        if (!res.ok || !data?.success) {
          throw new Error(data?.message || `Failed to load properties (${res.status})`);
        }

        const list = Array.isArray(data.properties) ? data.properties : [];
        setProperties((prev) => (append ? [...prev, ...list] : list));
        setHasMore(list.length === PAGE_SIZE);

        // Track ONLY explicit submitted searches / applied filters (never pagination or passive loads)
        if (!append && offset === 0) {
          const candidate = localSubmissionRef.current || pendingTrackRef.current;
          if (candidate && candidate.id && !trackedIdsRef.current.has(candidate.id)) {
            trackedIdsRef.current.add(candidate.id);
            if (localSubmissionRef.current?.id === candidate.id) {
              localSubmissionRef.current = null;
            }
            if (pendingTrackRef.current?.id === candidate.id) {
              onConsumeSearchTrack?.(candidate.id);
            }
            if (token) {
              trackSearchActivity({
                apiBaseUrl: API_BASE_URL,
                token,
                filters,
                searchQuery: candidate.searchQuery || '',
                resultCount: list.length,
                source: candidate.source || 'filter',
              });
            }
          }
        }
      } catch (e) {
        if (seq !== fetchSeqRef.current) return;
        if (!append) setProperties([]);
        setHasMore(false);
        setError(e.message || 'Unable to load properties. Please try again.');
      } finally {
        if (seq === fetchSeqRef.current) {
          setIsLoading(false);
          setIsLoadingMore(false);
        }
      }
    },
    [filters, onConsumeSearchTrack]
  );

  useEffect(() => {
    fetchProperties({ offset: 0, append: false });
  }, [queryKey, fetchProperties]);

  const handleLoadMore = () => {
    if (isLoading || isLoadingMore || !hasMore) return;
    fetchProperties({ offset: properties.length, append: true });
  };

  const suggestions = useMemo(() => {
    if (filters.currencyCode === 'INR') return [];
    return getUaeLocationSuggestions(filters.emirate, locationInput);
  }, [filters.currencyCode, filters.emirate, locationInput]);

  const handleSuggestionSelect = (item) => {
    setShowSuggestions(false);
    localSubmissionRef.current = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      searchQuery: item.label,
      source: 'suggestion',
    };
    if (item.type === 'emirate') {
      setLocationInput(item.label);
      setFilters((prev) => handleEmirateChange(prev, item.emirate));
    } else {
      setLocationInput(item.label);
      setFilters((prev) => ({
        ...prev,
        currencyCode: prev.currencyCode === 'INR' ? 'AED' : prev.currencyCode,
        emirate: item.emirate || prev.emirate,
        community: item.label,
        legacyCity: '',
      }));
    }
  };

  const handleLocationSubmit = () => {
    setShowSuggestions(false);
    const text = locationInput.trim();
    if (!text) {
      localSubmissionRef.current = null;
      setFilters((prev) => ({ ...prev, emirate: '', community: '', legacyCity: '' }));
      return;
    }
    const prevKey = queryKey;
    localSubmissionRef.current = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      searchQuery: text,
      source: 'search_bar',
    };
    if (filters.currencyCode === 'INR') {
      const next = { ...filters, legacyCity: text };
      setFilters(next);
      if (buildPropertyFilterQueryString(next, { limit: PAGE_SIZE, offset: 0 }) === prevKey) {
        fetchProperties({ offset: 0, append: false });
      }
      return;
    }
    const matchedEmirate = matchEmirateSlug(text);
    const next = matchedEmirate
      ? handleEmirateChange(filters, matchedEmirate)
      : { ...filters, community: text };
    setFilters(next);
    if (buildPropertyFilterQueryString(next, { limit: PAGE_SIZE, offset: 0 }) === prevKey) {
      fetchProperties({ offset: 0, append: false });
    }
  };

  const handleClearSearchText = () => {
    setLocationInput('');
    setShowSuggestions(false);
    setFilters((prev) => ({ ...prev, emirate: '', community: '', legacyCity: '' }));
  };

  const handleClearAll = () => {
    setLocationInput('');
    setShowSuggestions(false);
    setFilters({ ...INITIAL_SEARCH_FILTERS });
  };

  const handleSortSelect = (nextSort) => {
    setSortModalVisible(false);
    setFilters((prev) => {
      const updated = { ...prev, sort: nextSort };
      if ((nextSort === 'price_asc' || nextSort === 'price_desc') && prev.currencyCode === 'ALL') {
        updated.currencyCode = 'AED';
      }
      return updated;
    });
  };

  const openFiltersScreen = () => {
    setShowSuggestions(false);
    if (typeof onOpenFilters === 'function') {
      onOpenFilters();
    } else if (typeof navigation?.navigate === 'function') {
      navigation.navigate('filter');
    }
  };

  const handleBackPress = () => {
    if (typeof onBack === 'function') onBack();
    else if (typeof navigation?.goBack === 'function') navigation.goBack();
    else if (typeof navigation?.navigate === 'function') navigation.navigate('home');
  };

  const activeChips = useMemo(
    () => getActiveFilterChips(filters, viewOptions),
    [filters, viewOptions]
  );
  const activeCount = countActiveFilters(filters);
  const currentSortLabel =
    SORT_OPTIONS.find((s) => s.value === filters.sort)?.label || 'Newest First';

  const resultHeading = filters.community
    ? filters.community
    : filters.emirate
      ? EMIRATE_LABEL_MAP[filters.emirate] || filters.emirate
      : filters.legacyCity
        ? filters.legacyCity
        : filters.currencyCode === 'INR'
          ? 'Legacy INR Listings'
          : 'UAE Properties';

  const renderCard = ({ item, index }) => (
    <View
      style={{
        width: cardWidth,
        marginBottom: 14,
        marginRight: numColumns > 1 && (index + 1) % numColumns !== 0 ? cardGap : 0,
      }}
    >
      <PropertyCard
        property={item}
        style={{ width: cardWidth }}
        imageHeight={isDesktop || isTablet ? 190 : 185}
        isFavorited={isFavorited(item.id)}
        onToggleFavorite={() => toggleFavorite(item.id)}
        onPress={() => onPropertyClick && onPropertyClick(item)}
      />
    </View>
  );

  const renderFooter = () => {
    if (isLoadingMore) {
      return (
        <View style={styles.footerLoader}>
          <ActivityIndicator size="small" color={BRAND_GREEN} />
          <Text style={styles.footerText}>Loading more properties...</Text>
        </View>
      );
    }
    if (hasMore && properties.length > 0) {
      return (
        <TouchableOpacity style={styles.loadMoreBtn} onPress={handleLoadMore} activeOpacity={0.8}>
          <Text style={styles.loadMoreText}>Load More</Text>
        </TouchableOpacity>
      );
    }
    return <View style={{ height: 110 }} />;
  };

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior="padding"
      keyboardVerticalOffset={Platform.OS === 'android' ? 0 : 0}
    >
      <StatusBar barStyle="dark-content" backgroundColor="#FFFFFF" />

      {/* Compact Header (App.jsx already applies top safe area) */}
      <View style={styles.header}>
        <View style={[styles.topBar, { paddingHorizontal: horizontalPad }]}>
          <View style={styles.topBarLeft}>
            <TouchableOpacity style={styles.iconBtn} onPress={handleBackPress} activeOpacity={0.7}>
              <ArrowLeft size={20} color="#111827" strokeWidth={2.2} />
            </TouchableOpacity>
            <View style={styles.brandRow}>
              <View style={styles.logoBox}>
                <Home size={16} color="#FFFFFF" strokeWidth={2.3} />
              </View>
              <Text style={styles.brandText}>EstateHub</Text>
            </View>
          </View>

          <TouchableOpacity
            style={styles.filterHeaderBtn}
            onPress={openFiltersScreen}
            activeOpacity={0.75}
          >
            <SlidersHorizontal size={18} color={BRAND_GREEN} strokeWidth={2.3} />
            {activeCount > 0 && (
              <View style={styles.badgeCircle}>
                <Text style={styles.badgeCircleText}>{activeCount}</Text>
              </View>
            )}
          </TouchableOpacity>
        </View>

        {/* UAE Location Search Input */}
        <View
          style={[
            styles.searchWrap,
            { paddingHorizontal: horizontalPad, zIndex: showSuggestions ? 50 : 1 },
          ]}
        >
          <View style={styles.searchBar}>
            <Search size={18} color="#6B7280" strokeWidth={2.2} />
            <TextInput
              style={styles.searchInput}
              placeholder={
                filters.currencyCode === 'INR'
                  ? 'Search legacy city (e.g. Pune)...'
                  : 'Search Emirate or Community...'
              }
              placeholderTextColor="#9CA3AF"
              value={locationInput}
              onFocus={() => setShowSuggestions(true)}
              onBlur={() => setTimeout(() => setShowSuggestions(false), 180)}
              onChangeText={(text) => {
                setLocationInput(text);
                setShowSuggestions(true);
              }}
              onSubmitEditing={handleLocationSubmit}
              returnKeyType="search"
            />
            {locationInput.length > 0 && (
              <TouchableOpacity onPress={handleClearSearchText} style={styles.clearInputBtn}>
                <X size={16} color="#9CA3AF" />
              </TouchableOpacity>
            )}
            <TouchableOpacity style={styles.searchGoBtn} onPress={handleLocationSubmit} activeOpacity={0.8}>
              <Search size={16} color="#FFFFFF" strokeWidth={2.4} />
            </TouchableOpacity>
          </View>

          {showSuggestions && suggestions.length > 0 && (
            <View style={styles.dropdown}>
              <ScrollView
                nestedScrollEnabled
                keyboardShouldPersistTaps="handled"
                style={{ maxHeight: 210 }}
              >
                {suggestions.map((item, idx) => (
                  <TouchableOpacity
                    key={`${item.type}-${item.emirate}-${item.label}`}
                    style={[
                      styles.dropdownItem,
                      idx < suggestions.length - 1 && styles.dropdownBorder,
                    ]}
                    activeOpacity={0.7}
                    onPress={() => handleSuggestionSelect(item)}
                  >
                    <MapPin
                      size={14}
                      color={item.type === 'emirate' ? BRAND_GREEN : BRAND_BLUE}
                    />
                    <Text style={styles.dropdownText}>{item.label}</Text>
                    <Text style={styles.dropdownTag}>
                      {item.type === 'emirate'
                        ? 'Emirate'
                        : EMIRATE_LABEL_MAP[item.emirate] || ''}
                    </Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            </View>
          )}
        </View>

        {/* Quick Listing & Currency Pills */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={[styles.quickRow, { paddingHorizontal: horizontalPad }]}
        >
          {LISTING_TYPE_FILTER_OPTIONS.map((opt) => {
            const active = filters.listingType === opt.value;
            return (
              <TouchableOpacity
                key={`lt-${opt.value || 'all'}`}
                style={[
                  styles.quickChip,
                  active && (opt.value === 'rent' ? styles.quickChipBlue : styles.quickChipGreen),
                ]}
                activeOpacity={0.75}
                onPress={() => setFilters((prev) => handleListingTypeChange(prev, opt.value))}
              >
                <Text style={[styles.quickChipText, active && styles.quickChipTextActive]}>
                  {opt.label}
                </Text>
              </TouchableOpacity>
            );
          })}
          <View style={styles.quickDivider} />
          {CURRENCY_SCOPE_OPTIONS.map((opt) => {
            const active = filters.currencyCode === opt.value;
            return (
              <TouchableOpacity
                key={`cur-${opt.value}`}
                style={[styles.quickChip, active && styles.quickChipDark]}
                activeOpacity={0.75}
                onPress={() => setFilters((prev) => handleCurrencyScopeChange(prev, opt.value))}
              >
                <Text style={[styles.quickChipText, active && styles.quickChipTextActive]}>
                  {opt.value === 'ALL' ? 'All' : opt.value}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        {/* Results Meta & Sort Bar */}
        <View style={[styles.metaBar, { paddingHorizontal: horizontalPad }]}>
          <View style={{ flex: 1 }}>
            <Text style={styles.resultsTitle} numberOfLines={1}>
              {resultHeading}
            </Text>
            <Text style={styles.resultsCount}>
              {isLoading
                ? 'Searching...'
                : `${properties.length}${hasMore ? '+' : ''} propert${properties.length === 1 ? 'y' : 'ies'}`}
            </Text>
          </View>

          <TouchableOpacity
            style={styles.sortBtn}
            activeOpacity={0.75}
            onPress={() => setSortModalVisible(true)}
          >
            <Text style={styles.sortBtnText} numberOfLines={1}>
              {currentSortLabel}
            </Text>
            <ChevronDown size={15} color="#374151" />
          </TouchableOpacity>
        </View>

        {/* Active Filter Chips */}
        {activeChips.length > 0 && (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={[styles.activeChipsRow, { paddingHorizontal: horizontalPad }]}
          >
            {activeChips.map((chip) => (
              <TouchableOpacity
                key={chip.id}
                style={styles.activeChip}
                activeOpacity={0.75}
                onPress={() => setFilters((prev) => chip.onRemove(prev))}
              >
                <Text style={styles.activeChipText}>{chip.label}</Text>
                <X size={12} color="#FFFFFF" strokeWidth={2.8} />
              </TouchableOpacity>
            ))}
            <TouchableOpacity style={styles.clearAllChip} onPress={handleClearAll} activeOpacity={0.75}>
              <Text style={styles.clearAllChipText}>Clear All</Text>
            </TouchableOpacity>
          </ScrollView>
        )}
      </View>

      {/* Results List */}
      {isLoading ? (
        <View style={styles.centerState}>
          <ActivityIndicator size="large" color={BRAND_GREEN} />
          <Text style={styles.stateSub}>Loading properties...</Text>
        </View>
      ) : error ? (
        <View style={styles.centerState}>
          <AlertCircle size={42} color="#DC2626" strokeWidth={1.8} />
          <Text style={styles.stateTitle}>Unable to load results</Text>
          <Text style={styles.stateSub}>{error}</Text>
          <TouchableOpacity
            style={styles.retryBtn}
            activeOpacity={0.8}
            onPress={() => fetchProperties({ offset: 0, append: false })}
          >
            <RefreshCw size={15} color="#FFFFFF" strokeWidth={2.4} />
            <Text style={styles.retryBtnText}>Retry</Text>
          </TouchableOpacity>
        </View>
      ) : properties.length === 0 ? (
        <View style={styles.centerState}>
          <Search size={44} color="#D1D5DB" strokeWidth={1.8} />
          <Text style={styles.stateTitle}>No properties found</Text>
          <Text style={styles.stateSub}>
            {activeChips.length > 0
              ? 'Try removing or adjusting your selected filters.'
              : 'No matching listings are currently available.'}
          </Text>
          {activeChips.length > 0 && (
            <TouchableOpacity style={styles.retryBtn} onPress={handleClearAll} activeOpacity={0.8}>
              <Text style={styles.retryBtnText}>Clear All Filters</Text>
            </TouchableOpacity>
          )}
        </View>
      ) : (
        <FlatList
          key={`cols-${numColumns}`}
          data={properties}
          keyExtractor={(item, idx) => String(item.id ?? idx)}
          numColumns={numColumns}
          renderItem={renderCard}
          contentContainerStyle={{
            paddingHorizontal: horizontalPad,
            paddingTop: 14,
            paddingBottom: 100,
          }}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          onEndReached={handleLoadMore}
          onEndReachedThreshold={0.4}
          ListFooterComponent={renderFooter}
        />
      )}

      {/* Floating Refine Button */}
      <TouchableOpacity
        style={styles.fab}
        activeOpacity={0.9}
        onPress={openFiltersScreen}
      >
        <SlidersHorizontal size={16} color="#FFFFFF" strokeWidth={2.4} />
        <Text style={styles.fabText}>
          {activeCount > 0 ? `Filters (${activeCount})` : 'Refine Search'}
        </Text>
      </TouchableOpacity>

      {/* Sort Modal */}
      <Modal
        visible={sortModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setSortModalVisible(false)}
      >
        <TouchableOpacity
          style={styles.modalOverlay}
          activeOpacity={1}
          onPress={() => setSortModalVisible(false)}
        >
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Sort Properties</Text>
            {SORT_OPTIONS.map((opt) => {
              const active = filters.sort === opt.value;
              return (
                <TouchableOpacity
                  key={opt.value}
                  style={[styles.sortOptionRow, active && styles.sortOptionRowActive]}
                  activeOpacity={0.75}
                  onPress={() => handleSortSelect(opt.value)}
                >
                  <Text style={[styles.sortOptionText, active && styles.sortOptionTextActive]}>
                    {opt.label}
                  </Text>
                  {active && <Check size={17} color={BRAND_GREEN} strokeWidth={2.8} />}
                </TouchableOpacity>
              );
            })}
          </View>
        </TouchableOpacity>
      </Modal>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F9FAFB' },
  header: {
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E5E7EB',
    paddingTop: 8,
    paddingBottom: 10,
    zIndex: 20,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  topBarLeft: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  iconBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#F3F4F6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  logoBox: {
    width: 30,
    height: 30,
    borderRadius: 9,
    backgroundColor: BRAND_GREEN,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandText: { fontSize: 17, fontWeight: '700', color: '#111827', letterSpacing: -0.3 },
  filterHeaderBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  badgeCircle: {
    position: 'absolute',
    top: -5,
    right: -5,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: BRAND_GREEN,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  badgeCircleText: { color: '#FFFFFF', fontSize: 10, fontWeight: '800' },
  searchWrap: { position: 'relative', marginBottom: 10 },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F9FAFB',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#D1D5DB',
    paddingLeft: 12,
    paddingRight: 5,
    height: 46,
    gap: 8,
  },
  searchInput: { flex: 1, fontSize: 14, color: '#111827', fontWeight: '500' },
  clearInputBtn: { padding: 4 },
  searchGoBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: BRAND_GREEN,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dropdown: {
    position: 'absolute',
    left: 16,
    right: 16,
    top: 50,
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    elevation: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.12,
    shadowRadius: 8,
    zIndex: 100,
    overflow: 'hidden',
  },
  dropdownItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 11,
    gap: 8,
  },
  dropdownBorder: { borderBottomWidth: 1, borderBottomColor: '#F3F4F6' },
  dropdownText: { flex: 1, fontSize: 14, fontWeight: '600', color: '#111827' },
  dropdownTag: { fontSize: 11.5, color: '#6B7280', fontWeight: '500' },
  quickRow: { gap: 7, paddingBottom: 10, alignItems: 'center' },
  quickDivider: { width: 1, height: 18, backgroundColor: '#E5E7EB', marginHorizontal: 2 },
  quickChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: '#F3F4F6',
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  quickChipGreen: { backgroundColor: BRAND_GREEN, borderColor: BRAND_GREEN },
  quickChipBlue: { backgroundColor: BRAND_BLUE, borderColor: BRAND_BLUE },
  quickChipDark: { backgroundColor: '#111827', borderColor: '#111827' },
  quickChipText: { fontSize: 12, fontWeight: '700', color: '#374151' },
  quickChipTextActive: { color: '#FFFFFF' },
  metaBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  resultsTitle: { fontSize: 16, fontWeight: '800', color: '#111827' },
  resultsCount: { fontSize: 12, fontWeight: '600', color: '#6B7280', marginTop: 1 },
  sortBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#D1D5DB',
    backgroundColor: '#F9FAFB',
    maxWidth: 170,
  },
  sortBtnText: { fontSize: 12, fontWeight: '700', color: '#374151' },
  activeChipsRow: { gap: 7, paddingTop: 9, alignItems: 'center' },
  activeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: BRAND_GREEN,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 10,
  },
  activeChipText: { color: '#FFFFFF', fontSize: 12, fontWeight: '600' },
  clearAllChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
  },
  clearAllChipText: { color: '#DC2626', fontSize: 12, fontWeight: '700' },
  centerState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
    paddingBottom: 60,
  },
  stateTitle: { fontSize: 18, fontWeight: '700', color: '#111827', marginTop: 14 },
  stateSub: {
    fontSize: 14,
    color: '#6B7280',
    textAlign: 'center',
    marginTop: 6,
    lineHeight: 20,
  },
  retryBtn: {
    marginTop: 18,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: BRAND_GREEN,
    paddingHorizontal: 20,
    paddingVertical: 11,
    borderRadius: 12,
  },
  retryBtnText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
  footerLoader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 20,
    paddingBottom: 100,
  },
  footerText: { fontSize: 13, color: '#6B7280', fontWeight: '600' },
  loadMoreBtn: {
    alignSelf: 'center',
    marginTop: 8,
    marginBottom: 100,
    paddingHorizontal: 24,
    paddingVertical: 11,
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: BRAND_GREEN,
  },
  loadMoreText: { fontSize: 13.5, fontWeight: '700', color: BRAND_GREEN },
  fab: {
    position: 'absolute',
    alignSelf: 'center',
    bottom: Platform.OS === 'web' ? 102 : 90,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#111827',
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 24,
    elevation: 6,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.2,
    shadowRadius: 6,
  },
  fabText: { color: '#FFFFFF', fontSize: 13.5, fontWeight: '700' },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'flex-end',
  },
  modalCard: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: Platform.OS === 'ios' ? 36 : 22,
  },
  modalTitle: { fontSize: 17, fontWeight: '800', color: '#111827', marginBottom: 12 },
  sortOptionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 13,
    paddingHorizontal: 12,
    borderRadius: 12,
    marginBottom: 4,
  },
  sortOptionRowActive: { backgroundColor: '#ECFDF5' },
  sortOptionText: { fontSize: 15, fontWeight: '600', color: '#374151' },
  sortOptionTextActive: { color: BRAND_GREEN, fontWeight: '700' },
});
