import JSZip from 'jszip';
import { selectPreviewAssets } from 'studio/utils/preview-assets';
import type { TemplateConfigV1 } from 'studio/utils/template-studio-model';
import {
  CLIENT_PACKAGE_LIMITS,
  declaredAssets,
  entryReadLimit,
  parsePackageManifest,
  safeAssetPath,
  type ParsedPackageAsset,
  type ParsedTemplatePackage,
} from 'studio/utils/template-package-contract';

export {
  CLIENT_PACKAGE_LIMITS,
  buildTemplatePackageFormData,
  entryReadLimit,
  parsePackageManifest,
  TEMPLATE_PACKAGE_EXAMPLE,
  type PackageAssetSlot,
  type PackageManifest,
  type ParsedPackageAsset,
  type ParsedTemplatePackage,
} from 'studio/utils/template-package-contract';

/** Sections a guest sees: the blocks of a Studio design, or the sections list of an older layout. */
export function countActiveSections(config: TemplateConfigV1): number {
  return config.layoutMode === 'blocks' && config.blocks
    ? config.blocks.filter((block) => !block.hidden).length
    : config.sections.filter((section) => section.enabled).length;
}

/**
 * The message that shows a package in the preview. The preview refuses the whole message when one
 * asset is outside its rules, so catalog pictures and unused photos stay out, as in the Studio.
 */
export function buildImportPreviewMessage(pkg: ParsedTemplatePackage) {
  const { name, config } = pkg.manifest;
  return {
    type: 'TEMPLATE_PREVIEW_UPDATE' as const,
    version: 1 as const,
    payload: {
      name,
      config,
      assets: selectPreviewAssets(config, pkg.assets).assets.map(({ slot, order, blob }) => ({ slot, order, blob })),
    },
  };
}

function readBoundedEntry(entry: JSZip.JSZipObject, limit: number, overLimitMessage: string): Promise<Uint8Array<ArrayBuffer>> {
  return new Promise((resolve, reject) => {
    const chunks: Uint8Array[] = [];
    let size = 0;
    // JSZip 3.10 exposes this documented method at runtime but omits it from
    // JSZipObject's bundled declaration (zipObject.js).
    const stream = (entry as JSZip.JSZipObject & {
      internalStream(type: 'uint8array'): JSZip.JSZipStreamHelper<Uint8Array>;
    }).internalStream('uint8array');
    stream.on('data', (chunk: Uint8Array) => {
      size += chunk.byteLength;
      if (size > limit) {
        stream.pause();
        chunks.length = 0;
        reject(new Error(overLimitMessage));
        return;
      }
      chunks.push(chunk);
    });
    stream.on('error', reject);
    stream.on('end', () => {
      const bytes = new Uint8Array(size);
      let offset = 0;
      for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
      resolve(bytes);
    });
    stream.resume();
  });
}

export async function readTemplatePackage(file: File): Promise<ParsedTemplatePackage> {
  if (file.size > CLIENT_PACKAGE_LIMITS.inputBytes) {
    throw new Error(`File melebihi batas ${CLIENT_PACKAGE_LIMITS.totalAssetBytes / (1024 * 1024)} MB.`);
  }
  const lowerName = file.name.toLowerCase();

  if (lowerName.endsWith('.json')) {
    if (file.size > CLIENT_PACKAGE_LIMITS.manifestBytes) throw new Error('manifest.json melebihi batas 288 KB.');
    const manifestJson = await file.text();
    const manifest = parsePackageManifest(manifestJson);
    if (declaredAssets(manifest).length > 0) {
      throw new Error('Manifest dengan aset harus diunggah sebagai ZIP.');
    }
    return { manifest, manifestJson: JSON.stringify(manifest), assets: [], sourceName: file.name };
  }
  if (!lowerName.endsWith('.zip')) throw new Error('Gunakan file .json atau .zip.');

  let zip: JSZip;
  try {
    // Do not eagerly inflate the entire archive for CRC checking. Every entry is
    // decoded below with a streaming output limit, including dishonest ZIP sizes.
    zip = await JSZip.loadAsync(await file.arrayBuffer(), { createFolders: false });
  } catch {
    throw new Error('ZIP rusak atau tidak dapat dibaca.');
  }
  const fileEntries = Object.values(zip.files).filter((entry) => !entry.dir);
  for (const entry of fileEntries) {
    safeAssetPath(entry.unsafeOriginalName ?? entry.name, 'ZIP entry');
  }
  if (fileEntries.length > CLIENT_PACKAGE_LIMITS.files + 1) {
    throw new Error('Paket berisi terlalu banyak file.');
  }
  const manifestEntry = zip.file('manifest.json');
  if (!manifestEntry) throw new Error('ZIP wajib memiliki manifest.json di folder utama.');
  const manifestJson = new TextDecoder().decode(await readBoundedEntry(manifestEntry, CLIENT_PACKAGE_LIMITS.manifestBytes, 'manifest.json melebihi batas 288 KB.'));
  const manifest = parsePackageManifest(manifestJson);
  const declarations = declaredAssets(manifest);
  const declaredPaths = new Set(['manifest.json', ...declarations.map((item) => item.path)]);
  const undeclared = fileEntries.find((entry) => !declaredPaths.has(entry.name));
  if (undeclared) throw new Error(`File ${undeclared.name} tidak dideklarasikan di manifest.`);
  if (declarations.length > CLIENT_PACKAGE_LIMITS.files) throw new Error(`Maksimal ${CLIENT_PACKAGE_LIMITS.files} aset per paket.`);

  const assets: ParsedPackageAsset[] = [];
  let totalBytes = 0;
  for (const [index, declaration] of declarations.entries()) {
    const entry = zip.file(declaration.path);
    if (!entry) throw new Error(`Aset ${declaration.path} tidak ditemukan di ZIP.`);
    const extension = declaration.path.split('.').at(-1)?.toLowerCase();
    const mime = declaration.slot === 'music'
      ? (extension === 'mp3' ? 'audio/mpeg' : undefined)
      : declaration.slot === 'video'
        ? ({ mp4: 'video/mp4', webm: 'video/webm' } as Record<string, string>)[extension ?? '']
        : ({ png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp' } as Record<string, string>)[extension ?? ''];
    if (!mime) throw new Error(`Format aset ${declaration.path} tidak didukung.`);
    const fileLimit = (declaration.slot === 'video' ? 30 : declaration.slot === 'music' ? 10 : 5) * 1024 * 1024;
    const read = entryReadLimit(fileLimit, CLIENT_PACKAGE_LIMITS.totalAssetBytes - totalBytes, entry.name);
    const bytes = await readBoundedEntry(entry, read.limit, read.message);
    totalBytes += bytes.byteLength;
    const copiedBytes = new Uint8Array(bytes.byteLength);
    copiedBytes.set(bytes);
    assets.push({
      fieldName: `asset_${index}`,
      slot: declaration.slot,
      order: declaration.order,
      path: declaration.path,
      blob: new Blob([copiedBytes.buffer], { type: mime }),
    });
  }
  return { manifest, manifestJson: JSON.stringify(manifest), assets, sourceName: file.name };
}
