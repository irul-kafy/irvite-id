import { BadRequestException } from '@nestjs/common';
import {
  parseTemplateAssetMetadata,
  parseTemplatePackageManifest,
  TEMPLATE_PACKAGE_LIMITS,
} from './template-package';
import { PACKAGE_UPLOAD_LIMITS } from './templates.controller';

const validManifest = {
  schemaVersion: 1,
  name: 'Blue Symphony',
  themeCode: 'BLUE_SYMPHONY',
  renderer: 'GENERIC',
  config: {
    version: 1,
    theme: {
      primaryColor: '#173F5F',
      secondaryColor: '#C9A86A',
      backgroundColor: '#F5F0E8',
      textColor: '#20242A',
    },
    typography: { headingFont: 'PLAYFAIR_DISPLAY', bodyFont: 'INTER' },
    sections: [
      { id: 'hero', enabled: true, order: 1, variant: 'default' },
      { id: 'eventDetails', enabled: true, order: 2, variant: 'default' },
    ],
  },
};

describe('template package validation', () => {
  it('accepts a safe schema v1 manifest', () => {
    expect(
      parseTemplatePackageManifest(JSON.stringify(validManifest)),
    ).toMatchObject({
      name: 'Blue Symphony',
      themeCode: 'BLUE_SYMPHONY',
      renderer: 'GENERIC',
    });
  });

  it.each([
    { ...validManifest, schemaVersion: 2 },
    { ...validManifest, renderer: 'javascript:alert(1)' },
    { ...validManifest, themeCode: '../BAD' },
  ])('rejects an unsafe manifest', (manifest) => {
    expect(() =>
      parseTemplatePackageManifest(JSON.stringify(manifest)),
    ).toThrow(BadRequestException);
  });

  it('accepts a manifest larger than 64KB that fits a blocks config', () => {
    const raw = JSON.stringify(validManifest) + ' '.repeat(100 * 1024);
    expect(parseTemplatePackageManifest(raw)).toMatchObject({
      themeCode: 'BLUE_SYMPHONY',
    });
  });

  it('sizes the manifest limit for the largest blocks config plus headroom', () => {
    expect(TEMPLATE_PACKAGE_LIMITS.manifestBytes).toBeGreaterThan(262144);
    expect(() =>
      parseTemplatePackageManifest(
        JSON.stringify(validManifest) +
          ' '.repeat(TEMPLATE_PACKAGE_LIMITS.manifestBytes),
      ),
    ).toThrow(BadRequestException);
  });

  it('lets multer accept a manifest field as large as the manifest limit', () => {
    expect(PACKAGE_UPLOAD_LIMITS.fieldSize).toBeGreaterThanOrEqual(
      TEMPLATE_PACKAGE_LIMITS.manifestBytes,
    );
  });

  it('rejects duplicate asset positions', () => {
    expect(() =>
      parseTemplateAssetMetadata(
        JSON.stringify([
          { fieldName: 'asset_0', slot: 'ornament', order: 0 },
          { fieldName: 'asset_1', slot: 'ornament', order: 0 },
        ]),
      ),
    ).toThrow(BadRequestException);
  });
});

describe('template package video assets', () => {
  const withAssets = (assets: Record<string, unknown>) =>
    JSON.stringify({ ...validManifest, assets });

  it('accepts up to 3 videos and their posters in the manifest', () => {
    const manifest = parseTemplatePackageManifest(
      withAssets({
        videos: ['videos/0.mp4', 'videos/1.webm', 'videos/2.mp4'],
        videoPosters: ['posters/0.jpg', 'posters/1.jpg', 'posters/2.jpg'],
      }),
    );
    expect(manifest.assets?.videos).toEqual([
      'videos/0.mp4',
      'videos/1.webm',
      'videos/2.mp4',
    ]);
    expect(manifest.assets?.videoPosters).toHaveLength(3);
  });

  it('rejects a fourth video or poster path', () => {
    const four = ['a.mp4', 'b.mp4', 'c.mp4', 'd.mp4'];
    expect(() =>
      parseTemplatePackageManifest(withAssets({ videos: four })),
    ).toThrow('At most 3 video paths are allowed');
    expect(() =>
      parseTemplatePackageManifest(withAssets({ videoPosters: four })),
    ).toThrow('At most 3 video poster paths are allowed');
  });

  it('accepts video and videoPoster slots at orders 0 to 2 only', () => {
    expect(
      parseTemplateAssetMetadata(
        JSON.stringify([
          { fieldName: 'asset_0', slot: 'video', order: 2 },
          { fieldName: 'asset_1', slot: 'videoPoster', order: 2 },
        ]),
      ),
    ).toEqual([
      { fieldName: 'asset_0', slot: 'video', order: 2 },
      { fieldName: 'asset_1', slot: 'videoPoster', order: 2 },
    ]);
    for (const slot of ['video', 'videoPoster']) {
      expect(() =>
        parseTemplateAssetMetadata(
          JSON.stringify([{ fieldName: 'asset_0', slot, order: 3 }]),
        ),
      ).toThrow(`${slot} order must be between 0 and 2`);
    }
  });

  it('sets the video limits verbatim', () => {
    expect(TEMPLATE_PACKAGE_LIMITS).toMatchObject({
      // 24 images + 8 ornaments + thumbnail + thumbnailInner + background + music + 3 videos + 3 posters.
      files: 42,
      videoBytes: 30 * 1024 * 1024,
      maxVideos: 3,
      totalAssetBytes: 150 * 1024 * 1024,
      legacyBackgroundVideoBytes: 8 * 1024 * 1024,
      imageBytes: 5 * 1024 * 1024,
      audioBytes: 10 * 1024 * 1024,
    });
    expect(PACKAGE_UPLOAD_LIMITS.fileSize).toBe(30 * 1024 * 1024);
  });
});
