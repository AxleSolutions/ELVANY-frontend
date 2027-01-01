import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { GoogleOAuthProvider } from '@react-oauth/google';
import './index.css';
import App from './App.jsx';
import { installApiAuth } from './lib/apiAuth';

installApiAuth();

// One-time cleanup of legacy browser storage that held mock/test data, cached
// catalog/offers and plaintext credentials. All of this now comes from the live database.
[
  'elvany_catalog_cache', 'elvany_offers_cache', 'elvany_offers_allocation_data',
  'elvany_popup_ad_settings', 'elvany_local_credentials', 'elvany_pending_resets',
  'elvany_vouchers_registry', 'elvany_restock_requests', 'elvany_restock_requests_backup',
  'elvany_bespoke_designs_v1', 'elvany_newsletter_subscribers', 'elvany_reviews_registry'
].forEach((key) => {
  try { localStorage.removeItem(key); } catch {}
});

// Auto-recover from stale chunks after new production deployments
window.addEventListener('vite:preloadError', (event) => {
  event.preventDefault();
  const lastReload = sessionStorage.getItem('elvany_chunk_reload');
  const now = Date.now();
  if (!lastReload || now - parseInt(lastReload, 10) > 10000) {
    sessionStorage.setItem('elvany_chunk_reload', String(now));
    window.location.reload();
  }
});

const googleClientId = import.meta.env.VITE_GOOGLE_CLIENT_ID || '1048897515822-sample.apps.googleusercontent.com';

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <GoogleOAuthProvider clientId={googleClientId}>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </GoogleOAuthProvider>
  </StrictMode>,
);

// Register PWA Service Worker for offline capability & fast installation
if ('serviceWorker' in navigator && window.location.protocol.startsWith('http')) {
  window.addEventListener('load', async () => {
    try {
      const registration = await navigator.serviceWorker.register('/sw.js');

      // Proactively check for service worker updates when returning to PWA or window gains focus
      const checkForPwaUpdates = () => {
        if (navigator.onLine && registration) {
          registration.update().catch(() => {});
        }
      };

      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') {
          checkForPwaUpdates();
        }
      });
      window.addEventListener('focus', checkForPwaUpdates);
      window.addEventListener('online', checkForPwaUpdates);

      // Periodic update check every 20 minutes
      setInterval(checkForPwaUpdates, 20 * 60 * 1000);
    } catch (err) {
      console.warn('[ELVANY PWA] Service Worker registration note:', err);
    }
  });
}

