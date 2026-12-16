import type { ReactElement, ReactNode, Ref } from 'react';

type ButtonProps = {
  variant: 'primary' | 'secondary' | 'danger';
  children: ReactNode;
  onClick: () => void;
  disabled?: boolean;
  focusRef?: Ref<HTMLButtonElement>;
};

export function Button({
  variant,
  children,
  onClick,
  disabled = false,
  focusRef,
}: ButtonProps): ReactElement {
  return (
    <button
      ref={focusRef}
      type="button"
      className={`button button--${variant}`}
      onClick={onClick}
      disabled={disabled}
    >
      {children}
    </button>
  );
}
