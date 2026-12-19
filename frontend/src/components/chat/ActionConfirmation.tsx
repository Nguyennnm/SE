import type { PendingAction } from '../../services/aiApi';
import { Icon } from '../Icon';

export function ActionConfirmation({ action, busy, onDecision }: {
  action: PendingAction;
  busy: boolean;
  onDecision: (decision: 'confirm' | 'cancel') => void;
}) {
  const description = action.type === 'add_to_cart' ? 'Thêm ' + action.quantity + ' × ' + action.sku
    : action.type === 'update_cart' ? 'Đổi ' + action.sku + ' thành ' + action.quantity + ' sản phẩm'
      : action.type === 'apply_coupon' ? 'Áp dụng mã ' + action.code
        : 'Xóa ' + action.sku + ' khỏi giỏ hàng';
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
