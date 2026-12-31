import { BadRequestException } from '@nestjs/common';

export const MAX_MEAL_OPTIONS = 20;
export const MAX_MEAL_OPTION_LENGTH = 60;

function sanitizeMealText(value: string): string {
  return value
    .replace(/<[^>]*>?/gm, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Reads meal options stored on Event.mealOptions JSON defensively.
 * Drops invalid/empty items, strips HTML tags, deduplicates case-insensitively,
 * and caps the list at MAX_MEAL_OPTIONS.
 */
export function parseStoredMealOptions(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const result: string[] = [];

  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const clean = sanitizeMealText(item).slice(0, MAX_MEAL_OPTION_LENGTH);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(clean);
    if (result.length >= MAX_MEAL_OPTIONS) break;
  }

  return result;
}

/**
 * Validates and normalizes meal options sent by the event owner.
 * Throws BadRequestException on invalid types, empty names, length overflow,
 * or exceeding MAX_MEAL_OPTIONS. Deduplicates case-insensitively preserving
 * first-seen casing.
 */
export function normalizeMealOptionsInput(input: unknown): string[] {
  if (!Array.isArray(input)) {
    throw new BadRequestException('Daftar menu harus berupa array.');
  }
  if (input.length > MAX_MEAL_OPTIONS) {
    throw new BadRequestException(
      `Maksimal ${MAX_MEAL_OPTIONS} pilihan menu per acara.`,
    );
  }

  const seen = new Set<string>();
  const result: string[] = [];

  for (const item of input) {
    if (typeof item !== 'string') {
      throw new BadRequestException('Nama menu harus berupa teks.');
    }
    const clean = sanitizeMealText(item);
    if (!clean) {
      throw new BadRequestException('Nama menu tidak boleh kosong.');
    }
    if (clean.length > MAX_MEAL_OPTION_LENGTH) {
      throw new BadRequestException(
        `Nama menu maksimal ${MAX_MEAL_OPTION_LENGTH} karakter.`,
      );
    }
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(clean);
  }

  return result;
}

/**
 * Validates a guest's optional meal choice against the event's meal options.
 * Returns null for null/undefined/empty values (allows clearing).
 * Matches case-insensitively and returns the canonical option label.
 */
export function validateMealChoice(
  choice: string | null | undefined,
  mealOptions: string[],
): string | null {
  if (choice === null || choice === undefined) return null;
  const clean = sanitizeMealText(choice);
  if (!clean) return null;

  if (mealOptions.length === 0) {
    throw new BadRequestException(
      'Acara ini belum memiliki pilihan menu makanan.',
    );
  }

  const match = mealOptions.find(
    (option) => option.toLowerCase() === clean.toLowerCase(),
  );
  if (!match) {
    throw new BadRequestException(
      'Pilihan menu tidak tersedia untuk acara ini.',
    );
  }

  return match;
}
