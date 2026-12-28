'use client';

import { useId, useState, type ComponentProps } from 'react';

import { Icon } from './icon';

/** A password box with an eye button that shows or hides what was typed. */
export function PasswordField({
  label,
  className = '',
  ...props
}: { label: string } & Omit<ComponentProps<'input'>, 'type' | 'id'>) {
  const id = useId();
  const [visible, setVisible] = useState(false);

  return (
    <div className="flex flex-col gap-1 text-sm font-medium text-text">
      <label htmlFor={id}>{label}</label>
      <div className="relative">
        <input
          {...props}
          id={id}
          type={visible ? 'text' : 'password'}
          autoCapitalize="none"
          spellCheck={false}
          // Edge draws its own eye; hide it so there is only one.
          className={`${className} w-full pr-11 [&::-ms-reveal]:hidden`}
        />
        <button
          type="button"
          onClick={() => setVisible(!visible)}
          aria-label={visible ? 'Hide password' : 'Show password'}
          title={visible ? 'Hide password' : 'Show password'}
          className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-md text-text-secondary hover:text-text"
        >
          <Icon>
            <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" />
            <circle cx="12" cy="12" r="3" />
            {visible ? <path d="M3 3l18 18" /> : null}
          </Icon>
        </button>
      </div>
    </div>
  );
}
