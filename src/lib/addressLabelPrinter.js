/**
 * Prints a landscape A4 sheet with two blocks for an order:
 *   left  — ELVANY (sender) address with the logo
 *   right — the client's delivery address
 *
 * EDIT SENDER_DETAILS below to change the address printed on every sheet.
 */
export const SENDER_DETAILS = {
  logoPath: '/logo/Main.png',
  name: 'ELVANY',
  tagline: 'Haute Heavyweight Atelier',
  addressLines: [
    '366/7, Saliya Mawatha,',
    'Wilgoda Road, Yanthamalawa',
    'Kurunegala 60000',
    'Sri Lanka'
  ],
  phone: '+94 71 909 2726',
  email: 'elvanywear@gmail.com',
  website: 'www.elvany.lk'
};

const escapeHtml = (value) =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

// Builds the client's address lines from the saved delivery address, with fallbacks
// to the simpler fields the order always has.
const buildClientBlock = (order) => {
  const d = order?.deliveryAddress || order?.delivery_address || {};
  const name =
    d.recipientName ||
    [d.firstName, d.lastName].filter(Boolean).join(' ') ||
    order?.customerName ||
    'Client';

  const addressLines = [
    d.streetAddress,
    d.apartment,
    [d.city, d.postalCode].filter(Boolean).join(' '),
    d.country
  ].filter(Boolean);

  // If no structured address was saved, fall back to the single location string.
  if (addressLines.length === 0 && order?.customerLocation) {
    addressLines.push(order.customerLocation);
  }

  const phones = [
    d.phone || order?.customerPhone || order?.phone,
    d.secondaryPhone || order?.customerSecondaryPhone
  ].filter(Boolean);

  return {
    name,
    addressLines,
    phones
  };
};

const buildLabelHtml = (order) => {
  const sender = SENDER_DETAILS;
  const client = buildClientBlock(order);
  const orderId = order?.orderId || order?.id || '';
  const orderDate = order?.orderDate || '';
  const logoUrl = `${window.location.origin}${sender.logoPath}`;

  const senderLines = sender.addressLines.map((line) => `<div>${escapeHtml(line)}</div>`).join('');
  const clientLines = client.addressLines.map((line) => `<div>${escapeHtml(line)}</div>`).join('');
  const clientPhones = client.phones.map((p) => `<div>Tel: ${escapeHtml(p)}</div>`).join('');

  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Shipping Addresses ${escapeHtml(orderId)}</title>
  <style>
    @page { size: A4 landscape; margin: 12mm; }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: 'Plus Jakarta Sans', Arial, Helvetica, sans-serif;
      color: #121316;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .sheet {
      display: flex;
      height: 160mm;
      margin: 10mm auto 0;
      border: 1px solid #c5a059;
    }
    .half {
      flex: 1;
      padding: 8mm 8mm 6mm;
      display: flex;
      flex-direction: column;
      font-size: 24px;
      line-height: 1.45;
    }
    .sender { border-right: 1px dashed #c5a059; }
    /* Both halves share this header row so their content starts at the same level */
    .head {
      height: 26mm;
      display: flex;
      flex-direction: column;
      justify-content: flex-start;
      margin-bottom: 6mm;
    }
    .label {
      font-size: 24px;
      letter-spacing: 0.18em;
      text-transform: uppercase;
      color: #000000ff;
      font-weight: 700;
      margin-bottom: 6px;
    }
    .logo { height: 86px; width: auto; object-fit: contain; align-self: flex-start; }
    .tagline { font-size: 12px; letter-spacing: 0.2em; text-transform: uppercase; color: #8c6d2d; margin-top: 6px; }
    .name { font-size: 30px; font-weight: 400; margin-bottom: 6px; }
    .contact { margin-top: 10px; font-size: 19px; color: #4a4c54; }
    .footer-meta { margin-top: 10px; font-size: 18px; color: #62646c; border-top: 1px solid #e2ddd5; padding-top: 8px; }
    .order-ref { font-family: monospace; font-weight: 700; color: #121316; }
  </style>
</head>
<body>
  <div class="sheet">
    <section class="half sender">
      <div class="head">
        <img class="logo" src="${escapeHtml(logoUrl)}" alt="ELVANY" />
      </div>
      <div class="label">From</div>
      <div class="name">${escapeHtml(sender.name)}</div>
      ${senderLines}
      <div class="contact">
        <div>Tel: ${escapeHtml(sender.phone)}</div>
        <div>${escapeHtml(sender.email)}</div>
        <div>${escapeHtml(sender.website)}</div>
      </div>
    </section>

    <section class="half">
      <div class="head"></div>
      <div class="label">Deliver To</div>
      <div class="name">${escapeHtml(client.name)}</div>
      ${clientLines}
      ${clientPhones}
      <div class="footer-meta">
        Order <span class="order-ref">#${escapeHtml(orderId || 'PENDING')}</span>
        ${orderDate ? ` &bull; ${escapeHtml(orderDate)}` : ''}
      </div>
    </section>
  </div>
  <script>
    window.addEventListener('load', function () {
      var logo = document.querySelector('.logo');
      var go = function () { window.focus(); window.print(); };
      if (logo && !logo.complete) { logo.addEventListener('load', go); logo.addEventListener('error', go); }
      else { go(); }
    });
  </script>
</body>
</html>`;
};

/**
 * Opens a print dialog with the sender and client address labels for one order.
 * Must be called directly from a click handler so browsers don't block the popup.
 * Returns false if the popup was blocked.
 */
export function printOrderAddressLabels(order) {
  const printWindow = window.open('', '_blank', 'width=1100,height=800');
  if (!printWindow) return false;
  printWindow.document.open();
  printWindow.document.write(buildLabelHtml(order));
  printWindow.document.close();
  return true;
}
