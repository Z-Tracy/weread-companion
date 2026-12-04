export interface NormalizedRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

function readBlobAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('无法读取图片数据'));
      }
    };
    reader.onerror = () => reject(reader.error ?? new Error('读取图片失败'));
    reader.readAsDataURL(blob);
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('图片解码失败'));
    img.src = src;
  });
}

/**
 * Compresses mobile high-DPI screenshots into <=1280px JPEG DataURLs so IndexedDB
 * and Vision API payloads remain fast and lightweight.
 */
export async function compressImageToDataUrl(
  file: Blob,
  maxDimension: number = 1280,
  quality: number = 0.82,
): Promise<string> {
  const rawDataUrl = await readBlobAsDataUrl(file);
  const img = await loadImage(rawDataUrl);

  const scale = Math.min(1, maxDimension / Math.max(img.width, img.height, 1));
  const targetWidth = Math.max(1, Math.round(img.width * scale));
  const targetHeight = Math.max(1, Math.round(img.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetWidth;
  canvas.height = targetHeight;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return rawDataUrl;
  }

  ctx.drawImage(img, 0, 0, targetWidth, targetHeight);
  return canvas.toDataURL('image/jpeg', quality);
}

/**
 * Crops a DataURL image using normalized 0..1 coordinates.
 */
export async function cropDataUrlByNormalizedRect(
  dataUrl: string,
  rect: NormalizedRect,
  quality: number = 0.88,
): Promise<string> {
  const img = await loadImage(dataUrl);
  const sx = Math.max(0, Math.min(img.width - 1, Math.round(rect.x * img.width)));
  const sy = Math.max(0, Math.min(img.height - 1, Math.round(rect.y * img.height)));
  const sw = Math.max(1, Math.min(img.width - sx, Math.round(rect.width * img.width)));
  const sh = Math.max(1, Math.min(img.height - sy, Math.round(rect.height * img.height)));

  const canvas = document.createElement('canvas');
  canvas.width = sw;
  canvas.height = sh;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return dataUrl;
  }

  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
  return canvas.toDataURL('image/jpeg', quality);
}
