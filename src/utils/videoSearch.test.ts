import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyWorkspaceIntent,
  extractFilmSearchQuery,
  extractSongDownloadQuery,
  extractVideoSearchQuery,
} from './codeParser';
import {
  isAllowedEmbedUrl,
  rankFilmCandidates,
  sanitizeMediaSearchQuery,
  type SearchableVideoCandidate,
} from '../../server/videoSearch';

test('extractVideoSearchQuery matches prompts ending with video/වීඩියෝ without hijacking builds or links', () => {
  assert.equal(extractVideoSearchQuery('colombo street food video'), 'colombo street food');
  assert.equal(extractVideoSearchQuery('funny cat videos!'), 'funny cat');
  assert.equal(extractVideoSearchQuery('සිංහල කෑම හදන හැටි video'), 'සිංහල කෑම හදන හැටි');
  assert.equal(extractVideoSearchQuery('ලස්සන මල් වීඩියෝ'), 'ලස්සන මල්');

  // Exclusions
  assert.equal(extractVideoSearchQuery('video'), null);
  assert.equal(extractVideoSearchQuery('https://www.youtube.com/watch?v=dQw4w9WgXcQ'), null);
  assert.equal(extractVideoSearchQuery('build a video player app'), null);
  assert.equal(extractVideoSearchQuery('make a youtube website video'), null);
  assert.equal(extractVideoSearchQuery('create a funny cat story video'), null);
});

test('extractFilmSearchQuery matches prompts ending with film/movie/ෆිල්ම්/චිත්‍රපටය cleanly', () => {
  assert.equal(extractFilmSearchQuery('Sooriya Arana film'), 'Sooriya Arana');
  assert.equal(extractFilmSearchQuery('Inception film.'), 'Inception');
  assert.equal(extractFilmSearchQuery('ගින්දරී film'), 'ගින්දරී');
  assert.equal(extractFilmSearchQuery('Avatar full movie'), 'Avatar');
  assert.equal(extractFilmSearchQuery('මචං චිත්‍රපටය'), 'මචං');
  assert.equal(extractFilmSearchQuery('කොළඹ සන්නිය ෆිල්ම්'), 'කොළඹ සන්නිය');

  // Exclusions
  assert.equal(extractFilmSearchQuery('film'), null);
  assert.equal(extractFilmSearchQuery('build a film review website'), null);
  assert.equal(extractFilmSearchQuery('movie booking web app film'), null);
});

test('classifyWorkspaceIntent routes trailing video and film queries accurately over song_fetch', () => {
  assert.equal(classifyWorkspaceIntent('colombo street food video', false, false), 'video_search');
  assert.equal(classifyWorkspaceIntent('mal mitak thiyanna song video', false, false), 'video_search');
  assert.equal(extractSongDownloadQuery('mal mitak thiyanna song video'), null);

  assert.equal(classifyWorkspaceIntent('Sooriya Arana film', false, false), 'film_search');
  assert.equal(classifyWorkspaceIntent('Inception movie', false, false), 'film_search');

  // Direct URLs and MP3 songs stay on their original intents
  assert.equal(
    classifyWorkspaceIntent('https://www.youtube.com/watch?v=dQw4w9WgXcQ', false, false),
    'video_fetch'
  );
  assert.equal(
    classifyWorkspaceIntent('mal mitak thiyanna mp3 download', false, false),
    'song_fetch'
  );
});

test('rankFilmCandidates prioritizes full-length movies over songs, trailers, and short clips', () => {
  const candidates: SearchableVideoCandidate[] = [
    {
      id: 'song1111111',
      title: 'Sooriya Arana Film Song Iren Handen',
      durationSec: 244,
      url: 'https://www.youtube.com/watch?v=song1111111',
      embedUrl: 'https://www.youtube.com/embed/song1111111',
      source: 'youtube',
    },
    {
      id: 'trai1111111',
      title: 'Sooriya Arana Official Trailer',
      durationSec: 150,
      url: 'https://www.youtube.com/watch?v=trai1111111',
      embedUrl: 'https://www.youtube.com/embed/trai1111111',
      source: 'youtube',
    },
    {
      id: 'full1111111',
      title: 'සූරිය අරණ Sooriya Arana Full Movie HD',
      durationSec: 6999,
      url: 'https://www.youtube.com/watch?v=full1111111',
      embedUrl: 'https://www.youtube.com/embed/full1111111',
      source: 'youtube',
    },
  ];

  const ranked = rankFilmCandidates(candidates, 'Sooriya Arana');
  assert.equal(ranked[0].id, 'full1111111');
});

test('isAllowedEmbedUrl permits only trusted HTTPS YouTube and Archive.org embeds', () => {
  assert.equal(isAllowedEmbedUrl('https://www.youtube.com/embed/QGksRW6_Qfg?rel=0'), true);
  assert.equal(isAllowedEmbedUrl('https://www.youtube-nocookie.com/embed/abc12345678'), true);
  assert.equal(isAllowedEmbedUrl('https://archive.org/embed/night_of_the_living_dead'), true);

  assert.equal(isAllowedEmbedUrl('http://www.youtube.com/embed/QGksRW6_Qfg'), false);
  assert.equal(isAllowedEmbedUrl('https://evil.example.com/embed/123'), false);
  assert.equal(isAllowedEmbedUrl('javascript:alert(1)'), false);
  assert.equal(sanitizeMediaSearchQuery('--bad  query\u0007'), 'bad query');
});
