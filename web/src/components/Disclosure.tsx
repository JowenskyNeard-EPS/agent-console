import { useState, type ReactElement, type ReactNode } from 'react';

type DisclosureProps = {
  summary: ReactNode;
  children: ReactNode;
};

export function Disclosure({ summary, children }: DisclosureProps): ReactElement {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <div className="disclosure">
      <button
        type="button"
        className="disclosure-button"
        aria-expanded={isOpen}
        onClick={() => {
          setIsOpen(!isOpen);
        }}
      >
        {summary}
      </button>
      {isOpen ? <div className="disclosure-panel">{children}</div> : null}
    </div>
  );
}
