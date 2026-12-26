import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildIptvFilterCacheKey,
  filterIptvChannelsLocally,
  formatQualityLabel,
  getChannelInitials,
  isDrmProtectedPlaylist,
  isExtM3uPlaylist,
  isHlsStreamUrl,
  isSafeHttpUrl,
  parseLiveIptvPrompt,
  parseResolutionHeight,
  pickPreferredQualityLevelIndex,
  shouldUpgradeCachedCatalog,
  type IptvChannelItem,
} from './iptvHelpers.ts';

test('parseLiveIptvPrompt matches TV, Live TV, IPTV, and channel searches accurately', () => {
  assert.deepEqual(parseLiveIptvPrompt('TV'), { query: '', country: 'ALL', category: 'all' });
  assert.deepEqual(parseLiveIptvPrompt('tv'), { query: '', country: 'ALL', category: 'all' });
  assert.deepEqual(parseLiveIptvPrompt('Live TV'), { query: '', country: 'ALL', category: 'all' });
  assert.deepEqual(parseLiveIptvPrompt('IPTV'), { query: '', country: 'ALL', category: 'all' });
  assert.deepEqual(parseLiveIptvPrompt('ටීවී'), { query: '', country: 'ALL', category: 'all' });
  assert.deepEqual(parseLiveIptvPrompt('TV Sri Lanka'), { query: '', country: 'LK', category: 'all' });
  assert.deepEqual(parseLiveIptvPrompt('TV news'), { query: '', country: 'ALL', category: 'news' });
  assert.deepEqual(parseLiveIptvPrompt('TV Derana'), { query: 'Derana', country: 'ALL', category: 'all' });
  assert.deepEqual(parseLiveIptvPrompt('BBC live tv'), { query: 'BBC', country: 'ALL', category: 'all' });

  // Must NOT hijack builds or TV hardware/shopping prompts
  assert.equal(parseLiveIptvPrompt('Build a live TV website'), null);
  assert.equal(parseLiveIptvPrompt('Create an IPTV app'), null);
  assert.equal(parseLiveIptvPrompt('TV remote price in Sri Lanka'), null);
  assert.equal(parseLiveIptvPrompt('What is the best HDMI cable for TV?'), null);
});

test('isSafeHttpUrl and isHlsStreamUrl validate stream & logo URLs safely', () => {
  assert.equal(isSafeHttpUrl('https://example.com/live/stream.m3u8'), true);
  assert.equal(isSafeHttpUrl('http://cdn.example.com/logo.png'), true);
  assert.equal(isSafeHttpUrl('javascript:alert(1)'), false);
  assert.equal(isSafeHttpUrl('data:text/html,<h1>x</h1>'), false);
  assert.equal(isSafeHttpUrl(''), false);

  assert.equal(isHlsStreamUrl('https://cdn.example.com/master.m3u8'), true);
  assert.equal(isHlsStreamUrl('https://cdn.example.com/live.m3u8?token=abc'), true);
  assert.equal(isHlsStreamUrl('https://cdn.example.com/video.mp4'), false);
});

test('isExtM3uPlaylist handles UTF-8 BOM and isDrmProtectedPlaylist flags DRM manifests', () => {
  assert.equal(isExtM3uPlaylist('\uFEFF#EXTM3U\n#EXT-X-VERSION:3'), true);
  assert.equal(isExtM3uPlaylist('  #EXTM3U\nsegment.ts'), true);
  assert.equal(isExtM3uPlaylist('<html>403 Forbidden</html>'), false);

  assert.equal(
    isDrmProtectedPlaylist('#EXTM3U\n#EXT-X-KEY:METHOD=SAMPLE-AES,KEYFORMAT="com.widevine"'),
    true
  );
  assert.equal(
    isDrmProtectedPlaylist('#EXTM3U\n#EXT-X-TARGETDURATION:6\nseg0.ts'),
    false
  );
});

test('getChannelInitials and filterIptvChannelsLocally produce accurate fallback badges and search matches', () => {
  assert.equal(getChannelInitials('Hiru TV'), 'HT');
  assert.equal(getChannelInitials('Rupavahini'), 'RU');
  assert.equal(getChannelInitials(''), 'TV');

  const sample: IptvChannelItem[] = [
    {
      id: 'HiruTV.lk',
      name: 'Hiru TV',
      altNames: ['Hiru'],
      country: 'LK',
      categories: ['entertainment'],
      logoUrl: 'https://example.com/hiru.png',
      streamUrl: 'https://example.com/hiru.m3u8',
      quality: '720p',
    },
    {
      id: 'BBCNews.uk',
      name: 'BBC News',
      altNames: [],
      country: 'GB',
      categories: ['news'],
      logoUrl: 'https://example.com/bbc.png',
      streamUrl: 'https://example.com/bbc.m3u8',
      quality: '1080p',
    },
  ];

  assert.equal(filterIptvChannelsLocally(sample, 'hiru').length, 1);
  assert.equal(filterIptvChannelsLocally(sample, '', 'LK', 'all')[0].id, 'HiruTV.lk');
  assert.equal(filterIptvChannelsLocally(sample, '', 'ALL', 'news')[0].id, 'BBCNews.uk');
});

test('parseResolutionHeight, formatQualityLabel, and pickPreferredQualityLevelIndex prefer 360p accurately', () => {
  assert.equal(parseResolutionHeight('360p'), 360);
  assert.equal(parseResolutionHeight('720p HD'), 720);
  assert.equal(parseResolutionHeight('640x360'), 360);
  assert.equal(parseResolutionHeight(''), null);
  assert.equal(formatQualityLabel(360), '360p');

  // Exact 360p match wins
  assert.equal(
    pickPreferredQualityLevelIndex([{ height: 1080 }, { height: 720 }, { height: 360 }, { height: 240 }], 360),
    2
  );
  // Highest <= 360p wins when 360p is missing
  assert.equal(
    pickPreferredQualityLevelIndex([{ height: 720 }, { height: 270 }, { height: 180 }], 360),
    1
  );
  // Lowest available above 360p wins when all levels are HD
  assert.equal(
    pickPreferredQualityLevelIndex([{ height: 1080 }, { height: 720 }, { height: 480 }], 360),
    2
  );
  // Empty or unknown heights return -1 so HLS falls back to Auto
  assert.equal(pickPreferredQualityLevelIndex([], 360), -1);
  assert.equal(pickPreferredQualityLevelIndex([{ height: 0 }, {}], 360), -1);
});

test('shouldUpgradeCachedCatalog and buildIptvFilterCacheKey manage conditional upgrades cleanly', () => {
  assert.equal(shouldUpgradeCachedCatalog('abc-123', 'abc-123', true), false);
  assert.equal(shouldUpgradeCachedCatalog('abc-123', 'abc-123', false), false);
  assert.equal(shouldUpgradeCachedCatalog('abc-123', 'def-456', false), true);
  assert.equal(shouldUpgradeCachedCatalog('', 'abc-123', false), true);
  assert.equal(shouldUpgradeCachedCatalog('abc-123', 'def-456', true), false);

  assert.equal(
    buildIptvFilterCacheKey({ q: ' Hiru ', country: 'lk', category: 'ALL', workingOnly: true }),
    'LK|all|1|hiru'
  );
  assert.equal(
    buildIptvFilterCacheKey({ workingOnly: false }),
    'ALL|all|0|'
  );
});
