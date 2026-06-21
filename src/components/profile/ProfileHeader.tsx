'use client';

import { Edit2, Check, X } from 'react-feather';
import { useLocale } from 'next-intl';
import { PLAYER_CONFIG } from '@/lib/types';
import { LOCALE_META } from '@/i18n/locales';
import type { Locale } from '@/i18n/routing';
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
  const dateLocale = LOCALE_META[useLocale() as Locale].dateLocale;
  // Assign a stone based on avatar_seed for visual identity
  const stoneKey = (['R', 'B', 'G', 'Y'] as const)[profile.avatar_seed % 4];
  const stone = PLAYER_CONFIG[stoneKey];

  return (
    <div className="bg-surface-raised rounded-2xl border border-ink-rule p-6 flex items-start gap-6">
      {/* Avatar — large circle with initial */}
      <div className="w-20 h-20 rounded-full bg-surface-overlay flex items-center justify-center text-2xl font-bold text-ink-2 shrink-0">
        {(profile.display_name || profile.username).charAt(0).toUpperCase()}
      </div>

      <div className="flex-1 min-w-0">
        {editing ? (
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={displayName}
              onChange={e => onDisplayNameChange(e.target.value)}
              className="px-3 py-1.5 rounded-lg bg-surface-base border border-ink-rule text-ink-1 text-sm focus:outline-none focus:border-accent"
              placeholder="Display name"
              autoFocus
            />
            <button
              onClick={onSave}
              className="p-1.5 rounded-lg text-sem-win hover:bg-surface-overlay transition-colors cursor-pointer"
            >
              <Check size={16} />
            </button>
            <button
              onClick={onCancel}
              className="p-1.5 rounded-lg text-ink-3 hover:bg-surface-overlay transition-colors cursor-pointer"
            >
              <X size={16} />
            </button>
            {error && <span className="text-xs text-sem-error">{error}</span>}
          </div>
        ) : (
          <div className="flex items-center gap-2">
            <h2 className="text-xl font-serif font-medium text-ink-1 truncate">
              {profile.display_name || profile.username}
            </h2>
            <button
              onClick={onEdit}
              className="p-1 rounded-lg text-ink-4 hover:text-ink-2 transition-colors cursor-pointer"
            >
              <Edit2 size={14} />
            </button>
          </div>
        )}

        {/* Stone assignment */}
        <div className="flex items-center gap-2 mt-1.5">
          <div
            className={`w-4 h-4 rounded-full ${stone.stoneClass}`}
            style={{ boxShadow: '0 1px 0 rgba(0,0,0,0.4), inset 0 -1px 2px rgba(0,0,0,0.35)' }}
          />
          <span className={`text-sm ${stone.text}`}>{stone.kanji} {stone.displayName}</span>
        </div>

        <div className="flex items-center gap-4 mt-2">
          <span className="font-mono text-[11px] tracking-[0.14em] uppercase text-ink-4">@{profile.username}</span>
          <span className="font-mono text-[11px] tracking-[0.14em] uppercase text-ink-4">
            {/* TODO i18n(phase2): move "Joined" into catalog with interpolated {date} for word order */}
            Joined {new Date(profile.created_at).toLocaleDateString(dateLocale, { month: 'short', year: 'numeric' })}
          </span>
        </div>
      </div>
    </div>
  );
}
