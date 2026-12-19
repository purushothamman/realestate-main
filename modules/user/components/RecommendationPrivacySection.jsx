import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  View,
  Text,
  Switch,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  StyleSheet,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Sparkles, History, RotateCcw, CheckCircle2, AlertCircle } from 'lucide-react-native';
import { API_BASE_URL } from '../../../utils/api';

/**
 * Phase 8 — Recommendation Privacy & Personalisation Controls card.
 * Mounted inside ProfileScreen without modifying My Preferences or business data.
 */
export default function RecommendationPrivacySection({ onSettingsChanged }) {
  const [personalizationEnabled, setPersonalizationEnabled] = useState(true);
  const [isLoading, setIsLoading] = useState(true);
  const [busyAction, setBusyAction] = useState(null); // 'toggle' | 'clear_activity' | 'reset_interests' | null
  const [statusMessage, setStatusMessage] = useState(null);
  const [errorMessage, setErrorMessage] = useState(null);
  const busyRef = useRef(false);

  const loadSettings = useCallback(async () => {
    try {
      setIsLoading(true);
      setErrorMessage(null);
      const token = await AsyncStorage.getItem('authToken');
      if (!token) return;

      const res = await fetch(`${API_BASE_URL}/recommendations/privacy`, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const data = await res.json();
      if (data?.success && data.settings) {
        setPersonalizationEnabled(Boolean(data.settings.personalization_enabled));
      }
    } catch (err) {
      console.error('[RecommendationPrivacySection] Load error:', err);
      setErrorMessage('Could not load recommendation privacy settings.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSettings();
  }, [loadSettings]);

  const runAction = async (actionKey, fn) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusyAction(actionKey);
    setStatusMessage(null);
    setErrorMessage(null);
    try {
      await fn();
    } catch (err) {
      console.error(`[RecommendationPrivacySection] ${actionKey} error:`, err);
      setErrorMessage(err?.message || 'Action failed. Please try again.');
    } finally {
      busyRef.current = false;
      setBusyAction(null);
    }
  };

  const handleTogglePersonalization = (nextValue) => {
    runAction('toggle', async () => {
      const token = await AsyncStorage.getItem('authToken');
      if (!token) throw new Error('Please sign in again.');

      const res = await fetch(`${API_BASE_URL}/recommendations/privacy`, {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ personalization_enabled: nextValue }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        throw new Error(data?.message || 'Failed to update setting.');
      }
      setPersonalizationEnabled(Boolean(data.settings?.personalization_enabled));
      setStatusMessage(
        nextValue
          ? 'Personalised recommendations enabled.'
          : 'Personalised recommendations disabled. Showing general UAE listings.'
      );
      onSettingsChanged?.();
    });
  };

  const confirmClearActivity = () => {
    if (busyRef.current) return;
    Alert.alert(
      'Clear Activity History',
      'This will delete your recommendation-tracking activity (property views, submitted searches, and recommendation feedback).\n\nYour Favourites, Inquiries, Chats, Messages, and My Preferences will NOT be deleted.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Clear Activity',
          style: 'destructive',
          onPress: () =>
            runAction('clear_activity', async () => {
              const token = await AsyncStorage.getItem('authToken');
              if (!token) throw new Error('Please sign in again.');

              const res = await fetch(`${API_BASE_URL}/recommendations/privacy/clear-activity`, {
                method: 'POST',
                headers: {
                  Authorization: `Bearer ${token}`,
                  'Content-Type': 'application/json',
                },
              });
              const data = await res.json().catch(() => ({}));
              if (!res.ok || !data?.success) {
                throw new Error(data?.message || 'Failed to clear activity history.');
              }
              setStatusMessage('Activity history cleared. Favourites, inquiries, and preferences were preserved.');
              onSettingsChanged?.();
            }),
        },
      ]
    );
  };

  const confirmResetInterests = () => {
    if (busyRef.current) return;
    Alert.alert(
      'Reset Inferred Interests',
      'This will clear your inferred browsing interests so EstateHub can learn fresh signals from future activity.\n\nYour explicit My Preferences, Favourites, and Inquiries will NOT be changed.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Reset Interests',
          style: 'destructive',
          onPress: () =>
            runAction('reset_interests', async () => {
              const token = await AsyncStorage.getItem('authToken');
              if (!token) throw new Error('Please sign in again.');

              const res = await fetch(`${API_BASE_URL}/recommendations/privacy/reset-interests`, {
                method: 'POST',
                headers: {
                  Authorization: `Bearer ${token}`,
                  'Content-Type': 'application/json',
                },
              });
              const data = await res.json().catch(() => ({}));
              if (!res.ok || !data?.success) {
                throw new Error(data?.message || 'Failed to reset inferred interests.');
              }
              setStatusMessage('Inferred interests reset. My Preferences were preserved.');
              onSettingsChanged?.();
            }),
        },
      ]
    );
  };

  return (
    <View style={styles.card}>
      <View style={styles.cardHeader}>
        <Text style={styles.cardTitle}>Recommendation Privacy</Text>
        <View style={styles.cardDivider} />
      </View>

      {isLoading ? (
        <View style={styles.loadingRow}>
          <ActivityIndicator size="small" color="#2D6A4F" />
          <Text style={styles.loadingText}>Loading privacy controls...</Text>
        </View>
      ) : (
        <View style={styles.content}>
          {/* Personalised Recommendations Toggle */}
          <View style={styles.row}>
            <View style={styles.iconBox}>
              <Sparkles size={16} color="#2D6A4F" strokeWidth={2.2} />
            </View>
            <View style={styles.textBlock}>
              <Text style={styles.label}>Personalised Recommendations</Text>
              <Text style={styles.description}>
                When off, your homepage shows general UAE listings without deleting your saved preferences.
              </Text>
            </View>
            <Switch
              value={personalizationEnabled}
              onValueChange={handleTogglePersonalization}
              disabled={busyAction !== null}
              trackColor={{ false: '#D1D5DB', true: '#74C69D' }}
              thumbColor={personalizationEnabled ? '#2D6A4F' : '#F3F4F6'}
            />
          </View>

          <View style={styles.divider} />

          {/* Clear Activity History */}
          <TouchableOpacity
            style={[styles.actionRow, busyAction !== null && styles.disabledRow]}
            onPress={confirmClearActivity}
            disabled={busyAction !== null}
            activeOpacity={0.75}
          >
            <View style={[styles.iconBox, styles.amberIconBox]}>
              <History size={16} color="#B45309" strokeWidth={2.2} />
            </View>
            <View style={styles.textBlock}>
              <Text style={styles.label}>Clear Activity History</Text>
              <Text style={styles.description}>
                Clears viewed properties, searches, and feedback. Keeps favourites, inquiries, and preferences.
              </Text>
            </View>
            {busyAction === 'clear_activity' ? (
              <ActivityIndicator size="small" color="#B45309" />
            ) : (
              <Text style={styles.actionLinkAmber}>Clear</Text>
            )}
          </TouchableOpacity>

          <View style={styles.divider} />

          {/* Reset Inferred Interests */}
          <TouchableOpacity
            style={[styles.actionRow, busyAction !== null && styles.disabledRow]}
            onPress={confirmResetInterests}
            disabled={busyAction !== null}
            activeOpacity={0.75}
          >
            <View style={[styles.iconBox, styles.redIconBox]}>
              <RotateCcw size={16} color="#DC2626" strokeWidth={2.2} />
            </View>
            <View style={styles.textBlock}>
              <Text style={styles.label}>Reset Inferred Interests</Text>
              <Text style={styles.description}>
                Resets learned browsing interests without changing My Preferences or business records.
              </Text>
            </View>
            {busyAction === 'reset_interests' ? (
              <ActivityIndicator size="small" color="#DC2626" />
            ) : (
              <Text style={styles.actionLinkRed}>Reset</Text>
            )}
          </TouchableOpacity>

          {!!statusMessage && (
            <View style={styles.successBanner}>
              <CheckCircle2 size={14} color="#166534" />
              <Text style={styles.successText}>{statusMessage}</Text>
            </View>
          )}

          {!!errorMessage && (
            <View style={styles.errorBanner}>
              <AlertCircle size={14} color="#991B1B" />
              <Text style={styles.errorText}>{errorMessage}</Text>
            </View>
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    marginHorizontal: 16,
    marginBottom: 16,
    padding: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
    borderWidth: 1,
    borderColor: '#F3F4F6',
  },
  cardHeader: {
    marginBottom: 12,
  },
  cardTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#111827',
    marginBottom: 8,
  },
  cardDivider: {
    height: 1,
    backgroundColor: '#F3F4F6',
  },
  loadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
    gap: 8,
  },
  loadingText: {
    fontSize: 13,
    color: '#6B7280',
  },
  content: {
    gap: 2,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    gap: 12,
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    gap: 12,
  },
  disabledRow: {
    opacity: 0.6,
  },
  iconBox: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: '#ECFDF5',
    alignItems: 'center',
    justifyContent: 'center',
  },
  amberIconBox: {
    backgroundColor: '#FEF3C7',
  },
  redIconBox: {
    backgroundColor: '#FEE2E2',
  },
  textBlock: {
    flex: 1,
  },
  label: {
    fontSize: 13.5,
    fontWeight: '600',
    color: '#111827',
  },
  description: {
    marginTop: 2,
    fontSize: 11.5,
    color: '#6B7280',
    lineHeight: 16,
  },
  divider: {
    height: 1,
    backgroundColor: '#F3F4F6',
    marginVertical: 2,
  },
  actionLinkAmber: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#B45309',
  },
  actionLinkRed: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#DC2626',
  },
  successBanner: {
    marginTop: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#DCFCE7',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  successText: {
    flex: 1,
    fontSize: 12,
    color: '#166534',
    fontWeight: '500',
  },
  errorBanner: {
    marginTop: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FEF2F2',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  errorText: {
    flex: 1,
    fontSize: 12,
    color: '#991B1B',
    fontWeight: '500',
  },
});
