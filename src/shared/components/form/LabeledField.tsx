import { ReactNode } from 'react';

/** Título visible encima del control. El texto del recuadro no alcanza: una fecha sola no dice qué es. */
export function LabeledField({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block min-w-0">
      <span className="mb-1 block text-xs font-medium text-muted-foreground">{label}</span>
      {children}
    </label>
  );
}
