import React from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet } from 'react-native';
import {
  SlidersHorizontal,
  Building2,
  Home,
  Trees,
  Compass,
  Eye,
  FileCheck,
  Sparkles,
  Check,
} from 'lucide-react-native';
import {
  FACING_OPTIONS,
  COMPLETION_STATUS_OPTIONS,
  OWNERSHIP_TYPE_OPTIONS,
  RESIDENTIAL_FURNISHING_OPTIONS,
  COMMERCIAL_FURNISHING_OPTIONS,
  COMMERCIAL_SUBTYPE_OPTIONS,
  OFFICE_FITOUT_OPTIONS,
  ZONING_OPTIONS,
  getAmenitiesForType,
  sanitizeIntInput,
  sanitizeDecimalInput,
} from '../utils/propertyFormUtils';

const ChipSelector = ({
  label,
  required,
  options,
  value,
  onSelect,
  allowToggleClear = true,
  fieldKey,
  isHighlighted = false,
  registerFieldContainer,
}) => (
  <View
    style={s.inputGroup}
    ref={fieldKey && typeof registerFieldContainer === 'function' ? registerFieldContainer(fieldKey) : undefined}
    collapsable={false}
  >
    <Text style={s.label}>
      {label}
      {required ? ' *' : ''}
    </Text>
    <View style={[s.chipWrap, isHighlighted && s.groupError]}>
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

const QuickCountSelector = ({
  label,
  required,
  presets,
  value,
  onChange,
  placeholder,
  fieldKey,
  isHighlighted = false,
  registerFieldContainer,
  registerFieldInput,
}) => (
  <View
    style={s.inputGroup}
    ref={fieldKey && typeof registerFieldContainer === 'function' ? registerFieldContainer(fieldKey) : undefined}
    collapsable={false}
  >
    <Text style={s.label}>
      {label}
      {required ? ' *' : ''}
    </Text>
    <View style={[s.countRow, isHighlighted && s.groupError]}>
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
      <View style={[s.countInputWrap, isHighlighted && s.inputError]}>
        <TextInput
          ref={fieldKey && typeof registerFieldInput === 'function' ? registerFieldInput(fieldKey) : undefined}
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

export default function PropertySpecificationsSection({
  propertyData,
  onFieldChange,
  onToggleAmenity,
  onToggleView,
  viewOptions = [],
  isLegacyInr = false,
  cardStyle,
  highlightedField = null,
  registerFieldContainer,
  registerFieldInput,
}) {
  const getContainerRef = (key) =>
    typeof registerFieldContainer === 'function' ? registerFieldContainer(key) : undefined;
  const getInputRef = (key) =>
    typeof registerFieldInput === 'function' ? registerFieldInput(key) : undefined;
  const isHighlighted = (key) => highlightedField === key;
  const type = String(propertyData.propertyType || '').toLowerCase();
  const subtype = String(propertyData.commercialSubtype || '').toLowerCase();
  const isApartment = type === 'apartment';
  const isVilla = type === 'villa';
  const isPlot = type === 'plot';
  const isCommercial = type === 'commercial';
  const isSale = propertyData.status === 'sale';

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
  const dynamicAmenities = getAmenitiesForType(type, subtype);

  return (
    <View style={[s.section, cardStyle]}>
      <View style={s.sectionHeader}>
        <View style={s.sectionIconBox}>
          <TypeIcon color="#2D6A4F" size={20} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={s.sectionTitle}>{typeBadgeMeta.label}</Text>
          <Text style={s.sectionSub}>
            {type
              ? 'Showing UAE attributes relevant to your selected property type'
              : 'Select a property type above to unlock type-specific fields'}
          </Text>
        </View>
      </View>

      {/* ── APARTMENT-SPECIFIC FIELDS ── */}
      {isApartment && (
        <View style={s.subBlock}>
          <View style={s.inputGroup}>
            <Text style={s.label}>Unit Configuration *</Text>
            <View style={s.toggleRow}>
              <TouchableOpacity
                activeOpacity={0.75}
                style={[s.toggleBtn, propertyData.isStudio && s.toggleBtnActive]}
                onPress={() => onFieldChange('isStudio', true)}
              >
                <Text style={[s.toggleText, propertyData.isStudio && s.toggleTextActive]}>
                  Studio
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                activeOpacity={0.75}
                style={[s.toggleBtn, !propertyData.isStudio && s.toggleBtnActive]}
                onPress={() => onFieldChange('isStudio', false)}
              >
                <Text style={[s.toggleText, !propertyData.isStudio && s.toggleTextActive]}>
                  Bedrooms (BR)
                </Text>
              </TouchableOpacity>
            </View>
          </View>

          {!propertyData.isStudio && (
            <QuickCountSelector
              label="Bedrooms (BR)"
              required={!isLegacyInr}
              presets={[1, 2, 3, 4, 5]}
              value={propertyData.bedrooms}
              onChange={(v) => onFieldChange('bedrooms', v)}
              placeholder="BR"
              fieldKey="bedrooms"
              isHighlighted={isHighlighted('bedrooms')}
              registerFieldContainer={registerFieldContainer}
              registerFieldInput={registerFieldInput}
            />
          )}

          <QuickCountSelector
            label="Bathrooms"
            required={!isLegacyInr}
            presets={[1, 2, 3, 4]}
            value={propertyData.bathrooms}
            onChange={(v) => onFieldChange('bathrooms', v)}
            placeholder="Count"
            fieldKey="bathrooms"
            isHighlighted={isHighlighted('bathrooms')}
            registerFieldContainer={registerFieldContainer}
            registerFieldInput={registerFieldInput}
          />
          <QuickCountSelector
            label="Balconies"
            presets={[0, 1, 2, 3, 4]}
            value={propertyData.balconies}
            onChange={(v) => onFieldChange('balconies', v)}
            placeholder="Count"
            fieldKey="balconies"
            isHighlighted={isHighlighted('balconies')}
            registerFieldContainer={registerFieldContainer}
            registerFieldInput={registerFieldInput}
          />
          <YesNoToggle
            label="Maid's Room"
            value={propertyData.maidsRoom}
            onChange={(v) => onFieldChange('maidsRoom', v)}
          />
          <ChipSelector
            label="Furnishing Status"
            options={RESIDENTIAL_FURNISHING_OPTIONS}
            value={propertyData.furnishingStatus}
            onSelect={(v) => onFieldChange('furnishingStatus', v)}
          />
          <View style={s.rowInputs}>
            <View style={s.halfInput} ref={getContainerRef('floorNumber')} collapsable={false}>
              <Text style={s.label}>Floor Number (0 = Ground)</Text>
              <View style={[s.inputWrapper, isHighlighted('floorNumber') && s.inputError]}>
                <TextInput
                  ref={getInputRef('floorNumber')}
                  style={s.input}
                  placeholder="e.g., 0 or 12"
                  placeholderTextColor="#9CA3AF"
                  keyboardType="number-pad"
                  value={propertyData.floorNumber}
                  onChangeText={(v) => onFieldChange('floorNumber', sanitizeIntInput(v))}
                />
              </View>
            </View>
            <View style={s.halfInput} ref={getContainerRef('totalFloors')} collapsable={false}>
              <Text style={s.label}>Total Floors</Text>
              <View style={[s.inputWrapper, isHighlighted('totalFloors') && s.inputError]}>
                <TextInput
                  ref={getInputRef('totalFloors')}
                  style={s.input}
                  placeholder="e.g., 35"
                  placeholderTextColor="#9CA3AF"
                  keyboardType="number-pad"
                  value={propertyData.totalFloors}
                  onChangeText={(v) => onFieldChange('totalFloors', sanitizeIntInput(v))}
                />
              </View>
            </View>
          </View>
        </View>
      )}

      {/* ── VILLA-SPECIFIC FIELDS ── */}
      {isVilla && (
        <View style={s.subBlock}>
          <QuickCountSelector
            label="Bedrooms (BR)"
            required={!isLegacyInr}
            presets={[2, 3, 4, 5, 6]}
            value={propertyData.bedrooms}
            onChange={(v) => onFieldChange('bedrooms', v)}
            placeholder="BR"
            fieldKey="bedrooms"
            isHighlighted={isHighlighted('bedrooms')}
            registerFieldContainer={registerFieldContainer}
            registerFieldInput={registerFieldInput}
          />
          <QuickCountSelector
            label="Bathrooms"
            required={!isLegacyInr}
            presets={[2, 3, 4, 5, 6]}
            value={propertyData.bathrooms}
            onChange={(v) => onFieldChange('bathrooms', v)}
            placeholder="Count"
            fieldKey="bathrooms"
            isHighlighted={isHighlighted('bathrooms')}
            registerFieldContainer={registerFieldContainer}
            registerFieldInput={registerFieldInput}
          />
          <QuickCountSelector
            label="Balconies"
            presets={[0, 1, 2, 3, 4]}
            value={propertyData.balconies}
            onChange={(v) => onFieldChange('balconies', v)}
            placeholder="Count"
            fieldKey="balconies"
            isHighlighted={isHighlighted('balconies')}
            registerFieldContainer={registerFieldContainer}
            registerFieldInput={registerFieldInput}
          />
          <YesNoToggle
            label="Maid's Room"
            value={propertyData.maidsRoom}
            onChange={(v) => onFieldChange('maidsRoom', v)}
          />
          <View style={s.rowInputs}>
            <View style={s.halfInput} ref={getContainerRef('plotArea')} collapsable={false}>
              <Text style={s.label}>Plot Area (sq ft)</Text>
              <View style={[s.inputWrapper, isHighlighted('plotArea') && s.inputError]}>
                <TextInput
                  ref={getInputRef('plotArea')}
                  style={s.input}
                  placeholder="e.g., 6500"
                  placeholderTextColor="#9CA3AF"
                  keyboardType="numeric"
                  value={propertyData.plotArea}
                  onChangeText={(v) => onFieldChange('plotArea', sanitizeDecimalInput(v))}
                />
              </View>
            </View>
            <View style={s.halfInput} ref={getContainerRef('totalFloors')} collapsable={false}>
              <Text style={s.label}>Total Floors</Text>
              <View style={[s.inputWrapper, isHighlighted('totalFloors') && s.inputError]}>
                <TextInput
                  ref={getInputRef('totalFloors')}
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
        </View>
      )}

      {/* ── PLOT-SPECIFIC FIELDS ── */}
      {isPlot && (
        <View style={s.subBlock}>
          <View style={s.rowInputs}>
            <View style={s.halfInput} ref={getContainerRef('plotArea')} collapsable={false}>
              <Text style={s.label}>Plot Area (sq ft) *</Text>
              <View style={[s.inputWrapper, isHighlighted('plotArea') && s.inputError]}>
                <TextInput
                  ref={getInputRef('plotArea')}
                  style={s.input}
                  placeholder="e.g., 10000"
                  placeholderTextColor="#9CA3AF"
                  keyboardType="numeric"
                  value={propertyData.plotArea}
                  onChangeText={(v) => onFieldChange('plotArea', sanitizeDecimalInput(v))}
                />
              </View>
            </View>
            <View style={s.halfInput} ref={getContainerRef('gfaSqft')} collapsable={false}>
              <Text style={s.label}>GFA (sq ft)</Text>
              <View style={[s.inputWrapper, isHighlighted('gfaSqft') && s.inputError]}>
                <TextInput
                  ref={getInputRef('gfaSqft')}
                  style={s.input}
                  placeholder="e.g., 22000"
                  placeholderTextColor="#9CA3AF"
                  keyboardType="numeric"
                  value={propertyData.gfaSqft}
                  onChangeText={(v) => onFieldChange('gfaSqft', sanitizeDecimalInput(v))}
                />
              </View>
            </View>
          </View>

          <View style={s.rowInputs}>
            <View style={s.halfInput} ref={getContainerRef('plotLength')} collapsable={false}>
              <Text style={s.label}>Plot Length (ft)</Text>
              <View style={[s.inputWrapper, isHighlighted('plotLength') && s.inputError]}>
                <TextInput
                  ref={getInputRef('plotLength')}
                  style={s.input}
                  placeholder="e.g., 100"
                  placeholderTextColor="#9CA3AF"
                  keyboardType="numeric"
                  value={propertyData.plotLength}
                  onChangeText={(v) => onFieldChange('plotLength', sanitizeDecimalInput(v))}
                />
              </View>
            </View>
            <View style={s.halfInput} ref={getContainerRef('plotWidth')} collapsable={false}>
              <Text style={s.label}>Plot Width (ft)</Text>
              <View style={[s.inputWrapper, isHighlighted('plotWidth') && s.inputError]}>
                <TextInput
                  ref={getInputRef('plotWidth')}
                  style={s.input}
                  placeholder="e.g., 100"
                  placeholderTextColor="#9CA3AF"
                  keyboardType="numeric"
                  value={propertyData.plotWidth}
                  onChangeText={(v) => onFieldChange('plotWidth', sanitizeDecimalInput(v))}
                />
              </View>
            </View>
          </View>

          <View style={s.inputGroup} ref={getContainerRef('roadWidth')} collapsable={false}>
            <Text style={s.label}>Road Width (ft)</Text>
            <View style={[s.inputWrapper, isHighlighted('roadWidth') && s.inputError]}>
              <TextInput
                ref={getInputRef('roadWidth')}
                style={s.input}
                placeholder="e.g., 40"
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
            required={!isLegacyInr}
            options={COMMERCIAL_SUBTYPE_OPTIONS}
            value={propertyData.commercialSubtype}
            onSelect={(v) => onFieldChange('commercialSubtype', v)}
            allowToggleClear={false}
            fieldKey="commercialSubtype"
            isHighlighted={isHighlighted('commercialSubtype')}
            registerFieldContainer={registerFieldContainer}
          />
          <QuickCountSelector
            label="Washrooms"
            presets={[0, 1, 2, 3, 4]}
            value={propertyData.bathrooms}
            onChange={(v) => onFieldChange('bathrooms', v)}
            placeholder="Count"
            fieldKey="bathrooms"
            isHighlighted={isHighlighted('bathrooms')}
            registerFieldContainer={registerFieldContainer}
            registerFieldInput={registerFieldInput}
          />
          <ChipSelector
            label="Furnishing Status"
            options={COMMERCIAL_FURNISHING_OPTIONS}
            value={propertyData.furnishingStatus}
            onSelect={(v) => onFieldChange('furnishingStatus', v)}
          />
          <View style={s.rowInputs}>
            <View style={s.halfInput} ref={getContainerRef('floorNumber')} collapsable={false}>
              <Text style={s.label}>Floor Number (0 = Ground)</Text>
              <View style={[s.inputWrapper, isHighlighted('floorNumber') && s.inputError]}>
                <TextInput
                  ref={getInputRef('floorNumber')}
                  style={s.input}
                  placeholder="e.g., 0 or 5"
                  placeholderTextColor="#9CA3AF"
                  keyboardType="number-pad"
                  value={propertyData.floorNumber}
                  onChangeText={(v) => onFieldChange('floorNumber', sanitizeIntInput(v))}
                />
              </View>
            </View>
            <View style={s.halfInput} ref={getContainerRef('totalFloors')} collapsable={false}>
              <Text style={s.label}>Total Floors</Text>
              <View style={[s.inputWrapper, isHighlighted('totalFloors') && s.inputError]}>
                <TextInput
                  ref={getInputRef('totalFloors')}
                  style={s.input}
                  placeholder="e.g., 20"
                  placeholderTextColor="#9CA3AF"
                  keyboardType="number-pad"
                  value={propertyData.totalFloors}
                  onChangeText={(v) => onFieldChange('totalFloors', sanitizeIntInput(v))}
                />
              </View>
            </View>
          </View>

          {/* Subtype-Specific Commercial Specs */}
          {subtype === 'office' && (
            <View style={s.subtypeCard}>
              <Text style={s.groupHeading}>Office Specifications</Text>
              <ChipSelector
                label="Fit-out Status"
                options={OFFICE_FITOUT_OPTIONS}
                value={propertyData.fitoutStatus}
                onSelect={(v) => onFieldChange('fitoutStatus', v)}
              />
              <View style={s.rowInputs}>
                <View style={s.halfInput} ref={getContainerRef('cabins')} collapsable={false}>
                  <Text style={s.label}>Cabins</Text>
                  <View style={[s.inputWrapper, isHighlighted('cabins') && s.inputError]}>
                    <TextInput
                      ref={getInputRef('cabins')}
                      style={s.input}
                      placeholder="e.g., 4"
                      placeholderTextColor="#9CA3AF"
                      keyboardType="number-pad"
                      value={propertyData.cabins}
                      onChangeText={(v) => onFieldChange('cabins', sanitizeIntInput(v))}
                    />
                  </View>
                </View>
                <View style={s.halfInput} ref={getContainerRef('meetingRooms')} collapsable={false}>
                  <Text style={s.label}>Meeting Rooms</Text>
                  <View style={[s.inputWrapper, isHighlighted('meetingRooms') && s.inputError]}>
                    <TextInput
                      ref={getInputRef('meetingRooms')}
                      style={s.input}
                      placeholder="e.g., 2"
                      placeholderTextColor="#9CA3AF"
                      keyboardType="number-pad"
                      value={propertyData.meetingRooms}
                      onChangeText={(v) => onFieldChange('meetingRooms', sanitizeIntInput(v))}
                    />
                  </View>
                </View>
              </View>
              <View style={s.rowInputs}>
                <View style={s.halfInput}>
                  <YesNoToggle
                    label="Pantry Available"
                    value={propertyData.pantryAvailable}
                    onChange={(v) => onFieldChange('pantryAvailable', v)}
                  />
                </View>
                <View style={s.halfInput}>
                  <YesNoToggle
                    label="Reception Area"
                    value={propertyData.receptionArea}
                    onChange={(v) => onFieldChange('receptionArea', v)}
                  />
                </View>
              </View>
            </View>
          )}

          {subtype === 'shop' && (
            <View style={s.subtypeCard}>
              <Text style={s.groupHeading}>Retail Shop Specifications</Text>
              <View style={s.rowInputs}>
                <View style={s.halfInput} ref={getContainerRef('frontageFt')} collapsable={false}>
                  <Text style={s.label}>Frontage (ft)</Text>
                  <View style={[s.inputWrapper, isHighlighted('frontageFt') && s.inputError]}>
                    <TextInput
                      ref={getInputRef('frontageFt')}
                      style={s.input}
                      placeholder="e.g., 30"
                      placeholderTextColor="#9CA3AF"
                      keyboardType="numeric"
                      value={propertyData.frontageFt}
                      onChangeText={(v) => onFieldChange('frontageFt', sanitizeDecimalInput(v))}
                    />
                  </View>
                </View>
                <View style={s.halfInput} ref={getContainerRef('powerLoadKw')} collapsable={false}>
                  <Text style={s.label}>Power Load (kW)</Text>
                  <View style={[s.inputWrapper, isHighlighted('powerLoadKw') && s.inputError]}>
                    <TextInput
                      ref={getInputRef('powerLoadKw')}
                      style={s.input}
                      placeholder="e.g., 45"
                      placeholderTextColor="#9CA3AF"
                      keyboardType="numeric"
                      value={propertyData.powerLoadKw}
                      onChangeText={(v) => onFieldChange('powerLoadKw', sanitizeDecimalInput(v))}
                    />
                  </View>
                </View>
              </View>
              <View style={s.rowInputs}>
                <View style={s.halfInput}>
                  <YesNoToggle
                    label="Mezzanine"
                    value={propertyData.mezzanineAvailable}
                    onChange={(v) => onFieldChange('mezzanineAvailable', v)}
                  />
                </View>
                <View style={s.halfInput}>
                  <YesNoToggle
                    label="F&B Approved"
                    value={propertyData.foodBeverageApproved}
                    onChange={(v) => onFieldChange('foodBeverageApproved', v)}
                  />
                </View>
              </View>
              <YesNoToggle
                label="Street Facing"
                value={propertyData.streetFacing}
                onChange={(v) => onFieldChange('streetFacing', v)}
              />
            </View>
          )}

          {subtype === 'warehouse' && (
            <View style={s.subtypeCard}>
              <Text style={s.groupHeading}>Warehouse Specifications</Text>
              <View style={s.rowInputs}>
                <View style={s.halfInput} ref={getContainerRef('ceilingHeightFt')} collapsable={false}>
                  <Text style={s.label}>Ceiling Height (ft)</Text>
                  <View style={[s.inputWrapper, isHighlighted('ceilingHeightFt') && s.inputError]}>
                    <TextInput
                      ref={getInputRef('ceilingHeightFt')}
                      style={s.input}
                      placeholder="e.g., 32"
                      placeholderTextColor="#9CA3AF"
                      keyboardType="numeric"
                      value={propertyData.ceilingHeightFt}
                      onChangeText={(v) => onFieldChange('ceilingHeightFt', sanitizeDecimalInput(v))}
                    />
                  </View>
                </View>
                <View style={s.halfInput} ref={getContainerRef('loadingBays')} collapsable={false}>
                  <Text style={s.label}>Loading Bays</Text>
                  <View style={[s.inputWrapper, isHighlighted('loadingBays') && s.inputError]}>
                    <TextInput
                      ref={getInputRef('loadingBays')}
                      style={s.input}
                      placeholder="e.g., 3"
                      placeholderTextColor="#9CA3AF"
                      keyboardType="number-pad"
                      value={propertyData.loadingBays}
                      onChangeText={(v) => onFieldChange('loadingBays', sanitizeIntInput(v))}
                    />
                  </View>
                </View>
              </View>
              <View style={s.inputGroup} ref={getContainerRef('powerLoadKw')} collapsable={false}>
                <Text style={s.label}>Power Load (kW)</Text>
                <View style={[s.inputWrapper, isHighlighted('powerLoadKw') && s.inputError]}>
                  <TextInput
                    ref={getInputRef('powerLoadKw')}
                    style={s.input}
                    placeholder="e.g., 150"
                    placeholderTextColor="#9CA3AF"
                    keyboardType="numeric"
                    value={propertyData.powerLoadKw}
                    onChangeText={(v) => onFieldChange('powerLoadKw', sanitizeDecimalInput(v))}
                  />
                </View>
              </View>
              <View style={s.rowInputs}>
                <View style={s.halfInput}>
                  <YesNoToggle
                    label="Insulated"
                    value={propertyData.insulated}
                    onChange={(v) => onFieldChange('insulated', v)}
                  />
                </View>
                <View style={s.halfInput}>
                  <YesNoToggle
                    label="Office Included"
                    value={propertyData.officeSpaceIncluded}
                    onChange={(v) => onFieldChange('officeSpaceIncluded', v)}
                  />
                </View>
              </View>
              <YesNoToggle
                label="Truck Access"
                value={propertyData.truckAccess}
                onChange={(v) => onFieldChange('truckAccess', v)}
              />
            </View>
          )}

          {subtype === 'showroom' && (
            <View style={s.subtypeCard}>
              <Text style={s.groupHeading}>Showroom Specifications</Text>
              <View style={s.rowInputs}>
                <View style={s.halfInput} ref={getContainerRef('frontageFt')} collapsable={false}>
                  <Text style={s.label}>Frontage (ft)</Text>
                  <View style={[s.inputWrapper, isHighlighted('frontageFt') && s.inputError]}>
                    <TextInput
                      ref={getInputRef('frontageFt')}
                      style={s.input}
                      placeholder="e.g., 60"
                      placeholderTextColor="#9CA3AF"
                      keyboardType="numeric"
                      value={propertyData.frontageFt}
                      onChangeText={(v) => onFieldChange('frontageFt', sanitizeDecimalInput(v))}
                    />
                  </View>
                </View>
                <View style={s.halfInput} ref={getContainerRef('ceilingHeightFt')} collapsable={false}>
                  <Text style={s.label}>Ceiling Height (ft)</Text>
                  <View style={[s.inputWrapper, isHighlighted('ceilingHeightFt') && s.inputError]}>
                    <TextInput
                      ref={getInputRef('ceilingHeightFt')}
                      style={s.input}
                      placeholder="e.g., 18"
                      placeholderTextColor="#9CA3AF"
                      keyboardType="numeric"
                      value={propertyData.ceilingHeightFt}
                      onChangeText={(v) => onFieldChange('ceilingHeightFt', sanitizeDecimalInput(v))}
                    />
                  </View>
                </View>
              </View>
              <View style={s.rowInputs}>
                <View style={s.halfInput}>
                  <YesNoToggle
                    label="Mezzanine"
                    value={propertyData.mezzanineAvailable}
                    onChange={(v) => onFieldChange('mezzanineAvailable', v)}
                  />
                </View>
                <View style={s.halfInput}>
                  <YesNoToggle
                    label="Glass Facade"
                    value={propertyData.glassFacade}
                    onChange={(v) => onFieldChange('glassFacade', v)}
                  />
                </View>
              </View>
              <YesNoToggle
                label="Corner Unit"
                value={propertyData.cornerUnit}
                onChange={(v) => onFieldChange('cornerUnit', v)}
              />
            </View>
          )}
        </View>
      )}

      {/* ── COMMON BUILT-STRUCTURE FIELDS (BUA, Year Built, Parking, Completion) ── */}
      {!isPlot && (
        <View style={s.subBlock}>
          <Text style={s.groupHeading}>Built-up Area, Building & Completion</Text>
          <View style={s.rowInputs}>
            <View style={s.halfInput} ref={getContainerRef('builtUpArea')} collapsable={false}>
              <Text style={s.label}>Built-up Area (BUA, sq ft)</Text>
              <View style={[s.inputWrapper, isHighlighted('builtUpArea') && s.inputError]}>
                <TextInput
                  ref={getInputRef('builtUpArea')}
                  style={s.input}
                  placeholder="e.g., 1450"
                  placeholderTextColor="#9CA3AF"
                  keyboardType="numeric"
                  value={propertyData.builtUpArea}
                  onChangeText={(v) => onFieldChange('builtUpArea', sanitizeDecimalInput(v))}
                />
              </View>
            </View>
            <View style={s.halfInput} ref={getContainerRef('yearBuilt')} collapsable={false}>
              <Text style={s.label}>Year Built</Text>
              <View style={[s.inputWrapper, isHighlighted('yearBuilt') && s.inputError]}>
                <TextInput
                  ref={getInputRef('yearBuilt')}
                  style={s.input}
                  placeholder="e.g., 2023"
                  placeholderTextColor="#9CA3AF"
                  keyboardType="number-pad"
                  maxLength={4}
                  value={propertyData.yearBuilt}
                  onChangeText={(v) => onFieldChange('yearBuilt', sanitizeIntInput(v))}
                />
              </View>
            </View>
          </View>

          <View style={s.inputGroup} ref={getContainerRef('parkingSpaces')} collapsable={false}>
            <Text style={s.label}>Parking Spaces</Text>
            <View style={[s.inputWrapper, isHighlighted('parkingSpaces') && s.inputError]}>
              <TextInput
                ref={getInputRef('parkingSpaces')}
                style={s.input}
                placeholder="e.g., 1"
                placeholderTextColor="#9CA3AF"
                keyboardType="number-pad"
                value={propertyData.parkingSpaces}
                onChangeText={(v) => onFieldChange('parkingSpaces', sanitizeIntInput(v))}
              />
            </View>
          </View>

          <ChipSelector
            label="Completion Status"
            options={COMPLETION_STATUS_OPTIONS}
            value={propertyData.completionStatus}
            onSelect={(v) => onFieldChange('completionStatus', v)}
          />

          {propertyData.completionStatus === 'off_plan' && (
            <View style={s.rowInputs}>
              <View style={s.halfInput}>
                <Text style={s.label}>Handover Date (Optional)</Text>
                <View style={s.inputWrapper}>
                  <TextInput
                    style={s.input}
                    placeholder="e.g., Q4 2027"
                    placeholderTextColor="#9CA3AF"
                    maxLength={20}
                    value={propertyData.handoverDate}
                    onChangeText={(v) => onFieldChange('handoverDate', v)}
                  />
                </View>
              </View>
              <View style={s.halfInput}>
                <Text style={s.label}>Payment Plan (Optional)</Text>
                <View style={s.inputWrapper}>
                  <TextInput
                    style={s.input}
                    placeholder="e.g., 60/40"
                    placeholderTextColor="#9CA3AF"
                    maxLength={100}
                    value={propertyData.paymentPlan}
                    onChangeText={(v) => onFieldChange('paymentPlan', v)}
                  />
                </View>
              </View>
            </View>
          )}
        </View>
      )}

      {/* ── OWNERSHIP & COMPLIANCE ── */}
      {(isSale || !isLegacyInr) && (
        <View style={s.subBlock}>
          <View style={s.blockTitleRow}>
            <FileCheck size={15} color="#2D6A4F" />
            <Text style={s.groupHeadingInline}>Ownership & Regulatory (Optional)</Text>
          </View>

          {isSale && (
            <ChipSelector
              label="Ownership Type"
              options={OWNERSHIP_TYPE_OPTIONS}
              value={propertyData.ownershipType}
              onSelect={(v) => onFieldChange('ownershipType', v)}
            />
          )}

          {!isLegacyInr && (
            <View style={s.rowInputs}>
              <View style={s.halfInput}>
                <Text style={s.label}>RERA Permit No.</Text>
                <View style={s.inputWrapper}>
                  <TextInput
                    style={s.input}
                    placeholder="e.g., 7123456789"
                    placeholderTextColor="#9CA3AF"
                    maxLength={60}
                    value={propertyData.reraPermitNumber}
                    onChangeText={(v) => onFieldChange('reraPermitNumber', v)}
                  />
                </View>
              </View>
              <View style={s.halfInput} ref={getContainerRef('trakheesiQrUrl')} collapsable={false}>
                <Text style={s.label}>Trakheesi QR URL</Text>
                <View style={[s.inputWrapper, isHighlighted('trakheesiQrUrl') && s.inputError]}>
                  <TextInput
                    ref={getInputRef('trakheesiQrUrl')}
                    style={s.input}
                    placeholder="https://..."
                    placeholderTextColor="#9CA3AF"
                    autoCapitalize="none"
                    keyboardType="url"
                    maxLength={500}
                    value={propertyData.trakheesiQrUrl}
                    onChangeText={(v) => onFieldChange('trakheesiQrUrl', v)}
                  />
                </View>
              </View>
            </View>
          )}
        </View>
      )}

      {/* ── FACING DIRECTION (Separate from Property Views) ── */}
      <View style={s.facingBlock}>
        <View style={s.blockTitleRow}>
          <Compass size={15} color="#2D6A4F" />
          <Text style={[s.label, { marginBottom: 0 }]}>Facing Direction (Optional)</Text>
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

      {/* ── SCENIC PROPERTY VIEWS (Multi-select from GET /api/properties/views) ── */}
      {viewOptions.length > 0 && typeof onToggleView === 'function' && (
        <View style={s.facingBlock}>
          <View style={s.blockTitleRow}>
            <Eye size={15} color="#2D6A4F" />
            <Text style={[s.label, { marginBottom: 0 }]}>
              Property Views (Multi-select, Optional)
            </Text>
          </View>
          <View style={[s.chipWrap, { marginTop: 8 }]}>
            {viewOptions.map((viewOpt) => {
              const vid = Number(viewOpt.id);
              const active = (propertyData.viewIds || []).map(Number).includes(vid);
              return (
                <TouchableOpacity
                  key={vid}
                  activeOpacity={0.75}
                  style={[s.chip, active && s.chipActive]}
                  onPress={() => onToggleView(vid)}
                >
                  <Text style={[s.chipText, active && s.chipTextActive]}>
                    {viewOpt.label}
                  </Text>
                  {active && <Check size={13} color="#2D6A4F" strokeWidth={2.8} />}
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      )}

      {/* ── DYNAMIC UAE AMENITIES BY TYPE & SUBTYPE ── */}
      {dynamicAmenities.length > 0 && typeof onToggleAmenity === 'function' && (
        <View style={s.facingBlock}>
          <View style={s.blockTitleRow}>
            <Sparkles size={15} color="#2D6A4F" />
            <Text style={[s.label, { marginBottom: 0 }]}>
              Amenities ({(propertyData.amenities || []).length} selected)
            </Text>
          </View>
          <View style={[s.chipWrap, { marginTop: 8 }]}>
            {dynamicAmenities.map((item) => {
              const active = (propertyData.amenities || []).includes(item.id);
              return (
                <TouchableOpacity
                  key={item.id}
                  activeOpacity={0.75}
                  style={[s.chip, active && s.chipActive]}
                  onPress={() => onToggleAmenity(item.id)}
                >
                  <Text style={[s.chipText, active && s.chipTextActive]}>{item.label}</Text>
                  {active && <Check size={13} color="#2D6A4F" strokeWidth={2.8} />}
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      )}
    </View>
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
    backgroundColor: '#E8F5E9',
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
  subBlock: {
    marginBottom: 10,
  },
  subtypeCard: {
    backgroundColor: '#F8FAFC',
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginTop: 4,
    marginBottom: 8,
  },
  groupHeading: {
    fontSize: 14,
    fontWeight: '700',
    color: '#1F2937',
    marginBottom: 10,
    marginTop: 4,
  },
  blockTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 8,
  },
  groupHeadingInline: {
    fontSize: 14,
    fontWeight: '700',
    color: '#1F2937',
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
  rowInputs: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 4,
  },
  halfInput: {
    flex: 1,
    marginBottom: 10,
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
  toggleRow: {
    flexDirection: 'row',
    gap: 10,
  },
  toggleBtn: {
    flex: 1,
    height: 42,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: '#E5E7EB',
    backgroundColor: '#F9FAFB',
    alignItems: 'center',
    justifyContent: 'center',
  },
  toggleBtnActive: {
    borderColor: '#2D6A4F',
    backgroundColor: '#ECFDF5',
  },
  toggleText: {
    fontSize: 13.5,
    fontWeight: '600',
    color: '#4B5563',
  },
  toggleTextActive: {
    color: '#2D6A4F',
    fontWeight: '700',
  },
  countRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexWrap: 'wrap',
  },
  countPresets: {
    flexDirection: 'row',
    gap: 6,
    flexWrap: 'wrap',
  },
  countPill: {
    minWidth: 40,
    height: 40,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: '#E5E7EB',
    backgroundColor: '#F9FAFB',
    alignItems: 'center',
    justifyContent: 'center',
  },
  countPillActive: {
    borderColor: '#2D6A4F',
    backgroundColor: '#ECFDF5',
  },
  countPillTxt: {
    fontSize: 14,
    fontWeight: '600',
    color: '#4B5563',
  },
  countPillTxtActive: {
    color: '#2D6A4F',
    fontWeight: '800',
  },
  countInputWrap: {
    flex: 1,
    minWidth: 72,
    height: 40,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    backgroundColor: '#F9FAFB',
    paddingHorizontal: 10,
    justifyContent: 'center',
  },
  countInput: {
    fontSize: 14,
    color: '#111827',
    paddingVertical: 0,
  },
  facingBlock: {
    marginTop: 8,
    marginBottom: 8,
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
