import React from 'react';
import { Plus, Power, Edit, Trash2, Tag, Check, Eye, EyeOff, Sparkles, Gift, Flame, ShoppingBag } from 'lucide-react';

export const OffersManager = ({ offers = [], products = [], onOpenModal, onToggleOfferStatus, onTogglePromotionsSection, onDeleteOffer }) => {
  const activeCount = offers.filter(o => o.isActive && o.showInPromotions !== false).length;

  return (
    <div className="admin-view-container">

      {/* Top Action Bar */}
      <div className="admin-action-bar">
        <div>
          <h2 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.4rem', color: '#121316', margin: 0, fontWeight: 600 }}>
            Per-Item Privileges & Offers Slideshow
          </h2>
          <p style={{ fontSize: '0.78rem', color: '#52545c', margin: '4px 0 0 0' }}>
            {activeCount > 0
              ? `Currently ${activeCount} item ${activeCount === 1 ? 'offer is' : 'offers are'} rotating in the interactive slideshow below the hero section.`
              : 'No active offers. The promotional section is automatically hidden from the storefront.'}
          </p>
        </div>

        <button
          type="button"
          className="btn-primary-gold"
          onClick={() => onOpenModal(null)}
          style={{ whiteSpace: 'nowrap' }}
        >
          <Plus size={15} />
          <span>CREATE ITEM OFFER</span>
        </button>
      </div>

      {/* Offers Cards Grid */}
      <div className="admin-reviews-grid">
        {offers.length === 0 ? (
          <div className="admin-card" style={{ padding: '3.5rem 2rem', textAlign: 'center', color: 'var(--text-light-muted)' }}>
            <Gift size={32} color="var(--gold-bright)" style={{ margin: '0 auto 1rem auto', opacity: 0.6 }} />
            <h3 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.2rem', color: '#121316', marginBottom: '0.5rem' }}>
              No Item Offers Configured
            </h3>
            <p style={{ fontSize: '0.84rem', color: '#52545c', maxWidth: '420px', margin: '0 auto 1.5rem auto' }}>
              Create your first per-item promotional offer to display in the interactive customer slideshow below the hero.
            </p>
            <button type="button" className="btn-primary-gold" onClick={() => onOpenModal(null)}>
              <Plus size={14} />
              <span>CREATE FIRST ITEM OFFER</span>
            </button>
          </div>
        ) : (
          offers.map((offer) => (
            <div
              key={offer.id}
              className={`admin-review-card ${offer.isActive ? 'featured' : ''}`}
              style={{
                borderLeft: offer.isActive ? '3px solid #8f6f32' : '1px solid #e8e2d8'
              }}
            >
              <div>
                {/* Header with Item Thumbnail */}
                <div style={{ display: 'flex', gap: '1rem', alignItems: 'center', marginBottom: '1rem' }}>
                  <img
                    src={offer.productImage || '/images/hero_tshirt.webp'}
                    alt={offer.productName}
                    style={{ width: '56px', height: '56px', objectFit: 'cover', borderRadius: '3px', backgroundColor: '#f5f1ea', border: '1px solid #e8e2d8' }}
                  />
                  <div style={{ flex: 1 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span className="admin-badge-gold" style={{ fontSize: '0.64rem' }}>
                        {offer.badge || 'PRIVILEGE'}
                      </span>

                      <button
                        type="button"
                        onClick={() => onTogglePromotionsSection(offer.id)}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '4px',
                          padding: '3px 8px',
                          borderRadius: '3px',
                          fontSize: '0.68rem',
                          fontWeight: 600,
                          cursor: 'pointer',
                          border: 'none',
                          backgroundColor: offer.showInPromotions !== false ? 'rgba(197, 160, 89, 0.15)' : '#fbf9f5',
                          color: offer.showInPromotions !== false ? '#8f6f32' : '#767982'
                        }}
                        title="Show or hide this offer in the storefront Promotions section only. Product discounts stay live."
                      >
                        {offer.showInPromotions !== false ? <Eye size={12} /> : <EyeOff size={12} />}
                        <span>{offer.showInPromotions !== false ? 'IN PROMOTIONS' : 'HIDDEN FROM PROMOTIONS'}</span>
                      </button>
                    </div>

                    <strong style={{ color: '#121316', fontSize: '0.88rem', display: 'block', marginTop: '3px' }}>
                      {offer.productName}
                    </strong>
                  </div>
                </div>

                <h3 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.15rem', color: '#121316', margin: '0 0 0.4rem 0', fontWeight: 600 }}>
                  {offer.title}
                </h3>

                <p style={{ fontSize: '0.82rem', color: '#52545c', lineHeight: 1.5, margin: '0 0 1rem 0' }}>
                  {offer.subtitle}
                </p>

                {/* Price & Scarcity Row */}
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.8rem', flexWrap: 'wrap', marginBottom: '1rem' }}>
                  <span style={{
                    fontFamily: 'var(--font-display)',
                    fontSize: '1.1rem',
                    fontWeight: 700,
                    color: '#8f6f32'
                  }}>
                    {typeof offer.offerPriceLKR === 'number' ? `LKR ${offer.offerPriceLKR.toLocaleString()}` : 'Price not set'}
                  </span>
                  {typeof offer.originalPriceLKR === 'number' && (
                    <span style={{ fontSize: '0.82rem', color: '#767982', textDecoration: 'line-through' }}>
                      LKR {offer.originalPriceLKR.toLocaleString()}
                    </span>
                  )}
                  {offer.discountTag && (
                    <span style={{ fontSize: '0.68rem', color: '#8f6f32', backgroundColor: 'rgba(197, 160, 89, 0.12)', border: '1px solid #d5cec2', padding: '2px 6px', borderRadius: '2px', fontWeight: 600 }}>
                      {offer.discountTag}
                    </span>
                  )}
                </div>


                {/* Scarcity Allocation Tracker & Red Line */}
                {(() => {
                  const remaining = typeof offer.remainingUnits === 'number' && offer.remainingUnits >= 0
                    ? Math.max(0, parseInt(offer.remainingUnits, 10))
                    : 12;

                  let sold = 0;
                  if (typeof offer.soldUnits === 'number' && offer.soldUnits >= 0) {
                    sold = parseInt(offer.soldUnits, 10);
                  } else if (typeof offer.totalAllocation === 'number' && offer.totalAllocation > remaining) {
                    sold = offer.totalAllocation - remaining;
                  } else {
                    sold = 13;
                  }

                  const effectiveTotal = Math.max(1, (typeof offer.totalAllocation === 'number' && offer.totalAllocation >= (sold + remaining))
                    ? offer.totalAllocation
                    : (sold + remaining));

                  let soldPercent = 0;
                  if (remaining === 0 && sold > 0) {
                    soldPercent = 100;
                  } else if (effectiveTotal > 0) {
                    const rawRatio = Math.round((sold / effectiveTotal) * 100);
                    // Show a sliver only once something has sold; 0 sold must read 0%
                    soldPercent = Math.min(remaining > 0 ? 98 : 100, Math.max(sold > 0 ? 4 : 0, rawRatio));
                  }

                  return (
                    <div style={{ marginTop: '0.8rem', padding: '0.7rem 0.9rem', background: '#fef2f2', border: '1px solid #fecaca', borderRadius: '3px' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.75rem', marginBottom: '0.4rem', flexWrap: 'wrap', gap: '0.4rem' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                          <Flame size={13} color="#ef4444" />
                          <span style={{ color: '#121316', fontWeight: 600 }}>
                            <strong style={{ color: '#dc2626' }}>{sold} sold</strong> • <strong style={{ color: '#121316' }}>{remaining} remaining</strong>
                          </span>
                        </div>
                        <span style={{ fontSize: '0.68rem', color: '#b91c1c', fontWeight: 700, background: '#fee2e2', padding: '2px 6px', borderRadius: '2px' }}>
                          {soldPercent}% Claimed
                        </span>
                      </div>
                      <div style={{ width: '100%', height: '4px', background: 'rgba(0,0,0,0.08)', borderRadius: '999px', overflow: 'hidden' }}>
                        <div style={{ width: `${soldPercent}%`, height: '100%', background: 'linear-gradient(90deg, #dc2626, #ef4444)' }} />
                      </div>
                    </div>
                  );
                })()}

                <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', fontSize: '0.74rem', color: 'var(--text-light-muted)', flexWrap: 'wrap', marginTop: '0.6rem' }}>
                  <span>Promo Code: <strong style={{ color: 'var(--gold-bright)', fontFamily: 'monospace' }}>{offer.code || 'ATELIERVIP'}</strong></span>
                </div>

                {/* Expiry Timer & Deactivation Badge */}
                {(() => {
                  const expiry = offer.endsAt || offer.expires_at || offer.expiresAt;
                  const remaining = typeof offer.remainingUnits === 'number' ? offer.remainingUnits : 12;
                  const isDepleted = remaining <= 0;

                  if (isDepleted) {
                    return (
                      <div style={{ marginTop: '0.6rem', display: 'inline-flex', alignItems: 'center', gap: '5px', fontSize: '0.7rem', padding: '4px 9px', borderRadius: '4px', backgroundColor: 'var(--status-danger-bg)', color: 'var(--status-danger-text)', border: '1px solid var(--status-danger-border)' }}>
                        <span>🔒 100% CLAIMED: All allocations claimed. Kept on storefront slideshow for viewing (purchasing closed).</span>
                      </div>
                    );
                  }

                  if (!expiry) return null;
                  const diff = new Date(expiry).getTime() - Date.now();
                  const isExpired = diff <= 0;
                  const days = Math.floor(diff / (1000 * 60 * 60 * 24));
                  const hours = Math.floor((diff % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
                  const mins = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));

                  return (
                    <div style={{ marginTop: '0.6rem', display: 'inline-flex', alignItems: 'center', gap: '5px', fontSize: '0.7rem', padding: '4px 9px', borderRadius: '4px', backgroundColor: isExpired ? 'var(--status-danger-bg)' : '#fdf8ee', color: isExpired ? 'var(--status-danger-text)' : 'var(--gold-bright)', border: isExpired ? '1px solid var(--status-danger-border)' : '1px solid var(--gold-border)' }}>
                      <span>{isExpired ? '⚠️ EXPIRED' : '⏳ ACTIVE TIMER:'}</span>
                      <span>
                        {isExpired
                          ? 'Auto-hidden from slideshow & discount deactivated storefront-wide'
                          : `${days > 0 ? `${days}d ` : ''}${hours}h ${mins}m remaining (Ends ${new Date(expiry).toLocaleDateString()})`}
                      </span>
                    </div>
                  );
                })()}
              </div>

              {/* Actions Footer */}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderTop: '1px solid var(--border-light)', paddingTop: '0.9rem', marginTop: '0.8rem' }}>
                <span style={{ fontSize: '0.72rem', color: 'var(--text-light-muted)' }}>
                  Interactive Add to Bag Enabled
                </span>


                <div style={{ display: 'flex', gap: '0.4rem' }}>
                  {onToggleOfferStatus && (
                    <button
                      type="button"
                      className="admin-icon-action-btn"
                      onClick={() => onToggleOfferStatus(offer.id)}
                      title={offer.isActive ? 'Disable this promotion' : 'Enable this promotion'}
                      style={{ color: offer.isActive ? 'var(--status-success-text)' : 'var(--status-danger-text)' }}
                    >
                      <Power size={14} />
                    </button>
                  )}
                  <button
                    type="button"
                    className="admin-icon-action-btn"
                    onClick={() => onOpenModal(offer)}
                    title="Edit Item Offer"
                  >
                    <Edit size={14} />
                  </button>
                  <button
                    type="button"
                    className="admin-icon-action-btn delete"
                    onClick={() => onDeleteOffer(offer.id)}
                    title="Delete Item Offer"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>

            </div>
          ))
        )}
      </div>

      {/* Apply Promotion: garments with no promotion yet */}
      {(() => {
        const taken = new Set(offers.filter(o => o.productId).map(o => String(o.productId)));
        const free = products.filter(p => !taken.has(String(p.id)) && p.is_active !== false && p.status !== 'Draft' && p.status !== 'Archived');
        if (free.length === 0) return null;
        return (
          <div className="admin-card" style={{ marginTop: '1.5rem', padding: '1.2rem 1.4rem' }}>
            <h3 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.1rem', color: '#121316', margin: '0 0 0.8rem 0', fontWeight: 600 }}>
              Apply Promotion to a Garment
            </h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
              {free.map(product => (
                <div key={product.id} style={{ display: 'flex', alignItems: 'center', gap: '0.9rem', justifyContent: 'space-between' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.8rem', minWidth: 0 }}>
                    <img
                      src={product.image || product.images?.[0] || '/images/hero_tshirt.webp'}
                      alt=""
                      style={{ width: '40px', height: '40px', objectFit: 'cover', borderRadius: '3px', border: '1px solid #e8e2d8' }}
                      onError={(e) => { e.target.src = '/images/hero_tshirt.webp'; }}
                    />
                    <div style={{ minWidth: 0 }}>
                      <strong style={{ fontSize: '0.84rem', color: '#121316', display: 'block' }}>{product.title || product.name}</strong>
                      <span style={{ fontSize: '0.72rem', color: '#767982' }}>
                        LKR {Number(product.originalPriceLKR || product.priceLKR || 0).toLocaleString()}
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn-primary-gold"
                    onClick={() => onOpenModal(null, product.id)}
                    style={{ whiteSpace: 'nowrap' }}
                  >
                    <Tag size={13} />
                    <span>APPLY PROMOTION</span>
                  </button>
                </div>
              ))}
            </div>
          </div>
        );
      })()}

    </div>
  );
};
