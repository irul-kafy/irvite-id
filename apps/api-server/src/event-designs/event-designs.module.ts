import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { MediaModule } from '../media/media.module';
import { PublicDesignAssetsController } from './public-design-assets.controller';
import { PublicDesignAssetsService } from './public-design-assets.service';

@Module({
  imports: [DatabaseModule, MediaModule],
  controllers: [PublicDesignAssetsController],
  providers: [PublicDesignAssetsService],
})
export class EventDesignsModule {}
