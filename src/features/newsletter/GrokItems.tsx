// The items of a Grok brief as plain text: title strong, summary muted, "Read more" only for a safe http(s) link, opened in a new tab.
// Used by the section and by the owner's live preview, so the preview is exactly what visitors see.
import { safeHttpUrl } from '../dashboard/dashboardMath';
import type { GrokItem } from './grokBrief';

export const GrokItems = ({ items }: { items: readonly GrokItem[] }) => (
  <ul className="nl-grok-items">
    {items.map((it, n) => {
      const href = it.url ? safeHttpUrl(it.url) : null;
      return (
        <li key={n} className="nl-grok-item">
          <strong className="nl-grok-t">{it.title}</strong>
          {it.summary && <p className="dash-muted nl-grok-s">{it.summary}</p>}
          {href && (
            <a className="nl-link" href={href} target="_blank" rel="noopener noreferrer">
              Read more<span className="sr"> (opens in a new tab)</span>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 17L17 7M9 7h8v8" /></svg>
            </a>
          )}
        </li>
      );
    })}
  </ul>
);
