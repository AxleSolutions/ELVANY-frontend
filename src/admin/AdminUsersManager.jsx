import React, { useCallback, useEffect, useState } from 'react';
import { ShieldCheck, UserPlus, Trash2, Loader2, AlertCircle, Check, RefreshCw } from 'lucide-react';
import { getApiUrl } from '../services/dbService';

// Manage who can open the management portal. The server (not this screen) enforces every rule:
// only admins may call these endpoints, you cannot remove yourself, and the last admin stays.

const readMessage = async (res, fallback) => {
  try {
    const json = await res.json();
    return json?.message || fallback;
  } catch {
    return fallback;
  }
};

export const AdminUsersManager = ({ onChanged }) => {
  const [admins, setAdmins] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [email, setEmail] = useState('');
  const [isAdding, setIsAdding] = useState(false);
  const [feedback, setFeedback] = useState(null); // { type: 'ok' | 'error', text }
  const [confirmId, setConfirmId] = useState(null);
  const [removingId, setRemovingId] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const res = await fetch(`${getApiUrl()}/admins`);
      if (!res.ok) throw new Error(await readMessage(res, 'Could not load the admin list.'));
      const json = await res.json();
      setAdmins(Array.isArray(json.data) ? json.data : []);
    } catch (err) {
      setLoadError(err.message || 'Could not load the admin list.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const handleAdd = async (e) => {
    e.preventDefault();
    const clean = email.trim();
    if (!clean || isAdding) return;
    setIsAdding(true);
    setFeedback(null);
    try {
      const res = await fetch(`${getApiUrl()}/admins`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: clean })
      });
      const text = await readMessage(res, res.ok ? 'Admin added.' : 'Could not add the admin.');
      setFeedback({ type: res.ok ? 'ok' : 'error', text });
      if (res.ok) {
        setEmail('');
        await load();
        onChanged?.(text);
      }
    } catch {
      setFeedback({ type: 'error', text: 'Could not reach the server. Please try again.' });
    } finally {
      setIsAdding(false);
    }
  };

  const handleRemove = async (admin) => {
    setRemovingId(admin.userId);
    setFeedback(null);
    try {
      const res = await fetch(`${getApiUrl()}/admins/${admin.userId}`, { method: 'DELETE' });
      const text = await readMessage(res, res.ok ? 'Admin removed.' : 'Could not remove the admin.');
      setFeedback({ type: res.ok ? 'ok' : 'error', text });
      if (res.ok) {
        await load();
        onChanged?.(text);
      }
    } catch {
      setFeedback({ type: 'error', text: 'Could not reach the server. Please try again.' });
    } finally {
      setRemovingId(null);
      setConfirmId(null);
    }
  };

  const banner = (type, text) => (
    <div
      role={type === 'error' ? 'alert' : 'status'}
      style={{
        display: 'flex', alignItems: 'flex-start', gap: '0.5rem', marginBottom: '1rem',
        padding: '0.75rem 1rem', borderRadius: 6, fontSize: '0.86rem',
        color: type === 'error' ? '#b42318' : '#15803d',
        background: type === 'error' ? '#fef3f2' : '#ecfdf3',
        border: `1px solid ${type === 'error' ? '#fecdca' : '#bbf7d0'}`
      }}
    >
      {type === 'error' ? <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 2 }} /> : <Check size={16} style={{ flexShrink: 0, marginTop: 2 }} />}
      <span style={{ flex: 1 }}>{text}</span>
    </div>
  );

  return (
    <div className="admin-view-container" style={{ maxWidth: '880px' }}>
      {feedback && banner(feedback.type, feedback.text)}

      {/* Add admin */}
      <div className="admin-card">
        <div className="admin-card-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
            <UserPlus size={17} color="var(--gold-bright)" />
            <h3 className="admin-card-title">Add an administrator</h3>
          </div>
        </div>
        <form onSubmit={handleAdd} style={{ padding: '1.5rem' }}>
          <label className="form-label" htmlFor="new-admin-email">Email address</label>
          <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
            <input
              id="new-admin-email"
              type="email"
              required
              placeholder="name@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="form-input admin-input"
              style={{ flex: '1 1 260px' }}
            />
            <button type="submit" disabled={isAdding} className="btn-primary-gold" style={{ padding: '0.7rem 1.4rem' }}>
              {isAdding ? 'ADDING…' : 'ADD ADMIN'}
            </button>
          </div>
          <div style={{ fontSize: '0.76rem', lineHeight: 1.5, marginTop: '0.6rem', color: '#6b6b6b' }}>
            The person must sign in once at <strong>/elvanyadmin</strong> with Google first (they will see "Access denied"),
            so their account exists. Then add their email here. Administrators have full access to the portal.
          </div>
        </form>
      </div>

      {/* Current admins */}
      <div className="admin-card" style={{ marginTop: '1.5rem' }}>
        <div className="admin-card-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
            <ShieldCheck size={17} color="var(--gold-bright)" />
            <h3 className="admin-card-title">Administrators ({admins.length})</h3>
          </div>
          <button type="button" onClick={load} disabled={loading} title="Refresh" style={{ background: 'none', border: 0, cursor: 'pointer', color: 'inherit' }}>
            <RefreshCw size={15} className={loading ? 'spin-animation' : undefined} />
          </button>
        </div>

        {loadError && <div style={{ padding: '1rem 1.5rem 0' }}>{banner('error', loadError)}</div>}

        {loading && admins.length === 0 ? (
          <div style={{ padding: '1.5rem', display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
            <Loader2 size={16} className="spin-animation" /> <span>Loading administrators…</span>
          </div>
        ) : (
          <div className="admin-table-wrapper">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Email</th>
                  <th>Added</th>
                  <th style={{ textAlign: 'right' }}>Action</th>
                </tr>
              </thead>
              <tbody>
                {admins.map((a) => (
                  <tr key={a.userId}>
                    <td>
                      <strong>{a.email}</strong>
                      {a.isYou && <span className="admin-badge-gold" style={{ marginLeft: '0.6rem' }}>YOU</span>}
                    </td>
                    <td>{a.addedAt ? new Date(a.addedAt).toLocaleDateString() : '—'}</td>
                    <td style={{ textAlign: 'right' }}>
                      {a.isYou ? (
                        <span style={{ fontSize: '0.78rem', color: '#6b6b6b' }}>Signed in</span>
                      ) : confirmId === a.userId ? (
                        <span style={{ display: 'inline-flex', gap: '0.5rem', alignItems: 'center' }}>
                          <span style={{ fontSize: '0.78rem' }}>Remove access?</span>
                          <button
                            type="button"
                            disabled={removingId === a.userId}
                            onClick={() => handleRemove(a)}
                            style={{ background: '#b42318', color: '#fff', border: 0, borderRadius: 4, padding: '0.35rem 0.8rem', cursor: 'pointer', fontSize: '0.78rem' }}
                          >
                            {removingId === a.userId ? 'Removing…' : 'Yes, remove'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmId(null)}
                            style={{ background: 'none', border: '1px solid #d5cec2', borderRadius: 4, padding: '0.35rem 0.8rem', cursor: 'pointer', fontSize: '0.78rem' }}
                          >
                            Cancel
                          </button>
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmId(a.userId)}
                          title="Remove admin access"
                          style={{ background: 'none', border: 0, cursor: 'pointer', color: '#b42318', display: 'inline-flex', alignItems: 'center', gap: '0.3rem', fontSize: '0.8rem' }}
                        >
                          <Trash2 size={14} /> Remove
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
                {!loading && !loadError && admins.length === 0 && (
                  <tr><td colSpan={3} style={{ textAlign: 'center', padding: '1.5rem' }}>No administrators found.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
