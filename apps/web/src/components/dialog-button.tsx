'use client';

import { useRef, type ReactNode } from 'react';

import { PrimaryButton, SecondaryButton } from './buttons';

/** A button that opens a pop-up. A form inside closes it with `closeDialog` once saved. */
export function DialogButton({ label, title, children }: { label: string; title: string; children: ReactNode }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  return (
    <>
      <PrimaryButton type="button" onClick={() => dialogRef.current?.showModal()}>
        {label}
      </PrimaryButton>
      <dialog
        ref={dialogRef}
        aria-label={title}
        className="m-auto w-[calc(100%-2rem)] max-w-xl rounded-lg border border-border bg-surface p-6 text-left text-text shadow-lg backdrop:bg-black/50"
      >
        <div className="mb-4 flex items-center justify-between gap-4">
          <h2 className="text-lg font-semibold">{title}</h2>
          <SecondaryButton type="button" onClick={() => dialogRef.current?.close()}>
            Close
          </SecondaryButton>
        </div>
        {children}
      </dialog>
    </>
  );
}

/** Empties the form and closes the pop-up it is in. */
export function closeDialog(form: HTMLFormElement) {
  form.reset();
  form.closest('dialog')?.close();
}
