import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { DraftDeleteView, deleteClientDraft, type DeletePhase } from './draft-delete-button';

type ButtonElement = React.ReactElement<{ children?: React.ReactNode; onClick?: () => void; disabled?: boolean }>;

function buttons(node: React.ReactNode): ButtonElement[] {
  return React.Children.toArray(node).flatMap((child) => {
    if (!React.isValidElement(child)) return [];
    const element = child as ButtonElement;
    return element.type === 'button' ? [element] : buttons(element.props.children);
  });
}

function view(phase: DeletePhase) {
  const calls: string[] = [];
  const tree = DraftDeleteView({
    title: 'Raka & Sinta',
    phase,
    onAsk: () => calls.push('ask'),
    onCancel: () => calls.push('cancel'),
    onConfirm: () => calls.push('confirm'),
  });
  const press = (label: string) => {
    const button = buttons(tree).find((item) => item.props.children === label);
    assert.ok(button, `tombol "${label}" tidak ada`);
    button.props.onClick?.();
  };
  return { calls, tree, press, html: renderToStaticMarkup(tree) };
}

describe('Konfirmasi hapus draft', () => {
  it('klik pertama hanya bertanya, tidak menghapus', () => {
    const { calls, press, html } = view('idle');
    assert.doesNotMatch(html, /Ya, hapus/);
    press('Hapus');
    assert.deepEqual(calls, ['ask']);
  });

  it('menanyakan dulu, lalu Batal dan Ya, hapus melakukan tugasnya masing-masing', () => {
    const { calls, press, html } = view('confirm');
    assert.match(html, /Hapus draft ini\?/);
    assert.match(html, /aria-label="Konfirmasi hapus draft Raka &amp; Sinta"/);
    press('Batal');
    press('Ya, hapus');
    assert.deepEqual(calls, ['cancel', 'confirm']);
  });

  it('mengunci kedua tombol selagi menghapus', () => {
    const all = buttons(view('deleting').tree);
    assert.deepEqual(all.map((item) => item.props.children), ['Batal', 'Menghapus…']);
    assert.ok(all.every((item) => item.props.disabled));
  });

  it('memberi tahu kalau gagal dan bisa dicoba lagi', () => {
    const { calls, press, html } = view('failed');
    assert.match(html, /role="alert"/);
    assert.match(html, /Gagal menghapus\. Coba lagi\./);
    press('Ya, hapus');
    assert.deepEqual(calls, ['confirm']);
  });
});

describe('deleteClientDraft', () => {
  it('mengirim DELETE untuk draft itu dan melaporkan berhasil', async () => {
    const sent: [string, string | undefined][] = [];
    const ok = await deleteClientDraft('a/b c', async (url, init) => {
      sent.push([String(url), init?.method]);
      return new Response(null, { status: 200 });
    });
    assert.equal(ok, true);
    assert.deepEqual(sent, [['/api/client-auth/drafts/a%2Fb%20c', 'DELETE']]);
  });

  it('melaporkan gagal saat server menolak atau jaringan putus', async () => {
    assert.equal(await deleteClientDraft('x', async () => new Response(null, { status: 500 })), false);
    assert.equal(await deleteClientDraft('x', async () => { throw new TypeError('offline'); }), false);
  });
});
