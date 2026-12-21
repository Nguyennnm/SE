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

/** Chọn đơn vị hiển thị trục Y theo giá trị lớn nhất (đồng → nghìn/triệu/tỷ đồng). */
function chartUnit(max: number): { div: number; name: string } {
  if (max >= 1e9) return { div: 1e9, name: 'tỷ đồng' };
  if (max >= 1e6) return { div: 1e6, name: 'triệu đồng' };
  if (max >= 1e3) return { div: 1e3, name: 'nghìn đồng' };
  return { div: 1, name: 'đồng' };
}

/** Bước chia trục "đẹp" (1, 2, 2.5, 5 × 10^n) để có khoảng 4–5 vạch. */
function niceStep(max: number, ticks = 4): number {
  const raw = max / ticks;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const n = raw / pow;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * pow;
}

/** Biểu đồ cột bằng SVG (không cần thư viện): có trục Y chia vạch, đường lưới, đơn vị và nhãn ngày ở trục X. */
export function BarChart({ data, format, ariaLabel = 'Biểu đồ doanh thu theo ngày' }: {
  data: { label: string; value: number }[]; format: (n: number) => string; ariaLabel?: string;
}) {
  const unit = chartUnit(Math.max(0, ...data.map(d => d.value)));
  const maxScaled = Math.max(...data.map(d => d.value / unit.div), 0) || 1;
  const step = niceStep(maxScaled);
  const top = Math.ceil(maxScaled / step) * step;
  const ticks = Array.from({ length: Math.round(top / step) + 1 }, (_, i) => +(i * step).toFixed(6));
  const left = 56, right = 8, topPad = 22, height = 180, width = 760;
  const plotW = width - left - right, gap = 2;
  const bar = data.length ? (plotW - gap * data.length) / data.length : 0;
  const y = (v: number) => topPad + height - (v / top) * height;
  const tickText = (v: number) => v.toLocaleString('vi-VN', { maximumFractionDigits: 2 });
  return <svg className="adm-chart" viewBox={`0 0 ${width} ${topPad + height + 40}`} role="img" aria-label={`${ariaLabel} (đơn vị: ${unit.name})`}>
    <text className="adm-chart-unit" x={4} y={12}>Doanh thu ({unit.name})</text>
    {ticks.map(t => <g key={t}>
      <line className="adm-chart-grid" x1={left} x2={width - right} y1={y(t)} y2={y(t)}/>
      <text x={left - 8} y={y(t) + 3} textAnchor="end">{tickText(t)}</text>
    </g>)}
    <line className="adm-chart-axis" x1={left} x2={left} y1={topPad} y2={topPad + height}/>
    <line className="adm-chart-axis" x1={left} x2={width - right} y1={topPad + height} y2={topPad + height}/>
    {data.map((d, i) => {
      const x = left + i * (bar + gap) + gap / 2;
      const h = (d.value / unit.div / top) * height;
      return <g key={d.label}>
        <rect x={x} y={topPad + height - h} width={bar} height={h} rx="2"><title>{`${d.label.split('-').reverse().join('/')}: ${format(d.value)}`}</title></rect>
        {(i === 0 || i === data.length - 1 || i % Math.ceil(data.length / 6) === 0) &&
          <text x={x + bar / 2} y={topPad + height + 15} textAnchor="middle">{d.label.slice(5).split('-').reverse().join('/')}</text>}
      </g>;
    })}
    <text className="adm-chart-unit" x={left + plotW / 2} y={topPad + height + 34} textAnchor="middle">Ngày</text>
  </svg>;
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="adm-empty" id="admin-empty">{children}</p>;
}
