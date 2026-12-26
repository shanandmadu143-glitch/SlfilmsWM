import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSystemInstruction,
  classifyCodeRequestIntent,
  classifyWorkspaceIntent,
  countWordsAndChars,
  detectPromptLanguage,
  extractHtmlFromResponse,
  getDirectIdentityReply,
  injectUploadedPhotoAsset,
  isPureProjectDownloadPrompt,
  mapGeminiError,
  mentionsExistingProjectFiles,
  parseStreamingBuildOutput,
} from './codeParser';

test('detectPromptLanguage identifies Sinhala, English, and mixed prompts', () => {
  assert.equal(detectPromptLanguage('Create a modern pricing landing page'), 'en');
  assert.equal(detectPromptLanguage('Create a modern Sinhala Ceylon Tea boutique website'), 'en');
  assert.equal(detectPromptLanguage('මගේ ව්‍යාපාරය සඳහා ලස්සන වෙබ් අඩවියක් හදන්න'), 'si');
  assert.equal(detectPromptLanguage('මේකට contact form එකක් එකතු කරන්න'), 'mixed');
  assert.equal(detectPromptLanguage('Lassana portfolio website ekak hadanna'), 'mixed');
});

test('countWordsAndChars handles Sinhala Unicode and English accurately', () => {
  assert.deepEqual(countWordsAndChars(''), { words: 0, chars: 0 });
  assert.deepEqual(countWordsAndChars('   '), { words: 0, chars: 3 });
  assert.deepEqual(countWordsAndChars('Hello world app'), { words: 3, chars: 15 });
  assert.deepEqual(countWordsAndChars('සිංහල වෙබ් අඩවිය'), { words: 3, chars: 16 });
});

test('extractHtmlFromResponse strips markdown fences and extracts BUILD_PLAN explanation', () => {
  const sample = [
    '<!-- BUILD_PLAN_START -->',
    'Building your Sinhala tea boutique website.',
    '- Responsive hero section with Nuwara Eliya metrics',
    '- Interactive filter buttons and shopping cart modal',
    '<!-- BUILD_PLAN_END -->',
    '',
    '```html',
    '<!DOCTYPE html>',
    '<html lang="si">',
    '<head><title>Test</title></head>',
    '<body><h1>ආයුබෝවන්</h1></body>',
    '</html>',
    '```',
  ].join('\n');

  const result = extractHtmlFromResponse(sample);
  assert.equal(result.isValidHtml, true);
  assert.ok(result.explanation.includes('Building your Sinhala tea boutique website.'));
  assert.ok(result.explanation.includes('Interactive filter buttons'));
  assert.ok(result.html.startsWith('<!DOCTYPE html>'));
  assert.ok(result.html.endsWith('</html>'));
  assert.equal(result.html.includes('```'), false);
});

test('extractHtmlFromResponse extracts BUILD_NOTE comment and handles raw HTML', () => {
  const sample = `<!-- BUILD_NOTE: Added dark blue hero section and working contact form. -->
<!DOCTYPE html>
<html lang="en">
<body><main><h1>Hello</h1></main></body>
</html>`;

  const result = extractHtmlFromResponse(sample);
  assert.equal(result.isValidHtml, true);
  assert.equal(result.summary, 'Added dark blue hero section and working contact form.');
  assert.equal(result.html.includes('BUILD_NOTE'), false);
  assert.ok(result.html.startsWith('<!DOCTYPE html>'));
});

test('parseStreamingBuildOutput tracks live stages and extracts streaming explanation', () => {
  const partial1 = `<!-- BUILD_PLAN_START -->\nමෙම වෙබ් අඩවිය සඳහා මුල් පිටුව සැකසෙමින් පවතී.`;
  const state1 = parseStreamingBuildOutput(partial1, 'si');
  assert.ok(state1.explanationText.includes('මුල් පිටුව සැකසෙමින් පවතී'));
  assert.equal(state1.stages[0].state, 'done');
  assert.equal(state1.stages[1].state, 'active');
  assert.equal(state1.stages[2].state, 'pending');

  const partial2 = `${partial1}\n<!-- BUILD_PLAN_END -->\n<!DOCTYPE html><html><body><div>Hi</div><script>console.log(1)</script>`;
  const state2 = parseStreamingBuildOutput(partial2, 'en');
  assert.equal(state2.stages[1].state, 'done');
  assert.equal(state2.stages[2].state, 'done');
  assert.equal(state2.stages[3].state, 'active');
  assert.equal(state2.stages[4].state, 'pending');
  assert.ok(state2.partialHtml.startsWith('<!DOCTYPE html>'));
});

test('buildSystemInstruction enforces BUILD_PLAN markers and Noto Sans Sinhala guidance', () => {
  const siInstruction = buildSystemInstruction('si', 'si', false);
  assert.ok(siInstruction.includes('BUILD_PLAN_START'));
  assert.ok(siInstruction.includes('Noto Sans Sinhala'));
  assert.ok(siInstruction.includes('<!DOCTYPE html>'));
  assert.ok(siInstruction.includes('Sinhala'));
  assert.ok(siInstruction.includes('PROJECT_MANIFEST'));
  assert.ok(siInstruction.includes('ES2024+'));
  assert.ok(siInstruction.includes('වාසනා'));
  assert.ok(siInstruction.includes('WAYL Ranaweera'));

  const refineInstruction = buildSystemInstruction('en', 'en', true);
  assert.ok(refineInstruction.includes('iterative refinement'));
  assert.ok(refineInstruction.includes('PROJECT_MANIFEST'));
});

test('mapGeminiError translates 403, 429, and network errors into active UI language', () => {
  const err403Si = mapGeminiError(403, 'PERMISSION_DENIED', 'si');
  assert.equal(err403Si.code, 'INVALID_KEY');
  assert.ok(err403Si.message.includes('403'));

  const err429En = mapGeminiError(429, 'RESOURCE_EXHAUSTED', 'en');
  assert.equal(err429En.code, 'RATE_LIMIT');
  assert.ok(err429En.message.includes('429'));

  const errNetEn = mapGeminiError(null, 'Failed to fetch', 'en');
  assert.equal(errNetEn.code, 'NETWORK');
});

test('classifyCodeRequestIntent detects code requests accurately without false positives', () => {
  assert.equal(classifyCodeRequestIntent('Build a coffee shop website', true), 'build_only');
  assert.equal(classifyCodeRequestIntent('මට tea shop website එකක් හදන්න', false), 'build_only');
  assert.equal(classifyCodeRequestIntent('Add a QR code scanner to this app', true), 'build_only');
  assert.equal(classifyCodeRequestIntent('මේකට promo code box එකක් දාන්න', true), 'build_only');

  assert.equal(classifyCodeRequestIntent('code එක දෙන්න', true), 'reveal_only');
  assert.equal(classifyCodeRequestIntent('කේතය පෙන්වන්න', true), 'reveal_only');
  assert.equal(classifyCodeRequestIntent('Show me the HTML code', true), 'reveal_only');
  assert.equal(classifyCodeRequestIntent('code', true), 'reveal_only');

  assert.equal(
    classifyCodeRequestIntent('Build a calculator app and give me the code', true),
    'build_and_show_code'
  );
  assert.equal(
    classifyCodeRequestIntent('portfolio එකක් හදලා code එකත් දෙන්න', true),
    'build_and_show_code'
  );
  assert.equal(classifyCodeRequestIntent('code එක දෙන්න', false), 'build_and_show_code');
});

test('classifyWorkspaceIntent distinguishes photo edits and creations from web app builds', () => {
  assert.equal(
    classifyWorkspaceIntent('මේ photo එක warm sunset විදිහට edit කරන්න', false, true),
    'photo_edit'
  );
  assert.equal(
    classifyWorkspaceIntent('මේකට රන් ඔටුන්නක් සහ අව් කණ්ණාඩි එකතු කරන්න', false, true),
    'photo_edit'
  );
  assert.equal(
    classifyWorkspaceIntent('Make brighter and add birthday text', true, true),
    'photo_edit'
  );
  assert.equal(
    classifyWorkspaceIntent('මේ photo එකට රතු මල් ටිකක් එකතු කරන්න', false, false, true),
    'photo_edit'
  );
  assert.equal(
    classifyWorkspaceIntent('මට ලස්සන sunset sea photo එකක් හදලා දෙන්න', false, false, false),
    'photo_create'
  );
  assert.equal(
    classifyWorkspaceIntent('Create a golden sunset mountain poster image', false, false, false),
    'photo_create'
  );
  assert.equal(
    classifyWorkspaceIntent('මේ photo එක දාලා photography website එකක් හදන්න', false, true),
    'build_only'
  );
  assert.equal(
    classifyWorkspaceIntent('Build a photo editor web app with filters', false, false),
    'build_only'
  );
  assert.equal(classifyWorkspaceIntent('code එක දෙන්න', true, true), 'reveal_code');
});

test('getDirectIdentityReply answers Admin WAYL Ranaweera and AI name වාසනා questions accurately', () => {
  const adminSi = getDirectIdentityReply('Admin කවුද?', 'si');
  assert.ok(adminSi && adminSi.includes('WAYL Ranaweera'));
  assert.ok(adminSi && adminSi.includes('වාසනා'));

  const adminEn = getDirectIdentityReply('Who is the admin?', 'en');
  assert.ok(adminEn && adminEn.includes('WAYL Ranaweera'));
  assert.ok(adminEn && adminEn.includes('වාසනා'));

  const adminSinglish = getDirectIdentityReply('admin kauda?', 'en');
  assert.ok(adminSinglish && adminSinglish.includes('WAYL Ranaweera'));

  const nameSi = getDirectIdentityReply('ඔයාගේ නම මොකක්ද?', 'si');
  assert.ok(nameSi && nameSi.includes('වාසනා'));
  assert.ok(nameSi && nameSi.includes('WAYL Ranaweera'));

  const nameEn = getDirectIdentityReply('What is your name?', 'en');
  assert.ok(nameEn && nameEn.includes('වාසනා'));

  // Build requests mentioning admin should NOT be intercepted as identity_reply
  assert.equal(getDirectIdentityReply('Build an admin dashboard web app', 'en'), null);
  assert.equal(classifyWorkspaceIntent('Build an admin dashboard web app', false, false), 'build_only');
  assert.equal(classifyWorkspaceIntent('Admin කවුද?', false, false), 'identity_reply');
});

test('classifyWorkspaceIntent routes general questions, current info, and greetings to general_chat', () => {
  assert.equal(classifyWorkspaceIntent('ආයුබෝවන් කොහොමද?', false, false), 'general_chat');
  assert.equal(classifyWorkspaceIntent('Hi Wasana, how are you today?', true, false), 'general_chat');
  assert.equal(classifyWorkspaceIntent('ශ්‍රී ලංකාවේ අගනුවර කුමක්ද?', true, false), 'general_chat');
  assert.equal(classifyWorkspaceIntent('What is the latest news about space exploration?', false, false), 'general_chat');
  assert.equal(classifyWorkspaceIntent('අද රත්‍රන් මිල හෝ කාලගුණය ගැන කියන්න', true, false), 'general_chat');
  assert.equal(classifyWorkspaceIntent('මේ photo එකේ තියෙන්නේ මොකක්ද?', false, true), 'general_chat');

  // Website refinement & build prompts still route to build_only
  assert.equal(classifyWorkspaceIntent('Make the hero section dark blue', true, false), 'build_only');
  assert.equal(classifyWorkspaceIntent('මේකට contact form එකක් එකතු කරන්න', true, false), 'build_only');
  assert.equal(classifyWorkspaceIntent('මට ලස්සන portfolio වෙබ් අඩවියක් හදන්න', false, false), 'build_only');
});

test('injectUploadedPhotoAsset replaces UPLOADED_PHOTO placeholder safely', () => {
  const html = '<img src="{{UPLOADED_PHOTO}}" alt="Preview" />';
  const injected = injectUploadedPhotoAsset(html, 'data:image/png;base64,ABC');
  assert.equal(injected, '<img src="data:image/png;base64,ABC" alt="Preview" />');
});

test('classifyWorkspaceIntent launches caram_game for caram keyword without hijacking questions or builds', () => {
  assert.equal(classifyWorkspaceIntent('caram', false, false), 'caram_game');
  assert.equal(classifyWorkspaceIntent('  Caram  ', true, false), 'caram_game');
  assert.equal(classifyWorkspaceIntent('carrom', false, false), 'caram_game');
  assert.equal(classifyWorkspaceIntent('play caram', false, false), 'caram_game');
  assert.equal(classifyWorkspaceIntent('caram ගහන්න', false, false), 'caram_game');

  assert.equal(classifyWorkspaceIntent('What are carrom rules?', false, false), 'general_chat');
  assert.equal(classifyWorkspaceIntent('කැරම් ක්‍රීඩාව ගැන කියන්න', false, false), 'general_chat');
  assert.equal(classifyWorkspaceIntent('Build a carrom game website', false, false), 'build_only');
});

test('extractSocialVideoLink and classifyWorkspaceIntent handle YouTube, Facebook, and TikTok URLs', async () => {
  const { extractSocialVideoLink } = await import('./codeParser');

  const yt = extractSocialVideoLink('https://www.youtube.com/watch?v=jNQXAC9IVRw');
  assert.equal(yt?.platform, 'youtube');
  assert.equal(yt?.videoId, 'jNQXAC9IVRw');

  const ytShort = extractSocialVideoLink('play this https://youtu.be/jNQXAC9IVRw?t=2');
  assert.equal(ytShort?.platform, 'youtube');
  assert.equal(ytShort?.videoId, 'jNQXAC9IVRw');

  const fb = extractSocialVideoLink('https://www.facebook.com/watch/?v=10153231379946729');
  assert.equal(fb?.platform, 'facebook');

  const fbReel = extractSocialVideoLink('https://fb.watch/abc123XYZ/');
  assert.equal(fbReel?.platform, 'facebook');

  const tt = extractSocialVideoLink('download https://www.tiktok.com/@scout2015/video/6718335390845095173');
  assert.equal(tt?.platform, 'tiktok');

  assert.equal(
    classifyWorkspaceIntent('https://www.tiktok.com/@scout2015/video/6718335390845095173', false, false),
    'video_fetch'
  );
  assert.equal(
    classifyWorkspaceIntent('මේ video එක download කරන්න https://www.facebook.com/watch/?v=10153231379946729', false, false),
    'video_fetch'
  );
  assert.equal(
    classifyWorkspaceIntent('Build a landing page website featuring https://www.youtube.com/watch?v=jNQXAC9IVRw', false, false),
    'build_only'
  );
});

test('classifyWorkspaceIntent handles calculator, qr admin, web call, and project file edits', () => {
  assert.equal(classifyWorkspaceIntent('calculater', false, false), 'calculator_app');
  assert.equal(classifyWorkspaceIntent('cal', true, false), 'calculator_app');
  assert.equal(classifyWorkspaceIntent('calculator', false, false), 'calculator_app');
  assert.equal(classifyWorkspaceIntent('Build a scientific calculator web app', false, false), 'build_only');

  assert.equal(classifyWorkspaceIntent('qr admin', false, false), 'qr_admin_app');
  assert.equal(classifyWorkspaceIntent('Qr admin', true, false), 'qr_admin_app');
  assert.equal(classifyWorkspaceIntent('Build a QR admin dashboard website', false, false), 'build_only');

  assert.equal(classifyWorkspaceIntent('0771234567', false, false), 'web_call');
  assert.equal(classifyWorkspaceIntent('071 456 7890', false, false), 'web_call');
  assert.equal(classifyWorkspaceIntent('call 0769876543', false, false), 'web_call');
  assert.equal(classifyWorkspaceIntent('Build a site with phone 0771234567', false, false), 'build_only');

  assert.equal(
    classifyWorkspaceIntent('Header color එක නිල් පාට කරන්න', false, false, false, true),
    'files_edit'
  );
});

test('needsLiveLocationContext detects location, local time, and shopping price queries', async () => {
  const { needsLiveLocationContext } = await import('./codeParser');
  assert.equal(needsLiveLocationContext('මම දැන් ඉන්නේ කොහෙද?'), true);
  assert.equal(needsLiveLocationContext('Where am I right now?'), true);
  assert.equal(needsLiveLocationContext('Samsung A55 මිල ගණන් කියන්න'), true);
  assert.equal(needsLiveLocationContext('Where can I buy a laptop near me?'), true);
  assert.equal(needsLiveLocationContext('මේ item එක කොහෙන්ද ගන්න පුළුවන්?'), true);
  assert.equal(needsLiveLocationContext('What is photosynthesis?'), false);
});

test('isPureProjectDownloadPrompt and mentionsExistingProjectFiles avoid video/photo/shortcut hijacks', () => {
  assert.equal(isPureProjectDownloadPrompt('download zip', true, false), true);
  assert.equal(isPureProjectDownloadPrompt('give me the full code', true, false), true);
  assert.equal(isPureProjectDownloadPrompt('change color and download zip', true, false), false);
  assert.equal(
    isPureProjectDownloadPrompt('download https://youtu.be/jNQXAC9IVRw', true, false),
    false
  );
  assert.equal(isPureProjectDownloadPrompt('download photo', true, true), false);

  assert.equal(mentionsExistingProjectFiles('Update styles.css header color', true, false), true);
  assert.equal(
    mentionsExistingProjectFiles('download https://www.tiktok.com/@user/video/12345', true, false),
    false
  );
  assert.equal(mentionsExistingProjectFiles('cal', true, false), false);
});

test('resolveFreeModelForTask selects specialized free models automatically', async () => {
  const { resolveFreeModelForTask, FREE_MODEL_CATALOG } = await import('./modelRouter');
  assert.ok(FREE_MODEL_CATALOG.some((m) => m.id === 'auto'));
  assert.equal(resolveFreeModelForTask('auto', 'web_build'), 'gemini-4-hydrogen');
  assert.equal(resolveFreeModelForTask('auto', 'files_edit'), 'gemini-4-hydrogen');
  assert.equal(resolveFreeModelForTask('auto', 'photo_edit'), 'gemini-4-hydrogen');
  assert.equal(resolveFreeModelForTask('auto', 'chat_search'), 'gemini-3.5-flash-lite');
  assert.equal(resolveFreeModelForTask('auto', 'video_extract'), 'gemini-3.5-flash-lite');
  assert.equal(resolveFreeModelForTask('auto', 'voice_transcribe'), 'gemini-3.5-transcribe');
  assert.equal(resolveFreeModelForTask('gemini-3.5-flash-lite', 'web_build'), 'gemini-3.5-flash-lite');
});

test('buildLocalTimeSnapshot returns valid formatted date, time, and timezone', async () => {
  const { buildLocalTimeSnapshot } = await import('./deviceContext');
  const snap = buildLocalTimeSnapshot();
  assert.ok(snap.timeZone.length > 0);
  assert.ok(/^\d{4}-\d{2}-\d{2}$/.test(snap.dateIso));
  assert.ok(snap.timeLabel.length > 0);
});

test('needsGpsLocationLookup and needsWebSearchGrounding optimize chat latency accurately', async () => {
  const { needsGpsLocationLookup, needsWebSearchGrounding } = await import('./codeParser');

  // Time queries use fast Intl.DateTimeFormat without stalling on GPS hardware
  assert.equal(needsGpsLocationLookup('දැන් වෙලාව කීයද?'), false);
  assert.equal(needsGpsLocationLookup('What time is it right now?'), false);
  assert.equal(needsGpsLocationLookup('මම දැන් ඉන්නේ කොහෙද?'), true);
  assert.equal(needsGpsLocationLookup('Where am I right now?'), true);

  // Casual greetings and creative chats skip slow Google Search grounding
  assert.equal(needsWebSearchGrounding('ආයුබෝවන් කොහොමද?'), false);
  assert.equal(needsWebSearchGrounding('Hi Wasana, how are you?'), false);
  assert.equal(needsWebSearchGrounding('Write a short Sinhala poem about rain'), false);

  // Live prices, weather, news, and location queries enable Google Search grounding
  assert.equal(needsWebSearchGrounding('Samsung A55 මිල කීයද?'), true);
  assert.equal(needsWebSearchGrounding('What is the USD to LKR rate today?'), true);
  assert.equal(needsWebSearchGrounding('Colombo weather today'), true);
  assert.equal(needsWebSearchGrounding('Latest cricket match score'), true);
  assert.equal(needsWebSearchGrounding('කොළඹ කාලගුණ තත්වය සහ වැසි තත්වය'), true);
  assert.equal(needsWebSearchGrounding('අද පෙට්‍රල් මිල කීයද?'), true);
  assert.equal(needsWebSearchGrounding('Colombo rainfall forecast now'), true);
});

test('note command parsers & classifyWorkspaceIntent handle save, list all, delete all, delete one, and deep general Q&A accurately', async () => {
  const {
    parseSaveNoteCommand,
    isNoteAllListCommand,
    isNoteDeleteAllCommand,
    isNoteDeleteOneCommand,
  } = await import('./codeParser');

  const savedSi = parseSaveNoteCommand('හෙට උදේ 9ට බැංකු යන්න තියෙනවා note');
  assert.ok(savedSi);
  assert.equal(savedSi?.content, 'හෙට උදේ 9ට බැංකු යන්න තියෙනවා');
  assert.equal(classifyWorkspaceIntent('හෙට උදේ 9ට බැංකු යන්න තියෙනවා note', false, false), 'note_save');

  const savedEn = parseSaveNoteCommand('Car number WP CAB-8899 note.');
  assert.ok(savedEn);
  assert.equal(savedEn?.content, 'Car number WP CAB-8899');
  assert.equal(classifyWorkspaceIntent('Car number WP CAB-8899 note.', true, false), 'note_save');

  // Negative cases: questions about "note" or building a notes app should NOT save a note
  assert.equal(parseSaveNoteCommand('What is a promissory note?'), null);
  assert.equal(parseSaveNoteCommand('Build a notes website with dark mode'), null);
  assert.equal(classifyWorkspaceIntent('Build a notes website with dark mode', false, false), 'build_only');

  // List all notes
  assert.equal(isNoteAllListCommand('note all'), true);
  assert.equal(isNoteAllListCommand('all note'), true);
  assert.equal(classifyWorkspaceIntent('note all', true, false), 'note_list_all');
  assert.equal(classifyWorkspaceIntent('all note', false, false), 'note_list_all');

  // Delete all notes
  assert.equal(isNoteDeleteAllCommand('all note delete'), true);
  assert.equal(isNoteDeleteAllCommand('note delete'), true);
  assert.equal(classifyWorkspaceIntent('all note delete', false, false), 'note_delete_all');
  assert.equal(classifyWorkspaceIntent('note delete', true, false), 'note_delete_all');

  // Single note delete ("one note" / "1 note")
  assert.equal(isNoteDeleteOneCommand('one note'), true);
  assert.equal(isNoteDeleteOneCommand('1 note'), true);
  assert.equal(isNoteDeleteAllCommand('one note'), false);
  assert.equal(isNoteDeleteAllCommand('delete 1 note'), false);
  assert.equal(classifyWorkspaceIntent('one note', false, false), 'note_delete_one');
  assert.equal(classifyWorkspaceIntent('1 note', true, false), 'note_delete_one');

  // Everyday creative/advice/cooking prompts using "හදන්න" / "make" / "create" must go to general_chat, NOT HTML web builder
  assert.equal(classifyWorkspaceIntent('මට අද රෑට රස කොත්තු හදන්න කියලා දෙන්න', false, false), 'general_chat');
  assert.equal(classifyWorkspaceIntent('මට හොඳ කවියක් හදන්න', false, false), 'general_chat');
  assert.equal(classifyWorkspaceIntent('Make a healthy weekly study plan for me', false, false), 'general_chat');
  assert.equal(classifyWorkspaceIntent('Create a 3-day trip itinerary for Kandy', false, false), 'general_chat');
});

test('TikTok and Facebook launch prompts route cleanly without hijacking video links or app builds', async () => {
  const { isTiktokLaunchPrompt, isFacebookLaunchPrompt } = await import('./codeParser');

  assert.equal(isTiktokLaunchPrompt('tiktok'), true);
  assert.equal(isTiktokLaunchPrompt('Tiktok'), true);
  assert.equal(isTiktokLaunchPrompt('tik tok'), true);
  assert.equal(isTiktokLaunchPrompt('tiktok login'), true);
  assert.equal(isTiktokLaunchPrompt('tiktok loging'), true);
  assert.equal(isTiktokLaunchPrompt('tiktok පෙන්නන්න'), true);
  assert.equal(isTiktokLaunchPrompt('tiktok පෙන්වන්න'), true);
  assert.equal(isTiktokLaunchPrompt('ටික්ටොක් පෙන්නන්න'), true);
  assert.equal(classifyWorkspaceIntent('tiktok', false, false), 'tiktok_app');
  assert.equal(classifyWorkspaceIntent('Tiktok', true, false), 'tiktok_app');
  assert.equal(classifyWorkspaceIntent('tiktok පෙන්නන්න', false, false), 'tiktok_app');
  assert.equal(isTiktokLaunchPrompt('https://www.tiktok.com/@scout2015/video/6718335390845095173'), false);
  assert.equal(
    classifyWorkspaceIntent('https://www.tiktok.com/@scout2015/video/6718335390845095173', false, false),
    'video_fetch'
  );
  assert.equal(isTiktokLaunchPrompt('Build a TikTok clone website'), false);
  assert.equal(classifyWorkspaceIntent('Build a TikTok clone website', false, false), 'build_only');

  assert.equal(isFacebookLaunchPrompt('facebook'), true);
  assert.equal(isFacebookLaunchPrompt('Facebook'), true);
  assert.equal(isFacebookLaunchPrompt('facebook login'), true);
  assert.equal(isFacebookLaunchPrompt('facebool'), true);
  assert.equal(isFacebookLaunchPrompt('facebook පෙන්නන්න'), true);
  assert.equal(isFacebookLaunchPrompt('fb පෙන්නන්න'), true);
  assert.equal(isFacebookLaunchPrompt('ෆේස්බුක් පෙන්වන්න'), true);
  assert.equal(classifyWorkspaceIntent('facebook', false, false), 'facebook_app');
  assert.equal(classifyWorkspaceIntent('Facebook', true, false), 'facebook_app');
  assert.equal(classifyWorkspaceIntent('facebook පෙන්නන්න', false, false), 'facebook_app');
  assert.equal(isFacebookLaunchPrompt('https://www.facebook.com/watch/?v=10153231379946729'), false);
  assert.equal(
    classifyWorkspaceIntent('https://www.facebook.com/watch/?v=10153231379946729', false, false),
    'video_fetch'
  );
  assert.equal(isFacebookLaunchPrompt('Create a Facebook community dashboard app'), false);
  assert.equal(classifyWorkspaceIntent('Create a Facebook community dashboard app', false, false), 'build_only');
});

test('call log and friend/contact commands route accurately without false positives', async () => {
  const { isCallLogCommand, isFriendContactCommand } = await import('./codeParser');

  assert.equal(isCallLogCommand('call log'), true);
  assert.equal(isCallLogCommand('show my call log'), true);
  assert.equal(classifyWorkspaceIntent('call log', false, false), 'call_log');
  assert.equal(isCallLogCommand('Build a call log web app'), false);
  assert.equal(classifyWorkspaceIntent('Build a call log web app', false, false), 'build_only');

  assert.equal(isFriendContactCommand('friend'), true);
  assert.equal(isFriendContactCommand('friends'), true);
  assert.equal(isFriendContactCommand('contact'), true);
  assert.equal(isFriendContactCommand('contacts'), true);
  assert.equal(isFriendContactCommand('මිතුරන්'), true);
  assert.equal(classifyWorkspaceIntent('friend', false, false), 'friend_contacts');
  assert.equal(classifyWorkspaceIntent('contact', false, false), 'friend_contacts');
  assert.equal(isFriendContactCommand('Build a contact form website'), false);
  assert.equal(classifyWorkspaceIntent('Build a contact form website', false, false), 'build_only');
});

test('classifyWorkspaceIntent routes attached general/code files across chat, build, and edit', () => {
  // Questions / summaries about attached files -> general_chat
  assert.equal(
    classifyWorkspaceIntent('Summarize the key points from this report', false, false, false, true),
    'general_chat'
  );
  assert.equal(
    classifyWorkspaceIntent('මේ file එකේ තියෙන දේවල් පැහැදිලි කරන්න', false, false, false, true),
    'general_chat'
  );

  // Building a new web app/site using attached files -> build_only / build_and_show_code
  assert.equal(
    classifyWorkspaceIntent('Build a pricing dashboard website using this CSV file', false, false, false, true),
    'build_only'
  );
  assert.equal(
    classifyWorkspaceIntent(
      'Create a portfolio web app from these files and give me the code',
      false,
      false,
      false,
      true
    ),
    'build_and_show_code'
  );

  // Modifying / updating / zipping attached code files -> files_edit
  assert.equal(
    classifyWorkspaceIntent('Header color එක නිල් පාට කරලා වෙනස් කරන්න', false, false, false, true),
    'files_edit'
  );
  assert.equal(
    classifyWorkspaceIntent('Update styles.css to dark mode and give me zip', false, false, false, true),
    'files_edit'
  );
});

test('isSpeakAloudRequestPrompt, repair tips extraction, and forceSinhalaExplanation work accurately', async () => {
  const { isSpeakAloudRequestPrompt, buildSystemInstruction } = await import('./codeParser');

  assert.equal(isSpeakAloudRequestPrompt('මේක ඇහෙන්න කියන්න'), true);
  assert.equal(isSpeakAloudRequestPrompt('විස්තර කියවන්න'), true);
  assert.equal(isSpeakAloudRequestPrompt('please read this aloud'), true);
  assert.equal(isSpeakAloudRequestPrompt('Build a dark coffee shop website'), false);

  const built = extractHtmlFromResponse(`<!-- BUILD_PLAN_START -->
ඔබේ අලුත් වෙබ් අඩවිය සූදානම්!
<!-- BUILD_PLAN_END -->
<!-- REPAIR_TIPS_START -->
- Add mobile menu animations
- Optimize hero images
<!-- REPAIR_TIPS_END -->
<!DOCTYPE html><html><head><title>App</title></head><body><h1>Hi</h1></body></html>`);

  assert.equal(built.explanation, 'ඔබේ අලුත් වෙබ් අඩවිය සූදානම්!');
  assert.deepEqual(built.repairSuggestions, [
    'Add mobile menu animations',
    'Optimize hero images',
  ]);
  assert.equal(built.isValidHtml, true);

  const siInstr = buildSystemInstruction('en', 'en', false, false, true);
  assert.match(siInstr, /explanation in Sinhala \(සිංහල\)/);
});

test('isStoryRequestPrompt and classifyWorkspaceIntent route stories to story_drama without hijacking website builds', async () => {
  const { isStoryRequestPrompt } = await import('./codeParser');

  assert.equal(isStoryRequestPrompt('මට ලස්සන ළමා කතන්දරයක් හදන්න'), true);
  assert.equal(isStoryRequestPrompt('පූසා සහ හාවා ගැන කෙටි කතාවක් ලියන්න'), true);
  assert.equal(isStoryRequestPrompt('Write a short bedtime story about a brave firefly'), true);
  assert.equal(isStoryRequestPrompt('lassana keti kathawak hadanna'), true);

  assert.equal(classifyWorkspaceIntent('මට ලස්සන ළමා කතන්දරයක් හදන්න', false, false), 'story_drama');
  assert.equal(classifyWorkspaceIntent('Write a short story with 3 characters', true, false), 'story_drama');

  // Building a story website/app must still route to build_only
  assert.equal(isStoryRequestPrompt('Build a children storybook website with animations'), false);
  assert.equal(
    classifyWorkspaceIntent('Build a children storybook website with animations', false, false),
    'build_only'
  );
});

test('extractTrailingPhotoPrompt routes prompts ending with photo/image/picture/ෆොටෝ to photo_create', async () => {
  const { extractTrailingPhotoPrompt } = await import('./codeParser');

  assert.equal(
    extractTrailingPhotoPrompt('golden sunset over Sigiriya rock photo'),
    'golden sunset over Sigiriya rock'
  );
  assert.equal(
    extractTrailingPhotoPrompt('සඳ එළියේ ගාලු කොටුව ෆොටෝ'),
    'සඳ එළියේ ගාලු කොටුව'
  );
  assert.equal(
    extractTrailingPhotoPrompt('cute orange kitten on a book picture!'),
    'cute orange kitten on a book'
  );
  assert.equal(
    extractTrailingPhotoPrompt('හඳ එළියේ නෙළුම් මල ඡායාරූපය'),
    'හඳ එළියේ නෙළුම් මල'
  );
  assert.equal(
    classifyWorkspaceIntent('golden sunset ocean lighthouse photo', false, false),
    'general_chat'
  );
  assert.equal(
    classifyWorkspaceIntent('වනාන්තරයේ ලස්සන දිය ඇල්ලක් photo', false, false),
    'general_chat'
  );
  assert.equal(
    classifyWorkspaceIntent('Generate a golden sunset ocean lighthouse photo', false, false),
    'photo_create'
  );
  assert.equal(
    classifyWorkspaceIntent('වනාන්තරයේ ලස්සන දිය ඇල්ලක AI ෆොටෝ එකක් හදන්න', false, false),
    'photo_create'
  );

  // Exclusions: Google Photos, URLs, build requests, info questions, bare noun
  assert.equal(extractTrailingPhotoPrompt('google photos'), null);
  assert.equal(extractTrailingPhotoPrompt('my google photo'), null);
  assert.equal(extractTrailingPhotoPrompt('photo'), null);
  assert.equal(extractTrailingPhotoPrompt('https://example.com/test photo'), null);
  assert.equal(extractTrailingPhotoPrompt('build a website photo'), null);
  assert.equal(extractTrailingPhotoPrompt('Sigiriya details photo'), null);
  assert.equal(extractTrailingPhotoPrompt('සීගිරිය විස්තර photo'), null);
  assert.equal(classifyWorkspaceIntent('google photos', false, false), 'google_photos');
  assert.equal(classifyWorkspaceIntent('Sigiriya details photo', false, false), 'general_chat');
});
