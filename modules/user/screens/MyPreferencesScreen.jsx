import React, { useState, useEffect, useCallback, useMemo } from 'react';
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
  ActivityIndicator,
  Alert,
} from 'react-native';
import {
  ArrowLeft,
  SlidersHorizontal,
  MapPin,
  Building2,
  Bed,
  Wallet,
  Settings2,
  Eye,
  Sparkles,
  ChevronDown,
  ChevronUp,
  Plus,
  X,
  Check,
  Trash2,
  RefreshCw,
  AlertCircle,
  CheckCircle,
  Search,
} from 'lucide-react-native';
import {
  INITIAL_PREFERENCES_STATE,
  UAE_COMMUNITY_SUGGESTIONS,
  sanitizeIntInput,
  humanizeKey,
  fetchPreferenceOptions,
  fetchMyPreferences,
  saveMyPreferences,
  updateMyPreferences,
  deletePreferenceItem,
  deleteMyPreferences,
  hydratePreferencesState,
  getPreferenceTypeCapabilities,
  validatePreferencesForm,
  buildPreferencesPayload,
} from '../utils/preferencesUtils';

const BRAND_GREEN = '#2D6A4F';
const BRAND_BLUE = '#2563EB';
const QUICK_BEDROOM_COUNTS = [1, 2, 3, 4, 5, 6];
const QUICK_BATH_OPTIONS = ['1', '2', '3', '4', '5'];
const QUICK_PARKING_OPTIONS = ['1', '2', '3', '4'];

const PriorityToggle = ({ value = 'preferred', onChange, disabled = false, compact = false }) => {
  const isMust = value === 'must_have';
  return (
    <View style={[styles.prioWrap, disabled && styles.prioWrapDisabled]}>
      <TouchableOpacity
        disabled={disabled}
        activeOpacity={0.75}
        onPress={() => onChange('must_have')}
        style={[
          styles.prioBtn,
          compact && styles.prioBtnCompact,
          isMust && styles.prioBtnMustActive,
        ]}
      >
        <Text
          style={[
            styles.prioText,
            compact && styles.prioTextCompact,
            isMust && styles.prioTextActive,
          ]}
        >
          Must-have
        </Text>
      </TouchableOpacity>
      <TouchableOpacity
        disabled={disabled}
        activeOpacity={0.75}
        onPress={() => onChange('preferred')}
        style={[
          styles.prioBtn,
          compact && styles.prioBtnCompact,
          !isMust && styles.prioBtnPrefActive,
        ]}
      >
        <Text
          style={[
            styles.prioText,
            compact && styles.prioTextCompact,
            !isMust && styles.prioTextActive,
          ]}
        >
          Preferred
        </Text>
      </TouchableOpacity>
    </View>
  );
};

const SectionCard = ({ title, subtitle, icon: Icon, badgeCount = 0, expanded, onToggle, children }) => (
  <View style={styles.sectionCard}>
    <TouchableOpacity
      style={styles.sectionHeader}
      activeOpacity={0.75}
      onPress={onToggle}
    >
      <View style={styles.sectionHeaderLeft}>
        <View style={styles.sectionIconCircle}>
          <Icon size={17} color={BRAND_GREEN} strokeWidth={2.3} />
        </View>
        <View style={{ flex: 1 }}>
          <View style={styles.sectionTitleRow}>
            <Text style={styles.sectionTitle}>{title}</Text>
            {badgeCount > 0 && (
              <View style={styles.sectionBadge}>
                <Text style={styles.sectionBadgeText}>{badgeCount}</Text>
              </View>
            )}
          </View>
          {subtitle ? <Text style={styles.sectionSubtitle}>{subtitle}</Text> : null}
        </View>
      </View>
      {expanded ? (
        <ChevronUp size={19} color="#6B7280" strokeWidth={2.2} />
      ) : (
        <ChevronDown size={19} color="#6B7280" strokeWidth={2.2} />
      )}
    </TouchableOpacity>
    {expanded && <View style={styles.sectionBody}>{children}</View>}
  </View>
);

export default function MyPreferencesScreen({ navigation, onBack }) {
  const [options, setOptions] = useState(null);
  const [form, setForm] = useState(INITIAL_PREFERENCES_STATE);
  const [hasSavedPrefs, setHasSavedPrefs] = useState(false);

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [saving, setSaving] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [deletingItemKey, setDeletingItemKey] = useState(null);
  const [statusBanner, setStatusBanner] = useState(null); // { type: 'success' | 'error', text }

  // Location builder state
  const [selectedEmirate, setSelectedEmirate] = useState('dubai');
  const [communityInput, setCommunityInput] = useState('');

  // Custom bedroom input (1-20 BR)
  const [customBrInput, setCustomBrInput] = useState('');

  // Feature search filter
  const [featureQuery, setFeatureQuery] = useState('');

  // Expandable sections
  const [expanded, setExpanded] = useState({
    location: true,
    propertyType: true,
    configuration: true,
    budget: true,
    requirements: false,
    featuresViews: false,
  });

  const toggleSection = (key) => {
    setExpanded((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const loadData = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [opts, prefResp] = await Promise.all([
        fetchPreferenceOptions(),
        fetchMyPreferences(),
      ]);
      setOptions(opts);
      if (opts?.emirates?.length > 0) {
        setSelectedEmirate((prev) => prev || opts.emirates[0].value);
      }
      if (prefResp?.has_preferences && prefResp.preferences) {
        setHasSavedPrefs(true);
        setForm(hydratePreferencesState(prefResp.preferences));
      } else {
        setHasSavedPrefs(false);
        setForm({ ...INITIAL_PREFERENCES_STATE });
      }
    } catch (err) {
      setLoadError(err.message || 'Unable to load preferences. Please try again.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const caps = useMemo(() => getPreferenceTypeCapabilities(form), [form]);

  const emirateLabelMap = useMemo(() => {
    const map = {};
    (options?.emirates || []).forEach((e) => {
      map[e.value] = e.label;
    });
    return map;
  }, [options]);

  const communitySuggestions = useMemo(() => {
    const list = UAE_COMMUNITY_SUGGESTIONS[selectedEmirate] || [];
    const q = communityInput.trim().toLowerCase();
    if (!q) return list;
    return list.filter((c) => c.toLowerCase().includes(q));
  }, [selectedEmirate, communityInput]);

  const filteredFeatures = useMemo(() => {
    const all = options?.features || [];
    const q = featureQuery.trim().toLowerCase();
    const list = q
      ? all.filter((f) => f.includes(q) || humanizeKey(f).toLowerCase().includes(q))
      : all;
    return list.slice(0, 36);
  }, [options, featureQuery]);

  const furnishingOptions = useMemo(() => {
    const all = options?.furnishing_statuses || [];
    if (caps.allowCommercialFurnishing) return all;
    return all.filter((f) => f !== 'bare_shell' && f !== 'warm_shell');
  }, [options, caps.allowCommercialFurnishing]);

  const handleBack = () => {
    if (typeof onBack === 'function') onBack();
    else if (typeof navigation?.goBack === 'function') navigation.goBack();
  };

  // ── Location handlers ──────────────────────────────────────────────────────
  const addLocation = (emirate, community = '') => {
    if (!emirate) return;
    const cleanComm = String(community || '').trim();
    setStatusBanner(null);
    setForm((prev) => {
      const exists = prev.locations.some(
        (l) =>
          l.emirate === emirate &&
          String(l.community || '').trim().toLowerCase() === cleanComm.toLowerCase()
      );
      if (exists) return prev;
      return {
        ...prev,
        locations: [
          ...prev.locations,
          {
            id: null,
            emirate,
            emirate_label: emirateLabelMap[emirate] || humanizeKey(emirate),
            community: cleanComm,
            priority: 'preferred',
          },
        ],
      };
    });
    if (cleanComm) setCommunityInput('');
  };

  const setLocationPriority = (idx, priority) => {
    setStatusBanner(null);
    setForm((prev) => ({
      ...prev,
      locations: prev.locations.map((item, i) => (i === idx ? { ...item, priority } : item)),
    }));
  };

  // ── Property Type handlers ─────────────────────────────────────────────────
  const togglePropertyType = (typeRow, commercialSubtype = '') => {
    setStatusBanner(null);
    const typeId = Number(typeRow.id);
    const sub = String(commercialSubtype || '').trim().toLowerCase();
    setForm((prev) => {
      const idx = prev.property_types.findIndex(
        (pt) => Number(pt.property_type_id) === typeId && String(pt.commercial_subtype || '') === sub
      );
      let nextTypes;
      if (idx >= 0) {
        nextTypes = prev.property_types.filter((_, i) => i !== idx);
      } else {
        nextTypes = [
          ...prev.property_types,
          {
            id: null,
            property_type_id: typeId,
            property_type: typeRow.name,
            commercial_subtype: sub,
            priority: 'must_have',
          },
        ];
      }
      return { ...prev, property_types: nextTypes };
    });
  };

  const setPropertyTypePriority = (idx, priority) => {
    setStatusBanner(null);
    setForm((prev) => ({
      ...prev,
      property_types: prev.property_types.map((pt, i) => (i === idx ? { ...pt, priority } : pt)),
    }));
  };

  // ── Bedroom / Studio handlers ──────────────────────────────────────────────
  const toggleBedroomConfig = (isStudio, beds = 0) => {
    setStatusBanner(null);
    const normStudio = Boolean(isStudio);
    const normBeds = normStudio ? 0 : Number(beds);
    if (!normStudio && (!Number.isInteger(normBeds) || normBeds < 1 || normBeds > 20)) {
      setStatusBanner({ type: 'error', text: 'Enter a valid bedroom count between 1 and 20 BR.' });
      return;
    }
    setForm((prev) => {
      const idx = prev.bedrooms.findIndex(
        (b) => Boolean(b.is_studio) === normStudio && Number(b.bedrooms) === normBeds
      );
      if (idx >= 0) {
        return { ...prev, bedrooms: prev.bedrooms.filter((_, i) => i !== idx) };
      }
      return {
        ...prev,
        bedrooms: [
          ...prev.bedrooms,
          {
            id: null,
            is_studio: normStudio,
            bedrooms: normBeds,
            label: normStudio ? 'Studio' : `${normBeds} BR`,
            priority: 'preferred',
          },
        ],
      };
    });
  };

  const setBedroomPriority = (idx, priority) => {
    setStatusBanner(null);
    setForm((prev) => ({
      ...prev,
      bedrooms: prev.bedrooms.map((b, i) => (i === idx ? { ...b, priority } : b)),
    }));
  };

  // ── Listing Type handler ───────────────────────────────────────────────────
  const handleSelectListingType = (lt) => {
    setStatusBanner(null);
    setForm((prev) => {
      const next = prev.listing_type === lt ? null : lt;
      return {
        ...prev,
        listing_type: next,
        rental_period: next === 'rent' ? prev.rental_period : null,
        ownership_type: next === 'rent' ? null : prev.ownership_type,
      };
    });
  };

  // ── Feature & View handlers ────────────────────────────────────────────────
  const toggleFeature = (featureName) => {
    setStatusBanner(null);
    setForm((prev) => {
      const idx = prev.features.findIndex((f) => f.feature_name === featureName);
      if (idx >= 0) {
        return { ...prev, features: prev.features.filter((_, i) => i !== idx) };
      }
      return {
        ...prev,
        features: [...prev.features, { id: null, feature_name: featureName, priority: 'preferred' }],
      };
    });
  };

  const setFeaturePriority = (idx, priority) => {
    setStatusBanner(null);
    setForm((prev) => ({
      ...prev,
      features: prev.features.map((f, i) => (i === idx ? { ...f, priority } : f)),
    }));
  };

  const toggleView = (viewObj) => {
    setStatusBanner(null);
    const vid = Number(viewObj.id);
    setForm((prev) => {
      const idx = prev.views.findIndex((v) => Number(v.view_option_id) === vid);
      if (idx >= 0) {
        return { ...prev, views: prev.views.filter((_, i) => i !== idx) };
      }
      return {
        ...prev,
        views: [
          ...prev.views,
          {
            id: null,
            view_option_id: vid,
            slug: viewObj.slug,
            label: viewObj.label,
            priority: 'preferred',
          },
        ],
      };
    });
  };

  const setViewPriority = (idx, priority) => {
    setStatusBanner(null);
    setForm((prev) => ({
      ...prev,
      views: prev.views.map((v, i) => (i === idx ? { ...v, priority } : v)),
    }));
  };

  // ── Remove single item (calls backend DELETE /items/:category/:id when persisted) ─
  const handleRemoveItem = async (category, index, item) => {
    const key = `${category}:${index}`;
    if (deletingItemKey === key) return;
    setStatusBanner(null);

    if (item?.id && hasSavedPrefs) {
      setDeletingItemKey(key);
      try {
        const res = await deletePreferenceItem(category, item.id);
        if (res?.preferences) {
          setForm(hydratePreferencesState(res.preferences));
        } else {
          setForm((prev) => ({
            ...prev,
            [category]: prev[category].filter((_, i) => i !== index),
          }));
        }
        setStatusBanner({ type: 'success', text: 'Preference item removed.' });
      } catch (err) {
        setStatusBanner({ type: 'error', text: err.message || 'Failed to remove item.' });
      } finally {
        setDeletingItemKey(null);
      }
    } else {
      setForm((prev) => ({
        ...prev,
        [category]: prev[category].filter((_, i) => i !== index),
      }));
    }
  };

  // ── Save Preferences ───────────────────────────────────────────────────────
  const handleSave = async () => {
    if (saving || resetting) return;
    setStatusBanner(null);

    const check = validatePreferencesForm(form);
    if (!check.valid) {
      setStatusBanner({ type: 'error', text: check.error });
      return;
    }

    setSaving(true);
    try {
      const payload = buildPreferencesPayload(form);
      const res = hasSavedPrefs
        ? await updateMyPreferences(payload)
        : await saveMyPreferences(payload);
      if (res?.preferences) {
        setForm(hydratePreferencesState(res.preferences));
        setHasSavedPrefs(true);
      }
      setStatusBanner({
        type: 'success',
        text: res?.message || 'Preferences saved successfully.',
      });
    } catch (err) {
      setStatusBanner({
        type: 'error',
        text: err.message || 'Failed to save preferences. Please check your inputs.',
      });
    } finally {
      setSaving(false);
    }
  };

  // ── Reset / Clear All Preferences ──────────────────────────────────────────
  const confirmReset = () => {
    if (saving || resetting) return;
    Alert.alert(
      'Clear All Preferences?',
      'This will remove all of your saved property preferences. You can set them again anytime.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Clear All',
          style: 'destructive',
          onPress: async () => {
            setResetting(true);
            setStatusBanner(null);
            try {
              if (hasSavedPrefs) {
                await deleteMyPreferences();
              }
              setHasSavedPrefs(false);
              setForm({ ...INITIAL_PREFERENCES_STATE });
              setStatusBanner({ type: 'success', text: 'All preferences have been cleared.' });
            } catch (err) {
              setStatusBanner({
                type: 'error',
                text: err.message || 'Failed to clear preferences.',
              });
            } finally {
              setResetting(false);
            }
          },
        },
      ]
    );
  };

  const commercialTypeRow = useMemo(
    () =>
      (options?.property_types || []).find(
        (pt) => String(pt.name || '').trim().toLowerCase() === 'commercial'
      ) || null,
    [options]
  );

  const reqBadgeCount = [
    caps.showBathrooms && form.min_bathrooms,
    caps.showBua && (form.min_bua_sqft || form.max_bua_sqft),
    caps.showPlotArea && (form.min_plot_area_sqft || form.max_plot_area_sqft),
    caps.showFurnishing && form.furnishing_status,
    caps.showMaidsRoom && form.maids_room !== null,
    caps.showParking && form.min_parking_spaces,
    caps.showCompletion && form.completion_status,
    caps.showOwnership && form.ownership_type,
  ].filter(Boolean).length;

  return (
    <View style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor={BRAND_GREEN} />

      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={handleBack} style={styles.backBtn} activeOpacity={0.75}>
          <ArrowLeft size={20} color="#FFFFFF" strokeWidth={2.5} />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={styles.headerTitle}>My Preferences</Text>
          <Text style={styles.headerSub}>
            Personalise your UAE property matches
          </Text>
        </View>
        <View style={styles.headerBadgeIcon}>
          <SlidersHorizontal size={18} color="#FFFFFF" strokeWidth={2.2} />
        </View>
      </View>

      {loading ? (
        <View style={styles.centerBox}>
          <ActivityIndicator size="large" color={BRAND_GREEN} />
          <Text style={styles.centerSub}>Loading your preferences...</Text>
        </View>
      ) : loadError ? (
        <View style={styles.centerBox}>
          <AlertCircle size={42} color="#DC2626" strokeWidth={1.8} />
          <Text style={styles.centerTitle}>Could not load preferences</Text>
          <Text style={styles.centerSub}>{loadError}</Text>
          <TouchableOpacity style={styles.retryBtn} onPress={loadData} activeOpacity={0.8}>
            <RefreshCw size={15} color="#FFFFFF" strokeWidth={2.4} />
            <Text style={styles.retryBtnText}>Retry</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior="padding"
          keyboardVerticalOffset={Platform.OS === 'android' ? StatusBar.currentHeight ?? 0 : 0}
        >
          <ScrollView
            style={styles.scroll}
            contentContainerStyle={styles.scrollContent}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            {/* Status Banner */}
            {statusBanner && (
              <View
                style={[
                  styles.banner,
                  statusBanner.type === 'error' ? styles.bannerError : styles.bannerSuccess,
                ]}
              >
                {statusBanner.type === 'error' ? (
                  <AlertCircle size={17} color="#DC2626" strokeWidth={2.3} />
                ) : (
                  <CheckCircle size={17} color={BRAND_GREEN} strokeWidth={2.3} />
                )}
                <Text
                  style={[
                    styles.bannerText,
                    statusBanner.type === 'error' ? styles.bannerTextError : styles.bannerTextSuccess,
                  ]}
                >
                  {statusBanner.text}
                </Text>
                <TouchableOpacity onPress={() => setStatusBanner(null)}>
                  <X size={15} color="#6B7280" />
                </TouchableOpacity>
              </View>
            )}

            {/* Empty Helper Banner */}
            {!hasSavedPrefs && !statusBanner && (
              <View style={styles.introCard}>
                <Sparkles size={17} color={BRAND_GREEN} strokeWidth={2.2} />
                <Text style={styles.introText}>
                  Mark essentials as <Text style={styles.boldText}>Must-have</Text> and nice-to-haves as{' '}
                  <Text style={styles.boldText}>Preferred</Text>.
                </Text>
              </View>
            )}

            {/* A. LOCATION */}
            <SectionCard
              title="Location"
              subtitle="Preferred UAE emirates & communities"
              icon={MapPin}
              badgeCount={form.locations.length}
              expanded={expanded.location}
              onToggle={() => toggleSection('location')}
            >
              <Text style={styles.fieldLabel}>Select Emirate</Text>
              <View style={styles.chipWrap}>
                {(options?.emirates || []).map((em) => {
                  const active = selectedEmirate === em.value;
                  return (
                    <TouchableOpacity
                      key={em.value}
                      style={[styles.chip, active && styles.chipActiveGreen]}
                      activeOpacity={0.75}
                      onPress={() => {
                        setSelectedEmirate(em.value);
                        setCommunityInput('');
                      }}
                    >
                      <Text style={[styles.chipText, active && styles.chipTextActiveGreen]}>
                        {em.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <TouchableOpacity
                style={styles.addEmirateBtn}
                activeOpacity={0.75}
                onPress={() => addLocation(selectedEmirate, '')}
              >
                <Plus size={14} color={BRAND_GREEN} strokeWidth={2.6} />
                <Text style={styles.addEmirateBtnText}>
                  Add {emirateLabelMap[selectedEmirate] || humanizeKey(selectedEmirate)} (Any community)
                </Text>
              </TouchableOpacity>

              <Text style={[styles.fieldLabel, { marginTop: 12 }]}>
                Or Add Specific Community in {emirateLabelMap[selectedEmirate] || 'Emirate'}
              </Text>
              <View style={styles.inlineInputRow}>
                <View style={[styles.inputBox, { flex: 1 }]}>
                  <TextInput
                    style={styles.textInput}
                    placeholder="e.g., Dubai Marina, Saadiyat Island"
                    placeholderTextColor="#9CA3AF"
                    value={communityInput}
                    onChangeText={setCommunityInput}
                    onSubmitEditing={() => {
                      if (communityInput.trim()) addLocation(selectedEmirate, communityInput);
                    }}
                  />
                </View>
                <TouchableOpacity
                  style={[styles.inlineAddBtn, !communityInput.trim() && styles.btnDisabled]}
                  disabled={!communityInput.trim()}
                  activeOpacity={0.8}
                  onPress={() => addLocation(selectedEmirate, communityInput)}
                >
                  <Plus size={16} color="#FFFFFF" strokeWidth={2.5} />
                  <Text style={styles.inlineAddBtnText}>Add</Text>
                </TouchableOpacity>
              </View>

              {communitySuggestions.length > 0 && (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  keyboardShouldPersistTaps="handled"
                  contentContainerStyle={styles.suggestionsRow}
                >
                  {communitySuggestions.map((comm) => (
                    <TouchableOpacity
                      key={comm}
                      style={styles.suggestionChip}
                      activeOpacity={0.75}
                      onPress={() => addLocation(selectedEmirate, comm)}
                    >
                      <Plus size={11} color={BRAND_GREEN} strokeWidth={2.6} />
                      <Text style={styles.suggestionText}>{comm}</Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
              )}

              {form.locations.length > 0 && (
                <View style={styles.selectedList}>
                  <Text style={styles.subListHeading}>Selected Locations</Text>
                  {form.locations.map((loc, idx) => (
                    <View key={`${loc.emirate}-${loc.community}-${idx}`} style={styles.selectedRow}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.selectedItemTitle}>
                          {loc.emirate_label || emirateLabelMap[loc.emirate] || humanizeKey(loc.emirate)}
                        </Text>
                        <Text style={styles.selectedItemSub}>
                          {loc.community ? loc.community : 'Any community (Emirate-wide)'}
                        </Text>
                      </View>
                      <PriorityToggle
                        compact
                        value={loc.priority}
                        onChange={(p) => setLocationPriority(idx, p)}
                      />
                      <TouchableOpacity
                        style={styles.removeBtn}
                        onPress={() => handleRemoveItem('locations', idx, loc)}
                      >
                        <X size={15} color="#DC2626" strokeWidth={2.5} />
                      </TouchableOpacity>
                    </View>
                  ))}
                </View>
              )}
            </SectionCard>

            {/* B. PROPERTY TYPE */}
            <SectionCard
              title="Property Type"
              subtitle="Apartment, Villa, Plot & Commercial subtypes"
              icon={Building2}
              badgeCount={form.property_types.length}
              expanded={expanded.propertyType}
              onToggle={() => toggleSection('propertyType')}
            >
              <Text style={styles.fieldLabel}>Property Types</Text>
              <View style={styles.chipWrap}>
                {(options?.property_types || []).map((pt) => {
                  const active = form.property_types.some(
                    (sel) => Number(sel.property_type_id) === Number(pt.id) && !sel.commercial_subtype
                  );
                  return (
                    <TouchableOpacity
                      key={pt.id}
                      style={[styles.chip, active && styles.chipActiveGreen]}
                      activeOpacity={0.75}
                      onPress={() => togglePropertyType(pt, '')}
                    >
                      <Text style={[styles.chipText, active && styles.chipTextActiveGreen]}>
                        {pt.name}
                      </Text>
                      {active && <Check size={13} color={BRAND_GREEN} strokeWidth={2.8} />}
                    </TouchableOpacity>
                  );
                })}
              </View>

              {commercialTypeRow && (options?.commercial_subtypes || []).length > 0 && (
                <View style={{ marginTop: 14 }}>
                  <Text style={styles.fieldLabel}>Commercial Subtypes</Text>
                  <View style={styles.chipWrap}>
                    {options.commercial_subtypes.map((sub) => {
                      const active = form.property_types.some(
                        (sel) =>
                          Number(sel.property_type_id) === Number(commercialTypeRow.id) &&
                          sel.commercial_subtype === sub
                      );
                      return (
                        <TouchableOpacity
                          key={sub}
                          style={[styles.chip, active && styles.chipActiveBlue]}
                          activeOpacity={0.75}
                          onPress={() => togglePropertyType(commercialTypeRow, sub)}
                        >
                          <Text style={[styles.chipText, active && styles.chipTextActiveBlue]}>
                            {humanizeKey(sub)}
                          </Text>
                          {active && <Check size={13} color={BRAND_BLUE} strokeWidth={2.8} />}
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </View>
              )}

              {form.property_types.length > 0 && (
                <View style={styles.selectedList}>
                  <Text style={styles.subListHeading}>Selected Types &amp; Priorities</Text>
                  {form.property_types.map((pt, idx) => (
                    <View
                      key={`${pt.property_type_id}-${pt.commercial_subtype}-${idx}`}
                      style={styles.selectedRow}
                    >
                      <Text style={[styles.selectedItemTitle, { flex: 1 }]}>
                        {pt.commercial_subtype
                          ? `${pt.property_type || 'Commercial'} · ${humanizeKey(pt.commercial_subtype)}`
                          : pt.property_type || `Type #${pt.property_type_id}`}
                      </Text>
                      <PriorityToggle
                        compact
                        value={pt.priority}
                        onChange={(p) => setPropertyTypePriority(idx, p)}
                      />
                      <TouchableOpacity
                        style={styles.removeBtn}
                        onPress={() => handleRemoveItem('property_types', idx, pt)}
                      >
                        <X size={15} color="#DC2626" strokeWidth={2.5} />
                      </TouchableOpacity>
                    </View>
                  ))}
                </View>
              )}
            </SectionCard>

            {/* C. PROPERTY CONFIGURATION (STUDIO & BEDROOMS) */}
            <SectionCard
              title="Property Configuration"
              subtitle="Studio and bedroom counts (1–20 BR)"
              icon={Bed}
              badgeCount={caps.showBedrooms ? form.bedrooms.length : 0}
              expanded={expanded.configuration}
              onToggle={() => toggleSection('configuration')}
            >
              {!caps.showBedrooms ? (
                <Text style={styles.disabledHint}>
                  Bedroom and Studio configurations are not applicable when only Plot or Commercial property types are selected.
                </Text>
              ) : (
                <>
                  <View style={styles.chipWrap}>
                    <TouchableOpacity
                      style={[
                        styles.chip,
                        form.bedrooms.some((b) => b.is_studio) && styles.chipActiveGreen,
                      ]}
                      activeOpacity={0.75}
                      onPress={() => toggleBedroomConfig(true, 0)}
                    >
                      <Text
                        style={[
                          styles.chipText,
                          form.bedrooms.some((b) => b.is_studio) && styles.chipTextActiveGreen,
                        ]}
                      >
                        Studio
                      </Text>
                    </TouchableOpacity>

                    {QUICK_BEDROOM_COUNTS.map((n) => {
                      const active = form.bedrooms.some((b) => !b.is_studio && Number(b.bedrooms) === n);
                      return (
                        <TouchableOpacity
                          key={n}
                          style={[styles.chip, active && styles.chipActiveGreen]}
                          activeOpacity={0.75}
                          onPress={() => toggleBedroomConfig(false, n)}
                        >
                          <Text style={[styles.chipText, active && styles.chipTextActiveGreen]}>
                            {n} BR
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>

                  <View style={[styles.inlineInputRow, { marginTop: 12 }]}>
                    <View style={[styles.inputBox, { flex: 1 }]}>
                      <TextInput
                        style={styles.textInput}
                        placeholder="Custom BR (1–20)"
                        placeholderTextColor="#9CA3AF"
                        keyboardType="number-pad"
                        maxLength={2}
                        value={customBrInput}
                        onChangeText={(t) => setCustomBrInput(sanitizeIntInput(t))}
                      />
                    </View>
                    <TouchableOpacity
                      style={[styles.inlineAddBtn, !customBrInput && styles.btnDisabled]}
                      disabled={!customBrInput}
                      activeOpacity={0.8}
                      onPress={() => {
                        const n = Number(customBrInput);
                        if (n >= 1 && n <= 20) {
                          toggleBedroomConfig(false, n);
                          setCustomBrInput('');
                        } else {
                          setStatusBanner({
                            type: 'error',
                            text: 'Enter a bedroom count between 1 and 20 BR.',
                          });
                        }
                      }}
                    >
                      <Plus size={16} color="#FFFFFF" strokeWidth={2.5} />
                      <Text style={styles.inlineAddBtnText}>Add BR</Text>
                    </TouchableOpacity>
                  </View>

                  {form.bedrooms.length > 0 && (
                    <View style={styles.selectedList}>
                      <Text style={styles.subListHeading}>Selected Configurations</Text>
                      {form.bedrooms.map((b, idx) => (
                        <View key={`${b.is_studio}-${b.bedrooms}-${idx}`} style={styles.selectedRow}>
                          <Text style={[styles.selectedItemTitle, { flex: 1 }]}>
                            {b.is_studio ? 'Studio' : `${b.bedrooms} BR`}
                          </Text>
                          <PriorityToggle
                            compact
                            value={b.priority}
                            onChange={(p) => setBedroomPriority(idx, p)}
                          />
                          <TouchableOpacity
                            style={styles.removeBtn}
                            onPress={() => handleRemoveItem('bedrooms', idx, b)}
                          >
                            <X size={15} color="#DC2626" strokeWidth={2.5} />
                          </TouchableOpacity>
                        </View>
                      ))}
                    </View>
                  )}
                </>
              )}
            </SectionCard>

            {/* D. BUDGET & LISTING */}
            <SectionCard
              title="Budget & Listing"
              subtitle="Sale or Rent, rental period & AED budget"
              icon={Wallet}
              badgeCount={
                (form.listing_type ? 1 : 0) +
                (form.min_budget_aed || form.max_budget_aed ? 1 : 0)
              }
              expanded={expanded.budget}
              onToggle={() => toggleSection('budget')}
            >
              <View style={styles.rowHeader}>
                <Text style={styles.fieldLabel}>Listing Type</Text>
                <PriorityToggle
                  compact
                  disabled={!form.listing_type}
                  value={form.listing_type_priority}
                  onChange={(p) => setForm((prev) => ({ ...prev, listing_type_priority: p }))}
                />
              </View>
              <View style={styles.chipWrap}>
                {(options?.listing_types || []).map((lt) => {
                  const active = form.listing_type === lt;
                  return (
                    <TouchableOpacity
                      key={lt}
                      style={[
                        styles.chip,
                        active && (lt === 'rent' ? styles.chipActiveBlue : styles.chipActiveGreen),
                      ]}
                      activeOpacity={0.75}
                      onPress={() => handleSelectListingType(lt)}
                    >
                      <Text
                        style={[
                          styles.chipText,
                          active && (lt === 'rent' ? styles.chipTextActiveBlue : styles.chipTextActiveGreen),
                        ]}
                      >
                        {lt === 'rent' ? 'For Rent' : 'For Sale'}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              {caps.showRentalPeriod && (
                <View style={{ marginTop: 14 }}>
                  <Text style={styles.fieldLabel}>Rental Period</Text>
                  <View style={styles.chipWrap}>
                    {(options?.rental_periods || []).map((rp) => {
                      const active = form.rental_period === rp;
                      return (
                        <TouchableOpacity
                          key={rp}
                          style={[styles.chip, active && styles.chipActiveBlue]}
                          activeOpacity={0.75}
                          onPress={() =>
                            setForm((prev) => ({
                              ...prev,
                              rental_period: prev.rental_period === rp ? null : rp,
                            }))
                          }
                        >
                          <Text style={[styles.chipText, active && styles.chipTextActiveBlue]}>
                            {humanizeKey(rp)}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </View>
              )}

              <View style={[styles.rowHeader, { marginTop: 16 }]}>
                <Text style={styles.fieldLabel}>Budget Range (AED)</Text>
                <PriorityToggle
                  compact
                  disabled={!form.min_budget_aed && !form.max_budget_aed}
                  value={form.budget_priority}
                  onChange={(p) => setForm((prev) => ({ ...prev, budget_priority: p }))}
                />
              </View>
              <View style={styles.rangeRow}>
                <View style={[styles.inputBox, { flex: 1 }]}>
                  <Text style={styles.prefixText}>AED</Text>
                  <TextInput
                    style={styles.textInput}
                    placeholder="Min"
                    placeholderTextColor="#9CA3AF"
                    keyboardType="number-pad"
                    value={form.min_budget_aed}
                    onChangeText={(t) =>
                      setForm((prev) => ({ ...prev, min_budget_aed: sanitizeIntInput(t) }))
                    }
                  />
                </View>
                <View style={[styles.inputBox, { flex: 1 }]}>
                  <Text style={styles.prefixText}>AED</Text>
                  <TextInput
                    style={styles.textInput}
                    placeholder="Max"
                    placeholderTextColor="#9CA3AF"
                    keyboardType="number-pad"
                    value={form.max_budget_aed}
                    onChangeText={(t) =>
                      setForm((prev) => ({ ...prev, max_budget_aed: sanitizeIntInput(t) }))
                    }
                  />
                </View>
              </View>
            </SectionCard>

            {/* E. PROPERTY REQUIREMENTS */}
            <SectionCard
              title="Property Requirements"
              subtitle="Area, bathrooms, furnishing, maid's room, parking & status"
              icon={Settings2}
              badgeCount={reqBadgeCount}
              expanded={expanded.requirements}
              onToggle={() => toggleSection('requirements')}
            >
              {/* Bathrooms / Washrooms */}
              {caps.showBathrooms && (
                <View style={styles.reqBlock}>
                  <View style={styles.rowHeader}>
                    <Text style={styles.fieldLabel}>
                      {caps.onlyCommercial ? 'Minimum Washrooms' : 'Minimum Bathrooms'}
                    </Text>
                    <PriorityToggle
                      compact
                      disabled={!form.min_bathrooms}
                      value={form.bathrooms_priority}
                      onChange={(p) => setForm((prev) => ({ ...prev, bathrooms_priority: p }))}
                    />
                  </View>
                  <View style={styles.chipWrap}>
                    {QUICK_BATH_OPTIONS.map((b) => {
                      const active = form.min_bathrooms === b;
                      return (
                        <TouchableOpacity
                          key={b}
                          style={[styles.chip, active && styles.chipActiveGreen]}
                          activeOpacity={0.75}
                          onPress={() =>
                            setForm((prev) => ({ ...prev, min_bathrooms: active ? '' : b }))
                          }
                        >
                          <Text style={[styles.chipText, active && styles.chipTextActiveGreen]}>
                            {b}+
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </View>
              )}

              {/* Area Ranges */}
              <View style={styles.reqBlock}>
                <View style={styles.rowHeader}>
                  <Text style={styles.fieldLabel}>Area Range (sq ft)</Text>
                  <PriorityToggle
                    compact
                    disabled={
                      !form.min_bua_sqft &&
                      !form.max_bua_sqft &&
                      !form.min_plot_area_sqft &&
                      !form.max_plot_area_sqft
                    }
                    value={form.area_priority}
                    onChange={(p) => setForm((prev) => ({ ...prev, area_priority: p }))}
                  />
                </View>

                {caps.showBua && (
                  <View style={{ marginBottom: caps.showPlotArea ? 10 : 0 }}>
                    <Text style={styles.miniLabel}>Built-up Area (BUA)</Text>
                    <View style={styles.rangeRow}>
                      <View style={[styles.inputBox, { flex: 1 }]}>
                        <TextInput
                          style={styles.textInput}
                          placeholder="Min BUA"
                          placeholderTextColor="#9CA3AF"
                          keyboardType="number-pad"
                          value={form.min_bua_sqft}
                          onChangeText={(t) =>
                            setForm((prev) => ({ ...prev, min_bua_sqft: sanitizeIntInput(t) }))
                          }
                        />
                      </View>
                      <View style={[styles.inputBox, { flex: 1 }]}>
                        <TextInput
                          style={styles.textInput}
                          placeholder="Max BUA"
                          placeholderTextColor="#9CA3AF"
                          keyboardType="number-pad"
                          value={form.max_bua_sqft}
                          onChangeText={(t) =>
                            setForm((prev) => ({ ...prev, max_bua_sqft: sanitizeIntInput(t) }))
                          }
                        />
                      </View>
                    </View>
                  </View>
                )}

                {caps.showPlotArea && (
                  <View>
                    <Text style={styles.miniLabel}>Plot Area</Text>
                    <View style={styles.rangeRow}>
                      <View style={[styles.inputBox, { flex: 1 }]}>
                        <TextInput
                          style={styles.textInput}
                          placeholder="Min Plot"
                          placeholderTextColor="#9CA3AF"
                          keyboardType="number-pad"
                          value={form.min_plot_area_sqft}
                          onChangeText={(t) =>
                            setForm((prev) => ({ ...prev, min_plot_area_sqft: sanitizeIntInput(t) }))
                          }
                        />
                      </View>
                      <View style={[styles.inputBox, { flex: 1 }]}>
                        <TextInput
                          style={styles.textInput}
                          placeholder="Max Plot"
                          placeholderTextColor="#9CA3AF"
                          keyboardType="number-pad"
                          value={form.max_plot_area_sqft}
                          onChangeText={(t) =>
                            setForm((prev) => ({ ...prev, max_plot_area_sqft: sanitizeIntInput(t) }))
                          }
                        />
                      </View>
                    </View>
                  </View>
                )}
              </View>

              {/* Furnishing */}
              {caps.showFurnishing && (
                <View style={styles.reqBlock}>
                  <View style={styles.rowHeader}>
                    <Text style={styles.fieldLabel}>Furnishing Status</Text>
                    <PriorityToggle
                      compact
                      disabled={!form.furnishing_status}
                      value={form.furnishing_priority}
                      onChange={(p) => setForm((prev) => ({ ...prev, furnishing_priority: p }))}
                    />
                  </View>
                  <View style={styles.chipWrap}>
                    {furnishingOptions.map((fs) => {
                      const active = form.furnishing_status === fs;
                      return (
                        <TouchableOpacity
                          key={fs}
                          style={[styles.chip, active && styles.chipActiveGreen]}
                          activeOpacity={0.75}
                          onPress={() =>
                            setForm((prev) => ({
                              ...prev,
                              furnishing_status: active ? null : fs,
                            }))
                          }
                        >
                          <Text style={[styles.chipText, active && styles.chipTextActiveGreen]}>
                            {humanizeKey(fs)}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </View>
              )}

              {/* Maid's Room */}
              {caps.showMaidsRoom && (
                <View style={styles.reqBlock}>
                  <View style={styles.rowHeader}>
                    <Text style={styles.fieldLabel}>Maid&apos;s Room</Text>
                    <PriorityToggle
                      compact
                      disabled={form.maids_room === null}
                      value={form.maids_room_priority}
                      onChange={(p) => setForm((prev) => ({ ...prev, maids_room_priority: p }))}
                    />
                  </View>
                  <View style={styles.chipWrap}>
                    {[
                      { value: null, label: 'Any' },
                      { value: true, label: 'Yes' },
                      { value: false, label: 'No' },
                    ].map((opt) => {
                      const active = form.maids_room === opt.value;
                      return (
                        <TouchableOpacity
                          key={opt.label}
                          style={[styles.chip, active && styles.chipActiveGreen]}
                          activeOpacity={0.75}
                          onPress={() => setForm((prev) => ({ ...prev, maids_room: opt.value }))}
                        >
                          <Text style={[styles.chipText, active && styles.chipTextActiveGreen]}>
                            {opt.label}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </View>
              )}

              {/* Parking */}
              {caps.showParking && (
                <View style={styles.reqBlock}>
                  <View style={styles.rowHeader}>
                    <Text style={styles.fieldLabel}>Minimum Parking Spaces</Text>
                    <PriorityToggle
                      compact
                      disabled={!form.min_parking_spaces}
                      value={form.parking_priority}
                      onChange={(p) => setForm((prev) => ({ ...prev, parking_priority: p }))}
                    />
                  </View>
                  <View style={styles.chipWrap}>
                    {QUICK_PARKING_OPTIONS.map((pk) => {
                      const active = form.min_parking_spaces === pk;
                      return (
                        <TouchableOpacity
                          key={pk}
                          style={[styles.chip, active && styles.chipActiveGreen]}
                          activeOpacity={0.75}
                          onPress={() =>
                            setForm((prev) => ({
                              ...prev,
                              min_parking_spaces: active ? '' : pk,
                            }))
                          }
                        >
                          <Text style={[styles.chipText, active && styles.chipTextActiveGreen]}>
                            {pk}+
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </View>
              )}

              {/* Completion Status */}
              {caps.showCompletion && (
                <View style={styles.reqBlock}>
                  <View style={styles.rowHeader}>
                    <Text style={styles.fieldLabel}>Completion Status</Text>
                    <PriorityToggle
                      compact
                      disabled={!form.completion_status}
                      value={form.completion_priority}
                      onChange={(p) => setForm((prev) => ({ ...prev, completion_priority: p }))}
                    />
                  </View>
                  <View style={styles.chipWrap}>
                    {(options?.completion_statuses || []).map((cs) => {
                      const active = form.completion_status === cs;
                      return (
                        <TouchableOpacity
                          key={cs}
                          style={[styles.chip, active && styles.chipActiveBlue]}
                          activeOpacity={0.75}
                          onPress={() =>
                            setForm((prev) => ({
                              ...prev,
                              completion_status: active ? null : cs,
                            }))
                          }
                        >
                          <Text style={[styles.chipText, active && styles.chipTextActiveBlue]}>
                            {humanizeKey(cs)}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </View>
              )}

              {/* Ownership Type */}
              {caps.showOwnership && (
                <View style={styles.reqBlock}>
                  <View style={styles.rowHeader}>
                    <Text style={styles.fieldLabel}>Ownership Type</Text>
                    <PriorityToggle
                      compact
                      disabled={!form.ownership_type}
                      value={form.ownership_priority}
                      onChange={(p) => setForm((prev) => ({ ...prev, ownership_priority: p }))}
                    />
                  </View>
                  <View style={styles.chipWrap}>
                    {(options?.ownership_types || []).map((ow) => {
                      const active = form.ownership_type === ow;
                      return (
                        <TouchableOpacity
                          key={ow}
                          style={[styles.chip, active && styles.chipActiveGreen]}
                          activeOpacity={0.75}
                          onPress={() =>
                            setForm((prev) => ({
                              ...prev,
                              ownership_type: active ? null : ow,
                            }))
                          }
                        >
                          <Text style={[styles.chipText, active && styles.chipTextActiveGreen]}>
                            {humanizeKey(ow)}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </View>
              )}
            </SectionCard>

            {/* F. FEATURES & SCENIC VIEWS */}
            <SectionCard
              title="Features & Scenic Views"
              subtitle="Canonical amenities & scenic property views"
              icon={Eye}
              badgeCount={form.features.length + form.views.length}
              expanded={expanded.featuresViews}
              onToggle={() => toggleSection('featuresViews')}
            >
              {/* Scenic Views */}
              <Text style={styles.fieldLabel}>Scenic Property Views</Text>
              <View style={styles.chipWrap}>
                {(options?.views || []).map((v) => {
                  const active = form.views.some(
                    (sel) => Number(sel.view_option_id) === Number(v.id)
                  );
                  return (
                    <TouchableOpacity
                      key={v.id}
                      style={[styles.chip, active && styles.chipActiveGreen]}
                      activeOpacity={0.75}
                      onPress={() => toggleView(v)}
                    >
                      <Text style={[styles.chipText, active && styles.chipTextActiveGreen]}>
                        {v.label}
                      </Text>
                      {active && <Check size={13} color={BRAND_GREEN} strokeWidth={2.8} />}
                    </TouchableOpacity>
                  );
                })}
              </View>

              {form.views.length > 0 && (
                <View style={styles.selectedList}>
                  <Text style={styles.subListHeading}>Selected Views</Text>
                  {form.views.map((v, idx) => (
                    <View key={`${v.view_option_id}-${idx}`} style={styles.selectedRow}>
                      <Text style={[styles.selectedItemTitle, { flex: 1 }]}>
                        {v.label || humanizeKey(v.slug || '')}
                      </Text>
                      <PriorityToggle
                        compact
                        value={v.priority}
                        onChange={(p) => setViewPriority(idx, p)}
                      />
                      <TouchableOpacity
                        style={styles.removeBtn}
                        onPress={() => handleRemoveItem('views', idx, v)}
                      >
                        <X size={15} color="#DC2626" strokeWidth={2.5} />
                      </TouchableOpacity>
                    </View>
                  ))}
                </View>
              )}

              {/* Canonical Features / Amenities */}
              <Text style={[styles.fieldLabel, { marginTop: 18 }]}>
                Features &amp; Amenities
              </Text>
              <View style={[styles.inputBox, { marginBottom: 10 }]}>
                <Search size={15} color="#6B7280" strokeWidth={2.2} />
                <TextInput
                  style={styles.textInput}
                  placeholder="Search features (e.g., Pool, AC, Gym, Security)..."
                  placeholderTextColor="#9CA3AF"
                  value={featureQuery}
                  onChangeText={setFeatureQuery}
                />
                {featureQuery.length > 0 && (
                  <TouchableOpacity onPress={() => setFeatureQuery('')}>
                    <X size={15} color="#9CA3AF" />
                  </TouchableOpacity>
                )}
              </View>

              <View style={styles.chipWrap}>
                {filteredFeatures.map((featKey) => {
                  const active = form.features.some((f) => f.feature_name === featKey);
                  return (
                    <TouchableOpacity
                      key={featKey}
                      style={[styles.chip, active && styles.chipActiveGreen]}
                      activeOpacity={0.75}
                      onPress={() => toggleFeature(featKey)}
                    >
                      <Text style={[styles.chipText, active && styles.chipTextActiveGreen]}>
                        {humanizeKey(featKey)}
                      </Text>
                      {active && <Check size={13} color={BRAND_GREEN} strokeWidth={2.8} />}
                    </TouchableOpacity>
                  );
                })}
              </View>

              {form.features.length > 0 && (
                <View style={styles.selectedList}>
                  <Text style={styles.subListHeading}>Selected Features</Text>
                  {form.features.map((f, idx) => (
                    <View key={`${f.feature_name}-${idx}`} style={styles.selectedRow}>
                      <Text style={[styles.selectedItemTitle, { flex: 1 }]}>
                        {humanizeKey(f.feature_name)}
                      </Text>
                      <PriorityToggle
                        compact
                        value={f.priority}
                        onChange={(p) => setFeaturePriority(idx, p)}
                      />
                      <TouchableOpacity
                        style={styles.removeBtn}
                        onPress={() => handleRemoveItem('features', idx, f)}
                      >
                        <X size={15} color="#DC2626" strokeWidth={2.5} />
                      </TouchableOpacity>
                    </View>
                  ))}
                </View>
              )}
            </SectionCard>
          </ScrollView>

          {/* Sticky Bottom Actions */}
          <View style={styles.bottomBar}>
            <TouchableOpacity
              style={[styles.resetBtn, (saving || resetting) && styles.btnDisabled]}
              disabled={saving || resetting}
              activeOpacity={0.75}
              onPress={confirmReset}
            >
              <Trash2 size={15} color="#DC2626" strokeWidth={2.2} />
              <Text style={styles.resetBtnText}>
                {resetting ? 'Clearing...' : 'Reset'}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.saveBtn, (saving || resetting) && styles.btnDisabled]}
              disabled={saving || resetting}
              activeOpacity={0.85}
              onPress={handleSave}
            >
              {saving ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <>
                  <Check size={17} color="#FFFFFF" strokeWidth={2.6} />
                  <Text style={styles.saveBtnText}>Save Changes</Text>
                </>
              )}
            </TouchableOpacity>
          </View>
        </KeyboardAvoidingView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F9FAFB' },
  header: {
    backgroundColor: BRAND_GREEN,
    paddingHorizontal: 16,
    paddingVertical: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(255,255,255,0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: { fontSize: 18, fontWeight: '800', color: '#FFFFFF' },
  headerSub: { fontSize: 12, color: 'rgba(255,255,255,0.85)', marginTop: 1 },
  headerBadgeIcon: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.15)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  centerBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
  },
  centerTitle: { fontSize: 17, fontWeight: '700', color: '#111827', marginTop: 12 },
  centerSub: { fontSize: 13.5, color: '#6B7280', textAlign: 'center', marginTop: 6 },
  retryBtn: {
    marginTop: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: BRAND_GREEN,
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 12,
  },
  retryBtnText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
  scroll: { flex: 1 },
  scrollContent: { padding: 14, paddingBottom: 112, gap: 12 },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 13,
    paddingVertical: 11,
    borderRadius: 12,
    borderWidth: 1,
  },
  bannerSuccess: { backgroundColor: '#ECFDF5', borderColor: '#A7F3D0' },
  bannerError: { backgroundColor: '#FEF2F2', borderColor: '#FECACA' },
  bannerText: { flex: 1, fontSize: 13, fontWeight: '600' },
  bannerTextSuccess: { color: BRAND_GREEN },
  bannerTextError: { color: '#DC2626' },
  introCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    backgroundColor: '#ECFDF5',
    borderColor: '#A7F3D0',
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
  },
  introText: { flex: 1, fontSize: 12.5, color: '#1F2937', lineHeight: 18 },
  boldText: { fontWeight: '700', color: BRAND_GREEN },
  sectionCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    overflow: 'hidden',
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 15,
    paddingVertical: 14,
  },
  sectionHeaderLeft: { flexDirection: 'row', alignItems: 'center', gap: 11, flex: 1 },
  sectionIconCircle: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: '#ECFDF5',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  sectionTitle: { fontSize: 15, fontWeight: '700', color: '#111827' },
  sectionSubtitle: { fontSize: 12, color: '#6B7280', marginTop: 1 },
  sectionBadge: {
    backgroundColor: BRAND_GREEN,
    borderRadius: 9,
    paddingHorizontal: 7,
    paddingVertical: 1,
  },
  sectionBadgeText: { color: '#FFFFFF', fontSize: 11, fontWeight: '800' },
  sectionBody: {
    paddingHorizontal: 15,
    paddingBottom: 16,
    borderTopWidth: 1,
    borderTopColor: '#F3F4F6',
    paddingTop: 12,
  },
  fieldLabel: { fontSize: 13, fontWeight: '700', color: '#374151', marginBottom: 8 },
  miniLabel: { fontSize: 12, fontWeight: '600', color: '#6B7280', marginBottom: 6 },
  disabledHint: { fontSize: 13, color: '#6B7280', fontStyle: 'italic', lineHeight: 19 },
  rowHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 8,
  },
  reqBlock: { marginBottom: 16 },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: '#E5E7EB',
    backgroundColor: '#F9FAFB',
  },
  chipActiveGreen: { borderColor: BRAND_GREEN, backgroundColor: '#ECFDF5' },
  chipActiveBlue: { borderColor: BRAND_BLUE, backgroundColor: '#EFF6FF' },
  chipText: { fontSize: 12.5, fontWeight: '600', color: '#374151' },
  chipTextActiveGreen: { color: BRAND_GREEN, fontWeight: '700' },
  chipTextActiveBlue: { color: BRAND_BLUE, fontWeight: '700' },
  addEmirateBtn: {
    marginTop: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 9,
    borderRadius: 10,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: BRAND_GREEN,
    backgroundColor: '#F0FDF4',
  },
  addEmirateBtnText: { fontSize: 12.5, fontWeight: '700', color: BRAND_GREEN },
  inlineInputRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  inputBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 11,
    height: 44,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: '#D1D5DB',
    backgroundColor: '#F9FAFB',
  },
  prefixText: { fontSize: 12.5, fontWeight: '700', color: '#4B5563' },
  textInput: { flex: 1, fontSize: 13.5, color: '#111827', fontWeight: '500' },
  inlineAddBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    height: 44,
    paddingHorizontal: 13,
    borderRadius: 11,
    backgroundColor: BRAND_GREEN,
    justifyContent: 'center',
  },
  inlineAddBtnText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  suggestionsRow: { gap: 7, paddingTop: 9, paddingBottom: 2 },
  suggestionChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 9,
    backgroundColor: '#F3F4F6',
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  suggestionText: { fontSize: 12, fontWeight: '600', color: '#374151' },
  selectedList: { marginTop: 14, gap: 8 },
  subListHeading: { fontSize: 12, fontWeight: '700', color: '#6B7280', textTransform: 'uppercase' },
  selectedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#F9FAFB',
    borderRadius: 11,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    paddingHorizontal: 11,
    paddingVertical: 9,
  },
  selectedItemTitle: { fontSize: 13, fontWeight: '700', color: '#111827' },
  selectedItemSub: { fontSize: 11.5, color: '#6B7280', marginTop: 1 },
  removeBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#FEF2F2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  rangeRow: { flexDirection: 'row', gap: 10 },
  prioWrap: {
    flexDirection: 'row',
    borderRadius: 9,
    backgroundColor: '#F3F4F6',
    padding: 2,
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  prioWrapDisabled: { opacity: 0.45 },
  prioBtn: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 7 },
  prioBtnCompact: { paddingHorizontal: 7, paddingVertical: 4 },
  prioBtnMustActive: { backgroundColor: BRAND_GREEN },
  prioBtnPrefActive: { backgroundColor: BRAND_BLUE },
  prioText: { fontSize: 11.5, fontWeight: '700', color: '#4B5563' },
  prioTextCompact: { fontSize: 10.5 },
  prioTextActive: { color: '#FFFFFF' },
  bottomBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    gap: 10,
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
    borderColor: '#FECACA',
    backgroundColor: '#FEF2F2',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  resetBtnText: { fontSize: 14, fontWeight: '700', color: '#DC2626' },
  saveBtn: {
    flex: 2,
    height: 48,
    borderRadius: 12,
    backgroundColor: BRAND_GREEN,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
  },
  saveBtnText: { fontSize: 15, fontWeight: '700', color: '#FFFFFF' },
  btnDisabled: { opacity: 0.5 },
});
