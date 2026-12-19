import {
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
  PayloadTooLargeException,
} from '@nestjs/common';
import type { Request } from 'express';
import { TEMPLATE_PACKAGE_LIMITS } from '../template-package';

// Room for multipart boundaries, part headers and the asset metadata field.
const MULTIPART_OVERHEAD_BYTES = 1024 * 1024;

/**
 * True only when the media type itself is application/json. Parameters such as a
 * multipart boundary that happens to contain "application/json" do not count.
 */
export function isJsonMediaType(contentType: string | undefined): boolean {
  return (
    String(contentType ?? '')
      .split(';')[0]
      .trim()
      .toLowerCase() === 'application/json'
  );
}

export const MAX_UPLOAD_REQUEST_BYTES =
  TEMPLATE_PACKAGE_LIMITS.totalAssetBytes +
  TEMPLATE_PACKAGE_LIMITS.manifestBytes +
  MULTIPART_OVERHEAD_BYTES;

/**
 * Refuses template uploads by their declared size before multer buffers the
 * files in memory. Guards run before interceptors, so this runs ahead of
 * AnyFilesInterceptor.
 */
@Injectable()
export class UploadSizeGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();
    if (isJsonMediaType(request.headers['content-type'])) {
      return true;
    }
    const raw = request.headers['content-length'];
    if (raw === undefined || raw === '' || !/^\d+$/.test(raw)) {
      throw new HttpException(
        'Content-Length is required for uploads',
        HttpStatus.LENGTH_REQUIRED,
      );
    }
    if (Number(raw) > MAX_UPLOAD_REQUEST_BYTES) {
      const totalMb = Math.round(
        TEMPLATE_PACKAGE_LIMITS.totalAssetBytes / (1024 * 1024),
      );
      throw new PayloadTooLargeException(
        `upload exceeds ${totalMb} MB in total`,
      );
    }
    return true;
  }
}
