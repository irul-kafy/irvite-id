import { Module } from '@nestjs/common';
import { TemplatesService } from './templates.service';
import { TemplatesController } from './templates.controller';
import { TemplateVersionsService } from './template-versions.service';
import { TemplateVersionsController } from './template-versions.controller';
import { TemplateStudioV2Guard } from './guards/template-studio-v2.guard';
import { UploadSizeGuard } from './guards/upload-size.guard';
import { DatabaseModule } from '../database/database.module';
import { MediaModule } from '../media/media.module';

@Module({
  imports: [DatabaseModule, MediaModule],
  controllers: [TemplatesController, TemplateVersionsController],
  providers: [
    TemplatesService,
    TemplateVersionsService,
    TemplateStudioV2Guard,
    UploadSizeGuard,
  ],
  exports: [TemplatesService, TemplateVersionsService],
})
export class TemplatesModule {}
