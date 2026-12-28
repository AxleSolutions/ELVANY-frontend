import { COURIER } from '../config/siteContent';
import React, { useState, useEffect, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Home, ArrowLeft, Search, Truck, MapPin, CreditCard, Tag, ExternalLink, Check, Loader2, X } from 'lucide-react';
import { trackOrderByCode } from '../services/dbService';

// Progress steps shown for a normal (not cancelled / rejected) order
const PROGRESS_STEPS = ['Order Placed', 'Payment Verified', 'In Production', 'Shipped', 'Delivered'];

const normalizeOrderId = (value) => {
  const cleaned = String(value || '').trim().replace(/^#/, '').replace(/\s+/g, '').toUpperCase();
  // Customers may type only the digits (12345): add the ELV- prefix
  if (/^\d{3,}$/.test(cleaned)) return `ELV-${cleaned}`;
  return cleaned;
};

const getStepIndex = (status) => {
  const s = (status || '').toLowerCase();
  if (s.includes('delivered')) return 4;
  if (s.includes('shipped') || s.includes('transit')) return 3;
  if (s.includes('production') || s.includes('packed')) return 2;
  if (s.includes('verified') || s.includes('processing')) return 1;
  return 0;
};

const labelStyle = { fontSize: '0.68rem', color: '#62646c', textTransform: 'uppercase', letterSpacing: '0.06em', display: 'block', marginBottom: '4px' };
const cardStyle = { backgroundColor: '#fcfaf6', border: '1px solid #e5dfd5', borderRadius: '3px', padding: '1rem 1.2rem', marginBottom: '1.2rem' };

export const TrackOrderPage = () => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const [orderIdInput, setOrderIdInput] = useState(searchParams.get('orderId') || '');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  const [order, setOrder] = useState(null);
  const requestRef = useRef(0);

  const lookupOrder = async (rawValue) => {
    const code = normalizeOrderId(rawValue);
    if (!code) {
      setError('Please enter your order ID (invoice number).');
      return;
    }

    const requestId = ++requestRef.current;
    setIsLoading(true);
    setError('');
    setOrder(null);
    setOrderIdInput(code);

    try {
      const found = await trackOrderByCode(code);
      if (requestId !== requestRef.current) return;
      setOrder(found);
      setSearchParams({ orderId: found.orderId || code }, { replace: true });
    } catch (err) {
      if (requestId !== requestRef.current) return;
      setError(err?.message || 'We could not look up that order. Please try again.');
    } finally {
      if (requestId === requestRef.current) setIsLoading(false);
    }
  };

  // Support links like /track-order?orderId=ELV-12345
  useEffect(() => {
    const fromLink = searchParams.get('orderId');
    if (fromLink) lookupOrder(fromLink);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSubmit = (e) => {
    e.preventDefault();
    lookupOrder(orderIdInput);
  };

  const handleReset = () => {
    requestRef.current += 1;
    setOrder(null);
    setError('');
    setOrderIdInput('');
    setIsLoading(false);
    setSearchParams({}, { replace: true });
  };

  const status = order?.status || '';
  const statusLower = status.toLowerCase();
  const isRejected = statusLower.includes('reject');
  const isCancelled = statusLower.includes('cancel');
  const isDelivered = statusLower.includes('delivered');
  const isIssue = isRejected || isCancelled;
  const stepIndex = getStepIndex(status);
  const showTracking = Boolean(order?.trackingNumber) && (statusLower.includes('shipped') || statusLower.includes('transit') || isDelivered);

  const itemsSubtotal = (order?.items || []).reduce((sum, item) => sum + (Number(item.priceLKR || 0) * Number(item.quantity || 1)), 0);

  return (
    <div className="concierge-page">
      <div className="concierge-container" style={{ maxWidth: '760px' }}>

        {/* Top Breadcrumb Navigation */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '1rem', marginBottom: '2rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.8rem', fontSize: '0.8rem' }}>
            <button type="button" className="search-back-btn" onClick={() => navigate('/')} style={{ marginBottom: 0 }}>
              <Home size={14} color="#8f6f32" />
              <span>HOME</span>
            </button>
            <span style={{ color: '#d4cdc3' }}>/</span>
            <span style={{ color: '#8f6f32', letterSpacing: '0.12em', textTransform: 'uppercase', fontWeight: 600 }}>
              TRACK ORDER
            </span>
          </div>

          <button type="button" onClick={() => navigate('/')} className="section-action-link" style={{ fontSize: '0.78rem' }}>
            <ArrowLeft size={13} />
            <span>BACK TO STORE</span>
          </button>
        </div>

        {/* Step 1: enter the order ID */}
        {!order && (
          <div className="concierge-hero" style={{ padding: '2rem' }}>
            <div style={{ position: 'relative', zIndex: 1 }}>
              <div style={{ color: '#8f6f32', fontSize: '0.7rem', letterSpacing: '0.2em', textTransform: 'uppercase', fontWeight: 700, marginBottom: '0.25rem' }}>
                ELVANY
              </div>
              <h1 style={{ fontFamily: 'var(--font-serif)', fontSize: 'clamp(1.75rem, 3.2vw, 2.3rem)', fontWeight: 400, color: '#121316', margin: '0 0 0.6rem' }}>
                Track Your Order
              </h1>
              <p style={{ fontSize: '0.86rem', color: '#4a4c54', lineHeight: 1.6, margin: '0 0 1.4rem' }}>
                Enter your order ID (the invoice number, for example <strong>ELV-12345</strong>) to see the current status of your order.
              </p>

              <form onSubmit={handleSubmit} noValidate>
                <label htmlFor="track-order-id" style={{ ...labelStyle, color: '#8f6f32', fontWeight: 700, letterSpacing: '0.14em' }}>
                  Order ID / Invoice Number
                </label>
                <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
                  <input
                    id="track-order-id"
                    type="text"
                    value={orderIdInput}
                    onChange={(e) => { setOrderIdInput(e.target.value); if (error) setError(''); }}
                    placeholder="e.g. ELV-12345"
                    autoComplete="off"
                    autoCapitalize="characters"
                    spellCheck={false}
                    aria-invalid={Boolean(error)}
                    style={{
                      flex: '1 1 220px',
                      minWidth: 0,
                      height: '46px',
                      padding: '0 1rem',
                      fontSize: '0.95rem',
                      fontFamily: 'monospace',
                      letterSpacing: '0.06em',
                      color: '#121316',
                      backgroundColor: '#ffffff',
                      border: error ? '1px solid #dc2626' : '1px solid #d4cdc3',
                      borderRadius: '3px',
                      outline: 'none'
                    }}
                  />
                  <button
                    type="submit"
                    className="btn-primary-gold"
                    disabled={isLoading}
                    style={{ height: '46px', padding: '0 1.6rem', fontSize: '0.78rem', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: '8px', cursor: isLoading ? 'wait' : 'pointer' }}
                  >
                    {isLoading ? <Loader2 size={15} className="spin-animation" /> : <Search size={15} />}
                    <span>{isLoading ? 'CHECKING...' : 'TRACK ORDER'}</span>
                  </button>
                </div>

                {error && (
                  <div role="alert" style={{ marginTop: '0.8rem', fontSize: '0.82rem', color: '#dc2626', display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <X size={14} />
                    <span>{error}</span>
                  </div>
                )}
              </form>
            </div>
          </div>
        )}

        {/* Step 2: show the order status and details */}
        {order && (
          <div style={{ backgroundColor: '#ffffff', border: isIssue ? '1px solid #ef4444' : '1px solid #e2ddd5', borderRadius: '4px', overflow: 'hidden', boxShadow: '0 4px 20px rgba(0,0,0,0.04)' }}>

            {/* Order header */}
            <div style={{ padding: '1.4rem 1.5rem', backgroundColor: isIssue ? '#fef2f2' : '#fcfaf6', borderBottom: '1px solid #e5dfd5', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '1rem' }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
                  <img src="/logo/Main-4.png" alt="ELVANY" style={{ width: '18px', height: '18px', objectFit: 'contain' }} />
                  <span style={{ fontSize: '0.7rem', color: '#8f6f32', letterSpacing: '0.14em', textTransform: 'uppercase', fontWeight: 700 }}>
                    ORDER STATUS
                  </span>
                </div>
                <h1 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.45rem', color: '#121316', margin: 0, fontWeight: 600 }}>
                  Order #{order.orderId}
                </h1>
                <span style={{ fontSize: '0.78rem', color: '#62646c' }}>
                  Placed on {order.orderDate}{order.orderTime ? ` at ${order.orderTime}` : ''}
                </span>
              </div>

              <span style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.35rem',
                backgroundColor: isIssue ? '#fee2e2' : isDelivered ? '#dcfce7' : '#f5edd8',
                border: isIssue ? '1px solid #ef4444' : isDelivered ? '1px solid #86efac' : '1px solid #dcc48e',
                color: isIssue ? '#dc2626' : isDelivered ? '#16a34a' : '#8f6f32',
                fontSize: '0.74rem',
                fontWeight: 800,
                letterSpacing: '0.08em',
                padding: '5px 11px',
                borderRadius: '2px',
                textTransform: 'uppercase'
              }}>
                {isIssue ? <X size={13} /> : <Check size={13} />}
                {status}
              </span>
            </div>

            <div style={{ padding: '1.4rem 1.5rem' }}>

              {/* Progress */}
              {!isIssue && (
                <div style={{ ...cardStyle, padding: '1.1rem 1rem' }}>
                  <span style={{ ...labelStyle, marginBottom: '0.9rem' }}>Order Progress</span>
                  <ol style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', gap: '4px' }}>
                    {PROGRESS_STEPS.map((step, idx) => {
                      const reached = idx <= stepIndex;
                      const current = idx === stepIndex;
                      return (
                        <li key={step} style={{ flex: 1, textAlign: 'center', minWidth: 0 }} aria-current={current ? 'step' : undefined}>
                          <div style={{ display: 'flex', alignItems: 'center' }}>
                            <div style={{ flex: 1, height: '2px', backgroundColor: idx === 0 ? 'transparent' : (reached ? '#8f6f32' : '#e2ddd5') }} />
                            <div style={{
                              width: '22px',
                              height: '22px',
                              borderRadius: '50%',
                              flexShrink: 0,
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              backgroundColor: reached ? '#8f6f32' : '#ffffff',
                              border: reached ? '2px solid #8f6f32' : '2px solid #d4cdc3',
                              boxShadow: current ? '0 0 0 4px rgba(143, 111, 50, 0.2)' : 'none',
                              color: '#ffffff'
                            }}>
                              {reached && <Check size={12} />}
                            </div>
                            <div style={{ flex: 1, height: '2px', backgroundColor: idx === PROGRESS_STEPS.length - 1 ? 'transparent' : (idx < stepIndex ? '#8f6f32' : '#e2ddd5') }} />
                          </div>
                          <div style={{ fontSize: '0.66rem', marginTop: '6px', lineHeight: 1.3, color: reached ? '#121316' : '#8c8e96', fontWeight: current ? 700 : 500 }}>
                            {step}
                          </div>
                        </li>
                      );
                    })}
                  </ol>
                </div>
              )}

              {isRejected && (
                <div style={{ ...cardStyle, backgroundColor: '#fef2f2', borderColor: '#fecaca', color: '#991b1b', fontSize: '0.82rem', lineHeight: 1.6 }}>
                  The payment slip for this order was not accepted. Please contact us so we can help you complete the payment.
                </div>
              )}
              {isCancelled && (
                <div style={{ ...cardStyle, backgroundColor: '#fef2f2', borderColor: '#fecaca', color: '#991b1b', fontSize: '0.82rem', lineHeight: 1.6 }}>
                  This order has been cancelled. Contact us if you have any questions.
                </div>
              )}

              {/* Payment */}
              <div style={{ ...cardStyle, display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '0.8rem' }}>
                <div>
                  <span style={labelStyle}>Current Status</span>
                  <span style={{ fontSize: '0.84rem', color: '#121316', fontWeight: 700 }}>{status}</span>
                </div>
                <div>
                  <span style={labelStyle}>Payment Method</span>
                  <span style={{ fontSize: '0.8rem', color: '#121316', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '5px' }}>
                    <CreditCard size={13} color="#8f6f32" />
                    <span>{order.paymentMethod}</span>
                  </span>
                </div>
              </div>

              {/* Courier tracking */}
              {showTracking && (
                <div style={{ backgroundColor: '#fbf8f2', border: '1px solid #dcc48e', borderRadius: '3px', padding: '0.9rem 1.2rem', marginBottom: '1.2rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.8rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <Truck size={18} color="#8f6f32" />
                    <div>
                      <span style={{ fontSize: '0.68rem', color: '#8f6f32', fontWeight: 700, letterSpacing: '0.08em', display: 'block' }}>
                        {COURIER.upperName} COURIER TRACKING
                      </span>
                      <span style={{ fontSize: '0.84rem', color: '#121316', fontFamily: 'monospace', fontWeight: 700 }}>
                        {order.trackingNumber}
                      </span>
                    </div>
                  </div>
                  <a
                    href={`${COURIER.trackingUrl}?tracking_number=${encodeURIComponent(order.trackingNumber)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn-primary-gold"
                    style={{ padding: '0.5rem 1rem', fontSize: '0.72rem', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: '4px', fontWeight: 700 }}
                  >
                    <span>Track Live</span>
                    <ExternalLink size={11} />
                  </a>
                </div>
              )}

              {/* Delivery details */}
              <div style={cardStyle}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '8px' }}>
                  <MapPin size={14} color="#8f6f32" />
                  <span style={{ fontSize: '0.76rem', color: '#121316', fontWeight: 700, letterSpacing: '0.04em' }}>
                    SHIPPING & RECIPIENT INFORMATION
                  </span>
                </div>
                <div style={{ fontSize: '0.78rem', color: '#121316', lineHeight: 1.6 }}>
                  <div><strong>Recipient:</strong> {order.customerName || 'Valued Client'}</div>
                  {order.customerPhone && <div><strong>Primary Phone:</strong> {order.customerPhone}</div>}
                  {order.customerSecondaryPhone && <div><strong>Secondary Phone:</strong> {order.customerSecondaryPhone}</div>}
                  {order.customerEmail && <div><strong>Email:</strong> {order.customerEmail}</div>}
                  <div style={{ color: '#62646c', marginTop: '4px' }}>
                    <strong>Delivering to:</strong> {[order.deliveryCity, order.deliveryCountry].filter(Boolean).join(', ')}
                  </div>
                </div>
              </div>

              {/* Items */}
              <div style={{ marginBottom: '1.2rem' }}>
                <span style={{ fontSize: '0.76rem', color: '#121316', fontWeight: 700, letterSpacing: '0.04em', display: 'block', marginBottom: '8px' }}>
                  GARMENTS ORDERED ({order.items.length})
                </span>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {order.items.map((item, idx) => (
                    <div key={idx} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', backgroundColor: '#fcfaf6', border: '1px solid #e5dfd5', borderRadius: '3px', padding: '10px 12px', gap: '10px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0, flex: 1 }}>
                        <img
                          src={item.image || '/images/hero_tshirt.webp'}
                          alt=""
                          style={{ width: '44px', height: '44px', objectFit: 'cover', borderRadius: '2px', border: '1px solid #e2ddd5', backgroundColor: '#f8f6f0', flexShrink: 0 }}
                          onError={(e) => { e.currentTarget.src = '/images/hero_tshirt.webp'; }}
                        />
                        <div style={{ minWidth: 0 }}>
                          <span style={{ fontSize: '0.8rem', color: '#121316', fontWeight: 600, display: 'block', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {item.name || 'Haute Atelier Garment'}
                          </span>
                          <span style={{ fontSize: '0.7rem', color: '#62646c' }}>
                            Size: {item.size} • Color: {item.color} • Qty: {item.quantity || 1}
                          </span>
                          {item.sku && (
                            <span style={{ fontSize: '0.66rem', color: '#8c8e96', fontFamily: 'monospace', display: 'block', marginTop: '1px' }}>
                              SKU: {item.sku}
                            </span>
                          )}
                          {item.designCode && (
                            <span style={{ fontSize: '0.66rem', color: '#8f6f32', fontWeight: 600, display: 'block', marginTop: '1px' }}>
                              ★ Bespoke Lab: {item.designCode}
                            </span>
                          )}
                        </div>
                      </div>
                      <span style={{ fontSize: '0.82rem', color: '#8f6f32', fontWeight: 700, flexShrink: 0 }}>
                        LKR {(item.priceLKR * (item.quantity || 1)).toLocaleString()}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Totals */}
              {(order.voucherCode || order.voucherDiscountLKR > 0) && (
                <div style={{ backgroundColor: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: '3px', padding: '0.75rem 1rem', marginBottom: '1rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <Tag size={14} color="#16a34a" />
                    <span style={{ fontSize: '0.78rem', color: '#166534', fontWeight: 600 }}>
                      Voucher Applied: <strong style={{ fontFamily: 'monospace', letterSpacing: '0.04em' }}>{order.voucherCode || 'GIFT'}</strong>
                    </span>
                  </div>
                  <span style={{ fontSize: '0.82rem', color: '#16a34a', fontWeight: 700 }}>
                    - LKR {order.voucherDiscountLKR.toLocaleString()} Deducted
                  </span>
                </div>
              )}

              <div style={{ ...cardStyle, marginBottom: 0 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.78rem', color: '#62646c', marginBottom: '6px' }}>
                  <span>Garments Subtotal:</span>
                  <span style={{ color: '#121316', fontWeight: 600 }}>LKR {itemsSubtotal.toLocaleString()}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.78rem', color: '#62646c', marginBottom: '6px' }}>
                  <span>Island-Wide Courier Delivery:</span>
                  <span style={{ color: order.deliveryFeeLKR > 0 ? '#8f6f32' : '#16a34a', fontWeight: 600 }}>
                    {order.deliveryFeeLKR > 0 ? `+ LKR ${order.deliveryFeeLKR.toLocaleString()}` : 'Complimentary (LKR 0)'}
                  </span>
                </div>
                {order.savingsLKR > 0 && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.78rem', color: '#16a34a', marginBottom: '6px' }}>
                    <span>Privilege / Promo Savings:</span>
                    <span>- LKR {order.savingsLKR.toLocaleString()}</span>
                  </div>
                )}
                {order.voucherDiscountLKR > 0 && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.78rem', color: '#16a34a', marginBottom: '6px' }}>
                    <span>Voucher ({order.voucherCode || 'GIFT'}):</span>
                    <span style={{ fontWeight: 700 }}>- LKR {order.voucherDiscountLKR.toLocaleString()}</span>
                  </div>
                )}
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.96rem', fontWeight: 700, color: '#121316', borderTop: '1px solid #e5dfd5', paddingTop: '8px', marginTop: '6px' }}>
                  <span>Order Total:</span>
                  <span style={{ color: '#8f6f32', fontFamily: 'var(--font-display)' }}>
                    LKR {(order.grandTotalLKR || Math.max(0, itemsSubtotal + order.deliveryFeeLKR - order.savingsLKR - order.voucherDiscountLKR)).toLocaleString()}
                  </span>
                </div>
              </div>
            </div>

            {/* Footer actions */}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', flexWrap: 'wrap', padding: '1rem 1.5rem', borderTop: '1px solid #e5dfd5', backgroundColor: '#fcfaf6' }}>
              <button type="button" className="btn-outline-gold" onClick={handleReset} style={{ padding: '0.65rem 1.2rem', fontSize: '0.76rem' }}>
                TRACK ANOTHER ORDER
              </button>
              <button type="button" className="btn-primary-gold" onClick={() => navigate('/')} style={{ padding: '0.65rem 1.4rem', fontSize: '0.76rem', fontWeight: 700 }}>
                <span>CONTINUE SHOPPING</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
