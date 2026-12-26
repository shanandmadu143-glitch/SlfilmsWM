import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  extractVideosFromHtml,
  isAllowedSiteEmbedUrl,
  isBlockedAdultDomain,
} from '../../server/siteVideoExplorer.ts';
import { classifyWorkspaceIntent, extractSiteVideoExplorerRequest } from './codeParser.ts';

describe('siteVideoExplorer safety & extraction', () => {
  it('blocks explicit adult domains and allows normal public websites', () => {
    assert.equal(isBlockedAdultDomain('https://www.pornhub.com/'), true);
    assert.equal(isBlockedAdultDomain('https://xvideos.com/video123'), true);
    assert.equal(isBlockedAdultDomain('https://sub.xnxx.com/'), true);
    assert.equal(isBlockedAdultDomain('https://xhamster.com/'), true);

    assert.equal(isBlockedAdultDomain('https://archive.org/details/movies'), false);
    assert.equal(isBlockedAdultDomain('https://www.ted.com/talks'), false);
    assert.equal(isBlockedAdultDomain('https://www.wikimedia.org/'), false);
    assert.equal(isBlockedAdultDomain('https://www.adaderana.lk/'), false);
  });

  it('allows only HTTPS trusted embed hosts', () => {
    assert.equal(isAllowedSiteEmbedUrl('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ'), true);
    assert.equal(isAllowedSiteEmbedUrl('https://player.vimeo.com/video/123456'), true);
    assert.equal(isAllowedSiteEmbedUrl('https://archive.org/embed/BigBuckBunny_124'), true);
    assert.equal(isAllowedSiteEmbedUrl('http://www.youtube-nocookie.com/embed/dQw4w9WgXcQ'), false);
    assert.equal(isAllowedSiteEmbedUrl('https://evil.example.com/embed/123'), false);
  });

  it('extracts HTML5 video, JSON-LD VideoObject, og:video, and trusted iframe embeds while rejecting unsafe links', () => {
    const html = `
      <html>
        <head>
          <title>Sample Media Page</title>
          <meta property="og:image" content="/thumb.jpg" />
          <meta property="og:video" content="https://cdn.example.org/og-clip.mp4" />
          <script type="application/ld+json">
            {
              "@type": "VideoObject",
              "name": "Nature Documentary",
              "duration": "PT12M30S",
              "contentUrl": "https://cdn.example.org/nature.mp4",
              "thumbnailUrl": "https://cdn.example.org/nature.jpg"
            }
          </script>
        </head>
        <body>
          <video title="Demo Clip" poster="/poster.png">
            <source src="/media/demo.webm" type="video/webm" />
          </video>
          <iframe src="https://www.youtube.com/embed/dQw4w9WgXcQ" title="Embedded Talk"></iframe>
          <iframe src="https://untrusted.example.net/embed/evil" title="Bad Embed"></iframe>
          <a href="http://127.0.0.1/internal.mp4">Internal Video</a>
          <a href="https://vimeo.com/76979871">Blender Open Movie</a>
        </body>
      </html>
    `;
    const res = extractVideosFromHtml(html, 'https://example.org/videos');
    assert.equal(res.siteTitle, 'Sample Media Page');
    assert.equal(res.videos.length, 5);
    assert.equal(res.videos.some((v) => v.title === 'Nature Documentary' && v.durationText === '12:30'), true);
    assert.equal(res.videos.some((v) => v.playUrl === 'https://example.org/media/demo.webm'), true);
    assert.equal(res.videos.some((v) => v.sourceKind === 'youtube' && v.embedUrl === 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ'), true);
    assert.equal(res.videos.some((v) => v.sourceKind === 'vimeo' && v.embedUrl === 'https://player.vimeo.com/video/76979871'), true);
    assert.equal(res.videos.some((v) => v.playUrl?.includes('127.0.0.1')), false);
    assert.equal(res.videos.some((v) => v.embedUrl?.includes('untrusted.example.net')), false);
  });
});

describe('extractSiteVideoExplorerRequest & intent routing', () => {
  it('routes non-social website video discovery prompts to site_videos', () => {
    const req1 = extractSiteVideoExplorerRequest('https://archive.org videos');
    assert.deepEqual(req1, { url: 'https://archive.org' });
    assert.equal(classifyWorkspaceIntent('https://archive.org videos', false, false), 'site_videos');

    const req2 = extractSiteVideoExplorerRequest('https://ted.com එකේ තියෙන climate video බලන්න');
    assert.equal(req2?.url, 'https://ted.com');
    assert.equal(req2?.query, 'climate');
  });

  it('keeps direct YouTube links on video_fetch and ignores build prompts', () => {
    assert.equal(extractSiteVideoExplorerRequest('https://www.youtube.com/watch?v=dQw4w9WgXcQ'), null);
    assert.equal(extractSiteVideoExplorerRequest('build a website like https://vimeo.com'), null);
  });
});
