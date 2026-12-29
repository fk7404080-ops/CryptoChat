import React from 'react';
import { Loader2 } from 'lucide-react';
import { BrandMark } from './BrandMark';

/**
 * Responsive full-screen loader used while routes or auth are initializing.
 * - Uses dvh (dynamic viewport) so mobile browser bars don't push content off-screen.
 * - Respects safe-area insets (notch / home indicator).
 * - Scales the brand mark and text for phones, tablets and desktops.
 */
export const AppLoader: React.FC<{ label?: string; subtitle?: string }> = ({
  label = 'Loading workspace…',
  subtitle,
}) => (
  <div
    role="status"
    aria-live="polite"
    className="flex min-h-dvh w-full flex-col items-center justify-center gap-4 bg-[var(--cc-canvas)] px-6 text-center pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] text-[var(--cc-text-secondary)]"
  >
    <div className="relative flex h-16 w-16 items-center justify-center sm:h-20 sm:w-20 lg:h-24 lg:w-24">
      <div aria-hidden="true" className="absolute inset-0 rounded-full border-2 border-blue-500/20 border-t-blue-600 animate-spin" />
      <BrandMark className="h-8 w-8 sm:h-10 sm:w-10 lg:h-12 lg:w-12" />
    </div>
    <div className="flex items-center gap-2 text-sm sm:text-base">
      <Loader2 className="h-4 w-4 animate-spin text-blue-700 dark:text-blue-400" aria-hidden="true" />
      <span>{label}</span>
    </div>
    {subtitle && <p className="max-w-xs text-xs text-slate-500 dark:text-slate-400 sm:text-sm">{subtitle}</p>}
  </div>
);
