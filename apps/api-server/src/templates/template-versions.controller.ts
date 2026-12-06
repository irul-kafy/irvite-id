import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { Role } from 'database';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../auth/types/authenticated-user.type';
import { TemplateVersionsService } from './template-versions.service';
import { TemplateStudioV2Guard } from './guards/template-studio-v2.guard';
import {
  CreateDraftVersionDto,
  PublishTemplateVersionDto,
  RollbackTemplateVersionDto,
  SaveDraftVersionDto,
} from './dto/template-version.dto';

@Controller('templates/:templateId/versions')
@UseGuards(TemplateStudioV2Guard)
export class TemplateVersionsController {
  constructor(
    private readonly templateVersionsService: TemplateVersionsService,
  ) {}

  @Get()
  @Roles(Role.SUPER_ADMIN, Role.TEMPLATE_EDITOR)
  listVersions(@Param('templateId') templateId: string) {
    return this.templateVersionsService.listVersions(templateId);
  }

  @Post('draft')
  @Roles(Role.SUPER_ADMIN, Role.TEMPLATE_EDITOR)
  createDraft(
    @Param('templateId') templateId: string,
    @Body() dto: CreateDraftVersionDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.templateVersionsService.createDraftFromPublished(
      templateId,
      dto,
      user,
    );
  }

  @Patch(':versionId')
  @Roles(Role.SUPER_ADMIN, Role.TEMPLATE_EDITOR)
  saveDraft(
    @Param('templateId') templateId: string,
    @Param('versionId') versionId: string,
    @Body() dto: SaveDraftVersionDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.templateVersionsService.saveDraft(
      templateId,
      versionId,
      dto,
      user,
    );
  }

  @Post(':versionId/submit-review')
  @Roles(Role.SUPER_ADMIN, Role.TEMPLATE_EDITOR)
  submitForReview(
    @Param('templateId') templateId: string,
    @Param('versionId') versionId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.templateVersionsService.submitForReview(
      templateId,
      versionId,
      user,
    );
  }

  @Post(':versionId/publish')
  @Roles(Role.SUPER_ADMIN)
  publishVersion(
    @Param('templateId') templateId: string,
    @Param('versionId') versionId: string,
    @Body() dto: PublishTemplateVersionDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.templateVersionsService.publishVersion(
      templateId,
      versionId,
      dto,
      user,
    );
  }

  @Post(':versionId/rollback')
  @Roles(Role.SUPER_ADMIN)
  rollbackToVersion(
    @Param('templateId') templateId: string,
    @Param('versionId') versionId: string,
    @Body() dto: RollbackTemplateVersionDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.templateVersionsService.rollbackToVersion(
      templateId,
      versionId,
      dto,
      user,
    );
  }
}
