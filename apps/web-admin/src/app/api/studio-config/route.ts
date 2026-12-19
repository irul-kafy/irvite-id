import { NextResponse } from 'next/server';
import { isTemplateStudioV2Enabled } from '@/utils/feature-flags';

export async function GET() {
  return NextResponse.json(
    {
      templateStudioV2: isTemplateStudioV2Enabled(process.env),
    },
    {
      headers: {
        'Cache-Control': 'no-store',
      },
    },
  );
}
