import { configAssetRefs } from './config-asset-refs';

describe('files a design shows to guests', () => {
  it('finds photos, ornaments and videos wherever a design uses them', () => {
    const refs = configAssetRefs({
      animatedLayers: [{ id: 'l', assetOrder: 2 }],
      canvasElements: [{ kind: 'photoFrame', assetOrder: 3 }],
      blocks: [
        {
          background: { type: 'image', imageAssetOrder: 4 },
          elements: [
            { kind: 'photoFrame', imageAssetOrder: 5, assetOrder: 7 },
            { kind: 'ornament', assetOrder: 1 },
            { kind: 'video', videoAssetOrder: 0 },
          ],
        },
        { background: { type: 'video', videoAssetOrder: 1 }, elements: [] },
      ],
    });
    expect(refs.map((r) => `${r.slot}:${r.order}`).sort()).toEqual([
      'image:4',
      'image:5',
      'ornament:1',
      'ornament:2',
      'ornament:3',
      'video:0',
      'video:1',
    ]);
  });

  it('leaves out what guests never see', () => {
    expect(
      configAssetRefs({
        sampleData: { imageAssetOrder: 1 },
        blocks: [
          {
            hidden: true,
            background: { type: 'image', imageAssetOrder: 1 },
            elements: [{ kind: 'photoFrame', imageAssetOrder: 2 }],
          },
          {
            background: { type: 'color', imageAssetOrder: 3 },
            elements: [
              { kind: 'photoFrame', imageAssetOrder: 4, hidden: true },
              { kind: 'widget', sampleImageOrders: [5, 6] },
              { kind: 'ornament', libraryKey: 'rose', assetOrder: 0 },
            ],
          },
        ],
      }),
    ).toEqual([]);
  });

  it('lists a position once and survives odd input', () => {
    const photo = { kind: 'photoFrame', imageAssetOrder: 0 };
    expect(
      configAssetRefs({ canvasElements: [photo, photo, null, 'x'] }),
    ).toEqual([{ slot: 'image', order: 0 }]);
    expect(configAssetRefs(null)).toEqual([]);
    expect(configAssetRefs({ blocks: 'x', canvasElements: 3 })).toEqual([]);
  });
});
