import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { isTemplateStudioV2Enabled } from './feature-flags';
import { GET } from '../app/api/studio-config/route';

describe('web-admin TEMPLATE_STUDIO_V2 feature flag (P0)', () => {
  it('defaults to false when TEMPLATE_STUDIO_V2 is unset or false', () => {
    assert.equal(isTemplateStudioV2Enabled({}), false);
    assert.equal(isTemplateStudioV2Enabled({ TEMPLATE_STUDIO_V2: '' }), false);
    assert.equal(isTemplateStudioV2Enabled({ TEMPLATE_STUDIO_V2: 'false' }), false);
    assert.equal(isTemplateStudioV2Enabled({ TEMPLATE_STUDIO_V2: '0' }), false);
    assert.equal(
      isTemplateStudioV2Enabled({ NEXT_PUBLIC_TEMPLATE_STUDIO_V2: 'false' }),
      false,
    );
  });

  it('enables Studio V2 only when TEMPLATE_STUDIO_V2 or NEXT_PUBLIC_TEMPLATE_STUDIO_V2 is true or 1', () => {
    assert.equal(isTemplateStudioV2Enabled({ TEMPLATE_STUDIO_V2: 'true' }), true);
    assert.equal(isTemplateStudioV2Enabled({ TEMPLATE_STUDIO_V2: '1' }), true);
    assert.equal(
      isTemplateStudioV2Enabled({ NEXT_PUBLIC_TEMPLATE_STUDIO_V2: 'true' }),
      true,
    );
  });

  it('GET /api/studio-config reports false when env flag is unset', async () => {
    const prevA = process.env.TEMPLATE_STUDIO_V2;
    const prevB = process.env.NEXT_PUBLIC_TEMPLATE_STUDIO_V2;
    delete process.env.TEMPLATE_STUDIO_V2;
    delete process.env.NEXT_PUBLIC_TEMPLATE_STUDIO_V2;
    try {
      const res = await GET();
      assert.equal(res.status, 200);
      const body = (await res.json()) as { templateStudioV2: boolean };
      assert.equal(body.templateStudioV2, false);
    } finally {
      if (prevA !== undefined) process.env.TEMPLATE_STUDIO_V2 = prevA;
      if (prevB !== undefined) process.env.NEXT_PUBLIC_TEMPLATE_STUDIO_V2 = prevB;
    }
  });
});
