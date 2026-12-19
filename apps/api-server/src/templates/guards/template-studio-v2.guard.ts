import {
  CanActivate,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { isTemplateStudioV2Enabled } from '../utils/studio-feature-flag';

@Injectable()
export class TemplateStudioV2Guard implements CanActivate {
  constructor(@Optional() private readonly configService?: ConfigService) {}

  canActivate(): boolean {
    const rawValue =
      this.configService?.get<string>('TEMPLATE_STUDIO_V2') ??
      process.env.TEMPLATE_STUDIO_V2;

    if (!isTemplateStudioV2Enabled({ TEMPLATE_STUDIO_V2: rawValue })) {
      throw new NotFoundException('Template Studio V2 belum diaktifkan.');
    }
    return true;
  }
}
