import type { Booking } from '../../types/booking';
import { format, parse, parseISO } from 'date-fns';
import i18n from '../i18n';
import { formatMoney } from './currency';
import { getFulfillmentMethod, isOrderBooking } from './bookingSemantics';

/** 
 * Constants & Assets
 */
const CONFIG = {
  WIDTH: 28,
  LARGE_PRICE_WIDTH: 22,
  ICON_SIZE: 56,
  ICONS: {
    DELIVERY:'iVBORw0KGgoAAAANSUhEUgAAAGAAAABgCAYAAADimHc4AAAC50lEQVR4Ae3BW27rOgIAwW5C+99yj/MRIDdITvyQTNnDKrtgmWawTDVYphosUw2WqQbLVINlqsEy1WCZarBMNVimGixTDZapNt6cyncVZ7HxplR+o/KhYraNN6NyLZUPFbMM3ojKPVRmGSxTDd6EyiNUZhgsUw3egMq/VFRU/IvKsw3eXMVXFWcyWKYaLFMN3pzKVypnYhe8AZVHVTzbYJlq8CYqHlExw2CZarBQMcvGm1C5VcVsG//HVD5VzLDxBlQepfKh4icqv6m4l13wwlT2VvFJ5VoVtxq8MJUjqdxC5VYbL0rlKCrPMngxKipnpXKLjReh8goqbjF4ASrvanByKq+i4lYbJ6Zyr4oPKkeruNfGm1KpqFDZS8WeBiel8iiVDxV7qNjb4KQq9lTxiIojbJyUyh5UHlVxlMEy1eCEVM6i4kiD5VcVRxssP6p4hsHJqMxW8SyD5T8qnmlwIiozVTzbxkLFLBsnofJMFWcwWKbaeAKV31R8qFB5hoqfqPym4gh2wUFUjlDxQeUaFSoVP1G5VsWeNg6gcpSKe1R8p3IrlQ8Ve7ALdqJypIrvVK5R8UllLxWPGOxE5UgVP6m4hcqeVB4xeAEVj1I5o8EOVGaquIbKEVTutfEkFZ9UrlXxTBXfqRzFLniAyr9UfKVyq4prqNyr4i8q/1Jxq40DVXylcg+VI1Vco0JlT4MHqFxL5d2p3GpwkIpPKmdVcYuKPQ2WqQYHU1l+NzhYxfK7wTLV4CAqnyrOSuUWKnsaPKDiWhUV76ziVhsHUqn4quI7lX+peJTKb1Qq/qKyN7vgQSp/qfhO5S8Ve1H5S8V3Kn+puMfGk6i8ApVnGuyg4ggVe6o4QsW9BstUg51U7KniCBV7qniEXbAzlXtVPIvKvSr2YBccROVaFbOoXKtiT3bBwVR+U3EWKr+pOIJdsEwzWKYaLFMNlqkGy1SDZarBMtVgmWqwTDVYphosUw2WqQbLVINlqv8ByMhSv2RpV7YAAAAASUVORK5CYII=',
    PICKUP: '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'
  }
};

// Sunmi's image scaling can fail when pixelWidth is smaller than the source
// bitmap width. Keep these source PNGs exactly 56x56 to match CONFIG.ICON_SIZE.
const PRINT_ICONS = {
  DELIVERY:
    'iVBORw0KGgoAAAANSUhEUgAAADgAAAA4CAYAAACohjseAAABr0lEQVR4Ad3BQXLiABDAQGmK/39ZC4dcKAdsgyHrbrvixIaTG05uOLnh5IaTG07uwpep3Kt4l+GLVJaovMvwJSqPqLzD8AUqa6i8avgwlS1UXnHhD6j4ofJOw8kNJ3fhD1A5yvBhFVtUvGL4goo1Kl41fIHKMxXvcOGPUrmp+KFyr+KR4cNUtlC5UVmi8ohd8QEqR6pYMnyAypEqfjMcTOVIFY9cOJDKu1VsMRxEZYuKZyq2Gg5SsYXKEYYDVbxLxR7Df6Bir+FAKq+qeMXwh1W8ajiIyhoVR7IrdlC5V3GjskWFyloVa9kVG6jsVaGypEJli4pnhg1U9qq4qfhNxRYqzwwrqexV8YzKHiqPDCuo7FVxr2KJyh4qvxleULFXxVoVFRVb2RUPqCypuFE5UsU9lSUV94YdKm5UjlSxpGKtYSeV/8GwU8X/YNhB5abiSCpLVNayK55QWVLxQ2VJxVoqSyp+qCypWHLhBSqfoLLXsELFHhVbVOxR8ZthpYotKvao2KLikWGDijUqXlGxRsUzdsUOKvcq3k3lXsVadsWJDSc3nNxwcsPJDSc3nNw/NynjOgIFGfUAAAAASUVORK5CYII=',
  PICKUP:
    'iVBORw0KGgoAAAANSUhEUgAAADgAAAA4CAYAAACohjseAAABCklEQVR4Ad3BQW7bABAEwe4B///liS8CfLAAklrJzlbZLywWlgvLheXCcmG5sNzBG6mc1ZZ3CMuF5cJyB4NU7lL5ri0TwhCVSSoTwgCVd1B5VXiRyjupvCK8QOUTVO46GNaWZ1Qe2vKMypRwk8onqdwRblD5SVsmtOUnKleFIW2Z1JYJ9gsXqPy2tpwVLlD5C1TOCsuF5cJyBy9qy1kqD205S+WusFxYLiwXljsYpnKGyjNtmRIGqUxQmRIGtWVCW6YcDGvLMyoPbfmEsFxYLiwXlgvLheXCcmG5gxep3KHyCWG5sFy4oC1/QVvOChe15Te15YqDG9ryvwjLheXCcmG5sFxYLiwXlvsHxzNHjxg+8C0AAAAASUVORK5CYII=',
};



/**
 * Formatting Helpers
 */
const utils = {
  center: (text: string) => {
    const pad = Math.max(0, Math.floor((CONFIG.WIDTH - text.length) / 2));
    return ' '.repeat(pad) + text;
  },

  divider: (char = '-') => char.repeat(CONFIG.WIDTH),

  money: (val: number, cur = 'EUR') => formatMoney(val, cur),

  wrap: (text: string, indent = 0): string[] => {
    const max = CONFIG.WIDTH - indent;
    const words = text.split(/\s+/);
    const lines: string[] = [];
    let current = '';

    words.forEach(word => {
      if ((current + ' ' + word).trim().length > max) {
        if (current) lines.push(' '.repeat(indent) + current);
        current = word;
      } else {
        current = current ? `${current} ${word}` : word;
      }
    });
    if (current) lines.push(' '.repeat(indent) + current);
    return lines;
  }
};

function formatRequestedDateTime(booking: Booking) {
  if (booking.date && booking.time) {
    const parsed = parse(`${booking.date} ${booking.time}`, 'yyyy-MM-dd HH:mm', new Date());
    if (!Number.isNaN(parsed.getTime())) {
      return format(parsed, 'EEE d MMM HH:mm');
    }
    return `${booking.date} ${booking.time}`;
  }

  return booking.dateTime
    ? format(parseISO(booking.dateTime), 'EEE d MMM HH:mm')
    : `${booking.date} ${booking.time}`;
}

function formatCreatedDateTime(booking: Booking) {
  if (!booking.createdAt) return formatRequestedDateTime(booking);
  const parsed = parseISO(booking.createdAt);
  return Number.isNaN(parsed.getTime()) ? formatRequestedDateTime(booking) : format(parsed, 'EEE d MMM HH:mm');
}

function formatReadyAtDateTime(booking: Booking) {
  return formatRequestedDateTime(booking);
}

function selectedOptionTotal(selectedOptions: unknown): number {
  if (!Array.isArray(selectedOptions)) return 0;
  return selectedOptions.reduce((sum, option: any) => {
    const quantity = Math.max(1, Number(option?.quantity) || 1);
    const priceDelta = Number(option?.priceDelta ?? 0);
    return sum + (Number.isFinite(priceDelta) ? priceDelta * quantity : 0);
  }, 0);
}

function formatReceiptOptionLines(selectedOptions: unknown, currency: string): string[] {
  if (!Array.isArray(selectedOptions)) return [];

  return selectedOptions.flatMap((option: any) => {
    const name = String(option?.name ?? option?.label ?? option?.menuItemName ?? '').trim();
    if (!name) return [];

    const quantity = Math.max(1, Number(option?.quantity) || 1);
    const group = typeof option?.group === 'string' ? option.group.trim() : '';
    const priceDelta = Number(option?.priceDelta ?? 0);
    const priceLabel = Number.isFinite(priceDelta) && priceDelta !== 0
      ? ` ${priceDelta > 0 ? '+' : ''}${formatMoney(priceDelta * quantity, currency)}`
      : '';
    const prefix = group ? `+ ${group}: ` : '+ ';
    const quantityLabel = quantity > 1 ? `${quantity}x ` : '';
    const lines = utils.wrap(`${prefix}${quantityLabel}${name}${priceLabel}`, 2);

    const notes = typeof option?.notes === 'string' ? option.notes.trim() : '';
    if (notes) lines.push(...utils.wrap(`  note: ${notes}`, 4));
    return lines;
  });
}

export interface Receipt {
  title: string;
  lines: string[];
  lineStyles?: Record<number, { fontSize?: number; bold?: boolean }>;
  logoUrl?: string | null;
  fulfillmentBanner?: {
    label: string;
    iconBase64: string;
    pixelWidth: number;
  } | null;
  /**
   * QR codes anchored to a specific line. When the printer reaches `afterLineIndex`
   * (after printing that line), it emits the QR code immediately below it.
   * `data` is the URL/text encoded into the QR. `caption` (optional) prints below.
   */
  qrCodes?: Array<{
    afterLineIndex: number;
    data: string;
    caption?: string;
  }>;
}

export interface ReceiptOptions {
  printEstimatedReadyTime?: boolean;
}

type ReceiptLineStyle = NonNullable<Receipt['lineStyles']>[number];

function styleLineRange(
  lineStyles: NonNullable<Receipt['lineStyles']>,
  startIndex: number,
  endIndex: number,
  style: ReceiptLineStyle,
) {
  for (let index = startIndex; index <= endIndex; index += 1) {
    lineStyles[index] = { ...lineStyles[index], ...style };
  }
}

/**
 * Core Logic
 */
export function buildReceipt(
  booking: Booking,
  restaurantName: string,
  logoUrl?: string | null,
  currency: string = 'EUR',
  options: ReceiptOptions = {},
): Receipt {
  const isOrder = isOrderBooking(booking);
  const method = getFulfillmentMethod(booking);
  const isDelivery = method === 'delivery';
  
  const t = (key: string, options?: Record<string, unknown>) => i18n.t(key, options) as string;

  const lines: string[] = [];
  const lineStyles: Receipt['lineStyles'] = {};
  const qrCodes: NonNullable<Receipt['qrCodes']> = [];
  const ref = booking.documentId.slice(-4).toUpperCase();
  const guestName = booking.guest?.name?.trim() || t('receipt.walkIn');

  // --- Header ---
  if (!isOrder) lines.push(utils.center(restaurantName));
  const typeLabel = isOrder
    ? (isDelivery ? t('receipt.section.delivery') : t('receipt.section.pickup'))
    : t('receipt.section.booking');
  lines.push(utils.center(`${typeLabel} #${ref}`));
  lines.push(utils.divider('='));

  // --- Time & Logistics ---
  const dateStr = isOrder ? formatCreatedDateTime(booking) : formatRequestedDateTime(booking);

  const whenLineIndex = addField(lines, `📅 ${t('receipt.field.when')}`, dateStr);
  lineStyles[whenLineIndex] = { fontSize: 28, bold: true };

  if (isOrder && options.printEstimatedReadyTime !== false) {
    if (booking.estimatedReadyMinutes != null) {
      const minutes = Math.max(0, Math.round(Number(booking.estimatedReadyMinutes)));
      if (Number.isFinite(minutes)) {
        const readyLine = `${t('receipt.field.readyIn')}: ${minutes} ${t('receipt.minutes')}`;
        lines.push(readyLine.length <= CONFIG.WIDTH ? readyLine : `Ready: ${minutes} ${t('receipt.minutes')}`);
        const readyLineIndex = lines.length - 1;
        lineStyles[readyLineIndex] = { fontSize: 30, bold: true };
      }
    } else if (booking.date || booking.dateTime) {
      const readyLineIndex = addField(lines, `⏱ ${t('receipt.field.readyAt')}`, formatReadyAtDateTime(booking));
      lineStyles[readyLineIndex] = { fontSize: 30, bold: true };
    }
  }

  if (!isOrder) {
    addField(lines, `👥 ${t('receipt.field.guests')}`, String(booking.people));
    if (booking.duration) addField(lines, `⏳ ${t('receipt.field.stay')}`, `${booking.duration} ${t('receipt.minutes')}`);
    const tables = booking.bookingTables?.map(table => table.name).join(', ');
    if (tables) addField(lines, `📍 ${t('receipt.field.tables')}`, tables);
  }

  // --- Customer Info ---
  lines.push(utils.divider());
  const customerInfoStart = lines.length;
  addField(lines, `👤 ${t('receipt.field.name')}`, guestName);
  if (booking.guest?.phone) addField(lines, `📞 ${t('receipt.field.phone')}`, booking.guest.phone);
  styleLineRange(lineStyles, customerInfoStart, lines.length - 1, { fontSize: 30, bold: true });

  if (isOrder && isDelivery) {
    const addr = booking.deliveryAddress || booking.metadata?.deliveryAddress;
    if (addr) {
      // `https://maps.google.com/?q=...` is the shortest Google Maps URL that
      // still works on both iOS and Android. Saves ~25 chars vs the api=1 form,
      // which lets the QR encode at a smaller version (fewer modules).
      const mapsUrl = `https://maps.google.com/?q=${encodeURIComponent(String(addr))}`;
      lines.push(`🏠 ${t('receipt.scanForNavigation')}`);
      qrCodes.push({
        afterLineIndex: lines.length - 1,
        data: mapsUrl,
      });
    }
  }


  // --- Items & Pricing ---
  const items = booking.preOrderItems ?? [];
  if (items.length > 0) {
    lines.push(utils.divider());
    let total = 0;

    items.forEach(item => {
      const quantity = item.quantity ?? 1;
      const optionUnitTotal = selectedOptionTotal(item.selectedOptions);
      const baseLinePrice = (item.menuItem?.basePrice ?? 0) * quantity;
      const lineTotal = baseLinePrice + optionUnitTotal * quantity;
      total += lineTotal;
      const lineIndex = addPricedLine(
        lines,
        `${quantity}x ${item.menuItem?.name}`,
        baseLinePrice,
        currency,
        CONFIG.LARGE_PRICE_WIDTH,
        false,
      );
      lineStyles[lineIndex] = { fontSize: 30, bold: true };

      const optionLines = formatReceiptOptionLines(item.selectedOptions, currency);
      if (optionLines.length > 0) {
        const optionStart = lines.length;
        lines.push(...optionLines);
        styleLineRange(lineStyles, optionStart, lines.length - 1, { fontSize: 28, bold: true });
      }

      if (item.notes) {
        const noteStart = lines.length;
        lines.push(...utils.wrap(`- ${t('receipt.note')}: ${item.notes}`, 2));
        styleLineRange(lineStyles, noteStart, lines.length - 1, { fontSize: 30, bold: true });
      }
    });

    const deliveryFee = Math.max(0, Number(booking.deliveryFee ?? 0) || 0);
    const deliveryDistanceKm = Math.max(0, Number(booking.deliveryDistanceKm ?? 0) || 0);
    if (deliveryFee > 0) {
      const label = deliveryDistanceKm > 0
        ? `${t('receipt.deliveryFee')} (${deliveryDistanceKm.toFixed(2)} km)`
        : t('receipt.deliveryFee');
      const deliveryLineIndex = addPricedLine(lines, label, deliveryFee, currency, CONFIG.LARGE_PRICE_WIDTH);
      lineStyles[deliveryLineIndex] = { fontSize: 28, bold: true };
      total += deliveryFee;
    }

    lines.push(utils.divider());
    const totalLineIndex = addPricedLine(lines, t('receipt.total'), total, currency, CONFIG.LARGE_PRICE_WIDTH);
    lineStyles[totalLineIndex] = { fontSize: 34, bold: true };
  }

  // --- Footer ---
  if (booking.comment) {
    lines.push(utils.divider());
    const commentStart = lines.length;
    lines.push(...utils.wrap(`💬 ${booking.comment}`));
    styleLineRange(lineStyles, commentStart, lines.length - 1, { fontSize: 30, bold: true });
  }
  lines.push(utils.divider('='));

  return {
    title: `${typeLabel} - ${guestName}`,
    lines,
    lineStyles,
    logoUrl: logoUrl ?? null,
    fulfillmentBanner: isOrder ? {
      label: typeLabel,
      iconBase64: isDelivery ? PRINT_ICONS.DELIVERY : PRINT_ICONS.PICKUP,
      pixelWidth: CONFIG.ICON_SIZE
    } : null,
    qrCodes: qrCodes.length > 0 ? qrCodes : undefined,
  };
}

/** 
 * UI Helpers for the list
 */
function addField(lines: string[], label: string, value: string): number {
  const line = `${label}: ${value}`;
  if (line.length <= CONFIG.WIDTH) {
    lines.push(line);
    return lines.length - 1;
  } else {
    lines.push(`${label}:`);
    lines.push(...utils.wrap(value, 2));
    return lines.length - 1;
  }
}

function addPricedLine(
  lines: string[],
  label: string,
  amount: number,
  cur: string,
  width = CONFIG.WIDTH,
  showCurrency = true,
): number {
  const price = showCurrency ? utils.money(amount, cur) : amount.toFixed(2);
  const safeWidth = Math.max(price.length, width);
  const labelWidth = Math.max(0, safeWidth - price.length - 1);
  const shortLabel = label.substring(0, labelWidth).trimEnd();

  if (!shortLabel) {
    lines.push(price);
    return lines.length - 1;
  }

  const spacer = ' '.repeat(Math.max(1, safeWidth - shortLabel.length - price.length));
  lines.push(`${shortLabel}${spacer}${price}`);
  return lines.length - 1;
}
