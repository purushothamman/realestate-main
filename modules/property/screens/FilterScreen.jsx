import React, { useState, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  TextInput,
  StyleSheet,
  StatusBar,
  KeyboardAvoidingView,
  Platform,
  Alert,
} from 'react-native';
import {
  ChevronLeft,
  MapPin,
  Building2,
  Home,
  Trees,
  Store,
  Bed,
  Bath,
  Car,
  Eye,
  Clock,
  KeyRound,
  Check,
  X,
  Info,
} from 'lucide-react-native';
import { API_BASE_URL } from '../../../utils/api';
import {
  INITIAL_SEARCH_FILTERS,
  CURRENCY_SCOPE_OPTIONS,
  LISTING_TYPE_FILTER_OPTIONS,
  PROPERTY_TYPE_FILTER_OPTIONS,
  UAE_EMIRATES,
  RENTAL_PERIOD_OPTIONS,
  COMPLETION_STATUS_OPTIONS,
  OWNERSHIP_TYPE_OPTIONS,
  COMMERCIAL_SUBTYPE_OPTIONS,
  RESIDENTIAL_FURNISHING_OPTIONS,
  COMMERCIAL_FURNISHING_OPTIONS,
  BEDROOM_FILTER_OPTIONS,
  BATHROOM_FILTER_OPTIONS,
  PARKING_FILTER_OPTIONS,
  FALLBACK_VIEW_OPTIONS,
  sanitizeIntInput,
  handleCurrencyScopeChange,
  handleEmirateChange,
  handleListingTypeChange,
  handlePropertyTypeChange,
  handleStudioFilterToggle,
  handleBedroomFilterSelect,
  handlePriceInputChange,
  getCommunitySuggestionsForEmirate,
  validateFilterRanges,
  countActiveFilters,
} from '../utils/propertySearchUtils';

const BRAND_GREEN = '#2D6A4F';
const BRAND_BLUE = '#2563EB';

const PROPERTY_TYPE_ICONS = {
  apartment: Building2,
  villa: Home,
  plot: Trees,
  commercial: Store,
};

const FilterScreen = ({
  initialFilters = INITIAL_SEARCH_FILTERS,
  onBack,
  onApplyFilters,
  navigation,
}) => {
  const [draft, setDraft] = useState(() => ({
    ...INITIAL_SEARCH_FILTERS,
    ...(initialFilters || {}),
  }));
  const [viewOptions, setViewOptions] = useState(FALLBACK_VIEW_OPTIONS);
  const [validationError, setValidationError] = useState(null);

  useEffect(() => {
    setDraft({
      ...INITIAL_SEARCH_FILTERS,
      ...(initialFilters || {}),
    });
    setValidationError(null);
  }, [initialFilters]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`${API_BASE_URL}/properties/views`);
        if (!res.ok) return;
        const data = await res.json();
        if (!cancelled && data?.success && Array.isArray(data.views) && data.views.length > 0) {
          setViewOptions(data.views);
        }
      } catch {
        // Fallback options stay active
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const isLegacyInr = draft.currencyCode === 'INR';
  const isRent = draft.listingType === 'rent';
  const pt = draft.propertyType;
  const isPlot = pt === 'plot';
  const isCommercial = pt === 'commercial';
  const isVilla = pt === 'villa';
  const showStudio = pt === '' || pt === 'apartment';
  const showResidentialRooms = pt === '' || pt === 'apartment' || pt === 'villa';
  const showBua = pt !== 'plot';
  const showPlotArea = pt === 'plot' || pt === 'villa';
  const showCompletion = !isLegacyInr && !isPlot;
  const showOwnership = !isLegacyInr && !isRent;
  const showViews = !isLegacyInr;
  const furnishingOptions = isCommercial
    ? COMMERCIAL_FURNISHING_OPTIONS
    : RESIDENTIAL_FURNISHING_OPTIONS;

  const communitySuggestions = useMemo(
    () => getCommunitySuggestionsForEmirate(draft.emirate, draft.community),
    [draft.emirate, draft.community]
  );

  const activeCount = countActiveFilters(draft);
  const hasAnyFilter = activeCount > 0 || draft.currencyCode !== 'ALL';
  const pricePrefix = isLegacyInr ? '₹' : 'AED';

  const updateDraft = (updater) => {
    setValidationError(null);
    setDraft((prev) => (typeof updater === 'function' ? updater(prev) : { ...prev, ...updater }));
  };

  const toggleViewId = (viewId) => {
    const numId = Number(viewId);
    updateDraft((prev) => {
      const current = Array.isArray(prev.viewIds) ? prev.viewIds.map(Number) : [];
      const exists = current.includes(numId);
      return {
        ...prev,
        viewIds: exists ? current.filter((id) => id !== numId) : [...current, numId],
      };
    });
  };

  const handleClearAll = () => {
    setValidationError(null);
    setDraft({ ...INITIAL_SEARCH_FILTERS });
  };

  const handleBack = () => {
    if (typeof onBack === 'function') {
      onBack();
    } else if (typeof navigation?.goBack === 'function') {
      navigation.goBack();
    }
  };

  const handleApply = () => {
    const check = validateFilterRanges(draft);
    if (!check.valid) {
      setValidationError(check.error);
      Alert.alert('Invalid Filter Range', check.error);
      return;
    }
    setValidationError(null);
    if (typeof onApplyFilters === 'function') {
      onApplyFilters(draft);
    }
  };

  return (
    <View style={styles.container}>
      <StatusBar barStyle="dark-content" backgroundColor="#FFFFFF" />
      <KeyboardAvoidingView
        style={styles.flexOne}
        behavior="padding"
        keyboardVerticalOffset={Platform.OS === 'android' ? StatusBar.currentHeight ?? 0 : 0}
      >
        {/* Header */}
        <View style={styles.header}>
          <View style={styles.headerLeft}>
            <TouchableOpacity onPress={handleBack} style={styles.backButton} activeOpacity={0.7}>
              <ChevronLeft size={22} color="#111827" strokeWidth={2.4} />
            </TouchableOpacity>
            <View>
              <Text style={styles.headerTitle}>Filter Properties</Text>
              <Text style={styles.headerSubtitle}>
                {activeCount > 0
                  ? `${activeCount} filter${activeCount === 1 ? '' : 's'} selected`
                  : 'UAE & Legacy Search'}
              </Text>
            </View>
          </View>

          <TouchableOpacity
            onPress={handleClearAll}
            disabled={!hasAnyFilter}
            style={styles.clearHeaderBtn}
            activeOpacity={0.7}
          >
            <Text style={[styles.clearHeaderText, !hasAnyFilter && styles.textDisabled]}>
              Clear All
            </Text>
          </TouchableOpacity>
        </View>

        <ScrollView
          style={styles.scrollView}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
        >
          {/* 1. Currency Scope */}
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Currency Scope</Text>
            <View style={styles.chipRow}>
              {CURRENCY_SCOPE_OPTIONS.map((opt) => {
                const active = draft.currencyCode === opt.value;
                return (
                  <TouchableOpacity
                    key={opt.value}
                    style={[styles.chip, active && styles.chipActiveGreen]}
                    activeOpacity={0.75}
                    onPress={() => updateDraft((prev) => handleCurrencyScopeChange(prev, opt.value))}
                  >
                    <Text style={[styles.chipText, active && styles.chipTextActiveGreen]}>
                      {opt.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            <View style={styles.noteRow}>
              <Info size={13} color="#6B7280" strokeWidth={2} />
              <Text style={styles.noteText}>
                Price ranges are never compared across AED and legacy INR listings.
              </Text>
            </View>
          </View>

          {/* 2. Listing Type & Rental Period */}
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Listing Type</Text>
            <View style={styles.segmentedRow}>
              {LISTING_TYPE_FILTER_OPTIONS.map((opt) => {
                const active = draft.listingType === opt.value;
                const isRentOpt = opt.value === 'rent';
                return (
                  <TouchableOpacity
                    key={opt.value || 'all'}
                    style={[
                      styles.segmentBtn,
                      active && (isRentOpt ? styles.segmentBtnActiveBlue : styles.segmentBtnActiveGreen),
                    ]}
                    activeOpacity={0.75}
                    onPress={() => updateDraft((prev) => handleListingTypeChange(prev, opt.value))}
                  >
                    <Text style={[styles.segmentText, active && styles.segmentTextActive]}>
                      {opt.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            {isRent && (
              <View style={styles.subSection}>
                <Text style={styles.subLabel}>Rental Period</Text>
                <View style={styles.chipRow}>
                  <TouchableOpacity
                    style={[styles.chip, !draft.rentalPeriod && styles.chipActiveBlue]}
                    activeOpacity={0.75}
                    onPress={() => updateDraft({ rentalPeriod: '' })}
                  >
                    <Text style={[styles.chipText, !draft.rentalPeriod && styles.chipTextActiveBlue]}>
                      All Periods
                    </Text>
                  </TouchableOpacity>
                  {RENTAL_PERIOD_OPTIONS.map((opt) => {
                    const active = draft.rentalPeriod === opt.value;
                    return (
                      <TouchableOpacity
                        key={opt.value}
                        style={[styles.chip, active && styles.chipActiveBlue]}
                        activeOpacity={0.75}
                        onPress={() =>
                          updateDraft({ rentalPeriod: active ? '' : opt.value })
                        }
                      >
                        <Text style={[styles.chipText, active && styles.chipTextActiveBlue]}>
                          {opt.label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>
            )}
          </View>

          {/* 3. Location */}
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>
              {isLegacyInr ? 'Legacy Location (INR)' : 'UAE Location'}
            </Text>

            {isLegacyInr ? (
              <View style={styles.inputGroup}>
                <Text style={styles.subLabel}>City</Text>
                <View style={styles.inputBox}>
                  <MapPin size={17} color="#6B7280" strokeWidth={2} />
                  <TextInput
                    style={styles.textInput}
                    placeholder="e.g., Pune, Mumbai"
                    placeholderTextColor="#9CA3AF"
                    value={draft.legacyCity}
                    onChangeText={(text) => updateDraft({ legacyCity: text })}
                  />
                  {draft.legacyCity.length > 0 && (
                    <TouchableOpacity onPress={() => updateDraft({ legacyCity: '' })}>
                      <X size={16} color="#9CA3AF" />
                    </TouchableOpacity>
                  )}
                </View>
              </View>
            ) : (
              <>
                <Text style={styles.subLabel}>Emirate</Text>
                <View style={styles.chipRow}>
                  {UAE_EMIRATES.map((em) => {
                    const active = draft.emirate === em.value;
                    return (
                      <TouchableOpacity
                        key={em.value}
                        style={[styles.chip, active && styles.chipActiveGreen]}
                        activeOpacity={0.75}
                        onPress={() =>
                          updateDraft((prev) => handleEmirateChange(prev, active ? '' : em.value))
                        }
                      >
                        <Text style={[styles.chipText, active && styles.chipTextActiveGreen]}>
                          {em.label}
                        </Text>
                        {active && <Check size={13} color={BRAND_GREEN} strokeWidth={2.8} />}
                      </TouchableOpacity>
                    );
                  })}
                </View>

                <View style={styles.subSection}>
                  <Text style={styles.subLabel}>Community</Text>
                  <View style={styles.inputBox}>
                    <MapPin size={17} color="#6B7280" strokeWidth={2} />
                    <TextInput
                      style={styles.textInput}
                      placeholder={
                        draft.emirate === 'abu_dhabi'
                          ? 'e.g., Saadiyat Island, Yas Island'
                          : 'e.g., Dubai Marina, Downtown Dubai'
                      }
                      placeholderTextColor="#9CA3AF"
                      value={draft.community}
                      onChangeText={(text) => updateDraft({ community: text })}
                    />
                    {draft.community.length > 0 && (
                      <TouchableOpacity onPress={() => updateDraft({ community: '' })}>
                        <X size={16} color="#9CA3AF" />
                      </TouchableOpacity>
                    )}
                  </View>

                  {communitySuggestions.length > 0 && (
                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      keyboardShouldPersistTaps="handled"
                      contentContainerStyle={styles.suggestionsRow}
                    >
                      {communitySuggestions.map((comm) => {
                        const active =
                          draft.community.trim().toLowerCase() === comm.toLowerCase();
                        return (
                          <TouchableOpacity
                            key={comm}
                            style={[styles.suggestionChip, active && styles.suggestionChipActive]}
                            activeOpacity={0.75}
                            onPress={() => updateDraft({ community: active ? '' : comm })}
                          >
                            <Text
                              style={[
                                styles.suggestionChipText,
                                active && styles.suggestionChipTextActive,
                              ]}
                            >
                              {comm}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </ScrollView>
                  )}
                </View>
              </>
            )}
          </View>

          {/* 4. Property Type & Commercial Subtype */}
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Property Type</Text>
            <View style={styles.chipRow}>
              {PROPERTY_TYPE_FILTER_OPTIONS.map((opt) => {
                const active = draft.propertyType === opt.value;
                const Icon = PROPERTY_TYPE_ICONS[opt.value] || null;
                return (
                  <TouchableOpacity
                    key={opt.value || 'all'}
                    style={[styles.typeChip, active && styles.chipActiveGreen]}
                    activeOpacity={0.75}
                    onPress={() => updateDraft((prev) => handlePropertyTypeChange(prev, opt.value))}
                  >
                    {Icon && (
                      <Icon
                        size={15}
                        color={active ? BRAND_GREEN : '#6B7280'}
                        strokeWidth={2.2}
                      />
                    )}
                    <Text style={[styles.chipText, active && styles.chipTextActiveGreen]}>
                      {opt.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            {isCommercial && (
              <View style={styles.subSection}>
                <Text style={styles.subLabel}>Commercial Subtype</Text>
                <View style={styles.chipRow}>
                  {COMMERCIAL_SUBTYPE_OPTIONS.map((sub) => {
                    const active = draft.commercialSubtype === sub.value;
                    return (
                      <TouchableOpacity
                        key={sub.value}
                        style={[styles.chip, active && styles.chipActiveGreen]}
                        activeOpacity={0.75}
                        onPress={() =>
                          updateDraft({ commercialSubtype: active ? '' : sub.value })
                        }
                      >
                        <Text style={[styles.chipText, active && styles.chipTextActiveGreen]}>
                          {sub.label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>
            )}
          </View>

          {/* 5. Price Range */}
          <View style={styles.card}>
            <View style={styles.sectionTitleRow}>
              <Text style={styles.sectionTitle}>Price Range</Text>
              <Text style={styles.currencyPill}>
                {draft.currencyCode === 'ALL' ? 'Auto-scopes to AED' : pricePrefix}
              </Text>
            </View>
            <View style={styles.rangeRow}>
              <View style={styles.rangeCol}>
                <Text style={styles.subLabel}>Min ({pricePrefix})</Text>
                <View style={styles.inputBox}>
                  <Text style={styles.prefixText}>{pricePrefix}</Text>
                  <TextInput
                    style={styles.textInput}
                    placeholder="0"
                    placeholderTextColor="#9CA3AF"
                    keyboardType="number-pad"
                    value={draft.minPrice}
                    onChangeText={(text) =>
                      updateDraft((prev) => handlePriceInputChange(prev, 'minPrice', text))
                    }
                  />
                </View>
              </View>
              <View style={styles.rangeCol}>
                <Text style={styles.subLabel}>Max ({pricePrefix})</Text>
                <View style={styles.inputBox}>
                  <Text style={styles.prefixText}>{pricePrefix}</Text>
                  <TextInput
                    style={styles.textInput}
                    placeholder="Any"
                    placeholderTextColor="#9CA3AF"
                    keyboardType="number-pad"
                    value={draft.maxPrice}
                    onChangeText={(text) =>
                      updateDraft((prev) => handlePriceInputChange(prev, 'maxPrice', text))
                    }
                  />
                </View>
              </View>
            </View>
            {isRent && (
              <Text style={styles.helperHint}>
                Monthly and yearly amounts are not auto-converted. Select Rental Period above for exact matching.
              </Text>
            )}
          </View>

          {/* 6. Configuration & Rooms (Dynamic) */}
          {!isPlot && (
            <View style={styles.card}>
              <Text style={styles.sectionTitle}>
                {isCommercial ? 'Commercial Washrooms' : 'Bedrooms & Bathrooms'}
              </Text>

              {showResidentialRooms && (
                <View style={styles.inputGroup}>
                  <Text style={styles.subLabel}>Bedrooms (BR)</Text>
                  <View style={styles.chipRow}>
                    {showStudio && (
                      <TouchableOpacity
                        style={[styles.chip, draft.isStudio && styles.chipActiveGreen]}
                        activeOpacity={0.75}
                        onPress={() =>
                          updateDraft((prev) => handleStudioFilterToggle(prev, !prev.isStudio))
                        }
                      >
                        <Bed
                          size={14}
                          color={draft.isStudio ? BRAND_GREEN : '#6B7280'}
                          strokeWidth={2.2}
                        />
                        <Text style={[styles.chipText, draft.isStudio && styles.chipTextActiveGreen]}>
                          Studio
                        </Text>
                      </TouchableOpacity>
                    )}

                    {BEDROOM_FILTER_OPTIONS.map((opt) => {
                      const active = !draft.isStudio && draft.bedrooms === opt;
                      return (
                        <TouchableOpacity
                          key={opt}
                          style={[styles.chip, active && styles.chipActiveGreen]}
                          activeOpacity={0.75}
                          onPress={() => updateDraft((prev) => handleBedroomFilterSelect(prev, opt))}
                        >
                          <Text style={[styles.chipText, active && styles.chipTextActiveGreen]}>
                            {opt} BR
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </View>
              )}

              <View style={showResidentialRooms ? styles.subSection : undefined}>
                <Text style={styles.subLabel}>
                  {isCommercial ? 'Minimum Washrooms' : 'Minimum Bathrooms'}
                </Text>
                <View style={styles.chipRow}>
                  {BATHROOM_FILTER_OPTIONS.map((opt) => {
                    const active = draft.bathrooms === opt;
                    return (
                      <TouchableOpacity
                        key={opt}
                        style={[styles.chip, active && styles.chipActiveGreen]}
                        activeOpacity={0.75}
                        onPress={() => updateDraft({ bathrooms: active ? '' : opt })}
                      >
                        <Bath
                          size={14}
                          color={active ? BRAND_GREEN : '#6B7280'}
                          strokeWidth={2.2}
                        />
                        <Text style={[styles.chipText, active && styles.chipTextActiveGreen]}>
                          {opt}+
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>

              {showResidentialRooms && (
                <View style={styles.subSection}>
                  <TouchableOpacity
                    style={[styles.toggleRow, draft.maidsRoom && styles.toggleRowActive]}
                    activeOpacity={0.75}
                    onPress={() => updateDraft((prev) => ({ ...prev, maidsRoom: !prev.maidsRoom }))}
                  >
                    <Text style={[styles.toggleLabel, draft.maidsRoom && styles.toggleLabelActive]}>
                      Maid&apos;s Room Required
                    </Text>
                    <View style={[styles.checkBox, draft.maidsRoom && styles.checkBoxActive]}>
                      {draft.maidsRoom && <Check size={13} color="#FFFFFF" strokeWidth={3} />}
                    </View>
                  </TouchableOpacity>
                </View>
              )}
            </View>
          )}

          {/* 7. Area Filters (Dynamic BUA / Plot Area) */}
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Area (sq ft)</Text>

            {showBua && (
              <View style={showPlotArea ? styles.inputGroup : undefined}>
                <Text style={styles.subLabel}>
                  {isLegacyInr ? 'Area (sq ft)' : 'Built-up Area (BUA)'}
                </Text>
                <View style={styles.rangeRow}>
                  <View style={styles.rangeCol}>
                    <View style={styles.inputBox}>
                      <TextInput
                        style={styles.textInput}
                        placeholder="Min sq ft"
                        placeholderTextColor="#9CA3AF"
                        keyboardType="number-pad"
                        value={draft.minBua}
                        onChangeText={(text) => updateDraft({ minBua: sanitizeIntInput(text) })}
                      />
                    </View>
                  </View>
                  <View style={styles.rangeCol}>
                    <View style={styles.inputBox}>
                      <TextInput
                        style={styles.textInput}
                        placeholder="Max sq ft"
                        placeholderTextColor="#9CA3AF"
                        keyboardType="number-pad"
                        value={draft.maxBua}
                        onChangeText={(text) => updateDraft({ maxBua: sanitizeIntInput(text) })}
                      />
                    </View>
                  </View>
                </View>
              </View>
            )}

            {showPlotArea && (
              <View style={showBua && isVilla ? styles.subSection : undefined}>
                <Text style={styles.subLabel}>Plot Area (sq ft)</Text>
                <View style={styles.rangeRow}>
                  <View style={styles.rangeCol}>
                    <View style={styles.inputBox}>
                      <TextInput
                        style={styles.textInput}
                        placeholder="Min sq ft"
                        placeholderTextColor="#9CA3AF"
                        keyboardType="number-pad"
                        value={draft.minPlotArea}
                        onChangeText={(text) =>
                          updateDraft({ minPlotArea: sanitizeIntInput(text) })
                        }
                      />
                    </View>
                  </View>
                  <View style={styles.rangeCol}>
                    <View style={styles.inputBox}>
                      <TextInput
                        style={styles.textInput}
                        placeholder="Max sq ft"
                        placeholderTextColor="#9CA3AF"
                        keyboardType="number-pad"
                        value={draft.maxPlotArea}
                        onChangeText={(text) =>
                          updateDraft({ maxPlotArea: sanitizeIntInput(text) })
                        }
                      />
                    </View>
                  </View>
                </View>
              </View>
            )}
          </View>

          {/* 8. Completion & Ownership */}
          {(showCompletion || showOwnership) && (
            <View style={styles.card}>
              <Text style={styles.sectionTitle}>Completion &amp; Ownership</Text>

              {showCompletion && (
                <View style={showOwnership ? styles.inputGroup : undefined}>
                  <Text style={styles.subLabel}>Completion Status</Text>
                  <View style={styles.chipRow}>
                    {COMPLETION_STATUS_OPTIONS.map((opt) => {
                      const active = draft.completionStatus === opt.value;
                      return (
                        <TouchableOpacity
                          key={opt.value}
                          style={[styles.chip, active && styles.chipActiveBlue]}
                          activeOpacity={0.75}
                          onPress={() =>
                            updateDraft({ completionStatus: active ? '' : opt.value })
                          }
                        >
                          <Clock
                            size={14}
                            color={active ? BRAND_BLUE : '#6B7280'}
                            strokeWidth={2.2}
                          />
                          <Text style={[styles.chipText, active && styles.chipTextActiveBlue]}>
                            {opt.label}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </View>
              )}

              {showOwnership && (
                <View style={showCompletion ? styles.subSection : undefined}>
                  <Text style={styles.subLabel}>Ownership Type</Text>
                  <View style={styles.chipRow}>
                    {OWNERSHIP_TYPE_OPTIONS.map((opt) => {
                      const active = draft.ownershipType === opt.value;
                      return (
                        <TouchableOpacity
                          key={opt.value}
                          style={[styles.chip, active && styles.chipActiveGreen]}
                          activeOpacity={0.75}
                          onPress={() =>
                            updateDraft({ ownershipType: active ? '' : opt.value })
                          }
                        >
                          <KeyRound
                            size={14}
                            color={active ? BRAND_GREEN : '#6B7280'}
                            strokeWidth={2.2}
                          />
                          <Text style={[styles.chipText, active && styles.chipTextActiveGreen]}>
                            {opt.label}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </View>
              )}
            </View>
          )}

          {/* 9. Furnishing & Parking */}
          {!isPlot && (
            <View style={styles.card}>
              <Text style={styles.sectionTitle}>Furnishing &amp; Parking</Text>

              <View style={styles.inputGroup}>
                <Text style={styles.subLabel}>Furnishing Status</Text>
                <View style={styles.chipRow}>
                  {furnishingOptions.map((opt) => {
                    const active = draft.furnishingStatus === opt.value;
                    return (
                      <TouchableOpacity
                        key={opt.value}
                        style={[styles.chip, active && styles.chipActiveGreen]}
                        activeOpacity={0.75}
                        onPress={() =>
                          updateDraft({ furnishingStatus: active ? '' : opt.value })
                        }
                      >
                        <Text style={[styles.chipText, active && styles.chipTextActiveGreen]}>
                          {opt.label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>

              <View style={styles.subSection}>
                <Text style={styles.subLabel}>Minimum Parking Spaces</Text>
                <View style={styles.chipRow}>
                  {PARKING_FILTER_OPTIONS.map((opt) => {
                    const active = draft.parkingSpaces === opt;
                    return (
                      <TouchableOpacity
                        key={opt}
                        style={[styles.chip, active && styles.chipActiveGreen]}
                        activeOpacity={0.75}
                        onPress={() => updateDraft({ parkingSpaces: active ? '' : opt })}
                      >
                        <Car
                          size={14}
                          color={active ? BRAND_GREEN : '#6B7280'}
                          strokeWidth={2.2}
                        />
                        <Text style={[styles.chipText, active && styles.chipTextActiveGreen]}>
                          {opt}+
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>
            </View>
          )}

          {/* 10. Scenic Property Views */}
          {showViews && (
            <View style={styles.card}>
              <View style={styles.sectionTitleRow}>
                <Text style={styles.sectionTitle}>Scenic Property Views</Text>
                {Array.isArray(draft.viewIds) && draft.viewIds.length > 0 && (
                  <Text style={styles.currencyPill}>{draft.viewIds.length} selected</Text>
                )}
              </View>
              <View style={styles.chipRow}>
                {viewOptions.map((view) => {
                  const active = (draft.viewIds || []).map(Number).includes(Number(view.id));
                  return (
                    <TouchableOpacity
                      key={view.id}
                      style={[styles.chip, active && styles.chipActiveGreen]}
                      activeOpacity={0.75}
                      onPress={() => toggleViewId(view.id)}
                    >
                      <Eye
                        size={13}
                        color={active ? BRAND_GREEN : '#6B7280'}
                        strokeWidth={2.2}
                      />
                      <Text style={[styles.chipText, active && styles.chipTextActiveGreen]}>
                        {view.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          )}

          {validationError && (
            <View style={styles.errorBanner}>
              <Text style={styles.errorBannerText}>{validationError}</Text>
            </View>
          )}
        </ScrollView>

        {/* Sticky Bottom Bar */}
        <View style={styles.bottomActions}>
          <TouchableOpacity
            onPress={handleClearAll}
            disabled={!hasAnyFilter}
            style={[styles.resetBtn, !hasAnyFilter && styles.resetBtnDisabled]}
            activeOpacity={0.75}
          >
            <Text style={[styles.resetBtnText, !hasAnyFilter && styles.textDisabled]}>
              Reset
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={handleApply}
            style={styles.applyBtn}
            activeOpacity={0.85}
          >
            <Text style={styles.applyBtnText}>
              {activeCount > 0 ? `Apply Filters (${activeCount})` : 'Show Results'}
            </Text>
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
    </View>
  );
};

const styles = StyleSheet.create({
  flexOne: { flex: 1 },
  container: { flex: 1, backgroundColor: '#F9FAFB' },
  header: {
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E5E7EB',
    paddingHorizontal: 16,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  backButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#F3F4F6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: { fontSize: 18, fontWeight: '800', color: '#111827' },
  headerSubtitle: { fontSize: 12, fontWeight: '500', color: '#6B7280', marginTop: 1 },
  clearHeaderBtn: { paddingHorizontal: 10, paddingVertical: 6 },
  clearHeaderText: { fontSize: 14, fontWeight: '700', color: '#DC2626' },
  textDisabled: { color: '#9CA3AF' },
  scrollView: { flex: 1 },
  scrollContent: { padding: 16, paddingBottom: 112, gap: 14 },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  sectionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  sectionTitle: { fontSize: 15, fontWeight: '700', color: '#111827', marginBottom: 12 },
  currencyPill: {
    fontSize: 11,
    fontWeight: '700',
    color: BRAND_GREEN,
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 8,
    marginBottom: 12,
  },
  subSection: { marginTop: 14 },
  inputGroup: { marginBottom: 12 },
  subLabel: { fontSize: 13, fontWeight: '600', color: '#4B5563', marginBottom: 8 },
  noteRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 10 },
  noteText: { fontSize: 12, color: '#6B7280', flex: 1 },
  helperHint: { fontSize: 12, color: '#6B7280', marginTop: 8, lineHeight: 17 },
  segmentedRow: { flexDirection: 'row', gap: 8 },
  segmentBtn: {
    flex: 1,
    paddingVertical: 11,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: '#E5E7EB',
    backgroundColor: '#F9FAFB',
    alignItems: 'center',
  },
  segmentBtnActiveGreen: { borderColor: BRAND_GREEN, backgroundColor: '#ECFDF5' },
  segmentBtnActiveBlue: { borderColor: BRAND_BLUE, backgroundColor: '#EFF6FF' },
  segmentText: { fontSize: 13.5, fontWeight: '700', color: '#4B5563' },
  segmentTextActive: { color: '#111827' },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 13,
    paddingVertical: 9,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: '#E5E7EB',
    backgroundColor: '#F9FAFB',
  },
  typeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: '#E5E7EB',
    backgroundColor: '#F9FAFB',
  },
  chipActiveGreen: { borderColor: BRAND_GREEN, backgroundColor: '#ECFDF5' },
  chipActiveBlue: { borderColor: BRAND_BLUE, backgroundColor: '#EFF6FF' },
  chipText: { fontSize: 13, fontWeight: '600', color: '#374151' },
  chipTextActiveGreen: { color: BRAND_GREEN, fontWeight: '700' },
  chipTextActiveBlue: { color: BRAND_BLUE, fontWeight: '700' },
  inputBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    height: 46,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#D1D5DB',
    backgroundColor: '#F9FAFB',
  },
  prefixText: { fontSize: 13, fontWeight: '700', color: '#4B5563' },
  textInput: { flex: 1, fontSize: 14, color: '#111827', fontWeight: '500' },
  suggestionsRow: { gap: 8, paddingTop: 10, paddingBottom: 2 },
  suggestionChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
    backgroundColor: '#F3F4F6',
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  suggestionChipActive: { backgroundColor: '#ECFDF5', borderColor: BRAND_GREEN },
  suggestionChipText: { fontSize: 12.5, fontWeight: '600', color: '#374151' },
  suggestionChipTextActive: { color: BRAND_GREEN },
  rangeRow: { flexDirection: 'row', gap: 10 },
  rangeCol: { flex: 1 },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: '#E5E7EB',
    backgroundColor: '#F9FAFB',
  },
  toggleRowActive: { borderColor: BRAND_GREEN, backgroundColor: '#ECFDF5' },
  toggleLabel: { fontSize: 14, fontWeight: '600', color: '#374151' },
  toggleLabelActive: { color: BRAND_GREEN, fontWeight: '700' },
  checkBox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: '#9CA3AF',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
  },
  checkBoxActive: { backgroundColor: BRAND_GREEN, borderColor: BRAND_GREEN },
  errorBanner: {
    backgroundColor: '#FEF2F2',
    borderColor: '#FECACA',
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
  },
  errorBannerText: { color: '#DC2626', fontSize: 13, fontWeight: '600' },
  bottomActions: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    gap: 12,
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: Platform.OS === 'ios' ? 28 : 16,
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#E5E7EB',
    elevation: 8,
  },
  resetBtn: {
    flex: 1,
    height: 48,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: '#D1D5DB',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
  },
  resetBtnDisabled: { borderColor: '#E5E7EB' },
  resetBtnText: { fontSize: 15, fontWeight: '700', color: '#374151' },
  applyBtn: {
    flex: 2,
    height: 48,
    borderRadius: 12,
    backgroundColor: BRAND_GREEN,
    alignItems: 'center',
    justifyContent: 'center',
  },
  applyBtnText: { fontSize: 15, fontWeight: '700', color: '#FFFFFF' },
});

export default FilterScreen;
