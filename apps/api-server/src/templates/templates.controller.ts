import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Delete,
  Param,
  Query,
  ParseUUIDPipe,
  UploadedFiles,
  UseInterceptors,
  UseGuards,
  Res,
  Header,
  Headers,
  ForbiddenException,
} from '@nestjs/common';
import { AnyFilesInterceptor } from '@nestjs/platform-express';
import { SkipThrottle } from '@nestjs/throttler';
import type { Response } from 'express';
import { TemplatesService } from './templates.service';
import { TEMPLATE_PACKAGE_LIMITS } from './template-package';
import { CreateTemplateDto } from './dto/create-template.dto';
import { UpdateTemplateDto } from './dto/update-template.dto';
import { UploadTicketsDto } from './dto/upload-tickets.dto';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Public } from '../auth/decorators/public.decorator';
import { Role } from 'database';
import { sendStoredAsset } from '../media/stored-asset-file';
import { isJsonMediaType, UploadSizeGuard } from './guards/upload-size.guard';

// Multer counts files and fields together as parts.
export const PACKAGE_UPLOAD_LIMITS = {
  files: TEMPLATE_PACKAGE_LIMITS.files,
  fileSize: TEMPLATE_PACKAGE_LIMITS.videoBytes,
  fields: 2,
  fieldSize: TEMPLATE_PACKAGE_LIMITS.manifestBytes,
  parts: TEMPLATE_PACKAGE_LIMITS.files + 2,
} as const;

export const ASSET_UPLOAD_LIMITS = {
  files: TEMPLATE_PACKAGE_LIMITS.files,
  fileSize: TEMPLATE_PACKAGE_LIMITS.videoBytes,
  fields: 1,
  fieldSize: 16 * 1024,
  parts: TEMPLATE_PACKAGE_LIMITS.files + 1,
} as const;

@Controller(['api/v1/templates', 'templates'])
export class TemplatesController {
  constructor(private readonly templatesService: TemplatesService) {}

  @Roles(Role.SUPER_ADMIN, Role.TEMPLATE_EDITOR)
  @Post()
  create(@Body() createTemplateDto: CreateTemplateDto) {
    return this.templatesService.create(createTemplateDto);
  }

  @Roles(Role.SUPER_ADMIN, Role.TEMPLATE_EDITOR)
  @Post('package')
  @UseGuards(UploadSizeGuard)
  @UseInterceptors(
    AnyFilesInterceptor({
      limits: {
        ...PACKAGE_UPLOAD_LIMITS,
      },
    }),
  )
  importPackage(
    @Body('manifest') manifest: string,
    @Body('assets') assets: string,
    @UploadedFiles() files: Express.Multer.File[] = [],
    @Headers('content-type') contentType?: string,
  ) {
    if (isJsonMediaType(contentType)) {
      return this.templatesService.importPackageStaged(manifest, assets);
    }
    return this.templatesService.importPackage(manifest, assets, files);
  }

  @Roles(Role.SUPER_ADMIN, Role.TEMPLATE_EDITOR)
  @Post('uploads/tickets')
  issueUploadTickets(@Body() dto: UploadTicketsDto) {
    return this.templatesService.issueUploadTickets(dto);
  }

  // Every guest page loads these images; same exemption as the event media routes.
  @SkipThrottle()
  @Public()
  @Get('assets/:assetId/file')
  @Header('X-Content-Type-Options', 'nosniff')
  async getAssetFile(
    @Param('assetId', ParseUUIDPipe) assetId: string,
    @Headers('range') rangeHeader: string | undefined,
    @Res() response: Response,
  ) {
    let asset: Awaited<ReturnType<TemplatesService['getAssetFile']>>;
    try {
      asset = await this.templatesService.getAssetFile(assetId);
    } catch (error) {
      // A missing or briefly unreadable asset must not be cached as the immutable file.
      response.setHeader('Cache-Control', 'no-store');
      throw error;
    }

    return sendStoredAsset(response, asset, rangeHeader);
  }

  @Roles(Role.SUPER_ADMIN, Role.ADMIN, Role.TEMPLATE_EDITOR)
  @Get()
  findAll(@Query() query: PaginationQueryDto) {
    return this.templatesService.findAll(query);
  }

  @Public()
  @Get('public/packages')
  getPublicPackages() {
    return this.templatesService.getPublicPackages();
  }

  @Public()
  @Get('public/packages/:id')
  getPublicPackage(@Param('id', ParseUUIDPipe) id: string) {
    return this.templatesService.getPublicPackage(id);
  }

  @Public()
  @Get('public/availability')
  getPublicAvailability() {
    return this.templatesService.getPublicAvailability();
  }

  @Roles(Role.SUPER_ADMIN, Role.ADMIN, Role.TEMPLATE_EDITOR)
  @Get(':id')
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.templatesService.findOne(id);
  }

  @Roles(Role.SUPER_ADMIN, Role.TEMPLATE_EDITOR)
  @Patch(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() updateTemplateDto: UpdateTemplateDto,
    @CurrentUser() user?: { role?: Role },
  ) {
    if (
      user?.role === Role.TEMPLATE_EDITOR &&
      updateTemplateDto.status &&
      updateTemplateDto.status !== 'DRAFT'
    ) {
      throw new ForbiddenException('Only Super Admins can publish or archive templates');
    }
    return this.templatesService.update(id, updateTemplateDto);
  }

  @Roles(Role.SUPER_ADMIN, Role.TEMPLATE_EDITOR)
  @Post(':id/assets')
  @UseGuards(UploadSizeGuard)
  @UseInterceptors(
    AnyFilesInterceptor({
      limits: {
        ...ASSET_UPLOAD_LIMITS,
      },
    }),
  )
  replaceAssets(
    @Param('id', ParseUUIDPipe) id: string,
    @Body('assets') assets: string,
    @UploadedFiles() files: Express.Multer.File[] = [],
    @Headers('content-type') contentType?: string,
  ) {
    if (isJsonMediaType(contentType)) {
      return this.templatesService.replaceAssetsStaged(id, assets);
    }
    return this.templatesService.replaceAssets(id, assets, files);
  }

  @Roles(Role.SUPER_ADMIN, Role.TEMPLATE_EDITOR)
  @Delete(':id/assets/:assetId')
  deleteAsset(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('assetId', ParseUUIDPipe) assetId: string,
  ) {
    return this.templatesService.deleteAsset(id, assetId);
  }

  @Roles(Role.SUPER_ADMIN)
  @Delete(':id/permanent')
  permanentDelete(@Param('id', ParseUUIDPipe) id: string) {
    return this.templatesService.permanentDelete(id);
  }

  @Roles(Role.SUPER_ADMIN, Role.ADMIN, Role.TEMPLATE_EDITOR)
  @Get(':id/definition')
  getDefinition(@Param('id', ParseUUIDPipe) id: string) {
    return this.templatesService.getDefinition(id);
  }
}
