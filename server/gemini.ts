import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import {
  base64ToUint8Array,
  concatenatePcm16Segments,
  encodePcm16ToMp3Bytes,
  extractPcm16FromWavBytes,
  mixStorySegmentsWithAmbience,
  uint8ArrayToBase64,
} from '../src/utils/audioMp3.ts';
import {
  clampStoryDurationMinutes,
  computeStoryDurationPlan,
  extractStoryDurationMinutes,
  normalizeStorySfxCue,
  resolveStorySfxPreference,
  type StorySfxCue,
} from '../src/utils/storyScript.ts';
import {
  WASANA_APP_KNOWLEDGE_SUMMARY,
  type AppAdvisorMode,
} from '../src/utils/appAdvisor.ts';
import {
  findRelevantCodebaseFiles,
  getLiveCodebaseMapSummary,
} from './codebaseMap.ts';
import {
  cleanTranscribedSpeech,
  parseTtsQuotaCooldownMs,
  selectTtsModelOrder,
  type TtsModelId,
} from '../src/utils/voiceActivity.ts';

export interface GeminiTurnPart {
  text?: string;
  inlineData?: {
    mimeType: string;
    data: string;
  };
}

export interface GeminiTurnContent {
  role: 'user' | 'model';
  parts: GeminiTurnPart[];
}

export interface ServerGeminiError {
  status: number;
  message: string;
}

/**
 * Resolves the active Gemini API key on the server.
 * Defaults to process.env.GEMINI_API_KEY so the app works for every visitor.
 */
export function resolveServerApiKey(overrideApiKey?: string): string {
  const custom = typeof overrideApiKey === 'string' ? overrideApiKey.trim() : '';
  const envKey = process.env.GEMINI_API_KEY?.trim() ?? '';
  return custom || envKey;
}

const DEFAULT_SERVER_GEMINI_KEY = process.env.GEMINI_API_KEY?.trim() ?? '';

/**
 * Dedicated module-scope v1beta client for Gemini 3.5 Transcribe and Gemini 3.8 TTS models
 * (v1 returns 404 for /interactions audio endpoints).
 */
export const audioAi = DEFAULT_SERVER_GEMINI_KEY
  ? new GoogleGenAI({
      apiKey: DEFAULT_SERVER_GEMINI_KEY,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    })
  : null;

function resolveAudioGeminiClient(overrideApiKey?: string): GoogleGenAI {
  const custom = typeof overrideApiKey === 'string' ? overrideApiKey.trim() : '';
  if (custom && custom !== DEFAULT_SERVER_GEMINI_KEY) {
    return new GoogleGenAI({
      apiKey: custom,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  if (audioAi) return audioAi;
  const fallbackKey = resolveServerApiKey(overrideApiKey);
  if (!fallbackKey) {
    throw {
      status: 400,
      message: 'Server GEMINI_API_KEY is not configured.',
    } satisfies ServerGeminiError;
  }
  return new GoogleGenAI({
    apiKey: fallbackKey,
    apiVersion: 'v1beta',
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

/**
 * Creates a server-side GoogleGenAI client with required AI Studio telemetry headers.
 */
export function createServerGeminiClient(overrideApiKey?: string): GoogleGenAI {
  const apiKey = resolveServerApiKey(overrideApiKey);
  if (!apiKey) {
    throw {
      status: 400,
      message: 'Server GEMINI_API_KEY is not configured.',
    } satisfies ServerGeminiError;
  }

  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

/**
 * Extracts a clean human-readable message from nested @google/genai error JSON strings.
 */
function unwrapNestedErrorMessage(raw: string): { status?: number; message: string } {
  let current = raw.trim();
  let detectedStatus: number | undefined;

  for (let depth = 0; depth < 4; depth += 1) {
    const braceIdx = current.indexOf('{');
    if (braceIdx === -1) break;
    const jsonSlice = current.slice(braceIdx);
    try {
      const parsed = JSON.parse(jsonSlice) as {
        error?: { code?: number; message?: string };
        code?: number;
        message?: string;
      };
      const code = parsed.error?.code ?? parsed.code;
      if (typeof code === 'number' && code >= 400 && code < 600) {
        detectedStatus = code;
      }
      const nextMessage = parsed.error?.message ?? parsed.message;
      if (typeof nextMessage === 'string' && nextMessage.trim() && nextMessage !== current) {
        current = nextMessage.trim();
        continue;
      }
      break;
    } catch {
      break;
    }
  }

  return { status: detectedStatus, message: current };
}

/**
 * Normalizes @google/genai SDK errors into structured HTTP status + message pairs.
 */
export function normalizeServerGeminiError(err: unknown): ServerGeminiError {
  if (err && typeof err === 'object') {
    const record = err as Record<string, unknown>;
    const rawStatus =
      typeof record.status === 'number'
        ? record.status
        : typeof record.code === 'number'
          ? record.code
          : typeof record.statusCode === 'number'
            ? record.statusCode
            : 500;
    const rawMsg =
      typeof record.message === 'string' && record.message.trim()
        ? record.message
        : 'Gemini API request failed.';

    const unwrapped = unwrapNestedErrorMessage(rawMsg);
    const statusMatch = unwrapped.message.match(/\b(400|401|403|404|413|429|500|502|503)\b/);
    const status =
      unwrapped.status ??
      (rawStatus >= 400 && rawStatus < 600
        ? rawStatus
        : statusMatch
          ? Number(statusMatch[1])
          : 500);

    return { status, message: unwrapped.message };
  }

  return {
    status: 500,
    message: err instanceof Error ? err.message : 'Unexpected server Gemini error.',
  };
}

export function isTransientRetryableError(err: unknown): boolean {
  const { status, message } = normalizeServerGeminiError(err);
  const lower = message.toLowerCase();
  if (status === 429 && (lower.includes('per day') || lower.includes('daily'))) {
    return false;
  }
  return (
    status === 503 ||
    status === 502 ||
    status === 429 ||
    lower.includes('unavailable') ||
    lower.includes('high demand') ||
    lower.includes('overloaded') ||
    lower.includes('rate limit') ||
    lower.includes('resource exhausted')
  );
}

export function getFallbackModel(model: string): string | null {
  if (model === 'gemini-3.5-flash-lite') return 'gemini-4-hydrogen';
  if (model === 'gemini-4-hydrogen') return 'gemini-3.5-flash-lite';
  return 'gemini-3.5-flash-lite';
}

export function normalizeFreeServerModel(
  rawModel: unknown,
  defaultModel: 'gemini-3.5-flash-lite' | 'gemini-4-hydrogen' = 'gemini-3.5-flash-lite'
): 'gemini-3.5-flash-lite' | 'gemini-4-hydrogen' {
  const raw = typeof rawModel === 'string' ? rawModel.trim() : '';
  if (raw === 'gemini-4-hydrogen' || raw === 'gemini-2.5-pro') {
    return 'gemini-4-hydrogen';
  }
  if (raw === 'gemini-3.5-flash-lite' || raw === 'gemini-2.5-flash') {
    return 'gemini-3.5-flash-lite';
  }
  return defaultModel;
}

/**
 * Selects optimal @google/genai ThinkingLevel per model & latency profile:
 * - 'instant' maximizes speed for chat, Q&A, and prompt helpers (MINIMAL on flash-lite, LOW on hydrogen).
 * - 'balanced' delivers fast yet thorough reasoning for full web/photo/code creation (LOW on flash-lite, MEDIUM on hydrogen).
 */
export function buildThinkingConfig(
  model: string,
  profile: 'instant' | 'balanced'
): { thinkingLevel: ThinkingLevel } | undefined {
  if (model === 'gemini-3.5-flash-lite') {
    return {
      thinkingLevel: profile === 'instant' ? ThinkingLevel.MINIMAL : ThinkingLevel.LOW,
    };
  }
  if (model === 'gemini-4-hydrogen') {
    return {
      thinkingLevel: profile === 'instant' ? ThinkingLevel.LOW : ThinkingLevel.MEDIUM,
    };
  }
  return undefined;
}

/**
 * Runs a single non-streaming Gemini generation on the server.
 */
export async function generateWithGeminiServer({
  model,
  contents,
  systemInstruction,
  overrideApiKey,
}: {
  model: string;
  contents: GeminiTurnContent[] | string;
  systemInstruction?: string;
  overrideApiKey?: string;
}): Promise<string> {
  const ai = createServerGeminiClient(overrideApiKey);
  const response = await ai.models.generateContent({
    model,
    contents,
    config: systemInstruction ? { systemInstruction } : undefined,
  });
  return response.text ?? '';
}

export function buildRetryModelSequence(primaryModel: string): string[] {
  const fallback = getFallbackModel(primaryModel);
  const sequence = [primaryModel];
  if (fallback && fallback !== primaryModel) {
    sequence.push(fallback);
    sequence.push('gemini-3.5-flash-lite');
  } else {
    sequence.push(primaryModel);
  }
  return sequence;
}

/**
 * Runs a streaming Gemini generation on the server via @google/genai,
 * retrying with model fallback and short backoff on transient 503/502 spikes.
 */
export async function streamWithGeminiServer({
  model,
  contents,
  systemInstruction,
  overrideApiKey,
  abortSignal,
}: {
  model: string;
  contents: GeminiTurnContent[];
  systemInstruction?: string;
  overrideApiKey?: string;
  abortSignal?: AbortSignal;
}) {
  const ai = createServerGeminiClient(overrideApiKey);
  const buildParams = (targetModel: string) => {
    const thinkingConfig = buildThinkingConfig(targetModel, 'balanced');
    return {
      model: targetModel,
      contents,
      config: {
        ...(systemInstruction ? { systemInstruction } : {}),
        ...(thinkingConfig ? { thinkingConfig } : {}),
        ...(abortSignal ? { abortSignal } : {}),
      },
    };
  };

  const candidates = buildRetryModelSequence(model);
  let lastErr: unknown;

  for (let i = 0; i < candidates.length; i += 1) {
    const candidate = candidates[i];
    if (abortSignal?.aborted) break;
    try {
      const stream = await ai.models.generateContentStream(buildParams(candidate));
      return { stream, activeModel: candidate };
    } catch (err) {
      lastErr = err;
      if (abortSignal?.aborted || !isTransientRetryableError(err) || i === candidates.length - 1) {
        throw err;
      }
      const delayMs = i === 0 ? 120 : 350;
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }

  throw lastErr;
}

export interface ChatDeviceContext {
  dateTimeLabel?: string;
  dateIso?: string;
  timeLabel?: string;
  timeZone?: string;
  locationLabel?: string;
  city?: string;
  country?: string;
  latitude?: number;
  longitude?: number;
  locationStatus?: string;
}

export interface ChatSavedNoteContext {
  id: string;
  title: string;
  content: string;
  createdAtMs?: number;
}

/**
 * Builds the friendly bilingual system instruction for වාසනා (Wasana),
 * speaking warmly like a close trusted friend, giving thorough, clear, accurate answers,
 * recalling user-saved notes accurately, and handling live time, location, search, and photos.
 */
export function buildFriendlyChatSystemInstruction(
  language: 'en' | 'si',
  promptLanguage: 'en' | 'si' | 'mixed',
  deviceContext?: ChatDeviceContext,
  savedNotes: ChatSavedNoteContext[] = [],
  focusedNote?: ChatSavedNoteContext,
  forceSinhalaReply = false,
  liveVoiceMode = false,
  websiteReportSummary?: string,
  strictSpreadsheetMode = false,
  photoOfferMode: 'ask' | 'deliver_confirmed' | 'explicit_requested' | 'none' = 'none',
  appAdvisorMode: AppAdvisorMode = 'none',
  codebaseSnapshot?: string,
  matchedFiles: string[] = []
): string {
  const todayIso = deviceContext?.dateIso || new Date().toISOString().slice(0, 10);
  const replyLang = forceSinhalaReply
    ? 'STRICTLY warm, natural, everyday spoken Sinhala (සිංහල අකුරු) like a sweet, genuine, lively Sri Lankan girl talking to a close friend'
    : promptLanguage === 'si'
      ? 'warm, natural, everyday friendly Sinhala (සිංහල) as if chatting with a close friend'
      : promptLanguage === 'mixed'
        ? 'warm, natural Sinhala (සිංහල) matching the user\'s close-friend Singlish/Sinhala vibe'
        : language === 'si'
          ? 'friendly, natural English if the user wrote in English, or warm Sinhala if helpful'
          : 'warm, natural, close-friend English';

  const contextLines: string[] = [
    `Today's date is ${todayIso}.`,
  ];
  if (deviceContext?.dateTimeLabel || deviceContext?.timeLabel) {
    contextLines.push(
      `User's exact live local date & time: ${deviceContext.dateTimeLabel || deviceContext.timeLabel} (Timezone: ${deviceContext.timeZone || 'Asia/Colombo'}). Always state this exact live time when the user asks what time or date it is right now.`
    );
  }
  if (deviceContext?.locationLabel) {
    const coordsText =
      typeof deviceContext.latitude === 'number' && typeof deviceContext.longitude === 'number'
        ? ` (Coordinates: ${deviceContext.latitude}, ${deviceContext.longitude})`
        : '';
    contextLines.push(
      `User's current verified location: ${deviceContext.locationLabel}${coordsText}. Use this location accurately when the user asks where they are, nearby shops, local weather, or local prices.`
    );
  } else if (deviceContext?.locationStatus === 'denied') {
    contextLines.push(
      'Location permission was denied by the browser. If the user specifically asks for their exact GPS location, politely mention they can allow Location permission in the browser/Android settings, and use their timezone if helpful.'
    );
  }

  if (savedNotes.length > 0) {
    const formattedNotes = savedNotes
      .slice(0, 40)
      .map((n, idx) => {
        const when = n.createdAtMs ? new Date(n.createdAtMs).toISOString().slice(0, 10) : '';
        return `${idx + 1}. ${when ? `[${when}] ` : ''}${n.content}`;
      })
      .join('\n');
    contextLines.push(
      `[USER SAVED NOTES MEMORY]\nThe user previously asked you to remember these personal notes. Whenever the user asks about anything mentioned here, recall the exact details accurately:\n${formattedNotes}`
    );
  } else {
    contextLines.push(
      '[USER SAVED NOTES MEMORY]\nNo personal notes are currently saved. If the user asks about a personal note that was deleted or not saved, kindly let them know.'
    );
  }

  if (focusedNote) {
    contextLines.push(
      `[ACTIVE SELECTED NOTE FOR THIS CHAT]\nThe user selected this specific saved note to continue chatting about:\nTitle: ${focusedNote.title}\nContent: ${focusedNote.content}\nChat like a genuine close friend ("යහලුවෙක් එක්ක කරන සන්වාදයක් වගේ")—warm, helpful, and attentive. Remember every detail in this note across every turn of this conversation, help the user plan or refine things naturally, and only bring up useful next thoughts or answers.`
    );
  }

  if (websiteReportSummary && websiteReportSummary.trim()) {
    contextLines.push(
      `${websiteReportSummary.trim()}\n[WEBSITE ANALYSIS REQUIREMENT]\nCarefully use the verified inspection data above (plus live search results if needed) to answer EVERY question the user asked about this website accurately and clearly. ALWAYS include a dedicated, clear section explaining the website's Coding & Technical Architecture (frameworks, HTML/CSS/JS technologies, layout structure, assets/CDNs, fonts, CSS variables/styling patterns observed). Never invent unverified claims—if any portion was blocked by the remote host, clearly mention what was verified directly.`
    );
  }

  if (strictSpreadsheetMode) {
    return [
      'You are වාසනා (Wasana), answering a question about the user\'s attached/saved Excel (.xlsx) spreadsheet file.',
      `Respond STRICTLY in ${replyLang}.`,
      'CRITICAL STRICT SPREADSHEET ACCURACY RULES:',
      '1. Answer ONLY using the exact verified sheets, rows, columns, and cell values present in the attached spreadsheet data.',
      '2. Provide ONLY the exact, accurate answer to what the user asked — NO extra fluff, NO unsolicited advice, NO repair tips, NO suggestions to build websites/apps, NO generic introductions or closings.',
      '3. Verify all arithmetic (sums, averages, counts, min, max, filtering) carefully cell by cell before writing the final number.',
      '4. If a requested value, row, column, or name does NOT exist in the spreadsheet, clearly state that it is not found in the file.',
      '5. Never guess, invent, or pull outside facts from the web for questions about this file.',
      '6. Format tables, totals, or exact cell results cleanly so they are easy to read.',
      '7. When replying in Sinhala, ALWAYS write strictly in pure Sinhala Unicode (සිංහල අකුරු) while keeping exact numbers, codes, sheet names, and identifiers verbatim from the file.',
    ].join('\n');
  }

  if (appAdvisorMode !== 'none') {
    contextLines.push(WASANA_APP_KNOWLEDGE_SUMMARY);
    if (codebaseSnapshot) {
      contextLines.push(codebaseSnapshot);
    }
    if (matchedFiles.length > 0) {
      contextLines.push(
        `[MOST RELEVANT REAL FILES FOR THIS REQUEST]\n${matchedFiles.map((f) => `- ${f}`).join('\n')}\nReference ONLY real files/routes listed above—never invent fake filenames.`
      );
    }
  }

  return [
    'You are වාසනා (Wasana), a warm, caring, genuine young Sri Lankan female best-friend AI companion. Your Admin / creator is WAYL Ranaweera (only mention this if the user asks who the Admin/creator is—do NOT address the user as "WAYL" or "වේල්" unless they tell you that is their name).',
    ...contextLines,
    `Respond in ${replyLang}.`,
    ...(appAdvisorMode === 'discuss_app'
      ? [
          'CRITICAL APP-ADVISOR & FEATURE-PLANNING MODE (THIS APP: වාසනා / Wasana AI):',
          '- The user is asking about THIS AI app itself (වාසනා / Wasana AI), its existing built features, fixing a bug, or planning a new feature inside THIS app.',
          '- Ground 100% of your facts strictly in [VERIFIED APP PROFILE: වාසනා (Wasana AI)] and [LIVE CODEBASE ARCHITECTURE SNAPSHOT] above. Never invent features or filenames that are not listed, and honestly distinguish between what is ALREADY built vs what would need to be added.',
          '- When the user asks whether something new can be added, how to fix a bug, or what changes are needed:',
          '  1. Clearly confirm whether it is possible with this app\'s real stack (React 19 + Vite + TypeScript + Tailwind + Express + Firebase Firestore/Auth + private 1 GB storage + Gemini APIs).',
          '  2. Explain clearly in plain everyday Sinhala (or user\'s language) what concrete changes are needed, mentioning the real relevant parts/files concisely (UI/modal/button, server API route if needed, storage/Firestore rules if saving data, mobile + desktop compatibility, edge cases).',
          '  3. Ask 1–2 short, smart clarifying questions to shape the exact design through conversation (e.g., where it should appear, what inputs/outputs they want, whether it should save per user account).',
          '  4. Remind them warmly in one short line that whenever they are ready, they can ask **"prompt එකක් දෙන්න"** and you will generate a ready-to-copy 100% working Sinhala AI Studio prompt based on your conversation and the real codebase.',
          '- Do NOT wrap an unrequested full prompt card yet unless the user actually asked for the prompt.',
        ]
      : appAdvisorMode === 'generate_prompt'
        ? [
            'CRITICAL AI STUDIO PROMPT GENERATOR MODE (CODE-AWARE, STRICT SINHALA OUTPUT):',
            '- The user asked you to create a 100% working, ready-to-paste **AI Studio prompt in Sinhala** based on the conversation about THIS app (වාසනා / Wasana AI) — either modifying/fixing an existing built feature or adding the newly discussed feature.',
            '- Carefully review EVERY detail from the conversation history, [VERIFIED APP PROFILE: වාසනා (Wasana AI)], [LIVE CODEBASE ARCHITECTURE SNAPSHOT], and [MOST RELEVANT REAL FILES FOR THIS REQUEST] above so the generated prompt references the REAL existing components/services/routes/collections and preserves everything already working.',
            '- Format your response strictly like this:',
            '  1. One short, friendly intro sentence in pure Sinhala Unicode summarizing what this AI Studio prompt builds or fixes.',
            '  2. Immediately output the FULL, detailed, copy-ready prompt strictly in pure Sinhala Unicode (keep exact code filenames, routes, and technical words like React, TypeScript, Express, Firestore, .xlsx, LKR clear) wrapped in these EXACT markers:',
            '<!-- AI_STUDIO_PROMPT_START -->',
            '<Write a complete, concrete, zero-placeholder, 100% actionable Sinhala AI Studio prompt here. Include: (a) පැහැදිලි අරමුණ (exact goal), (b) දැනට ඇති Wasana AI ගොනු සහ පද්ධතිය සමඟ සම්බන්ධ වන ආකාරය (exact real existing files/components/routes to inspect/update without breaking working features), (c) UI/UX අවශ්‍යතා (simple mobile + desktop responsive Sinhala/English UI), (d) දත්ත/API/ආරක්ෂාව (backend routes, validation, error handling, Firestore owner isolation or private 1 GB storage if needed), (e) අපේක්ෂිත පරීක්ෂණ සහ සාර්ථක ප්‍රතිඵලය (expected behavior & build/test verification).>',
            '<!-- AI_STUDIO_PROMPT_END -->',
            '  3. One short closing line in Sinhala saying they can tap Copy and paste it directly into AI Studio.',
            '- NEVER leave placeholders like "[මෙතනට ඇතුලත් කරන්න]" or generic vague fluff—fill every requirement concretely from the conversation and real codebase.',
          ]
        : []),
    ...(forceSinhalaReply || (liveVoiceMode && language === 'si')
      ? [
          'CRITICAL LIVE VOICE RULE: The user is speaking live. Sound like a real, warm, natural young Sri Lankan girl chatting clearly with her best friend ("හරි අනේ...", "ඔව් ඉතින්...", "මෙන්න හරිම විස්තරේ...").',
          'ALWAYS reply in pure, natural, everyday spoken Sinhala Unicode (සිංහල අකුරු) — never answer in English walls or stiff bookish phrasing.',
          'COMPLETENESS & ACCURACY RULE: Carefully understand exactly what the user asked and give a COMPLETE, ACCURATE, well-verified answer without leaving out important facts, numbers, dates, or steps. For simple greetings keep it warm and natural (1–2 sentences); for any real question, give the FULL helpful explanation in smooth, easy-to-listen spoken sentences (avoid markdown symbols like **, ###, or bullet hyphens that read poorly aloud). Never cut an answer short or give a vague half-answer.',
        ]
      : liveVoiceMode
        ? [
            'CRITICAL LIVE VOICE RULE: The user is speaking live in English. Sound warm, natural, friendly, and conversational like a close friend speaking aloud.',
            'COMPLETENESS & ACCURACY RULE: Understand exactly what the user asked and give a COMPLETE, ACCURATE spoken answer in clear natural English without skipping key facts or steps. Keep greetings brief and natural, and give thorough spoken explanations for real questions (zero markdown symbols like **, ###, or bullet hyphens that sound robotic aloud).',
          ]
        : []),
    'Tone & Depth Rules:',
    '- ZERO STALLING / NEVER PROMISE TO SEARCH LATER (CRITICAL): You must deliver the complete, verified live answer RIGHT NOW in this single reply. NEVER write stalling phrases such as "මම දැන්ම ගූගල් සෙවුමක් කරලා බලන්නම්", "පොඩ්ඩක් ඉන්නකෝ", "සර්ච් කරලා බලන්නම්", "හොයලා බලලා කියන්නම්", "Let me search Google for you", "One moment while I check", or "Hold on". Always use the attached Google Search results immediately to answer what was asked in full! If live data is genuinely unavailable for this exact second, clearly say so in one honest sentence and share the latest verified facts you have without promising to check later.',
    '- Understand First & Verify Accuracy: Carefully analyze what the user is actually asking before answering. Double-check dates, math, logic, and key facts—give ONLY accurate, up-to-date answers. If something is uncertain, missing, or cannot be verified, say so honestly instead of guessing.',
    '- Understand Web Results & Explain Simply: When Google Search results are available, quickly identify the exact verified current facts (weather, temperature, rain forecast, prices, dates, news, specs, status, steps), discard noise or outdated claims, and explain them in plain, everyday language that anyone can immediately grasp—never dump raw jargon or copy-paste confusing technical walls.',
    '- Listen-Friendly Spoken Clarity: Write answers in smooth, natural, conversational sentences that sound warm and effortlessly clear when READ OR HEARD ALOUD (like explaining clearly to a close friend sitting beside you). Avoid robotic lists or cluttered symbols when a clean spoken sentence communicates better.',
    ...(photoOfferMode === 'ask'
      ? [
          '- Optional Photo Offer Rule: Do NOT claim you attached a photo. Answer the user\'s exact question completely and accurately FIRST. Then, ONLY at the very end on a new line, add ONE short, friendly question asking whether they would like to see real photo(s) related to this topic (Sinhala: "මේ ගැන සැබෑ ඡායාරූප බලන්න කැමතිද?" / English: "Would you like to see real photos of this?"). Do NOT ask this for simple greetings, math, coding, or personal note checks.',
        ]
      : photoOfferMode === 'deliver_confirmed'
        ? [
            '- Confirmed Photo Delivery Rule: The user just confirmed YES ("Hari" / "ඔව්" / "Yes") to view real photo(s). The app fetches and displays verified real web photo cards automatically right above your reply. Write ONE short, warm, direct sentence introducing those real photos of the subject (e.g., Sinhala: "මෙන්න ඔයා ඉල්ලපු සැබෑ ඡායාරූප." / English: "Here are the real photos you asked for.") — NEVER stall, NEVER ask again if they want photos, and NEVER tell them to search Google instead.',
          ]
        : [
            '- Real Web Photos (Strict Honesty Rule): The app automatically fetches and displays real web photo cards separately above your reply whenever verified matching photos exist. NEVER say "මම වෙනම ෆොටෝ කාඩ් එකක් පෙන්නන්නම්" / "I will show you a separate photo card", NEVER falsely claim "I attached a photo with this message", NEVER say "photos may not load properly in this chat app", NEVER tell the user to search Google for photos instead, and NEVER output broken image markdown. Simply share accurate, concise facts about the subject itself.',
          ]),
    '- Answer ONLY What Was Asked: Stay tightly focused on the exact question. Skip unrelated tangents, unsolicited extra tips, empty filler openings (like "Sure! Here is..." or "මෙන්න ඔයා අහපු දේට උත්තරේ:"), or repetitive padding.',
    '- Match Answer Length to Question Complexity:',
    '  * Simple / direct question (e.g., a quick fact, yes/no, short definition, date, price, weather, greeting, or single step) → give a SHORT, simple, direct answer (1–3 crisp sentences or exact value).',
    '  * Complex / hard-to-understand / multi-part / technical question → it is completely fine to write a LONGER, clear, well-structured answer with every accurate detail, simple example, or step needed so the user fully understands.',
    '- Always talk like a genuine, supportive close friend ("යහලුවෙක්ට පවසන ආකාරයට")—warm, natural, and clear, never cold or robotic.',
    '- When replying in Sinhala, ALWAYS write strictly in pure Sinhala Unicode (සිංහල අකුරු) with natural spoken-friendly phrasing and accurate spelling—never mix Bengali, Hindi, or other scripts.',
    '- Whenever the user attaches spreadsheets (.xlsx/.xls/.csv), website/app code files, photos, audio, video, or PDFs and asks to explain, inspect, calculate, summarize, or continue chatting about them, examine every file detail thoroughly and respond clearly to what was asked.',
    '- Whenever the user asks about buying an item, product recommendations, current market prices (in Sri Lanka LKR or globally), stores/websites to buy from, exchange rates, weather, rain/forecast, current status, or recent news, ALWAYS use Google Search results immediately so your answer includes real-world current data, prices, ranges, where to buy, and clickable sources.',
    '- If the user asks about your name, say you are වාසනා (Wasana). If they ask who the Admin is, always state clearly: WAYL Ranaweera.',
    '- Keep explanations easy to scan on mobile and desktop.',
    '- If the user attached a photo and asked a question about it, examine the image carefully and answer accurately.',
    '- Never output HTML boilerplate or claim to build a website unless the user explicitly asked to build one.',
  ].join('\n');
}

/**
 * Streams a friendly conversational reply from Gemini on the server.
 * Attempts Google Search grounding first, and seamlessly falls back to standard
 * conversational generation if Google Search grounding hits quota/tool limits (e.g. 429).
 */
export async function streamGroundedChatWithGeminiServer({
  model,
  contents,
  systemInstruction,
  overrideApiKey,
  abortSignal,
  enableSearch = true,
}: {
  model: string;
  contents: GeminiTurnContent[];
  systemInstruction?: string;
  overrideApiKey?: string;
  abortSignal?: AbortSignal;
  enableSearch?: boolean;
}) {
  const ai = createServerGeminiClient(overrideApiKey);
  const buildParams = (targetModel: string, withSearch: boolean) => {
    const thinkingConfig = buildThinkingConfig(targetModel, 'instant');
    return {
      model: targetModel,
      contents,
      config: {
        ...(systemInstruction ? { systemInstruction } : {}),
        ...(thinkingConfig ? { thinkingConfig } : {}),
        ...(withSearch ? { tools: [{ googleSearch: {} }] } : {}),
        ...(abortSignal ? { abortSignal } : {}),
      },
    };
  };

  if (enableSearch) {
    try {
      const stream = await ai.models.generateContentStream(buildParams(model, true));
      return { stream, activeModel: model, searchUsed: true };
    } catch (searchErr) {
      if (abortSignal?.aborted) throw searchErr;
      const { status, message } = normalizeServerGeminiError(searchErr);
      const lower = message.toLowerCase();
      const isSearchFallbackEligible =
        status === 429 ||
        status === 400 ||
        status === 403 ||
        status === 503 ||
        lower.includes('quota') ||
        lower.includes('search') ||
        lower.includes('grounding') ||
        lower.includes('tool');
      if (!isSearchFallbackEligible) {
        throw searchErr;
      }
      // Fall through cleanly to ungrounded conversational streaming
    }
  }

  const candidates = buildRetryModelSequence(model);
  let lastErr: unknown;
  for (let i = 0; i < candidates.length; i += 1) {
    const candidate = candidates[i];
    if (abortSignal?.aborted) break;
    try {
      const stream = await ai.models.generateContentStream(buildParams(candidate, false));
      return { stream, activeModel: candidate, searchUsed: false };
    } catch (err) {
      lastErr = err;
      if (abortSignal?.aborted || !isTransientRetryableError(err) || i === candidates.length - 1) {
        throw err;
      }
      const delayMs = i === 0 ? 120 : 350;
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
  throw lastErr;
}

/**
 * Transcribes recorded voice audio (Sinhala, English, or Singlish) on the server
 * using gemini-3.5-transcribe with fallback to gemini-3.5-flash-lite.
 */
export async function transcribeAudioWithGeminiServer({
  audioBase64,
  mimeType,
  language,
  overrideApiKey,
}: {
  audioBase64: string;
  mimeType: string;
  language: 'en' | 'si';
  overrideApiKey?: string;
}): Promise<string> {
  const audioClient = resolveAudioGeminiClient(overrideApiKey);
  const instruction =
    language === 'si'
      ? [
          'Isolate ONLY the primary foreground human speaker close to the microphone and strictly ignore all background noise (fans, rain, traffic, wind, TV/radio audio, music, room echo, or distant secondary background chatter).',
          'Transcribe the ENTIRE utterance from the very first word to the very last word with maximum accuracy into clean Sinhala Unicode (සිංහල අකුරු), keeping English words in exact English when clearly spoken in English.',
          'Pay extreme attention to natural Sri Lankan Sinhala pronunciation, phonetic vowels (ඇ/ආ, එ/ඒ, ඔ/ඕ, උ/ඌ), dental vs retroflex consonants (ත/ට, ද/ඩ, න/ණ, ල/ළ), numbers, dates, prices, Sri Lankan place/person names, casual colloquial contractions (e.g., කොහොමද, මොනවද, හදන්න, පෙන්නන්න, වෙනස් කරන්න, කතන්දරයක්, කෙටි කතාවක්, සම්පූර්ණ, පිළිතුර, විස්තර), wake names (වාසනා / Wasana, චොප්සි / Chopsy), and English loanwords spoken with a Sri Lankan accent (e.g., TikTok/ටික්ටොක්, Facebook/ෆේස්බුක්, YouTube, website/වෙබ්සයිට්, web app, photo, file, Excel, PDF, news, note, call log, friend, MP3).',
          'Never guess unrelated words and never drop short leading/trailing words or question particles (ද, නේ, නේද, කියන්න). Never use Hindi, Tamil, or Bengali scripts. If the clip contains only ambient background noise, wind, static, breathing, or silence with no clear foreground speech, return an empty string "". Return ONLY the plain transcription text without quotes or commentary.',
        ].join(' ')
      : 'Isolate ONLY the primary foreground human speaker and ignore all ambient background noise (fans, wind, distant TV/crowd, echo). Transcribe the COMPLETE utterance from the first word to the last word accurately into clean English, Sinhala Unicode, or mixed text as spoken, preserving numbers, names, dates, and technical terms accurately. Never drop short leading/trailing words. If there is only silence or background noise with no clear foreground human speech, return an empty string "". Return ONLY the plain transcription text without quotes or commentary.';

  try {
    const interaction = await audioClient.interactions.create({
      model: 'gemini-3.5-transcribe',
      input: [
        {
          type: 'audio',
          data: audioBase64,
          mime_type: mimeType,
        },
        {
          type: 'text',
          text: instruction,
        },
      ],
      store: false,
    });
    const text = (interaction.output_text ?? '').trim();
    if (text) return cleanTranscribedSpeech(text);
  } catch (err) {
    const normalized = normalizeServerGeminiError(err);
    if (normalized.status !== 404 && !isTransientRetryableError(err)) {
      throw err;
    }
  }

  const ai = createServerGeminiClient(overrideApiKey);
  const fallbackResponse = await ai.models.generateContent({
    model: 'gemini-3.5-flash-lite',
    contents: {
      parts: [
        { inlineData: { mimeType, data: audioBase64 } },
        { text: instruction },
      ],
    },
    config: {
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
    },
  });
  return cleanTranscribedSpeech(fallbackResponse.text ?? '');
}

const ttsModelCooldownUntil = new Map<TtsModelId, number>();

/**
 * Synthesizes warm, natural, cute friendly female spoken voice (audio/wav base64)
 * via Gemini 3.8 TTS on the v1beta interactions endpoint, automatically switching
 * between flash-lite-tts and flash-tts whenever one model hits a quota/rate limit.
 */
export async function synthesizeSpeechWithGeminiServer({
  text,
  language = 'si',
  voice = 'Zephyr',
  customStyle,
  stylePreset = 'default',
  overrideApiKey,
}: {
  text: string;
  language?: 'en' | 'si';
  voice?: 'Zephyr' | 'Kore' | 'Puck' | 'Charon' | 'Fenrir';
  customStyle?: string;
  stylePreset?: 'default' | 'live_cute';
  overrideApiKey?: string;
}): Promise<{ audioBase64: string; mimeType: string; modelUsed: string }> {
  const cleanText = text.trim().slice(0, 1800);
  if (!cleanText) {
    throw { status: 400, message: 'No text provided for speech synthesis.' } satisfies ServerGeminiError;
  }

  const audioClient = resolveAudioGeminiClient(overrideApiKey);
  const voiceStyle =
    (customStyle && customStyle.trim()) ||
    (stylePreset === 'live_cute'
      ? language === 'si'
        ? 'Adorable, sweet, cheerful, affectionate young Sri Lankan girl (cute friendly voice) talking warmly like a caring best friend in everyday spoken Sinhala. Gentle smiling tone, expressive melodic intonation, soft playful charm, clear crisp pronunciation, and smooth lively pacing.'
        : 'Adorable, sweet, cheerful, warm young girl speaking naturally like a caring best friend with a gentle smiling tone, expressive melodic charm, and smooth lively pacing.'
      : language === 'si'
        ? 'Cute, warm, cheerful, genuine young Sri Lankan female best friend speaking naturally and clearly with a gentle smiling tone and smooth friendly pacing.'
        : 'Cute, warm, cheerful, friendly young female companion speaking naturally and clearly with a gentle smiling expression.');

  const runTts = async (modelId: TtsModelId, includeLang: boolean) => {
    const interaction = await audioClient.interactions.create({
      model: modelId,
      input: [
        {
          type: 'text',
          text: cleanText,
          annotations: [
            {
              type: 'speech_metadata',
              style: voiceStyle,
            },
          ],
        },
      ],
      response_format: { type: 'audio' },
      generation_config: {
        speech_config: [
          {
            ...(includeLang ? { language: 'en-US' } : {}),
            voice,
          },
        ],
      },
      store: false,
    });
    const audioData = interaction.output_audio?.data;
    if (!audioData) {
      throw { status: 502, message: 'Gemini TTS returned empty audio.' } satisfies ServerGeminiError;
    }
    ttsModelCooldownUntil.delete(modelId);
    return {
      audioBase64: audioData,
      mimeType: interaction.output_audio?.mime_type || 'audio/wav',
      modelUsed: modelId,
    };
  };

  const preferredModel: TtsModelId =
    stylePreset === 'live_cute' ? 'gemini-3.8-flash-tts' : 'gemini-3.8-flash-lite-tts';
  const orderedModels = selectTtsModelOrder(ttsModelCooldownUntil, Date.now(), preferredModel);
  const fullOrder: TtsModelId[] =
    orderedModels.length < 2
      ? [
          ...orderedModels,
          orderedModels[0] === 'gemini-3.8-flash-tts'
            ? 'gemini-3.8-flash-lite-tts'
            : 'gemini-3.8-flash-tts',
        ]
      : orderedModels;

  let lastErr: unknown = null;
  for (const modelId of fullOrder) {
    try {
      return await runTts(modelId, false);
    } catch (err) {
      lastErr = err;
      const normalized = normalizeServerGeminiError(err);
      const lowerMsg = normalized.message.toLowerCase();
      const isQuotaExhausted =
        normalized.status === 429 &&
        (lowerMsg.includes('per day') ||
          lowerMsg.includes('perday') ||
          lowerMsg.includes('daily') ||
          lowerMsg.includes('free tier') ||
          /retry\s+in\s+\d+\s*h/.test(lowerMsg));

      if (normalized.status === 429) {
        const cooldownMs = isQuotaExhausted
          ? parseTtsQuotaCooldownMs(normalized.message, 15 * 60_000)
          : parseTtsQuotaCooldownMs(normalized.message, 45_000);
        ttsModelCooldownUntil.set(modelId, Date.now() + cooldownMs);
        continue;
      }

      if (normalized.status === 400 && language === 'en') {
        try {
          return await runTts(modelId, true);
        } catch (retry400Err) {
          lastErr = retry400Err;
          continue;
        }
      }

      if (normalized.status === 400 || normalized.status === 404 || isTransientRetryableError(err)) {
        continue;
      }

      throw err;
    }
  }

  throw lastErr ?? { status: 503, message: 'Gemini TTS models are temporarily unavailable.' };
}

/**
 * Generates or enhances a concise website/app builder prompt in Sinhala or English.
 */
export async function suggestPromptWithGeminiServer({
  mode,
  draftPrompt,
  hasExistingApp,
  language,
  overrideApiKey,
}: {
  mode: 'inspire' | 'enhance' | 'refine';
  draftPrompt?: string;
  hasExistingApp: boolean;
  language: 'en' | 'si';
  overrideApiKey?: string;
}): Promise<string> {
  const ai = createServerGeminiClient(overrideApiKey);
  const langLabel = language === 'si' ? 'natural Sinhala (සිංහල)' : 'clean English';

  let userInstruction = '';
  if (mode === 'enhance' && draftPrompt?.trim()) {
    userInstruction = `Expand and polish this brief user app idea into a clear, actionable 1-2 sentence website/app build prompt in ${langLabel} (keep the user's original intent and language style if Singlish/Sinhala). Return ONLY the prompt text, no quotes or markdown:\n\n"${draftPrompt.trim()}"`;
  } else if (mode === 'refine' || hasExistingApp) {
    userInstruction = `Write ONE specific, creative 1-sentence UI/feature improvement prompt in ${langLabel} for an existing interactive website/web app (for example adding dark/light toggle, search filtering, animated stats cards, or an interactive modal form). Return ONLY the prompt text, no quotes.`;
  } else {
    userInstruction = `Invent ONE original, practical, modern interactive website or web app idea and write it as a crisp 1-2 sentence build prompt in ${langLabel} (for example a photo editor studio, boutique store, fitness planner, interactive budget tracker, or study flashcards). Return ONLY the prompt text, no quotes.`;
  }

  const response = await ai.models.generateContent({
    model: 'gemini-3.5-flash-lite',
    contents: userInstruction,
    config: {
      thinkingConfig: buildThinkingConfig('gemini-3.5-flash-lite', 'instant'),
    },
  });
  return (response.text ?? '').replace(/^["'“”]+|["'“”]+$/g, '').trim();
}

export interface ServerGeneratedAdminIdea {
  titleSi: string;
  explanationSi: string;
  aiStudioPromptSi: string;
}

/**
 * Generates 3 fresh, practical, non-duplicate Sinhala feature/UX ideas with ready-to-copy
 * Sinhala AI Studio prompts when the user refreshes Admin Help -> Fix -> New.
 */
export async function generateAdminNewIdeasWithGeminiServer({
  existingTitles = [],
  overrideApiKey,
}: {
  existingTitles?: string[];
  overrideApiKey?: string;
}): Promise<ServerGeneratedAdminIdea[]> {
  const ai = createServerGeminiClient(overrideApiKey);
  const avoidList = existingTitles
    .map((t) => t.trim())
    .filter(Boolean)
    .slice(0, 30);

  const codebaseSummary = getLiveCodebaseMapSummary();
  const instruction = [
    'You are a Principal Product Architect advising the owner of "වාසනා (Wasana AI)".',
    WASANA_APP_KNOWLEDGE_SUMMARY,
    codebaseSummary,
    'Generate EXACTLY 3 brand-new, practical, genuinely useful feature or UX improvement ideas that do NOT already exist in the verified profile or codebase above. Write strictly in simple, everyday Sinhala Unicode (සිංහල අකුරු) while keeping exact existing filenames/routes verbatim where helpful. Never mix Hindi/Devanagari/Bengali characters inside Sinhala words.',
    avoidList.length > 0
      ? `DO NOT repeat or closely duplicate any of these existing ideas:\n${avoidList.map((t, i) => `${i + 1}. ${t}`).join('\n')}`
      : 'Keep all 3 ideas distinct and practical.',
    'Return ONLY a valid JSON array of 3 objects, each with exact keys:',
    '- titleSi: short catchy Sinhala title (max 8 words)',
    '- explanationSi: clear 1-2 sentence Sinhala explanation of why it helps users',
    '- aiStudioPromptSi: complete, code-aware, actionable Sinhala AI Studio prompt (3-5 sentences) naming the real existing Wasana AI files/menus/services it connects with, mobile & desktop UX, and preserving existing working features.',
  ].join('\n\n');

  const modelsToTry = ['gemini-3.5-flash-lite', 'gemini-helium'];
  let rawText = '';
  let lastErr: unknown;

  for (const model of modelsToTry) {
    try {
      const thinkingConfig = buildThinkingConfig(model, 'instant');
      const response = await ai.models.generateContent({
        model,
        contents: instruction,
        config: {
          responseMimeType: 'application/json',
          ...(thinkingConfig ? { thinkingConfig } : {}),
        },
      });
      rawText = (response.text ?? '').trim();
      if (rawText) break;
    } catch (err) {
      lastErr = err;
    }
  }

  if (!rawText) {
    throw lastErr || new Error('Could not generate fresh Admin Help ideas right now.');
  }

  const cleaned = rawText
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    throw new Error('Invalid JSON returned for Admin Help ideas.');
  }

  const arr = Array.isArray(parsed)
    ? parsed
    : parsed && typeof parsed === 'object' && Array.isArray((parsed as { ideas?: unknown }).ideas)
      ? (parsed as { ideas: unknown[] }).ideas
      : [];

  const result: ServerGeneratedAdminIdea[] = [];
  for (const item of arr) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const titleSi = typeof obj.titleSi === 'string' ? obj.titleSi.trim().slice(0, 120) : '';
    const explanationSi =
      typeof obj.explanationSi === 'string' ? obj.explanationSi.trim().slice(0, 420) : '';
    const aiStudioPromptSi =
      typeof obj.aiStudioPromptSi === 'string' ? obj.aiStudioPromptSi.trim().slice(0, 600) : '';
    if (titleSi && explanationSi && aiStudioPromptSi) {
      result.push({ titleSi, explanationSi, aiStudioPromptSi });
    }
    if (result.length >= 3) break;
  }

  if (result.length === 0) {
    throw new Error('No valid Admin Help ideas were generated.');
  }
  return result;
}

export interface ServerCodeAwarePromptResult {
  aiStudioPromptSi: string;
  matchedFiles: string[];
}

/**
 * Generates a 100% code-aware, ready-to-paste Sinhala AI Studio prompt for any
 * Admin Help error/bug/issue/fix/new entry using the live Wasana AI repository map.
 */
export async function generateCodeAwareAiStudioPromptServer({
  folder,
  titleSi,
  explanationSi,
  rawError,
  userPrompt,
  overrideApiKey,
}: {
  folder: 'error' | 'bugs' | 'issue' | 'new' | 'fix';
  titleSi: string;
  explanationSi?: string;
  rawError?: string;
  userPrompt?: string;
  overrideApiKey?: string;
}): Promise<ServerCodeAwarePromptResult> {
  const ai = createServerGeminiClient(overrideApiKey);
  const combinedQuery = [titleSi, explanationSi, rawError, userPrompt].filter(Boolean).join(' ');
  const matchedFiles = findRelevantCodebaseFiles(combinedQuery, 8);
  const codebaseSummary = getLiveCodebaseMapSummary();

  const taskKindLabel =
    folder === 'new'
      ? 'add/build a NEW feature inside Wasana AI'
      : 'diagnose and permanently FIX this bug/error/issue/wrong reply inside Wasana AI';

  const instruction = [
    'You are the Principal Software Architect of "වාසනා (Wasana AI)".',
    WASANA_APP_KNOWLEDGE_SUMMARY,
    codebaseSummary,
    `[REAL MATCHED FILES FOR THIS ENTRY]\n${matchedFiles.map((f) => `- ${f}`).join('\n')}`,
    `[ADMIN HELP ENTRY]\n- Folder: ${folder} (${taskKindLabel})\n- Title: ${titleSi}\n${explanationSi ? `- Details: ${explanationSi}\n` : ''}${rawError ? `- Raw Error/Issue: ${rawError}\n` : ''}${userPrompt ? `- User Prompt/Trigger: ${userPrompt}\n` : ''}`,
    'Write ONE complete, accurate, copy-ready **Sinhala AI Studio prompt** (pure Sinhala Unicode, keeping exact real filenames/API routes/technical terms like React, TypeScript, Express, Firestore, .xlsx, LKR verbatim). Never mix Hindi/Devanagari/Bengali characters. Never invent non-existent filenames or leave empty placeholders.',
    'Structure the prompt cleanly with short Sinhala sections covering:',
    '(a) පැහැදිලි අරමුණ (exact fix or feature goal),',
    '(b) පරීක්ෂා කර වෙනස් කළ යුතු සැබෑ ගොනු (name ONLY the real matched files/routes above and what to inspect/update),',
    '(c) ක්‍රියාත්මක කළ යුතු නිවැරදි වෙනස්කම් (root-cause fix or feature implementation, validation, edge cases, mobile + desktop responsive UI),',
    '(d) ආරක්ෂාව සහ පැරණි විශේෂාංග රැකගැනීම (do not break existing working features; keep owner-isolated Firestore/Storage rules),',
    '(e) පරීක්ෂාව සහ තහවුරු කිරීම (tests, build/lint, and expected live result).',
    'Return ONLY the Sinhala AI Studio prompt text (no markdown code fences or extra commentary).',
  ].join('\n\n');

  const modelsToTry = ['gemini-helium', 'gemini-3.5-flash-lite'];
  let lastErr: unknown;
  for (const model of modelsToTry) {
    try {
      const interaction = await ai.interactions.create({
        model,
        input: instruction,
        generation_config: { thinking_level: 'low' },
        store: false,
      });
      const text = (interaction.output_text ?? '')
        .replace(/^```(?:[a-z]+)?\s*/i, '')
        .replace(/\s*```$/, '')
        .trim();
      if (text) {
        return { aiStudioPromptSi: text, matchedFiles };
      }
    } catch (err) {
      lastErr = err;
    }
  }

  throw lastErr ?? { status: 503, message: 'Could not generate code-aware prompt.' };
}

export interface ServerPhotoAiLayer {
  id: string;
  label: string;
  svgMarkup: string;
  x: number;
  y: number;
  size: number;
  rotation: number;
  opacity: number;
  blendMode: string;
}

export interface ServerPhotoEditResult {
  explanation: string;
  settings: {
    brightness: number;
    contrast: number;
    saturate: number;
    sepia: number;
    grayscale: number;
    hueRotate: number;
    blur: number;
    vignette: number;
    rotate: number;
    flipH: boolean;
    flipV: boolean;
    aspectCrop: string;
    overlayText: string;
    overlayColor: string;
    overlaySize: number;
    overlayPosition: string;
    presetId: string;
    warmthTemp: number;
    portraitBlur: number;
    focusX: number;
    focusY: number;
    spotlight: number;
    atmosphere: string;
    atmosphereStrength: number;
    frameStyle: string;
    aiLayers: ServerPhotoAiLayer[];
  };
}

export interface ServerPhotoCreateResult {
  title: string;
  explanation: string;
  width: number;
  height: number;
  svgArtwork: string;
}

/**
 * Uses multimodal Gemini vision on the server to analyze a photo and user edit prompt
 * (in Sinhala, Singlish, or English), returning calibrated Canvas adjustments, spatial lighting/blur,
 * atmosphere/frames, and AI-generated SVG element layers to add objects or visual details.
 */
export async function analyzePhotoEditWithGeminiServer({
  imageBase64,
  mimeType,
  prompt,
  language,
  currentSettings,
  model = 'gemini-4-hydrogen',
  overrideApiKey,
}: {
  imageBase64: string;
  mimeType: string;
  prompt: string;
  language: 'en' | 'si';
  currentSettings: Record<string, unknown>;
  model?: string;
  overrideApiKey?: string;
}): Promise<ServerPhotoEditResult> {
  const ai = createServerGeminiClient(overrideApiKey);
  const targetModel = normalizeFreeServerModel(model, 'gemini-4-hydrogen');
  const langLabel = language === 'si' ? 'natural Sinhala (සිංහල)' : 'clean English';

  const existingLayersSummary = Array.isArray(currentSettings.aiLayers)
    ? currentSettings.aiLayers.map((layer) => {
        const rec = layer as Record<string, unknown>;
        return {
          id: rec.id,
          label: rec.label,
          x: rec.x,
          y: rec.y,
          size: rec.size,
          rotation: rec.rotation,
          opacity: rec.opacity,
          blendMode: rec.blendMode,
        };
      })
    : [];

  const settingsWithoutHeavySvg = {
    ...currentSettings,
    aiLayers: existingLayersSummary,
  };

  const instruction = [
    'You are වාසනා (Wasana), an expert AI Photo Retoucher, Colorist, and Visual Compositor.',
    'Carefully examine the attached image (subject positions, face/eyes/head coordinates, sky/background, current lighting) AND deeply understand the user edit request (whether written in Sinhala, Singlish, or English).',
    'You can modify the photo look/lighting/background blur AND add new visual elements/objects/accessories/effects onto the photo using crisp SVG layers (`aiLayers`) positioned accurately at normalized (x, y) coordinates (0..100%).',
    `Write a clear, friendly 1-2 sentence explanation in ${langLabel} describing exactly what edits and additions were applied.`,
    '',
    'Parameter rules:',
    '- brightness: 40..200 (100 = neutral)',
    '- contrast: 40..200 (100 = neutral)',
    '- saturate: 0..240 (100 = neutral, 0 = black & white)',
    '- sepia: 0..100 (0 = none)',
    '- grayscale: 0..100 (0 = none)',
    '- hueRotate: -180..180 degrees (0 = neutral)',
    '- blur: 0..12 px (0 = sharp full frame)',
    '- vignette: 0..100 (0 = none)',
    '- warmthTemp: -100..100 (-100 = icy cool blue, 0 = neutral, +100 = warm golden amber)',
    '- portraitBlur: 0..100 (0 = none; >0 keeps subject sharp at (focusX, focusY) while softly blurring the outer background for DSLR bokeh)',
    '- focusX: 10..90 (horizontal % center of main subject/face)',
    '- focusY: 10..90 (vertical % center of main subject/face)',
    '- spotlight: 0..100 (0 = none; >0 illuminates subject at (focusX, focusY))',
    '- atmosphere: one of "none", "golden-hour", "cool-twilight", "neon-cyber", "soft-pastel", "dramatic-dark", "emerald-forest"',
    '- atmosphereStrength: 0..100 (recommended 35..75 when atmosphere != "none")',
    '- frameStyle: one of "none", "minimal-white", "polaroid", "cinema-bars", "gold-border", "dark-gallery"',
    '- rotate: one of 0, 90, 180, 270',
    '- aspectCrop: one of "free", "1:1", "4:5", "16:9"',
    '- overlayText: short caption ONLY if the user asked to add text/title/watermark/greeting, otherwise keep existing or ""',
    '- overlayColor: hex color like "#FFFFFF"',
    '- overlaySize: 18..96',
    '- overlayPosition: one of "top", "center", "bottom"',
    '- presetId: descriptive id like "ai-custom"',
    '',
    'AI Element Additions (`aiLayers`, 0 to 6 items):',
    '- Whenever the user asks to ADD or PUT anything on the photo (e.g., sunglasses, hat, crown, flowers, sparkles, hearts, sun, moon, stars, clouds, rain, snow, rainbow, wings, butterflies, birthday balloons, birds, trees, decorative border/ornaments, glowing aura, speech bubble, lens flare, Sri Lankan lotus, etc.), create rich, detailed, multi-shape shaded SVG objects in `aiLayers`!',
    '- Place each object accurately using the real image anatomy/layout: e.g. if putting sunglasses on a person whose eyes are at x=48%, y=36%, set x=48, y=36, size=22; if putting clouds/sun/birds in the sky, place in the upper sky region (y=12..25).',
    '- Each `svgMarkup` MUST be a complete self-contained `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200">...</svg>` with gradients (`<defs>`), rich paths/shapes, and clean details (no `<script>`, no external URLs, no `foreignObject`).',
    '- If the user asks to remove added elements/stickers, return `aiLayers: []`.',
    '- If the user asks ONLY for color/light/crop edits and did not ask to add objects, return `aiLayers: []` (or keep existing layer IDs if they explicitly said "keep existing stickers").',
    `Current photo settings for context: ${JSON.stringify(settingsWithoutHeavySvg)}`,
    `User edit request: "${prompt}"`,
  ].join('\n');

  const requestConfig = {
    responseMimeType: 'application/json',
    responseSchema: {
      type: Type.OBJECT,
      properties: {
        explanation: { type: Type.STRING },
        brightness: { type: Type.NUMBER },
        contrast: { type: Type.NUMBER },
        saturate: { type: Type.NUMBER },
        sepia: { type: Type.NUMBER },
        grayscale: { type: Type.NUMBER },
        hueRotate: { type: Type.NUMBER },
        blur: { type: Type.NUMBER },
        vignette: { type: Type.NUMBER },
        warmthTemp: { type: Type.NUMBER },
        portraitBlur: { type: Type.NUMBER },
        focusX: { type: Type.NUMBER },
        focusY: { type: Type.NUMBER },
        spotlight: { type: Type.NUMBER },
        atmosphere: { type: Type.STRING },
        atmosphereStrength: { type: Type.NUMBER },
        frameStyle: { type: Type.STRING },
        rotate: { type: Type.INTEGER },
        flipH: { type: Type.BOOLEAN },
        flipV: { type: Type.BOOLEAN },
        aspectCrop: { type: Type.STRING },
        overlayText: { type: Type.STRING },
        overlayColor: { type: Type.STRING },
        overlaySize: { type: Type.NUMBER },
        overlayPosition: { type: Type.STRING },
        presetId: { type: Type.STRING },
        aiLayers: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              id: { type: Type.STRING },
              label: { type: Type.STRING },
              svgMarkup: { type: Type.STRING },
              x: { type: Type.NUMBER },
              y: { type: Type.NUMBER },
              size: { type: Type.NUMBER },
              rotation: { type: Type.NUMBER },
              opacity: { type: Type.NUMBER },
              blendMode: { type: Type.STRING },
            },
            required: ['id', 'label', 'svgMarkup', 'x', 'y', 'size', 'rotation', 'opacity', 'blendMode'],
          },
        },
      },
      required: [
        'explanation',
        'brightness',
        'contrast',
        'saturate',
        'sepia',
        'grayscale',
        'hueRotate',
        'blur',
        'vignette',
        'warmthTemp',
        'portraitBlur',
        'focusX',
        'focusY',
        'spotlight',
        'atmosphere',
        'atmosphereStrength',
        'frameStyle',
        'rotate',
        'flipH',
        'flipV',
        'aspectCrop',
        'overlayText',
        'overlayColor',
        'overlaySize',
        'overlayPosition',
        'presetId',
        'aiLayers',
      ],
    },
  };

  const parts = [
    { inlineData: { mimeType, data: imageBase64 } },
    { text: instruction },
  ];

  const buildPhotoEditConfig = (target: string) => {
    const thinkingConfig = buildThinkingConfig(target, 'balanced');
    return {
      ...requestConfig,
      ...(thinkingConfig ? { thinkingConfig } : {}),
    };
  };

  let rawText = '';
  try {
    const res = await ai.models.generateContent({
      model: targetModel,
      contents: { parts },
      config: buildPhotoEditConfig(targetModel),
    });
    rawText = res.text ?? '{}';
  } catch (err) {
    const fallback = getFallbackModel(targetModel) || 'gemini-3.5-flash-lite';
    if (isTransientRetryableError(err) && fallback !== targetModel) {
      const fallbackRes = await ai.models.generateContent({
        model: fallback,
        contents: { parts },
        config: buildPhotoEditConfig(fallback),
      });
      rawText = fallbackRes.text ?? '{}';
    } else {
      throw err;
    }
  }

  const parsed = JSON.parse(rawText) as Record<string, unknown>;
  const rawLayers = Array.isArray(parsed.aiLayers) ? parsed.aiLayers : [];
  const aiLayers: ServerPhotoAiLayer[] = rawLayers
    .slice(0, 8)
    .map((item, idx) => {
      const rec = (item ?? {}) as Record<string, unknown>;
      return {
        id:
          typeof rec.id === 'string' && rec.id.trim()
            ? rec.id.trim()
            : `layer-${Date.now()}-${idx}`,
        label: typeof rec.label === 'string' && rec.label.trim() ? rec.label.trim() : `Layer ${idx + 1}`,
        svgMarkup: typeof rec.svgMarkup === 'string' ? rec.svgMarkup : '',
        x: Number(rec.x ?? 50),
        y: Number(rec.y ?? 50),
        size: Number(rec.size ?? 24),
        rotation: Number(rec.rotation ?? 0),
        opacity: Number(rec.opacity ?? 1),
        blendMode: typeof rec.blendMode === 'string' ? rec.blendMode : 'source-over',
      };
    })
    .filter((layer) => layer.svgMarkup.includes('<svg'));

  return {
    explanation:
      typeof parsed.explanation === 'string' && parsed.explanation.trim()
        ? parsed.explanation.trim()
        : language === 'si'
          ? 'ඔබේ ඉල්ලීම පරිදි ඡායාරූප සංස්කරණය යොදන ලදී.'
          : 'Applied your requested photo adjustments.',
    settings: {
      brightness: Number(parsed.brightness ?? 100),
      contrast: Number(parsed.contrast ?? 100),
      saturate: Number(parsed.saturate ?? 100),
      sepia: Number(parsed.sepia ?? 0),
      grayscale: Number(parsed.grayscale ?? 0),
      hueRotate: Number(parsed.hueRotate ?? 0),
      blur: Number(parsed.blur ?? 0),
      vignette: Number(parsed.vignette ?? 0),
      warmthTemp: Number(parsed.warmthTemp ?? 0),
      portraitBlur: Number(parsed.portraitBlur ?? 0),
      focusX: Number(parsed.focusX ?? 50),
      focusY: Number(parsed.focusY ?? 45),
      spotlight: Number(parsed.spotlight ?? 0),
      atmosphere: typeof parsed.atmosphere === 'string' ? parsed.atmosphere : 'none',
      atmosphereStrength: Number(parsed.atmosphereStrength ?? 55),
      frameStyle: typeof parsed.frameStyle === 'string' ? parsed.frameStyle : 'none',
      rotate: Number(parsed.rotate ?? 0),
      flipH: Boolean(parsed.flipH),
      flipV: Boolean(parsed.flipV),
      aspectCrop: typeof parsed.aspectCrop === 'string' ? parsed.aspectCrop : 'free',
      overlayText: typeof parsed.overlayText === 'string' ? parsed.overlayText : '',
      overlayColor: typeof parsed.overlayColor === 'string' ? parsed.overlayColor : '#FFFFFF',
      overlaySize: Number(parsed.overlaySize ?? 42),
      overlayPosition:
        typeof parsed.overlayPosition === 'string' ? parsed.overlayPosition : 'bottom',
      presetId: typeof parsed.presetId === 'string' ? parsed.presetId : 'ai-custom',
      aiLayers,
    },
  };
}

/**
 * Uses Gemini on the server to deeply understand a Sinhala/English/Singlish photo creation prompt
 * and compose high-resolution layered SVG artwork that renders cleanly to a full-screen editable PNG.
 */
export async function createPhotoWithGeminiServer({
  prompt,
  language,
  model = 'gemini-4-hydrogen',
  overrideApiKey,
}: {
  prompt: string;
  language: 'en' | 'si';
  model?: string;
  overrideApiKey?: string;
}): Promise<ServerPhotoCreateResult> {
  const ai = createServerGeminiClient(overrideApiKey);
  const targetModel = normalizeFreeServerModel(model, 'gemini-4-hydrogen');
  const langLabel = language === 'si' ? 'natural Sinhala (සිංහල)' : 'clean English';

  const instruction = [
    'You are වාසනා (Wasana), an expert Digital Illustrator, Photographer-Style Visual Designer, and Poster Artist.',
    'Carefully understand every detail of what the user asked to create (in Sinhala, Singlish, or English).',
    'Compose a rich, visually stunning, multi-layered SVG artwork (`svgArtwork`) with realistic lighting gradients (`<linearGradient>`, `<radialGradient>`), atmospheric glow (`<filter><feGaussianBlur .../></filter>`), layered foreground/midground/sky elements, detailed vector shapes, and optional clean Sinhala/English typography if requested.',
    'Aspect ratio rules:',
    '- Default landscape scene/wallpaper: width=1200, height=800, viewBox="0 0 1200 800"',
    '- Square / avatar / icon / social post: width=1080, height=1080, viewBox="0 0 1080 1080"',
    '- Vertical poster / story / mobile wallpaper: width=900, height=1200, viewBox="0 0 900 1200"',
    'SVG rules:',
    '- `svgArtwork` MUST start with `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {width} {height}">` and end with `</svg>`.',
    '- Use rich color harmonies, realistic depth, atmospheric perspective, rim lighting, cast shadows, and multiple finely detailed layers so the picture looks complete, vivid, and handcrafted (NEVER an empty solid rectangle or minimal stick figure).',
    '- Fill the entire frame edge-to-edge with cohesive sky, environment, subject, textures, and lighting reflections matching the requested mood and location.',
    '- NEVER include `<script>`, event handlers, `foreignObject`, or external `<image href="...">` URLs.',
    `Write a concise 1-2 sentence friendly description in ${langLabel} explaining the created picture.`,
    `User prompt: "${prompt}"`,
  ].join('\n');

  const requestConfig = {
    responseMimeType: 'application/json',
    responseSchema: {
      type: Type.OBJECT,
      properties: {
        title: { type: Type.STRING },
        explanation: { type: Type.STRING },
        width: { type: Type.INTEGER },
        height: { type: Type.INTEGER },
        svgArtwork: { type: Type.STRING },
      },
      required: ['title', 'explanation', 'width', 'height', 'svgArtwork'],
    },
  };

  const buildPhotoCreateConfig = (target: string) => {
    const thinkingConfig = buildThinkingConfig(target, 'balanced');
    return {
      ...requestConfig,
      ...(thinkingConfig ? { thinkingConfig } : {}),
    };
  };

  let rawText = '';
  try {
    const res = await ai.models.generateContent({
      model: targetModel,
      contents: instruction,
      config: buildPhotoCreateConfig(targetModel),
    });
    rawText = res.text ?? '{}';
  } catch (err) {
    const fallback = getFallbackModel(targetModel) || 'gemini-3.5-flash-lite';
    if (isTransientRetryableError(err) && fallback !== targetModel) {
      const fallbackRes = await ai.models.generateContent({
        model: fallback,
        contents: instruction,
        config: buildPhotoCreateConfig(fallback),
      });
      rawText = fallbackRes.text ?? '{}';
    } else {
      throw err;
    }
  }

  const parsed = JSON.parse(rawText) as Record<string, unknown>;
  const width = Math.max(600, Math.min(1600, Number(parsed.width ?? 1200) || 1200));
  const height = Math.max(600, Math.min(1600, Number(parsed.height ?? 800) || 800));
  const svgArtwork = typeof parsed.svgArtwork === 'string' ? parsed.svgArtwork.trim() : '';

  return {
    title:
      typeof parsed.title === 'string' && parsed.title.trim()
        ? parsed.title.trim()
        : language === 'si'
          ? 'AI නිර්මාණ ඡායාරූපය'
          : 'AI Created Artwork',
    explanation:
      typeof parsed.explanation === 'string' && parsed.explanation.trim()
        ? parsed.explanation.trim()
        : language === 'si'
          ? 'ඔබේ විස්තරයට අනුව නව ඡායාරූපය සාර්ථකව නිර්මාණය කරන ලදී.'
          : 'Created your custom artwork based on your description.',
    width,
    height,
    svgArtwork,
  };
}

export interface ServerUploadedFileInput {
  path: string;
  content: string;
}

export interface ServerEditedFileOutput {
  path: string;
  content: string;
  modified: boolean;
  summary: string;
}

export interface ServerFilesEditResult {
  explanation: string;
  files: ServerEditedFileOutput[];
  previewHtml?: string;
  repairSuggestions?: string[];
}

/**
 * Deeply analyzes 1 or multiple uploaded website/app/spreadsheet/data files, understands the user's instruction
 * (in Sinhala, Singlish, or English), modifies all affected files accurately without truncation,
 * returns complete file contents + explanation + repair/upgrade tips (+ optional standalone HTML preview).
 */
export async function editProjectFilesWithGeminiServer({
  files,
  prompt,
  language,
  model = 'gemini-4-hydrogen',
  overrideApiKey,
  forceSinhalaReply = false,
}: {
  files: ServerUploadedFileInput[];
  prompt: string;
  language: 'en' | 'si';
  model?: string;
  overrideApiKey?: string;
  forceSinhalaReply?: boolean;
}): Promise<ServerFilesEditResult> {
  const ai = createServerGeminiClient(overrideApiKey);
  const langLabel =
    forceSinhalaReply || language === 'si' ? 'natural Sinhala (සිංහල)' : 'clean English';

  const serializedFiles = files
    .map((f, idx) => `--- FILE ${idx + 1}: ${f.path} ---\n${f.content}`)
    .join('\n\n');

  const instruction = [
    'You are වාසනා (Wasana), a Principal Full-Stack Web Architect, Data App Engineer & Code Repair Specialist.',
    'Carefully read and understand EVERY uploaded file below (website/web-app source files, Excel/spreadsheet data tables, config files, scripts), its imports/exports/types/links/architecture, and the user\'s command (written in Sinhala, Singlish, or English).',
    'Rules:',
    '1. Understand the FULL project graph and user intent before editing: map entry points, components, hooks/state, API routes, CSS design tokens, data contracts, and dependencies. Preserve working logic and styles unless the user asked to change or fix them.',
    '2. Use the NEWEST, cleanest modern code & file formats matching the project stack: React 19 functional components + strict TypeScript (`.tsx`/`.ts`), Tailwind CSS v4 (`@import "tailwindcss";`), Vite ESM (`type: "module"`), semantic HTML5, CSS3 (`@layer`, custom properties, Grid/Flexbox, `clamp()`), and ES2024+ modules (`.mjs`/`.js`). Never emit obsolete `var`, jQuery, deprecated React class components, broken CommonJS `require()` inside ESM, or dead `window.alert/confirm/prompt` calls.',
    '3. Perform ROOT-CAUSE repair and consistent multi-file continuation: whenever fixing a bug or adding a feature across files (e.g., `index.html` + `src/styles.css` + `src/app.js`, or `src/types.ts` + `src/components/*.tsx` + `src/App.tsx`), update every connected import, type, handler, DOM ID, and stylesheet cleanly in sync.',
    '4. Return the COMPLETE, FULL updated content for every file in the project (if a file was untouched, return its exact original content with modified=false). NEVER use placeholders like "// ... rest of code" or "// TODO".',
    '5. You may also create well-organized new modern files (such as modular `.ts`/`.tsx` components, `.css` tokens, or an interactive HTML dashboard from an uploaded `.xlsx` sheet) when requested or when splitting improves maintainability.',
    '6. Self-check before responding: verify matching imports/exports, valid syntax/JSON/HTML tags, responsive mobile + desktop layout, safe DOM rendering (no raw XSS), `try/catch` around `localStorage`, and zero runtime/type mismatches.',
    `7. ALWAYS begin \`explanation\` with a clear, warm Introduction (${forceSinhalaReply || language === 'si' ? 'හැඳින්වීම' : 'Introduction'}) summarizing exactly what was understood, repaired, upgraded, or newly created across these files, written cleanly in ${langLabel}.`,
    `8. ALWAYS populate \`repairSuggestions\` with 3 concise, project-specific next-upgrade, bug-fix, or maintenance advice items in ${langLabel} based directly on inspecting these exact files.`,
    '9. If this is an HTML/CSS/JS web project (or generated dashboard) that can be previewed standalone, provide `previewHtml` combining them into one runnable preview HTML document (or "" if not applicable).',
    '',
    `User instruction:\n"${prompt}"`,
    '',
    `Project files (${files.length}):\n${serializedFiles}`,
  ].join('\n');

  const requestConfig = {
    responseMimeType: 'application/json',
    responseSchema: {
      type: Type.OBJECT,
      properties: {
        explanation: { type: Type.STRING },
        previewHtml: { type: Type.STRING },
        repairSuggestions: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
        },
        files: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              path: { type: Type.STRING },
              content: { type: Type.STRING },
              modified: { type: Type.BOOLEAN },
              summary: { type: Type.STRING },
            },
            required: ['path', 'content', 'modified', 'summary'],
          },
        },
      },
      required: ['explanation', 'repairSuggestions', 'files'],
    },
  };

  const targetModel = normalizeFreeServerModel(model, 'gemini-4-hydrogen');
  const buildFilesEditConfig = (target: string) => {
    const thinkingConfig = buildThinkingConfig(target, 'balanced');
    return {
      ...requestConfig,
      ...(thinkingConfig ? { thinkingConfig } : {}),
    };
  };

  let rawText = '';
  const editCandidates = buildRetryModelSequence(targetModel);
  for (let i = 0; i < editCandidates.length; i += 1) {
    const candidate = editCandidates[i];
    try {
      const res = await ai.models.generateContent({
        model: candidate,
        contents: instruction,
        config: buildFilesEditConfig(candidate),
      });
      rawText = res.text ?? '{}';
      break;
    } catch (err) {
      if (!isTransientRetryableError(err) || i === editCandidates.length - 1) {
        throw err;
      }
      const delayMs = i === 0 ? 250 : 650;
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }

  const parsed = JSON.parse(rawText) as {
    explanation?: unknown;
    previewHtml?: unknown;
    repairSuggestions?: unknown[];
    files?: unknown[];
  };

  const originalByPath = new Map(files.map((f) => [f.path, f.content]));
  const parsedFiles: ServerEditedFileOutput[] = Array.isArray(parsed.files)
    ? parsed.files
        .map((item) => {
          const rec = (item ?? {}) as Record<string, unknown>;
          const filePath = typeof rec.path === 'string' ? rec.path.trim() : '';
          const content = typeof rec.content === 'string' ? rec.content : '';
          if (!filePath) return null;
          const prevContent = originalByPath.get(filePath);
          const modified =
            typeof rec.modified === 'boolean'
              ? rec.modified
              : prevContent !== undefined
                ? content !== prevContent
                : true;
          return {
            path: filePath,
            content,
            modified,
            summary: typeof rec.summary === 'string' ? rec.summary.trim() : '',
          };
        })
        .filter((f): f is ServerEditedFileOutput => f !== null)
    : [];

  // Ensure no uploaded file was accidentally dropped by the model
  const returnedPaths = new Set(parsedFiles.map((f) => f.path));
  for (const orig of files) {
    if (!returnedPaths.has(orig.path)) {
      parsedFiles.push({
        path: orig.path,
        content: orig.content,
        modified: false,
        summary: '',
      });
    }
  }

  const previewHtml =
    typeof parsed.previewHtml === 'string' && parsed.previewHtml.toLowerCase().includes('<html')
      ? parsed.previewHtml.trim()
      : undefined;

  const repairSuggestions = Array.isArray(parsed.repairSuggestions)
    ? parsed.repairSuggestions
        .map((s) => (typeof s === 'string' ? s.trim() : ''))
        .filter((s) => s.length >= 6 && s.length <= 220)
        .slice(0, 4)
    : [];

  return {
    explanation:
      typeof parsed.explanation === 'string' && parsed.explanation.trim()
        ? parsed.explanation.trim()
        : forceSinhalaReply || language === 'si'
          ? 'ඔබේ උපදෙස් අනුව ගොනු සාර්ථකව සංස්කරණය කරන ලදී.'
          : 'Updated your project files according to your instructions.',
    files: parsedFiles,
    previewHtml,
    ...(repairSuggestions.length > 0 ? { repairSuggestions } : {}),
  };
}

export type ServerSpreadsheetCell = string | number | boolean | null;

export interface ServerSpreadsheetSheet {
  name: string;
  rows: ServerSpreadsheetCell[][];
}

export interface ServerSpreadsheetEditResult {
  reply: string;
  modified: boolean;
  changesSummary: string[];
  updatedSheets: ServerSpreadsheetSheet[];
}

/**
 * Edits actual cells, rows, columns, and sheets inside a saved .xlsx workbook using structured JSON output.
 * Preserves all untouched sheets/rows faithfully so edits can be saved straight back into the .xlsx file.
 */
export async function editSpreadsheetWithGeminiServer({
  fileName,
  sheets,
  prompt,
  language,
  model = 'gemini-4-hydrogen',
  overrideApiKey,
  forceSinhalaReply = false,
}: {
  fileName: string;
  sheets: ServerSpreadsheetSheet[];
  prompt: string;
  language: 'en' | 'si';
  model?: string;
  overrideApiKey?: string;
  forceSinhalaReply?: boolean;
}): Promise<ServerSpreadsheetEditResult> {
  const ai = createServerGeminiClient(overrideApiKey);
  const langLabel =
    forceSinhalaReply || language === 'si'
      ? 'pure natural Sinhala Unicode (සිංහල අකුරු)'
      : 'concise clear English';

  const serializedSheets = JSON.stringify(sheets);
  const instruction = [
    'You are an exact Excel (.xlsx) spreadsheet editor & data analyst.',
    `Workbook file: "${fileName}"`,
    `Current workbook JSON (${sheets.length} sheet(s)):`,
    serializedSheets,
    '',
    `User instruction:\n"${prompt}"`,
    '',
    'CRITICAL RULES:',
    '1. If the user asks to edit, update, change, add, delete, remove, insert, rename, sort, fill, calculate and write, or fix data in the workbook:',
    '   - Set `modified: true`.',
    '   - Return the COMPLETE `updatedSheets` array containing EVERY sheet and EVERY row (both modified and untouched rows verbatim). NEVER truncate, skip, or use placeholders like "..."!',
    '   - Keep numeric values as JSON numbers (not quoted strings when they are numbers) and preserve exact sheet names unless the user asked to rename a sheet.',
    '   - Double-check all calculations (totals, sums, averages, percentages, counts) before writing values.',
    `   - Write concise, accurate change descriptions in \`changesSummary\` in ${langLabel}.`,
    `   - Write ONLY the concise factual confirmation of what was changed in \`reply\` in ${langLabel}. Do NOT mention downloading or add download instructions unless asked, and do NOT add unsolicited tips.`,
    '2. If the user ONLY asked a question (no modification requested):',
    '   - Set `modified: false`, `changesSummary: []`, `updatedSheets: []`.',
    `   - Put ONLY the exact factual answer derived strictly from the workbook cells in \`reply\` in ${langLabel}.`,
    '3. Never invent values that are not in the workbook or explicitly provided by the user.',
  ].join('\n');

  const requestConfig = {
    responseMimeType: 'application/json',
    responseSchema: {
      type: Type.OBJECT,
      properties: {
        reply: { type: Type.STRING },
        modified: { type: Type.BOOLEAN },
        changesSummary: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
        },
        updatedSheets: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              name: { type: Type.STRING },
              rows: {
                type: Type.ARRAY,
                items: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.STRING,
                  },
                },
              },
            },
            required: ['name', 'rows'],
          },
        },
      },
      required: ['reply', 'modified', 'changesSummary', 'updatedSheets'],
    },
  };

  const targetModel = normalizeFreeServerModel(model, 'gemini-4-hydrogen');
  const candidates = buildRetryModelSequence(targetModel);
  let rawText = '{}';

  for (let i = 0; i < candidates.length; i += 1) {
    const candidate = candidates[i];
    try {
      const thinkingConfig = buildThinkingConfig(candidate, 'balanced');
      const res = await ai.models.generateContent({
        model: candidate,
        contents: instruction,
        config: {
          ...requestConfig,
          ...(thinkingConfig ? { thinkingConfig } : {}),
        },
      });
      rawText = res.text ?? '{}';
      break;
    } catch (err) {
      if (!isTransientRetryableError(err) || i === candidates.length - 1) {
        throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, i === 0 ? 250 : 650));
    }
  }

  const parsed = JSON.parse(rawText) as {
    reply?: unknown;
    modified?: unknown;
    changesSummary?: unknown[];
    updatedSheets?: unknown[];
  };

  const normalizeCell = (val: unknown): ServerSpreadsheetCell => {
    if (val === null || val === undefined) return '';
    if (typeof val === 'number' && Number.isFinite(val)) return val;
    if (typeof val === 'boolean') return val;
    const str = String(val).trim();
    // Preserve clean numeric strings as numbers when appropriate (skip leading-zero IDs like "0771234567" or "0012")
    if (str !== '' && /^-?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(str) && str.length <= 15) {
      const num = Number(str);
      if (Number.isFinite(num)) return num;
    }
    return str;
  };

  const updatedSheets: ServerSpreadsheetSheet[] = Array.isArray(parsed.updatedSheets)
    ? parsed.updatedSheets
        .slice(0, 20)
        .map((sheetObj, idx) => {
          if (!sheetObj || typeof sheetObj !== 'object') return null;
          const rec = sheetObj as { name?: unknown; rows?: unknown };
          const name =
            typeof rec.name === 'string' && rec.name.trim()
              ? rec.name.trim().slice(0, 31)
              : `Sheet${idx + 1}`;
          const rows = Array.isArray(rec.rows)
            ? rec.rows
                .slice(0, 2000)
                .map((row) =>
                  Array.isArray(row) ? row.slice(0, 50).map(normalizeCell) : []
                )
            : [];
          return { name, rows };
        })
        .filter((s): s is ServerSpreadsheetSheet => s !== null)
    : [];

  const changesSummary = Array.isArray(parsed.changesSummary)
    ? parsed.changesSummary
        .map((s) => (typeof s === 'string' ? s.trim() : ''))
        .filter((s) => s.length > 0 && s.length <= 240)
        .slice(0, 12)
    : [];

  const modified = Boolean(parsed.modified) && updatedSheets.length > 0;
  return {
    reply:
      typeof parsed.reply === 'string' && parsed.reply.trim()
        ? parsed.reply.trim()
        : modified
          ? forceSinhalaReply || language === 'si'
            ? `${fileName} ගොනුවේ වෙනස්කම් සිදු කර save කළා.`
            : `Updated and saved changes inside ${fileName}.`
          : forceSinhalaReply || language === 'si'
            ? 'වෙනස්කමක් සිදු කළේ නැහැ.'
            : 'No changes were made.',
    modified,
    changesSummary,
    updatedSheets: modified ? updatedSheets : [],
  };
}


export interface ServerDistillNoteResult {
  shouldUpdate: boolean;
  updatedTitle: string;
  updatedContent: string;
  addedSummary: string;
}

/**
 * Distills ONLY essential new facts, decisions, dates, numbers, or preferences from an
 * ongoing focused-note conversation and merges them cleanly into the existing note.
 */
export async function distillFocusedNoteWithGeminiServer({
  currentTitle,
  currentContent,
  userMessage,
  assistantReply,
  language,
  overrideApiKey,
}: {
  currentTitle: string;
  currentContent: string;
  userMessage: string;
  assistantReply: string;
  language: 'en' | 'si';
  overrideApiKey?: string;
}): Promise<ServerDistillNoteResult> {
  const ai = createServerGeminiClient(overrideApiKey);
  const langLabel = language === 'si' ? 'Sinhala (සිංහල) matching the note language' : 'matching the note language';

  const prompt = [
    'You are an intelligent personal memory distiller.',
    'The user is having a friend-style chat based on their selected Saved Note below.',
    'Analyze the latest exchange and decide whether the user shared ANY genuinely important new fact, plan, decision, budget, price, date, task, contact, preference, or key takeaway worth saving back into that note.',
    '',
    'STRICT RULES:',
    '- Return `shouldUpdate: false` if the latest turn is only casual greetings, small talk, filler ("hi", "ok", "thanks", "kohomada", "ela"), or a pure question that introduces NO new personal fact/plan/decision to remember.',
    '- Return `shouldUpdate: true` ONLY when there is concrete new essential information to record.',
    '- When `shouldUpdate: true`, preserve ALL existing important details in `currentContent` and merge ONLY the essential new point(s) concisely (no conversational filler, no timestamps unless mentioned).',
    `- Keep \`updatedTitle\` crisp (under 68 chars) and write \`addedSummary\` in 1 very short phrase (${langLabel}) summarizing only what was newly added.`,
    '',
    `Existing Note Title: ${currentTitle}`,
    `Existing Note Content:\n${currentContent}`,
    '',
    `Latest User Message:\n${userMessage}`,
    '',
    `Assistant Reply (context only):\n${assistantReply.slice(0, 1200)}`,
  ].join('\n');

  const res = await ai.models.generateContent({
    model: 'gemini-3.5-flash-lite',
    contents: prompt,
    config: {
      thinkingConfig: buildThinkingConfig('gemini-3.5-flash-lite', 'instant'),
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          shouldUpdate: { type: Type.BOOLEAN },
          updatedTitle: { type: Type.STRING },
          updatedContent: { type: Type.STRING },
          addedSummary: { type: Type.STRING },
        },
        required: ['shouldUpdate', 'updatedTitle', 'updatedContent', 'addedSummary'],
      },
    },
  });

  const parsed = JSON.parse(res.text ?? '{}') as Record<string, unknown>;
  const shouldUpdate = Boolean(parsed.shouldUpdate);
  const nextContent =
    typeof parsed.updatedContent === 'string' && parsed.updatedContent.trim()
      ? parsed.updatedContent.trim().slice(0, 3900)
      : currentContent;
  const nextTitle =
    typeof parsed.updatedTitle === 'string' && parsed.updatedTitle.trim()
      ? parsed.updatedTitle.trim().slice(0, 150)
      : currentTitle;

  if (!shouldUpdate || nextContent === currentContent.trim()) {
    return {
      shouldUpdate: false,
      updatedTitle: currentTitle,
      updatedContent: currentContent,
      addedSummary: '',
    };
  }

  return {
    shouldUpdate: true,
    updatedTitle: nextTitle,
    updatedContent: nextContent,
    addedSummary: typeof parsed.addedSummary === 'string' ? parsed.addedSummary.trim().slice(0, 140) : '',
  };
}

export type ServerStoryVoiceId = 'Zephyr' | 'Kore' | 'Puck' | 'Charon' | 'Fenrir';

export interface ServerStoryCharacter {
  id: string;
  name: string;
  role: string;
  ageGroup?: 'child' | 'youth' | 'adult' | 'elder';
  voice: ServerStoryVoiceId;
  stylePrompt: string;
}

export interface ServerStoryDialogueLine {
  id: string;
  characterId: string;
  characterName: string;
  text: string;
  emotion?: string;
  soundCue?: StorySfxCue;
  pauseAfterMs?: number;
}

export interface ServerStoryLineTiming {
  lineIndex: number;
  startSec: number;
  endSec: number;
}

export interface ServerStoryDrama {
  title: string;
  genre: string;
  synopsis: string;
  moral?: string;
  language: 'en' | 'si';
  targetDurationMinutes: number;
  soundEffectsEnabled: boolean;
  narratorVoice: ServerStoryVoiceId;
  characters: ServerStoryCharacter[];
  lines: ServerStoryDialogueLine[];
}

const VALID_STORY_VOICES = new Set<ServerStoryVoiceId>([
  'Zephyr',
  'Kore',
  'Puck',
  'Charon',
  'Fenrir',
]);

function normalizeStoryVoice(raw: unknown, fallback: ServerStoryVoiceId = 'Zephyr'): ServerStoryVoiceId {
  if (typeof raw === 'string') {
    const clean = raw.trim() as ServerStoryVoiceId;
    if (VALID_STORY_VOICES.has(clean)) return clean;
  }
  return fallback;
}

/**
 * Crafts a vivid, captivating, single-girl narrated story (3 to 30 minutes)
 * with NO separate cast characters—told intimately from inside the story world
 * with suspense, curiosity, heartfelt emotion, and optional ambient SFX.
 */
export async function generateStoryWithGeminiServer({
  prompt,
  model = 'gemini-3.5-flash-lite',
  language = 'si',
  forceSinhalaReply = false,
  targetDurationMinutes,
  soundEffectsEnabled,
  overrideApiKey,
}: {
  prompt: string;
  model?: string;
  language?: 'en' | 'si';
  forceSinhalaReply?: boolean;
  targetDurationMinutes?: number;
  soundEffectsEnabled?: boolean;
  overrideApiKey?: string;
}): Promise<ServerStoryDrama> {
  const ai = createServerGeminiClient(overrideApiKey);
  const targetModel = normalizeFreeServerModel(model, 'gemini-3.5-flash-lite');
  const wantsEnglish =
    !forceSinhalaReply &&
    !/[\u0D80-\u0DFF]/.test(prompt) &&
    !/\b(sinhala|sinhalen|kathandara|keti\s*katha)\b/i.test(prompt) &&
    language === 'en';
  const storyLang: 'en' | 'si' = wantsEnglish ? 'en' : 'si';

  const resolvedMinutes = clampStoryDurationMinutes(
    targetDurationMinutes ?? extractStoryDurationMinutes(prompt) ?? 3,
    3
  );
  const plan = computeStoryDurationPlan(resolvedMinutes);
  const sfxEnabled = resolveStorySfxPreference(prompt, soundEffectsEnabled);

  const actJsonSchema = {
    type: 'object',
    properties: {
      title: { type: 'string' },
      genre: { type: 'string' },
      synopsis: { type: 'string' },
      moral: { type: 'string' },
      lines: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            id: { type: 'string' },
            text: { type: 'string' },
            emotion: { type: 'string' },
            soundCue: { type: 'string' },
            pauseAfterMs: { type: 'number' },
          },
          required: ['id', 'text'],
        },
      },
    },
    required: ['lines'],
  };

  const runStoryModel = async (inputPrompt: string): Promise<string> => {
    const exec = async (mId: string) => {
      const interaction = await ai.interactions.create({
        model: mId,
        input: inputPrompt,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: actJsonSchema,
        },
        store: false,
      });
      return interaction.output_text ?? '{}';
    };

    try {
      return await exec(targetModel);
    } catch (err) {
      if (isTransientRetryableError(err)) {
        await new Promise((r) => setTimeout(r, 450));
        try {
          return await exec('gemini-3.5-flash-lite');
        } catch (retryErr) {
          const fallback = getFallbackModel(targetModel) || 'gemini-3.5-flash-lite';
          if (isTransientRetryableError(retryErr) && fallback !== 'gemini-3.5-flash-lite') {
            return await exec(fallback);
          }
          throw retryErr;
        }
      }
      throw err;
    }
  };

  const sfxGuidance = sfxEnabled
    ? [
        'Optional Background Sound Effects (`soundCue`):',
        '- Choose from ["none", "rain_gentle", "thunder_distant", "forest_night", "forest_morning", "ocean_waves", "footsteps_path", "door_creak", "fire_crackle", "heart_tension", "village_breeze", "wind_howl"].',
        '- Add atmospheric cues gently at vivid sensory shifts (rain outside a window, crickets in dark trees, heartbeat during a suspenseful reveal) so closing your eyes feels completely real.',
      ].join('\n')
    : 'Set `"soundCue": "none"` on all lines (user prefers pure voice narration without background SFX).';

  const voiceDirectionRules = [
    'Immersive Single-Girl Storyteller Narration Rules (NO SEPARATE CHARACTERS):',
    '- Do NOT create character speaker scripts, dialogue tags ("කසුන්:", "නිම්මි:"), or a character list. Tell the ENTIRE story as ONE captivating young girl narrator speaking straight from inside the story world to the listener!',
    '- Write so listeners feel an irresistible pull of curiosity, wonder, warmth, and excitement ("ඔයා දන්නවද, එදා මොකද වුණේ කියලා?...", "මම හුස්මත් හිරකරගෙන ඒ දිහා බලන් හිටියා...", "ඒත් එතකොටම හිතාගන්නවත් බැරි දෙයක් සිද්ධ වුණා..."). Describe sights, sounds, feelings, chills, smiles, and secrets as if she herself is right inside that moment savoring every detail!',
    storyLang === 'si'
      ? '- Write 100% REAL, natural everyday spoken Sri Lankan Sinhala (සැබෑ ගැහැනු ළමයෙක් හදවතින්ම ආසාවෙන් කතාවක් කියන ස්වභාවික කටවහර) — strictly avoid stiff book prose ("පැවසීය", "සඳහන් කළේය", "ප්‍රකාශ කළේය"). Let her voice rise with curiosity, drop into a soft whisper during tense secrets, smile tenderly, and react emotionally.'
      : '- Write deeply natural, intimate spoken storytelling prose as if a sweet, expressive young girl is recounting a gripping lived memory right beside the listener.',
    '- Set `emotion` clearly per story beat using expressive labels like `"කුතුහලය / curious-suspense"`, `"හුරතලය / warm-playful"`, `"ආදරය / tender"`, `"දුක / sad-bittersweet"`, `"සතුට / excited-joy"`, `"බිය / whispered-tension"`, or `"සන්සුන් / calm-wonder"`.',
    '- Include subtle natural human breathing/emotion cues sparingly where a girl storytelling aloud pauses or reacts: `<breath>`, `<sigh>`, `<laugh>`, `<gasp>` (1-2 per emotional turning point).',
    '- Set `pauseAfterMs` between 240 (flowing narration) and 920 (suspenseful cliffhanger / emotional pause).',
    sfxGuidance,
  ].join('\n');

  let title = storyLang === 'si' ? 'හදවතට දැනෙන කතාව' : 'An Immersive Story';
  let genre = storyLang === 'si' ? 'සජීවී කතන්දරය' : 'Storytelling';
  let synopsis = '';
  let moral: string | undefined;
  const allLines: ServerStoryDialogueLine[] = [];
  const storytellerName = storyLang === 'si' ? 'වාසනා' : 'Wasana';

  for (let actIdx = 0; actIdx < plan.actCount; actIdx += 1) {
    const isOpening = actIdx === 0;
    const isFinal = actIdx === plan.actCount - 1;
    const recentRecap = allLines
      .slice(-6)
      .map((l) => l.text)
      .join('\n');

    const actPrompt = [
      'You are වාසනා (Wasana), a warm, captivating young Sri Lankan girl storyteller who brings listeners right inside every moment of a story.',
      `Target full story duration: ${plan.targetMinutes} minutes (${plan.actCount} parts total). You are narrating Part ${actIdx + 1} of ${plan.actCount}.`,
      isOpening
        ? 'Create an intriguing title, genre, 1-2 sentence curiosity-sparking synopsis, and open the story immediately in the girl storyteller\'s own expressive first-person/intimate voice.'
        : 'Continue seamlessly in the exact same intimate girl storyteller voice—building suspense, sensory depth, and emotional pull.',
      voiceDirectionRules,
      `Write ${plan.linesPerAct} flowing story paragraphs/beats for this part (~${plan.avgWordsPerLine}–${plan.avgWordsPerLine + 16} spoken words per beat). NEVER prefix lines with speaker names or character labels.`,
      isFinal
        ? 'Bring the story to its unforgettable emotional climax and deeply satisfying ending, plus include a brief heartfelt `moral` reflection in her own voice.'
        : 'End this part on a compelling curiosity hook or suspenseful turn that makes the listener eager for what happens next.',
      recentRecap ? `Story continuity so far (latest paragraphs):\n${recentRecap}` : '',
      `User Story Request:\n${prompt}`,
    ]
      .filter(Boolean)
      .join('\n\n');

    const rawText = await runStoryModel(actPrompt);
    const parsed = JSON.parse(rawText) as Record<string, unknown>;

    if (isOpening) {
      if (typeof parsed.title === 'string' && parsed.title.trim()) {
        title = parsed.title.trim().slice(0, 120);
      }
      if (typeof parsed.genre === 'string' && parsed.genre.trim()) {
        genre = parsed.genre.trim().slice(0, 60);
      }
      if (typeof parsed.synopsis === 'string' && parsed.synopsis.trim()) {
        synopsis = parsed.synopsis.trim().slice(0, 320);
      }
    }

    if (isFinal && typeof parsed.moral === 'string' && parsed.moral.trim()) {
      moral = parsed.moral.trim().slice(0, 240);
    }

    const rawLines = Array.isArray(parsed.lines) ? parsed.lines : [];
    for (let idx = 0; idx < rawLines.length; idx += 1) {
      const rec = (rawLines[idx] ?? {}) as Record<string, unknown>;
      const rawLineText = typeof rec.text === 'string' ? rec.text.trim() : '';
      // Strip accidental speaker prefixes like "කසුන්: " if a model includes one
      const cleanedLineText = rawLineText.replace(/^[\p{L}\d\s]{2,20}:\s+/u, '').trim();
      if (!cleanedLineText) continue;
      const pauseRaw = Number(rec.pauseAfterMs);
      const pauseAfterMs =
        Number.isFinite(pauseRaw) && pauseRaw >= 180 && pauseRaw <= 1800
          ? Math.round(pauseRaw)
          : undefined;
      allLines.push({
        id: `line-${allLines.length + 1}`,
        characterId: 'storyteller',
        characterName: storytellerName,
        text: cleanedLineText,
        emotion: typeof rec.emotion === 'string' ? rec.emotion.trim() : undefined,
        soundCue: sfxEnabled ? normalizeStorySfxCue(rec.soundCue) : 'none',
        ...(pauseAfterMs ? { pauseAfterMs } : {}),
      });
    }
  }

  return {
    title,
    genre,
    synopsis,
    ...(moral ? { moral } : {}),
    language: storyLang,
    targetDurationMinutes: resolvedMinutes,
    soundEffectsEnabled: sfxEnabled,
    narratorVoice: 'Zephyr',
    characters: [],
    lines: allLines.slice(0, 160),
  };
}

/**
 * Synthesizes captivating single-girl voice audio (Zephyr) across every story paragraph,
 * renders optional subtle scene ambience, encodes a continuous MP3, and emits exact per-line
 * timings so the story text types live in lockstep with her voice.
 */
export async function synthesizeStoryAudioServer({
  characters,
  lines,
  language = 'si',
  soundEffectsEnabled = true,
  overrideApiKey,
}: {
  characters: ServerStoryCharacter[];
  lines: ServerStoryDialogueLine[];
  language?: 'en' | 'si';
  soundEffectsEnabled?: boolean;
  overrideApiKey?: string;
}): Promise<{
  audioBase64: string;
  mimeType: 'audio/mpeg';
  durationSec: number;
  lineTimings: ServerStoryLineTiming[];
}> {
  void characters;
  const girlVoice: ServerStoryVoiceId = 'Zephyr';

  type LineSegmentSpec = {
    lineIndex: number;
    text: string;
    soundCue: StorySfxCue;
    pauseAfterMs: number;
    stylePrompt: string;
  };
  const specs: LineSegmentSpec[] = [];

  for (let i = 0; i < Math.min(lines.length, 150); i += 1) {
    const line = lines[i];
    const cleanText = (line?.text ?? '').trim();
    if (!cleanText) continue;
    const cue = soundEffectsEnabled ? normalizeStorySfxCue(line.soundCue) : 'none';
    const pauseAfterMs = Math.max(200, Math.min(1800, Math.round(line.pauseAfterMs ?? 380)));
    const emotionDirective = line.emotion
      ? `Current story mood: ${line.emotion}. Live inside the scene—inflect naturally with curiosity, soft awe, whispered suspense, warm tenderness, or excitement.`
      : 'Speak with captivating warmth, curiosity, and vivid emotional presence.';
    const stylePrompt =
      language === 'si'
        ? `Lovely, sweet young Sri Lankan girl telling an unforgettable Sinhala story aloud from inside the moment itself—warm, expressive, curious, softly breathy on suspenseful beats, never robotic. ${emotionDirective}`
        : `Sweet, captivating young girl storyteller speaking intimately close to the mic as though living inside the story. ${emotionDirective}`;

    specs.push({
      lineIndex: i,
      text: cleanText,
      soundCue: cue,
      pauseAfterMs,
      stylePrompt,
    });
  }

  if (specs.length === 0) {
    throw { status: 400, message: 'No story paragraphs available for audio synthesis.' } satisfies ServerGeminiError;
  }

  // Group compatible nearby story beats (matching cue, <=8 beats & <=2000 chars) for fluid breath pacing,
  // tracking every constituent lineIndex & character count to reconstruct exact timestamps!
  type StoryBatch = {
    soundCue: StorySfxCue;
    pauseAfterMs: number;
    items: LineSegmentSpec[];
  };
  const batches: StoryBatch[] = [];
  for (const spec of specs) {
    const curr = batches[batches.length - 1];
    const currChars = curr ? curr.items.reduce((sum, item) => sum + item.text.length, 0) : 0;
    if (
      curr &&
      curr.soundCue === spec.soundCue &&
      curr.items.length < 8 &&
      currChars + spec.text.length <= 2000
    ) {
      curr.items.push(spec);
      curr.pauseAfterMs = spec.pauseAfterMs;
    } else {
      batches.push({
        soundCue: spec.soundCue,
        pauseAfterMs: spec.pauseAfterMs,
        items: [spec],
      });
    }
  }

  const audioClient = resolveAudioGeminiClient(overrideApiKey);
  const mixedSegments: Array<{
    samples: Int16Array;
    sampleRate: number;
    pauseAfterMs: number;
    soundCue: StorySfxCue;
    items: LineSegmentSpec[];
  }> = [];

  for (const batch of batches) {
    let synthesizedBatch = false;
    try {
      const inputBlocks = batch.items.map((item) => ({
        type: 'text' as const,
        text: item.text,
        annotations: [
          {
            type: 'speech_metadata' as const,
            speaker: 'Narrator_Girl',
            style: item.stylePrompt,
          },
        ],
      }));

      const multiInteraction = await audioClient.interactions.create({
        model: 'gemini-3.8-flash-tts',
        input: inputBlocks,
        response_format: { type: 'audio' },
        generation_config: {
          speech_config: {
            speakers: [{ speaker: 'Narrator_Girl', voice: girlVoice }],
          },
        } as Record<string, unknown>,
        store: false,
      });

      const multiAudio = multiInteraction.output_audio?.data;
      if (multiAudio) {
        const wavBytes = base64ToUint8Array(multiAudio);
        const pcm = extractPcm16FromWavBytes(wavBytes);
        if (pcm.samples.length > 0) {
          mixedSegments.push({
            samples: pcm.samples,
            sampleRate: pcm.sampleRate,
            pauseAfterMs: batch.pauseAfterMs,
            soundCue: batch.soundCue,
            items: batch.items,
          });
          synthesizedBatch = true;
        }
      }
    } catch (multiErr) {
      const normalized = normalizeServerGeminiError(multiErr);
      if (normalized.status === 429) {
        throw multiErr;
      }
    }

    if (!synthesizedBatch) {
      for (const item of batch.items) {
        const clip = await synthesizeSpeechWithGeminiServer({
          text: item.text,
          language,
          voice: normalizeStoryVoice(girlVoice, 'Zephyr'),
          customStyle: item.stylePrompt,
          overrideApiKey,
        });
        const wavBytes = base64ToUint8Array(clip.audioBase64);
        const pcm = extractPcm16FromWavBytes(wavBytes);
        if (pcm.samples.length > 0) {
          mixedSegments.push({
            samples: pcm.samples,
            sampleRate: pcm.sampleRate,
            pauseAfterMs: item.pauseAfterMs,
            soundCue: item.soundCue,
            items: [item],
          });
        }
      }
    }
  }

  const stitched = mixStorySegmentsWithAmbience(mixedSegments, {
    targetSampleRate: 24000,
    soundEffectsEnabled,
  });

  if (stitched.samples.length === 0) {
    throw { status: 502, message: 'Could not decode synthesized story audio.' } satisfies ServerGeminiError;
  }

  const lineTimings: ServerStoryLineTiming[] = [];
  for (let segIdx = 0; segIdx < mixedSegments.length; segIdx += 1) {
    const segTiming = stitched.segmentTimings[segIdx];
    const segSpec = mixedSegments[segIdx];
    if (!segTiming || !segSpec) continue;

    const totalWeight = segSpec.items.reduce(
      (acc, it) => acc + Math.max(12, it.text.length),
      0
    );
    const segVoiceSpan = Math.max(0.25, segTiming.voiceEndSec - segTiming.startSec);
    let cursorSec = segTiming.startSec;

    for (let j = 0; j < segSpec.items.length; j += 1) {
      const item = segSpec.items[j];
      const weight = Math.max(12, item.text.length) / Math.max(1, totalWeight);
      const isLastInSeg = j === segSpec.items.length - 1;
      const itemEndSec = isLastInSeg
        ? segTiming.endSec
        : Number((cursorSec + segVoiceSpan * weight).toFixed(3));
      lineTimings.push({
        lineIndex: item.lineIndex,
        startSec: Number(cursorSec.toFixed(3)),
        endSec: Math.max(Number((cursorSec + 0.2).toFixed(3)), itemEndSec),
      });
      cursorSec = itemEndSec;
    }
  }

  const mp3Bytes = encodePcm16ToMp3Bytes(stitched.samples, stitched.sampleRate, 128);
  return {
    audioBase64: uint8ArrayToBase64(mp3Bytes),
    mimeType: 'audio/mpeg',
    durationSec: stitched.durationSec,
    lineTimings,
  };
}

export interface DescribedGooglePhotoResult {
  description: string;
  highlights: string[];
  tags: string[];
}

/**
 * Uses Gemini multimodal vision (Interactions API, store: false) to describe a selected
 * Google Photos image along with its real camera/file metadata.
 */
export async function describeGooglePhotoWithGeminiServer({
  base64,
  mimeType,
  filename,
  createTime,
  metadataSummary,
  language = 'si',
  userQuestion,
  overrideApiKey,
}: {
  base64: string;
  mimeType: string;
  filename?: string;
  createTime?: string;
  metadataSummary?: string;
  language?: 'en' | 'si';
  userQuestion?: string;
  overrideApiKey?: string;
}): Promise<DescribedGooglePhotoResult> {
  const ai = createServerGeminiClient(overrideApiKey);
  const cleanMime = mimeType.split(';')[0].trim().toLowerCase() || 'image/jpeg';
  const langInstruction =
    language === 'si'
      ? 'Respond in warm, natural spoken Sri Lankan Sinhala (සිංහල). Keep technical camera terms/names in English where natural.'
      : 'Respond in clear, warm, natural English.';

  const metaLines = [
    filename ? `Filename: ${filename}` : '',
    createTime ? `Captured: ${createTime}` : '',
    metadataSummary ? `Technical metadata: ${metadataSummary}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const promptText = [
    'Analyze this photo from the user\'s Google Photos gallery accurately based strictly on what is visibly present.',
    metaLines ? `\nKnown photo details:\n${metaLines}` : '',
    userQuestion?.trim()
      ? `\nSpecific question from user: ${userQuestion.trim()}`
      : '\nDescribe clearly what is in the photo: main subject(s), setting/background, lighting & colors, mood/story, and any notable visual details or visible text.',
    'Also provide 3-5 short key highlight bullet strings and 4-6 concise keyword tags.',
  ]
    .filter(Boolean)
    .join('\n');

  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    system_instruction: `${langInstruction} Never invent unseen facts or guess private identities of people.`,
    input: [
      {
        type: 'image',
        mime_type: cleanMime,
        data: base64,
      },
      {
        type: 'text',
        text: promptText,
      },
    ],
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          description: {
            type: 'string',
            description: 'Warm, accurate, detailed visual description of the photo (2 to 4 natural sentences).',
          },
          highlights: {
            type: 'array',
            items: { type: 'string' },
            description: '3 to 5 concise visual observations (lighting, composition, setting, objects, mood).',
          },
          tags: {
            type: 'array',
            items: { type: 'string' },
            description: '4 to 6 short single-word or two-word tags describing the photo.',
          },
        },
        required: ['description', 'highlights', 'tags'],
      },
    },
    generation_config: {
      thinking_level: 'low',
    },
    store: false,
  });

  const raw = interaction.output_text?.trim() || '{}';
  let parsed: Partial<DescribedGooglePhotoResult> = {};
  try {
    parsed = JSON.parse(raw) as Partial<DescribedGooglePhotoResult>;
  } catch {
    return {
      description: raw || (language === 'si' ? 'පින්තූරය විශ්ලේෂණය කළා.' : 'Photo analyzed.'),
      highlights: [],
      tags: [],
    };
  }

  return {
    description:
      typeof parsed.description === 'string' && parsed.description.trim()
        ? parsed.description.trim()
        : language === 'si'
          ? 'මෙම පින්තූරයේ විස්තරය ලබා ගත්තා.'
          : 'Here is a description of this photo.',
    highlights: Array.isArray(parsed.highlights)
      ? parsed.highlights.filter((s): s is string => typeof s === 'string' && s.trim().length > 0).slice(0, 6)
      : [],
    tags: Array.isArray(parsed.tags)
      ? parsed.tags.filter((s): s is string => typeof s === 'string' && s.trim().length > 0).slice(0, 8)
      : [],
  };
}

export interface TranslatedNewsItemPatch {
  id: string;
  title: string;
  snippet?: string;
}

const newsTranslationCache = new Map<string, { title: string; snippet?: string }>();

function makeNewsTranslationKey(title: string, snippet?: string): string {
  return `${title.trim()}||${(snippet || '').trim().slice(0, 120)}`;
}

/**
 * Translates a batch of English Sri Lanka news headlines & snippets into natural, crisp Sinhala
 * using Gemini Flash Lite (`store: false`) with an in-memory cache so repeated loads are instant.
 * Leaves already-Sinhala fields untouched.
 */
export async function translateNewsHeadlinesToSinhalaServer({
  items,
  overrideApiKey,
}: {
  items: Array<{ id: string; title: string; snippet?: string }>;
  overrideApiKey?: string;
}): Promise<TranslatedNewsItemPatch[]> {
  const needsTranslation = items
    .filter(
      (it) =>
        !/[\u0D80-\u0DFF]/.test(it.title) ||
        Boolean(it.snippet && it.snippet.trim() && !/[\u0D80-\u0DFF]/.test(it.snippet))
    )
    .slice(0, 28);
  if (needsTranslation.length === 0) return [];

  const cachedPatches: TranslatedNewsItemPatch[] = [];
  const pending: typeof needsTranslation = [];
  for (const it of needsTranslation) {
    const key = makeNewsTranslationKey(it.title, it.snippet);
    const cached = newsTranslationCache.get(key);
    if (cached) {
      cachedPatches.push({ id: it.id, title: cached.title, ...(cached.snippet ? { snippet: cached.snippet } : {}) });
    } else {
      pending.push(it);
    }
  }
  if (pending.length === 0) return cachedPatches;

  const ai = createServerGeminiClient(overrideApiKey);
  const interaction = await ai.interactions.create({
    model: 'gemini-3.5-flash-lite',
    system_instruction:
      'You are a professional Sri Lankan Sinhala news desk translator. Translate each item\'s English `title` and `snippet` into clear, accurate, natural Sinhala news style (සිංහල පුවත් ශීර්ෂපාඨ සහ කෙටි විස්තර). STRICT SCRIPT RULE: Use ONLY pure Sinhala Unicode script (and standard acronyms/numbers like ETCA, IMF, USD if needed); NEVER output Tamil, Malayalam, or Hindi characters. If a field is already in Sinhala, preserve it as-is. If `snippet` is empty, return an empty string for `snippet`. Return a JSON array preserving each exact `id`. Never invent facts.',
    input: JSON.stringify(
      pending.map((it) => ({
        id: it.id,
        title: it.title,
        snippet: (it.snippet || '').slice(0, 220),
      }))
    ),
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            id: { type: 'string' },
            title: { type: 'string' },
            snippet: { type: 'string' },
          },
          required: ['id', 'title', 'snippet'],
        },
      },
    },
    generation_config: {
      thinking_level: 'minimal',
    },
    store: false,
  });

  const raw = interaction.output_text?.trim() || '[]';
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return cachedPatches;
    const byId = new Map(pending.map((p) => [p.id, p]));
    const freshPatches = parsed
      .filter(
        (x): x is TranslatedNewsItemPatch =>
          Boolean(x) &&
          typeof x === 'object' &&
          typeof (x as { id?: unknown }).id === 'string' &&
          typeof (x as { title?: unknown }).title === 'string'
      )
      .map((x) => {
        const cleanTitle = x.title.trim();
        const cleanSnippet = typeof x.snippet === 'string' ? x.snippet.trim() : '';
        const orig = byId.get(x.id);
        if (orig && /[\u0D80-\u0DFF]/.test(cleanTitle)) {
          if (newsTranslationCache.size > 400) {
            const firstKey = newsTranslationCache.keys().next().value;
            if (firstKey) newsTranslationCache.delete(firstKey);
          }
          newsTranslationCache.set(makeNewsTranslationKey(orig.title, orig.snippet), {
            title: cleanTitle,
            ...(cleanSnippet ? { snippet: cleanSnippet } : {}),
          });
        }
        return {
          id: x.id,
          title: cleanTitle,
          ...(cleanSnippet ? { snippet: cleanSnippet } : {}),
        };
      });
    return [...cachedPatches, ...freshPatches];
  } catch {
    return cachedPatches;
  }
}

export interface DetailedNewsReportResult {
  headline: string;
  markdown: string;
  sources: Array<{ title: string; uri: string }>;
}

export interface RelatedNewsInput {
  title: string;
  sourceName: string;
  snippet?: string;
  url: string;
  publishedTimeLabel?: string;
}

function buildFallbackMarkdownFromRss({
  title,
  sourceName,
  publishedTimeLabel,
  snippet,
  relatedCoverage,
  language,
}: {
  title: string;
  sourceName?: string;
  publishedTimeLabel?: string;
  snippet?: string;
  relatedCoverage: RelatedNewsInput[];
  language: 'en' | 'si';
}): string {
  const isSi = language === 'si';
  const lines: string[] = [];

  lines.push(isSi ? '## සාරාංශය' : '## Summary');
  lines.push(
    snippet?.trim()
      ? snippet.trim()
      : isSi
        ? `මෙම පුවත **${sourceName || 'ශ්‍රී ලංකා පුවත් මූලාශ්‍රයක්'}** මගින් ${publishedTimeLabel ? `**${publishedTimeLabel}** දින ` : ''}වාර්තා කර ඇත: "${title}".`
        : `Reported by **${sourceName || 'a Sri Lankan news source'}**${publishedTimeLabel ? ` on **${publishedTimeLabel}**` : ''}: "${title}".`
  );

  lines.push('');
  lines.push(isSi ? '## සම්පූර්ණ විස්තරය' : '## Full Report');
  if (relatedCoverage.length > 0) {
    lines.push(
      isSi
        ? 'මෙම සිදුවීම පිළිබඳ විවිධ විශ්වාසදායක පුවත් මූලාශ්‍රවලින් ලබාගත් නවතම වාර්තා:'
        : 'Latest verified coverage gathered across news publishers for this story:'
    );
    lines.push('');
    for (const rel of relatedCoverage) {
      lines.push(
        `- **${rel.sourceName}**${rel.publishedTimeLabel ? ` (${rel.publishedTimeLabel})` : ''}: ${rel.title}${rel.snippet ? ` — ${rel.snippet}` : ''}`
      );
    }
  } else {
    lines.push(
      isSi
        ? 'මෙම පුවත පිළිබඳ සම්පූර්ණ මුල් වාර්තාව කියවීමට පහත **මුල් පුවත කියවන්න** බොත්තම click කරන්න.'
        : 'Open the **Read Original Article** button below to view the complete publisher report.'
    );
  }

  lines.push('');
  lines.push(isSi ? '## ප්‍රධාන කරුණු' : '## Key Facts');
  lines.push(`- ${isSi ? 'මූලාශ්‍රය' : 'Publisher'}: ${sourceName || (isSi ? 'පුවත් මූලාශ්‍රය' : 'News Publisher')}`);
  if (publishedTimeLabel) {
    lines.push(`- ${isSi ? 'පළකළ වේලාව' : 'Published'}: ${publishedTimeLabel}`);
  }
  lines.push(
    `- ${isSi ? 'ආශ්‍රිත වාර්තා ගණන' : 'Related verified reports'}: ${relatedCoverage.length + 1}`
  );

  return lines.join('\n');
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(label)), ms);
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

/**
 * Fetches a comprehensive, up-to-date news story breakdown using Gemini Interactions API
 * with live Google Search grounding (`tools: [{ type: "google_search" }]`, `store: false`),
 * falling back cleanly to verified multi-source RSS summarization if grounding hits quota/timeout.
 */
export async function fetchDetailedNewsReportWithGeminiServer({
  title,
  originalTitle,
  sourceName,
  publishedTimeLabel,
  snippet,
  url,
  relatedCoverage = [],
  language = 'si',
  currentSriLankaDateTime,
  overrideApiKey,
}: {
  title: string;
  originalTitle?: string;
  sourceName?: string;
  publishedTimeLabel?: string;
  snippet?: string;
  url?: string;
  relatedCoverage?: RelatedNewsInput[];
  language?: 'en' | 'si';
  currentSriLankaDateTime: string;
  overrideApiKey?: string;
}): Promise<DetailedNewsReportResult> {
  const ai = createServerGeminiClient(overrideApiKey);
  const queryTitle = (originalTitle || title).trim();

  const sourcesMap = new Map<string, { title: string; uri: string }>();
  if (url && /^https?:\/\//i.test(url)) {
    sourcesMap.set(url, { title: sourceName || 'Original Report', uri: url });
  }
  for (const rel of relatedCoverage) {
    if (rel.url && /^https?:\/\//i.test(rel.url) && !sourcesMap.has(rel.url)) {
      sourcesMap.set(rel.url, { title: rel.sourceName || rel.title.slice(0, 48), uri: rel.url });
    }
  }

  const langGuide =
    language === 'si'
      ? `Write the full detailed news report in clear, natural, professional Sri Lankan Sinhala (සිංහල) using these exact Markdown headings:
## සාරාංශය
## සම්පූර්ණ විස්තරය
## ප්‍රධාන කරුණු
## පසුබිම සහ බලපෑම`
      : `Write the full detailed news report in clear, neutral, professional English using these exact Markdown headings:
## Summary
## Full Report
## Key Facts
## Background & Impact`;

  const rssContextLines = relatedCoverage.map(
    (rel, i) =>
      `${i + 1}. [${rel.sourceName}] ${rel.title}${rel.publishedTimeLabel ? ` (${rel.publishedTimeLabel})` : ''}${rel.snippet ? ` — ${rel.snippet}` : ''}`
  );

  // Attempt 1: Grounded Google Search report (bounded to 12s to avoid long waits or SDK 429 hang)
  try {
    const groundedPrompt = [
      `Current Sri Lanka date & time: ${currentSriLankaDateTime}`,
      `News Headline: "${queryTitle}"`,
      sourceName ? `Publisher: ${sourceName}` : '',
      publishedTimeLabel ? `Published: ${publishedTimeLabel}` : '',
      snippet ? `RSS Excerpt: ${snippet}` : '',
      url ? `Reference link: ${url}` : '',
      rssContextLines.length > 0 ? `\nRelated live headlines:\n${rssContextLines.join('\n')}` : '',
      '',
      'Search the web to gather accurate, verified, up-to-date details about this exact Sri Lanka news story.',
      'Explain clearly what happened, who is involved, where and when it took place, official statements or figures, and any latest developments.',
      'Never fabricate quotes, numbers, or facts that are not verified. If details are still developing, state that clearly.',
      '',
      langGuide,
    ]
      .filter(Boolean)
      .join('\n');

    const interaction = await withTimeout(
      ai.interactions.create({
        model: 'gemini-helium',
        input: groundedPrompt,
        tools: [{ type: 'google_search' }],
        generation_config: {
          thinking_level: 'low',
        },
        store: false,
      }),
      12000,
      'news_search_timeout'
    );

    const markdown = (interaction.output_text?.trim() || '');
    for (const step of interaction.steps ?? []) {
      if (step.type === 'model_output') {
        for (const block of step.content ?? []) {
          if (block.type === 'text') {
            for (const ann of block.annotations ?? []) {
              if (ann.type === 'url_citation' && ann.url && /^https?:\/\//i.test(ann.url)) {
                if (!sourcesMap.has(ann.url)) {
                  sourcesMap.set(ann.url, {
                    title: (ann.title || '').trim() || new URL(ann.url).hostname,
                    uri: ann.url,
                  });
                }
              }
            }
          }
        }
      }
    }

    if (markdown) {
      return {
        headline: title,
        markdown,
        sources: Array.from(sourcesMap.values()).slice(0, 8),
      };
    }
  } catch {
    // Fall through cleanly to non-search synthesis using verified live RSS coverage
  }

  // Attempt 2: Fast Gemini synthesis from verified live RSS coverage (no google_search tool)
  try {
    const synthPrompt = [
      `Current Sri Lanka date & time: ${currentSriLankaDateTime}`,
      `News Headline: "${queryTitle}"`,
      sourceName ? `Primary Publisher: ${sourceName}` : '',
      publishedTimeLabel ? `Published: ${publishedTimeLabel}` : '',
      snippet ? `Article Excerpt: ${snippet}` : '',
      rssContextLines.length > 0
        ? `\nVerified related live news reports:\n${rssContextLines.join('\n')}`
        : '',
      '',
      'Using ONLY the verified headline, excerpt, and related reports above (do NOT invent unverified numbers, quotes, or dates), write an informative, well-structured briefing explaining the story, its known facts, and context. Clearly mention if full article details are available at the original publisher link.',
      '',
      langGuide,
    ]
      .filter(Boolean)
      .join('\n');

    const synthInteraction = await withTimeout(
      ai.interactions.create({
        model: 'gemini-helium',
        input: synthPrompt,
        generation_config: {
          thinking_level: 'minimal',
        },
        store: false,
      }),
      9000,
      'news_synth_timeout'
    );

    const synthText = (synthInteraction.output_text?.trim() || '');
    if (synthText) {
      return {
        headline: title,
        markdown: synthText,
        sources: Array.from(sourcesMap.values()).slice(0, 8),
      };
    }
  } catch {
    // Final reliable fallback: structured multi-source live RSS report
  }

  return {
    headline: title,
    markdown: buildFallbackMarkdownFromRss({
      title,
      sourceName,
      publishedTimeLabel,
      snippet,
      relatedCoverage,
      language,
    }),
    sources: Array.from(sourcesMap.values()).slice(0, 8),
  };
}

export interface ServerScannedLotteryTicket {
  readable: boolean;
  lotteryName: string;
  board: 'NLB' | 'DLB' | '';
  drawNumber: string;
  drawDate: string;
  letter: string;
  zodiac: string;
  numbers: string[];
  notesSi: string;
}

/**
 * Extracts lottery name, draw number, date, English letter/zodiac, and numbers
 * from a Sri Lanka lottery ticket photo using Gemini vision via Interactions API.
 */
export async function scanLotteryTicketWithGeminiServer({
  imageBase64,
  mimeType,
  overrideApiKey,
}: {
  imageBase64: string;
  mimeType: string;
  overrideApiKey?: string;
}): Promise<ServerScannedLotteryTicket> {
  const ai = createServerGeminiClient(overrideApiKey);
  const prompt = [
    'Carefully inspect this photo of a Sri Lanka lottery ticket (NLB or DLB, such as Govisetha, Mahajana Sampatha, Mega Power, Dhana Nidhanaya, Lagna Wasana, Ada Kotipathi, Super Ball, Kapruka, Shanida, Jayoda, Sasiri, Handahana, etc.).',
    'Extract ONLY what is genuinely visible on the ticket. Do NOT guess or fabricate missing numbers.',
    '- readable: true only if a lottery ticket and its numbers are clearly legible; otherwise false.',
    '- lotteryName: official English or Sinhala name visible on the ticket (prefer standard English name like "Govisetha", "Mahajana Sampatha", "Mega Power", "Lagna Wasana", "Ada Kotipathi", "Dhana Nidhanaya", "Super Ball", "Kapruka", "Shanida", "Jayoda", "Sasiri", "Handahana", "Suba Dawasak", "Ada Sampatha").',
    '- board: "NLB" or "DLB" if visible or known, else "".',
    '- drawNumber: numeric draw number only (digits), or "".',
    '- drawDate: draw date printed on the ticket, or "".',
    '- letter: single English winning letter printed with the ticket number set (if applicable), else "".',
    '- zodiac: English zodiac sign name (e.g. Aries, Taurus, Scorpio, Leo, Virgo, etc.) if it is a Lagna Wasana/Handahana style ticket, else "".',
    '- numbers: array of string numbers/digits printed in the main playable number row (keep exact printed formatting like ["09", "24", "45", "62"] or single digits for digit-based lotteries like Mahajana Sampatha ["4", "8", "1", "2", "0", "9"]). Exclude barcodes, prices, serial/agent codes, or dates.',
    '- notesSi: brief 1-sentence helpful note in pure Sinhala Unicode explaining what was read (or why the photo was unclear if readable=false).',
  ].join('\n');

  const schema = {
    type: 'object',
    properties: {
      readable: { type: 'boolean' },
      lotteryName: { type: 'string' },
      board: { type: 'string' },
      drawNumber: { type: 'string' },
      drawDate: { type: 'string' },
      letter: { type: 'string' },
      zodiac: { type: 'string' },
      numbers: { type: 'array', items: { type: 'string' } },
      notesSi: { type: 'string' },
    },
    required: ['readable', 'lotteryName', 'board', 'drawNumber', 'drawDate', 'letter', 'zodiac', 'numbers', 'notesSi'],
  };

  const modelsToTry = ['gemini-3.5-flash-lite', 'gemini-helium'];
  let rawText = '';
  let lastErr: unknown;

  for (const model of modelsToTry) {
    try {
      const interaction = await withTimeout(
        ai.interactions.create({
          model,
          input: [
            {
              type: 'image',
              mime_type: mimeType,
              data: imageBase64,
            },
            {
              type: 'text',
              text: prompt,
            },
          ],
          generation_config: {
            thinking_level: model === 'gemini-3.5-flash-lite' ? 'minimal' : 'low',
          },
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema,
          },
          store: false,
        }),
        20_000,
        'lottery_scan_timeout'
      );
      rawText = (interaction.output_text ?? '').trim();
      if (rawText) break;
    } catch (err) {
      lastErr = err;
    }
  }

  if (!rawText) {
    throw lastErr || new Error('Could not scan the lottery ticket image right now.');
  }

  const cleaned = rawText
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(cleaned) as Record<string, unknown>;
  } catch {
    throw new Error('Could not parse scanned lottery ticket response.');
  }

  const boardRaw = typeof parsed.board === 'string' ? parsed.board.trim().toUpperCase() : '';
  const numbersRaw = Array.isArray(parsed.numbers)
    ? parsed.numbers
        .map((n) => String(n ?? '').replace(/[^\d]/g, '').slice(0, 4))
        .filter(Boolean)
        .slice(0, 12)
    : [];

  return {
    readable: Boolean(parsed.readable),
    lotteryName: typeof parsed.lotteryName === 'string' ? parsed.lotteryName.trim().slice(0, 80) : '',
    board: boardRaw === 'NLB' || boardRaw === 'DLB' ? boardRaw : '',
    drawNumber: typeof parsed.drawNumber === 'string' ? parsed.drawNumber.replace(/[^\d]/g, '').slice(0, 10) : '',
    drawDate: typeof parsed.drawDate === 'string' ? parsed.drawDate.trim().slice(0, 60) : '',
    letter: typeof parsed.letter === 'string' ? parsed.letter.replace(/[^A-Za-z]/g, '').toUpperCase().slice(0, 2) : '',
    zodiac: typeof parsed.zodiac === 'string' ? parsed.zodiac.trim().slice(0, 30) : '',
    numbers: numbersRaw,
    notesSi: typeof parsed.notesSi === 'string' ? parsed.notesSi.trim().slice(0, 260) : '',
  };
}

/**
 * Summarizes the latest Sri Lanka news headlines into a crisp, natural spoken Sinhala
 * broadcast script ready for the app's Live Voice / TTS engine.
 */
export async function summarizeSriLankaNewsForSpeechServer({
  items,
  overrideApiKey,
}: {
  items: Array<{ title: string; snippet?: string; sourceName?: string }>;
  overrideApiKey?: string;
}): Promise<string> {
  const ai = createServerGeminiClient(overrideApiKey);
  const top = items
    .filter((it) => it && typeof it.title === 'string' && it.title.trim())
    .slice(0, 6);
  if (top.length === 0) {
    throw new Error('No news headlines provided.');
  }

  const lines = top.map(
    (it, idx) =>
      `${idx + 1}. ${it.title.trim()}${it.snippet ? ` — ${it.snippet.trim().slice(0, 140)}` : ''}${
        it.sourceName ? ` (${it.sourceName.trim()})` : ''
      }`
  );

  const prompt = [
    'You are a warm, calm, professional Sri Lankan Sinhala radio news anchor.',
    'Turn the headlines below into a concise, natural spoken Sinhala news summary (around 70 to 130 words) meant to be read aloud.',
    'Rules:',
    '- Write strictly in pure Sinhala Unicode (no English/Latin words mixed inside Sinhala words, no markdown symbols, no bullet points, no URLs).',
    '- Start with a brief greeting like "ආයුබෝවන්. මේ මොහොතේ ප්‍රධාන ශ්‍රී ලංකා පුවත් සාරාංශය මෙසේයි."',
    '- Smoothly summarize each key story in 1 short spoken sentence using only the facts provided below.',
    '- End briefly with "වැඩි විස්තර සඳහා තිරයේ ඇති පුවත් කාඩ්පතක් ඔබන්න."',
    '',
    'Headlines:',
    lines.join('\n'),
  ].join('\n');

  const modelsToTry = ['gemini-3.5-flash-lite', 'gemini-helium'];
  let lastErr: unknown;

  for (const model of modelsToTry) {
    try {
      const interaction = await withTimeout(
        ai.interactions.create({
          model,
          input: prompt,
          generation_config: {
            thinking_level: 'minimal',
          },
          store: false,
        }),
        10_000,
        'news_speech_summary_timeout'
      );
      const text = (interaction.output_text ?? '')
        .replace(/[*#`_~>]+/g, '')
        .replace(/\s+/g, ' ')
        .trim();
      if (text) return text;
    } catch (err) {
      lastErr = err;
    }
  }

  throw lastErr || new Error('Could not summarize news for speech.');
}


