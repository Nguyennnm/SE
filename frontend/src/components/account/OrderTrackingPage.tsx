import { useEffect, useState } from 'react';
import { getMyOrders, getOrderDetail, type TrackedOrder, type TrackedOrderSummary } from '../../services/orderApi';
import { AccountShell, Notice, dateTime, money } from './ui';
import { getSessionUser } from '../../services/session';
import './account.css';

const statusLabel = (status: string) => ({
  pending: 'Chờ xác nhận',
  confirmed: 'Đã xác nhận',
  completed: 'Hoàn tất',
  cancelled: 'Đã hủy',
}[status] ?? status);

const paymentLabel = (status: string) => ({
  not_required: 'Không cần thanh toán',
  pending: 'Đang chờ thanh toán',
  paid: 'Đã thanh toán',
  failed: 'Thanh toán thất bại',
  cancelled: 'Đã hủy thanh toán',
  unverified: 'Chưa xác minh',
}[status] ?? status);

export function OrderTrackingPage({ orderCode, historyMode = false }: { orderCode?: string; historyMode?: boolean }) {
  const [orders, setOrders] = useState<TrackedOrderSummary[]>([]);
  const [detail, setDetail] = useState<TrackedOrder | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    if (!getSessionUser()) {
      window.location.hash = '#/dang-nhap?thong-bao=het-phien';
      return;
    }
    setLoading(true);
    setError('');
    const load = orderCode
      ? getOrderDetail(orderCode).then(setDetail)
      : getMyOrders().then(setOrders);
    load.catch(err => setError(err instanceof Error ? err.message : 'Không tải được dữ liệu đơn hàng.'))
      .finally(() => setLoading(false));
  }, [orderCode, retry]);

  return <AccountShell wide>
    <section className="acc-card acc-card-orders" aria-labelledby="orders-title">
      <h1 id="orders-title">{orderCode
        ? historyMode ? 'Chi tiết lịch sử mua hàng' : 'Chi tiết đơn hàng'
        : historyMode ? 'Lịch sử mua hàng' : 'Đơn hàng của tôi'}</h1>
      <p className="acc-sub">{orderCode
        ? 'Thông tin đơn hàng, thanh toán và hóa đơn.'
        : 'Xem các đơn hàng đã đặt và thông tin giao dịch liên quan.'}</p>
      {loading ? <div className="acc-loading" role="status">Đang tải...</div> : error ? <Notice kind="error">
        {error} <button className="acc-link" onClick={() => setRetry(value => value + 1)}>Thử lại</button>
      </Notice> : orderCode ? detail ? <>
        <div className="order-detail-head">
          <div><small>Mã đơn hàng</small><b>{detail.orderCode}</b></div>
          <span className={`order-status order-status-${detail.status}`}>{statusLabel(detail.status)}</span>
        </div>
        <dl className="order-detail-info">
          <dt>Thời gian đặt hàng</dt><dd>{dateTime(detail.createdAt)}</dd>
          <dt>Người nhận</dt><dd>{detail.fullName}</dd>
          <dt>Số điện thoại</dt><dd>{detail.phone}</dd>
          <dt>Địa chỉ giao hàng</dt><dd>{detail.shippingAddress}</dd>
          <dt>Thanh toán</dt><dd>{detail.paymentMethod === 'cod' ? 'COD' : 'Sandbox'} · {paymentLabel(detail.paymentStatus)}</dd>
        </dl>
        <h2 className="order-section-title">Giao dịch thanh toán</h2>
        {detail.paymentTransactions.length ? <div className="order-items">
          {detail.paymentTransactions.map(transaction => <div className="order-item order-payment-item" key={transaction.transactionCode}>
            <div><b>{transaction.transactionCode}</b><small>{dateTime(transaction.createdAt)}</small></div>
            <span className={`order-status order-status-${transaction.status}`}>{paymentLabel(transaction.status)}</span>
            <strong>{money(transaction.amount)}</strong>
          </div>)}
        </div> : <p className="order-no-invoice">Chưa có giao dịch thanh toán trực tuyến cho đơn hàng này.</p>}
        <h2 className="order-section-title">Hóa đơn</h2>
        <p className="order-no-invoice">Chưa có hóa đơn điện tử cho đơn hàng này.</p>
        <h2 className="order-section-title">Sản phẩm</h2>
        <div className="order-items">
          {detail.items.map(item => <div className="order-item" key={item.sku}>
            <div><b>{item.name}</b><small>SKU: {item.sku}</small></div>
            <span>x{item.quantity}</span>
            <strong>{money(item.quantity * item.unitPrice)}</strong>
          </div>)}
        </div>
        <div className="order-totals">
          <div><span>Tạm tính</span><b>{money(detail.subtotal)}</b></div>
          {detail.discount > 0 && <div><span>Giảm giá</span><b>-{money(detail.discount)}</b></div>}
          <div className="order-total"><span>Tổng tiền</span><strong>{money(detail.total)}</strong></div>
        </div>
        <h2 className="order-section-title">Tiến trình đơn hàng</h2>
        <ol className="order-history">
          {detail.history.length ? detail.history.map((entry, index) => <li key={`${entry.status}-${entry.createdAt}-${index}`}>
            <span className="order-history-dot"/>
            <div><b>{statusLabel(entry.status)}</b>{entry.note && <p>{entry.note}</p>}<small>{dateTime(entry.createdAt)}</small></div>
          </li>) : <li><span className="order-history-dot"/><div><b>{statusLabel(detail.status)}</b><small>{dateTime(detail.createdAt)}</small></div></li>}
        </ol>
        <a className="acc-primary order-back" href={historyMode ? '#/lich-su-mua-hang' : '#/don-hang'}>← Quay lại danh sách</a>
      </> : null : orders.length ? <div className="order-list">
        {orders.map(order => <a className="order-card" key={order.orderCode} href={`#/${historyMode ? 'lich-su-mua-hang' : 'don-hang'}/${encodeURIComponent(order.orderCode)}`}>
          <div><small>Mã đơn</small><b>{order.orderCode}</b><span>{dateTime(order.createdAt)} · {order.itemCount} sản phẩm</span></div>
          <div className="order-card-status"><span className={`order-status order-status-${order.status}`}>{statusLabel(order.status)}</span><small>{paymentLabel(order.paymentStatus)}</small></div>
          <strong>{money(order.total)}</strong>
        </a>)}
      </div> : <Notice kind="info">Bạn chưa có lịch sử mua hàng. Hãy mua sắm và đặt hàng để xem thông tin tại đây.</Notice>}
    </section>
  </AccountShell>;
}
