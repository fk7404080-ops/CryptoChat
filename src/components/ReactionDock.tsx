import React from 'react';

export const QUICK_REACTION_EMOJIS = ['👍', '❤️', '😂', '😮', '🔥', '🔒'] as const;

interface ReactionDockBarProps {
  onSelect: (emoji: string) => void;
  activeEmojis?: string[];
}

export const ReactionDockBar: React.FC<ReactionDockBarProps> = ({
  onSelect,
  activeEmojis = [],
}) => {
  return (
    <div
      role="group"
      aria-label="Quick reactions"
      className="inline-flex items-center gap-0.5 rounded-full border border-slate-200 bg-white px-1.5 py-1 shadow-md dark:border-slate-700 dark:bg-slate-900"
    >
      {QUICK_REACTION_EMOJIS.map((emoji) => {
        const selected = activeEmojis.includes(emoji);
        return (
          <button
            key={emoji}
            type="button"
            onClick={() => onSelect(emoji)}
            aria-label={`React with ${emoji}`}
            aria-pressed={selected}
            className={`flex h-8 w-8 items-center justify-center rounded-full text-base transition-transform duration-150 hover:scale-125 active:scale-95 ${
              selected
                ? 'bg-blue-100 ring-1 ring-blue-500/40 dark:bg-blue-950/70'
                : 'hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            {emoji}
          </button>
        );
      })}
    </div>
  );
};

interface ReactionPillsProps {
  reactions?: Record<string, string[]>;
  currentUserId: string;
  isOwn: boolean;
  onToggle: (emoji: string) => void;
}

export const ReactionPills: React.FC<ReactionPillsProps> = ({
  reactions,
  currentUserId,
  isOwn,
  onToggle,
}) => {
  if (!reactions) return null;
  const entries = Object.entries(reactions).filter(([, userIds]) => userIds.length > 0);
  if (entries.length === 0) return null;

  return (
    <div
      className={`mt-1.5 flex flex-wrap gap-1 ${isOwn ? 'justify-end' : 'justify-start'}`}
    >
      {entries.map(([emoji, userIds]) => {
        const reacted = userIds.includes(currentUserId);
        return (
          <button
            key={emoji}
            type="button"
            onClick={() => onToggle(emoji)}
            className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium tabular-nums transition-all ${
              reacted
                ? 'border-blue-400/70 bg-blue-50 text-blue-700 dark:border-blue-500/60 dark:bg-blue-950/60 dark:text-blue-200'
                : 'border-slate-200 bg-white/95 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
            }`}
          >
            <span>{emoji}</span>
            <span>{userIds.length}</span>
          </button>
        );
      })}
    </div>
  );
};
