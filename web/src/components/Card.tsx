import type { ReactElement, ReactNode } from 'react';

type CardProps = {
  title: string;
  children: ReactNode;
};

export function Card({ title, children }: CardProps): ReactElement {
  return (
    <section className="card stack">
      <h2>{title}</h2>
      {children}
    </section>
  );
}
