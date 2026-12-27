import { COURIER } from '../config/siteContent';
/**
 * Utilities for formatting WhatsApp dispatch and shipping messages for ELVANY orders.
 */

/**
 * Standardize Sri Lankan or international phone numbers for WhatsApp wa.me links.
 * E.g., '076 529 3943' -> '94765293943'
 *       '+94 77 123 4567' -> '94771234567'
 *       '0771234567' -> '94771234567'
 */
export const formatWhatsAppPhone = (rawPhone) => {
  if (!rawPhone) return '';
  const digits = String(rawPhone).replace(/[^0-9]/g, '');
  if (!digits) return '';

  if (digits.startsWith('0') && digits.length === 10) {
    return '94' + digits.slice(1);
  }
  if (digits.startsWith('94')) {
    return digits;
  }
  if (digits.length === 9) {
    return '94' + digits;
  }
  return digits;
};

/**
 * Generate a luxury formatted WhatsApp shipping notice.
 */
export const generateShippingWhatsAppMessage = (order, trackingNumber = null, customNote = '') => {
  if (!order) return '';

  const customerName = order.customerName || order.name || 'Valued Client';
  const orderId = order.orderId || order.id || 'N/A';
  const activeTracking = (trackingNumber !== null && trackingNumber !== undefined && trackingNumber !== '')
    ? String(trackingNumber).trim()
    : (order.trackingNumber || order.tracking_number || '').trim();

  // Extract items list
  const itemsList = Array.isArray(order.items) && order.items.length > 0
    ? order.items.map(item => {
        const title = item.title || item.name || 'Haute Garment';
        const size = item.size || item.selectedSize || item.sizeCode || '';
        const qty = item.quantity || 1;
        const sizeStr = size ? ` [Size ${size}]` : '';
        return `• ${title}${sizeStr} × ${qty}`;
      }).join('\n')
    : '• ELVANY Signature Capsule Garment';

  const destination = order.customerLocation || order.shippingAddress?.city || 'Sri Lanka';
  const totalLKR = order.totalLKR || order.total || order.items?.reduce((a, b) => a + (b.priceLKR || 18500) * (b.quantity || 1), 0) || 0;
  const paymentMethod = order.paymentMethod || 'Online Payment';

  const trackingSection = activeTracking ? `
🚚 *LIVE COURIER TRACKING:*
• Courier: *${COURIER.name} Express*
• Tracking / Waybill No: *${activeTracking}*
• Live Tracking URL: ${COURIER.trackingUrl}?tracking_number=${encodeURIComponent(activeTracking)}` : `
🚚 *DISPATCH STATUS:*
• Courier: *${COURIER.name} Express*
• Status: *Dispatched from Atelier*`;

  const customNoteSection = customNote && customNote.trim() ? `\n📝 *ATELIER DISPATCH NOTE:*\n${customNote.trim()}\n` : '';

  return `✨ *ELVANY — ORDER DISPATCH & SHIPPING NOTIFICATION* ✨

Dear ${customerName},

We are pleased to inform you that your order *#${orderId}* has been meticulously inspected, hand-packed, and officially handed over to our express courier partner (*${COURIER.name} Courier*) for priority delivery to *${destination}*.

📦 *PARCEL SUMMARY:*
${itemsList}

💰 *VALUATION & PAYMENT:*
• Total: LKR ${Number(totalLKR).toLocaleString()}
• Settlement: ${paymentMethod}
${trackingSection}
${customNoteSection}
🌐 *CLIENT PASSPORT & ORDER STATUS:*
If you have an ELVANY account, log in to view your live order status and digital passport:
${typeof window !== 'undefined' ? window.location.origin : 'https://elvanywear.com'}/account

If you do not have an account, visit our track order page to follow your parcel:
${typeof window !== 'undefined' ? window.location.origin : 'https://elvanywear.com'}/track-order?orderId=${encodeURIComponent(orderId)}

Thank you for selecting ELVANY. Our concierge remains at your disposal should you require styling or delivery assistance.

Warmest regards,
*ELVANY Atelier Desk*
Sri Lanka
WhatsApp Concierge: +94 71 909 2726`;
};

/**
 * Generate full wa.me direct URL with encoded message.
 */
export const generateWhatsAppUrl = (phone, message) => {
  const cleanPhone = formatWhatsAppPhone(phone);
  const encodedText = encodeURIComponent(message || '');
  if (cleanPhone) {
    return `https://wa.me/${cleanPhone}?text=${encodedText}`;
  }
  return `https://wa.me/?text=${encodedText}`;
};
