import React, { useEffect, useState } from 'react';
import { Check, Download, Loader2 } from 'lucide-react';

interface LiveDownloadButtonProps {
  label: string;
  filename: string;
  getBlob: () => Promise<Blob>;
  size?: 'sm' | 'md';
  variant?: 'secondary' | 'ghost' | 'bubble-own' | 'bubble-peer';
  className?: string;
}

export const LiveDownloadButton: React.FC<LiveDownloadButtonProps> = ({
  label,
  filename,
  getBlob,
  size = 'md',
  variant = 'secondary',
  className = '',
}) => {
  const [phase, setPhase] = useState<'idle' | 'progress' | 'done'>('idle');
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (phase !== 'done') return;
    const t = setTimeout(() => {
      setPhase('idle');
      setProgress(0);
    }, 2400);
    return () => clearTimeout(t);
  }, [phase]);

  const handleDownload = async () => {
    if (phase === 'progress') return;
    setError(null);
    setPhase('progress');
    setProgress(22);

    try {
      const blob = await getBlob();
      setProgress(65);
      // Stream-read the blob in chunks when supported so real progress reflects byte transfer
      const chunks: BlobPart[] = [];
      if (typeof blob.stream === 'function' && blob.size > 0) {
        const reader = blob.stream().getReader();
        let received = 0;
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value) {
            chunks.push(value);
            received += value.byteLength;
            setProgress(Math.min(98, Math.max(65, Math.round((received / blob.size) * 100))));
          }
        }
      } else {
        chunks.push(blob);
      }

      const finalBlob = new Blob(chunks, { type: blob.type || 'application/octet-stream' });
      const url = URL.createObjectURL(finalBlob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1500);

      setProgress(100);
      setPhase('done');
    } catch (err) {
      setPhase('idle');
      setProgress(0);
      setError(err instanceof Error ? err.message : 'Download failed');
    }
  };

  const baseStyle =
    variant === 'bubble-own'
      ? 'border-blue-400/40 bg-blue-700/45 text-white hover:bg-blue-700/70'
      : variant === 'bubble-peer'
      ? 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
      : variant === 'ghost'
      ? 'border-transparent bg-transparent text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800'
      : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700';

  const sizeStyle =
    size === 'sm' ? 'min-h-[34px] px-2.5 py-1 text-xs' : 'min-h-[42px] px-3.5 py-2 text-sm';

  return (
    <div className="inline-flex flex-col gap-1">
      <button
        type="button"
        onClick={handleDownload}
        disabled={phase === 'progress'}
        className={`relative inline-flex items-center justify-center gap-2 overflow-hidden rounded-lg border font-medium transition-colors ${sizeStyle} ${baseStyle} ${className}`}
      >
        {phase === 'progress' && (
          <span
            aria-hidden="true"
            style={{ width: `${progress}%` }}
            className="pointer-events-none absolute inset-y-0 left-0 bg-blue-500/20 transition-[width] duration-150"
          />
        )}
        <span className="relative z-10 inline-flex items-center gap-1.5">
          {phase === 'progress' ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : phase === 'done' ? (
            <Check className="h-3.5 w-3.5 text-emerald-500" />
          ) : (
            <Download className="h-3.5 w-3.5" />
          )}
          <span className="tabular-nums">
            {phase === 'progress'
              ? `Downloading ${progress}%`
              : phase === 'done'
              ? 'Saved'
              : label}
          </span>
        </span>
      </button>
      {error && <span className="text-[11px] text-red-500">{error}</span>}
    </div>
  );
};
