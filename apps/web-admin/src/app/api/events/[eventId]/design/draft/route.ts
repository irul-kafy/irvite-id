import { proxyEventDesign, type DesignParams } from '../design-proxy';

export async function POST(request: Request, { params }: { params: DesignParams }) {
  return proxyEventDesign(request, params, 'POST', '/draft');
}

export async function PATCH(request: Request, { params }: { params: DesignParams }) {
  return proxyEventDesign(request, params, 'PATCH', '/draft');
}
