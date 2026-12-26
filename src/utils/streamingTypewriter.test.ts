import test from 'node:test';
import assert from 'node:assert/strict';
import {
  advanceTypedText,
  computeBuildProgressPercent,
  countDisplayedWords,
} from './streamingTypewriter';
import type { StreamingBuildState } from '../types/builder';

test('advanceTypedText reveals streamed words incrementally and completes cleanly', () => {
  const target = 'ආයුබෝවන්! මම වාසනා AI. ඔබට කෙසේද උදව් කළ හැක්කේ?';
  let displayed = '';
  const steps: string[] = [];

  for (let i = 0; i < 40 && displayed.length < target.length; i += 1) {
    displayed = advanceTypedText(displayed, target);
    steps.push(displayed);
  }

  assert.equal(displayed, target);
  assert.ok(steps.length > 1, 'Expected multiple live typing steps rather than snapping at once');
  for (let i = 1; i < steps.length; i += 1) {
    assert.ok(steps[i].length > steps[i - 1].length);
    assert.ok(target.startsWith(steps[i]));
  }
});

test('advanceTypedText catches up smoothly on large bursts without skipping', () => {
  const target = Array.from({ length: 80 }, (_, idx) => `word${idx}`).join(' ');
  const firstStep = advanceTypedText('', target);
  assert.ok(firstStep.length > 10 && firstStep.length < target.length);
  assert.ok(target.startsWith(firstStep));

  // If target changes cleanly (new stream), snaps safely
  assert.equal(advanceTypedText('old prefix', 'new response text'), 'new response text');
});

test('countDisplayedWords counts Sinhala and English words accurately', () => {
  assert.equal(countDisplayedWords(''), 0);
  assert.equal(countDisplayedWords('   \n  '), 0);
  assert.equal(countDisplayedWords('Hello Wasana AI'), 3);
  assert.equal(countDisplayedWords('ආයුබෝවන් වාසනා AI'), 3);
});

test('computeBuildProgressPercent increases deterministically across build stages', () => {
  assert.equal(computeBuildProgressPercent(null), 14);

  const planState: StreamingBuildState = {
    explanationText: 'Building a responsive modern website with smooth cards.',
    partialHtml: '',
    linesCount: 0,
    charsCount: 54,
    stages: [
      { id: 'analyze', label: 'Analyze', state: 'done' },
      { id: 'plan', label: 'Plan', state: 'active' },
      { id: 'structure', label: 'Structure', state: 'pending' },
      { id: 'logic', label: 'Logic', state: 'pending' },
      { id: 'finalize', label: 'Finalize', state: 'pending' },
    ],
  };
  const pctPlan = computeBuildProgressPercent(planState);
  assert.ok(pctPlan >= 34 && pctPlan <= 54);

  const logicState: StreamingBuildState = {
    ...planState,
    linesCount: 90,
    charsCount: 2400,
    stages: [
      { id: 'analyze', label: 'Analyze', state: 'done' },
      { id: 'plan', label: 'Plan', state: 'done' },
      { id: 'structure', label: 'Structure', state: 'done' },
      { id: 'logic', label: 'Logic', state: 'active' },
      { id: 'finalize', label: 'Finalize', state: 'pending' },
    ],
  };
  const pctLogic = computeBuildProgressPercent(logicState);
  assert.ok(pctLogic > pctPlan && pctLogic <= 94);

  const doneState: StreamingBuildState = {
    ...logicState,
    stages: logicState.stages.map((s) => ({ ...s, state: 'done' as const })),
  };
  assert.equal(computeBuildProgressPercent(doneState), 97);
});
