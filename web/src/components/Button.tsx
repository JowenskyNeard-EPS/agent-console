import type { ReactElement, ReactNode, Ref } from 'react';

type ButtonProps = {
  variant: 'primary' | 'secondary' | 'danger';
  children: ReactNode;
  onClick: () => void;
  disabled?: boolean;
  describedBy?: string;
  focusRef?: Ref<HTMLButtonElement>;
};

export function Button({
  variant,
  children,
  onClick,
  disabled = false,
  describedBy,
  focusRef,
}: ButtonProps): ReactElement {
  return (
    <button
      ref={focusRef}
      type="button"
      className={`button button--${variant}`}
      onClick={onClick}
      disabled={disabled}
      aria-describedby={describedBy}
    >
      {children}
    </button>
  );
}
