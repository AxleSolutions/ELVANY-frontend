import { COURIER } from '../config/siteContent';
import React, { useState } from 'react';
import { Search, Copy, Check, ExternalLink, Filter, Truck, PackageCheck, Clock, Eye, Edit2, X, AlertTriangle, ChevronLeft, ChevronRight, Plus, RefreshCw } from 'lucide-react';
import { CreateOrderModal } from './components/CreateOrderModal';

const PAGE_SIZE_OPTIONS = [10, 20, 50];

// Builds the page-number bar: always shows first/last page, the current page and its
// neighbours, and collapses the gaps into ellipses, e.g. 1 … 4 5 6 … 12.
const getPageItems = (current, total) => {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);

  const items = [1];
  const start = Math.max(2, current - 1);
  const end = Math.min(total - 1, current + 1);

  if (start > 2) items.push('start-ellipsis');
  for (let page = start; page <= end; page++) items.push(page);
  if (end < total - 1) items.push('end-ellipsis');
  items.push(total);

  return items;
};

export const OrdersManager = ({ orders, products = [], offers = [], onUpdateOrderStatus, onViewOrder, onCreateOrder, onRefresh, isRefreshing = false }) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [copiedId, setCopiedId] = useState(null);
  const [pendingChange, setPendingChange] = useState(null); // { order, targetStatus, trackingNumber, isEditingTrackingOnly }
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [isCreateOpen, setIsCreateOpen] = useState(false);

  // After a successful create, clear the filters so the new order is visible at the top.
  const handleCreateSubmit = async (newOrder) => {
    await onCreateOrder(newOrder);
    setSearchQuery('');
    setStatusFilter('all');
    setCurrentPage(1);
  };

  const handleCopyReviewLink = (orderId, e) => {
    e.stopPropagation();
    const url = `${window.location.origin}/order-review/${orderId}`;
    navigator.clipboard.writeText(url);
    setCopiedId(orderId);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const slipsCount = orders.filter((o) => o.status === 'Pending Slip Verification' || (o.hasSlipAttached && o.status !== 'Payment Verified — Processing Dispatch' && o.status !== 'Delivered')).length;
  const pendingCount = orders.filter((o) =>
    o.status === 'Pending Slip Verification' ||
    o.status === 'Payment Verified — Processing Dispatch' ||
    o.status === 'Pending Confirmation' ||
    o.status === 'In Production' ||
    o.status === 'Order Confirmed (COD)' ||
    o.status?.includes('Pending') ||
    o.status?.includes('Processing') ||
    o.status?.includes('Confirmed')
  ).length;
  const shippedCount = orders.filter((o) =>
    o.status === 'Shipped (In Transit)' ||
    o.status === 'Packed & Inspected' ||
    o.status?.includes('Transit') ||
    o.status?.includes('Shipped')
  ).length;
  const deliveredCount = orders.filter((o) => o.status === 'Delivered').length;

  const formatOrderDateTime = (order) => {
    const raw = order.createdAt || order.created_at;
    let dateStr = order.orderDate || 'Recent';
    let timeStr = order.orderTime || '';

    if (raw) {
      try {
        const d = new Date(raw);
        if (!isNaN(d.getTime())) {
          dateStr = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
          timeStr = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true });
        }
      } catch { }
    }
    return { dateStr, timeStr };
  };

  const filteredOrders = orders.filter((order) => {
    const id = (order.orderId || '').toLowerCase();
    const name = (order.customerName || '').toLowerCase();
    const loc = (order.customerLocation || '').toLowerCase();
    const phone = (order.customerPhone || '').toLowerCase();
    const altPhone = (order.customerSecondaryPhone || order.deliveryAddress?.secondaryPhone || '').toLowerCase();
    const search = searchQuery.toLowerCase();

    const matchesSearch = id.includes(search) || name.includes(search) || loc.includes(search) || phone.includes(search) || altPhone.includes(search);
    if (!matchesSearch) return false;

    if (statusFilter === 'all') return true;
    if (statusFilter === 'slips') {
      return order.status === 'Pending Slip Verification' || (order.hasSlipAttached && order.status !== 'Payment Verified — Processing Dispatch' && order.status !== 'Delivered');
    }
    if (statusFilter === 'pending') {
      return order.status === 'Pending Slip Verification' ||
        order.status === 'Payment Verified — Processing Dispatch' ||
        order.status === 'Pending Confirmation' ||
        order.status === 'In Production' ||
        order.status === 'Order Confirmed (COD)' ||
        order.status?.includes('Pending') ||
        order.status?.includes('Processing') ||
        order.status?.includes('Confirmed');
    }
    if (statusFilter === 'shipped') {
      return order.status === 'Shipped (In Transit)' ||
        order.status === 'Packed & Inspected' ||
        order.status?.includes('Transit') ||
        order.status?.includes('Shipped');
    }
    if (statusFilter === 'delivered') {
      return order.status === 'Delivered';
    }
    return true;
  });

  // Pagination (client-side). The page is clamped so it stays valid when the list shrinks,
  // e.g. after an order's status changes and it no longer matches the current filter.
  const totalPages = Math.max(1, Math.ceil(filteredOrders.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const pageStartIndex = (safePage - 1) * pageSize;
  const pageEndIndex = Math.min(pageStartIndex + pageSize, filteredOrders.length);
  const paginatedOrders = filteredOrders.slice(pageStartIndex, pageEndIndex);
  const pageItems = getPageItems(safePage, totalPages);
  console.log(paginatedOrders)
  const goToPage = (page) => setCurrentPage(Math.min(Math.max(1, page), totalPages));

  const statuses = [
    'Pending Slip Verification',
    'Payment Verified — Processing Dispatch',
    'Pending Confirmation',
    'Pending Koko Payment',
    'In Production',
    'Packed & Inspected',
    'Shipped (In Transit)',
    'Delivered',
    'Slip Rejected — Awaiting New Receipt',
    'Cancelled'
  ];

  return (
    <div className="admin-view-container">

      {/* Top Action & Filter Bar */}
      <div className="admin-action-bar">
        <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', flexWrap: 'wrap', flex: 1 }}>
          <div className="admin-search-wrapper" style={{ maxWidth: '340px' }}>
            <Search size={15} className="admin-search-icon" />
            <input
              type="text"
              placeholder="Search by #ELV ID, client name, city..."
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setCurrentPage(1);
              }}
              className="admin-search-input"
            />
          </div>

          <div className="admin-filter-pills">
            <button
              type="button"
              className={`admin-filter-pill ${statusFilter === 'all' ? 'active' : ''}`}
              onClick={() => { setStatusFilter('all'); setCurrentPage(1); }}
            >
              All Orders ({orders.length})
            </button>
            <button
              type="button"
              className={`admin-filter-pill ${statusFilter === 'slips' ? 'active' : ''}`}
              onClick={() => { setStatusFilter('slips'); setCurrentPage(1); }}
              style={{
                borderColor: slipsCount > 0 ? 'var(--gold-bright)' : undefined,
                color: slipsCount > 0 ? 'var(--gold-bright)' : undefined
              }}
            >
              ⚡ Slip Approvals ({slipsCount})
            </button>
            <button
              type="button"
              className={`admin-filter-pill ${statusFilter === 'pending' ? 'active' : ''}`}
              onClick={() => { setStatusFilter('pending'); setCurrentPage(1); }}
            >
              Pending / Production ({pendingCount})
            </button>
            <button
              type="button"
              className={`admin-filter-pill ${statusFilter === 'shipped' ? 'active' : ''}`}
              onClick={() => { setStatusFilter('shipped'); setCurrentPage(1); }}
            >
              In Transit ({shippedCount})
            </button>
            <button
              type="button"
              className={`admin-filter-pill ${statusFilter === 'delivered' ? 'active' : ''}`}
              onClick={() => { setStatusFilter('delivered'); setCurrentPage(1); }}
            >
              Delivered ({deliveredCount})
            </button>
          </div>
        </div>

        {onRefresh && (
          <button
            type="button"
            className="btn-primary-gold"
            onClick={onRefresh}
            disabled={isRefreshing}
            style={{ padding: '0.6rem 1.1rem', fontSize: '0.76rem', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 6, opacity: isRefreshing ? 0.6 : 1 }}
          >
            <RefreshCw size={14} className={isRefreshing ? 'spin-animation' : undefined} />
            <span>{isRefreshing ? 'REFRESHING...' : 'REFRESH'}</span>
          </button>
        )}

        {onCreateOrder && (
          <button
            type="button"
            className="btn-primary-gold"
            onClick={() => setIsCreateOpen(true)}
            style={{ padding: '0.6rem 1.1rem', fontSize: '0.76rem', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 6 }}
          >
            <Plus size={14} />
            <span>CREATE ORDER</span>
          </button>
        )}
      </div>

      {/* Orders Table */}
      <div className="admin-card">
        <div className="admin-table-wrapper admin-table-scroll">
          <table className="admin-table">
            <thead>
              <tr>
                <th>ORDER PASSPORT</th>
                <th>CLIENT & LOCATION</th>
                <th>PARCEL CONTENTS</th>
                <th>AMOUNT (LKR)</th>
                <th>DISPATCH STATUS</th>
                <th>ACTIONS</th>
              </tr>
            </thead>
            <tbody>
              {filteredOrders.length === 0 ? (
                <tr>
                  <td colSpan="6" style={{ textAlign: 'center', padding: '3rem', color: 'var(--text-light-muted)' }}>
                    No client orders found matching this filter.
                  </td>
                </tr>
              ) : (
                paginatedOrders.map((order) => {
                  const total = order.totalLKR || order.items.reduce((a, b) => a + (b.priceLKR || 18500) * (b.quantity || 1), 0);

                  return (
                    <tr key={order.orderId}>
                      <td>
                        <strong className="admin-order-code">#{order.orderId}</strong>
                        {(() => {
                          const dt = formatOrderDateTime(order);
                          return (
                            <div className="admin-table-sub" style={{ marginTop: '2px' }}>
                              <div>{dt.dateStr}</div>
                              {dt.timeStr && (
                                <div style={{ display: 'inline-flex', alignItems: 'center', gap: '3px', color: '#c5a059', fontSize: '0.68rem', fontWeight: 600, marginTop: '1px' }}>
                                  <Clock size={10} />
                                  <span>{dt.timeStr}</span>
                                </div>
                              )}
                            </div>
                          );
                        })()}
                        <div style={{ fontSize: '0.68rem', color: 'var(--gold-primary)', marginTop: '2px' }}>
                          {order.paymentMethod || 'Mastercard'}
                        </div>
                      </td>

                      <td>
                        <div className="admin-client-name">{order.customerName}</div>
                        <div className="admin-table-sub">{order.customerLocation}</div>
                        <div style={{ fontSize: '0.72rem', color: 'var(--text-light-muted)' }}>
                          {order.customerPhone || 'N/A'}
                          {(order.customerSecondaryPhone || order.deliveryAddress?.secondaryPhone) && (
                            <div style={{ fontSize: '0.68rem', color: 'var(--gold-primary)', marginTop: '2px' }}>
                              Alt: {order.customerSecondaryPhone || order.deliveryAddress?.secondaryPhone}
                            </div>
                          )}
                        </div>
                      </td>

                      <td>
                        <div>
                          <span className="admin-item-count">
                            {order.items.length} {order.items.length === 1 ? 'Garment' : 'Garments'}
                          </span>
                          <div style={{ fontSize: '0.74rem', color: 'var(--text-light-secondary)', marginTop: '2px' }}>
                            {order.items[0]?.title ? order.items[0].title.substring(0, 26) + '...' : 'Heavyweight Tee'}
                          </div>
                        </div>
                      </td>

                      <td>
                        <div style={{ fontFamily: 'var(--font-display)', fontWeight: 600, color: 'var(--gold-bright)', fontSize: '0.95rem' }}>
                          LKR {total.toLocaleString()}
                        </div>
                        {order.voucherCode && (
                          <div style={{ fontSize: '0.68rem', color: 'var(--status-success-text)', fontWeight: 600, marginTop: '2px', display: 'flex', alignItems: 'center', gap: '3px' }}>
                            <span>🏷️ {order.voucherCode}</span>
                          </div>
                        )}
                      </td>

                      <td>
                        <select
                          value={order.status}
                          onChange={(e) => {
                            const nextStatus = e.target.value;
                            if (nextStatus !== order.status) {
                              setPendingChange({
                                order,
                                targetStatus: nextStatus,
                                trackingNumber: order.trackingNumber || order.tracking_number || '',
                                isEditingTrackingOnly: false
                              });
                            }
                          }}
                          className={`admin-table-status-select ${(order.status || '').toLowerCase().replace(/[^a-z]/g, '-')}`}
                        >
                          {statuses.map((s) => (
                            <option key={s} value={s}>{s}</option>
                          ))}
                        </select>

                        {/* SLPost Tracking Waybill Pill with Edit Capability */}
                        {(order.trackingNumber || order.tracking_number) ? (
                          <div style={{ marginTop: '5px', display: 'flex', alignItems: 'center', gap: '4px', flexWrap: 'wrap' }}>
                            <a
                              href={`${COURIER.trackingUrl}?tracking_number=${encodeURIComponent(order.trackingNumber || order.tracking_number)}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              style={{
                                fontSize: '0.68rem',
                                color: 'var(--gold-bright)',
                                textDecoration: 'none',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '4px',
                                backgroundColor: 'rgba(197, 160, 89, 0.12)',
                                padding: '2px 7px',
                                borderRadius: '2px',
                                border: '1px solid var(--gold-border)',
                                fontFamily: 'monospace',
                                fontWeight: 700
                              }}
                              title={`Click to track live on ${COURIER.name}`}
                              onClick={(e) => e.stopPropagation()}
                            >
                              <Truck size={11} />
                              <span>{order.trackingNumber || order.tracking_number}</span>
                              <ExternalLink size={9} />
                            </a>

                            <button
                              type="button"
                              onClick={() => setPendingChange({
                                order,
                                targetStatus: order.status,
                                trackingNumber: order.trackingNumber || order.tracking_number || '',
                                isEditingTrackingOnly: true
                              })}
                              style={{
                                background: '#fbf9f5',
                                border: '1px solid #d5cec2',
                                color: '#121316',
                                borderRadius: '2px',
                                padding: '2px 5px',
                                fontSize: '0.65rem',
                                cursor: 'pointer',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '2px'
                              }}
                              title={`Edit / Change ${COURIER.name} Tracking Number`}
                            >
                              <Edit2 size={10} />
                              <span>Edit</span>
                            </button>
                          </div>
                        ) : (order.status === 'Payment Verified — Processing Dispatch' || order.status === 'Shipped (In Transit)') ? (
                          <div style={{ marginTop: '4px' }}>
                            <button
                              type="button"
                              onClick={() => setPendingChange({
                                order,
                                targetStatus: order.status === 'Payment Verified — Processing Dispatch' ? 'Shipped (In Transit)' : order.status,
                                trackingNumber: '',
                                isEditingTrackingOnly: false
                              })}
                              style={{
                                fontSize: '0.66rem',
                                color: 'var(--gold-bright)',
                                background: 'none',
                                border: '1px dashed var(--gold-border)',
                                padding: '2px 7px',
                                borderRadius: '2px',
                                cursor: 'pointer',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '4px'
                              }}
                              title={`Attach ${COURIER.name} Waybill tracking number`}
                            >
                              <Truck size={10} />
                              <span>+ {COURIER.name} Waybill</span>
                            </button>
                          </div>
                        ) : null}
                      </td>

                      <td>
                        <button
                          type="button"
                          className="admin-action-btn"
                          onClick={() => onViewOrder(order)}
                          title="Inspect Order Passport & Dispatch WhatsApp Notice"
                        >
                          <Eye size={13} />
                          <span>Inspect</span>
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Footer */}
        <div className="admin-pagination">
          <div className="admin-pagination-info">
            <span>
              {filteredOrders.length === 0
                ? 'No orders to show'
                : `Showing ${pageStartIndex + 1}–${pageEndIndex} of ${filteredOrders.length}`}
            </span>
            <label className="admin-pagination-size">
              <span>Rows per page</span>
              <select
                value={pageSize}
                onChange={(e) => {
                  setPageSize(Number(e.target.value));
                  setCurrentPage(1);
                }}
              >
                {PAGE_SIZE_OPTIONS.map((size) => (
                  <option key={size} value={size}>{size}</option>
                ))}
              </select>
            </label>
          </div>

          {totalPages > 1 && (
            <nav className="admin-pagination-controls" aria-label="Orders pages">
              <button
                type="button"
                className="admin-page-btn"
                onClick={() => goToPage(safePage - 1)}
                disabled={safePage === 1}
                aria-label="Previous page"
              >
                <ChevronLeft size={14} />
                <span className="admin-page-label">Prev</span>
              </button>

              {pageItems.map((item) =>
                typeof item === 'number' ? (
                  <button
                    key={item}
                    type="button"
                    className={`admin-page-btn ${item === safePage ? 'active' : ''}`}
                    onClick={() => goToPage(item)}
                    aria-current={item === safePage ? 'page' : undefined}
                    aria-label={`Page ${item}`}
                  >
                    {item}
                  </button>
                ) : (
                  <span key={item} className="admin-page-ellipsis" aria-hidden="true">…</span>
                )
              )}

              <button
                type="button"
                className="admin-page-btn"
                onClick={() => goToPage(safePage + 1)}
                disabled={safePage === totalPages}
                aria-label="Next page"
              >
                <span className="admin-page-label">Next</span>
                <ChevronRight size={14} />
              </button>
            </nav>
          )}
        </div>
      </div>

      {/* Manual Order Creation */}
      {isCreateOpen && (
        <CreateOrderModal
          products={products}
          offers={offers}
          existingOrderIds={orders.map((o) => o.orderId)}
          onClose={() => setIsCreateOpen(false)}
          onSubmit={handleCreateSubmit}
        />
      )}

      {/* Luxury Status Change & Tracking Confirmation Modal */}
      {pendingChange && (
        <div
          className="modal-backdrop"
          onClick={() => setPendingChange(null)}
          style={{ zIndex: 10001, padding: '1.2rem', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
        >
          <div
            className="admin-dialog"
            onClick={(e) => e.stopPropagation()}
            style={{
              maxWidth: '460px',
              width: '100%',
              backgroundColor: '#ffffff',
              border: '1px solid var(--border-dark)',
              borderRadius: '3px',
              padding: '2rem 1.8rem',
              boxShadow: '0 20px 45px -10px rgba(0,0,0,0.15)'
            }}
          >
            {/* Modal Header */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.2rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Truck size={18} color="var(--gold-bright)" />
                <h3 style={{ fontSize: '1.1rem', color: '#121316', margin: 0, fontWeight: 600 }}>
                  {pendingChange.isEditingTrackingOnly ? `Edit ${COURIER.name} Tracking Number` : 'Confirm Order Status Change'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setPendingChange(null)}
                className="admin-close-btn"
                style={{ padding: '4px' }}
              >
                <X size={18} />
              </button>
            </div>

            {/* Order Brief */}
            <div style={{ backgroundColor: '#fbf9f5', padding: '0.8rem 1rem', borderRadius: '2px', marginBottom: '1.2rem', border: '1px solid var(--border-dark)' }}>
              <div style={{ fontSize: '0.74rem', color: 'var(--text-light-muted)', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: '2px' }}>
                TARGET ORDER
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontFamily: 'var(--font-serif)', fontSize: '1.1rem', color: 'var(--gold-bright)', fontWeight: 600 }}>
                  #{pendingChange.order.orderId}
                </span>
                <span style={{ fontSize: '0.82rem', color: '#121316', fontWeight: 600 }}>
                  {pendingChange.order.customerName}
                </span>
              </div>
            </div>

            {/* Status Transition (if changing status) */}
            {!pendingChange.isEditingTrackingOnly && (
              <div style={{ marginBottom: '1.2rem' }}>
                <label style={{ display: 'block', fontSize: '0.72rem', color: 'var(--text-light-secondary)', marginBottom: '0.4rem', letterSpacing: '0.06em' }}>
                  STATUS TRANSITION
                </label>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', fontSize: '0.82rem', flexWrap: 'wrap' }}>
                  <span style={{ color: 'var(--text-light-muted)', textDecoration: 'line-through' }}>
                    {pendingChange.order.status}
                  </span>
                  <span style={{ color: 'var(--gold-bright)', fontWeight: 700 }}>➔</span>
                  <span style={{ color: '#121316', fontWeight: 700, backgroundColor: 'rgba(143, 111, 50, 0.1)', padding: '2px 8px', borderRadius: '2px', border: '1px solid var(--gold-border)' }}>
                    {pendingChange.targetStatus}
                  </span>
                </div>
              </div>
            )}

            {/* Conditional SLPost Waybill Input */}
            {(pendingChange.isEditingTrackingOnly || pendingChange.targetStatus === 'Shipped (In Transit)' || pendingChange.trackingNumber) && (
              <div style={{ marginBottom: '1.5rem' }}>
                <label style={{ display: 'block', fontSize: '0.72rem', color: 'var(--gold-bright)', marginBottom: '0.4rem', letterSpacing: '0.06em', fontWeight: 600 }}>
                  {COURIER.upperName} WAYBILL / TRACKING NUMBER
                </label>
                <input
                  type="text"
                  value={pendingChange.trackingNumber}
                  onChange={(e) => setPendingChange(prev => ({ ...prev, trackingNumber: e.target.value }))}
                  placeholder="e.g. CPK1088294 or 12345"
                  className="admin-input"
                  style={{
                    width: '100%',
                    fontFamily: 'monospace',
                    fontSize: '0.9rem',
                    letterSpacing: '0.06em',
                    fontWeight: 600,
                    backgroundColor: '#ffffff',
                    color: '#121316',
                    border: '1px solid #d5cec2'
                  }}
                  autoFocus
                />
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '6px' }}>
                  <span style={{ fontSize: '0.7rem', color: 'var(--text-light-muted)' }}>
                    Auto-searched on <strong style={{ color: '#121316' }}>{COURIER.trackingHost}</strong> by the customer.
                  </span>
                  {pendingChange.trackingNumber && (
                    <button
                      type="button"
                      onClick={() => setPendingChange(prev => ({ ...prev, trackingNumber: '' }))}
                      style={{ background: 'none', border: 'none', color: '#ef4444', fontSize: '0.68rem', cursor: 'pointer', textDecoration: 'underline' }}
                    >
                      Clear tracking
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Action Buttons */}
            <div style={{ display: 'flex', gap: '0.8rem', justifyContent: 'flex-end' }}>
              <button
                type="button"
                className="btn-secondary-outline"
                onClick={() => setPendingChange(null)}
                style={{ padding: '0.65rem 1.2rem', fontSize: '0.76rem' }}
              >
                CANCEL
              </button>

              <button
                type="button"
                className="btn-primary-gold"
                onClick={() => {
                  const finalTracking = pendingChange.trackingNumber !== undefined ? pendingChange.trackingNumber.trim() : null;
                  onUpdateOrderStatus(pendingChange.order.orderId, pendingChange.targetStatus, finalTracking);
                  setPendingChange(null);
                }}
                style={{ padding: '0.65rem 1.4rem', fontSize: '0.76rem', fontWeight: 700 }}
              >
                <Check size={14} />
                <span>CONFIRM & SAVE</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};


