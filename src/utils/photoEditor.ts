import type {
  PhotoAiLayer,
  PhotoAspectCrop,
  PhotoAtmospherePreset,
  PhotoAttachment,
  PhotoEditSettings,
  PhotoFrameStyle,
  PhotoLayerBlendMode,
  PhotoOverlayPosition,
} from '../types/builder';

export interface PhotoPreset {
  id: string;
  labelEn: string;
  labelSi: string;
  settings: Partial<PhotoEditSettings>;
}

export interface BuiltInPhotoSticker {
  id: string;
  labelEn: string;
  labelSi: string;
  svgMarkup: string;
  defaultSize: number;
}

export const DEFAULT_PHOTO_SETTINGS: PhotoEditSettings = {
  brightness: 100,
  contrast: 100,
  saturate: 100,
  sepia: 0,
  grayscale: 0,
  hueRotate: 0,
  blur: 0,
  vignette: 0,
  rotate: 0,
  flipH: false,
  flipV: false,
  aspectCrop: 'free',
  overlayText: '',
  overlayColor: '#FFFFFF',
  overlaySize: 42,
  overlayPosition: 'bottom',
  presetId: 'original',
  warmthTemp: 0,
  portraitBlur: 0,
  focusX: 50,
  focusY: 45,
  spotlight: 0,
  atmosphere: 'none',
  atmosphereStrength: 55,
  frameStyle: 'none',
  aiLayers: [],
};

export const PHOTO_PRESETS: PhotoPreset[] = [
  {
    id: 'original',
    labelEn: 'Original',
    labelSi: 'මුල් රූපය',
    settings: {
      brightness: 100,
      contrast: 100,
      saturate: 100,
      sepia: 0,
      grayscale: 0,
      hueRotate: 0,
      blur: 0,
      vignette: 0,
      warmthTemp: 0,
      portraitBlur: 0,
      spotlight: 0,
      atmosphere: 'none',
      frameStyle: 'none',
    },
  },
  {
    id: 'studio-vivid',
    labelEn: 'Studio Vivid',
    labelSi: 'Studio දීප්තිමත්',
    settings: {
      brightness: 106,
      contrast: 116,
      saturate: 128,
      sepia: 0,
      grayscale: 0,
      hueRotate: 0,
      vignette: 18,
      spotlight: 22,
      atmosphere: 'none',
    },
  },
  {
    id: 'warm-sunset',
    labelEn: 'Warm Sunset',
    labelSi: 'සැන්දෑ උණුසුම',
    settings: {
      brightness: 104,
      contrast: 112,
      saturate: 122,
      sepia: 20,
      grayscale: 0,
      hueRotate: -6,
      vignette: 26,
      warmthTemp: 35,
      atmosphere: 'golden-hour',
      atmosphereStrength: 50,
    },
  },
  {
    id: 'portrait-bokeh',
    labelEn: 'Portrait Glow',
    labelSi: 'Portrait බොඳ',
    settings: {
      brightness: 105,
      contrast: 110,
      saturate: 112,
      vignette: 24,
      portraitBlur: 55,
      spotlight: 36,
      atmosphere: 'soft-pastel',
      atmosphereStrength: 35,
    },
  },
  {
    id: 'moody-cinema',
    labelEn: 'Moody Cinema',
    labelSi: 'සිනමා තානය',
    settings: {
      brightness: 94,
      contrast: 128,
      saturate: 84,
      sepia: 12,
      grayscale: 0,
      hueRotate: 6,
      vignette: 42,
      atmosphere: 'dramatic-dark',
      atmosphereStrength: 55,
      frameStyle: 'cinema-bars',
    },
  },
  {
    id: 'vintage-film',
    labelEn: 'Vintage Film',
    labelSi: 'පැරණි සේයාරුව',
    settings: {
      brightness: 103,
      contrast: 96,
      saturate: 78,
      sepia: 42,
      grayscale: 0,
      hueRotate: -4,
      vignette: 32,
      warmthTemp: 20,
      frameStyle: 'polaroid',
    },
  },
  {
    id: 'noir-bw',
    labelEn: 'Noir B&W',
    labelSi: 'කළු සුදු',
    settings: {
      brightness: 102,
      contrast: 132,
      saturate: 0,
      sepia: 0,
      grayscale: 100,
      hueRotate: 0,
      vignette: 35,
      spotlight: 30,
    },
  },
  {
    id: 'cool-crisp',
    labelEn: 'Cool Crisp',
    labelSi: 'සිසිල් පැහැදිලි',
    settings: {
      brightness: 105,
      contrast: 114,
      saturate: 108,
      sepia: 0,
      grayscale: 0,
      hueRotate: 14,
      vignette: 12,
      warmthTemp: -28,
      atmosphere: 'cool-twilight',
      atmosphereStrength: 40,
    },
  },
];

export const PHOTO_STICKER_PACK: BuiltInPhotoSticker[] = [
  {
    id: 'sunglasses',
    labelEn: 'Sunglasses',
    labelSi: 'අව් කණ්ණාඩි',
    defaultSize: 28,
    svgMarkup:
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 100"><defs><linearGradient id="sg" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#1e293b"/><stop offset="100%" stop-color="#020617"/></linearGradient></defs><rect x="10" y="22" width="76" height="52" rx="18" fill="url(#sg)" stroke="#f59e0b" stroke-width="6"/><rect x="114" y="22" width="76" height="52" rx="18" fill="url(#sg)" stroke="#f59e0b" stroke-width="6"/><path d="M86 38 Q100 28 114 38" fill="none" stroke="#f59e0b" stroke-width="6" stroke-linecap="round"/><path d="M22 36 L44 30" stroke="#ffffff" stroke-opacity="0.45" stroke-width="4" stroke-linecap="round"/><path d="M126 36 L148 30" stroke="#ffffff" stroke-opacity="0.45" stroke-width="4" stroke-linecap="round"/></svg>',
  },
  {
    id: 'crown',
    labelEn: 'Gold Crown',
    labelSi: 'රන් ඔටුන්න',
    defaultSize: 26,
    svgMarkup:
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 160"><defs><linearGradient id="cr" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#fde047"/><stop offset="100%" stop-color="#d97706"/></linearGradient></defs><path d="M22 124 L14 48 L62 84 L100 28 L138 84 L186 48 L178 124 Z" fill="url(#cr)" stroke="#92400e" stroke-width="5" stroke-linejoin="round"/><rect x="20" y="122" width="160" height="18" rx="6" fill="#b45309"/><circle cx="100" cy="24" r="9" fill="#ef4444"/><circle cx="14" cy="44" r="7" fill="#38bdf8"/><circle cx="186" cy="44" r="7" fill="#38bdf8"/></svg>',
  },
  {
    id: 'sparkles',
    labelEn: 'Sparkles',
    labelSi: 'දිලිසුම්',
    defaultSize: 24,
    svgMarkup:
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><path d="M95 18 L110 74 L166 89 L110 104 L95 160 L80 104 L24 89 L80 74 Z" fill="#fef08a"/><path d="M158 26 L164 46 L184 52 L164 58 L158 78 L152 58 L132 52 L152 46 Z" fill="#bae6fd"/><path d="M44 134 L49 150 L65 155 L49 160 L44 176 L39 160 L23 155 L39 150 Z" fill="#fde68a"/></svg>',
  },
  {
    id: 'sunburst',
    labelEn: 'Warm Sun',
    labelSi: 'හිරු එළිය',
    defaultSize: 28,
    svgMarkup:
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><defs><radialGradient id="sun" cx="50%" cy="50%" r="50%"><stop offset="0%" stop-color="#fffbeb"/><stop offset="40%" stop-color="#fde047"/><stop offset="100%" stop-color="#f97316" stop-opacity="0"/></radialGradient></defs><circle cx="100" cy="100" r="92" fill="url(#sun)"/><circle cx="100" cy="100" r="34" fill="#fef08a"/></svg>',
  },
  {
    id: 'heart',
    labelEn: 'Heart',
    labelSi: 'හදවත',
    defaultSize: 20,
    svgMarkup:
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 180"><defs><linearGradient id="hrt" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#fb7185"/><stop offset="100%" stop-color="#e11d48"/></linearGradient></defs><path d="M100 164 C94 160 20 112 20 58 C20 28 44 12 70 12 C86 12 96 22 100 32 C104 22 114 12 130 12 C156 12 180 28 180 58 C180 112 106 160 100 164 Z" fill="url(#hrt)"/></svg>',
  },
  {
    id: 'lotus',
    labelEn: 'Lotus Flower',
    labelSi: 'නෙළුම් මල',
    defaultSize: 24,
    svgMarkup:
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 160"><defs><linearGradient id="lt" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#f9a8d4"/><stop offset="100%" stop-color="#db2777"/></linearGradient></defs><path d="M100 20 C122 52 126 95 100 128 C74 95 78 52 100 20 Z" fill="url(#lt)"/><path d="M100 128 C126 108 156 80 168 48 C134 56 112 86 100 128 Z" fill="#f472b6"/><path d="M100 128 C74 108 44 80 32 48 C66 56 88 86 100 128 Z" fill="#f472b6"/><path d="M100 128 C138 124 174 108 188 82 C154 84 126 102 100 128 Z" fill="#ec4899"/><path d="M100 128 C62 124 26 108 12 82 C46 84 74 102 100 128 Z" fill="#ec4899"/><path d="M52 136 Q100 148 148 136" stroke="#10b981" stroke-width="8" stroke-linecap="round" fill="none"/></svg>',
  },
  {
    id: 'butterfly',
    labelEn: 'Butterfly',
    labelSi: 'සමනලයා',
    defaultSize: 20,
    svgMarkup:
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 180"><defs><linearGradient id="bf" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#38bdf8"/><stop offset="100%" stop-color="#6366f1"/></linearGradient></defs><path d="M96 86 C64 20 14 26 22 76 C28 106 66 106 96 96 Z" fill="url(#bf)"/><path d="M104 86 C136 20 186 26 178 76 C172 106 134 106 104 96 Z" fill="url(#bf)"/><path d="M96 98 C56 102 32 136 52 154 C72 170 92 136 96 104 Z" fill="#818cf8"/><path d="M104 98 C144 102 168 136 148 154 C128 170 108 136 104 104 Z" fill="#818cf8"/><rect x="96" y="54" width="8" height="82" rx="4" fill="#0f172a"/></svg>',
  },
  {
    id: 'rainbow',
    labelEn: 'Rainbow',
    labelSi: 'දේදුන්න',
    defaultSize: 38,
    svgMarkup:
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 140"><path d="M24 124 A96 96 0 0 1 216 124" fill="none" stroke="#ef4444" stroke-width="10" stroke-linecap="round"/><path d="M36 124 A84 84 0 0 1 204 124" fill="none" stroke="#f97316" stroke-width="10" stroke-linecap="round"/><path d="M48 124 A72 72 0 0 1 192 124" fill="none" stroke="#facc15" stroke-width="10" stroke-linecap="round"/><path d="M60 124 A60 60 0 0 1 180 124" fill="none" stroke="#22c55e" stroke-width="10" stroke-linecap="round"/><path d="M72 124 A48 48 0 0 1 168 124" fill="none" stroke="#3b82f6" stroke-width="10" stroke-linecap="round"/></svg>',
  },
];

function clampNum(val: unknown, min: number, max: number, fallback: number): number {
  if (typeof val !== 'number' || Number.isNaN(val)) return fallback;
  return Math.min(max, Math.max(min, val));
}

function normalizeRotate(val: unknown, fallback: 0 | 90 | 180 | 270): 0 | 90 | 180 | 270 {
  if (val === 0 || val === 90 || val === 180 || val === 270) return val;
  if (typeof val === 'number' && Number.isFinite(val)) {
    const snapped = (((Math.round(val / 90) * 90) % 360) + 360) % 360;
    if (snapped === 0 || snapped === 90 || snapped === 180 || snapped === 270) {
      return snapped;
    }
  }
  return fallback;
}

function normalizeAspectCrop(val: unknown, fallback: PhotoAspectCrop): PhotoAspectCrop {
  if (val === 'free' || val === '1:1' || val === '4:5' || val === '16:9') return val;
  return fallback;
}

function normalizeOverlayPosition(
  val: unknown,
  fallback: PhotoOverlayPosition
): PhotoOverlayPosition {
  if (val === 'top' || val === 'center' || val === 'bottom') return val;
  return fallback;
}

function normalizeAtmosphere(
  val: unknown,
  fallback: PhotoAtmospherePreset
): PhotoAtmospherePreset {
  if (
    val === 'none' ||
    val === 'golden-hour' ||
    val === 'cool-twilight' ||
    val === 'neon-cyber' ||
    val === 'soft-pastel' ||
    val === 'dramatic-dark' ||
    val === 'emerald-forest'
  ) {
    return val;
  }
  return fallback;
}

function normalizeFrameStyle(val: unknown, fallback: PhotoFrameStyle): PhotoFrameStyle {
  if (
    val === 'none' ||
    val === 'minimal-white' ||
    val === 'polaroid' ||
    val === 'cinema-bars' ||
    val === 'gold-border' ||
    val === 'dark-gallery'
  ) {
    return val;
  }
  return fallback;
}

function normalizeBlendMode(val: unknown): PhotoLayerBlendMode {
  if (
    val === 'source-over' ||
    val === 'screen' ||
    val === 'overlay' ||
    val === 'soft-light' ||
    val === 'multiply'
  ) {
    return val;
  }
  return 'source-over';
}

/**
 * Sanitizes SVG markup generated by AI or stickers so it renders safely via Image data URI
 * with zero script/event-handler or external URL execution.
 */
export function sanitizeLayerSvg(rawSvg: string): string {
  const trimmed = (rawSvg ?? '').trim();
  if (!trimmed) return '';
  const match = trimmed.match(/<svg[\s\S]*<\/svg>/i);
  if (!match) return '';

  let clean = match[0]
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/javascript:/gi, '')
    .replace(/data:text\/html/gi, '')
    .replace(/(?:xlink:)?href\s*=\s*["']https?:\/\/[^"']*["']/gi, '');

  if (!/xmlns\s*=/i.test(clean)) {
    clean = clean.replace(/<svg/i, '<svg xmlns="http://www.w3.org/2000/svg"');
  }
  return clean;
}

export function clampPhotoLayers(rawLayers: unknown): PhotoAiLayer[] {
  if (!Array.isArray(rawLayers)) return [];
  const valid: PhotoAiLayer[] = [];
  for (let i = 0; i < Math.min(rawLayers.length, 10); i += 1) {
    const rec = (rawLayers[i] ?? {}) as Record<string, unknown>;
    const svgMarkup = sanitizeLayerSvg(typeof rec.svgMarkup === 'string' ? rec.svgMarkup : '');
    if (!svgMarkup) continue;
    valid.push({
      id:
        typeof rec.id === 'string' && rec.id.trim()
          ? rec.id.trim()
          : `layer-${i}-${Date.now()}`,
      label:
        typeof rec.label === 'string' && rec.label.trim()
          ? rec.label.trim().slice(0, 48)
          : `Layer ${i + 1}`,
      svgMarkup,
      x: clampNum(rec.x, 0, 100, 50),
      y: clampNum(rec.y, 0, 100, 50),
      size: clampNum(rec.size, 6, 95, 24),
      rotation: clampNum(rec.rotation, -180, 180, 0),
      opacity: clampNum(rec.opacity, 0.1, 1, 1),
      blendMode: normalizeBlendMode(rec.blendMode),
    });
  }
  return valid;
}

export function clampPhotoSettings(
  partial: Partial<PhotoEditSettings>,
  base: PhotoEditSettings = DEFAULT_PHOTO_SETTINGS
): PhotoEditSettings {
  const hasLayersField = Object.prototype.hasOwnProperty.call(partial, 'aiLayers');
  return {
    brightness: clampNum(partial.brightness, 40, 200, base.brightness),
    contrast: clampNum(partial.contrast, 40, 200, base.contrast),
    saturate: clampNum(partial.saturate, 0, 240, base.saturate),
    sepia: clampNum(partial.sepia, 0, 100, base.sepia),
    grayscale: clampNum(partial.grayscale, 0, 100, base.grayscale),
    hueRotate: clampNum(partial.hueRotate, -180, 180, base.hueRotate),
    blur: clampNum(partial.blur, 0, 12, base.blur),
    vignette: clampNum(partial.vignette, 0, 100, base.vignette),
    rotate: normalizeRotate(partial.rotate, base.rotate),
    flipH: typeof partial.flipH === 'boolean' ? partial.flipH : base.flipH,
    flipV: typeof partial.flipV === 'boolean' ? partial.flipV : base.flipV,
    aspectCrop: normalizeAspectCrop(partial.aspectCrop, base.aspectCrop),
    overlayText:
      typeof partial.overlayText === 'string'
        ? partial.overlayText.slice(0, 120)
        : base.overlayText,
    overlayColor:
      typeof partial.overlayColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(partial.overlayColor)
        ? partial.overlayColor
        : base.overlayColor,
    overlaySize: clampNum(partial.overlaySize, 18, 96, base.overlaySize),
    overlayPosition: normalizeOverlayPosition(partial.overlayPosition, base.overlayPosition),
    presetId:
      typeof partial.presetId === 'string' && partial.presetId.trim()
        ? partial.presetId.trim()
        : base.presetId,
    warmthTemp: clampNum(partial.warmthTemp, -100, 100, base.warmthTemp ?? 0),
    portraitBlur: clampNum(partial.portraitBlur, 0, 100, base.portraitBlur ?? 0),
    focusX: clampNum(partial.focusX, 10, 90, base.focusX ?? 50),
    focusY: clampNum(partial.focusY, 10, 90, base.focusY ?? 45),
    spotlight: clampNum(partial.spotlight, 0, 100, base.spotlight ?? 0),
    atmosphere: normalizeAtmosphere(partial.atmosphere, base.atmosphere ?? 'none'),
    atmosphereStrength: clampNum(
      partial.atmosphereStrength,
      0,
      100,
      base.atmosphereStrength ?? 55
    ),
    frameStyle: normalizeFrameStyle(partial.frameStyle, base.frameStyle ?? 'none'),
    aiLayers: hasLayersField ? clampPhotoLayers(partial.aiLayers) : base.aiLayers ?? [],
  };
}

export function buildCanvasFilterString(settings: PhotoEditSettings): string {
  return [
    `brightness(${settings.brightness}%)`,
    `contrast(${settings.contrast}%)`,
    `saturate(${settings.saturate}%)`,
    `sepia(${settings.sepia}%)`,
    `grayscale(${settings.grayscale}%)`,
    `hue-rotate(${settings.hueRotate}deg)`,
    `blur(${settings.blur}px)`,
  ].join(' ');
}

export function computeAspectCropRect(
  sourceWidth: number,
  sourceHeight: number,
  aspectCrop: PhotoAspectCrop
): { sx: number; sy: number; sw: number; sh: number } {
  if (aspectCrop === 'free' || sourceWidth <= 0 || sourceHeight <= 0) {
    return { sx: 0, sy: 0, sw: sourceWidth, sh: sourceHeight };
  }

  const targetRatio =
    aspectCrop === '1:1' ? 1 : aspectCrop === '4:5' ? 4 / 5 : 16 / 9;
  const currentRatio = sourceWidth / sourceHeight;

  if (Math.abs(currentRatio - targetRatio) < 0.001) {
    return { sx: 0, sy: 0, sw: sourceWidth, sh: sourceHeight };
  }

  if (currentRatio > targetRatio) {
    const sw = Math.round(sourceHeight * targetRatio);
    const sx = Math.round((sourceWidth - sw) / 2);
    return { sx, sy: 0, sw, sh: sourceHeight };
  }

  const sh = Math.round(sourceWidth / targetRatio);
  const sy = Math.round((sourceHeight - sh) / 2);
  return { sx: 0, sy, sw: sourceWidth, sh };
}

const svgImageCache = new Map<string, HTMLImageElement>();

function getOrLoadSvgImage(
  svgMarkup: string,
  onReady?: () => void
): HTMLImageElement | null {
  if (typeof Image === 'undefined') return null;
  const clean = sanitizeLayerSvg(svgMarkup);
  if (!clean) return null;
  const cached = svgImageCache.get(clean);
  if (cached && cached.complete && cached.naturalWidth > 0) {
    return cached;
  }
  if (!cached) {
    const img = new Image();
    img.onload = () => {
      onReady?.();
    };
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(clean)}`;
    svgImageCache.set(clean, img);
  }
  return null;
}

export function loadSvgLayerImages(layers: PhotoAiLayer[]): Promise<void> {
  if (typeof Image === 'undefined' || !layers.length) {
    return Promise.resolve();
  }
  return Promise.all(
    layers.map(
      (layer) =>
        new Promise<void>((resolve) => {
          const clean = sanitizeLayerSvg(layer.svgMarkup);
          if (!clean) {
            resolve();
            return;
          }
          const existing = svgImageCache.get(clean);
          if (existing && existing.complete && existing.naturalWidth > 0) {
            resolve();
            return;
          }
          const img = existing ?? new Image();
          const done = () => resolve();
          img.addEventListener('load', done, { once: true });
          img.addEventListener('error', done, { once: true });
          if (!existing) {
            img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(clean)}`;
            svgImageCache.set(clean, img);
          }
        })
    )
  ).then(() => undefined);
}

function drawAtmosphereOverlay(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  atmosphere: PhotoAtmospherePreset,
  strengthPct: number
) {
  if (atmosphere === 'none' || strengthPct <= 0) return;
  const alpha = Math.min(0.68, (strengthPct / 100) * 0.6);

  ctx.save();
  if (atmosphere === 'golden-hour') {
    ctx.globalCompositeOperation = 'soft-light';
    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, `rgba(255, 196, 86, ${alpha})`);
    grad.addColorStop(0.55, `rgba(249, 115, 22, ${alpha * 0.72})`);
    grad.addColorStop(1, `rgba(124, 45, 18, ${alpha * 0.45})`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
  } else if (atmosphere === 'cool-twilight') {
    ctx.globalCompositeOperation = 'soft-light';
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, `rgba(56, 189, 248, ${alpha * 0.85})`);
    grad.addColorStop(0.6, `rgba(99, 102, 241, ${alpha * 0.75})`);
    grad.addColorStop(1, `rgba(15, 23, 42, ${alpha})`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
  } else if (atmosphere === 'neon-cyber') {
    ctx.globalCompositeOperation = 'overlay';
    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, `rgba(236, 72, 153, ${alpha * 0.8})`);
    grad.addColorStop(1, `rgba(6, 182, 212, ${alpha * 0.85})`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
  } else if (atmosphere === 'soft-pastel') {
    ctx.globalCompositeOperation = 'screen';
    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, `rgba(251, 207, 232, ${alpha * 0.55})`);
    grad.addColorStop(1, `rgba(191, 219, 254, ${alpha * 0.5})`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
  } else if (atmosphere === 'dramatic-dark') {
    ctx.globalCompositeOperation = 'multiply';
    const grad = ctx.createRadialGradient(w * 0.5, h * 0.42, w * 0.15, w * 0.5, h * 0.5, Math.hypot(w, h) * 0.65);
    grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
    grad.addColorStop(1, `rgba(15, 23, 42, ${Math.min(0.85, alpha + 0.25)})`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
  } else if (atmosphere === 'emerald-forest') {
    ctx.globalCompositeOperation = 'soft-light';
    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, `rgba(52, 211, 153, ${alpha * 0.7})`);
    grad.addColorStop(1, `rgba(6, 78, 59, ${alpha * 0.9})`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
  }
  ctx.restore();
}

function drawPhotoFrame(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  frameStyle: PhotoFrameStyle
) {
  if (frameStyle === 'none') return;
  const minDim = Math.min(w, h);
  ctx.save();

  if (frameStyle === 'minimal-white') {
    const border = Math.max(10, Math.round(minDim * 0.032));
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = border * 2;
    ctx.strokeRect(0, 0, w, h);
  } else if (frameStyle === 'polaroid') {
    const side = Math.max(14, Math.round(minDim * 0.045));
    const bottom = Math.max(42, Math.round(h * 0.13));
    ctx.fillStyle = '#F8FAFC';
    ctx.fillRect(0, 0, w, side);
    ctx.fillRect(0, 0, side, h);
    ctx.fillRect(w - side, 0, side, h);
    ctx.fillRect(0, h - bottom, w, bottom);
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.12)';
    ctx.lineWidth = 2;
    ctx.strokeRect(side, side, w - side * 2, h - side - bottom);
  } else if (frameStyle === 'cinema-bars') {
    const barH = Math.max(18, Math.round(h * 0.1));
    ctx.fillStyle = '#050507';
    ctx.fillRect(0, 0, w, barH);
    ctx.fillRect(0, h - barH, w, barH);
  } else if (frameStyle === 'gold-border') {
    const pad = Math.max(12, Math.round(minDim * 0.03));
    ctx.strokeStyle = 'rgba(250, 204, 21, 0.92)';
    ctx.lineWidth = Math.max(4, Math.round(minDim * 0.01));
    ctx.strokeRect(pad, pad, w - pad * 2, h - pad * 2);
    ctx.strokeStyle = 'rgba(254, 240, 138, 0.55)';
    ctx.lineWidth = Math.max(1.5, Math.round(minDim * 0.003));
    ctx.strokeRect(pad * 1.45, pad * 1.45, w - pad * 2.9, h - pad * 2.9);
  } else if (frameStyle === 'dark-gallery') {
    const pad = Math.max(16, Math.round(minDim * 0.045));
    ctx.strokeStyle = '#09090B';
    ctx.lineWidth = pad * 2;
    ctx.strokeRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 2;
    ctx.strokeRect(pad, pad, w - pad * 2, h - pad * 2);
  }

  ctx.restore();
}

/**
 * Renders an image onto an HTML5 Canvas with calibrated color/lighting filters,
 * DSLR portrait background blur, atmosphere gradients, AI-generated SVG object layers,
 * rotation/flip, aspect crop, frame, radial vignette, and crisp Sinhala/English caption overlay.
 */
export function drawEditedPhotoOnCanvas(
  img: HTMLImageElement,
  canvas: HTMLCanvasElement,
  settings: PhotoEditSettings,
  onAsyncLayerReady?: () => void
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const isQuarterTurn = settings.rotate === 90 || settings.rotate === 270;
  const orientedW = isQuarterTurn ? img.naturalHeight || img.height : img.naturalWidth || img.width;
  const orientedH = isQuarterTurn ? img.naturalWidth || img.width : img.naturalHeight || img.height;

  const crop = computeAspectCropRect(orientedW, orientedH, settings.aspectCrop);
  canvas.width = Math.max(1, crop.sw);
  canvas.height = Math.max(1, crop.sh);

  const temp = document.createElement('canvas');
  temp.width = Math.max(1, orientedW);
  temp.height = Math.max(1, orientedH);
  const tCtx = temp.getContext('2d');
  if (!tCtx) return;

  tCtx.save();
  tCtx.filter = buildCanvasFilterString(settings);
  tCtx.translate(temp.width / 2, temp.height / 2);
  tCtx.rotate((settings.rotate * Math.PI) / 180);
  tCtx.scale(settings.flipH ? -1 : 1, settings.flipV ? -1 : 1);
  const rawW = img.naturalWidth || img.width;
  const rawH = img.naturalHeight || img.height;
  tCtx.drawImage(img, -rawW / 2, -rawH / 2, rawW, rawH);
  tCtx.restore();

  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(temp, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, canvas.width, canvas.height);

  // DSLR Portrait Blur (feathered sharp subject around focusX/focusY with soft blurred background)
  const portraitBlur = settings.portraitBlur ?? 0;
  if (portraitBlur > 0) {
    const blurCanvas = document.createElement('canvas');
    blurCanvas.width = canvas.width;
    blurCanvas.height = canvas.height;
    const bCtx = blurCanvas.getContext('2d');
    if (bCtx) {
      const blurPx = Math.max(2, Math.round((portraitBlur / 100) * 14));
      bCtx.save();
      bCtx.filter = `blur(${blurPx}px)`;
      bCtx.drawImage(canvas, 0, 0);
      bCtx.restore();

      const fx = ((settings.focusX ?? 50) / 100) * canvas.width;
      const fy = ((settings.focusY ?? 45) / 100) * canvas.height;
      const innerR = Math.min(canvas.width, canvas.height) * 0.22;
      const outerR = Math.max(canvas.width, canvas.height) * 0.56;

      // Punch out the sharp center from the blurred layer so subject stays crisp
      bCtx.save();
      bCtx.globalCompositeOperation = 'destination-out';
      const eraseGrad = bCtx.createRadialGradient(fx, fy, innerR, fx, fy, outerR);
      eraseGrad.addColorStop(0, 'rgba(0,0,0,1)');
      eraseGrad.addColorStop(0.55, 'rgba(0,0,0,0.65)');
      eraseGrad.addColorStop(1, 'rgba(0,0,0,0)');
      bCtx.fillStyle = eraseGrad;
      bCtx.fillRect(0, 0, canvas.width, canvas.height);
      bCtx.restore();

      ctx.drawImage(blurCanvas, 0, 0);
    }
  }

  // Color temperature tint
  const warmth = settings.warmthTemp ?? 0;
  if (Math.abs(warmth) > 2) {
    ctx.save();
    ctx.globalCompositeOperation = 'soft-light';
    const intensity = Math.min(0.45, (Math.abs(warmth) / 100) * 0.42);
    ctx.fillStyle =
      warmth > 0
        ? `rgba(255, 176, 72, ${intensity})`
        : `rgba(74, 165, 255, ${intensity})`;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.restore();
  }

  // Atmosphere color grade
  drawAtmosphereOverlay(
    ctx,
    canvas.width,
    canvas.height,
    settings.atmosphere ?? 'none',
    settings.atmosphereStrength ?? 55
  );

  // Subject spotlight illumination
  const spotlight = settings.spotlight ?? 0;
  if (spotlight > 0) {
    const fx = ((settings.focusX ?? 50) / 100) * canvas.width;
    const fy = ((settings.focusY ?? 45) / 100) * canvas.height;
    const radius = Math.hypot(canvas.width, canvas.height) * 0.55;
    ctx.save();
    ctx.globalCompositeOperation = 'soft-light';
    const spotGrad = ctx.createRadialGradient(fx, fy, radius * 0.08, fx, fy, radius);
    const brightAlpha = Math.min(0.6, (spotlight / 100) * 0.58);
    spotGrad.addColorStop(0, `rgba(255, 252, 240, ${brightAlpha})`);
    spotGrad.addColorStop(0.6, 'rgba(255, 255, 255, 0)');
    spotGrad.addColorStop(1, `rgba(0, 0, 0, ${brightAlpha * 0.7})`);
    ctx.fillStyle = spotGrad;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.restore();
  }

  // AI-Generated SVG Elements / Objects / Stickers
  const aiLayers = settings.aiLayers ?? [];
  const minDim = Math.min(canvas.width, canvas.height);
  for (const layer of aiLayers) {
    const layerImg = getOrLoadSvgImage(layer.svgMarkup, onAsyncLayerReady);
    if (!layerImg) continue;
    const aspect =
      layerImg.naturalWidth > 0 && layerImg.naturalHeight > 0
        ? layerImg.naturalWidth / layerImg.naturalHeight
        : 1;
    const drawSize = (layer.size / 100) * minDim;
    const drawW = aspect >= 1 ? drawSize : drawSize * aspect;
    const drawH = aspect >= 1 ? drawSize / aspect : drawSize;
    const cx = (layer.x / 100) * canvas.width;
    const cy = (layer.y / 100) * canvas.height;

    ctx.save();
    ctx.globalAlpha = layer.opacity;
    ctx.globalCompositeOperation = layer.blendMode || 'source-over';
    ctx.translate(cx, cy);
    ctx.rotate((layer.rotation * Math.PI) / 180);
    ctx.drawImage(layerImg, -drawW / 2, -drawH / 2, drawW, drawH);
    ctx.restore();
  }

  // Vignette radial shading
  if (settings.vignette > 0) {
    const cx = canvas.width / 2;
    const cy = canvas.height / 2;
    const outerRadius = Math.hypot(cx, cy);
    const innerRadius = outerRadius * 0.35;
    const grad = ctx.createRadialGradient(cx, cy, innerRadius, cx, cy, outerRadius);
    grad.addColorStop(0, 'rgba(0, 0, 0, 0)');
    grad.addColorStop(1, `rgba(0, 0, 0, ${Math.min(0.88, (settings.vignette / 100) * 0.85)})`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }

  // Photo Frame / Border
  drawPhotoFrame(ctx, canvas.width, canvas.height, settings.frameStyle ?? 'none');

  // Optional Sinhala / English caption overlay
  const trimmedText = settings.overlayText.trim();
  if (trimmedText) {
    const scaleFactor = Math.max(0.7, Math.min(2.4, canvas.width / 800));
    const fontSize = Math.round(settings.overlaySize * scaleFactor);
    ctx.save();
    ctx.font = `700 ${fontSize}px "Plus Jakarta Sans", "Noto Sans Sinhala", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = 'rgba(0, 0, 0, 0.72)';
    ctx.shadowBlur = Math.round(fontSize * 0.35);
    ctx.shadowOffsetY = Math.round(fontSize * 0.08);
    ctx.fillStyle = settings.overlayColor || '#FFFFFF';

    const yPos =
      settings.overlayPosition === 'top'
        ? Math.max(fontSize, canvas.height * 0.12)
        : settings.overlayPosition === 'center'
          ? canvas.height * 0.5
          : settings.frameStyle === 'polaroid'
            ? canvas.height - Math.max(24, canvas.height * 0.065)
            : Math.min(canvas.height - fontSize, canvas.height * 0.88);

    ctx.fillText(trimmedText, canvas.width / 2, yPos, canvas.width * 0.88);
    ctx.restore();
  }
}

export function renderEditedPhotoToDataUrl(
  sourceDataUrl: string,
  settings: PhotoEditSettings,
  outputMime: 'image/png' | 'image/jpeg' = 'image/png'
): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = async () => {
      try {
        await loadSvgLayerImages(settings.aiLayers ?? []);
        const canvas = document.createElement('canvas');
        drawEditedPhotoOnCanvas(img, canvas, settings);
        resolve(canvas.toDataURL(outputMime, 0.94));
      } catch (err) {
        reject(err instanceof Error ? err : new Error('Could not render photo.'));
      }
    };
    img.onerror = () => reject(new Error('Could not load photo for rendering.'));
    img.src = sourceDataUrl;
  });
}

/**
 * Rasterizes AI-generated full-canvas SVG artwork into a high-resolution PNG PhotoAttachment
 * so created photos can be viewed full-screen, edited in Photo Studio, or downloaded.
 */
export function rasterizeSvgArtworkToAttachment(
  rawSvg: string,
  width = 1200,
  height = 800,
  title = 'ai-photo'
): Promise<PhotoAttachment> {
  return new Promise((resolve, reject) => {
    const cleanSvg = sanitizeLayerSvg(rawSvg);
    if (!cleanSvg) {
      reject(new Error('Invalid SVG artwork generated.'));
      return;
    }

    const svgDataUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(cleanSvg)}`;
    const img = new Image();
    img.onload = () => {
      const targetW = Math.max(600, Math.min(1600, width));
      const targetH = Math.max(600, Math.min(1600, height));
      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('Canvas context unavailable.'));
        return;
      }
      ctx.drawImage(img, 0, 0, targetW, targetH);
      const dataUrl = canvas.toDataURL('image/png', 0.95);
      const commaIdx = dataUrl.indexOf(',');
      const base64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
      const safeName = `${title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 32) || 'ai-photo'}.png`;

      resolve({
        dataUrl,
        base64,
        mimeType: 'image/png',
        name: safeName,
        width: targetW,
        height: targetH,
      });
    };
    img.onerror = () => reject(new Error('Failed to render AI SVG artwork.'));
    img.src = svgDataUrl;
  });
}

/**
 * Reads an uploaded image file and caps its longest dimension to 1400px
 * so multimodal Gemini uploads and Canvas previews stay fast across mobile & desktop.
 */
export function downscaleImageFile(file: File, maxDimension = 1400): Promise<PhotoAttachment> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.onload = () => {
      const rawUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!rawUrl) {
        reject(new Error('Empty image data.'));
        return;
      }
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file.'));
      img.onload = () => {
        const origW = img.naturalWidth || img.width;
        const origH = img.naturalHeight || img.height;
        const scale = Math.min(1, maxDimension / Math.max(origW, origH, 1));
        const targetW = Math.max(1, Math.round(origW * scale));
        const targetH = Math.max(1, Math.round(origH * scale));

        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas context unavailable.'));
          return;
        }
        ctx.drawImage(img, 0, 0, targetW, targetH);

        const targetMime = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
        const dataUrl = canvas.toDataURL(targetMime, 0.9);
        const commaIdx = dataUrl.indexOf(',');
        const base64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;

        resolve({
          dataUrl,
          base64,
          mimeType: targetMime,
          name: file.name || 'photo.jpg',
          width: targetW,
          height: targetH,
        });
      };
      img.src = rawUrl;
    };
    reader.readAsDataURL(file);
  });
}

export type BackgroundReplaceMode = 'transparent' | 'color' | 'image';

export interface RemoveBackgroundOptions {
  /** Color similarity tolerance from 8 to 110 (default 38). */
  tolerance?: number;
  /** Soft edge feathering band width in distance units (default 18). */
  edgeFeather?: number;
  /** Replacement background mode (default 'transparent'). */
  bgMode?: BackgroundReplaceMode;
  /** Solid hex color used when bgMode is 'color'. */
  bgColor?: string;
  /** Optional loaded background HTMLImageElement used when bgMode is 'image'. */
  bgImageEl?: HTMLImageElement | null;
}

/**
 * Perceptually weighted Euclidean RGB distance (0..~765) for clean background matching.
 */
export function computeColorDistance(
  r1: number,
  g1: number,
  b1: number,
  r2: number,
  g2: number,
  b2: number
): number {
  const rMean = (r1 + r2) * 0.5;
  const dr = r1 - r2;
  const dg = g1 - g2;
  const db = b1 - b2;
  return Math.sqrt(
    (2 + rMean / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rMean) / 256) * db * db
  );
}

/**
 * Removes the outer background of an image instantly on the client via border-sampled
 * flood-fill + soft edge feathering, returning a crisp PNG cutout or composited data URL.
 */
export function removeImageBackgroundFromElement(
  img: HTMLImageElement,
  options: RemoveBackgroundOptions = {}
): { dataUrl: string; base64: string; width: number; height: number } {
  const width = Math.max(1, img.naturalWidth || img.width);
  const height = Math.max(1, img.naturalHeight || img.height);
  const tolerance = Math.min(140, Math.max(8, options.tolerance ?? 42));
  const edgeFeather = Math.min(50, Math.max(4, options.edgeFeather ?? 20));
  const bgMode = options.bgMode ?? 'transparent';
  const bgColor =
    options.bgColor && /^#[0-9a-fA-F]{6}$/.test(options.bgColor) ? options.bgColor : '#FFFFFF';

  const fgCanvas = document.createElement('canvas');
  fgCanvas.width = width;
  fgCanvas.height = height;
  const fgCtx = fgCanvas.getContext('2d', { willReadFrequently: true });
  if (!fgCtx) {
    throw new Error('Canvas context unavailable.');
  }
  fgCtx.drawImage(img, 0, 0, width, height);

  const imgData = fgCtx.getImageData(0, 0, width, height);
  const pixels = imgData.data;

  // Sample border seed colors (corners + edge midpoints/intervals) for adaptive background matching
  const seeds: Array<[number, number, number]> = [];
  const pushSeed = (x: number, y: number) => {
    const idx = (y * width + x) * 4;
    if (pixels[idx + 3] < 20) return;
    seeds.push([pixels[idx], pixels[idx + 1], pixels[idx + 2]]);
  };
  const samples = 12;
  for (let i = 0; i <= samples; i += 1) {
    const sx = Math.min(width - 1, Math.round((width - 1) * (i / samples)));
    const sy = Math.min(height - 1, Math.round((height - 1) * (i / samples)));
    pushSeed(sx, 0);
    pushSeed(sx, height - 1);
    pushSeed(0, sy);
    pushSeed(width - 1, sy);
  }

  // Cluster seeds simply by keeping up to 8 distinct dominant border colors
  const uniqueSeeds: Array<[number, number, number]> = [];
  for (const s of seeds) {
    if (
      uniqueSeeds.length < 8 &&
      uniqueSeeds.every((u) => computeColorDistance(u[0], u[1], u[2], s[0], s[1], s[2]) > 28)
    ) {
      uniqueSeeds.push(s);
    }
  }
  if (uniqueSeeds.length === 0) {
    uniqueSeeds.push([255, 255, 255]);
  }

  const distToNearestSeed = (idx: number): number => {
    const r = pixels[idx];
    const g = pixels[idx + 1];
    const b = pixels[idx + 2];
    let best = Number.POSITIVE_INFINITY;
    for (let i = 0; i < uniqueSeeds.length; i += 1) {
      const s = uniqueSeeds[i];
      const d = computeColorDistance(r, g, b, s[0], s[1], s[2]);
      if (d < best) best = d;
    }
    return best;
  };

  // Flood-fill from all border pixels matching background color within tolerance
  const total = width * height;
  const visited = new Uint8Array(total);
  const bgMask = new Uint8Array(total);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;

  const tryEnqueue = (x: number, y: number) => {
    const p = y * width + x;
    if (visited[p]) return;
    visited[p] = 1;
    const idx = p * 4;
    if (pixels[idx + 3] < 16 || distToNearestSeed(idx) <= tolerance) {
      bgMask[p] = 1;
      queue[tail++] = p;
    }
  };

  for (let x = 0; x < width; x += 1) {
    tryEnqueue(x, 0);
    tryEnqueue(x, height - 1);
  }
  for (let y = 1; y < height - 1; y += 1) {
    tryEnqueue(0, y);
    tryEnqueue(width - 1, y);
  }

  const localLimit = tolerance * 1.15;
  while (head < tail) {
    const cur = queue[head++];
    const cx = cur % width;
    const cy = (cur - cx) / width;
    const cIdx = cur * 4;
    const cr = pixels[cIdx];
    const cg = pixels[cIdx + 1];
    const cb = pixels[cIdx + 2];

    const checkNeighbor = (nx: number, ny: number) => {
      const np = ny * width + nx;
      if (visited[np]) return;
      const nIdx = np * 4;
      const seedDist = distToNearestSeed(nIdx);
      const localDist = computeColorDistance(
        cr,
        cg,
        cb,
        pixels[nIdx],
        pixels[nIdx + 1],
        pixels[nIdx + 2]
      );
      if (pixels[nIdx + 3] < 16 || seedDist <= tolerance || (localDist <= 20 && seedDist <= localLimit)) {
        visited[np] = 1;
        bgMask[np] = 1;
        queue[tail++] = np;
      }
    };

    if (cx > 0) checkNeighbor(cx - 1, cy);
    if (cx + 1 < width) checkNeighbor(cx + 1, cy);
    if (cy > 0) checkNeighbor(cx, cy - 1);
    if (cy + 1 < height) checkNeighbor(cx, cy + 1);
  }

  // Apply transparent mask + smooth edge feathering on foreground pixels touching the cutout border
  const featherMax = tolerance + edgeFeather;
  for (let y = 0; y < height; y += 1) {
    const rowOff = y * width;
    for (let x = 0; x < width; x += 1) {
      const p = rowOff + x;
      const idx = p * 4;
      if (bgMask[p] === 1) {
        pixels[idx + 3] = 0;
        continue;
      }
      const touchesBg =
        (x > 0 && bgMask[p - 1] === 1) ||
        (x + 1 < width && bgMask[p + 1] === 1) ||
        (y > 0 && bgMask[p - width] === 1) ||
        (y + 1 < height && bgMask[p + width] === 1);
      if (touchesBg) {
        const d = distToNearestSeed(idx);
        if (d < featherMax) {
          const alphaFactor = Math.max(0.08, Math.min(1, (d - tolerance * 0.5) / edgeFeather));
          pixels[idx + 3] = Math.round(pixels[idx + 3] * alphaFactor);
        } else {
          pixels[idx + 3] = Math.round(pixels[idx + 3] * 0.85);
        }
      }
    }
  }

  fgCtx.putImageData(imgData, 0, 0);

  // Composite onto chosen replacement background
  const outCanvas = document.createElement('canvas');
  outCanvas.width = width;
  outCanvas.height = height;
  const outCtx = outCanvas.getContext('2d');
  if (!outCtx) {
    throw new Error('Canvas context unavailable.');
  }

  if (bgMode === 'color') {
    outCtx.fillStyle = bgColor;
    outCtx.fillRect(0, 0, width, height);
  } else if (bgMode === 'image' && options.bgImageEl) {
    const bgW = options.bgImageEl.naturalWidth || options.bgImageEl.width || width;
    const bgH = options.bgImageEl.naturalHeight || options.bgImageEl.height || height;
    const coverScale = Math.max(width / bgW, height / bgH);
    const drawW = bgW * coverScale;
    const drawH = bgH * coverScale;
    outCtx.drawImage(options.bgImageEl, (width - drawW) / 2, (height - drawH) / 2, drawW, drawH);
  }

  outCtx.drawImage(fgCanvas, 0, 0, width, height);
  const dataUrl = outCanvas.toDataURL('image/png');
  const commaIdx = dataUrl.indexOf(',');
  const base64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
  return { dataUrl, base64, width, height };
}
