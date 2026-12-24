import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Alert,
  findNodeHandle,
  Keyboard,
  Platform,
} from 'react-native';
import { isPropertyFieldInvalid } from './propertyFormUtils';

const SCROLL_TOP_OFFSET = 24;

/**
 * Shared hook for missing/invalid mandatory field highlighting, smooth scrolling
 * after validation Alert dismissal, non-intrusive focus, and automatic clearing
 * as soon as the highlighted field becomes valid.
 */
export function usePropertyFormValidationHighlight({
  propertyData,
  isBuilderInvalid = false,
  isLegacyInr = false,
  isEdit = false,
}) {
  const scrollViewRef = useRef(null);
  const scrollYRef = useRef(0);
  const containerRefs = useRef({});
  const inputRefs = useRef({});
  const scrollTimerRef = useRef(null);
  const [highlightedField, setHighlightedField] = useState(null);

  useEffect(() => {
    return () => {
      if (scrollTimerRef.current) {
        clearTimeout(scrollTimerRef.current);
        scrollTimerRef.current = null;
      }
    };
  }, []);

  const handleScroll = useCallback((event) => {
    const y = event?.nativeEvent?.contentOffset?.y;
    if (typeof y === 'number' && Number.isFinite(y)) {
      scrollYRef.current = y;
    }
  }, []);

  const registerFieldContainer = useCallback((fieldKey) => {
    return (node) => {
      if (node) {
        containerRefs.current[fieldKey] = node;
      } else {
        delete containerRefs.current[fieldKey];
      }
    };
  }, []);

  const registerFieldInput = useCallback((fieldKey) => {
    return (node) => {
      if (node) {
        inputRefs.current[fieldKey] = node;
      } else {
        delete inputRefs.current[fieldKey];
      }
    };
  }, []);

  const focusFieldWithoutKeyboard = useCallback((fieldKey) => {
    const inputNode = inputRefs.current[fieldKey];
    const containerNode = containerRefs.current[fieldKey];

    if (Platform.OS === 'web') {
      if (inputNode && typeof inputNode.focus === 'function') {
        try {
          inputNode.focus({ preventScroll: true });
        } catch {
          inputNode.focus();
        }
      }
      return;
    }

    // On iOS/Android, avoid calling TextInput.focus() because it opens the soft
    // keyboard automatically and can obscure the scrolled-to field. Instead,
    // dismiss any open keyboard and move accessibility focus to the field.
    Keyboard.dismiss();
    const targetNode = inputNode || containerNode;
    if (targetNode) {
      const reactTag = findNodeHandle(targetNode);
      if (reactTag && typeof AccessibilityInfo?.setAccessibilityFocus === 'function') {
        AccessibilityInfo.setAccessibilityFocus(reactTag);
      }
    }
  }, []);

  const scrollToField = useCallback((fieldKey) => {
    if (!fieldKey) return false;
    const scrollView = scrollViewRef.current;
    const targetNode = containerRefs.current[fieldKey] || inputRefs.current[fieldKey];
    if (!scrollView || !targetNode) return false;

    const scrollToY = (rawY) => {
      if (typeof rawY !== 'number' || !Number.isFinite(rawY)) return;
      const targetY = Math.max(0, rawY - SCROLL_TOP_OFFSET);
      if (typeof scrollView.scrollTo === 'function') {
        scrollView.scrollTo({ y: targetY, animated: true });
      }
    };

    // React Native Web: use DOM bounding rects directly (avoids measureLayout warnings).
    if (Platform.OS === 'web') {
      const scrollHost =
        (typeof scrollView.getNativeScrollRef === 'function' && scrollView.getNativeScrollRef()) ||
        (typeof scrollView.getScrollableNode === 'function' && scrollView.getScrollableNode()) ||
        scrollView;

      if (
        typeof targetNode.getBoundingClientRect === 'function' &&
        scrollHost &&
        typeof scrollHost.getBoundingClientRect === 'function'
      ) {
        const targetRect = targetNode.getBoundingClientRect();
        const scrollRect = scrollHost.getBoundingClientRect();
        const currentScrollTop =
          typeof scrollHost.scrollTop === 'number' && Number.isFinite(scrollHost.scrollTop)
            ? scrollHost.scrollTop
            : scrollYRef.current;
        scrollToY(currentScrollTop + (targetRect.top - scrollRect.top));
        return true;
      }

      if (typeof targetNode.scrollIntoView === 'function') {
        targetNode.scrollIntoView({ behavior: 'smooth', block: 'center' });
        return true;
      }
    }

    const nativeScrollRef =
      typeof scrollView.getNativeScrollRef === 'function'
        ? scrollView.getNativeScrollRef()
        : null;

    const fallbackMeasureInWindow = () => {
      const scrollMeasurable =
        nativeScrollRef && typeof nativeScrollRef.measureInWindow === 'function'
          ? nativeScrollRef
          : typeof scrollView.measureInWindow === 'function'
            ? scrollView
            : null;

      if (typeof targetNode.measureInWindow === 'function' && scrollMeasurable) {
        targetNode.measureInWindow((_tx, targetWinY) => {
          scrollMeasurable.measureInWindow((_sx, scrollWinY) => {
            if (typeof targetWinY === 'number' && typeof scrollWinY === 'number') {
              scrollToY(scrollYRef.current + (targetWinY - scrollWinY));
            }
          });
        });
      }
    };

    // React Native (Android/iOS, including Fabric / New Architecture):
    // measureLayout requires a native host component ref (getInnerViewRef),
    // NOT a numeric node handle from getInnerViewNode() / findNodeHandle().
    const innerViewRef =
      typeof scrollView.getInnerViewRef === 'function'
        ? scrollView.getInnerViewRef()
        : null;

    if (
      innerViewRef &&
      typeof innerViewRef === 'object' &&
      typeof targetNode.measureLayout === 'function'
    ) {
      try {
        targetNode.measureLayout(
          innerViewRef,
          (_x, y) => {
            scrollToY(y);
          },
          fallbackMeasureInWindow
        );
      } catch {
        fallbackMeasureInWindow();
      }
    } else {
      fallbackMeasureInWindow();
    }

    return true;
  }, []);

  const scrollToAndHighlightField = useCallback(
    (fieldKey) => {
      if (!fieldKey) return;
      setHighlightedField(fieldKey);

      if (scrollTimerRef.current) {
        clearTimeout(scrollTimerRef.current);
      }

      // Wait briefly for the Alert dialog to dismiss and conditional fields to mount before scrolling.
      scrollTimerRef.current = setTimeout(() => {
        scrollTimerRef.current = null;
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            const didScroll = scrollToField(fieldKey);
            if (!didScroll) {
              requestAnimationFrame(() => {
                scrollToField(fieldKey);
                focusFieldWithoutKeyboard(fieldKey);
              });
              return;
            }
            focusFieldWithoutKeyboard(fieldKey);
          });
        });
      }, 60);
    },
    [scrollToField, focusFieldWithoutKeyboard]
  );

  const showValidationAlert = useCallback(
    ({ title, message, fieldKey }) => {
      Alert.alert(title || 'Validation Error', message || '', [
        {
          text: 'OK',
          onPress: () => {
            if (fieldKey) {
              scrollToAndHighlightField(fieldKey);
            }
          },
        },
      ]);
    },
    [scrollToAndHighlightField]
  );

  // Immediately clear the red highlight as soon as the highlighted field becomes valid
  // (or no longer applies due to conditional section changes).
  useEffect(() => {
    if (!highlightedField) return;

    if (highlightedField === 'builder') {
      if (!isBuilderInvalid) {
        setHighlightedField(null);
      }
      return;
    }

    const stillInvalid = isPropertyFieldInvalid(highlightedField, propertyData, {
      isLegacyInr,
      isEdit,
    });
    if (!stillInvalid) {
      setHighlightedField(null);
    }
  }, [highlightedField, propertyData, isBuilderInvalid, isLegacyInr, isEdit]);

  return {
    scrollViewRef,
    handleScroll,
    highlightedField,
    setHighlightedField,
    registerFieldContainer,
    registerFieldInput,
    scrollToAndHighlightField,
    showValidationAlert,
  };
}
