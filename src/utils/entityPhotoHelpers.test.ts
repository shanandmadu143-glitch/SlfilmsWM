import test from 'node:test';
import assert from 'node:assert/strict';
import {
  dedupeEntityPhotos,
  didAssistantOfferPhoto,
  extractMetaImageFromHtml,
  getFollowUpPhotoCount,
  getRequestedPhotoCount,
  isAffirmativePhotoFollowUp,
  isExplicitPhotoSearchRequest,
  isMissingPhotoComplaint,
  isSafePublicImageUrl,
  isSpaceAstronomyQuery,
  isStallSearchPromiseReply,
  isUsableEntityImageUrl,
  normalizeWikimediaThumbUrl,
  scoreEntityImageCandidate,
  shouldSkipEntityPhotoLookup,
} from './entityPhotoHelpers';

test('isSafePublicImageUrl allows public HTTPS and blocks private/local/HTTP URLs', () => {
  assert.equal(isSafePublicImageUrl('https://upload.wikimedia.org/wikipedia/commons/a/ab/Sigiriya.jpg'), true);
  assert.equal(isSafePublicImageUrl('https://cdn.example.com/images/product.webp'), true);

  assert.equal(isSafePublicImageUrl('http://upload.wikimedia.org/a.jpg'), false);
  assert.equal(isSafePublicImageUrl('https://localhost/a.jpg'), false);
  assert.equal(isSafePublicImageUrl('https://127.0.0.1/a.jpg'), false);
  assert.equal(isSafePublicImageUrl('https://192.168.1.5/a.jpg'), false);
  assert.equal(isSafePublicImageUrl('https://169.254.169.254/latest/meta-data'), false);
  assert.equal(isSafePublicImageUrl('https://10.0.0.1/img.png'), false);
  assert.equal(isSafePublicImageUrl('https://service.internal/img.png'), false);
  assert.equal(isSafePublicImageUrl('javascript:alert(1)'), false);
  assert.equal(isSafePublicImageUrl(''), false);
});

test('isUsableEntityImageUrl rejects SVG, logos, flags, maps, signatures, and icons', () => {
  assert.equal(
    isUsableEntityImageUrl('https://upload.wikimedia.org/wikipedia/commons/thumb/e/e6/Sigiriya_%28141688197%29.jpeg/800px-Sigiriya_%28141688197%29.jpeg'),
    true
  );
  assert.equal(isUsableEntityImageUrl('https://example.com/images/flag_of_sri_lanka.png'), false);
  assert.equal(isUsableEntityImageUrl('https://example.com/images/sigiriya.svg'), false);
  assert.equal(isUsableEntityImageUrl('https://example.com/assets/site_logo.png'), false);
  assert.equal(isUsableEntityImageUrl('https://example.com/assets/john_signature.png'), false);
  assert.equal(isUsableEntityImageUrl('https://example.com/assets/favicon.ico'), false);
  assert.equal(isUsableEntityImageUrl('https://example.com/assets/colombo_locator_map.png'), false);
});

test('shouldSkipEntityPhotoLookup skips greetings, math, time/weather, and coding prompts', () => {
  assert.equal(shouldSkipEntityPhotoLookup('hi'), true);
  assert.equal(shouldSkipEntityPhotoLookup('ආයුබෝවන්'), true);
  assert.equal(shouldSkipEntityPhotoLookup('25 * 48 + 10'), true);
  assert.equal(shouldSkipEntityPhotoLookup('what time is it now?'), true);
  assert.equal(shouldSkipEntityPhotoLookup('write a python function to sort a list'), true);
  assert.equal(shouldSkipEntityPhotoLookup('https://example.com/article'), true);

  assert.equal(shouldSkipEntityPhotoLookup('සීගිරිය ගැන විස්තර'), false);
  assert.equal(shouldSkipEntityPhotoLookup('Who is Elon Musk?'), false);
  assert.equal(shouldSkipEntityPhotoLookup('iPhone 16 Pro Max specifications'), false);
  assert.equal(shouldSkipEntityPhotoLookup('Kandy Temple of the Tooth history'), false);
});

test('extractMetaImageFromHtml extracts og:image and twitter:image safely', () => {
  const html = `<!doctype html><html><head>
    <meta property="og:image" content="https://cdn.gsmarena.com/imgroot/news/24/09/iphone-16-pro-max.jpg" />
  </head></html>`;
  assert.equal(
    extractMetaImageFromHtml(html, 'https://www.gsmarena.com/apple_iphone_16_pro_max.php'),
    'https://cdn.gsmarena.com/imgroot/news/24/09/iphone-16-pro-max.jpg'
  );

  const relativeHtml = `<meta content="/images/hero-photo.jpg" property="og:image" />`;
  assert.equal(
    extractMetaImageFromHtml(relativeHtml, 'https://www.apple.com/iphone-16-pro/'),
    'https://www.apple.com/images/hero-photo.jpg'
  );

  const unsafeHtml = `<meta property="og:image" content="https://localhost/logo.png" />`;
  assert.equal(extractMetaImageFromHtml(unsafeHtml, 'https://example.com'), null);
});

test('scoreEntityImageCandidate ranks real matching JPEGs above maps/icons/unrelated images', () => {
  assert.ok(
    scoreEntityImageCandidate('File:Sigiriya_Rock_Fortress.jpg', 'Sigiriya', 1200, 800, 'image/jpeg') >
      scoreEntityImageCandidate('File:Sri_Lanka_location_map.png', 'Sigiriya', 1200, 800, 'image/png')
  );
  assert.ok(scoreEntityImageCandidate('File:Random_tree.jpg', 'Sigiriya', 1200, 800, 'image/jpeg') < 0);
  assert.ok(scoreEntityImageCandidate('File:Sigiriya_icon.svg', 'Sigiriya', 512, 512, 'image/svg+xml') < 0);
  assert.ok(scoreEntityImageCandidate('File:Sigiriya_tiny.jpg', 'Sigiriya', 120, 90, 'image/jpeg') < 0);
});

test('isExplicitPhotoSearchRequest detects English, Sinhala, and Singlish photo requests', () => {
  assert.equal(isExplicitPhotoSearchRequest('show me photos of Sigiriya'), true);
  assert.equal(isExplicitPhotoSearchRequest('Elon Musk picture'), true);
  assert.equal(isExplicitPhotoSearchRequest('සීගිරිය පින්තූරයක් දෙන්න'), true);
  assert.equal(isExplicitPhotoSearchRequest('සිංහයා photo එකක් හොයලා දෙන්න'), true);
  assert.equal(isExplicitPhotoSearchRequest('rose flower images'), true);
  assert.equal(isExplicitPhotoSearchRequest('ආයුබෝවන් කොහොමද?'), false);
  assert.equal(isExplicitPhotoSearchRequest('25 * 48'), false);
});

test('dedupeEntityPhotos collapses duplicate Wikimedia thumbnails and respects maxCount', () => {
  const photos = [
    {
      url: 'https://upload.wikimedia.org/wikipedia/commons/thumb/e/e6/Sigiriya.jpg/800px-Sigiriya.jpg',
      caption: 'Sigiriya',
      source: 'Wikipedia',
      kind: 'place' as const,
    },
    {
      url: 'https://upload.wikimedia.org/wikipedia/commons/thumb/e/e6/Sigiriya.jpg/1200px-Sigiriya.jpg',
      caption: 'Sigiriya duplicate',
      source: 'Wikimedia Commons',
      kind: 'place' as const,
    },
    {
      url: 'https://upload.wikimedia.org/wikipedia/commons/a/ab/Sigiriya_Lion_Gate.jpg',
      caption: 'Lion Gate',
      source: 'Wikimedia Commons',
      kind: 'place' as const,
    },
    {
      url: 'https://upload.wikimedia.org/wikipedia/commons/c/cd/Sigiriya_Frescoes.jpg',
      caption: 'Frescoes',
      source: 'Wikimedia Commons',
      kind: 'place' as const,
    },
    {
      url: 'https://example.com/bad_logo.png',
      caption: 'Logo',
      source: 'Web',
      kind: 'place' as const,
    },
    {
      url: 'https://upload.wikimedia.org/wikipedia/commons/1/12/Sigiriya_Gardens.jpg',
      caption: 'Gardens',
      source: 'Wikimedia Commons',
      kind: 'place' as const,
    },
  ];

  const deduped = dedupeEntityPhotos(photos, 3);
  assert.equal(deduped.length, 3);
  assert.equal(deduped[0].caption, 'Sigiriya');
  assert.equal(deduped[1].caption, 'Lion Gate');
  assert.equal(deduped[2].caption, 'Frescoes');
});

test('isMissingPhotoComplaint detects Singlish, Sinhala, and English missing-photo follow-ups', () => {
  assert.equal(isMissingPhotoComplaint('Ko photo nahane'), true);
  assert.equal(isMissingPhotoComplaint('photo eka ko?'), true);
  assert.equal(isMissingPhotoComplaint('පින්තූරය කෝ'), true);
  assert.equal(isMissingPhotoComplaint('ෆොටෝ නෑනේ'), true);
  assert.equal(isMissingPhotoComplaint('where is the photo?'), true);
  assert.equal(isMissingPhotoComplaint('no photo showing'), true);
  assert.equal(isMissingPhotoComplaint('show me Sigiriya photos'), false);
  assert.equal(isMissingPhotoComplaint('ආයුබෝවන් කොහොමද?'), false);
});

test('isSpaceAstronomyQuery and normalizeWikimediaThumbUrl fix Mercury & broken 800px thumbnails', () => {
  assert.equal(isSpaceAstronomyQuery('Mercury'), true);
  assert.equal(isSpaceAstronomyQuery('බුද ග්‍රහයා'), true);
  assert.equal(isSpaceAstronomyQuery('Solar System planets'), true);
  assert.equal(isSpaceAstronomyQuery('Sigiriya rock fortress'), false);

  assert.equal(
    normalizeWikimediaThumbUrl(
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/4/4a/Mercury_in_true_color.jpg/800px-Mercury_in_true_color.jpg'
    ),
    'https://thumb.wikimedia.org/wikipedia/commons/thumb/4/4a/Mercury_in_true_color.jpg/960px-Mercury_in_true_color.jpg'
  );
  assert.equal(
    normalizeWikimediaThumbUrl(
      '//thumb.wikimedia.org/wikipedia/commons/thumb/4/4a/Mercury_in_true_color.jpg/500px-Mercury_in_true_color.jpg'
    ),
    'https://thumb.wikimedia.org/wikipedia/commons/thumb/4/4a/Mercury_in_true_color.jpg/500px-Mercury_in_true_color.jpg'
  );
});

test('getRequestedPhotoCount returns 1 for single-photo requests and 4 for multi-photo requests', () => {
  assert.equal(getRequestedPhotoCount('Sigiriya photo'), 1);
  assert.equal(getRequestedPhotoCount('සීගිරිය පින්තූරයක් දෙන්න'), 1);
  assert.equal(getRequestedPhotoCount('සිංහයා ෆොටෝ එකක් දාන්න'), 1);
  assert.equal(getRequestedPhotoCount('Show me a photo of Mars'), 1);
  assert.equal(getRequestedPhotoCount('Who is Elon Musk?'), 1);

  assert.equal(getRequestedPhotoCount('Show me photos of Mercury'), 4);
  assert.equal(getRequestedPhotoCount('සීගිරිය පින්තූර කිහිපයක් දෙන්න'), 4);
  assert.equal(getRequestedPhotoCount('රෝස මල් ෆොටෝ 4ක් පෙන්වන්න'), 4);
  assert.equal(getRequestedPhotoCount('lion pictures'), 4);
  assert.equal(getRequestedPhotoCount('give me several images of elephants'), 4);
});

test('didAssistantOfferPhoto and isAffirmativePhotoFollowUp handle Hari/Ow/Yes confirmations accurately', () => {
  const siOffer = 'අද කොළඹ උෂ්ණත්වය 30°C වගේ පවතින අතර සවස වැසි ඇති විය හැක.\nමේ ගැන සැබෑ ඡායාරූප බලන්න කැමතිද?';
  const enOffer = 'Sigiriya is an ancient rock fortress in Sri Lanka. Would you like to see real photos of this?';
  const plainReply = 'Today Colombo temperature is 30°C with scattered clouds.';

  assert.equal(didAssistantOfferPhoto(siOffer), true);
  assert.equal(didAssistantOfferPhoto(enOffer), true);
  assert.equal(didAssistantOfferPhoto(plainReply), false);

  assert.equal(isAffirmativePhotoFollowUp('Hari', siOffer), true);
  assert.equal(isAffirmativePhotoFollowUp('හරි', siOffer), true);
  assert.equal(isAffirmativePhotoFollowUp('ඔව්, ඡායාරූප පෙන්වන්න', siOffer), true);
  assert.equal(isAffirmativePhotoFollowUp('Yes please', enOffer), true);
  assert.equal(isAffirmativePhotoFollowUp('Hari', plainReply), false);
  assert.equal(isAffirmativePhotoFollowUp('What is the weather tomorrow?', siOffer), false);

  assert.equal(getFollowUpPhotoCount('Hari', siOffer), 4);
  assert.equal(getFollowUpPhotoCount('Yes', enOffer), 4);
  assert.equal(getFollowUpPhotoCount('Yes one photo', 'Would you like to see a photo?'), 1);
});

test('isStallSearchPromiseReply catches fake Google search stalling promises in Sinhala and English', () => {
  assert.equal(
    isStallSearchPromiseReply(
      'මම දැන්ම කොළඹ කාලගුණ තත්වය සහ වැසි තත්වය ගැන ගූගල් සෙවුමක් කරලා බලන්නම් පොඩ්ඩක් ඉන්නකෝ!'
    ),
    true
  );
  assert.equal(isStallSearchPromiseReply('Let me search Google for the latest weather right now, one moment please!'), true);
  assert.equal(isStallSearchPromiseReply('අද කොළඹ උෂ්ණත්වය 30°C වන අතර සවස වැසි ඇතිවීමේ හැකියාවක් පවතී.'), false);
  assert.equal(isStallSearchPromiseReply('It is currently 30°C in Colombo with light afternoon rain expected.'), false);
});
