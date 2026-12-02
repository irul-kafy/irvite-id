import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { MediaModule } from '../media/media.module';
import { ShowcaseController } from './showcase.controller';
import { ShowcaseService } from './showcase.service';
import { ShowcaseStoriesService } from './showcase-stories.service';

@Module({
  imports: [DatabaseModule, MediaModule],
  controllers: [ShowcaseController],
  providers: [ShowcaseService, ShowcaseStoriesService],
  exports: [ShowcaseService, ShowcaseStoriesService],
})
export class ShowcaseModule {}
