import { COURIER } from '../config/siteContent';
import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { Lock, Mail, ArrowRight, ShieldCheck, AlertCircle, ArrowLeft, Check, Loader2, LogOut } from 'lucide-react';


import { AdminSidebar } from './components/AdminSidebar';
import { AdminHeader } from './components/AdminHeader';
import { AdminDashboard } from './AdminDashboard';
import { ProductsManager } from './ProductsManager';
import { OrdersManager } from './OrdersManager';
import { ReviewsModeration } from './ReviewsModeration';
import { CustomersCRM } from './CustomersCRM';
import { ConciergeSettings } from './ConciergeSettings';
import { StoreConfigManager } from './StoreConfigManager';
import { AdminUsersManager } from './AdminUsersManager';
import { OffersManager } from './OffersManager';
import { VouchersManager } from './VouchersManager';
import { PopupAdManager } from './PopupAdManager';
import { RestockRequestsManager } from './RestockRequestsManager';
import { BespokeStudioManager } from './BespokeStudioManager';
import { EmailStudio } from './EmailStudio';
import { createOrder, redeemVoucher } from '../services/dbService';
import { ProductEditModal } from './components/ProductEditModal';
import { OrderDetailsModal } from './components/OrderDetailsModal';
import { OfferEditModal } from './components/OfferEditModal';
import { DEFAULT_POPUP_AD } from '../data/popupAd';
import { 
  INITIAL_STORE_SETTINGS 
} from './data/adminMockData';
import { 
  updateOrderStatus, 
  getProducts, 
  getOrders, 
  getOffers,
  saveProduct,
  deleteProduct,
  toggleProductStatus,
  saveOffer,
  toggleOfferStatus,
  togglePromotionsSection,
  deleteOffer,
  getReviews,
  updateReviewStatus,
  toggleReviewFeatured,
  deleteReview,
  getNewsletterSubscribers,
  getRestockRequests,
  updateRestockRequestStatus,
  deleteRestockRequest,
  getBespokeDesigns,
  getVouchers
} from '../services/dbService';


import { supabase, isSupabaseConfigured } from '../lib/supabaseClient';
import { fetchIsAdmin, signInAdminWithGoogle } from '../lib/adminAuth';
import './admin.css';

// Executive sessions end after this long without any interaction (best practice for back-office tools).
const ADMIN_IDLE_TIMEOUT_MS = 30 * 60 * 1000;
// Carries the reason for an automatic sign-out across the reload into the sign-in screen.
const ADMIN_SIGNOUT_REASON_KEY = 'elvany_admin_signout_reason';

export const AdminApp = ({
  offers = [], 
  onUpdateOffers,
  products: initialProducts = [],
  onUpdateProducts,
  orders: initialOrders = [],
  onUpdateOrders,
  popupAdSettings,
  onUpdatePopupAdSettings,
  userProfile,
  loggedInUser,
  onLoginSuccess,
  onLogout,
  onNavigateHome
}) => {
  const [localPopupAd, setLocalPopupAd] = useState(() => {
    return popupAdSettings || { ...DEFAULT_POPUP_AD, enabled: false };
  });

  useEffect(() => {
    if (popupAdSettings) {
      setLocalPopupAd(popupAdSettings);
    }
  }, [popupAdSettings]);

  const handleSavePopupAd = async (updatedSettings) => {
    // One save only: the parent handler persists it, otherwise save directly. Errors reach the popup page.
    if (onUpdatePopupAdSettings) {
      await onUpdatePopupAdSettings(updatedSettings);
    } else {
      await savePopupAdSettings(updatedSettings);
    }
    setLocalPopupAd(updatedSettings);
    window.dispatchEvent(new CustomEvent('elvany_popup_ad_updated', { detail: updatedSettings }));
    showToast(`Entrance popup advertisement ${updatedSettings.enabled ? 'activated' : 'deactivated'}!`);
  };


  const navigate = useNavigate();

  // Admin access is verified by the database (public.is_admin() via the admin_users table).
  // Nothing in the browser (localStorage, display name, hardcoded email) can grant access.
  const [isAdminAuthorized, setIsAdminAuthorized] = useState(false);
  const [isCheckingAdmin, setIsCheckingAdmin] = useState(true);

  // Admin Login Form State
  const [adminEmail, setAdminEmail] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [loginError, setLoginError] = useState(() => {
    const reason = sessionStorage.getItem(ADMIN_SIGNOUT_REASON_KEY);
    sessionStorage.removeItem(ADMIN_SIGNOUT_REASON_KEY);
    return reason === 'idle' ? 'You were signed out after 30 minutes of inactivity. Please sign in again.' : '';
  });
  const [isLoggingIn, setIsLoggingIn] = useState(false);

  // Re-verify on load and whenever the Supabase session changes (Google redirect, refresh, sign-out).
  useEffect(() => {
    let cancelled = false;

    const verify = async (notifyIfDenied) => {
      const { data: { session } = {} } = (isSupabaseConfigured && supabase)
        ? await supabase.auth.getSession()
        : { data: {} };
      const ok = session ? await fetchIsAdmin() : false;
      if (cancelled) return;
      setIsAdminAuthorized(ok);
      setIsCheckingAdmin(false);
      if (session && !ok && notifyIfDenied) {
        setLoginError('Access denied. This account is not authorized for the Atelier Executive Desk.');
        await supabase.auth.signOut().catch(() => {});
      }
    };

    verify(true);

    if (!isSupabaseConfigured || !supabase) return undefined;
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_OUT') {
        setIsAdminAuthorized(false);
      } else if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED') {
        // Defer: calling Supabase inside this callback can deadlock the auth client.
        setTimeout(() => verify(true), 0);
      }
    });

    return () => {
      cancelled = true;
      subscription?.unsubscribe();
    };
  }, []);

  // Google sign-in through Supabase (creates a real session the database can check).
  const triggerAdminGoogleLogin = async () => {
    setLoginError('');
    if (!isSupabaseConfigured || !supabase) {
      setLoginError('Authentication service is not configured.');
      return;
    }
    setIsLoggingIn(true);
    const { error } = await signInAdminWithGoogle();
    if (error) {
      setIsLoggingIn(false);
      setLoginError('Google executive authentication failed. Please try again.');
    }
    // On success the browser is redirected to Google and comes back to /elvanyadmin.
  };

  const handleAdminEmailLogin = async (e) => {
    e.preventDefault();
    setLoginError('');

    if (!adminPassword) {
      setLoginError('Please enter your executive access password.');
      return;
    }
    if (!isSupabaseConfigured || !supabase) {
      setLoginError('Authentication service is not configured.');
      return;
    }

    setIsLoggingIn(true);
    const { error } = await supabase.auth.signInWithPassword({
      email: adminEmail.trim(),
      password: adminPassword
    });

    if (error) {
      setIsLoggingIn(false);
      setLoginError('Invalid executive credentials. Please verify and try again.');
      return;
    }

    const ok = await fetchIsAdmin();
    if (!ok) {
      await supabase.auth.signOut().catch(() => {});
      setIsLoggingIn(false);
      setLoginError('Access denied. This account is not authorized for the Atelier Executive Desk.');
      return;
    }

    setAdminPassword('');
    setIsAdminAuthorized(true);
    setIsLoggingIn(false);
  };

  // Sign-out: confirmation dialog, then clear session and return to the sign-in screen.
  const [isSignOutConfirmOpen, setIsSignOutConfirmOpen] = useState(false);

  const performSignOut = (reason) => {
    if (reason) sessionStorage.setItem(ADMIN_SIGNOUT_REASON_KEY, reason);
    if (onLogout) {
      onLogout();
    } else {
      setIsAdminAuthorized(false);
    }
  };

  // Automatic sign-out after a period of inactivity. Any mouse, keyboard, scroll or touch resets the timer.
  useEffect(() => {
    if (!isAdminAuthorized) return undefined;

    const activityEvents = ['mousemove', 'keydown', 'click', 'scroll', 'touchstart'];
    let idleTimer = null;

    const expireSession = () => performSignOut('idle');
    const resetIdleTimer = () => {
      clearTimeout(idleTimer);
      idleTimer = setTimeout(expireSession, ADMIN_IDLE_TIMEOUT_MS);
    };

    activityEvents.forEach((eventName) => window.addEventListener(eventName, resetIdleTimer, { passive: true }));
    resetIdleTimer();

    return () => {
      clearTimeout(idleTimer);
      activityEvents.forEach((eventName) => window.removeEventListener(eventName, resetIdleTimer));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdminAuthorized]);

  // Navigation State
  const [activeTab, setActiveTab] = useState('dashboard');
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [globalSearch, setGlobalSearch] = useState('');

  // Core Data Store (Live Database Synced — No Mock Fallbacks)
  const [localOffers, setLocalOffers] = useState(offers || []);
  const [products, setProducts] = useState(() => {
    return Array.isArray(initialProducts) && initialProducts.length > 0 ? initialProducts : [];
  });
  const [orders, setOrders] = useState(initialOrders || []);
  const [reviews, setReviews] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [subscribers, setSubscribers] = useState([]);
  const [restockRequests, setRestockRequests] = useState([]);
  const [bespokeDesigns, setBespokeDesigns] = useState([]);
  const [vouchers, setVouchers] = useState([]);
  const [settings, setSettings] = useState(INITIAL_STORE_SETTINGS);
  const [isLoadingAdmin, setIsLoadingAdmin] = useState(true);
  const [isRefreshingOrders, setIsRefreshingOrders] = useState(false);
  const pendingStatusOverridesRef = useRef(new Map());

  const preserveToggledProductVisibility = (fetchedProducts) => {
    const currentTime = Date.now();
    const pendingChanges = pendingStatusOverridesRef.current;
    if (!Array.isArray(fetchedProducts) || pendingChanges.size === 0) return fetchedProducts;
    return fetchedProducts.map(product => {
      const recentToggle = pendingChanges.get(String(product.id));
      if (!recentToggle) return product;
      if (recentToggle.expiresAt <= currentTime) {
        pendingChanges.delete(String(product.id));
        return product;
      }
      return { ...product, status: recentToggle.status, is_active: recentToggle.is_active };
    });
  };

  // Sync when initialProducts changes
  useEffect(() => {
    if (initialProducts && initialProducts.length > 0) {
      setProducts(preserveToggledProductVisibility(initialProducts));
    }
  }, [initialProducts]);

  // Sync when initialOrders changes
  useEffect(() => {
    if (initialOrders && initialOrders.length > 0) {
      setOrders(initialOrders);
    }
  }, [initialOrders]);

  // Re-fetch only the orders list (used by the Orders tab refresh button)
  const refreshOrders = async () => {
    setIsRefreshingOrders(true);
    try {
      const freshOrders = await getOrders();
      if (Array.isArray(freshOrders)) {
        setOrders(freshOrders);
        if (onUpdateOrders) onUpdateOrders(freshOrders);
      }
    } catch (err) {
      console.warn('Orders refresh failed:', err);
    } finally {
      setIsRefreshingOrders(false);
    }
  };

  // Live Database Sync on Mount
  useEffect(() => {
    async function syncAdminDatabase() {
      setIsLoadingAdmin(true);
      try {
        const [dbProducts, dbOrders, dbOffers, dbReviews, dbSubscribers, dbRestock, dbBespoke, dbVouchers] = await Promise.allSettled([
          getProducts(),
          getOrders(),
          getOffers(),
          getReviews(),
          getNewsletterSubscribers(),
          getRestockRequests(),
          getBespokeDesigns(),
          getVouchers()
        ]);

        if (dbProducts.status === 'fulfilled' && Array.isArray(dbProducts.value) && dbProducts.value.length > 0) {
          const syncedProducts = preserveToggledProductVisibility(dbProducts.value);
          setProducts(syncedProducts);
          if (onUpdateProducts) onUpdateProducts(syncedProducts);
        }

        if (dbOrders.status === 'fulfilled' && Array.isArray(dbOrders.value)) {
          setOrders(dbOrders.value);
          if (onUpdateOrders) onUpdateOrders(dbOrders.value);
        } else {
          setOrders([]);
        }

        const resolvedOffers = dbOffers.status === 'fulfilled' && Array.isArray(dbOffers.value) 
          ? dbOffers.value 
          : [];
        setLocalOffers(resolvedOffers);
        if (onUpdateOffers) onUpdateOffers(resolvedOffers);

        if (dbReviews.status === 'fulfilled' && Array.isArray(dbReviews.value)) {
          setReviews(dbReviews.value);
        } else {
          setReviews([]);
        }

        if (dbSubscribers.status === 'fulfilled' && Array.isArray(dbSubscribers.value)) {
          setSubscribers(dbSubscribers.value);
        } else {
          setSubscribers([]);
        }

        if (dbRestock.status === 'fulfilled') {
          const reqList = Array.isArray(dbRestock.value?.requests) 
            ? dbRestock.value.requests 
            : (Array.isArray(dbRestock.value) ? dbRestock.value : []);
          setRestockRequests(reqList);
        } else {
          setRestockRequests([]);
        }

        if (dbBespoke.status === 'fulfilled' && Array.isArray(dbBespoke.value)) {
          setBespokeDesigns(dbBespoke.value);
        } else {
          setBespokeDesigns([]);
        }

        if (dbVouchers.status === 'fulfilled' && Array.isArray(dbVouchers.value)) {
          setVouchers(dbVouchers.value);
        } else {
          setVouchers([]);
        }


        // Live Reviews & Customer CRM Sync from Supabase
        if (isSupabaseConfigured && supabase) {
          try {
            const { data: dbProfiles } = await supabase
              .from('profiles')
              .select('*');

            if (dbProfiles && dbProfiles.length > 0) {
              setCustomers(dbProfiles.map(p => ({
                id: p.id,
                name: p.full_name || 'VIP Client',
                email: p.email,
                phone: p.phone || '—',
                tier: p.vip_tier || 'Private Client',
                totalOrders: p.orders_count || 0,
                totalSpendLKR: p.total_spent || 0,
                location: p.city ? `${p.city}, Sri Lanka` : 'Sri Lanka',
                joinedDate: new Date(p.created_at || Date.now()).toLocaleDateString()
              })));
            }
          } catch (sbErr) {
            console.warn('Supabase backoffice sync notice:', sbErr);
          }
        }
      } catch (err) {
        console.warn('Admin database query catch:', err);
      } finally {
        setIsLoadingAdmin(false);
      }
    }

    if (isAdminAuthorized) {
      syncAdminDatabase();
    }
  }, [isAdminAuthorized]);

  // Live Demand & Restock Notification Event Listener
  useEffect(() => {
    const handleRestockLive = (e) => {
      if (e.detail) {
        setRestockRequests(prev => [e.detail, ...prev.filter(r => r.id !== e.detail.id)]);
      }
    };
    window.addEventListener('elvany_restock_requested', handleRestockLive);
    return () => window.removeEventListener('elvany_restock_requested', handleRestockLive);
  }, []);

  // Modals & Drawers
  const [editingProduct, setEditingProduct] = useState(null);
  const [isProductModalOpen, setIsProductModalOpen] = useState(false);
  const [inspectingOrder, setInspectingOrder] = useState(null);
  const [isOrderModalOpen, setIsOrderModalOpen] = useState(false);
  const [editingOffer, setEditingOffer] = useState(null);
  const [isOfferModalOpen, setIsOfferModalOpen] = useState(false);
  const [presetOfferProductId, setPresetOfferProductId] = useState(null);

  // Toast Notification
  const [toastMessage, setToastMessage] = useState(null);

  const showToast = (msg) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3000);
  };

  // Offers Actions (Live Database Persisted)
  const handleOpenOfferModal = (offer = null, presetProductId = null) => {
    setEditingOffer(offer);
    setPresetOfferProductId(presetProductId);
    setIsOfferModalOpen(true);
  };

  const handleSaveOffer = async (savedData) => {
    try {
      const persisted = await saveOffer(savedData);
      const mergedOffer = { ...savedData, ...persisted };
      let nextOffers;
      if (editingOffer) {
        nextOffers = localOffers.map(o => 
          (o.id === savedData.id || (persisted?.id && o.id === persisted.id) || (savedData.code && o.code === savedData.code))
            ? mergedOffer 
            : o
        );
        showToast(`Privilege offer "${savedData.title}" updated in database.`);
      } else {
        nextOffers = [mergedOffer, ...localOffers];
        showToast(`New privilege offer "${savedData.title}" created.`);
      }
      setLocalOffers(nextOffers);
      if (onUpdateOffers) onUpdateOffers(nextOffers);
    } catch (err) {
      console.warn('Database offer save error:', err);
      showToast(err?.message || 'Offer could not be saved.');
    }
  };

  const handleToggleOfferStatus = async (offerId) => {
    const target = localOffers.find(o => o.id === offerId);
    const nextState = !target?.isActive;
    const nextOffers = localOffers.map(o => o.id === offerId ? { ...o, isActive: nextState } : o);
    setLocalOffers(nextOffers);
    if (onUpdateOffers) onUpdateOffers(nextOffers);
    showToast(`Offer visibility set to: ${nextState ? 'Active (Live)' : 'Hidden'}`);
    await toggleOfferStatus(offerId, nextState);
  };

  // Shows/hides one offer in the storefront Promotions slideshow only (product-card discounts untouched)
  const handleTogglePromotionsSection = async (offerId) => {
    const target = localOffers.find(o => o.id === offerId);
    const prevState = target?.showInPromotions !== false;
    const nextState = !prevState;
    const apply = (state) => {
      const next = localOffers.map(o => o.id === offerId ? { ...o, showInPromotions: state } : o);
      setLocalOffers(next);
      if (onUpdateOffers) onUpdateOffers(next);
    };
    apply(nextState);
    try {
      await togglePromotionsSection(offerId, nextState);
      showToast(nextState ? 'Offer now shown in the Promotions section.' : 'Offer hidden from the Promotions section (product discounts unchanged).');
    } catch (err) {
      apply(prevState);
      showToast(err?.message || 'Could not update the Promotions section.');
    }
  };

  const handleDeleteOffer = async (offerId) => {
    if (window.confirm('Delete this privilege offer permanently from database?')) {
      const nextOffers = localOffers.filter(o => o.id !== offerId);
      setLocalOffers(nextOffers);
      if (onUpdateOffers) onUpdateOffers(nextOffers);
      showToast('Offer removed from database.');
      await deleteOffer(offerId);
    }
  };

  // Product Actions (Live Database Persisted)
  const handleOpenProductModal = (product = null) => {
    setEditingProduct(product);
    setIsProductModalOpen(true);
  };

  // Keeps any offer linked to this garment in step with its latest price/name, and tells the admin
  const syncOffersWithGarment = async (product) => {
    const linked = localOffers.filter(o => o.productId && String(o.productId) === String(product.id));
    if (linked.length === 0) return;
    const newOriginal = parseFloat(product.originalPriceLKR ?? product.price ?? product.priceLKR);
    if (!Number.isFinite(newOriginal) || newOriginal <= 0) return;
    const updatedOffers = [];
    for (const offer of linked) {
      const discountValue = Number(offer.discountValue) || 0;
      const newOfferPrice = offer.discountType === 'percentage'
        ? Math.round(newOriginal * (1 - discountValue / 100))
        : Math.max(0, newOriginal - discountValue);
      const changed = Number(offer.originalPriceLKR) !== newOriginal
        || Number(offer.offerPriceLKR) !== newOfferPrice
        || offer.productName !== product.title;
      if (!changed) continue;
      try {
        const persisted = await saveOffer({
          ...offer,
          productName: product.title,
          originalPriceLKR: newOriginal,
          offerPriceLKR: newOfferPrice
        });
        updatedOffers.push({ ...offer, ...persisted, productName: product.title, originalPriceLKR: newOriginal, offerPriceLKR: newOfferPrice });
      } catch (err) {
        console.warn('Offer sync error:', err);
        showToast(`Garment saved, but offer "${offer.title}" could not be updated: ${err?.message || 'unknown error'}`);
      }
    }
    if (updatedOffers.length === 0) return;
    const next = localOffers.map(o => updatedOffers.find(u => u.id === o.id) || o);
    setLocalOffers(next);
    if (onUpdateOffers) onUpdateOffers(next);
    showToast(`Garment updated. Offer section updated to match: ${updatedOffers.map(o => `"${o.title}"`).join(', ')} (now LKR ${updatedOffers[0].offerPriceLKR.toLocaleString()}).`);
  };

  const handleSaveProduct = async (savedData) => {
    try {
      const persisted = await saveProduct(savedData);
      const isSoldOut = savedData.status === 'Sold Out' || 
        savedData.status === 'Archived' || 
        savedData.status === 'Out of Stock' ||
        savedData.isOutOfStock === true || 
        savedData.inStock === false ||
        savedData.totalStock === 0;

      const cleanInv = {};
      Object.entries(savedData.inventory || persisted.inventory || {}).forEach(([k, v]) => {
        cleanInv[k] = isSoldOut ? 0 : Math.max(0, Number(v) || 0);
      });

      const mergedProduct = {
        ...persisted,
        ...savedData,
        status: isSoldOut ? (savedData.status === 'Archived' ? 'Archived' : 'Sold Out') : (savedData.status || 'Active'),
        isOutOfStock: isSoldOut,
        inStock: !isSoldOut,
        totalStock: isSoldOut ? 0 : Object.values(cleanInv).reduce((a, b) => a + Number(b), 0),
        inventory: cleanInv,
        _editedAt: Date.now()
      };

      if (editingProduct) {
        setProducts(prev => {
          const next = prev.map(p => (p.id === savedData.id || String(p.id) === String(savedData.id)) ? mergedProduct : p);
          if (onUpdateProducts) onUpdateProducts(next);
          try { window.dispatchEvent(new CustomEvent('elvany_catalog_updated', { detail: next })); } catch {}
          return next;
        });
        showToast(`Garment "${savedData.title}" updated in database.`);
        await syncOffersWithGarment(mergedProduct);
      } else {
        setProducts(prev => {
          const next = [mergedProduct, ...prev];
          if (onUpdateProducts) onUpdateProducts(next);
          try { window.dispatchEvent(new CustomEvent('elvany_catalog_updated', { detail: next })); } catch {}
          return next;
        });
        showToast(`New garment "${savedData.title}" added to catalog.`);
      }
    } catch (err) {
      console.warn('Database product save error:', err);
    }
  };

  const handleToggleStock = async (productId, currentIsOutOfStock) => {
    const targetProduct = products.find(p => p.id === productId || String(p.id) === String(productId));
    if (!targetProduct) return;

    const willBeOutOfStock = !currentIsOutOfStock;
    const cleanInv = {};
    const defaultSizes = ['XS', 'S', 'M', 'L', 'XL', '2XL'];
    defaultSizes.forEach(s => {
      cleanInv[s] = willBeOutOfStock ? 0 : (targetProduct.inventory?.[s] > 0 ? targetProduct.inventory[s] : 5);
    });

    const updatedProduct = {
      ...targetProduct,
      status: willBeOutOfStock ? 'Sold Out' : 'Active',
      isOutOfStock: willBeOutOfStock,
      inStock: !willBeOutOfStock,
      totalStock: willBeOutOfStock ? 0 : Object.values(cleanInv).reduce((a, b) => a + Number(b), 0),
      inventory: cleanInv,
      _editedAt: Date.now()
    };

    setProducts(prev => {
      const next = prev.map(p => (p.id === productId || String(p.id) === String(productId)) ? updatedProduct : p);
      if (onUpdateProducts) onUpdateProducts(next);
      try { window.dispatchEvent(new CustomEvent('elvany_catalog_updated', { detail: next })); } catch {}
      return next;
    });

    showToast(`"${targetProduct.title}" marked as ${willBeOutOfStock ? 'Out of Stock (Sold Out)' : 'In Stock (Live)'}.`);
    try {
      await saveProduct(updatedProduct);
    } catch (err) {
      console.warn('Stock toggle save notice:', err);
    }
  };

  const handleToggleProductStatus = async (productId, nextActiveState) => {
    const nextStatus = nextActiveState ? 'Active' : 'Draft';
    pendingStatusOverridesRef.current.set(String(productId), {
      status: nextStatus,
      is_active: nextActiveState,
      expiresAt: Date.now() + 8000
    });

    const next = products.map(p =>
      (p.id === productId || String(p.id) === String(productId))
        ? { ...p, status: nextStatus, is_active: nextActiveState }
        : p
    );
    setProducts(next);
    if (onUpdateProducts) onUpdateProducts(next);

    showToast(`Garment visibility set to: ${nextActiveState ? 'Active (Live)' : 'Deactivated (Hidden)'}`);
    try {
      await toggleProductStatus(productId, nextActiveState);
    } catch (err) {
      console.warn('Product status toggle error:', err);
    }
  };

  const handleDeleteProduct = async (productId) => {
    if (window.confirm('Are you sure you want to remove this garment permanently from the catalog?')) {
      setProducts(prev => {
        const next = prev.filter(p => p.id !== productId && String(p.id) !== String(productId));
        if (onUpdateProducts) onUpdateProducts(next);
        return next;
      });
      showToast('Garment removed from catalog.');
      await deleteProduct(productId);
    }
  };



  // Order Actions (Live Database Persisted)
  const handleViewOrder = (order) => {
    setInspectingOrder(order);
    setIsOrderModalOpen(true);
  };

  // Admin-created order. Throws if it cannot be saved, so the modal shows the error
  // and nothing is added to the list that was never persisted.
  const handleCreateOrder = async (newOrder) => {
    const created = await createOrder(newOrder, null, { throwOnFailure: true });
    const saved = { ...newOrder, ...(created || {}) };
    setOrders(prev => [saved, ...prev]);
    // Mark the voucher as used, as the checkout does once an order is placed
    if (saved.voucherCode) {
      try {
        await redeemVoucher(saved.voucherCode, saved.orderId, saved.customerEmail);
      } catch (err) {
        console.warn('Voucher redemption failed for admin order:', err);
      }
    }
    showToast(`Order #${saved.orderId} created.`);
    return saved;
  };

  const handleUpdateOrderStatus = async (orderId, newStatus, trackingNumber = null) => {
    setOrders(prev => {
      const next = prev.map(o => o.orderId === orderId ? { 
        ...o, 
        status: newStatus,
        trackingNumber: trackingNumber !== null ? trackingNumber : o.trackingNumber,
        tracking_number: trackingNumber !== null ? trackingNumber : o.tracking_number
      } : o);
      if (onUpdateOrders) onUpdateOrders(next);
      return next;
    });
    if (inspectingOrder && inspectingOrder.orderId === orderId) {
      setInspectingOrder(prev => ({ 
        ...prev, 
        status: newStatus,
        trackingNumber: trackingNumber !== null ? trackingNumber : prev.trackingNumber,
        tracking_number: trackingNumber !== null ? trackingNumber : prev.tracking_number
      }));
    }
    const trackText = trackingNumber ? ` (${COURIER.name} #${trackingNumber})` : '';
    showToast(`Order #${orderId} status updated to: ${newStatus}${trackText}`);
    try {
      await updateOrderStatus(orderId, newStatus, trackingNumber);
    } catch (err) {
      console.error('Failed to sync status to Supabase:', err);
    }
  };


  // Review Actions (Live Database Persisted)
  const handleToggleReviewStatus = async (reviewId, newStatus) => {
    setReviews(prev => prev.map(r => r.id === reviewId ? { ...r, status: newStatus } : r));
    showToast(`Evaluation status changed to: ${newStatus}`);
    await updateReviewStatus(reviewId, newStatus);
  };

  const handleDeleteReview = async (reviewId) => {
    if (window.confirm('Delete this client evaluation permanently from database?')) {
      setReviews(prev => prev.filter(r => r.id !== reviewId));
      showToast('Review removed from database.');
      try {
        await deleteReview(reviewId);
      } catch (err) {
        console.warn('Review delete error:', err);
      }
    }
  };


  // Restock / Re-Issue Demand Actions
  const handleUpdateRestockStatus = async (id, newStatus) => {
    setRestockRequests(prev => prev.map(r => r.id === id ? { ...r, status: newStatus } : r));
    showToast(`Re-issue request #${id} marked as: ${newStatus}`);
    try {
      await updateRestockRequestStatus(id, newStatus);
    } catch (err) {
      console.warn('Restock update notice:', err);
    }
  };

  const handleDeleteRestockRequest = async (id) => {
    if (window.confirm('Remove this re-issue demand request?')) {
      setRestockRequests(prev => prev.filter(r => r.id !== id));
      showToast('Re-issue request removed.');
      try {
        await deleteRestockRequest(id);
      } catch (err) {
        console.warn('Restock delete notice:', err);
      }
    }
  };

  // Settings Action
  const handleSaveSettings = (newSettings) => {
    setSettings(newSettings);
    showToast('brand & concierge configuration saved.');
  };


  if (isCheckingAdmin) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', backgroundColor: '#f8f6f0' }}>
        <Loader2 size={28} color="#8f6f32" style={{ animation: 'spin 1s linear infinite' }} />
      </div>
    );
  }

  if (!isAdminAuthorized) {
    return (
      <div style={{
        minHeight: '100vh',
        backgroundColor: '#f8f6f0',
        backgroundImage: 'radial-gradient(ellipse at center, rgba(143, 111, 50, 0.08) 0%, #f8f6f0 70%)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '2rem 1.5rem',
        fontFamily: 'var(--font-sans)',
        color: '#121316'
      }}>
        <div style={{
          width: '100%',
          maxWidth: '440px',
          backgroundColor: '#ffffff',
          border: '1px solid var(--border-dark)',
          borderRadius: '4px',
          padding: '2.8rem 2.2rem',
          boxShadow: '0 20px 45px -10px rgba(0, 0, 0, 0.08)'
        }}>
          {/* Logo & Emblem */}
          <div style={{ textAlign: 'center', marginBottom: '2rem' }}>
            <img 
              src="/logo/Main-4.png" 
              alt="ELVANY Atelier" 
              style={{ height: '42px', width: 'auto', margin: '0 auto 1.2rem auto', display: 'block' }}
            />
            <span style={{ 
              fontSize: '0.68rem', 
              color: 'var(--gold-bright)', 
              letterSpacing: '0.22em', 
              textTransform: 'uppercase', 
              fontWeight: 600,
              display: 'block',
              marginBottom: '0.4rem'
            }}>
              ATELIER EXECUTIVE DESK
            </span>
            <h2 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.75rem', fontWeight: 400, color: '#121316', margin: 0 }}>
              Management Portal
            </h2>
            <p style={{ color: 'var(--text-light-secondary)', fontSize: '0.82rem', marginTop: '0.4rem', lineHeight: 1.45 }}>
              Restricted to authorized atelier directors.
            </p>
          </div>

          {/* Error Banner */}
          {loginError && (
            <div style={{
              backgroundColor: 'rgba(239, 68, 68, 0.08)',
              border: '1px solid rgba(239, 68, 68, 0.3)',
              color: '#dc2626',
              padding: '0.75rem 1rem',
              borderRadius: '2px',
              marginBottom: '1.5rem',
              fontSize: '0.8rem',
              display: 'flex',
              alignItems: 'center',
              gap: '8px'
            }}>
              <AlertCircle size={15} color="#dc2626" style={{ flexShrink: 0 }} />
              <span>{loginError}</span>
            </div>
          )}

          {/* Google Executive Login */}
          <button
            type="button"
            onClick={() => triggerAdminGoogleLogin()}
            disabled={isLoggingIn}
            style={{
              width: '100%',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '0.75rem',
              padding: '0.85rem 1rem',
              backgroundColor: '#ffffff',
              color: '#121316',
              border: '1px solid #d5cec2',
              borderRadius: '2px',
              fontSize: '0.82rem',
              fontWeight: 600,
              cursor: 'pointer',
              marginBottom: '1.5rem',
              letterSpacing: '0.04em',
              boxShadow: '0 1px 3px rgba(0,0,0,0.06)'
            }}
          >
            <svg width="18" height="18" viewBox="0 0 24 24">
              <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
              <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
              <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"/>
              <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"/>
            </svg>
            <span>SIGN IN WITH GOOGLE (EXECUTIVE)</span>
          </button>

          <div style={{
            display: 'flex',
            alignItems: 'center',
            gap: '1rem',
            marginBottom: '1.5rem',
            color: 'var(--text-light-muted)',
            fontSize: '0.72rem'
          }}>
            <div style={{ flex: 1, height: '1px', backgroundColor: 'var(--border-dark)' }} />
            <span>OR EXECUTIVE CREDENTIALS</span>
            <div style={{ flex: 1, height: '1px', backgroundColor: 'var(--border-dark)' }} />
          </div>

          {/* Email / Password Form */}
          <form onSubmit={handleAdminEmailLogin}>
            <div className="form-group" style={{ marginBottom: '1.2rem' }}>
              <label className="form-label" style={{ fontSize: '0.75rem', color: 'var(--text-light-muted)' }}>
                Executive Email
              </label>
              <div style={{ position: 'relative' }}>
                <input
                  type="email"
                  required
                  value={adminEmail}
                  onChange={(e) => setAdminEmail(e.target.value)}
                  className="form-input"
                  style={{ backgroundColor: '#ffffff', color: '#121316', border: '1px solid #d5cec2', paddingLeft: '2.4rem' }}
                />
                <Mail size={14} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--gold-bright)' }} />
              </div>
            </div>

            <div className="form-group" style={{ marginBottom: '1.8rem' }}>
              <label className="form-label" style={{ fontSize: '0.75rem', color: 'var(--text-light-muted)' }}>
                Executive Access Password
              </label>
              <div style={{ position: 'relative' }}>
                <input
                  type="password"
                  required
                  placeholder="••••••••••••"
                  value={adminPassword}
                  onChange={(e) => setAdminPassword(e.target.value)}
                  className="form-input"
                  style={{ backgroundColor: '#ffffff', color: '#121316', border: '1px solid #d5cec2', paddingLeft: '2.4rem' }}
                />
                <Lock size={14} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--gold-bright)' }} />
              </div>
            </div>

            <button
              type="submit"
              disabled={isLoggingIn}
              className="btn-primary-gold"
              style={{ width: '100%', justifyContent: 'center', padding: '0.9rem', fontSize: '0.82rem' }}
            >
              <span>{isLoggingIn ? 'AUTHENTICATING EXECUTIVE...' : 'ENTER ATELIER DESK'}</span>
            </button>
          </form>

          {/* Return to Boutique */}
          <div style={{ textAlign: 'center', marginTop: '2rem', paddingTop: '1.5rem', borderTop: '1px solid rgba(255,255,255,0.06)' }}>
            <button
              type="button"
              onClick={() => {
                if (onNavigateHome) onNavigateHome();
                else navigate('/');
              }}
              style={{
                background: 'none',
                border: 'none',
                color: 'var(--text-light-muted)',
                fontSize: '0.78rem',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px'
              }}
            >
              <ArrowLeft size={13} />
              <span>Return to Public Boutique</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="admin-layout">
      
      {/* Toast Notification Alert */}
      {toastMessage && (
        <div className="admin-toast-banner">
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Sidebar */}
      <AdminSidebar
        onSignOut={() => setIsSignOutConfirmOpen(true)}
        activeTab={activeTab}
        onSelectTab={(tabId) => {
          setActiveTab(tabId);
          document.querySelector('.admin-main-container')?.scrollTo({ top: 0, behavior: 'smooth' });
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        onGoToStore={() => navigate('/')}
        isCollapsed={isSidebarCollapsed}
        onToggleCollapse={() => setIsSidebarCollapsed(!isSidebarCollapsed)}
        productsCount={products.length}
        ordersCount={orders.filter(o => o.status !== 'Delivered' && o.status !== 'Cancelled').length}
        pendingReviewsCount={reviews.filter(r => r.status === 'Pending').length}
        offersCount={localOffers.filter(o => o.isActive).length}
        vouchersCount={vouchers.filter(v => v.isActive && !v.isUsed).length}
        isPopupAdActive={localPopupAd?.enabled}
        restockRequestsCount={restockRequests.length}
        bespokeCount={bespokeDesigns.length}
      />


      {/* Main Administrative Container */}
      <div className="admin-main-container">
        
        {/* Header */}
        <AdminHeader
          onToggleSidebar={() => setIsSidebarCollapsed(!isSidebarCollapsed)}
          activeTab={activeTab}
          globalSearch={globalSearch}
          onSearchChange={setGlobalSearch}
          onNavigate={(tabId) => {
            setActiveTab(tabId);
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          orders={orders}
          reviews={reviews}
          products={products}
          restockRequests={restockRequests}
        />

        {/* Content Body */}
        <main className="admin-content-body">
          {isLoadingAdmin ? (
            <div style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '7rem 2rem',
              backgroundColor: 'var(--bg-dark-card)',
              border: '1px solid var(--border-dark)',
              borderRadius: '3px',
              textAlign: 'center',
              margin: '1.5rem 0'
            }}>
              <Loader2 size={34} className="spin-animation" color="var(--gold-bright)" style={{ marginBottom: '1.2rem' }} />
              <div style={{
                fontFamily: 'var(--font-display)',
                letterSpacing: '0.16em',
                textTransform: 'uppercase',
                fontSize: '0.88rem',
                color: 'var(--gold-bright)',
                marginBottom: '6px',
                fontWeight: 600
              }}>
                Synchronizing Atelier Database
              </div>
              <div style={{ fontSize: '0.74rem', color: 'var(--text-light-muted)' }}>
                Connecting & streaming live database records...
              </div>
            </div>
          ) : (
            <>
              {activeTab === 'dashboard' && (
                <AdminDashboard
                  products={products}
                  orders={orders}
                  reviews={reviews}
                  customers={customers}
                  subscribers={subscribers}
                  onNavigateTab={setActiveTab}
                  onOpenProductModal={handleOpenProductModal}
                  onViewOrder={handleViewOrder}
                />
              )}

              {activeTab === 'bespoke' && (
                <BespokeStudioManager
                  onToast={showToast}
                />
              )}

              {activeTab === 'offers' && (
                <OffersManager
                  offers={localOffers}
                  products={products}
                  onOpenModal={handleOpenOfferModal}
                  onToggleOfferStatus={handleToggleOfferStatus}
                  onTogglePromotionsSection={handleTogglePromotionsSection}
                  onDeleteOffer={handleDeleteOffer}
                />
              )}

              {activeTab === 'vouchers' && (
                <VouchersManager
                  vouchers={vouchers}
                  onUpdateVouchers={setVouchers}
                  onToast={showToast}
                />
              )}

              {activeTab === 'emailStudio' && (
                <EmailStudio
                  products={products}
                  orders={orders}
                  subscribers={subscribers}
                  offers={localOffers}
                />
              )}

              {activeTab === 'popupAd' && (
                <PopupAdManager
                  popupAdSettings={localPopupAd}
                  onSavePopupAdSettings={handleSavePopupAd}
                />
              )}

              {activeTab === 'products' && (
                <ProductsManager
                  products={products}
                  onUpdateProducts={(updatedProducts) => {
                    setProducts(updatedProducts);
                    if (onUpdateProducts) onUpdateProducts(updatedProducts);
                  }}
                  onOpenModal={handleOpenProductModal}
                  onDeleteProduct={handleDeleteProduct}
                  onToggleStatus={handleToggleProductStatus}
                  onToggleStock={handleToggleStock}
                />
              )}

              {activeTab === 'orders' && (
                <OrdersManager
                  orders={orders}
                  products={products}
                  offers={localOffers}
                  onUpdateOrderStatus={handleUpdateOrderStatus}
                  onViewOrder={handleViewOrder}
                  onCreateOrder={handleCreateOrder}
                  onRefresh={refreshOrders}
                  isRefreshing={isRefreshingOrders}
                />
              )}

              {activeTab === 'restockRequests' && (
                <RestockRequestsManager
                  requests={restockRequests}
                  onUpdateStatus={handleUpdateRestockStatus}
                  onDeleteRequest={handleDeleteRestockRequest}
                />
              )}

              {activeTab === 'reviews' && (
                <ReviewsModeration
                  reviews={reviews}
                  onToggleStatus={handleToggleReviewStatus}
                  onDeleteReview={handleDeleteReview}
                />
              )}

              {activeTab === 'customers' && (
                <CustomersCRM
                  customers={customers}
                />
              )}

              {activeTab === 'storeConfig' && (
                <StoreConfigManager onSaved={() => showToast('Store configuration saved.')} />
              )}

              {activeTab === 'admins' && (
                <AdminUsersManager onChanged={showToast} />
              )}

              {activeTab === 'settings' && (
                <ConciergeSettings
                  settings={settings}
                  onSaveSettings={handleSaveSettings}
                />
              )}
            </>
          )}
        </main>

      </div>


      {/* Product Add / Edit Modal */}
      <ProductEditModal
        isOpen={isProductModalOpen}
        onClose={() => setIsProductModalOpen(false)}
        product={editingProduct}
        onSave={handleSaveProduct}
        existingProducts={products}
      />

      {/* Order Details & Passport Modal */}
      <OrderDetailsModal
        isOpen={isOrderModalOpen}
        onClose={() => setIsOrderModalOpen(false)}
        order={inspectingOrder}
        onUpdateStatus={handleUpdateOrderStatus}
      />

      {/* Offer Edit Modal */}
      <OfferEditModal
        isOpen={isOfferModalOpen}
        onClose={() => setIsOfferModalOpen(false)}
        offer={editingOffer}
        onSave={handleSaveOffer}
        products={products}
        offers={localOffers}
        orders={orders}
        presetProductId={presetOfferProductId}
      />

      {/* Sign-out Confirmation */}
      {isSignOutConfirmOpen && (
        <div
          className="modal-backdrop"
          onClick={() => setIsSignOutConfirmOpen(false)}
          style={{ zIndex: 10000, padding: '1.5rem', overflowY: 'auto' }}
        >
          <div
            className="fitting-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="admin-signout-title"
            onClick={(e) => e.stopPropagation()}
            style={{ maxWidth: '420px', margin: 'auto', backgroundColor: '#101114', border: '1px solid var(--border-dark)', textAlign: 'center', padding: '2.4rem 2rem' }}
          >
            <div style={{
              width: '52px',
              height: '52px',
              borderRadius: '50%',
              backgroundColor: 'rgba(239, 68, 68, 0.12)',
              border: '1px solid rgba(239, 68, 68, 0.35)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              margin: '0 auto 1.2rem auto',
              color: '#ef4444'
            }}>
              <LogOut size={22} />
            </div>

            <h3 id="admin-signout-title" style={{ fontFamily: 'var(--font-serif)', fontSize: '1.6rem', color: '#fff', marginBottom: '0.5rem' }}>
              Sign out of the Executive Desk?
            </h3>
            <p style={{ color: 'var(--text-light-secondary)', fontSize: '0.84rem', lineHeight: 1.5, marginBottom: '2rem' }}>
              Your session will end on this device and the orders, client and product data will be cleared from the screen. You will need your executive credentials to return.
            </p>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              <button
                type="button"
                className="btn-primary-gold"
                onClick={() => {
                  setIsSignOutConfirmOpen(false);
                  performSignOut(null);
                }}
                style={{ width: '100%', justifyContent: 'center', padding: '0.9rem', backgroundColor: '#dc2626', borderColor: '#ef4444' }}
              >
                <span>YES, SIGN OUT</span>
              </button>
              <button
                type="button"
                onClick={() => setIsSignOutConfirmOpen(false)}
                autoFocus
                style={{
                  background: 'none',
                  border: '1px solid rgba(255, 255, 255, 0.15)',
                  color: 'var(--text-light-muted)',
                  padding: '0.75rem',
                  borderRadius: '2px',
                  cursor: 'pointer',
                  fontSize: '0.8rem'
                }}
              >
                Cancel &amp; Stay Signed In
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
