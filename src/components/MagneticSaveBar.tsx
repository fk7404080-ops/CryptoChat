import React from 'react';
import { Loader2, RotateCcw, Save } from 'lucide-react';

interface MagneticSaveBarProps {
  dirty: boolean;
  saving: boolean;
  onSave: () => void;
  onDiscard: () => void;
  label?: string;
}

export const MagneticSaveBar: React.FC<MagneticSaveBarProps> = ({
  dirty,
  saving,
  onSave,
  onDiscard,
  label = 'You have unsaved changes',
}) => {
  if (!dirty) return null;

  return (
    <div className="sticky bottom-4 z-30 mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-blue-200 bg-white/95 px-4 py-3 shadow-lg backdrop-blur-sm transition-transform duration-200 dark:border-blue-900/60 dark:bg-slate-900/95">
      <div className="flex items-center gap-2.5 text-sm font-medium text-slate-800 dark:text-slate-100">
        <span className="h-2 w-2 rounded-full bg-blue-600 dark:bg-blue-400" />
        <span>{label}</span>
      </div>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onDiscard}
          disabled={saving}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Discard
        </button>
        <button
          type="button"
          onClick={onSave}
          disabled={saving}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-1.5 text-xs font-semibold text-white shadow-sm transition-transform hover:-translate-y-0.5 hover:bg-blue-500 disabled:opacity-60"
        >
          {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
          {saving ? 'Saving...' : 'Save changes'}
        </button>
      </div>
    </div>
  );
};
