import { HttpStatus, NotFoundException } from '@nestjs/common';
import type { Response } from 'express';
import { Readable } from 'stream';
import { ShowcaseController } from './showcase.controller';
import type { ShowcaseService } from './showcase.service';
import type { ShowcaseStoriesService } from './showcase-stories.service';

const ASSET_ID = '11111111-2222-4333-8444-555555555555';

describe('ShowcaseController hero asset file (P1/P17)', () => {
  let showcaseService: { getShowcaseAssetFile: jest.Mock };
  let controller: ShowcaseController;
  let headers: Record<string, string>;
  let response: {
    setHeader: jest.Mock;
    status: jest.Mock;
    end: jest.Mock;
    type: jest.Mock;
  };

  beforeEach(() => {
    showcaseService = { getShowcaseAssetFile: jest.fn() };
    controller = new ShowcaseController(
      showcaseService as unknown as ShowcaseService,
      {} as ShowcaseStoriesService,
    );
    headers = {};
    response = {
      setHeader: jest.fn((k: string, v: string) => {
        headers[k] = v;
      }),
      status: jest.fn().mockReturnThis(),
      end: jest.fn(),
      type: jest.fn(),
    };
  });

  it('302-redirects to the public Blob URL with a day of caching', async () => {
    showcaseService.getShowcaseAssetFile.mockResolvedValue({
      redirectUrl: 'https://store123.public.blob.vercel-storage.com/h.png',
      mimeType: 'image/png',
    });

    await controller.getShowcaseAssetFile(
      ASSET_ID,
      response as unknown as Response,
    );

    expect(response.status).toHaveBeenCalledWith(HttpStatus.FOUND);
    expect(headers['Location']).toBe(
      'https://store123.public.blob.vercel-storage.com/h.png',
    );
    expect(headers['Cache-Control']).toBe('public, max-age=86400');
    expect(response.end).toHaveBeenCalled();
    expect(response.type).not.toHaveBeenCalled();
  });

  it('pipes the stream with its content type and length otherwise', async () => {
    const stream = Readable.from(Buffer.from('abc'));
    const pipe = jest
      .spyOn(stream, 'pipe')
      .mockImplementation(((dest: unknown) => dest) as never);
    showcaseService.getShowcaseAssetFile.mockResolvedValue({
      stream,
      size: 3,
      mimeType: 'image/png',
    });

    await controller.getShowcaseAssetFile(
      ASSET_ID,
      response as unknown as Response,
    );

    expect(response.type).toHaveBeenCalledWith('image/png');
    expect(headers['Content-Length']).toBe('3');
    expect(pipe).toHaveBeenCalledWith(response);
    expect(response.status).not.toHaveBeenCalled();
  });

  it('marks an error answer as uncacheable', async () => {
    showcaseService.getShowcaseAssetFile.mockRejectedValue(
      new NotFoundException('Showcase asset not found'),
    );
    await expect(
      controller.getShowcaseAssetFile(
        ASSET_ID,
        response as unknown as Response,
      ),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(headers['Cache-Control']).toBe('no-store');
  });
});
