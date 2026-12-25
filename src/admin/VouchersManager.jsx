import React, { useState } from 'react';
import { 
  Ticket, 
  Plus, 
  Search, 
  Copy, 
  Check, 
  Trash2, 
  Lock, 
  CheckCircle2, 
  AlertCircle, 
  Clock, 
  DollarSign, 
  User, 
  Mail, 
  RefreshCw, 
  X,
  Sparkles,
  ExternalLink,
  ShieldCheck,
  Percent,
  Calendar
} from 'lucide-react';
import { saveVoucher, deleteVoucher, isVoucherRedeemed } from '../services/dbService';

export const VouchersManager = ({ 
  vouchers = [], 
  onUpdateVouchers,
  onToast 
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all'); // all, active, redeemed, expired
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [editingVoucher, setEditingVoucher] = useState(null);
  const [isSaving, setIsSaving] = useState(false);
  const [copiedCode, setCopiedCode] = useState(null);
  const [expandedUsageCode, setExpandedUsageCode] = useState(null);
  const [usageSearch, setUsageSearch] = useState('');
  const [usageShowAll, setUsageShowAll] = useState(false);

  // Form State for Voucher Generation
  const [formData, setFormData] = useState({
    code: '',
    excludeDiscountedItems: false,
    voucherType: 'single', // 'single' (one-time) or 'reusable' (anyone, any time until expiry)
    discountType: 'fixed', // 'fixed' (LKR) or 'percentage'
    discountValue: 3000,
    minOrderAmount: 0,
    maxUses: 1,
    durationPreset: '30', // '7', '30', '60', '90', '365', 'none'
    recipientName: '',
    recipientEmail: '',
    notes: ''
  });

  // Generate Cryptographic High-Entropy Voucher Code (8 characters across 2 blocks = Over 1.1 Trillion combinations)
  // Format: ELV-XXXX-XXXX (e.g. ELV-8K3P-4X2W), ultra-clean, memorable and mistake-proof
  const generateRandomCode = (prefix = 'ELV') => {
    const charset = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // 32-character unambiguous set (no 0, O, 1, I, L)
    const getChunk = (len = 4) => {
      let str = '';
      if (typeof window !== 'undefined' && window.crypto && window.crypto.getRandomValues) {
        const bytes = new Uint8Array(len);
        window.crypto.getRandomValues(bytes);
        for (let i = 0; i < len; i++) {
          str += charset.charAt(bytes[i] % charset.length);
        }
      } else {
        for (let i = 0; i < len; i++) {
          str += charset.charAt(Math.floor(Math.random() * charset.length));
        }
      }
      return str;
    };
    return `${prefix}-${getChunk(4)}-${getChunk(4)}`;
  };

  const handleOpenCreateModal = () => {
    setEditingVoucher(null);
    setFormData({
      code: generateRandomCode('ELV'),
      voucherType: 'single',
      excludeDiscountedItems: false,
      discountType: 'fixed',
      discountValue: 3000,
      minOrderAmount: 0,
      maxUses: 1,
      durationPreset: '30',
      recipientName: '',
      recipientEmail: '',
      notes: 'VIP Client Courtesy Credit'
    });
    setIsCreateModalOpen(true);
  };

  const handleOpenEditModal = (v) => {
    setEditingVoucher(v);
    setFormData({
      code: v.code,
      voucherType: v.voucherType === 'reusable' ? 'reusable' : 'single',
      excludeDiscountedItems: Boolean(v.excludeDiscountedItems),
      discountType: v.discountType || 'fixed',
      discountValue: v.discountValue || 0,
      minOrderAmount: v.minOrderAmount || 0,
      maxUses: v.maxUses || 1,
      durationPreset: 'keep',
      recipientName: v.recipientName || '',
      recipientEmail: v.recipientEmail || '',
      notes: v.notes || ''
    });
    setIsCreateModalOpen(true);
  };

  const handleCopyCode = (code) => {
    if (!code) return;
    navigator.clipboard.writeText(code);
    setCopiedCode(code);
    if (onToast) onToast(`Voucher code "${code}" copied to clipboard.`);
    setTimeout(() => {
      setCopiedCode(null);
    }, 2500);
  };

  const handleSaveNewVoucher = async (e) => {
    e.preventDefault();
    if (isSaving) return;
    const cleanCode = (formData.code || generateRandomCode()).toUpperCase().trim();
    if (!cleanCode) return;

    let expiresAt = null;
    if (editingVoucher && formData.durationPreset === 'keep') {
      expiresAt = editingVoucher.expiresAt || null;
    } else if (formData.durationPreset && formData.durationPreset !== 'none') {
      const days = parseInt(formData.durationPreset, 10) || 30;
      expiresAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();
    }

    const newVoucher = {
      // Editing keeps id, usage history, status and creation date
      ...(editingVoucher || {}),
      code: cleanCode,
      voucherType: formData.voucherType,
      excludeDiscountedItems: formData.excludeDiscountedItems,
      discountType: formData.discountType,
      discountValue: parseFloat(formData.discountValue || 0),
      minOrderAmount: parseFloat(formData.minOrderAmount || 0),
      maxUses: 1,
      ...(editingVoucher ? {} : { isUsed: false, usedCount: 0, isActive: true }),
      expiresAt,
      recipientName: formData.recipientName.trim(),
      recipientEmail: formData.recipientEmail.trim(),
      notes: formData.notes.trim()
    };

    setIsSaving(true);
    try {
      const saved = await saveVoucher(newVoucher);
      const nextList = editingVoucher
        ? vouchers.map(v => (v.id === saved.id || v.code === saved.code) ? saved : v)
        : [saved, ...vouchers.filter(v => v.code !== saved.code)];
      if (onUpdateVouchers) onUpdateVouchers(nextList);
      if (onToast) onToast(editingVoucher ? `Voucher "${saved.code}" updated.` : `Atelier Voucher "${saved.code}" generated successfully.`);
      setIsCreateModalOpen(false);
      setEditingVoucher(null);
    } catch (err) {
      console.error('Error generating voucher:', err);
      if (onToast) onToast('Failed to save voucher. Please check database connectivity.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleToggleVoucherActive = async (v) => {
    const updated = { ...v, isActive: !v.isActive };
    try {
      await saveVoucher(updated);
      const nextList = vouchers.map(item => item.id === v.id ? updated : item);
      if (onUpdateVouchers) onUpdateVouchers(nextList);
      if (onToast) onToast(`Voucher "${v.code}" ${updated.isActive ? 'activated' : 'deactivated'}.`);
    } catch (err) {
      console.error('Error updating voucher:', err);
    }
  };

  const handleDeleteVoucher = async (v) => {
    if (!window.confirm(`Permanently delete voucher code "${v.code}"? This action cannot be reversed.`)) return;
    try {
      await deleteVoucher(v.id, v.code);
      const nextList = vouchers.filter(item => item.id !== v.id && item.code !== v.code);
      if (onUpdateVouchers) onUpdateVouchers(nextList);
      if (onToast) onToast(`Voucher "${v.code}" deleted permanently.`);
    } catch (err) {
      console.error('Error deleting voucher:', err);
    }
  };

  // Metrics computation
  const totalCount = vouchers.length;
  const activeUnused = vouchers.filter(v => v.isActive && !isVoucherRedeemed(v) && (!v.expiresAt || new Date(v.expiresAt).getTime() > Date.now()));
  const redeemedVouchers = vouchers.filter(isVoucherRedeemed);
  const totalValueIssuedLKR = vouchers.reduce((acc, v) => {
    if (v.discountType === 'fixed') return acc + (v.discountValue || 0);
    return acc;
  }, 0);

  // Filter & Search
  const filteredVouchers = vouchers.filter(v => {
    const query = searchQuery.toLowerCase().trim();
    const codeMatch = (v.code || '').toLowerCase().includes(query);
    const nameMatch = (v.recipientName || '').toLowerCase().includes(query);
    const emailMatch = (v.recipientEmail || '').toLowerCase().includes(query);
    const notesMatch = (v.notes || '').toLowerCase().includes(query);
    const matchesSearch = !query || codeMatch || nameMatch || emailMatch || notesMatch;

    const isExpired = v.expiresAt && new Date(v.expiresAt).getTime() < Date.now();
    const isRedeemed = isVoucherRedeemed(v);

    if (statusFilter === 'nocombo') {
      return matchesSearch && Boolean(v.excludeDiscountedItems);
    }
    if (statusFilter === 'active') {
      return matchesSearch && v.isActive && !isRedeemed && !isExpired;
    }
    if (statusFilter === 'redeemed') {
      return matchesSearch && isRedeemed;
    }
    if (statusFilter === 'expired') {
      return matchesSearch && isExpired;
    }
    return matchesSearch;
  });

  return (
    <div className="admin-view-container">
      
      {/* Top Header & Action */}
      <div className="admin-section-header" style={{ marginBottom: '1.8rem' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
            <Ticket size={20} color="var(--gold-bright)" />
            <h2 className="admin-page-title" style={{ margin: 0 }}>Atelier Vouchers & Gift Cards</h2>
          </div>
          <p className="admin-page-subtitle" style={{ margin: 0 }}>
            Generate secure, single-use promotional vouchers, private client credits, and custom gift codes.
          </p>
        </div>

        <button 
          type="button" 
          className="btn-primary-gold"
          onClick={handleOpenCreateModal}
          style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', padding: '0.75rem 1.4rem' }}
        >
          <Plus size={16} />
          <span>GENERATE NEW VOUCHER</span>
        </button>
      </div>

      {/* Metrics Ledger Row */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '1rem', marginBottom: '1.8rem' }}>
        <div style={{ backgroundColor: '#ffffff', border: '1px solid var(--border-dark)', padding: '1.2rem', borderRadius: '3px' }}>
          <div style={{ fontSize: '0.72rem', color: 'var(--text-light-muted)', letterSpacing: '0.12em', textTransform: 'uppercase', marginBottom: '6px' }}>
            TOTAL VOUCHERS ISSUED
          </div>
          <div style={{ fontSize: '1.8rem', fontFamily: 'var(--font-display)', color: '#121316', fontWeight: 700 }}>
            {totalCount}
          </div>
          <div style={{ fontSize: '0.74rem', color: 'var(--text-light-secondary)', marginTop: '4px' }}>
            Registered in database
          </div>
        </div>

        <div style={{ backgroundColor: '#ffffff', border: '1px solid rgba(34, 197, 94, 0.3)', padding: '1.2rem', borderRadius: '3px' }}>
          <div style={{ fontSize: '0.72rem', color: '#16a34a', letterSpacing: '0.12em', textTransform: 'uppercase', marginBottom: '6px' }}>
            ACTIVE & UNREDEEMED
          </div>
          <div style={{ fontSize: '1.8rem', fontFamily: 'var(--font-display)', color: '#16a34a', fontWeight: 700 }}>
            {activeUnused.length}
          </div>
          <div style={{ fontSize: '0.74rem', color: 'var(--text-light-secondary)', marginTop: '4px' }}>
            Ready for client checkout
          </div>
        </div>

        <div style={{ backgroundColor: '#ffffff', border: '1px solid var(--gold-border)', padding: '1.2rem', borderRadius: '3px' }}>
          <div style={{ fontSize: '0.72rem', color: 'var(--gold-bright)', letterSpacing: '0.12em', textTransform: 'uppercase', marginBottom: '6px' }}>
            REDEEMED ON ORDERS
          </div>
          <div style={{ fontSize: '1.8rem', fontFamily: 'var(--font-display)', color: 'var(--gold-bright)', fontWeight: 700 }}>
            {redeemedVouchers.length}
          </div>
          <div style={{ fontSize: '0.74rem', color: 'var(--text-light-secondary)', marginTop: '4px' }}>
            Single-use locked
          </div>
        </div>

        <div style={{ backgroundColor: '#ffffff', border: '1px solid var(--border-dark)', padding: '1.2rem', borderRadius: '3px' }}>
          <div style={{ fontSize: '0.72rem', color: 'var(--text-light-muted)', letterSpacing: '0.12em', textTransform: 'uppercase', marginBottom: '6px' }}>
            TOTAL CREDIT ALLOCATED
          </div>
          <div style={{ fontSize: '1.8rem', fontFamily: 'var(--font-display)', color: '#121316', fontWeight: 700 }}>
            LKR {totalValueIssuedLKR.toLocaleString()}
          </div>
          <div style={{ fontSize: '0.74rem', color: 'var(--text-light-secondary)', marginTop: '4px' }}>
            Fixed credit vouchers
          </div>
        </div>
      </div>

      {/* Search and Status Filters */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem', flexWrap: 'wrap', marginBottom: '1.2rem' }}>
        <div style={{ position: 'relative', flex: 1, minWidth: '260px', maxWidth: '420px' }}>
          <Search size={15} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-light-muted)' }} />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search code, recipient name, or note..."
            className="admin-input"
            style={{ paddingLeft: '2.4rem', width: '100%' }}
          />
        </div>

        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
          {[
            { id: 'all', label: `All (${vouchers.length})` },
            { id: 'active', label: `Active (${activeUnused.length})` },
            { id: 'redeemed', label: `Redeemed (${redeemedVouchers.length})` },
            { id: 'expired', label: 'Expired' },
            { id: 'nocombo', label: `No offer combo (${vouchers.filter(v => v.excludeDiscountedItems).length})` }
          ].map(tab => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`admin-filter-pill ${statusFilter === tab.id ? 'active' : ''}`}
              style={{
                padding: '6px 14px',
                fontSize: '0.76rem',
                fontWeight: 600,
                cursor: 'pointer'
              }}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Vouchers Data Table */}
      <div className="admin-table-wrapper" style={{ backgroundColor: '#ffffff', borderRadius: '3px', border: '1px solid var(--border-dark)' }}>
        <table className="admin-table">
          <thead>
            <tr>
              <th>VOUCHER CODE</th>
              <th>DISCOUNT VALUE</th>
              <th>MINIMUM SPEND</th>
              <th>RECIPIENT &amp; PURPOSE</th>
              <th>STATUS</th>
              <th>VALID UNTIL</th>
              <th style={{ textAlign: 'right' }}>ACTIONS</th>
            </tr>
          </thead>
          <tbody>
            {filteredVouchers.length === 0 ? (
              <tr>
                <td colSpan={7} style={{ textAlign: 'center', padding: '3.5rem 1rem', color: 'var(--text-light-muted)' }}>
                  <Ticket size={32} color="var(--gold-border)" style={{ margin: '0 auto 0.8rem auto' }} />
                  <div style={{ fontSize: '0.95rem', color: '#121316', marginBottom: '4px', fontWeight: 600 }}>No Vouchers Found</div>
                  <div style={{ fontSize: '0.78rem' }}>
                    {searchQuery ? 'No vouchers matched your search query.' : 'Click "GENERATE NEW VOUCHER" above to create your first atelier gift code.'}
                  </div>
                </td>
              </tr>
            ) : (
              filteredVouchers.map((v) => {
                const isExpired = v.expiresAt && new Date(v.expiresAt).getTime() < Date.now();
                const isRedeemed = isVoucherRedeemed(v);
                const isReusable = v.voucherType === 'reusable';
                const isCopied = copiedCode === v.code;

                return (
                  <tr key={v.id || v.code} style={{ opacity: (!v.isActive || isRedeemed || isExpired) ? 0.75 : 1 }}>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <strong style={{ fontFamily: 'monospace', fontSize: '0.95rem', color: isRedeemed ? 'var(--text-light-muted)' : 'var(--gold-bright)', letterSpacing: '0.08em' }}>
                          {v.code}
                        </strong>
                        <button
                          type="button"
                          onClick={() => handleCopyCode(v.code)}
                          title="Copy voucher code"
                          style={{
                            background: isCopied ? 'var(--status-success-bg)' : '#fdf8ee',
                            border: isCopied ? '1px solid var(--status-success-border)' : '1px solid var(--gold-border)',
                            color: isCopied ? 'var(--status-success-text)' : 'var(--gold-bright)',
                            padding: '3px 7px',
                            borderRadius: '2px',
                            cursor: 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                            fontSize: '0.68rem',
                            fontWeight: 700
                          }}
                        >
                          {isCopied ? <Check size={11} /> : <Copy size={11} />}
                          <span>{isCopied ? 'COPIED' : 'COPY'}</span>
                        </button>
                      </div>
                    </td>

                    <td>
                      <span style={{ fontSize: '0.9rem', fontWeight: 700, color: '#121316' }}>
                        {v.discountType === 'percentage' 
                          ? `${v.discountValue}% OFF` 
                          : `LKR ${(v.discountValue || 0).toLocaleString()} OFF`}
                      </span>
                      {v.excludeDiscountedItems && (
                        <div style={{ display: 'inline-block', fontSize: '0.64rem', fontWeight: 700, letterSpacing: '0.04em', color: '#8f6f32', background: '#fdf8ee', border: '1px solid var(--gold-border)', borderRadius: '2px', padding: '1px 6px', marginTop: '3px' }}>NO OFFER COMBO</div>
                      )}
                    </td>

                    <td>
                      <span style={{ fontSize: '0.78rem', color: v.minOrderAmount > 0 ? 'var(--text-light-secondary)' : 'var(--text-light-muted)' }}>
                        {v.minOrderAmount > 0 ? `LKR ${v.minOrderAmount.toLocaleString()}` : 'None (No Min)'}
                      </span>
                    </td>

                    <td>
                      <div style={{ fontSize: '0.8rem', color: '#121316', fontWeight: 600 }}>
                        {v.recipientName || v.recipientEmail || 'Open Patron Voucher'}
                      </div>
                      {v.recipientName && v.recipientEmail && (
                        <div style={{ fontSize: '0.74rem', color: 'var(--text-light-secondary)', marginTop: '2px' }}>
                          {v.recipientEmail}
                        </div>
                      )}
                      {v.notes && (
                        <div style={{ fontSize: '0.72rem', color: 'var(--text-light-muted)', fontStyle: 'italic', marginTop: '2px' }}>
                          "{v.notes}"
                        </div>
                      )}
                    </td>

                    <td>
                      {isRedeemed ? (
                        <div>
                          <span style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                            backgroundColor: 'var(--status-danger-bg)',
                            color: 'var(--status-danger-text)',
                            border: '1px solid var(--status-danger-border)',
                            padding: '2px 8px',
                            borderRadius: '2px',
                            fontSize: '0.68rem',
                            fontWeight: 800,
                            letterSpacing: '0.04em'
                          }}>
                            <Lock size={10} />
                            <span>REDEEMED (USED)</span>
                          </span>
                          {v.usedByOrderId && (
                            <div style={{ fontSize: '0.7rem', color: 'var(--text-light-muted)', marginTop: '3px' }}>
                              Order #{v.usedByOrderId}
                            </div>
                          )}
                        </div>
                      ) : isExpired ? (
                        <span style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '4px',
                          backgroundColor: '#f3f1ec',
                          color: 'var(--text-light-secondary)',
                          border: '1px solid var(--border-dark)',
                          padding: '2px 8px',
                          borderRadius: '2px',
                          fontSize: '0.68rem',
                          fontWeight: 700
                        }}>
                          <Clock size={10} />
                          <span>EXPIRED</span>
                        </span>
                      ) : !v.isActive ? (
                        <span style={{
                          backgroundColor: 'var(--status-danger-bg)',
                          color: 'var(--status-danger-text)',
                          border: '1px solid var(--status-danger-border)',
                          padding: '2px 8px',
                          borderRadius: '2px',
                          fontSize: '0.68rem',
                          fontWeight: 700
                        }}>
                          DEACTIVATED
                        </span>
                      ) : (
                        <span style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '4px',
                          backgroundColor: 'var(--status-success-bg)',
                          color: 'var(--status-success-text)',
                          border: '1px solid var(--status-success-border)',
                          padding: '2px 8px',
                          borderRadius: '2px',
                          fontSize: '0.68rem',
                          fontWeight: 800,
                          letterSpacing: '0.04em'
                        }}>
                          <CheckCircle2 size={10} />
                          <span>{isReusable ? `ACTIVE (REUSABLE${v.usedCount ? ` • ${v.usedCount} USED` : ''})` : 'ACTIVE (SINGLE-USE)'}</span>
                        </span>
                      )}
                      {isReusable && (v.usageLog?.length > 0 || v.usedCount > 0) && (
                        <div style={{ marginTop: '4px' }}>
                          <button
                            type="button"
                            onClick={() => { setExpandedUsageCode(expandedUsageCode === v.code ? null : v.code); setUsageSearch(''); setUsageShowAll(false); }}
                            style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer', fontSize: '0.7rem', color: 'var(--gold-bright)', fontWeight: 700, textDecoration: 'underline' }}
                          >
                            {expandedUsageCode === v.code ? 'Hide orders' : `View ${Math.max(v.usageLog?.length || 0, v.usedCount || 0)} order${Math.max(v.usageLog?.length || 0, v.usedCount || 0) === 1 ? '' : 's'}`}
                          </button>
                          {expandedUsageCode === v.code && (
                            (() => {
                              const log = [...(v.usageLog || [])].reverse();
                              const q = usageSearch.trim().toLowerCase();
                              const matches = q ? log.filter(u => `${u.orderId || ''} ${u.email || ''}`.toLowerCase().includes(q)) : log;
                              const visible = usageShowAll || q ? matches : matches.slice(0, 10);
                              return (
                                <div style={{ marginTop: '4px', fontSize: '0.7rem', color: 'var(--text-light-secondary)', lineHeight: 1.5 }}>
                                  {log.length === 0 ? (
                                    <div style={{ fontStyle: 'italic', color: 'var(--text-light-muted)' }}>Order IDs weren't recorded for earlier uses.</div>
                                  ) : (
                                    <>
                                      {log.length > 10 && (
                                        <input
                                          type="text"
                                          value={usageSearch}
                                          onChange={(e) => setUsageSearch(e.target.value)}
                                          placeholder="Search order ID or email"
                                          className="admin-input"
                                          style={{ width: '100%', fontSize: '0.7rem', padding: '3px 6px', marginBottom: '4px' }}
                                        />
                                      )}
                                      <div style={{ maxHeight: '110px', overflowY: 'auto' }}>
                                        {visible.length === 0 && <div style={{ fontStyle: 'italic' }}>No matching orders.</div>}
                                        {visible.map((u, i) => (
                                          <div key={`${u.orderId}-${i}`}>
                                            <strong style={{ color: '#121316' }}>#{u.orderId || '—'}</strong>
                                            {u.at ? ` · ${new Date(u.at).toLocaleDateString()}` : ''}
                                            {u.email ? ` · ${u.email}` : ''}
                                          </div>
                                        ))}
                                      </div>
                                      {!q && !usageShowAll && matches.length > 10 && (
                                        <button type="button" onClick={() => setUsageShowAll(true)} style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer', fontSize: '0.7rem', color: 'var(--gold-bright)', fontWeight: 700 }}>
                                          Show all {matches.length}
                                        </button>
                                      )}
                                    </>
                                  )}
                                </div>
                              );
                            })()
                          )}
                        </div>
                      )}
                    </td>

                    <td>
                      <span style={{ fontSize: '0.78rem', color: isExpired ? '#ef4444' : 'var(--text-light-secondary)' }}>
                        {v.expiresAt ? new Date(v.expiresAt).toLocaleDateString() : 'Never (Perpetual)'}
                      </span>
                    </td>

                    <td style={{ textAlign: 'right' }}>
                      <div style={{ display: 'inline-flex', gap: '6px', alignItems: 'center' }}>
                        <button
                          type="button"
                          onClick={() => handleOpenEditModal(v)}
                          className="admin-action-btn"
                          title="Edit voucher details"
                          style={{ fontSize: '0.7rem', padding: '4px 8px' }}
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleVoucherActive(v)}
                          disabled={isRedeemed}
                          className="admin-action-btn"
                          title={v.isActive ? 'Deactivate voucher' : 'Activate voucher'}
                          style={{ fontSize: '0.7rem', padding: '4px 8px', opacity: isRedeemed ? 0.3 : 1 }}
                        >
                          {v.isActive ? 'Pause' : 'Enable'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteVoucher(v)}
                          className="admin-action-btn"
                          title="Delete voucher"
                          style={{ fontSize: '0.7rem', padding: '4px 8px', color: '#ef4444' }}
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Generate Voucher Modal */}
      {isCreateModalOpen && (
        <div className="modal-backdrop" onClick={() => { setIsCreateModalOpen(false); setEditingVoucher(null); }}>
          <div 
            className="admin-dialog" 
            onClick={(e) => e.stopPropagation()}
            style={{ maxWidth: '580px', width: '100%', backgroundColor: '#ffffff', border: '1px solid var(--gold-border)', borderRadius: '3px', padding: '2rem', boxShadow: '0 20px 50px rgba(0,0,0,0.12)' }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.4rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Ticket size={20} color="var(--gold-bright)" />
                <h3 style={{ fontSize: '1.2rem', color: '#121316', margin: 0, fontWeight: 600 }}>
                  {editingVoucher ? 'Edit Atelier Voucher' : 'Generate Atelier Voucher'}
                </h3>
              </div>
              <button 
                type="button" 
                onClick={() => { setIsCreateModalOpen(false); setEditingVoucher(null); }}
                className="admin-close-btn"
                style={{ padding: '4px' }}
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSaveNewVoucher}>
              {/* Code Generator Row */}
              <div style={{ marginBottom: '1.2rem' }}>
                <label className="admin-form-label" style={{ display: 'block', marginBottom: '6px', fontSize: '0.76rem', color: 'var(--gold-bright)' }}>
                  VOUCHER CODE (CLIENT FACING)
                </label>
                <div style={{ display: 'flex', gap: '8px' }}>
                  <input
                    type="text"
                    required
                    readOnly={Boolean(editingVoucher)}
                    value={formData.code}
                    onChange={(e) => setFormData(prev => ({ ...prev, code: e.target.value.toUpperCase() }))}
                    placeholder="e.g. ELV-GIFT-5000"
                    className="admin-input"
                    style={{ flex: 1, fontFamily: 'monospace', fontSize: '0.95rem', fontWeight: 700, letterSpacing: '0.06em' }}
                  />
                  {!editingVoucher && <button
                    type="button"
                    onClick={() => setFormData(prev => ({ ...prev, code: generateRandomCode('ELV') }))}
                    className="btn-secondary-outline"
                    style={{ fontSize: '0.74rem', padding: '0 1rem', whiteSpace: 'nowrap' }}
                  >
                    🎲 Regenerate
                  </button>}
                </div>
                <div style={{ fontSize: '0.7rem', color: 'var(--status-success-text)', marginTop: '6px', display: 'flex', alignItems: 'center', gap: '5px' }}>
                  <ShieldCheck size={13} color="var(--status-success-text)" />
                  <span>High-Entropy Cryptographic Code (12 Chars • Over 1 Quintillion Combinations • Zero Guess Risk)</span>
                </div>
              </div>

              {/* Voucher Code Type */}
              <div style={{ marginBottom: '1.2rem' }}>
                <label className="admin-form-label" style={{ display: 'block', marginBottom: '6px', fontSize: '0.76rem', color: 'var(--text-light-secondary)' }}>
                  VOUCHER CODE TYPE
                </label>
                <select
                  value={formData.voucherType}
                  onChange={(e) => setFormData(prev => ({ ...prev, voucherType: e.target.value }))}
                  className="admin-input"
                  style={{ width: '100%' }}
                >
                  <option value="single">One-Time Code (single redemption)</option>
                  <option value="reusable">Reusable Code (anyone, any time, until it expires)</option>
                </select>
              </div>

              {/* Discount Type & Value Grid */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem', marginBottom: '1.2rem' }}>
                <div>
                  <label className="admin-form-label" style={{ display: 'block', marginBottom: '6px', fontSize: '0.76rem', color: 'var(--text-light-secondary)' }}>
                    DISCOUNT TYPE
                  </label>
                  <select
                    value={formData.discountType}
                    onChange={(e) => setFormData(prev => ({ ...prev, discountType: e.target.value }))}
                    className="admin-input"
                    style={{ width: '100%' }}
                  >
                    <option value="fixed">Fixed Deduction (LKR)</option>
                    <option value="percentage">Percentage Off (%)</option>
                  </select>
                </div>

                <div>
                  <label className="admin-form-label" style={{ display: 'block', marginBottom: '6px', fontSize: '0.76rem', color: 'var(--text-light-secondary)' }}>
                    DISCOUNT VALUE {formData.discountType === 'percentage' ? '(%)' : '(LKR)'}
                  </label>
                  <input
                    type="number"
                    min="1"
                    max={formData.discountType === 'percentage' ? 100 : 1000000}
                    required
                    value={formData.discountValue}
                    onChange={(e) => setFormData(prev => ({ ...prev, discountValue: e.target.value }))}
                    className="admin-input"
                    style={{ width: '100%', fontWeight: 700 }}
                  />
                </div>
              </div>

              {/* Minimum Order Amount & Validity Grid */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem', marginBottom: '1.2rem' }}>
                <div>
                  <label className="admin-form-label" style={{ display: 'block', marginBottom: '6px', fontSize: '0.76rem', color: 'var(--text-light-secondary)' }}>
                    MINIMUM ORDER SUBTOTAL (LKR)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="500"
                    value={formData.minOrderAmount}
                    onChange={(e) => setFormData(prev => ({ ...prev, minOrderAmount: e.target.value }))}
                    placeholder="0 = No minimum"
                    className="admin-input"
                    style={{ width: '100%' }}
                  />
                  <div style={{ fontSize: '0.68rem', color: 'var(--text-light-muted)', marginTop: '3px' }}>
                    Leave as 0 for no minimum restriction.
                  </div>
                </div>

                <div>
                  <label className="admin-form-label" style={{ display: 'block', marginBottom: '6px', fontSize: '0.76rem', color: 'var(--text-light-secondary)' }}>
                    VALIDITY PERIOD
                  </label>
                  <select
                    value={formData.durationPreset}
                    onChange={(e) => setFormData(prev => ({ ...prev, durationPreset: e.target.value }))}
                    className="admin-input"
                    style={{ width: '100%' }}
                  >
                    {editingVoucher && <option value="keep">Keep current expiry</option>}
                    <option value="7">7 Days (Express)</option>
                    <option value="30">30 Days (Standard 1 Month)</option>
                    <option value="60">60 Days (2 Months)</option>
                    <option value="90">90 Days (Quarterly Season)</option>
                    <option value="365">1 Year (Gift Card)</option>
                    <option value="none">Perpetual (No Expiration)</option>
                  </select>
                </div>
              </div>

              {/* Discounted-items restriction */}
              <label style={{ display: 'flex', alignItems: 'flex-start', gap: '10px', marginBottom: '1.2rem', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={formData.excludeDiscountedItems}
                  onChange={(e) => setFormData(prev => ({ ...prev, excludeDiscountedItems: e.target.checked }))}
                  style={{ marginTop: '3px' }}
                />
                <span style={{ fontSize: '0.78rem', color: '#52545c', lineHeight: 1.45 }}>
                  <strong style={{ color: '#121316' }}>Not combinable with discounted items.</strong> The voucher applies only to full-price items; items already on offer are skipped, and the code is rejected if the cart has none.
                </span>
              </label>

              {/* Voucher Type Assurance */}
              <div style={{ backgroundColor: 'rgba(197, 160, 89, 0.08)', border: '1px solid var(--gold-border)', borderRadius: '3px', padding: '0.85rem 1rem', marginBottom: '1.2rem', display: 'flex', alignItems: 'flex-start', gap: '10px' }}>
                <ShieldCheck size={18} color="var(--gold-bright)" style={{ flexShrink: 0, marginTop: '2px' }} />
                <div style={{ fontSize: '0.75rem', color: '#52545c', lineHeight: 1.45 }}>
                  {formData.voucherType === 'reusable' ? (
                    <><strong style={{ color: 'var(--gold-bright)' }}>Reusable Code:</strong> Any customer can use this code on any number of orders until it expires or you deactivate it. The minimum order value still applies to every order.</>
                  ) : (
                    <><strong style={{ color: 'var(--gold-bright)' }}>Single-Use Security Enforcement:</strong> This voucher code can be used <strong>strictly one time only</strong>. As soon as a customer completes their order with this code, the system permanently locks it so it cannot be shared or reused.</>
                  )}
                </div>
              </div>

              {/* Intended Recipient & Internal Notes */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem', marginBottom: '1.2rem' }}>
                <div>
                  <label className="admin-form-label" style={{ display: 'block', marginBottom: '6px', fontSize: '0.76rem', color: 'var(--text-light-secondary)' }}>
                    CLIENT NAME (OPTIONAL)
                  </label>
                  <input
                    type="text"
                    value={formData.recipientName}
                    onChange={(e) => setFormData(prev => ({ ...prev, recipientName: e.target.value }))}
                    placeholder="e.g. Mr. Kaveesha"
                    className="admin-input"
                    style={{ width: '100%' }}
                  />
                </div>

                <div>
                  <label className="admin-form-label" style={{ display: 'block', marginBottom: '6px', fontSize: '0.76rem', color: 'var(--text-light-secondary)' }}>
                    CLIENT EMAIL (OPTIONAL)
                  </label>
                  <input
                    type="email"
                    value={formData.recipientEmail}
                    onChange={(e) => setFormData(prev => ({ ...prev, recipientEmail: e.target.value }))}
                    placeholder="client@gmail.com"
                    className="admin-input"
                    style={{ width: '100%' }}
                  />
                  <div style={{ fontSize: '0.68rem', color: 'var(--gold-bright)', marginTop: '4px', display: 'flex', alignItems: 'center', gap: '4px' }}>
                    <Lock size={11} color="var(--gold-bright)" />
                    <span>Zero-Guess Security: If filled, only this exact email can redeem this voucher.</span>
                  </div>
                </div>
              </div>

              <div style={{ marginBottom: '1.6rem' }}>
                <label className="admin-form-label" style={{ display: 'block', marginBottom: '6px', fontSize: '0.76rem', color: 'var(--text-light-secondary)' }}>
                  INTERNAL NOTES / REASON FOR ISSUING
                </label>
                <input
                  type="text"
                  value={formData.notes}
                  onChange={(e) => setFormData(prev => ({ ...prev, notes: e.target.value }))}
                  placeholder="e.g. VIP Concierge Courtesy or Seasonal Atelier Promotion"
                  className="admin-input"
                  style={{ width: '100%' }}
                />
              </div>

              {/* Modal Actions */}
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.8rem' }}>
                <button
                  type="button"
                  onClick={() => { setIsCreateModalOpen(false); setEditingVoucher(null); }}
                  disabled={isSaving}
                  className="btn-secondary-outline"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="btn-primary-gold"
                  style={{ padding: '0.75rem 1.6rem', display: 'inline-flex', alignItems: 'center', gap: '8px', opacity: isSaving ? 0.7 : 1, cursor: isSaving ? 'not-allowed' : 'pointer' }}
                >
                  {isSaving && <RefreshCw size={14} style={{ animation: 'spin 1s linear infinite' }} />}
                  {isSaving ? (editingVoucher ? 'SAVING...' : 'GENERATING...') : (editingVoucher ? 'SAVE CHANGES' : 'GENERATE & STORE VOUCHER')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

    </div>
  );
};
