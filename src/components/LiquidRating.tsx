import React, { useEffect, useState } from 'react';
import { Check, Loader2, Send, Star } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { submitExperienceFeedbackToFirestore } from '../lib/firebase';
import { ExperienceFeedbackEntry, ExperienceFeedbackSummary } from '../types';

const RATING_LABELS: Record<number, string> = {
  1: 'Needs work',
  2: 'Fair',
  3: 'Good',
  4: 'Very good',
  5: 'Excellent',
};

export const LiquidRating: React.FC = () => {
  const { apiFetch, pushToast } = useApp();
  const [summary, setSummary] = useState<ExperienceFeedbackSummary | null>(null);
  const [selected, setSelected] = useState<number>(5);
  const [hovered, setHovered] = useState<number | null>(null);
  const [category, setCategory] = useState<'general' | 'messaging' | 'security' | 'mobile'>(
    'general'
  );
  const [comment, setComment] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    let active = true;
    apiFetch<ExperienceFeedbackSummary>('/api/feedback/summary')
      .then((res) => {
        if (!active) return;
        setSummary(res);
        if (res.myLatest) {
          setSelected(res.myLatest.rating);
          setCategory(res.myLatest.category);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [apiFetch]);

  const activeRating = hovered ?? selected;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setSavedNotice(false);
    try {
      const res = await apiFetch<{ feedback: ExperienceFeedbackEntry }>('/api/feedback', {
        method: 'POST',
        headers: { 'Idempotency-Key': crypto.randomUUID() },
        body: JSON.stringify({ rating: selected, category, comment: comment.trim() }),
      });
      await submitExperienceFeedbackToFirestore({
        id: res.feedback.id,
        rating: res.feedback.rating,
        category: res.feedback.category,
        comment: res.feedback.comment,
      }).catch(() => false);
      const updated = await apiFetch<ExperienceFeedbackSummary>('/api/feedback/summary');
      setSummary(updated);
      setComment('');
      setSavedNotice(true);
      pushToast({
        variant: 'success',
        title: 'Feedback saved',
        description: `Rated ${selected}/5 (${RATING_LABELS[selected]}).`,
      });
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Could not save feedback',
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Rate Your CryptoChat Experience
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Help refine messaging speed, mobile ergonomics, and security controls.
          </p>
        </div>
        {summary && summary.totalCount > 0 && (
          <div className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 tabular-nums dark:border-slate-800 dark:bg-slate-800/70 dark:text-slate-200">
            <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
            <span>{summary.averageRating.toFixed(1)}</span>
            <span className="text-slate-400">({summary.totalCount})</span>
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div
          className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 p-1.5 dark:border-slate-800 dark:bg-slate-950/60"
          onMouseLeave={() => setHovered(null)}
        >
          {[1, 2, 3, 4, 5].map((score) => {
            const lit = score <= activeRating;
            return (
              <button
                key={score}
                type="button"
                onMouseEnter={() => setHovered(score)}
                onClick={() => setSelected(score)}
                aria-label={`Rate ${score} out of 5`}
                aria-pressed={selected === score}
                className={`flex h-10 w-10 items-center justify-center rounded-lg transition-all duration-150 ${
                  lit
                    ? 'scale-105 bg-amber-500/15 text-amber-500'
                    : 'text-slate-400 hover:text-slate-600 dark:text-slate-600 dark:hover:text-slate-300'
                }`}
              >
                <Star className={`h-5 w-5 ${lit ? 'fill-amber-400 text-amber-400' : ''}`} />
              </button>
            );
          })}
        </div>
        <span className="text-xs font-semibold text-blue-700 dark:text-blue-400">
          {RATING_LABELS[activeRating]} ({activeRating}/5)
        </span>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
            Area
          </label>
          <select
            value={category}
            onChange={(e) =>
              setCategory(e.target.value as 'general' | 'messaging' | 'security' | 'mobile')
            }
            className="min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          >
            <option value="general">Overall experience</option>
            <option value="messaging">Messaging & calls</option>
            <option value="security">Account & verification</option>
            <option value="mobile">Mobile layout</option>
          </select>
        </div>
        <div className="sm:col-span-2">
          <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
            Optional note
          </label>
          <div className="flex gap-2">
            <input
              type="text"
              value={comment}
              maxLength={400}
              onChange={(e) => setComment(e.target.value)}
              placeholder="Share what worked smoothly or what we should improve..."
              className="min-h-[42px] min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex min-h-[42px] shrink-0 items-center gap-1.5 rounded-lg bg-blue-600 px-4 text-sm font-semibold text-white transition-colors hover:bg-blue-500 disabled:opacity-60"
            >
              {submitting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : savedNotice ? (
                <Check className="h-4 w-4" />
              ) : (
                <Send className="h-4 w-4" />
              )}
              <span>{savedNotice ? 'Saved' : 'Submit'}</span>
            </button>
          </div>
        </div>
      </div>
    </form>
  );
};
