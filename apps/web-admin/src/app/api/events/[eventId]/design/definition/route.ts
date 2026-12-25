import { proxyEventDesign, type DesignParams } from '../design-proxy';

export async function GET(request: Request, { params }: { params: DesignParams }) {
  return proxyEventDesign(request, params, 'GET', '/definition');
}
