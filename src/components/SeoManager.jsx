import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';

const SITE_URL = 'https://elvany.lk';
const DEFAULT_IMAGE = `${SITE_URL}/images/hero_tshirt.webp`;
const SITE_NAME = 'ELVANY';

const ROUTE_META = {
  '/': {
    title: 'ELVANY — Premium T-Shirts & Polo Shirts in Sri Lanka | Online Store',
    description:
      'Buy premium T-shirts and polo T-shirts online in Sri Lanka at ELVANY. Shop luxury everyday essentials with refined cuts and islandwide delivery across Sri Lanka.',
    robots: 'index, follow',
  },
  '/collection': {
    title: 'Shop T-Shirts & Polo Shirts Online in Sri Lanka | ELVANY',
    description:
      'Explore ELVANY premium T-shirts and polo shirts online in Sri Lanka. Breathable comfort knit fabrics, clean silhouettes, and islandwide delivery.',
    robots: 'index, follow',
  },
  '/custom-lab': {
    title: 'Custom T-Shirts & Polo Shirts Online in Sri Lanka | ELVANY',
    description:
      'Design custom T-shirts and polo shirts in the ELVANY Bespoke Custom Lab. Preview placements, choose colors, and order online with islandwide delivery across Sri Lanka.',
    robots: 'index, follow',
  },
  '/bespoke-lab': {
    title: 'Custom T-Shirts & Polo Shirts Online in Sri Lanka | ELVANY',
    description:
      'Design custom T-shirts and polo shirts in the ELVANY Bespoke Custom Lab. Preview placements, choose colors, and order online with islandwide delivery across Sri Lanka.',
    robots: 'index, follow',
    canonicalPath: '/custom-lab',
  },
  '/concierge': {
    title: 'Client Concierge & Online Support | ELVANY Sri Lanka',
    description:
      'Contact ELVANY online support for T-shirt and polo sizing guidance, order inquiries, and bespoke garment assistance with islandwide delivery across Sri Lanka.',
    robots: 'index, follow',
  },
  '/contact': {
    title: 'Client Concierge & Online Support | ELVANY Sri Lanka',
    description:
      'Contact ELVANY online support for T-shirt and polo sizing guidance, order inquiries, and bespoke garment assistance with islandwide delivery across Sri Lanka.',
    robots: 'index, follow',
    canonicalPath: '/concierge',
  },
  '/track-order': {
    title: 'Track Your Online Order | ELVANY Sri Lanka',
    description:
      'Track your ELVANY T-shirt or polo shirt order status and islandwide delivery progress across Sri Lanka using your order ID.',
    robots: 'index, follow',
  },
  '/search': {
    title: 'Search T-Shirts & Polo Shirts | ELVANY Sri Lanka',
    description: 'Search ELVANY T-shirts and polo shirts available online across Sri Lanka.',
    robots: 'noindex, follow',
  },
  '/return-policy': {
    title: 'Return & Refund Policy | ELVANY Sri Lanka',
    description:
      'Read ELVANY return, refund, and size exchange guidelines for orders placed on elvany.lk in Sri Lanka.',
    robots: 'index, follow',
  },
  '/privacy-policy': {
    title: 'Privacy Policy | ELVANY Sri Lanka',
    description:
      'Learn how ELVANY collects, uses, and protects your personal information on elvany.lk.',
    robots: 'index, follow',
  },
  '/terms-and-conditions': {
    title: 'Terms & Conditions | ELVANY Sri Lanka',
    description:
      'Review the terms and conditions governing purchases and services on ELVANY (elvany.lk).',
    robots: 'index, follow',
  },
};

const NOINDEX_PREFIXES = ['/admin', '/elvanyadmin', '/account', '/orders', '/checkout', '/order-review'];

function setMetaTag(selector, attrName, attrValue, content) {
  let tag = document.head.querySelector(selector);
  if (!tag) {
    tag = document.createElement('meta');
    tag.setAttribute(attrName, attrValue);
    document.head.appendChild(tag);
  }
  tag.setAttribute('content', content);
}

function setCanonical(href) {
  let link = document.head.querySelector('link[rel="canonical"]');
  if (!link) {
    link = document.createElement('link');
    link.setAttribute('rel', 'canonical');
    document.head.appendChild(link);
  }
  link.setAttribute('href', href);
}

function toAbsoluteUrl(url) {
  if (!url) return DEFAULT_IMAGE;
  if (/^https?:\/\//i.test(url)) return url;
  return `${SITE_URL}${url.startsWith('/') ? '' : '/'}${url}`;
}

export function SeoManager({ products = [] }) {
  const { pathname } = useLocation();

  useEffect(() => {
    const cleanPath = pathname !== '/' && pathname.endsWith('/') ? pathname.slice(0, -1) : pathname;
    const isNoindex = NOINDEX_PREFIXES.some((prefix) => cleanPath.startsWith(prefix));

    let title = ROUTE_META['/'].title;
    let description = ROUTE_META['/'].description;
    let robots = isNoindex ? 'noindex, nofollow' : 'index, follow';
    let canonical = `${SITE_URL}${cleanPath === '/' ? '/' : cleanPath}`;
    let ogType = 'website';
    let ogImage = DEFAULT_IMAGE;
    let productSchema = null;

    if (cleanPath.startsWith('/product/')) {
      const rawId = cleanPath.replace('/product/', '');
      let decodedId = rawId;
      try {
        decodedId = decodeURIComponent(rawId);
      } catch {
        // Keep raw value if decoding fails
      }

      const product = products.find(
        (p) =>
          String(p.id) === decodedId ||
          (p.slug && String(p.slug).toLowerCase() === decodedId.toLowerCase()) ||
          (p.title && p.title.toLowerCase() === decodedId.toLowerCase()) ||
          (p.name && p.name.toLowerCase() === decodedId.toLowerCase())
      );

      if (product) {
        const prodName = product.name || product.title || 'Luxury T-Shirt';
        const prodDesc = (product.description || product.subtitle || '').trim();
        const price = Number(product.priceLKR || product.price || product.base_price_lkr) || undefined;
        const primaryImg =
          (Array.isArray(product.images) && product.images[0]) || product.image || DEFAULT_IMAGE;
        const absImg = toAbsoluteUrl(primaryImg);
        const totalStock =
          product.totalStock !== undefined
            ? Number(product.totalStock)
            : product.inventory && typeof product.inventory === 'object'
              ? Object.values(product.inventory).reduce((sum, v) => sum + (Number(v) || 0), 0)
              : undefined;

        title = `${prodName} | ${SITE_NAME} Sri Lanka`;
        description = prodDesc
          ? prodDesc.slice(0, 155)
          : `Buy ${prodName} online in Sri Lanka at ELVANY. Premium T-shirts and polo shirts crafted for comfort with islandwide delivery.`;
        ogType = 'product';
        ogImage = absImg;
        canonical = `${SITE_URL}/product/${encodeURIComponent(product.slug || product.id)}`;

        productSchema = {
          '@context': 'https://schema.org',
          '@graph': [
            {
              '@type': 'Product',
              name: prodName,
              description,
              image: [absImg],
              brand: {
                '@type': 'Brand',
                name: SITE_NAME,
              },
              ...(product.sku ? { sku: String(product.sku) } : {}),
              ...(price
                ? {
                    offers: {
                      '@type': 'Offer',
                      url: canonical,
                      priceCurrency: 'LKR',
                      price: String(price),
                      availability:
                        totalStock === 0
                          ? 'https://schema.org/OutOfStock'
                          : 'https://schema.org/InStock',
                      itemCondition: 'https://schema.org/NewCondition',
                      seller: {
                        '@type': 'Organization',
                        name: SITE_NAME,
                      },
                    },
                  }
                : {}),
            },
            {
              '@type': 'BreadcrumbList',
              itemListElement: [
                {
                  '@type': 'ListItem',
                  position: 1,
                  name: 'Home',
                  item: `${SITE_URL}/`,
                },
                {
                  '@type': 'ListItem',
                  position: 2,
                  name: 'Collection',
                  item: `${SITE_URL}/collection`,
                },
                {
                  '@type': 'ListItem',
                  position: 3,
                  name: prodName,
                  item: canonical,
                },
              ],
            },
          ],
        };
      } else {
        title = `Product | ${SITE_NAME}`;
      }
    } else if (ROUTE_META[cleanPath]) {
      const meta = ROUTE_META[cleanPath];
      title = meta.title;
      description = meta.description;
      robots = meta.robots;
      if (meta.canonicalPath) {
        canonical = `${SITE_URL}${meta.canonicalPath}`;
      }
    } else if (isNoindex) {
      title = cleanPath.startsWith('/admin') || cleanPath.startsWith('/elvanyadmin')
        ? `Admin | ${SITE_NAME}`
        : `Account | ${SITE_NAME}`;
    }

    document.title = title;
    setMetaTag('meta[name="description"]', 'name', 'description', description);
    setMetaTag('meta[name="robots"]', 'name', 'robots', robots);
    setCanonical(canonical);

    setMetaTag('meta[property="og:type"]', 'property', 'og:type', ogType);
    setMetaTag('meta[property="og:site_name"]', 'property', 'og:site_name', SITE_NAME);
    setMetaTag('meta[property="og:title"]', 'property', 'og:title', title);
    setMetaTag('meta[property="og:description"]', 'property', 'og:description', description);
    setMetaTag('meta[property="og:url"]', 'property', 'og:url', canonical);
    setMetaTag('meta[property="og:image"]', 'property', 'og:image', ogImage);

    setMetaTag('meta[name="twitter:card"]', 'name', 'twitter:card', 'summary_large_image');
    setMetaTag('meta[name="twitter:title"]', 'name', 'twitter:title', title);
    setMetaTag('meta[name="twitter:description"]', 'name', 'twitter:description', description);
    setMetaTag('meta[name="twitter:image"]', 'name', 'twitter:image', ogImage);

    const existingSchema = document.head.querySelector('#elvany-product-schema');
    if (productSchema) {
      const script = existingSchema || document.createElement('script');
      script.id = 'elvany-product-schema';
      script.type = 'application/ld+json';
      script.textContent = JSON.stringify(productSchema);
      if (!existingSchema) {
        document.head.appendChild(script);
      }
    } else if (existingSchema) {
      existingSchema.remove();
    }
  }, [pathname, products]);

  return null;
}

export default SeoManager;
