'use client';

import React, { useState } from 'react';
import { normalizeEditableContent, TemplateContentEditor } from '../components/template-content-editor';
import { formatDateTime } from '../../utils/event-design';
import type { EventDetail } from '../../utils/load-event-preview-data';

interface EventDataPanelProps {
  eventId: string;
  detail: EventDetail;
  onSaved: (content: Record<string, unknown> | null) => void;
  onDirtyChange: (dirty: boolean) => void;
}

/** Equal for what the form saved and for what the server then sends back. */
export const contentKey = (content: EventDetail['content']) => JSON.stringify(normalizeEditableContent(content));

/** The Data panel of the studio when the design of one event is open: the event's own data. */
export function EventDataPanel({ eventId, detail, onSaved, onDirtyChange }: EventDataPanelProps) {
  const [dirty, setDirty] = useState(false);
  // The content the form was filled with. Newer content from elsewhere refills the form, but never
  // while something typed here is not saved yet.
  const [form, setForm] = useState({ filledWith: contentKey(detail.content), round: 0 });
  const latest = contentKey(detail.content);
  if (!dirty && latest !== form.filledWith) setForm({ filledWith: latest, round: form.round + 1 });

  const timeZone = detail.content?.timeZone;
  return (
    <div className="sx-event-data">
      <p className="sx-hint">Data acara langsung terlihat tamu setelah disimpan.</p>
      <dl className="sx-event-data__facts">
        <dt>Judul</dt>
        <dd>{detail.title}</dd>
        <dt>Tanggal</dt>
        <dd>{formatDateTime(detail.eventDate, typeof timeZone === 'string' ? timeZone : undefined)}</dd>
        <dt>Lokasi</dt>
        <dd>{detail.locationDetails || 'Belum diisi'}</dd>
      </dl>
      <a
        href={`/events/${encodeURIComponent(eventId)}/edit`}
        target="_blank"
        rel="noopener noreferrer"
        className="sx-event-data__link"
      >
        Ubah tanggal dan lokasi ↗
      </a>
      <TemplateContentEditor
        key={form.round}
        eventId={eventId}
        templateId={detail.templateId}
        usesOwnDesign={detail.usesOwnDesign}
        initialContent={detail.content}
        saveLabel="Simpan data"
        onDirtyChange={(next) => {
          setDirty(next);
          onDirtyChange(next);
        }}
        onContentSaved={(content) => {
          setForm((current) => ({ ...current, filledWith: contentKey(content) }));
          onSaved(content);
        }}
      />
    </div>
  );
}
