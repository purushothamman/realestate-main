import React, { useState, useEffect } from 'react';
import { View, Text, Image, TouchableOpacity, StyleSheet } from 'react-native';
import { MapPin, ChevronRight, Home } from 'lucide-react-native';
import { DEFAULT_PROPERTY_IMAGE } from '../../../utils/api';
import { formatNotificationAmount } from '../../../utils/notificationDisplayUtils';
import {
  T,
  resolveTypeVisual,
  NotificationAvatar,
  NotificationTypeBadge,
  WorkflowStatusPill,
  fmtRelativeTime,
} from './NotificationVisuals';

function PropertyPreviewStrip({ property, displayPrice }) {
  const [imgFailed, setImgFailed] = useState(false);
  useEffect(() => {
    setImgFailed(false);
  }, [property?.image]);

  if (!property) return null;

  const imgUri =
    !imgFailed && property.image ? property.image : DEFAULT_PROPERTY_IMAGE;

  return (
    <View style={styles.propStrip}>
      {imgUri ? (
        <Image
          source={{ uri: imgUri }}
          onError={() => setImgFailed(true)}
          style={styles.propThumb}
          resizeMode="cover"
        />
      ) : (
        <View style={[styles.propThumb, styles.propThumbFallback]}>
          <Home color={T.g700} size={16} strokeWidth={2} />
        </View>
      )}
      <View style={styles.propInfo}>
        <Text style={styles.propTitle} numberOfLines={1}>
          {property.name || property.title || 'Property'}
        </Text>
        {!!property.location && (
          <View style={styles.propLocRow}>
            <MapPin color={T.n400} size={11} strokeWidth={2} />
            <Text style={styles.propLoc} numberOfLines={1}>
              {property.location}
            </Text>
          </View>
        )}
      </View>
      {!!displayPrice && (
        <View style={styles.pricePill}>
          <Text style={styles.priceTxt} numberOfLines={1}>
            {displayPrice}
          </Text>
        </View>
      )}
    </View>
  );
}

export default function AgentNotificationCard({ item, onPress, isTablet = false }) {
  if (!item) return null;

  const meta = resolveTypeVisual(item.type);
  const TIcon = meta.Icon;
  const isUnread = !item.read;
  const senderLabel = item.sender?.name || item.title || meta.label;
  const roleOrCompany = [item.sender?.role, item.sender?.companyName]
    .filter(Boolean)
    .join(' · ');

  const displayPrice =
    item.type === 'user_inquiry'
      ? item.formattedOffer ||
        formatNotificationAmount(
          item.offerAmount ?? item.property?.price,
          item.currencyCode ?? item.property?.currency_code,
          item.rentalPeriod ?? item.property?.rental_period
        )
      : item.property?.formattedPrice ||
        formatNotificationAmount(
          item.property?.price,
          item.property?.currency_code ?? item.currencyCode,
          item.property?.rental_period ?? item.rentalPeriod
        );

  const relativeTime = fmtRelativeTime(item.createdAt);
  const avatarSize = isTablet ? 50 : 46;
  const workflowStatus = item.workflowStatus ?? item.status ?? null;

  return (
    <TouchableOpacity
      style={[
        styles.card,
        isUnread && styles.cardUnread,
        isTablet && styles.cardTablet,
      ]}
      onPress={() => onPress?.(item)}
      activeOpacity={0.82}
    >
      {isUnread && <View style={styles.unreadStripe} />}

      <View style={[styles.row, isTablet && styles.rowTablet]}>
        {/* Avatar + overlaid type icon */}
        <View style={styles.avatarWrap}>
          <NotificationAvatar
            uri={item.sender?.avatar}
            name={senderLabel}
            size={avatarSize}
            borderColor={isUnread ? T.g400 : T.n200}
          />
          <View
            style={[
              styles.typeIconOverlay,
              { backgroundColor: meta.bg, borderColor: meta.border },
            ]}
          >
            <TIcon color={meta.color} size={11} strokeWidth={2.5} />
          </View>
        </View>

        {/* Body */}
        <View style={styles.body}>
          <View style={styles.topRow}>
            <Text
              style={[styles.senderName, isUnread && styles.senderNameUnread]}
              numberOfLines={1}
            >
              {senderLabel}
            </Text>
            <View style={styles.timeRow}>
              {!!relativeTime && (
                <Text style={[styles.time, isUnread && styles.timeUnread]}>
                  {relativeTime}
                </Text>
              )}
              {isUnread && <View style={styles.unreadDot} />}
            </View>
          </View>

          <View style={styles.metaRow}>
            <NotificationTypeBadge type={item.type} compact />
            <WorkflowStatusPill status={workflowStatus} size="sm" />
          </View>

          {!!roleOrCompany && (
            <Text style={styles.roleTxt} numberOfLines={1}>
              {roleOrCompany}
            </Text>
          )}

          {!!(item.summary || item.body) && (
            <Text
              style={[styles.summary, isUnread && styles.summaryUnread]}
              numberOfLines={2}
            >
              {item.summary || item.body}
            </Text>
          )}

          {item.property ? (
            <PropertyPreviewStrip
              property={item.property}
              displayPrice={displayPrice}
            />
          ) : (
            !!displayPrice && (
              <View style={styles.standalonePriceRow}>
                <View style={styles.pricePill}>
                  <Text style={styles.priceTxt}>{displayPrice}</Text>
                </View>
              </View>
            )
          )}
        </View>

        <ChevronRight
          color={isUnread ? T.g700 : T.n300}
          size={17}
          strokeWidth={2.2}
          style={styles.chevron}
        />
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: T.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: T.n200,
    overflow: 'hidden',
    shadowColor: T.shadow,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.7,
    shadowRadius: 5,
    elevation: 1,
  },
  cardUnread: {
    backgroundColor: T.g75,
    borderColor: T.g200,
    elevation: 2,
  },
  cardTablet: {
    borderRadius: 18,
  },
  unreadStripe: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    width: 4,
    backgroundColor: T.g700,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingHorizontal: 14,
    paddingVertical: 13,
    gap: 12,
  },
  rowTablet: {
    paddingHorizontal: 18,
    paddingVertical: 15,
    gap: 14,
  },
  avatarWrap: {
    position: 'relative',
    marginTop: 2,
  },
  typeIconOverlay: {
    position: 'absolute',
    bottom: -3,
    right: -4,
    width: 21,
    height: 21,
    borderRadius: 11,
    borderWidth: 1.5,
    justifyContent: 'center',
    alignItems: 'center',
  },
  body: {
    flex: 1,
    minWidth: 0,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 5,
  },
  senderName: {
    flex: 1,
    fontSize: 14,
    fontWeight: '700',
    color: T.n800,
    letterSpacing: -0.2,
  },
  senderNameUnread: {
    fontWeight: '800',
    color: T.n900,
  },
  timeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 0,
  },
  time: {
    fontSize: 11,
    color: T.n400,
    fontWeight: '500',
  },
  timeUnread: {
    color: T.g700,
    fontWeight: '700',
  },
  unreadDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: T.g600,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 5,
  },
  roleTxt: {
    fontSize: 11,
    color: T.n500,
    fontWeight: '500',
    marginBottom: 3,
  },
  summary: {
    fontSize: 13,
    color: T.n600,
    lineHeight: 18,
  },
  summaryUnread: {
    color: T.n800,
    fontWeight: '600',
  },
  propStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    marginTop: 9,
    padding: 7,
    borderRadius: 10,
    backgroundColor: T.white,
    borderWidth: 1,
    borderColor: T.n200,
  },
  propThumb: {
    width: 40,
    height: 40,
    borderRadius: 8,
    backgroundColor: T.n100,
    flexShrink: 0,
  },
  propThumbFallback: {
    backgroundColor: T.g100,
    justifyContent: 'center',
    alignItems: 'center',
  },
  propInfo: {
    flex: 1,
    minWidth: 0,
  },
  propTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: T.n900,
  },
  propLocRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    marginTop: 2,
  },
  propLoc: {
    fontSize: 11,
    color: T.n500,
    flex: 1,
  },
  pricePill: {
    backgroundColor: T.g100,
    borderRadius: 7,
    paddingHorizontal: 7,
    paddingVertical: 4,
    flexShrink: 0,
    maxWidth: 120,
  },
  priceTxt: {
    fontSize: 10,
    fontWeight: '800',
    color: T.g800,
  },
  standalonePriceRow: {
    flexDirection: 'row',
    marginTop: 8,
  },
  chevron: {
    alignSelf: 'center',
    marginLeft: -2,
  },
});
