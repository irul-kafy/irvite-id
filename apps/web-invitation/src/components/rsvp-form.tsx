'use client';

import React, { useState } from 'react';
import { PREVIEW_UNIQUE_CODE } from '../preview/preview-sample-data';
import type { PublicInvitationResponse } from '../types/public-invitation';
import styles from './rsvp-form.module.css';

export type RsvpVariant =
  | 'light'
  | 'dark'
  | 'balinese'
  | 'aetheria'
  | 'ranah-cinta'
  | 'sekar-kedaton'
  | 'royal-velvet'
  | 'opaline-nocturne'
  | 'auto';

export interface RsvpFormProps {
  uniqueCode: string;
  maxPax: number;
  initialRsvp: PublicInvitationResponse['rsvp'];
  className?: string;
  variant?: RsvpVariant;
}

/** What renderers pass on a demo or preview, where no invitation exists. */
const DEMO_CODES: readonly string[] = ['preview-tamu', 'simulasi-tamu', PREVIEW_UNIQUE_CODE];

interface RsvpAnswer {
  response: 'YES' | 'NO';
  pax?: number;
  mealChoice?: string | null;
  memberName?: string;
}

/** The saved answer of a demo, which stays on the page; null for a real invitation. */
export function demoRsvpAnswer(
  uniqueCode: string,
  rsvp: PublicInvitationResponse['rsvp'],
  answer: RsvpAnswer,
): PublicInvitationResponse['rsvp'] | null {
  return DEMO_CODES.includes(uniqueCode) ? { ...rsvp, pax: null, ...answer } : null;
}

function cx(...classes: (string | undefined | null | false)[]): string {
  return Array.from(new Set(classes.filter(Boolean))).join(' ');
}

export function RsvpForm({
  uniqueCode,
  maxPax,
  initialRsvp,
  className,
  variant = 'light',
}: RsvpFormProps) {
  const [rsvp, setRsvp] = useState(initialRsvp);
  const isGroup = Boolean(rsvp.isGroup);
  const mealOptions = Array.isArray(rsvp.mealOptions)
    ? rsvp.mealOptions.filter((m) => typeof m === 'string' && m.trim().length > 0)
    : [];
  const savedMealChoice =
    rsvp.mealChoice && mealOptions.includes(rsvp.mealChoice)
      ? rsvp.mealChoice
      : '';
  const [selectedResponse, setSelectedResponse] = useState<'YES' | 'NO' | null>(
    initialRsvp.response === 'PENDING' ? null : initialRsvp.response
  );
  const [pax, setPax] = useState<number>(initialRsvp.pax || 1);
  const [mealChoice, setMealChoice] = useState<string>(savedMealChoice);
  const [memberName, setMemberName] = useState<string>('');
  const [savedMemberName, setSavedMemberName] = useState<string | null>(
    initialRsvp.memberName ?? null
  );
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  let themeClass = '';
  if (variant === 'dark') {
    themeClass = styles.dark || '';
  } else if (variant === 'balinese') {
    themeClass = styles.balinese || '';
  } else if (variant === 'aetheria') {
    themeClass = styles.aetheria || '';
  } else if (variant === 'ranah-cinta') {
    themeClass = styles.ranahCinta || '';
  } else if (variant === 'sekar-kedaton') {
    themeClass = styles.sekarKedaton || '';
  } else if (variant === 'royal-velvet') {
    themeClass = styles.royalVelvet || '';
  } else if (variant === 'opaline-nocturne') {
    themeClass = styles.opalineNocturne || '';
  } else if (variant === 'auto') {
    themeClass = styles.auto || '';
  }

  const cardClasses = cx(styles.card, 'card', themeClass, className);

  if (!rsvp.canRespond) {
    return (
      <div className={cardClasses} role="status">
        <h3 className={cx(styles.heading, 'heading')}>RSVP sudah ditutup</h3>
        <p className={cx(styles.description, 'description')}>
          {rsvp.response === 'YES'
            ? `Anda telah mengkonfirmasi kehadiran untuk ${rsvp.pax} orang${rsvp.mealChoice ? ` (Menu: ${rsvp.mealChoice})` : ''}.`
            : rsvp.response === 'NO'
            ? 'Anda telah mengkonfirmasi tidak dapat hadir.'
            : 'Waktu konfirmasi kehadiran telah berakhir.'}
        </p>
      </div>
    );
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedResponse) return;

    setIsSubmitting(true);
    setErrorMsg(null);

    const payload: RsvpAnswer = {
      response: selectedResponse,
      ...(selectedResponse === 'YES' ? { pax } : {}),
      ...(selectedResponse === 'YES' && mealOptions.length > 0
        ? { mealChoice: mealChoice || null }
        : {}),
      ...(isGroup ? { memberName: memberName.trim() } : {}),
    };

    const demoAnswer = demoRsvpAnswer(uniqueCode, rsvp, payload);
    if (demoAnswer) {
      setRsvp(demoAnswer);
      setIsSubmitting(false);
      return;
    }

    try {
      const res = await fetch(`/api-proxy/invitations/public/${uniqueCode}/rsvp`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      });

      if (res.status === 409) {
        setRsvp({ ...rsvp, canRespond: false });
        return;
      }

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.message || 'Terjadi kesalahan saat menyimpan RSVP');
      }

      const data = await res.json();
      setRsvp(data.rsvp);
      setSelectedResponse(data.rsvp.response);
      if (data.rsvp.pax) setPax(data.rsvp.pax);
      setMealChoice(data.rsvp.mealChoice ?? '');
      if (isGroup && data.rsvp.memberName) {
        setSavedMemberName(data.rsvp.memberName);
      }
    } catch (err: unknown) {
      if (err instanceof Error) {
        setErrorMsg(err.message);
      } else {
        setErrorMsg('Terjadi kesalahan yang tidak diketahui');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className={cardClasses}>
      <h3 className={cx(styles.heading, 'heading')}>Konfirmasi Kehadiran</h3>
      
      {errorMsg && (
        <div className={cx(styles.notice, styles.error, 'notice', 'error')} role="alert">
          {errorMsg}
        </div>
      )}

      {rsvp.response !== 'PENDING' && (
        <div className={cx(styles.notice, styles.success, 'notice', 'success')} role="status">
          {isGroup && savedMemberName
            ? `Terima kasih ${savedMemberName}! Konfirmasi kehadiran Anda telah disimpan.`
            : 'Berhasil! RSVP Anda telah disimpan.'}
        </div>
      )}

      <form onSubmit={handleSubmit} className={cx(styles.form, 'form')} aria-label="Form konfirmasi kehadiran" aria-busy={isSubmitting}>
        {isGroup && (
          <div className={cx(styles.field, 'field')}>
            <label htmlFor="memberName" className={cx(styles.label, 'label')}>
              Nama Lengkap Anda
            </label>
            <input
              id="memberName"
              type="text"
              maxLength={120}
              value={memberName}
              onChange={(e) => setMemberName(e.target.value)}
              placeholder="Tulis nama lengkap Anda"
              disabled={isSubmitting}
              required
              className={cx(styles.select, 'select')}
            />
          </div>
        )}

        <div className={cx(styles.choices, 'choices')} role="group" aria-label="Pilihan kehadiran">
          <label className={cx(styles.choice, 'choice')}>
            <input
              type="radio"
              name="response"
              value="YES"
              checked={selectedResponse === 'YES'}
              onChange={() => setSelectedResponse('YES')}
              className={cx(styles.radio, 'radio')}
              disabled={isSubmitting}
            />
            <span className={cx(styles.choiceText, 'choiceText')}>
              Ya, saya hadir
            </span>
          </label>
          
          <label className={cx(styles.choice, 'choice')}>
            <input
              type="radio"
              name="response"
              value="NO"
              checked={selectedResponse === 'NO'}
              onChange={() => setSelectedResponse('NO')}
              className={cx(styles.radio, 'radio')}
              disabled={isSubmitting}
            />
            <span className={cx(styles.choiceText, 'choiceText')}>
              Maaf, tidak bisa
            </span>
          </label>
        </div>

        {selectedResponse === 'YES' && maxPax > 1 && (
          <div className={cx(styles.field, 'field')}>
            <label htmlFor="pax" className={cx(styles.label, 'label')}>
              Jumlah Kehadiran (Maksimal {maxPax})
            </label>
            <select
              id="pax"
              value={pax}
              onChange={(e) => setPax(Number(e.target.value))}
              disabled={isSubmitting}
              className={cx(styles.select, 'select')}
            >
              {Array.from({ length: maxPax }, (_, i) => i + 1).map((n) => (
                <option key={n} value={n}>
                  {n} Orang
                </option>
              ))}
            </select>
          </div>
        )}

        {selectedResponse === 'YES' && mealOptions.length > 0 && (
          <div className={cx(styles.field, 'field')}>
            <label htmlFor="mealChoice" className={cx(styles.label, 'label')}>
              Pilihan Menu (Opsional)
            </label>
            <select
              id="mealChoice"
              value={mealChoice}
              onChange={(e) => setMealChoice(e.target.value)}
              disabled={isSubmitting}
              className={cx(styles.select, 'select')}
            >
              <option value="">Belum memilih menu</option>
              {mealOptions.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
            {rsvp.mealChoice && !mealOptions.includes(rsvp.mealChoice) && (
              <p className={cx(styles.description, 'description')}>
                Pilihan sebelumnya: {rsvp.mealChoice}
              </p>
            )}
          </div>
        )}

        <button
          type="submit"
          disabled={
            !selectedResponse ||
            isSubmitting ||
            (isGroup
              ? !memberName.trim()
              : selectedResponse === rsvp.response &&
                (selectedResponse !== 'YES' ||
                  (pax === rsvp.pax && mealChoice === savedMealChoice)))
          }
          className={cx(styles.submit, 'submit')}
        >
          {isSubmitting ? 'Menyimpan...' : 'Simpan RSVP'}
        </button>
      </form>
    </div>
  );
}
