export interface PhotoWorldData {
  fileName: string;
  previewDataUrl: string;
  gridSize: number;
  heightGrid: Float32Array;
  skyTopHex: string;
  skyHorizonHex: string;
  groundTintHex: string;
  accentHex: string;
  propColorsHex: string[];
  width: number;
  height: number;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not decode the selected image file.'));
    img.src = src;
  });
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((c) => c.toString(16).padStart(2, '0'))
      .join('')
  );
}

function sampleRegionAvg(
  data: Uint8ClampedArray,
  width: number,
  yStart: number,
  yEnd: number,
): {r: number; g: number; b: number} {
  let r = 0;
  let g = 0;
  let b = 0;
  let count = 0;
  for (let y = yStart; y < yEnd; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      r += data[idx];
      g += data[idx + 1];
      b += data[idx + 2];
      count++;
    }
  }
  if (count === 0) return {r: 120, g: 130, b: 145};
  return {r: r / count, g: g / count, b: b / count};
}

export async function extractPhotoWorldData(
  src: string,
  fileName: string,
): Promise<PhotoWorldData> {
  const img = await loadImage(src);

  const texW = 1024;
  const texH = 1024;
  const texCanvas = document.createElement('canvas');
  texCanvas.width = texW;
  texCanvas.height = texH;
  const texCtx = texCanvas.getContext('2d');
  if (!texCtx) {
    throw new Error('Unable to initialize 2D canvas context.');
  }

  const scale = Math.max(texW / img.naturalWidth, texH / img.naturalHeight);
  const drawW = img.naturalWidth * scale;
  const drawH = img.naturalHeight * scale;
  const dx = (texW - drawW) / 2;
  const dy = (texH - drawH) / 2;
  texCtx.drawImage(img, dx, dy, drawW, drawH);
  const previewDataUrl = texCanvas.toDataURL('image/jpeg', 0.92);

  // Higher-resolution 144x144 grid for smooth walkable 3D slopes
  const gridSize = 144;
  const sampleCanvas = document.createElement('canvas');
  sampleCanvas.width = gridSize;
  sampleCanvas.height = gridSize;
  const sampleCtx = sampleCanvas.getContext('2d');
  if (!sampleCtx) {
    throw new Error('Unable to initialize heightmap sampler.');
  }
  sampleCtx.drawImage(texCanvas, 0, 0, gridSize, gridSize);
  const pixels = sampleCtx.getImageData(0, 0, gridSize, gridSize).data;

  // Luminance + horizon-depth relief curve (foreground walkable, distant horizon rises into amphitheater ridges)
  const raw = new Float32Array(gridSize * gridSize);
  for (let y = 0; y < gridSize; y++) {
    const vNorm = 1 - y / (gridSize - 1);
    for (let x = 0; x < gridSize; x++) {
      const idx = (y * gridSize + x) * 4;
      const r = pixels[idx];
      const g = pixels[idx + 1];
      const b = pixels[idx + 2];
      const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
      const uCenter = (x / (gridSize - 1) - 0.5) * 2;
      const amphitheater = Math.pow(Math.abs(uCenter), 2.1) * 0.28 + Math.pow(vNorm, 1.75) * 0.6;
      // Keep foreground center relatively smooth so spawn & initial walking path feel natural
      const fgMask = Math.min(1, Math.hypot(uCenter, (1 - vNorm) - 0.72) * 1.45);
      raw[y * gridSize + x] = lum * 0.52 * (0.35 + 0.65 * fgMask) + amphitheater;
    }
  }

  // Three-pass smooth filter to eliminate noisy texture spikes
  const heightGrid = new Float32Array(gridSize * gridSize);
  const temp = new Float32Array(raw);
  for (let pass = 0; pass < 3; pass++) {
    const srcArr = pass % 2 === 0 ? temp : heightGrid;
    const dstArr = pass % 2 === 0 ? heightGrid : temp;
    for (let y = 0; y < gridSize; y++) {
      for (let x = 0; x < gridSize; x++) {
        let sum = 0;
        let cnt = 0;
        for (let oy = -1; oy <= 1; oy++) {
          for (let ox = -1; ox <= 1; ox++) {
            const nx = Math.max(0, Math.min(gridSize - 1, x + ox));
            const ny = Math.max(0, Math.min(gridSize - 1, y + oy));
            sum += srcArr[ny * gridSize + nx];
            cnt++;
          }
        }
        dstArr[y * gridSize + x] = sum / cnt;
      }
    }
  }
  heightGrid.set(temp);

  const skyBand = sampleRegionAvg(pixels, gridSize, 0, Math.floor(gridSize * 0.16));
  const horizonBand = sampleRegionAvg(
    pixels,
    gridSize,
    Math.floor(gridSize * 0.2),
    Math.floor(gridSize * 0.42),
  );
  const midBand = sampleRegionAvg(
    pixels,
    gridSize,
    Math.floor(gridSize * 0.42),
    Math.floor(gridSize * 0.68),
  );
  const groundBand = sampleRegionAvg(
    pixels,
    gridSize,
    Math.floor(gridSize * 0.68),
    gridSize,
  );

  // Sample 6 representative colors from mid & lower zones to tint 3D boulders/props
  const propColorsHex: string[] = [];
  for (let s = 0; s < 6; s++) {
    const sx = Math.floor(((s + 0.5) / 6) * gridSize);
    const sy = Math.floor((0.45 + (s % 2) * 0.22) * gridSize);
    const idx = (sy * gridSize + sx) * 4;
    propColorsHex.push(rgbToHex(pixels[idx], pixels[idx + 1], pixels[idx + 2]));
  }

  return {
    fileName,
    previewDataUrl,
    gridSize,
    heightGrid,
    skyTopHex: rgbToHex(skyBand.r * 0.85, skyBand.g * 0.88, skyBand.b * 0.96),
    skyHorizonHex: rgbToHex(horizonBand.r, horizonBand.g, horizonBand.b),
    groundTintHex: rgbToHex(groundBand.r, groundBand.g, groundBand.b),
    accentHex: rgbToHex(midBand.r, midBand.g, midBand.b),
    propColorsHex,
    width: img.naturalWidth,
    height: img.naturalHeight,
  };
}

export async function extractPhotoWorldFromFile(file: File): Promise<PhotoWorldData> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please upload a valid image file (JPEG, PNG, or WebP).');
  }
  const objectUrl = URL.createObjectURL(file);
  try {
    return await extractPhotoWorldData(objectUrl, file.name);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
