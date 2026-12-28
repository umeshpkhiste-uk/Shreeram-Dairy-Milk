'use client';

import { useState } from 'react';

const INPUT_CLASS =
  'w-fit rounded-md border border-border bg-surface px-3 py-2 text-sm text-text outline-none focus:border-primary';

/** "From" and "To" in a form, as `from` and `until`. An open end starts empty and may stay so. */
export function DateRange({ day, openEnd = false }: { day: string; openEnd?: boolean }) {
  const [from, setFrom] = useState(day);
  const [until, setUntil] = useState(openEnd ? '' : day);
  return (
    <div className="flex flex-wrap gap-3">
      <label className="flex flex-col gap-1 text-sm font-medium text-text">
        {openEnd ? 'First delivery day' : 'From'}
        <input
          type="date"
          name="from"
          required
          value={from}
          onChange={(e) => {
            setFrom(e.target.value);
            // Never leaves the last day before the first one.
            if (until && until < e.target.value) setUntil(e.target.value);
          }}
          className={INPUT_CLASS}
        />
      </label>
      <label className="flex flex-col gap-1 text-sm font-medium text-text">
        {openEnd ? 'Last day (optional)' : 'To'}
        <input
          type="date"
          name="until"
          required={!openEnd}
          min={from}
          value={until}
          onChange={(e) => setUntil(e.target.value)}
          className={INPUT_CLASS}
        />
      </label>
    </div>
  );
}
