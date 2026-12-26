import test from 'node:test';
import assert from 'node:assert/strict';
import {
  VadSilenceDetector,
  cleanTranscribedSpeech,
  computeAudioRms,
  containsWakeWord,
  parseTtsQuotaCooldownMs,
  prepareSpeechPcm16,
  selectTtsModelOrder,
  stripWakeWordPrefix,
  type TtsModelId,
} from './voiceActivity';
import {
  applySoftFadeAndPresencePcm16,
  concatenatePcm16Segments,
  encodePcm16ToMp3Bytes,
  extractPcm16FromWavBytes,
  generateSceneSfxPcm16,
  mixStorySegmentsWithAmbience,
} from './audioMp3';
import {
  clampStoryDurationMinutes,
  computeEmotionalSpeechParams,
  computeStoryDurationPlan,
  extractStoryDurationMinutes,
  getStorySfxLabel,
  normalizeStoryEmotion,
  normalizeStorySfxCue,
  resolveStorySfxPreference,
  VALID_STORY_SFX_CUES,
} from './storyScript';
import {
  classifyWorkspaceIntent,
  extractSongDownloadQuery,
  extractWebsiteInspectionTarget,
  needsWebSearchGrounding,
} from './codeParser';
import { assertPublicRemoteUrl } from '../../server/videoExtractor';
import { inspectWebsiteServer, normalizeWebsiteCandidate } from '../../server/siteInspector';
import { sanitizeSongSearchQuery } from '../../server/songExtractor';
import {
  buildSynchronizedSpokenText,
  chunkSpeechText,
  clampPlaybackRate,
  computeSpeakingOrbLevel,
  extractCompleteSpokenSentences,
  resolveLiveVoiceTranscriptionLang,
  sanitizeTextForSpeech,
  sharedVoicePlayer,
  trimLiveVoiceTurns,
} from './voicePlayer';

test('sanitizeTextForSpeech removes markdown, code fences, comments, and URLs while preserving Sinhala', () => {
  const raw = `**හරි යාළුවේ!** මෙන්න විස්තරේ:
\`\`\`html
<div>hello</div>
\`\`\`
- පළමු කරුණ
Visit https://example.com/test for details.`;

  const clean = sanitizeTextForSpeech(raw);
  assert.equal(clean.includes('**'), false);
  assert.equal(clean.includes('<div>'), false);
  assert.equal(clean.includes('https://'), false);
  assert.match(clean, /හරි යාළුවේ!/);
  assert.match(clean, /පළමු කරුණ/);
});

test('chunkSpeechText splits long Sinhala/English explanations cleanly along sentence boundaries', () => {
  const text =
    'ආයුබෝවන් යාළුවේ, මම ඔයාට අද උදව් කරන්නම්. මේ වෙබ් අඩවිය ගොඩක් ලස්සනට හදන්න පුළුවන්. ඔයාට අවශ්‍ය වෙනස්කම් තියෙනවා නම් මට කියන්න.';
  const chunks = chunkSpeechText(text, 70);
  assert.ok(chunks.length >= 2);
  for (const c of chunks) {
    assert.ok(c.length <= 70);
  }
});

test('computeAudioRms computes accurate RMS for signed float and unsigned byte samples', () => {
  assert.equal(computeAudioRms([]), 0);
  const flatByte = new Uint8Array([128, 128, 128, 128]);
  assert.equal(computeAudioRms(flatByte, true), 0);

  const floatWave = [0.5, -0.5, 0.5, -0.5];
  assert.ok(Math.abs(computeAudioRms(floatWave, false) - 0.5) < 0.0001);
});

test('VadSilenceDetector enforces 3-second post-question silence wait and rejects single-frame ambient taps', () => {
  const vad = new VadSilenceDetector({
    speechThreshold: 0.022,
    minSpeechMs: 280,
    silenceDurationMs: 3000,
    maxUtteranceMs: 25_000,
    onsetConfirmFrames: 2,
  });

  // Ambient quiet
  assert.equal(vad.processFrame(0.005, 100).type, 'none');
  // Single transient knock/tap below 2.1x threshold does NOT lock in speech_start
  assert.equal(vad.processFrame(0.03, 150).type, 'none');
  assert.equal(vad.processFrame(0.005, 200).type, 'none');

  // User begins sustained foreground speech (2 consecutive frames)
  assert.equal(vad.processFrame(0.03, 300).type, 'none');
  const startEv = vad.processFrame(0.035, 350);
  assert.equal(startEv.type, 'speech_start');

  // Continues asking question until 1200ms
  assert.equal(vad.processFrame(0.055, 800).type, 'none');
  assert.equal(vad.processFrame(0.05, 1200).type, 'none');

  // At 2.5s of silence (3700ms) -> still waiting, does NOT trigger prematurely
  assert.equal(vad.processFrame(0.004, 3700).type, 'none');

  // At 3.0s+ of silence (4220ms) -> triggers speech_end cleanly!
  const endEv = vad.processFrame(0.004, 4220);
  assert.equal(endEv.type, 'speech_end');
});

test('VadSilenceDetector rejects ultra-short accidental noise spikes (< minSpeechMs)', () => {
  const vad = new VadSilenceDetector({
    speechThreshold: 0.025,
    minSpeechMs: 350,
    silenceDurationMs: 900,
  });

  assert.equal(vad.processFrame(0.09, 100).type, 'speech_start');
  assert.equal(vad.processFrame(0.002, 1100).type, 'none');
});

test('containsWakeWord and stripWakeWordPrefix match Wasana and Chopsy in Sinhala and Singlish', () => {
  assert.equal(containsWakeWord('වාසනා'), 'wasana');
  assert.equal(containsWakeWord('හලෝ වාසනා කොහොමද'), 'wasana');
  assert.equal(containsWakeWord('Wasana open youtube'), 'wasana');
  assert.equal(containsWakeWord('චොප්සි'), 'chopsy');
  assert.equal(containsWakeWord('ඒයි චොප්සි මෙහෙ බලන්න'), 'chopsy');
  assert.equal(containsWakeWord('Chopsy what time is it?'), 'chopsy');
  assert.equal(containsWakeWord('අද කාලගුණය කොහොමද'), null);

  assert.equal(stripWakeWordPrefix('වාසනා, අද කාලගුණය කොහොමද?'), 'අද කාලගුණය කොහොමද?');
  assert.equal(stripWakeWordPrefix('චොප්සි මට කතන්දරයක් කියන්න'), 'මට කතන්දරයක් කියන්න');
});

test('audioMp3 stitches WAV PCM16 voice segments with pauses and encodes valid MPEG MP3 bytes', () => {
  const makeTestWav = (freqHz: number, durationSec: number, sampleRate = 24000) => {
    const count = Math.floor(sampleRate * durationSec);
    const buf = new ArrayBuffer(44 + count * 2);
    const v = new DataView(buf);
    const str = (p: number, s: string) => {
      for (let i = 0; i < s.length; i += 1) v.setUint8(p + i, s.charCodeAt(i));
    };
    str(0, 'RIFF');
    v.setUint32(4, 36 + count * 2, true);
    str(8, 'WAVE');
    str(12, 'fmt ');
    v.setUint32(16, 16, true);
    v.setUint16(20, 1, true);
    v.setUint16(22, 1, true);
    v.setUint32(24, sampleRate, true);
    v.setUint32(28, sampleRate * 2, true);
    v.setUint16(32, 2, true);
    v.setUint16(34, 16, true);
    str(36, 'data');
    v.setUint32(40, count * 2, true);
    for (let i = 0; i < count; i += 1) {
      v.setInt16(44 + i * 2, Math.round(12000 * Math.sin((2 * Math.PI * freqHz * i) / sampleRate)), true);
    }
    return new Uint8Array(buf);
  };

  const s1 = extractPcm16FromWavBytes(makeTestWav(440, 0.2));
  const s2 = extractPcm16FromWavBytes(makeTestWav(554, 0.2));
  assert.equal(s1.samples.length, 4800);
  assert.equal(s1.sampleRate, 24000);

  const merged = concatenatePcm16Segments([s1, s2], 24000, 200);
  assert.ok(merged.samples.length >= 4800 + 4800 + 4800);
  assert.ok(merged.durationSec >= 0.58);

  const mp3Bytes = encodePcm16ToMp3Bytes(merged.samples, 24000, 128);
  assert.ok(mp3Bytes.length > 500);
  // MPEG frame sync starts with 0xFF 0xE0..0xFF
  assert.equal(mp3Bytes[0], 0xff);
  assert.ok((mp3Bytes[1] & 0xe0) === 0xe0);
});

test('extractCompleteSpokenSentences emits complete Sinhala sentences incrementally during SSE and flushes remainder', () => {
  const step1 = 'ආයුබෝවන් යාළුවේ, මම වාසනා';
  const res1 = extractCompleteSpokenSentences(step1, 0, false);
  assert.deepEqual(res1.sentences, []);
  assert.equal(res1.nextRawOffset, 0);

  const step2 = 'ආයුබෝවන් යාළුවේ, මම වාසනා. ඔයාට අද කොහොමද? මට කියන්න';
  const res2 = extractCompleteSpokenSentences(step2, res1.nextRawOffset, false);
  assert.deepEqual(res2.sentences, ['ආයුබෝවන් යාළුවේ, මම වාසනා.', 'ඔයාට අද කොහොමද?']);

  const finalFull = `${step2} පුළුවන් ඕනෑම දෙයක්`;
  const res3 = extractCompleteSpokenSentences(finalFull, res2.nextRawOffset, true);
  assert.deepEqual(res3.sentences, ['මට කියන්න පුළුවන් ඕනෑම දෙයක්']);
  assert.equal(res3.nextRawOffset, finalFull.length);
});

test('extractStoryDurationMinutes enforces 3 to 30 min bounds across Sinhala, Singlish, and English prompts', () => {
  assert.equal(extractStoryDurationMinutes('පැය බාගයක කතාවක් හදන්න'), 30);
  assert.equal(extractStoryDurationMinutes('Make a half hour thriller story'), 30);
  assert.equal(extractStoryDurationMinutes('විනාඩි 10ක ආදර කතාවක්'), 10);
  assert.equal(extractStoryDurationMinutes('winadi 15 keti kathawak'), 15);
  assert.equal(extractStoryDurationMinutes('විනාඩි 1ක පොඩි කතාවක්'), 3);
  assert.equal(extractStoryDurationMinutes('45 min epic story'), 30);
  assert.equal(extractStoryDurationMinutes('ලස්සන කතාවක් කියන්න'), null);
  assert.equal(clampStoryDurationMinutes(0, 3), 3);
  assert.equal(clampStoryDurationMinutes(99, 3), 30);
});

test('computeStoryDurationPlan scales multi-act runtime smoothly from 3 min to 30 min', () => {
  const shortPlan = computeStoryDurationPlan(3);
  assert.equal(shortPlan.targetMinutes, 3);
  assert.equal(shortPlan.actCount, 1);

  const midPlan = computeStoryDurationPlan(12);
  assert.equal(midPlan.targetMinutes, 12);
  assert.equal(midPlan.actCount, 4);
  assert.ok(midPlan.totalLinesTarget > shortPlan.totalLinesTarget);

  const halfHourPlan = computeStoryDurationPlan(30);
  assert.equal(halfHourPlan.targetMinutes, 30);
  assert.equal(halfHourPlan.actCount, 6);
  assert.ok(halfHourPlan.estimatedWordsTarget >= 3500);
});

test('resolveStorySfxPreference and normalizeStorySfxCue handle optional SFX cleanly', () => {
  assert.equal(resolveStorySfxPreference('වැසි රාත්‍රියක කතාවක් හදන්න'), true);
  assert.equal(resolveStorySfxPreference('පසුබිම් ශබ්ද නැතිව කතාවක් හදන්න'), false);
  assert.equal(resolveStorySfxPreference('Write a calm story with no sound effects'), false);
  assert.equal(resolveStorySfxPreference('no sound effects', true), true);

  assert.equal(normalizeStorySfxCue('rain_gentle'), 'rain_gentle');
  assert.equal(normalizeStorySfxCue('midnight cricket'), 'forest_night');
  assert.equal(normalizeStorySfxCue('unknown_cue'), 'none');
  assert.equal(getStorySfxLabel('rain_gentle', 'si'), 'මෘදු වැසි හඬ');
});

test('generateSceneSfxPcm16 and mixStorySegmentsWithAmbience support SFX On vs Off without clipping', () => {
  for (const cue of VALID_STORY_SFX_CUES) {
    const buf = generateSceneSfxPcm16(cue, 4800, 24000, 17);
    assert.equal(buf.length, 4800);
    if (cue === 'none') {
      assert.equal(buf.some((s) => s !== 0), false);
    } else {
      assert.equal(buf.some((s) => s !== 0), true);
    }
  }

  const voiceSeg = new Int16Array(4800);
  for (let i = 0; i < voiceSeg.length; i += 1) {
    voiceSeg[i] = Math.round(14000 * Math.sin((2 * Math.PI * 320 * i) / 24000));
  }
  const softened = applySoftFadeAndPresencePcm16(voiceSeg, 24000);
  assert.equal(softened[0], 0);
  assert.equal(softened[softened.length - 1], 0);

  const mixedWithSfx = mixStorySegmentsWithAmbience(
    [
      { samples: voiceSeg, sampleRate: 24000, pauseAfterMs: 300, soundCue: 'rain_gentle' },
      { samples: voiceSeg, sampleRate: 24000, pauseAfterMs: 250, soundCue: 'forest_night' },
    ],
    { targetSampleRate: 24000, soundEffectsEnabled: true }
  );

  const mixedNoSfx = mixStorySegmentsWithAmbience(
    [
      { samples: voiceSeg, sampleRate: 24000, pauseAfterMs: 300, soundCue: 'rain_gentle' },
      { samples: voiceSeg, sampleRate: 24000, pauseAfterMs: 250, soundCue: 'forest_night' },
    ],
    { targetSampleRate: 24000, soundEffectsEnabled: false }
  );

  assert.equal(mixedWithSfx.samples.length, mixedNoSfx.samples.length);
  // During the inter-line pause (sample 5000..10000), SFX Off stays silent while SFX On has ambience
  let pauseEnergyNoSfx = 0;
  let pauseEnergyWithSfx = 0;
  for (let i = 5200; i < 9800; i += 1) {
    pauseEnergyNoSfx += Math.abs(mixedNoSfx.samples[i]);
    pauseEnergyWithSfx += Math.abs(mixedWithSfx.samples[i]);
  }
  assert.equal(pauseEnergyNoSfx, 0);
  assert.ok(pauseEnergyWithSfx > 1000);

  const mp3 = encodePcm16ToMp3Bytes(mixedWithSfx.samples, 24000, 128);
  assert.equal(mp3[0], 0xff);
  assert.ok((mp3[1] & 0xe0) === 0xe0);
});

test('VadSilenceDetector configured for Live Voice 1s silence triggers speech_end promptly after 1.0s', () => {
  const vad = new VadSilenceDetector({
    speechThreshold: 0.022,
    minSpeechMs: 280,
    silenceDurationMs: 1000,
    maxUtteranceMs: 25_000,
    onsetConfirmFrames: 2,
  });

  // 2 consecutive speech frames confirm speech_start
  assert.equal(vad.processFrame(0.032, 100).type, 'none');
  assert.equal(vad.processFrame(0.036, 150).type, 'speech_start');
  assert.equal(vad.processFrame(0.045, 700).type, 'none');

  // 850ms of silence -> still listening
  assert.equal(vad.processFrame(0.004, 1550).type, 'none');
  // 1020ms of silence -> triggers speech_end cleanly!
  assert.equal(vad.processFrame(0.004, 1720).type, 'speech_end');
});

test('extractSongDownloadQuery & classifyWorkspaceIntent route MP3 song requests accurately without hijacking builds or stories', () => {
  const q1 = extractSongDownloadQuery('Mal Mitak Thiyanna mp3 download');
  assert.ok(q1 && q1.toLowerCase().includes('mal mitak thiyanna'));
  assert.equal(classifyWorkspaceIntent('Mal Mitak Thiyanna mp3 download', false, false), 'song_fetch');

  const q2 = extractSongDownloadQuery('සඳ රේණු සිංදුව mp3 එකක් ලෙස දෙන්න');
  assert.ok(q2 && q2.includes('සඳ රේණු'));
  assert.equal(classifyWorkspaceIntent('සඳ රේණු සිංදුව mp3 එකක් ලෙස දෙන්න', false, false), 'song_fetch');

  // Must NOT hijack YouTube video links, story creations, or music-player web app builds
  assert.equal(extractSongDownloadQuery('https://www.youtube.com/watch?v=dQw4w9WgXcQ'), null);
  assert.equal(classifyWorkspaceIntent('https://www.youtube.com/watch?v=dQw4w9WgXcQ', false, false), 'video_fetch');
  assert.equal(extractSongDownloadQuery('ලස්සන කතන්දරයක් mp3 හදන්න'), null);
  assert.equal(classifyWorkspaceIntent('ලස්සන කතන්දරයක් mp3 හදන්න', false, false), 'story_drama');
  assert.equal(extractSongDownloadQuery('Build a music player web app for mp3 songs'), null);
  assert.equal(classifyWorkspaceIntent('Build a music player web app for mp3 songs', false, false), 'build_only');

  // Song query sanitizer strips leading hyphens and control characters safely
  assert.equal(sanitizeSongSearchQuery('--evil-flag Mal Mitak'), 'evil-flag Mal Mitak');
});

test('extractWebsiteInspectionTarget, needsWebSearchGrounding, and assertPublicRemoteUrl validate websites safely', async () => {
  assert.equal(
    extractWebsiteInspectionTarget('github.com website එක ගැන විස්තර සහ coding කියන්න'),
    'https://github.com'
  );
  assert.equal(
    extractWebsiteInspectionTarget('Analyze https://vercel.com/pricing architecture and tech stack'),
    'https://vercel.com/pricing'
  );
  assert.equal(needsWebSearchGrounding('github.com website එක ගැන විස්තර කියන්න'), true);

  // Must NOT treat new website builds, file names, or emails as website inspections
  assert.equal(extractWebsiteInspectionTarget('Build a new website for my shop.com'), null);
  assert.equal(extractWebsiteInspectionTarget('Explain report.xlsx details'), null);
  assert.equal(extractWebsiteInspectionTarget('Send details to hello@example.com'), null);

  // Site URL normalizer + SSRF guard block private/loopback/metadata endpoints
  assert.equal(normalizeWebsiteCandidate('daraz.lk'), 'https://daraz.lk/');
  assert.equal(normalizeWebsiteCandidate('sales.xlsx'), null);
  await assert.rejects(() => assertPublicRemoteUrl('http://127.0.0.1:3000/secret'));
  await assert.rejects(() => assertPublicRemoteUrl('http://localhost/admin'));
  await assert.rejects(() => assertPublicRemoteUrl('http://169.254.169.254/latest/meta-data'));
  await assert.rejects(() => assertPublicRemoteUrl('http://10.0.0.5/internal'));
  const blockedLocalReport = await inspectWebsiteServer('http://127.0.0.1:3000/secret');
  assert.ok(blockedLocalReport);
  assert.equal(blockedLocalReport.accessible, false);
  assert.ok(blockedLocalReport.blockedReason);
  const publicUrl = await assertPublicRemoteUrl('https://93.184.216.34');
  assert.equal(publicUrl.hostname, '93.184.216.34');
});

test('normalizeStoryEmotion & computeEmotionalSpeechParams differentiate Sinhala human emotions and character ages', () => {
  assert.equal(normalizeStoryEmotion('හුරතලය / සුරතල්'), 'cute');
  assert.equal(normalizeStoryEmotion('තරහවෙන්'), 'angry');
  assert.equal(normalizeStoryEmotion('දුකෙන් කඳුළු සලමින්'), 'sad');
  assert.equal(normalizeStoryEmotion('සතුටින් හිනා වෙමින්'), 'happy');
  assert.equal(normalizeStoryEmotion('ලැජ්ජාවෙන්'), 'shy');
  assert.equal(normalizeStoryEmotion('බියෙන් වෙව්ලමින්'), 'scared');
  assert.equal(normalizeStoryEmotion('ආදරයෙන් මෘදුව'), 'tender');

  const childCute = computeEmotionalSpeechParams('Zephyr', 'හුරතලය', 'child');
  const elderSad = computeEmotionalSpeechParams('Charon', 'දුක', 'elder');
  const youthAngry = computeEmotionalSpeechParams('Fenrir', 'තරහව', 'youth');
  const teenShy = computeEmotionalSpeechParams('Kore', 'ලැජ්ජාව', 'youth');

  assert.equal(childCute.emotionCategory, 'cute');
  assert.equal(elderSad.emotionCategory, 'sad');
  assert.equal(youthAngry.emotionCategory, 'angry');
  assert.equal(teenShy.emotionCategory, 'shy');

  // Child cute must sound higher & brighter than elder sad
  assert.ok(childCute.pitch > teenShy.pitch);
  assert.ok(teenShy.pitch > elderSad.pitch);
  // Sad slows pacing down; angry pushes tempo up
  assert.ok(elderSad.rate < teenShy.rate);
  assert.ok(youthAngry.rate > elderSad.rate);
});

test('revealTextAtWordProgress & computeSyncedLineProgress type Sinhala words cleanly without tearing graphemes', async () => {
  const { revealTextAtWordProgress, computeSyncedLineProgress } = await import('./storyScript');

  const sinhalaSentence = 'අඳුරු රාත්‍රියේ වැස්ස වැටෙද්දී කෙල්ල හිමින් දොර ඇරියා.';
  assert.equal(revealTextAtWordProgress(sinhalaSentence, 0), '');
  const mid = revealTextAtWordProgress(sinhalaSentence, 0.45);
  assert.ok(mid.length > 0 && mid.length < sinhalaSentence.length);
  assert.ok(sinhalaSentence.startsWith(mid));
  assert.equal(revealTextAtWordProgress(sinhalaSentence, 1), sinhalaSentence);

  const lines = ['පළමු පේළිය', 'දෙවන පේළිය අවසන් කොටස'];
  const timings = [
    { lineIndex: 0, startSec: 0, endSec: 2.0 },
    { lineIndex: 1, startSec: 2.0, endSec: 5.0 },
  ];
  const at1s = computeSyncedLineProgress(lines, 1.0, 5.0, timings);
  assert.equal(at1s.activeLineIdx, 0);
  assert.equal(at1s.isDone, false);
  assert.ok(Math.abs(at1s.lineProgress - 0.5) < 0.05);

  const at35s = computeSyncedLineProgress(lines, 3.5, 5.0, timings);
  assert.equal(at35s.activeLineIdx, 1);
  assert.equal(at35s.isDone, false);
  assert.ok(Math.abs(at35s.lineProgress - 0.5) < 0.05);

  const done = computeSyncedLineProgress(lines, 6.0, 5.0, timings);
  assert.equal(done.isDone, true);
  assert.equal(done.activeLineIdx, 1);
  assert.equal(done.lineProgress, 1);

  const fallbackMid = computeSyncedLineProgress(lines, 2.5, 5.0);
  assert.equal(fallbackMid.isDone, false);
  assert.ok(fallbackMid.activeLineIdx >= 0 && fallbackMid.activeLineIdx <= 1);
});

test('mixStorySegmentsWithAmbience exposes per-segment timing spans for voice-synced story typing', async () => {
  const { mixStorySegmentsWithAmbience } = await import('./audioMp3');
  const s1 = new Int16Array(24000).fill(1500); // 1.0s
  const s2 = new Int16Array(36000).fill(1500); // 1.5s
  const mixed = mixStorySegmentsWithAmbience(
    [
      { samples: s1, sampleRate: 24000, pauseAfterMs: 300, soundCue: 'rain_gentle' },
      { samples: s2, sampleRate: 24000, pauseAfterMs: 400, soundCue: 'heart_tension' },
    ],
    { soundEffectsEnabled: true }
  );
  assert.equal(mixed.segmentTimings.length, 2);
  assert.equal(mixed.segmentTimings[0].index, 0);
  assert.equal(mixed.segmentTimings[0].startSec, 0);
  assert.ok(mixed.segmentTimings[0].voiceEndSec > 0.9);
  assert.ok(mixed.segmentTimings[0].endSec > mixed.segmentTimings[0].voiceEndSec);
  assert.ok(mixed.segmentTimings[1].startSec >= mixed.segmentTimings[0].endSec - 0.01);
  assert.ok(mixed.segmentTimings[1].voiceEndSec > mixed.segmentTimings[1].startSec + 1.3);
});

test('buildSynchronizedSpokenText appends live word reveal cleanly onto completed spoken sentences', () => {
  const step0 = buildSynchronizedSpokenText([], 'ආයුබෝවන් යාළුවේ ඔයාට කොහොමද?', 0);
  assert.equal(step0, '');

  const stepMid = buildSynchronizedSpokenText(
    ['මම වාසනා.'],
    'අද මම ඔයාට ලස්සන දෙයක් කියන්නම්.',
    0.45
  );
  assert.ok(stepMid.startsWith('මම වාසනා. '));
  assert.ok(stepMid.length > 'මම වාසනා. '.length);
  assert.ok(stepMid.length < 'මම වාසනා. අද මම ඔයාට ලස්සන දෙයක් කියන්නම්.'.length);

  const stepFull = buildSynchronizedSpokenText(
    ['මම වාසනා.'],
    'අද මම ඔයාට ලස්සන දෙයක් කියන්නම්.',
    1
  );
  assert.equal(stepFull, 'මම වාසනා. අද මම ඔයාට ලස්සන දෙයක් කියන්නම්.');
});

test('VadSilenceDetector captures Turn 2 smoothly after speaker echo calibration and reset', () => {
  const vad = new VadSilenceDetector({
    speechThreshold: 0.022,
    minSpeechMs: 260,
    silenceDurationMs: 1000,
    onsetConfirmFrames: 2,
  });

  // Simulate moderate room noise during idle (must stay bounded <= 0.045 threshold)
  let now = 1000;
  for (let i = 0; i < 60; i += 1) {
    now += 40;
    vad.processFrame(0.021, now);
  }
  assert.ok(vad.getActiveThreshold() <= 0.045);

  // Turn 1 speech
  now += 40;
  vad.processFrame(0.06, now);
  now += 40;
  const t1Start = vad.processFrame(0.06, now);
  assert.equal(t1Start.type, 'speech_start');
  for (let i = 0; i < 8; i += 1) {
    now += 50;
    vad.processFrame(0.055, now);
  }
  now += 1050;
  const t1End = vad.processFrame(0.005, now);
  assert.equal(t1End.type, 'speech_end');

  // Reset on returning to listening after AI finishes speaking -> Turn 2 works identically
  vad.reset();
  now += 300;
  vad.processFrame(0.055, now);
  now += 40;
  const t2Start = vad.processFrame(0.055, now);
  assert.equal(t2Start.type, 'speech_start');
  for (let i = 0; i < 8; i += 1) {
    now += 50;
    vad.processFrame(0.052, now);
  }
  now += 1050;
  const t2End = vad.processFrame(0.004, now);
  assert.equal(t2End.type, 'speech_end');
});

test('cleanTranscribedSpeech removes non-speech noise tags while preserving Sinhala and English speech', () => {
  assert.equal(cleanTranscribedSpeech('[silence]'), '');
  assert.equal(cleanTranscribedSpeech('(background noise)'), '');
  assert.equal(cleanTranscribedSpeech('"[music]"'), '');
  assert.equal(cleanTranscribedSpeech('Thank you for watching.'), '');
  assert.equal(cleanTranscribedSpeech('... --- !'), '');
  assert.equal(cleanTranscribedSpeech('"හලෝ වාසනා කොහොමද?"'), 'හලෝ වාසනා කොහොමද?');
  assert.equal(cleanTranscribedSpeech('[noise] අද කාලගුණය කොහොමද'), 'අද කාලගුණය කොහොමද');
});

test('prepareSpeechPcm16 removes DC offset, downsamples 48kHz->16kHz, trims silence, and boosts soft mic safely', () => {
  // Pure silence / flat DC bias must be rejected cleanly
  const dcOnly = new Float32Array(16000).fill(0.04);
  const dcRes = prepareSpeechPcm16([dcOnly], 48000, 16000);
  assert.equal(dcRes.pcm16.length, 0);
  assert.equal(dcRes.durationMs, 0);

  // Build 48kHz clip: 0.6s quiet lead + 0.5s soft 440Hz sine (0.12 peak + 0.02 DC) + 0.6s quiet tail
  const srcRate = 48000;
  const lead = new Float32Array(Math.floor(srcRate * 0.6)).fill(0.02);
  const tone = new Float32Array(Math.floor(srcRate * 0.5));
  for (let i = 0; i < tone.length; i += 1) {
    tone[i] = 0.02 + 0.12 * Math.sin((2 * Math.PI * 440 * i) / srcRate);
  }
  const tail = new Float32Array(Math.floor(srcRate * 0.6)).fill(0.02);
  const out = prepareSpeechPcm16([lead, tone, tail], srcRate, 16000);

  assert.equal(out.sampleRate, 16000);
  // Leading & trailing dead air trimmed (1.7s input -> ~0.86s with 180ms cushions on both sides)
  assert.ok(out.durationMs >= 750 && out.durationMs <= 1000);

  // Soft 0.12 peak lifted cleanly by capped gain (3.5x -> ~13.7k vs unboosted ~3.9k) without clipping
  let maxSample = 0;
  for (let i = 0; i < out.pcm16.length; i += 1) {
    const abs = Math.abs(out.pcm16[i]);
    if (abs > maxSample) maxSample = abs;
  }
  assert.ok(maxSample > 12000 && maxSample <= 32767);
});

test('sanitizeTextForSpeech strips emojis while keeping Sinhala characters intact', () => {
  const raw = 'ආයුබෝවන් යාළුවේ! 😊✨ අද මම ඔයාට උදව් කරන්නම් 🎉';
  const cleaned = sanitizeTextForSpeech(raw);
  assert.equal(cleaned.includes('😊'), false);
  assert.equal(cleaned.includes('✨'), false);
  assert.equal(cleaned.includes('🎉'), false);
  assert.match(cleaned, /ආයුබෝවන් යාළුවේ!/);
  assert.match(cleaned, /අද මම ඔයාට උදව් කරන්නම්/);
});

test('parseTtsQuotaCooldownMs and selectTtsModelOrder bypass daily-exhausted TTS model instantly', () => {
  const errMsg =
    '429 Rate limit exceeded for model gemini-3.8-flash-lite-tts (limit: 10 requests per day on Free Tier). Please retry in 20h20m52s.';
  const cooldownMs = parseTtsQuotaCooldownMs(errMsg);
  assert.equal(cooldownMs, 30 * 60_000);

  const shortRetryMs = parseTtsQuotaCooldownMs('429 Please retry in 45s.');
  assert.equal(shortRetryMs, 45_000);

  const now = 1_000_000;
  const cooldownMap = new Map<TtsModelId, number>([
    ['gemini-3.8-flash-lite-tts', now + cooldownMs],
  ]);
  const order = selectTtsModelOrder(cooldownMap, now, 'gemini-3.8-flash-lite-tts');
  assert.deepEqual(order, ['gemini-3.8-flash-tts']);

  const livePreferred = selectTtsModelOrder(new Map(), now, 'gemini-3.8-flash-tts');
  assert.deepEqual(livePreferred, ['gemini-3.8-flash-tts', 'gemini-3.8-flash-lite-tts']);
});

test('clampPlaybackRate, computeSpeakingOrbLevel, trimLiveVoiceTurns, and resolveLiveVoiceTranscriptionLang behave deterministically', () => {
  assert.equal(clampPlaybackRate(undefined), 1);
  assert.equal(clampPlaybackRate(Number.NaN), 1);
  assert.equal(clampPlaybackRate(0.5), 0.85);
  assert.equal(clampPlaybackRate(2.2), 1.4);
  assert.equal(clampPlaybackRate(1.15), 1.15);

  for (const p of [0, 0.02, 0.5, 0.98, 1]) {
    const level = computeSpeakingOrbLevel(p, 1250);
    assert.ok(level >= 0.16 && level <= 0.95);
  }

  const turns = Array.from({ length: 12 }, (_, i) => ({ id: i }));
  const trimmed = trimLiveVoiceTurns(turns, 8);
  assert.equal(trimmed.length, 8);
  assert.equal(trimmed[0].id, 4);
  assert.equal(trimmed[7].id, 11);

  assert.equal(resolveLiveVoiceTranscriptionLang('auto', 'en'), 'si');
  assert.equal(resolveLiveVoiceTranscriptionLang('si', 'en'), 'si');
  assert.equal(resolveLiveVoiceTranscriptionLang('en', 'si'), 'en');
});

test('sharedVoicePlayer.subscribeAudioLevel emits initial 0, tracks engine snapshot, and cleans up on unsubscribe', () => {
  const levels: number[] = [];
  const unsub = sharedVoicePlayer.subscribeAudioLevel((lvl) => levels.push(lvl));
  assert.deepEqual(levels, [0]);
  assert.equal(sharedVoicePlayer.getSnapshot().engine, null);
  unsub();
  sharedVoicePlayer.stop();
  assert.equal(levels.length, 1);
});

test('extractCompleteSpokenSentences emits short complete Sinhala phrases immediately without waiting for remainder flush', () => {
  const res = extractCompleteSpokenSentences('හරි අනේ. ඔන්න සම්පූර්ණ විස්තරය.', 0, false);
  assert.deepEqual(res.sentences, ['හරි අනේ.', 'ඔන්න සම්පූර්ණ විස්තරය.']);
  assert.equal(res.nextRawOffset, 'හරි අනේ. ඔන්න සම්පූර්ණ විස්තරය.'.length);
});

test('sharedVoicePlayer.stop() cancels in-flight speak() and createStreamSession() without unhandled AbortError', async () => {
  const origFetch = globalThis.fetch;
  const unhandled: unknown[] = [];
  const onUnhandled = (reason: unknown) => unhandled.push(reason);
  process.on('unhandledRejection', onUnhandled);

  globalThis.fetch = ((_url: unknown, init?: RequestInit) =>
    new Promise((_resolve, reject) => {
      const sig = init?.signal;
      if (sig?.aborted) {
        reject(new DOMException('signal is aborted without reason', 'AbortError'));
        return;
      }
      sig?.addEventListener(
        'abort',
        () => reject(new DOMException('signal is aborted without reason', 'AbortError')),
        { once: true }
      );
    })) as typeof fetch;

  try {
    const speakPromise = sharedVoicePlayer.speak({
      text: 'First sentence. Second sentence is prefetched right away.',
      language: 'en',
      messageId: 'abort-test-1',
    });
    await new Promise((r) => setTimeout(r, 15));
    sharedVoicePlayer.stop();
    await speakPromise;

    const session = sharedVoicePlayer.createStreamSession({
      language: 'en',
      messageId: 'abort-test-2',
    });
    session.pushText('Hello there.');
    await new Promise((r) => setTimeout(r, 15));
    sharedVoicePlayer.stop();
    await session.finish('Hello there.');

    await new Promise((r) => setTimeout(r, 25));
    assert.equal(unhandled.length, 0);
    assert.equal(sharedVoicePlayer.getSnapshot().status, 'idle');
  } finally {
    process.off('unhandledRejection', onUnhandled);
    globalThis.fetch = origFetch;
  }
});





