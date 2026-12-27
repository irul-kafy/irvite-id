import { BadRequestException } from '@nestjs/common';
import type { TemplateConfigDto } from '../dto/template-config.dto';
import { validateTemplateConfig } from './config-validator';
import { assertBlocksAllowed } from './studio-feature-flag';

/** The rules every stored design must pass, for templates and for events. */
export function assertDesignConfigValid(
  config: unknown,
  options: { allowBlocks?: boolean } = {},
): void {
  if (!config || typeof config !== 'object' || Array.isArray(config)) {
    throw new BadRequestException('Konfigurasi versi template tidak valid.');
  }
  if (!options.allowBlocks) {
    assertBlocksAllowed(config);
  }
  validateTemplateConfig(config as TemplateConfigDto);
}
