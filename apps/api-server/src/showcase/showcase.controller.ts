import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { SkipThrottle } from '@nestjs/throttler';
import type { Response } from 'express';
import { Role } from 'database';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Public } from '../auth/decorators/public.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import type { AuthenticatedUser } from '../auth/types/authenticated-user.type';
import { UpdateHeroShowcaseDto } from './dto/update-hero-showcase.dto';
import {
  ToggleReviewVisibilityDto,
  UpdateShowcaseTestimonialsDto,
} from './dto/showcase-stories.dto';
import { MAX_SHOWCASE_IMAGE_BYTES, ShowcaseService } from './showcase.service';
import {
  MAX_STORY_MEDIA_BYTES,
  ShowcaseStoriesService,
} from './showcase-stories.service';

@Controller(['api/v1/showcase', 'showcase'])
export class ShowcaseController {
  constructor(
    private readonly showcaseService: ShowcaseService,
    private readonly storiesService: ShowcaseStoriesService,
  ) {}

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

  // Every guest page loads these images; same exemption as the event media routes.
  @SkipThrottle()
  @Public()
  @Get('assets/:assetId/file')
  @Header('Cache-Control', 'public, max-age=31536000, immutable')
  @Header('X-Content-Type-Options', 'nosniff')
  async getShowcaseAssetFile(
    @Param('assetId', ParseUUIDPipe) assetId: string,
    @Res() response: Response,
  ) {
    let asset: Awaited<ReturnType<ShowcaseService['getShowcaseAssetFile']>>;
    try {
      asset = await this.showcaseService.getShowcaseAssetFile(assetId);
    } catch (error) {
      // A missing or briefly unreadable asset must not be cached as the immutable file.
      response.setHeader('Cache-Control', 'no-store');
      throw error;
    }
    if ('redirectUrl' in asset) {
      response.setHeader('Cache-Control', 'public, max-age=86400');
      response.setHeader('Location', asset.redirectUrl);
      response.status(HttpStatus.FOUND);
      return response.end();
    }
    response.type(asset.mimeType);
    response.setHeader('Content-Length', String(asset.size));
    asset.stream.once('error', () => response.destroy());
    return asset.stream.pipe(response);
  }

  // ── Testimonials & Client Portal Reviews ──────────────────────────────────

  @Public()
  @Get('public/stories')
  @Header('Cache-Control', 'no-store')
  getPublicStories() {
    return this.storiesService.getPublicStories();
  }

  @Roles(Role.SUPER_ADMIN)
  @Get('stories')
  @Header('Cache-Control', 'no-store')
  getAdminStories(@CurrentUser() user: AuthenticatedUser) {
    return this.storiesService.getAdminStories(user);
  }

  @Roles(Role.SUPER_ADMIN)
  @Put('testimonials')
  updateTestimonials(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdateShowcaseTestimonialsDto,
  ) {
    return this.storiesService.saveTestimonialsConfig(dto.config, user);
  }

  @Roles(Role.SUPER_ADMIN)
  @Post('stories/media')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: {
        files: 1,
        fileSize: MAX_STORY_MEDIA_BYTES,
      },
    }),
  )
  uploadStoryMedia(
    @CurrentUser() user: AuthenticatedUser,
    @UploadedFile() file: Express.Multer.File,
  ) {
    return this.storiesService.uploadAdminStoryMedia(file, user);
  }

  @Roles(Role.SUPER_ADMIN)
  @Patch('reviews/:reviewId/visibility')
  updateReviewVisibility(
    @CurrentUser() user: AuthenticatedUser,
    @Param('reviewId', ParseUUIDPipe) reviewId: string,
    @Body() dto: ToggleReviewVisibilityDto,
  ) {
    return this.storiesService.setClientReviewVisibility(
      reviewId,
      dto.isVisible,
      user,
    );
  }

  @Roles(Role.SUPER_ADMIN)
  @Delete('reviews/:reviewId')
  deleteReview(
    @CurrentUser() user: AuthenticatedUser,
    @Param('reviewId', ParseUUIDPipe) reviewId: string,
  ) {
    return this.storiesService.deleteClientReview(reviewId, user);
  }
}
