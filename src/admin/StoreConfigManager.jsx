import React, { useEffect, useMemo, useState } from 'react';
import { Save, Check, Loader2, SlidersHorizontal, AlertCircle, Truck } from 'lucide-react';
import { fetchStoreConfig, saveStoreConfig } from '../services/dbService';
import { STORE_CONFIG_FIELDS, DEFAULT_STORE_CONFIG, setStoreConfig } from '../lib/storeConfig';

const GROUP_ICONS = { Delivery: Truck };

export const StoreConfigManager = ({ onSaved }) => {
  const [saved, setSaved] = useState(null); // last values from the database
  const [form, setForm] = useState({});     // field values as strings while editing
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const data = await fetchStoreConfig();
      setSaved(data);
      setForm(Object.fromEntries(STORE_CONFIG_FIELDS.map((f) => [f.key, String(data[f.key] ?? DEFAULT_STORE_CONFIG[f.key])])));
    } catch (err) {
      setError(`Could not load settings from the server: ${err.message}`);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const groups = useMemo(() => {
    const map = new Map();
    STORE_CONFIG_FIELDS.forEach((f) => map.set(f.group, [...(map.get(f.group) || []), f]));
    return [...map.entries()];
  }, []);

  const fieldError = (f) => {
    const raw = form[f.key];
    if (raw === undefined || raw === '') return 'Required';
    const n = Number(raw);
    if (!Number.isInteger(n) || n < (f.min ?? 0)) return `Enter a whole number, ${f.min ?? 0} or more`;
    return '';
  };

  const hasErrors = STORE_CONFIG_FIELDS.some(fieldError);
  const dirty = saved && STORE_CONFIG_FIELDS.some((f) => Number(form[f.key]) !== saved[f.key]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (hasErrors || saving) return;
    setSaving(true);
    setError('');
    try {
      const payload = Object.fromEntries(STORE_CONFIG_FIELDS.map((f) => [f.key, Number(form[f.key])]));
      const next = await saveStoreConfig(payload);
      setSaved(next);
      setStoreConfig(next); // storefront pieces mounted in this session pick it up immediately
      onSaved?.();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="admin-view-container" style={{ maxWidth: '880px', display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
        <Loader2 size={16} className="spin-animation" /> <span>Loading configuration…</span>
      </div>
    );
  }

  return (
    <div className="admin-view-container" style={{ maxWidth: '880px' }}>
      <form onSubmit={handleSubmit} className="admin-settings-form">
        {error && (
          <div role="alert" style={{ display: 'flex', alignItems: 'flex-start', gap: '0.5rem', color: '#b42318', background: '#fef3f2', border: '1px solid #fecdca', borderRadius: 6, padding: '0.75rem 1rem', marginBottom: '1rem', fontSize: '0.86rem' }}>
            <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
            <span style={{ flex: 1 }}>{error}</span>
            {!saved && <button type="button" onClick={load} style={{ textDecoration: 'underline', background: 'none', border: 0, cursor: 'pointer', color: 'inherit' }}>Retry</button>}
          </div>
        )}

        {saved && groups.map(([group, fields], i) => {
          const Icon = GROUP_ICONS[group] || SlidersHorizontal;
          return (
            <div className="admin-card" key={group} style={i ? { marginTop: '1.5rem' } : undefined}>
              <div className="admin-card-header">
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                  <Icon size={17} color="var(--gold-bright)" />
                  <h3 className="admin-card-title">{group}</h3>
                </div>
                <span className="admin-badge-gold">LIVE · STOREFRONT & ORDERS</span>
              </div>

              <div className="admin-form-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '1.5rem', padding: '1.5rem', alignItems: 'start' }}>
                {fields.map((f) => {
                  const err = fieldError(f);
                  return (
                    <div className="form-group" key={f.key} style={{ marginBottom: 0 }}>
                      <label className="form-label" htmlFor={`cfg-${f.key}`}>{f.label}{f.unit ? ` (${f.unit})` : ''}</label>
                      <input
                        id={`cfg-${f.key}`}
                        type="number"
                        inputMode="numeric"
                        step="1"
                        min={f.min ?? 0}
                        value={form[f.key] ?? ''}
                        onChange={(e) => setForm({ ...form, [f.key]: e.target.value })}
                        className="form-input admin-input"
                        aria-invalid={Boolean(err)}
                      />
                      <div style={{ fontSize: '0.76rem', lineHeight: 1.45, marginTop: '0.5rem', color: err ? '#b42318' : '#6b6b6b' }}>{err || f.help}</div>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}

        {saved && (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '1rem', marginTop: '2rem' }}>
            {!dirty && !saving && <span style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', color: 'var(--gold-bright)', fontSize: '0.84rem' }}><Check size={16} /> Up to date</span>}
            <button type="submit" className="btn-primary-gold" style={{ padding: '0.95rem 2rem' }} disabled={!dirty || hasErrors || saving}>
              {saving ? <Loader2 size={15} className="spin-animation" /> : <Save size={15} />}
              <span>{saving ? 'SAVING…' : 'SAVE CONFIGURATION'}</span>
            </button>
          </div>
        )}
      </form>
    </div>
  );
};
