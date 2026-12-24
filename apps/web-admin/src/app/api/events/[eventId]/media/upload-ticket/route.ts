import { forwardMediaJson } from '../forward-json';

type Context = { params: Promise<{ eventId: string }> };

export async function POST(request: Request, context: Context) {
  return forwardMediaJson(request, context, 'upload-ticket');
}
