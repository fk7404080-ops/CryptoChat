import React, { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Info, X, AlertTriangle, Users } from 'lucide-react';
import { useApp } from '../context/AppContext';

export const Avatar: React.FC<{
  name: string;
  avatarWebp?: string | null;
  online?: boolean;
  isGroup?: boolean;
  size?: 'sm' | 'md' | 'lg';
}> = ({ name, avatarWebp, online, isGroup = false, size = 'md' }) => {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [avatarWebp]);

  const initials =
    name
      .split(' ')
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() || '')
      .join('') || 'CC';

  const sizeClass =
    size === 'sm'
      ? 'w-9 h-9 text-xs'
      : size === 'lg'
        ? 'w-14 h-14 text-lg'
        : 'w-10 h-10 text-sm';

  return (
    <div className="relative shrink-0 inline-flex">
      {avatarWebp && !imgFailed ? (
        <img
          src={avatarWebp}
          alt={name}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className={`${sizeClass} rounded-full object-cover border border-slate-200 dark:border-slate-700/80 bg-slate-100 dark:bg-[#1A2742] select-none`}
        />
      ) : (
        <div
          className={`${sizeClass} rounded-full ${
            isGroup
              ? 'bg-blue-50 dark:bg-[#1A2B4B] border-blue-200 dark:border-blue-800/70 text-blue-700 dark:text-blue-300'
              : 'bg-slate-100 dark:bg-[#1A2742] border-slate-200 dark:border-slate-700/80 text-slate-800 dark:text-slate-200'
          } border font-display font-semibold flex items-center justify-center select-none`}
        >
          {isGroup ? <Users className={size === 'lg' ? 'w-6 h-6' : 'w-4 h-4'} /> : initials}
        </div>
      )}
      {!isGroup && typeof online === 'boolean' && (
        <span
          title={online ? 'Online' : 'Offline'}
          aria-label={online ? 'Online' : 'Offline'}
          className={`absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full border-2 border-white dark:border-[#0d1424] ${
            online ? 'bg-emerald-500' : 'bg-slate-400 dark:bg-slate-500'
          }`}
        />
      )}
    </div>
  );
};

export const ChatRowSkeleton: React.FC<{ count?: number }> = ({ count = 5 }) => (
  <div className="divide-y divide-slate-200/70 dark:divide-slate-800/60" aria-hidden="true">
    {Array.from({ length: count }).map((_, idx) => (
      <div key={idx} className="px-4 py-3.5 flex items-center gap-3 animate-pulse">
        <div className="w-10 h-10 rounded-full bg-slate-200 dark:bg-slate-800 shrink-0" />
        <div className="flex-1 min-w-0 space-y-2">
          <div className="flex items-center justify-between gap-4">
            <div className="h-3.5 w-28 rounded bg-slate-200 dark:bg-slate-800" />
            <div className="h-3 w-10 rounded bg-slate-200 dark:bg-slate-800" />
          </div>
          <div className="h-3 w-44 rounded bg-slate-200/80 dark:bg-slate-800/70" />
        </div>
      </div>
    ))}
  </div>
);

export const MessageListSkeleton: React.FC = () => (
  <div className="space-y-4 py-2" aria-hidden="true">
    <div className="flex justify-start">
      <div className="h-14 w-3/5 sm:w-2/5 rounded-2xl rounded-tl-sm bg-white/80 dark:bg-slate-800/60 animate-pulse" />
    </div>
    <div className="flex justify-end">
      <div className="h-12 w-1/2 sm:w-1/3 rounded-2xl rounded-tr-sm bg-blue-500/20 dark:bg-blue-900/30 animate-pulse" />
    </div>
    <div className="flex justify-start">
      <div className="h-16 w-2/3 sm:w-1/2 rounded-2xl rounded-tl-sm bg-white/80 dark:bg-slate-800/60 animate-pulse" />
    </div>
    <div className="flex justify-end">
      <div className="h-10 w-2/5 sm:w-1/4 rounded-2xl rounded-tr-sm bg-blue-500/20 dark:bg-blue-900/30 animate-pulse" />
    </div>
  </div>
);

export const Modal: React.FC<{
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  maxWidth?: string;
}> = ({ open, onClose, title, description, children, maxWidth = 'max-w-md' }) => {
  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 dark:bg-black/70 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-title"
    >
      <div className="fixed inset-0" onClick={onClose} aria-hidden="true" />
      <div
        className={`relative z-10 w-full ${maxWidth} bg-white dark:bg-[#0d1424] border border-slate-200 dark:border-slate-800 rounded-xl shadow-2xl overflow-hidden`}
      >
        <div className="flex items-start justify-between gap-4 px-6 py-4 border-b border-slate-200 dark:border-slate-800/80">
          <div>
            <h2 id="modal-title" className="text-base font-display font-semibold text-slate-900 dark:text-slate-100">
              {title}
            </h2>
            {description && (
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{description}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800/70 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-6">{children}</div>
      </div>
    </div>
  );
};

export const ToastContainer: React.FC = () => {
  const { toasts, dismissToast } = useApp();

  if (toasts.length === 0) return null;

  return (
    <div
      className="fixed bottom-28 md:bottom-4 right-4 z-50 flex flex-col gap-2 w-full max-w-sm pointer-events-none px-4 sm:px-0"
      aria-live="polite"
    >
      {toasts.map((toast) => {
        const Icon =
          toast.variant === 'success'
            ? CheckCircle2
            : toast.variant === 'error'
              ? AlertCircle
              : toast.variant === 'warning'
                ? AlertTriangle
                : Info;
        const iconColor =
          toast.variant === 'success'
            ? 'text-emerald-600 dark:text-emerald-400'
            : toast.variant === 'error'
              ? 'text-rose-600 dark:text-rose-400'
              : toast.variant === 'warning'
                ? 'text-amber-600 dark:text-amber-400'
                : 'text-blue-700 dark:text-blue-400';

        return (
          <div
            key={toast.id}
            className="pointer-events-auto flex items-start gap-3 p-3.5 rounded-lg bg-white dark:bg-[#141d33] border border-slate-200 dark:border-slate-700/80 shadow-xl"
          >
            <Icon className={`w-4 h-4 mt-0.5 shrink-0 ${iconColor}`} />
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-slate-900 dark:text-slate-100">{toast.title}</p>
              {toast.description && (
                <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  {toast.description}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => dismissToast(toast.id)}
              aria-label="Dismiss notification"
              className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded transition-colors"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
};

export const ToggleSwitch: React.FC<{
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  description?: string;
  disabled?: boolean;
}> = ({ checked, onChange, label, description, disabled }) => (
  <label className="flex items-start justify-between gap-4 py-3 cursor-pointer select-none">
    <div>
      <span className="block text-sm font-medium text-slate-800 dark:text-slate-200">{label}</span>
      {description && (
        <span className="block mt-0.5 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
          {description}
        </span>
      )}
    </div>
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
        checked
          ? 'bg-blue-600 border-blue-600 dark:border-blue-500'
          : 'bg-slate-200 dark:bg-slate-800 border-slate-300 dark:border-slate-700'
      } ${disabled ? 'opacity-50 cursor-not-allowed' : ''}`}
    >
      <span
        className={`inline-block h-4 w-4 rounded-full bg-white shadow-sm transition-transform ${
          checked ? 'translate-x-5' : 'translate-x-1'
        }`}
      />
    </button>
  </label>
);
