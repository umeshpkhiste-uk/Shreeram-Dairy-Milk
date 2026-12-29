'use client';

import { FIELD_CLASS } from '@/components/ui';
import type { CachedCustomer } from '@/lib/db/db';

export function CustomerSearch({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <input
      type="search"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder="Search name, address or mobile"
      aria-label="Search customers"
      className={FIELD_CLASS}
    />
  );
}

export function matchesSearch(customer: CachedCustomer, search: string): boolean {
  const { full_name, address, locality, mobile_number } = customer;
  return [full_name, address, locality ?? '', mobile_number].join(' ').toLowerCase().includes(search.trim().toLowerCase());
}
