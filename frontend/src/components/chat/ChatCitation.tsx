import type { Citation } from '../../services/aiApi';
import { Icon } from '../Icon';

function safeHref(value?: string): string | undefined {
  if (!value) return undefined;
  if (/^#\/san-pham\/\d+(?:\?sku=[\w.%~-]+)?$/.test(value)) return value;
  try {
    const url = new URL(value);
    if (url.protocol === 'https:' && !url.username && !url.password) return url.href;
  } catch {
    return undefined;
  }
  return undefined;
}

export function ChatCitation({ citation }: { citation: Citation }) {
  const href = safeHref(citation.url);
  if (!href) return <span>{citation.title}</span>;
  const external = href.startsWith('https:');
  return (
    <a href={href} target={external ? '_blank' : undefined} rel={external ? 'noopener noreferrer' : undefined}>
      {citation.title}{external && <Icon name="external" size={13} />}
    </a>
  );
}
