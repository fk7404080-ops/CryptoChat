import React, { useEffect, useState } from 'react';
import { Check, Loader2, X } from 'lucide-react';

interface SplitConfirmButtonProps {
  label: string;
  confirmLabel?: string;
  cancelLabel?: string;
  icon?: React.ReactNode;
  onConfirm: () => Promise<void> | void;
  disabled?: boolean;
  tone?: 'danger' | 'warning';
  size?: 'sm' | 'md';
  fullWidth?: boolean;
}

export const SplitConfirmButton: React.FC<SplitConfirmButtonProps> = ({
  label,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  icon,
  onConfirm,
  disabled = false,
  tone = 'danger',
  size = 'md',
  fullWidth = false,
}) => {
  const [armed, setArmed] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!armed || busy) return;
    const timer = setTimeout(() => setArmed(false), 6000);
    return () => clearTimeout(timer);
  }, [armed, busy]);

  const handleConfirm = async () => {
    setBusy(true);
    try {
      await onConfirm();
    } finally {
      setBusy(false);
      setArmed(false);
    }
  };

  const sizeClass =
    size === 'sm' ? 'min-h-[36px] px-3 py-1.5 text-xs' : 'min-h-[44px] px-4 py-2 text-sm';

  if (!armed) {
    return (
      <button
        type="button"
        disabled={disabled}
        onClick={() => setArmed(true)}
        className={`inline-flex items-center justify-center gap-2 rounded-lg border font-medium transition-colors disabled:opacity-50 ${
          fullWidth ? 'w-full' : ''
        } ${sizeClass} ${
          tone === 'danger'
            ? 'border-red-300 bg-red-50 text-red-700 hover:bg-red-100 dark:border-red-900/70 dark:bg-red-950/40 dark:text-red-300 dark:hover:bg-red-950/70'
            : 'border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100 dark:border-amber-900/70 dark:bg-amber-950/40 dark:text-amber-300 dark:hover:bg-amber-950/70'
        }`}
      >
        {icon}
        <span>{label}</span>
      </button>
    );
  }

  return (
    <div
      className={`inline-flex items-stretch overflow-hidden rounded-lg border ${
        fullWidth ? 'w-full' : ''
      } ${
        tone === 'danger'
          ? 'border-red-500/40 dark:border-red-700/60'
          : 'border-amber-500/40 dark:border-amber-700/60'
      }`}
    >
      <button
        type="button"
        disabled={busy || disabled}
        onClick={handleConfirm}
        className={`inline-flex flex-1 items-center justify-center gap-1.5 font-semibold text-white transition-colors disabled:opacity-60 ${sizeClass} ${
          tone === 'danger' ? 'bg-red-600 hover:bg-red-700' : 'bg-amber-600 hover:bg-amber-700'
        }`}
      >
        {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
        <span>{busy ? 'Working...' : confirmLabel}</span>
      </button>
      <button
        type="button"
        disabled={busy}
        onClick={() => setArmed(false)}
        aria-label={cancelLabel}
        className={`inline-flex items-center justify-center gap-1 border-l border-slate-200 bg-white px-3 text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 ${
          size === 'sm' ? 'min-h-[36px] text-xs' : 'min-h-[44px] text-sm'
        }`}
      >
        <X className="h-3.5 w-3.5" />
        <span>{cancelLabel}</span>
      </button>
    </div>
  );
};
