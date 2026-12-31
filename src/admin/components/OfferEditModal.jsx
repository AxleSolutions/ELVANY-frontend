import React, { useState, useEffect, useRef } from 'react';
import { X, Save, Sparkles, Tag, Gift, Percent, Image, DollarSign, Clock, Calendar, Flame } from 'lucide-react';

// Garment stock = sum of per-size inventory, falling back to the stored total
const getGarmentStock = (product) => {
  const sizes = product?.inventory && typeof product.inventory === 'object' ? Object.values(product.inventory) : [];
  if (sizes.length > 0) return sizes.reduce((sum, qty) => sum + (Number(qty) || 0), 0);
  return Number(product?.totalStock) || 0;
};

// Units sold since the offer was created, counted from live orders (cancelled orders excluded)
const countOfferSales = (orders, { productId, code, createdAt }) => {
  const since = createdAt ? new Date(createdAt).getTime() : NaN;
  if (Number.isNaN(since)) return null;
  let total = 0;
  (orders || []).forEach(order => {
    if (order.status === 'Cancelled') return;
    const placed = new Date(order.created_at || order.createdAt || 0).getTime();
    if (!(placed >= since)) return;
    (order.items || []).forEach(item => {
      const matchesProduct = productId && String(item.productId ?? item.id) === String(productId);
      const matchesCode = !productId && code && item.offerCode
        && String(item.offerCode).toUpperCase() === String(code).toUpperCase();
      if (matchesProduct || matchesCode) total += Number(item.quantity || item.qty || 1);
    });
  });
  return total;
};

// Remaining = allocation not yet sold, never more than the garment stock still on the shelf
const computeRemaining = (allocation, sold, garmentStock) => {
  const left = Math.max(0, allocation - sold);
  return garmentStock === null ? left : Math.min(left, garmentStock);
};

export const OfferEditModal = ({ isOpen, onClose, offer, onSave, products = [], offers = [], orders = [], presetProductId = null }) => {
  // Sold units are never typed in: they come from orders placed after the offer was created
  const getSoldUnits = (productId, code, currentFormData) => {
    if (!offer) return 0;
    const counted = countOfferSales(orders, { productId, code, createdAt: offer.createdAt || offer.created_at });
    return counted ?? Math.max(0, parseInt(currentFormData.soldUnits, 10) || 0);
  };
  // Kept in a ref so a background offers refresh can't reset the form mid-edit
  const offersRef = useRef(offers);
  offersRef.current = offers;
  const takenProductIds = (excludeOfferId) => new Set(
    (offersRef.current || [])
      .filter(o => o.productId && (!excludeOfferId || o.id !== excludeOfferId))
      .map(o => String(o.productId))
  );
  const [formData, setFormData] = useState({
    id: null,
    productId: null,
    productName: '',
    productImage: '/images/hero_tshirt.webp',
    badge: 'SPECIAL PRIVILEGE',
    title: '',
    subtitle: '',
    code: '',
    originalPriceLKR: 0,
    offerPriceLKR: 0,
    discountTag: 'SAVE LKR 3,000',
    soldUnits: 0,
    remainingUnits: 12,
    totalAllocation: 25,
    availableSizes: ['XS', 'S', 'M', 'L', 'XL', '2XL'],
    sizesText: 'XS, S, M, L, XL, 2XL',
    isActive: true,
    endsAt: null
  });

  const [durationDays, setDurationDays] = useState('2');
  const [customDateTime, setCustomDateTime] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    if (offer) {
      const sizesArray = Array.isArray(offer.availableSizes) 
        ? offer.availableSizes 
        : (offer.availableSizes ? [offer.availableSizes] : ['XS', 'S', 'M', 'L', 'XL', '2XL']);
      
      const existingEndsAt = offer.endsAt || offer.expires_at || offer.expiresAt || null;
      
      const remain = typeof offer.remainingUnits === 'number' && offer.remainingUnits >= 0
        ? parseInt(offer.remainingUnits, 10)
        : (offer.remaining_units !== undefined ? Math.max(0, parseInt(offer.remaining_units, 10) || 0) : 12);

      let sold = typeof offer.soldUnits === 'number' && offer.soldUnits >= 0
        ? parseInt(offer.soldUnits, 10)
        : (offer.sold_units !== undefined ? Math.max(0, parseInt(offer.sold_units, 10) || 0) : null);

      let total = typeof offer.totalAllocation === 'number' && offer.totalAllocation > 0
        ? parseInt(offer.totalAllocation, 10)
        : (offer.total_allocation ? Math.max(1, parseInt(offer.total_allocation, 10) || 1) : null);

      if (sold === null && total !== null) {
        sold = Math.max(0, total - remain);
      } else if (sold === null) {
        sold = 13;
      }

      if (total === null || total < (sold + remain)) {
        total = sold + remain;
      }

      setFormData({
        ...offer,
        productId: offer.productId || null,
        soldUnits: sold,
        remainingUnits: remain,
        totalAllocation: total,
        sizesText: sizesArray.join(', '),
        endsAt: existingEndsAt
      });

      if (existingEndsAt) {
        const diffHours = Math.max(1, Math.round((new Date(existingEndsAt).getTime() - Date.now()) / (1000 * 60 * 60)));
        const diffDays = Math.round(diffHours / 24);
        if ([1, 2, 3, 5, 7].includes(diffDays)) {
          setDurationDays(String(diffDays));
        } else {
          setDurationDays('custom');
          try {
            setCustomDateTime(new Date(existingEndsAt).toISOString().slice(0, 16));
          } catch {
            setCustomDateTime('');
          }
        }
      } else {
        setDurationDays('2');
      }
    } else {
      const taken = takenProductIds(null);
      const defaultProd = (presetProductId && products.find(p => String(p.id) === String(presetProductId)))
        || products.find(p => !taken.has(String(p.id))) || null;
      const defOrigPrice = defaultProd ? (defaultProd.originalPriceLKR || defaultProd.priceLKR || 0) : 0;
      const defOfferPrice = defaultProd ? Math.max(0, defOrigPrice - 3000) : 0;
      const defSizes = defaultProd?.sizes?.length > 0 ? defaultProd.sizes : ['XS', 'S', 'M', 'L', 'XL', '2XL'];
      const defaultExpiry = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString();

      setFormData({
        id: null,
        productId: defaultProd?.id || null,
        productName: defaultProd?.title || defaultProd?.name || 'The Signature Crewneck Tee',
        productImage: defaultProd?.image || defaultProd?.images?.[0] || '/images/hero_tshirt.webp',
        badge: 'SPECIAL PRIVILEGE',
        title: 'Signature Atelier Privilege Drop',
        subtitle: defaultProd?.subtitle || defaultProd?.description || 'Durable comfort knit finished with double-needle bound collar. Limited batch allocation.',
        code: `ELVANY-${Date.now().toString().slice(-6)}`,
        originalPriceLKR: defOrigPrice,
        offerPriceLKR: defOfferPrice,
        discountTag: `SAVE LKR ${(defOrigPrice - defOfferPrice).toLocaleString()}`,
        soldUnits: 0,
        remainingUnits: 12,
        totalAllocation: 25,
        availableSizes: defSizes,
        sizesText: defSizes.join(', '),
        isActive: true,
        endsAt: defaultExpiry
      });
      setDurationDays('2');
    }
  }, [offer, isOpen, products, presetProductId]);


  const handleSelectProduct = (selectedProductId) => {
    const selected = products.find(p => p.id === selectedProductId);
    if (!selected) return;
    if (takenProductIds(formData.id).has(String(selected.id))) {
      window.alert('This garment already has an offer. Edit that offer instead of creating another one.');
      return;
    }

    const origPrice = selected.originalPriceLKR || selected.priceLKR || 0;
    const offerPrice = Math.max(0, origPrice - 3000);
    const sizes = selected.sizes?.length > 0 ? selected.sizes : ['XS', 'S', 'M', 'L', 'XL', '2XL'];

    setFormData(prev => ({
      ...prev,
      productId: selected.id,
      productName: selected.title || selected.name,
      productImage: selected.image || selected.images?.[0] || prev.productImage,
      originalPriceLKR: origPrice,
      offerPriceLKR: offerPrice,
      discountTag: `SAVE LKR ${(origPrice - offerPrice).toLocaleString()}`,
      sizesText: sizes.join(', '),
      availableSizes: sizes,
      subtitle: prev.subtitle || selected.subtitle || selected.description || ''
    }));
  };


  if (!isOpen) return null;

  const handlePriceChange = (newOfferPrice, newOriginalPrice) => {
    const offerPrice = parseInt(newOfferPrice !== undefined ? newOfferPrice : formData.offerPriceLKR) || 0;
    const origPrice = parseInt(newOriginalPrice !== undefined ? newOriginalPrice : formData.originalPriceLKR) || 0;
    const diff = origPrice - offerPrice;

    setFormData(prev => ({
      ...prev,
      originalPriceLKR: origPrice,
      offerPriceLKR: offerPrice,
      discountTag: diff > 0 ? `SAVE LKR ${diff.toLocaleString()}` : 'SPECIAL ALLOCATION'
    }));
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!formData.title && !formData.productName) return;
    if (formData.productId && takenProductIds(formData.id).has(String(formData.productId))) {
      window.alert('This garment already has an offer. Edit that offer instead.');
      return;
    }
    if (!(Number(formData.originalPriceLKR) > 0) || !(Number(formData.offerPriceLKR) >= 0) || Number(formData.offerPriceLKR) > Number(formData.originalPriceLKR)) {
      window.alert('Enter an original price and a lower offer price before saving.');
      return;
    }

    // Parse comma separated sizes
    const parsedSizes = formData.sizesText
      ? formData.sizesText.split(',').map(s => s.trim()).filter(Boolean)
      : ['XS', 'S', 'M', 'L', 'XL', '2XL'];

    let computedEndsAt = formData.endsAt;
    if (durationDays === 'custom' && customDateTime) {
      computedEndsAt = new Date(customDateTime).toISOString();
    } else if (durationDays && durationDays !== 'custom') {
      const days = parseInt(durationDays, 10) || 2;
      computedEndsAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();
    }

    const sold = getSoldUnits(formData.productId, formData.code, formData);
    const allocation = Math.max(0, parseInt(formData.totalAllocation, 10) || 0);
    const linkedProduct = formData.productId ? products.find(p => String(p.id) === String(formData.productId)) : null;
    const garmentStock = linkedProduct ? getGarmentStock(linkedProduct) : null;
    if (allocation < 1 || allocation < sold) {
      window.alert(`Allocation must be at least 1 unit and cannot be below the ${sold} units already sold.`);
      return;
    }
    if (garmentStock !== null && allocation > garmentStock) {
      window.alert(`Only ${garmentStock} units are available in stock for this garment.`);
      return;
    }
    const remain = computeRemaining(allocation, sold, garmentStock);
    const totalAlloc = allocation;

    const finalOffer = {
      ...formData,
      productName: formData.productName || formData.title,
      availableSizes: parsedSizes,
      totalAllocation: totalAlloc,
      remainingUnits: remain,
      soldUnits: sold,
      endsAt: computedEndsAt,
      expires_at: computedEndsAt,
      expiresAt: computedEndsAt
    };

    onSave(finalOffer);
    onClose();
  };


  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div 
        className="admin-edit-dialog"
        style={{ maxWidth: '720px' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="admin-dialog-header">
          <div>
            <div className="admin-dialog-subtitle">CUSTOM PROMOTIONAL PRIVILEGE</div>
            <h2 className="admin-dialog-title">
              {offer ? `Edit Privilege: ${offer.title || offer.productName}` : 'Create Custom Privilege Offer'}
            </h2>
          </div>
          <button className="admin-close-btn" onClick={onClose}>
            <X size={20} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="admin-dialog-form">
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.2rem' }}>
            
            {/* Link to Catalog Product */}
            {products.length > 0 && (
              <div className="form-group">
                <label className="form-label" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span>Link with Catalog Garment</span>
                  <span style={{ fontSize: '0.68rem', color: 'var(--gold-bright)' }}>Auto-syncs live stock & price</span>
                </label>
                <select
                  value={formData.productId || ''}
                  onChange={(e) => handleSelectProduct(e.target.value)}
                  className="form-input admin-input"
                  style={{ cursor: 'pointer' }}
                >
                  <option value="">-- Custom Atelier Offer --</option>
                  {products.map(p => (
                    <option key={p.id} value={p.id} disabled={takenProductIds(formData.id).has(String(p.id))}>
                      {takenProductIds(formData.id).has(String(p.id)) ? '[Offer exists] ' : ''}{p.title || p.name} (LKR {(p.originalPriceLKR || p.priceLKR || 0).toLocaleString()})
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Custom Item / Privilege Name */}
            <div className="form-group">
              <label className="form-label">Garment / Privilege Item Name</label>
              <input
                type="text"
                required
                placeholder="e.g. The Signature Crewneck Tee"
                value={formData.productName}
                onChange={(e) => setFormData({ ...formData, productName: e.target.value })}
                className="form-input admin-input"
              />
            </div>

            {/* Custom Image URL */}
            <div className="form-group">
              <label className="form-label">Garment / Showcase Image URL</label>
              <div style={{ display: 'flex', gap: '12px', alignItems: 'center' }}>
                <input
                  type="text"
                  required
                  placeholder="/images/hero_tshirt.webp or Cloudinary Image URL"
                  value={formData.productImage}
                  onChange={(e) => setFormData({ ...formData, productImage: e.target.value })}
                  className="form-input admin-input"
                  style={{ flex: 1 }}
                />
                {formData.productImage && (
                  <img 
                    src={formData.productImage} 
                    alt="Preview" 
                    style={{ width: '42px', height: '42px', objectFit: 'cover', borderRadius: '3px', border: '1px solid #d5cec2', backgroundColor: '#f5f1ea' }}
                    onError={(e) => { e.target.src = '/images/hero_tshirt.webp'; }}
                  />
                )}
              </div>
            </div>

            <div className="form-row-2col">
              <div className="form-group">
                <label className="form-label">Privilege Badge Tag</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. SPECIAL PRIVILEGE"
                  value={formData.badge}
                  onChange={(e) => setFormData({ ...formData, badge: e.target.value })}
                  className="form-input admin-input"
                />
              </div>

              <div className="form-group">
                <label className="form-label">Promo Voucher Code</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. HEAVY280"
                  value={formData.code}
                  onChange={(e) => setFormData({ ...formData, code: e.target.value.toUpperCase() })}
                  className="form-input admin-input"
                  style={{ textTransform: 'uppercase', fontFamily: 'monospace' }}
                />
              </div>
            </div>

            <div className="form-group">
              <label className="form-label">Offer Headline Title</label>
              <input
                type="text"
                required
                placeholder="e.g. Signature Crewneck Edition"
                value={formData.title}
                onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                className="form-input admin-input"
              />
            </div>

            <div className="form-group">
              <label className="form-label">Offer Description & Silhouette Notes</label>
              <textarea
                rows={3}
                required
                placeholder="e.g. Durable comfort knit with double-needle bound non-sag collar. Claim your private allocation."
                value={formData.subtitle}
                onChange={(e) => setFormData({ ...formData, subtitle: e.target.value })}
                className="form-input admin-input"
              />
            </div>

            {/* Price Markdown Row - 100% Free Custom Prices */}
            <div className="form-row-2col">
              <div className="form-group">
                <label className="form-label">Original Retail Price (LKR)</label>
                <input
                  type="number"
                  required
                  value={formData.originalPriceLKR}
                  onChange={(e) => handlePriceChange(undefined, e.target.value)}
                  className="form-input admin-input"
                />
              </div>

              <div className="form-group">
                <label className="form-label">Promotional Offer Price (LKR)</label>
                <input
                  type="number"
                  required
                  value={formData.offerPriceLKR}
                  onChange={(e) => handlePriceChange(e.target.value, undefined)}
                  className="form-input admin-input"
                  style={{ color: 'var(--gold-bright)', fontWeight: 700 }}
                />
              </div>
            </div>

            {/* Scarcity / Units Allocation: garment stock -> allocation -> sold -> remaining (auto) */}
            {(() => {
              const linkedProduct = formData.productId
                ? products.find(p => String(p.id) === String(formData.productId))
                : null;
              const garmentStock = linkedProduct ? getGarmentStock(linkedProduct) : null;
              const sold = getSoldUnits(formData.productId, formData.code, formData);
              const allocation = Math.max(0, parseInt(formData.totalAllocation, 10) || 0);
              const maxAllocation = garmentStock;
              const overAllocated = maxAllocation !== null && allocation > maxAllocation;
              const remaining = computeRemaining(allocation, sold, garmentStock);
              const valueBoxStyle = {
                fontWeight: 600,
                color: '#121316',
                padding: '0.5rem 0.7rem',
                border: '1px solid var(--border-dark)',
                borderRadius: '2px',
                minHeight: '2.4rem',
                display: 'flex',
                alignItems: 'center'
              };
              const hintStyle = { fontSize: '0.7rem', marginTop: '4px' };

              return (
                <div style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
                  gap: '1rem',
                  backgroundColor: 'rgba(255, 255, 255, 0.02)',
                  border: '1px solid var(--border-dark)',
                  padding: '1rem',
                  borderRadius: '2px'
                }}>
                  {/* 1. Available garment stock */}
                  <div className="form-group" style={{ margin: 0 }}>
                    <label className="form-label" style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span>Garment Stock Available</span>
                      <span style={{ fontSize: '0.68rem', color: 'var(--gold-bright)' }}>Live stock</span>
                    </label>
                    <div style={valueBoxStyle}>
                      {linkedProduct ? `${garmentStock} units in stock` : 'No garment linked'}
                    </div>
                    {!linkedProduct && (
                      <div style={{ ...hintStyle, color: '#767982' }}>Link a catalog garment to allocate from its stock</div>
                    )}
                  </div>

                  {/* 2. Units allocated to this offer */}
                  <div className="form-group" style={{ margin: 0 }}>
                    <label className="form-label" style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span>Allocate to Offer</span>
                      <span style={{ fontSize: '0.68rem', color: '#767982' }}>Units set aside</span>
                    </label>
                    <input
                      type="number"
                      min="1"
                      max={maxAllocation ?? 500}
                      value={formData.totalAllocation}
                      onChange={(e) => {
                        const next = Math.max(0, parseInt(e.target.value, 10) || 0);
                        setFormData(prev => ({
                          ...prev,
                          totalAllocation: next,
                          remainingUnits: computeRemaining(next, getSoldUnits(prev.productId, prev.code, prev), garmentStock)
                        }));
                      }}
                      className="form-input admin-input"
                      style={{ color: overAllocated ? '#dc2626' : '#121316', fontWeight: 600 }}
                    />
                    {maxAllocation !== null && (
                      <div style={{ ...hintStyle, color: overAllocated ? '#dc2626' : '#767982' }}>
                        {overAllocated
                          ? `Cannot exceed available stock (${maxAllocation})`
                          : `Max ${maxAllocation} (available stock)`}
                      </div>
                    )}
                  </div>

                  {/* 3. Units sold: automatic, from orders placed after the offer was created */}
                  <div className="form-group" style={{ margin: 0 }}>
                    <label className="form-label" style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span>Units Already Sold</span>
                      <span style={{ fontSize: '0.68rem', color: '#f87171' }}>🔥 Automatic</span>
                    </label>
                    <div style={{ ...valueBoxStyle, color: '#dc2626' }}>
                      {sold} sold
                    </div>
                    <div style={{ ...hintStyle, color: '#767982' }}>
                      {offer ? 'Counted from orders placed since this offer was created' : 'Starts at 0 once the offer is live'}
                    </div>
                  </div>

                  {/* 4. Remaining: automatic */}
                  <div className="form-group" style={{ margin: 0 }}>
                    <label className="form-label" style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span>Units Remaining</span>
                      <span style={{ fontSize: '0.68rem', color: 'var(--gold-bright)' }}>Automatic</span>
                    </label>
                    <div style={{ ...valueBoxStyle, color: remaining === 0 ? '#dc2626' : '#121316' }}>
                      {remaining} units
                    </div>
                    <div style={{ ...hintStyle, color: '#767982' }}>
                      {remaining === 0
                        ? 'Allocation used up: offer ends'
                        : linkedProduct
                          ? 'Allocation minus sold, capped by garment stock'
                          : 'Allocation minus sold'}
                    </div>
                  </div>
                </div>
              );
            })()}

            {/* Live Storefront Red Line Scarcity Preview */}
            {(() => {
              const previewSold = getSoldUnits(formData.productId, formData.code, formData);
              const previewRemain = Math.max(0, parseInt(formData.remainingUnits !== undefined ? formData.remainingUnits : 0, 10));
              const previewTotal = Math.max(1, Math.max(parseInt(formData.totalAllocation, 10) || 1, previewSold + previewRemain));
              
              let previewPercent = 0;
              if (previewRemain === 0 && previewSold > 0) {
                previewPercent = 100;
              } else if (previewTotal > 0) {
                const rawRatio = Math.round((previewSold / previewTotal) * 100);
                previewPercent = Math.min(previewRemain > 0 ? 98 : 100, Math.max(previewSold > 0 ? 4 : 0, rawRatio));
              }

              return (
                <div style={{
                  padding: '0.85rem 1.1rem',
                  background: '#fef2f2',
                  border: '1px solid #fecaca',
                  borderRadius: '3px',
                  marginTop: '-0.3rem',
                  marginBottom: '0.4rem'
                }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.45rem', fontSize: '0.78rem', flexWrap: 'wrap', gap: '0.4rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <Flame size={14} color="#ef4444" style={{ filter: 'drop-shadow(0 0 5px rgba(239, 68, 68, 0.6))' }} />
                      <span style={{ color: '#121316', fontWeight: 600 }}>
                        Storefront Live Red Line: <strong style={{ color: '#dc2626' }}>{previewSold} sold</strong> • <strong style={{ color: '#121316' }}>{previewRemain} remaining</strong>
                        <span style={{ color: '#767982', marginLeft: '6px', fontSize: '0.72rem' }}>({previewTotal} total batch)</span>
                      </span>
                    </div>
                    <span style={{
                      fontSize: '0.68rem',
                      fontWeight: 700,
                      color: '#b91c1c',
                      letterSpacing: '0.06em',
                      textTransform: 'uppercase',
                      background: '#fee2e2',
                      padding: '2px 7px',
                      borderRadius: '2px',
                      border: '1px solid rgba(239, 68, 68, 0.3)'
                    }}>
                      {previewPercent}% Claimed
                    </span>
                  </div>

                  <div style={{
                    width: '100%',
                    height: '5px',
                    backgroundColor: 'rgba(0, 0, 0, 0.08)',
                    borderRadius: '999px',
                    overflow: 'hidden'
                  }}>
                    <div style={{
                      width: `${previewPercent}%`,
                      height: '100%',
                      background: 'linear-gradient(90deg, #dc2626 0%, #ef4444 70%, #f87171 100%)',
                      borderRadius: '999px',
                      boxShadow: '0 0 10px rgba(239, 68, 68, 0.7)',
                      transition: 'width 0.3s ease'
                    }} />
                  </div>
                </div>
              );
            })()}

            {/* Sizes Specification */}
            <div className="form-group">
              <label className="form-label">Available Sizes (Comma Separated)</label>
              <input
                type="text"
                placeholder="XS, S, M, L, XL, 2XL"
                value={formData.sizesText}
                onChange={(e) => setFormData({ ...formData, sizesText: e.target.value })}
                className="form-input admin-input"
              />
            </div>

            {/* Offer Timer Duration / Auto-Expiry Configurator */}
            <div className="form-group" style={{ backgroundColor: 'rgba(197, 160, 89, 0.04)', border: '1px solid var(--gold-border)', padding: '1.2rem', borderRadius: '2px' }}>
              <label className="form-label" style={{ display: 'flex', alignItems: 'center', gap: '6px', color: 'var(--gold-bright)', marginBottom: '0.6rem' }}>
                <Clock size={14} />
                <span>OFFER DURATION & AUTO-EXPIRY TIMER</span>
              </label>
              <p style={{ fontSize: '0.74rem', color: 'var(--text-light-muted)', margin: '0 0 0.8rem 0' }}>
                Set how long this promotional offer remains live on the client storefront. When time expires, this offer item automatically disappears from client view.
              </p>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(90px, 1fr))', gap: '0.5rem', marginBottom: '0.8rem' }}>
                {[
                  { label: '1 Day (24h)', val: '1' },
                  { label: '2 Days (48h)', val: '2' },
                  { label: '3 Days (72h)', val: '3' },
                  { label: '5 Days', val: '5' },
                  { label: '7 Days', val: '7' },
                  { label: 'Custom Date', val: 'custom' }
                ].map((opt) => (
                  <button
                    key={opt.val}
                    type="button"
                    onClick={() => setDurationDays(opt.val)}
                    style={{
                      padding: '0.5rem',
                      fontSize: '0.72rem',
                      fontWeight: 600,
                      borderRadius: '2px',
                      cursor: 'pointer',
                      border: durationDays === opt.val ? '1px solid var(--gold-bright)' : '1px solid var(--border-dark)',
                      backgroundColor: durationDays === opt.val ? 'rgba(143, 111, 50, 0.12)' : '#ffffff',
                      color: durationDays === opt.val ? 'var(--gold-bright)' : 'var(--text-light-secondary)',
                      transition: 'all 0.15s ease'
                    }}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              {durationDays === 'custom' && (
                <div style={{ marginTop: '0.8rem' }}>
                  <label className="form-label" style={{ fontSize: '0.72rem' }}>Exact Target Expiration (Local Date & Time)</label>
                  <input
                    type="datetime-local"
                    required
                    value={customDateTime}
                    onChange={(e) => setCustomDateTime(e.target.value)}
                    className="form-input admin-input"
                    style={{ backgroundColor: '#ffffff', color: '#121316', border: '1px solid #d5cec2' }}
                  />
                </div>
              )}

              <div style={{ fontSize: '0.74rem', color: 'var(--gold-bright)', marginTop: '0.5rem', display: 'flex', alignItems: 'center', gap: '5px' }}>
                <Sparkles size={12} />
                <span>
                  {durationDays === 'custom' && customDateTime
                    ? `Expires on: ${new Date(customDateTime).toLocaleString()}`
                    : `Active for ${durationDays} Day${durationDays === '1' ? '' : 's'} (Target expiry: ${new Date(Date.now() + (parseInt(durationDays, 10) || 2) * 24 * 60 * 60 * 1000).toLocaleString()})`}
                </span>
              </div>
            </div>

            {/* Visibility Toggle */}
            <div className="form-group">
              <label className="form-label">Visibility in Homepage Slideshow</label>
              <select
                value={formData.isActive ? 'active' : 'inactive'}
                onChange={(e) => setFormData({ ...formData, isActive: e.target.value === 'active' })}
                className="form-input admin-input"
              >
                <option value="active">Active (Visible in Slide Show)</option>
                <option value="inactive">Inactive (Hidden)</option>
              </select>
            </div>

          </div>

          <div className="admin-dialog-actions" style={{ marginTop: '1.8rem' }}>
            <button type="button" className="btn-secondary-outline" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn-primary-gold">
              <Save size={15} />
              <span>SAVE PRIVILEGE OFFER</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

