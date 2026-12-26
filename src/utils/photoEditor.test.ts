import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCanvasFilterString,
  clampPhotoLayers,
  clampPhotoSettings,
  computeAspectCropRect,
  computeColorDistance,
  DEFAULT_PHOTO_SETTINGS,
  PHOTO_PRESETS,
  PHOTO_STICKER_PACK,
  sanitizeLayerSvg,
} from './photoEditor';

test('clampPhotoSettings clamps out-of-range numeric and enum inputs cleanly', () => {
  const clamped = clampPhotoSettings({
    brightness: 999,
    contrast: -50,
    saturate: 145,
    sepia: 150,
    grayscale: -10,
    hueRotate: 400,
    blur: 99,
    vignette: 75,
    rotate: 90,
    aspectCrop: '4:5',
    overlayColor: '#ff00aa',
    overlayText: 'ආයුබෝවන්',
    warmthTemp: 250,
    portraitBlur: 180,
    focusX: 3,
    focusY: 99,
    spotlight: 85,
    atmosphere: 'golden-hour',
    atmosphereStrength: 130,
    frameStyle: 'polaroid',
  });

  assert.equal(clamped.brightness, 200);
  assert.equal(clamped.contrast, 40);
  assert.equal(clamped.saturate, 145);
  assert.equal(clamped.sepia, 100);
  assert.equal(clamped.grayscale, 0);
  assert.equal(clamped.hueRotate, 180);
  assert.equal(clamped.blur, 12);
  assert.equal(clamped.vignette, 75);
  assert.equal(clamped.rotate, 90);
  assert.equal(clamped.aspectCrop, '4:5');
  assert.equal(clamped.overlayColor, '#ff00aa');
  assert.equal(clamped.overlayText, 'ආයුබෝවන්');
  assert.equal(clamped.warmthTemp, 100);
  assert.equal(clamped.portraitBlur, 100);
  assert.equal(clamped.focusX, 10);
  assert.equal(clamped.focusY, 90);
  assert.equal(clamped.spotlight, 85);
  assert.equal(clamped.atmosphere, 'golden-hour');
  assert.equal(clamped.atmosphereStrength, 100);
  assert.equal(clamped.frameStyle, 'polaroid');
});

test('buildCanvasFilterString builds valid CSS filter string', () => {
  const str = buildCanvasFilterString({
    ...DEFAULT_PHOTO_SETTINGS,
    brightness: 112,
    contrast: 120,
    saturate: 130,
  });
  assert.ok(str.includes('brightness(112%)'));
  assert.ok(str.includes('contrast(120%)'));
  assert.ok(str.includes('saturate(130%)'));
  assert.ok(PHOTO_PRESETS.length >= 6);
  assert.ok(PHOTO_STICKER_PACK.length >= 6);
});

test('computeAspectCropRect computes centered crop dimensions accurately', () => {
  assert.deepEqual(computeAspectCropRect(1200, 800, 'free'), {
    sx: 0,
    sy: 0,
    sw: 1200,
    sh: 800,
  });
  assert.deepEqual(computeAspectCropRect(1200, 800, '1:1'), {
    sx: 200,
    sy: 0,
    sw: 800,
    sh: 800,
  });
  assert.deepEqual(computeAspectCropRect(900, 900, '16:9'), {
    sx: 0,
    sy: 197,
    sw: 900,
    sh: 506,
  });
});

test('sanitizeLayerSvg strips unsafe tags/attributes and normalizes xmlns', () => {
  const dirty =
    '<svg viewBox="0 0 100 100" onload="alert(1)"><script>evil()</script><circle cx="50" cy="50" r="20" fill="gold"/></svg>';
  const clean = sanitizeLayerSvg(dirty);
  assert.ok(clean.includes('xmlns="http://www.w3.org/2000/svg"'));
  assert.equal(clean.includes('<script'), false);
  assert.equal(clean.includes('onload='), false);
  assert.ok(clean.includes('<circle'));
  assert.equal(sanitizeLayerSvg('<div>not svg</div>'), '');
});

test('clampPhotoLayers validates and bounds AI layer coordinates and opacity', () => {
  const layers = clampPhotoLayers([
    {
      id: 'hat',
      label: 'Crown',
      svgMarkup: '<svg viewBox="0 0 100 100"><rect width="40" height="40"/></svg>',
      x: 150,
      y: -20,
      size: 200,
      rotation: 360,
      opacity: 0,
      blendMode: 'screen',
    },
    {
      id: 'invalid',
      svgMarkup: 'invalid',
    },
  ]);

  assert.equal(layers.length, 1);
  assert.equal(layers[0].x, 100);
  assert.equal(layers[0].y, 0);
  assert.equal(layers[0].size, 95);
  assert.equal(layers[0].rotation, 180);
  assert.equal(layers[0].opacity, 0.1);
  assert.equal(layers[0].blendMode, 'screen');
});

test('computeColorDistance separates identical/similar backgrounds from foreground subjects', () => {
  assert.equal(computeColorDistance(255, 255, 255, 255, 255, 255), 0);
  const similar = computeColorDistance(250, 250, 250, 240, 242, 245);
  const contrasting = computeColorDistance(255, 255, 255, 20, 40, 120);
  assert.ok(similar < 30);
  assert.ok(contrasting > 300);
});
