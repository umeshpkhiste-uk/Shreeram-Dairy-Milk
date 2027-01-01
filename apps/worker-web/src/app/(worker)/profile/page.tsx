'use client';

import { useRef, useState } from 'react';

import { ThemeToggle } from '@/components/theme-toggle';
import { Button, Card, DIALOG_CLASS, ErrorText, LoadingState, Title } from '@/components/ui';
import { clearAllLocalData } from '@/lib/db/clear-local-data';
import { getProfile } from '@/lib/db/db';
import { countFailedOutboxItems, countPendingOutboxItems } from '@/lib/db/outbox-repo';
import { useLive } from '@/lib/db/use-live';
import { errorMessage } from '@/lib/error-message';
import { supabase } from '@/lib/supabase/client';
import { SYNC_LOCK } from '@/lib/sync/sync-engine';
import { useIsOnline } from '@/lib/sync/connectivity';

const countUnsynced = async () => (await countPendingOutboxItems()) + (await countFailedOutboxItems());

export default function ProfilePage() {
  const profile = useLive(getProfile, []);
  const isOnline = useIsOnline();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [unsynced, setUnsynced] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!profile) return <LoadingState label="Loading profile…" />;

  async function handleOpen() {
    setError(null);
    setUnsynced(await countUnsynced());
    dialogRef.current?.showModal();
  }

  async function handleSignOut() {
    setBusy(true);
    setError(null);
    // Waits for a running sync: it may be uploading the very records counted
    // below, and its pull must not refill the tables after they're cleared.
    await navigator.locks.request(SYNC_LOCK, async () => {
      const now = await countUnsynced();
      if (now > unsynced) {
        // More would be lost than the pop-up said: show the new number and ask again.
        setUnsynced(now);
        return;
      }
      // Supabase keeps the session if it can't reach the server, so nothing
      // may be discarded until it has really ended.
      const { error: signOutError } = await supabase.auth.signOut();
      if (signOutError) {
        setError(`Could not sign out: ${errorMessage(signOutError)}`);
        return;
      }
      await clearAllLocalData();
      window.location.replace('/login');
    });
    setBusy(false);
  }

  return (
    <>
      <Title>Profile</Title>
      <Card className="flex flex-col gap-1">
        <span className="text-lg font-semibold">{profile.full_name}</span>
        {profile.phone ? <span className="text-text-secondary">{profile.phone}</span> : null}
      </Card>
      <Card className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">Screen colour</h2>
        <ThemeToggle />
      </Card>
      <div className="flex items-center justify-end gap-3">
        {!isOnline ? (
          <p className="text-sm text-text-secondary">Connect to the internet to sign out.</p>
        ) : null}
        <Button variant="danger" onClick={handleOpen} disabled={!isOnline}>
          Sign out
        </Button>
      </div>

      <dialog ref={dialogRef} aria-labelledby="sign-out-title" className={DIALOG_CLASS}>
        <div className="flex flex-col gap-3">
          <h2 id="sign-out-title" className="text-lg font-semibold">
            Sign out?
          </h2>
          {unsynced > 0 ? (
            <p className="rounded-md bg-warning-bg px-3 py-2 text-text">
              {unsynced} delivery record{unsynced === 1 ? ' is' : 's are'} not sent yet and will be lost. Press Cancel
              and wait for the sync to finish first.
            </p>
          ) : (
            <p className="text-text-secondary">You will need to sign in again to see your route.</p>
          )}
          {error ? <ErrorText message={error} /> : null}
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => dialogRef.current?.close()} disabled={busy}>
              Cancel
            </Button>
            <Button variant="danger" onClick={handleSignOut} disabled={busy || !isOnline}>
              {busy ? 'Signing out…' : 'Sign out'}
            </Button>
          </div>
        </div>
      </dialog>
    </>
  );
}
