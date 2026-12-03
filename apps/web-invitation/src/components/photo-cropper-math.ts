export interface CropDimensions {
  containerWidth: number;
  containerHeight: number;
  imageWidth: number;
  imageHeight: number;
  zoom: number;
  offsetX: number;
  offsetY: number;
}

export interface CropLayout {
  displayWidth: number;
  displayHeight: number;
  clampedX: number;
  clampedY: number;
  maxOffsetX: number;
  maxOffsetY: number;
  sx: number;
  sy: number;
  sw: number;
  sh: number;
}

export function clampValue(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, val));
}

export function computeCropLayout(input: CropDimensions): CropLayout {
  const cw = Math.max(1, input.containerWidth);
  const ch = Math.max(1, input.containerHeight);
  const iw = Math.max(1, input.imageWidth);
  const ih = Math.max(1, input.imageHeight);
  const zoom = clampValue(input.zoom, 1, 3.5);

  const baseScale = Math.max(cw / iw, ch / ih);
  const totalScale = baseScale * zoom;

  const displayWidth = iw * totalScale;
  const displayHeight = ih * totalScale;

  const maxOffsetX = Math.max(0, (displayWidth - cw) / 2);
  const maxOffsetY = Math.max(0, (displayHeight - ch) / 2);

  const clampedX = clampValue(input.offsetX, -maxOffsetX, maxOffsetX);
  const clampedY = clampValue(input.offsetY, -maxOffsetY, maxOffsetY);

  const imgLeft = (cw - displayWidth) / 2 + clampedX;
  const imgTop = (ch - displayHeight) / 2 + clampedY;

  const sx = clampValue((0 - imgLeft) / totalScale, 0, iw);
  const sy = clampValue((0 - imgTop) / totalScale, 0, ih);
  const sw = clampValue(cw / totalScale, 1, iw - sx);
  const sh = clampValue(ch / totalScale, 1, ih - sy);

  return {
    displayWidth,
    displayHeight,
    clampedX,
    clampedY,
    maxOffsetX,
    maxOffsetY,
    sx,
    sy,
    sw,
    sh,
  };
}
