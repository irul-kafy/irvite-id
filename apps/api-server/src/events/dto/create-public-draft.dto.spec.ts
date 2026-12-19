import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { CreatePublicDraftDto } from './create-public-draft.dto';

const baseDraft = (extra: Record<string, unknown> = {}) => ({
  themeCode: 'ROYAL_VELVET',
  clientName: 'Romeo',
  clientWhatsapp: '081234567890',
  ...extra,
});

const validate = (plain: Record<string, unknown>) =>
  validateSync(plainToInstance(CreatePublicDraftDto, plain), {
    whitelist: true,
    forbidNonWhitelisted: true,
  });

describe('CreatePublicDraftDto limits (M5)', () => {
  it('accepts a draft with up to 40 photos (server keeps the first 15)', () => {
    const photos = Array.from({ length: 40 }, (_, i) => ({
      slot: 'gallery',
      dataUrl: 'data:image/png;base64,AAAA',
      order: i,
    }));
    expect(validate(baseDraft({ photos, content: { partnerOneName: 'A' } }))).toHaveLength(0);
  });

  it('rejects more than 40 photos', () => {
    const photos = Array.from({ length: 41 }, () => ({
      slot: 'gallery',
      dataUrl: 'data:image/png;base64,AAAA',
    }));
    const errors = validate(baseDraft({ photos }));
    expect(errors.some((e) => e.property === 'photos')).toBe(true);
  });

  it('rejects content that is not an object', () => {
    const errors = validate(baseDraft({ content: 'x'.repeat(10) }));
    expect(errors.some((e) => e.property === 'content')).toBe(true);
  });
});
