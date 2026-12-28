import React from 'react';
import { Check, CheckCheck, Clock, CornerUpLeft, ShieldAlert, ShieldCheck, X } from 'lucide-react';
import { DecryptedMessage } from '../types';
import { ReactionDockBar, ReactionPills } from './ReactionDock';

interface CommentOpticModalProps {
  message: DecryptedMessage | null;
  senderName: string;
  replyTarget?: DecryptedMessage | null;
  currentUserId: string;
  onClose: () => void;
  onReply: (message: DecryptedMessage) => void;
  onToggleReaction: (messageId: string, emoji: string) => void;
}

export const CommentOpticModal: React.FC<CommentOpticModalProps> = ({
  message,
  senderName,
  replyTarget,
  currentUserId,
  onClose,
  onReply,
  onToggleReaction,
}) => {
  if (!message) return null;

  const isOwn = message.senderId === currentUserId;
  const activeEmojis = Object.entries(message.reactions || {})
    .filter(([, userIds]) => userIds.includes(currentUserId))
    .map(([emoji]) => emoji);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Message details"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-800 dark:bg-slate-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3 dark:border-slate-800">
          <div>
            <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {isOwn ? 'Your message' : senderName}
            </p>
            <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span className="inline-flex items-center gap-1 tabular-nums">
                <Clock className="h-3 w-3" />
                {new Date(message.createdAt).toLocaleString()}
              </span>
              {message.signatureValid === true && (
                <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Verified sender
                </span>
              )}
              {message.signatureValid === false && (
                <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400">
                  <ShieldAlert className="h-3.5 w-3.5" />
                  Signature mismatch
                </span>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close message details"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 space-y-3">
          {replyTarget && (
            <div className="rounded-lg border-l-2 border-blue-500 bg-slate-50 px-3 py-2 text-xs text-slate-600 dark:bg-slate-800/70 dark:text-slate-300">
              <p className="font-semibold text-slate-700 dark:text-slate-200">Replying to</p>
              <p className="mt-0.5 line-clamp-2">
                {replyTarget.deletedForEveryone
                  ? 'Message deleted'
                  : replyTarget.plaintext || replyTarget.attachmentMeta?.name || 'Attachment'}
              </p>
            </div>
          )}

          {message.mediaDataUrl && (
            <img
              src={message.mediaDataUrl}
              alt={message.attachmentMeta?.name || 'Attachment'}
              className="max-h-72 w-full rounded-xl bg-slate-100 object-contain dark:bg-slate-800"
            />
          )}

          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-sm leading-relaxed whitespace-pre-wrap text-slate-900 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-100">
            {message.deletedForEveryone
              ? 'This message was deleted.'
              : message.plaintext || message.attachmentMeta?.name || ''}
          </div>

          {!message.deletedForEveryone && (
            <div className="space-y-2 pt-1">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Quick reactions
              </p>
              <ReactionDockBar
                activeEmojis={activeEmojis}
                onSelect={(emoji) => onToggleReaction(message.id, emoji)}
              />
              <ReactionPills
                reactions={message.reactions}
                currentUserId={currentUserId}
                isOwn={false}
                onToggle={(emoji) => onToggleReaction(message.id, emoji)}
              />
            </div>
          )}
        </div>

        <div className="mt-5 flex items-center justify-between border-t border-slate-100 pt-3 dark:border-slate-800">
          <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
            {isOwn && (
              <>
                {message.status === 'read' ? (
                  <CheckCheck className="h-3.5 w-3.5 text-blue-500" />
                ) : (
                  <Check className="h-3.5 w-3.5" />
                )}
                <span>Status: {message.status}</span>
              </>
            )}
          </div>
          <div className="flex items-center gap-2">
            {!message.deletedForEveryone && (
              <button
                type="button"
                onClick={() => {
                  onReply(message);
                  onClose();
                }}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-500"
              >
                <CornerUpLeft className="h-3.5 w-3.5" />
                Reply
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="inline-flex min-h-[38px] items-center rounded-lg border border-slate-200 px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
