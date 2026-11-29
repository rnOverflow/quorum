import type { ReactNode } from 'react';
export function PageHeader({ title, subtitle, children }: { title: string; subtitle?: string; children?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div><h1 className="text-2xl font-semibold tracking-tight md:text-3xl">{title}</h1>{subtitle && <p className="mt-1 max-w-2xl text-sm text-fog-400">{subtitle}</p>}</div>
      {children}
    </div>
  );
}
export function Empty({ icon, title, children }: { icon: ReactNode; title: string; children?: ReactNode }) {
  return (
    <div className="card flex flex-col items-center gap-3 px-6 py-14 text-center">
      <div className="grid h-12 w-12 place-items-center rounded-2xl bg-white/5 text-fog-400">{icon}</div>
      <p className="font-medium">{title}</p>{children && <div className="max-w-sm text-sm text-fog-400">{children}</div>}
    </div>
  );
}
