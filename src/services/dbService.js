import { supabase, isSupabaseConfigured } from '../lib/supabaseClient';
import { uploadPaymentSlipToCloudinary, uploadBespokeMockupToCloudinary } from '../lib/cloudinary';
import { PRODUCTS } from '../data/products';
import { INITIAL_ORDERS } from '../data/orders';
import { INITIAL_OFFERS } from '../data/offers';
import { DEFAULT_POPUP_AD } from '../data/popupAd';

export const getApiUrl = () => {
  let url = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';
  url = url.trim().replace(/\/+$/, '');
  if (!url.endsWith('/api')) {
    url = `${url}/api`;
  }
  return url;
};

/**
 * Standardize size codes into clean letters without measurements:
 * e.g. "S (38)" -> "S", "XL (44)2" -> "XL", "M (40)" -> "M", "XXL (46)" -> "2XL"
 */
export function cleanSizeCode(code) {
  if (!code || typeof code !== 'string') return '';
  let cleaned = code
    .replace(/\s*\([^)]*\)\s*\d*/g, '')
    .replace(/\s+\d+$/g, '')
    .trim();
  if (cleaned.toUpperCase() === 'XXL') cleaned = '2XL';
  return cleaned || code;
}

/**
 * Live Data & Network Health Synchronization Tracker
 */
let _isRemoteDataHealthy = true;

export function isRemoteDataHealthy() {
  return _isRemoteDataHealthy;
}

export function setRemoteSyncStatus(healthy) {
  _isRemoteDataHealthy = Boolean(healthy);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('elvany_sync_health', {
      detail: { healthy: _isRemoteDataHealthy, timestamp: Date.now() }
    }));
  }
}

/**
 * Deep connectivity ping to verify actual internet access & live server reachability
 * (Bypasses service worker cache with ?_ping)
 */
export async function testLiveConnectivity() {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return false;
  }
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 4000);

    // 1. Try Supabase ping if configured
    if (isSupabaseConfigured && supabase) {
      const { error } = await supabase
        .from('products')
        .select('id')
        .limit(1)
        .abortSignal(controller.signal);
      clearTimeout(timeoutId);
      if (!error) return true;
    }

    // 2. Fallback cache-busted ping to origin
    const originController = new AbortController();
    const originTimeout = setTimeout(() => originController.abort(), 3500);
    const pingRes = await fetch(`/?_ping=${Date.now()}`, {
      method: 'HEAD',
      cache: 'no-store',
      signal: originController.signal
    });
    clearTimeout(originTimeout);
    return pingRes.ok || pingRes.status < 500;
  } catch {
    return false;
  }
}

/**
 * =========================================================================
 * PRODUCTS & CATALOG SERVICES
 * =========================================================================
 */
export async function getProducts() {
  const formatRawProduct = (p) => {
    const defaultVariant = p.product_variants?.find(v => v.is_default) || p.product_variants?.[0];
    const allImages = p.product_variants?.flatMap(v => v.gallery_images || []) || [];

    // Extract inventory matrix with cleaned size codes
    // Deduplicate: if database has both 'M' and legacy 'M (40)', prefer clean 'M'
    // and do NOT sum duplicate legacy rows into it!
    const inventory = {};
    let hasExplicitStockRows = false;

    const stockList = (defaultVariant?.product_stock && defaultVariant.product_stock.length > 0)
      ? defaultVariant.product_stock
      : (p.product_variants?.flatMap(v => v.product_stock || []) || []);

    if (stockList.length > 0) {
      hasExplicitStockRows = true;
      stockList.forEach(s => {
        const rawCode = String(s.size_code || '').trim();
        const cleanKey = cleanSizeCode(rawCode);
        const isCleanExact = rawCode === cleanKey;
        const qty = Math.max(0, parseInt(s.stock_quantity, 10) || 0);

        if (inventory[cleanKey] === undefined || isCleanExact) {
          inventory[cleanKey] = qty;
        }
      });
    }

    // Resolve saved status (from craftsmanship_details[3] or p.status)
    const savedStatus = (Array.isArray(p.craftsmanship_details) && p.craftsmanship_details[3])
      ? p.craftsmanship_details[3]
      : (p.status || (p.is_active === false ? 'Draft' : 'Active'));

    const isExplicitlySoldOut = savedStatus === 'Sold Out' || 
      savedStatus === 'Archived' || 
      savedStatus === 'Out of Stock' || 
      p.status === 'Sold Out' || 
      p.status === 'Archived' || 
      p.status === 'Out of Stock' ||
      p.isOutOfStock === true || 
      p.inStock === false ||
      p.totalStock === 0;

    const rawInv = hasExplicitStockRows
      ? inventory
      : (p.inventory && Object.keys(p.inventory).length > 0
          ? p.inventory
          : { 'XS': 5, 'S': 10, 'M': 15, 'L': 20, 'XL': 12, '2XL': 6 });

    // Sanitize all inventory keys to clean size codes without bracketed numbers
    const finalInventory = {};
    Object.entries(rawInv).forEach(([k, v]) => {
      const cleanK = cleanSizeCode(k);
      finalInventory[cleanK] = Math.max(0, parseInt(v, 10) || 0);
    });

    // Ensure all standard sizes exist in the matrix in standard order
    ['XS', 'S', 'M', 'L', 'XL', '2XL'].forEach(sz => {
      if (finalInventory[sz] === undefined) {
        finalInventory[sz] = 0;
      }
    });

    let totalStock = 0;
    if (isExplicitlySoldOut) {
      Object.keys(finalInventory).forEach(k => { finalInventory[k] = 0; });
      totalStock = 0;
    } else {
      totalStock = Object.values(finalInventory).reduce((a, b) => a + Number(b), 0);
    }

    const isOutOfStockGarment = isExplicitlySoldOut || totalStock === 0 || (Object.keys(finalInventory).length > 0 && Object.values(finalInventory).every(v => Number(v) <= 0));

    let resolvedStatus = p.is_active === false ? 'Draft' : 'Active';
    if (p.is_active === false) {
      resolvedStatus = 'Draft';
    } else if (isOutOfStockGarment) {
      resolvedStatus = savedStatus === 'Archived' ? 'Archived' : 'Sold Out';
    }

    const basePrice = parseFloat(p.base_price_lkr || p.price || 18500);
    const origPrice = parseFloat(p.original_price_lkr || basePrice);
    const offerPrice = (p.offer_price_lkr !== undefined && p.offer_price_lkr !== null)
      ? parseFloat(p.offer_price_lkr)
      : ((p.offerPriceLKR !== undefined && p.offerPriceLKR !== null) ? parseFloat(p.offerPriceLKR) : null);
    const hasOffer = Boolean(p.is_offer_applied || (offerPrice && offerPrice < basePrice));

    // Resolve clean size list in standard order
    const standardOrder = ['XS', 'S', 'M', 'L', 'XL', '2XL'];
    const rawSizesList = defaultVariant?.product_stock?.length > 0 
      ? defaultVariant.product_stock.map(s => cleanSizeCode(s.size_code))
      : (Array.isArray(p.sizes) && p.sizes.length > 0 ? p.sizes.map(cleanSizeCode) : standardOrder);

    const resolvedSizes = Array.from(new Set(rawSizesList)).sort((a, b) => {
      const idxA = standardOrder.indexOf(a);
      const idxB = standardOrder.indexOf(b);
      if (idxA !== -1 && idxB !== -1) return idxA - idxB;
      if (idxA !== -1) return -1;
      if (idxB !== -1) return 1;
      return a.localeCompare(b);
    });

    const fabricComposition = p.fabric_composition || p.composition || p.fabric || 'Durable Comfort Knit Blend';
    const fabricProvenance = p.fabricProvenance || p.fabric_provenance || fabricComposition || 'Durable Comfort Knit Jersey, Atelier Finishing';
    const fabricWeight = p.fabric_weight || (p.gsm ? `${p.gsm} GSM` : '240 GSM');
    const collarSpec = p.collarSpec || (Array.isArray(p.craftsmanship_details) ? p.craftsmanship_details[0] : null) || 'Double-needle non-sag 1x1 ribbing';
    const fitSilhouette = p.fit || p.silhouette || (Array.isArray(p.craftsmanship_details) ? p.craftsmanship_details[1] : null) || 'Tailored Regular Fit';
    const provenanceOrigin = p.origin || (Array.isArray(p.craftsmanship_details) ? p.craftsmanship_details[2] : null) || 'Sri Lanka Atelier';
    const careList = Array.isArray(p.care_instructions) && p.care_instructions.length > 0
      ? p.care_instructions
      : (Array.isArray(p.care) && p.care.length > 0 
          ? p.care 
          : [
            'Machine wash cold (30°C) with like dark colors. Do not bleach.',
            'Flat dry in shade to preserve fabric elasticity and color depth.'
          ]);

    return {
      id: p.id,
      sku: p.sku || `ELV-${p.id?.slice(0, 4) || 'TEE'}`,
      slug: p.slug,
      name: p.title,
      title: p.title,
      subtitle: p.subtitle,
      category: p.category || 'classic-crewneck',
      silhouette: p.silhouette || 'Boxy Drop-Shoulder',
      price: basePrice,
      priceLKR: basePrice,
      originalPriceLKR: origPrice,
      offerPriceLKR: offerPrice,
      discountTag: p.discount_tag || (offerPrice && origPrice > offerPrice ? `SAVE LKR ${(origPrice - offerPrice).toLocaleString()}` : null),
      isOfferApplied: hasOffer,
      is_active: p.is_active !== false,
      status: resolvedStatus,
      isOutOfStock: isOutOfStockGarment,
      inStock: !isOutOfStockGarment,
      description: p.description,

      fabricProvenance,
      composition: fabricComposition,
      fabric: fabricComposition,
      fabric_composition: fabricComposition,
      density: fabricWeight,
      gsm: parseInt(fabricWeight, 10) || 240,
      weight: fabricWeight,
      fabric_weight: fabricWeight,
      collarSpec,
      fit: fitSilhouette,
      silhouette: fitSilhouette,
      origin: provenanceOrigin,
      features: Array.isArray(p.craftsmanship_details) ? p.craftsmanship_details : [collarSpec, fitSilhouette, provenanceOrigin],
      craftsmanship_details: Array.isArray(p.craftsmanship_details) ? p.craftsmanship_details : [collarSpec, fitSilhouette, provenanceOrigin, resolvedStatus],
      care: careList,
      care_instructions: careList,
      image: defaultVariant?.gallery_images?.[0] || allImages[0] || p.image || '/images/hero_tshirt.webp',
      images: defaultVariant?.gallery_images?.length > 0 
        ? defaultVariant.gallery_images 
        : (allImages.length > 0 ? allImages : [p.image || '/images/hero_tshirt.webp']),
      colors: (p.product_variants || []).map((v) => ({
        name: v.color_name,
        hex: v.color_hex,
        image: v.gallery_images?.[0] || '/images/hero_tshirt.webp'
      })),
      colorsAvailable: (p.product_variants && p.product_variants.length > 0)
        ? p.product_variants.map(v => v.color_hex)
        : ['#141518', '#c5a059'],
      color: defaultVariant?.color_name || 'Onyx Black',
      tagline: p.subtitle || fitSilhouette || 'Signature Atelier Edition',
      badge: p.badge || (p.is_featured ? 'SIGNATURE EDITION' : null),
      sizes: resolvedSizes,
      inventory: finalInventory,
      totalStock,
      rating: 4.95,
      reviewsCount: 14,
      reviews: []
    };
  };

  const reconcileProducts = (remoteProducts) => {
    let localCache = [];
    try {
      const raw = localStorage.getItem('elvany_catalog_cache');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) localCache = parsed;
      }
    } catch {}

    if (!remoteProducts || remoteProducts.length === 0) {
      if (localCache.length > 0) return localCache;
      return PRODUCTS;
    }

    // Index remote products by string ID and slug
    const remoteIdSet = new Set(remoteProducts.map(p => String(p.id)));
    const remoteSlugSet = new Set(remoteProducts.map(p => String(p.slug || '')));

    // Find local products that are not yet in the remote database (e.g. created locally with local_... or not yet synced)
    const unsyncedLocalProducts = localCache.filter(lp => {
      const hasId = lp.id && remoteIdSet.has(String(lp.id));
      const hasSlug = lp.slug && remoteSlugSet.has(String(lp.slug));
      return !hasId && !hasSlug;
    });

    // Merge remote products while preserving fresh database truth
    const mergedRemote = remoteProducts.map(rp => {
      const localMatch = localCache.find(lp => String(lp.id) === String(rp.id) || (lp.slug && lp.slug === rp.slug));
      if (localMatch) {
        // Only keep optimistic local inventory if modified in the current tab within the last 15 seconds
        const isFreshLocalEdit = localMatch._editedAt && (Date.now() - localMatch._editedAt < 15000);
        if (isFreshLocalEdit) {
          return {
            ...rp,
            ...localMatch
          };
        }

        // Remote database product represents the fresh server truth
        return {
          ...localMatch,
          ...rp,
          images: (rp.images && rp.images.length > 0) ? rp.images : localMatch.images,
          inventory: rp.inventory,
          totalStock: rp.totalStock,
          status: rp.status,
          isOutOfStock: rp.isOutOfStock,
          inStock: rp.inStock
        };
      }
      return rp;
    });

    const finalCatalog = [...unsyncedLocalProducts, ...mergedRemote];
    try {
      localStorage.setItem('elvany_catalog_cache', JSON.stringify(finalCatalog));
    } catch {}
    return finalCatalog;
  };

  // 1. Try Backend API
  try {
    const apiUrl = getApiUrl();
    const res = await fetch(`${apiUrl}/products`);
    if (res.ok) {
      const json = await res.json();
      if (Array.isArray(json.data) && json.data.length > 0) {
        setRemoteSyncStatus(true);
        return reconcileProducts(json.data.map(formatRawProduct));
      }
    }
  } catch (apiErr) {
    console.warn('API products fetch notice:', apiErr);
  }

  // 2. Try Supabase Client Direct
  if (isSupabaseConfigured && supabase) {
    try {
      const { data, error } = await supabase
        .from('products')
        .select('*, product_variants(*, product_stock(*))')
        .order('created_at', { ascending: false });

      if (!error && Array.isArray(data) && data.length > 0) {
        setRemoteSyncStatus(true);
        return reconcileProducts(data.map(formatRawProduct));
      }
    } catch (err) {
      console.warn('Supabase products fetch notice:', err);
    }
  }

  // If neither API nor Supabase returned fresh data, mark remote sync as unhealthy
  setRemoteSyncStatus(false);
  return reconcileProducts([]);
}



export async function getNewsletterSubscribers() {
  const apiUrl = getApiUrl();

  // 1. Try Backend API (has service access to Supabase database)
  try {
    const res = await fetch(`${apiUrl}/newsletter/subscribers`);
    if (res.ok) {
      const json = await res.json();
      if (Array.isArray(json.subscribers) && json.subscribers.length > 0) {
        return json.subscribers;
      }
    }
  } catch (apiErr) {
    console.warn('API subscribers fetch notice:', apiErr);
  }

  // 2. Try Supabase Client
  if (isSupabaseConfigured && supabase) {
    try {
      const { data, error } = await supabase
        .from('newsletter_subscribers')
        .select('*')
        .order('created_at', { ascending: false });

      if (!error && Array.isArray(data) && data.length > 0) {
        return data.map(s => ({
          id: s.id,
          email: s.email,
          source: s.source || 'Capsule Newsletter',
          subscribedAt: s.created_at,
          status: s.is_active !== false ? 'Active VIP' : 'Inactive'
        }));
      }
    } catch (err) {
      console.warn('Supabase newsletter fetch error:', err);
    }
  }

  // 3. Local storage fallback
  try {
    return JSON.parse(localStorage.getItem('elvany_newsletter_subscribers') || '[]');
  } catch {
    return [];
  }
}



/**
 * =========================================================================
 * ORDERS & BANK TRANSFER SLIP SERVICES
 * =========================================================================
 */
export async function createOrder(orderPayload, paymentSlipFile = null, { throwOnFailure = false } = {}) {
  const apiUrl = getApiUrl();
  let slipData = null;
  let persisted = false; // true once the backend or Supabase has saved the order

  // 1. Upload payment slip to Cloudinary if provided
  if (paymentSlipFile) {
    try {
      const formData = new FormData();
      formData.append('slip', paymentSlipFile);
      formData.append('orderCode', orderPayload.orderId);

      const uploadRes = await fetch(`${apiUrl}/uploads/slip`, {
        method: 'POST',
        body: formData
      });
      if (uploadRes.ok) {
        const uploadJson = await uploadRes.json();
        if (uploadJson.success && uploadJson.data) {
          slipData = uploadJson.data;
        }
      }
    } catch (slipErr) {
      console.warn('API slip upload notice, trying direct upload:', slipErr);
      try {
        slipData = await uploadPaymentSlipToCloudinary(paymentSlipFile, orderPayload.orderId);
      } catch (e) {
        console.error('Cloudinary direct upload error:', e);
      }
    }
  }

  // 2. Upload any bespoke custom T-shirt mockup images (ALL angles: front, back, left, right, collage) AND customer uploaded artworks to Cloudinary
  const processedItems = await Promise.all((orderPayload.items || []).map(async (item) => {
    if (item.isBespokeCustom) {
      let finalViews = { ...(item.views || {}) };
      let finalArtworks = { ...(item.artworks || {}) };

      // 2a. Upload each angle (front, back, left, right, collage) to Cloudinary if it's base64 dataUrl
      if (item.views && typeof item.views === 'object') {
        for (const [viewKey, viewImg] of Object.entries(item.views)) {
          if (viewImg && typeof viewImg === 'string' && viewImg.startsWith('data:')) {
            try {
              const cloudView = await uploadBespokeMockupToCloudinary(viewImg, `mockup_${item.designCode || orderPayload.orderId}_${viewKey}`);
              if (cloudView?.secure_url) {
                finalViews[viewKey] = cloudView.secure_url;
              }
            } catch (vErr) {
              console.warn(`Bespoke view [${viewKey}] Cloudinary upload notice:`, vErr);
            }
          }
        }
      }

      // 2b. Upload blueprintImage / collage if separate
      let finalBlueprint = item.blueprintImage || finalViews.collage || item.previewThumbnail || null;
      if (finalBlueprint && typeof finalBlueprint === 'string' && finalBlueprint.startsWith('data:')) {
        try {
          const cloudBlueprint = await uploadBespokeMockupToCloudinary(finalBlueprint, `blueprint_${item.designCode || orderPayload.orderId}`);
          if (cloudBlueprint?.secure_url) {
            finalBlueprint = cloudBlueprint.secure_url;
            finalViews.collage = cloudBlueprint.secure_url;
          }
        } catch (bpErr) {
          console.warn('Bespoke blueprint upload notice:', bpErr);
        }
      }

      // 2c. Upload primary front image if base64
      let finalMockupUrl = finalViews.front || item.image || item.product_image_url || finalBlueprint;
      if (finalMockupUrl && typeof finalMockupUrl === 'string' && finalMockupUrl.startsWith('data:')) {
        try {
          const cloudUpload = await uploadBespokeMockupToCloudinary(finalMockupUrl, `mockup_${item.designCode || orderPayload.orderId}_front`);
          if (cloudUpload?.secure_url) {
            finalMockupUrl = cloudUpload.secure_url;
            finalViews.front = cloudUpload.secure_url;
          }
        } catch (mockUpErr) {
          console.warn('Bespoke mockup Cloudinary upload notice:', mockUpErr);
        }
      }

      // 2d. Upload each customer uploaded graphic artwork to Cloudinary
      if (item.artworks && typeof item.artworks === 'object') {
        for (const [spotKey, art] of Object.entries(item.artworks)) {
          if (art && art.dataUrl && typeof art.dataUrl === 'string' && art.dataUrl.startsWith('data:')) {
            try {
              const cloudArt = await uploadBespokeMockupToCloudinary(art.dataUrl, `artwork_${item.designCode || orderPayload.orderId}_${spotKey}`);
              if (cloudArt?.secure_url) {
                finalArtworks[spotKey] = {
                  ...art,
                  dataUrl: cloudArt.secure_url,
                  imageUrl: cloudArt.secure_url
                };
              }
            } catch (artErr) {
              console.warn(`Bespoke artwork [${spotKey}] Cloudinary upload notice:`, artErr);
            }
          }
        }
      }

      // 2e. Asynchronously update bespoke_designs table/registry with permanent Cloudinary URLs for ALL angles
      try {
        if (item.designCode) {
          fetch(`${apiUrl}/bespoke/${item.designCode}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              orderId: orderPayload.orderId,
              order_id: orderPayload.orderId,
              previewThumbnail: finalBlueprint || finalMockupUrl,
              preview_thumbnail: finalBlueprint || finalMockupUrl,
              blueprintImage: finalBlueprint || finalMockupUrl,
              views: finalViews,
              artworks: finalArtworks,
              customerName: orderPayload.customerName,
              customerEmail: orderPayload.customerEmail,
              customerPhone: orderPayload.customerPhone,
              status: 'Ordered / In Production'
            })
          }).catch(() => {});
        }
      } catch {}

      return {
        ...item,
        image: finalMockupUrl,
        product_image_url: finalMockupUrl,
        previewThumbnail: finalBlueprint || finalMockupUrl,
        customArtworkThumb: finalBlueprint || finalMockupUrl,
        blueprintImage: finalBlueprint || finalMockupUrl,
        views: finalViews,
        artworks: finalArtworks
      };
    }
    return item;
  }));

  const nowIso = new Date().toISOString();
  const completeOrder = {
    ...orderPayload,
    createdAt: orderPayload.createdAt || nowIso,
    created_at: orderPayload.created_at || orderPayload.createdAt || nowIso,
    orderTime: orderPayload.orderTime || new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true }),
    items: processedItems,
    hasSlipAttached: !!(slipData?.url || paymentSlipFile || orderPayload.hasSlipAttached),
    paymentSlipUrl: slipData?.url || slipData?.secure_url || orderPayload.paymentSlipUrl || null,
    paymentSlipPublicId: slipData?.public_id || null,
    paymentSlipName: paymentSlipFile?.name || orderPayload.paymentSlipName || (orderPayload.paymentSlipUrl ? 'Bank_Transfer_Slip.png' : null)
  };

  // 3. Try Backend API for transactional creation & stock reduction
  try {
    const res = await fetch(`${apiUrl}/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(completeOrder)
    });
    if (res.ok) {
      const json = await res.json();
      if (json.success && json.data) {
        return { ...completeOrder, ...json.data };
      }
    }
  } catch (apiErr) {
    console.warn('Backend API order creation notice:', apiErr);
  }

  // 4. Persist to Supabase Direct Fallback
  if (isSupabaseConfigured && supabase) {
    try {
      const isCard = (completeOrder.paymentMethod || '').toLowerCase().includes('card') || (completeOrder.paymentMethod || '').toLowerCase().includes('payhere');
      const isQr = (completeOrder.paymentMethod || '').toLowerCase().includes('qr') || (completeOrder.paymentMethod || '').toLowerCase().includes('lanka');
      const isCod = (completeOrder.paymentMethod || '').toLowerCase().includes('cod') || (completeOrder.paymentMethod || '').toLowerCase().includes('cash');

      const detectedPaymentType = isCard ? 'card' : isQr ? 'lanka_qr' : isCod ? 'cod' : 'bank_transfer';
      const detectedSpecificMethod = isCard
        ? 'PayHere Secure Online Card Payment'
        : isQr
        ? 'LankaQR Instant Transfer'
        : isCod
        ? 'Cash on Delivery (COD)'
        : 'Direct Bank Transfer';

      const structuredAddress = {
        ...(completeOrder.deliveryAddress || {}),
        location: completeOrder.customerLocation || completeOrder.deliveryAddress?.location || 'Sri Lanka',
        deliveryFeeLKR: completeOrder.deliveryFeeLKR || 0,
        paymentType: detectedPaymentType,
        specificPaymentMethod: detectedSpecificMethod,
        voucherCode: completeOrder.voucherCode || completeOrder.appliedVoucher?.code || null,
        voucherDiscountLKR: parseFloat(completeOrder.voucherDiscountLKR || 0),
        appliedVoucher: completeOrder.appliedVoucher || null,
        orderedItems: completeOrder.items || []
      };

      const { data: insertedOrder, error: orderErr } = await supabase
        .from('orders')
        .insert({
          order_code: completeOrder.orderId,
          created_at: completeOrder.createdAt || nowIso,
          customer_name: completeOrder.customerName,
          customer_email: completeOrder.customerEmail || 'client@elvany.com',
          customer_phone: completeOrder.customerPhone || '',
          delivery_address: structuredAddress,
          payment_method: isCard ? 'card' : isCod ? 'cod' : 'bank_transfer',
          status: completeOrder.status || (isCard || isCod ? 'Payment Verified — Processing Dispatch' : 'Pending Slip Verification'),
          subtotal_lkr: completeOrder.subtotalLKR || completeOrder.totalLKR,
          discount_lkr: completeOrder.savingsLKR || 0,
          grand_total_lkr: completeOrder.grandTotalLKR || completeOrder.totalLKR,
          has_slip_attached: completeOrder.hasSlipAttached,
          payment_slip_url: completeOrder.paymentSlipUrl,
          payment_slip_public_id: completeOrder.paymentSlipPublicId,
          payment_slip_name: completeOrder.paymentSlipName,
          slip_uploaded_at: completeOrder.hasSlipAttached ? new Date().toISOString() : null
        })
        .select()
        .single();

      if (!orderErr && insertedOrder) persisted = true;

      if (orderErr) {
        console.warn('Supabase order insert error, using local state:', orderErr.message);
      } else if (insertedOrder && completeOrder.items?.length > 0) {
        // Fetch products to map valid UUIDs for order_items foreign key
        const { data: dbProducts } = await supabase.from('products').select('id, title');

        // Insert order line items
        const lineItems = completeOrder.items.map((item) => {
          let matchedProdId = item.productId || item.id;
          if (!matchedProdId || matchedProdId.length !== 36 || !matchedProdId.includes('-')) {
            const found = dbProducts?.find(p => p.title?.toLowerCase().trim() === (item.title || item.name || '').toLowerCase().trim());
            matchedProdId = found?.id || dbProducts?.[0]?.id || null;
          }

          return {
            order_id: insertedOrder.id,
            product_id: matchedProdId,
            product_title: item.name || item.title || 'Haute Atelier Garment',
            color: item.color || 'Onyx Black',
            size: cleanSizeCode(item.selectedSize || item.size || 'M'),
            unit_price_lkr: parseFloat(item.priceLKR || 18500),
            original_price_lkr: parseFloat(item.originalPriceLKR || item.priceLKR || 18500),
            quantity: parseInt(item.quantity || item.qty || 1, 10),
            product_image_url: item.image || '/images/hero_tshirt.webp'
          };
        });

        await supabase.from('order_items').insert(lineItems);

        // Decrement live stock in product_stock
        for (const item of completeOrder.items) {
          const size = (item.selectedSize || item.size || '').trim();
          const orderedQty = parseInt(item.quantity || item.qty || 1, 10);
          const itemTitle = (item.title || item.name || '').trim().toLowerCase();

          try {
            let matchedProduct = dbProducts?.find(p => p.id === (item.productId || item.id));
            if (!matchedProduct && itemTitle) {
              matchedProduct = dbProducts?.find(p => p.title?.toLowerCase().trim() === itemTitle) || dbProducts?.[0];
            }

            if (matchedProduct) {
              const { data: variants } = await supabase
                .from('product_variants')
                .select('id, color_name')
                .eq('product_id', matchedProduct.id);

              if (variants?.length > 0) {
                const matchedVariant = (item.color 
                  ? variants.find(v => v.color_name?.toLowerCase().trim() === item.color.toLowerCase().trim())
                  : null) || variants[0];

                const variantId = matchedVariant.id;
                const { data: stockRows } = await supabase
                  .from('product_stock')
                  .select('id, size_code, stock_quantity')
                  .eq('variant_id', variantId);

                if (stockRows?.length > 0) {
                  const stockRow = stockRows.find(s => 
                    s.size_code.toLowerCase().trim() === size.toLowerCase().trim() ||
                    s.size_code.split(' ')[0].toLowerCase() === size.split(' ')[0].toLowerCase()
                  ) || stockRows[0];

                  if (stockRow) {
                    const currentStock = Number(stockRow.stock_quantity) || 0;
                    const newStock = Math.max(0, currentStock - orderedQty);
                    await supabase
                      .from('product_stock')
                      .update({ stock_quantity: newStock })
                      .eq('id', stockRow.id);
                  }
                }
              }
            }
          } catch (stkErr) {
            console.warn('Fallback stock decrement error:', stkErr);
          }
        }
      }
    } catch (dbErr) {
      console.error('Supabase transaction failed:', dbErr);
    }
  }

  if (!persisted && throwOnFailure) {
    throw new Error('The order could not be saved. Check the connection and try again.');
  }

  return completeOrder;
}


function resolvePaymentMethod(o) {
  const specific = o.delivery_address?.specificPaymentMethod || o.deliveryAddress?.specificPaymentMethod;
  if (specific) return specific;

  const raw = (o.paymentMethod || o.payment_method || o.delivery_address?.paymentType || o.deliveryAddress?.paymentType || '').toLowerCase();
  if (raw.includes('card') || raw.includes('payhere') || raw.includes('online')) {
    return 'PayHere Secure Online Card Payment';
  }
  if (raw.includes('qr') || raw.includes('lanka_qr') || raw.includes('lankaqr')) {
    return 'LankaQR Instant Transfer';
  }
  if (raw.includes('cod') || raw.includes('cash')) {
    return 'Cash on Delivery (COD)';
  }
  if (raw.includes('bank') || raw.includes('transfer')) {
    return 'Direct Bank Transfer';
  }
  if (o.payment_method === 'card') return 'PayHere Secure Online Card Payment';
  if (o.payment_method === 'cod') return 'Cash on Delivery (COD)';
  return 'Direct Bank Transfer';
}

// SKU for an order line: saved on the item, else on the matched stored item, else from the product catalog
function resolveItemSku(item, matched) {
  if (item?.sku) return item.sku;
  if (matched?.sku) return matched.sku;
  try {
    const raw = localStorage.getItem('elvany_catalog_cache');
    const catalog = raw ? JSON.parse(raw) : [];
    const productId = String(item?.product_id || item?.productId || '');
    const product = Array.isArray(catalog) ? catalog.find(p => String(p.id) === productId) : null;
    return product?.sku || null;
  } catch {
    return null;
  }
}

export async function getOrders() {
  const apiUrl = getApiUrl();

  // 1. Try Backend API
  try {
    const res = await fetch(`${apiUrl}/orders`);
    if (res.ok) {
      const json = await res.json();
      if (json.success && Array.isArray(json.data) && json.data.length > 0) {
        return json.data.map(o => {
          const storedItems = o.delivery_address?.orderedItems || o.items || [];
          return {
            orderId: o.order_code || o.orderId,
            customerName: o.customer_name || o.customerName,
            customerEmail: o.customer_email || o.customerEmail,
            customerPhone: o.customer_phone || o.customerPhone,
            customerSecondaryPhone: o.customer_secondary_phone || o.customerSecondaryPhone || o.delivery_address?.secondaryPhone || o.deliveryAddress?.secondaryPhone || null,
            customerLocation: o.delivery_address?.location || o.customerLocation || 'Sri Lanka',
            deliveryAddress: o.delivery_address || o.deliveryAddress,
            // Accurate live tracking number: check direct field, column, delivery_address JSONB, or courier notes
            trackingNumber: o.trackingNumber || o.tracking_number || o.delivery_address?.trackingNumber || o.deliveryAddress?.trackingNumber || (o.courier_notes?.match(/(?:Citypak|Tracking|Citypak Tracking)[\s:]*([A-Za-z0-9\-]+)/i)?.[1]) || (typeof o.courier_notes === 'string' && !o.courier_notes.includes(' ') ? o.courier_notes : null) || null,
            tracking_number: o.trackingNumber || o.tracking_number || o.delivery_address?.trackingNumber || o.deliveryAddress?.trackingNumber || (o.courier_notes?.match(/(?:Citypak|Tracking|Citypak Tracking)[\s:]*([A-Za-z0-9\-]+)/i)?.[1]) || (typeof o.courier_notes === 'string' && !o.courier_notes.includes(' ') ? o.courier_notes : null) || null,
            orderDate: new Date(o.created_at || o.createdAt || Date.now()).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }),
            createdAt: o.created_at || o.createdAt,
            created_at: o.created_at || o.createdAt,
            orderTime: o.orderTime || o.delivery_address?.orderTime || (o.created_at || o.createdAt ? new Date(o.created_at || o.createdAt).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true }) : ''),
            status: o.status || 'Pending Slip Verification',
            paymentMethod: resolvePaymentMethod(o),
            hasSlipAttached: Boolean(o.has_slip_attached || o.paymentSlipUrl || o.payment_slip_url),
            paymentSlipUrl: o.payment_slip_url || o.paymentSlipUrl,
            paymentSlipName: o.payment_slip_name || o.paymentSlipName,
            subtotalLKR: parseFloat(o.subtotal_lkr || o.subtotalLKR || o.subtotal || 0),
            deliveryFeeLKR: parseFloat(o.delivery_fee_lkr || o.deliveryFeeLKR || o.shippingFeeLKR || o.delivery_address?.deliveryFeeLKR || o.deliveryAddress?.deliveryFeeLKR || 0),
            savingsLKR: parseFloat(o.discount_lkr || o.savingsLKR || 0),
            grandTotalLKR: parseFloat(o.grand_total_lkr || o.grandTotalLKR || o.totalLKR || 0),
            totalLKR: parseFloat(o.grand_total_lkr || o.grandTotalLKR || o.totalLKR || 0),
            items: (o.order_items && o.order_items.length > 0 ? o.order_items : (o.items || [])).map(i => {
              const matched = storedItems.find(si => (si.id === i.product_id || (si.name || si.title) === (i.product_title || i.title || i.name)));
              return {
                productId: i.product_id || i.productId,
                sku: resolveItemSku(i, matched),
                title: i.product_title || i.title || i.name,
                name: i.product_title || i.name || i.title,
                size: cleanSizeCode(i.size || i.selectedSize || 'M'),
                selectedSize: cleanSizeCode(i.size || i.selectedSize || 'M'),
                color: i.color || 'Onyx Black',
                priceLKR: parseFloat(i.unit_price_lkr || i.priceLKR || 18500),
                originalPriceLKR: parseFloat(i.original_price_lkr || i.originalPriceLKR || 18500),
                quantity: i.quantity || i.qty || 1,
                image: i.product_image_url || i.image || matched?.image || '/images/hero_tshirt.webp',
                isBespokeCustom: i.isBespokeCustom || matched?.isBespokeCustom || Boolean(i.designCode || matched?.designCode) || (i.product_title || i.title || '').toLowerCase().includes('custom') || (i.product_title || i.title || '').toLowerCase().includes('bespoke'),
                designCode: i.designCode || matched?.designCode || ((i.product_title || i.title || '').match(/BL-[A-Z0-9]{4,6}/)?.[0]) || null,
                fabric: i.fabric || matched?.fabric || matched?.fabricName || null,
                cut: i.cut || matched?.cut || matched?.cutName || null,
                customPlacements: i.customPlacements || matched?.customPlacements || [],
                customNotes: i.customNotes || matched?.customNotes || matched?.notes || null,
                artworks: i.artworks || matched?.artworks || {}
              };
            })
          };
        });
      }
    }
  } catch (apiErr) {
    console.warn('API getOrders notice, falling back to direct Supabase:', apiErr);
  }

  // 2. Direct Supabase Client Query
  if (isSupabaseConfigured && supabase) {
    try {
      const { data, error } = await supabase
        .from('orders')
        .select('*, order_items(*)')
        .order('created_at', { ascending: false });

      if (error) {
        console.warn('Supabase orders fetch error:', error.message);
        return [];
      }

      if (Array.isArray(data)) {
        return data.map((o) => {
          const storedItems = o.delivery_address?.orderedItems || [];
          return {
            orderId: o.order_code,
            customerName: o.customer_name,
            customerEmail: o.customer_email,
            customerPhone: o.customer_phone,
            customerSecondaryPhone: o.customer_secondary_phone || o.delivery_address?.secondaryPhone || null,
            customerLocation: o.delivery_address?.location || 'Sri Lanka',
            deliveryAddress: o.delivery_address,
            orderDate: new Date(o.created_at).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }),
            createdAt: o.created_at,
            created_at: o.created_at,
            orderTime: o.delivery_address?.orderTime || (o.created_at ? new Date(o.created_at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true }) : ''),
            status: o.status,
            trackingNumber: o.tracking_number || o.delivery_address?.trackingNumber || (o.courier_notes?.match(/(?:Citypak|Tracking|Citypak Tracking)[\s:]*([A-Za-z0-9\-]+)/i)?.[1]) || o.courier_notes || null,
            tracking_number: o.tracking_number || o.delivery_address?.trackingNumber || (o.courier_notes?.match(/(?:Citypak|Tracking|Citypak Tracking)[\s:]*([A-Za-z0-9\-]+)/i)?.[1]) || o.courier_notes || null,
            paymentMethod: resolvePaymentMethod(o),
            hasSlipAttached: o.has_slip_attached,
            paymentSlipUrl: o.payment_slip_url,
            paymentSlipName: o.payment_slip_name,
            subtotalLKR: parseFloat(o.subtotal_lkr || 0),
            deliveryFeeLKR: parseFloat(o.delivery_address?.deliveryFeeLKR || 0),
            savingsLKR: parseFloat(o.savings_lkr ?? o.delivery_address?.savingsLKR ?? o.discount_lkr ?? 0),
            voucherCode: o.voucher_code || o.delivery_address?.voucherCode || o.delivery_address?.voucher_code || o.delivery_address?.appliedVoucher?.code || null,
            voucherDiscountLKR: parseFloat(o.voucher_discount_lkr ?? o.delivery_address?.voucherDiscountLKR ?? o.delivery_address?.voucher_discount_lkr ?? 0),
            appliedVoucher: o.delivery_address?.appliedVoucher || null,
            grandTotalLKR: parseFloat(o.grand_total_lkr || 0),
            totalLKR: parseFloat(o.grand_total_lkr || 0),
            items: (o.order_items || []).map((i) => {
              const matched = storedItems.find(si => (si.id === i.product_id || (si.name || si.title) === i.product_title));
              return {
                productId: i.product_id,
                sku: resolveItemSku(i, matched),
                title: i.product_title,
                name: i.product_title,
                size: i.size,
                selectedSize: i.size,
                color: i.color,
                priceLKR: parseFloat(i.unit_price_lkr),
                originalPriceLKR: parseFloat(i.original_price_lkr),
                quantity: i.quantity,
                image: i.product_image_url || matched?.image || '/images/hero_tshirt.webp',
                isBespokeCustom: matched?.isBespokeCustom || Boolean(matched?.designCode) || (i.product_title || '').toLowerCase().includes('custom') || (i.product_title || '').toLowerCase().includes('bespoke'),
                designCode: matched?.designCode || (i.product_title?.match(/BL-[A-Z0-9]{4,6}/)?.[0]) || null,
                fabric: matched?.fabric || matched?.fabricName || null,
                cut: matched?.cut || matched?.cutName || null,
                customPlacements: matched?.customPlacements || [],
                customNotes: matched?.customNotes || matched?.notes || null,
                artworks: matched?.artworks || {}
              };
            })
          };
        });
      }
    } catch (err) {
      console.error('Supabase fetch failed:', err);
    }
  }

  return [];
}

/**
 * Retrieve a single order by its ID or order_code
 */
export async function getOrderById(orderCodeOrId) {
  if (!orderCodeOrId) return null;
  const clean = orderCodeOrId.trim().toUpperCase();
  const apiUrl = getApiUrl();

  // 1. Try Backend API for specific order
  try {
    const res = await fetch(`${apiUrl}/orders/${clean}`);
    if (res.ok) {
      const json = await res.json();
      if (json.success && json.data) {
        return json.data;
      }
    }
  } catch {}

  // 2. Search all orders
  try {
    const all = await getOrders();
    if (Array.isArray(all)) {
      const found = all.find(o => 
        (o.orderId && o.orderId.toUpperCase() === clean) ||
        (o.order_code && o.order_code.toUpperCase() === clean) ||
        (o.id && o.id.toUpperCase() === clean)
      );
      if (found) return found;
    }
  } catch {}

  return null;
}

export async function updateOrderStatus(orderCode, newStatus, trackingNumber = null) {
  const apiUrl = getApiUrl();

  // 1. Try Backend API
  try {
    const res = await fetch(`${apiUrl}/orders/${orderCode}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: newStatus, trackingNumber })
    });
    if (res.ok) {
      const json = await res.json();
      if (json.success) return { orderCode, newStatus, trackingNumber, ...json.data };
    }
  } catch (e) {
    console.warn('API updateOrderStatus notice:', e);
  }

  // 2. Direct Supabase Update
  if (isSupabaseConfigured && supabase) {
    try {
        const updateData = { 
          status: newStatus,
          updated_at: new Date().toISOString(),
          slip_approved_at: newStatus === 'Payment Verified — Processing Dispatch' ? new Date().toISOString() : null
        };

        // Only apply tracking updates if a tracking number argument was provided (including empty string for clearing)
        if (trackingNumber !== undefined) {
          const clean = trackingNumber ? String(trackingNumber).trim() : null;
          // Store in courier_notes for backward compatibility (null clears the note)
          updateData.courier_notes = clean ? `Citypak: ${clean}` : null;
          // Fetch current delivery_address to preserve other fields
          const { data: current } = await supabase
            .from('orders')
            .select('delivery_address')
            .eq('order_code', orderCode)
            .maybeSingle();

          if (current?.delivery_address && typeof current.delivery_address === 'object') {
            updateData.delivery_address = {
              ...current.delivery_address,
              trackingNumber: clean
            };
          }

          // Attempt to write to the dedicated tracking_number column first
          const attempt = await supabase
            .from('orders')
            .update({ ...updateData, tracking_number: clean })
            .eq('order_code', orderCode);

          if (attempt.error && attempt.error.code === 'PGRST204') {
            // Column does not exist yet – fall back to updating JSONB field only
            await supabase
              .from('orders')
              .update(updateData)
              .eq('order_code', orderCode);
          }
        } else {
          // No tracking number argument supplied – just update status fields
          await supabase
            .from('orders')
            .update(updateData)
            .eq('order_code', orderCode);
        }
    } catch (err) {
      console.error('Failed to update status in Supabase:', err);
    }
  }

  try {
    window.dispatchEvent(new CustomEvent('elvany_order_updated', { 
      detail: { orderCode, newStatus, trackingNumber } 
    }));
  } catch {}

  return { orderCode, newStatus, trackingNumber, tracking_number: trackingNumber };
}


/**
 * =========================================================================
 * PRODUCTS & CATALOG ADMIN MANAGEMENT
 * =========================================================================
 */
const isUuid = (val) => typeof val === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val);

export async function saveProduct(productData) {
  const isNew = !productData.id || !isUuid(productData.id);
  const apiUrl = getApiUrl();

  // 1. Try Backend API (Full Service-Role Supabase Access)
  try {
    const url = isNew ? `${apiUrl}/products` : `${apiUrl}/products/${productData.id}`;
    const method = isNew ? 'POST' : 'PUT';

    const res = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(productData)
    });

    if (res.ok) {
      const json = await res.json();
      if (json.data) {
        const p = json.data;
        const defaultVariant = p.product_variants?.find(v => v.is_default) || p.product_variants?.[0];
        const finalImages = Array.isArray(productData.images)
          ? productData.images
          : (defaultVariant?.gallery_images?.length > 0 ? defaultVariant.gallery_images : [productData.image]);

        const isSoldOutFlag = productData.status === 'Sold Out' || 
          productData.status === 'Archived' || 
          productData.status === 'Out of Stock' || 
          productData.isOutOfStock === true || 
          productData.inStock === false ||
          productData.totalStock === 0;

        const normalizedInv = {};
        Object.entries(productData.inventory || {}).forEach(([k, v]) => {
          normalizedInv[k] = isSoldOutFlag ? 0 : Math.max(0, Number(v) || 0);
        });
        const calculatedTotalStock = isSoldOutFlag ? 0 : Object.values(normalizedInv).reduce((a, b) => a + Number(b), 0);

        return {
          ...productData,
          id: p.id,
          sku: p.sku || productData.sku,
          slug: p.slug,
          status: isSoldOutFlag ? (productData.status === 'Archived' ? 'Archived' : 'Sold Out') : (productData.status || 'Active'),
          isOutOfStock: isSoldOutFlag,
          inStock: !isSoldOutFlag,
          image: finalImages[0] || '',
          images: finalImages,
          color: defaultVariant?.color_name || productData.color || 'Onyx Black',
          colorHex: defaultVariant?.color_hex || productData.colorHex || '#121316',
          colors: (p.product_variants && p.product_variants.length > 0)
            ? p.product_variants.map(v => ({ name: v.color_name, hex: v.color_hex, isDefault: v.is_default }))
            : (productData.colors || [{ name: productData.color || 'Onyx Black', hex: productData.colorHex || '#121316', isDefault: true }]),
          colorsAvailable: (p.product_variants && p.product_variants.length > 0)
            ? p.product_variants.map(v => v.color_hex)
            : (productData.colorsAvailable || [productData.colorHex || '#121316']),
          totalStock: calculatedTotalStock,
          inventory: normalizedInv
        };
      }
    }
  } catch (apiErr) {
    console.warn('API product save notice:', apiErr);
  }

  // 2. Fallback to Supabase direct client if available
  if (isSupabaseConfigured && supabase) {
    try {
      const slug = (productData.title || 'garment').toLowerCase().replace(/[^a-z0-9]+/g, '-');
      let productId = productData.id;

      const orderedImages = Array.isArray(productData.images) && productData.images.length > 0
        ? productData.images
        : [productData.image || '/images/hero_tshirt.webp'];

      const configuredColors = Array.isArray(productData.colors) && productData.colors.length > 0
        ? productData.colors
        : [{ name: productData.color || 'Onyx Black', hex: productData.colorHex || '#121316', isDefault: true }];

      const defaultCol = configuredColors.find(c => c.isDefault) || configuredColors[0];

      if (isNew) {
        const { data: inserted } = await supabase
          .from('products')
          .insert({
            sku: productData.sku || `ELV-${Date.now().toString().slice(-4)}`,
            slug: slug + '-' + Date.now().toString().slice(-4),
            title: productData.title,
            subtitle: productData.subtitle || productData.silhouette || 'Signature Atelier Edition',
            category: productData.category || 'classic-crewneck',
            silhouette: productData.silhouette || productData.fit || 'Tailored Regular Fit',
            base_price_lkr: parseFloat(productData.price || productData.priceLKR || 18500),
            original_price_lkr: parseFloat(productData.originalPriceLKR || productData.price || 18500),
            is_active: productData.status !== 'Draft',
            is_offer_applied: !!productData.isOfferApplied,
            fabric_composition: productData.composition || productData.fabric || 'Durable Comfort Knit Blend',
            fabric_weight: productData.gsm ? `${productData.gsm} GSM` : (productData.weight || '240 GSM'),
            description: productData.description || 'Crafted with precision comfort yarns and finished with clean minimalist tailoring.',
            care_instructions: Array.isArray(productData.care) && productData.care.length > 0 
              ? productData.care 
              : (Array.isArray(productData.care_instructions) && productData.care_instructions.length > 0 
                ? productData.care_instructions 
                : [
                  'Machine wash cold (30°C) with like dark colors. Do not bleach.',
                  'Flat dry in shade to preserve fabric elasticity and color depth.'
                ]),
            craftsmanship_details: [
              productData.collarSpec || 'Double-needle non-sag 1x1 ribbing',
              productData.fit || productData.silhouette || 'Tailored Regular Fit',
              productData.origin || 'Sri Lanka',
              productData.status || (productData.is_active === false ? 'Draft' : 'Active')
            ]
          })
          .select()
          .single();

        if (inserted) {
          productId = inserted.id;
          const isSoldOut = productData.status === 'Sold Out' || productData.status === 'Archived';

          for (let i = 0; i < configuredColors.length; i++) {
            const col = configuredColors[i];
            const isDef = Boolean(col.isDefault) || i === 0;
            const { data: variant } = await supabase
              .from('product_variants')
              .insert({
                product_id: productId,
                color_name: col.name,
                color_hex: col.hex,
                is_default: isDef,
                gallery_images: orderedImages
              })
              .select()
              .single();

            if (variant && productData.inventory && isDef) {
              const stockRows = Object.entries(productData.inventory).map(([sizeCode, qty]) => ({
                variant_id: variant.id,
                size_code: cleanSizeCode(sizeCode),
                stock_quantity: isSoldOut ? 0 : (parseInt(qty, 10) || 0)
              }));
              await supabase.from('product_stock').insert(stockRows);
            }
          }

          const resolvedStatus = isSoldOut ? (productData.status === 'Archived' ? 'Archived' : 'Sold Out') : (productData.status || 'Active');
          return { 
            ...productData, 
            id: productId,
            status: resolvedStatus,
            isOutOfStock: isSoldOut,
            inStock: !isSoldOut,
            totalStock: isSoldOut ? 0 : (productData.totalStock || 0),
            image: orderedImages[0],
            images: orderedImages,
            color: defaultCol.name,
            colorHex: defaultCol.hex,
            colors: configuredColors,
            colorsAvailable: configuredColors.map(c => c.hex)
          };
        }
      } else {
        await supabase
          .from('products')
          .update({
            title: productData.title,
            subtitle: productData.subtitle || productData.silhouette,
            category: productData.category,
            silhouette: productData.silhouette || productData.fit,
            base_price_lkr: parseFloat(productData.price || productData.priceLKR || 18500),
            is_active: productData.status !== 'Draft',
            fabric_composition: productData.composition || productData.fabric,
            fabric_weight: productData.gsm ? `${productData.gsm} GSM` : productData.weight,
            description: productData.description,
            care_instructions: Array.isArray(productData.care) && productData.care.length > 0 
              ? productData.care 
              : (Array.isArray(productData.care_instructions) && productData.care_instructions.length > 0 
                ? productData.care_instructions 
                : [
                  'Machine wash cold (30°C) with like dark colors. Do not bleach.',
                  'Flat dry in shade to preserve fabric elasticity and color depth.'
                ]),
            craftsmanship_details: [
              productData.collarSpec || 'Double-needle non-sag 1x1 ribbing',
              productData.fit || productData.silhouette || 'Tailored Regular Fit',
              productData.origin || 'Sri Lanka',
              productData.status || (productData.is_active === false ? 'Draft' : 'Active')
            ]
          })
          .eq('id', productData.id);
        // Update gallery_images across all variants for this product
        await supabase
          .from('product_variants')
          .update({ gallery_images: orderedImages })
          .eq('product_id', productData.id);

        let { data: existingVariant } = await supabase
          .from('product_variants')
          .select('id')
          .eq('product_id', productData.id)
          .limit(1)
          .maybeSingle();

        if (existingVariant) {
          await supabase
            .from('product_variants')
            .update({ 
              color_name: defaultCol.name,
              color_hex: defaultCol.hex
            })
            .eq('id', existingVariant.id);

          // Update stock rows for this variant
          if (productData.inventory && typeof productData.inventory === 'object') {
            const isSoldOutExplicit = productData.status === 'Sold Out' || productData.status === 'Archived';
            try {
              // Delete existing rows for this variant to clean up any legacy bracketed size codes
              await supabase
                .from('product_stock')
                .delete()
                .eq('variant_id', existingVariant.id);
            } catch {}

            const stockRowsToInsert = Object.entries(productData.inventory).map(([sizeCode, qty]) => ({
              variant_id: existingVariant.id,
              size_code: cleanSizeCode(sizeCode),
              stock_quantity: isSoldOutExplicit ? 0 : Math.max(0, parseInt(qty, 10) || 0)
            }));

            if (stockRowsToInsert.length > 0) {
              await supabase
                .from('product_stock')
                .insert(stockRowsToInsert);
            }
          }
        }

        const isSoldOut = productData.status === 'Sold Out' || 
          productData.status === 'Archived' || 
          productData.status === 'Out of Stock' || 
          productData.isOutOfStock === true || 
          productData.inStock === false ||
          productData.totalStock === 0;

        const resolvedStatus = isSoldOut ? (productData.status === 'Archived' ? 'Archived' : 'Sold Out') : (productData.status || 'Active');
        const normalizedInv = {};
        Object.entries(productData.inventory || {}).forEach(([k, v]) => {
          normalizedInv[k] = isSoldOut ? 0 : Math.max(0, Number(v) || 0);
        });

        return {
          ...productData,
          status: resolvedStatus,
          isOutOfStock: isSoldOut,
          inStock: !isSoldOut,
          totalStock: isSoldOut ? 0 : Object.values(normalizedInv).reduce((a, b) => a + Number(b), 0),
          inventory: normalizedInv,
          image: orderedImages[0],
          images: orderedImages,
          color: defaultCol.name,
          colorHex: defaultCol.hex,
          colors: configuredColors,
          colorsAvailable: configuredColors.map(c => c.hex)
        };
      }
    } catch (err) {
      console.warn('Supabase direct save notice:', err);
    }
  }

  const isSoldOut = productData.status === 'Sold Out' || 
    productData.status === 'Archived' || 
    productData.status === 'Out of Stock' || 
    productData.isOutOfStock === true || 
    productData.inStock === false ||
    productData.totalStock === 0;

  const resolvedStatus = isSoldOut ? (productData.status === 'Archived' ? 'Archived' : 'Sold Out') : (productData.status || 'Active');
  const normalizedInv = {};
  Object.entries(productData.inventory || {}).forEach(([k, v]) => {
    normalizedInv[k] = isSoldOut ? 0 : Math.max(0, Number(v) || 0);
  });

  return {
    ...productData,
    id: productData.id || `local_${Date.now()}`,
    status: resolvedStatus,
    isOutOfStock: isSoldOut,
    inStock: !isSoldOut,
    totalStock: isSoldOut ? 0 : Object.values(normalizedInv).reduce((a, b) => a + Number(b), 0),
    inventory: normalizedInv
  };
}

export async function toggleProductStatus(productId, nextActiveState) {
  const apiUrl = getApiUrl();

  // 1. Try Backend API
  try {
    const res = await fetch(`${apiUrl}/products/${productId}/toggle`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ isActive: nextActiveState })
    });
    if (res.ok) {
      return { productId, isActive: nextActiveState };
    }
  } catch (apiErr) {
    console.warn('API product toggle notice:', apiErr);
  }

  // 2. Direct Supabase fallback
  if (isSupabaseConfigured && supabase) {
    try {
      await supabase
        .from('products')
        .update({ is_active: Boolean(nextActiveState), updated_at: new Date().toISOString() })
        .eq('id', productId);
    } catch (err) {
      console.warn('Supabase toggle product status error:', err);
    }
  }

  return { productId, isActive: nextActiveState };
}

export async function deleteProduct(productId) {

  const apiUrl = getApiUrl();

  // 1. Try Backend API
  try {
    const res = await fetch(`${apiUrl}/products/${productId}`, { method: 'DELETE' });
    if (res.ok) {
      return productId;
    }
  } catch (apiErr) {
    console.warn('API product delete notice:', apiErr);
  }

  // 2. Direct Supabase fallback
  if (isSupabaseConfigured && supabase) {
    try {
      await supabase.from('products').delete().eq('id', productId);
    } catch (err) {
      console.warn('Supabase product delete error:', err);
    }
  }
  return productId;
}


export async function updateProductStock(productId, inventoryMap) {
  if (isSupabaseConfigured && supabase) {
    try {
      // Find default variant for this product
      const { data: variant } = await supabase
        .from('product_variants')
        .select('id')
        .eq('product_id', productId)
        .eq('is_default', true)
        .single();

      if (variant && inventoryMap) {
        for (const [sizeCode, qty] of Object.entries(inventoryMap)) {
          await supabase
            .from('product_stock')
            .upsert({
              variant_id: variant.id,
              size_code: sizeCode,
              stock_quantity: parseInt(qty, 10) || 0
            }, { onConflict: 'variant_id,size_code' });
        }
      }
    } catch (err) {
      console.warn('Supabase stock update error:', err);
    }
  }
  return { productId, inventoryMap };
}

/**
 * =========================================================================
 * PROMOTIONS & PRIVILEGE OFFERS SERVICES
 * =========================================================================
 */

const OFFER_ALLOCATION_STORAGE_KEY = 'elvany_offers_allocation_data';

export function parseBadgeAllocation(rawBadge) {
  if (!rawBadge || typeof rawBadge !== 'string') {
    return { cleanBadge: 'SPECIAL PRIVILEGE', soldUnits: null, remainingUnits: null, totalAllocation: null };
  }
  const match = rawBadge.match(/\s*\[ALLOC:(\d+)\/(\d+)\/(\d+)\]\s*$/i);
  if (match) {
    const sold = parseInt(match[1], 10);
    const remain = parseInt(match[2], 10);
    const total = parseInt(match[3], 10);
    const cleanBadge = rawBadge.replace(/\s*\[ALLOC:\d+\/\d+\/\d+\]\s*$/i, '').trim() || 'SPECIAL PRIVILEGE';
    return {
      cleanBadge,
      soldUnits: isNaN(sold) ? null : sold,
      remainingUnits: isNaN(remain) ? null : remain,
      totalAllocation: isNaN(total) ? null : total
    };
  }
  return { cleanBadge: rawBadge.trim(), soldUnits: null, remainingUnits: null, totalAllocation: null };
}

export function formatBadgeWithAllocation(cleanBadge, soldUnits, remainingUnits, totalAllocation) {
  const base = (cleanBadge || 'SPECIAL PRIVILEGE').replace(/\s*\[ALLOC:\d+\/\d+\/\d+\]\s*$/i, '').trim();
  const sold = Math.max(0, parseInt(soldUnits, 10) || 0);
  const remain = Math.max(0, parseInt(remainingUnits, 10) || 0);
  const total = Math.max(sold + remain, parseInt(totalAllocation, 10) || (sold + remain) || 25);
  const tag = ` [ALLOC:${sold}/${remain}/${total}]`;
  if ((base.length + tag.length) > 80) {
    const truncatedBase = base.slice(0, 80 - tag.length);
    return `${truncatedBase}${tag}`;
  }
  return `${base}${tag}`;
}

export function getStoredOfferAllocations() {
  try {
    const raw = localStorage.getItem(OFFER_ALLOCATION_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') return parsed;
    }
  } catch {}
  return {};
}

export function saveStoredOfferAllocation(idOrCode, allocationData) {
  if (!idOrCode) return;
  try {
    const all = getStoredOfferAllocations();
    const key = String(idOrCode);
    all[key] = {
      ...(all[key] || {}),
      ...allocationData,
      updatedAt: Date.now()
    };
    localStorage.setItem(OFFER_ALLOCATION_STORAGE_KEY, JSON.stringify(all));
  } catch {}
}

/**
 * Centrally validates if an offer is currently live, active, non-expired, and has stock
 */
export function isOfferActive(offer) {
  if (!offer) return false;
  if (offer.isActive === false || offer.is_active === false) return false;

  // Check expiration date/time
  const expiry = offer.endsAt || offer.expires_at || offer.expiresAt;
  if (expiry) {
    const expTime = new Date(expiry).getTime();
    if (!isNaN(expTime) && Date.now() >= expTime) {
      return false; // Offer has expired
    }
  }

  // Check remaining units stock
  if (offer.remainingUnits !== undefined && offer.remainingUnits !== null) {
    if (Number(offer.remainingUnits) <= 0) {
      return false; // All allocated units claimed/sold out
    }
  }

  return true;
}

function mapPromotionToOffer(p, productsMap = {}) {
  const productId = Array.isArray(p.applied_product_ids) && p.applied_product_ids.length > 0
    ? p.applied_product_ids[0]
    : null;

  const linkedProduct = productId ? productsMap[productId] : null;
  const fallbackProduct = Object.values(productsMap)[0] || null;
  const targetProduct = linkedProduct || fallbackProduct;

  const originalPrice = targetProduct 
    ? (targetProduct.originalPriceLKR || targetProduct.priceLKR || targetProduct.original_price_lkr || targetProduct.base_price_lkr || 18500)
    : 18500;

  const discountVal = parseFloat(p.discount_value || 3000);
  const offerPrice = p.discount_type === 'percentage'
    ? Math.round(originalPrice * (1 - discountVal / 100))
    : Math.max(0, originalPrice - discountVal);

  const defaultVariant = targetProduct?.product_variants?.find(v => v.is_default) || targetProduct?.product_variants?.[0];
  const galleryImage = targetProduct?.image || targetProduct?.images?.[0] || defaultVariant?.gallery_images?.[0] || '/images/hero_tshirt.webp';

  const sizes = (targetProduct?.sizes || defaultVariant?.product_stock?.map(s => s.size_code) || [
    'XS', 'S', 'M', 'L', 'XL', '2XL'
  ]).map(cleanSizeCode);

  const alloc = parseBadgeAllocation(p.badge_label);
  const storedAllocations = getStoredOfferAllocations();
  const storedForThis = storedAllocations[String(p.id)] || (p.code ? storedAllocations[String(p.code)] : null) || {};

  const remainingUnits = typeof p.remaining_units === 'number'
    ? p.remaining_units
    : (alloc.remainingUnits !== null
        ? alloc.remainingUnits
        : (typeof storedForThis.remainingUnits === 'number'
            ? storedForThis.remainingUnits
            : (typeof p.remainingUnits === 'number' ? p.remainingUnits : 12)));

  let soldUnits = typeof p.sold_units === 'number'
    ? p.sold_units
    : (alloc.soldUnits !== null
        ? alloc.soldUnits
        : (typeof storedForThis.soldUnits === 'number'
            ? storedForThis.soldUnits
            : (typeof p.soldUnits === 'number' ? p.soldUnits : null)));

  let totalAllocation = typeof p.total_allocation === 'number'
    ? p.total_allocation
    : (alloc.totalAllocation !== null
        ? alloc.totalAllocation
        : (typeof storedForThis.totalAllocation === 'number'
            ? storedForThis.totalAllocation
            : (typeof p.totalAllocation === 'number' ? p.totalAllocation : 25)));

  if (soldUnits === null) {
    soldUnits = Math.max(0, totalAllocation - remainingUnits);
  }

  totalAllocation = Math.max(totalAllocation, soldUnits + remainingUnits);

  return {
    id: p.id,
    code: p.code,
    title: p.title,
    badge: alloc.cleanBadge || 'SPECIAL PRIVILEGE',
    productName: targetProduct?.title || targetProduct?.name || p.title,
    productId: targetProduct?.id || null,
    productImage: galleryImage,
    subtitle: targetProduct?.subtitle || targetProduct?.description || p.badge_label || 'Exclusive Atelier privilege allocation.',
    category: targetProduct?.category || 'heavyweight-tees',
    originalPriceLKR: parseFloat(originalPrice),
    offerPriceLKR: parseFloat(offerPrice),
    discountTag: p.discount_type === 'percentage' 
      ? `SAVE ${discountVal}%` 
      : `SAVE LKR ${discountVal.toLocaleString()}`,
    discountType: p.discount_type || 'fixed_amount',
    discountValue: discountVal,
    minOrderAmount: parseFloat(p.min_order_amount_lkr || 0),
    remainingUnits,
    totalAllocation,
    soldUnits,
    availableSizes: sizes,
    isActive: p.is_active !== false,
    endsAt: p.expires_at || p.ends_at || p.endsAt || null,
    expiresAt: p.expires_at || p.ends_at || p.endsAt || null,
    createdAt: p.created_at
  };
}


export async function getOffers() {
  // Pull Google Cloud offer allocations if available (24/7 cross-device stock sync)
  try {
    const googleUrl = getGoogleAppsScriptUrl();
    if (googleUrl) {
      const gRes = await fetch(`${googleUrl}?action=get_offer_allocations`, { signal: AbortSignal.timeout(3000) });
      if (gRes.ok) {
        const gJson = await gRes.json();
        if (gJson.allocations && typeof gJson.allocations === 'object') {
          const stored = getStoredOfferAllocations();
          Object.entries(gJson.allocations).forEach(([k, val]) => {
            stored[k] = { ...(stored[k] || {}), ...val };
          });
          localStorage.setItem(OFFER_ALLOCATION_STORAGE_KEY, JSON.stringify(stored));
        }
      }
    }
  } catch (gErr) {}

  // 1. Try Supabase Client
  if (isSupabaseConfigured && supabase) {
    try {
      const { data: promotions, error: promoError } = await supabase
        .from('promotions')
        .select('*')
        .not('code', 'ilike', '%RESTOCK_REGISTRY%')
        .not('title', 'ilike', '%[ATELIER_VOUCHER]%')
        .not('badge_label', 'ilike', 'VOUCH:%')
        .order('created_at', { ascending: false });

      if (!promoError && Array.isArray(promotions) && promotions.length > 0) {
        // Fetch products to hydrate
        const { data: products } = await supabase
          .from('products')
          .select('*, product_variants(*, product_stock(*))');

        const productsMap = {};
        (products || []).forEach(p => {
          const defaultVariant = p.product_variants?.find(v => v.is_default) || p.product_variants?.[0];
          productsMap[p.id] = {
            id: p.id,
            title: p.title,
            name: p.title,
            subtitle: p.subtitle,
            description: p.description,
            category: p.category,
            priceLKR: parseFloat(p.base_price_lkr),
            originalPriceLKR: parseFloat(p.original_price_lkr || p.base_price_lkr),
            image: defaultVariant?.gallery_images?.[0] || '/images/hero_tshirt.webp',
            sizes: defaultVariant?.product_stock?.map(s => cleanSizeCode(s.size_code)) || ['XS', 'S', 'M', 'L', 'XL', '2XL']
          };
        });

        return promotions.map(p => mapPromotionToOffer(p, productsMap));
      }
    } catch (err) {
      console.warn('Supabase promotions fetch error:', err);
    }
  }

  // 2. Try Backend API
  try {
    const apiUrl = getApiUrl();
    const res = await fetch(`${apiUrl}/offers`);
    if (res.ok) {
      const json = await res.json();
      if (json.success && Array.isArray(json.data) && json.data.length > 0) {
        const storedAlloc = getStoredOfferAllocations();
        return json.data.map(o => {
          const alloc = storedAlloc[String(o.id)] || (o.code ? storedAlloc[String(o.code)] : null) || {};
          const remainingUnits = typeof alloc.remainingUnits === 'number' ? alloc.remainingUnits : (o.remainingUnits !== undefined ? o.remainingUnits : 12);
          let soldUnits = typeof alloc.soldUnits === 'number' ? alloc.soldUnits : (o.soldUnits !== undefined ? o.soldUnits : null);
          let totalAllocation = typeof alloc.totalAllocation === 'number' ? alloc.totalAllocation : (o.totalAllocation || 25);
          if (soldUnits === null) {
            soldUnits = Math.max(0, totalAllocation - remainingUnits);
          }
          totalAllocation = Math.max(totalAllocation, soldUnits + remainingUnits);
          return {
            ...o,
            totalAllocation,
            remainingUnits,
            soldUnits
          };
        });
      }
    }
  } catch (apiErr) {
    console.warn('API getOffers fetch notice:', apiErr);
  }

  return [];
}

export async function saveOffer(offerData) {
  const originalPrice = parseFloat(offerData.originalPriceLKR || 18500);
  const offerPrice = parseFloat(offerData.offerPriceLKR || 15500);
  const discountVal = offerData.discountValue !== undefined 
    ? parseFloat(offerData.discountValue) 
    : Math.max(0, originalPrice - offerPrice);

  const appliedProducts = offerData.productId ? [offerData.productId] : [];

  const remainingUnits = Math.max(0, parseInt(offerData.remainingUnits !== undefined ? offerData.remainingUnits : 12, 10));
  let soldUnits = offerData.soldUnits !== undefined ? Math.max(0, parseInt(offerData.soldUnits, 10)) : null;
  let totalAllocation = parseInt(offerData.totalAllocation !== undefined ? offerData.totalAllocation : 0, 10);

  if (soldUnits === null && totalAllocation > 0) {
    soldUnits = Math.max(0, totalAllocation - remainingUnits);
  } else if (soldUnits === null) {
    soldUnits = 13;
  }

  totalAllocation = Math.max(totalAllocation, soldUnits + remainingUnits);

  const offerToValidate = {
    ...offerData,
    remainingUnits,
    totalAllocation,
    soldUnits
  };
  const isCurrentlyActive = isOfferActive(offerToValidate);

  const cleanBadge = (offerData.badge || 'SPECIAL PRIVILEGE').trim();
  const encodedBadge = formatBadgeWithAllocation(cleanBadge, soldUnits, remainingUnits, totalAllocation);

  const promotionCode = (offerData.code || `ELVANY-${Date.now().toString().slice(-4)}`).toUpperCase().trim();

  const promotionPayload = {
    code: promotionCode,
    title: offerData.title || offerData.productName || 'Privilege Allocation',
    badge_label: encodedBadge,
    discount_type: offerData.discountType === 'percentage' ? 'percentage' : 'fixed_amount',
    discount_value: discountVal,
    min_order_amount_lkr: parseFloat(offerData.minOrderAmount || 0),
    applied_product_ids: appliedProducts,
    is_active: offerData.isActive !== false,
    expires_at: offerData.endsAt || offerData.expiresAt || null
  };

  let targetId = isUuid(offerData.id) ? offerData.id : null;

  if (!targetId && isSupabaseConfigured && supabase) {
    try {
      const { data: existingPromo } = await supabase
        .from('promotions')
        .select('id')
        .eq('code', promotionCode)
        .maybeSingle();
      if (existingPromo?.id) {
        targetId = existingPromo.id;
      }
    } catch {}
  }

  const isNew = !targetId;

  // Always save allocation data to local persistent registry
  if (offerData.id) {
    saveStoredOfferAllocation(offerData.id, { totalAllocation, remainingUnits, soldUnits });
  }
  if (offerData.code) {
    saveStoredOfferAllocation(offerData.code, { totalAllocation, remainingUnits, soldUnits });
  }

  // Helper to sync product offer status in local cache
  const syncProductOfferFlagInCache = (prodId, hasActive) => {
    try {
      const raw = localStorage.getItem('elvany_catalog_cache');
      if (raw) {
        const cat = JSON.parse(raw);
        if (Array.isArray(cat)) {
          const updated = cat.map(p => {
            if (String(p.id) === String(prodId) || String(p.slug) === String(prodId)) {
              return { ...p, isOfferApplied: hasActive, is_offer_applied: hasActive };
            }
            return p;
          });
          localStorage.setItem('elvany_catalog_cache', JSON.stringify(updated));
        }
      }
    } catch {}
  };

  let finalSaved = {
    ...offerData,
    totalAllocation,
    remainingUnits,
    soldUnits,
    discountValue: discountVal,
    badge: cleanBadge
  };

  if (isSupabaseConfigured && supabase) {
    try {
      if (isNew) {
        const { data: inserted, error } = await supabase
          .from('promotions')
          .insert(promotionPayload)
          .select()
          .single();

        if (!error && inserted) {
          finalSaved = {
            ...finalSaved,
            ...inserted,
            id: inserted.id,
            badge: cleanBadge,
            soldUnits,
            remainingUnits,
            totalAllocation
          };
          saveStoredOfferAllocation(inserted.id, { totalAllocation, remainingUnits, soldUnits });
          if (inserted.code) saveStoredOfferAllocation(inserted.code, { totalAllocation, remainingUnits, soldUnits });

          if (offerData.productId) {
            await supabase.from('products').update({ is_offer_applied: isCurrentlyActive }).eq('id', offerData.productId);
            syncProductOfferFlagInCache(offerData.productId, isCurrentlyActive);
          }

          try {
            const rawOffers = localStorage.getItem('elvany_offers_cache');
            if (rawOffers) {
              const parsed = JSON.parse(rawOffers);
              if (Array.isArray(parsed)) {
                parsed.unshift(finalSaved);
                localStorage.setItem('elvany_offers_cache', JSON.stringify(parsed));
              }
            }
          } catch {}

          return finalSaved;
        }
      } else {
        const { data: updated, error } = await supabase
          .from('promotions')
          .update(promotionPayload)
          .eq('id', targetId)
          .select()
          .single();

        if (!error && updated) {
          finalSaved = {
            ...finalSaved,
            ...updated,
            id: updated.id,
            badge: cleanBadge,
            soldUnits,
            remainingUnits,
            totalAllocation
          };
          saveStoredOfferAllocation(updated.id, { totalAllocation, remainingUnits, soldUnits });
          if (updated.code) saveStoredOfferAllocation(updated.code, { totalAllocation, remainingUnits, soldUnits });

          if (offerData.productId) {
            await supabase.from('products').update({ is_offer_applied: isCurrentlyActive }).eq('id', offerData.productId);
            syncProductOfferFlagInCache(offerData.productId, isCurrentlyActive);
          }

          try {
            const rawOffers = localStorage.getItem('elvany_offers_cache');
            if (rawOffers) {
              const parsed = JSON.parse(rawOffers);
              if (Array.isArray(parsed)) {
                const idx = parsed.findIndex(o => String(o.id) === String(finalSaved.id) || String(o.code) === String(finalSaved.code));
                if (idx >= 0) {
                  parsed[idx] = { ...parsed[idx], ...finalSaved };
                } else {
                  parsed.unshift(finalSaved);
                }
                localStorage.setItem('elvany_offers_cache', JSON.stringify(parsed));
              }
            }
          } catch {}

          return finalSaved;
        }
      }
    } catch (err) {
      console.warn('Supabase save offer error:', err);
    }
  }

  // Fallback to Backend API
  try {
    const apiUrl = getApiUrl();
    const method = isNew ? 'POST' : 'PUT';
    const url = isNew ? `${apiUrl}/offers` : `${apiUrl}/offers/${offerData.id}`;
    const res = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(finalSaved)
    });
    if (res.ok) {
      const data = await res.json();
      finalSaved = { ...finalSaved, ...(data.data || {}) };
    }
  } catch (apiErr) {
    console.warn('API save offer error:', apiErr);
  }

  if (offerData.productId) {
    syncProductOfferFlagInCache(offerData.productId, isCurrentlyActive);
  }

  try {
    const rawOffers = localStorage.getItem('elvany_offers_cache');
    if (rawOffers) {
      const parsed = JSON.parse(rawOffers);
      if (Array.isArray(parsed)) {
        const idx = parsed.findIndex(o => String(o.id) === String(finalSaved.id));
        if (idx >= 0) {
          parsed[idx] = { ...parsed[idx], ...finalSaved };
        } else {
          parsed.unshift(finalSaved);
        }
        localStorage.setItem('elvany_offers_cache', JSON.stringify(parsed));
      }
    }
  } catch {}

  return finalSaved;
}

/**
 * Automatically deducts stock and increments claimed units for privilege offers
 * whenever a customer acquires pieces from the "SPECIAL ATELIER PRIVILEGE OFFER"
 */
export async function recordOfferPurchases(purchasedItems = []) {
  if (!Array.isArray(purchasedItems) || purchasedItems.length === 0) return [];

  let allOffers = [];
  try {
    allOffers = await getOffers();
  } catch (err) {
    console.warn('Could not fetch offers for purchase deduction:', err);
    return [];
  }

  if (!Array.isArray(allOffers) || allOffers.length === 0) return [];

  const updatedOffers = [];

  for (const item of purchasedItems) {
    const qty = parseInt(item.quantity || item.qty || 1, 10);
    if (qty <= 0) continue;

    const itemId = String(item.productId || item.id || '');
    const itemTitle = (item.title || item.name || '').toLowerCase().trim();
    const itemOfferCode = (item.offerCode || '').toUpperCase().trim();
    const isOfferApplied = Boolean(item.isOfferApplied);

    // Find the offer that matches this item
    const matchingOffer = allOffers.find(o => {
      if (itemOfferCode && o.code && o.code.toUpperCase().trim() === itemOfferCode) return true;
      if (o.productId && String(o.productId) === itemId) return true;
      if (o.id && String(o.id) === itemId) return true;
      if (o.productName && itemTitle && o.productName.toLowerCase().trim() === itemTitle) return true;
      if (isOfferApplied && o.productId && String(o.productId) === itemId) return true;
      return false;
    });

    if (matchingOffer) {
      const currentRemain = typeof matchingOffer.remainingUnits === 'number' && matchingOffer.remainingUnits >= 0
        ? parseInt(matchingOffer.remainingUnits, 10)
        : 12;

      let currentSold = 0;
      if (typeof matchingOffer.soldUnits === 'number' && matchingOffer.soldUnits >= 0) {
        currentSold = parseInt(matchingOffer.soldUnits, 10);
      } else if (typeof matchingOffer.totalAllocation === 'number' && matchingOffer.totalAllocation > currentRemain) {
        currentSold = matchingOffer.totalAllocation - currentRemain;
      } else {
        currentSold = 13;
      }

      const totalAllocation = Math.max(1, (typeof matchingOffer.totalAllocation === 'number' && matchingOffer.totalAllocation >= (currentSold + currentRemain))
        ? matchingOffer.totalAllocation
        : (currentSold + currentRemain));

      // Calculate new allocations after purchase
      const actualDeducted = Math.min(qty, currentRemain);
      const newRemain = Math.max(0, currentRemain - qty);
      const newSold = currentSold + (actualDeducted > 0 ? actualDeducted : qty);
      const newTotal = Math.max(totalAllocation, newSold + newRemain);

      const cleanBadge = (matchingOffer.badge || 'SPECIAL PRIVILEGE').trim();
      const updatedBadge = formatBadgeWithAllocation(cleanBadge, newSold, newRemain, newTotal);

      const updatedOffer = {
        ...matchingOffer,
        remainingUnits: newRemain,
        soldUnits: newSold,
        totalAllocation: newTotal,
        badge: cleanBadge,
        badge_label: updatedBadge
      };

      // 1. Persist to local storage persistent registry
      if (matchingOffer.id) {
        saveStoredOfferAllocation(matchingOffer.id, { totalAllocation: newTotal, remainingUnits: newRemain, soldUnits: newSold });
      }
      if (matchingOffer.code) {
        saveStoredOfferAllocation(matchingOffer.code, { totalAllocation: newTotal, remainingUnits: newRemain, soldUnits: newSold });
      }

      // 2. Persist to Supabase promotions table
      if (isSupabaseConfigured && supabase && matchingOffer.id) {
        try {
          await supabase
            .from('promotions')
            .update({ badge_label: updatedBadge })
            .eq('id', matchingOffer.id);
        } catch (dbErr) {
          console.warn('Supabase offer allocation update notice:', dbErr);
        }
      }

      // 3. Persist to Backend API
      try {
        const apiUrl = getApiUrl();
        await fetch(`${apiUrl}/offers/${matchingOffer.id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            remainingUnits: newRemain,
            soldUnits: newSold,
            totalAllocation: newTotal,
            badge: matchingOffer.badge || 'SPECIAL PRIVILEGE'
          }),
          signal: AbortSignal.timeout(3500)
        });
      } catch (apiErr) {}

      // 4. Persist to Google Cloud Serverless Engine (24/7 cross-device real-time sync)
      try {
        const googleUrl = getGoogleAppsScriptUrl();
        if (googleUrl) {
          const payloadStr = JSON.stringify({
            action: 'update_offer_allocation',
            offerId: matchingOffer.id,
            offerCode: matchingOffer.code,
            remainingUnits: newRemain,
            soldUnits: newSold,
            totalAllocation: newTotal
          });
          try {
            await fetch(googleUrl, {
              method: 'POST',
              headers: { 'Content-Type': 'text/plain;charset=utf-8' },
              body: payloadStr,
              signal: AbortSignal.timeout(4000)
            });
          } catch {
            await fetch(googleUrl, {
              method: 'POST',
              mode: 'no-cors',
              headers: { 'Content-Type': 'text/plain;charset=utf-8' },
              body: payloadStr
            });
          }
        }
      } catch (gErr) {
        console.warn('Google Cloud offer allocation update notice:', gErr);
      }

      updatedOffers.push(updatedOffer);
    }
  }

  // 5. Update the cached offers in localStorage
  if (updatedOffers.length > 0) {
    try {
      const raw = localStorage.getItem('elvany_offers_cache');
      let cached = raw ? JSON.parse(raw) : [];
      if (Array.isArray(cached)) {
        updatedOffers.forEach(uo => {
          cached = cached.map(o => (o.id === uo.id || o.code === uo.code) ? { ...o, ...uo } : o);
        });
        localStorage.setItem('elvany_offers_cache', JSON.stringify(cached));
      }
    } catch {}

    // 6. Broadcast real-time update event so UI re-renders claimed % and sold numbers immediately
    try {
      window.dispatchEvent(new CustomEvent('elvany_offers_updated', {
        detail: updatedOffers
      }));
    } catch {}
  }

  return updatedOffers;
}

export async function toggleOfferStatus(offerId, nextActiveState) {
  let targetProductId = null;
  try {
    const rawOffers = localStorage.getItem('elvany_offers_cache');
    if (rawOffers) {
      const parsed = JSON.parse(rawOffers);
      const found = (parsed || []).find(o => o.id === offerId);
      if (found && found.productId) targetProductId = found.productId;
    }
  } catch {}

  if (isSupabaseConfigured && supabase) {
    try {
      await supabase
        .from('promotions')
        .update({ is_active: nextActiveState })
        .eq('id', offerId);

      if (targetProductId && !nextActiveState) {
        await supabase.from('products').update({ is_offer_applied: false }).eq('id', targetProductId);
      }
    } catch (err) {
      console.warn('Supabase toggle offer status error:', err);
    }
  }

  if (targetProductId && !nextActiveState) {
    try {
      const raw = localStorage.getItem('elvany_catalog_cache');
      if (raw) {
        const cat = JSON.parse(raw);
        if (Array.isArray(cat)) {
          const updated = cat.map(p => String(p.id) === String(targetProductId) ? { ...p, isOfferApplied: false, is_offer_applied: false } : p);
          localStorage.setItem('elvany_catalog_cache', JSON.stringify(updated));
        }
      }
    } catch {}
  }

  // Also sync to backend API
  try {
    const apiUrl = getApiUrl();
    await fetch(`${apiUrl}/offers/${offerId}/toggle`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ isActive: nextActiveState })
    });
  } catch {}

  return { offerId, isActive: nextActiveState };
}

export async function deleteOffer(offerId) {
  let targetProductId = null;
  try {
    const rawOffers = localStorage.getItem('elvany_offers_cache');
    if (rawOffers) {
      const parsed = JSON.parse(rawOffers);
      const found = (parsed || []).find(o => o.id === offerId);
      if (found && found.productId) targetProductId = found.productId;
    }
  } catch {}

  if (isSupabaseConfigured && supabase) {
    try {
      await supabase.from('promotions').delete().eq('id', offerId);
      if (targetProductId) {
        await supabase.from('products').update({ is_offer_applied: false }).eq('id', targetProductId);
      }
    } catch (err) {
      console.warn('Supabase delete offer error:', err);
    }
  }

  if (targetProductId) {
    try {
      const raw = localStorage.getItem('elvany_catalog_cache');
      if (raw) {
        const cat = JSON.parse(raw);
        if (Array.isArray(cat)) {
          const updated = cat.map(p => String(p.id) === String(targetProductId) ? { ...p, isOfferApplied: false, is_offer_applied: false } : p);
          localStorage.setItem('elvany_catalog_cache', JSON.stringify(updated));
        }
      }
    } catch {}
  }

  // Also sync to backend API
  try {
    const apiUrl = getApiUrl();
    await fetch(`${apiUrl}/offers/${offerId}`, { method: 'DELETE' });
  } catch {}

  return { id: offerId, success: true };
}

/**
 * =========================================================================
 * REVIEWS & CLIENT EVALUATIONS SERVICES
 * =========================================================================
 */

/**
 * Record a submitted evaluation in the local browser registry.
 * This ensures that revisiting an order review link immediately identifies
 * which items have already been evaluated, blocking duplicate submissions.
 */
export function recordReviewInLocalRegistry(review) {
  if (!review) return;
  try {
    const raw = localStorage.getItem('elvany_reviews_registry');
    const registry = raw ? JSON.parse(raw) : {};
    const cleanOrder = (review.orderId || review.order_id || review.orderCode || '').toUpperCase().trim();
    const cleanProd = (review.productId || review.product_id || '').toLowerCase().trim();
    const cleanTitle = (review.productTitle || review.title || '').toLowerCase().trim();

    if (cleanOrder) {
      if (cleanProd) {
        registry[`${cleanOrder}_${cleanProd}`] = review;
      }
      if (cleanTitle) {
        registry[`${cleanOrder}_${cleanTitle}`] = review;
      }
      if (!Array.isArray(registry[cleanOrder])) {
        registry[cleanOrder] = [];
      }
      if (!registry[cleanOrder].some((r) => r.id === review.id || (cleanProd && (r.productId === cleanProd || r.product_id === cleanProd)))) {
        registry[cleanOrder].push(review);
      }
    }
    localStorage.setItem('elvany_reviews_registry', JSON.stringify(registry));
  } catch (err) {
    console.warn('Local review registry notice:', err);
  }
}

export async function getReviews() {
  // 1. Try Backend API
  try {
    const apiUrl = getApiUrl();
    const res = await fetch(`${apiUrl}/reviews`);
    if (res.ok) {
      const json = await res.json();
      if (json.success && Array.isArray(json.data) && json.data.length > 0) {
        return json.data.map(r => {
          let imgUrl = r.imageUrl || r.image_url || null;
          let imgs = Array.isArray(r.images) && r.images.length > 0 ? r.images : (imgUrl ? [imgUrl] : []);
          let cleanContent = r.comment || r.content || '';
          const photoMatch = cleanContent.match(/\[Client Photo:\s*([^\]]+)\]/i);
          if (photoMatch) {
            if (!imgUrl) imgUrl = photoMatch[1].trim();
            if (imgs.length === 0) imgs = [photoMatch[1].trim()];
            cleanContent = cleanContent.replace(/\[Client Photo:\s*[^\]]+\]/i, '').trim();
          }

          const orderTagMatch = cleanContent.match(/\[Order:\s*([^\]]+)\]/i);
          const parsedOrderId = orderTagMatch ? orderTagMatch[1].trim() : null;
          const itemTagMatch = cleanContent.match(/\[Item:\s*([^\]]+)\]/i);
          const parsedItemId = itemTagMatch ? itemTagMatch[1].trim() : null;
          if (orderTagMatch) cleanContent = cleanContent.replace(/\[Order:\s*[^\]]+\]/i, '').trim();
          if (itemTagMatch) cleanContent = cleanContent.replace(/\[Item:\s*[^\]]+\]/i, '').trim();

          const resolvedOrderId = parsedOrderId || r.orderId || r.order_id;
          const resolvedProdId = parsedItemId || r.productId || r.product_id;

          const mapped = {
            id: r.id,
            productId: resolvedProdId,
            product_id: resolvedProdId,
            orderId: resolvedOrderId,
            order_id: resolvedOrderId,
            orderCode: resolvedOrderId,
            author: r.customerName || r.client_name || r.author || 'Verified Client',
            customerName: r.customerName || r.client_name || r.author || 'Verified Client',
            customerEmail: r.customerEmail || 'client@elvany.com',
            productTitle: r.productTitle || r.title || 'Heavyweight Atelier Tee',
            title: r.title || 'Exceptional Quality',
            rating: Number(r.rating) || 5,
            fitRating: r.fitRating || r.fit_rating || 'True to Atelier Boxy Spec',
            content: cleanContent,
            comment: cleanContent,
            imageUrl: imgUrl,
            images: imgs,
            location: r.clientLocation || r.client_location || 'Sri Lanka',
            date: r.date || new Date().toLocaleDateString(),
            status: r.status || 'Approved',
            isFeatured: !!r.isFeatured,
            helpfulCount: r.helpfulCount || 0
          };
          recordReviewInLocalRegistry(mapped);
          return mapped;
        });
      }
    }
  } catch (apiErr) {
    console.warn('API getReviews notice:', apiErr);
  }

  // 2. Direct Supabase
  if (!isSupabaseConfigured || !supabase) {
    return [];
  }

  try {
    const { data, error } = await supabase
      .from('reviews')
      .select('*')
      .order('created_at', { ascending: false });

    if (error || !data) {
      return [];
    }

    return data.map((r) => {
      let imgUrl = r.image_url || null;
      let imgs = Array.isArray(r.images) && r.images.length > 0 ? r.images : (imgUrl ? [imgUrl] : []);
      let cleanContent = r.comment || '';
      const photoMatch = cleanContent.match(/\[Client Photo:\s*([^\]]+)\]/i);
      if (photoMatch) {
        if (!imgUrl) imgUrl = photoMatch[1].trim();
        if (imgs.length === 0) imgs = [photoMatch[1].trim()];
        cleanContent = cleanContent.replace(/\[Client Photo:\s*[^\]]+\]/i, '').trim();
      }

      const orderTagMatch = cleanContent.match(/\[Order:\s*([^\]]+)\]/i);
      const parsedOrderId = orderTagMatch ? orderTagMatch[1].trim() : null;
      const itemTagMatch = cleanContent.match(/\[Item:\s*([^\]]+)\]/i);
      const parsedItemId = itemTagMatch ? itemTagMatch[1].trim() : null;
      if (orderTagMatch) cleanContent = cleanContent.replace(/\[Order:\s*[^\]]+\]/i, '').trim();
      if (itemTagMatch) cleanContent = cleanContent.replace(/\[Item:\s*[^\]]+\]/i, '').trim();

      const resolvedOrderId = parsedOrderId || r.order_id;
      const resolvedProdId = parsedItemId || r.product_id;

      const mapped = {
        id: r.id,
        productId: resolvedProdId,
        product_id: resolvedProdId,
        orderId: resolvedOrderId,
        order_id: resolvedOrderId,
        orderCode: resolvedOrderId,
        author: r.client_name || r.customer_name || 'Verified Client',
        customerName: r.client_name || r.customer_name || 'Verified Client',
        customerEmail: r.customer_email || 'client@elvany.com',
        productTitle: r.product_title || r.title || 'Heavyweight Atelier Tee',
        title: r.title || 'Exceptional Quality',
        rating: Number(r.rating) || 5,
        fitRating: r.fit_rating || 'True to Atelier Boxy Spec',
        content: cleanContent,
        comment: cleanContent,
        imageUrl: imgUrl,
        images: imgs,
        location: r.client_location || 'Sri Lanka',
        date: new Date(r.created_at || Date.now()).toLocaleDateString(),
        status: r.status === 'published' ? 'Approved' : (r.status || 'Approved'),
        isFeatured: r.is_featured || false,
        helpfulCount: r.helpful_votes || 0
      };
      recordReviewInLocalRegistry(mapped);
      return mapped;
    });
  } catch {
    return [];
  }
}


export async function addReview(reviewData) {
  const apiUrl = getApiUrl();
  const resolvedImageUrl = reviewData.imageUrl || (Array.isArray(reviewData.images) && reviewData.images[0]) || null;
  const resolvedImages = Array.isArray(reviewData.images) && reviewData.images.length > 0 
    ? reviewData.images 
    : (resolvedImageUrl ? [resolvedImageUrl] : []);

  // Tag order & item info cleanly into the comment so it is preserved across all database schemas
  let commentWithTags = reviewData.comment || reviewData.content || '';
  if (reviewData.orderId && !commentWithTags.includes(`[Order: ${reviewData.orderId}]`)) {
    commentWithTags = `${commentWithTags}\n\n[Order: ${reviewData.orderId}]`;
  }
  if (reviewData.productId && !commentWithTags.includes(`[Item: ${reviewData.productId}]`)) {
    commentWithTags = `${commentWithTags} [Item: ${reviewData.productId}]`;
  }
  if (resolvedImageUrl && !commentWithTags.includes(`[Client Photo: ${resolvedImageUrl}]`)) {
    commentWithTags = `${commentWithTags} [Client Photo: ${resolvedImageUrl}]`;
  }

  // Immediately record locally so subsequent page views immediately show the locked authenticated state
  recordReviewInLocalRegistry({
    ...reviewData,
    comment: commentWithTags,
    imageUrl: resolvedImageUrl,
    images: resolvedImages
  });

  // 1. Try Backend API
  try {
    const res = await fetch(`${apiUrl}/reviews`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        productId: reviewData.productId,
        orderId: reviewData.orderId || null,
        clientName: reviewData.author || reviewData.clientName || reviewData.customerName,
        clientLocation: reviewData.location || 'Sri Lanka',
        rating: Number(reviewData.rating) || 5,
        title: reviewData.title || 'Exceptional Craftsmanship',
        comment: commentWithTags,
        fitRating: reviewData.fitRating || 'True to Size',
        imageUrl: resolvedImageUrl,
        images: resolvedImages
      })
    });
    if (res.ok) {
      const json = await res.json();
      if (json.success && json.data) {
        return json.data;
      }
    }
  } catch (apiErr) {
    console.warn('API review submission notice:', apiErr);
  }

  // 2. Direct Supabase Fallback
  if (isSupabaseConfigured && supabase) {
    try {
      const isOrderUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(reviewData.orderId || '');
      let dbOrderId = isOrderUuid ? reviewData.orderId : null;
      if (!dbOrderId && reviewData.orderId) {
        try {
          const { data: ord } = await supabase.from('orders').select('id').eq('order_code', reviewData.orderId).maybeSingle();
          if (ord?.id) dbOrderId = ord.id;
        } catch {}
      }

      const isProdUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(reviewData.productId || '');
      let dbProductId = isProdUuid ? reviewData.productId : null;
      if (!dbProductId && reviewData.productId) {
        try {
          const { data: prod } = await supabase.from('products').select('id').or(`slug.eq.${reviewData.productId},title.ilike.%${reviewData.productId}%`).maybeSingle();
          if (prod?.id) dbProductId = prod.id;
        } catch {}
      }

      // If productId could not be resolved to UUID, pick the first product as foreign key anchor
      if (!dbProductId) {
        try {
          const { data: fallbackP } = await supabase.from('products').select('id').limit(1).maybeSingle();
          if (fallbackP?.id) dbProductId = fallbackP.id;
        } catch {}
      }

      if (dbProductId) {
        const { error: insErr } = await supabase.from('reviews').insert({
          product_id: dbProductId,
          order_id: dbOrderId,
          client_name: reviewData.author || reviewData.clientName || reviewData.customerName,
          client_location: reviewData.location || 'Sri Lanka',
          rating: Number(reviewData.rating) || 5,
          title: reviewData.title || 'Exceptional Craftsmanship',
          comment: commentWithTags,
          image_url: resolvedImageUrl,
          images: resolvedImages,
          is_verified_buyer: true,
          status: 'published'
        });

        if (insErr) {
          console.warn('Supabase direct review insert notice:', insErr);
        }
      }
    } catch (err) {
      console.warn('Supabase direct review insert notice:', err);
    }
  }

  return {
    ...reviewData,
    imageUrl: resolvedImageUrl,
    images: resolvedImages
  };
}


export async function updateReviewStatus(reviewId, newStatus) {
  if (isSupabaseConfigured && supabase) {
    try {
      await supabase
        .from('reviews')
        .update({ status: newStatus })
        .eq('id', reviewId);
    } catch (err) {
      console.warn('Supabase review status update error:', err);
    }
  }
  return { reviewId, newStatus };
}

export async function toggleReviewFeatured(reviewId, nextFeaturedState) {
  if (isSupabaseConfigured && supabase) {
    try {
      await supabase
        .from('reviews')
        .update({ is_featured: nextFeaturedState })
        .eq('id', reviewId);
    } catch (err) {
      console.warn('Supabase review feature toggle error:', err);
    }
  }
  return { reviewId, isFeatured: nextFeaturedState };
}

export async function deleteReview(reviewId) {
  const apiUrl = getApiUrl();
  try {
    const res = await fetch(`${apiUrl}/reviews/${reviewId}`, {
      method: 'DELETE'
    });
    if (res.ok) {
      return reviewId;
    }
  } catch (apiErr) {
    console.warn('API deleteReview notice, trying Supabase fallback:', apiErr);
  }

  if (isSupabaseConfigured && supabase) {
    try {
      await supabase.from('reviews').delete().eq('id', reviewId);
    } catch (err) {
      console.warn('Supabase delete review error:', err);
    }
  }
  return reviewId;
}


/**
 * =========================================================================
 * CLIENT SHOPPING BAG DATABASE SYNCHRONIZATION
 * =========================================================================
 */
export async function getDatabaseCart(email) {
  if (!email) return [];
  const apiUrl = getApiUrl();

  // 1. Try Backend API
  try {
    const res = await fetch(`${apiUrl}/cart?email=${encodeURIComponent(email)}`);
    if (res.ok) {
      const json = await res.json();
      if (json.success && Array.isArray(json.data)) {
        return json.data;
      }
    }
  } catch (e) {
    console.warn('API getCart notice:', e);
  }

  // 2. Try Supabase Auth metadata
  if (isSupabaseConfigured && supabase) {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (user && user.user_metadata?.cart) {
        return Array.isArray(user.user_metadata.cart) ? user.user_metadata.cart : [];
      }
    } catch (sbErr) {
      console.warn('Supabase getCart auth notice:', sbErr);
    }
  }

  // 3. Local fallback by user email
  try {
    const saved = localStorage.getItem(`elvany_cart_${email.toLowerCase()}`);
    return saved ? JSON.parse(saved) : [];
  } catch {
    return [];
  }
}

export async function saveDatabaseCart(email, cart) {
  if (!email) return [];
  const apiUrl = getApiUrl();
  const cleanCart = Array.isArray(cart) ? cart : [];

  // Always keep user-specific local copy
  try {
    localStorage.setItem(`elvany_cart_${email.toLowerCase()}`, JSON.stringify(cleanCart));
  } catch {}

  // 1. Try Backend API
  try {
    await fetch(`${apiUrl}/cart`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, cart: cleanCart })
    });
  } catch (e) {
    console.warn('API saveCart notice:', e);
  }

  // 2. Try Supabase Auth metadata
  if (isSupabaseConfigured && supabase) {
    try {
      await supabase.auth.updateUser({ data: { cart: cleanCart } }).catch(() => {});
    } catch {}
  }

  return cleanCart;
}

/**
 * =========================================================================
 * ENTRANCE POPUP ADVERTISEMENT DATABASE & CLOUDINARY SERVICES
 * =========================================================================
 */

/**
 * Get current popup ad settings from backend / Supabase with local fallback
 */
export async function getPopupAdSettings() {
  const apiUrl = getApiUrl();
  let localSetting = null;
  try {
    const saved = localStorage.getItem('elvany_popup_ad_settings');
    if (saved) localSetting = JSON.parse(saved);
  } catch {}

  // 1. Try Backend API (which checks Supabase promotions & local JSON)
  try {
    const res = await fetch(`${apiUrl}/popup-ad`);
    if (res.ok) {
      const body = await res.json();
      if (body.data) {
        const finalData = (localSetting && localSetting.enabled === false && body.data.enabled !== false)
          ? { ...body.data, enabled: false }
          : body.data;
        try {
          localStorage.setItem('elvany_popup_ad_settings', JSON.stringify(finalData));
        } catch {}
        return finalData;
      }
    }
  } catch (apiErr) {
    console.warn('API getPopupAdSettings notice:', apiErr);
  }

  // 2. Direct Supabase Query Fallback
  if (isSupabaseConfigured && supabase) {
    try {
      const { data, error } = await supabase
        .from('promotions')
        .select('*')
        .eq('code', 'POPUP_AD_CAMPAIGN')
        .maybeSingle();

      if (!error && data) {
        const targetUrl = Array.isArray(data.applied_product_ids) && data.applied_product_ids.length > 0
          ? data.applied_product_ids[0]
          : '/collection';

        const isEnabled = localSetting && typeof localSetting.enabled === 'boolean'
          ? localSetting.enabled
          : (data.is_active !== false);

        const parsed = {
          enabled: isEnabled,
          imageUrl: data.badge_label || localSetting?.imageUrl || '/images/editorial_brutalist.webp',
          targetUrl: targetUrl || '/collection',
          altText: data.title || 'ELVANY Seasonal Advertisement',
          showOncePerSession: true,
          updatedAt: data.created_at || new Date().toISOString()
        };

        try {
          localStorage.setItem('elvany_popup_ad_settings', JSON.stringify(parsed));
        } catch {}
        return parsed;
      }
    } catch (sbErr) {
      console.warn('Supabase getPopupAdSettings notice:', sbErr);
    }
  }

  // 3. LocalStorage Fallback
  if (localSetting) return localSetting;

  return DEFAULT_POPUP_AD;
}

/**
 * Save popup ad settings to Backend API, Supabase Database, and localStorage
 */
export async function savePopupAdSettings(settings) {
  const apiUrl = getApiUrl();
  const cleanSettings = {
    enabled: settings.enabled !== false,
    imageUrl: settings.imageUrl || '/images/editorial_brutalist.webp',
    targetUrl: settings.targetUrl || '/collection',
    altText: settings.altText || 'ELVANY Seasonal Advertisement',
    showOncePerSession: settings.showOncePerSession !== false,
    updatedAt: new Date().toISOString()
  };

  // Always sync local storage immediately for real-time frontend reactivity
  try {
    localStorage.setItem('elvany_popup_ad_settings', JSON.stringify(cleanSettings));
  } catch {}

  // 1. Save to Backend API
  try {
    const res = await fetch(`${apiUrl}/popup-ad`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(cleanSettings)
    });
    if (res.ok) {
      const body = await res.json();
      if (body.data) return body.data;
    }
  } catch (apiErr) {
    console.warn('API savePopupAdSettings notice:', apiErr);
  }

  // 2. Direct Supabase Upsert Fallback
  if (isSupabaseConfigured && supabase) {
    try {
      const { data: existing } = await supabase
        .from('promotions')
        .select('id')
        .eq('code', 'POPUP_AD_CAMPAIGN')
        .maybeSingle();

      if (existing?.id) {
        await supabase
          .from('promotions')
          .update({
            title: cleanSettings.altText,
            badge_label: cleanSettings.imageUrl,
            discount_type: 'popup_ad',
            applied_product_ids: [cleanSettings.targetUrl || '/collection'],
            is_active: cleanSettings.enabled,
            created_at: new Date().toISOString()
          })
          .eq('id', existing.id);
      } else {
        await supabase
          .from('promotions')
          .insert({
            code: 'POPUP_AD_CAMPAIGN',
            title: cleanSettings.altText,
            badge_label: cleanSettings.imageUrl,
            discount_type: 'popup_ad',
            discount_value: 0,
            min_order_amount_lkr: 0,
            applied_product_ids: [cleanSettings.targetUrl || '/collection'],
            is_active: cleanSettings.enabled,
            starts_at: new Date().toISOString()
          });
      }
    } catch (sbErr) {
      console.warn('Supabase savePopupAdSettings notice:', sbErr);
    }
  }

  return cleanSettings;
}


/**
 * Upload an advertisement image file directly to Cloudinary
 */
export async function uploadPopupAdImage(file) {
  if (!file) return null;

  // 1. Try Backend Cloudinary Upload Route
  try {
    const apiUrl = getApiUrl();
    const formData = new FormData();
    formData.append('image', file);

    const res = await fetch(`${apiUrl}/uploads/ad-image`, {
      method: 'POST',
      body: formData
    });

    if (res.ok) {
      const data = await res.json();
      if (data.data?.url) {
        return {
          secure_url: data.data.url,
          public_id: data.data.public_id || `ad_${Date.now()}`,
          format: data.data.format || 'webp'
        };
      }
    }
  } catch (apiErr) {
    console.warn('Backend ad image upload notice:', apiErr);
  }

  // 2. Fallback to FileReader Data URI
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => {
      resolve({
        secure_url: reader.result,
        public_id: `local_ad_${Date.now()}`,
        format: file.type?.split('/')[1] || 'webp'
      });
    };
    reader.readAsDataURL(file);
  });
}

/* =========================================================================
   RESTOCK / GARMENT RE-ISSUE DEMAND REQUESTS
   ========================================================================= */

const LOCAL_RESTOCK_KEY = 'elvany_restock_requests';
const BACKUP_RESTOCK_KEY = 'elvany_restock_requests_backup';

function getStoredLocalRestockRequests() {
  try {
    const primary = JSON.parse(localStorage.getItem(LOCAL_RESTOCK_KEY) || '[]');
    const backup = JSON.parse(localStorage.getItem(BACKUP_RESTOCK_KEY) || '[]');
    const map = new Map();
    (Array.isArray(primary) ? primary : []).forEach(r => { if (r?.id) map.set(r.id, r); });
    (Array.isArray(backup) ? backup : []).forEach(r => { if (r?.id && !map.has(r.id)) map.set(r.id, r); });
    return Array.from(map.values());
  } catch {
    return [];
  }
}

function persistLocalRestockRequests(list) {
  try {
    const json = JSON.stringify(list);
    localStorage.setItem(LOCAL_RESTOCK_KEY, json);
    localStorage.setItem(BACKUP_RESTOCK_KEY, json);
  } catch {}
}

/**
 * Submit a new restock / re-issue request
 */
export async function createRestockRequest(payload) {
  const apiUrl = getApiUrl();

  const normalizedReq = {
    id: `req-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`,
    productId: payload.productId || null,
    productTitle: payload.productTitle || 'Haute Atelier Garment',
    productImage: payload.productImage || '/images/hero_tshirt.webp',
    variantColor: payload.variantColor || 'Onyx Black',
    sizeCode: cleanSizeCode(payload.sizeCode || 'M'),
    customerName: payload.customerName || 'VIP Client',
    customerEmail: payload.customerEmail || '',
    customerPhone: payload.customerPhone || '',
    notes: payload.notes || '',
    status: 'Pending Atelier Review',
    createdAt: new Date().toISOString()
  };

  // 1. Persist locally first & broadcast live event
  const existing = getStoredLocalRestockRequests();
  const updated = [normalizedReq, ...existing.filter(r => r.id !== normalizedReq.id)];
  persistLocalRestockRequests(updated);

  try {
    window.dispatchEvent(new CustomEvent('elvany_restock_requested', { detail: normalizedReq }));
  } catch {}

  // 2. Persist to Backend API
  try {
    const res = await fetch(`${apiUrl}/restock-requests`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(normalizedReq)
    });
    if (res.ok) {
      const json = await res.json();
      if (json.success && json.data) {
        normalizedReq.id = json.data.id || normalizedReq.id;
      }
    }
  } catch (apiErr) {
    console.warn('API createRestockRequest notice:', apiErr?.message || apiErr);
  }

  return normalizedReq;
}

/**
 * Fetch all restock requests for admin review
 */
export async function getRestockRequests() {
  const apiUrl = getApiUrl();
  const localList = getStoredLocalRestockRequests();
  const map = new Map();
  localList.forEach(r => { if (r?.id) map.set(r.id, r); });

  // 1. Fetch from Backend API (centralized backend storage, no 404/400 browser errors)
  try {
    const res = await fetch(`${apiUrl}/restock-requests`);
    if (res.ok) {
      const json = await res.json();
      if (json.success && Array.isArray(json.data)) {
        json.data.forEach(r => { if (r?.id) map.set(r.id, r); });
      }
    }
  } catch (apiErr) {
    console.warn('API getRestockRequests notice:', apiErr?.message || apiErr);
  }

  const merged = Array.from(map.values()).sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  persistLocalRestockRequests(merged);

  return {
    requests: merged,
    stats: {}
  };
}

/**
 * Update request status (e.g. Restocked / Handled)
 */
export async function updateRestockRequestStatus(id, status) {
  const apiUrl = getApiUrl();

  // 1. LocalStorage update
  const existing = getStoredLocalRestockRequests();
  const updated = existing.map(r => r.id === id ? { ...r, status } : r);
  persistLocalRestockRequests(updated);

  // 2. Backend API
  try {
    const res = await fetch(`${apiUrl}/restock-requests/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status })
    });
    if (res.ok) {
      const json = await res.json();
      return json.data;
    }
  } catch (err) {
    console.warn('API updateRestockRequestStatus notice:', err);
  }

  return { id, status };
}

/**
 * Delete a restock request
 */
export async function deleteRestockRequest(id) {
  const apiUrl = getApiUrl();

  // 1. LocalStorage update
  const existing = getStoredLocalRestockRequests();
  const updated = existing.filter(r => r.id !== id);
  persistLocalRestockRequests(updated);

  // 2. Backend API
  try {
    await fetch(`${apiUrl}/restock-requests/${id}`, { method: 'DELETE' });
  } catch (err) {
    console.warn('API deleteRestockRequest notice:', err);
  }

  return true;
}

// =========================================================================
// BESPOKE ATELIER CUSTOM T-SHIRT STUDIO SERVICE
// =========================================================================
const LOCAL_BESPOKE_KEY = 'elvany_bespoke_designs_v1';

/**
 * Register / Save a custom bespoke T-shirt design
 */
export async function saveBespokeDesign(designData) {
  const apiUrl = getApiUrl();
  const timestamp = new Date().toISOString();
  const fallbackCode = `BL-${Math.random().toString(36).substring(2, 7).toUpperCase()}`;

  const localPayload = {
    id: `bl-${Date.now()}`,
    designCode: designData.designCode || fallbackCode,
    fabricName: designData.fabricName || '240 GSM Signature Knit',
    fabricGsm: designData.fabricGsm || '240 GSM',
    cutName: designData.cutName || 'Classic Regular Fit',
    cutId: designData.cutId || 'tailored',
    colorName: designData.colorName || 'Pure Black',
    colorHex: designData.colorHex || '#0a0a0b',
    sleeveColorName: designData.sleeveColorName || null,
    sleeveColorHex: designData.sleeveColorHex || null,
    size: designData.size || 'L',
    quantity: Number(designData.quantity) || 1,
    unitPrice: Number(designData.unitPrice) || 2950,
    totalPrice: Number(designData.totalPrice) || 2950,
    artworks: designData.artworks || {},
    notes: designData.notes || '',
    tailorTuning: designData.tailorTuning !== false,
    customerName: designData.customerName || 'VIP Guest',
    customerEmail: designData.customerEmail || '',
    customerPhone: designData.customerPhone || '',
    previewThumbnail: designData.previewThumbnail || null,
    blueprintImage: designData.blueprintImage || designData.previewThumbnail || null,
    views: designData.views || (designData.previewThumbnail ? { front: designData.previewThumbnail, back: null, left: null, right: null, collage: designData.previewThumbnail } : null),
    status: 'Saved / In Design',
    createdAt: timestamp
  };

  // 1. Save to LocalStorage safely (keep max 8 recent to prevent quota exhaustion)
  try {
    const existing = JSON.parse(localStorage.getItem(LOCAL_BESPOKE_KEY) || '[]');
    const updated = [localPayload, ...existing.filter(d => d.designCode !== localPayload.designCode)].slice(0, 8);
    localStorage.setItem(LOCAL_BESPOKE_KEY, JSON.stringify(updated));
  } catch (err) {
    console.warn('LocalStorage saveBespokeDesign notice:', err);
    try {
      const slimPayload = { ...localPayload, views: null, artworks: {} };
      localStorage.setItem(LOCAL_BESPOKE_KEY, JSON.stringify([slimPayload]));
    } catch {}
  }

  // 2. Persist to Backend API / Supabase
  try {
    const res = await fetch(`${apiUrl}/bespoke`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(localPayload)
    });

    if (res.ok) {
      const json = await res.json();
      if (json.data) {
        // Update local with database ID
        try {
          const existing = JSON.parse(localStorage.getItem(LOCAL_BESPOKE_KEY) || '[]');
          const merged = existing.map(d => d.designCode === localPayload.designCode ? json.data : d);
          localStorage.setItem(LOCAL_BESPOKE_KEY, JSON.stringify(merged));
        } catch {}
        return json.data;
      }
    }
  } catch (err) {
    console.warn('Backend API saveBespokeDesign notice (local fallback active):', err);
  }

  return localPayload;
}

// Bespoke designs registry handled through backend API and client store
export async function getBespokeDesigns() {
  const apiUrl = getApiUrl();
  const map = new Map();

  // 1. Seed from local storage
  try {
    const localList = JSON.parse(localStorage.getItem(LOCAL_BESPOKE_KEY) || '[]');
    localList.forEach(d => {
      const code = d.designCode || d.design_code || d.id;
      if (code) map.set(code, d);
    });
  } catch {}

  // 2. Fetch from Backend API (reads database, orders, and local file storage)
  try {
    const res = await fetch(`${apiUrl}/bespoke`);
    if (res.ok) {
      const json = await res.json();
      if (json.success && Array.isArray(json.data)) {
        json.data.forEach(d => {
          const code = d.designCode || d.design_code || d.id;
          if (code) map.set(code, { ...d, designCode: code });
        });
      }
    }
  } catch (err) {
    // Graceful offline fallback
  }

  // 4. Also scan orders for any custom bespoke items placed by real customers
  try {
    const ordersList = await getOrders();
    if (Array.isArray(ordersList)) {
      ordersList.forEach(order => {
        (order.items || []).forEach(item => {
          const isBespoke = item.isBespokeCustom || Boolean(item.designCode) || (item.title || item.name || '').toLowerCase().includes('custom') || (item.title || item.name || '').toLowerCase().includes('bespoke');
          if (isBespoke) {
            const code = item.designCode || (item.title || item.name || '').match(/BL-[A-Z0-9]{4,6}/)?.[0] || `BL-${(order.orderId || '').slice(-4)}`;
            if (!map.has(code)) {
              map.set(code, {
                id: `order-bespoke-${order.orderId}-${item.id || code}`,
                designCode: code,
                orderId: order.orderId,
                fabricName: item.fabric || 'Structured Knit (240 GSM)',
                fabricGsm: '240 GSM',
                cutName: item.cut || 'Classic Regular Fit',
                cutId: 'tailored',
                colorName: item.color || 'Pure Black',
                colorHex: item.colorHex || '#0a0a0b',
                size: item.size || item.selectedSize || 'L',
                quantity: Number(item.quantity || item.qty) || 1,
                unitPrice: Number(item.priceLKR || 18500),
                totalPrice: Number((item.priceLKR || 18500) * (item.quantity || 1)),
                artworks: item.artworks || {},
                notes: item.customNotes || order.deliveryNotes || '',
                tailorTuning: true,
                customerName: order.customerName || 'VIP Guest',
                customerEmail: order.customerEmail || '',
                customerPhone: order.customerPhone || '',
                status: order.status || 'Ordered / In Production',
                previewThumbnail: item.image || item.product_image_url || null,
                createdAt: order.createdAt || new Date().toISOString(),
                updatedAt: order.createdAt || new Date().toISOString()
              });
            }
          }
        });
      });
    }
  } catch (scanErr) {
    console.warn('Orders bespoke scan in frontend notice:', scanErr);
  }

  return Array.from(map.values()).sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
}

/**
 * Get single bespoke design by ID or code
 */
export async function getBespokeDesignById(idOrCode) {
  const apiUrl = getApiUrl();

  try {
    const res = await fetch(`${apiUrl}/bespoke/${idOrCode}`);
    if (res.ok) {
      const json = await res.json();
      if (json.data) return json.data;
    }
  } catch (err) {
    console.warn('Backend API getBespokeDesignById notice:', err);
  }

  try {
    const all = await getBespokeDesigns();
    return all.find(d => d.id === idOrCode || d.designCode === idOrCode) || null;
  } catch {
    return null;
  }
}

/**
 * Update bespoke design status or properties
 */
export async function updateBespokeDesign(idOrCode, updateFields = {}) {
  const apiUrl = getApiUrl();

  // 1. Update local storage
  try {
    const localList = JSON.parse(localStorage.getItem(LOCAL_BESPOKE_KEY) || '[]');
    const updated = localList.map(d => (d.id === idOrCode || d.designCode === idOrCode) ? { ...d, ...updateFields, updatedAt: new Date().toISOString() } : d);
    localStorage.setItem(LOCAL_BESPOKE_KEY, JSON.stringify(updated));
  } catch (e) {
    console.warn('Local bespoke update notice:', e);
  }

  // 2. Update Backend API
  try {
    const res = await fetch(`${apiUrl}/bespoke/${idOrCode}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(updateFields)
    });
    if (res.ok) {
      const json = await res.json();
      if (json.data) return json.data;
    }
  } catch (err) {
    console.warn('Backend API updateBespokeDesign notice:', err);
  }

  return { id: idOrCode, ...updateFields };
}

/**
 * ============================================================================
 * ATELIER VOUCHERS & GIFT CARDS CLOUD ENGINE (TRIPLE-REDUNDANT PERSISTENCE)
 * ============================================================================
 * Provides single-use, secure, database-persisted promotional voucher codes
 * that can be generated in Admin and redeemed on Checkout.
 */
export const LOCAL_VOUCHERS_KEY = 'elvany_vouchers_registry';

/**
 * Normalizes voucher codes for foolproof matching across any device or format.
 * Strips all spaces, dashes, punctuation, and converts to uppercase.
 * Example: "elv-8k3p-4x2w" -> "ELV8K3P4X2W", "ELV 8K3P 4X2W" -> "ELV8K3P4X2W"
 */
export const normalizeVoucherCode = (code) => {
  return String(code || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .trim();
};

export const getGoogleAppsScriptUrl = () => {
  return import.meta.env.VITE_GOOGLE_EMAIL_ENDPOINT || 'https://script.google.com/macros/s/AKfycbz_XKyqOJ3x72nKUyVfJDCGbyO_U3gWYCe61gxFF2osFWnx7RS29_cdgAqT8J7DX0h7/exec';
};

/**
 * Fetch all registered vouchers (Backend API + Google Cloud + Supabase + Local Cache)
 */
export async function getVouchers() {
  let localVouchers = [];
  try {
    const raw = localStorage.getItem(LOCAL_VOUCHERS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        // Strip any mock/sample codes
        localVouchers = parsed.filter(v => 
          v?.code && 
          !v.code.toLowerCase().includes('sample') && 
          !v.code.toLowerCase().includes('test') &&
          !v.code.toLowerCase().includes('mock')
        );
      }
    }
  } catch {}

  const mergedMap = new Map();
  localVouchers.forEach(v => { 
    if (v?.code) {
      const norm = normalizeVoucherCode(v.code);
      if (norm) mergedMap.set(norm, v);
    }
  });

  // 1. Try Backend API (Direct Service-Role Access with zero RLS restrictions)
  try {
    const apiUrl = getApiUrl();
    const apiRes = await fetch(`${apiUrl}/vouchers`, { signal: AbortSignal.timeout(3500) });
    if (apiRes.ok) {
      const json = await apiRes.json();
      if (json.data && Array.isArray(json.data)) {
        json.data.forEach(v => {
          if (v?.code) {
            const norm = normalizeVoucherCode(v.code);
            if (norm) mergedMap.set(norm, v);
          }
        });
      }
    }
  } catch (apiErr) {
    // Backend offline / static hosting mode
  }

  // 2. Try Google Cloud Serverless Engine (Works 24/7 globally across all devices without servers)
  let googleVoucherCodes = new Set();
  const googleUrl = getGoogleAppsScriptUrl();
  try {
    if (googleUrl) {
      const gRes = await fetch(`${googleUrl}?action=get_vouchers`, { signal: AbortSignal.timeout(4500) });
      if (gRes.ok) {
        const gJson = await gRes.json();
        if (gJson.vouchers && Array.isArray(gJson.vouchers)) {
          gJson.vouchers.forEach(v => {
            if (v?.code) {
              const norm = normalizeVoucherCode(v.code);
              if (norm) {
                mergedMap.set(norm, v);
                googleVoucherCodes.add(norm);
              }
            }
          });
        }
      }
    }
  } catch (gErr) {
    // Non-blocking Google Cloud check
  }

  // Auto-sync any vouchers created locally before script deployment to Google Cloud
  if (googleUrl && localVouchers.length > 0) {
    const unsynced = localVouchers.filter(lv => !googleVoucherCodes.has(normalizeVoucherCode(lv.code)));
    if (unsynced.length > 0) {
      setTimeout(() => {
        unsynced.forEach(async (v) => {
          try {
            const payload = JSON.stringify({ action: 'save_voucher', voucher: v });
            await fetch(googleUrl, {
              method: 'POST',
              mode: 'no-cors',
              headers: { 'Content-Type': 'text/plain;charset=utf-8' },
              body: payload
            }).catch(() => {});
          } catch {}
        });
      }, 300);
    }
  }

  // 3. Try Supabase promotions table directly
  if (isSupabaseConfigured && supabase) {
    try {
      const { data: promoVouchers, error: promoErr } = await supabase
        .from('promotions')
        .select('*')
        .or('title.ilike.%[ATELIER_VOUCHER]%,badge_label.ilike.VOUCH:%')
        .order('created_at', { ascending: false });

      if (!promoErr && Array.isArray(promoVouchers)) {
        promoVouchers.forEach(p => {
          let extra = {};
          try {
            const rawBadge = p.badge_label || '';
            const jsonStr = rawBadge.startsWith('VOUCH:') 
              ? rawBadge.slice(6) 
              : (rawBadge.startsWith('{') ? rawBadge : '{}');
            extra = JSON.parse(jsonStr);
          } catch {}

          const isPercentage = extra.discountType === 'percentage' || p.discount_type === 'percentage';
          const isUsed = Boolean(extra.isUsed || (extra.usedCount >= (extra.maxUses || 1)));

          const v = {
            id: p.id,
            code: String(p.code || '').toUpperCase().trim(),
            discountType: isPercentage ? 'percentage' : 'fixed',
            discountValue: parseFloat(p.discount_value || 0),
            minOrderAmount: parseFloat(p.min_order_amount_lkr || 0),
            maxUses: parseInt(extra.maxUses || 1, 10),
            usedCount: parseInt(extra.usedCount || (isUsed ? 1 : 0), 10),
            isUsed,
            isActive: p.is_active !== false,
            expiresAt: p.expires_at || null,
            recipientName: extra.recipientName || '',
            recipientEmail: extra.recipientEmail || '',
            notes: extra.notes || p.title?.replace('[ATELIER_VOUCHER]', '').trim() || '',
            usedByOrderId: extra.usedByOrderId || null,
            usedByEmail: extra.usedByEmail || null,
            usedAt: extra.usedAt || null,
            createdAt: p.created_at
          };
          if (v.code) {
            const norm = normalizeVoucherCode(v.code);
            if (norm) mergedMap.set(norm, v);
          }
        });
      }
    } catch (err) {
      console.warn('Supabase getVouchers notice:', err);
    }
  }

  const finalVouchers = Array.from(mergedMap.values());
  try {
    localStorage.setItem(LOCAL_VOUCHERS_KEY, JSON.stringify(finalVouchers));
  } catch {}

  return finalVouchers;
}

/**
 * Create or update a voucher
 * Persists across Local Storage, Backend API, Google Cloud Engine, and Supabase.
 */
export async function saveVoucher(voucherData) {
  const code = String(voucherData.code || `ELV-${Math.random().toString(36).substring(2, 6).toUpperCase()}-${Math.floor(1000 + Math.random() * 9000)}`).toUpperCase().trim();
  const id = voucherData.id || `vouch-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
  const discountType = voucherData.discountType === 'percentage' ? 'percentage' : 'fixed';
  const discountValue = Math.max(0, parseFloat(voucherData.discountValue || 0));
  const minOrderAmount = Math.max(0, parseFloat(voucherData.minOrderAmount || 0));
  const maxUses = Math.max(1, parseInt(voucherData.maxUses || 1, 10));
  const isUsed = Boolean(voucherData.isUsed);
  const usedCount = parseInt(voucherData.usedCount || (isUsed ? 1 : 0), 10);
  const isActive = voucherData.isActive !== false;
  const expiresAt = voucherData.expiresAt || null;
  const recipientName = voucherData.recipientName || '';
  const recipientEmail = voucherData.recipientEmail || '';
  const notes = voucherData.notes || '';
  const usedByOrderId = voucherData.usedByOrderId || null;
  const usedByEmail = voucherData.usedByEmail || null;
  const usedAt = voucherData.usedAt || null;
  const createdAt = voucherData.createdAt || new Date().toISOString();

  const finalVoucher = {
    id,
    code,
    discountType,
    discountValue,
    minOrderAmount,
    maxUses,
    usedCount,
    isUsed,
    isActive,
    expiresAt,
    recipientName,
    recipientEmail,
    notes,
    usedByOrderId,
    usedByEmail,
    usedAt,
    createdAt
  };

  // 1. Immediate sync to local storage cache
  try {
    const raw = localStorage.getItem(LOCAL_VOUCHERS_KEY);
    let list = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(list)) list = [];
    const existingIdx = list.findIndex(v => v.id === id || v.code === code);
    if (existingIdx >= 0) {
      list[existingIdx] = finalVoucher;
    } else {
      list.unshift(finalVoucher);
    }
    localStorage.setItem(LOCAL_VOUCHERS_KEY, JSON.stringify(list));
  } catch (err) {
    console.warn('Local voucher save notice:', err);
  }

  // 2. Persist to Backend API (with full Service-Role Supabase write)
  try {
    const apiUrl = getApiUrl();
    await fetch(`${apiUrl}/vouchers`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(finalVoucher),
      signal: AbortSignal.timeout(3500)
    });
  } catch (apiErr) {
    // Non-blocking API save
  }

  // 3. Persist to Google Cloud Serverless Dispatcher (24/7 cross-device cloud persistence)
  try {
    const googleUrl = getGoogleAppsScriptUrl();
    if (googleUrl) {
      const payloadStr = JSON.stringify({ action: 'save_voucher', voucher: finalVoucher });
      try {
        await fetch(googleUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: payloadStr,
          signal: AbortSignal.timeout(4500)
        });
      } catch (corsErr) {
        // Fallback to mode: 'no-cors' if browser restricts 302 cross-origin redirect
        await fetch(googleUrl, {
          method: 'POST',
          mode: 'no-cors',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: payloadStr
        });
      }
    }
  } catch (gErr) {
    console.warn('Google Cloud save_voucher notice:', gErr);
  }

  // 4. Persist directly to Supabase promotions table
  if (isSupabaseConfigured && supabase) {
    try {
      const extraPayload = {
        discountType,
        maxUses,
        usedCount,
        isUsed,
        recipientName,
        recipientEmail,
        notes,
        usedByOrderId,
        usedByEmail,
        usedAt
      };

      const promoPayload = {
        code,
        title: `[ATELIER_VOUCHER] ${notes || 'Private Credit'}`,
        badge_label: `VOUCH:${JSON.stringify(extraPayload)}`,
        discount_type: discountType === 'percentage' ? 'percentage' : 'fixed_amount',
        discount_value: discountValue,
        min_order_amount_lkr: minOrderAmount,
        applied_product_ids: [],
        is_active: isActive,
        expires_at: expiresAt
      };

      const { data: existingPromo } = await supabase
        .from('promotions')
        .select('id')
        .eq('code', code)
        .maybeSingle();

      if (existingPromo?.id) {
        await supabase
          .from('promotions')
          .update(promoPayload)
          .eq('id', existingPromo.id);
      } else {
        await supabase
          .from('promotions')
          .insert(promoPayload);
      }
    } catch (err) {
      console.warn('Supabase voucher save notice:', err);
    }
  }

  return finalVoucher;
}

/**
 * Delete a voucher permanently across all tiers
 */
export async function deleteVoucher(voucherId, voucherCode) {
  const cleanCode = (voucherCode || '').toUpperCase().trim();

  // 1. Remove from local storage
  try {
    const raw = localStorage.getItem(LOCAL_VOUCHERS_KEY);
    if (raw) {
      const list = JSON.parse(raw);
      if (Array.isArray(list)) {
        const filtered = list.filter(v => v.id !== voucherId && v.code !== cleanCode);
        localStorage.setItem(LOCAL_VOUCHERS_KEY, JSON.stringify(filtered));
      }
    }
  } catch {}

  // 2. Remove from Backend API
  try {
    const apiUrl = getApiUrl();
    if (cleanCode) {
      await fetch(`${apiUrl}/vouchers/${cleanCode}`, {
        method: 'DELETE',
        signal: AbortSignal.timeout(3500)
      });
    }
  } catch (apiErr) {}

  // 3. Remove from Google Cloud Engine
  try {
    const googleUrl = getGoogleAppsScriptUrl();
    if (googleUrl && cleanCode) {
      const payloadStr = JSON.stringify({ action: 'delete_voucher', code: cleanCode, id: voucherId });
      try {
        await fetch(googleUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: payloadStr,
          signal: AbortSignal.timeout(4000)
        });
      } catch (corsErr) {
        await fetch(googleUrl, {
          method: 'POST',
          mode: 'no-cors',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: payloadStr
        });
      }
    }
  } catch (gErr) {}

  // 4. Remove from Supabase
  if (isSupabaseConfigured && supabase) {
    try {
      if (cleanCode) {
        await supabase.from('promotions').delete().eq('code', cleanCode);
      }
      if (voucherId && isUuid(voucherId)) {
        await supabase.from('promotions').delete().eq('id', voucherId);
      }
    } catch (err) {
      console.warn('Supabase deleteVoucher notice:', err);
    }
  }

  return true;
}

// ============================================================================
// VOUCHER SECURITY ENGINE: ANTI-BRUTE FORCE RATE LIMITING & ATTEMPT LOCKOUT
// ============================================================================
export const VOUCHER_RATE_LIMIT_KEY = 'elvany_voucher_security_throttle';
export const VOUCHER_MAX_FAILED_ATTEMPTS = 5;
export const VOUCHER_LOCKOUT_DURATION_MS = 15 * 60 * 1000; // 15 Minutes

export function getVoucherRateLimitStatus() {
  try {
    const raw = localStorage.getItem(VOUCHER_RATE_LIMIT_KEY);
    if (!raw) return { isLocked: false, failedCount: 0, remainingMinutes: 0, remainingSeconds: 0 };
    const data = JSON.parse(raw);
    const now = Date.now();
    if (data.lockoutUntil && now < data.lockoutUntil) {
      const remainingMs = data.lockoutUntil - now;
      return {
        isLocked: true,
        failedCount: data.failedCount || VOUCHER_MAX_FAILED_ATTEMPTS,
        remainingMinutes: Math.ceil(remainingMs / (60 * 1000)),
        remainingSeconds: Math.ceil(remainingMs / 1000),
        lockoutUntil: data.lockoutUntil
      };
    }
    // Lockout has elapsed or expired
    if (data.lockoutUntil && now >= data.lockoutUntil) {
      localStorage.removeItem(VOUCHER_RATE_LIMIT_KEY);
      return { isLocked: false, failedCount: 0, remainingMinutes: 0, remainingSeconds: 0 };
    }
    return {
      isLocked: false,
      failedCount: data.failedCount || 0,
      remainingMinutes: 0,
      remainingSeconds: 0
    };
  } catch {
    return { isLocked: false, failedCount: 0, remainingMinutes: 0, remainingSeconds: 0 };
  }
}

export function recordVoucherFailedAttempt() {
  try {
    const current = getVoucherRateLimitStatus();
    const now = Date.now();
    const nextFailedCount = (current.failedCount || 0) + 1;
    let lockoutUntil = null;
    if (nextFailedCount >= VOUCHER_MAX_FAILED_ATTEMPTS) {
      lockoutUntil = now + VOUCHER_LOCKOUT_DURATION_MS;
    }
    const state = {
      failedCount: nextFailedCount,
      lockoutUntil,
      lastAttemptAt: now
    };
    localStorage.setItem(VOUCHER_RATE_LIMIT_KEY, JSON.stringify(state));
    return {
      isLocked: Boolean(lockoutUntil),
      failedCount: nextFailedCount,
      remainingMinutes: lockoutUntil ? Math.ceil(VOUCHER_LOCKOUT_DURATION_MS / (60 * 1000)) : 0,
      attemptsRemaining: Math.max(0, VOUCHER_MAX_FAILED_ATTEMPTS - nextFailedCount)
    };
  } catch {
    return { isLocked: false, failedCount: 0, remainingMinutes: 0, attemptsRemaining: VOUCHER_MAX_FAILED_ATTEMPTS };
  }
}

export function resetVoucherRateLimit() {
  try {
    localStorage.removeItem(VOUCHER_RATE_LIMIT_KEY);
  } catch {}
}

/**
 * Validate voucher code on checkout
 * Enforces single-use status, minimum order requirement, active expiration,
 * anti-brute force attempt lockout, and recipient email binding.
 */
export async function validateVoucher(inputCode, orderSubtotal = 0, customerEmail = '') {
  // 1. Rate Limit & Cooldown Check
  const rateLimit = getVoucherRateLimitStatus();
  if (rateLimit.isLocked) {
    return {
      valid: false,
      isRateLimited: true,
      remainingMinutes: rateLimit.remainingMinutes,
      error: `Security Lockout Active: Too many invalid voucher attempts. Voucher verification is temporarily locked for ${rateLimit.remainingMinutes} more minute(s). Please contact concierge support.`
    };
  }

  if (!inputCode || typeof inputCode !== 'string') {
    return { valid: false, error: 'Please enter a valid voucher code.' };
  }

  const cleanCode = inputCode.trim().toUpperCase();
  const normInput = normalizeVoucherCode(inputCode);
  if (!normInput) {
    return { valid: false, error: 'Please enter a valid voucher code.' };
  }

  const allVouchers = await getVouchers();
  const voucher = allVouchers.find(v => {
    if (!v?.code) return false;
    const normStored = normalizeVoucherCode(v.code);
    return normStored === normInput || v.code.toUpperCase().trim() === cleanCode;
  });

  if (!voucher) {
    const attemptResult = recordVoucherFailedAttempt();
    if (attemptResult.isLocked) {
      return {
        valid: false,
        isRateLimited: true,
        remainingMinutes: attemptResult.remainingMinutes,
        error: `Security Lockout Triggered: 5 failed attempts reached. Voucher verification is locked for ${attemptResult.remainingMinutes} minutes.`
      };
    }
    return { 
      valid: false, 
      error: `Voucher code "${cleanCode}" was not found or is invalid. (${attemptResult.attemptsRemaining} attempt${attemptResult.attemptsRemaining === 1 ? '' : 's'} remaining before security lock)` 
    };
  }

  if (voucher.isActive === false) {
    recordVoucherFailedAttempt();
    return { valid: false, error: `Voucher code "${cleanCode}" has been deactivated.` };
  }

  // 2. Strict Recipient Email Binding Check (Zero-Guess Security)
  if (voucher.recipientEmail && voucher.recipientEmail.trim()) {
    const assignedEmail = voucher.recipientEmail.trim().toLowerCase();
    const providedEmail = (customerEmail || '').trim().toLowerCase();

    if (!providedEmail) {
      return {
        valid: false,
        error: `This voucher is exclusive to a specific client. Please fill in your email address in Step 1 to apply.`
      };
    }

    if (providedEmail !== assignedEmail) {
      const attemptResult = recordVoucherFailedAttempt();
      const maskedEmail = assignedEmail.replace(/^(.{2})(.*)(@.*)$/, '$1***$3');
      if (attemptResult.isLocked) {
        return {
          valid: false,
          isRateLimited: true,
          remainingMinutes: attemptResult.remainingMinutes,
          error: `Security Lockout Triggered: 5 failed attempts reached. Voucher verification is locked for ${attemptResult.remainingMinutes} minutes.`
        };
      }
      return {
        valid: false,
        error: `Access Denied: This voucher is exclusively assigned to ${maskedEmail}. Your checkout email does not match. (${attemptResult.attemptsRemaining} attempt${attemptResult.attemptsRemaining === 1 ? '' : 's'} remaining)`
      };
    }
  }

  // Check if voucher has expired
  if (voucher.expiresAt) {
    const expTime = new Date(voucher.expiresAt).getTime();
    if (!isNaN(expTime) && Date.now() > expTime) {
      recordVoucherFailedAttempt();
      return { valid: false, error: `Voucher "${cleanCode}" expired on ${new Date(voucher.expiresAt).toLocaleDateString()}.` };
    }
  }

  // Enforce single-use limitation (or max uses)
  const maxAllowed = voucher.maxUses || 1;
  const currentUsed = voucher.usedCount || (voucher.isUsed ? 1 : 0);
  if (voucher.isUsed || currentUsed >= maxAllowed) {
    recordVoucherFailedAttempt();
    const usedDetail = voucher.usedByOrderId ? ` on order #${voucher.usedByOrderId}` : '';
    return { valid: false, error: `Voucher "${cleanCode}" has already been redeemed${usedDetail} (Single-use only).` };
  }

  // Check minimum order amount threshold
  if (voucher.minOrderAmount > 0 && orderSubtotal < voucher.minOrderAmount) {
    return { 
      valid: false, 
      error: `Voucher requires a minimum order subtotal of LKR ${voucher.minOrderAmount.toLocaleString()} (current subtotal is LKR ${Math.round(orderSubtotal).toLocaleString()}).` 
    };
  }

  // Reset rate limit on genuine valid voucher
  resetVoucherRateLimit();

  // Calculate discount amount
  let discountAmount = 0;
  if (voucher.discountType === 'percentage') {
    discountAmount = Math.round(orderSubtotal * (voucher.discountValue / 100));
  } else {
    discountAmount = Math.min(voucher.discountValue, orderSubtotal);
  }

  return {
    valid: true,
    voucher,
    discountAmount,
    code: cleanCode
  };
}

/**
 * Redeem voucher upon successful order placement
 * Locks the voucher immediately so it can NEVER be reused.
 */
export async function redeemVoucher(code, orderId, customerEmail = '') {
  if (!code) return false;
  const cleanCode = code.trim().toUpperCase();
  const normTarget = normalizeVoucherCode(code);
  const all = await getVouchers();
  const found = all.find(v => {
    if (!v?.code) return false;
    return normalizeVoucherCode(v.code) === normTarget || v.code.toUpperCase().trim() === cleanCode;
  });

  const updatedVoucher = {
    ...(found || { code: cleanCode }),
    isUsed: true,
    usedCount: ((found?.usedCount || 0) + 1),
    usedByOrderId: orderId || null,
    usedByEmail: customerEmail || null,
    usedAt: new Date().toISOString()
  };

  await saveVoucher(updatedVoucher);
  return true;
}







