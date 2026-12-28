import React, { useMemo, useState } from 'react';
import { Search, X } from 'lucide-react';

interface EmojiCategory {
  id: string;
  label: string;
  emojis: string[];
}

const EMOJI_CATEGORIES: EmojiCategory[] = [
  {
    id: 'smileys',
    label: 'Smileys',
    emojis: [
      '😀', '😃', '😄', '😁', '😆', '😅', '😂', '🤣', '😊', '😇',
      '🙂', '🙃', '😉', '😌', '😍', '🥰', '😘', '😋', '😜', '🤪',
      '🤨', '🧐', '🤓', '😎', '🤩', '🥳', '😏', '😒', '😔', '😕',
      '😢', '😭', '😤', '😠', '🤯', '😳', '🥺', '🤔', '🤫', '😴',
    ],
  },
  {
    id: 'gestures',
    label: 'Gestures',
    emojis: [
      '👍', '👎', '👌', '🤌', '✌️', '🤞', '🤟', '🤘', '🤙', '👋',
      '🤚', '🖐️', '✋', '👏', '🙌', '👐', '🤝', '🙏', '💪', '👀',
      '❤️', '🧡', '💛', '💚', '💙', '💜', '🖤', '🤍', '💯', '🔥',
    ],
  },
  {
    id: 'objects',
    label: 'Work & Files',
    emojis: [
      '💬', '📎', '📄', '📁', '📌', '📍', '🔒', '🔑', '🛡️', '✅',
      '❌', '⚠️', '⭐', '🎉', '🎊', '🏆', '💡', '📅', '⏰', '🚀',
      '💻', '📱', '📷', '🎧', '☕', '🍵', '🌍', '🏠', '✨', '🎯',
    ],
  },
];

const EMOJI_KEYWORDS: Record<string, string> = {
  '😀': 'smile happy grin',
  '😂': 'laugh lol joy',
  '❤️': 'heart love',
  '👍': 'thumbs up ok yes',
  '👎': 'thumbs down no',
  '🙏': 'please thanks pray',
  '🔥': 'fire lit hot',
  '🎉': 'party celebrate',
  '🔒': 'lock private secure',
  '✅': 'check done yes',
  '❌': 'cross cancel no',
  '🤔': 'think hmm',
  '😎': 'cool sunglasses',
  '👋': 'wave hello hi',
  '🚀': 'rocket launch fast',
  '☕': 'coffee tea',
  '💡': 'idea light',
};

export const EmojiPicker: React.FC<{
  onSelect: (emoji: string) => void;
  onClose: () => void;
}> = ({ onSelect, onClose }) => {
  const [activeTab, setActiveTab] = useState<string>('smileys');
  const [search, setSearch] = useState('');

  const displayedEmojis = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) {
      return EMOJI_CATEGORIES.find((c) => c.id === activeTab)?.emojis || [];
    }
    const all = EMOJI_CATEGORIES.flatMap((c) => c.emojis);
    return all.filter((emoji) => (EMOJI_KEYWORDS[emoji] || '').includes(q));
  }, [activeTab, search]);

  return (
    <div
      role="dialog"
      aria-label="Emoji picker"
      className="w-72 sm:w-80 max-w-[calc(100vw-1.5rem)] rounded-xl bg-white dark:bg-[#0f1a13] border border-slate-200 dark:border-slate-700/90 shadow-2xl overflow-hidden"
    >
      <div className="p-2.5 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2">
        <div className="relative flex-1 min-w-0">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search emoji…"
            aria-label="Search emoji"
            className="w-full pl-8 pr-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-[#070b16] border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-blue-500"
          />
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close emoji picker"
          className="h-8 w-8 rounded-lg flex items-center justify-center text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {!search.trim() && (
        <div className="px-2 pt-2 flex items-center gap-1 border-b border-slate-200/80 dark:border-slate-800/80">
          {EMOJI_CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setActiveTab(cat.id)}
              className={`px-2.5 py-1.5 text-xs font-medium rounded-t-md border-b-2 transition-colors whitespace-nowrap ${
                activeTab === cat.id
                  ? 'border-blue-600 text-blue-700 dark:text-blue-400'
                  : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>
      )}

      <div className="p-2.5 max-h-52 overflow-y-auto grid grid-cols-8 gap-1">
        {displayedEmojis.length === 0 ? (
          <p className="col-span-8 py-6 text-center text-xs text-slate-500">No matching emoji</p>
        ) : (
          displayedEmojis.map((emoji) => (
            <button
              key={emoji}
              type="button"
              onClick={() => onSelect(emoji)}
              className="h-9 w-full rounded-lg text-lg flex items-center justify-center hover:bg-slate-100 dark:hover:bg-slate-800 active:scale-95 transition-transform"
              aria-label={`Insert ${emoji}`}
            >
              {emoji}
            </button>
          ))
        )}
      </div>
    </div>
  );
};
