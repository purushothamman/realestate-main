import React, { useState, useRef, useEffect } from 'react';
import {
  View,
  Text,
  ScrollView,
  TextInput,
  TouchableOpacity,
  Image,
  StyleSheet,
  StatusBar,
  Platform,
  Alert,
  KeyboardAvoidingView,
  ActivityIndicator,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as ImagePicker from 'expo-image-picker';
import {
  ArrowLeft,
  Building2,
  DollarSign,
  Camera,
  Home,
  X,
  Trees,
  CheckCircle2,
  Save,
  RotateCcw,
} from 'lucide-react-native';

import { API_BASE_URL, getImageUrl, uploadFile } from '../../../utils/api';
import UaeLocationPricingSection from '../components/UaeLocationPricingSection';
import PropertySpecificationsSection from '../components/PropertySpecificationsSection';
import {
  DEFAULT_PROPERTY_TYPE_MAP,
  FALLBACK_VIEW_OPTIONS,
  hydrateEditFormFromProperty,
  clearIrrelevantFieldsForType,
  clearIrrelevantFieldsForCommercialSubtype,
  handleListingStatusChange,
  handleCompletionStatusChange,
  handleStudioChange,
  validateAndBuildUpdatePayload,
} from '../utils/propertyFormUtils';

/* ── Design tokens ── */
const G = '#1B5E3B';
const G_LIGHT = '#E8F5ED';
const AMBER = '#F59E0B';
const RED = '#EF4444';
const N900 = '#111827';
const N700 = '#374151';
const N500 = '#6B7280';
const N400 = '#9CA3AF';
const N300 = '#D1D5DB';
const N200 = '#E5E7EB';
const N100 = '#F3F4F6';
const WHITE = '#FFFFFF';

const PROPERTY_TYPES = [
  { id: 'apartment', label: 'Apartment', Icon: Building2 },
  { id: 'villa', label: 'Villa', Icon: Home },
  { id: 'plot', label: 'Plot', Icon: Trees },
  { id: 'commercial', label: 'Commercial', Icon: Building2 },
];

const SectionHeader = ({ icon: Icon, iconBg = G_LIGHT, iconColor = G, title }) => (
  <View style={s.sectionHdr}>
    <View style={[s.sectionIcon, { backgroundColor: iconBg }]}>
      <Icon color={iconColor} size={20} />
    </View>
    <Text style={s.sectionTitle}>{title}</Text>
  </View>
);

const Label = ({ children, required }) => (
  <Text style={s.label}>
    {children}
    {required && <Text style={{ color: RED }}> *</Text>}
  </Text>
);

const FieldBox = ({ children, style }) => (
  <View style={[s.inputWrapper, style]}>{children}</View>
);

export default function PropertyEditScreen({
  navigation,
  route,
  property,
  onBack,
  onSaved: propOnSaved,
}) {
  const onSaved = propOnSaved || route?.params?.onSaved;
  const goBackSafely = () => {
    if (typeof onBack === 'function') {
      onBack();
    } else if (typeof navigation?.goBack === 'function') {
      navigation.goBack();
    }
  };
  const initialProp = property || route?.params?.property || {};
  const propId = initialProp.id || initialProp.property_id;

  const normalizeImages = (imgs) => {
    if (!imgs || !imgs.length) return [];
    return imgs
      .map((img) => {
        let path = null;
        if (typeof img === 'string') path = img;
        else if (img && (img.image_url || img.url)) path = img.image_url || img.url;
        return getImageUrl(path);
      })
      .filter(Boolean);
  };

  const [sourceProp, setSourceProp] = useState(initialProp);
  const [form, setForm] = useState(() => hydrateEditFormFromProperty(initialProp));
  const [images, setImages] = useState(() => normalizeImages(initialProp.images));
  const [propertyTypeMap, setPropertyTypeMap] = useState(DEFAULT_PROPERTY_TYPE_MAP);
  const [viewOptions, setViewOptions] = useState(FALLBACK_VIEW_OPTIONS);
  const [loadingFresh, setLoadingFresh] = useState(false);
  const [touched, setTouched] = useState(false);
  const touchedRef = useRef(false);
  const [saving, setSaving] = useState(false);

  const isLegacyInr =
    String(
      sourceProp?.currency_code || sourceProp?.currencyCode || form.currencyCode || ''
    ).toUpperCase() === 'INR';

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        if (propId) setLoadingFresh(true);
        const token = await AsyncStorage.getItem('authToken');
        const [typesResp, viewsResp, propResp] = await Promise.all([
          fetch(`${API_BASE_URL}/properties/types`),
          fetch(`${API_BASE_URL}/properties/views`),
          propId
            ? fetch(`${API_BASE_URL}/properties/${propId}`, {
                headers: token ? { Authorization: `Bearer ${token}` } : {},
              })
            : Promise.resolve(null),
        ]);

        if (!cancelled && typesResp?.ok) {
          const typesData = await typesResp.json();
          if (typesData?.success && Array.isArray(typesData.propertyTypes)) {
            const map = { ...DEFAULT_PROPERTY_TYPE_MAP };
            typesData.propertyTypes.forEach((pt) => {
              if (pt?.name && pt?.id) {
                map[String(pt.name).trim().toLowerCase()] = Number(pt.id);
              }
            });
            setPropertyTypeMap(map);
          }
        }

        if (!cancelled && viewsResp?.ok) {
          const viewsData = await viewsResp.json();
          if (viewsData?.success && Array.isArray(viewsData.views) && viewsData.views.length > 0) {
            setViewOptions(viewsData.views);
          }
        }

        if (!cancelled && propResp?.ok) {
          const propData = await propResp.json();
          if (propData?.success && propData.property) {
            setSourceProp(propData.property);
            if (!touchedRef.current) {
              setForm(hydrateEditFormFromProperty(propData.property));
              if (Array.isArray(propData.property.images)) {
                setImages(normalizeImages(propData.property.images));
              }
            }
          }
        }
      } catch (e) {
        // Keep initial route prop hydration if offline
      } finally {
        if (!cancelled) setLoadingFresh(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [propId]);

  const markTouched = () => {
    touchedRef.current = true;
    setTouched(true);
  };

  const handleFieldChange = (field, value) => {
    markTouched();
    if (field === 'propertyType') {
      setForm((prev) => clearIrrelevantFieldsForType(prev, value));
      return;
    }
    if (field === 'commercialSubtype') {
      setForm((prev) => clearIrrelevantFieldsForCommercialSubtype(prev, value));
      return;
    }
    if (field === 'status') {
      setForm((prev) => handleListingStatusChange(prev, value));
      return;
    }
    if (field === 'completionStatus') {
      setForm((prev) => handleCompletionStatusChange(prev, value));
      return;
    }
    if (field === 'isStudio') {
      setForm((prev) => handleStudioChange(prev, value));
      return;
    }
    setForm((prev) => ({ ...prev, [field]: value }));
  };

  const toggleAmenity = (id) => {
    markTouched();
    setForm((prev) => ({
      ...prev,
      amenities: prev.amenities.includes(id)
        ? prev.amenities.filter((a) => a !== id)
        : [...prev.amenities, id],
    }));
  };

  const toggleView = (viewId) => {
    markTouched();
    const vid = Number(viewId);
    setForm((prev) => {
      const current = (prev.viewIds || []).map(Number);
      const exists = current.includes(vid);
      return {
        ...prev,
        viewIds: exists ? current.filter((id) => id !== vid) : [...current, vid],
      };
    });
  };

  /* Image pick */
  const pickImage = async () => {
    if (images.length >= 6) {
      Alert.alert('Maximum Images', 'You can only upload up to 6 images.');
      return;
    }
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('Permission Required', 'Allow photo library access.');
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsMultipleSelection: true,
      quality: 0.8,
    });
    if (!result.canceled && result.assets) {
      const token = await AsyncStorage.getItem('authToken');
      if (!token) {
        Alert.alert('Error', 'You must be logged in.');
        return;
      }
      for (const asset of result.assets) {
        try {
          const r = await uploadFile('/upload/property-image', 'image', asset, {
            token,
            defaultName: `img-${Date.now()}.jpg`,
          });
          const d = await r.json();
          if (r.ok && d.success && d.url) setImages((prev) => [...prev, d.url]);
        } catch (e) {
          Alert.alert('Upload Failed', 'One image could not be uploaded.');
        }
      }
      markTouched();
    }
  };

  const removeImage = (idx) => {
    markTouched();
    setImages((prev) => prev.filter((_, i) => i !== idx));
  };

  /* Save */
  const handleSave = async () => {
    if (!propId) {
      Alert.alert('Error', 'Cannot identify this property. Please go back and try again.');
      return;
    }

    const { payload, error, errorTitle } = validateAndBuildUpdatePayload({
      propertyData: form,
      originalProp: sourceProp,
      images,
      propertyTypeMap,
    });

    if (error) {
      Alert.alert(errorTitle || 'Validation Error', error);
      return;
    }

    setSaving(true);
    try {
      const token = await AsyncStorage.getItem('authToken');
      if (!token) {
        Alert.alert('Error', 'You must be logged in.');
        return;
      }

      const res = await fetch(`${API_BASE_URL}/properties/${propId}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });
      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || data.message || 'Failed to update property');
      }

      touchedRef.current = false;
      setTouched(false);

      if (typeof onSaved === 'function') onSaved(data.property);

      Alert.alert('Saved!', 'Property updated successfully.', [
        {
          text: 'OK',
          onPress: () => {
            goBackSafely();
          },
        },
      ]);
    } catch (e) {
      Alert.alert('Update Failed', e.message);
    } finally {
      setSaving(false);
    }
  };

  const handleDiscard = () => {
    if (!touched) {
      goBackSafely();
      return;
    }
    Alert.alert('Discard Changes?', 'All unsaved edits will be lost.', [
      { text: 'Keep Editing', style: 'cancel' },
      { text: 'Discard', style: 'destructive', onPress: () => goBackSafely() },
    ]);
  };

  const handleBack = () => {
    if (!touched) {
      goBackSafely();
      return;
    }
    Alert.alert('Unsaved Changes', 'Leave without saving?', [
      { text: 'Stay', style: 'cancel' },
      { text: 'Leave', style: 'destructive', onPress: () => goBackSafely() },
    ]);
  };

  return (
    <KeyboardAvoidingView
      style={s.container}
      behavior="padding"
      keyboardVerticalOffset={Platform.OS === 'android' ? StatusBar.currentHeight ?? 0 : 0}
    >
      <StatusBar barStyle="light-content" backgroundColor={G} />

      {/* Header */}
      <View style={s.header}>
        <TouchableOpacity onPress={handleBack} style={s.backBtn} activeOpacity={0.7}>
          <ArrowLeft color={WHITE} size={20} strokeWidth={2.5} />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={s.headerTitle}>Edit Property</Text>
          <Text style={s.headerSub} numberOfLines={1}>
            {form.title || 'Untitled'}
          </Text>
        </View>
        {loadingFresh && <ActivityIndicator size="small" color={WHITE} />}
        {touched && (
          <View style={s.unsavedPill}>
            <Text style={s.unsavedTxt}>Unsaved</Text>
          </View>
        )}
      </View>

      <ScrollView
        style={s.scroll}
        contentContainerStyle={s.scrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {/* ── Images ── */}
        <View style={s.card}>
          <SectionHeader icon={Camera} title="Property Images" />
          <View style={s.imageGrid}>
            {images.map((uri, idx) => (
              <View key={idx} style={s.imgThumb}>
                <Image source={{ uri }} style={s.imgThumbImg} resizeMode="cover" />
                <TouchableOpacity
                  style={s.imgRemove}
                  onPress={() => removeImage(idx)}
                  activeOpacity={0.8}
                >
                  <X color={WHITE} size={12} strokeWidth={3} />
                </TouchableOpacity>
                {idx === 0 && (
                  <View style={s.primaryBadge}>
                    <Text style={s.primaryBadgeTxt}>PRIMARY</Text>
                  </View>
                )}
              </View>
            ))}
            {images.length < 6 && (
              <TouchableOpacity style={s.imgAdd} onPress={pickImage} activeOpacity={0.7}>
                <Camera color={N400} size={24} strokeWidth={1.5} />
                <Text style={s.imgAddTxt}>Add Photo</Text>
              </TouchableOpacity>
            )}
          </View>
        </View>

        {/* ── Basic Details ── */}
        <View style={s.card}>
          <SectionHeader icon={Building2} title="Basic Property Details" />

          <Label required>Property Title</Label>
          <FieldBox>
            <TextInput
              style={s.input}
              placeholder="e.g., Marina Gate 2 BR"
              placeholderTextColor={N400}
              value={form.title}
              onChangeText={(v) => handleFieldChange('title', v)}
            />
          </FieldBox>

          <Label required>Property Type</Label>
          <View style={s.typeGrid}>
            {PROPERTY_TYPES.map(({ id, label, Icon }) => {
              const active = form.propertyType === id;
              return (
                <TouchableOpacity
                  key={id}
                  style={[s.typeBtn, active && s.typeBtnActive]}
                  onPress={() => handleFieldChange('propertyType', id)}
                  activeOpacity={0.7}
                >
                  <Icon color={active ? G : N500} size={18} strokeWidth={2.5} />
                  <Text style={[s.typeTxt, active && s.typeTxtActive]}>{label}</Text>
                  {active && <CheckCircle2 color={G} size={16} fill={G} />}
                </TouchableOpacity>
              );
            })}
          </View>

          <Label required>Property Status</Label>
          <View style={s.typeGrid}>
            {[
              { id: 'sale', label: 'For Sale', Icon: DollarSign },
              { id: 'rent', label: 'For Rent', Icon: Home },
            ].map(({ id, label, Icon }) => {
              const active = form.status === id;
              return (
                <TouchableOpacity
                  key={id}
                  style={[s.typeBtn, active && s.typeBtnActive, { flex: 1 }]}
                  onPress={() => handleFieldChange('status', id)}
                  activeOpacity={0.7}
                >
                  <Icon color={active ? G : N500} size={18} />
                  <Text style={[s.typeTxt, active && s.typeTxtActive]}>{label}</Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <Label>Description</Label>
          <FieldBox style={{ minHeight: 90, alignItems: 'flex-start' }}>
            <TextInput
              style={[s.input, { height: 'auto', paddingVertical: 12, textAlignVertical: 'top' }]}
              placeholder="Describe the property in detail…"
              placeholderTextColor={N400}
              value={form.description}
              onChangeText={(v) => handleFieldChange('description', v)}
              multiline
              blurOnSubmit={false}
            />
          </FieldBox>
        </View>

        {/* ── Location & Pricing (UAE or Legacy INR) ── */}
        <UaeLocationPricingSection
          propertyData={form}
          onFieldChange={handleFieldChange}
          isLegacyInr={isLegacyInr}
          cardStyle={s.card}
        />

        {/* ── Type-Specific Specs, Completion, Ownership, Views & Dynamic Amenities ── */}
        <PropertySpecificationsSection
          propertyData={form}
          onFieldChange={handleFieldChange}
          onToggleAmenity={toggleAmenity}
          onToggleView={toggleView}
          viewOptions={viewOptions}
          isLegacyInr={isLegacyInr}
          cardStyle={s.card}
        />

        <View style={{ height: 110 }} />
      </ScrollView>

      {/* Sticky footer */}
      <View style={s.footer}>
        <TouchableOpacity
          style={[s.discardBtn, !touched && { opacity: 0.4 }]}
          onPress={handleDiscard}
          disabled={!touched}
          activeOpacity={0.8}
        >
          <RotateCcw color={N700} size={16} strokeWidth={2.5} />
          <Text style={s.discardTxt}>Discard</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[s.saveBtn, saving && { opacity: 0.6 }]}
          onPress={handleSave}
          disabled={saving}
          activeOpacity={0.85}
        >
          <Save color={WHITE} size={16} strokeWidth={2.5} />
          <Text style={s.saveTxt}>{saving ? 'Saving…' : 'Save Changes'}</Text>
        </TouchableOpacity>
      </View>
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F4FAF7' },
  header: {
    backgroundColor: G,
    paddingTop: Platform.OS === 'ios' ? 58 : 28,
    paddingBottom: 14,
    paddingHorizontal: 20,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.15)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerTitle: { fontSize: 20, fontWeight: '800', color: WHITE, letterSpacing: -0.4 },
  headerSub: { fontSize: 12, color: 'rgba(255,255,255,0.6)', marginTop: 2 },
  unsavedPill: {
    backgroundColor: '#FFFBEB',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#FCD34D',
  },
  unsavedTxt: { fontSize: 11, fontWeight: '700', color: AMBER },
  scroll: { flex: 1 },
  scrollContent: { paddingHorizontal: 16, paddingTop: 16 },
  card: {
    backgroundColor: WHITE,
    borderRadius: 18,
    marginBottom: 14,
    elevation: 2,
    shadowColor: 'rgba(27,94,59,0.10)',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 1,
    shadowRadius: 6,
    padding: 20,
    borderBottomWidth: 0,
  },
  sectionHdr: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 16 },
  sectionIcon: { width: 38, height: 38, borderRadius: 10, justifyContent: 'center', alignItems: 'center' },
  sectionTitle: { fontSize: 15, fontWeight: '800', color: N900, letterSpacing: -0.2 },
  label: { fontSize: 13, fontWeight: '700', color: N700, marginBottom: 7, letterSpacing: 0.1 },
  inputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: WHITE,
    borderWidth: 1.5,
    borderColor: N300,
    borderRadius: 12,
    paddingHorizontal: 14,
    minHeight: 50,
    marginBottom: 16,
  },
  input: { flex: 1, fontSize: 15, color: N900, height: 50 },
  typeGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 16 },
  typeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: N200,
    backgroundColor: N100,
  },
  typeBtnActive: { backgroundColor: G_LIGHT, borderColor: '#C6E8D4' },
  typeTxt: { fontSize: 13, fontWeight: '600', color: N500 },
  typeTxtActive: { color: G, fontWeight: '700' },
  imageGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  imgThumb: { width: 90, height: 90, borderRadius: 12, overflow: 'hidden', position: 'relative' },
  imgThumbImg: { width: '100%', height: '100%' },
  imgRemove: {
    position: 'absolute',
    top: 4,
    right: 4,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: 'rgba(239,68,68,0.85)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  primaryBadge: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: 'rgba(27,94,59,0.75)',
    paddingVertical: 3,
  },
  primaryBadgeTxt: {
    fontSize: 9,
    fontWeight: '800',
    color: WHITE,
    textAlign: 'center',
    letterSpacing: 0.5,
  },
  imgAdd: {
    width: 90,
    height: 90,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: N300,
    borderStyle: 'dashed',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 6,
  },
  imgAddTxt: { fontSize: 11, color: N500, fontWeight: '600' },
  footer: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    gap: 12,
    padding: 16,
    paddingBottom: Platform.OS === 'ios' ? 34 : 16,
    backgroundColor: WHITE,
    borderTopWidth: 1.5,
    borderTopColor: N200,
    elevation: 20,
  },
  discardBtn: {
    flex: 0.7,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: N100,
    borderRadius: 14,
    paddingVertical: 15,
    borderWidth: 1.5,
    borderColor: N200,
  },
  discardTxt: { fontSize: 15, fontWeight: '700', color: N700 },
  saveBtn: {
    flex: 1.3,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: G,
    borderRadius: 14,
    paddingVertical: 15,
    elevation: 4,
  },
  saveTxt: { fontSize: 15, fontWeight: '800', color: WHITE, letterSpacing: -0.2 },
});
