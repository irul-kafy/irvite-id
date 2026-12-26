import type { NextRequest } from 'next/server';
import { forwardAsClient } from '@/utils/client-session';

const forward = (request: NextRequest) => forwardAsClient(request, 'client-auth/drafts');

export { forward as GET, forward as POST };
