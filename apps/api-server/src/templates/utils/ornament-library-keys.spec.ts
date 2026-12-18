import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ORNAMENT_LIBRARY_KEYS } from './ornament-library-keys';

describe('ORNAMENT_LIBRARY_KEYS', () => {
  it('equals the keys of web-invitation public/ornaments/library/manifest.json', () => {
    const manifestPath = join(
      __dirname,
      '../../../../web-invitation/public/ornaments/library/manifest.json',
    );
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as {
      key: string;
    }[];
    expect([...ORNAMENT_LIBRARY_KEYS]).toEqual(
      manifest.map((item) => item.key),
    );
  });
});
