import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  classifyNewsCategory,
  decodeXmlEntities,
  extractOgImageFromHtml,
  extractRssThumbnailUrl,
  formatRelativeTime,
  formatSriLankaTimeLabel,
  isRelevantToSriLanka,
  isSafeHttpNewsUrl,
  parseRssItems,
  stripPublisherSuffix,
  upgradeNewsImageUrl,
} from '../../server/news.ts';
import { classifyWorkspaceIntent, isSriLankaNewsPrompt } from './codeParser.ts';

describe('isSriLankaNewsPrompt & intent routing', () => {
  it('matches short and natural English/Sinhala/Singlish news requests', () => {
    const positives = [
      'news',
      'News',
      'sri lanka news',
      'today news',
      'latest sri lanka news',
      'lanka news today',
      'breaking news sri lanka',
      'ada news',
      'අද පුවත්',
      'නිව්ස්',
      'ශ්‍රී ලංකා පුවත්',
      'lankawe news kiyanna',
    ];
    for (const p of positives) {
      assert.equal(isSriLankaNewsPrompt(p), true, `Expected true for: "${p}"`);
      assert.equal(
        classifyWorkspaceIntent(p, false, false),
        'sri_lanka_news',
        `Expected sri_lanka_news intent for: "${p}"`
      );
    }
  });

  it('does not hijack app-building requests or unrelated topic questions', () => {
    const negatives = [
      'build a news website',
      'create a sri lanka news portal app',
      'make a breaking news landing page',
      'What is the latest news about space exploration?',
      'hello how are you',
      'cat video',
      'google photos',
    ];
    for (const p of negatives) {
      assert.equal(isSriLankaNewsPrompt(p), false, `Expected false for: "${p}"`);
    }
  });
});

describe('server/news pure helpers', () => {
  it('decodes XML and numeric HTML entities cleanly', () => {
    assert.equal(
      decodeXmlEntities('Sri Lanka &amp; India&#39;s &quot;Deal&quot; &#x2013; Live'),
      'Sri Lanka & India\'s "Deal" – Live'
    );
    assert.equal(decodeXmlEntities('<![CDATA[Breaking &amp; Urgent]]>'), 'Breaking & Urgent');
  });

  it('strips publisher suffix without destroying short headlines', () => {
    assert.equal(
      stripPublisherSuffix('Central Bank cuts policy rate - Daily Mirror', 'Daily Mirror'),
      'Central Bank cuts policy rate'
    );
    assert.equal(
      stripPublisherSuffix('Parliament approves new budget - Ada Derana'),
      'Parliament approves new budget'
    );
    assert.equal(stripPublisherSuffix('Short - X', 'X'), 'Short - X');
  });

  it('classifies news categories accurately across English and Sinhala', () => {
    assert.equal(classifyNewsCategory('Breaking: Major fire reported in Colombo'), 'breaking');
    assert.equal(classifyNewsCategory('Sri Lanka Cricket win ODI match by 4 wickets'), 'sports');
    assert.equal(classifyNewsCategory('Met Dept issues heavy rain and flood warning'), 'weather');
    assert.equal(classifyNewsCategory('President dissolves parliament ahead of election'), 'politics');
    assert.equal(classifyNewsCategory('Central Bank cuts policy interest rate and rupee strengthens'), 'economy');
    assert.equal(classifyNewsCategory('කොළඹට තද වැසි සහ ගංවතුර අනතුරු ඇඟවීම්'), 'weather');
  });

  it('rejects unsafe or non-http(s) URLs in SSRF guard', () => {
    assert.equal(isSafeHttpNewsUrl('https://news.google.com/rss/articles/abc'), true);
    assert.equal(isSafeHttpNewsUrl('http://localhost:3000/secret'), false);
    assert.equal(isSafeHttpNewsUrl('http://127.0.0.1/admin'), false);
    assert.equal(isSafeHttpNewsUrl('http://169.254.169.254/latest/meta-data'), false);
    assert.equal(isSafeHttpNewsUrl('javascript:alert(1)'), false);
    assert.equal(isSafeHttpNewsUrl('file:///etc/passwd'), false);
  });

  it('parses RSS items, decodes entities, strips suffixes, and filters unsafe links', () => {
    const sampleXml = `<?xml version="1.0" encoding="UTF-8"?>
      <rss version="2.0">
        <channel>
          <item>
            <title>Colombo stock market hits new high - EconomyNext</title>
            <link>https://news.google.com/rss/articles/item1</link>
            <pubDate>Sat, 19 Dec 2026 12:00:00 GMT</pubDate>
            <description><![CDATA[<a href="https://economynext.com">Market surges &amp; gains</a>]]></description>
            <source url="https://economynext.com">EconomyNext</source>
          </item>
          <item>
            <title>Bad SSRF item</title>
            <link>http://127.0.0.1/evil</link>
            <pubDate>Sat, 19 Dec 2026 12:00:00 GMT</pubDate>
          </item>
        </channel>
      </rss>`;
    const parsed = parseRssItems(sampleXml, 'Sri Lanka News');
    assert.equal(parsed.length, 1);
    assert.equal(parsed[0].title, 'Colombo stock market hits new high');
    assert.equal(parsed[0].sourceName, 'EconomyNext');
    assert.equal(parsed[0].snippet.includes('Market surges & gains'), true);
    assert.equal(parsed[0].publishedAtMs > 0, true);
  });

  it('formats Asia/Colombo timestamps and relative times cleanly', () => {
    const label = formatSriLankaTimeLabel(Date.UTC(2026, 11, 19, 12, 0, 0));
    assert.equal(typeof label.dateTimeLabel, 'string');
    assert.equal(label.dateTimeLabel.length > 5, true);
    assert.match(formatRelativeTime(1000, 1000 + 45 * 60 * 1000, 'en'), /45m ago/);
    assert.match(formatRelativeTime(1000, 1000 + 2 * 60 * 60 * 1000, 'si'), /පැය 2/);
  });

  it('filters out unrelated foreign sports stories and keeps genuine Sri Lanka news', () => {
    assert.equal(isRelevantToSriLanka('FM Vijitha Herath visits St. Petersburg', 'Ada Derana'), true);
    assert.equal(isRelevantToSriLanka('Heavy rains expected in Colombo', 'Reuters'), true);
    assert.equal(
      isRelevantToSriLanka('12 centuries against one team! Virat Kohli creates ODI record', 'The Times of India'),
      false
    );
    assert.equal(
      isRelevantToSriLanka('Prince of Indian cricket — Shubman Gill ruled Motera', 'Sportstar'),
      false
    );
  });

  it('extracts and upgrades editorial thumbnail URLs safely from RSS and HTML', () => {
    assert.equal(
      upgradeNewsImageUrl('https://ichef.bbci.co.uk/ace/ws/240/cpsprodpb/abc.jpg.webp'),
      'https://ichef.bbci.co.uk/ace/ws/640/cpsprodpb/abc.jpg.webp'
    );
    assert.equal(
      upgradeNewsImageUrl('http://island.lk/wp-content/uploads/2026/12/photo.jpg'),
      'https://island.lk/wp-content/uploads/2026/12/photo.jpg'
    );
    assert.equal(upgradeNewsImageUrl('http://127.0.0.1/secret.png'), '');

    const mediaBlock = `<media:thumbnail width="240" url="https://ichef.bbci.co.uk/ace/ws/240/cpsprodpb/xyz.jpg"/>`;
    assert.equal(
      extractRssThumbnailUrl(mediaBlock),
      'https://ichef.bbci.co.uk/ace/ws/640/cpsprodpb/xyz.jpg'
    );

    const encBlock = `<enclosure url="https://www.newswire.lk/uploads/cover.jpg" type="image/jpeg" length="12345"/>`;
    assert.equal(extractRssThumbnailUrl(encBlock), 'https://www.newswire.lk/uploads/cover.jpg');

    const imgBlock = `<description><![CDATA[<img src="https://example.com/news.jpg" /><p>Story</p>]]></description>`;
    assert.equal(extractRssThumbnailUrl(imgBlock), 'https://example.com/news.jpg');

    const ogHtml = `<head><meta property="og:image" content="https://example.com/og-cover.jpg" /></head>`;
    assert.equal(extractOgImageFromHtml(ogHtml, 'https://example.com/article'), 'https://example.com/og-cover.jpg');
  });
});
