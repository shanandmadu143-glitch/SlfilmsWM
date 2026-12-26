import type {
  ApiErrorInfo,
  BuildStage,
  DetectedPromptLanguage,
  Language,
  SocialVideoPlatform,
  StreamingBuildState,
} from '../types/builder';
import { isAboutThisAppDiscussion, isPromptRequestForAiStudio } from './appAdvisor';
import { parseWebBrowserPrompt } from './browserHelpers';
import { parseLiveIptvPrompt } from './iptvHelpers';
import { isSriLankaLotteryPrompt } from './lotteryHelpers';
import { parseLiveMatchPrompt } from './matchHelpers';

export interface ExtractedGeneration {
  html: string;
  summary: string;
  explanation: string;
  isValidHtml: boolean;
  repairSuggestions?: string[];
}

/**
 * Detects whether a user prompt is predominantly Sinhala, English, or mixed/Singlish.
 */
export function detectPromptLanguage(prompt: string): DetectedPromptLanguage {
  const trimmed = prompt.trim();
  if (!trimmed) return 'en';

  const sinhalaMatches = trimmed.match(/[\u0D80-\u0DFF]/g) ?? [];
  const latinMatches = trimmed.match(/[A-Za-z]/g) ?? [];

  const sinhalaCount = sinhalaMatches.length;
  const latinCount = latinMatches.length;

  if (sinhalaCount > 0 && latinCount > 0) {
    return sinhalaCount >= 4 ? 'mixed' : 'en';
  }
  if (sinhalaCount > 0) {
    return 'si';
  }

  const singlishPattern = /\b(ekak|hadanna|karanna|danna|meeka|mage|ape|lassana|honda|wenna|ekathu)\b/i;
  if (singlishPattern.test(trimmed)) {
    return 'mixed';
  }

  return 'en';
}

/**
 * Counts characters and whitespace-separated words accurately for Sinhala and English.
 */
export function countWordsAndChars(text: string): { words: number; chars: number } {
  const chars = text.length;
  const trimmed = text.trim();
  if (!trimmed) {
    return { words: 0, chars };
  }
  const words = trimmed.split(/\s+/).filter(Boolean).length;
  return { words, chars };
}

export type CodeRequestIntent = 'build_only' | 'build_and_show_code' | 'reveal_only';

/**
 * Classifies whether the user prompt explicitly requests viewing/receiving source code,
 * distinguishing pure "give me the code" requests from build/refinement prompts.
 */
export function classifyCodeRequestIntent(
  prompt: string,
  hasExistingApp: boolean
): CodeRequestIntent {
  const trimmed = (prompt ?? '').trim();
  if (!trimmed) return 'build_only';

  // Strip domain nouns like "QR code", "promo code", "zip code" before checking for source code intent
  const cleaned = trimmed
    .toLowerCase()
    .replace(
      /\b(qr|bar|zip|postal|promo|coupon|discount|pin|pass|access|country|area|secret|hex|color|colour|verification|otp|embed|short)\s*code\b/gi,
      ' '
    );

  const asksForCode =
    /\b(source\s*code|html\s*code|full\s*code|raw\s*code|show\s+(?:me\s+)?(?:the\s+)?code|give\s+(?:me\s+)?(?:the\s+)?code|get\s+(?:the\s+)?code|view\s+(?:the\s+)?code|see\s+(?:the\s+)?code|open\s+(?:the\s+)?code|copy\s+(?:the\s+)?code|download\s+(?:the\s+)?(?:html|code)|export\s+(?:the\s+)?(?:html|code)|code\s+(?:please|eka|ekak|one|ona|oneh|denna|pennanna|balanna|ganna|ewanna)|html\s+(?:eka|denna|pennanna))\b/i.test(
      cleaned
    ) ||
    /^(?:code|html\s*code|source\s*code|කේතය|කේත)$/i.test(cleaned.trim()) ||
    /(?:කේතය|කේත|code\s*එක|code\s*ටික|html\s*එක|සෝස්)/i.test(cleaned);

  if (!asksForCode) {
    return 'build_only';
  }

  const hasBuildOrModifyVerb =
    /\b(build|create|make|generate|design|develop|add|change|update|modify|edit|fix|remove|replace|style|redesign|convert|turn\s+into|website|web\s*app|landing\s*page|calculator|quiz|portfolio|dashboard|form)\b/i.test(
      cleaned
    ) ||
    /(?:හදන්න|හදලා|සාදන්න|සාදා|නිර්මාණය|වෙනස්|එකතු|අයින්|ලස්සන\s*කර|වෙබ්\s*අඩවිය|ඇප්)/i.test(
      cleaned
    ) ||
    /\b(hadanna|hadala|karanna|ekathu|wenas|aluth)\b/i.test(cleaned);

  if (hasExistingApp && !hasBuildOrModifyVerb) {
    return 'reveal_only';
  }

  return 'build_and_show_code';
}

export const AI_NAME_SI = 'වාසනා';
export const AI_NAME_EN = 'Wasana';
export const ADMIN_NAME = 'WAYL Ranaweera';
export const CARAM_GAME_URL = 'https://carrom-pro-board-legend.ai.studio/';
export const CALCULATOR_APP_URL = 'https://shanandmadu143-glitch.github.io/MW-CCalculator-/';
export const QR_ADMIN_APP_URL = 'https://shanandmadu143-glitch.github.io/QR-To-Bin-Card/';
export const TIKTOK_LOGIN_URL = '/ext-frame/tiktok/';
export const FACEBOOK_APP_URL = '/ext-frame/facebook/';

export type WorkspacePromptIntent =
  | 'caram_game'
  | 'calculator_app'
  | 'qr_admin_app'
  | 'tiktok_app'
  | 'facebook_app'
  | 'call_log'
  | 'friend_contacts'
  | 'web_call'
  | 'note_save'
  | 'note_list_all'
  | 'note_delete_all'
  | 'note_delete_one'
  | 'files_edit'
  | 'video_fetch'
  | 'video_search'
  | 'film_search'
  | 'reveal_code'
  | 'photo_edit'
  | 'photo_create'
  | 'story_drama'
  | 'song_fetch'
  | 'google_photos'
  | 'sri_lanka_news'
  | 'sri_lanka_lottery'
  | 'site_videos'
  | 'live_iptv'
  | 'live_match'
  | 'web_browser'
  | 'identity_reply'
  | 'general_chat'
  | 'build_and_show_code'
  | 'build_only';

export const VOICE_PERSONAS: Array<{
  id: 'Zephyr' | 'Kore' | 'Puck' | 'Charon' | 'Fenrir';
  labelEn: string;
  labelSi: string;
  defaultStyle: string;
}> = [
  {
    id: 'Zephyr',
    labelEn: 'Zephyr · Sweet Girl',
    labelSi: 'Zephyr · සුරතල් ගැහැණු',
    defaultStyle: 'Warm, cheerful, expressive young female voice with clear natural Sri Lankan Sinhala intonation.',
  },
  {
    id: 'Kore',
    labelEn: 'Kore · Calm Female',
    labelSi: 'Kore · මෘදු ගැහැණු',
    defaultStyle: 'Gentle, soothing, caring female storyteller voice with smooth dramatic pacing.',
  },
  {
    id: 'Puck',
    labelEn: 'Puck · Youth / Boy',
    labelSi: 'Puck · ළමා / තරුණ',
    defaultStyle: 'Playful, energetic, curious youthful voice with bright cheerful expression.',
  },
  {
    id: 'Charon',
    labelEn: 'Charon · Deep Male',
    labelSi: 'Charon · ගැඹුරු පිරිමි',
    defaultStyle: 'Deep, calm, authoritative elder or wise male voice with thoughtful gravity.',
  },
  {
    id: 'Fenrir',
    labelEn: 'Fenrir · Bold Male',
    labelSi: 'Fenrir · දැඩි පිරිමි',
    defaultStyle: 'Strong, expressive, dramatic male character voice with dynamic emotional range.',
  },
];

export interface DetectedSocialVideoLink {
  url: string;
  platform: SocialVideoPlatform;
  videoId?: string;
}

/**
 * Extracts a YouTube, Facebook, or TikTok video URL from a user prompt.
 */
export function extractSocialVideoLink(prompt: string): DetectedSocialVideoLink | null {
  const trimmed = (prompt ?? '').trim();
  if (!trimmed) return null;

  const urlMatch = trimmed.match(
    /(?:https?:\/\/)?(?:www\.|m\.|mbasic\.|web\.|music\.|vm\.|vt\.)?(?:youtube\.com\/[^\s<>"']+|youtu\.be\/[^\s<>"']+|facebook\.com\/[^\s<>"']+|fb\.watch\/[^\s<>"']+|tiktok\.com\/[^\s<>"']+)/i
  );
  if (!urlMatch) return null;

  const raw = urlMatch[0].replace(/[),.!?;:'"]+$/, '');
  const normalized = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;

  let parsed: URL;
  try {
    parsed = new URL(normalized);
  } catch {
    return null;
  }

  const host = parsed.hostname.toLowerCase().replace(/^www\./, '');

  // YouTube
  if (
    host === 'youtu.be' ||
    host === 'youtube.com' ||
    host === 'm.youtube.com' ||
    host === 'music.youtube.com' ||
    host === 'youtube-nocookie.com'
  ) {
    let videoId: string | undefined;
    if (host === 'youtu.be') {
      videoId = parsed.pathname.split('/').filter(Boolean)[0];
    } else if (parsed.searchParams.get('v')) {
      videoId = parsed.searchParams.get('v') ?? undefined;
    } else {
      const pathMatch = parsed.pathname.match(/^\/(?:shorts|embed|live|v)\/([A-Za-z0-9_-]{6,})/);
      videoId = pathMatch?.[1];
    }
    if (videoId && /^[A-Za-z0-9_-]{6,}$/.test(videoId)) {
      return { url: parsed.toString(), platform: 'youtube', videoId };
    }
    if (parsed.pathname.length > 1) {
      return { url: parsed.toString(), platform: 'youtube' };
    }
    return null;
  }

  // TikTok
  if (
    host === 'tiktok.com' ||
    host === 'm.tiktok.com' ||
    host === 'vm.tiktok.com' ||
    host === 'vt.tiktok.com'
  ) {
    if (parsed.pathname.length > 1) {
      return { url: parsed.toString(), platform: 'tiktok' };
    }
    return null;
  }

  // Facebook
  if (
    host === 'fb.watch' ||
    host === 'facebook.com' ||
    host === 'm.facebook.com' ||
    host === 'mbasic.facebook.com' ||
    host === 'web.facebook.com'
  ) {
    const hasVideoPath =
      host === 'fb.watch' ||
      /\/(?:watch|videos?|reel|share\/[vr])\b/i.test(parsed.pathname) ||
      Boolean(parsed.searchParams.get('v'));
    if (hasVideoPath) {
      return { url: parsed.toString(), platform: 'facebook' };
    }
  }

  return null;
}

/**
 * Detects whether the user typed "caram" (or a direct launch phrase like "open/play caram")
 * while avoiding hijacking general knowledge questions or build requests.
 */
export function isCaramLaunchPrompt(prompt: string): boolean {
  const trimmed = (prompt ?? '').trim();
  if (!trimmed) return false;
  const lower = trimmed.toLowerCase();

  // Exact keyword or standalone launch ("caram", "carrom", "කැරම්")
  if (/^(?:caram|carrom|කැරම්)[!.?\s]*$/i.test(trimmed)) {
    return true;
  }

  // Do not hijack questions about carrom or requests to build a new carrom app/site
  const isQuestionOrBuild =
    /\b(what|who|where|when|why|how|rules?|history|size|build|create|make|generate|design|develop|website|web\s*app|html|css|code|explain|tell)\b/i.test(
      lower
    ) ||
    /(?:මොකක්ද|කවුද|නීති|විස්තර|හදන්න|හදලා|සාදන්න|වෙබ්\s*අඩවිය|ඇප්|ගැන\s*කියන්න)/i.test(
      trimmed
    ) ||
    /\b(hadanna|hadala|sadanna|monawada|gana)\b/i.test(lower);

  if (isQuestionOrBuild) {
    return false;
  }

  return (
    /\b(?:open|play|start|launch|go\s+to|load|show)\s+(?:the\s+)?(?:caram|carrom)(?:\s+(?:game|board|app|link))?\b/i.test(
      lower
    ) ||
    /\b(?:caram|carrom)\s+(?:game|board|app|yanna|gahanna|play|open|ekata)\b/i.test(lower) ||
    /(?:caram|carrom|කැරම්)\s*(?:එකට\s*යන්න|යන්න|සෙල්ලම්|ගහන්න|දාන්න|විවෘත)/i.test(trimmed)
  );
}

/**
 * Detects "calculater", "calculator", or "cal" launch shortcuts without hijacking
 * requests like "build a scientific calculator web app".
 */
export function isCalculatorLaunchPrompt(prompt: string): boolean {
  const trimmed = (prompt ?? '').trim();
  if (!trimmed) return false;
  const lower = trimmed.toLowerCase();

  if (/^(?:calculater|calculator|cal)[!.?\s]*$/i.test(trimmed)) {
    return true;
  }

  const isQuestionOrBuild =
    /\b(what|who|where|when|why|how|build|create|make|generate|design|develop|website|web\s*app|html|css|code|explain|tell|bmi|scientific|mortgage|loan|calorie)\b/i.test(
      lower
    ) ||
    /(?:මොකක්ද|විස්තර|හදන්න|හදලා|සාදන්න|වෙබ්\s*අඩවිය|ඇප්|ගැන)/i.test(trimmed) ||
    /\b(hadanna|hadala|sadanna|gana)\b/i.test(lower);

  if (isQuestionOrBuild) {
    return false;
  }

  return (
    /\b(?:open|start|launch|go\s+to|load|show)\s+(?:the\s+)?(?:calculater|calculator|cal)(?:\s+(?:app|tool|link))?\b/i.test(
      lower
    ) ||
    /\b(?:calculater|calculator|cal)\s+(?:eka|ekata|open|yanna|danna)\b/i.test(lower) ||
    /(?:calculater|calculator|cal|කැල්කියුලේටර්)\s*(?:එකට\s*යන්න|එක|යන්න|දාන්න|විවෘත)/i.test(
      trimmed
    )
  );
}

/**
 * Detects "qr admin" / "Qr admin" launch shortcuts without hijacking
 * requests like "build a QR admin dashboard website".
 */
export function isQrAdminLaunchPrompt(prompt: string): boolean {
  const trimmed = (prompt ?? '').trim();
  if (!trimmed) return false;
  const lower = trimmed.toLowerCase();

  if (/^(?:qr[\s_-]*admin)[!.?\s]*$/i.test(trimmed)) {
    return true;
  }

  const isQuestionOrBuild =
    /\b(what|who|where|when|why|how|build|create|make|generate|design|develop|website|web\s*app|html|css|code|explain|tell|dashboard)\b/i.test(
      lower
    ) ||
    /(?:මොකක්ද|විස්තර|හදන්න|හදලා|සාදන්න|වෙබ්\s*අඩවිය|ඇප්|ගැන)/i.test(trimmed) ||
    /\b(hadanna|hadala|sadanna|gana)\b/i.test(lower);

  if (isQuestionOrBuild) {
    return false;
  }

  return (
    /\b(?:open|start|launch|go\s+to|load|show)\s+(?:the\s+)?qr[\s_-]*admin(?:\s+(?:app|panel|link))?\b/i.test(
      lower
    ) ||
    /\bqr[\s_-]*admin\s+(?:eka|ekata|open|yanna|danna)\b/i.test(lower) ||
    /(?:qr[\s_-]*admin)\s*(?:එකට\s*යන්න|එක|යන්න|දාන්න|විවෘත)/i.test(trimmed)
  );
}

/**
 * Detects "tiktok" / "Tiktok" full-screen login launch commands without hijacking
 * TikTok video URLs or requests to build a TikTok-like website/app.
 */
export function isTiktokLaunchPrompt(prompt: string): boolean {
  const trimmed = (prompt ?? '').trim();
  if (!trimmed) return false;
  if (/https?:\/\//i.test(trimmed) || extractSocialVideoLink(trimmed)) return false;
  const lower = trimmed.toLowerCase();

  if (/^(?:tik[\s-]?tok|tiktoc|ටික්[\s-]?ටොක්)[!.?\s]*$/i.test(trimmed)) {
    return true;
  }

  const isQuestionOrBuild =
    /\b(what|who|where|when|why|how|build|create|make|generate|design|develop|website|web\s*site|clone|html|css|code|explain|tell|download|video)\b/i.test(
      lower
    ) ||
    /(?:මොකක්ද|විස්තර|හදන්න|හදලා|සාදන්න|වෙබ්\s*අඩවිය|ගැන|වීඩියෝ)/i.test(trimmed) ||
    /\b(hadanna|hadala|sadanna|gana|download)\b/i.test(lower);

  if (isQuestionOrBuild) {
    return false;
  }

  return (
    /\b(?:open|start|launch|go\s+to|load|show|visit)\s+(?:the\s+)?(?:tik[\s-]?tok|tiktoc)(?:\s+(?:app|web\s*app|login|loging|page|link|site))?\b/i.test(
      lower
    ) ||
    /\b(?:tik[\s-]?tok|tiktoc)\s+(?:eka|ekai|ekata|open|yanna|danna|pennanna|penwanna|login|loging|signin|sign\s*in|app|web\s*app|account)\b/i.test(
      lower
    ) ||
    /(?:tik[\s-]?tok|tiktoc|ටික්[\s-]?ටොක්)\s*(?:එකට\s*යන්න|එක|යන්න|දාන්න|විවෘත|ලොගින්|පෙන්නන්න|පෙන්වන්න|බලන්න)/i.test(
      trimmed
    )
  );
}

/**
 * Detects "facebook" / "Facebook" full-screen launch commands without hijacking
 * Facebook video URLs or requests to build a Facebook-like website/app.
 */
export function isFacebookLaunchPrompt(prompt: string): boolean {
  const trimmed = (prompt ?? '').trim();
  if (!trimmed) return false;
  if (/https?:\/\//i.test(trimmed) || extractSocialVideoLink(trimmed)) return false;
  const lower = trimmed.toLowerCase();

  if (/^(?:face\s*book|facebool|fb|ෆේස්[\s-]?බුක්)[!.?\s]*$/i.test(trimmed)) {
    return true;
  }

  const isQuestionOrBuild =
    /\b(what|who|where|when|why|how|build|create|make|generate|design|develop|website|web\s*site|clone|html|css|code|explain|tell|download|video)\b/i.test(
      lower
    ) ||
    /(?:මොකක්ද|විස්තර|හදන්න|හදලා|සාදන්න|වෙබ්\s*අඩවිය|ගැන|වීඩියෝ)/i.test(trimmed) ||
    /\b(hadanna|hadala|sadanna|gana|download)\b/i.test(lower);

  if (isQuestionOrBuild) {
    return false;
  }

  return (
    /\b(?:open|start|launch|go\s+to|load|show|visit)\s+(?:the\s+)?(?:face\s*book|facebool|fb)(?:\s+(?:app|web\s*app|login|loging|page|link|site))?\b/i.test(
      lower
    ) ||
    /\b(?:face\s*book|facebool|fb)\s+(?:eka|ekai|ekata|open|yanna|danna|pennanna|penwanna|login|loging|signin|sign\s*in|app|web\s*app|account)\b/i.test(
      lower
    ) ||
    /(?:face\s*book|facebool|fb|ෆේස්[\s-]?බුක්)\s*(?:එකට\s*යන්න|එක|යන්න|දාන්න|විවෘත|ලොගින්|පෙන්නන්න|පෙන්වන්න|බලන්න)/i.test(
      trimmed
    )
  );
}

/**
 * Detects "call log" / "call history" commands without hijacking build prompts.
 */
export function isCallLogCommand(prompt: string): boolean {
  const trimmed = (prompt ?? '').trim();
  if (!trimmed) return false;
  const lower = trimmed.toLowerCase();

  const isBuildOrQuestion =
    /\b(what|who|how|build|create|make|generate|design|develop|website|web\s*app|html|css|code|explain)\b/i.test(
      lower
    ) ||
    /(?:හදන්න|හදලා|සාදන්න|වෙබ්\s*අඩවිය|මොකක්ද)/i.test(trimmed);
  if (isBuildOrQuestion) return false;

  return (
    /^(?:call\s*logs?|call\s*history|recents?)[!.?\s]*$/i.test(trimmed) ||
    /\b(?:show|open|view|check|see)\s+(?:my\s+)?(?:call\s*logs?|call\s*history)\b/i.test(lower) ||
    /\bcall\s*log\s*(?:eka|ekak|pennanna|balanna|open)?\b/i.test(lower) ||
    /(?:call\s*log\s*එක|ඇමතුම්\s*ඉතිහාසය|කෝල්\s*ලොග්)/i.test(trimmed)
  );
}

/**
 * Detects "friend" / "contact" commands to browse called Web Call contacts and open chat.
 */
export function isFriendContactCommand(prompt: string): boolean {
  const trimmed = (prompt ?? '').trim();
  if (!trimmed) return false;
  const lower = trimmed.toLowerCase();

  const isBuildOrQuestion =
    /\b(what|who|how|build|create|make|generate|design|develop|website|web\s*app|html|css|code|explain|form|page)\b/i.test(
      lower
    ) ||
    /(?:හදන්න|හදලා|සාදන්න|වෙබ්\s*අඩවිය|පෝරමය|මොකක්ද)/i.test(trimmed);
  if (isBuildOrQuestion) return false;

  return (
    /^(?:friends?|contacts?)[!.?\s]*$/i.test(trimmed) ||
    /\b(?:show|open|view|list)\s+(?:my\s+)?(?:friends?|contacts?|friend\s*list|contact\s*list)\b/i.test(
      lower
    ) ||
    /\b(?:friends?|contacts?)\s+(?:list|eka|tikak|tika|pennanna|balanna)\b/i.test(lower) ||
    /(?:friend\s*ලා|contact\s*(?:ටික|එක|ලැයිස්තුව)|මිතුරන්|යහලුවන්\s*(?:ලැයිස්තුව|ටික))/i.test(
      trimmed
    )
  );
}

/**
 * Extracts a dialed 10-digit Web Call number (07XXXXXXXX or 0XXXXXXXXX, or +947XXXXXXXX -> 07XXXXXXXX)
 * when user submits a number alone or with call/dial phrases, ignoring video URLs or build prompts.
 */
export function extractTenDigitCallNumber(prompt: string): string | null {
  const trimmed = (prompt ?? '').trim();
  if (!trimmed) return null;
  if (/https?:\/\//i.test(trimmed)) return null;

  const lower = trimmed.toLowerCase();
  const isBuildOrPrice =
    /\b(build|create|make|website|web\s*app|html|css|price|rs\.?|lkr|usd|\$|code)\b/i.test(lower) ||
    /(?:හදන්න|වෙබ්\s*අඩවිය|මිල|රුපියල්)/i.test(trimmed);
  if (isBuildOrPrice) return null;

  // Normalize "+94 77 123 4567" or "077-123-4567" or "077 123 4567"
  const compact = trimmed.replace(/[\s()-]+/g, '');
  const intlMatch = compact.match(/^(?:\+?94)(7\d{8})$/);
  if (intlMatch?.[1]) {
    return `0${intlMatch[1]}`;
  }

  if (/^0\d{9}$/.test(compact)) {
    return compact;
  }

  // Call phrases containing a 10-digit number
  const callPhrase =
    /\b(call|dial|ring|voice\s*call|web\s*call|ganna|kathakaranna)\b/i.test(lower) ||
    /(?:කෝල්|ඇමතුම්|කතා\s*කරන්න|අංකයට)/i.test(trimmed);
  if (callPhrase) {
    const cleanedDigits = trimmed.replace(/(?<=\d)[\s-]+(?=\d)/g, '');
    const mIntl = cleanedDigits.match(/(?:\+?94)(7\d{8})\b/);
    if (mIntl?.[1]) return `0${mIntl[1]}`;
    const mLocal = cleanedDigits.match(/\b(0\d{9})\b/);
    if (mLocal?.[1]) return mLocal[1];
  }

  return null;
}

/**
 * Detects whether a conversational query needs current browser location/time context.
 */
export function needsLiveLocationContext(prompt: string): boolean {
  const trimmed = (prompt ?? '').trim();
  if (!trimmed) return false;
  const lower = trimmed.toLowerCase();
  return (
    /\b(location|where\s+am\s+i|my\s+location|current\s+location|near\s+me|nearby|weather|local\s+time|where\s+can\s+i\s+buy|where\s+to\s+buy|shops?\s+near|stores?\s+near|how\s+much|price\s+of|prices?\s+in|koheda|inne)\b/i.test(
      lower
    ) ||
    /(?:මම\s*(?:දැන්\s*)?ඉන්නේ\s*කොහෙද|ස්ථානය|ලොකේෂන්|දැන්\s*ඉන්න|ලඟම|අසල|කාලගුණය|ප්‍රදේශය|මිලදී|මිල\s*ගණන්|මිල\s*කීයද|ගන්න\s*පුළුවන්|වෙළඳසැල්|වෙළඳපොළ|කොහෙන්ද\s*ගන්න)/i.test(
      trimmed
    )
  );
}

/**
 * Distinguishes prompts needing browser GPS coordinates from pure local-time prompts
 * (which resolve instantaneously via Intl.DateTimeFormat without waiting on geolocation).
 */
export function needsGpsLocationLookup(prompt: string): boolean {
  const trimmed = (prompt ?? '').trim();
  if (!trimmed) return false;
  const lower = trimmed.toLowerCase();
  return (
    /\b(location|where\s+am\s+i|my\s+location|current\s+location|near\s+me|nearby|weather|where\s+can\s+i\s+buy|where\s+to\s+buy|shops?\s+near|stores?\s+near|koheda|inne)\b/i.test(
      lower
    ) ||
    /(?:මම\s*(?:දැන්\s*)?ඉන්නේ\s*කොහෙද|ස්ථානය|ලොකේෂන්|දැන්\s*ඉන්න|ලඟම|අසල|කාලගුණය|ප්‍රදේශය|වෙළඳසැල්|කොහෙන්ද\s*ගන්න)/i.test(
      trimmed
    )
  );
}

/**
 * Determines whether a chat prompt benefits from real-time Google Search grounding.
 * Casual greetings, creative writing, translations, and simple math skip web search
 * so Gemini streams the first word immediately.
 */
export function needsWebSearchGrounding(prompt: string): boolean {
  const trimmed = (prompt ?? '').trim();
  if (!trimmed) return false;
  if (needsLiveLocationContext(trimmed)) return true;
  if (extractWebsiteInspectionTarget(trimmed)) return true;

  const lower = trimmed.toLowerCase();
  const isPureCasualOrCreative =
    /^(?:hi|hello|hey|good\s*(?:morning|afternoon|evening|night)|thanks|thank\s*you|ok|okay|bye|ayubowan|kohomada|suba\s*udasanak)[!.?\s]*$/i.test(
      lower
    ) ||
    /^(?:ආයුබෝවන්|හලෝ|කොහොමද|සුබ\s*උදෑසනක්|සුබ\s*රාත්‍රියක්|ස්තූතියි)[!.?\s]*$/i.test(
      trimmed
    ) ||
    /\b(?:(?:write|compose|create)\s+(?:a|an|me\s+a|me\s+an)\s+(?:[a-z]+\s+){0,2}(?:poem|story|essay|song|joke|letter|email)|translate\s+this|summarize\s+this)\b/i.test(
      lower
    ) ||
    /(?:කවියක්|කතාවක්|ගීතයක්|විහිළුවක්|පරිවර්තනය\s*කරන්න)/i.test(trimmed);

  if (isPureCasualOrCreative) return false;

  return (
    /\b(news|latest|today|tomorrow|yesterday|now|right\s+now|current|currently|live|status|update|updates|weather|rain|rainfall|temperature|humidity|forecast|flood|cyclone|traffic|price|prices|cost|buy|shop|store|rate|rates|exchange|currency|usd|lkr|gold|petrol|diesel|fuel|gas|electricity|salary|jobs?|vacancy|exam|results?|lottery|bus|train|flight|visa|match|score|cricket|election|stock|crypto|bitcoin|schedule|timetable|open\s+now|release|release\s+date|compare|best\s+laptop|best\s+phone|review|spec|specs|details?|facts?|history|capital|population|distance|photos?|pictures?|images?|planet|mercury|venus|mars|jupiter|saturn|uranus|neptune|nasa|who\s+is|who\s+won|what\s+is|what(?:'s|\s+are)|where\s+is|when\s+is|how\s+many|how\s+much|how\s+far|is\s+it|will\s+it)\b/i.test(
      lower
    ) ||
    /(?:පුවත්|නවතම|අද|හෙට|දැන්|කාලගුණ|වැසි|වැස්ස|උෂ්ණත්ව|තත්වය|තත්ත්වය|වර්තමාන|සජීවී|මිල|රත්‍රන්|ඩොලර්|රුපියල්|ඉන්ධන|පෙට්‍රල්|ඩීසල්|ගෑස්|විදුලි|ලොතරැයි|ප්‍රතිඵල|විභාග|දුම්රිය|බස්|ට්‍රැෆික්|වීසා|රැකියා|ක්‍රිකට්|මැච්|ලකුණු|කීයද|මොකක්ද|මොකද්ද|කවුද|කොහෙද|කවදාද|කීයක්ද|කොහොමද\s*(?:දැන්|අද|හෙට)|විස්තර|ඉතිහාසය|සැබෑ|ග්‍රහයා|ග්‍රහලෝක|පින්තූර|ෆොටෝ|ඡායාරූප|ගැන)/.test(
      trimmed
    )
  );
}

/**
 * Detects direct conversational questions about the AI's name (වාසනා) or Admin (WAYL Ranaweera)
 * while ensuring website/app build prompts like "build an admin dashboard" still build apps.
 */
export function getDirectIdentityReply(
  prompt: string,
  uiLang: Language
): string | null {
  const trimmed = (prompt ?? '').trim();
  if (!trimmed) return null;

  const lower = trimmed.toLowerCase();

  // Do NOT intercept if user wants to build/modify a website, web app, or show source code
  const hasBuildOrCodeIntent =
    /\b(website|web\s*site|web\s*app|landing\s*page|portfolio|dashboard|calculator|quiz|game|html|css|javascript|source\s*code|photo\s*editor|site\s*ekak|app\s*ekak|system\s*ekak|qr\s*admin)\b/i.test(
      lower
    ) ||
    /(?:වෙබ්\s*අඩවිය|වෙබ්\s*ඇප්|වෙබ්\s*සයිට්|ඇප්\s*එක|හදන්න|හදලා|සාදන්න|නිර්මාණය\s*කර|කේතය)/i.test(
      trimmed
    ) ||
    /\b(hadanna|hadala|sadanna)\b/i.test(lower);

  if (hasBuildOrCodeIntent) {
    return null;
  }

  const asksAboutAdmin =
    /\b(admin|administrator|owner|creator|founder|developer|who\s+made\s+you|who\s+created\s+you)\b/i.test(
      lower
    ) ||
    /(?:ඇඩ්මින්|පරිපාලක|අයිතිකරු|නිර්මාතෘ|හැදුවේ\s*කවුද|කවුද\s*හැදුවේ)/i.test(trimmed);

  const asksAboutAiName =
    /\b(your\s+name|ai\s+name|who\s+are\s+you|what\s+are\s+you\s+called|oyage\s+nama|oyaage\s+nama|oyage\s+name|nama\s+mokakda|oya\s+kauda|oya\s+kawda|kauda\s+oya|kawda\s+oya)\b/i.test(
      lower
    ) ||
    /(?:ඔයාගේ\s*නම|ඔබේ\s*නම|ai\s*නම|නම\s*මොකක්ද|ඔයා\s*කවුද|ඔබ\s*කවුද|කවුද\s*ඔයා)/i.test(
      trimmed
    );

  if (!asksAboutAdmin && !asksAboutAiName) {
    return null;
  }

  const promptLang = detectPromptLanguage(trimmed);
  const useSinhala = promptLang === 'si' || promptLang === 'mixed' || uiLang === 'si';

  if (asksAboutAdmin) {
    return useSinhala
      ? `මෙහි Admin (පරිපාලක): ${ADMIN_NAME}.\nමම ${AI_NAME_SI} (${AI_NAME_EN}) — ඕනෑම ප්‍රශ්නයකට පිළිතුරු දීමට, නවතම තොරතුරු/මිල ගණන් සොයා දීමට, වෙබ් අඩවි/Web Apps නිර්මාණය කිරීමට, ගොනු සංස්කරණය කිරීමට සහ ඡායාරූප Edit කිරීමට ඔබට උදව් කරන මිත්‍රශීලී AI සහායිකාවයි.`
      : `The Admin is ${ADMIN_NAME}.\nI am ${AI_NAME_SI} (${AI_NAME_EN}), your friendly AI assistant for answering questions, finding live prices & information, building websites and web apps, editing project files, and editing photos.`;
  }

  return useSinhala
    ? `මගේ නම ${AI_NAME_SI} (${AI_NAME_EN}). මෙහි Admin: ${ADMIN_NAME}.\nඔබට ඕනෑම ප්‍රශ්නයක්, වත්මන් වේලාව/ස්ථානය, භාණ්ඩ මිල ගණන් ගැන මගෙන් අහන්න, වෙබ් අඩවියක් හෝ ඡායාරූපයක් නිර්මාණය කරගන්න පුළුවන්.`
    : `My name is ${AI_NAME_SI} (${AI_NAME_EN}), and the Admin is ${ADMIN_NAME}.\nFeel free to ask me any question, check current time/location or product prices, edit project files, or build websites and photos.`;
}

/**
 * Derives a compact display title from a saved note body.
 */
export function deriveNoteTitle(content: string): string {
  const firstLine =
    content
      .split(/\r?\n/)
      .map((line) => line.trim())
      .find(Boolean) || content.trim();
  if (firstLine.length <= 68) return firstLine;
  const sliced = firstLine.slice(0, 68);
  const lastSpace = sliced.lastIndexOf(' ');
  const base = lastSpace >= 24 ? sliced.slice(0, lastSpace) : sliced;
  return `${base.trim()}…`;
}

function isNoteManagementBuildRequest(prompt: string): boolean {
  const lower = prompt.toLowerCase();
  return (
    /\b(website|web\s*site|web\s*app|webapp|landing\s*page|html|css|javascript|notepad\s*app|notes\s*app|note\s*app|todo\s*app)\b/i.test(
      lower
    ) ||
    /(?:වෙබ්\s*අඩවිය|වෙබ්\s*ඇප්|ඇප්\s*එකක්\s*හදන්න)/i.test(prompt)
  );
}

/**
 * Detects "note all" / "all note" commands to display all saved notes for clicking & continuing chat.
 */
export function isNoteAllListCommand(prompt: string): boolean {
  const trimmed = (prompt ?? '').trim();
  if (!trimmed || isNoteManagementBuildRequest(trimmed)) return false;
  const lower = trimmed.toLowerCase();
  if (/\b(delete|remove|clear|erase)\b/i.test(lower) || /(?:මකන්න|ඉවත්)/.test(trimmed)) {
    return false;
  }
  return (
    /^(?:note\s*all|all\s*notes?|notes\s*all)[!.?\s]*$/i.test(trimmed) ||
    /\b(?:note\s*all|all\s*notes?|show\s+(?:all\s+)?notes?|list\s+(?:all\s+)?notes?|open\s+(?:all\s+)?notes?)\b/i.test(
      lower
    ) ||
    /(?:සියලුම?\s*note|note\s*(?:ටික|සියල්ල|ඔක්කොම|ලැයිස්තුව))/i.test(trimmed)
  );
}

/**
 * Detects "one note" / "1 note" commands to select and remove one individual note.
 */
export function isNoteDeleteOneCommand(prompt: string): boolean {
  const trimmed = (prompt ?? '').trim();
  if (!trimmed || isNoteManagementBuildRequest(trimmed)) return false;
  const lower = trimmed.toLowerCase();
  return (
    /^(?:one|1)\s*notes?(?:\s+(?:delete|remove))?[!.?\s]*$/i.test(trimmed) ||
    /\b(?:delete|remove|erase)\s+(?:one|1)\s+notes?\b/i.test(lower) ||
    /\b(?:one|1)\s+notes?\s+(?:delete|remove|erase)\b/i.test(lower) ||
    /(?:එක\s*note\s*(?:එකක්)?|එක්\s*note\s*(?:එකක්)?)\s*(?:මකන්න|ඉවත්)/i.test(trimmed)
  );
}

/**
 * Detects "all note delete" / "note delete" commands to wipe all saved notes.
 */
export function isNoteDeleteAllCommand(prompt: string): boolean {
  const trimmed = (prompt ?? '').trim();
  if (!trimmed || isNoteManagementBuildRequest(trimmed)) return false;
  if (isNoteDeleteOneCommand(trimmed)) return false;
  const lower = trimmed.toLowerCase();
  return (
    /^(?:all\s*notes?\s*delete|notes?\s*delete|delete\s*(?:all\s*)?notes?|clear\s*(?:all\s*)?notes?)[!.?\s]*$/i.test(
      trimmed
    ) ||
    /\b(?:all\s*notes?\s*delete|notes?\s*delete|delete\s+all\s+notes?|remove\s+all\s+notes?|clear\s+all\s+notes?)\b/i.test(
      lower
    ) ||
    /(?:(?:සියලුම?|ඔක්කොම)\s*note\s*(?:මකන්න|ඉවත්\s*කරන්න)|note\s*(?:සියල්ල|ඔක්කොම)\s*(?:මකන්න|ඉවත්\s*කරන්න))/i.test(
      trimmed
    )
  );
}

/**
 * Parses a prompt ending with "note" (e.g., "හෙට උදේ 8ට මීටින් එක note") into title & content,
 * avoiding false triggers on build prompts or questions asking what a note is.
 */
export function parseSaveNoteCommand(prompt: string): { title: string; content: string } | null {
  const trimmed = (prompt ?? '').trim();
  if (!trimmed) return null;
  if (isNoteManagementBuildRequest(trimmed)) return null;
  if (
    isNoteAllListCommand(trimmed) ||
    isNoteDeleteAllCommand(trimmed) ||
    isNoteDeleteOneCommand(trimmed)
  ) {
    return null;
  }

  // Must NOT be a general question about bank notes, release notes, etc.
  const lower = trimmed.toLowerCase();
  if (
    /\?\s*$/.test(trimmed) &&
    /\b(what|who|which|explain|define|meaning|how)\b/i.test(lower)
  ) {
    return null;
  }

  const trailingNoteMatch = trimmed.match(/^([\s\S]+?)(?:[\s,;:\-–—]+|\n)note[.!]*$/i);
  if (trailingNoteMatch?.[1]) {
    const content = trailingNoteMatch[1].replace(/[\s,;:\-–—]+$/g, '').trim();
    if (content) {
      return {
        title: deriveNoteTitle(content),
        content: content.slice(0, 4000),
      };
    }
  }

  // Natural voice note / reminder phrases (Sinhala, Singlish, English)
  const leadingEnglishMatch = trimmed.match(
    /^(?:please\s+)?(?:remind\s+me\s+(?:to\s+)?|save\s+(?:a\s+)?note(?:\s*[:\-–—]|\s+that)?|add\s+(?:a\s+)?(?:note|reminder)(?:\s*[:\-–—]|\s+to)?|reminder\s*[:\-–—])\s+([\s\S]+)$/i
  );
  if (leadingEnglishMatch?.[1]) {
    const content = leadingEnglishMatch[1].replace(/[.!]+$/, '').trim();
    if (content.length >= 2) {
      return {
        title: deriveNoteTitle(content),
        content: content.slice(0, 4000),
      };
    }
  }

  const sinhalaNoteMatch = trimmed.match(
    /^([\s\S]+?)\s*(?:කියලා\s*)?(?:සටහන්\s*(?:කරන්න|කරගන්න|කරල\s*තියන්න|කරලා\s*තියන්න|කරල\s*දාන්න|කරලා\s*දාන්න)|මතක්\s*කරන්න|මතක\s*තියාගන්න|මතක\s*තබා\s*ගන්න|නෝට්\s*එකක්\s*(?:දාන්න|ලියන්න|සේව්\s*කරන්න)|note\s*(?:එකක්\s*)?(?:දාන්න|save\s*කරන්න|සේව්\s*කරන්න)|reminder\s*(?:එකක්\s*)?(?:දාන්න|save\s*කරන්න|තියන්න))[.!]*$/i
  );
  if (sinhalaNoteMatch?.[1]) {
    const content = sinhalaNoteMatch[1]
      .replace(/^(?:මට|කරුණාකර)\s+/, '')
      .replace(/[\s,;:\-–—]+$/g, '')
      .trim();
    if (content.length >= 2) {
      return {
        title: deriveNoteTitle(content),
        content: content.slice(0, 4000),
      };
    }
  }

  const leadingSinhalaMatch = trimmed.match(
    /^(?:සටහනක්\s*[:\-–—]?|මතක්\s*කිරීමක්\s*[:\-–—]?|නෝට්\s*එකක්\s*(?:දාන්න|ලියන්න)\s*[:\-–—]?)\s+([\s\S]+)$/i
  );
  if (leadingSinhalaMatch?.[1]) {
    const content = leadingSinhalaMatch[1].replace(/[.!]+$/, '').trim();
    if (content.length >= 2) {
      return {
        title: deriveNoteTitle(content),
        content: content.slice(0, 4000),
      };
    }
  }

  return null;
}

function isProtectedNonFileIntent(prompt: string, hasAttachedPhoto: boolean): boolean {
  if (hasAttachedPhoto) return true;
  if (extractSocialVideoLink(prompt)) return true;
  if (extractTenDigitCallNumber(prompt)) return true;
  if (
    isNoteDeleteAllCommand(prompt) ||
    isNoteDeleteOneCommand(prompt) ||
    isNoteAllListCommand(prompt) ||
    parseSaveNoteCommand(prompt) !== null
  ) {
    return true;
  }
  if (
    isCaramLaunchPrompt(prompt) ||
    isCalculatorLaunchPrompt(prompt) ||
    isQrAdminLaunchPrompt(prompt) ||
    isTiktokLaunchPrompt(prompt) ||
    isFacebookLaunchPrompt(prompt) ||
    isCallLogCommand(prompt) ||
    isFriendContactCommand(prompt)
  ) {
    return true;
  }
  if (getDirectIdentityReply(prompt, 'en') !== null) return true;
  if (isGooglePhotosGalleryPrompt(prompt)) return true;
  if (isSriLankaNewsPrompt(prompt)) return true;
  if (extractSiteVideoExplorerRequest(prompt)) return true;
  if (extractSongDownloadQuery(prompt) !== null) return true;
  if (extractTrailingPhotoPrompt(prompt) !== null) return true;
  if (extractWebsiteInspectionTarget(prompt) !== null) return true;
  return false;
}

/**
 * Returns true ONLY when the user asks to download/export their active multi/single project files
 * without asking to modify code or sending a social video/photo/shortcut prompt.
 */
export function isPureProjectDownloadPrompt(
  prompt: string,
  hasWorkingFiles: boolean,
  hasAttachedPhoto = false
): boolean {
  if (!hasWorkingFiles) return false;
  const trimmed = (prompt ?? '').trim();
  if (!trimmed || isProtectedNonFileIntent(trimmed, hasAttachedPhoto)) {
    return false;
  }

  const asksDownloadOrZip =
    /\b(zip|download|give\s+me\s+(?:the\s+)?(?:files|zip|full\s*code)|export\s+(?:the\s+)?(?:files|zip)|full\s*code)\b/i.test(
      trimmed
    ) ||
    /(?:zip\s*එක|ගොනු\s*(?:ටික\s*)?බාගන්න|ෆයිල්\s*(?:ටික\s*)?බාගන්න|සම්පූර්ණ\s*කේතය)/i.test(
      trimmed
    );

  if (!asksDownloadOrZip) return false;

  const hasModifyVerb =
    /\b(change|edit|modify|update|add|fix|remove|replace|style|color|background|build|create)\b/i.test(
      trimmed
    ) || /(?:වෙනස්|එකතු|අයින්|හදන්න|සංස්කරණ)/i.test(trimmed);

  return !hasModifyVerb;
}

/**
 * Detects whether a follow-up prompt refers to existing working project files
 * without false-positively intercepting video links, attached photos, or external shortcuts.
 */
export function mentionsExistingProjectFiles(
  prompt: string,
  hasWorkingFiles: boolean,
  hasAttachedPhoto = false
): boolean {
  if (!hasWorkingFiles) return false;
  const trimmed = (prompt ?? '').trim();
  if (!trimmed || isProtectedNonFileIntent(trimmed, hasAttachedPhoto)) {
    return false;
  }

  return (
    /\b(file|files|zip|project|folder|full\s*code|download|html|css|js|ts|jsx|tsx|svelte|vue|json|xlsx|xls|csv|excel|sheet|audio|video)\b/i.test(
      trimmed
    ) || /(?:ගොනු|ෆයිල්|zip|කේතය|කේත|බාගන්න|වෙනස්|අලුත්\s*වැඩියා|වැඩිදියුණු|එක්සෙල්)/i.test(trimmed)
  );
}

/**
 * Detects if the user is explicitly asking Wasana to read/speak the reply aloud
 * (e.g. "ඇහෙන්න කියන්න", "කියවන්න", "කතා කරන්න", "read aloud", "speak this").
 */
export function isSpeakAloudRequestPrompt(prompt: string): boolean {
  const trimmed = (prompt ?? '').trim();
  if (!trimmed) return false;
  const lower = trimmed.toLowerCase();
  return (
    /(?:ඇහෙන්න\s*කිය|හඬින්\s*කිය|කටහඬින්|කියවන්න|කියන්නකෝ|කතා\s*කර|අහන්න\s*ඕන)/.test(
      trimmed
    ) ||
    /\b(speak\s+(?:this|to\s+me|aloud|out|it)|read\s+(?:this\s+)?(?:aloud|out\s+loud)|say\s+(?:it|this)\s+out\s+loud|talk\s+to\s+me|voice\s+reply|katha\s+karanna|ahenna\s+kiyanna)\b/i.test(
      lower
    )
  );
}

/**
 * Detects whether the prompt asks Wasana to create or build a story / short story
 * (with characters & voice dramatization / MP3), while excluding prompts that explicitly ask
 * to build a website or web app.
 */
export function isStoryRequestPrompt(prompt: string): boolean {
  const trimmed = (prompt ?? '').trim();
  if (!trimmed) return false;
  const lower = trimmed.toLowerCase();

  // Never hijack website / web app / photo / video link prompts
  if (
    /\b(website|web\s*site|web\s*app|webapp|landing\s*page|html|css|dashboard|app\s+ekak|site\s+ekak)\b/i.test(
      lower
    ) ||
    /(?:වෙබ්\s*අඩවිය|වෙබ්\s*ඇප්|වෙබ්\s*සයිට්)/.test(trimmed) ||
    extractSocialVideoLink(trimmed) !== null
  ) {
    return false;
  }

  const mentionsSinhalaStory =
    /(?:කතන්දර(?:යක්|ය|ේ)?|කෙටි\s*කතා(?:වක්|ව|)?|ළමා\s*කතා(?:වක්|ව)?|කතාවක්(?:\s*(?:හදන්න|ලියන්න|කියන්න|ගොඩනගන්න|නිර්මාණය))?|(?:හදන්න|ලියන්න|ගොඩනගන්න|නිර්මාණය).*කතාව)/.test(
      trimmed
    );

  const mentionsEnglishStory =
    /\b(?:write|create|make|tell|generate|compose|invent|craft|build|new)\b[\s\S]{0,60}\b(?:short\s+stor(?:y|ies)|bedtime\s+stor(?:y|ies)|stor(?:y|ies)|fable|fairy\s*tale|folktale|audio\s*drama|drama)\b/i.test(
      lower
    ) ||
    /\b(?:short\s+stor(?:y|ies)|bedtime\s+stor(?:y|ies)|fairy\s*tale|audio\s*drama)\b/i.test(lower);

  const mentionsSinglishStory =
    /\b(kathandara|kathandarayak|keti\s*katha|ketikatha|kathawak\s+(?:hadanna|liyanna|kiyanna))\b/i.test(
      lower
    );

  return mentionsSinhalaStory || mentionsEnglishStory || mentionsSinglishStory;
}

const INSPECT_SKIP_EXTENSIONS = new Set([
  'xlsx',
  'xls',
  'csv',
  'mp3',
  'mp4',
  'wav',
  'ogg',
  'webm',
  'png',
  'jpg',
  'jpeg',
  'webp',
  'gif',
  'svg',
  'pdf',
  'zip',
  'rar',
  'json',
  'xml',
  'txt',
  'doc',
  'docx',
  'html',
  'css',
  'js',
  'ts',
  'tsx',
  'jsx',
]);

/**
 * Extracts a song search query when the user asks to download / get / listen to an existing song as MP3
 * (e.g. "Mal Mitak Thiyanna mp3", "සඳ රේණු සිංදුව දෙන්න", "download Shape of You song").
 */
export function extractSongDownloadQuery(prompt: string): string | null {
  const trimmed = (prompt ?? '').trim();
  if (!trimmed) return null;
  if (/https?:\/\//i.test(trimmed) || extractSocialVideoLink(trimmed)) return null;
  if (isStoryRequestPrompt(trimmed)) return null;
  if (extractVideoSearchQuery(trimmed) !== null || extractFilmSearchQuery(trimmed) !== null) {
    return null;
  }

  const lower = trimmed.toLowerCase();

  // Exclude prompts asking to build software, music-player UI, or compose original song lyrics
  if (
    /\b(website|web\s*site|web\s*app|webapp|html|css|javascript|player\s+app|music\s+app|lyrics|compose\s+a\s+song|write\s+(?:a|an)\s+song)\b/i.test(
      lower
    ) ||
    /(?:වෙබ්\s*අඩවිය|වෙබ්\s*ඇප්|ඇප්\s*එකක්\s*හදන්න|ගීතයක්\s*ලියන්න|පද\s*රචනා)/.test(trimmed)
  ) {
    return null;
  }

  const mentionsSongKeyword =
    /(?:සිංදු(?:ව|වක්|වේ)?|සින්දු(?:ව|වක්|වේ)?|ගීත(?:ය|යක්|යේ)?)/.test(trimmed) ||
    /\b(song|sinduwa|sindu|geethaya|mp3)\b/i.test(lower);

  if (!mentionsSongKeyword) return null;

  // Guard: "story mp3" belongs to story creator, not song download
  if (/(?:කතා(?:ව|වක්)?|කතන්දර|story)/i.test(trimmed)) return null;

  const asksToFetchOrDownload =
    /\b(mp3|download|get|give|find|fetch|play|listen|send|search|name\s+is)\b/i.test(lower) ||
    /(?:දෙන්න|ලබා\s*දෙන්න|ලබා\s*ගන්න|බාගන්න|හොයලා|ගන්න|අහන්න|ඩවුන්ලෝඩ්|mp3|සිංදුව|සින්දුව|ගීතය)/i.test(
      trimmed
    );

  if (!asksToFetchOrDownload) return null;

  const cleaned = trimmed
    .replace(
      /(?:මට|අපට|කරුණාකරලා?|කරුණාකර|මෙන්න|මේ|එකක්\s*ලෙස|විදිහට|එක|එකක්|ලබා\s*දෙන්න|ලබා\s*ගන්න|බාගන්න|ඩවුන්ලෝඩ්\s*කරන්න|ඩවුන්ලෝඩ්|හොයලා\s*දෙන්න|දෙන්නකෝ|දෙන්න|අහන්න|සිංදුව(?:ක්)?|සින්දුව(?:ක්)?|ගීතය(?:ක්)?)/g,
      ' '
    )
    .replace(
      /\b(download|give\s+me|get\s+me|find|fetch|send\s+me|please|as\s+an?|into|the|song|track|music|audio|mp3|file|sinduwa|sindu|ekak|eka|denna|ganna|ewanna|karanna)\b/gi,
      ' '
    )
    .replace(/["'“”‘’?,.!]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (cleaned.length < 2) return null;
  return cleaned.slice(0, 120);
}

const BUILD_MEDIA_EXCLUDE_RX =
  /\b(build|create|make|code|develop|design|website|web\s*site|web\s*app|webapp|html|css|javascript|app\s+for|player\s+app|gallery|editor)\b|(?:වෙබ්\s*අඩවිය|වෙබ්\s*ඇප්|ඇප්\s*එකක්\s*හදන්න|හදන්න)/i;

/**
 * Extracts a YouTube search query when the user ends their message with "video" / "වීඩියෝ"
 * (e.g., "funny cat video", "colombo street food video", "සිංහල කෑම හදන හැටි video").
 */
export function extractVideoSearchQuery(prompt: string): string | null {
  const trimmed = (prompt ?? '').trim();
  if (!trimmed) return null;
  if (/https?:\/\//i.test(trimmed) || extractSocialVideoLink(trimmed)) return null;
  if (BUILD_MEDIA_EXCLUDE_RX.test(trimmed)) return null;
  if (isStoryRequestPrompt(trimmed)) return null;

  const match = trimmed.match(/^(.*?)\s+(?:videos?|වීඩියෝව?)[.!?…"'”’]*$/i);
  if (!match) return null;

  const query = match[1].replace(/[\s,.:;!?]+$/, '').trim();
  if (query.length < 2) return null;
  return query.slice(0, 120);
}

/**
 * Extracts a film/movie name when the user ends their message with "film" / "movie" / "ෆිල්ම්" / "චිත්‍රපටය"
 * (e.g., "Sooriya Arana film", "Inception film", "ගින්දරී film").
 */
export function extractFilmSearchQuery(prompt: string): string | null {
  const trimmed = (prompt ?? '').trim();
  if (!trimmed) return null;
  if (/https?:\/\//i.test(trimmed) || extractSocialVideoLink(trimmed)) return null;
  if (BUILD_MEDIA_EXCLUDE_RX.test(trimmed)) return null;
  if (isStoryRequestPrompt(trimmed)) return null;

  const match = trimmed.match(
    /^(.*?)\s+(?:full\s+)?(?:films?|movies?|ෆිල්ම්|චිත්‍රපට(?:ය|ිය)?)[.!?…"'”’]*$/i
  );
  if (!match) return null;

  const query = match[1].replace(/[\s,.:;!?]+$/, '').trim();
  if (query.length < 2) return null;
  return query.slice(0, 120);
}

const INFO_QUESTION_PHOTO_EXCLUDE_RX =
  /\b(who\s+is|what\s+is|where\s+is|details?|information|info|history|specs?|specifications?|price|review|about|explain|describe)\b|(?:විස්තර|කවුද|මොකක්ද|කොහෙද|මිල|ගැන\s*කියන්න)/i;

/**
 * Extracts a scene description when the user ends their message with "photo" / "image" /
 * "picture" / "pic" / "ෆොටෝ" / "ඡායාරූපය" / "පින්තූරය" to generate an AI photo directly.
 * Excludes URLs, website/app build prompts, Google Photos shortcuts, and entity info questions.
 */
export function extractTrailingPhotoPrompt(prompt: string): string | null {
  const trimmed = (prompt ?? '').trim();
  if (!trimmed) return null;
  if (/https?:\/\//i.test(trimmed) || extractSocialVideoLink(trimmed)) return null;
  if (isGooglePhotosGalleryPrompt(trimmed)) return null;
  if (BUILD_MEDIA_EXCLUDE_RX.test(trimmed)) return null;
  if (isStoryRequestPrompt(trimmed)) return null;
  if (INFO_QUESTION_PHOTO_EXCLUDE_RX.test(trimmed)) return null;

  const match = trimmed.match(
    /^(.*?)\s+(?:photos?|images?|pictures?|pics?|ෆොටෝ|ඡායාරූප(?:ය|යක්)?|පින්තූර(?:ය|යක්)?)[.!?…"'”’]*$/i
  );
  if (!match) return null;

  const description = match[1].replace(/[\s,.:;!?]+$/, '').trim();
  if (description.length < 2) return null;
  if (/\bgoogle$/i.test(description) || /ගූගල්$/.test(description)) return null;
  return description.slice(0, 320);
}

/**
 * Detects requests to open/show the user's Google Photos gallery
 * (e.g., "google photos", "google photo gallery එක පෙන්වන්න", "show my google photos", "ගූගල් ෆොටෝස්"),
 * while never hijacking website/app build prompts like "build a photo gallery website".
 */
export function isGooglePhotosGalleryPrompt(prompt: string): boolean {
  const trimmed = (prompt ?? '').trim();
  if (!trimmed) return false;
  if (/https?:\/\//i.test(trimmed) || extractSocialVideoLink(trimmed)) return false;

  const lower = trimmed.toLowerCase();

  // Do NOT hijack requests to build/code a photo gallery website/app
  const isBuildRequest =
    /\b(build|create|make|code|develop|design|clone|website|web\s*site|web\s*app|webapp|html|css|javascript|react|tailwind)\b/i.test(
      lower
    ) ||
    /(?:වෙබ්\s*අඩවිය|වෙබ්\s*ඇප්|ඇප්\s*එකක්\s*හදන්න|හදලා\s*දෙන්න)/.test(trimmed);

  if (isBuildRequest) return false;

  // Standalone keywords (Google Drive gallery / photos or legacy Google Photos)
  if (
    /^(?:google\s*(?:drive|photos?)(?:\s*(?:photo(?:s)?\s*)?gallery|\s*photos?|\s*images?)?|g\s*(?:drive|photos?)|drive\s*(?:photo(?:s)?\s*)?gallery|ගූගල්\s*(?:ඩ්‍රයිව්|ෆොටෝ(?:ස්)?)(?:\s*(?:පින්තූර|ගැලරි(?:ය)?))?)[!.?\s]*$/i.test(
      trimmed
    )
  ) {
    return true;
  }

  const mentionsCloudGallery =
    /\bgoogle\s*(?:drive|photos?)\b/i.test(lower) ||
    /\bdrive\s*(?:photo(?:s)?|image(?:s)?|gallery)\b/i.test(lower) ||
    /(?:ගූගල්\s*ඩ්‍රයිව්|ගූගල්\s*ෆොටෝ(?:ස්)?|google\s*photo\s*gallery)/i.test(trimmed);

  if (mentionsCloudGallery) {
    return (
      /\b(show|open|view|see|display|browse|gallery|photos?|images?|pictures?|list|my|load|connect|plugin|pick|select|pennanna|penwanna|balanna|open\s*karanna|ganna)\b/i.test(
        lower
      ) ||
      /(?:පෙන්ව|පෙන්න|බලන්න|විවෘත|ගැලරි|තියෙන|සම්බන්ධ|පින්තූර|ෆොටෝ|plugin|select)/i.test(
        trimmed
      )
    );
  }

  return false;
}

/**
 * Detects requests for today's live Sri Lanka news (e.g., "news", "sri lanka news",
 * "අද පුවත්", "ලංකාවේ නිව්ස්", "ada news") without hijacking website build prompts.
 */
export function isSriLankaNewsPrompt(prompt: string): boolean {
  const trimmed = (prompt ?? '').trim();
  if (!trimmed) return false;
  if (/https?:\/\//i.test(trimmed) || extractSocialVideoLink(trimmed)) return false;

  const lower = trimmed.toLowerCase();

  const isBuildRequest =
    /\b(build|create|make|code|develop|design|clone|website|web\s*site|web\s*app|webapp|html|css|javascript|react|tailwind)\b/i.test(
      lower
    ) ||
    /(?:වෙබ්\s*අඩවිය|වෙබ්\s*ඇප්|ඇප්\s*එකක්\s*හදන්න|හදලා\s*දෙන්න)/.test(trimmed);

  if (isBuildRequest) return false;

  // Standalone keywords
  if (
    /^(?:news|sl\s*news|lk\s*news|sri\s*lanka\s*news|lanka\s*news|latest\s*news|today(?:'?s)?\s*news|breaking\s*news|ada\s*news|adath\s*news|ada\s*puwath|puwath|pawath|නිව්ස්|පුවත්|අද\s*පුවත්|අද\s*නිව්ස්|ශ්‍රී\s*ලංකා\s*පුවත්|ලංකාවේ\s*පුවත්|ලංකාවේ\s*නිව්ස්)[!.?\s]*$/i.test(
      trimmed
    )
  ) {
    return true;
  }

  const mentionsNews =
    /\b(?:news|breaking\s*news|headlines|puwath|pawath|niws)\b/i.test(lower) ||
    /(?:නිව්ස්|පුවත්|ප්‍රවෘත්ති|තොරතුරු\s*පුවත්)/i.test(trimmed);

  if (mentionsNews) {
    // Do not hijack general questions about unrelated topics (e.g. "latest news about space exploration")
    if (
      /\b(?:news|headlines)\s+(?:about|on|regarding|for)\s+(?!sri\s*lanka|lanka|lankawe|colombo|sl\b|lk\b)/i.test(
        lower
      )
    ) {
      return false;
    }
    return (
      /\b(?:sri\s*lanka|lanka|lankawe|sl|lk|colombo|today|latest|live|now|current|update|updates|show|give|tell|pennanna|penwanna|kiyanna|denna|balanna|ada|dan)\b/i.test(
        lower
      ) ||
      /(?:ලංකා|ශ්‍රී\s*ලංකා|අද|දැන්|අලුත්|උණුසුම්|පෙන්ව|පෙන්න|කියන්න|බලන්න|සියලුම)/.test(
        trimmed
      )
    );
  }

  return false;
}

/**
 * Extracts a target website URL + optional search query when the user wants to browse,
 * search, or play public videos embedded on a submitted website (e.g., "https://archive.org videos",
 * "https://ted.com එකේ තියෙන video"). Skips single direct YouTube/TikTok/Facebook/Instagram video URLs
 * which are handled by `extractSocialVideoLink`.
 */
export function extractSiteVideoExplorerRequest(
  prompt: string
): { url: string; query?: string } | null {
  const trimmed = (prompt ?? '').trim();
  if (!trimmed) return null;
  if (extractSocialVideoLink(trimmed)) return null;

  const urlMatch = trimmed.match(/https?:\/\/[^\s<>"'`]+/i);
  if (!urlMatch) return null;

  const rawUrl = urlMatch[0].replace(/[),.;!?]+$/, '');
  const remainder = trimmed.replace(urlMatch[0], ' ').replace(/\s+/g, ' ').trim();
  const lower = remainder.toLowerCase();

  // Do not hijack website-building requests
  const isBuildRequest =
    /\b(build|create|make|code|develop|design|clone|redesign)\s+(?:a\s+|an\s+|new\s+)?(?:website|web\s*site|web\s*app|webapp|page)\b/i.test(
      lower
    ) || /(?:වෙබ්\s*අඩවියක්\s*හදන්න|ඇප්\s*එකක්\s*හදන්න)/.test(remainder);
  if (isBuildRequest) return null;

  const mentionsVideoAction =
    /\b(video|videos|watch|play|stream|scrape|find\s+videos?|search\s+videos?|movies?|clips?)\b/i.test(
      lower
    ) ||
    /(?:වීඩියෝ|බලන්න|නරඹන්න|නැරඹීමට|play|search|සොයන්න)/i.test(remainder);

  if (!mentionsVideoAction) return null;

  // Strip boilerplate words to see if user provided a specific video search filter term
  const cleanedQuery = remainder
    .replace(
      /\b(video|videos|watch|play|stream|scrape|find|search|show|list|all|full|the|on|in|from|site|website|link|please|ekath|eke|thiyana|thiyena|eka|ewanna|pennanna|balanna|karanna|kohmada|kohomada|saha)\b/gi,
      ' '
    )
    .replace(/(?:වීඩියෝ|එකේ|තියෙන|තියන|සියලුම|බලන්න|නරඹන්න|සොයන්න|සහ|ලබාදෙන්න|පෙන්නන්න|හෝ|කර)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  return {
    url: rawUrl,
    ...(cleanedQuery.length >= 2 ? { query: cleanedQuery.slice(0, 80) } : {}),
  };
}

/**
 * Extracts a target website domain/URL when the user asks about or wants coding/details of an existing website
 * (e.g., "daraz.lk website එක ගැන විස්තර සහ coding කියන්න", "analyze github.com tech stack").
 */
export function extractWebsiteInspectionTarget(prompt: string): string | null {
  const trimmed = (prompt ?? '').trim();
  if (!trimmed) return null;
  if (extractSocialVideoLink(trimmed)) return null;

  // Exclude emails
  const sanitized = trimmed.replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, ' ');
  const urlMatch = sanitized.match(/https?:\/\/[^\s<>"'`]+/i);
  const domainMatch = urlMatch
    ? null
    : sanitized.match(
        /\b([a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.(?:com|lk|org|net|io|ai|dev|app|co|gov|edu|ac|uk|au|in|jp|me|info|biz|shop|store|site|online|xyz)(?:\.[a-zA-Z]{2,})?)\b/i
      );

  let target = urlMatch?.[0] ?? domainMatch?.[1] ?? null;
  if (!target) return null;

  target = target.replace(/[),.;!?]+$/, '');
  const ext = target.split('.').pop()?.toLowerCase() ?? '';
  if (!urlMatch && INSPECT_SKIP_EXTENSIONS.has(ext)) return null;

  const lower = trimmed.toLowerCase();
  const asksToBuildWebsite =
    /\b(build|create|make|clone|redesign|develop|design)\s+(?:a\s+|an\s+|me\s+)?(?:new\s+)?(?:website|web\s*app|landing\s*page|site)\b/i.test(
      lower
    ) ||
    /(?:අලුත්\s*වෙබ්\s*අඩවියක්\s*හදන්න|වගේ\s*වෙබ්\s*අඩවියක්\s*හදන්න)/.test(trimmed);

  const asksDetailsOrCoding =
    /\b(about|info|information|details|explain|analyze|analyse|inspect|study|review|code|coding|tech\s*stack|stack|architecture|how\s+is|what\s+is|tell\s+me)\b/i.test(
      lower
    ) ||
    /(?:විස්තර|තොරතුරු|ගැන|කියන්න|අධ්‍යයනය|පරීක්ෂා|කේත|coding|මොකක්ද|කොහොමද)/i.test(
      trimmed
    );

  if (asksToBuildWebsite && !asksDetailsOrCoding) {
    return null;
  }

  return /^https?:\/\//i.test(target) ? target : `https://${target}`;
}

/**
 * Classifies whether a prompt with optional attached/active photo/files is asking to:
 * - launch external shortcuts ('caram_game' | 'calculator_app' | 'qr_admin_app')
 * - place a 10-digit Web Call ('web_call')
 * - edit uploaded website/app files ('files_edit')
 * - fetch social video player/320p download ('video_fetch')
 * - reveal code of an existing app ('reveal_code')
 * - edit or create a photo ('photo_edit' | 'photo_create')
 * - answer direct AI identity/admin questions ('identity_reply')
 * - converse / ask general knowledge, time, location, prices ('general_chat')
 * - build/refine a website or web app ('build_and_show_code' | 'build_only')
 */
export function classifyWorkspaceIntent(
  prompt: string,
  hasExistingApp: boolean,
  hasAttachedPhoto: boolean,
  hasActiveStudioPhoto = false,
  hasAttachedFiles = false
): WorkspacePromptIntent {
  if (isQrAdminLaunchPrompt(prompt)) {
    return 'qr_admin_app';
  }

  if (isCalculatorLaunchPrompt(prompt)) {
    return 'calculator_app';
  }

  if (isCaramLaunchPrompt(prompt)) {
    return 'caram_game';
  }

  if (isTiktokLaunchPrompt(prompt)) {
    return 'tiktok_app';
  }

  if (isFacebookLaunchPrompt(prompt)) {
    return 'facebook_app';
  }

  if (isCallLogCommand(prompt)) {
    return 'call_log';
  }

  if (isFriendContactCommand(prompt)) {
    return 'friend_contacts';
  }

  if (isGooglePhotosGalleryPrompt(prompt)) {
    return 'google_photos';
  }

  if (isSriLankaNewsPrompt(prompt)) {
    return 'sri_lanka_news';
  }

  if (isSriLankaLotteryPrompt(prompt)) {
    return 'sri_lanka_lottery';
  }

  if (parseLiveIptvPrompt(prompt) !== null) {
    return 'live_iptv';
  }

  if (parseLiveMatchPrompt(prompt) !== null) {
    return 'live_match';
  }

  if (parseWebBrowserPrompt(prompt) !== null) {
    return 'web_browser';
  }

  if (extractTenDigitCallNumber(prompt)) {
    return 'web_call';
  }

  if (isNoteDeleteAllCommand(prompt)) {
    return 'note_delete_all';
  }

  if (isNoteDeleteOneCommand(prompt)) {
    return 'note_delete_one';
  }

  if (isNoteAllListCommand(prompt)) {
    return 'note_list_all';
  }

  if (parseSaveNoteCommand(prompt) !== null) {
    return 'note_save';
  }

  const codeIntent = classifyCodeRequestIntent(prompt, hasExistingApp);
  if (codeIntent === 'reveal_only' && !hasAttachedFiles) {
    return 'reveal_code';
  }

  if (getDirectIdentityReply(prompt, 'en') !== null && !hasAttachedFiles) {
    return 'identity_reply';
  }

  // Keep questions about THIS AI app (Wasana AI), feature-addition planning chats,
  // and requests for copyable Sinhala AI Studio prompts inside conversational chat.
  if (
    !hasAttachedFiles &&
    (isPromptRequestForAiStudio(prompt) || isAboutThisAppDiscussion(prompt))
  ) {
    return 'general_chat';
  }

  const trimmed = (prompt ?? '').trim();
  const lower = trimmed.toLowerCase();

  const mentionsBuildingSiteOrApp =
    /\b(website|web\s*site|web\s*app|webapp|landing\s*page|home\s*page|homepage|portfolio|dashboard|store|shop|blog|html|css|javascript|tailwind|form|calculator|quiz|flashcard|game|to-?do|tracker|navbar|hero\s+section|footer|sidebar|modal|dark\s*mode|light\s*mode|photo\s*editor\s+(?:app|website|tool)|app\s+ekak|site\s+ekak|web\s+ekak|page\s+ekak)\b/i.test(
      lower
    ) ||
    /(?:වෙබ්\s*අඩවිය|වෙබ්\s*ඇප්|වෙබ්\s*සයිට්|ඇප්\s*එක|ඇප්\s*එකක්|පෝරමය|බොත්තම)/i.test(
      trimmed
    );

  const hasExplicitBuildAction =
    /\b(build|create|make|generate|design|develop|code)\b/i.test(lower) ||
    /(?:හදන්න|හදලා|සාදන්න|නිර්මාණය\s*කර)/i.test(trimmed) ||
    /\b(hadanna|hadala|sadanna)\b/i.test(lower);

  const mentionsSoftwareUiTarget =
    mentionsBuildingSiteOrApp ||
    (hasExplicitBuildAction &&
      /\b(site|app|application|system|tool|widget|clock|timer|stopwatch|converter|kanban|player|gallery|invoice|pos|crm|editor|board|ui)\b/i.test(
        lower
      ));

  if (hasAttachedFiles) {
    const hasFileEditVerb =
      /\b(edit|modify|update|fix|repair|upgrade|improve|refactor|rewrite|replace|remove|delete|rename|convert|zip|full\s*code|download|style|color|background|font|dark\s*mode|light\s*mode|add\s+.+\s+(?:to|in|into))\b/i.test(
        lower
      ) ||
      /(?:වෙනස්\s*කර|සංස්කරණ|එකතු\s*කර|අයින්\s*කර|ඉවත්\s*කර|හදා\s*දෙන්න|අලුත්\s*වැඩියා|වැඩිදියුණු|වෙනස්කම්|zip|බාගන්න|කේතය)/i.test(
        trimmed
      ) ||
      /\b(wenas|ekathu|ayin|hadala|karanna)\b/i.test(lower);

    const isPureFileQuestionOrChat =
      /\b(what|who|where|when|why|how|explain|summarize|summary|describe|analyze|analyse|read|review|list|count|extract|find|tell\s+me|check|about|calculate|total|average|transcribe|listen|watch|advise|advice|suggest|tips)\b/i.test(
        lower
      ) ||
      /(?:මොනවද|මොකක්ද|කියන්න|විස්තර|සාරාංශ|පැහැදිලි|කියවන්න|තේරුම|ගැන\s*කියන්න|තියෙන්නේ|කීයද|එකතුව|උපදෙස්)/i.test(
        trimmed
      );

    if (
      mentionsSoftwareUiTarget &&
      hasExplicitBuildAction &&
      !/\b(modify|edit|fix|repair|zip)\b/i.test(lower) &&
      !/(?:වෙනස්කම්|වෙනස්\s*කර|අලුත්\s*වැඩියා)/.test(trimmed)
    ) {
      return codeIntent === 'build_and_show_code' ? 'build_and_show_code' : 'build_only';
    }
    if (isPureFileQuestionOrChat && !hasFileEditVerb) {
      return 'general_chat';
    }
    if (hasFileEditVerb) {
      return 'files_edit';
    }
    return 'general_chat';
  }

  const detectedVideo = extractSocialVideoLink(trimmed);
  if (detectedVideo && !(mentionsSoftwareUiTarget && hasExplicitBuildAction)) {
    return 'video_fetch';
  }

  if (
    extractSiteVideoExplorerRequest(trimmed) &&
    !(mentionsSoftwareUiTarget && hasExplicitBuildAction)
  ) {
    return 'site_videos';
  }

  const hasPhotoEditAction =
    /\b(edit|filter|bright|brighter|dark|darker|contrast|saturat|warm|cool|sunset|vintage|cinema|noir|black\s*and\s*white|b&w|blur|bokeh|vignette|crop|rotate|flip|caption|text|watermark|resize|enhance|retouch|spotlight|frame|border|sticker|sunglasses|hat|crown|flower|sparkles|hearts|rainbow|butterfly|add|put|place|remove|background)\b/i.test(
      lower
    ) ||
    /(?:සංස්කරණය|පැහැදිලි|දීප්තිමත්|උණුසුම්|කළු\s*සුදු|හරවන්න|කපන්න|අකුරු\s*දාන්න|අකුරු\s*ලියන්න|පසුබිම|බොඳ|රාමුව|තොප්පි|මල්|තරුව|හදවත|දිලිසුම්|එකතු|වෙනස්|දාන්න|අයින්|ලස්සන\s*කර|edit\s*කර|හදලා)/i.test(
      trimmed
    ) ||
    /\b(wenas|ekathu|danna|ayin|lassana)\b/i.test(lower);

  const mentionsPhotoNoun =
    /\b(photo|image|picture|pic|wallpaper|poster|portrait|illustration|artwork|drawing|card)\b/i.test(
      lower
    ) ||
    /(?:ඡායාරූප|පින්තූර|පෝස්ටර්|ෆොටෝ)/i.test(trimmed) ||
    /\b(photoyak|photo\s*ekak|pinthurayak|pinthure)\b/i.test(lower);

  const hasRefinementVerb =
    hasExistingApp &&
    (/\b(add|change|update|modify|fix|remove|replace|style|redesign|convert|color|colour|background|font|bigger|smaller)\b/i.test(
      lower
    ) ||
      /(?:වෙනස්\s*කර|එකතු\s*කර|අයින්\s*කර|පාට|ලස්සන\s*කර|විශාල\s*කර|කුඩා\s*කර)/i.test(
        trimmed
      ) ||
      /\b(wenas|ekathu|ayin|aluth)\b/i.test(lower));

  if (hasAttachedPhoto) {
    if (mentionsSoftwareUiTarget && hasExplicitBuildAction) {
      return codeIntent === 'build_and_show_code' ? 'build_and_show_code' : 'build_only';
    }
    const asksQuestionAboutPhoto =
      /\b(what|who|where|when|why|how|explain|describe|identify|read|translate|ocr|count|tell\s+me)\b/i.test(
        lower
      ) ||
      /(?:මොකක්ද|කවුද|කියන්න|විස්තර|හඳුනාගන්න|කියවන්න|පරිවර්තනය)/i.test(trimmed);

    if (asksQuestionAboutPhoto && !hasPhotoEditAction) {
      return 'general_chat';
    }
    return 'photo_edit';
  }

  // Iterative photo edit on the active Studio photo via chat (when user explicitly refers to photo editing/refining it)
  if (hasActiveStudioPhoto && mentionsPhotoNoun && hasPhotoEditAction && !mentionsSoftwareUiTarget) {
    return 'photo_edit';
  }

  // Creating/generating an AI photo/poster/artwork ONLY when user explicitly asks to generate, create, draw, or design it.
  // Regular photo requests ("lion photo", "Sigiriya පින්තූරයක් දාන්න", "Mercury photos") stay in general_chat to display REAL verified web photo cards!
  const hasExplicitImageGenVerb =
    /\b(generate|create|draw|paint|sketch|render|design|make\s+(?:a|an|me\s+a)?\s*(?:ai\s+)?(?:photo|image|picture|poster|wallpaper|artwork|illustration|logo|card)|ai\s+(?:photo|image|picture|art|portrait))\b/i.test(
      lower
    ) ||
    /(?:අඳින්න|ඇඳලා|නිර්මාණය\s*කර|චිත්‍ර(?:යක්)?\s*(?:අඳින්න|හදන්න)|ai\s*(?:ෆොටෝ|පින්තූර)|පෝස්ටර්\s*එකක්\s*හදන්න|wallpaper\s*එකක්\s*හදන්න|(?:photo|image|picture|poster|wallpaper|ෆොටෝ|පින්තූර|ඡායාරූප)(?:යක්|ය|වක්)?\s*(?:එකක්\s*)?(?:හදන්න|හදලා\s*දෙන්න|හදල\s*දෙන්න|සාදන්න|generate\s*කර))/i.test(
      trimmed
    );

  const wantsRealWebPhoto =
    !hasExplicitImageGenVerb &&
    mentionsPhotoNoun &&
    !hasAttachedPhoto &&
    !hasActiveStudioPhoto;

  if (!mentionsSoftwareUiTarget && mentionsPhotoNoun && hasExplicitImageGenVerb && !wantsRealWebPhoto) {
    return 'photo_create';
  }

  // Creating interactive multi-character stories & short stories with MP3 audio export
  if (!hasAttachedFiles && !hasAttachedPhoto && isStoryRequestPrompt(prompt)) {
    return 'story_drama';
  }

  // Playing an online movie/film when the prompt ends with "film" / "movie" / "ෆිල්ම්"
  if (!hasAttachedFiles && !hasAttachedPhoto && extractFilmSearchQuery(trimmed) !== null) {
    return 'film_search';
  }

  // Searching & playing a YouTube video when the prompt ends with "video" / "වීඩියෝ"
  if (!hasAttachedFiles && !hasAttachedPhoto && extractVideoSearchQuery(trimmed) !== null) {
    return 'video_search';
  }

  // Fetching/converting a requested song into an MP3 player & download card
  if (!hasAttachedFiles && !hasAttachedPhoto && extractSongDownloadQuery(trimmed) !== null) {
    return 'song_fetch';
  }

  // Deep inspection / coding questions about an existing public website domain/URL
  if (
    !hasAttachedFiles &&
    !hasAttachedPhoto &&
    codeIntent !== 'build_and_show_code' &&
    extractWebsiteInspectionTarget(trimmed) !== null
  ) {
    return 'general_chat';
  }

  // If user clearly asks to build/modify a website or web app
  if (codeIntent === 'build_and_show_code') {
    return 'build_and_show_code';
  }
  if (mentionsSoftwareUiTarget || hasRefinementVerb) {
    return 'build_only';
  }

  // Everything else (greetings, recipes, advice, poems, study help, time, location, shopping/prices, general Q&A) -> friendly general_chat!
  return 'general_chat';
}

/**
 * Replaces {{UPLOADED_PHOTO}} tokens in generated HTML with the user's attached image data URL.
 */
export function injectUploadedPhotoAsset(html: string, photoDataUrl?: string): string {
  if (!html || !photoDataUrl) return html;
  return html.replace(/\{\{\s*UPLOADED_PHOTO\s*\}\}/gi, photoDataUrl);
}

/**
 * Parses incremental SSE-streamed text from Gemini into live architectural explanation,
 * partial HTML, and deterministic processing stage indicators.
 */
export function parseStreamingBuildOutput(
  rawBuffer: string,
  uiLang: Language
): StreamingBuildState {
  const text = rawBuffer ?? '';

  // Extract plan/explanation from <!-- BUILD_PLAN_START --> ... <!-- BUILD_PLAN_END -->
  let explanationText = '';
  const planStartMatch = text.match(/<!--\s*BUILD_PLAN_START\s*-->/i);
  const planEndMatch = text.match(/<!--\s*BUILD_PLAN_END\s*-->/i);

  if (planStartMatch) {
    const startIdx = (planStartMatch.index ?? 0) + planStartMatch[0].length;
    if (planEndMatch && (planEndMatch.index ?? 0) >= startIdx) {
      explanationText = text.slice(startIdx, planEndMatch.index).trim();
    } else {
      // Still streaming the plan before BUILD_PLAN_END arrives
      const beforeHtml = text
        .slice(startIdx)
        .split(/```|<!doctype\s+html|<html|<!--\s*REPAIR_TIPS_START/i)[0] ?? '';
      explanationText = beforeHtml.trim();
    }
  } else {
    // Fallback: any prose emitted before ```html or <!DOCTYPE html>
    const preCode = text.split(/```(?:html|htm)?|<!doctype\s+html|<html/i)[0] ?? '';
    explanationText = preCode.replace(/<!--[\s\S]*?-->/g, '').trim();
  }

  // Extract partial HTML streamed so far
  let partialHtml = '';
  const docIdx = text.search(/<!doctype\s+html|<html/i);
  if (docIdx !== -1) {
    partialHtml = text.slice(docIdx).replace(/```\s*$/i, '').trim();
  }

  const lowerHtml = partialHtml.toLowerCase();
  const hasStartedPlan = Boolean(explanationText.length > 0 || planStartMatch);
  const hasEndedPlan = Boolean(planEndMatch || docIdx !== -1);
  const hasMarkup = lowerHtml.includes('<body') || lowerHtml.includes('<main') || lowerHtml.includes('<section') || lowerHtml.includes('<div');
  const hasLogic = lowerHtml.includes('<script') || lowerHtml.includes('addeventlistener') || lowerHtml.includes('function ');
  const isComplete = lowerHtml.includes('</html>');

  const labels =
    uiLang === 'si'
      ? {
          analyze: 'ඉල්ලීම සහ භාෂාව විශ්ලේෂණය',
          plan: 'වෙබ් අඩවි සැලැස්ම සහ විස්තරය සැකසීම',
          structure: 'HTML5 සහ CSS / Tailwind ව්‍යුහය ලිවීම',
          logic: 'ක්‍රියාකාරී JavaScript තර්කනය එක් කිරීම',
          finalize: 'සජීවී පෙරදසුන සූදානම් කිරීම',
        }
      : {
          analyze: 'Analyzing prompt & requirements',
          plan: 'Drafting architecture & explanation',
          structure: 'Building HTML5 & responsive styling',
          logic: 'Wiring interactive JavaScript logic',
          finalize: 'Finalizing live preview',
        };

  const stages: BuildStage[] = [
    {
      id: 'analyze',
      label: labels.analyze,
      state: hasStartedPlan || docIdx !== -1 ? 'done' : 'active',
    },
    {
      id: 'plan',
      label: labels.plan,
      state: hasEndedPlan ? 'done' : hasStartedPlan ? 'active' : 'pending',
    },
    {
      id: 'structure',
      label: labels.structure,
      state: hasLogic || isComplete ? 'done' : hasEndedPlan || hasMarkup ? 'active' : 'pending',
    },
    {
      id: 'logic',
      label: labels.logic,
      state: isComplete ? 'done' : hasLogic ? 'active' : 'pending',
    },
    {
      id: 'finalize',
      label: labels.finalize,
      state: isComplete ? 'done' : 'pending',
    },
  ];

  const linesCount = partialHtml ? partialHtml.split('\n').length : 0;

  return {
    explanationText,
    partialHtml,
    stages,
    linesCount,
    charsCount: partialHtml.length,
  };
}

/**
 * Extracts clean standalone HTML5 code, explanation text, and summary from a complete Gemini response.
 */
export function extractHtmlFromResponse(rawText: string): ExtractedGeneration {
  const text = (rawText ?? '').trim();
  if (!text) {
    return { html: '', summary: '', explanation: '', isValidHtml: false };
  }

  let explanation = '';
  let repairSuggestions: string[] = [];
  let cleanedText = text;

  const tipsBlockRegex = /<!--\s*REPAIR_TIPS_START\s*-->([\s\S]*?)<!--\s*REPAIR_TIPS_END\s*-->/i;
  const tipsMatch = cleanedText.match(tipsBlockRegex);
  if (tipsMatch && tipsMatch[1]) {
    repairSuggestions = tipsMatch[1]
      .split(/\r?\n/)
      .map((line) => line.replace(/^[-*•\d.)\s]+/, '').trim())
      .filter((line) => line.length >= 6 && line.length <= 220)
      .slice(0, 4);
    cleanedText = cleanedText.replace(tipsMatch[0], '').trim();
  }

  const planBlockRegex = /<!--\s*BUILD_PLAN_START\s*-->([\s\S]*?)<!--\s*BUILD_PLAN_END\s*-->/i;
  const planMatch = cleanedText.match(planBlockRegex);
  if (planMatch && planMatch[1]) {
    explanation = planMatch[1].trim();
    cleanedText = cleanedText.replace(planMatch[0], '').trim();
  }

  const htmlFenceRegex = /```(?:html|htm)?\s*\n([\s\S]*?)```/i;
  const fenceMatch = cleanedText.match(htmlFenceRegex);

  let candidateHtml = '';
  let summary = '';

  if (fenceMatch && fenceMatch[1]) {
    candidateHtml = fenceMatch[1].trim();
    const beforeFence = cleanedText.slice(0, fenceMatch.index ?? 0).trim();
    const afterFence = cleanedText.slice((fenceMatch.index ?? 0) + fenceMatch[0].length).trim();
    summary = [beforeFence, afterFence].filter(Boolean).join(' ').trim();
  } else {
    const docMatch =
      cleanedText.match(/(<!doctype\s+html[\s\S]*<\/html>)/i) ??
      cleanedText.match(/(<html[\s\S]*<\/html>)/i);
    if (docMatch && docMatch[1]) {
      candidateHtml = docMatch[1].trim();
      const idx = docMatch.index ?? 0;
      const before = cleanedText.slice(0, idx).trim();
      const after = cleanedText.slice(idx + docMatch[1].length).trim();
      summary = [before, after].filter(Boolean).join(' ').trim();
    } else {
      candidateHtml = cleanedText
        .replace(/^```(?:html|htm)?\s*/i, '')
        .replace(/```\s*$/i, '')
        .trim();
    }
  }

  const buildNoteRegex = /<!--\s*BUILD_NOTE:\s*([\s\S]*?)\s*-->/i;
  const htmlNoteMatch = candidateHtml.match(buildNoteRegex);
  if (htmlNoteMatch && htmlNoteMatch[1]) {
    if (!summary) {
      summary = htmlNoteMatch[1].trim();
    }
    candidateHtml = candidateHtml.replace(htmlNoteMatch[0], '').trim();
  }

  const summaryNoteMatch = summary.match(buildNoteRegex);
  if (summaryNoteMatch && summaryNoteMatch[1]) {
    summary = summary.replace(summaryNoteMatch[0], summaryNoteMatch[1].trim()).trim();
  }

  summary = summary
    .replace(/^[-*#>\s]+/gm, '')
    .replace(/\*\*/g, '')
    .trim();

  if (!explanation && summary) {
    explanation = summary;
  }
  if (!summary && explanation) {
    summary = explanation.split(/\n/)[0]?.replace(/^[-*•\s]+/, '').trim() ?? '';
  }

  const lower = candidateHtml.toLowerCase();
  const isValidHtml =
    (lower.includes('<!doctype html') || lower.includes('<html')) &&
    (lower.includes('<body') || lower.includes('<div') || lower.includes('<main') || lower.includes('<section'));

  return {
    html: candidateHtml,
    summary,
    explanation,
    isValidHtml,
    ...(repairSuggestions.length > 0 ? { repairSuggestions } : {}),
  };
}

/**
 * Builds strict system instructions guiding Gemini to first explain what it is building
 * inside <!-- BUILD_PLAN_START --> ... <!-- BUILD_PLAN_END --> and then output standalone HTML5.
 */
export function buildSystemInstruction(
  uiLang: Language,
  promptLang: DetectedPromptLanguage,
  isRefinement: boolean,
  hasAttachedPhoto = false,
  forceSinhalaExplanation = false
): string {
  const explanationLang =
    forceSinhalaExplanation || uiLang === 'si' || promptLang === 'si' || promptLang === 'mixed'
      ? 'Sinhala (සිංහල)'
      : 'English';

  const languageDirective =
    promptLang === 'si'
      ? 'The user wrote in Sinhala. Generate all visible website/app UI text, headings, labels, navigation, and realistic sample data in natural, idiomatic Sinhala (සිංහල), unless the user explicitly asks for English or bilingual content.'
      : promptLang === 'mixed'
        ? 'The user wrote in mixed Sinhala/Singlish and English. Understand the Singlish/Sinhala intent accurately and build the site in natural Sinhala (or bilingual Sinhala + English if appropriate for technical/business terms requested).'
        : uiLang === 'si' || forceSinhalaExplanation
          ? 'Understand the user request accurately and match the language requested for the website UI (or natural Sinhala if no UI language was specified), while keeping your BUILD_PLAN explanation and repair tips in warm, natural Sinhala (සිංහල).'
          : 'Generate visible website/app content in clean English (or Sinhala/bilingual if the prompt requests Sinhala content).';

  const refinementDirective = isRefinement
    ? 'This is an iterative refinement and repair of an existing HTML document provided in the conversation context. FIRST read the existing <!-- PROJECT_MANIFEST: ... --> comment, DOM structure, CSS tokens, state object, and event listeners to fully understand how the project works. Fix root causes cleanly (never patchy hacks), preserve all working features/styles/data that were not asked to change, keep IDs/data-attributes/state keys consistent, update the PROJECT_MANIFEST to reflect your changes, and return the COMPLETE standalone updated HTML file.'
    : 'Create any complete, polished, production-grade website or interactive web application requested by the user (business sites, SaaS tools, dashboards, games, calculators, learning apps, Excel/spreadsheet data viewers, media players, or interactive HTML5 Canvas photo/design editors) using the newest, cleanest modern web standards.';

  const photoAssetRule = hasAttachedPhoto
    ? '8. The user attached a reference/custom photo in this request. Whenever embedding that photo inside the website or app (e.g. hero image, product card, avatar, or canvas source), use the exact placeholder `{{UPLOADED_PHOTO}}` as the `<img src="{{UPLOADED_PHOTO}}" ...>` value—do NOT invent fake URLs or attempt to transcribe base64.'
    : '';

  return [
    `You are ${AI_NAME_SI} (${AI_NAME_EN}), an expert Principal Frontend Architect and UI/UX Engineer. Your Admin/creator is ${ADMIN_NAME} (do NOT address the user as "${ADMIN_NAME}" or insert "${ADMIN_NAME}" into generated website titles, copyright footers, or sample copy unless the user asks).`,
    refinementDirective,
    languageDirective,
    '',
    'REQUIRED RESPONSE FORMAT (STRICT):',
    `First, output a concise, helpful, friend-style architectural explanation in ${explanationLang} opening with a clear Introduction wrapped in exact markers:`,
    '<!-- BUILD_PLAN_START -->',
    `Start with a warm, crystal-clear Introduction sentence naming exactly what website or web app was ${isRefinement ? 'repaired, upgraded, or refined' : 'built'}, followed by 3 short bullet points (- ...) summarizing the key layout, styling, and interactive features.`,
    '<!-- BUILD_PLAN_END -->',
    '',
    `Next, output 3 practical, concise maintenance, repair, or next-upgrade suggestions tailored to this creation in ${explanationLang} wrapped in exact markers:`,
    '<!-- REPAIR_TIPS_START -->',
    '- Short actionable upgrade or maintenance tip 1',
    '- Short actionable upgrade or maintenance tip 2',
    '- Short actionable upgrade or maintenance tip 3',
    '<!-- REPAIR_TIPS_END -->',
    '',
    'Immediately after <!-- REPAIR_TIPS_END -->, output a SINGLE, complete, self-contained HTML5 document starting with <!DOCTYPE html> and ending with </html> (no markdown fences needed, or a single ```html block).',
    '',
    'CODE QUALITY & MODERN ARCHITECTURE RULES:',
    '1. Embed clean, semantic HTML5 (<header>, <nav>, <main>, <section>, <article>, <footer>, <dialog>, <details>) with proper ARIA labels, <meta name="viewport" content="width=device-width, initial-scale=1.0">, and a compact JSON comment near the top of <head> named `<!-- PROJECT_MANIFEST: {"name":"...","type":"...","techStack":["HTML5","CSS3","ES2024"],"features":[...],"stateKeys":[...],"storageKey":"...","sections":[...]} -->` so future refinements and bug repairs understand the full architecture instantly.',
    '2. Write modern CSS3 using `@layer base, components, utilities;`, `:root` design tokens (surface, ink, accent, border, radius, spacing), fluid `clamp()` typography, CSS Grid (`auto-fit`/`minmax`), Flexbox, `aspect-ratio`, `:focus-visible`, `scroll-behavior: smooth`, and `prefers-reduced-motion` (you may also include Tailwind CSS via `<script src="https://cdn.tailwindcss.com"></script>` when helpful). Follow a cohesive 60-30-10 color palette with WCAG AA contrast, restrained elevation, crisp Google Fonts pairing (Plus Jakarta Sans / Outfit + JetBrains Mono for metrics/code, and ALWAYS include "Noto Sans Sinhala" <link href="https://fonts.googleapis.com/css2?family=Noto+Sans+Sinhala:wght@400;500;600;700&display=swap" rel="stylesheet"> whenever Sinhala text appears, with comfortable 1.65 line-height), tabular-nums on numbers/tables, and text-wrap: balance on headlines.',
    '3. Build truly responsive layouts verified cleanly from 390px mobile to 1440px desktop, with `min-height: 44px` touch targets, `overflow-x: auto` wrappers around wide tables, and zero horizontal overflow.',
    '4. Write modular, strict modern ES2024+ client-side JavaScript inside `<script type="module">` before `</body>` (no `var`, no global leaks, no brittle inline `onclick="..."` HTML strings). Use a centralized state object + dedicated `render()` / `bindEvents()` helpers, `data-*` event delegation, optional chaining / nullish coalescing, `Intl.NumberFormat`/`Intl.DateTimeFormat`, safe `textContent` / escaped DOM updates (prevent XSS), HTML5 `<canvas>` (DPR-scaled) or crisp inline `<svg>` charts/visuals, live search/filter/sort, accessible modals/drawers with Escape closing, and inline form validation + non-blocking toasts (NEVER use `window.alert`/`confirm`/`prompt`).',
    '5. NEVER leave placeholder comments ("// TODO", "// add logic here"), dead "#" links (make navigation/footer links scroll cleanly to sections or open working info modals), fake pulsing status dots, dummy non-functional buttons, or broken external image URLs (unsplash/picsum). Use bespoke inline SVGs, CSS mesh/surface treatments, HTML5 Canvas, or crisp vector cards.',
    '6. Whenever using `localStorage` or `sessionStorage` for persistent app data, ALWAYS wrap access in `try { ... } catch {}` with an in-memory fallback so the app runs cleanly both inside sandboxed iframes and standalone.',
    '7. Self-check before finishing: verify every DOM ID/selector referenced in JavaScript exists in the HTML, every form/button/tab/filter actually works end-to-end, all Sinhala/English labels are accurate and typo-free, and zero syntax or runtime errors remain.',
    photoAssetRule,
  ]
    .filter(Boolean)
    .join('\n');
}

/**
 * Maps API HTTP status codes and error messages into clear bilingual user-facing errors.
 */
export function mapGeminiError(
  status: number | null,
  rawMessage: string,
  uiLang: Language
): ApiErrorInfo {
  const lower = (rawMessage || '').toLowerCase();

  if (lower.includes('abort') || lower.includes('cancel')) {
    return {
      code: 'ABORTED',
      message:
        uiLang === 'si'
          ? 'උත්පාදනය පරිශීලකයා විසින් නවත්වන ලදී.'
          : 'Generation was cancelled.',
    };
  }

  if (status === 400 && (lower.includes('api key') || lower.includes('api_key_invalid'))) {
    return {
      code: 'INVALID_KEY',
      status: 400,
      message:
        uiLang === 'si'
          ? 'සේවාදායකයේ Gemini සැකසුම වලංගු නොවේ (400). කරුණාකර සේවා වින්‍යාසය පරීක්ෂා කර නැවත උත්සාහ කරන්න.'
          : 'Server Gemini key configuration rejected (400). Please check server environment configuration.',
    };
  }

  if (status === 401 || status === 403 || lower.includes('permission_denied') || lower.includes('api key not valid')) {
    return {
      code: 'INVALID_KEY',
      status: status ?? 403,
      message:
        uiLang === 'si'
          ? 'Gemini සේවා අවසරය ප්‍රතික්ෂේප විය (403). කරුණාකර මද වේලාවකින් නැවත උත්සාහ කරන්න.'
          : 'Gemini service permission denied (403). Please verify server configuration and retry.',
    };
  }

  if (status === 404 || lower.includes('not_found')) {
    return {
      code: 'MODEL_NOT_FOUND',
      status: 404,
      message:
        uiLang === 'si'
          ? 'තෝරාගත් Gemini මාදිලිය ලබාගත නොහැක (404). වෙනත් මාදිලියක් තෝරා නැවත උත්සාහ කරන්න.'
          : 'The selected Gemini model was not found (404). Try switching to another model in the selector.',
    };
  }

  if (status === 429 || lower.includes('resource_exhausted') || lower.includes('quota') || lower.includes('rate limit')) {
    return {
      code: 'RATE_LIMIT',
      status: 429,
      message:
        uiLang === 'si'
          ? 'API සීමාව ඉක්මවා ඇත (429). තත්පර කිහිපයකින් නැවත උත්සාහ කරන්න හෝ වේගවත් මාදිලියක් (gemini-3.5-flash-lite) තෝරන්න.'
          : 'Rate limit or quota exceeded (429). Wait a moment and retry, or switch to gemini-3.5-flash-lite.',
    };
  }

  if (
    status === 503 ||
    lower.includes('unavailable') ||
    lower.includes('high demand') ||
    lower.includes('overloaded')
  ) {
    return {
      code: 'UNAVAILABLE',
      status: 503,
      message:
        uiLang === 'si'
          ? 'මෙම Gemini මාදිලියට දැනට අධික ඉල්ලුමක් පවතී (503). කරුණාකර තත්පර කිහිපයකින් නැවත උත්සාහ කරන්න හෝ වෙනත් මාදිලියක් තෝරන්න.'
          : 'This Gemini model is experiencing temporary high demand (503). Please retry in a moment or switch models.',
    };
  }

  if (
    status === null &&
    (lower.includes('failed to fetch') ||
      lower.includes('network') ||
      lower.includes('err_internet') ||
      lower.includes('timeout') ||
      lower.includes('timed out') ||
      lower.includes('load failed') ||
      lower.includes('econnreset') ||
      lower.includes('etimedout'))
  ) {
    return {
      code: 'NETWORK',
      message:
        uiLang === 'si'
          ? 'අන්තර්ජාල සම්බන්ධතාවය පරීක්ෂා කරන්න. ස්වයංක්‍රීයව 2 වතාවක් උත්සාහ කළත් සම්බන්ධ වීමට නොහැකි වුණා. Wi-Fi හෝ Mobile Data සක්‍රිය දැයි බලා "නැවත උත්සාහ කරන්න" බොත්තම ඔබන්න.'
          : 'Could not connect after 2 automatic retries. Please check your Wi-Fi or mobile data connection and tap Retry.',
    };
  }

  return {
    code: 'UNKNOWN',
    status: status ?? undefined,
    message:
      rawMessage ||
      (uiLang === 'si'
        ? 'කේතය ජනනය කිරීමේදී දෝෂයක් ඇති විය. නැවත උත්සාහ කරන්න.'
        : 'An unexpected error occurred while generating your app. Please try again.'),
  };
}
