import React, { useMemo, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
} from 'react-native';
import { MapPin, DollarSign, Check, Info } from 'lucide-react-native';
import {
  UAE_EMIRATES,
  UAE_COMMUNITY_SUGGESTIONS,
  UAE_BUILDING_SUGGESTIONS,
  RENTAL_PERIOD_OPTIONS,
  CHEQUE_COUNT_OPTIONS,
  sanitizeDecimalInput,
  sanitizeMakaniInput,
} from '../utils/propertyFormUtils';

export default function UaeLocationPricingSection({
  propertyData,
  onFieldChange,
  isLegacyInr = false,
  cardStyle,
  highlightedField = null,
  registerFieldContainer,
  registerFieldInput,
}) {
  const [communityFocused, setCommunityFocused] = useState(false);
  const [buildingFocused, setBuildingFocused] = useState(false);

  const getContainerRef = (key) =>
    typeof registerFieldContainer === 'function' ? registerFieldContainer(key) : undefined;
  const getInputRef = (key) =>
    typeof registerFieldInput === 'function' ? registerFieldInput(key) : undefined;
  const isHighlighted = (key) => highlightedField === key;

  const type = String(propertyData.propertyType || '').toLowerCase();
  const isPlot = type === 'plot';
  const isRent = propertyData.status === 'rent';

  const communitySuggestions = useMemo(() => {
    const base = UAE_COMMUNITY_SUGGESTIONS[propertyData.emirate] || [];
    const q = String(propertyData.community || '').trim().toLowerCase();
    if (!q) return base;
    return base.filter(
      (c) => c.toLowerCase().includes(q) && c.toLowerCase() !== q
    );
  }, [propertyData.emirate, propertyData.community]);

  const buildingSuggestions = useMemo(() => {
    const exactKey = Object.keys(UAE_BUILDING_SUGGESTIONS).find(
      (k) => k.toLowerCase() === String(propertyData.community || '').trim().toLowerCase()
    );
    const base = exactKey ? UAE_BUILDING_SUGGESTIONS[exactKey] : [];
    const q = String(propertyData.buildingName || '').trim().toLowerCase();
    if (!q) return base;
    return base.filter(
      (b) => b.toLowerCase().includes(q) && b.toLowerCase() !== q
    );
  }, [propertyData.community, propertyData.buildingName]);

  return (
    <>
      {/* ── LOCATION DETAILS ── */}
      <View style={[s.section, cardStyle]}>
        <View style={s.sectionHeader}>
          <View style={[s.sectionIconBox, { backgroundColor: '#EFF6FF' }]}>
            <MapPin color="#3B82F6" size={20} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={s.sectionTitle}>
              {isLegacyInr ? 'Location Details' : 'UAE Location Details'}
            </Text>
            <Text style={s.sectionSub}>
              {isLegacyInr
                ? 'Preserving legacy Indian location format'
                : 'Select Emirate, Community and property address'}
            </Text>
          </View>
        </View>

        {isLegacyInr ? (
          <>
            <View style={s.legacyBanner}>
              <Info size={16} color="#92400E" />
              <Text style={s.legacyBannerText}>
                Legacy INR listing — currency (₹ INR) and Indian location fields are preserved.
              </Text>
            </View>

            <View style={s.rowInputs}>
              <View style={s.halfInput} ref={getContainerRef('city')} collapsable={false}>
                <Text style={s.label}>City *</Text>
                <View style={[s.inputWrapper, isHighlighted('city') && s.inputError]}>
                  <TextInput
                    ref={getInputRef('city')}
                    style={s.input}
                    placeholder="e.g., Mumbai"
                    placeholderTextColor="#9CA3AF"
                    value={propertyData.city}
                    onChangeText={(v) => onFieldChange('city', v)}
                  />
                </View>
              </View>
              <View style={s.halfInput}>
                <Text style={s.label}>State</Text>
                <View style={s.inputWrapper}>
                  <TextInput
                    style={s.input}
                    placeholder="e.g., Maharashtra"
                    placeholderTextColor="#9CA3AF"
                    value={propertyData.state}
                    onChangeText={(v) => onFieldChange('state', v)}
                  />
                </View>
              </View>
            </View>

            <View style={s.inputGroup} ref={getContainerRef('address')} collapsable={false}>
              <Text style={s.label}>Address *</Text>
              <View style={[s.inputWrapper, isHighlighted('address') && s.inputError]}>
                <TextInput
                  ref={getInputRef('address')}
                  style={s.input}
                  placeholder="e.g., 123 Main Street"
                  placeholderTextColor="#9CA3AF"
                  value={propertyData.address}
                  onChangeText={(v) => onFieldChange('address', v)}
                />
              </View>
            </View>

            <View style={s.inputGroup}>
              <Text style={s.label}>Pincode</Text>
              <View style={s.inputWrapper}>
                <TextInput
                  style={s.input}
                  placeholder="e.g., 400001"
                  placeholderTextColor="#9CA3AF"
                  keyboardType="number-pad"
                  maxLength={10}
                  value={propertyData.pincode}
                  onChangeText={(v) => onFieldChange('pincode', v)}
                />
              </View>
            </View>
          </>
        ) : (
          <>
            {/* Emirate Selector */}
            <View style={s.inputGroup} ref={getContainerRef('emirate')} collapsable={false}>
              <Text style={s.label}>Emirate *</Text>
              <View style={[s.chipWrap, isHighlighted('emirate') && s.groupError]}>
                {UAE_EMIRATES.map((em) => {
                  const active = propertyData.emirate === em.value;
                  return (
                    <TouchableOpacity
                      key={em.value}
                      activeOpacity={0.75}
                      style={[s.chip, active && s.chipActive]}
                      onPress={() => onFieldChange('emirate', em.value)}
                    >
                      <Text style={[s.chipText, active && s.chipTextActive]}>
                        {em.label}
                      </Text>
                      {active && <Check size={13} color="#2D6A4F" strokeWidth={2.8} />}
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            {/* Community with quick suggestions + manual input */}
            <View style={s.inputGroup} ref={getContainerRef('community')} collapsable={false}>
              <Text style={s.label}>Community *</Text>
              <View style={[s.inputWrapper, isHighlighted('community') && s.inputError]}>
                <TextInput
                  ref={getInputRef('community')}
                  style={s.input}
                  placeholder={
                    propertyData.emirate === 'abu_dhabi'
                      ? 'e.g., Yas Island, Saadiyat Island'
                      : 'e.g., Dubai Marina, Downtown Dubai'
                  }
                  placeholderTextColor="#9CA3AF"
                  value={propertyData.community}
                  onFocus={() => setCommunityFocused(true)}
                  onBlur={() => setTimeout(() => setCommunityFocused(false), 180)}
                  onChangeText={(v) => onFieldChange('community', v)}
                />
              </View>
              {(communityFocused || !propertyData.community) && communitySuggestions.length > 0 && (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  keyboardShouldPersistTaps="handled"
                  contentContainerStyle={s.suggestionsRow}
                >
                  {communitySuggestions.map((sug) => (
                    <TouchableOpacity
                      key={sug}
                      style={s.suggestionChip}
                      activeOpacity={0.75}
                      onPress={() => onFieldChange('community', sug)}
                    >
                      <Text style={s.suggestionChipText}>{sug}</Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
              )}
            </View>

            {/* Building / Tower (Optional) */}
            <View style={s.inputGroup}>
              <Text style={s.label}>Building / Tower Name (Optional)</Text>
              <View style={s.inputWrapper}>
                <TextInput
                  style={s.input}
                  placeholder="e.g., Marina Gate 1"
                  placeholderTextColor="#9CA3AF"
                  value={propertyData.buildingName}
                  onFocus={() => setBuildingFocused(true)}
                  onBlur={() => setTimeout(() => setBuildingFocused(false), 180)}
                  onChangeText={(v) => onFieldChange('buildingName', v)}
                />
              </View>
              {(buildingFocused || !propertyData.buildingName) && buildingSuggestions.length > 0 && (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  keyboardShouldPersistTaps="handled"
                  contentContainerStyle={s.suggestionsRow}
                >
                  {buildingSuggestions.map((sug) => (
                    <TouchableOpacity
                      key={sug}
                      style={s.suggestionChip}
                      activeOpacity={0.75}
                      onPress={() => onFieldChange('buildingName', sug)}
                    >
                      <Text style={s.suggestionChipText}>{sug}</Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
              )}
            </View>

            {/* Address */}
            <View style={s.inputGroup} ref={getContainerRef('address')} collapsable={false}>
              <Text style={s.label}>Address / Street *</Text>
              <View style={[s.inputWrapper, isHighlighted('address') && s.inputError]}>
                <TextInput
                  ref={getInputRef('address')}
                  style={s.input}
                  placeholder="e.g., Marina Promenade, Plot 12"
                  placeholderTextColor="#9CA3AF"
                  value={propertyData.address}
                  onChangeText={(v) => onFieldChange('address', v)}
                />
              </View>
            </View>

            {/* Makani Number (Optional) */}
            <View style={s.inputGroup} ref={getContainerRef('makaniNumber')} collapsable={false}>
              <Text style={s.label}>Makani Number (Optional)</Text>
              <View style={[s.inputWrapper, isHighlighted('makaniNumber') && s.inputError]}>
                <TextInput
                  ref={getInputRef('makaniNumber')}
                  style={s.input}
                  placeholder="e.g., 30045 94851"
                  placeholderTextColor="#9CA3AF"
                  keyboardType="numbers-and-punctuation"
                  maxLength={20}
                  value={propertyData.makaniNumber}
                  onChangeText={(v) => onFieldChange('makaniNumber', sanitizeMakaniInput(v))}
                />
              </View>
            </View>
          </>
        )}
      </View>

      {/* ── PRICING & RENTAL DETAILS ── */}
      <View style={[s.section, cardStyle]}>
        <View style={s.sectionHeader}>
          <View style={[s.sectionIconBox, { backgroundColor: '#FEF3C7' }]}>
            <DollarSign color="#F59E0B" size={20} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={s.sectionTitle}>Pricing & Charges</Text>
            <Text style={s.sectionSub}>
              {isLegacyInr ? 'Currency: ₹ INR (Legacy)' : 'Currency: AED (numeric value only)'}
            </Text>
          </View>
        </View>

        {/* Price input */}
        <View style={s.inputGroup} ref={getContainerRef('price')} collapsable={false}>
          <Text style={s.label}>
            {isRent
              ? propertyData.rentalPeriod === 'monthly'
                ? 'Rent Price (Monthly) *'
                : propertyData.rentalPeriod === 'yearly'
                  ? 'Rent Price (Yearly) *'
                  : 'Rent Price *'
              : 'Sale Price *'}
          </Text>
          <View style={[s.priceInputWrapper, isHighlighted('price') && s.inputError]}>
            <View style={s.currencyBadge}>
              <Text style={s.currencyBadgeText}>{isLegacyInr ? '₹ INR' : 'AED'}</Text>
            </View>
            <TextInput
              ref={getInputRef('price')}
              style={s.priceInputField}
              placeholder={isRent ? 'e.g., 95000' : 'e.g., 1850000'}
              placeholderTextColor="#9CA3AF"
              keyboardType="numeric"
              value={propertyData.price}
              onChangeText={(v) => onFieldChange('price', sanitizeDecimalInput(v))}
            />
          </View>
        </View>

        {/* Legacy Area (only shown for existing INR non-plot records) */}
        {isLegacyInr && !isPlot && (
          <View style={s.inputGroup} ref={getContainerRef('area')} collapsable={false}>
            <Text style={s.label}>Legacy Area (sq ft)</Text>
            <View style={[s.inputWrapper, isHighlighted('area') && s.inputError]}>
              <TextInput
                ref={getInputRef('area')}
                style={s.input}
                placeholder="e.g., 1800"
                placeholderTextColor="#9CA3AF"
                keyboardType="numeric"
                value={propertyData.area}
                onChangeText={(v) => onFieldChange('area', sanitizeDecimalInput(v))}
              />
            </View>
          </View>
        )}

        {/* Rent-specific fields */}
        {isRent && !isLegacyInr && (
          <View style={s.rentBlock}>
            <View style={s.inputGroup} ref={getContainerRef('rentalPeriod')} collapsable={false}>
              <Text style={s.label}>Rental Period *</Text>
              <View style={[s.chipWrap, isHighlighted('rentalPeriod') && s.groupError]}>
                {RENTAL_PERIOD_OPTIONS.map((opt) => {
                  const active = propertyData.rentalPeriod === opt.value;
                  return (
                    <TouchableOpacity
                      key={opt.value}
                      activeOpacity={0.75}
                      style={[s.chip, active && s.chipActive, { flex: 1, justifyContent: 'center' }]}
                      onPress={() => onFieldChange('rentalPeriod', opt.value)}
                    >
                      <Text style={[s.chipText, active && s.chipTextActive]}>{opt.label}</Text>
                      {active && <Check size={13} color="#2D6A4F" strokeWidth={2.8} />}
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            <View style={s.inputGroup} ref={getContainerRef('numberOfCheques')} collapsable={false}>
              <Text style={s.label}>Number of Cheques (Optional)</Text>
              <View style={[s.chipWrap, isHighlighted('numberOfCheques') && s.groupError]}>
                {CHEQUE_COUNT_OPTIONS.map((cnt) => {
                  const active = Number(propertyData.numberOfCheques) === cnt;
                  return (
                    <TouchableOpacity
                      key={cnt}
                      activeOpacity={0.75}
                      style={[s.chip, active && s.chipActive]}
                      onPress={() => onFieldChange('numberOfCheques', active ? null : cnt)}
                    >
                      <Text style={[s.chipText, active && s.chipTextActive]}>
                        {cnt} {cnt === 1 ? 'Cheque' : 'Cheques'}
                      </Text>
                      {active && <Check size={13} color="#2D6A4F" strokeWidth={2.8} />}
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            <View style={s.rowInputs}>
              <View style={s.halfInput} ref={getContainerRef('securityDepositAed')} collapsable={false}>
                <Text style={s.label}>Security Deposit (AED)</Text>
                <View style={[s.inputWrapper, isHighlighted('securityDepositAed') && s.inputError]}>
                  <TextInput
                    ref={getInputRef('securityDepositAed')}
                    style={s.input}
                    placeholder="e.g., 5000"
                    placeholderTextColor="#9CA3AF"
                    keyboardType="numeric"
                    value={propertyData.securityDepositAed}
                    onChangeText={(v) =>
                      onFieldChange('securityDepositAed', sanitizeDecimalInput(v))
                    }
                  />
                </View>
              </View>
              <View style={s.halfInput} ref={getContainerRef('agencyFeeAed')} collapsable={false}>
                <Text style={s.label}>Agency Fee (AED)</Text>
                <View style={[s.inputWrapper, isHighlighted('agencyFeeAed') && s.inputError]}>
                  <TextInput
                    ref={getInputRef('agencyFeeAed')}
                    style={s.input}
                    placeholder="e.g., 4500"
                    placeholderTextColor="#9CA3AF"
                    keyboardType="numeric"
                    value={propertyData.agencyFeeAed}
                    onChangeText={(v) =>
                      onFieldChange('agencyFeeAed', sanitizeDecimalInput(v))
                    }
                  />
                </View>
              </View>
            </View>
          </View>
        )}

        {/* Optional Annual Service Charge (for non-Plot UAE properties) */}
        {!isPlot && !isLegacyInr && (
          <View style={s.inputGroup} ref={getContainerRef('serviceChargeAedPerSqftYear')} collapsable={false}>
            <Text style={s.label}>Service Charge (AED / sq ft / year) (Optional)</Text>
            <View style={[s.inputWrapper, isHighlighted('serviceChargeAedPerSqftYear') && s.inputError]}>
              <TextInput
                ref={getInputRef('serviceChargeAedPerSqftYear')}
                style={s.input}
                placeholder="e.g., 14.50"
                placeholderTextColor="#9CA3AF"
                keyboardType="numeric"
                value={propertyData.serviceChargeAedPerSqftYear}
                onChangeText={(v) =>
                  onFieldChange('serviceChargeAedPerSqftYear', sanitizeDecimalInput(v))
                }
              />
            </View>
          </View>
        )}
      </View>
    </>
  );
}

const s = StyleSheet.create({
  section: {
    marginBottom: 24,
    paddingBottom: 20,
    borderBottomWidth: 1,
    borderBottomColor: '#F3F4F6',
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 16,
  },
  sectionIconBox: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#111827',
  },
  sectionSub: {
    fontSize: 12,
    color: '#6B7280',
    marginTop: 2,
  },
  legacyBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FEF3C7',
    borderWidth: 1,
    borderColor: '#FDE68A',
    borderRadius: 12,
    padding: 12,
    marginBottom: 14,
  },
  legacyBannerText: {
    flex: 1,
    fontSize: 12.5,
    fontWeight: '600',
    color: '#92400E',
  },
  inputGroup: {
    marginBottom: 14,
  },
  label: {
    fontSize: 13.5,
    fontWeight: '600',
    color: '#374151',
    marginBottom: 8,
  },
  inputWrapper: {
    backgroundColor: '#F9FAFB',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    paddingHorizontal: 14,
    height: 48,
    justifyContent: 'center',
  },
  input: {
    fontSize: 15,
    color: '#111827',
    paddingVertical: 0,
  },
  priceInputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F9FAFB',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    height: 50,
    overflow: 'hidden',
  },
  currencyBadge: {
    backgroundColor: '#E8F5E9',
    height: '100%',
    paddingHorizontal: 14,
    justifyContent: 'center',
    alignItems: 'center',
    borderRightWidth: 1,
    borderRightColor: '#D1FAE5',
  },
  currencyBadgeText: {
    fontSize: 14,
    fontWeight: '800',
    color: '#2D6A4F',
  },
  priceInputField: {
    flex: 1,
    fontSize: 16,
    fontWeight: '600',
    color: '#111827',
    paddingHorizontal: 14,
    paddingVertical: 0,
  },
  rowInputs: {
    flexDirection: 'row',
    gap: 12,
  },
  halfInput: {
    flex: 1,
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 10,
    backgroundColor: '#F9FAFB',
    borderWidth: 1.5,
    borderColor: '#E5E7EB',
  },
  chipActive: {
    backgroundColor: '#ECFDF5',
    borderColor: '#2D6A4F',
  },
  chipText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#4B5563',
  },
  chipTextActive: {
    color: '#2D6A4F',
    fontWeight: '700',
  },
  suggestionsRow: {
    paddingTop: 8,
    gap: 8,
  },
  suggestionChip: {
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 16,
  },
  suggestionChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#1D4ED8',
  },
  rentBlock: {
    backgroundColor: '#F8FAFC',
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 14,
  },
  inputError: {
    borderColor: '#EF4444',
    borderWidth: 2,
    backgroundColor: '#FEF2F2',
  },
  groupError: {
    borderColor: '#EF4444',
    borderWidth: 2,
    borderRadius: 12,
    padding: 6,
    backgroundColor: '#FEF2F2',
  },
});
