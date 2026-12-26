import type { NextRequest } from 'next/server';
import { signInThrough } from '@/utils/client-session';

export const POST = (request: NextRequest) => signInThrough(request, 'client-auth/register');
