import { NextResponse } from 'next/server';
import { CLIENT_PACKAGE_LIMITS } from '@/app/templates/utils/template-package';
import { PREVIEW_API_UNCONFIGURED_MESSAGE, isPreviewApiUnconfigured } from '@/utils/url';

const MB = 1024 * 1024;

/** Room for multipart boundaries, part headers and the asset metadata field (mirrors the API guard). */
const MULTIPART_OVERHEAD_BYTES = 1 * MB;

/**
 * Limits of the template upload proxy routes. They mirror the API's PACKAGE_UPLOAD_LIMITS /
 * UploadSizeGuard, so a package the API accepts also passes this hop.
 */
export const PACKAGE_PROXY_LIMITS = {
  files: CLIENT_PACKAGE_LIMITS.files,
  totalAssetBytes: CLIENT_PACKAGE_LIMITS.totalAssetBytes,
  manifestBytes: CLIENT_PACKAGE_LIMITS.manifestBytes,
  metadataBytes: 8 * 1024,
  requestBytes: CLIENT_PACKAGE_LIMITS.totalAssetBytes + CLIENT_PACKAGE_LIMITS.manifestBytes + MULTIPART_OVERHEAD_BYTES,
} as const;

/** Studio asset upload request: one 30 MB video + its poster + form overhead. */
export const ASSET_PROXY_MAX_REQUEST_BYTES = 36 * MB;

/**
 * The upload routes sit outside the proxy.ts matcher (so Next does not buffer their large
 * bodies for it). This is the proxy's only /api work, done by the routes themselves: the same
 * 503 when a Vercel preview has no API configured.
 */
export function previewUnconfiguredResponse(): NextResponse | null {
  if (!isPreviewApiUnconfigured()) return null;
  return NextResponse.json(
    { message: PREVIEW_API_UNCONFIGURED_MESSAGE, error: PREVIEW_API_UNCONFIGURED_MESSAGE },
    { status: 503 },
  );
}
