import { AppError } from '../../middleware/errorHandler.js';

export type PaymentMethod = 'cod' | 'sandbox';

export interface CheckoutInput {
  requestKey: string;
  fullName: string;
  phone: string;
  address: string;
  paymentMethod: PaymentMethod;
  couponCode: string | null;
  confirmedItems: Array<{ sku: string; quantity: number; unitPrice: number }>;
}

export function validateCheckoutInput(body: any): CheckoutInput {
  const requestKey = typeof body?.requestKey === 'string' ? body.requestKey.trim() : '';
  const fullName = typeof body?.fullName === 'string' ? body.fullName.trim() : '';
  const phone = typeof body?.phone === 'string' ? body.phone.trim() : '';
  const address = typeof body?.address === 'string' ? body.address.trim() : '';
  if (!/^[A-Za-z0-9_-]{16,128}$/.test(requestKey)) {
    throw new AppError('Mã yêu cầu đặt hàng không hợp lệ.', 400, 'INVALID_REQUEST_KEY');
  }
  if (!fullName || fullName.length > 150) {
    throw new AppError('Vui lòng nhập họ tên người nhận.', 400, 'CHECKOUT_FULL_NAME_REQUIRED');
  }
  if (!/^(\+?\d[\d\s.-]{8,19})$/.test(phone)) {
    throw new AppError('Vui lòng nhập số điện thoại hợp lệ.', 400, 'CHECKOUT_PHONE_REQUIRED');
  }
  if (!address || address.length > 500) {
    throw new AppError('Vui lòng nhập địa chỉ nhận hàng.', 400, 'CHECKOUT_ADDRESS_REQUIRED');
  }
  if (body?.paymentMethod !== 'cod' && body?.paymentMethod !== 'sandbox') {
    throw new AppError('Phương thức thanh toán không hợp lệ.', 400, 'INVALID_PAYMENT_METHOD');
  }
  const couponCode = typeof body?.couponCode === 'string' && body.couponCode.trim()
    ? body.couponCode.trim().toUpperCase()
    : null;
  if (!Array.isArray(body?.confirmedItems) || body.confirmedItems.length === 0) {
    throw new AppError('Không có sản phẩm đã xác nhận để đặt hàng.', 400, 'CHECKOUT_ITEMS_REQUIRED');
  }
  const confirmedItems = body.confirmedItems.map((item: any) => {
    if (typeof item?.sku !== 'string' || !item.sku.trim()
      || !Number.isSafeInteger(item.quantity) || item.quantity < 1
      || !Number.isFinite(item.unitPrice) || item.unitPrice <= 0) {
      throw new AppError('Thông tin sản phẩm xác nhận không hợp lệ.', 400, 'INVALID_CONFIRMED_ITEM');
    }
    return { sku: item.sku.trim(), quantity: Number(item.quantity), unitPrice: Number(item.unitPrice) };
  });
  return { requestKey, fullName, phone, address, paymentMethod: body.paymentMethod, couponCode, confirmedItems };
}
