import React, { useState } from 'react';
import { X, Plus, Trash2, Loader2, Building2, Copy, Check, Download, Smartphone } from 'lucide-react';
import { ELVANY_BANK_ACCOUNT } from '../../data/bankAccount';
import { CITIES_LIST } from '../../data/cities';
import { validateVoucher, isOfferActive } from '../../services/dbService';
import { calculateKokoAmounts, KOKO_SURCHARGE_PERCENT } from '../../services/kokoService';

// Delivery rules mirror CheckoutPage.jsx (calculateDeliveryFee). Keep them in sync.
const STANDARD_DELIVERY_FEE_LKR = 390;
const FREE_DELIVERY_THRESHOLD_LKR = 8500;
const FALLBACK_SIZES = ['XS', 'S', 'M', 'L', 'XL', '2XL'];
const FALLBACK_IMAGE = '/images/hero_tshirt.webp';

// Same methods, labels and order as the client checkout's payment tabs.
// Status values must match the ones OrdersManager and the order passport already use.
const PAYMENT_OPTIONS = [
  { value: 'card', label: 'Card Payment (PayHere)', paymentMethod: 'PayHere Secure Online Card Payment', status: 'Payment Verified — Processing Dispatch' },
  { value: 'koko', label: '3x Instalments (Koko BNPL)', paymentMethod: 'Koko Buy Now Pay Later', status: 'Pending Koko Payment' },
  { value: 'qr', label: 'LankaQR Transfer', paymentMethod: 'LankaQR Instant Transfer', status: 'Pending Slip Verification' },
  { value: 'bank', label: 'Bank Transfer', paymentMethod: 'Direct Bank Transfer', status: 'Pending Slip Verification' }
];

const PAYMENT_HINTS = {
  card: 'Record this only once the card payment has cleared on PayHere. The order starts as "Payment Verified — Processing Dispatch".',
  koko: 'Koko adds a 12% surcharge and splits the total into 3 instalments. The order starts as "Pending Koko Payment".',
  qr: 'Starts as "Pending Slip Verification". No slip is attached, so the client must send one.',
  bank: 'Starts as "Pending Slip Verification". No slip is attached, so the client must send one.'
};

const EMPTY_FORM = {
  firstName: '',
  lastName: '',
  phone: '',
  secondaryPhone: '',
  email: '',
  address: '',
  apartment: '',
  city: '',
  postalCode: '',
  country: 'Sri Lanka',
  deliveryNotes: '',
  paymentMethod: 'card'
};

const createLine = () => ({
  key: `line-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
  productId: '',
  size: '',
  color: '',
  qty: 1
});

const getProductName = (p) => p.name || p.title || 'Untitled garment';
const getSizes = (p) => (p.sizes?.length ? p.sizes : p.inventory ? Object.keys(p.inventory) : FALLBACK_SIZES);
const getColors = (p) => (p.colors?.length ? p.colors : [{ name: 'Onyx Black', hex: '#121316' }]);
const getUnitPrice = (p) => Number(p.priceLKR || p.price || 18500);
const getStock = (p, size) => {
  if (p.inventory && p.inventory[size] !== undefined) return Number(p.inventory[size]);
  if (p.totalStock !== undefined) return Number(p.totalStock);
  return 999;
};
const formatLKR = (n) => `LKR ${Number(n || 0).toLocaleString()}`;

// Item SKU = product SKU + colour code + size, e.g. ELV-TEE-001-ONY-M.
// The database stores no SKU per variant, so this is derived here.
const colorCode = (name = '') => name.replace(/[^a-zA-Z]/g, '').slice(0, 3).toUpperCase() || 'GEN';
const buildItemSku = (product, colorName, size) => {
  const base = product.sku || `ELV-${String(product.id || 'TEE').slice(0, 4)}`;
  return [base, colorCode(colorName), size]
    .filter(Boolean)
    .join('-')
    .toUpperCase()
    .replace(/\s+/g, '');
};

const generateOrderId = (existingIds) => {
  let id;
  do {
    id = `ELV-${Math.floor(10000 + Math.random() * 90000)}`;
  } while (existingIds.has(id));
  return id;
};

const Field = ({ label, required, error, full, children }) => (
  <div className={`create-order-field ${full ? 'is-full' : ''}`}>
    <label className="admin-field-label">
      {label}
      {required && <span className="create-order-required"> *</span>}
    </label>
    {children}
    {error && <span className="create-order-error">{error}</span>}
  </div>
);

export const CreateOrderModal = ({ products = [], offers = [], existingOrderIds = [], onClose, onSubmit }) => {
  const [form, setForm] = useState(EMPTY_FORM);
  const [lines, setLines] = useState([createLine()]);
  const [productSearch, setProductSearch] = useState('');
  const [errors, setErrors] = useState({});
  const [submitError, setSubmitError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [copiedKey, setCopiedKey] = useState(null);
  const [voucherInput, setVoucherInput] = useState('');
  const [appliedVoucher, setAppliedVoucher] = useState(null);
  const [voucherError, setVoucherError] = useState('');
  const [isCheckingVoucher, setIsCheckingVoucher] = useState(false);

  // Copy text to the clipboard, with a fallback for browsers without the async API
  const copyValue = async (key, text) => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const area = document.createElement('textarea');
        area.value = text;
        area.style.position = 'fixed';
        area.style.opacity = '0';
        document.body.appendChild(area);
        area.select();
        document.execCommand('copy');
        area.remove();
      }
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((current) => (current === key ? null : current)), 2000);
    } catch {
      setCopiedKey(null);
    }
  };

  const bankDetailsText = [
    `Beneficiary: ${ELVANY_BANK_ACCOUNT.beneficiary}`,
    `Bank: ${ELVANY_BANK_ACCOUNT.bankName}`,
    `Branch: ${ELVANY_BANK_ACCOUNT.branch}`,
    `Account number: ${ELVANY_BANK_ACCOUNT.accountNumber}`
  ].join('\n');

  const findProduct = (productId) => products.find((p) => String(p.id) === String(productId));

  // Same matching rule as the storefront: an active offer linked by product id/slug or name
  const getPricing = (product) => {
    const original = getUnitPrice(product);
    const name = (product.name || product.title || '').trim().toLowerCase();
    const offer = (offers || []).find((o) => isOfferActive(o) && (
      (o.productId && (String(o.productId) === String(product.id) || String(o.productId) === String(product.slug))) ||
      (o.productName && name && o.productName.trim().toLowerCase() === name)
    ));
    const offerPrice = offer ? parseFloat(offer.offerPriceLKR) : NaN;
    const isOfferApplied = Number.isFinite(offerPrice) && offerPrice > 0 && offerPrice < original;
    return {
      unitPrice: isOfferApplied ? offerPrice : original,
      originalPrice: original,
      isOfferApplied,
      offerCode: isOfferApplied ? offer.code : undefined
    };
  };

  // Pricing summary, built from the same fields the checkout uses
  const lineTotals = lines.map((line) => {
    const product = findProduct(line.productId);
    const pricing = product ? getPricing(product) : null;
    const unitPrice = pricing ? pricing.unitPrice : 0;
    const qty = Math.max(0, parseInt(line.qty, 10) || 0);
    const offerSavings = pricing?.isOfferApplied ? (pricing.originalPrice - pricing.unitPrice) * qty : 0;
    return { key: line.key, unitPrice, qty, lineTotal: unitPrice * qty, offerSavings };
  });
  const subtotal = lineTotals.reduce((sum, l) => sum + l.lineTotal, 0);
  const offerSavingsTotal = lineTotals.reduce((sum, l) => sum + l.offerSavings, 0);

  // One bill row per garment that has been chosen
  const billItems = lines
    .map((line) => {
      const product = findProduct(line.productId);
      if (!product) return null;
      const totals = lineTotals.find((l) => l.key === line.key);
      return {
        key: line.key,
        name: getProductName(product),
        sku: buildItemSku(product, line.color, line.size),
        size: line.size,
        color: line.color,
        qty: totals?.qty || 0,
        unitPrice: totals?.unitPrice || 0,
        lineTotal: totals?.lineTotal || 0
      };
    })
    .filter(Boolean);
  const deliveryFee = subtotal <= 0 || subtotal >= FREE_DELIVERY_THRESHOLD_LKR ? 0 : STANDARD_DELIVERY_FEE_LKR;
  // Voucher discount, same rules as the checkout: delivery is charged on the pre-discount subtotal
  const voucherDiscount = appliedVoucher
    ? appliedVoucher.discountType === 'percentage'
      ? Math.round((subtotal * (Number(appliedVoucher.discountValue) || 0)) / 100)
      : Math.min(subtotal, Math.round(Number(appliedVoucher.discountValue) || 0))
    : 0;
  const discountedSubtotal = Math.max(0, subtotal - voucherDiscount);
  const baseOrderTotal = discountedSubtotal + deliveryFee;

  // Koko BNPL adds a surcharge on the base total, as on the checkout
  const isKoko = form.paymentMethod === 'koko';
  const kokoCalc = calculateKokoAmounts(baseOrderTotal, KOKO_SURCHARGE_PERCENT);
  const kokoSurchargeLKR = isKoko ? kokoCalc.surchargeAmount : 0;
  const grandTotal = baseOrderTotal + kokoSurchargeLKR;

  const applyVoucher = async () => {
    const code = voucherInput.trim();
    if (!code) {
      setVoucherError('Enter a voucher code.');
      return;
    }
    if (subtotal <= 0) {
      setVoucherError('Add a garment before applying a voucher.');
      return;
    }
    setVoucherError('');
    setIsCheckingVoucher(true);
    try {
      const res = await validateVoucher(code, subtotal, form.email.trim());
      if (res.valid) {
        setAppliedVoucher(res.voucher);
        setVoucherInput('');
      } else {
        setVoucherError(res.error || res.message || 'Invalid or expired voucher code.');
      }
    } catch {
      setVoucherError('Unable to validate voucher. Please try again.');
    } finally {
      setIsCheckingVoucher(false);
    }
  };

  const removeVoucher = () => {
    setAppliedVoucher(null);
    setVoucherError('');
  };

  const setField = (name) => (e) => {
    const value = e.target.value;
    setForm((prev) => ({ ...prev, [name]: value }));
  };

  const updateLine = (key, patch) => {
    setLines((prev) => prev.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  };

  const selectProduct = (key, productId) => {
    const product = findProduct(productId);
    if (!product) {
      updateLine(key, { productId: '', size: '', color: '', qty: 1 });
      return;
    }
    updateLine(key, {
      productId: String(product.id),
      size: getSizes(product)[0] || '',
      color: getColors(product)[0]?.name || '',
      qty: 1
    });
  };

  const removeLine = (key) => {
    setLines((prev) => (prev.length === 1 ? prev : prev.filter((l) => l.key !== key)));
  };

  const validate = () => {
    const next = {};
    if (!form.firstName.trim()) next.firstName = 'First name is required.';
    if (!form.phone.trim()) next.phone = 'Phone number is required.';
    if (form.email.trim() && !/^\S+@\S+\.\S+$/.test(form.email.trim())) next.email = 'Enter a valid email address.';
    if (!form.address.trim()) next.address = 'Street address is required.';
    if (!form.city.trim()) next.city = 'City is required.';

    const seen = new Set();
    let hasGarment = false;
    lines.forEach((line) => {
      const product = findProduct(line.productId);
      if (!product) {
        next[line.key] = 'Choose a garment.';
        return;
      }
      hasGarment = true;
      const qty = Number(line.qty);
      const available = getStock(product, line.size);
      const duplicateKey = `${line.productId}|${line.size}|${line.color}`;

      if (seen.has(duplicateKey)) {
        next[line.key] = 'This garment, size and colour is already on the order. Change the quantity instead.';
      } else if (!Number.isInteger(qty) || qty < 1) {
        next[line.key] = 'Quantity must be at least 1.';
      } else if (qty > available) {
        next[line.key] = available > 0
          ? `Only ${available} left in size ${line.size}.`
          : `Size ${line.size} is sold out.`;
      }
      seen.add(duplicateKey);
    });
    if (!hasGarment) next.items = 'Add at least one garment.';

    return next;
  };

  const buildOrder = () => {
    const now = new Date();
    const payment = PAYMENT_OPTIONS.find((o) => o.value === form.paymentMethod) || PAYMENT_OPTIONS[0];
    const fullName = `${form.firstName} ${form.lastName}`.trim();
    const streetLine = [form.address.trim(), form.apartment.trim()].filter(Boolean).join(', ');
    const fullLocation = [streetLine, form.city.trim(), form.postalCode.trim(), form.country.trim()]
      .filter(Boolean)
      .join(', ');
    const orderTime = now.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true });
    const orderDate = now.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
    const secondaryPhone = form.secondaryPhone.trim() || null;

    const items = lines.map((line) => {
      const product = findProduct(line.productId);
      const color = getColors(product).find((c) => c.name === line.color);
      const { unitPrice, originalPrice, isOfferApplied, offerCode } = getPricing(product);
      const image = product.image || product.images?.[0] || FALLBACK_IMAGE;
      const name = getProductName(product);
      return {
        productId: product.id,
        id: product.id,
        name,
        title: name,
        sku: buildItemSku(product, line.color, line.size),
        color: line.color,
        colorHex: color?.hex || '#121316',
        selectedSize: line.size,
        size: line.size,
        priceLKR: unitPrice,
        originalPriceLKR: originalPrice,
        isOfferApplied,
        ...(offerCode ? { offerCode } : {}),
        isBespokeCustom: false,
        designCode: '',
        customPlacements: [],
        customNotes: '',
        fabric: '',
        cut: '',
        quantity: parseInt(line.qty, 10),
        image,
        previewThumbnail: image,
        artworks: {}
      };
    });

    return {
      orderId: generateOrderId(new Set(existingOrderIds)),
      customerName: fullName,
      customerEmail: form.email.trim(),
      customerPhone: form.phone.trim(),
      customerSecondaryPhone: secondaryPhone,
      customerLocation: fullLocation,
      deliveryAddress: {
        firstName: form.firstName.trim(),
        lastName: form.lastName.trim(),
        recipientName: fullName,
        email: form.email.trim(),
        phone: form.phone.trim(),
        secondaryPhone,
        streetAddress: form.address.trim(),
        apartment: form.apartment.trim(),
        city: form.city.trim(),
        postalCode: form.postalCode.trim(),
        country: form.country.trim(),
        deliveryNotes: form.deliveryNotes.trim(),
        location: fullLocation,
        deliveryFeeLKR: deliveryFee,
        orderedAt: now.toISOString(),
        orderTime
      },
      createdAt: now.toISOString(),
      created_at: now.toISOString(),
      orderTime,
      orderDate,
      status: payment.status,
      paymentMethod: payment.paymentMethod,
      hasSlipAttached: false,
      subtotalLKR: subtotal,
      deliveryFeeLKR: deliveryFee,
      shippingFeeLKR: deliveryFee,
      surchargeLKR: kokoSurchargeLKR,
      paymentSurchargePercent: isKoko ? KOKO_SURCHARGE_PERCENT : 0,
      totalLKR: grandTotal,
      grandTotalLKR: grandTotal,
      savingsLKR: voucherDiscount,
      voucherCode: appliedVoucher?.code || null,
      voucherDiscountLKR: voucherDiscount,
      isGift: false,
      giftMessage: '',
      deliveryNotes: form.deliveryNotes.trim(),
      items
    };
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const nextErrors = validate();
    setErrors(nextErrors);
    setSubmitError('');
    if (Object.keys(nextErrors).length > 0) return;

    setIsSubmitting(true);
    try {
      await onSubmit(buildOrder());
    } catch (err) {
      setSubmitError(err?.message || 'The order could not be created. Please try again.');
      setIsSubmitting(false);
      return;
    }
    onClose();
  };

  const search = productSearch.trim().toLowerCase();

  return (
    <div
      className="modal-backdrop"
      onClick={onClose}
      style={{ zIndex: 10002, padding: '1.2rem', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
    >
      <form
        className="admin-dialog create-order-dialog"
        onClick={(e) => e.stopPropagation()}
        onSubmit={handleSubmit}
      >
        <div className="admin-dialog-header">
          <div>
            <div className="admin-dialog-subtitle">ADMIN · MANUAL ORDER</div>
            <h2 className="admin-dialog-title">Create New Order</h2>
          </div>
          <button type="button" className="admin-close-btn" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <div className="create-order-body">
          {/* Client details */}
          <section className="create-order-section">
            <h3 className="create-order-heading">Client details</h3>
            <div className="create-order-grid">
              <Field label="First name" required error={errors.firstName}>
                <input className="admin-input" value={form.firstName} onChange={setField('firstName')} />
              </Field>
              <Field label="Last name">
                <input className="admin-input" value={form.lastName} onChange={setField('lastName')} />
              </Field>
              <Field label="Phone" required error={errors.phone}>
                <input className="admin-input" type="tel" value={form.phone} onChange={setField('phone')} placeholder="07X XXX XXXX" />
              </Field>
              <Field label="Alternate phone">
                <input className="admin-input" type="tel" value={form.secondaryPhone} onChange={setField('secondaryPhone')} />
              </Field>
              <Field label="Email" full error={errors.email}>
                <input
                  className="admin-input"
                  type="email"
                  value={form.email}
                  onChange={(e) => {
                    setField('email')(e);
                    // A recipient-bound voucher is tied to the email, so unlink it when the email changes
                    if (appliedVoucher?.recipientEmail) {
                      setAppliedVoucher(null);
                      setVoucherError('Voucher removed because the email changed. Apply it again.');
                    }
                  }}
                  placeholder="Optional"
                />
              </Field>
            </div>
          </section>

          {/* Delivery */}
          <section className="create-order-section">
            <h3 className="create-order-heading">Delivery address</h3>
            <div className="create-order-grid">
              <Field label="Street address" required full error={errors.address}>
                <input className="admin-input" value={form.address} onChange={setField('address')} />
              </Field>
              <Field label="Apartment / floor / building">
                <input className="admin-input" value={form.apartment} onChange={setField('apartment')} />
              </Field>
              <Field label="City" required error={errors.city}>
                <select className="admin-input" value={form.city} onChange={setField('city')}>
                  <option value="">Select city…</option>
                  {CITIES_LIST.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </Field>
              <Field label="Postal code">
                <input className="admin-input" value={form.postalCode} onChange={setField('postalCode')} />
              </Field>
              <Field label="Country">
                <input className="admin-input" value={form.country} onChange={setField('country')} />
              </Field>
              <Field label="Delivery notes" full>
                <textarea
                  className="admin-input"
                  rows={2}
                  value={form.deliveryNotes}
                  onChange={setField('deliveryNotes')}
                  style={{ resize: 'vertical' }}
                />
              </Field>
            </div>
          </section>

          {/* Garments */}
          <section className="create-order-section">
            <div className="create-order-heading-row">
              <h3 className="create-order-heading">Garments</h3>
              <input
                className="admin-input create-order-search"
                type="search"
                placeholder="Search garments by name or SKU…"
                value={productSearch}
                onChange={(e) => setProductSearch(e.target.value)}
              />
            </div>

            {lines.map((line) => {
              const product = findProduct(line.productId);
              const visibleProducts = products.filter(
                (p) =>
                  String(p.id) === line.productId ||
                  (!search ||
                    getProductName(p).toLowerCase().includes(search) ||
                    String(p.sku || '').toLowerCase().includes(search))
              );
              const stock = product ? getStock(product, line.size) : 0;
              const lineTotal = lineTotals.find((l) => l.key === line.key)?.lineTotal || 0;

              return (
                <div className="create-order-line" key={line.key}>
                  <select
                    className="admin-input"
                    value={line.productId}
                    onChange={(e) => selectProduct(line.key, e.target.value)}
                    aria-label="Garment"
                  >
                    <option value="">Select garment…</option>
                    {visibleProducts.map((p) => (
                      <option key={p.id} value={String(p.id)}>
                        {p.sku ? `${getProductName(p)} · ${p.sku}` : getProductName(p)}
                      </option>
                    ))}
                  </select>

                  <select
                    className="admin-input"
                    value={line.size}
                    disabled={!product}
                    onChange={(e) => updateLine(line.key, { size: e.target.value, qty: 1 })}
                    aria-label="Size"
                  >
                    {product && getSizes(product).map((s) => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>

                  <select
                    className="admin-input"
                    value={line.color}
                    disabled={!product}
                    onChange={(e) => updateLine(line.key, { color: e.target.value })}
                    aria-label="Colour"
                  >
                    {product && getColors(product).map((c) => (
                      <option key={c.name} value={c.name}>{c.name}</option>
                    ))}
                  </select>

                  <input
                    className="admin-input"
                    type="number"
                    min={1}
                    max={product ? Math.max(stock, 1) : undefined}
                    value={line.qty}
                    disabled={!product}
                    onChange={(e) => updateLine(line.key, { qty: e.target.value })}
                    aria-label="Quantity"
                  />

                  <button
                    type="button"
                    className="create-order-remove"
                    onClick={() => removeLine(line.key)}
                    disabled={lines.length === 1}
                    aria-label="Remove garment"
                    title="Remove garment"
                  >
                    <Trash2 size={14} />
                  </button>

                  {product && (
                    <div className="create-order-line-meta">
                      <span className="admin-sku-tag">SKU {buildItemSku(product, line.color, line.size)}</span>
                      <span>
                        {getPricing(product).isOfferApplied && (
                          <s style={{ opacity: 0.55, marginRight: 6 }}>{formatLKR(getPricing(product).originalPrice)}</s>
                        )}
                        {formatLKR(getPricing(product).unitPrice)} each
                        {getPricing(product).isOfferApplied && ' (offer)'}
                      </span>
                      {getPricing(product).isOfferApplied && (
                        <span style={{ color: 'var(--status-success-text)' }}>
                          Offer saves {formatLKR(getPricing(product).originalPrice - getPricing(product).unitPrice)} each
                          {' '}({Math.round(((getPricing(product).originalPrice - getPricing(product).unitPrice) / getPricing(product).originalPrice) * 100)}% off)
                          {(lineTotals.find((l) => l.key === line.key)?.qty || 0) > 1 &&
                            ` · ${formatLKR(lineTotals.find((l) => l.key === line.key).offerSavings)} total`}
                        </span>
                      )}
                      <span>{stock} in stock for {line.size}</span>
                      <span>Line total {formatLKR(lineTotal)}</span>
                    </div>
                  )}
                  {errors[line.key] && <span className="create-order-error">{errors[line.key]}</span>}
                </div>
              );
            })}

            {errors.items && <span className="create-order-error">{errors.items}</span>}

            <button
              type="button"
              className="create-order-add"
              onClick={() => setLines((prev) => [...prev, createLine()])}
            >
              <Plus size={13} /> Add another garment
            </button>
          </section>

          {/* Discount */}
          <section className="create-order-section">
            <h3 className="create-order-heading">Discount</h3>
            {appliedVoucher ? (
              <div className="create-order-voucher-applied">
                <div>
                  <strong>{appliedVoucher.code}</strong>
                  <span>
                    {appliedVoucher.discountType === 'percentage'
                      ? `${appliedVoucher.discountValue}% off`
                      : `${formatLKR(appliedVoucher.discountValue)} off`}
                    {' · '}saves {formatLKR(voucherDiscount)}
                  </span>
                </div>
                <button type="button" className="create-order-remove-text" onClick={removeVoucher}>
                  Remove
                </button>
              </div>
            ) : (
              <>
                <div className="create-order-voucher-row">
                  <input
                    className="admin-input"
                    value={voucherInput}
                    onChange={(e) => {
                      setVoucherInput(e.target.value);
                      setVoucherError('');
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        applyVoucher();
                      }
                    }}
                    placeholder="Voucher code"
                    aria-label="Voucher code"
                  />
                  <button
                    type="button"
                    className="create-order-copy"
                    onClick={applyVoucher}
                    disabled={isCheckingVoucher}
                  >
                    {isCheckingVoucher ? 'Checking…' : 'Apply'}
                  </button>
                </div>
                {voucherError && <span className="create-order-error">{voucherError}</span>}
              </>
            )}
          </section>

          {/* Payment */}
          <section className="create-order-section">
            <h3 className="create-order-heading">Payment</h3>
            <div className="create-order-grid">
              <Field label="Payment method" full>
                <select className="admin-input" value={form.paymentMethod} onChange={setField('paymentMethod')}>
                  {PAYMENT_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>{o.label}</option>
                  ))}
                </select>
              </Field>
            </div>
            {form.paymentMethod === 'bank' && (
              <div className="create-order-bank">
                <div className="create-order-bank-head">
                  <Building2 size={15} />
                  <span>ELVANY official bank account</span>
                </div>

                <div className="create-order-bank-grid">
                  <div>
                    <span className="create-order-bank-label">Beneficiary</span>
                    <strong>{ELVANY_BANK_ACCOUNT.beneficiary}</strong>
                  </div>
                  <div>
                    <span className="create-order-bank-label">Bank &amp; branch</span>
                    <strong>{ELVANY_BANK_ACCOUNT.bankName}</strong>
                    <small>{ELVANY_BANK_ACCOUNT.branch}</small>
                  </div>
                </div>

                <div className="create-order-bank-account">
                  <div>
                    <span className="create-order-bank-label">Account number</span>
                    <strong className="create-order-bank-number">{ELVANY_BANK_ACCOUNT.accountNumber}</strong>
                  </div>
                  <button
                    type="button"
                    className={`create-order-copy ${copiedKey === 'account' ? 'is-copied' : ''}`}
                    onClick={() => copyValue('account', ELVANY_BANK_ACCOUNT.accountNumber)}
                  >
                    {copiedKey === 'account' ? <Check size={12} /> : <Copy size={12} />}
                    <span>{copiedKey === 'account' ? 'Copied!' : 'Copy account'}</span>
                  </button>
                </div>

                <div className="create-order-bank-footer">
                  <span>Reference: customer name / mobile number</span>
                  <button
                    type="button"
                    className={`create-order-copy ${copiedKey === 'details' ? 'is-copied' : ''}`}
                    onClick={() => copyValue('details', bankDetailsText)}
                  >
                    {copiedKey === 'details' ? <Check size={12} /> : <Copy size={12} />}
                    <span>{copiedKey === 'details' ? 'Copied!' : 'Copy all details'}</span>
                  </button>
                </div>
              </div>
            )}

            {isKoko && (
              <div className="create-order-bank create-order-koko">
                <div className="create-order-bank-head">
                  <span>Buy now, pay later · 3 instalments</span>
                </div>
                <div className="create-order-koko-grid">
                  <div>
                    <span className="create-order-bank-label">Order total incl. {KOKO_SURCHARGE_PERCENT}%</span>
                    <strong>{formatLKR(kokoCalc.grandTotal)}</strong>
                  </div>
                  <div>
                    <span className="create-order-bank-label">Each instalment</span>
                    <strong>{formatLKR(kokoCalc.instalmentAmount)}</strong>
                    <small>3 payments, first one due today</small>
                  </div>
                </div>
              </div>
            )}

            {form.paymentMethod === 'qr' && (
              <div className="create-order-bank create-order-qr">
                <div className="create-order-bank-head">
                  <Smartphone size={15} />
                  <span>National LankaQR instant transfer</span>
                  <span className="create-order-qr-badge">Zero fees · Instant</span>
                </div>

                <div className="create-order-qr-body">
                  <div className="create-order-qr-image">
                    <img
                      src="/QR/elvany_qr.jpeg"
                      alt="ELVANY Business LankaQR code"
                      onError={(e) => {
                        e.currentTarget.src = '/QR/WhatsApp Image 2026-08-31 at 13.16.57.jpeg';
                      }}
                    />
                    <a href="/QR/elvany_qr.jpeg" download="ELVANY_Payment_QR.jpeg" className="create-order-copy">
                      <Download size={12} />
                      <span>Save QR code</span>
                    </a>
                  </div>

                  <div className="create-order-qr-info">
                    <span className="create-order-bank-label">Total payable amount</span>
                    <strong className="create-order-qr-amount">{formatLKR(grandTotal)}</strong>
                    <button
                      type="button"
                      className={`create-order-copy ${copiedKey === 'amount' ? 'is-copied' : ''}`}
                      onClick={() => copyValue('amount', String(grandTotal))}
                    >
                      {copiedKey === 'amount' ? <Check size={12} /> : <Copy size={12} />}
                      <span>{copiedKey === 'amount' ? 'Amount copied!' : 'Copy exact amount'}</span>
                    </button>
                    <div className="create-order-qr-merchant">
                      Merchant: <strong>ELVANY WEAR</strong>
                      <br />
                      Accepted via any Sri Lankan banking or FinTech app.
                    </div>
                  </div>
                </div>

                <ol className="create-order-qr-steps">
                  <li>The customer scans the QR code in their banking or QR wallet app.</li>
                  <li>They enter the exact amount <strong>{formatLKR(grandTotal)}</strong> and confirm.</li>
                  <li>They send the payment screenshot. Verify it from the order details once it arrives.</li>
                </ol>
              </div>
            )}

            <p className="create-order-hint">
              {PAYMENT_HINTS[form.paymentMethod]}
            </p>
          </section>

          {/* Itemized bill */}
          <section className="create-order-bill" aria-label="Order bill">
            <div className="create-order-bill-head">
              <span>Bill summary</span>
              <span>{billItems.length} {billItems.length === 1 ? 'item' : 'items'}</span>
            </div>

            {billItems.length === 0 ? (
              <div className="create-order-bill-empty">No garments added yet.</div>
            ) : (
              <div className="create-order-bill-table-wrap">
                <table className="create-order-bill-table">
                  <thead>
                    <tr>
                      <th>Item</th>
                      <th className="num">Qty</th>
                      <th className="num">Unit</th>
                      <th className="num">Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {billItems.map((b) => (
                      <tr key={b.key}>
                        <td>
                          <div className="create-order-bill-name">{b.name}</div>
                          <div className="create-order-bill-meta">
                            <span className="admin-sku-tag">{b.sku}</span>
                            <span>{b.size} · {b.color}</span>
                          </div>
                        </td>
                        <td className="num">{b.qty}</td>
                        <td className="num">{formatLKR(b.unitPrice)}</td>
                        <td className="num is-amount">{formatLKR(b.lineTotal)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

          </section>

          {submitError && <div className="create-order-submit-error">{submitError}</div>}
        </div>

        {/* Totals stay pinned above the buttons, so they are visible without scrolling the bill */}
        <div className="create-order-totals-bar">
          {billItems.length > 0 && (
            <div className="create-order-price-list">
              {billItems.map((b) => (
                <div className="create-order-summary-row create-order-price-item" key={b.key}>
                  <span>
                    {b.name} · {b.size} / {b.color}
                    <span className="create-order-price-calc">
                      {' '}({b.qty} × {formatLKR(b.unitPrice)})
                    </span>
                  </span>
                  <span>{formatLKR(b.lineTotal)}</span>
                </div>
              ))}
            </div>
          )}
          <div className="create-order-summary-row">
            <span>Subtotal ({billItems.length} {billItems.length === 1 ? 'item' : 'items'})</span>
            <span>{formatLKR(subtotal)}</span>
          </div>
          {offerSavingsTotal > 0 && (
            <div className="create-order-summary-row is-discount">
              <span>Offer savings (already applied)</span>
              <span>-{formatLKR(offerSavingsTotal)}</span>
            </div>
          )}
          {voucherDiscount > 0 && (
            <div className="create-order-summary-row is-discount">
              <span>Voucher {appliedVoucher.code}</span>
              <span>-{formatLKR(voucherDiscount)}</span>
            </div>
          )}
          <div className="create-order-summary-row">
            <span>Delivery{deliveryFee === 0 && subtotal > 0 ? ' (complimentary)' : ''}</span>
            <span>{formatLKR(deliveryFee)}</span>
          </div>
          {isKoko && kokoSurchargeLKR > 0 && (
            <div className="create-order-summary-row">
              <span>Koko surcharge ({KOKO_SURCHARGE_PERCENT}%)</span>
              <span>{formatLKR(kokoSurchargeLKR)}</span>
            </div>
          )}
          <div className="create-order-summary-row is-total">
            <span>Total payable</span>
            <span>{formatLKR(grandTotal)}</span>
          </div>
        </div>

        <div className="admin-dialog-actions">
          <button type="button" className="btn-secondary-outline" onClick={onClose} disabled={isSubmitting} style={{ padding: '0.65rem 1.2rem', fontSize: '0.76rem' }}>
            CANCEL
          </button>
          <button
            type="submit"
            className="btn-primary-gold"
            disabled={isSubmitting}
            style={{ padding: '0.65rem 1.4rem', fontSize: '0.76rem', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 6 }}
          >
            {isSubmitting ? <Loader2 size={14} style={{ animation: 'spin 0.9s linear infinite' }} /> : null}
            <span>{isSubmitting ? 'CREATING…' : 'CREATE ORDER'}</span>
          </button>
        </div>
      </form>
    </div>
  );
};
