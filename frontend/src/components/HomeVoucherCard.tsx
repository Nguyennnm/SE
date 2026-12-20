import { useEffect, useState } from 'react';
import type { Promotion } from '../services/promotionApi';
import { Icon } from './Icon';

const money = (amount: number) =>
  new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(amount);

const promotionLabel = (promotion: Promotion) =>
  promotion.discountType === 'percent'
    ? `Giảm ${promotion.discountValue}%`
    : `Giảm ${money(promotion.discountValue)}`;

function formatCountdown(endsAt: string, now: number): { expired: boolean; text: string } {
  const endMs = Date.parse(endsAt);
  if (!Number.isFinite(endMs)) return { expired: false, text: '' };
  const diff = Math.max(0, endMs - now);
  if (diff <= 0) return { expired: true, text: 'Đã hết hạn' };
  const totalSeconds = Math.floor(diff / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  const hms = `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
  return { expired: false, text: days > 0 ? `${days} ngày ${hms}` : hms };
}

interface Props {
  promotion: Promotion;
  onCopied?: (code: string) => void;
}

export function HomeVoucherCard({ promotion, onCopied }: Props) {
  const [now, setNow] = useState(() => Date.now());
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 2400);
    return () => window.clearTimeout(timer);
  }, [copied]);

  const countdown = formatCountdown(promotion.endsAt, now);

  const copyCode = async () => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(promotion.code);
      } else {
        const input = document.createElement('textarea');
        input.value = promotion.code;
        input.style.position = 'fixed';
        input.style.opacity = '0';
        document.body.appendChild(input);
        input.select();
        document.execCommand('copy');
        document.body.removeChild(input);
      }
    } catch {
      // Clipboard API may be blocked in insecure contexts; still show feedback.
    }
    setCopied(true);
    onCopied?.(promotion.code);
  };

  return (
    <div className={`home-offer home-voucher-card${countdown.expired ? ' is-expired' : ''}`}>
      <div className="home-voucher-top">
        <span className="home-offer-icon">
          <Icon name="tag" size={22} />
        </span>
        <div className="home-voucher-info">
          <strong>{promotionLabel(promotion)}</strong>
          <small>Đơn từ {money(promotion.minimumSubtotal)}</small>
        </div>
        <a className="home-voucher-detail" href="#/khuyen-mai" aria-label={`Chi tiết mã ${promotion.code}`}>
          Chi tiết <Icon name="chevron" size={13} />
        </a>
      </div>

      {countdown.text && (
        <div className="home-voucher-timer" aria-label="Thời gian còn lại của mã khuyến mãi">
          {!countdown.expired && <i className="live-dot" aria-hidden="true" />}
          <Icon name="clock" size={13} />
          <span>{countdown.expired ? countdown.text : `Còn ${countdown.text}`}</span>
        </div>
      )}

      <div className="home-voucher-actions">
        <code className="home-voucher-code">{promotion.code}</code>
        <button
          type="button"
          className={`home-voucher-copy${copied ? ' is-copied' : ''}`}
          disabled={countdown.expired}
          onClick={copyCode}
        >
          <Icon name={copied ? 'check' : 'copy'} size={14} />
          {copied ? 'Đã chép' : 'Sao chép mã'}
        </button>
      </div>
    </div>
  );
}
