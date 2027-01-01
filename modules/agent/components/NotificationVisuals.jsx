import React, { useState, useEffect } from 'react';
import { View, Text, Image, StyleSheet } from 'react-native';
import {
  Bell,
  Building2,
  Briefcase,
  MessageSquare,
  MessageCircle,
  CheckCircle2,
  XCircle,
  Clock,
  Award,
  UserMinus,
  UserPlus,
  FileText,
  Home,
} from 'lucide-react-native';
import {
  getNotificationTypeMeta,
  getWorkflowStatusMeta,
} from '../../../utils/notificationDisplayUtils';

/* ═══════════════════════════════════════════════════════════
   DESIGN TOKENS — EstateHub Forest Green & White
═══════════════════════════════════════════════════════════ */
export const T = {
  g900: '#0D3320',
  g800: '#1B5E3B',
  g700: '#1E7444',
  g600: '#25904F',
  g500: '#2EAD5F',
  g400: '#5BC282',
  g200: '#C6E8D4',
  g100: '#E8F5ED',
  g75: '#F2FAF5',
  g50: '#F4FAF7',

  n900: '#111827',
  n800: '#1F2937',
  n700: '#374151',
  n600: '#4B5563',
  n500: '#6B7280',
  n400: '#9CA3AF',
  n300: '#D1D5DB',
  n200: '#E5E7EB',
  n100: '#F3F4F6',
  n50: '#F9FAFB',
  white: '#FFFFFF',

  amber: '#B45309',
  amberBg: '#FEF3C7',
  amberBdr: '#FCD34D',

  red: '#DC2626',
  redBg: '#FEF2F2',
  redBdr: '#FECACA',

  blue: '#1D4ED8',
  blueBg: '#EFF6FF',
  blueBdr: '#BFDBFE',

  purple: '#6D28D9',
  purpleBg: '#F5F3FF',
  purpleBdr: '#DDD6FE',

  shadow: 'rgba(27,94,59,0.10)',
};

const ICON_BY_KEY = {
  'message-square': MessageSquare,
  'message-circle': MessageCircle,
  building: Building2,
  'check-circle': CheckCircle2,
  briefcase: Briefcase,
  'user-minus': UserMinus,
  'user-plus': UserPlus,
  award: Award,
  'file-text': FileText,
  home: Home,
  bell: Bell,
};

const TONE_PALETTE = {
  blue: { color: T.blue, bg: T.blueBg, border: T.blueBdr },
  green: { color: T.g700, bg: T.g100, border: T.g200 },
  purple: { color: T.purple, bg: T.purpleBg, border: T.purpleBdr },
  amber: { color: T.amber, bg: T.amberBg, border: T.amberBdr },
  red: { color: T.red, bg: T.redBg, border: T.redBdr },
  neutral: { color: T.n600, bg: T.n100, border: T.n200 },
};

const STATUS_ICON_BY_KEY = {
  pending: Clock,
  accepted: CheckCircle2,
  rejected: XCircle,
  deal_closed: Award,
  approved: CheckCircle2,
};

export function resolveTypeVisual(type) {
  const meta = getNotificationTypeMeta(type);
  const palette = TONE_PALETTE[meta.tone] || TONE_PALETTE.neutral;
  const Icon = ICON_BY_KEY[meta.iconKey] || Bell;
  return { ...meta, Icon, ...palette };
}

/**
 * Returns workflow status visual metadata or `null`.
 * Never falls back to 'Pending'.
 */
export function resolveStatusVisual(status) {
  const meta = getWorkflowStatusMeta(status);
  if (!meta) return null;
  const palette = TONE_PALETTE[meta.tone] || TONE_PALETTE.neutral;
  const Icon = STATUS_ICON_BY_KEY[meta.key] || Clock;
  return { ...meta, Icon, ...palette };
}

/* ═══════════════════════════════════════════════════════════
   SAFE DATE / TIME FORMATTERS
═══════════════════════════════════════════════════════════ */
function parseValidDate(iso) {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function fmtRelativeTime(iso) {
  const d = parseValidDate(iso);
  if (!d) return '';
  const diffSec = Math.floor((Date.now() - d.getTime()) / 1000);
  if (diffSec < 60) return 'Just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  if (diffSec < 172800) return 'Yesterday';
  try {
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  } catch {
    return '';
  }
}

export function fmtShortDate(iso) {
  const d = parseValidDate(iso);
  if (!d) return '';
  try {
    return d.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  } catch {
    return '';
  }
}

export function fmtFullDateTime(iso) {
  const d = parseValidDate(iso);
  if (!d) return '';
  try {
    const datePart = d.toLocaleDateString('en-US', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
    const timePart = d.toLocaleTimeString('en-US', {
      hour: 'numeric',
      minute: '2-digit',
    });
    return `${datePart} · ${timePart}`;
  } catch {
    return fmtShortDate(iso);
  }
}

/* ═══════════════════════════════════════════════════════════
   SHARED VISUAL PRIMITIVES
═══════════════════════════════════════════════════════════ */
export function NotificationTypeBadge({ type, compact = false }) {
  const v = resolveTypeVisual(type);
  const Icon = v.Icon;
  return (
    <View
      style={[
        styles.typeWrap,
        compact && styles.typeWrapCompact,
        { backgroundColor: v.bg, borderColor: v.border },
      ]}
    >
      <Icon color={v.color} size={compact ? 10 : 11} strokeWidth={2.4} />
      <Text
        style={[
          styles.typeTxt,
          compact && styles.typeTxtCompact,
          { color: v.color },
        ]}
        numberOfLines={1}
      >
        {v.label}
      </Text>
    </View>
  );
}

export function WorkflowStatusPill({ status, size = 'sm' }) {
  const v = resolveStatusVisual(status);
  if (!v) return null;
  const Icon = v.Icon;
  const isMd = size === 'md';
  return (
    <View
      style={[
        styles.statusWrap,
        isMd && styles.statusWrapMd,
        { backgroundColor: v.bg, borderColor: v.border },
      ]}
    >
      <Icon color={v.color} size={isMd ? 13 : 11} strokeWidth={2.5} />
      <Text
        style={[
          styles.statusTxt,
          isMd && styles.statusTxtMd,
          { color: v.color },
        ]}
      >
        {v.label}
      </Text>
    </View>
  );
}

export function NotificationAvatar({
  uri,
  name,
  size = 48,
  borderColor = T.n200,
}) {
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setFailed(false);
  }, [uri]);

  const isValidUri = typeof uri === 'string' && uri.trim().length > 0 && !failed;
  const initial = (name || '?').trim().charAt(0).toUpperCase() || '?';

  if (isValidUri) {
    return (
      <Image
        source={{ uri }}
        onError={() => setFailed(true)}
        style={{
          width: size,
          height: size,
          borderRadius: size / 2,
          borderWidth: 1.5,
          borderColor,
          backgroundColor: T.n100,
        }}
      />
    );
  }

  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: T.g700,
        borderWidth: 1.5,
        borderColor,
        justifyContent: 'center',
        alignItems: 'center',
      }}
    >
      <Text
        style={{
          color: T.white,
          fontSize: Math.round(size * 0.38),
          fontWeight: '800',
        }}
      >
        {initial}
      </Text>
    </View>
  );
}

export function SectionLabel({ text, mt = 0 }) {
  if (!text) return null;
  return <Text style={[styles.secLabel, mt > 0 && { marginTop: mt }]}>{text}</Text>;
}

const styles = StyleSheet.create({
  typeWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 7,
    borderWidth: 1,
    alignSelf: 'flex-start',
  },
  typeWrapCompact: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  typeTxt: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.1,
  },
  typeTxtCompact: {
    fontSize: 10,
  },
  statusWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 20,
    borderWidth: 1,
  },
  statusWrapMd: {
    paddingHorizontal: 11,
    paddingVertical: 5,
    gap: 5,
  },
  statusTxt: {
    fontSize: 11,
    fontWeight: '700',
  },
  statusTxtMd: {
    fontSize: 12,
  },
  secLabel: {
    fontSize: 10,
    fontWeight: '800',
    color: T.n500,
    letterSpacing: 1.1,
    marginBottom: 8,
    textTransform: 'uppercase',
  },
});
