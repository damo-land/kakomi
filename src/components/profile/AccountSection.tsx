'use client';

import { useState } from 'react';
import { useRouter } from '@/i18n/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { createClient } from '@/lib/supabase/client';
import { apiFetch } from '@/lib/api';
import { TextButton } from '@/components/brand/TextLink';
import type { Profile } from '@/lib/supabase/types';

/** Your account actions (inside the account menu): edit name, sign out, delete account. */
export function AccountSection({ profile }: { profile: Profile }) {
  const { refreshProfile, signOut } = useAuth();
  const router = useRouter();

  const [editing, setEditing] = useState(false);
  const [displayName, setDisplayName] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const startEditing = () => {
    setDisplayName(profile.display_name || '');
    setSaveError(null);
    setEditing(true);
  };

  const cancelEditing = () => {
    setEditing(false);
    setSaveError(null);
  };

  const handleSave = async () => {
    setSaving(true);
    setSaveError(null);
    try {
      const supabase = createClient();
      const { error } = await supabase
        .from('profiles')
        .update({ display_name: displayName })
        .eq('id', profile.id)
        .select()
        .single();
      if (error) {
        setSaveError('That name did not save. Try again.');
        return;
      }
      await refreshProfile();
      setEditing(false);
    } catch {
      // A dropped network throws instead of returning an error
      setSaveError('That name did not save. Try again.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteAccount = async () => {
    setDeleting(true);
    setDeleteError(null);
    try {
      const res = await apiFetch('/api/account/delete', { method: 'POST' });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        setDeleteError(d.error || 'Your account was not deleted. Try again.');
        setDeleting(false);
        return;
      }
      await signOut();
      router.replace('/');
    } catch {
      setDeleteError('The network dropped. Try again.');
      setDeleting(false);
    }
  };

  return (
    <section className="flex flex-col items-start gap-4 pt-2">

      {editing ? (
        <form
          className="flex flex-col gap-2 w-full"
          onSubmit={e => { e.preventDefault(); handleSave(); }}
        >
          {/* 16px text so iOS does not zoom on focus (D3); the row wraps on narrow phones */}
          <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
            <input
              type="text"
              value={displayName}
              onChange={e => setDisplayName(e.target.value)}
              aria-label="display name"
              placeholder="display name"
              autoFocus
              className="px-3.5 py-2.5 rounded-xl bg-transparent border border-hair text-ink text-base focus:outline-none focus:border-faded transition-colors w-full max-w-xs"
            />
            <TextButton type="submit" disabled={saving} className="disabled:opacity-40">
              {saving ? 'saving' : 'save'}
            </TextButton>
            <TextButton type="button" onClick={cancelEditing} className="text-faded hover:text-ink">
              cancel
            </TextButton>
          </div>
          {saveError && <span className="type-label text-coral-deep">{saveError}</span>}
        </form>
      ) : (
        <TextButton onClick={startEditing}>edit name</TextButton>
      )}

      <TextButton onClick={() => signOut()} className="text-faded hover:text-ink">
        sign out
      </TextButton>

      {!confirmDelete ? (
        <TextButton onClick={() => setConfirmDelete(true)} className="text-coral-deep">
          delete my account
        </TextButton>
      ) : (
        <div className="flex flex-col gap-3">
          <p className="type-label text-faded">
            This permanently deletes your account, profile and rating history. Your past
            games stay but are no longer linked to you. This cannot be undone.
          </p>
          {deleteError && <p className="type-label text-coral-deep">{deleteError}</p>}
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <TextButton
              disabled={deleting}
              onClick={handleDeleteAccount}
              className="text-coral-deep disabled:opacity-40"
            >
              {deleting ? 'deleting' : 'yes, delete my account'}
            </TextButton>
            <TextButton
              disabled={deleting}
              onClick={() => { setConfirmDelete(false); setDeleteError(null); }}
              className="text-faded hover:text-ink"
            >
              cancel
            </TextButton>
          </div>
        </div>
      )}
    </section>
  );
}
