import type { ReactNode } from "react";
export default function TablePanel({ children }: { children: ReactNode }) {
  return (
    <div className="bg-white dark:bg-slate-900 rounded-b-xl border border-t-0 border-slate-200 dark:border-slate-700 p-4 shadow-sm">
      {children}
    </div>
  );
}
