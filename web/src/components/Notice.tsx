import type { ReactElement, ReactNode } from 'react';

type NoticeTone = 'info' | 'warning' | 'error';

type NoticeProps = {
  tone: NoticeTone;
  children: ReactNode;
};

export function Notice({ tone, children }: NoticeProps): ReactElement {
  return (
    <div className={`notice notice--${tone}`}>
      <NoticeIcon tone={tone} />
      <div className="stack">{children}</div>
    </div>
  );
}

function NoticeIcon({ tone }: { tone: NoticeTone }): ReactElement {
  return (
    <svg className="notice-icon" viewBox="0 0 16 16" aria-hidden="true">
      {tone === 'error' ? <path d="M4 4 L12 12 M12 4 L4 12" /> : null}
      {tone === 'warning' ? <polygon points="8,2 14,13 2,13" /> : null}
      {tone === 'info' ? <circle cx="8" cy="8" r="5" /> : null}
    </svg>
  );
}
