'use client';

import React, { useState } from 'react';
import { groupBody, groupValues, scheduleChanged, type FormRow, type FormValues } from './content-form';
import { sendToPortal, type PortalField, type PortalGroup } from './portal-api';
import { usePortal } from './portal-context';

const ROW_NAMES: Record<string, string> = { ceremonies: 'acara', story: 'cerita', giftAccounts: 'rekening' };
/** Extra fields of Acara, until there is a ceremony. */
const DATE_FIELD: PortalField = { key: 'eventDate', label: 'Tanggal acara', type: 'text' };
const PLACE_FIELD: PortalField = { key: 'locationDetails', label: 'Lokasi', type: 'text', maxLength: 191 };

function FieldInput({ field, value, onChange }: { field: PortalField; value: string; onChange: (value: string) => void }) {
  const props = {
    value,
    maxLength: field.maxLength,
    onChange: (change: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
      onChange(change.target.value),
  };
  return (
    <label className={`ca-field${field.type === 'textarea' ? ' pt-wide' : ''}`}>
      <span>
        {field.label}
        {field.required ? null : <small> (opsional)</small>}
      </span>
      {field.type === 'textarea' ? (
        <textarea rows={3} {...props} />
      ) : field.type === 'select' ? (
        <select value={value} onChange={props.onChange}>
          {field.required ? null : <option value="">Tidak dipilih</option>}
          {field.options?.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      ) : field.type === 'datetime' ? (
        <input type="datetime-local" value={value.slice(0, 16)} onChange={props.onChange} />
      ) : field === DATE_FIELD ? (
        <input type="date" value={value} onChange={props.onChange} />
      ) : (
        <input
          {...props}
          autoComplete="off"
          {...(field.type === 'url' || field.key.endsWith('Url') ? { inputMode: 'url' as const, placeholder: 'https://' } : {})}
        />
      )}
    </label>
  );
}

function Rows({ field, rows, onChange }: { field: PortalField; rows: FormRow[]; onChange: (rows: FormRow[]) => void }) {
  const name = ROW_NAMES[field.key] ?? 'baris';
  const full = rows.length >= (field.maxItems ?? Infinity);
  return (
    <div className="pt-rows pt-wide">
      <h3>{field.label}</h3>
      {rows.map((row, index) => (
        <fieldset key={index} className="pt-row">
          <legend>
            {name[0].toUpperCase() + name.slice(1)} {index + 1}
          </legend>
          <div className="pt-fields">
            {field.fields?.map((child) => (
              <FieldInput
                key={child.key}
                field={child}
                value={row[child.key] ?? ''}
                onChange={(value) =>
                  onChange(rows.map((other, at) => (at === index ? { ...other, [child.key]: value } : other)))
                }
              />
            ))}
          </div>
          <button
            type="button"
            className="ca-btn ca-btn--small"
            onClick={() => onChange(rows.filter((_, at) => at !== index))}
          >
            Hapus {name} {index + 1}
          </button>
        </fieldset>
      ))}
      {full ? null : (
        <button type="button" className="ca-btn ca-btn--small" onClick={() => onChange([...rows, {}])}>
          Tambah {name}
        </button>
      )}
    </div>
  );
}

export function ContentGroupForm({
  group,
  extraContent,
}: {
  group: PortalGroup;
  extraContent?: React.ReactNode;
}) {
  const { event, reload, askToSignIn, drafts, setDraft } = usePortal();
  const [saving, setSaving] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [tellGuests, setTellGuests] = useState(false);
  const stored = groupValues(event, group);
  // What is typed waits in the provider, so it survives another page, a reload and a new sign-in.
  const values: FormValues = { ...stored, ...drafts[group.key] };
  const isDirty = Boolean(drafts[group.key]);
  const change = (key: string, value: string | FormRow[]) => {
    setNote(null);
    setDraft(group.key, { ...values, [key]: value });
  };
  const hasCeremony = Array.isArray(values.ceremonies) && values.ceremonies.length > 0;
  const fields = [...group.fields, ...(group.key === 'acara' && !hasCeremony ? [DATE_FIELD, PLACE_FIELD] : [])];

  const save = async () => {
    const body = groupBody(group, values);
    setSaving(true);
    setNote(null);
    const answer = await sendToPortal(`${event.id}/content/${group.key}`, { method: 'PATCH', body });
    if (answer.ok) {
      setTellGuests(
        event.isActivated && group.key === 'acara' && scheduleChanged(groupBody(group, stored), body),
      );
      // Without the new data the form would fall back to the old answers.
      if (await reload()) setDraft(group.key, null);
    } else if (answer.signedOut) askToSignIn();
    setNote(answer.ok ? { ok: true, text: 'Tersimpan.' } : { ok: false, text: answer.message });
    setSaving(false);
  };

  const formId = `prt-form-${group.key}`;

  return (
    <>
      <div className="prt-fb">
        {group.fields.length > 0 ? (
          <form
            id={formId}
            noValidate
            onSubmit={(submit) => {
              submit.preventDefault();
              void save();
            }}
          >
            <fieldset className="pt-plain pt-fields" disabled={saving || event.readOnly}>
              {fields.map((field) =>
                field.type === 'repeater' ? (
                  <Rows
                    key={field.key}
                    field={field}
                    rows={(values[field.key] as FormRow[]) ?? []}
                    onChange={(rows) => change(field.key, rows)}
                  />
                ) : (
                  <FieldInput
                    key={field.key}
                    field={field}
                    value={String(values[field.key] ?? '')}
                    onChange={(value) => change(field.key, value)}
                  />
                ),
              )}
            </fieldset>
          </form>
        ) : null}

        {tellGuests ? (
          <p className="pt-notice" style={{ marginTop: '0.8rem' }}>
            Jadwal atau tempat berubah. Kabari tamu yang sudah menerima undangan
            {event.managePath ? (
              <>
                {' '}
                lewat <a href={event.managePath}>menu Tamu</a>
              </>
            ) : null}
            .
          </p>
        ) : null}

        {extraContent}
      </div>

      {!event.readOnly && group.fields.length > 0 ? (
        <footer>
          {note ? (
            <span role={note.ok ? 'status' : 'alert'} className={note.ok ? 'ca-success' : 'ca-error'}>
              {note.text}
            </span>
          ) : (
            <span className="prt-muted" role="status">
              {isDirty ? 'Ada perubahan yang belum disimpan' : 'Semua perubahan tersimpan'}
            </span>
          )}
          <button
            type="submit"
            form={formId}
            className="prt-btn prt-btn--p"
            disabled={saving || !isDirty}
          >
            {saving ? 'Menyimpan…' : event.isLive ? 'Simpan dan tampilkan ke tamu' : 'Simpan'}
          </button>
        </footer>
      ) : null}
    </>
  );
}
