import React, { useEffect, useRef, useState } from 'react';

export interface LiquidTabOption<T extends string = string> {
  id: T;
  label: string;
  badge?: number | string;
  icon?: React.ReactNode;
}

interface LiquidTabsProps<T extends string> {
  tabs: Array<LiquidTabOption<T>>;
  value: T;
  onChange: (next: T) => void;
  size?: 'sm' | 'md';
  fullWidth?: boolean;
  ariaLabel?: string;
}

export function LiquidTabs<T extends string>({
  tabs,
  value,
  onChange,
  size = 'md',
  fullWidth = false,
  ariaLabel = 'View filter',
}: LiquidTabsProps<T>) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const buttonRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const [indicator, setIndicator] = useState<{ left: number; width: number; ready: boolean }>({
    left: 0,
    width: 0,
    ready: false,
  });

  useEffect(() => {
    const updateIndicator = () => {
      const container = containerRef.current;
      const activeBtn = buttonRefs.current[value];
      if (!container || !activeBtn) return;
      const containerRect = container.getBoundingClientRect();
      const btnRect = activeBtn.getBoundingClientRect();
      setIndicator({
        left: btnRect.left - containerRect.left,
        width: btnRect.width,
        ready: true,
      });
    };
    updateIndicator();
    window.addEventListener('resize', updateIndicator);
    return () => window.removeEventListener('resize', updateIndicator);
  }, [value, tabs]);

  return (
    <div
      ref={containerRef}
      role="tablist"
      aria-label={ariaLabel}
      className={`relative inline-flex items-center rounded-xl border border-slate-200 bg-slate-100/90 p-1 dark:border-slate-800 dark:bg-slate-900/90 ${
        fullWidth ? 'w-full' : 'max-w-full overflow-x-auto'
      }`}
    >
      {indicator.ready && (
        <span
          aria-hidden="true"
          style={{
            transform: `translateX(${indicator.left - 4}px)`,
            width: `${indicator.width}px`,
          }}
          className="pointer-events-none absolute top-1 bottom-1 left-1 rounded-lg bg-white shadow-sm ring-1 ring-slate-200/70 transition-[transform,width] duration-200 ease-out dark:bg-slate-800 dark:ring-slate-700/70"
        />
      )}
      {tabs.map((tab) => {
        const active = tab.id === value;
        return (
          <button
            key={tab.id}
            ref={(el) => {
              buttonRefs.current[tab.id] = el;
            }}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(tab.id)}
            className={`relative z-10 inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg font-medium whitespace-nowrap transition-colors ${
              fullWidth ? 'flex-1' : ''
            } ${
              size === 'sm' ? 'min-h-[36px] px-2.5 py-1.5 text-xs' : 'min-h-[40px] px-3.5 py-1.5 text-xs sm:text-sm'
            } ${
              active
                ? 'text-slate-900 dark:text-slate-50'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
            }`}
          >
            {tab.icon}
            <span>{tab.label}</span>
            {tab.badge !== undefined && Number(tab.badge) > 0 && (
              <span
                className={`inline-flex min-w-[18px] items-center justify-center rounded-full px-1.5 py-0.5 text-[10px] font-semibold tabular-nums ${
                  active
                    ? 'bg-blue-600 text-white'
                    : 'bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200'
                }`}
              >
                {tab.badge}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
