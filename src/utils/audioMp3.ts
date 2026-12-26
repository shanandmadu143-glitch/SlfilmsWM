import { Mp3Encoder } from '@breezystack/lamejs';

export interface DecodedPcm16 {
  samples: Int16Array;
  sampleRate: number;
  channels: number;
}

/**
 * Parses a RIFF/WAVE payload cleanly into mono 16-bit signed PCM samples,
 * scanning sub-chunks safely so optional metadata chunks before `data` never shift audio.
 */
export function extractPcm16FromWavBytes(wavBytes: Uint8Array): DecodedPcm16 {
  if (wavBytes.length < 44) {
    return { samples: new Int16Array(0), sampleRate: 24000, channels: 1 };
  }

  const view = new DataView(wavBytes.buffer, wavBytes.byteOffset, wavBytes.byteLength);
  const readTag = (pos: number) =>
    String.fromCharCode(
      wavBytes[pos] ?? 0,
      wavBytes[pos + 1] ?? 0,
      wavBytes[pos + 2] ?? 0,
      wavBytes[pos + 3] ?? 0
    );

  // If payload isn't RIFF WAV, treat bytes as raw little-endian PCM16 @ 24kHz
  if (readTag(0) !== 'RIFF' || readTag(8) !== 'WAVE') {
    const count = Math.floor(wavBytes.byteLength / 2);
    const pcm = new Int16Array(count);
    for (let i = 0; i < count; i += 1) {
      pcm[i] = view.getInt16(i * 2, true);
    }
    return { samples: pcm, sampleRate: 24000, channels: 1 };
  }

  let offset = 12;
  let sampleRate = 24000;
  let channels = 1;
  let bitsPerSample = 16;
  let dataStart = -1;
  let dataLength = 0;

  while (offset + 8 <= wavBytes.length) {
    const chunkId = readTag(offset);
    const chunkSize = view.getUint32(offset + 4, true);
    const chunkBody = offset + 8;

    if (chunkId === 'fmt ' && chunkBody + 16 <= wavBytes.length) {
      channels = Math.max(1, view.getUint16(chunkBody + 2, true));
      sampleRate = view.getUint32(chunkBody + 4, true) || 24000;
      bitsPerSample = view.getUint16(chunkBody + 14, true) || 16;
    } else if (chunkId === 'data') {
      dataStart = chunkBody;
      dataLength = Math.min(chunkSize, wavBytes.length - chunkBody);
      break;
    }

    const paddedSize = chunkSize + (chunkSize % 2);
    offset = chunkBody + paddedSize;
  }

  if (dataStart === -1 || dataLength <= 0) {
    return { samples: new Int16Array(0), sampleRate, channels };
  }

  if (bitsPerSample !== 16) {
    // Fallback for unexpected bit depth
    const count = Math.floor(dataLength / 2);
    const raw = new Int16Array(count);
    for (let i = 0; i < count; i += 1) {
      raw[i] = view.getInt16(dataStart + i * 2, true);
    }
    return { samples: raw, sampleRate, channels: 1 };
  }

  const totalFrames = Math.floor(dataLength / (2 * channels));
  const mono = new Int16Array(totalFrames);

  for (let frame = 0; frame < totalFrames; frame += 1) {
    if (channels === 1) {
      mono[frame] = view.getInt16(dataStart + frame * 2, true);
    } else {
      let sum = 0;
      for (let ch = 0; ch < channels; ch += 1) {
        sum += view.getInt16(dataStart + (frame * channels + ch) * 2, true);
      }
      mono[frame] = Math.round(sum / channels);
    }
  }

  return { samples: mono, sampleRate, channels: 1 };
}

/**
 * Resamples mono Int16 PCM cleanly via linear interpolation to targetSampleRate.
 */
export function resamplePcm16(
  samples: Int16Array,
  fromRate: number,
  toRate: number
): Int16Array {
  if (!samples.length || fromRate === toRate || fromRate <= 0 || toRate <= 0) {
    return samples;
  }
  const ratio = fromRate / toRate;
  const outLength = Math.max(1, Math.round(samples.length / ratio));
  const out = new Int16Array(outLength);

  for (let i = 0; i < outLength; i += 1) {
    const srcPos = i * ratio;
    const idx = Math.floor(srcPos);
    const frac = srcPos - idx;
    const s0 = samples[Math.min(idx, samples.length - 1)] ?? 0;
    const s1 = samples[Math.min(idx + 1, samples.length - 1)] ?? s0;
    out[i] = Math.max(-32768, Math.min(32767, Math.round(s0 + (s1 - s0) * frac)));
  }

  return out;
}

/**
 * Concatenates multiple PCM16 voice segments with natural dramatic silence gaps between characters.
 */
export function concatenatePcm16Segments(
  segments: Array<{ samples: Int16Array; sampleRate: number }>,
  targetSampleRate = 24000,
  gapMs = 240
): { samples: Int16Array; sampleRate: number; durationSec: number } {
  const normalized = segments
    .filter((seg) => seg.samples.length > 0)
    .map((seg) => resamplePcm16(seg.samples, seg.sampleRate, targetSampleRate));

  if (normalized.length === 0) {
    return { samples: new Int16Array(0), sampleRate: targetSampleRate, durationSec: 0 };
  }

  const gapSamples = Math.max(0, Math.round((gapMs / 1000) * targetSampleRate));
  const totalSamples =
    normalized.reduce((acc, s) => acc + s.length, 0) +
    Math.max(0, normalized.length - 1) * gapSamples;

  const merged = new Int16Array(totalSamples);
  let cursor = 0;

  for (let i = 0; i < normalized.length; i += 1) {
    const seg = normalized[i];
    merged.set(seg, cursor);
    cursor += seg.length;
    if (i < normalized.length - 1) {
      cursor += gapSamples;
    }
  }

  return {
    samples: merged,
    sampleRate: targetSampleRate,
    durationSec: Number((merged.length / targetSampleRate).toFixed(2)),
  };
}

/**
 * Encodes mono 16-bit PCM samples into a true MPEG-1/2 Layer III (.mp3) byte stream.
 */
export function encodePcm16ToMp3Bytes(
  samples: Int16Array,
  sampleRate = 24000,
  kbps = 128
): Uint8Array {
  if (samples.length === 0) {
    return new Uint8Array(0);
  }

  const encoder = new Mp3Encoder(1, sampleRate, kbps);
  const frameSize = 1152;
  const chunks: Uint8Array[] = [];

  for (let i = 0; i < samples.length; i += frameSize) {
    const slice = samples.subarray(i, i + frameSize);
    const encoded = encoder.encodeBuffer(slice);
    if (encoded.length > 0) {
      chunks.push(encoded);
    }
  }

  const tail = encoder.flush();
  if (tail.length > 0) {
    chunks.push(tail);
  }

  const totalLen = chunks.reduce((acc, c) => acc + c.length, 0);
  const out = new Uint8Array(totalLen);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }

  return out;
}

export function uint8ArrayToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes).toString('base64');
  }
  let binary = '';
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    binary += String.fromCharCode(...bytes.subarray(i, i + step));
  }
  return btoa(binary);
}

export function base64ToUint8Array(base64: string): Uint8Array {
  if (typeof Buffer !== 'undefined') {
    return new Uint8Array(Buffer.from(base64, 'base64'));
  }
  const binary = atob(base64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

export interface MixableStorySegment {
  samples: Int16Array;
  sampleRate: number;
  pauseAfterMs?: number;
  soundCue?: string;
}

/**
 * Applies smooth 8ms edge fades and gentle warm saturation so stitched character dialogue
 * sounds natural with zero clicks or harsh digital clipping.
 */
export function applySoftFadeAndPresencePcm16(
  samples: Int16Array,
  sampleRate = 24000
): Int16Array {
  if (samples.length === 0) return samples;
  const out = new Int16Array(samples.length);
  const fadeSamples = Math.min(Math.floor(samples.length / 4), Math.round(sampleRate * 0.009));

  for (let i = 0; i < samples.length; i += 1) {
    let val = samples[i] / 32768;
    if (fadeSamples > 0) {
      if (i < fadeSamples) {
        val *= i / fadeSamples;
      } else if (i >= samples.length - fadeSamples) {
        val *= (samples.length - 1 - i) / fadeSamples;
      }
    }
    // Gentle warm cinema knee limiter above ±0.88
    if (Math.abs(val) > 0.88) {
      val = Math.sign(val) * (0.88 + Math.tanh((Math.abs(val) - 0.88) * 3) * 0.11);
    }
    out[i] = Math.max(-32768, Math.min(32767, Math.round(val * 32767)));
  }
  return out;
}

function createPrng(seed: number): () => number {
  let state = (seed >>> 0) || 1337;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 0xffffffff;
  };
}

/**
 * Synthesizes tasteful procedural PCM16 background sound effects / ambience
 * cleanly with zero external audio assets so stories feel cinematic when enabled.
 */
export function generateSceneSfxPcm16(
  cue: string,
  durationSamples: number,
  sampleRate = 24000,
  seed = 42
): Int16Array {
  if (durationSamples <= 0 || !cue || cue === 'none') {
    return new Int16Array(Math.max(0, durationSamples));
  }

  const out = new Int16Array(durationSamples);
  const rand = createPrng(seed);
  let lp = 0;
  let lp2 = 0;

  for (let i = 0; i < durationSamples; i += 1) {
    const t = i / sampleRate;
    const white = rand() * 2 - 1;
    // Smooth 120ms fade edges so ambience never pops across cue boundaries
    const edgeFade = Math.min(
      1,
      i / Math.max(1, sampleRate * 0.12),
      (durationSamples - 1 - i) / Math.max(1, sampleRate * 0.12)
    );
    let sample = 0;

    if (cue === 'rain_gentle') {
      lp = lp * 0.82 + white * 0.18;
      const dropPop = rand() > 0.9994 ? (rand() * 2 - 1) * 0.25 : 0;
      sample = (lp * 0.55 + dropPop) * 0.22;
    } else if (cue === 'thunder_distant') {
      lp = lp * 0.96 + white * 0.04;
      lp2 = lp2 * 0.94 + lp * 0.06;
      const rumbleEnv = Math.exp(-Math.pow((t - Math.min(1.1, durationSamples / sampleRate * 0.35)) * 1.15, 2));
      const rainBed = lp * 0.12;
      sample = rainBed + lp2 * 1.9 * rumbleEnv * 0.38;
    } else if (cue === 'forest_night') {
      lp = lp * 0.94 + white * 0.06;
      // Subtle night crickets chirping rhythmically at ~4.1kHz modulated in 1.1s pulses
      const chirpCycle = Math.sin(2 * Math.PI * 1.1 * t) > 0.45 ? 1 : 0;
      const pulse = chirpCycle * Math.max(0, Math.sin(2 * Math.PI * 18 * t));
      const cricket = Math.sin(2 * Math.PI * 4120 * t) * pulse * 0.075;
      sample = lp * 0.16 + cricket;
    } else if (cue === 'forest_morning') {
      lp = lp * 0.93 + white * 0.07;
      const birdWindow = (t % 2.2) < 0.38 ? 1 : 0;
      const chirpFreq = 2650 + 520 * Math.sin(2 * Math.PI * 7 * t);
      const bird = birdWindow * Math.sin(2 * Math.PI * chirpFreq * t) * 0.085;
      sample = lp * 0.14 + bird;
    } else if (cue === 'ocean_waves') {
      lp = lp * 0.91 + white * 0.09;
      const swell = 0.35 + 0.65 * (0.5 - 0.5 * Math.cos(2 * Math.PI * 0.22 * t));
      sample = lp * swell * 0.26;
    } else if (cue === 'footsteps_path') {
      lp = lp * 0.8 + white * 0.2;
      const stepPhase = (t * 1.75) % 1;
      const stepHit = stepPhase < 0.14 ? Math.exp(-stepPhase * 32) : 0;
      sample = lp * stepHit * 0.45;
    } else if (cue === 'door_creak') {
      const creakDur = Math.min(1.15, durationSamples / sampleRate);
      if (t < creakDur) {
        const env = Math.sin((Math.PI * t) / creakDur);
        const pitch = 210 + 95 * Math.sin(t * 5.2) + 35 * Math.sin(t * 23);
        const harmonics = Math.sin(2 * Math.PI * pitch * t) * 0.6 + Math.sin(4 * Math.PI * pitch * t) * 0.25;
        sample = harmonics * env * 0.18;
      }
    } else if (cue === 'fire_crackle') {
      lp = lp * 0.95 + white * 0.05;
      const crackle = rand() > 0.9988 ? (rand() * 2 - 1) * 0.55 : 0;
      sample = lp * 0.16 + crackle * 0.35;
    } else if (cue === 'heart_tension') {
      const beatCycle = t % 0.95;
      const thump1 = beatCycle < 0.12 ? Math.exp(-beatCycle * 28) * Math.sin(2 * Math.PI * 58 * beatCycle) : 0;
      const thump2 =
        beatCycle > 0.22 && beatCycle < 0.36
          ? Math.exp(-(beatCycle - 0.22) * 26) * Math.sin(2 * Math.PI * 52 * (beatCycle - 0.22))
          : 0;
      const lowHum = Math.sin(2 * Math.PI * 72 * t) * 0.04;
      sample = (thump1 * 0.28 + thump2 * 0.2 + lowHum);
    } else if (cue === 'village_breeze' || cue === 'wind_howl') {
      lp = lp * 0.95 + white * 0.05;
      const gust = 0.45 + 0.55 * Math.sin(2 * Math.PI * 0.32 * t);
      const whistle = cue === 'wind_howl' ? Math.sin(2 * Math.PI * (340 + 60 * Math.sin(t * 0.9)) * t) * 0.05 * gust : 0;
      sample = lp * gust * (cue === 'wind_howl' ? 0.26 : 0.17) + whistle;
    }

    const clamped = Math.max(-0.45, Math.min(0.45, sample * edgeFade));
    out[i] = Math.round(clamped * 32767);
  }

  return out;
}

export interface MixedSegmentTiming {
  index: number;
  startSec: number;
  endSec: number;
  voiceEndSec: number;
}

/**
 * Mixes speech PCM segments with custom pauses and optional scene ambience
 * (ducking ambience smoothly beneath speech so every word stays crystal clear)
 * and records exact start/end timestamps for live text synchronization.
 */
export function mixStorySegmentsWithAmbience(
  segments: MixableStorySegment[],
  {
    targetSampleRate = 24000,
    soundEffectsEnabled = true,
  }: {
    targetSampleRate?: number;
    soundEffectsEnabled?: boolean;
  } = {}
): {
  samples: Int16Array;
  sampleRate: number;
  durationSec: number;
  segmentTimings: MixedSegmentTiming[];
} {
  const prepared = segments
    .filter((seg) => seg.samples.length > 0)
    .map((seg, index) => {
      const resampled = resamplePcm16(seg.samples, seg.sampleRate, targetSampleRate);
      const cleanVoice = applySoftFadeAndPresencePcm16(resampled, targetSampleRate);
      const pauseMs = Math.max(140, Math.min(1800, Math.round(seg.pauseAfterMs ?? 320)));
      const pauseSamples = Math.round((pauseMs / 1000) * targetSampleRate);
      return {
        index,
        voice: cleanVoice,
        pauseSamples,
        soundCue: seg.soundCue || 'none',
      };
    });

  if (prepared.length === 0) {
    return {
      samples: new Int16Array(0),
      sampleRate: targetSampleRate,
      durationSec: 0,
      segmentTimings: [],
    };
  }

  const totalSamples = prepared.reduce(
    (acc, seg, idx) =>
      acc + seg.voice.length + (idx < prepared.length - 1 ? seg.pauseSamples : Math.round(targetSampleRate * 0.45)),
    0
  );

  const mixed = new Int16Array(totalSamples);
  const segmentTimings: MixedSegmentTiming[] = [];
  let cursor = 0;

  for (let idx = 0; idx < prepared.length; idx += 1) {
    const seg = prepared[idx];
    const tailGap =
      idx < prepared.length - 1 ? seg.pauseSamples : Math.round(targetSampleRate * 0.45);
    const spanLen = seg.voice.length + tailGap;
    const sfxBuffer =
      soundEffectsEnabled && seg.soundCue && seg.soundCue !== 'none'
        ? generateSceneSfxPcm16(seg.soundCue, spanLen, targetSampleRate, 100 + idx * 31)
        : null;

    for (let i = 0; i < spanLen; i += 1) {
      const voiceSample = i < seg.voice.length ? seg.voice[i] : 0;
      let bgSample = sfxBuffer ? sfxBuffer[i] : 0;
      if (bgSample !== 0) {
        // Duck ambience while voice is active (-5dB extra duck), swell gently during pauses
        bgSample = i < seg.voice.length ? Math.round(bgSample * 0.62) : Math.round(bgSample * 1.15);
      }
      const sum = voiceSample + bgSample;
      mixed[cursor + i] = Math.max(-32768, Math.min(32767, sum));
    }

    segmentTimings.push({
      index: idx,
      startSec: Number((cursor / targetSampleRate).toFixed(3)),
      voiceEndSec: Number(((cursor + seg.voice.length) / targetSampleRate).toFixed(3)),
      endSec: Number(((cursor + spanLen) / targetSampleRate).toFixed(3)),
    });

    cursor += spanLen;
  }

  return {
    samples: mixed,
    sampleRate: targetSampleRate,
    durationSec: Number((mixed.length / targetSampleRate).toFixed(2)),
    segmentTimings,
  };
}

