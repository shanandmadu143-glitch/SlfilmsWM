import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildVttWithOffset,
  convertSrtToVtt,
  findActiveCueText,
  parseVttCues,
  validateDirectVideoUrl,
} from './subtitleHelpers.ts';

describe('subtitleHelpers', () => {
  it('converts Sinhala SRT with BOM into valid WebVTT cues', () => {
    const srt = `\uFEFF1\r\n00:00:01,200 --> 00:00:04,500\r\nආයුබෝවන් යාළුවේ!\r\nකොහොමද ඔයාට?\r\n\r\n2\r\n00:00:05,000 --> 00:00:08,100\r\nමේක සිංහල උපසිරැසි පරීක්ෂාවක්.\r\n`;
    const vtt = convertSrtToVtt(srt);
    assert.ok(vtt.startsWith('WEBVTT'));
    assert.ok(vtt.includes('00:00:01.200 --> 00:00:04.500'));
    assert.ok(vtt.includes('ආයුබෝවන් යාළුවේ!'));

    const cues = parseVttCues(vtt);
    assert.equal(cues.length, 2);
    assert.equal(cues[0].startSec, 1.2);
    assert.equal(cues[0].endSec, 4.5);
    assert.equal(cues[0].text, 'ආයුබෝවන් යාළුවේ!\nකොහොමද ඔයාට?');
  });

  it('finds active cue text and applies subtitle sync offset', () => {
    const vtt = convertSrtToVtt(`1\n00:00:10,000 --> 00:00:14,000\nසිංහල පේළිය 1\n`);
    const cues = parseVttCues(vtt);
    assert.equal(findActiveCueText(cues, 11.5, 0), 'සිංහල පේළිය 1');
    assert.equal(findActiveCueText(cues, 9.0, 0), '');
    // Shift subtitles +2s later -> appears at 12s..16s
    assert.equal(findActiveCueText(cues, 12.5, 2), 'සිංහල පේළිය 1');
    assert.equal(findActiveCueText(cues, 10.5, 2), '');

    const shiftedVtt = buildVttWithOffset(cues, 2);
    assert.ok(shiftedVtt.includes('00:00:12.000 --> 00:00:16.000'));
  });

  it('validates direct video links and rejects empty or webpage URLs', () => {
    assert.equal(validateDirectVideoUrl('').ok, false);
    assert.equal(validateDirectVideoUrl('not-a-url').ok, false);
    assert.equal(validateDirectVideoUrl('javascript:alert(1)').ok, false);
    assert.equal(validateDirectVideoUrl('https://www.youtube.com/watch?v=abc').ok, false);

    const mp4 = validateDirectVideoUrl('https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4');
    assert.equal(mp4.ok, true);
    assert.equal(mp4.warningSi, undefined);

    const noExt = validateDirectVideoUrl('https://example.com/stream/movie');
    assert.equal(noExt.ok, true);
    assert.ok(noExt.warningSi);
  });
});
