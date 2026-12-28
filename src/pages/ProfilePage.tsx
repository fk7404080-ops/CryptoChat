import React, { useRef, useState } from 'react';
import { Camera, Loader2, Trash2 } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { AppShell } from '../components/AppShell';
import { Avatar } from '../components/UI';
import { MagneticSaveBar } from '../components/MagneticSaveBar';
import { fileToOptimizedWebp } from '../lib/media';

export const ProfilePage: React.FC = () => {
  const { user, updateProfile, pushToast } = useApp();
  const [fullName, setFullName] = useState(user?.fullName || '');
  const [department, setDepartment] = useState(user?.department || '');
  const [bio, setBio] = useState(user?.bio || '');
  const [avatarWebp, setAvatarWebp] = useState<string | null>(user?.avatarWebp || null);
  const [saving, setSaving] = useState(false);
  const [processingAvatar, setProcessingAvatar] = useState(false);
  const avatarInputRef = useRef<HTMLInputElement>(null);

  if (!user) return null;

  const isDirty =
    fullName !== user.fullName ||
    department !== user.department ||
    bio !== user.bio;

  const handleAvatarFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      pushToast({ variant: 'error', title: 'Please select an image file.' });
      return;
    }
    setProcessingAvatar(true);
    try {
      const optimized = await fileToOptimizedWebp(file, {
        maxDimension: 192,
        quality: 0.82,
        maxBytes: 48 * 1024,
      });
      setAvatarWebp(optimized.dataUrl);
      await updateProfile({
        fullName,
        bio,
        department,
        avatarWebp: optimized.dataUrl,
      });
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Unable to update profile picture',
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setProcessingAvatar(false);
    }
  };

  const handleRemoveAvatar = async () => {
    setProcessingAvatar(true);
    try {
      setAvatarWebp(null);
      await updateProfile({ fullName, bio, department, avatarWebp: null });
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Unable to remove profile picture',
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setProcessingAvatar(false);
    }
  };

  const saveProfileChanges = async () => {
    if (fullName.trim().length < 2) {
      pushToast({ variant: 'error', title: 'Full name must be at least 2 characters.' });
      return;
    }
    setSaving(true);
    try {
      await updateProfile({ fullName, bio, department, avatarWebp });
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Unable to save profile',
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setSaving(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    await saveProfileChanges();
  };

  const handleDiscard = () => {
    setFullName(user.fullName);
    setDepartment(user.department);
    setBio(user.bio);
  };

  return (
    <AppShell title="Profile" breadcrumb="Account">
      <div className="max-w-2xl rounded-xl bg-white dark:bg-[#0d1424] border border-slate-200 dark:border-slate-800/90 p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-slate-200 dark:border-slate-800/80">
          <div className="flex items-center gap-4">
            <Avatar name={user.fullName} avatarWebp={avatarWebp} online={user.online} size="lg" />
            <div>
              <h2 className="font-display font-semibold text-lg text-slate-900 dark:text-slate-100">
                {user.fullName}
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-400">
                @{user.username} · {user.email}
              </p>
              <p className="mt-1 text-xs text-slate-500 tabular-nums">
                Member since {new Date(user.createdAt).toLocaleDateString()}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={avatarInputRef}
              type="file"
              accept="image/*"
              onChange={handleAvatarFile}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => avatarInputRef.current?.click()}
              disabled={processingAvatar}
              className="min-h-[40px] px-3 py-2 rounded-lg bg-slate-100 dark:bg-[#141d33] hover:bg-slate-200 dark:hover:bg-[#17261d] border border-slate-200 dark:border-slate-700/80 text-xs font-medium text-slate-800 dark:text-slate-200 inline-flex items-center gap-1.5"
            >
              {processingAvatar ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Camera className="w-3.5 h-3.5" />
              )}
              <span>{avatarWebp ? 'Change Photo' : 'Upload Photo'}</span>
            </button>
            {avatarWebp && (
              <button
                type="button"
                onClick={handleRemoveAvatar}
                disabled={processingAvatar}
                aria-label="Remove profile photo"
                className="min-h-[40px] px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 inline-flex items-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Remove</span>
              </button>
            )}
          </div>
        </div>

        <form onSubmit={handleSave} className="mt-6 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="prof-name"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                Full name
              </label>
              <input
                id="prof-name"
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg bg-white dark:bg-[#070b16] border border-slate-300 dark:border-slate-700/80 text-base sm:text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
              />
            </div>
            <div>
              <label
                htmlFor="prof-dept"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                Group / Department
              </label>
              <input
                id="prof-dept"
                type="text"
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                placeholder="Optional"
                className="w-full px-3.5 py-2.5 rounded-lg bg-white dark:bg-[#070b16] border border-slate-300 dark:border-slate-700/80 text-base sm:text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="prof-username"
                className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5"
              >
                Username
              </label>
              <input
                id="prof-username"
                type="text"
                value={`@${user.username}`}
                disabled
                className="w-full px-3.5 py-2.5 rounded-lg bg-slate-100 dark:bg-[#070b16]/60 border border-slate-200 dark:border-slate-800 text-base sm:text-sm text-slate-500 dark:text-slate-400 cursor-not-allowed"
              />
            </div>
            <div>
              <label
                htmlFor="prof-email"
                className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5"
              >
                Email address
              </label>
              <input
                id="prof-email"
                type="email"
                value={user.email}
                disabled
                className="w-full px-3.5 py-2.5 rounded-lg bg-slate-100 dark:bg-[#070b16]/60 border border-slate-200 dark:border-slate-800 text-base sm:text-sm text-slate-500 dark:text-slate-400 cursor-not-allowed"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="prof-bio"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
            >
              Bio
            </label>
            <textarea
              id="prof-bio"
              rows={3}
              maxLength={280}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="A short note about yourself…"
              className="w-full px-3.5 py-2.5 rounded-lg bg-white dark:bg-[#070b16] border border-slate-300 dark:border-slate-700/80 text-base sm:text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-blue-500 resize-none"
            />
            <p className="mt-1 text-xs text-slate-500 tabular-nums">{bio.length} / 280 characters</p>
          </div>

          <div className="pt-2 flex justify-end">
            <button
              type="submit"
              disabled={saving || !isDirty}
              className="min-h-[44px] px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-sm font-medium inline-flex items-center gap-2"
            >
              {saving && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>Save Changes</span>
            </button>
          </div>
        </form>

        <MagneticSaveBar
          dirty={isDirty}
          saving={saving}
          onSave={saveProfileChanges}
          onDiscard={handleDiscard}
          label="Unsaved profile edits"
        />
      </div>
    </AppShell>
  );
};
