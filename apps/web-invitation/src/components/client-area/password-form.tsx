'use client';

import React, { useState } from 'react';
import { MIN_PASSWORD_LENGTH, passwordProblem, sendPassword } from './password-rules';

interface PasswordFormProps {
  /** With `resetToken` the link proves who it is; otherwise the old password does. */
  resetToken?: string;
  onDone: () => void;
  onSignedOut?: () => void;
}

export function PasswordForm({ resetToken, onDone, onSignedOut }: PasswordFormProps) {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [repeated, setRepeated] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const problem = passwordProblem(next, repeated);
    setError(problem);
    if (problem) return;
    setBusy(true);
    const result = resetToken
      ? await sendPassword('/api/client-auth/password-reset', { token: resetToken, newPassword: next })
      : await sendPassword('/api/client-auth/password', { currentPassword: current, newPassword: next });
    setBusy(false);
    if (result.ok) {
      setCurrent('');
      setNext('');
      setRepeated('');
      onDone();
    } else if (result.signedOut && onSignedOut) {
      onSignedOut();
    } else {
      setError(result.message);
    }
  };

  const field = (
    label: string,
    value: string,
    onChange: (value: string) => void,
    autoComplete: string,
    hint?: string,
  ) => (
    <label className="ca-field">
      <span>{label}</span>
      <input
        type="password"
        required
        maxLength={128}
        autoComplete={autoComplete}
        placeholder={hint}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  );

  return (
    <form onSubmit={submit} className="ca-form">
      {resetToken ? null : field('Kata sandi lama', current, setCurrent, 'current-password')}
      {field('Kata sandi baru', next, setNext, 'new-password', `Minimal ${MIN_PASSWORD_LENGTH} karakter`)}
      {field('Ulangi kata sandi baru', repeated, setRepeated, 'new-password')}
      {error ? (
        <p role="alert" className="ca-error">
          {error}
        </p>
      ) : null}
      <button type="submit" className="ca-btn ca-btn--primary" disabled={busy}>
        {busy ? 'Menyimpan…' : 'Simpan kata sandi'}
      </button>
    </form>
  );
}
