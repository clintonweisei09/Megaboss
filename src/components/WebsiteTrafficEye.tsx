import { useState } from 'react';
import { Eye } from 'lucide-react';

interface WebsiteTrafficEyeProps {
  totalVisitors: number;
  totalViews: number;
}

export function WebsiteTrafficEye({ totalVisitors, totalViews }: WebsiteTrafficEyeProps) {
  const [open, setOpen] = useState(false);

  return (
    <div
      className="relative shrink-0"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        aria-label={`Website traffic: ${totalVisitors.toLocaleString()} total visitors and ${totalViews.toLocaleString()} total looks`}
      >
        <Eye className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
        <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
          {totalVisitors.toLocaleString()}
        </span>
        <span className="hidden sm:inline text-slate-500 dark:text-slate-400">visitors</span>
        <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
          ·
        </span>
        <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
          {totalViews.toLocaleString()}
        </span>
        <span className="hidden sm:inline text-slate-500 dark:text-slate-400">looks</span>
      </button>

      {open && (
        <div
          role="tooltip"
          className="absolute right-0 top-full mt-2 w-60 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-3 shadow-lg z-50 text-xs space-y-2"
        >
          <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-slate-100">
            <Eye className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
            <span>Website Traffic Overview</span>
          </div>
          <div className="space-y-1.5 pt-1 border-t border-slate-100 dark:border-slate-800">
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500 dark:text-slate-400">Total Visitors</span>
              <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                {totalVisitors.toLocaleString()}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500 dark:text-slate-400">Total Website Looks</span>
              <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                {totalViews.toLocaleString()}
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
