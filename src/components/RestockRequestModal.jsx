import React, { useState } from 'react';
import { X, Sparkles, Bell, Check, ShieldCheck, Mail, Phone, User, ArrowRight } from 'lucide-react';
import { createRestockRequest } from '../services/dbService';

const getColorName = (c) => {
  if (!c) return 'Onyx Black';
  if (typeof c === 'string') return c;
  if (typeof c === 'object') return c.name || c.color || c.label || 'Onyx Black';
  return String(c);
};


export const RestockRequestModal = ({
  isOpen,
  onClose,
  product,
  selectedColor = 'Onyx Black',
  selectedSize = 'M',
  loggedInUser,
  userProfile,
  onSuccess
}) => {
  if (!isOpen || !product) return null;

  const initialColor = getColorName(selectedColor || product.color);
  const [color, setColor] = useState(initialColor);
  const cleanInitialSize = (typeof selectedSize === 'string' ? selectedSize.replace(/\s*\([^)]*\)\s*\d*/g, '').trim() : selectedSize) || 'M';
  const [size, setSize] = useState(cleanInitialSize);
  const [name, setName] = useState(userProfile?.name || loggedInUser || '');
  const [email, setEmail] = useState(userProfile?.email || '');
  const [phone, setPhone] = useState(userProfile?.phone || '');
  const [notes, setNotes] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSubmitted, setIsSubmitted] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const availableSizes = Array.isArray(product.sizes) && product.sizes.length > 0
    ? Array.from(new Set(product.sizes.map(s => typeof s === 'string' ? s.replace(/\s*\([^)]*\)\s*\d*/g, '').trim() : s)))
    : ['XS', 'S', 'M', 'L', 'XL', '2XL'];

  const rawColors = Array.isArray(product.colors) && product.colors.length > 0
    ? product.colors
    : [product.color || 'Onyx Black'];

  const availableColors = Array.from(new Set(rawColors.map(getColorName)));


  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!email && !phone) {
      setErrorMsg('Please enter either your email address or mobile number to receive restock notifications.');
      return;
    }

    setIsSubmitting(true);
    setErrorMsg('');

    try {
      const payload = {
        productId: product.id,
        productTitle: product.name || product.title,
        productImage: product.image || product.images?.[0] || '/images/hero_tshirt.webp',
        variantColor: color,
        sizeCode: size,
        customerName: name.trim() || 'VIP Client',
        customerEmail: email.trim(),
        customerPhone: phone.trim(),
        notes: notes.trim()
      };

      await createRestockRequest(payload);
      setIsSubmitted(true);
      if (onSuccess) onSuccess(payload);
    } catch (err) {
      console.error('Restock request error:', err);
      setErrorMsg('Could not register your request. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div 
      className="modal-backdrop" 
      onClick={onClose} 
      data-lenis-prevent="true"
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: 'rgba(18, 19, 22, 0.65)',
        backdropFilter: 'blur(8px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '1.5rem',
        zIndex: 10000,
        overflowY: 'auto'
      }}
    >
      <div 
        className="fitting-dialog" 
        data-lenis-prevent="true"
        style={{ 
          maxWidth: '540px', 
          width: '100%',
          backgroundColor: '#ffffff', 
          border: '1px solid #e2ddd5',
          borderRadius: '4px',
          padding: '2.5rem 2rem',
          position: 'relative',
          boxShadow: '0 25px 80px rgba(0,0,0,0.18)',
          margin: 'auto',
          maxHeight: '90vh',
          overflowY: 'auto'
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Close Button */}
        <button 
          className="modal-close-icon" 
          onClick={onClose}
          style={{
            position: 'absolute',
            top: '1.2rem',
            right: '1.2rem',
            background: 'none',
            border: 'none',
            color: '#767982',
            cursor: 'pointer'
          }}
        >
          <X size={20} />
        </button>


        {!isSubmitted ? (
          <div>
            {/* Header */}
            <div style={{ textAlign: 'center', marginBottom: '1.4rem' }}>
              <div style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                color: '#8f6f32',
                fontSize: '0.72rem',
                fontWeight: 800,
                letterSpacing: '0.2em',
                textTransform: 'uppercase',
                marginBottom: '0.4rem'
              }}>
                <Bell size={13} color="#8f6f32" />
                <span>ATELIER DEMAND GAUGE • NO OBLIGATION</span>
              </div>
              
              <h3 style={{
                fontFamily: 'var(--font-serif)',
                fontSize: '1.6rem',
                color: '#121316',
                margin: '0 0 0.5rem 0',
                fontWeight: 500
              }}>
                Request Garment Re-Issue
              </h3>

              <p style={{
                fontSize: '0.82rem',
                color: '#62646c',
                lineHeight: 1.5,
                margin: 0
              }}>
                Express your acquisition interest for this out-of-stock piece. We use your request to measure collector demand for future limited production runs.
              </p>
            </div>

            {/* Non-Guarantee Transparency Notice */}
            <div style={{
              display: 'flex',
              alignItems: 'flex-start',
              gap: '10px',
              backgroundColor: '#fbf9f4',
              border: '1px solid #ebd9b5',
              borderRadius: '4px',
              padding: '0.85rem 1rem',
              marginBottom: '1.3rem',
              fontSize: '0.76rem',
              color: '#4a4c54',
              lineHeight: 1.45
            }}>
              <Bell size={16} color="#8f6f32" style={{ flexShrink: 0, marginTop: '2px' }} />
              <div>
                <strong style={{ color: '#8f6f32' }}>Please Note (Restock Not Guaranteed):</strong> Registering this request does not guarantee that the garment will be re-made. However, if collective demand reaches our atelier production threshold, a new limited batch will be scheduled and you will receive priority notification.
              </div>
            </div>

            {/* Selected Garment Overview Card */}
            <div style={{
              display: 'flex',
              gap: '1rem',
              alignItems: 'center',
              backgroundColor: '#f8f6f0',
              padding: '1rem',
              borderRadius: '4px',
              border: '1px solid #e2ddd5',
              marginBottom: '1.4rem'
            }}>
              <img 
                src={product.image || product.images?.[0] || '/images/hero_tshirt.webp'} 
                alt={product.name || product.title} 
                style={{ width: '54px', height: '65px', objectFit: 'cover', borderRadius: '2px', border: '1px solid #e2ddd5' }}
              />
              <div style={{ flex: 1, minWidth: 0 }}>
                <h4 style={{ fontFamily: 'var(--font-serif)', fontSize: '0.95rem', color: '#121316', margin: '0 0 4px 0' }}>
                  {product.name || product.title}
                </h4>
                <div style={{ fontSize: '0.75rem', color: '#8f6f32', fontWeight: 600 }}>
                  Selected: {color} • Size {size}
                </div>
              </div>
            </div>


            {/* Form */}
            <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
              
              {/* Variant Selector Row */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                <div>
                  <label className="form-label" style={{ fontSize: '0.72rem', color: '#4a4c54', fontWeight: 600 }}>DESIRED SIZE *</label>
                  <select 
                    value={size} 
                    onChange={(e) => setSize(e.target.value)}
                    className="form-input"
                    style={{ backgroundColor: '#ffffff', color: '#121316', borderColor: '#dcd7ce', fontSize: '0.85rem' }}
                  >
                    {availableSizes.map(s => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="form-label" style={{ fontSize: '0.72rem', color: '#4a4c54', fontWeight: 600 }}>COLORWAY</label>
                  <select 
                    value={color} 
                    onChange={(e) => setColor(e.target.value)}
                    className="form-input"
                    style={{ backgroundColor: '#ffffff', color: '#121316', borderColor: '#dcd7ce', fontSize: '0.85rem' }}
                  >
                    {availableColors.map(c => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Name */}
              <div>
                <label className="form-label" style={{ fontSize: '0.72rem', color: '#4a4c54', fontWeight: 600 }}>FULL NAME</label>
                <input 
                  type="text" 
                  value={name} 
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Christine Jayasuriya"
                  className="form-input"
                  style={{ backgroundColor: '#ffffff', color: '#121316', borderColor: '#dcd7ce' }}
                />
              </div>

              {/* Contact Row: Email and Phone */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                <div>
                  <label className="form-label" style={{ fontSize: '0.72rem', color: '#4a4c54', fontWeight: 600 }}>EMAIL ADDRESS *</label>
                  <input 
                    type="email" 
                    value={email} 
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="client@domain.com"
                    className="form-input"
                    style={{ backgroundColor: '#ffffff', color: '#121316', borderColor: '#dcd7ce' }}
                  />
                </div>

                <div>
                  <label className="form-label" style={{ fontSize: '0.72rem', color: '#4a4c54', fontWeight: 600 }}>PHONE / WHATSAPP</label>
                  <input 
                    type="tel" 
                    inputMode="tel"
                    pattern="[0-9+]*"
                    maxLength={16}
                    value={phone} 
                    onKeyDown={(e) => {
                      if (['Backspace', 'Delete', 'Tab', 'Escape', 'Enter', 'ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
                      if ((e.ctrlKey || e.metaKey) && ['a', 'c', 'v', 'x', 'z'].includes(e.key.toLowerCase())) return;
                      if (e.key === '+' && (e.currentTarget.selectionStart === 0 && !phone.includes('+'))) return;
                      if (!/^\d$/.test(e.key)) e.preventDefault();
                    }}
                    onChange={(e) => {
                      const raw = e.target.value;
                      const hasPlus = raw.startsWith('+');
                      const digits = raw.replace(/\D/g, '');
                      setPhone((hasPlus ? '+' : '') + digits);
                    }}
                    placeholder="0771234567 or +94771234567"
                    className="form-input"
                    style={{ backgroundColor: '#ffffff', color: '#121316', borderColor: '#dcd7ce' }}
                  />
                </div>
              </div>

              {/* Optional Notes */}
              <div>
                <label className="form-label" style={{ fontSize: '0.72rem', color: '#4a4c54', fontWeight: 600 }}>ADDITIONAL ATELIER REQUEST NOTES (OPTIONAL)</label>
                <textarea 
                  value={notes} 
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="e.g. Interested in ordering 2 pieces if produced..."
                  rows={2}
                  className="form-input"
                  style={{ backgroundColor: '#ffffff', color: '#121316', borderColor: '#dcd7ce', resize: 'vertical' }}
                />
              </div>

              {errorMsg && (
                <div style={{ color: '#ef4444', fontSize: '0.76rem', backgroundColor: 'rgba(239,68,68,0.1)', padding: '8px 12px', borderRadius: '2px', border: '1px solid #ef4444' }}>
                  {errorMsg}
                </div>
              )}

              {/* Submit CTA */}
              <button 
                type="submit" 
                disabled={isSubmitting}
                className="btn-primary-gold"
                style={{
                  width: '100%',
                  padding: '1rem',
                  fontSize: '0.84rem',
                  fontWeight: 800,
                  letterSpacing: '0.12em',
                  marginTop: '0.4rem',
                  display: 'flex',
                  justifyContent: 'center',
                  alignItems: 'center',
                  gap: '8px'
                }}
              >
                {isSubmitting ? (
                  <span>REGISTERING DEMAND...</span>
                ) : (
                  <>
                    <Sparkles size={16} />
                    <span>REGISTER ATELIER RE-ISSUE REQUEST</span>
                  </>
                )}
              </button>
            </form>
          </div>
        ) : (
          /* Confirmation Success State */
          <div style={{ textAlign: 'center', padding: '1rem 0' }}>
            <div style={{
              width: '64px',
              height: '64px',
              borderRadius: '50%',
              backgroundColor: 'rgba(143, 111, 50, 0.12)',
              border: '2px solid #8f6f32',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              margin: '0 auto 1.5rem auto'
            }}>
              <Check size={32} color="#8f6f32" />
            </div>

            <div style={{ color: '#8f6f32', fontSize: '0.72rem', fontWeight: 800, letterSpacing: '0.2em', textTransform: 'uppercase', marginBottom: '0.4rem' }}>
              INTEREST RECORDED
            </div>

            <h3 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.6rem', color: '#121316', margin: '0 0 0.8rem 0' }}>
              Atelier Request Confirmed
            </h3>

            <p style={{ fontSize: '0.84rem', color: '#4a4c54', lineHeight: 1.6, maxWidth: '440px', margin: '0 auto 1.8rem auto' }}>
              Your acquisition interest for <strong style={{ color: '#121316' }}>{product.name || product.title} ({color}, Size {size})</strong> has been recorded in our demand registry.
              <br /><br />
              <span style={{ fontSize: '0.78rem', color: '#8f6f32' }}>
                Please note: Re-production is demand-dependent. If sufficient client interest is registered, a limited batch will be scheduled and you will receive priority notification.
              </span>
            </p>


            <button 
              type="button" 
              className="btn-primary-gold" 
              onClick={onClose}
              style={{ padding: '0.85rem 2rem', fontSize: '0.82rem', fontWeight: 700 }}
            >
              RETURN TO ATELIER
            </button>
          </div>
        )}

      </div>
    </div>
  );
};
