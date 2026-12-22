import { useEffect, useState } from 'react';
import { ApiError } from '../services/apiClient';
import {
  applyCartCoupon,
  clearCart,
  getCart,
  removeCartCoupon,
  removeCartItem,
  setCartItemQuantity,
  type Cart,
  type CartItem,
} from '../services/cartApi';
import { Icon } from './Icon';
import { ProductImage } from './ProductImage';
import { getSessionUser } from '../services/session';
import {
  checkout,
  getSandboxPaymentStatus,
  startSandboxPayment,
  startVnpayPayment,
  submitSandboxPayment,
  type CheckoutOrder,
  type SandboxPaymentStart,
  type PaymentStatus,
} from '../services/orderApi';
import '../cart.css';
import '../cart-design.css';

const money = (value: number | null) => value == null
  ? 'Chưa có giá'
  : `${new Intl.NumberFormat('vi-VN').format(value)}₫`;

const shortProductName = (name: string) => {
  const withoutCategory = name.replace(
    /^\s*(?:#\s*)?(?:Điện thoại di động|Điện thoại|Máy tính bảng|Laptop)\s+/i,
    '',
  );
  const modelName = withoutCategory
    .split(/\s+(?:\d+(?:GB|TB)\b|\dG\b)/i)[0]
    .split(/\s[-–—]\s|\s*\(/)[0]
    .trim();

  return modelName || withoutCategory.trim();
};

const quantityValidationMessage = (item: CartItem, value: string) => {
  if (!/^\d+$/.test(value) || !Number.isSafeInteger(Number(value)) || Number(value) < 1) {
    return 'Số lượng phải là số nguyên dương.';
  }
  if (Number(value) > item.availableStock) return `Chỉ còn ${item.availableStock} sản phẩm.`;
  return '';
};

export function CartPage({ token, refreshKey, onCountChange, onContinueShopping, onOpenProduct }: {
  token: string;
  refreshKey?: number;
  onCountChange: (count: number) => void;
  onContinueShopping: () => void;
  onOpenProduct: (productId: string, sku: string) => void;
}) {
  const [cart, setCart] = useState<Cart>({
    items: [], itemCount: 0, subtotal: 0, couponCode: null, couponError: null, discount: 0, total: 0,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [couponError, setCouponError] = useState('');
  const [couponDraft, setCouponDraft] = useState('');
  const [quantityDrafts, setQuantityDrafts] = useState<Record<string, string>>({});
  const [selectedSkus, setSelectedSkus] = useState<string[] | null>(null);
  const [checkoutNotice, setCheckoutNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [retry, setRetry] = useState(0);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [checkoutError, setCheckoutError] = useState('');
  const [checkoutResult, setCheckoutResult] = useState<CheckoutOrder | null>(null);
  const [sandboxStart, setSandboxStart] = useState<SandboxPaymentStart | null>(null);
  const [paymentStatus, setPaymentStatus] = useState<PaymentStatus | null>(null);
  const [paymentError, setPaymentError] = useState('');
  const [requestKey, setRequestKey] = useState('');
  const sessionUser = getSessionUser();
  const [delivery, setDelivery] = useState({
    fullName: sessionUser?.fullName ?? '',
    phone: sessionUser?.phone ?? '',
    address: sessionUser?.address ?? '',
    paymentMethod: 'cod' as 'cod' | 'vnpay',
  });

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    getCart(token, controller.signal)
      .then(next => {
        if (controller.signal.aborted) return;
        setCart(next);
        setCouponDraft(next.couponCode ?? '');
        setCouponError(next.couponError ?? '');
        setQuantityDrafts({});
        onCountChange(next.itemCount);
      })
      .catch(err => {
        if (!controller.signal.aborted) {
          setError(err instanceof Error ? err.message : 'Không tải được giỏ hàng.');
        }
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [token, retry, refreshKey, onCountChange]);

  const applyCart = (next: Cart) => {
    setCart(next);
    setCouponDraft(next.couponCode ?? '');
    setCouponError(next.couponError ?? '');
    setQuantityDrafts({});
    setError('');
    setCouponError('');
    onCountChange(next.itemCount);
  };

  const mutate = async (action: () => Promise<Cart>, message = 'Không lưu được giỏ hàng, vui lòng thử lại.') => {
    setBusy(true);
    setError('');
    try { applyCart(await action()); }
    catch (err) {
      setError(err instanceof ApiError ? err.message : err instanceof Error ? err.message : message);
    } finally { setBusy(false); }
  };

  const removeItem = (sku: string) => mutate(() => removeCartItem(token, sku));

  const changeQuantity = (item: CartItem, quantity: number) => {
    setQuantityDrafts(current => ({ ...current, [item.sku]: String(quantity) }));
    void mutate(() => setCartItemQuantity(token, item.sku, quantity));
  };

  const commitQuantity = (item: CartItem) => {
    const draft = quantityDrafts[item.sku];
    if (draft === undefined) return;
    if (quantityValidationMessage(item, draft)) return;
    const quantity = Number(draft);
    if (quantity !== item.quantity) changeQuantity(item, quantity);
    else setQuantityDrafts(current => {
      const next = { ...current };
      delete next[item.sku];
      return next;
    });
  };

  const empty = () => mutate(() => clearCart(token));

  const confirmChanges = async () => {
    setBusy(true);
    setError('');
    let latest = cart;
    let unresolved = false;
    try {
      for (const item of cart.items) {
        if (!item.priceChanged && item.quantity <= item.availableStock) continue;
        if (item.unitPrice == null || item.availableStock < 1) {
          unresolved = true;
          continue;
        }
        latest = await setCartItemQuantity(token, item.sku, Math.min(item.quantity, item.availableStock));
        setCart(latest);
        onCountChange(latest.itemCount);
      }
      applyCart(latest);
      if (unresolved) setError('Một số sản phẩm đã hết hàng hoặc chưa có giá. Hãy xóa sản phẩm đó khỏi giỏ.');
    } catch (err) {
      setCart(latest);
      onCountChange(latest.itemCount);
      setError(err instanceof ApiError ? err.message : err instanceof Error ? err.message : 'Không xác nhận được thay đổi.');
    } finally { setBusy(false); }
  };

  const applyCoupon = async () => {
    setBusy(true);
    setCouponError('');
    try { applyCart(await applyCartCoupon(token, couponDraft)); }
    catch (err) { setCouponError(err instanceof Error ? err.message : 'Không áp dụng được mã giảm giá.'); }
    finally { setBusy(false); }
  };

  const clearCoupon = () => mutate(() => removeCartCoupon(token));

  const selectedItems = selectedSkus === null
    ? cart.items
    : cart.items.filter(item => selectedSkus.includes(item.sku));
  const allItemsSelected = cart.items.length > 0 && selectedItems.length === cart.items.length;
  const selectedSubtotal = selectedItems.reduce((sum, item) => sum + (item.unitPrice ?? 0) * item.quantity, 0);
  const selectedDiscount = allItemsSelected ? cart.discount : 0;
  const selectedTotal = Math.max(0, selectedSubtotal - selectedDiscount);
  const selectedQuantity = selectedItems.reduce((count, item) => count + item.quantity, 0);

  const toggleItemSelection = (sku: string, checked: boolean) => {
    setSelectedSkus(current => {
      const selected = new Set(current ?? cart.items.map(item => item.sku));
      if (checked) selected.add(sku);
      else selected.delete(sku);
      return selected.size === cart.items.length ? null : [...selected];
    });
  };

  const openCheckout = () => {
    if (!selectedItems.length) {
      setCheckoutNotice('Vui lòng chọn ít nhất một sản phẩm để thanh toán.');
      return;
    }
    if (!sessionUser) {
      sessionStorage.setItem('techstore-login-return', '#/gio-hang');
      window.location.hash = '#/dang-nhap';
      return;
    }
    setRequestKey(window.crypto.randomUUID().replaceAll('-', '').slice(0, 32));
    setCheckoutError('');
    setCheckoutOpen(true);
  };

  const submitCheckout = async () => {
    setBusy(true);
    setCheckoutError('');
    try {
      if (!delivery.fullName.trim() || !delivery.phone.trim() || !delivery.address.trim()) {
        throw new Error('Vui lòng nhập đầy đủ họ tên, số điện thoại và địa chỉ nhận hàng.');
      }
      const result = await checkout(token, {
        requestKey,
        fullName: delivery.fullName,
        phone: delivery.phone,
        address: delivery.address,
        paymentMethod: delivery.paymentMethod,
        couponCode: cart.couponCode,
        confirmedItems: selectedItems.map(item => ({
          sku: item.sku,
          quantity: item.quantity,
          unitPrice: item.unitPrice ?? 0,
        })),
      });
      setCheckoutResult(result.order);
      setCheckoutOpen(false);
      setSelectedSkus(null);
      const emptyCart = await getCart(token);
      applyCart(emptyCart);
    } catch (err) {
      setCheckoutError(err instanceof ApiError ? err.message : err instanceof Error ? err.message : 'Không thể tạo đơn hàng.');
    } finally {
      setBusy(false);
    }
  };

  const startSandbox = async () => {
    if (!checkoutResult) return;
    setBusy(true);
    setPaymentError('');
    try {
      const start = await startSandboxPayment(checkoutResult.orderCode);
      setSandboxStart(start);
      setPaymentStatus(await getSandboxPaymentStatus(checkoutResult.orderCode));
    } catch (err) {
      setPaymentError(err instanceof ApiError ? err.message : err instanceof Error ? err.message : 'Không thể mở cổng Sandbox.');
    } finally {
      setBusy(false);
    }
  };

  const startVnpay = async () => {
    if (!checkoutResult) return;
    setBusy(true);
    setPaymentError('');
    try {
      const start = await startVnpayPayment(checkoutResult.orderCode);
      window.location.assign(start.paymentUrl);
    } catch (err) {
      setPaymentError(err instanceof ApiError ? err.message : err instanceof Error ? err.message : 'Không thể mở VNPay Sandbox.');
      setBusy(false);
    }
  };

  const submitSandboxResult = async (result: 'paid' | 'failed' | 'cancelled' | 'unverified') => {
    if (!checkoutResult || !sandboxStart) return;
    setBusy(true);
    setPaymentError('');
    try {
      await submitSandboxPayment({
        transactionCode: sandboxStart.transactionCode,
        orderCode: checkoutResult.orderCode,
        amount: sandboxStart.amount,
        result,
      });
      setPaymentStatus(await getSandboxPaymentStatus(checkoutResult.orderCode));
      setSandboxStart(null);
    } catch (err) {
      setPaymentError(err instanceof ApiError ? err.message : err instanceof Error ? err.message : 'Không thể ghi nhận kết quả thanh toán.');
    } finally {
      setBusy(false);
    }
  };

  const changedItems = cart.items.filter(item => item.priceChanged || item.quantity > item.availableStock);
  const invalidQuantity = selectedItems.some(item => {
    const value = quantityDrafts[item.sku];
    return value !== undefined && Boolean(quantityValidationMessage(item, value));
  });
  const checkoutBlocked = busy || !selectedItems.length || invalidQuantity
    || selectedItems.some(item => !item.isAvailable || item.priceChanged);

  return <section className="cart-page" aria-labelledby="cart-title">
    <div className="cart-breadcrumb"><button onClick={onContinueShopping}>Trang chủ</button><span>/</span><b>Giỏ hàng</b></div>
    <div className="cart-heading">
      <div>
        <h1 id="cart-title">Giỏ hàng ({cart.items.length} sản phẩm)</h1>
        <p>{cart.items.length ? 'Kiểm tra sản phẩm, số lượng và mã giảm giá trước khi đặt hàng.' : 'Trạng thái khi khách hàng chưa thêm sản phẩm nào vào giỏ.'}</p>
      </div>
      {error && cart.items.length > 0 && <div className="cart-save-error" role="alert">
        <div><Icon name="close" size={17}/><b>Không lưu được giỏ hàng, vui lòng thử lại</b></div>
        <p>{error} Đang hiển thị trạng thái giỏ hàng đã lưu gần nhất.</p>
        <button onClick={() => setRetry(value => value + 1)} disabled={busy}>Thử lại</button>
      </div>}
    </div>

    {changedItems.length > 0 && <div className="cart-change-notice" role="alert">
      <div><b><Icon name="shield" size={18}/>Giá/tồn kho đã thay đổi, vui lòng xác nhận lại</b>
        <p>{changedItems.map(item => item.priceChanged
          ? `${item.name}: ${money(item.observedUnitPrice)} → ${money(item.unitPrice)}`
          : `${item.name}: chỉ còn ${item.availableStock} sản phẩm`).join(' · ')}</p>
      </div>
      <button onClick={confirmChanges} disabled={busy}>Xác nhận thay đổi</button>
    </div>}

    {loading ? <div className="cart-state" role="status"><span className="loading-spinner"/>Đang tải giỏ hàng...</div>
      : error && cart.items.length === 0 ? <div className="cart-state cart-error" role="alert"><Icon name="return" size={28}/><p>{error}</p><button className="cart-primary" onClick={() => setRetry(value => value + 1)}>Thử lại</button></div>
      : cart.items.length === 0 ? <div className="cart-empty">
        <div className="cart-empty-icon"><Icon name="cart" size={44}/></div>
        <h2>Giỏ hàng của bạn đang trống</h2>
        <p>Hãy thêm sản phẩm vào giỏ để tiến hành đặt hàng.</p>
        <button className="cart-primary" onClick={onContinueShopping}>TIẾP TỤC MUA SẮM</button>
      </div> : <>
        <div className="cart-layout">
          <section className="cart-table" aria-label="Sản phẩm trong giỏ">
            <div className="cart-selection-bar">
              <label>
                <input type="checkbox" checked={allItemsSelected} disabled={busy}
                  onChange={event => setSelectedSkus(event.target.checked ? null : [])}/>
                Chọn tất cả
              </label>
              <span>Đã chọn {selectedItems.length}/{cart.items.length} sản phẩm</span>
            </div>
            <div className="cart-table-head"><span>SẢN PHẨM</span><span>ĐƠN GIÁ</span><span>SỐ LƯỢNG</span><span>THÀNH TIỀN</span></div>
            {cart.items.map(item => {
              const quantity = quantityDrafts[item.sku] ?? String(item.quantity);
              const quantityError = quantityDrafts[item.sku] === undefined ? '' : quantityValidationMessage(item, quantity);
              const lineTotal = (item.unitPrice ?? 0) * item.quantity;
              const kind = item.categoryCode === 'phone' ? 'phone' : item.categoryCode === 'tablet' ? 'tablet' : 'laptop';
              return <article className={`cart-row ${!item.isAvailable ? 'cart-row-warning' : ''}`} key={item.sku}>
                <div className="cart-product">
                  <input className="cart-item-select" type="checkbox" aria-label={`Chọn ${item.name} để thanh toán`}
                    checked={selectedSkus === null || selectedSkus.includes(item.sku)} disabled={busy}
                    onChange={event => toggleItemSelection(item.sku, event.target.checked)}/>
                  <button type="button" className="cart-item-image" aria-label={`Xem chi tiết ${item.name}`} onClick={() => onOpenProduct(item.productId, item.sku)}>
                    <ProductImage color="#4879bd" kind={kind} name={item.name} src={item.imageUrl ?? undefined}/>
                  </button>
                  <div className="cart-product-info">
                    <button type="button" className="cart-item-link" title={item.name} onClick={() => onOpenProduct(item.productId, item.sku)}>{shortProductName(item.name)}</button>
                    <p className="cart-item-meta" title={[item.ramGb ? `RAM ${item.ramGb}GB` : '', item.storageGb ? `${item.storageGb}GB` : '', item.color ? `Màu ${item.color}` : ''].filter(Boolean).join(' · ') || item.category}>
                      {[item.ramGb ? `RAM ${item.ramGb}GB` : '', item.storageGb ? `${item.storageGb}GB` : '', item.color ? `Màu ${item.color}` : ''].filter(Boolean).join(' · ') || item.category}
                    </p>
                  </div>
                </div>
                <div className={`cart-unit-price ${item.priceChanged ? 'has-change' : ''}`}>
                  <b>{money(item.unitPrice)}</b>
                  {item.priceChanged && item.observedUnitPrice != null && <del>{money(item.observedUnitPrice)}</del>}
                  {item.priceChanged && <span className="cart-new-price">Giá mới</span>}
                </div>
                <div className="cart-quantity">
                  <div className={`cart-stepper ${quantityError ? 'has-error' : ''}`}>
                    <button aria-label={`Giảm số lượng ${item.name}`} disabled={busy || Number(quantity) <= 1} onClick={() => changeQuantity(item, item.quantity - 1)}>−</button>
                    <input aria-label={`Số lượng ${item.name}`} inputMode="numeric" value={quantity} onChange={event => setQuantityDrafts(current => ({ ...current, [item.sku]: event.target.value }))} onBlur={() => commitQuantity(item)} onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur(); }}/>
                    <button aria-label={`Tăng số lượng ${item.name}`} disabled={busy || item.quantity >= item.availableStock} onClick={() => changeQuantity(item, item.quantity + 1)}>+</button>
                  </div>
                  {quantityError ? <small className="cart-quantity-error" role="alert">{quantityError}</small>
                    : item.quantity > item.availableStock ? <small className="cart-quantity-error">Đã vượt số lượng tồn kho</small>
                    : item.availableStock <= 2 && item.availableStock > 0 ? <small className="cart-stock-warning">⚠ Chỉ còn {item.availableStock} sản phẩm</small>
                    : item.availableStock > 0 && <small className="cart-stock-note">Còn {item.availableStock} sản phẩm</small>}
                </div>
                <div className="cart-line-total">
                  <b>{money(lineTotal)}</b>
                  <button aria-label={`Xóa ${item.name}`} onClick={() => void removeItem(item.sku)} disabled={busy}><Icon name="close" size={14}/>Xóa</button>
                </div>
              </article>;
            })}
          </section>

          <aside className="cart-summary">
            <h2>Tóm tắt đơn hàng</h2>
            <div className="cart-summary-row"><span>Tạm tính ({selectedQuantity} sản phẩm)</span><b>{money(selectedSubtotal)}</b></div>
            <div className="cart-summary-row"><span>Phí giao hàng</span><b className="cart-free-shipping">Miễn phí</b></div>
            <div className="cart-coupon">
              <label htmlFor="cart-coupon">Mã giảm giá</label>
              <div><input id="cart-coupon" value={couponDraft} onChange={event => setCouponDraft(event.target.value)} placeholder="Nhập mã giảm giá" disabled={busy}/>
                {cart.couponCode && <button className="cart-coupon-clear" aria-label="Xóa mã giảm giá" onClick={clearCoupon} disabled={busy}><Icon name="close" size={15}/></button>}
                <button className="cart-coupon-apply" onClick={applyCoupon} disabled={busy || !couponDraft.trim()}>Áp dụng</button>
              </div>
              {couponError && <p className="cart-coupon-error" role="alert">{couponError}</p>}
              {cart.couponError && !couponError && <p className="cart-coupon-error" role="alert">{cart.couponError}</p>}
              {cart.couponCode && cart.discount > 0 && <p className="cart-coupon-success">{allItemsSelected
                ? `✓ Đã áp dụng mã ${cart.couponCode} – giảm ${money(cart.discount)}`
                : `✓ Đã lưu mã ${cart.couponCode}; ưu đãi sẽ được tính theo sản phẩm đã chọn`}</p>}
              <a className="cart-promotion-link" href="#/khuyen-mai">Xem các chương trình khuyến mãi đang áp dụng</a>
            </div>
            {selectedDiscount > 0 && <div className="cart-summary-row cart-promotion"><span>Khuyến mãi</span><b>−{money(selectedDiscount)}</b></div>}
            {cart.couponCode && !allItemsSelected && <p className="cart-checkout-note">Mã giảm giá sẽ được kiểm tra theo các sản phẩm đã chọn khi đặt hàng.</p>}
            <div className="cart-summary-total"><b>Tổng tiền tạm tính</b><strong>{money(selectedTotal)}</strong></div>
            <small className="cart-vat">(Đã bao gồm VAT)</small>
            <button className="cart-checkout" disabled={checkoutBlocked} onClick={openCheckout}>TIẾN HÀNH ĐẶT HÀNG</button>
            {checkoutNotice && <p className="cart-checkout-note" role="status">{checkoutNotice}</p>}
            {!invalidQuantity && !busy && cart.items.some(item => !item.isAvailable || item.priceChanged)
              && <p className="cart-confirm-hint">Vui lòng xác nhận thay đổi giá/tồn kho trước khi đặt hàng</p>}
            <button className="cart-continue" onClick={onContinueShopping}>← Tiếp tục mua sắm</button>
            <p className="cart-disclaimer">ℹ️ Giỏ hàng không giữ hàng trong kho. Giá và tồn kho sẽ được kiểm tra lại khi đặt hàng.</p>
          </aside>
        </div>
        {invalidQuantity && <p className="cart-validation-note" role="alert">Vui lòng sửa số lượng không hợp lệ trước khi tiếp tục.</p>}
      </>}

    {checkoutResult && <div className="cart-order-result" role="status">
      <div><Icon name="shield" size={20}/><b>Đặt hàng thành công</b></div>
      <p>Mã đơn: <strong>{checkoutResult.orderCode}</strong> · Trạng thái: <strong>{checkoutResult.status === 'pending' ? 'Chờ xác nhận' : checkoutResult.status}</strong></p>
      <p>Thanh toán: <strong>{checkoutResult.paymentMethod === 'cod'
        ? 'Thanh toán khi nhận hàng'
        : checkoutResult.paymentMethod === 'vnpay'
          ? 'VNPay Sandbox - đang chờ thanh toán'
        : paymentStatus?.paymentStatus === 'paid'
          ? 'Sandbox - đã thanh toán'
          : paymentStatus?.paymentStatus === 'failed'
            ? 'Sandbox - thanh toán thất bại'
            : paymentStatus?.paymentStatus === 'cancelled'
              ? 'Sandbox - đã hủy'
              : paymentStatus?.paymentStatus === 'unverified'
                ? 'Sandbox - chưa xác minh'
                : 'Sandbox - đang chờ thanh toán'}</strong></p>
      <p>Tổng tiền: <strong>{money(checkoutResult.total)}</strong></p>
      {checkoutResult.paymentMethod === 'sandbox' && <div className="cart-sandbox-actions">
        {!sandboxStart && paymentStatus?.paymentStatus !== 'paid' && (
          <button className="cart-primary" onClick={startSandbox} disabled={busy}>Mở thanh toán Sandbox</button>
        )}
        {sandboxStart && <>
          <p>Mã giao dịch: <strong>{sandboxStart.transactionCode}</strong></p>
          <p>Số tiền: <strong>{money(sandboxStart.amount)}</strong></p>
          <div className="cart-sandbox-buttons">
            <button onClick={() => submitSandboxResult('paid')} disabled={busy}>Thanh toán thành công</button>
            <button onClick={() => submitSandboxResult('failed')} disabled={busy}>Thất bại</button>
            <button onClick={() => submitSandboxResult('cancelled')} disabled={busy}>Hủy</button>
            <button onClick={() => submitSandboxResult('unverified')} disabled={busy}>Timeout</button>
          </div>
        </>}
        {paymentError && <p className="cart-coupon-error" role="alert">{paymentError}</p>}
      </div>}
      {checkoutResult.paymentMethod === 'vnpay' && <div className="cart-sandbox-actions">
        <p>Thanh toán thử qua VNPay Sandbox. Đây là giao dịch mô phỏng, không thu tiền thật.</p>
        <button className="cart-primary" onClick={startVnpay} disabled={busy}>
          {busy ? 'Đang kết nối...' : 'Thanh toán qua VNPay Sandbox'}
        </button>
        {paymentError && <p className="cart-coupon-error" role="alert">{paymentError}</p>}
      </div>}
    </div>}

    {checkoutOpen && <div className="cart-checkout-modal" role="dialog" aria-modal="true" aria-labelledby="checkout-title">
      <div className="cart-checkout-panel">
        <div className="cart-checkout-panel-head">
          <h2 id="checkout-title">Thông tin đặt hàng</h2>
          <button aria-label="Đóng" onClick={() => setCheckoutOpen(false)} disabled={busy}><Icon name="close" size={18}/></button>
        </div>
        <div className="cart-checkout-fields">
          <label>Họ tên người nhận
            <input value={delivery.fullName} onChange={event => setDelivery(current => ({ ...current, fullName: event.target.value }))} disabled={busy}/>
          </label>
          <label>Số điện thoại
            <input value={delivery.phone} onChange={event => setDelivery(current => ({ ...current, phone: event.target.value }))} disabled={busy}/>
          </label>
          <label>Địa chỉ nhận hàng
            <textarea value={delivery.address} onChange={event => setDelivery(current => ({ ...current, address: event.target.value }))} disabled={busy}/>
          </label>
          <fieldset>
            <legend>Phương thức thanh toán</legend>
            <label><input type="radio" name="payment" value="cod" checked={delivery.paymentMethod === 'cod'} onChange={() => setDelivery(current => ({ ...current, paymentMethod: 'cod' }))} disabled={busy}/> Thanh toán khi nhận hàng (COD)</label>
            <label><input type="radio" name="payment" value="vnpay" checked={delivery.paymentMethod === 'vnpay'} onChange={() => setDelivery(current => ({ ...current, paymentMethod: 'vnpay' }))} disabled={busy}/> VNPay Sandbox (thử nghiệm, không thu tiền thật)</label>
          </fieldset>
        </div>
        <div className="cart-checkout-confirm">
          <div><span>Tổng tiền tạm tính</span><strong>{money(selectedTotal)}</strong></div>
          {cart.couponCode && !allItemsSelected && <p className="cart-checkout-note">Mã giảm giá sẽ được tính lại trên các sản phẩm đã chọn.</p>}
          {checkoutError && <p className="cart-coupon-error" role="alert">{checkoutError}</p>}
          <button className="cart-primary" onClick={submitCheckout} disabled={busy}>{busy ? 'Đang xử lý...' : 'XÁC NHẬN ĐẶT HÀNG'}</button>
        </div>
      </div>
    </div>}

    <footer className="cart-design-footer">
      <div><b>TechStore</b><span>Chọn công nghệ tốt, sống tiện nghi hơn</span></div>
      <p>Hotline hỗ trợ: 1800 6868 (Miễn phí) · Chính sách bảo hành · Chính sách đổi trả 30 ngày · Bảo mật thông tin</p>
      <small>© 2026 TechStore · Đồ án Nhóm 07 - CSC13002 Nhập môn Công nghệ phần mềm</small>
    </footer>
  </section>;
}
