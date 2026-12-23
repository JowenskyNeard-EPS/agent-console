import { useState, type ReactElement, type ReactNode } from 'react';

type DisclosureProps = {
  summary: ReactNode;
  children: ReactNode;
  isOpen?: boolean;
  onOpenChange?: (isOpen: boolean) => void;
};

export function Disclosure({
  summary,
  children,
  isOpen,
  onOpenChange,
}: DisclosureProps): ReactElement {
  const [uncontrolledOpen, setUncontrolledOpen] = useState(false);
  const isExpanded = isOpen ?? uncontrolledOpen;
  return (
    <div className="disclosure">
      <button
        type="button"
        className="disclosure-button"
        aria-expanded={isExpanded}
        onClick={() => {
          const nextOpen = !isExpanded;
          if (isOpen === undefined) {
            setUncontrolledOpen(nextOpen);
          }
          onOpenChange?.(nextOpen);
        }}
      >
        {summary}
      </button>
      {isExpanded ? <div className="disclosure-panel">{children}</div> : null}
    </div>
  );
}
