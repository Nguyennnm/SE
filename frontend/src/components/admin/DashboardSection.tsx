import { useState } from 'react';
import { getDashboard, statusLabel } from '../../services/reportApi';
import { dateTime, money, number } from '../account/ui';
import { BarChart, Empty, LoadState, PeriodPicker, Stat, lastDays, useLoad } from './shared';

// UC48 — Bảng điều khiển kinh doanh
export function DashboardSection() {
  const [period, setPeriod] = useState(lastDays(30));
  const { data, error, loading, reload } = useLoad(() => getDashboard(period), [period.from, period.to]);
  const maxStatus = Math.max(1, ...(data?.ordersByStatus.map(s => s.count) ?? [1]));
  return <>
    <PeriodPicker value={period} onChange={setPeriod}/>
    <LoadState loading={loading} error={error} reload={reload}/>
    {data && !loading && <>
      <div className="adm-stats">
        <Stat id="stat-revenue" label="Doanh thu (đơn hoàn tất)" value={money(data.revenue)} sub={`${number(data.completedOrders)} đơn hoàn tất`}/>
        <Stat id="stat-orders" label="Tổng số đơn" value={number(data.totalOrders)} sub={`Giá trị TB ${money(data.averageOrderValue)}`}/>
        <Stat id="stat-items" label="Sản phẩm đã bán" value={number(data.itemsSold)}/>
        <Stat id="stat-stock" label="Tồn kho" value={`${number(data.inventory.totalUnits)} sp`} sub={<>{data.inventory.lowStock} SKU sắp hết · {data.inventory.outOfStock} hết hàng</>}/>
        <Stat id="stat-customers" label="Khách hàng" value={number(data.customers.total)} sub={`${data.customers.newInPeriod} mới trong kỳ`}/>
      </div>
      <section className="adm-panel"><h2>Doanh thu theo ngày</h2>
        {data.revenue > 0 ? <BarChart data={data.revenueByDay.map(d => ({ label: d.date, value: d.revenue }))} format={money}/>
          : <Empty>Chưa có đơn hoàn tất trong kỳ — doanh thu bằng 0.</Empty>}
      </section>
      <div className="adm-grid-2">
        <section className="adm-panel"><h2>Đơn hàng theo trạng thái</h2>
          {data.ordersByStatus.length ? <ul className="adm-hbars">{data.ordersByStatus.map(s => <li key={s.status}>
            <span>{statusLabel(s.status)}</span><i style={{ width: `${(s.count / maxStatus) * 100}%` }} className={`st-${s.status}`}/><b>{s.count}</b>
          </li>)}</ul> : <Empty>Chưa có đơn trong kỳ.</Empty>}
        </section>
        <section className="adm-panel"><h2>Top 5 sản phẩm bán chạy</h2>
          {data.topProducts.length ? <table className="adm-table"><thead><tr><th>SKU</th><th>Sản phẩm</th><th className="num">SL</th><th className="num">Doanh thu</th></tr></thead>
            <tbody>{data.topProducts.map(p => <tr key={p.sku}><td>{p.sku}</td><td>{p.name}</td><td className="num">{p.quantity}</td><td className="num">{money(p.revenue)}</td></tr>)}</tbody></table>
            : <Empty>Chưa có sản phẩm bán ra trong kỳ.</Empty>}
        </section>
      </div>
      <p className="adm-note">{data.note} Cập nhật lúc {dateTime(data.generatedAt)}.</p>
    </>}
  </>;
}
