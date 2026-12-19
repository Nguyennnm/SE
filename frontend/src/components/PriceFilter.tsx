import './price-filter.css';

interface Props {
  ceiling: number | null;
  minimum: number;
  selected: number | null;
  loaded: boolean;
  onChange: (minimum: number, maximum: number) => void;
}

export function PriceFilter({ ceiling, minimum, selected, loaded, onChange }: Props) {
  const money = (value: number) => new Intl.NumberFormat('vi-VN').format(value) + '₫';
  const disabled = ceiling === null || ceiling === 0;
  const maximum = selected ?? 0;
  return <fieldset className="price-range-control">
    <legend>Khoảng giá</legend>
    <div className="price-values"><span>{money(minimum)}</span><span>{selected === null ? loaded ? 'Chưa có giá' : 'Đang tải...' : money(selected)}</span></div>
    <label className="price-bound"><span>Giá từ</span>
      <input className="price-slider" aria-label="Giá tối thiểu" type="range" min="0" max={ceiling ?? 0} step="1" disabled={disabled} value={minimum}
        onChange={e => { const value = Number(e.target.value); onChange(value, Math.max(value, maximum)); }}/>
    </label>
    <label className="price-bound"><span>Giá đến</span>
      <input className="price-slider" aria-label="Giá tối đa" type="range" min="0" max={ceiling ?? 0} step="1" disabled={disabled} value={maximum}
        onChange={e => { const value = Number(e.target.value); onChange(Math.min(minimum, value), value); }}/>
    </label>
    <div className="price-presets">{[15000000, 20000000, 30000000].filter(price => ceiling !== null && price <= ceiling).map(price =>
      <button className={minimum === 0 && selected === price ? 'chosen' : ''} key={price} onClick={() => onChange(0, price)}>Dưới {price / 1000000}tr</button>
    )}</div>
  </fieldset>;
}
