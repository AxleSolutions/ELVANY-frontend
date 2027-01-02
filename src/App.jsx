import { fetchIsAdmin } from './lib/adminAuth';
import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';

import { Routes, Route, useNavigate, useLocation, Navigate } from 'react-router-dom';
import Lenis from 'lenis';
import { LogOut } from 'lucide-react';
import { Navbar } from './components/Navbar';
import { Hero } from './components/Hero';
import { FeaturedTees } from './components/FeaturedTees';
import { Philosophy } from './components/Philosophy';
import { CollectionPage } from './components/CollectionPage';
import { ProductDetailPage } from './components/ProductDetailPage';
import { EditorialSection } from './components/EditorialSection';
import { ArchitecturalDetails } from './components/ArchitecturalDetails';
import { Testimonial } from './components/Testimonial';
import { Newsletter } from './components/Newsletter';
import { Footer } from './components/Footer';

import { CartDrawer } from './components/CartDrawer';
import { SearchModal } from './components/SearchModal';
import { EditorialModal } from './components/EditorialModal';
import { AuthModal } from './components/AuthModal';
import { LuxuryLoader } from './components/LuxuryLoader';
import { PopupAdModal } from './components/PopupAdModal';
import { PromotionsSection } from './components/PromotionsSection';
import { PwaInstallPrompt } from './components/PwaInstallPrompt';
import { OfflineGate } from './components/OfflineGate';
import { WhatsAppFloatingButton } from './components/WhatsAppFloatingButton';
import { SeoManager } from './components/SeoManager';

// Code-split heavy routes for maximum performance & lightning-fast initial load
const AdminApp = React.lazy(() => import('./admin/AdminApp').then(m => ({ default: m.AdminApp })));
const CheckoutPage = React.lazy(() => import('./components/CheckoutPage').then(m => ({ default: m.CheckoutPage })));
const AccountPage = React.lazy(() => import('./components/AccountPage').then(m => ({ default: m.AccountPage })));
const OrderReviewPortalPage = React.lazy(() => import('./components/OrderReviewPortalPage').then(m => ({ default: m.OrderReviewPortalPage })));
const ConciergePage = React.lazy(() => import('./components/ConciergePage').then(m => ({ default: m.ConciergePage })));
const TrackOrderPage = React.lazy(() => import('./components/TrackOrderPage').then(m => ({ default: m.TrackOrderPage })));
const SearchPage = React.lazy(() => import('./components/SearchPage').then(m => ({ default: m.SearchPage })));
const CustomLabPage = React.lazy(() => import('./components/CustomLabPage').then(m => ({ default: m.CustomLabPage })));
const ReturnPolicyPage = React.lazy(() => import('./components/ReturnPolicyPage').then(m => ({ default: m.ReturnPolicyPage })));
const PrivacyPolicyPage = React.lazy(() => import('./components/PrivacyPolicyPage').then(m => ({ default: m.PrivacyPolicyPage })));
const TermsAndConditionsPage = React.lazy(() => import('./components/TermsAndConditionsPage').then(m => ({ default: m.TermsAndConditionsPage })));

import { DEFAULT_POPUP_AD } from './data/popupAd';
import { 
  getProducts, 
  getOrders, 
  getOffers, 
  getReviews, 
  createOrder, 
  addReview, 
  getDatabaseCart, 
  saveDatabaseCart,
  getPopupAdSettings,
  savePopupAdSettings,
  isRemoteDataHealthy,
  testLiveConnectivity
} from './services/dbService';
import { supabase, isSupabaseConfigured } from './lib/supabaseClient';
import confetti from 'canvas-confetti';


// Temporarily block /custom-lab and /bespoke-lab (redirects to home)
const CUSTOM_LAB_ENABLED = false;

export function App() {
  const navigate = useNavigate();
  const location = useLocation();

  // Dynamic Catalog State (always sourced from the live database)
  const [productsList, setProductsList] = useState([]);
  const [isLoadingCatalog, setIsLoadingCatalog] = useState(true);

  // Offers State (always sourced from the live database)
  const [offers, setOffers] = useState([]);

  // Orders Store (syncs with Supabase)
  const [ordersList, setOrdersList] = useState([]);

  // Entrance Popup Ad Settings State (hidden until the live database responds)
  const [popupAdSettings, setPopupAdSettings] = useState({ ...DEFAULT_POPUP_AD, enabled: false });

  const handleUpdatePopupAd = async (updated) => {
    const saved = await savePopupAdSettings(updated); // throws if the database save fails
    setPopupAdSettings(updated);
    return saved;
  };

  // Authentication State persisted via localStorage & Supabase
  const [userProfile, setUserProfile] = useState(() => {

    try {
      const saved = localStorage.getItem('elvany_auth_user');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });

  const loggedInUser = userProfile?.name || null;
  const authProvider = userProfile?.provider || 'email';

  // Dynamic reviews store keyed by product ID and slug
  const [allReviewsMap, setAllReviewsMap] = useState({});

  // Network and PWA live synchronization states
  const [isDataSyncFailed, setIsDataSyncFailed] = useState(false);
  const [isRetryingSync, setIsRetryingSync] = useState(false);

  // Sync backend data smoothly in background on mount & on PWA resume
  const syncBackendData = useCallback(async (isManualRetry = false) => {
    if (isManualRetry) {
      setIsRetryingSync(true);
    }

    // Immediate check if browser reports offline
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setIsDataSyncFailed(true);
      setIsLoadingCatalog(false);
      if (isManualRetry) setIsRetryingSync(false);
      return;
    }

    try {
      const [dbProductsRes, dbOffersRes, dbReviewsRes, dbPopupAdRes] = await Promise.allSettled([
        getProducts(),
        getOffers(),
        getReviews(),
        getPopupAdSettings()
      ]);

      const fetchedProducts = dbProductsRes.status === 'fulfilled' ? dbProductsRes.value : null;
      const fetchedOffers = dbOffersRes.status === 'fulfilled' ? dbOffersRes.value : null;

      // Verify whether remote data was healthy or if network connection is missing
      if (!isRemoteDataHealthy()) {
        const isConnected = await testLiveConnectivity();
        if (!isConnected) {
          setIsDataSyncFailed(true);
          return;
        }
      }

      if (Array.isArray(fetchedProducts) && fetchedProducts.length > 0) {
        setProductsList(fetchedProducts);
      }
      if (Array.isArray(fetchedOffers)) {
        setOffers(fetchedOffers);
      }
      if (dbPopupAdRes.status === 'fulfilled' && dbPopupAdRes.value) {
        setPopupAdSettings(dbPopupAdRes.value);
      }

      const dbReviews = dbReviewsRes.status === 'fulfilled' ? dbReviewsRes.value : [];
      if (Array.isArray(dbReviews) && dbReviews.length > 0) {
        const currentProducts = fetchedProducts || [];
        setAllReviewsMap((prev) => {
          const revMap = { ...prev };
          dbReviews.forEach((r) => {
            const pid = r.productId || r.product_id;
            const prodTitle = r.productTitle || r.title;
            const matched = currentProducts.find(
              (p) => (pid && (p.id === pid || p.slug === pid)) || (prodTitle && p.title === prodTitle)
            );

            const keysToLink = new Set();
            if (pid) keysToLink.add(pid);
            if (matched?.id) keysToLink.add(matched.id);
            if (matched?.slug) keysToLink.add(matched.slug);
            if (matched?.title) keysToLink.add(matched.title);

            keysToLink.forEach((key) => {
              if (!revMap[key]) revMap[key] = [];
              if (!revMap[key].some((ex) => ex.id === r.id)) {
                revMap[key].unshift(r);
              }
            });
          });
          return revMap;
        });
      }

      // Sync completed successfully
      setIsDataSyncFailed(false);
    } catch (err) {
      console.warn('Backend sync notice:', err);
      const isConnected = await testLiveConnectivity();
      if (!isConnected) {
        setIsDataSyncFailed(true);
      }
    } finally {
      setIsLoadingCatalog(false);
      if (isManualRetry) setIsRetryingSync(false);
    }
  }, []);

  useEffect(() => {
    syncBackendData();

    // Re-sync when PWA or tab returns to foreground (vital for standalone PWA app)
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        syncBackendData();
      }
    };
    const handleFocus = () => {
      syncBackendData();
    };

    // Online & Offline listeners
    const handleOnline = () => {
      setIsDataSyncFailed(false);
      syncBackendData();
    };
    const handleOffline = () => {
      setIsDataSyncFailed(true);
    };

    // Remote sync health events dispatched by dbService
    const handleSyncHealth = (e) => {
      if (e.detail?.healthy === false) {
        testLiveConnectivity().then((online) => {
          if (!online) setIsDataSyncFailed(true);
        });
      } else if (e.detail?.healthy === true) {
        setIsDataSyncFailed(false);
      }
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('focus', handleFocus);
    window.addEventListener('elvany_sync_health', handleSyncHealth);

    // Listen for live popup ad updates from Admin panel
    const handlePopupAdSync = (e) => {
      if (e.detail) {
        setPopupAdSettings(e.detail);
      }
    };
    window.addEventListener('elvany_popup_ad_updated', handlePopupAdSync);

    // Listen for live catalog & stock updates from Admin panel
    const handleCatalogSync = (e) => {
      if (Array.isArray(e.detail)) {
        setProductsList(e.detail);
      } else if (e.detail && e.detail.id) {
        setProductsList(prev => prev.map(p => (p.id === e.detail.id || String(p.id) === String(e.detail.id)) ? { ...p, ...e.detail } : p));
      }
    };
    window.addEventListener('elvany_catalog_updated', handleCatalogSync);

    // Listen for live offer updates (stock deduction, sold count increment)
    const handleOffersSync = (e) => {
      if (Array.isArray(e.detail)) {
        setOffers(prev => {
          return prev.map(o => {
            const matched = e.detail.find(u => u.id === o.id || u.code === o.code);
            return matched ? { ...o, ...matched } : o;
          });
        });
      } else if (e.detail?.offerId) {
        setOffers(prev => {
          return prev.map(o => (o.id === e.detail.offerId || o.code === e.detail.offerCode) ? { ...o, ...e.detail } : o);
        });
      }
    };
    window.addEventListener('elvany_offers_updated', handleOffersSync);

    // Cross-tab real-time sync via storage event
    const handleStorageChange = (e) => {
      if (e.key === 'elvany_catalog_cache' && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue);
          if (Array.isArray(parsed) && parsed.length > 0) {
            setProductsList(parsed);
          }
        } catch {}
      }
      if (e.key === 'elvany_offers_cache' && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue);
          if (Array.isArray(parsed) && parsed.length > 0) {
            setOffers(parsed);
          }
        } catch {}
      }
    };
    window.addEventListener('storage', handleStorageChange);

    // Listen for order placements and status updates to instantly refresh client orders & offer allocations
    const handleOrderSync = async () => {
      try {
        const [freshOrders, freshOffers] = await Promise.allSettled([
          getOrders(),
          getOffers()
        ]);
        if (freshOrders.status === 'fulfilled' && Array.isArray(freshOrders.value)) {
          setOrdersList(freshOrders.value);
        }
        if (freshOffers.status === 'fulfilled' && Array.isArray(freshOffers.value) && freshOffers.value.length > 0) {
          setOffers(freshOffers.value);
        }
      } catch {}
    };
    window.addEventListener('elvany_order_placed', handleOrderSync);
    window.addEventListener('elvany_order_updated', handleOrderSync);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('focus', handleFocus);
      window.removeEventListener('elvany_sync_health', handleSyncHealth);
      window.removeEventListener('elvany_popup_ad_updated', handlePopupAdSync);
      window.removeEventListener('elvany_catalog_updated', handleCatalogSync);
      window.removeEventListener('elvany_offers_updated', handleOffersSync);
      window.removeEventListener('storage', handleStorageChange);
      window.removeEventListener('elvany_order_placed', handleOrderSync);
      window.removeEventListener('elvany_order_updated', handleOrderSync);
    };
  }, [syncBackendData]);




  // Cart State (Local browser storage for guests, Database for authenticated clients)
  const [cart, setCart] = useState(() => {
    try {
      const storedAuth = JSON.parse(localStorage.getItem('elvany_auth_user') || 'null');
      if (storedAuth?.email) {
        const userSaved = localStorage.getItem(`elvany_cart_${storedAuth.email.toLowerCase()}`);
        if (userSaved) return JSON.parse(userSaved);
      }
      const saved = localStorage.getItem('elvany_cart');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  // Cart items store a price snapshot from add-to-bag time. Re-price non-offer items
  // from the live catalog so admin price edits show up instantly in the bag.
  const liveCart = useMemo(() => {
    if (!productsList.length) return cart;
    return cart.map((item) => {
      const live = productsList.find(p => String(p.id) === String(item.id));
      if (!live) return item;
      const itemPrice = Number(item.priceLKR || item.price);
      const itemOrig = Number(item.originalPriceLKR || itemPrice);
      if (itemOrig > itemPrice) return item; // offer price snapshot, keep as is
      const livePrice = Number(live.priceLKR || live.price);
      if (!livePrice || livePrice === itemPrice) return item;
      return { ...item, price: livePrice, priceLKR: livePrice, originalPriceLKR: livePrice };
    });
  }, [cart, productsList]);

// Safe cart local storage persistence that handles QuotaExceededError smoothly
const safeSaveCartToLocalStorage = (cart) => {
  const cleanCart = Array.isArray(cart) ? cart : [];
  try {
    localStorage.setItem('elvany_cart', JSON.stringify(cleanCart));
  } catch (storageErr) {
    console.warn('LocalStorage save failed, creating slim cart fallback:', storageErr);
    try {
      // Strip out heavy base64 strings to stay within quota
      const slimCart = cleanCart.map(item => {
        if (!item.isBespokeCustom) return item;
        const thumb = (typeof item.customArtworkThumb === 'string' && item.customArtworkThumb.length < 50000)
          ? item.customArtworkThumb
          : ((typeof item.image === 'string' && item.image.length < 50000) ? item.image : '/images/hero_tshirt.webp');
        return {
          ...item,
          image: thumb,
          previewThumbnail: thumb,
          customArtworkThumb: thumb,
          blueprintImage: thumb,
          views: {
            front: thumb,
            back: thumb,
            left: null,
            right: null
          },
          artworks: {}
        };
      });
      localStorage.setItem('elvany_cart', JSON.stringify(slimCart));
    } catch (fallbackErr) {
      console.warn('LocalStorage slim fallback also failed:', fallbackErr);
    }
  }
};

  // Sync Cart helper to persist to Database for logged in users or LocalStorage for guests
  const syncCartState = (nextCartOrUpdater) => {
    setCart((prevCart) => {
      const nextCart = typeof nextCartOrUpdater === 'function' ? nextCartOrUpdater(prevCart) : nextCartOrUpdater;
      
      try {
        const activeUser = userProfile || JSON.parse(localStorage.getItem('elvany_auth_user') || 'null');
        if (activeUser?.email) {
          saveDatabaseCart(activeUser.email, nextCart).catch(() => {});
        } else {
          safeSaveCartToLocalStorage(nextCart);
        }
      } catch (err) {
        console.warn('syncCartState persistence notice:', err);
        safeSaveCartToLocalStorage(nextCart);
      }
      return nextCart;
    });
  };

  // Merge guest cart with database cart upon login
  const mergeUserDatabaseCart = async (clientEmail) => {
    if (!clientEmail) return;
    try {
      const dbCart = await getDatabaseCart(clientEmail);
      let guestCart = [];
      try {
        const saved = localStorage.getItem('elvany_cart');
        guestCart = saved ? JSON.parse(saved) : [];
      } catch {}

      if (guestCart.length > 0) {
        const merged = [...dbCart];
        for (const item of guestCart) {
          const itemSize = item.selectedSize || item.size || 'M';
          const idx = merged.findIndex(m => m.id === item.id && (m.selectedSize === itemSize || m.size === itemSize));
          if (idx > -1) {
            merged[idx].qty = Math.max(merged[idx].qty || 1, item.qty || 1);
          } else {
            merged.push(item);
          }
        }
        setCart(merged);
        await saveDatabaseCart(clientEmail, merged);
        localStorage.removeItem('elvany_cart');
      } else if (dbCart.length > 0) {
        setCart(dbCart);
      }
    } catch (err) {
      console.warn('Cart sync notice:', err);
    }
  };

  // Supabase Auth State Listener
  useEffect(() => {
    // Initial fetch of user database cart if already logged in
    const initialUser = userProfile || JSON.parse(localStorage.getItem('elvany_auth_user') || 'null');
    if (initialUser?.email) {
      mergeUserDatabaseCart(initialUser.email);
    }

    if (isSupabaseConfigured && supabase) {
      supabase.auth.getSession().then(({ data: { session } }) => {
        if (session?.user) {
          const name = session.user.user_metadata?.full_name || session.user.email?.split('@')[0] || 'Client';
          const email = session.user.email || '';
          const phone = session.user.phone || '';
          const provider = session.user.app_metadata?.provider || 'email';
          const savedSize = session.user.user_metadata?.savedSize || localStorage.getItem('elvany_saved_size') || 'L';
          const profile = { name, email, phone, provider, savedSize };
          setUserProfile(profile);
          localStorage.setItem('elvany_auth_user', JSON.stringify(profile));
          mergeUserDatabaseCart(email);
        }
      });

      const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
        if (event === 'PASSWORD_RECOVERY') {
          setIsAuthOpen(true);
          window.dispatchEvent(new CustomEvent('elvany_password_recovery'));
        } else if (event === 'SIGNED_IN' && session?.user) {
          const name = session.user.user_metadata?.full_name || session.user.email?.split('@')[0] || 'Client';
          const email = session.user.email || '';
          const phone = session.user.phone || '';
          const provider = session.user.app_metadata?.provider || 'email';
          const savedSize = session.user.user_metadata?.savedSize || localStorage.getItem('elvany_saved_size') || 'L';
          const profile = { name, email, phone, provider, savedSize };
          setUserProfile(profile);
          localStorage.setItem('elvany_auth_user', JSON.stringify(profile));
          mergeUserDatabaseCart(email);
        } else if (event === 'SIGNED_OUT') {
          setUserProfile(null);
          localStorage.removeItem('elvany_auth_user');
          localStorage.removeItem('elvany_cart');
          setCart([]);
        }
      });

      return () => subscription?.unsubscribe();
    }
  }, []);



  // Filter public products (only active items shown on storefront; sold out items remain visible with badges)
  const activeStorefrontProducts = useMemo(() => {
    return productsList.filter(p => p.is_active !== false && p.status !== 'Draft');
  }, [productsList]);




  const [activeCollectionCategory, setActiveCollectionCategory] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [isPageLoading, setIsPageLoading] = useState(false);



  // UI States
  const [isCartOpen, setIsCartOpen] = useState(false);

  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [isEditorialOpen, setIsEditorialOpen] = useState(false);
  const [isAuthOpen, setIsAuthOpen] = useState(false);
  const [addedItemId, setAddedItemId] = useState(null);
  const [toasts, setToasts] = useState([]);
  const [scrollProgress, setScrollProgress] = useState(0);

  const lenisRef = useRef(null);

  // Initialize Lenis Silky Smooth Momentum Scrolling (deactivated on admin routes for native scroll)
  useEffect(() => {
    const isAdmin = location.pathname.startsWith('/admin') || location.pathname.startsWith('/elvanyadmin');
    if (isAdmin) {
      if (lenisRef.current) {
        lenisRef.current.destroy();
        lenisRef.current = null;
      }
      return;
    }

    const lenis = new Lenis({
      duration: 1.4,
      easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
      orientation: 'vertical',
      gestureOrientation: 'vertical',
      smoothWheel: true,
      wheelMultiplier: 1.1,
      touchMultiplier: 1.4
    });

    lenisRef.current = lenis;

    function raf(time) {
      lenis.raf(time);
      requestAnimationFrame(raf);
    }
    const animId = requestAnimationFrame(raf);

    // Scroll progress tracker
    const handleScroll = () => {
      const totalScroll = document.documentElement.scrollHeight - window.innerHeight;
      if (totalScroll > 0) {
        setScrollProgress((window.scrollY / totalScroll) * 100);
      }
    };

    window.addEventListener('scroll', handleScroll, { passive: true });

    return () => {
      cancelAnimationFrame(animId);
      lenis.destroy();
      lenisRef.current = null;
      window.removeEventListener('scroll', handleScroll);
    };
  }, [location.pathname]);


  // Handle incoming password reset recovery URL links
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const searchParams = new URLSearchParams(window.location.search);
      const action = searchParams.get('action');
      const hash = window.location.hash || '';
      
      if (action === 'reset_password' || action === 'reset-password' || hash.includes('type=recovery')) {
        setIsAuthOpen(true);
      }
    }
  }, [location.pathname, location.search]);

  // Stop background smooth scroll whenever any modal/drawer is open
  const isAnyModalOpen = isAuthOpen || isCartOpen || isSearchOpen || isEditorialOpen;
  useEffect(() => {
    if (isAnyModalOpen) {
      lenisRef.current?.stop();
      document.body.style.overflow = 'hidden';
    } else {
      lenisRef.current?.start();
      document.body.style.overflow = '';
    }
    return () => {
      lenisRef.current?.start();
      document.body.style.overflow = '';
    };
  }, [isAnyModalOpen]);

  // Smooth scroll helper using Lenis
  const handleSmoothScrollTo = (target) => {
    if (lenisRef.current) {
      lenisRef.current.scrollTo(target, {
        duration: 1.4,
        easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t))
      });
    } else {
      if (typeof target === 'number') {
        window.scrollTo({ top: target, behavior: 'smooth' });
      } else {
        const el = document.querySelector(target);
        if (el) el.scrollIntoView({ behavior: 'smooth' });
      }
    }
  };

  const addToast = (message) => {
    const id = Date.now();
    setToasts((prev) => {
      const filtered = prev.filter(t => t.message !== message);
      return [...filtered, { id, message }];
    });
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3800);
  };

  // Add new client review to store & Supabase
  const handleAddNewReview = async (productId, reviewObj) => {
    const matched = productsList.find((p) => p.id === productId || p.slug === productId);

    setAllReviewsMap((prev) => {
      const updated = { ...prev };
      const keysToUpdate = new Set([productId]);
      if (matched?.id) keysToUpdate.add(matched.id);
      if (matched?.slug) keysToUpdate.add(matched.slug);

      keysToUpdate.forEach((k) => {
        const currentList = updated[k] || [];
        if (!currentList.some((r) => r.id === reviewObj.id)) {
          updated[k] = [reviewObj, ...currentList];
        }
      });
      return updated;
    });

    addToast(`Client review by ${reviewObj.author} published to Atelier archive.`);
    try {
      await addReview({ productId: matched?.id || productId, ...reviewObj });
    } catch (err) {
      console.error('Review sync error:', err);
    }
  };


  // Add to cart handler with strict live inventory enforcement and custom quantity
  const handleAddToCart = (product, size, qtyToAdd = 1) => {
    const chosenSize = size || product.selectedSize || product.size || (product.sizes && product.sizes[0]) || 'M';
    const productName = product.name || product.title || 'Luxury Atelier T-Shirt';
    const numToAdd = Math.max(1, parseInt(qtyToAdd, 10) || 1);

    const maxAvailable = (product.inventory && product.inventory[chosenSize] !== undefined)
      ? Number(product.inventory[chosenSize])
      : (product.totalStock !== undefined ? Number(product.totalStock) : 999);

    if (maxAvailable <= 0) {
      addToast(`"${productName}" (${chosenSize}) is currently out of stock.`);
      return;
    }

    let reachedMax = false;
    let actualAdded = numToAdd;

    syncCartState((prevCart) => {
      const existingIndex = prevCart.findIndex(
        (item) => item.id === product.id && (item.selectedSize === chosenSize || item.size === chosenSize)
      );

      if (existingIndex > -1) {
        const currentQty = prevCart[existingIndex].qty || 1;
        if (currentQty >= maxAvailable) {
          reachedMax = true;
          return prevCart;
        }
        const newQty = Math.min(maxAvailable, currentQty + numToAdd);
        actualAdded = newQty - currentQty;
        const updated = [...prevCart];
        updated[existingIndex].qty = newQty;
        return updated;
      } else {
        const initialQty = Math.min(maxAvailable, numToAdd);
        actualAdded = initialQty;
        return [
          ...prevCart, 
          { 
            ...product, 
            name: productName, 
            title: productName, 
            selectedSize: chosenSize, 
            size: chosenSize, 
            maxStock: maxAvailable,
            qty: initialQty 
          }
        ];
      }
    });

    if (reachedMax) {
      addToast(`Maximum atelier stock limit reached (${maxAvailable} piece${maxAvailable > 1 ? 's' : ''} available in size ${chosenSize}).`);
      return;
    }

    setAddedItemId(product.id);
    setTimeout(() => setAddedItemId(null), 1800);

    const qtySuffix = actualAdded > 1 ? ` (Qty: ${actualAdded})` : '';
    addToast(`Added "${productName}" (${chosenSize})${qtySuffix} to Shopping Bag`);

    // Dispatch event for PWA high-intent installation prompt
    try {
      window.dispatchEvent(new CustomEvent('elvany_cart_item_added', { detail: { product, chosenSize } }));
    } catch {}
  };



  const handleUpdateQty = (id, size, newQty) => {
    if (newQty <= 0) {
      handleRemoveItem(id, size);
      return;
    }

    // Look up live catalog product to find exact max stock for this size
    const catalogItem = productsList.find(p => p.id === id);
    const maxAvailable = (catalogItem?.inventory && catalogItem.inventory[size] !== undefined)
      ? Number(catalogItem.inventory[size])
      : (catalogItem?.totalStock || 999);

    if (newQty > maxAvailable) {
      addToast(`Only ${maxAvailable} piece${maxAvailable > 1 ? 's' : ''} available in size ${size}.`);
      syncCartState((prev) =>
        prev.map((item) =>
          item.id === id && (item.selectedSize === size || item.size === size)
            ? { ...item, qty: maxAvailable }
            : item
        )
      );
      return;
    }

    syncCartState((prev) =>
      prev.map((item) =>
        item.id === id && (item.selectedSize === size || item.size === size)
          ? { ...item, qty: newQty }
          : item
      )
    );
  };


  const handleRemoveItem = (id, size) => {
    syncCartState((prev) =>
      prev.filter((item) => !(item.id === id && item.selectedSize === size))
    );
    addToast('Item removed from bag');
  };

  const handleCheckout = async (newOrder, paymentSlipFile = null, { throwOnFailure = false } = {}) => {
    let created = null;
    if (newOrder) {
      try {
        created = await createOrder(newOrder, paymentSlipFile, { throwOnFailure });
        setOrdersList((prev) => [created || newOrder, ...prev]);
      } catch (err) {
        console.error('Order creation error:', err);
        // Callers that must not lose the order (e.g. a paid Koko order) handle the failure themselves
        if (throwOnFailure || err?.isOrderRejection) throw err;
        setOrdersList((prev) => [newOrder, ...prev]);
      }
    }
    syncCartState([]);

    // Trigger celebration animation ONLY AFTER order is confirmed and saved
    confetti({
      particleCount: 90,
      spread: 75,
      origin: { y: 0.6 },
      colors: ['#c5a059', '#e2be79', '#ffffff', '#141518']
    });
    addToast(`Order #${newOrder.orderId} confirmed with package certificate.`);
  };


  const handleSubscribeSuccess = (email) => {
    addToast(`Subscribed ${email} to the ELVANY Private Circle.`);
  };

  const handleLoginSuccess = (userData, provider = 'email') => {
    let name = '';
    let email = '';
    let phone = '';
    let prov = provider || 'email';

    if (typeof userData === 'object' && userData !== null) {
      name = userData.name || userData.email?.split('@')[0] || 'Client';
      email = userData.email || '';
      phone = userData.phone || '';
      prov = userData.provider || provider || 'email';
    } else {
      name = userData;
      email = userData.includes?.('@') ? userData : '';
      prov = provider;
    }

    const updatedProfile = { name, email, phone, provider: prov };
    setUserProfile(updatedProfile);
    localStorage.setItem('elvany_auth_user', JSON.stringify(updatedProfile));

    if (email) {
      mergeUserDatabaseCart(email);
    }

    // Executives are recognised by the database (admin_users), not by an email in the code.
    fetchIsAdmin().then((isAdmin) => {
      if (isAdmin) {
        addToast('Atelier Executive Recognized. Opening Admin Desk.');
        triggerPageTransition('/elvanyadmin');
      }
    });

    addToast(`Authenticated as ${name}. Welcome to ELVANY.`);
  };

  const [isLogoutConfirmOpen, setIsLogoutConfirmOpen] = useState(false);

  const handleLogoutClick = () => {
    setIsLogoutConfirmOpen(true);
  };

  // Clears every trace of the signed-in identity (state, storage, Supabase session).
  const clearSignedInSession = async () => {
    const prevEmail = userProfile?.email;
    setUserProfile(null);
    localStorage.removeItem('elvany_auth_user');
    localStorage.removeItem('elvany_cart');
    if (prevEmail) {
      localStorage.removeItem(`elvany_cart_${prevEmail.toLowerCase()}`);
    }
    setCart([]);
    if (isSupabaseConfigured && supabase) {
      try {
        await supabase.auth.signOut();
      } catch (err) {
        console.warn('Sign out notice:', err);
      }
    }
  };

  const confirmLogout = async () => {
    setIsLogoutConfirmOpen(false);
    await clearSignedInSession();
    addToast('Signed out of ELVANY session.');
    triggerPageTransition('/');
  };

  // Admin sign-out: clear the session, then do a full reload back to the admin sign-in
  // screen so no order, customer or product data stays in memory.
  const handleAdminSignOut = async () => {
    await clearSignedInSession();
    window.location.replace('/elvanyadmin');
  };


  const handleUpdateUserProfile = (updatedData) => {
    setUserProfile((prev) => {
      const updated = {
        ...(prev || {}),
        ...(typeof updatedData === 'object' ? updatedData : { name: updatedData })
      };
      localStorage.setItem('elvany_auth_user', JSON.stringify(updated));
      return updated;
    });
    addToast('Client credentials & contact details updated.');
  };

  const totalCartCount = cart.reduce((sum, item) => sum + item.qty, 0);

  const pageTransitionTimerRef = useRef(null);

  // Transition helper: Instantly covers screen with solid luxury loader, then switches route behind it
  const triggerPageTransition = (targetPath, onAfter) => {
    if (location.pathname === targetPath) {
      handleSmoothScrollTo(0);
      return;
    }

    // 1. Instantly cover screen with solid opaque luxury loader
    setIsPageLoading(true);

    // 2. Switch route and scroll behind the solid screen on next frame (after screen is 100% covered)
    setTimeout(() => {
      lenisRef.current?.scrollTo(0, { immediate: true });
      window.scrollTo(0, 0);
      navigate(targetPath);
      if (onAfter) onAfter();
    }, 40);

    // 3. Smoothly dismiss loader when unveiling animation completes
    if (pageTransitionTimerRef.current) clearTimeout(pageTransitionTimerRef.current);
    pageTransitionTimerRef.current = setTimeout(() => {
      setIsPageLoading(false);
    }, 1800);
  };

  const navigateToProduct = (product) => {
    if (!product) return;
    let target = product.id || product.productId || product.slug;
    if (!target || target === 'null' || target === 'undefined') {
      const prodName = product.title || product.name || product.productName;
      if (prodName) {
        const found = productsList.find(p => 
          (p.title && p.title.trim().toLowerCase() === prodName.trim().toLowerCase()) ||
          (p.name && p.name.trim().toLowerCase() === prodName.trim().toLowerCase())
        );
        target = found?.id || found?.slug || prodName;
      }
    }
    if (target && target !== 'null' && target !== 'undefined') {
      triggerPageTransition(`/product/${encodeURIComponent(target)}`);
    } else {
      triggerPageTransition('/collection');
    }
  };

  const navigateToCollection = (categoryKey = 'all') => {
    setActiveCollectionCategory(categoryKey);
    triggerPageTransition('/collection');
  };

  const navigateToSearchPage = (query = '') => {
    setSearchQuery(query);
    triggerPageTransition('/search');
  };

  const navigateToAccount = (tab = 'orders') => {
    triggerPageTransition(`/account?tab=${tab}`);
  };

  const navigateToConcierge = () => {
    triggerPageTransition('/concierge');
  };

  const navigateToCustomLab = () => {
    triggerPageTransition('/custom-lab');
  };

  const navigateToHome = (callback) => {
    triggerPageTransition('/', callback);
  };

  // Determine current active view from URL path
  const isAdminView = location.pathname.startsWith('/elvanyadmin') || location.pathname.startsWith('/admin');
  const currentView = location.pathname.startsWith('/product') 
    ? 'product' 
    : location.pathname === '/collection'
    ? 'collection'
    : location.pathname === '/search'
    ? 'search'
    : location.pathname === '/custom-lab' || location.pathname === '/bespoke-lab'
    ? 'custom-lab'
    : location.pathname === '/account'
    ? 'account'
    : location.pathname === '/concierge' || location.pathname === '/contact'
    ? 'concierge'
    : location.pathname === '/return-policy' || location.pathname === '/privacy-policy' || location.pathname === '/terms-and-conditions'
    ? 'policy'
    : location.pathname.startsWith('/order-review')
    ? 'order-review'
    : isAdminView
    ? 'admin'
    : 'home';

  return (
    <div className="elvany-app">
      {/* Dynamic Per-Route SEO Meta, Canonical & Product Schema */}
      <SeoManager products={productsList} />

      {/* 4-Second Luxury Page Transition Loader with End Fade-Out */}
      <LuxuryLoader isVisible={isPageLoading} />

      {/* Top Navbar with Profile Dropdown Menu */}
      {!isAdminView && (
        <Navbar
          cartCount={totalCartCount}
          onOpenCart={() => setIsCartOpen(true)}
          onOpenAuth={() => setIsAuthOpen(true)}
          onNavigateToAccount={navigateToAccount}
          onLogout={handleLogoutClick}
          onOpenSearch={() => navigateToSearchPage('')}
          onNavigateToCollection={navigateToCollection}
          onNavigateToConcierge={navigateToConcierge}
          onNavigateToCustomLab={navigateToCustomLab}
          onNavigateHome={navigateToHome}
          onSmoothScrollTo={handleSmoothScrollTo}
          currentView={currentView}
          loggedInUser={loggedInUser}
        />
      )}

      {/* React Router URL Endpoints with Luxury Suspense Fallback */}
      <React.Suspense fallback={<LuxuryLoader />}>
        <Routes>
          {/* Dedicated Atelier Executive Admin Route (/elvanyadmin) */}
          <Route 
            path="/elvanyadmin/*" 
            element={
              <AdminApp
                offers={offers}
                onUpdateOffers={setOffers}
                products={productsList}
                onUpdateProducts={setProductsList}
                orders={ordersList}
                onUpdateOrders={setOrdersList}
                popupAdSettings={popupAdSettings}
                onUpdatePopupAdSettings={handleUpdatePopupAd}
                userProfile={userProfile}
                loggedInUser={loggedInUser}
                onLoginSuccess={handleLoginSuccess}
                onLogout={handleAdminSignOut}
                onNavigateHome={navigateToHome}
              />
            } 
          />
          <Route 
            path="/elvanyadmin" 
            element={
              <AdminApp
                offers={offers}
                onUpdateOffers={setOffers}
                products={productsList}
                onUpdateProducts={setProductsList}
                orders={ordersList}
                onUpdateOrders={setOrdersList}
                popupAdSettings={popupAdSettings}
                onUpdatePopupAdSettings={handleUpdatePopupAd}
                userProfile={userProfile}
                loggedInUser={loggedInUser}
                onLoginSuccess={handleLoginSuccess}
                onLogout={handleAdminSignOut}
                onNavigateHome={navigateToHome}
              />
            } 
          />
          <Route 
            path="/admin/*" 
            element={
              <AdminApp
                offers={offers}
                onUpdateOffers={setOffers}
                products={productsList}
                onUpdateProducts={setProductsList}
                orders={ordersList}
                onUpdateOrders={setOrdersList}
                popupAdSettings={popupAdSettings}
                onUpdatePopupAdSettings={handleUpdatePopupAd}
                userProfile={userProfile}
                loggedInUser={loggedInUser}
                onLoginSuccess={handleLoginSuccess}
                onLogout={handleAdminSignOut}
                onNavigateHome={navigateToHome}
              />
            } 
          />
          <Route 
            path="/admin" 
            element={
              <AdminApp
                offers={offers}
                onUpdateOffers={setOffers}
                products={productsList}
                onUpdateProducts={setProductsList}
                orders={ordersList}
                onUpdateOrders={setOrdersList}
                popupAdSettings={popupAdSettings}
                onUpdatePopupAdSettings={handleUpdatePopupAd}
                userProfile={userProfile}
                loggedInUser={loggedInUser}
                onLoginSuccess={handleLoginSuccess}
                onLogout={handleAdminSignOut}
                onNavigateHome={navigateToHome}
              />
            } 
          />



          {/* Home Route */}
          <Route 
            path="/" 
            element={
              <>
                {/* 1. Hero Section */}
                <Hero
                  onExploreClick={() => navigateToCollection('all')}
                />

                {/* 1.5. Atelier Private Client Promotions & Offers (Per-Item Interactive Slideshow below Hero) */}
                <PromotionsSection 
                  offers={offers}
                  onAddToCart={handleAddToCart}
                  onSelectProduct={navigateToProduct}
                />

                {/* 2. Direct Signature T-Shirt Showcase */}
                <FeaturedTees
                  products={activeStorefrontProducts}
                  offers={offers}
                  isLoading={isLoadingCatalog}
                  loggedInUser={loggedInUser}
                  userProfile={userProfile}
                  onSelectProduct={navigateToProduct}
                  onAddToCart={handleAddToCart}
                  addedItemId={addedItemId}
                  onExploreCollection={() => navigateToCollection('all')}
                />

                {/* 4. Craft Philosophy */}
                <Philosophy />

                {/* 5. Campaign Editorial Split Section */}
                <EditorialSection
                  onReadEditorial={() => setIsEditorialOpen(true)}
                />

                {/* 6. Architectural Details (Engineering Study) */}
                <ArchitecturalDetails />

                {/* 7. Architectural Press Testimonial */}
                <Testimonial />

                {/* 8. Private Circle Newsletter */}
                <Newsletter
                  onSubscribeSuccess={handleSubscribeSuccess}
                />
              </>
            } 
          />

          {/* Dedicated Standalone Concierge Route */}
          <Route 
            path="/concierge" 
            element={<ConciergePage />} 
          />
          <Route
            path="/contact"
            element={<ConciergePage />}
          />

          {/* Public Order Status Lookup (no login required) */}
          <Route
            path="/track-order"
            element={<TrackOrderPage />}
          />

          {/* Custom Lab / Bespoke Lab temporarily blocked: redirect to home.
              To re-enable, set CUSTOM_LAB_ENABLED to true. */}
          {['/custom-lab', '/bespoke-lab'].map((labPath) => (
            <Route
              key={labPath}
              path={labPath}
              element={
                CUSTOM_LAB_ENABLED ? (
                  <CustomLabPage
                    onAddToCart={handleAddToCart}
                    onBackToHome={() => navigateToHome()}
                    onNavigateToCollection={navigateToCollection}
                  />
                ) : (
                  <Navigate to="/" replace />
                )
              }
            />
          ))}

          {/* Collection Route */}
          <Route 
            path="/collection" 
            element={
              <CollectionPage
                products={activeStorefrontProducts}
                offers={offers}
                isLoading={isLoadingCatalog}
                loggedInUser={loggedInUser}
                userProfile={userProfile}
                initialCategory={activeCollectionCategory}
                onBackToHome={() => navigateToHome()}
                onSelectProduct={navigateToProduct}
                onAddToCart={handleAddToCart}
                addedItemId={addedItemId}
              />
            } 
          />




          {/* Dedicated Product Detail Page Route */}
          <Route 
            path="/product/:id" 
            element={
              <ProductDetailPage
                products={productsList}
                offers={offers}
                allReviewsMap={allReviewsMap}
                userProfile={userProfile}
                loggedInUser={loggedInUser}
                onAddNewReview={handleAddNewReview}
                onBackToCollection={() => navigateToCollection(activeCollectionCategory)}
                onBackToHome={() => navigateToHome()}
                onSelectProduct={navigateToProduct}
                onAddToCart={handleAddToCart}
                addedItemId={addedItemId}
                isLoading={isLoadingCatalog}
              />
            } 
          />


          {/* Dedicated Search Route */}
          <Route 
            path="/search" 
            element={
              <SearchPage
                products={productsList}
                offers={offers}
                initialQuery={searchQuery}
                onBackToHome={() => navigateToHome()}
                onSelectProduct={navigateToProduct}
                onAddToCart={handleAddToCart}
                addedItemId={addedItemId}
              />
            } 
          />

          {/* Dedicated Full Standalone Account & Settings Page Route */}
          <Route path="/orders" element={<Navigate to="/account?tab=orders" replace />} />
          <Route 
            path="/account" 
            element={
              <AccountPage
                userProfile={userProfile}
                loggedInUser={loggedInUser}
                authProvider={authProvider}
                onUpdateUser={handleUpdateUserProfile}
                onLogout={handleLogoutClick}
                onOpenAuthModal={() => setIsAuthOpen(true)}
                ordersList={ordersList}
                allReviewsMap={allReviewsMap}
              />
            } 
          />

          {/* Dedicated QR Code Scanned Order Review Portal Route */}
          <Route 
            path="/order-review" 
            element={
              <OrderReviewPortalPage 
                ordersList={ordersList}
                onAddNewReview={handleAddNewReview}
                allReviewsMap={allReviewsMap}
              />
            } 
          />
          <Route 
            path="/order-review/:orderId" 
            element={
              <OrderReviewPortalPage 
                ordersList={ordersList}
                onAddNewReview={handleAddNewReview}
                allReviewsMap={allReviewsMap}
              />
            } 
          />


          {/* Dedicated Standalone Checkout Route */}
          <Route 
            path="/checkout" 
            element={
              <CheckoutPage 
                cart={liveCart}
                onClearCart={() => setCart([])}
                onConfirmOrder={handleCheckout}
                loggedInUser={loggedInUser}
                userProfile={userProfile}
                onOpenAuthModal={() => setIsAuthOpen(true)}
                onBackToStore={() => navigateToHome()}
              />
            } 
          />

          {/* Official eCommerce Policy Routes (PayHere Compliance) */}
          <Route 
            path="/return-policy" 
            element={<ReturnPolicyPage />} 
          />
          <Route 
            path="/privacy-policy" 
            element={<PrivacyPolicyPage />} 
          />
          <Route 
            path="/terms-and-conditions" 
            element={<TermsAndConditionsPage />} 
          />

          {/* Fallback to Home */}
          <Route 
            path="*" 
            element={
              <CollectionPage
                initialCategory="all"
                onBackToHome={() => navigateToHome()}
                onSelectProduct={navigateToProduct}
                onAddToCart={handleAddToCart}
                addedItemId={addedItemId}
              />
            } 
          />
        </Routes>
      </React.Suspense>

      {/* Footer */}
      {!isAdminView && (
        <Footer
          onNavigateToCollection={navigateToCollection}
          onNavigateToConcierge={navigateToConcierge}
          onNavigateToCustomLab={navigateToCustomLab}
        />
      )}

      {/* Interactive Drawers and Modals */}
      <CartDrawer
        isOpen={isCartOpen}
        onClose={() => setIsCartOpen(false)}
        cartItems={liveCart}
        onUpdateQty={handleUpdateQty}
        onRemoveItem={handleRemoveItem}
        onCheckout={handleCheckout}
        onNavigateToCollection={navigateToCollection}
      />

      <SearchModal
        isOpen={isSearchOpen}
        products={productsList}
        onClose={() => setIsSearchOpen(false)}
        onSelectProduct={(prod) => navigateToProduct(prod)}
        onNavigateToSearchPage={navigateToSearchPage}
      />

      <EditorialModal
        isOpen={isEditorialOpen}
        onClose={() => setIsEditorialOpen(false)}
      />

      <AuthModal
        isOpen={isAuthOpen}
        onClose={() => setIsAuthOpen(false)}
        onLoginSuccess={handleLoginSuccess}
      />

      {/* Entrance Popup Visual Advertisement on Home */}
      {currentView === 'home' && (
        <PopupAdModal
          popupAdSettings={popupAdSettings}
          isLoading={isLoadingCatalog}
          onNavigateToCollection={navigateToCollection}
          onNavigateToConcierge={() => navigate('/concierge')}
        />
      )}



      {/* Logout Confirmation Modal */}
      {isLogoutConfirmOpen && (
        <div 
          className="modal-backdrop"
          onClick={() => setIsLogoutConfirmOpen(false)}
          style={{ zIndex: 10000, padding: '1.5rem', overflowY: 'auto' }}
        >
          <div 
            className="fitting-dialog"
            onClick={(e) => e.stopPropagation()}
            style={{ maxWidth: '440px', margin: 'auto', backgroundColor: '#101114', border: '1px solid var(--border-dark)', textAlign: 'center', padding: '2.4rem 2rem' }}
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

            <h3 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.6rem', color: '#fff', marginBottom: '0.5rem' }}>
              Confirm Sign Out
            </h3>
            <p style={{ color: 'var(--text-light-secondary)', fontSize: '0.84rem', lineHeight: 1.5, marginBottom: '2rem' }}>
              Are you sure you wish to conclude your private ELVANY session? You can sign in again at any time.
            </p>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              <button
                type="button"
                className="btn-primary-gold"
                onClick={confirmLogout}
                style={{ width: '100%', justifyContent: 'center', padding: '0.9rem', backgroundColor: '#dc2626', borderColor: '#ef4444' }}
              >
                <span>YES, SIGN OUT</span>
              </button>
              <button
                type="button"
                onClick={() => setIsLogoutConfirmOpen(false)}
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
                Cancel & Stay Signed In
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Luxury Toast Notification Stack */}
      <div className="toast-container">
        {toasts.map((toast) => (
          <div key={toast.id} className="toast-item">
            <span>⚜</span>
            <span>{toast.message}</span>
          </div>
        ))}
      </div>

      {/* Luxury Progressive Web App (PWA) Install Prompt */}
      <PwaInstallPrompt />

      {/* Floating WhatsApp Quick Contact Button */}
      <WhatsAppFloatingButton phoneNumber="0765293943" />

      {/* Haute Luxury Offline Mode Access Restriction Gate & Live Sync Prompt */}
      <OfflineGate 
        syncFailed={isDataSyncFailed} 
        onRetry={() => syncBackendData(true)} 
        isRetrying={isRetryingSync} 
      />
    </div>
  );
}

export default App;
