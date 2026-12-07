import { useCallback, useEffect, useState, type ReactNode } from 'react';
import type { Period } from '../../services/reportApi';

const todayVN = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date());
const shift = (date: string, days: number) => {
  const d = new Date(`${date}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + days); return d.toISOString().slice(0, 10);
};
export const lastDays = (days: number): Period => { const to = todayVN(); return { from: shift(to, -(days - 1)), to }; };

/** Tải dữ liệu bất đồng bộ: trả về data / lỗi / đang tải và hàm tải lại. */
export function useLoad<T>(load: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [nonce, setNonce] = useState(0);
  useEffect(() => {
    let alive = true;
    setLoading(true); setError('');
    load().then(result => { if (alive) setData(result); })
      .catch(err => { if (alive) { setError(err instanceof Error ? err.message : 'Không tải được dữ liệu.'); setData(null); } })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, nonce]);
  const reload = useCallback(() => setNonce(n => n + 1), []);
  return { data, error, loading, reload };
}

export function LoadState({ loading, error, reload }: { loading: boolean; error: string; reload: () => void }) {
  if (loading) return <p className="adm-state" role="status"><span className="loading-spinner"/> Đang tải dữ liệu...</p>;
  if (error) return <div className="acc-notice acc-notice-error" role="alert" id="admin-load-error">{error} <button className="adm-btn" onClick={reload}>Thử lại</button></div>;
  return null;
}

/** Chọn kỳ báo cáo (từ ngày – đến ngày) + nút nhanh 7/30/90 ngày. */
export function PeriodPicker({ value, onChange, children }: { value: Period; onChange: (p: Period) => void; children?: ReactNode }) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value.from, value.to]);
  return <form className="adm-filters" onSubmit={event => { event.preventDefault(); onChange(draft); }}>
    <label>Từ ngày<input type="date" id="period-from" value={draft.from} onChange={e => setDraft({ ...draft, from: e.target.value })}/></label>
    <label>Đến ngày<input type="date" id="period-to" value={draft.to} onChange={e => setDraft({ ...draft, to: e.target.value })}/></label>
    {children}
    <button className="adm-btn adm-btn-primary" id="period-apply">Xem báo cáo</button>
    <span className="adm-quick">{[7, 30, 90].map(days => <button type="button" key={days} className="adm-chip" onClick={() => onChange(lastDays(days))}>{days} ngày</button>)}</span>
  </form>;
}

export function Stat({ label, value, sub, id }: { label: string; value: ReactNode; sub?: ReactNode; id?: string }) {
  return <div className="adm-stat" id={id}><span>{label}</span><b>{value}</b>{sub && <small>{sub}</small>}</div>;
}

/** Biểu đồ cột đơn giản bằng SVG (không cần thư viện). */
export function BarChart({ data, format }: { data: { label: string; value: number }[]; format: (n: number) => string }) {
  const max = Math.max(1, ...data.map(d => d.value));
  const width = 720, height = 180, gap = 2;
  const bar = data.length ? (width - gap * data.length) / data.length : 0;
  return <svg className="adm-chart" viewBox={`0 0 ${width} ${height + 22}`} role="img" aria-label="Biểu đồ doanh thu theo ngày">
    {data.map((d, i) => {
      const h = Math.round((d.value / max) * height);
      return <g key={d.label}>
        <rect x={i * (bar + gap)} y={height - h} width={bar} height={h} rx="2"><title>{`${d.label}: ${format(d.value)}`}</title></rect>
        {(i === 0 || i === data.length - 1 || i % Math.ceil(data.length / 6) === 0) &&
          <text x={i * (bar + gap) + bar / 2} y={height + 16} textAnchor="middle">{d.label.slice(5).split('-').reverse().join('/')}</text>}
      </g>;
    })}
  </svg>;
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="adm-empty" id="admin-empty">{children}</p>;
}
