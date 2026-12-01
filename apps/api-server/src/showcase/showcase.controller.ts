import {
  Body,
  Controller,
  Get,
  Header,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { Role } from 'database';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Public } from '../auth/decorators/public.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import type { AuthenticatedUser } from '../auth/types/authenticated-user.type';
import { UpdateHeroShowcaseDto } from './dto/update-hero-showcase.dto';
import { MAX_SHOWCASE_IMAGE_BYTES, ShowcaseService } from './showcase.service';

@Controller(['api/v1/showcase', 'showcase'])
export class ShowcaseController {
  constructor(private readonly showcaseService: ShowcaseService) {}

  @Public()
  @Get('public/hero')
  async getPublicHeroShowcase(@Res({ passthrough: true }) res: Response) {
    const { data, source } = await this.showcaseService.getPublicHeroShowcase();
    res.setHeader('X-Showcase-Source', source);
    return data;
  }

  @Roles(Role.SUPER_ADMIN)
  @Get('hero')
  async getAdminHeroShowcase(
    @CurrentUser() user: AuthenticatedUser,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { config, source } =
      await this.showcaseService.getAdminHeroShowcase(user);
    res.setHeader('X-Showcase-Source', source);
    return config;
  }

  @Roles(Role.SUPER_ADMIN)
  @Put('hero')
  updateHeroShowcase(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdateHeroShowcaseDto,
  ) {
    return this.showcaseService.saveHeroShowcase(dto.config, user);
  }

  @Roles(Role.SUPER_ADMIN)
  @Post('hero/reset')
  resetHeroShowcase(@CurrentUser() user: AuthenticatedUser) {
    return this.showcaseService.resetHeroShowcase(user);
  }

  @Roles(Role.SUPER_ADMIN)
  @Post('hero/assets')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: {
        files: 1,
        fileSize: MAX_SHOWCASE_IMAGE_BYTES,
      },
    }),
  )
  uploadShowcaseImage(
    @CurrentUser() user: AuthenticatedUser,
    @UploadedFile() file: Express.Multer.File,
  ) {
    return this.showcaseService.uploadShowcaseImage(file, user);
  }

  @Public()
  @Get('assets/:assetId/file')
  @Header('Cache-Control', 'public, max-age=31536000, immutable')
  @Header('X-Content-Type-Options', 'nosniff')
  async getShowcaseAssetFile(
    @Param('assetId', ParseUUIDPipe) assetId: string,
    @Res() response: Response,
  ) {
    const asset = await this.showcaseService.getShowcaseAssetFile(assetId);
    response.type(asset.mimeType);
    response.setHeader('Content-Length', String(asset.size));
    asset.stream.once('error', () => response.destroy());
    return asset.stream.pipe(response);
  }
}
