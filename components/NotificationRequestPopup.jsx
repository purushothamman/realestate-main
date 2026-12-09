import React, { useEffect, useRef } from 'react';
import {
  Animated,
  TouchableOpacity,
  View,
  Text,
  StyleSheet,
  Platform,
} from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { User } from 'lucide-react-native';

const POPUP_DURATION_MS = 2500;

/**
 * Temporary Instagram-style notification popup positioned directly beneath the
 * notification bell icon, using EstateHub's forest-green theme (`#2D6A4F`) and
 * an upward-facing V-shaped pointer on its top edge.
 */
export default function NotificationRequestPopup({
  popup,
  onDismiss,
  onPress,
  backgroundColor = '#2D6A4F',
}) {
  const opacity = useRef(new Animated.Value(0)).current;
  const scale = useRef(new Animated.Value(0.75)).current;
  const translateY = useRef(new Animated.Value(-6)).current;
  const timerRef = useRef(null);

  useEffect(() => {
    if (!popup) return undefined;

    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }

    opacity.setValue(0);
    scale.setValue(0.75);
    translateY.setValue(-6);

    Animated.parallel([
      Animated.timing(opacity, {
        toValue: 1,
        duration: 220,
        useNativeDriver: true,
      }),
      Animated.spring(scale, {
        toValue: 1,
        tension: 120,
        friction: 9,
        useNativeDriver: true,
      }),
      Animated.spring(translateY, {
        toValue: 0,
        tension: 120,
        friction: 10,
        useNativeDriver: true,
      }),
    ]).start();

    timerRef.current = setTimeout(() => {
      Animated.parallel([
        Animated.timing(opacity, {
          toValue: 0,
          duration: 240,
          useNativeDriver: true,
        }),
        Animated.timing(scale, {
          toValue: 0.88,
          duration: 240,
          useNativeDriver: true,
        }),
        Animated.timing(translateY, {
          toValue: -4,
          duration: 240,
          useNativeDriver: true,
        }),
      ]).start(({ finished }) => {
        if (finished && onDismiss) {
          onDismiss();
        }
      });
    }, POPUP_DURATION_MS);

    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [popup?.id, onDismiss, opacity, scale, translateY]);

  if (!popup || !popup.count) return null;

  const displayCount = popup.count > 99 ? '99+' : String(popup.count);

  const handleTap = () => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    onDismiss?.();
    onPress?.();
  };

  return (
    <Animated.View
      pointerEvents="box-none"
      style={[
        styles.wrapper,
        {
          opacity,
          transform: [{ translateY }, { scale }],
        },
      ]}
    >
      <TouchableOpacity
        activeOpacity={0.9}
        onPress={handleTap}
        style={styles.touchable}
        accessibilityLabel={`${displayCount} new notifications`}
      >
        {/* Seamless Upward-Facing V-Shaped Pointer */}
        <View style={styles.pointerWrap}>
          <Svg width={20} height={9} viewBox="0 0 20 9">
            <Path
              d="M0 9 L7.4 1.6 Q10 -0.6 12.6 1.6 L20 9 Z"
              fill={backgroundColor}
            />
          </Svg>
        </View>

        {/* Rounded Pill Body */}
        <View style={[styles.pill, { backgroundColor }]}>
          <User size={16} color="#FFFFFF" fill="#FFFFFF" strokeWidth={1.8} />
          <Text style={styles.countText}>{displayCount}</Text>
        </View>
      </TouchableOpacity>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    position: 'absolute',
    top: 32,
    alignSelf: 'center',
    zIndex: 60,
    alignItems: 'center',
  },
  touchable: {
    alignItems: 'center',
  },
  pointerWrap: {
    marginBottom: -1,
    zIndex: 2,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: 14,
    minWidth: 56,
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.22,
        shadowRadius: 8,
      },
      android: {
        elevation: 6,
      },
    }),
  },
  countText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
});
