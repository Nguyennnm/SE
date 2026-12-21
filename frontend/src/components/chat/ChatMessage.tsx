import type { ChatEntry } from '../../hooks/useChat';
import { Icon } from '../Icon';
import { ChatCitation } from './ChatCitation';
import { ChatMarkdown } from './ChatMarkdown';
import { ChatProductCard } from './ChatProductCard';
import { ComparisonTable } from './ComparisonTable';

const historyTime = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short' });

export function ChatMessage({ message }: { message: ChatEntry }) {
  const assistant = message.role === 'assistant';
  return (
    <article className={'ai-chat-message ai-chat-message-' + message.role}>
      <div className="ai-chat-bubble">
        {assistant
          ? <ChatMarkdown text={message.content} />
          : <p className="ai-chat-text">{message.content}</p>}
        {assistant && message.historical && (
          <small className="ai-chat-history">Lịch sử · <time dateTime={message.createdAt}>{historyTime.format(new Date(message.createdAt))}</time></small>
        )}
      </div>
      {message.reply?.comparison ? <ComparisonTable products={message.reply.comparison} />
        : message.reply?.showProductCards !== false && message.reply?.products.map(product =>
          <ChatProductCard key={product.variantId} product={product} />,
        )}
      {message.web.map((evidence, index) => (
        <section className="ai-chat-web" key={evidence.informationType + index}>
          <h4><Icon name="external" size={15} /> Nguồn kỹ thuật bên ngoài</h4>
          <ChatMarkdown text={evidence.answer} />
          <ul>
            {[...new Map(evidence.citations.map(citation => [citation.url, citation])).values()].map(citation => (
              <li key={citation.url}><ChatCitation citation={{ ...citation, id: citation.url }} /></li>
            ))}
          </ul>
        </section>
      ))}
      {message.citations.length > 0 && (
        <details className="ai-chat-sources">
          <summary>Nguồn cửa hàng</summary>
          <ul>{message.citations.map(citation => <li key={citation.id}><ChatCitation citation={citation} /></li>)}</ul>
        </details>
      )}
    </article>
  );
}
