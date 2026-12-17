import { useEffect, useState } from 'react';
import { getActivePromotions, type Promotion } from '../services/promotionApi';
import { AccountShell, Notice, dateTime, money } from './account/ui';
import './account/account.css';

const discountLabel = (promotion: Promotion) => promotion.discountType === 'fixed'
  ? `Giảm ${money(promotion.discountValue)}`
  : `Giảm ${promotion.discountValue}%${promotion.maxDiscount ? ` (tối đa ${money(promotion.maxDiscount)})` : ''}`;

export function PromotionPage() {
  const [promotions, setPromotions] = useState<Promotion[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    getActivePromotions(controller.signal)
      .then(setPromotions)
      .catch(err => {
        if (!controller.signal.aborted) setError(err instanceof Error ? err.message : 'Không tải được khuyến mãi.');
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [retry]);

  return <AccountShell wide>
    <section className="acc-card acc-card-promotions" aria-labelledby="promotions-title">
      <h1 id="promotions-title">Khuyến mãi đang diễn ra</h1>
      <p className="acc-sub">Chọn một mã phù hợp và nhập mã tại giỏ hàng. Mỗi đơn hàng chỉ áp dụng một mã.</p>
      {loading ? <div className="acc-loading" role="status">Đang tải chương trình khuyến mãi...</div>
        : error ? <Notice kind="error">{error} <button className="acc-link" onClick={() => setRetry(value => value + 1)}>Thử lại</button></Notice>
          : promotions.length ? <div className="promotion-list">
            {promotions.map(promotion => <article className="promotion-card" key={promotion.code}>
              <div className="promotion-card-title"><div><h2>{promotion.title}</h2><p>{promotion.description}</p></div><strong>{discountLabel(promotion)}</strong></div>
              <div className="promotion-meta">
                <span>Mã: <code>{promotion.code}</code></span>
                <span>Đơn tối thiểu: {money(promotion.minimumSubtotal)}</span>
                <span>Hết hạn: {dateTime(promotion.endsAt)}</span>
                <span>{promotion.remainingUses == null ? 'Không giới hạn lượt dùng' : `Còn ${promotion.remainingUses} lượt`}</span>
                {promotion.perUserLimit != null && <span>Tối đa {promotion.perUserLimit} lượt/khách</span>}
              </div>
              <a className="promotion-apply" href="#/gio-hang">Áp dụng tại giỏ hàng</a>
            </article>)}
          </div> : <Notice kind="info">Hiện chưa có chương trình khuyến mãi nào khả dụng.</Notice>}
    </section>
  </AccountShell>;
}
