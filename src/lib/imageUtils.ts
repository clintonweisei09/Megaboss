const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
]);

export const MAX_PROFILE_PHOTO_URL_LENGTH = 200000;
export const MAX_INPUT_FILE_BYTES = 20 * 1024 * 1024; // 20 MB raw device image limit

export function isSafeProfilePhotoUrl(url?: string | null): boolean {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed || trimmed.length > MAX_PROFILE_PHOTO_URL_LENGTH) return false;
  if (/^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(trimmed)) {
    return true;
  }
  if (/^https:\/\/.+/i.test(trimmed)) {
    return true;
  }
  return false;
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not decode the selected image file.'));
    img.src = src;
  });
}

function renderResizedJpeg(
  img: HTMLImageElement,
  maxDimension: number,
  quality: number
): string {
  const naturalW = img.naturalWidth || img.width || maxDimension;
  const naturalH = img.naturalHeight || img.height || maxDimension;
  const scale = Math.min(1, maxDimension / Math.max(naturalW, naturalH));
  const targetW = Math.max(1, Math.round(naturalW * scale));
  const targetH = Math.max(1, Math.round(naturalH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Browser canvas image processing is unavailable.');
  }

  // Fill white behind transparent PNG/WebP before encoding as JPEG
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, targetW, targetH);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, targetW, targetH);

  return canvas.toDataURL('image/jpeg', quality);
}

export async function processProfilePhotoFile(file: File): Promise<string> {
  if (!file) {
    throw new Error('No image file selected.');
  }
  if (!ALLOWED_MIME_TYPES.has(file.type.toLowerCase())) {
    throw new Error('Please choose a valid image file (JPG, PNG, WebP, or GIF).');
  }
  if (file.size > MAX_INPUT_FILE_BYTES) {
    throw new Error('Selected image must be smaller than 20 MB.');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await loadImageElement(objectUrl);

    const attempts: Array<{ maxDim: number; quality: number }> = [
      { maxDim: 256, quality: 0.78 },
      { maxDim: 220, quality: 0.66 },
      { maxDim: 180, quality: 0.56 },
    ];

    for (const { maxDim, quality } of attempts) {
      const dataUrl = renderResizedJpeg(img, maxDim, quality);
      if (dataUrl.length <= 120000 && isSafeProfilePhotoUrl(dataUrl)) {
        return dataUrl;
      }
    }

    throw new Error('Image could not be compressed under the Firestore profile limit. Try a smaller photo.');
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function getAdvertiserInitials(name?: string): string {
  const parts = (name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'AD';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] || ''}${parts[parts.length - 1][0] || ''}`.toUpperCase();
}
