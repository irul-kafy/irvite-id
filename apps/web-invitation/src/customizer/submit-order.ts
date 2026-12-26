export type OrderResult =
  | { kind: 'saved'; referenceCode: string | null; savedPhotosCount: number }
  | { kind: 'signed-out' }
  | { kind: 'refused'; message: string }
  /** The server could not take it: the client can still order through WhatsApp. */
  | { kind: 'not-saved' };

const ORDER_URL = '/api-proxy/events/public/draft';

export async function submitOrder(
  payload: { photos: unknown[] },
  request: typeof fetch = fetch,
): Promise<OrderResult> {
  const send = (photos: unknown[]) =>
    request(ORDER_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...payload, photos }),
    });

  try {
    let res = await send(payload.photos);
    let withPhotos = true;
    if (res.status === 401) return { kind: 'signed-out' };
    if (!res.ok) {
      const problem = await res.json().catch(() => null);
      if (problem?.code === 'DRAFT_LIMIT') return { kind: 'refused', message: String(problem.message) };
      if (payload.photos.length === 0) return { kind: 'not-saved' };
      // Photos must never cost the client their order: send it again without them
      withPhotos = false;
      res = await send([]);
      if (!res.ok) return { kind: 'not-saved' };
    }
    const data = await res.json();
    return {
      kind: 'saved',
      referenceCode: typeof data?.referenceCode === 'string' ? data.referenceCode : null,
      savedPhotosCount: withPhotos && typeof data?.savedPhotosCount === 'number' ? data.savedPhotosCount : 0,
    };
  } catch {
    return { kind: 'not-saved' };
  }
}
