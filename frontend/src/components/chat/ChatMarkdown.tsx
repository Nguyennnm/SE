import { lazy, Suspense } from 'react';
import './chat-markdown.css';

const Markdown = lazy(() => import('react-markdown'));
const elements = ['p', 'br', 'strong', 'em', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'ul', 'ol', 'li', 'blockquote', 'code', 'pre'];
const headings = { h1: 'h3', h2: 'h3', h3: 'h3', h4: 'h4', h5: 'h4', h6: 'h4' } as const;

export function ChatMarkdown({ text }: { text: string }) {
  return (
    <div className="chat-markdown">
      <Suspense fallback={<p className="ai-chat-text">{text}</p>}>
        <Markdown allowedElements={elements} components={headings} skipHtml unwrapDisallowed>
          {text}
        </Markdown>
      </Suspense>
    </div>
  );
}
