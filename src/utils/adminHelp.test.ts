import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_NEW_IDEAS,
  addGeneratedNewIdeas,
  buildSinhalaDiagnosticRecord,
  classifyDiagnosticToFolder,
  groupAdminHelpByFolder,
  isAdminHelpCommand,
  recordAdminHelpEntry,
} from './adminHelp.ts';

test('isAdminHelpCommand matches admin help command variants cleanly', () => {
  assert.equal(isAdminHelpCommand('admin help'), true);
  assert.equal(isAdminHelpCommand('  Admin Help!  '), true);
  assert.equal(isAdminHelpCommand('adminhelp'), true);
  assert.equal(isAdminHelpCommand('ඇඩ්මින් උදව්'), true);
  assert.equal(isAdminHelpCommand('build me an admin help website'), false);
  assert.equal(isAdminHelpCommand('hello'), false);
});

test('classifyDiagnosticToFolder separates error, bugs, and issue accurately', () => {
  assert.equal(classifyDiagnosticToFolder('Request failed with status 500'), 'error');
  assert.equal(classifyDiagnosticToFolder('429 rate limit exceeded'), 'error');
  assert.equal(classifyDiagnosticToFolder('TypeError: Cannot read properties of undefined'), 'bugs');
  assert.equal(classifyDiagnosticToFolder('Malformed JSON parse response'), 'bugs');
  assert.equal(classifyDiagnosticToFolder('Missing or insufficient permissions'), 'issue');
  assert.equal(classifyDiagnosticToFolder('Access blocked: OAuth verification required'), 'issue');
});

test('buildSinhalaDiagnosticRecord generates simple Sinhala explanation and AI Studio prompt', () => {
  const entry = buildSinhalaDiagnosticRecord({
    message: '429 Resource exhausted',
    code: '429',
    userPrompt: 'Make a video',
    source: 'api',
    nowMs: 1000,
  });
  assert.equal(entry.section, 'error_hub');
  assert.equal(entry.folder, 'error');
  assert.ok(entry.titleSi.length > 0);
  assert.ok(entry.explanationSi.length > 0);
  assert.ok(entry.aiStudioPromptSi.length > 0);
});

test('recordAdminHelpEntry deduplicates matching issues and increments count', () => {
  const first = buildSinhalaDiagnosticRecord({
    message: 'Network timeout after 1000ms',
    nowMs: 100,
  });
  const second = buildSinhalaDiagnosticRecord({
    message: 'Network timeout after 2500ms',
    nowMs: 200,
  });
  const after1 = recordAdminHelpEntry([], first);
  const after2 = recordAdminHelpEntry(after1, second);
  assert.equal(after2.length, 1);
  assert.equal(after2[0].count, 2);
  assert.equal(after2[0].lastSeenMs, 200);
});

test('groupAdminHelpByFolder organizes into error/bugs/issue and new/fix buckets', () => {
  const errItem = buildSinhalaDiagnosticRecord({ message: '500 Internal error', nowMs: 1 });
  const bugItem = buildSinhalaDiagnosticRecord({ message: 'JSON parse error', nowMs: 2 });
  const issueItem = buildSinhalaDiagnosticRecord({ message: 'Permission denied', nowMs: 3 });
  const fixItem = buildSinhalaDiagnosticRecord({
    message: 'AI gave wrong date',
    explicitFolder: 'fix',
    explicitSection: 'fix_hub',
    nowMs: 4,
  });
  const grouped = groupAdminHelpByFolder([errItem, bugItem, issueItem, fixItem, ...DEFAULT_NEW_IDEAS]);
  assert.equal(grouped.error.length, 1);
  assert.equal(grouped.bugs.length, 1);
  assert.equal(grouped.issue.length, 1);
  assert.equal(grouped.fix.length, 1);
  assert.equal(grouped.new.length, DEFAULT_NEW_IDEAS.length);
});

test('addGeneratedNewIdeas skips duplicates and empty entries while adding fresh Sinhala ideas', () => {
  const { entries, addedCount } = addGeneratedNewIdeas([
    {
      titleSi: DEFAULT_NEW_IDEAS[0].titleSi,
      explanationSi: 'Duplicate should be skipped',
      aiStudioPromptSi: 'Skip prompt',
    },
    {
      titleSi: 'Voice Notes සටහන් පහසුකම',
      explanationSi: 'කතා කරලා සටහන් ලියාගන්න පුළුවන්.',
      aiStudioPromptSi: 'Voice note record කරලා text බවට පත් කරන්න.',
    },
    {
      titleSi: '   ',
      explanationSi: 'Missing title',
      aiStudioPromptSi: 'Should skip',
    },
  ]);
  assert.equal(addedCount, 1);
  assert.equal(entries[0].titleSi, 'Voice Notes සටහන් පහසුකම');
  assert.equal(entries[0].folder, 'new');
});

test('Admin Help New supports deleting any curated idea, marking completed, and pruning only completed on refresh', async () => {
  const {
    loadAdminHelpEntries,
    pruneCompletedNewIdeas,
    removeAdminHelpEntry,
    toggleAdminHelpEntryCompleted,
  } = await import('./adminHelp.ts');

  const store = new Map<string, string>();
  const mockLocalStorage = {
    getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
    setItem: (k: string, v: string) => {
      store.set(k, v);
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
    clear: () => {
      store.clear();
    },
  };
  const prevStorage = (globalThis as { localStorage?: unknown }).localStorage;
  (globalThis as { localStorage?: unknown }).localStorage = mockLocalStorage;

  try {
    const initial = loadAdminHelpEntries();
    assert.equal(initial.length, DEFAULT_NEW_IDEAS.length);

    // Delete a curated idea -> must stay gone on reload
    const deletedId = DEFAULT_NEW_IDEAS[0].id;
    removeAdminHelpEntry(deletedId);
    const afterDelete = loadAdminHelpEntries();
    assert.equal(
      afterDelete.some((e) => e.id === deletedId),
      false
    );

    // Mark one idea as completed -> prune must remove only completed and keep unbuilt
    const builtId = DEFAULT_NEW_IDEAS[1].id;
    const unbuiltId = DEFAULT_NEW_IDEAS[2].id;
    toggleAdminHelpEntryCompleted(builtId);
    const pruned = pruneCompletedNewIdeas();
    assert.equal(pruned.removedCount, 1);
    assert.equal(
      pruned.entries.some((e) => e.id === builtId),
      false
    );
    assert.equal(
      pruned.entries.some((e) => e.id === unbuiltId),
      true
    );

    // Reload confirms completed idea stays pruned and unbuilt remains
    const reloaded = loadAdminHelpEntries();
    assert.equal(
      reloaded.some((e) => e.id === builtId),
      false
    );
    assert.equal(
      reloaded.some((e) => e.id === unbuiltId),
      true
    );
  } finally {
    (globalThis as { localStorage?: unknown }).localStorage = prevStorage;
  }
});

