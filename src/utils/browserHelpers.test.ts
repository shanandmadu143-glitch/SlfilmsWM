import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildBrowserViewUrl,
  DEFAULT_BROWSER_BOOKMARKS,
  extractHostname,
  extractUrlFromBrowserProxy,
  isSafeBrowserUrl,
  isUrlBookmarked,
  normalizeBrowserInput,
  parseWebBrowserPrompt,
  toggleBookmarkInList,
  trimTrailingUrlPunctuation,
} from './browserHelpers.ts';

test('parseWebBrowserPrompt matches browser/google launch commands without hijacking builds', () => {
  assert.deepEqual(parseWebBrowserPrompt('browser'), { mode: 'home', query: '' });
  assert.deepEqual(parseWebBrowserPrompt('Google Browser'), { mode: 'home', query: '' });
  assert.deepEqual(parseWebBrowserPrompt('web browser'), { mode: 'home', query: '' });
  assert.deepEqual(parseWebBrowserPrompt('google'), { mode: 'home', query: '' });
  assert.deepEqual(parseWebBrowserPrompt('බ්‍රවුසර්'), { mode: 'home', query: '' });
  assert.deepEqual(parseWebBrowserPrompt('browser wikipedia.org'), {
    mode: 'url',
    query: 'https://wikipedia.org',
    url: 'https://wikipedia.org',
  });
  assert.deepEqual(parseWebBrowserPrompt('google search Sri Lanka weather'), {
    mode: 'search',
    query: 'Sri Lanka weather',
  });

  // Must NOT hijack app building or definitions
  assert.equal(parseWebBrowserPrompt('Build a web browser app'), null);
  assert.equal(parseWebBrowserPrompt('Create a browser website'), null);
  assert.equal(parseWebBrowserPrompt('browser cache clear'), null);
});

test('normalizeBrowserInput distinguishes URLs, search queries, and blocks unsafe schemes', () => {
  assert.deepEqual(normalizeBrowserInput('https://bbc.com/news'), {
    kind: 'url',
    url: 'https://bbc.com/news',
  });
  assert.deepEqual(normalizeBrowserInput('adaderana.lk'), {
    kind: 'url',
    url: 'https://adaderana.lk',
  });
  assert.deepEqual(normalizeBrowserInput('Sri Lanka cricket score'), {
    kind: 'search',
    query: 'Sri Lanka cricket score',
  });
  assert.equal(normalizeBrowserInput('javascript:alert(1)'), null);
  assert.equal(normalizeBrowserInput('data:text/html,<script>alert(1)</script>'), null);
  assert.equal(normalizeBrowserInput('   '), null);
});

test('URL safety, hostname extraction, and punctuation trimming work accurately', () => {
  assert.equal(isSafeBrowserUrl('https://www.google.com'), true);
  assert.equal(isSafeBrowserUrl('http://example.com'), true);
  assert.equal(isSafeBrowserUrl('javascript:void(0)'), false);
  assert.equal(extractHostname('https://www.bbc.com/news'), 'bbc.com');
  assert.equal(trimTrailingUrlPunctuation('https://example.com/a).'), 'https://example.com/a');
});

test('proxy view URL builders and bookmark toggling behave safely', () => {
  const viewUrl = buildBrowserViewUrl('https://www.britannica.com/place/Sri-Lanka');
  assert.equal(
    viewUrl,
    '/api/browser/view?url=https%3A%2F%2Fwww.britannica.com%2Fplace%2FSri-Lanka'
  );
  assert.equal(buildBrowserViewUrl('javascript:alert(1)'), '');
  assert.equal(
    extractUrlFromBrowserProxy(viewUrl),
    'https://www.britannica.com/place/Sri-Lanka'
  );
  assert.equal(
    extractUrlFromBrowserProxy('/api/browser/view?url=javascript%3Aalert(1)'),
    null
  );

  const initial = DEFAULT_BROWSER_BOOKMARKS.slice(0, 2);
  const target = 'https://www.srilanka.travel/';
  assert.equal(isUrlBookmarked(initial, target), false);
  const added = toggleBookmarkInList(initial, target, 'Sri Lanka Travel');
  assert.equal(added.added, true);
  assert.equal(isUrlBookmarked(added.next, target), true);
  const removed = toggleBookmarkInList(added.next, 'https://www.srilanka.travel', 'Sri Lanka Travel');
  assert.equal(removed.added, false);
  assert.equal(isUrlBookmarked(removed.next, target), false);
});
