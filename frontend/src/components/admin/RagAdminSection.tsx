import { useEffect, useState, type FormEvent } from 'react';
import { enqueueRagJob, getRagJob, getRagSources, getRagStats, importRagSource, type RagJob, type RagSource, type RagStats } from '../../services/ragAdminApi';
import { errorMessage } from '../../services/apiClient';
import { dateTime } from '../account/ui';
import { LoadState } from './shared';
import './rag-admin.css';

const number = new Intl.NumberFormat('vi-VN');
const percent = new Intl.NumberFormat('vi-VN', { style: 'percent', maximumFractionDigits: 1 });
const statusLabels = { pending: 'Đang chờ', running: 'Đang xử lý', completed: 'Hoàn tất', failed: 'Thất bại' } as const;
const jobKinds = { reindex: 'Lập chỉ mục', validate: 'Kiểm tra' } as const;
const sourceTypes = { catalog: 'PostgreSQL', faq: 'FAQ nhập tay', policy: 'Chính sách nhập tay' } as const;
const resultLabels: Record<string, string> = {
  total: 'Tài liệu dự kiến', indexed: 'Đã lập chỉ mục', skipped: 'Đã có, bỏ qua', stale: 'Cần cập nhật',
  missing: 'Chưa lập chỉ mục', failed: 'Lỗi', orphaned: 'Không còn nguồn', coverage: 'Độ phủ',
};

export function RagAdminSection() {
  const [stats, setStats] = useState<RagStats>();
  const [sources, setSources] = useState<RagSource[]>([]);
  const [job, setJob] = useState<RagJob | null>(null);
  const [refresh, setRefresh] = useState(0);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [showImport, setShowImport] = useState(false);
  const reload = () => setRefresh(value => value + 1);
  const activeJob = job?.status === 'pending' || job?.status === 'running' ? job.id : undefined;

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    void Promise.all([getRagStats(controller.signal), getRagSources(controller.signal)])
      .then(([nextStats, nextSources]) => {
        if (controller.signal.aborted) return;
        setStats(nextStats);
        setSources(nextSources);
        setJob(current => current ?? nextStats.jobs.find(item => item.status === 'pending' || item.status === 'running') ?? null);
      }).catch(err => { if (!controller.signal.aborted) setError(errorMessage(err)); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [refresh]);

  useEffect(() => {
    if (!activeJob) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function follow() {
      try {
        const next = await getRagJob(activeJob!, controller.signal);
        if (controller.signal.aborted) return;
        setJob(next);
        setError('');
        if (next.status === 'pending' || next.status === 'running') timer = setTimeout(follow, 2500);
        else setRefresh(value => value + 1);
      } catch (err) {
        if (controller.signal.aborted) return;
        setError(errorMessage(err));
        timer = setTimeout(follow, 5000);
      }
    }
    timer = setTimeout(follow, 900);
    return () => { controller.abort(); clearTimeout(timer); };
  }, [activeJob]);

  async function enqueue(kind: RagJob['kind'], sourceId: number) {
    setBusy(true); setNotice(''); setError('');
    try {
      setJob(await enqueueRagJob(kind, sourceId));
      reload();
    } catch (err) { setError(errorMessage(err)); }
    finally { setBusy(false); }
  }

  async function importSource(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const field = (name: string) => String(form.get(name) ?? '').trim();
    setBusy(true); setNotice(''); setError('');
    try {
      const imported = await importRagSource({
        sourceKey: field('sourceKey'), name: field('name'), type: field('type') === 'policy' ? 'policy' : 'faq',
        documents: [{ key: field('key'), title: field('title'), content: field('content') }],
      });
      setNotice('Đã lưu ' + imported.imported + ' tài liệu. Chọn “Lập chỉ mục” để đưa nội dung vào tra cứu.');
      setShowImport(false);
      reload();
    } catch (err) { setError(errorMessage(err)); }
    finally { setBusy(false); }
  }

  return <div className="rag-admin">
    <LoadState loading={loading} error={error} reload={reload} />
    {notice && <p className="acc-notice" role="status">{notice}</p>}
    {stats && <section className="rag-metrics" aria-label="Tình trạng chỉ mục Catalog">
      {([
        ['SKU hoạt động', number.format(stats.activeSku)], ['Đã lập chỉ mục', number.format(stats.indexed)],
        ['Cần cập nhật', number.format(stats.stale)], ['Lỗi', number.format(stats.failed)],
        ['Chưa lập chỉ mục', number.format(stats.missing)], ['Độ phủ', percent.format(stats.coverage)],
      ]).map(([label, value]) => <article key={label} className="adm-panel"><h2 className="no-pad">{label}</h2><strong>{value}</strong></article>)}
    </section>}
    <section className="adm-panel">
      <div className="adm-panel-head">
        <h2>Nguồn kiến thức</h2>
        <div className="rag-actions">
          <button type="button" className="adm-btn" onClick={reload}>Làm mới</button>
          <button type="button" className="adm-btn adm-btn-primary" onClick={() => setShowImport(value => !value)}>
            {showImport ? 'Đóng nhập liệu' : 'Nhập nguồn'}
          </button>
        </div>
      </div>
      {showImport && <form className="rag-import" onSubmit={event => void importSource(event)}>
        <label>Tên nguồn<input name="name" maxLength={120} required /></label>
        <label>Mã nguồn<input name="sourceKey" pattern="[a-z][a-z0-9_-]{1,59}" required placeholder="store_faq" /></label>
        <label>Loại nguồn<select name="type"><option value="faq">FAQ</option><option value="policy">Chính sách</option></select></label>
        <label>Mã tài liệu<input name="key" pattern="[a-zA-Z0-9][a-zA-Z0-9_-]{0,119}" required placeholder="giao-hang" /></label>
        <label className="rag-full">Tiêu đề tài liệu<input name="title" maxLength={200} required /></label>
        <label className="rag-full">Nội dung công khai<textarea name="content" rows={5} maxLength={12000} required /></label>
        <button className="adm-btn adm-btn-primary" type="submit" disabled={busy}>Lưu tài liệu</button>
      </form>}
      <div className="adm-scroll"><table className="adm-table">
        <thead><tr><th>Nguồn</th><th>Loại</th><th>Chỉ mục</th><th>Lần chạy gần nhất</th><th>Thao tác</th></tr></thead>
        <tbody>{sources.map(source => <tr key={source.id}>
          <td><strong>{source.name}</strong><br /><small>{source.sourceKey}</small></td>
          <td>{sourceTypes[source.type]}</td>
          <td>{!source.active ? 'Đã tắt' : source.sourceKey === 'product_catalog' && stats
            ? number.format(stats.indexed) + ' / ' + number.format(stats.activeSku)
            : number.format(source.indexedCount) + ' / ' + number.format(source.entryCount)}
            {source.active && source.pendingCount > 0 && <><br /><small>{number.format(source.pendingCount)} cần lập chỉ mục</small></>}
          </td>
          <td>{source.lastIndexedAt ? dateTime(source.lastIndexedAt) : 'Chưa lập chỉ mục'}</td>
          <td><div className="rag-actions">
            <button className="adm-btn" type="button" disabled={busy || !source.active} onClick={() => void enqueue('validate', source.id)}>Kiểm tra</button>
            <button className="adm-btn adm-btn-primary" type="button" disabled={busy || !source.active} onClick={() => void enqueue('reindex', source.id)}>Lập chỉ mục</button>
          </div></td>
        </tr>)}</tbody>
      </table></div>
    </section>
    <section className="adm-panel">
      <div className="adm-panel-head"><h2>Tác vụ gần đây</h2></div>
      {stats?.jobs.length ? <div className="adm-scroll"><table className="adm-table">
        <thead><tr><th>Tác vụ</th><th>Nguồn</th><th>Trạng thái</th><th>Đã tạo</th><th></th></tr></thead>
        <tbody>{stats.jobs.map(item => {
          const current = job?.id === item.id ? job : item;
          return <tr key={item.id}>
            <td>{jobKinds[item.kind]}</td><td>{sources.find(source => source.id === item.sourceId)?.name ?? item.sourceId}</td>
            <td>{statusLabels[current.status]}</td><td>{dateTime(item.createdAt)}</td>
            <td><button type="button" className="adm-btn" onClick={() => setJob(item)}>Chi tiết</button></td>
          </tr>;
        })}</tbody>
      </table></div> : <p className="rag-job">Chưa có tác vụ.</p>}
      {job && <div className="rag-job" role="status">
        <strong>{jobKinds[job.kind]} · {statusLabels[job.status]}</strong>
        {job.progress && <p>Đã xử lý {job.progress.indexed + job.progress.skipped} / {job.progress.total} tài liệu.</p>}
        {job.result && <dl>{Object.entries(job.result).map(([key, value]) => (
          <div key={key}><dt>{resultLabels[key] ?? key}</dt><dd>{key === 'coverage' ? percent.format(value) : number.format(value)}</dd></div>
        ))}</dl>}
        {job.error && <p>{job.error}</p>}
      </div>}
    </section>
  </div>;
}
