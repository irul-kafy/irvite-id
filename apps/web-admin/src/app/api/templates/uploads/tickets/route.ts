import { proxyUploadTickets } from '../../upload-proxy';

export async function POST(request: Request) {
  return proxyUploadTickets(request);
}
