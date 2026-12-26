import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildVoiceNoteFileName,
  computeNextRepeatDueMs,
  formatReminderDueLabel,
  getReminderTimingStatus,
  scoreNoteSearchMatch,
  shouldUseAiForVoiceExcelCommand,
} from './assistantTools.ts';

test('getReminderTimingStatus classifies done, unscheduled, overdue, due_now, and upcoming', () => {
  const now = 1_700_000_000_000;
  assert.equal(getReminderTimingStatus({ dueAtMs: now - 10_000, completed: true }, now), 'done');
  assert.equal(getReminderTimingStatus({ dueAtMs: 0, completed: false }, now), 'unscheduled');
  assert.equal(getReminderTimingStatus({ dueAtMs: now - 120_000, completed: false }, now), 'overdue');
  assert.equal(getReminderTimingStatus({ dueAtMs: now + 10_000, completed: false }, now), 'due_now');
  assert.equal(getReminderTimingStatus({ dueAtMs: now + 300_000, completed: false }, now), 'upcoming');
});

test('computeNextRepeatDueMs advances daily and weekly reminders past now', () => {
  const dayMs = 24 * 60 * 60 * 1000;
  const base = 1_700_000_000_000;
  assert.equal(computeNextRepeatDueMs(base, 'none', base), 0);
  assert.equal(computeNextRepeatDueMs(base, 'daily', base), base + dayMs);
  assert.equal(computeNextRepeatDueMs(base - 3 * dayMs, 'daily', base), base + dayMs);
  assert.equal(computeNextRepeatDueMs(base, 'weekly', base), base + 7 * dayMs);
});

test('formatReminderDueLabel handles unscheduled and valid timestamps', () => {
  assert.equal(formatReminderDueLabel(0, 'si'), 'වේලාවක් නියම නැත');
  assert.equal(formatReminderDueLabel(0, 'en'), 'No time set');
  assert.ok(formatReminderDueLabel(Date.now() + 60_000, 'en').length > 3);
});

test('buildVoiceNoteFileName creates safe .txt filenames for private 1 GB storage', () => {
  const name = buildVoiceNoteFileName('හෙට බෙහෙත් / ගන්න: ලැයිස්තුව?', 'note-abc123');
  assert.ok(name.endsWith('_abc123.txt'));
  assert.ok(!name.includes('/'));
  assert.ok(!name.includes(':'));
});

test('scoreNoteSearchMatch ranks exact title higher than content match', () => {
  const titleMatch = scoreNoteSearchMatch({ title: 'Medicine list', content: 'daily' }, 'medicine');
  const contentMatch = scoreNoteSearchMatch({ title: 'Shopping', content: 'buy medicine' }, 'medicine');
  const noMatch = scoreNoteSearchMatch({ title: 'Gym', content: 'run 5km' }, 'medicine');
  assert.ok(titleMatch > contentMatch);
  assert.ok(contentMatch > 0);
  assert.equal(noMatch, 0);
});

test('shouldUseAiForVoiceExcelCommand separates instant cell dictation from complex AI edits', () => {
  assert.equal(shouldUseAiForVoiceExcelCommand('A1 500'), false);
  assert.equal(shouldUseAiForVoiceExcelCommand('B2 එකට කමල්'), false);
  assert.equal(shouldUseAiForVoiceExcelCommand('2වෙනි පේළිය මකන්න'), true);
  assert.equal(shouldUseAiForVoiceExcelCommand('B තීරුවට 10% එකතු කරන්න'), true);
  assert.equal(shouldUseAiForVoiceExcelCommand('delete row 3'), true);
  assert.equal(shouldUseAiForVoiceExcelCommand('add total at the bottom'), true);
});
