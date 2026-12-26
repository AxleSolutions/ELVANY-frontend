import React from 'react';
import { ArrowRight, Eye, ShoppingBag, Check, Ruler, Loader2, Bell } from 'lucide-react';
import { isOfferActive } from '../services/dbService';

export const FeaturedTees = ({
  products = [],
  offers = [],
  isLoading = false,
  loggedInUser,
  userProfile,
  onSelectProduct,
  onAddToCart,
  addedItemId,
  onExploreCollection
}) => {
  // If products are not available in catalog, completely hide the entire section (no mock data)
  if (!isLoading && (!products || !Array.isArray(products) || products.length === 0)) {
    return null;
  }

  const isLoggedIn = Boolean(loggedInUser || userProfile?.email);
  const rawProfileSize = userProfile?.savedSize || localStorage.getItem('elvany_saved_size') || 'M';
  const userProfileSize = (typeof rawProfileSize === 'string' ? rawProfileSize.replace(/\s*\([^)]*\)\s*\d*/g, '').trim() : rawProfileSize) || 'M';

  const formatLKR = (val) => {
    return `LKR ${val.toLocaleString()}`;
  };

  // Limit curated capsule to one row (4 items) on homepage
  const displayedProducts = (products || []).slice(0, 4);

  return (
    <section className="featured-tees-section" style={{ padding: '5.5rem 0 4rem 0', backgroundColor: 'var(--bg-cream)', color: 'var(--text-dark-primary)' }}>
      <div className="container">
        {/* Section Header */}
        <div className="section-header-row" style={{ marginBottom: '3rem', borderBottom: '1px solid rgba(0, 0, 0, 0.08)' }}>
          <div>
            <div className="section-tag" style={{ color: 'var(--gold-dark)' }}>CURATED CAPSULE</div>
            <h2 className="section-main-title" style={{ color: 'var(--text-dark-primary)' }}>Signature T-Shirt Editions</h2>
          </div>
          <button
            className="section-action-link"
            onClick={onExploreCollection}
            style={{ color: '#121316', borderColor: 'rgba(0, 0, 0, 0.2)' }}
          >
            <span>VIEW ALL EDITIONS</span>
            <ArrowRight size={14} />
          </button>
        </div>

        {/* 4-Column Product Grid */}
        <div className="products-grid">

          {isLoading ? (
            /* Luxury Skeleton Cards */
            [1, 2, 3, 4].map((i) => (
              <div
                key={i}
                className="product-card"
                style={{
                  backgroundColor: '#ffffff',
                  border: '1px solid rgba(0, 0, 0, 0.08)',
                  minHeight: '400px',
                  display: 'flex',
                  flexDirection: 'column',
                  borderRadius: '2px',
                  overflow: 'hidden'
                }}
              >
                <div style={{
                  flex: 1,
                  backgroundColor: 'rgba(0, 0, 0, 0.03)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  minHeight: '280px'
                }}>
                  <Loader2 size={24} className="spin-animation" color="var(--gold-border)" />
                </div>
                <div style={{ padding: '1.2rem 1rem' }}>
                  <div style={{ height: '16px', width: '70%', backgroundColor: 'rgba(0, 0, 0, 0.06)', borderRadius: '2px', marginBottom: '8px' }} />
                  <div style={{ height: '12px', width: '40%', backgroundColor: 'rgba(197, 160, 89, 0.2)', borderRadius: '2px', marginBottom: '12px' }} />
                  <div style={{ height: '10px', width: '90%', backgroundColor: 'rgba(0, 0, 0, 0.04)', borderRadius: '2px' }} />
                </div>
              </div>
            ))
          ) : products.length === 0 ? (
            <div style={{ gridColumn: '1 / -1', textAlign: 'center', padding: '4rem 1rem', color: 'var(--text-dark-muted)' }}>
              <div style={{ fontFamily: 'var(--font-display)', color: 'var(--gold-dark)', marginBottom: '6px' }}>NO CAPSULE EDITIONS PUBLISHED</div>
              <p style={{ fontSize: '0.82rem' }}>New architectural silhouettes are being crafted in the atelier.</p>
            </div>
          ) : (
            displayedProducts.map((product) => {
              const isJustAdded = addedItemId === product.id;
              const isOutOfStock = product.status === 'Sold Out' ||
                product.status === 'Archived' ||
                product.status === 'Out of Stock' ||
                product.isOutOfStock === true ||
                product.inStock === false ||
                product.totalStock === 0 ||
                (product.inventory && Object.keys(product.inventory).length > 0 && Object.values(product.inventory).every(v => Number(v) <= 0));

              const activeOffer = (offers || []).find(
                (o) => isOfferActive(o) && (
                  (o.productId && (String(o.productId) === String(product.id) || String(o.productId) === String(product.slug))) ||
                  (o.productName && (product.name || product.title) && o.productName.trim().toLowerCase() === (product.name || product.title).trim().toLowerCase())
                )
              );

              const hasOffer = Boolean(activeOffer);
              const originalPrice = parseFloat(
                product.originalPriceLKR ||
                product.original_price_lkr ||
                product.base_price_lkr ||
                product.priceLKR ||
                product.price ||
                1650
              );
              const offerPrice = activeOffer ? activeOffer.offerPriceLKR : null;

              const isDiscounted = Boolean(hasOffer && offerPrice && Number(offerPrice) < Number(originalPrice));
              const savings = isDiscounted ? (Number(originalPrice) - Number(offerPrice)) : 0;
              const discountPercent = isDiscounted && originalPrice > 0 ? Math.round((savings / originalPrice) * 100) : 0;
              const badgeLabel = activeOffer?.badge || product.badge || 'SPECIAL OFFER';

              const productToAdd = isDiscounted
                ? { ...product, priceLKR: offerPrice, price: offerPrice, originalPriceLKR: originalPrice, isOfferApplied: true, offerCode: activeOffer?.code }
                : { ...product, priceLKR: originalPrice, price: originalPrice, isOfferApplied: false };

              return (
                <article
                  key={product.id}
                  className="product-card"
                  onClick={() => onSelectProduct(product)}
                  style={{
                    cursor: 'pointer',
                    backgroundColor: '#ffffff',
                    border: '1px solid rgba(0, 0, 0, 0.08)',
                    boxShadow: '0 4px 20px rgba(0, 0, 0, 0.04)',
                    opacity: isOutOfStock ? 0.75 : 1
                  }}
                >
                  <div className="product-image-wrap" style={{ aspectRatio: '3/4', backgroundColor: '#f1ede6' }}>
                    {isOutOfStock ? (
                      <span className="product-badge" style={{ backgroundColor: 'rgba(239,68,68,0.9)', color: '#ffffff', border: '1px solid #ef4444' }}>
                        OUT OF STOCK
                      </span>
                    ) : product.badge && product.badge !== 'ATELIER LAUNCH PRIVILEGE' ? (
                      <span className="product-badge">{product.badge}</span>
                    ) : null}

                    {/* Offer Discount Saving Pill */}
                    {isDiscounted && savings > 0 && !isOutOfStock && (
                      <span
                        style={{
                          position: 'absolute',
                          top: '12px',
                          right: '12px',
                          backgroundColor: '#b91c1c',
                          color: '#ffffff',
                          fontSize: '0.68rem',
                          fontWeight: 700,
                          padding: '3px 7px',
                          borderRadius: '2px',
                          letterSpacing: '0.04em',
                          zIndex: 3,
                          boxShadow: '0 2px 6px rgba(0,0,0,0.5)'
                        }}
                      >
                        SAVE LKR {savings.toLocaleString()}
                      </span>
                    )}

                    <img
                      src={product.image || '/images/hero_tshirt.webp'}
                      alt={product.name || product.title}
                      className="product-card-img"
                      loading="eager"
                      decoding="async"
                      onError={(e) => { e.target.src = '/images/hero_tshirt.webp'; }}
                    />

                    {/* Hover Quick Actions */}
                    <div className="product-quick-actions" onClick={(e) => e.stopPropagation()}>
                      <button
                        className="btn-quick-view"
                        onClick={() => onSelectProduct(product)}
                        title="Inspect piece details"
                      >
                        <Eye size={13} />
                        <span>VIEW PIECE</span>
                      </button>
                      {isLoggedIn ? (
                        <button
                          className="btn-quick-add"
                          onClick={(e) => {
                            e.stopPropagation();
                            if (isOutOfStock) {
                              onSelectProduct(product);
                              return;
                            }
                            onAddToCart(productToAdd, userProfileSize);
                          }}
                          style={{
                            backgroundColor: isOutOfStock ? 'rgba(197, 160, 89, 0.15)' : undefined,
                            border: isOutOfStock ? '1px solid var(--gold-bright)' : undefined,
                            color: isOutOfStock ? 'var(--gold-bright)' : undefined,
                            cursor: 'pointer'
                          }}
                          title={isOutOfStock ? 'Garment out of stock — Click to request atelier re-issue' : `Add to bag in your profile size (${userProfileSize})`}
                        >
                          {isOutOfStock ? (
                            <>
                              <Bell size={13} />
                              <span>RE-ISSUE</span>
                            </>
                          ) : isJustAdded ? (
                            <>
                              <Check size={13} />
                              <span>ADDED</span>
                            </>
                          ) : (
                            <>
                              <ShoppingBag size={13} />
                              <span>BAG ({userProfileSize.split(' ')[0]})</span>
                            </>
                          )}
                        </button>
                      ) : (
                        <button
                          className="btn-quick-add"
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectProduct(product);
                          }}
                          style={{
                            backgroundColor: isOutOfStock ? 'rgba(197, 160, 89, 0.15)' : undefined,
                            border: isOutOfStock ? '1px solid var(--gold-bright)' : undefined,
                            color: isOutOfStock ? 'var(--gold-bright)' : undefined,
                            cursor: 'pointer'
                          }}
                          title={isOutOfStock ? 'Garment out of stock — Click to request atelier re-issue' : 'Inspect piece & select your size'}
                        >
                          {isOutOfStock ? (
                            <>
                              <Bell size={13} />
                              <span>RE-ISSUE</span>
                            </>
                          ) : (
                            <>
                              <Ruler size={13} />
                              <span>SELECT SIZE</span>
                            </>
                          )}
                        </button>
                      )}
                    </div>
                  </div>



                  <div className="product-info" style={{ padding: '1.2rem 1rem', backgroundColor: '#ffffff' }}>
                    <div>
                      <div className="product-title-row">
                        <h3 className="product-name" style={{ color: '#121316', fontSize: '1.1rem' }}>{product.name || product.title}</h3>
                        {isDiscounted ? (
                          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '2px', flexShrink: 0 }}>
                            <div className="product-price" style={{ color: '#dc2626', fontWeight: 800, fontSize: '1.05rem', letterSpacing: '0.02em' }}>
                              {formatLKR(Number(offerPrice))}
                            </div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                              <span style={{ fontSize: '0.78rem', color: '#9ca3af', textDecoration: 'line-through', opacity: 0.8 }}>
                                {formatLKR(originalPrice)}
                              </span>
                              {discountPercent > 0 && (
                                <span style={{ fontSize: '0.7rem', color: '#ef4444', fontWeight: 700 }}>
                                  ({discountPercent}% OFF)
                                </span>
                              )}
                            </div>
                          </div>
                        ) : (
                          <div className="product-price" style={{ color: '#121316', fontWeight: 700 }}>{formatLKR(originalPrice)}</div>
                        )}
                      </div>
                      <p className="product-tagline" style={{ color: '#575960' }}>{product.tagline || product.subtitle}</p>
                    </div>

                    <div className="product-meta-row" style={{ marginTop: '0.8rem', color: '#6b7280', borderTop: '1px solid rgba(0, 0, 0, 0.06)' }}>
                      <span>{product.color || 'Onyx Black'}</span>
                      <div className="color-dots">
                        {(product.colorsAvailable || (product.colors ? product.colors.map(c => c.hex) : ['#141518'])).map((hex, idx) => (
                          <div
                            key={idx}
                            className="color-dot"
                            style={{ backgroundColor: hex }}
                          />
                        ))}
                      </div>
                    </div>
                  </div>
                </article>
              );
            })
          )}
        </div>
      </div>
    </section>
  );
};

