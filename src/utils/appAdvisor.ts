export type AppAdvisorMode = 'none' | 'discuss_app' | 'generate_prompt';

export interface ParsedAiStudioPromptCard {
  beforeText: string;
  promptText: string;
  afterText: string;
}

/**
 * Accurate, up-to-date architectural & feature inventory of වාසනා (Wasana AI).
 * Passed to Gemini whenever the user asks about this app itself, plans a new feature,
 * or asks for a copyable Sinhala AI Studio prompt.
 */
export const WASANA_APP_KNOWLEDGE_SUMMARY = `
[VERIFIED APP PROFILE: වාසනා (Wasana AI)]
- Creator / Admin: WAYL Ranaweera.
- Tech Stack: React 19 + Vite + TypeScript + Tailwind CSS on the frontend, Node.js Express backend (server.ts), Firebase Authentication & Cloud Firestore (user-isolated /users/{userId}/... collections with hardened security rules), per-account private 1 GB browser storage (IndexedDB keyed by user ID), and server-side Gemini Interactions API (gemini-helium / gemini-4-hydrogen / gemini-3.5-flash-lite / gemini-3.5-transcribe / gemini-3.8-flash-lite-tts).
- Language & Design: Bilingual Sinhala & English (Noto Sans Sinhala typography), mobile + desktop responsive dark glass UI.
- Real Built Features (ONLY claim these actually exist — be honest if something is NOT built yet):
  1. AI Chat & Live Grounded Facts: Streaming Sinhala/English friendly chat with instant live weather & hourly rain forecast (Open-Meteo), live USD/EUR/GBP/LKR exchange rates (ExchangeRate-API), Google News RSS headlines, exact device date/time & optional GPS location, saved notes memory, anti-stall guardrail, ask-then-show real web photo offer flow (confirms on "Hari"/"ඔව්"/"Yes" or one-tap button), real verified web photo cards (Wikimedia/NASA/og:image — 1 photo for singular, 4 for plural), and a small "Report Issue" button on every reply card.
  2. Live Voice Mode: Real-time Sinhala/English voice conversation with wake-word & turn detection, speech transcription, natural female TTS voice playback, and synced live typing.
  3. Website & Web App Builder + Multi-File Repair: Builds standalone modern HTML5 + CSS3 (@layer, custom properties, Grid/Flexbox) + ES2024+ web apps with PROJECT_MANIFEST metadata for smart iterative repair & continuation, plus a multi-file editor supporting modern React/TypeScript/Tailwind/Vite projects and instant preview/ZIP download.
  4. Photo Studio: Create new images (prompt-based) and edit uploaded photos (lighting, filters, crop, AI visual layers/objects) with fullscreen lightbox & download.
  5. Product Photo Price Finder (Sri Lanka): Upload or capture a product photo (mobile camera or desktop) to identify it and show major Sri Lankan stores, approximate LKR price ranges, buying tips, sources, and Sinhala read-aloud.
  6. Voice Daily Tasks & Timed Reminders: Speak or type daily tasks/reminders in Sinhala or English; AI parses due date/time/repeat/priority, saves privately in Firestore (with local fallback), and triggers background alerts & browser notifications.
  7. Real-Time Voice Notes (Private 1 GB Storage): Live Sinhala/English microphone speech-to-text, saves both to private Firestore notes and as real .txt files inside the user's private 1 GB Storage, with voice search & AI voice editing (create/append/replace/rename/delete).
  8. AI Voice Command Excel (.xlsx) Editor: Opens/edits real .xlsx spreadsheets with both instant coordinate voice dictation and AI natural-language Sinhala/English row/column edits, undo stack, change summary, and download.
  9. Sri Lanka Lottery Scanner & Results: Scan/upload a lottery ticket photo to read numbers and compare against Sri Lanka lottery results in Sinhala.
  10. Sri Lanka News & Built-in Web Browser: Latest Sinhala/English news feed with detailed report fetching, plus an in-app web browser proxy with reader mode and website inspection/tech analysis.
  11. Video, Film & MP3 Song Tools: Explore/extract supported videos & site video links, Live IPTV catalog card, AI story/drama generator with emotional voice & optional SFX, and MP3 song search/export.
  12. Admin Help Hub: Triggered by "admin help" — organizes Error/Bug/Issue folders and Fix -> New (refreshable upgrade ideas) & Fix -> Fix (including user-reported issues) with Sinhala AI Studio fix prompts.
  13. Accounts, Calls & Storage: Email/Google Sign-In, per-account isolated 1 GB storage quota & folder view, Contacts & Web Call signaling modal, Inbox modal, and network auto-retry (2x) with friendly Sinhala retry button.
- Honest Limits (state clearly if asked):
  - Free-tier Gemini keys cannot exceed daily/quota limits for built-in google_search grounding, so live weather/FX/news use direct free server APIs.
  - Cloud features (syncing reminders/notes across devices) require signing in to a user account; local browser fallback works when signed out.
  - Background timed notifications require the app tab/browser notification permission to be allowed.
`.trim();

/**
 * Detects when the user asks to create/give a copyable AI Studio prompt
 * (handles both "prompt" and common spelling "promt", in English, Singlish, or Sinhala).
 */
export function isPromptRequestForAiStudio(prompt: string): boolean {
  const trimmed = (prompt ?? '').trim();
  if (!trimmed) return false;
  const lower = trimmed.toLowerCase();

  const mentionsPromptWord =
    /\b(?:ai\s*studio\s*)?(?:promp?ts?)\b/i.test(lower) ||
    /(?:ප්‍රොම්ට්|ප්‍රොම්ප්ට්|ප්‍රොම්ප්|prompt\s*එක|promt\s*එක)/i.test(trimmed);
  if (!mentionsPromptWord) return false;

  // Exclude prompts where the user is literally asking to build a "prompt generator website/app"
  const wantsSeparateApp =
    /\b(?:build|create|make)\s+(?:a|an)\s+(?:prompt\s+generator|prompt\s+library)\s+(?:web\s*site|web\s*app|app|site)\b/i.test(
      lower
    );
  if (wantsSeparateApp) return false;

  return (
    /\b(?:give|write|generate|create|make|prepare|build|send|show|copy|need|want|provide|for)\b/i.test(
      lower
    ) ||
    /\b(?:ai\s*studio|100%|copy|sinhala|hadanna|hadala|denna|danna|ewanna|one|ona|oni|ekak|eka)\b/i.test(
      lower
    ) ||
    /(?:දෙන්න|ලබාදෙන්න|ලබා\s*දෙන්න|හදලා|හදන්න|ලියලා|ලියන්න|ඕන|ඔන|එකක්|සකසන්න|පිටපත්|සිංහලෙන්|සිංහලින්|කරගන්න|වැඩ\s*කරන)/.test(
      trimmed
    ) ||
    trimmed.length <= 45
  );
}

/**
 * Detects when the user is asking about THIS AI app (වාසනා / Wasana AI), its existing features,
 * or discussing adding/changing features inside THIS app.
 */
export function isAboutThisAppDiscussion(prompt: string): boolean {
  const trimmed = (prompt ?? '').trim();
  if (!trimmed) return false;
  const lower = trimmed.toLowerCase();

  const referencesThisApp =
    /\b(?:this\s+(?:ai\s+)?app|wasana\s+ai|this\s+application|this\s+assistant|your\s+app|your\s+features|me\s+(?:ai\s+)?app\s*(?:eka|ekata|eke|ekedi)|mema\s+(?:ai\s+)?app\s*(?:eka|ekata|eke)|me\s+system\s*(?:eka|ekata|eke)|ai\s*studio\s*app|me\s+ai\s+eka)\b/i.test(
      lower
    ) ||
    /(?:මෙම\s*(?:ai|AI)?\s*(?:ඇප්|app|යෙදුම)|මේ\s*(?:ai|AI)?\s*(?:ඇප්|app|යෙදුම)|ඔයාගේ\s*(?:ඇප්|app|පහසුකම්|විශේෂාංග)|වාසනා\s*(?:ඇප්|app|AI)|මේකට\s*අලුතින්|මේකෙ\s*තියෙන|මෙහි\s*(?:සදා|හදලා|තියෙන|ඇති|සිදුකිරීමට|සිදුකරන්න))/.test(
      trimmed
    );

  if (referencesThisApp) return true;

  // Common Sinhala/Singlish feasibility & modification questions referencing the current app
  const asksCapabilityOrChanges =
    /(?:එකතු\s*කරන්න\s*පු[ලළ]ුවන්ද|ඇඩ්\s*කරන්න\s*පු[ලළ]ුවන්ද|එක්කහු\s*කරන්න\s*පු[ලළ]ුවන්ද|හදන්න\s*පු[ලළ]ුවන්ද|වෙනස්\s*කම්\s*කරන්න\s*ඕන|වෙනස්කම්\s*මොනවද|මොනවද\s*වෙනස්\s*කරන්න\s*ඕන|අලුතින්\s*එකතු|තව\s*මොනවද\s*වෙනස්)/.test(
      trimmed
    ) ||
    /\b(?:can\s+(?:we|you|i)\s+add|possible\s+to\s+add|what\s+changes\s+(?:are|do\s+we)\s+need|ekathu\s+karanna\s+puluvanda|add\s+karanna\s+puluvanda|wenas\s*kam\s*monawada)\b/i.test(
      lower
    );

  return asksCapabilityOrChanges;
}

/**
 * Classifies whether a chat turn should activate Wasana AI's self-knowledge & AI Studio prompt advisor mode.
 */
export function resolveAppAdvisorMode(
  prompt: string,
  recentConversationText = ''
): AppAdvisorMode {
  if (isPromptRequestForAiStudio(prompt)) {
    return 'generate_prompt';
  }
  if (isAboutThisAppDiscussion(prompt)) {
    return 'discuss_app';
  }

  // Keep multi-turn planning conversation grounded if the previous turn was actively
  // discussing adding/changing features in Wasana AI and the user sends a short follow-up
  const trimmed = (prompt ?? '').trim();
  const prev = (recentConversationText ?? '').trim();
  if (
    trimmed.length >= 2 &&
    trimmed.length <= 160 &&
    /(?:වාසනා|Wasana AI|AI Studio\s*prompt|AI Studio ප්‍රොම්ට්|එකතු කරන්න පුළුවන්|වෙනස්කම්|අලුතින් එකතු)/.test(
      prev
    ) &&
    !/(?:weather|rain|කාලගුණ|වැසි|ඩොලර්|dollar|photo|පින්තූර|ඡායාරූප|ෆොටෝ|news|පුවත්)/i.test(
      trimmed
    )
  ) {
    return 'discuss_app';
  }

  return 'none';
}

const PROMPT_START_MARKER = '<!-- AI_STUDIO_PROMPT_START -->';
const PROMPT_END_MARKER = '<!-- AI_STUDIO_PROMPT_END -->';

/**
 * Extracts a copyable Sinhala AI Studio prompt block wrapped in exact markers.
 * Returns null when the reply has no AI Studio prompt card.
 */
export function extractAiStudioPromptCard(text: string): ParsedAiStudioPromptCard | null {
  const raw = text ?? '';
  const startIdx = raw.indexOf(PROMPT_START_MARKER);
  if (startIdx === -1) return null;

  const contentStart = startIdx + PROMPT_START_MARKER.length;
  const endIdx = raw.indexOf(PROMPT_END_MARKER, contentStart);
  const rawPrompt =
    endIdx === -1 ? raw.slice(contentStart) : raw.slice(contentStart, endIdx);
  const promptText = rawPrompt
    .replace(/^```(?:[a-z]+)?\s*/i, '')
    .replace(/\s*```$/, '')
    .trim();

  if (!promptText) return null;

  const beforeText = raw.slice(0, startIdx).trim();
  const afterText =
    endIdx === -1 ? '' : raw.slice(endIdx + PROMPT_END_MARKER.length).trim();

  return {
    beforeText,
    promptText,
    afterText,
  };
}
