import React from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet } from 'react-native';
import {
  SlidersHorizontal,
  Building2,
  Home,
  Trees,
  Compass,
  Check,
} from 'lucide-react-native';
import {
  FACING_OPTIONS,
  POSSESSION_OPTIONS,
  RESIDENTIAL_FURNISHING_OPTIONS,
  COMMERCIAL_FURNISHING_OPTIONS,
  COMMERCIAL_SUBTYPE_OPTIONS,
  ZONING_OPTIONS,
  sanitizeIntInput,
  sanitizeDecimalInput,
} from '../utils/propertyFormUtils';

const ChipSelector = ({ label, required, options, value, onSelect, allowToggleClear = true }) => (
  <View style={s.inputGroup}>
    <Text style={s.label}>
      {label}
      {required ? ' *' : ''}
    </Text>
    <View style={s.chipWrap}>
      {options.map((opt) => {
        const optVal = typeof opt === 'string' ? opt : opt.value;
        const optLbl = typeof opt === 'string' ? opt : opt.label;
        const active = value === optVal;
        return (
          <TouchableOpacity
            key={optVal}
            activeOpacity={0.75}
            style={[s.chip, active && s.chipActive]}
            onPress={() => onSelect(active && allowToggleClear && !required ? '' : optVal)}
          >
            <Text style={[s.chipText, active && s.chipTextActive]}>{optLbl}</Text>
            {active && <Check size={13} color="#2D6A4F" strokeWidth={2.8} />}
          </TouchableOpacity>
        );
      })}
    </View>
  </View>
);

const YesNoToggle = ({ label, value, onChange }) => (
  <View style={s.inputGroup}>
    <Text style={s.label}>{label}</Text>
    <View style={s.toggleRow}>
      {[
        { label: 'Yes', val: true },
        { label: 'No', val: false },
      ].map((opt) => {
        const active = value === opt.val;
        return (
          <TouchableOpacity
            key={opt.label}
            activeOpacity={0.75}
            style={[s.toggleBtn, active && s.toggleBtnActive]}
            onPress={() => onChange(active ? null : opt.val)}
          >
            <Text style={[s.toggleText, active && s.toggleTextActive]}>{opt.label}</Text>
          </TouchableOpacity>
        );
      })}
    </View>
  </View>
);

const QuickCountSelector = ({ label, required, presets, value, onChange, placeholder }) => (
  <View style={s.inputGroup}>
    <Text style={s.label}>
      {label}
      {required ? ' *' : ''}
    </Text>
    <View style={s.countRow}>
      <View style={s.countPresets}>
        {presets.map((num) => {
          const strVal = String(num);
          const active = String(value) === strVal;
          return (
            <TouchableOpacity
              key={strVal}
              activeOpacity={0.75}
              style={[s.countPill, active && s.countPillActive]}
              onPress={() => onChange(active && !required ? '' : strVal)}
            >
              <Text style={[s.countPillTxt, active && s.countPillTxtActive]}>{strVal}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
      <View style={s.countInputWrap}>
        <TextInput
          style={s.countInput}
          placeholder={placeholder || 'Other'}
          placeholderTextColor="#9CA3AF"
          keyboardType="number-pad"
          value={value}
          onChangeText={(txt) => onChange(sanitizeIntInput(txt))}
        />
      </View>
    </View>
  </View>
);

export default function PropertySpecificationsSection({ propertyData, onFieldChange }) {
  const type = String(propertyData.propertyType || '').toLowerCase();
  const isApartment = type === 'apartment';
  const isVilla = type === 'villa';
  const isPlot = type === 'plot';
  const isCommercial = type === 'commercial';

  const typeBadgeMeta = isApartment
    ? { label: 'Apartment Specifications', Icon: Building2 }
    : isVilla
      ? { label: 'Villa Specifications', Icon: Home }
      : isPlot
        ? { label: 'Plot Specifications', Icon: Trees }
        : isCommercial
          ? { label: 'Commercial Specifications', Icon: Building2 }
          : { label: 'Property Specifications', Icon: SlidersHorizontal };

  const TypeIcon = typeBadgeMeta.Icon;

  return (
    <View style={s.section}>
      <View style={s.sectionHeader}>
        <View style={s.sectionIconBox}>
          <TypeIcon color="#2D6A4F" size={20} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={s.sectionTitle}>{typeBadgeMeta.label}</Text>
          <Text style={s.sectionSub}>
            {type
              ? 'Showing attributes relevant to your selected property type'
              : 'Select a property type above to unlock type-specific fields'}
          </Text>
        </View>
      </View>

      {/* ── APARTMENT-SPECIFIC FIELDS ── */}
      {isApartment && (
        <View style={s.subBlock}>
          <QuickCountSelector
            label="BHK / Bedrooms"
            required
            presets={[1, 2, 3, 4, 5]}
            value={propertyData.bedrooms}
            onChange={(v) => onFieldChange('bedrooms', v)}
            placeholder="BHK"
          />
          <QuickCountSelector
            label="Bathrooms"
            required
            presets={[1, 2, 3, 4]}
            value={propertyData.bathrooms}
            onChange={(v) => onFieldChange('bathrooms', v)}
            placeholder="Count"
          />
          <QuickCountSelector
            label="Balconies"
            presets={[0, 1, 2, 3, 4]}
            value={propertyData.balconies}
            onChange={(v) => onFieldChange('balconies', v)}
            placeholder="Count"
          />
          <ChipSelector
            label="Furnishing Status"
            options={RESIDENTIAL_FURNISHING_OPTIONS}
            value={propertyData.furnishingStatus}
            onSelect={(v) => onFieldChange('furnishingStatus', v)}
          />
          <View style={s.rowInputs}>
            <View style={s.halfInput}>
              <Text style={s.label}>Floor Number (0 = Ground)</Text>
              <View style={s.inputWrapper}>
                <TextInput
                  style={s.input}
                  placeholder="e.g., 0 or 5"
                  placeholderTextColor="#9CA3AF"
                  keyboardType="number-pad"
                  value={propertyData.floorNumber}
                  onChangeText={(v) => onFieldChange('floorNumber', sanitizeIntInput(v))}
                />
              </View>
            </View>
            <View style={s.halfInput}>
              <Text style={s.label}>Total Floors</Text>
              <View style={s.inputWrapper}>
                <TextInput
                  style={s.input}
                  placeholder="e.g., 14"
                  placeholderTextColor="#9CA3AF"
                  keyboardType="number-pad"
                  value={propertyData.totalFloors}
                  onChangeText={(v) => onFieldChange('totalFloors', sanitizeIntInput(v))}
                />
              </View>
            </View>
          </View>
          <YesNoToggle
            label="Lift Available"
            value={propertyData.liftAvailable}
            onChange={(v) => onFieldChange('liftAvailable', v)}
          />
        </View>
      )}

      {/* ── VILLA-SPECIFIC FIELDS ── */}
      {isVilla && (
        <View style={s.subBlock}>
          <QuickCountSelector
            label="BHK / Bedrooms"
            required
            presets={[2, 3, 4, 5, 6]}
            value={propertyData.bedrooms}
            onChange={(v) => onFieldChange('bedrooms', v)}
            placeholder="BHK"
          />
          <QuickCountSelector
            label="Bathrooms"
            required
            presets={[2, 3, 4, 5]}
            value={propertyData.bathrooms}
            onChange={(v) => onFieldChange('bathrooms', v)}
            placeholder="Count"
          />
          <QuickCountSelector
            label="Balconies"
            presets={[0, 1, 2, 3, 4]}
            value={propertyData.balconies}
            onChange={(v) => onFieldChange('balconies', v)}
            placeholder="Count"
          />
          <View style={s.rowInputs}>
            <View style={s.halfInput}>
              <Text style={s.label}>Plot Area (sq ft)</Text>
              <View style={s.inputWrapper}>
                <TextInput
                  style={s.input}
                  placeholder="e.g., 3500"
                  placeholderTextColor="#9CA3AF"
                  keyboardType="numeric"
                  value={propertyData.plotArea}
                  onChangeText={(v) => onFieldChange('plotArea', sanitizeDecimalInput(v))}
                />
              </View>
            </View>
            <View style={s.halfInput}>
              <Text style={s.label}>Total Floors</Text>
              <View style={s.inputWrapper}>
                <TextInput
                  style={s.input}
                  placeholder="e.g., 2"
                  placeholderTextColor="#9CA3AF"
                  keyboardType="number-pad"
                  value={propertyData.totalFloors}
                  onChangeText={(v) => onFieldChange('totalFloors', sanitizeIntInput(v))}
                />
              </View>
            </View>
          </View>
          <ChipSelector
            label="Furnishing Status"
            options={RESIDENTIAL_FURNISHING_OPTIONS}
            value={propertyData.furnishingStatus}
            onSelect={(v) => onFieldChange('furnishingStatus', v)}
          />
          <YesNoToggle
            label="Private Garden Available"
            value={propertyData.privateGarden}
            onChange={(v) => onFieldChange('privateGarden', v)}
          />
        </View>
      )}

      {/* ── PLOT-SPECIFIC FIELDS ── */}
      {isPlot && (
        <View style={s.subBlock}>
          <View style={s.inputGroup}>
            <Text style={s.label}>Plot Area (sq ft) *</Text>
            <View style={s.inputWrapper}>
              <TextInput
                style={s.input}
                placeholder="e.g., 2400"
                placeholderTextColor="#9CA3AF"
                keyboardType="numeric"
                value={propertyData.plotArea}
                onChangeText={(v) => onFieldChange('plotArea', sanitizeDecimalInput(v))}
              />
            </View>
          </View>

          <View style={s.rowInputs}>
            <View style={s.halfInput}>
              <Text style={s.label}>Plot Length (ft)</Text>
              <View style={s.inputWrapper}>
                <TextInput
                  style={s.input}
                  placeholder="e.g., 60"
                  placeholderTextColor="#9CA3AF"
                  keyboardType="numeric"
                  value={propertyData.plotLength}
                  onChangeText={(v) => onFieldChange('plotLength', sanitizeDecimalInput(v))}
                />
              </View>
            </View>
            <View style={s.halfInput}>
              <Text style={s.label}>Plot Width (ft)</Text>
              <View style={s.inputWrapper}>
                <TextInput
                  style={s.input}
                  placeholder="e.g., 40"
                  placeholderTextColor="#9CA3AF"
                  keyboardType="numeric"
                  value={propertyData.plotWidth}
                  onChangeText={(v) => onFieldChange('plotWidth', sanitizeDecimalInput(v))}
                />
              </View>
            </View>
          </View>

          <View style={s.inputGroup}>
            <Text style={s.label}>Road Width (ft)</Text>
            <View style={s.inputWrapper}>
              <TextInput
                style={s.input}
                placeholder="e.g., 30"
                placeholderTextColor="#9CA3AF"
                keyboardType="numeric"
                value={propertyData.roadWidth}
                onChangeText={(v) => onFieldChange('roadWidth', sanitizeDecimalInput(v))}
              />
            </View>
          </View>

          <ChipSelector
            label="Zoning Type"
            options={ZONING_OPTIONS}
            value={propertyData.zoningType}
            onSelect={(v) => onFieldChange('zoningType', v)}
          />

          <View style={s.rowInputs}>
            <View style={s.halfInput}>
              <YesNoToggle
                label="Boundary Wall"
                value={propertyData.boundaryWall}
                onChange={(v) => onFieldChange('boundaryWall', v)}
              />
            </View>
            <View style={s.halfInput}>
              <YesNoToggle
                label="Corner Plot"
                value={propertyData.cornerPlot}
                onChange={(v) => onFieldChange('cornerPlot', v)}
              />
            </View>
          </View>
        </View>
      )}

      {/* ── COMMERCIAL-SPECIFIC FIELDS ── */}
      {isCommercial && (
        <View style={s.subBlock}>
          <ChipSelector
            label="Commercial Subtype"
            required
            options={COMMERCIAL_SUBTYPE_OPTIONS}
            value={propertyData.commercialSubtype}
            onSelect={(v) => onFieldChange('commercialSubtype', v)}
            allowToggleClear={false}
          />
          <QuickCountSelector
            label="Washrooms"
            presets={[0, 1, 2, 3, 4]}
            value={propertyData.bathrooms}
            onChange={(v) => onFieldChange('bathrooms', v)}
            placeholder="Count"
          />
          <ChipSelector
            label="Furnishing Status"
            options={COMMERCIAL_FURNISHING_OPTIONS}
            value={propertyData.furnishingStatus}
            onSelect={(v) => onFieldChange('furnishingStatus', v)}
          />
          <View style={s.rowInputs}>
            <View style={s.halfInput}>
              <Text style={s.label}>Floor Number (0 = Ground)</Text>
              <View style={s.inputWrapper}>
                <TextInput
                  style={s.input}
                  placeholder="e.g., 0 or 3"
                  placeholderTextColor="#9CA3AF"
                  keyboardType="number-pad"
                  value={propertyData.floorNumber}
                  onChangeText={(v) => onFieldChange('floorNumber', sanitizeIntInput(v))}
                />
              </View>
            </View>
            <View style={s.halfInput}>
              <Text style={s.label}>Total Floors</Text>
              <View style={s.inputWrapper}>
                <TextInput
                  style={s.input}
                  placeholder="e.g., 10"
                  placeholderTextColor="#9CA3AF"
                  keyboardType="number-pad"
                  value={propertyData.totalFloors}
                  onChangeText={(v) => onFieldChange('totalFloors', sanitizeIntInput(v))}
                />
              </View>
            </View>
          </View>
          <YesNoToggle
            label="Pantry Available"
            value={propertyData.pantryAvailable}
            onChange={(v) => onFieldChange('pantryAvailable', v)}
          />
        </View>
      )}

      {/* ── COMMON BUILT-STRUCTURE FIELDS (Apartment / Villa / Commercial / Unselected) ── */}
      {!isPlot && (
        <View style={s.subBlock}>
          <Text style={s.groupHeading}>Area, Building & Parking Details</Text>
          <View style={s.rowInputs}>
            <View style={s.halfInput}>
              <Text style={s.label}>Carpet Area (sq ft)</Text>
              <View style={s.inputWrapper}>
                <TextInput
                  style={s.input}
                  placeholder="e.g., 1150"
                  placeholderTextColor="#9CA3AF"
                  keyboardType="numeric"
                  value={propertyData.carpetArea}
                  onChangeText={(v) => onFieldChange('carpetArea', sanitizeDecimalInput(v))}
                />
              </View>
            </View>
            <View style={s.halfInput}>
              <Text style={s.label}>Built-up Area (sq ft)</Text>
              <View style={s.inputWrapper}>
                <TextInput
                  style={s.input}
                  placeholder="e.g., 1400"
                  placeholderTextColor="#9CA3AF"
                  keyboardType="numeric"
                  value={propertyData.builtUpArea}
                  onChangeText={(v) => onFieldChange('builtUpArea', sanitizeDecimalInput(v))}
                />
              </View>
            </View>
          </View>

          <View style={s.rowInputs}>
            <View style={s.halfInput}>
              <Text style={s.label}>Year Built</Text>
              <View style={s.inputWrapper}>
                <TextInput
                  style={s.input}
                  placeholder="e.g., 2022"
                  placeholderTextColor="#9CA3AF"
                  keyboardType="number-pad"
                  maxLength={4}
                  value={propertyData.yearBuilt}
                  onChangeText={(v) => onFieldChange('yearBuilt', sanitizeIntInput(v))}
                />
              </View>
            </View>
            <View style={s.halfInput}>
              <Text style={s.label}>Parking Spaces</Text>
              <View style={s.inputWrapper}>
                <TextInput
                  style={s.input}
                  placeholder="e.g., 1"
                  placeholderTextColor="#9CA3AF"
                  keyboardType="number-pad"
                  value={propertyData.parkingSpaces}
                  onChangeText={(v) => onFieldChange('parkingSpaces', sanitizeIntInput(v))}
                />
              </View>
            </View>
          </View>

          <ChipSelector
            label="Possession Status"
            options={POSSESSION_OPTIONS}
            value={propertyData.possessionStatus}
            onSelect={(v) => onFieldChange('possessionStatus', v)}
          />
        </View>
      )}

      {/* ── FACING DIRECTION (Common to all 4 property types) ── */}
      <View style={s.facingBlock}>
        <View style={s.facingHeader}>
          <Compass size={15} color="#2D6A4F" />
          <Text style={[s.label, { marginBottom: 0 }]}>Facing Direction</Text>
        </View>
        <View style={[s.chipWrap, { marginTop: 8 }]}>
          {FACING_OPTIONS.map((dir) => {
            const active = propertyData.facing === dir;
            return (
              <TouchableOpacity
                key={dir}
                activeOpacity={0.75}
                style={[s.chip, active && s.chipActive]}
                onPress={() => onFieldChange('facing', active ? '' : dir)}
              >
                <Text style={[s.chipText, active && s.chipTextActive]}>{dir}</Text>
                {active && <Check size={13} color="#2D6A4F" strokeWidth={2.8} />}
              </TouchableOpacity>
            );
          })}
        </View>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  section: {
    padding: 20,
    borderTopWidth: 1,
    borderTopColor: '#F3F4F6',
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
    backgroundColor: '#E8F5ED',
    justifyContent: 'center',
    alignItems: 'center',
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
  subBlock: {
    marginBottom: 4,
  },
  groupHeading: {
    fontSize: 13,
    fontWeight: '700',
    color: '#2D6A4F',
    marginTop: 4,
    marginBottom: 12,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  inputGroup: {
    marginBottom: 14,
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
    color: '#374151',
    marginBottom: 8,
  },
  rowInputs: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 14,
  },
  halfInput: {
    flex: 1,
  },
  inputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F9FAFB',
    borderWidth: 1.5,
    borderColor: '#E5E7EB',
    borderRadius: 12,
    paddingHorizontal: 14,
    height: 48,
  },
  input: {
    flex: 1,
    fontSize: 14,
    color: '#111827',
    fontWeight: '500',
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
    paddingHorizontal: 13,
    paddingVertical: 9,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: '#E5E7EB',
    backgroundColor: '#F9FAFB',
  },
  chipActive: {
    borderColor: '#2D6A4F',
    backgroundColor: '#E8F5ED',
  },
  chipText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#4B5563',
  },
  chipTextActive: {
    color: '#1B5E3B',
    fontWeight: '700',
  },
  toggleRow: {
    flexDirection: 'row',
    gap: 10,
  },
  toggleBtn: {
    flex: 1,
    height: 44,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: '#E5E7EB',
    backgroundColor: '#F9FAFB',
    justifyContent: 'center',
    alignItems: 'center',
  },
  toggleBtnActive: {
    borderColor: '#2D6A4F',
    backgroundColor: '#E8F5ED',
  },
  toggleText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#4B5563',
  },
  toggleTextActive: {
    color: '#1B5E3B',
    fontWeight: '700',
  },
  countRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  countPresets: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
    flex: 1,
  },
  countPill: {
    minWidth: 40,
    height: 42,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: '#E5E7EB',
    backgroundColor: '#F9FAFB',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 10,
  },
  countPillActive: {
    borderColor: '#2D6A4F',
    backgroundColor: '#E8F5ED',
  },
  countPillTxt: {
    fontSize: 14,
    fontWeight: '600',
    color: '#4B5563',
  },
  countPillTxtActive: {
    color: '#1B5E3B',
    fontWeight: '800',
  },
  countInputWrap: {
    width: 72,
    height: 42,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: '#E5E7EB',
    backgroundColor: '#F9FAFB',
    paddingHorizontal: 10,
    justifyContent: 'center',
  },
  countInput: {
    fontSize: 14,
    color: '#111827',
    fontWeight: '600',
    textAlign: 'center',
  },
  facingBlock: {
    marginTop: 4,
  },
  facingHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
});
