import React, { useState, useEffect } from 'react';
import {
  Megaphone,
  Image as ImageIcon,
  Link as LinkIcon,
  Check,
  Eye,
  RotateCcw,
  Upload,
  Plus,
  ExternalLink,
  Smartphone,
  Monitor,
  Loader2,
  Cloud,
  Layers,
  Trash2
} from 'lucide-react';
import { uploadPopupAdImage, getPopupAdSettings, savePopupAdSettings, deletePopupAdImage } from '../services/dbService';

const DEFAULT_TARGET = '/collection';
const DEFAULT_ALT = 'ELVANY Seasonal Advertisement';
const EMPTY_DRAFT = { imageUrl: '', targetUrl: DEFAULT_TARGET, altText: DEFAULT_ALT, publicId: '' };

const createPopupId = () => `popup-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`;

// Cloudinary public_id for an image in our popup folder, parsed from its delivery URL (null for anything else)
const getCloudinaryPublicId = (url) => {
  const match = /res\.cloudinary\.com\/[^/]+\/image\/upload\/(?:v\d+\/)?(elvany\/popup_ads\/[^?#]+?)(?:\.[a-z0-9]+)?(?:[?#]|$)/i.exec(url || '');
  return match ? match[1] : null;
};

// Accepts the library shape ({ popups, activePopupId }) or the older single-popup shape.
const normalizeSettings = (s) => {
  if (!s) return null;
  const showOncePerSession = s.showOncePerSession ?? true;

  if (Array.isArray(s.popups)) {
    const popups = s.popups.filter((p) => p && p.id && p.imageUrl);
    const activePopupId = popups.some((p) => p.id === s.activePopupId) ? s.activePopupId : null;
    return { popups, activePopupId, showOncePerSession };
  }

  // Legacy single-popup record: keep the live one as the first library entry
  if (s.enabled && s.imageUrl) {
    const legacy = {
      id: 'legacy-popup',
      imageUrl: s.imageUrl,
      targetUrl: s.targetUrl || DEFAULT_TARGET,
      altText: s.altText || DEFAULT_ALT,
      createdAt: s.updatedAt || new Date().toISOString()
    };
    return { popups: [legacy], activePopupId: legacy.id, showOncePerSession };
  }

  return { popups: [], activePopupId: null, showOncePerSession };
};

const pillButtonStyle = (isActive, disabled) => ({
  backgroundColor: isActive ? 'var(--status-success-bg)' : '#f3f1ec',
  color: isActive ? 'var(--status-success-text)' : 'var(--text-light-secondary)',
  border: isActive ? '1px solid var(--status-success-border)' : '1px solid var(--border-dark)',
  padding: '0.5rem 1.1rem',
  borderRadius: '20px',
  fontWeight: 700,
  fontSize: '0.72rem',
  letterSpacing: '0.1em',
  cursor: disabled ? 'wait' : 'pointer',
  opacity: disabled ? 0.7 : 1,
  transition: 'all 0.2s ease',
  display: 'flex',
  alignItems: 'center',
  gap: '6px',
  whiteSpace: 'nowrap',
  flexShrink: 0
});

const inputStyle = {
  width: '100%',
  boxSizing: 'border-box',
  height: '52px',
  padding: '0 1.1rem',
  fontSize: '0.95rem',
  color: '#121316',
  backgroundColor: '#ffffff',
  border: '1px solid #cfc9bc',
  borderRadius: '4px',
  outline: 'none'
};

const labelStyle = {
  display: 'block',
  fontSize: '0.78rem',
  color: 'var(--text-light-secondary)',
  marginBottom: '0.5rem',
  letterSpacing: '0.06em'
};

const cardTitleStyle = { fontSize: '1.05rem', color: '#121316', margin: 0, fontWeight: 600 };

export const PopupAdManager = ({
  popupAdSettings,
  onSavePopupAdSettings
}) => {
  const initial = normalizeSettings(popupAdSettings) || { popups: [], activePopupId: null, showOncePerSession: true };

  const [popups, setPopups] = useState(initial.popups);
  const [activePopupId, setActivePopupId] = useState(initial.activePopupId);
  const [showOncePerSession, setShowOncePerSession] = useState(initial.showOncePerSession);

  const [draft, setDraft] = useState(EMPTY_DRAFT);
  const [isSaving, setIsSaving] = useState(false);
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadStatusMsg, setUploadStatusMsg] = useState('');
  const [libraryMsg, setLibraryMsg] = useState('');
  const [saveError, setSaveError] = useState('');
  const [previewDevice, setPreviewDevice] = useState('desktop'); // 'desktop' | 'mobile'

  const applySettings = (s) => {
    if (!s) return;
    setPopups(s.popups);
    setActivePopupId(s.activePopupId);
    setShowOncePerSession(s.showOncePerSession);
  };

  // Hydrate directly from the database on mount
  useEffect(() => {
    let cancelled = false;
    getPopupAdSettings()
      .then((dbData) => {
        if (!cancelled && dbData) applySettings(normalizeSettings(dbData));
      })
      .catch((e) => console.warn('Load popup ad settings error:', e));
    return () => { cancelled = true; };
  }, []);

  // Follow library updates coming from the parent (only when the parent carries a library)
  useEffect(() => {
    if (Array.isArray(popupAdSettings?.popups)) {
      applySettings(normalizeSettings(popupAdSettings));
    }
  }, [popupAdSettings]);

  // Persists the whole library. Exactly one popup (or none) is live at a time.
  const persist = async (nextPopups, nextActiveId, nextShowOnce = showOncePerSession) => {
    const active = nextPopups.find((p) => p.id === nextActiveId) || null;
    const payload = {
      enabled: Boolean(active),
      imageUrl: active?.imageUrl || '',
      targetUrl: active?.targetUrl || DEFAULT_TARGET,
      altText: active?.altText || DEFAULT_ALT,
      showOncePerSession: nextShowOnce,
      popups: nextPopups,
      activePopupId: active ? active.id : null
    };

    const previous = { popups, activePopupId, showOncePerSession };
    setPopups(nextPopups);
    setActivePopupId(payload.activePopupId);
    setShowOncePerSession(nextShowOnce);
    setSaveError('');
    setIsSaving(true);
    try {
      if (onSavePopupAdSettings) {
        await onSavePopupAdSettings(payload);
      } else {
        await savePopupAdSettings(payload);
      }
      // Reset session dismiss flag so the storefront immediately shows the change
      sessionStorage.removeItem('elvany_popup_ad_dismissed');
      window.dispatchEvent(new CustomEvent('elvany_popup_ad_updated', { detail: payload }));
      setSavedSuccess(true);
      setTimeout(() => setSavedSuccess(false), 2500);
      return true;
    } catch (err) {
      console.error('Save popup ad error:', err);
      // Roll the screen back so it never shows something that was not saved
      applySettings(previous);
      setSaveError(`Could not save to the database. ${err?.message || ''}`.trim());
      return false;
    } finally {
      setIsSaving(false);
    }
  };

  // Pasted Cloudinary link and uploaded file both fill the same draft field
  const handleFileUpload = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = ''; // allow re-selecting the same file later
    if (!file) return;

    setIsUploading(true);
    setUploadStatusMsg('Uploading banner visual...');
    try {
      const result = await uploadPopupAdImage(file);
      const url = result?.secure_url;
      if (!url) throw new Error('Upload returned no URL');
      setDraft((prev) => ({ ...prev, imageUrl: url, publicId: url.startsWith('http') ? (result.public_id || '') : '' }));
      setUploadStatusMsg(
        url.startsWith('data:')
          ? 'Cloud upload unavailable: saved locally only. It will not show on the storefront until hosted on Cloudinary.'
          : '✓ Uploaded. Review the details and create the popup.'
      );
    } catch (err) {
      console.error('Ad image upload error:', err);
      setUploadStatusMsg('Upload failed. Please try again.');
    } finally {
      setIsUploading(false);
      setTimeout(() => setUploadStatusMsg(''), 6000);
    }
  };

  const canCreate = Boolean(draft.imageUrl.trim()) && !isUploading && !isSaving;

  const handleCreatePopup = () => {
    if (!canCreate) return;
    const entry = {
      id: createPopupId(),
      imageUrl: draft.imageUrl.trim(),
      targetUrl: draft.targetUrl.trim() || DEFAULT_TARGET,
      altText: draft.altText.trim() || DEFAULT_ALT,
      publicId: draft.publicId || getCloudinaryPublicId(draft.imageUrl.trim()),
      createdAt: new Date().toISOString()
    };
    // The new popup is added to the library as inactive; the create section clears once it is saved
    persist([entry, ...popups], activePopupId).then((saved) => {
      if (saved) {
        setDraft(EMPTY_DRAFT);
        setUploadStatusMsg('');
      }
    });
  };

  const handleToggleActive = (id) => {
    persist(popups, activePopupId === id ? null : id);
  };

  // Removes the popup and all its saved details, then deletes its Cloudinary image
  const handleDelete = async (popup) => {
    const isLive = popup.id === activePopupId;
    const confirmed = window.confirm(
      `Delete "${popup.altText}" permanently?${isLive ? '\n\nThis popup is currently LIVE, so it will be removed from the storefront too.' : ''}\n\nIts Cloudinary image will also be deleted.`
    );
    if (!confirmed) return;

    setLibraryMsg('');
    const saved = await persist(
      popups.filter((p) => p.id !== popup.id),
      isLive ? null : activePopupId
    );
    if (!saved) return; // keep the Cloudinary image while the popup still exists

    if (popup.publicId) {
      const imageDeleted = await deletePopupAdImage(popup.publicId);
      setLibraryMsg(
        imageDeleted
          ? '✓ Popup and its Cloudinary image were deleted.'
          : 'Popup was removed, but its Cloudinary image could not be deleted. Remove it from Cloudinary manually.'
      );
    } else {
      setLibraryMsg('✓ Popup was deleted. Its image is not in the ELVANY popup folder, so Cloudinary was left unchanged.');
    }
    setTimeout(() => setLibraryMsg(''), 8000);
  };

  const handleFrequencyChange = (value) => {
    persist(popups, activePopupId, value);
  };

  const handleResetSession = () => {
    sessionStorage.removeItem('elvany_popup_ad_dismissed');
    window.open('/', '_blank');
  };

  const previewUrl = draft.imageUrl.trim();

  return (
    <div className="admin-content-inner">
      {/* Page Header */}
      <div className="admin-header-row" style={{ marginBottom: '2rem' }}>
        <div>
          <div className="admin-section-tag" style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <Megaphone size={13} color="var(--gold-bright)" />
            <span>STOREFRONT CAMPAIGNS</span>
          </div>
          <h1 className="admin-page-title">Entrance Popup Advertisement</h1>
          <p className="admin-page-desc">
            Create popup visuals, then choose which one is shown to visitors on the ELVANY Home page. Only one popup can be active at a time.
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.8rem' }}>
          <button
            type="button"
            className="admin-btn-secondary"
            onClick={handleResetSession}
            title="Reset test session to preview ad again on storefront"
          >
            <RotateCcw size={14} />
            <span>RESET PREVIEW SESSION</span>
          </button>
        </div>
      </div>

      {saveError && (
        <div style={{
          backgroundColor: '#fef2f2',
          border: '1px solid #fecaca',
          color: '#b91c1c',
          padding: '0.9rem 1.4rem',
          borderRadius: '4px',
          marginBottom: '2rem',
          fontSize: '0.86rem',
          wordBreak: 'break-word'
        }}>
          {saveError}
        </div>
      )}

      {savedSuccess && (
        <div style={{
          backgroundColor: 'var(--status-success-bg)',
          border: '1px solid var(--status-success-border)',
          color: 'var(--status-success-text)',
          padding: '0.9rem 1.4rem',
          borderRadius: '4px',
          marginBottom: '2rem',
          display: 'flex',
          alignItems: 'center',
          gap: '0.8rem',
          fontSize: '0.86rem'
        }}>
          <Check size={18} />
          <span>Popup advertisement changes saved and synchronized with the storefront.</span>
        </div>
      )}

      {/* Main Grid: Controls on Left, Live Device Simulation on Right */}
      <div style={{ display: 'grid', gridTemplateColumns: '1.15fr 0.85fr', gap: '2rem' }}>

        {/* Left Column */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.8rem' }}>

          {/* 1. Create New Popup */}
          <div className="admin-card" style={{ padding: '1.6rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', marginBottom: '1.2rem' }}>
              <Plus size={16} color="var(--gold-bright)" />
              <h3 style={cardTitleStyle}>Create New Popup</h3>
            </div>

            <div style={{ marginBottom: '1.4rem' }}>
              <label style={labelStyle}>PASTE CLOUDINARY LINK OR IMAGE URL</label>
              <input
                type="text"
                value={draft.imageUrl}
                onChange={(e) => setDraft((prev) => ({ ...prev, imageUrl: e.target.value, publicId: '' }))}
                placeholder="e.g. https://res.cloudinary.com/..."
                style={inputStyle}
              />
              {draft.imageUrl.includes('cloudinary') && (
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '0.72rem', color: '#60a5fa', marginTop: '6px', backgroundColor: 'rgba(59, 130, 246, 0.1)', padding: '3px 8px', borderRadius: '2px', border: '1px solid rgba(59, 130, 246, 0.3)' }}>
                  <Cloud size={12} />
                  <span>Hosted on Cloudinary Global CDN</span>
                </div>
              )}
            </div>

            <div style={{ marginBottom: '1.4rem' }}>
              <label style={labelStyle}>OR UPLOAD A BANNER FILE (DIRECT TO CLOUDINARY)</label>
              <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
                <label
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.6rem',
                    padding: '0.75rem 1.4rem',
                    backgroundColor: isUploading ? 'rgba(197, 160, 89, 0.1)' : 'rgba(255, 255, 255, 0.05)',
                    border: '1px dashed var(--gold-border)',
                    borderRadius: '2px',
                    color: 'var(--gold-bright)',
                    cursor: isUploading ? 'wait' : 'pointer',
                    fontSize: '0.8rem',
                    fontWeight: 600,
                    transition: 'all 0.2s ease'
                  }}
                >
                  {isUploading ? (
                    <>
                      <Loader2 size={15} className="spin-animation" />
                      <span>UPLOADING TO CLOUDINARY...</span>
                    </>
                  ) : (
                    <>
                      <Upload size={14} />
                      <span>SELECT IMAGE FILE FROM COMPUTER</span>
                    </>
                  )}
                  <input
                    type="file"
                    accept="image/*"
                    disabled={isUploading}
                    onChange={handleFileUpload}
                    style={{ display: 'none' }}
                  />
                </label>

                {uploadStatusMsg && (
                  <span style={{ fontSize: '0.78rem', color: uploadStatusMsg.startsWith('✓') ? '#4ade80' : 'var(--gold-bright)', fontWeight: 500 }}>
                    {uploadStatusMsg}
                  </span>
                )}
              </div>
            </div>

            <div style={{ marginBottom: '1.4rem' }}>
              <label style={{ ...labelStyle, marginBottom: '0.5rem' }}>ON-CLICK REDIRECT DESTINATION (OPTIONAL)</label>
              <input
                type="text"
                value={draft.targetUrl}
                onChange={(e) => setDraft((prev) => ({ ...prev, targetUrl: e.target.value }))}
                placeholder="e.g. /collection or /concierge or external URL"
                style={inputStyle}
              />
            </div>

            <div style={{ marginBottom: '1.4rem' }}>
              <label style={labelStyle}>ALT TEXT</label>
              <input
                type="text"
                value={draft.altText}
                onChange={(e) => setDraft((prev) => ({ ...prev, altText: e.target.value }))}
                placeholder={DEFAULT_ALT}
                style={inputStyle}
              />
            </div>

            <button
              type="button"
              onClick={handleCreatePopup}
              disabled={!canCreate}
              style={{
                width: '100%',
                height: '52px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '0.6rem',
                backgroundColor: canCreate ? '#121316' : '#e4e1da',
                color: canCreate ? '#ffffff' : '#8a867c',
                border: 'none',
                borderRadius: '4px',
                fontSize: '0.85rem',
                fontWeight: 600,
                letterSpacing: '0.12em',
                cursor: canCreate ? 'pointer' : 'not-allowed'
              }}
            >
              {isSaving ? (
                <>
                  <Loader2 size={16} className="spin-animation" />
                  <span>SAVING...</span>
                </>
              ) : (
                <>
                  <Plus size={16} />
                  <span>CREATE POPUP</span>
                </>
              )}
            </button>
          </div>

          {/* 2. Popup Library */}
          <div className="admin-card" style={{ padding: '1.6rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', marginBottom: '1.2rem' }}>
              <Layers size={16} color="var(--gold-bright)" />
              <h3 style={cardTitleStyle}>Popup Library ({popups.length})</h3>
            </div>

            {libraryMsg && (
              <div style={{ fontSize: '0.8rem', color: libraryMsg.startsWith('✓') ? '#15803d' : '#b45309', marginBottom: '1rem' }}>
                {libraryMsg}
              </div>
            )}

            {popups.length === 0 ? (
              <p style={{ fontSize: '0.82rem', color: 'var(--text-light-muted)', margin: 0 }}>
                No popups yet. Create one above and it will appear here.
              </p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                {popups.map((popup) => {
                  const isActive = popup.id === activePopupId;
                  return (
                    <div
                      key={popup.id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '1.2rem',
                        padding: '1rem',
                        backgroundColor: isActive ? '#fbf9f5' : '#ffffff',
                        border: isActive ? '1px solid var(--gold-border)' : '1px solid var(--border-dark)',
                        borderRadius: '3px'
                      }}
                    >
                      <img
                        src={popup.imageUrl}
                        alt={popup.altText}
                        style={{
                          width: '96px',
                          height: '120px',
                          objectFit: 'cover',
                          borderRadius: '2px',
                          border: '1px solid var(--border-dark)',
                          flexShrink: 0
                        }}
                      />

                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '6px' }}>
                          <span style={{ fontSize: '0.86rem', color: '#121316', fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {popup.altText}
                          </span>
                          {isActive && (
                            <span style={{ fontSize: '0.6rem', fontWeight: 700, letterSpacing: '0.12em', color: 'var(--status-success-text)', backgroundColor: 'var(--status-success-bg)', border: '1px solid var(--status-success-border)', padding: '2px 6px', borderRadius: '2px' }}>
                              LIVE
                            </span>
                          )}
                        </div>
                        <div style={{ fontSize: '0.74rem', color: 'var(--text-light-muted)', wordBreak: 'break-all' }}>
                          Redirects to: {popup.targetUrl}
                        </div>
                        {popup.createdAt && (
                          <div style={{ fontSize: '0.7rem', color: 'var(--text-light-muted)', marginTop: '4px' }}>
                            Created {new Date(popup.createdAt).toLocaleString()}
                          </div>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => handleToggleActive(popup.id)}
                        disabled={isSaving}
                        title={isActive ? 'Turn off this popup' : 'Show this popup on Home (turns off any other popup)'}
                        style={pillButtonStyle(isActive, isSaving)}
                      >
                        {isActive ? (
                          <>
                            <Check size={13} />
                            <span>ACTIVE ON HOME</span>
                          </>
                        ) : (
                          <span>SET ACTIVE</span>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => handleDelete(popup)}
                        disabled={isSaving}
                        title="Delete this popup and its image permanently"
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '6px',
                          padding: '0.5rem 0.9rem',
                          backgroundColor: '#ffffff',
                          color: '#121316',
                          border: '1px solid #cfc9bc',
                          borderRadius: '4px',
                          fontSize: '0.72rem',
                          fontWeight: 600,
                          letterSpacing: '0.1em',
                          cursor: isSaving ? 'wait' : 'pointer',
                          opacity: isSaving ? 0.6 : 1,
                          flexShrink: 0
                        }}
                      >
                        <Trash2 size={13} />
                        <span>DELETE</span>
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* 3. Display Frequency */}
          <div className="admin-card" style={{ padding: '1.6rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', marginBottom: '1.2rem' }}>
              <LinkIcon size={16} color="var(--gold-bright)" />
              <h3 style={cardTitleStyle}>Visitor Frequency</h3>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.8rem' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', color: '#121316', fontSize: '0.84rem', cursor: 'pointer' }}>
                <input
                  type="radio"
                  name="frequency"
                  checked={showOncePerSession === true}
                  onChange={() => handleFrequencyChange(true)}
                  style={{ accentColor: 'var(--gold-bright)' }}
                />
                <span>Show once per browsing session (Recommended session experience)</span>
              </label>

              <label style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', color: '#121316', fontSize: '0.84rem', cursor: 'pointer' }}>
                <input
                  type="radio"
                  name="frequency"
                  checked={showOncePerSession === false}
                  onChange={() => handleFrequencyChange(false)}
                  style={{ accentColor: 'var(--gold-bright)' }}
                />
                <span>Show on every arrival to the Home page</span>
              </label>
            </div>
          </div>

        </div>

        {/* Right Column: Preview of the popup being created */}
        <div>
          <div className="admin-card" style={{ padding: '1.6rem', position: 'sticky', top: '1.5rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.2rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <Eye size={16} color="var(--gold-bright)" />
                <h3 style={cardTitleStyle}>Draft Preview</h3>
              </div>

              <div style={{ display: 'flex', gap: '4px', backgroundColor: '#f3f1ec', border: '1px solid var(--border-dark)', padding: '3px', borderRadius: '6px' }}>
                <button
                  type="button"
                  onClick={() => setPreviewDevice('desktop')}
                  style={{
                    background: previewDevice === 'desktop' ? 'var(--bg-sidebar)' : 'none',
                    color: previewDevice === 'desktop' ? '#ffffff' : 'var(--text-light-secondary)',
                    border: 'none',
                    padding: '4px 8px',
                    borderRadius: '2px',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '4px',
                    fontSize: '0.72rem',
                    fontWeight: 600
                  }}
                >
                  <Monitor size={13} />
                  <span>Desktop</span>
                </button>

                <button
                  type="button"
                  onClick={() => setPreviewDevice('mobile')}
                  style={{
                    background: previewDevice === 'mobile' ? 'var(--gold-bright)' : 'none',
                    color: previewDevice === 'mobile' ? '#000000' : 'var(--text-light-muted)',
                    border: 'none',
                    padding: '4px 8px',
                    borderRadius: '2px',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '4px',
                    fontSize: '0.72rem',
                    fontWeight: 600
                  }}
                >
                  <Smartphone size={13} />
                  <span>Mobile</span>
                </button>
              </div>
            </div>

            <div
              style={{
                backgroundColor: '#f8f6f0',
                border: '1px solid var(--border-dark)',
                borderRadius: '4px',
                padding: previewDevice === 'mobile' ? '2.5rem 1rem' : '2.5rem',
                minHeight: '440px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                position: 'relative',
                overflow: 'hidden'
              }}
            >
              <div style={{
                position: 'absolute',
                inset: 0,
                opacity: 0.15,
                filter: 'blur(4px)',
                backgroundImage: 'url(/images/hero_model.webp)',
                backgroundSize: 'cover',
                backgroundPosition: 'center',
                pointerEvents: 'none'
              }} />

              {previewUrl ? (
                <div style={{
                  position: 'relative',
                  width: previewDevice === 'mobile' ? '240px' : '340px',
                  borderRadius: '3px',
                  overflow: 'hidden',
                  boxShadow: '0 20px 50px rgba(0, 0, 0, 0.9)',
                  border: '1px solid var(--gold-border)',
                  animation: 'sloganFadeIn 0.3s ease forwards'
                }}>
                  <div style={{
                    position: 'absolute', top: '10px', right: '10px', width: '26px', height: '26px',
                    borderRadius: '50%', backgroundColor: 'rgba(0, 0, 0, 0.75)',
                    border: '1px solid rgba(255, 255, 255, 0.25)', color: '#ffffff',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    fontSize: '0.75rem', zIndex: 10
                  }}>
                    ✕
                  </div>

                  <img
                    src={previewUrl}
                    alt="Preview"
                    style={{
                      width: '100%',
                      height: 'auto',
                      maxHeight: previewDevice === 'mobile' ? '320px' : '450px',
                      objectFit: 'cover',
                      display: 'block'
                    }}
                  />

                  {draft.targetUrl && (
                    <div style={{
                      position: 'absolute', bottom: '8px', left: '8px', right: '8px',
                      backgroundColor: 'rgba(11, 11, 12, 0.85)', backdropFilter: 'blur(8px)',
                      padding: '4px 8px', borderRadius: '2px', fontSize: '0.64rem',
                      color: 'var(--gold-bright)', display: 'flex', alignItems: 'center',
                      gap: '4px', justifyContent: 'center'
                    }}>
                      <ExternalLink size={10} />
                      <span>CLICK REDIRECTS TO: {draft.targetUrl}</span>
                    </div>
                  )}
                </div>
              ) : (
                <div style={{ textAlign: 'center', color: 'var(--text-light-muted)', position: 'relative', zIndex: 2 }}>
                  <div style={{ fontSize: '1.8rem', marginBottom: '0.5rem' }}>🖼️</div>
                  <div style={{ color: '#121316', fontWeight: 600, fontSize: '0.9rem', marginBottom: '4px' }}>
                    No visual selected
                  </div>
                  <p style={{ fontSize: '0.76rem', maxWidth: '240px', margin: '0 auto' }}>
                    Paste a Cloudinary link or upload a file to preview the popup here.
                  </p>
                </div>
              )}
            </div>

            <div style={{ marginTop: '1rem', fontSize: '0.74rem', color: 'var(--text-light-muted)', textAlign: 'center' }}>
              ✦ Only the popup marked LIVE in the library is shown on the storefront.
            </div>
          </div>
        </div>

      </div>
    </div>
  );
};
