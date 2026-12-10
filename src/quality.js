import sharp from 'sharp';

// Decode a photo once, fix EXIF rotation, and measure the image quality.
// Returns { ok, reason, width, height, blur, exposure, flags, buffer, ... }.

const WORK_SIZE = 512;

export async function analyseImage(inputPath) {
  let meta;
  try {
    meta = await sharp(inputPath, { failOn: 'none' }).metadata();
  } catch (err) {
    return { ok: false, reason: 'The file is not a valid image. It may be corrupt or not a photo.' };
  }
  if (!meta.width || !meta.height) {
    return { ok: false, reason: 'The image has no readable dimensions. The file may be damaged.' };
  }

  let base;
  try {
    base = sharp(inputPath, { failOn: 'none' }).rotate();
  } catch (err) {
    return { ok: false, reason: 'The image could not be decoded. The file may be damaged.' };
  }

  const rotated = await base.metadata();
  const width = rotated.width || meta.width;
  const height = rotated.height || meta.height;

  if (Math.min(width, height) < 200) {
    return {
      ok: false,
      reason: `Image is too small (${width} x ${height}). Use a photo of at least 200 pixels on the short side.`,
    };
  }

  // Normalised working copy: 512px long side, RGB.
  const work = await base
    .resize(WORK_SIZE, WORK_SIZE, { fit: 'inside', withoutEnlargement: true })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const { data, info } = work;
  const w = info.width;
  const h = info.height;

  // Greyscale for blur / exposure.
  const grey = new Float32Array(w * h);
  let sum = 0;
  let dark = 0;
  let bright = 0;
  for (let i = 0, p = 0; i < data.length; i += 3, p++) {
    const y = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    grey[p] = y;
    sum += y;
    if (y < 30) dark++;
    if (y > 240) bright++;
  }
  const mean = sum / (w * h);

  // Variance of Laplacian (4-neighbour) on the greyscale image.
  let lapSum = 0;
  let lapSq = 0;
  let n = 0;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const lap = 4 * grey[i] - grey[i - 1] - grey[i + 1] - grey[i - w] - grey[i + w];
      lapSum += lap;
      lapSq += lap * lap;
      n++;
    }
  }
  const lapMean = lapSum / n;
  const blur = lapSq / n - lapMean * lapMean;

  const darkRatio = dark / (w * h);
  const brightRatio = bright / (w * h);

  const flags = [];
  let unprocessable = null;

  // Very blurry photos cannot give a trustworthy class. Slightly soft photos
  // are still classified, but flagged.
  if (blur < 12) {
    unprocessable = 'The photo is too blurry to read the leaf. Hold the phone still and retake it.';
  } else if (blur < 45) {
    flags.push('soft_focus');
  }

  if (mean < 28) {
    unprocessable = 'The photo is too dark to read the leaf. Move to better light and retake it.';
  } else if (mean < 55) {
    flags.push('underexposed');
  } else if (mean > 232) {
    unprocessable = 'The photo is washed out by strong light. Avoid direct sun glare and retake it.';
  } else if (mean > 200 || brightRatio > 0.16) {
    flags.push('harsh_light');
  }
  if (darkRatio > 0.55) flags.push('large_shadow');

  if (unprocessable) {
    return { ok: false, reason: unprocessable, width, height, blur, mean, flags };
  }

  // Journal advice. Never a hard failure: the user decides.
  const journalIssues = [];
  if (Math.min(width, height) < 1000) journalIssues.push('low_resolution');
  if (blur < 90) journalIssues.push('blur');
  if (flags.includes('underexposed') || flags.includes('harsh_light') || flags.includes('large_shadow')) {
    journalIssues.push('lighting');
  }

  return {
    ok: true,
    width,
    height,
    blur: Math.round(blur * 10) / 10,
    mean: Math.round(mean),
    flags,
    journalIssues,
    workBuffer: await base
      .resize(1024, 1024, { fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 92 })
      .toBuffer(),
  };
}

// 64-bit difference hash of the normalised image. Used only to spot the same
// photo uploaded twice, not to merge similar but different photos.
export async function dHash(inputPath) {
  const { data } = await sharp(inputPath, { failOn: 'none' })
    .rotate()
    .greyscale()
    .resize(9, 8, { fit: 'fill' })
    .raw()
    .toBuffer({ resolveWithObject: true });
  let bits = '';
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      bits += data[y * 9 + x] > data[y * 9 + x + 1] ? '1' : '0';
    }
  }
  return BigInt('0b' + bits).toString(16).padStart(16, '0');
}

export function hamming(a, b) {
  let x = BigInt('0x' + a) ^ BigInt('0x' + b);
  let count = 0;
  while (x) {
    count += Number(x & 1n);
    x >>= 1n;
  }
  return count;
}

