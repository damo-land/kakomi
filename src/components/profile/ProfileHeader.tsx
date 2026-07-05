'use client';

import { useLocale } from 'next-intl';
import { LOCALE_META } from '@/i18n/locales';
import type { Locale } from '@/i18n/routing';
import type { Profile } from '@/lib/supabase/types';
import { TextButton } from '@/components/brand/TextLink';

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

  return (
    <div className="flex items-start gap-5">
      {/* Avatar: an ink dot with the initial in paper */}
      <div className="w-16 h-16 rounded-full bg-ink text-paper flex items-center justify-center font-display font-semibold text-2xl shrink-0">
        {(profile.display_name || profile.username).charAt(0).toUpperCase()}
      </div>

      <div className="flex-1 min-w-0">
        {editing ? (
          <div className="flex flex-col gap-2">
            <div className="flex items-center gap-4">
              <input
                type="text"
                value={displayName}
                onChange={e => onDisplayNameChange(e.target.value)}
                className="px-3.5 py-2 rounded-xl bg-transparent border border-hair text-ink text-sm focus:outline-none focus:border-faded w-48"
                placeholder="display name"
                autoFocus
              />
              <TextButton onClick={onSave}>save</TextButton>
              <TextButton onClick={onCancel} className="text-faded">cancel</TextButton>
            </div>
            {error && <span className="type-label text-coral-deep">{error}</span>}
          </div>
        ) : (
          <div className="flex items-baseline gap-4">
            <h2 className="type-title text-ink truncate">
              {profile.display_name || profile.username}
            </h2>
            <TextButton onClick={onEdit} className="text-faded hover:text-ink shrink-0">
              edit
            </TextButton>
          </div>
        )}

        <div className="flex items-center gap-4 mt-2">
          <span className="type-micro text-faded">@{profile.username}</span>
          <span className="type-micro text-faded">
            {/* TODO i18n(phase2): move "Joined" into catalog with interpolated {date} for word order */}
            Joined {new Date(profile.created_at).toLocaleDateString(dateLocale, { month: 'short', year: 'numeric' })}
          </span>
        </div>
      </div>
    </div>
  );
}
