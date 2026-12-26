import {
  GOOGLE_MAPS_URL,
  type ContentFieldDefinition,
  type TemplateDefinition,
} from '../templates/definitions';
import { fieldLabel } from './content-groups';

type Content = Record<string, unknown>;

/** The same text under the name another template gives it. */
const SAME_TEXT: Record<string, string> = {
  openingText: 'intro',
  intro: 'openingText',
  quote: 'statement',
  statement: 'quote',
  closing: 'closingMessage',
  closingMessage: 'closing',
};

const URL_POLICIES = {
  'google-maps': GOOGLE_MAPS_URL,
  https: /^https:\/\/\S+$/i,
};

/** Guest pages leave out a map link that is not https, so it is refused up front. */
export const isUsableLink = (
  field: ContentFieldDefinition,
  value: string,
): boolean =>
  field.key === 'mapsUrl' || field.urlPolicy
    ? URL_POLICIES[field.urlPolicy ?? 'https'].test(value.trim())
    : true;

const isEmpty = (value: unknown): boolean =>
  value === undefined ||
  value === null ||
  (typeof value === 'string' && value.trim() === '') ||
  (Array.isArray(value) && value.length === 0);

/**
 * Moves the content of an invitation to another template. `lost` names, for the
 * client, everything the new template has no place for or had to shorten.
 */
export function convertContent(
  content: Content,
  from: TemplateDefinition | undefined,
  to: TemplateDefinition,
): { content: Content; lost: string[] } {
  const known = new Set((from ?? to).contentFields.map((field) => field.key));
  const wanted = new Set(to.contentFields.map((field) => field.key));
  // Everything that is not a field of the old template is internal, and stays.
  const converted: Content = Object.fromEntries(
    Object.entries(content).filter(
      ([key]) => !known.has(key) && !wanted.has(key),
    ),
  );
  delete converted._schemaVersion;
  const used = new Set<string>();
  const lost: string[] = [];

  for (const field of to.contentFields) {
    const other = SAME_TEXT[field.key];
    const source =
      isEmpty(content[field.key]) && other && !wanted.has(other)
        ? other
        : field.key;
    used.add(source);
    const value = content[source];
    if (isEmpty(value)) continue;
    const fitted = fitField(field, value, lost);
    if (!isEmpty(fitted)) converted[field.key] = fitted;
  }

  for (const key of known) {
    if (!used.has(key) && !isEmpty(content[key])) {
      lost.push(fieldLabel(key, from));
    }
  }
  return { content: converted, lost: [...new Set(lost)] };
}

/** The value as the field accepts it; what is left out is added to `lost`. */
function fitField(
  field: ContentFieldDefinition,
  value: unknown,
  lost: string[],
): unknown {
  const label = fieldLabel(field.key);
  if (field.type === 'repeater') {
    if (!Array.isArray(value)) return undefined;
    const max = field.maxItems ?? value.length;
    if (value.length > max) lost.push(`${label} (hanya ${max} yang pertama)`);
    return value
      .slice(0, max)
      .flatMap((item) => fitItem(field, item as Content, lost));
  }
  if (typeof value !== 'string') return undefined;
  if (field.type === 'select') {
    return field.options?.some((option) => option.value === value)
      ? value
      : undefined;
  }
  if (field.maxLength !== undefined && value.length > field.maxLength) {
    lost.push(`${label} (dipotong)`);
    return value.slice(0, field.maxLength);
  }
  return value;
}

function fitItem(
  repeater: ContentFieldDefinition,
  item: Content,
  lost: string[],
): Content[] {
  const fitted: Content = {};
  for (const field of repeater.fields ?? []) {
    let value = item[field.key];
    if (field.key === 'address' && field.required && isEmpty(value)) {
      value = item.venue;
    }
    if (isEmpty(value) || typeof value !== 'string') continue;
    const label = fieldLabel(`${repeater.key}.${field.key}`);
    if (!isUsableLink(field, value)) {
      lost.push(label);
      continue;
    }
    if (field.maxLength !== undefined && value.length > field.maxLength) {
      lost.push(`${label} (dipotong)`);
      value = value.slice(0, field.maxLength);
    }
    fitted[field.key] = value;
  }
  const complete = (repeater.fields ?? []).every(
    (field) => !field.required || !isEmpty(fitted[field.key]),
  );
  if (!complete) lost.push(fieldLabel(repeater.key));
  return complete ? [fitted] : [];
}
