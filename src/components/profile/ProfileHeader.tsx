'use client';

import { Edit2, Check, X } from 'react-feather';
import type { Profile } from '@/lib/supabase/types';

interface ProfileHeaderProps {
  profile: Profile;
  editing: boolean;
  displayName: string;
  error?: string | null;
  onDisplayNameChange: (name: string) => void;
  onEdit: () => void;
  onSave: () => void;
  onCancel: () => void;
}

export function ProfileHeader({
  profile,
  editing,
  displayName,
  error,
  onDisplayNameChange,
  onEdit,
  onSave,
  onCancel,
}: ProfileHeaderProps) {
  return (
    <div className="bg-zinc-900 rounded-2xl border border-zinc-700/50 p-5 flex items-center gap-5">
      {/* Avatar placeholder using avatar_seed */}
      <div
        className="w-14 h-14 rounded-full bg-zinc-700 flex items-center justify-center text-xl font-bold text-zinc-300 shrink-0"
      >
        {(profile.display_name || profile.username).charAt(0).toUpperCase()}
      </div>

      <div className="flex-1 min-w-0">
        {editing ? (
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={displayName}
              onChange={e => onDisplayNameChange(e.target.value)}
              className="px-3 py-1.5 rounded-lg bg-zinc-700 border border-zinc-600 text-zinc-200 text-sm focus:outline-none focus:border-indigo-500"
              placeholder="Display name"
              autoFocus
            />
            <button
              onClick={onSave}
              className="p-1.5 rounded-lg text-emerald-400 hover:bg-zinc-700 transition-colors cursor-pointer"
            >
              <Check size={16} />
            </button>
            <button
              onClick={onCancel}
              className="p-1.5 rounded-lg text-zinc-400 hover:bg-zinc-700 transition-colors cursor-pointer"
            >
              <X size={16} />
            </button>
            {error && <span className="text-xs text-rose-400">{error}</span>}
          </div>
        ) : (
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-bold text-zinc-100 truncate">
              {profile.display_name || profile.username}
            </h2>
            <button
              onClick={onEdit}
              className="p-1 rounded-lg text-zinc-500 hover:text-zinc-300 transition-colors cursor-pointer"
            >
              <Edit2 size={14} />
            </button>
          </div>
        )}
        <p className="text-sm text-zinc-500">@{profile.username}</p>
        <p className="text-xs text-zinc-600 mt-1">
          Joined {new Date(profile.created_at).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}
        </p>
      </div>
    </div>
  );
}
