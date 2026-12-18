/**
 * Shared currency formatting utility for EstateHub (UAE AED & Legacy INR).
 *
 * Rules:
 * - Deterministic digit grouping (does not depend on device Intl/ICU availability).
 * - Never converts currencies or modifies the stored numeric price.
 * - Handles null, undefined, invalid, negative, and zero values safely.
 */

const LISTING_TYPE_VALUES = new Set(['sale', 'rent', 'for sale', 'for rent']);

/**
 * Parses a numeric or strictly numeric-string price without allowing
 * currency symbols, commas, or polluted text to slip through.
 */
export function parseSafePrice(price, { allowZero = false } = {}) {
  if (price === null || price === undefined || price === '') return null;
  if (typeof price === 'boolean' || typeof price === 'object') return null;

  let num;
  if (typeof price === 'number') {
    num = price;
  } else if (typeof price === 'string') {
    const trimmed = price.trim();
    if (!trimmed || !/^\d+(\.\d+)?$/.test(trimmed)) {
      return null;
    }
    num = Number(trimmed);
  } else {
    return null;
  }

  if (!Number.isFinite(num) || num < 0) return null;
  if (num === 0 && !allowZero) return null;
  return num;
}

function splitAndTrimDecimal(num) {
  const fixed = Number(num).toFixed(2);
  const [intPart, rawDecPart] = fixed.split('.');
  const decPart = rawDecPart ? rawDecPart.replace(/0+$/, '') : '';
  return { intPart, decPart };
}

/**
 * Standard 3-digit comma grouping (e.g. 1250000 -> "1,250,000", 18.5 -> "18.5").
 */
export function formatStandardNumber(num) {
  if (typeof num !== 'number' || !Number.isFinite(num)) return '';
  const { intPart, decPart } = splitAndTrimDecimal(Math.abs(num));
  const groupedInt = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const sign = num < 0 ? '-' : '';
  return decPart ? `${sign}${groupedInt}.${decPart}` : `${sign}${groupedInt}`;
}

/**
 * Indian 2,2,3 digit grouping (e.g. 8500000 -> "85,00,000", 45000 -> "45,000").
 */
export function formatIndianNumber(num) {
  if (typeof num !== 'number' || !Number.isFinite(num)) return '';
  const { intPart, decPart } = splitAndTrimDecimal(Math.abs(num));
  let groupedInt = intPart;
  if (intPart.length > 3) {
    const lastThree = intPart.slice(-3);
    const rest = intPart.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',');
    groupedInt = `${rest},${lastThree}`;
  }
  const sign = num < 0 ? '-' : '';
  return decPart ? `${sign}${groupedInt}.${decPart}` : `${sign}${groupedInt}`;
}

/**
 * Formats a price with currency code and optional rental period suffix.
 *
 * Examples:
 * - formatCurrencyPrice(1250000, 'AED') -> "AED 1,250,000"
 * - formatCurrencyPrice(8500, 'AED', 'monthly') -> "AED 8,500/month"
 * - formatCurrencyPrice(165000, 'AED', 'yearly') -> "AED 165,000/year"
 * - formatCurrencyPrice(8500000, 'INR') -> "₹85,00,000"
 * - formatCurrencyPrice(45000, 'INR', null, { isRent: true }) -> "₹45,000/month"
 */
export function formatCurrencyPrice(
  price,
  currencyCode = 'AED',
  rentalPeriod = null,
  options = {}
) {
  const num = parseSafePrice(price, { allowZero: Boolean(options.allowZero) });
  if (num === null) {
    return options.fallback ?? null;
  }

  const rawCode = String(currencyCode || 'AED').trim().toUpperCase();
  const code = /^[A-Z]{3}$/.test(rawCode) ? rawCode : 'AED';

  const baseAmount =
    code === 'INR'
      ? `₹${formatIndianNumber(num)}`
      : code === 'AED'
        ? `AED ${formatStandardNumber(num)}`
        : `${code} ${formatStandardNumber(num)}`;

  const rp = String(rentalPeriod || '').trim().toLowerCase();
  if (rp === 'monthly' || rp === 'month') {
    return `${baseAmount}/month`;
  }
  if (rp === 'yearly' || rp === 'year' || rp === 'annual' || rp === 'annually') {
    return `${baseAmount}/year`;
  }
  if (options.isRent === true && code === 'INR') {
    return `${baseAmount}/month`;
  }

  return baseAmount;
}

/**
 * Determines whether a property object represents a rental listing.
 */
export function isRentListing(property) {
  const raw =
    property?.listing_type ||
    property?.listingType ||
    property?.purpose ||
    property?.tag ||
    (LISTING_TYPE_VALUES.has(String(property?.type || '').trim().toLowerCase())
      ? property.type
      : '');

  const normalized = String(raw || '').trim().toLowerCase();
  return normalized === 'rent' || normalized === 'for rent';
}

/**
 * Formats a property object's price using its `price`, `currency_code`,
 * listing status, and `rental_period`.
 */
export function formatPropertyPrice(property, options = {}) {
  if (!property) return options.fallback ?? null;

  const isRent = isRentListing(property);
  const currencyCode = property.currency_code ?? property.currencyCode ?? 'AED';
  const rentalPeriod = isRent ? (property.rental_period ?? property.rentalPeriod ?? null) : null;

  return formatCurrencyPrice(property.price, currencyCode, rentalPeriod, {
    ...options,
    isRent,
  });
}
