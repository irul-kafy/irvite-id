import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { MediaModule } from '../media/media.module';
import { EventDesignDraftsService } from './event-design-drafts.service';
import { EventDesignPublishService } from './event-design-publish.service';
import { EventDesignUploadsService } from './event-design-uploads.service';
import { EventDesignsController } from './event-designs.controller';
import { EventDesignsService } from './event-designs.service';
import { PublicDesignAssetsController } from './public-design-assets.controller';
import { PublicDesignAssetsService } from './public-design-assets.service';

@Module({
  imports: [DatabaseModule, MediaModule],
  controllers: [PublicDesignAssetsController, EventDesignsController],
  providers: [
    PublicDesignAssetsService,
    EventDesignsService,
    EventDesignDraftsService,
    EventDesignPublishService,
    EventDesignUploadsService,
  ],
  exports: [
    EventDesignsService,
    EventDesignDraftsService,
    EventDesignPublishService,
    EventDesignUploadsService,
  ],
})
export class EventDesignsModule {}
