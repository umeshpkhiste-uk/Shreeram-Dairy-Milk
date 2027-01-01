import type { Viewport } from 'next';
import type { ReactNode } from 'react';

import { signOut } from '@/app/login/actions';
import { AdminShell } from '@/components/admin-shell';
import { requireAdmin } from '@/lib/auth';
import { getBusinessSettings } from '@/lib/data/business-settings';
import { createClient } from '@/lib/supabase/server';

/** Lets the phone's bottom bar reach the edge of the screen, clear of the iPhone's own bar. */
export const viewport: Viewport = { viewportFit: 'cover' };

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const supabase = await createClient();
  const [{ profile, email }, business] = await Promise.all([
    requireAdmin(supabase),
    getBusinessSettings(supabase),
  ]);

  return (
    <AdminShell
      businessName={business.business_name}
      tagline={business.tagline}
      address={business.address}
      adminName={profile.full_name}
      adminEmail={email}
      signOutAction={signOut}
    >
      {children}
    </AdminShell>
  );
}
