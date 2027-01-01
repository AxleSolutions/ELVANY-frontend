import React, { useState, useEffect, useRef } from 'react';
import { Search, Bell, Menu, X } from 'lucide-react';

// Order statuses that no longer need any action from the atelier desk.
const CLOSED_ORDER_STATUSES = ['Delivered', 'Cancelled'];

// IDs of alerts the admin has already seen (opened the panel after they appeared).
const SEEN_NOTIFICATIONS_KEY = 'elvany_admin_seen_notifications';
const MAX_SEEN_NOTIFICATIONS = 300;

const readSeenIds = () => {
  try {
    return new Set(JSON.parse(localStorage.getItem(SEEN_NOTIFICATIONS_KEY) || '[]'));
  } catch {
    return new Set();
  }
};

export const AdminHeader = ({
  onToggleSidebar,
  activeTab,
  globalSearch,
  onSearchChange,
  onNavigate,
  orders = [],
  reviews = [],
  products = [],
  restockRequests = []
}) => {
  const [showNotifications, setShowNotifications] = useState(false);
  const [seenIds, setSeenIds] = useState(readSeenIds);
  const notificationsRef = useRef(null);

  // Close the dropdown on Escape or on any click outside it.
  useEffect(() => {
    if (!showNotifications) return undefined;

    const handlePointerDown = (event) => {
      if (notificationsRef.current && !notificationsRef.current.contains(event.target)) {
        setShowNotifications(false);
      }
    };
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') setShowNotifications(false);
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [showNotifications]);

  // Compute live notifications from database state. Each one knows which admin tab it leads to.
  const liveNotifications = [];

  // 1. Pending restock requests
  restockRequests
    .filter(r => (r.status || '').includes('Pending'))
    .slice(0, 3)
    .forEach(r => {
      liveNotifications.push({
        id: `rst-${r.id}`,
        type: 'Demand',
        tab: 'restockRequests',
        title: 'Garment re-issue demand',
        desc: `${r.customerName} requested restock for ${r.productTitle} (${r.variantColor}, Size ${r.sizeCode}).`,
        time: r.createdAt ? new Date(r.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : 'Recent',
        unread: true
      });
    });

  // 2. Orders waiting for verification (open orders with a slip or pending verification status)
  orders
    .filter(o => !CLOSED_ORDER_STATUSES.includes(o.status) && (o.status === 'Pending Verification' || o.hasSlipAttached))
    .slice(0, 3)
    .forEach(o => {
      liveNotifications.push({
        id: `ord-${o.orderId}`,
        type: 'Order',
        tab: 'orders',
        title: `Order #${o.orderId} needs verification`,
        desc: `${o.customerName} placed an order in ${o.customerLocation}.`,
        time: o.orderDate || 'Recent',
        unread: true
      });
    });

  // 3. Reviews waiting for moderation
  reviews
    .filter(r => r.status === 'Pending')
    .slice(0, 2)
    .forEach(r => {
      liveNotifications.push({
        id: `rev-${r.id}`,
        type: 'Review',
        tab: 'reviews',
        title: 'Evaluation waiting for moderation',
        desc: `${r.customerName} submitted a ${r.rating}★ rating for ${r.productTitle}.`,
        time: r.date || 'Recent',
        unread: true
      });
    });

  // 4. Low stock alerts (< 25 units)
  products
    .filter(p => {
      if (!p.inventory) return false;
      const total = Object.values(p.inventory).reduce((a, b) => a + (Number(b) || 0), 0);
      return total < 25;
    })
    .slice(0, 2)
    .forEach(p => {
      liveNotifications.push({
        id: `stock-${p.id}`,
        type: 'Stock',
        tab: 'products',
        title: 'Low inventory',
        desc: `${p.title} has few units left across sizes.`,
        time: 'Stock check',
        unread: false
      });
    });

  // Alerts that need action (used for the panel text) and alerts not yet seen (used for the badge).
  const attentionCount = liveNotifications.filter(n => n.unread).length;
  const isUnseen = (n) => n.unread && !seenIds.has(n.id);
  const notificationsCount = liveNotifications.filter(isUnseen).length;

  // Opening the panel marks everything currently listed as seen, so the badge clears.
  const toggleNotifications = () => {
    if (!showNotifications) {
      const next = new Set([...seenIds, ...liveNotifications.map(n => n.id)]);
      const trimmed = [...next].slice(-MAX_SEEN_NOTIFICATIONS);
      localStorage.setItem(SEEN_NOTIFICATIONS_KEY, JSON.stringify(trimmed));
      setSeenIds(new Set(trimmed));
    }
    setShowNotifications(!showNotifications);
  };

  const handleNotificationClick = (notification) => {
    setShowNotifications(false);
    if (onNavigate) onNavigate(notification.tab);
  };

  const getPageTitle = () => {
    switch (activeTab) {
      case 'dashboard': return 'Executive Overview';
      case 'offers': return 'Privileges & Promotional Offers';
      case 'vouchers': return 'Single-Use Vouchers & Gift Cards Registry';
      case 'emailStudio': return 'Promotional Email & Client Broadcast Studio';
      case 'products': return 'Garments & Stock Inventory';
      case 'orders': return 'Client Orders & VIP Dispatch Hub';
      case 'reviews': return 'Client Evaluations & Moderation';
      case 'customers': return 'Private Client Registry & CRM';
      case 'restockRequests': return 'Garment Re-Issue Demand Hub';
      case 'storeConfig': return 'Store Configuration';
      case 'admins': return 'Admin Access';
      case 'settings': return 'Brand & Concierge Settings';
      default: return 'Atelier Backoffice';
    }
  };

  return (
    <header className="admin-header">
      <div className="admin-header-left">
        <button
          type="button"
          className="admin-menu-toggle"
          onClick={onToggleSidebar}
          aria-label="Toggle Sidebar"
        >
          <Menu size={19} />
        </button>

        <div>
          <div className="admin-breadcrumb-top">ELVANY</div>
          <h1 className="admin-header-title">{getPageTitle()}</h1>
        </div>
      </div>

      <div className="admin-header-right">
        {/* Global Search Bar */}
        <div className="admin-search-wrapper">
          <Search size={15} className="admin-search-icon" />
          <input
            type="text"
            placeholder="Search orders, SKU, clients, fabric GSM..."
            value={globalSearch}
            onChange={(e) => onSearchChange(e.target.value)}
            className="admin-search-input"
          />
        </div>

        {/* Notifications Dropdown */}
        <div ref={notificationsRef} style={{ position: 'relative' }}>
          <button
            type="button"
            className="admin-header-icon-btn"
            onClick={toggleNotifications}
            aria-label={`Notifications: ${notificationsCount} need attention`}
            aria-expanded={showNotifications}
            title="Notifications & Alerts"
          >
            <Bell size={17} />
            {notificationsCount > 0 && (
              <span className="admin-notification-badge">{notificationsCount}</span>
            )}
          </button>

          {showNotifications && (
            <div className="admin-notifications-dropdown" role="dialog" aria-label="Notifications">
              <div className="admin-notifications-header">
                <div>
                  <div style={{ fontWeight: 700, fontSize: '0.85rem', color: '#121316' }}>Notifications</div>
                  <div style={{ fontSize: '0.7rem', color: 'var(--text-light-muted)', marginTop: '2px' }}>
                    {attentionCount > 0
                      ? `${attentionCount} item${attentionCount === 1 ? '' : 's'} need your attention`
                      : 'Nothing needs your attention'}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowNotifications(false)}
                  aria-label="Close notifications"
                  className="admin-notifications-close"
                >
                  <X size={16} />
                </button>
              </div>

              <div className="admin-notifications-list">
                {liveNotifications.length === 0 ? (
                  <div style={{ padding: '1.5rem 1rem', textAlign: 'center', color: 'var(--text-light-muted)', fontSize: '0.8rem' }}>
                    ✓ All atelier operations are up to date.
                  </div>
                ) : (
                  liveNotifications.map((n) => (
                    <button
                      key={n.id}
                      type="button"
                      className={`admin-notification-item ${isUnseen(n) ? 'unread' : ''}`}
                      onClick={() => handleNotificationClick(n)}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', marginBottom: '3px' }}>
                        <span className="admin-notification-type">{n.type}</span>
                        <span style={{ fontSize: '0.68rem', color: 'var(--text-light-muted)' }}>{n.time}</span>
                      </div>
                      <strong style={{ display: 'block', fontSize: '0.8rem', color: '#121316', marginBottom: '2px' }}>{n.title}</strong>
                      <p style={{ fontSize: '0.74rem', color: 'var(--text-light-secondary)', margin: 0, lineHeight: 1.4 }}>
                        {n.desc}
                      </p>
                    </button>
                  ))
                )}
              </div>
            </div>
          )}
        </div>

        {/* Admin Profile Pill */}
        <div className="admin-profile-pill">
          <div className="admin-profile-avatar">
            A
          </div>
          <div className="admin-profile-info hide-mobile">
            <div className="admin-profile-name">Atelier Master</div>
            <div className="admin-profile-role">Super Admin</div>
          </div>
        </div>
      </div>
    </header>
  );
};
