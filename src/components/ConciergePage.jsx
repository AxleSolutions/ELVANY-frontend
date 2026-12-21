import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Home, Mail, Phone, Check, Clock, ShieldCheck, Copy, ArrowLeft, ChevronDown, PackageCheck } from 'lucide-react';

export const ConciergePage = () => {
  const navigate = useNavigate();

  const [copiedEmail, setCopiedEmail] = useState(false);
  const [openFaq, setOpenFaq] = useState(null);

  const handleCopyEmail = () => {
    navigator.clipboard.writeText('elvanywear@gmail.com');
    setCopiedEmail(true);
    setTimeout(() => setCopiedEmail(false), 2000);
  };

  const faqs = [
    {
      q: 'How do I track my order?',
      a: 'Send us your order number by email or WhatsApp and we will share the latest update on your order.'
    },
    {
      q: 'How do I choose the right size?',
      a: 'Check the size chart on each garment page before ordering. If you are not sure, message us and we will help you choose.'
    },
    {
      q: 'How do I return or exchange a garment?',
      a: 'We offer a 7-day exchange for unworn garments in original packaging with the tags intact. Message us to start an exchange.'
    }
  ];

  return (
    <div className="concierge-page">
      <div className="concierge-container">

        {/* Top Breadcrumb Navigation */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '1rem', marginBottom: '2rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.8rem', fontSize: '0.8rem' }}>
            <button
              type="button"
              className="search-back-btn"
              onClick={() => navigate('/')}
              style={{ marginBottom: 0 }}
            >
              <Home size={14} color="#8f6f32" />
              <span>HOME</span>
            </button>
            <span style={{ color: '#d4cdc3' }}>/</span>
            <span style={{ color: '#8f6f32', letterSpacing: '0.12em', textTransform: 'uppercase', fontWeight: 600 }}>
              CONTACT US
            </span>
          </div>

          <button
            type="button"
            onClick={() => navigate('/')}
            className="section-action-link"
            style={{ fontSize: '0.78rem' }}
          >
            <ArrowLeft size={13} />
            <span>BACK TO STORE</span>
          </button>
        </div>

        {/* Hero Header Card */}
        <div className="concierge-hero">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1.5rem', position: 'relative', zIndex: 1 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '1.25rem' }}>
              <div className="concierge-avatar">
                <img
                  src="/logo/Main-3.png"
                  alt="ELVANY Monogram"
                  style={{ width: '34px', height: '34px', objectFit: 'contain' }}
                />
              </div>

              <div>
                <div style={{ color: '#8f6f32', fontSize: '0.7rem', letterSpacing: '0.2em', textTransform: 'uppercase', fontWeight: 700, marginBottom: '0.25rem' }}>
                  ELVANY
                </div>
                <h1 style={{ fontFamily: 'var(--font-serif)', fontSize: 'clamp(1.75rem, 3.2vw, 2.3rem)', fontWeight: 400, color: '#121316', margin: 0 }}>
                  Contact Us
                </h1>
              </div>
            </div>

            <div className="concierge-status-pill">
              <span className="concierge-status-dot" />
              <span>Questions about orders, sizing or garments? We are here to help.</span>
            </div>
          </div>
        </div>

        {/* Direct Advisory Communication Cards Grid */}
        <div className="concierge-channels-grid">

          {/* Email Card */}
          <div className="concierge-channel-card">
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem', marginBottom: '1rem' }}>
                <div style={{
                  width: '42px',
                  height: '42px',
                  borderRadius: '50%',
                  backgroundColor: '#fbf8f2',
                  border: '1px solid #b58d42',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#8f6f32',
                  flexShrink: 0
                }}>
                  <Mail size={18} />
                </div>
                <div>
                  <div style={{ fontSize: '0.66rem', color: '#8f6f32', letterSpacing: '0.14em', textTransform: 'uppercase', fontWeight: 700 }}>
                    EMAIL
                  </div>
                  <a
                    href="mailto:elvanywear@gmail.com"
                    style={{ fontFamily: 'var(--font-display)', fontSize: '1.1rem', color: '#121316', fontWeight: 600, textDecoration: 'none' }}
                  >
                    elvanywear@gmail.com
                  </a>
                </div>
              </div>

              <p style={{ fontSize: '0.82rem', color: '#4a4c54', lineHeight: 1.6, marginBottom: '1.5rem' }}>
                Send us your questions about orders, sizing or garments by email.
              </p>
            </div>

            <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
              <a
                href="mailto:elvanywear@gmail.com"
                className="btn-primary-gold"
                style={{ padding: '0.75rem 1.4rem', fontSize: '0.76rem' }}
              >
                <span>WRITE EMAIL</span>
              </a>
              <button
                type="button"
                onClick={handleCopyEmail}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.4rem',
                  background: copiedEmail ? 'rgba(22, 163, 74, 0.1)' : '#ffffff',
                  border: copiedEmail ? '1px solid #16a34a' : '1px solid #d4cdc3',
                  color: copiedEmail ? '#16a34a' : '#4a4c54',
                  padding: '0.75rem 1.2rem',
                  borderRadius: '3px',
                  fontSize: '0.76rem',
                  cursor: 'pointer',
                  transition: 'var(--transition-fast)'
                }}
              >
                {copiedEmail ? <Check size={13} /> : <Copy size={13} />}
                <span>{copiedEmail ? 'COPIED' : 'COPY ADDRESS'}</span>
              </button>
            </div>
          </div>

          {/* Phone & WhatsApp Card */}
          <div className="concierge-channel-card">
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem', marginBottom: '1.2rem' }}>
                <div style={{
                  width: '42px',
                  height: '42px',
                  borderRadius: '50%',
                  backgroundColor: '#fbf8f2',
                  border: '1px solid #b58d42',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#8f6f32',
                  flexShrink: 0
                }}>
                  <Phone size={18} />
                </div>
                <div>
                  <div style={{ fontSize: '0.66rem', color: '#8f6f32', letterSpacing: '0.14em', textTransform: 'uppercase', fontWeight: 700 }}>
                    PHONE & WHATSAPP
                  </div>
                  <div style={{ fontFamily: 'var(--font-serif)', fontSize: '1.15rem', color: '#121316' }}>
                    Call or message us
                  </div>
                </div>
              </div>

              <div className="concierge-advisor-row" style={{ marginBottom: 0 }}>
                <div>
                  <div style={{ fontSize: '0.64rem', color: '#767982', letterSpacing: '0.08em' }}>PHONE</div>
                  <a href="tel:0765293943" style={{ fontFamily: 'var(--font-display)', color: '#8f6f32', fontWeight: 600, fontSize: '1.05rem', textDecoration: 'none' }}>
                    076 529 3943
                  </a>
                </div>
                <div style={{ display: 'flex', gap: '0.45rem' }}>
                  <a
                    href="tel:0765293943"
                    style={{ padding: '6px 14px', fontSize: '0.74rem', color: '#121316', background: '#ffffff', border: '1px solid #d4cdc3', borderRadius: '3px', textDecoration: 'none', fontWeight: 600 }}
                  >
                    Call
                  </a>
                  <a
                    href="https://wa.me/94765293943"
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{ padding: '6px 14px', fontSize: '0.74rem', color: '#15803d', background: 'rgba(34, 197, 94, 0.1)', border: '1px solid rgba(34, 197, 94, 0.3)', borderRadius: '3px', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: '5px', fontWeight: 600 }}
                  >
                    WhatsApp
                  </a>
                </div>
              </div>
            </div>
          </div>

        </div>

        {/* Quick Info Row */}
        <div className="concierge-privileges-grid">
          <div className="concierge-privilege-item">
            <Clock size={20} color="#8f6f32" style={{ flexShrink: 0 }} />
            <div>
              <div style={{ fontSize: '0.66rem', color: '#8f6f32', letterSpacing: '0.1em', textTransform: 'uppercase', fontWeight: 700 }}>OPERATING HOURS</div>
              <div style={{ fontSize: '0.82rem', color: '#121316', marginTop: '2px', fontWeight: 600 }}>Mon – Sat • 8:00 AM – 5:00 PM</div>
            </div>
          </div>

          <div className="concierge-privilege-item">
            <PackageCheck size={20} color="#8f6f32" style={{ flexShrink: 0 }} />
            <div>
              <div style={{ fontSize: '0.66rem', color: '#8f6f32', letterSpacing: '0.1em', textTransform: 'uppercase', fontWeight: 700 }}>DELIVERY</div>
              <div style={{ fontSize: '0.82rem', color: '#121316', marginTop: '2px', fontWeight: 600 }}>Island-wide courier</div>
            </div>
          </div>

          <div className="concierge-privilege-item">
            <ShieldCheck size={20} color="#8f6f32" style={{ flexShrink: 0 }} />
            <div>
              <div style={{ fontSize: '0.66rem', color: '#8f6f32', letterSpacing: '0.1em', textTransform: 'uppercase', fontWeight: 700 }}>EXCHANGES</div>
              <div style={{ fontSize: '0.82rem', color: '#121316', marginTop: '2px', fontWeight: 600 }}>7-day exchange window</div>
            </div>
          </div>
        </div>

        {/* Common Questions Accordion */}
        <div className="concierge-faq-card">
          <div style={{ color: '#8f6f32', fontSize: '0.68rem', letterSpacing: '0.2em', textTransform: 'uppercase', fontWeight: 700, marginBottom: '0.25rem' }}>
            COMMON QUESTIONS
          </div>
          <h3 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.45rem', color: '#121316', marginBottom: '1.25rem', fontWeight: 400 }}>
            Frequently Asked
          </h3>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
            {faqs.map((faq, idx) => (
              <div key={idx} style={{ borderBottom: idx === faqs.length - 1 ? 'none' : '1px solid #e5dfd5', paddingBottom: '0.85rem' }}>
                <button
                  type="button"
                  className={`concierge-faq-btn ${openFaq === idx ? 'active' : ''}`}
                  onClick={() => setOpenFaq(openFaq === idx ? null : idx)}
                >
                  <span>{faq.q}</span>
                  <ChevronDown size={15} style={{ transform: openFaq === idx ? 'rotate(180deg)' : 'none', transition: 'var(--transition-fast)' }} />
                </button>
                {openFaq === idx && (
                  <p style={{ fontSize: '0.82rem', color: '#4a4c54', lineHeight: 1.65, marginTop: '0.4rem', margin: 0, paddingBottom: '0.4rem' }}>
                    {faq.a}
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>

      </div>
    </div>
  );
};
