import {
  Controller,
  Get,
  Header,
  Headers,
  Param,
  ParseUUIDPipe,
  Res,
} from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import type { Response } from 'express';
import { Public } from '../auth/decorators/public.decorator';
import {
  sendStoredAsset,
  type StoredAssetFile,
} from '../media/stored-asset-file';
import { PublicDesignAssetsService } from './public-design-assets.service';

// Every guest page loads these files; same exemption as the event media routes.
@SkipThrottle()
@Public()
@Controller(['api/v1/events/public', 'events/public'])
export class PublicDesignAssetsController {
  constructor(private readonly designAssets: PublicDesignAssetsService) {}

  @Get('design-assets/:assetId/file')
  @Header('X-Content-Type-Options', 'nosniff')
  async getFile(
    @Param('assetId', ParseUUIDPipe) assetId: string,
    @Headers('range') rangeHeader: string | undefined,
    @Res() response: Response,
  ) {
    let asset: StoredAssetFile;
    try {
      asset = await this.designAssets.open(assetId);
    } catch (error) {
      // A missing or not yet public file must not be cached as the immutable one.
      response.setHeader('Cache-Control', 'no-store');
      throw error;
    }
    return sendStoredAsset(response, asset, rangeHeader);
  }
}
