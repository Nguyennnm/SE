import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { compareCatalogProducts, type ProductComparison } from '../services/aiApi';
import { errorMessage } from '../services/apiClient';
import { Icon } from './Icon';
import { ComparisonTable } from './chat/ComparisonTable';
import { ChatCitation } from './chat/ChatCitation';
import { ChatMarkdown } from './chat/ChatMarkdown';
import './product-comparison.css';

export type CompareSelection = { sku: string; label: string };

export function ProductComparisonPanel({ selection, onRemove }: {
  selection: CompareSelection[];
  onRemove: (sku: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [purpose, setPurpose] = useState('');
  const [benchmarks, setBenchmarks] = useState(false);
  const [comparison, setComparison] = useState<ProductComparison | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const dialog = useRef<HTMLDialogElement>(null);
  const request = useRef<AbortController | null>(null);
  const key = JSON.stringify(selection.map(item => item.sku));
  const lastKey = useRef(key);

  useEffect(() => () => request.current?.abort(), []);
  useLayoutEffect(() => {
    if (lastKey.current === key) return;
    lastKey.current = key;
    request.current?.abort();
    request.current = null;
    setBusy(false);
    setError('');
    setComparison(null);
    setOpen(false);
  }, [key]);
  useEffect(() => {
    if (open && !dialog.current?.open) dialog.current?.showModal();
    else if (!open && dialog.current?.open) dialog.current.close();
  }, [open]);

  async function compare() {
    if (request.current || selection.length !== 2) return;
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setError('');
    setComparison(null);
    try {
      const response = await compareCatalogProducts({
        skus: selection.map(item => item.sku), purpose: purpose.trim() || undefined, benchmarks,
      }, controller.signal);
      if (!controller.signal.aborted) setComparison(response);
    } catch (err) {
      if (!controller.signal.aborted) setError(errorMessage(err));
    } finally {
      if (request.current === controller) {
        request.current = null;
        setBusy(false);
      }
    }
  }

  const submit = (event: FormEvent) => { event.preventDefault(); void compare(); };
  function close() {
    request.current?.abort();
    request.current = null;
    setBusy(false);
    setOpen(false);
  }

  return <>
    {selection.length > 0 && <aside className="compare-tray" aria-label="Phiên bản đã chọn để so sánh">
      <div className="compare-picks">
        {selection.map(item => <button key={item.sku} type="button" title={item.label}
          aria-label={'Bỏ ' + item.label + ' khỏi so sánh'} onClick={() => onRemove(item.sku)}>
          <span>{item.label}</span><Icon name="close" size={15} />
        </button>)}
      </div>
      <button type="button" className="compare-primary" disabled={selection.length !== 2} onClick={() => {
        setOpen(true);
        void compare();
      }}>So sánh ({selection.length}/2)</button>
    </aside>}
    <dialog ref={dialog} className="compare-dialog" aria-labelledby="compare-title" onClose={close} onCancel={close}>
      <header>
        <h2 id="compare-title">So sánh sản phẩm</h2>
        <button className="compare-close" type="button" aria-label="Đóng so sánh" onClick={close}><Icon name="close" /></button>
      </header>
      <form className="compare-options" onSubmit={submit}>
        <label className="compare-purpose">Nhu cầu <input maxLength={160} value={purpose} onChange={event => setPurpose(event.target.value)} placeholder="Ví dụ học AI, lập trình" /></label>
        <label className="compare-check"><input type="checkbox" checked={benchmarks} onChange={event => setBenchmarks(event.target.checked)} /> Tra thêm benchmark</label>
        <button className="compare-primary" type="submit" disabled={busy}>Cập nhật so sánh</button>
      </form>
      {busy && <p role="status">Đang kiểm tra các phiên bản trong catalog…</p>}
      {error && <p role="alert">{error}</p>}
      {comparison && <>
        <ComparisonTable products={comparison.products} />
        <h3>Kết luận tư vấn</h3>
        <ChatMarkdown text={comparison.analysis} />
        {comparison.benchmarkUnavailable && <p>Chưa có nguồn benchmark phù hợp cho hai phiên bản.</p>}
        {comparison.web.map((source, index) => <section className="compare-web" key={index}>
          <h3>Nguồn kỹ thuật bên ngoài</h3>
          <ChatMarkdown text={source.answer} />
          <ul>{[...new Map(source.citations.map(citation => [citation.url, citation])).values()].map(citation =>
            <li key={citation.url}><ChatCitation citation={{ ...citation, id: citation.url }} /></li>,
          )}</ul>
        </section>)}
      </>}
    </dialog>
  </>;
}
