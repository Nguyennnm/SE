import type { PendingAction } from '../../services/aiApi';
import { Icon } from '../Icon';

export function ActionConfirmation({ action, busy, onDecision }: {
  action: PendingAction;
  busy: boolean;
  onDecision: (decision: 'confirm' | 'cancel') => void;
}) {
  const product = 'sku' in action
    ? (action.productName ? action.productName + ' (' + action.sku + ')' : action.sku)
    : '';
  const description = action.type === 'add_to_cart' ? 'Thêm ' + action.quantity + ' × ' + product
    : action.type === 'update_cart' ? 'Đổi ' + product + ' thành ' + action.quantity + ' sản phẩm'
      : action.type === 'apply_coupon' ? 'Áp dụng mã ' + action.code
        : 'Xóa ' + product + ' khỏi giỏ hàng';
  return (
    <section className="ai-chat-action" aria-label="Xác nhận thay đổi giỏ hàng">
      <b><Icon name="cart" size={17} />{description}</b>
      <div>
        <button type="button" className="ai-chat-secondary" disabled={busy} onClick={() => onDecision('cancel')}>Hủy</button>
        <button type="button" className="ai-chat-primary" disabled={busy} onClick={() => onDecision('confirm')}>Xác nhận</button>
      </div>
    </section>
  );
}
