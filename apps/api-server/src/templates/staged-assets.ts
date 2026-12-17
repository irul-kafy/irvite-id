import { BadRequestException } from '@nestjs/common';
import {
  TEMPLATE_PACKAGE_LIMITS,
  type TemplateAssetSlot,
} from './template-package';

export const MAX_STAGED_REFS_BYTES = 64 * 1024;

export type StagedAssetRef = {
  fieldName: string;
  slot: TemplateAssetSlot;
  order: number;
} & ({ ticket: string } | { sourceAssetId: string });

const FIELD_NAME = /^asset_[0-9]{1,2}$/;
const VALID_SLOTS = new Set<TemplateAssetSlot>([
  'thumbnail',
  'background',
  'ornament',
  'image',
  'music',
  'video',
  'videoPoster',
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function parseStagedAssetRefs(raw: string): StagedAssetRef[] {
  if (
    typeof raw !== 'string' ||
    Buffer.byteLength(raw, 'utf8') > MAX_STAGED_REFS_BYTES
  ) {
    throw new BadRequestException('Asset metadata exceeds its size limit');
  }
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    throw new BadRequestException('Asset metadata is not valid JSON');
  }
  if (!Array.isArray(value) || value.length > TEMPLATE_PACKAGE_LIMITS.files) {
    throw new BadRequestException(
      `A package can contain at most ${TEMPLATE_PACKAGE_LIMITS.files} assets`,
    );
  }

  const seenFields = new Set<string>();
  const seenPositions = new Set<string>();
  return value.map((entry) => {
    if (
      !isRecord(entry) ||
      Object.keys(entry).some(
        (key) =>
          !['fieldName', 'slot', 'order', 'ticket', 'sourceAssetId'].includes(
            key,
          ),
      ) ||
      typeof entry.fieldName !== 'string' ||
      !FIELD_NAME.test(entry.fieldName)
    ) {
      throw new BadRequestException('Asset field name is invalid');
    }
    if (
      typeof entry.slot !== 'string' ||
      !VALID_SLOTS.has(entry.slot as TemplateAssetSlot)
    ) {
      throw new BadRequestException('Asset slot is invalid');
    }
    if (
      !Number.isSafeInteger(entry.order) ||
      (entry.order as number) < 0 ||
      (entry.order as number) > 23
    ) {
      throw new BadRequestException('Asset order is invalid');
    }
    const fieldName = entry.fieldName;
    const slot = entry.slot as TemplateAssetSlot;
    const order = entry.order as number;

    if (
      (slot === 'video' || slot === 'videoPoster') &&
      order > TEMPLATE_PACKAGE_LIMITS.maxVideos - 1
    ) {
      throw new BadRequestException(
        `${slot} order must be between 0 and ${TEMPLATE_PACKAGE_LIMITS.maxVideos - 1}`,
      );
    }
    if (
      (slot === 'ornament' && order > 7) ||
      (slot === 'image' && order > 23) ||
      (!['ornament', 'image', 'video', 'videoPoster'].includes(slot) &&
        order !== 0)
    ) {
      throw new BadRequestException(
        'Only ornaments (maximum 8) and images (maximum 24) support multiple assets',
      );
    }

    const hasTicket =
      typeof entry.ticket === 'string' && entry.ticket.trim().length > 0;
    const hasSource =
      typeof entry.sourceAssetId === 'string' &&
      entry.sourceAssetId.trim().length > 0;
    if (
      (hasTicket && hasSource) ||
      (!hasTicket && !hasSource) ||
      (entry.ticket !== undefined && !hasTicket) ||
      (entry.sourceAssetId !== undefined && !hasSource)
    ) {
      throw new BadRequestException(
        'Each staged asset must specify exactly one of ticket or sourceAssetId',
      );
    }

    const position = `${slot}:${order}`;
    if (seenFields.has(fieldName) || seenPositions.has(position)) {
      throw new BadRequestException('Duplicate asset field or slot order');
    }
    seenFields.add(fieldName);
    seenPositions.add(position);

    if (hasTicket) {
      return {
        fieldName,
        slot,
        order,
        ticket: (entry.ticket as string).trim(),
      };
    }
    return {
      fieldName,
      slot,
      order,
      sourceAssetId: (entry.sourceAssetId as string).trim(),
    };
  });
}
