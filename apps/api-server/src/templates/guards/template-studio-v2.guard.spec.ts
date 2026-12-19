import { NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { TemplateStudioV2Guard } from './template-studio-v2.guard';
import { isTemplateStudioV2Enabled } from '../utils/studio-feature-flag';

describe('TemplateStudioV2Guard & isTemplateStudioV2Enabled (P0 Flag)', () => {
  const originalEnv = process.env.TEMPLATE_STUDIO_V2;

  afterEach(() => {
    if (originalEnv === undefined) {
      delete process.env.TEMPLATE_STUDIO_V2;
    } else {
      process.env.TEMPLATE_STUDIO_V2 = originalEnv;
    }
  });

  it('defaults to false (disabled) when TEMPLATE_STUDIO_V2 is unset, empty, or false', () => {
    expect(isTemplateStudioV2Enabled({})).toBe(false);
    expect(isTemplateStudioV2Enabled({ TEMPLATE_STUDIO_V2: '' })).toBe(false);
    expect(isTemplateStudioV2Enabled({ TEMPLATE_STUDIO_V2: 'false' })).toBe(false);
    expect(isTemplateStudioV2Enabled({ TEMPLATE_STUDIO_V2: '0' })).toBe(false);
    expect(isTemplateStudioV2Enabled({ TEMPLATE_STUDIO_V2: 'yes' })).toBe(false);
  });

  it('returns true only when TEMPLATE_STUDIO_V2 is explicitly true or 1', () => {
    expect(isTemplateStudioV2Enabled({ TEMPLATE_STUDIO_V2: 'true' })).toBe(true);
    expect(isTemplateStudioV2Enabled({ TEMPLATE_STUDIO_V2: 'TRUE' })).toBe(true);
    expect(isTemplateStudioV2Enabled({ TEMPLATE_STUDIO_V2: '1' })).toBe(true);
  });

  it('throws NotFoundException in guard when flag is disabled by default', () => {
    delete process.env.TEMPLATE_STUDIO_V2;
    const configService = { get: jest.fn().mockReturnValue(undefined) } as unknown as ConfigService;
    const guard = new TemplateStudioV2Guard(configService);
    expect(() => guard.canActivate()).toThrow(NotFoundException);
  });

  it('allows request in guard when TEMPLATE_STUDIO_V2=true', () => {
    const configService = { get: jest.fn().mockReturnValue('true') } as unknown as ConfigService;
    const guard = new TemplateStudioV2Guard(configService);
    expect(guard.canActivate()).toBe(true);
  });
});
