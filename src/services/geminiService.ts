import type {
  DeviceContextSnapshot,
  EntityPhotoInfo,
  GroundingSource,
  Language,
  PhotoAttachment,
  PhotoEditSettings,
  ProjectFilesEditBundle,
  RevisionItem,
  SavedNote,
  StoryCharacter,
  StoryDialogueLine,
  StoryDramaData,
  StoryLineTiming,
  StreamingBuildState,
  UploadedProjectFile,
  VideoMediaItem,
} from '../types/builder';
import {
  buildSystemInstruction,
  detectPromptLanguage,
  extractHtmlFromResponse,
  injectUploadedPhotoAsset,
  mapGeminiError,
  needsWebSearchGrounding,
  parseStreamingBuildOutput,
} from '../utils/codeParser';
import { clampPhotoSettings } from '../utils/photoEditor';
import { fetchWithNetworkRetry } from '../utils/networkRetry';
import { cleanTranscribedSpeech } from '../utils/voiceActivity';

export interface GenerateAppParams {
  prompt: string;
  model: string;
  uiLang: Language;
  apiKey?: string;
  hasServerKey?: boolean;
  currentHtml?: string;
  history?: RevisionItem[];
  attachedPhoto?: PhotoAttachment | null;
  attachedFiles?: UploadedProjectFile[];
  forceSinhalaReply?: boolean;
  signal?: AbortSignal;
  onProgress?: (state: StreamingBuildState) => void;
}

export interface GenerateAppResult {
  html: string;
  summary: string;
  explanation: string;
  rawText: string;
  promptLanguage: 'en' | 'si' | 'mixed';
  repairSuggestions?: string[];
}

interface GeminiPart {
  text?: string;
  inlineData?: {
    mimeType: string;
    data: string;
  };
}

interface GeminiContent {
  role: 'user' | 'model';
  parts: GeminiPart[];
}

interface ServerStreamChunk {
  text?: string;
  reset?: boolean;
  sources?: GroundingSource[];
  entityPhoto?: EntityPhotoInfo;
  entityPhotos?: EntityPhotoInfo[];
  error?: {
    code?: number;
    message?: string;
  };
}

const GEMINI_INLINE_MIME_RX =
  /^(application\/pdf|image\/(png|jpeg|jpg|webp|gif|heic|heif|bmp|avif)|audio\/(mpeg|mp3|wav|x-wav|wave|ogg|webm|aac|flac|mp4|m4a|x-m4a|opus|3gpp)|video\/(mp4|webm|quicktime|x-msvideo|x-matroska|mpeg|3gpp|ogg))$/i;

function appendUploadedFilesToParts(
  parts: GeminiPart[],
  files?: UploadedProjectFile[]
): string {
  if (!Array.isArray(files) || files.length === 0) return '';

  const textSections: string[] = [];
  let remainingBudget = 80_000;

  for (const file of files.slice(0, 20)) {
    const cleanMime = (file.mimeType || 'application/octet-stream').split(';')[0].trim();
    if (file.base64 && GEMINI_INLINE_MIME_RX.test(cleanMime)) {
      parts.push({
        inlineData: {
          mimeType: cleanMime === 'image/jpg' ? 'image/jpeg' : cleanMime,
          data: file.base64,
        },
      });
      textSections.push(
        `[Attached ${file.kind || 'media/document'} file: ${file.path} (${cleanMime}, ${file.size ?? 0} bytes)]`
      );
      if (file.content && file.content.trim() && remainingBudget > 0) {
        const snippet = file.content.slice(0, Math.min(4000, remainingBudget));
        remainingBudget -= snippet.length;
        textSections.push(snippet);
      }
      continue;
    }

    if (file.content && file.content.trim() && remainingBudget > 0) {
      const perFileCap = file.kind === 'spreadsheet' ? 48_000 : 24_000;
      const snippet = file.content.slice(0, Math.min(perFileCap, remainingBudget));
      remainingBudget -= snippet.length;
      const truncatedTag = file.content.length > snippet.length ? '\n...(truncated)' : '';
      textSections.push(
        `--- FILE: ${file.path} (${cleanMime}${file.kind === 'spreadsheet' ? ', Excel/Spreadsheet Table' : ''}) ---\n${snippet}${truncatedTag}`
      );
    } else {
      textSections.push(
        `--- FILE METADATA: ${file.path} (${cleanMime}, ${file.size ?? 0} bytes) ---`
      );
    }
  }

  return textSections.join('\n\n');
}

async function readJsonSafely<T>(res: Response): Promise<T | null> {
  try {
    const raw = await res.text();
    if (!raw.trim()) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

/**
 * Checks whether the Express server has a runtime GEMINI_API_KEY configured.
 */
export async function fetchServerKeyStatus(): Promise<boolean> {
  try {
    const res = await fetchWithNetworkRetry('/api/config');
    if (!res.ok) return false;
    const data = await readJsonSafely<{ hasServerKey?: boolean }>(res);
    return Boolean(data?.hasServerKey);
  } catch {
    return false;
  }
}

/**
 * Builds multi-turn contents payload so iterative refinements preserve prior design & logic.
 */
function buildConversationContents(
  prompt: string,
  currentHtml?: string,
  history: RevisionItem[] = [],
  attachedPhoto?: PhotoAttachment | null,
  attachedFiles?: UploadedProjectFile[]
): GeminiContent[] {
  const contents: GeminiContent[] = [];

  const recentHistory = history.slice(-3);
  recentHistory.forEach((rev, idx) => {
    const isLatestTurn = idx === recentHistory.length - 1;
    contents.push({
      role: 'user',
      parts: [{ text: rev.prompt }],
    });
    contents.push({
      role: 'model',
      parts: [
        {
          text: isLatestTurn
            ? `<!-- BUILD_PLAN_START -->\n${rev.explanation || rev.summary}\n<!-- BUILD_PLAN_END -->\n\`\`\`html\n${rev.html}\n\`\`\``
            : `<!-- BUILD_PLAN_START -->\n${rev.explanation || rev.summary}\n<!-- BUILD_PLAN_END -->`,
        },
      ],
    });
  });

  const trimmedHtml = currentHtml?.trim();
  const isRefinement = Boolean(trimmedHtml && recentHistory.length === 0);

  const baseTurnText = isRefinement
    ? `Here is the current HTML code of the application:\n\n\`\`\`html\n${trimmedHtml}\n\`\`\`\n\nFIRST understand the existing project architecture (PROJECT_MANIFEST comment, sections, CSS design tokens, state keys, and event listeners). Fix root causes cleanly, preserve all working features not asked to change, update PROJECT_MANIFEST if structure/features changed, and return the BUILD_PLAN explanation, REPAIR_TIPS, and full updated standalone HTML5 document for the following user request:\n${prompt}`
    : prompt;

  const userParts: GeminiPart[] = [];
  if (attachedPhoto?.base64 && attachedPhoto?.mimeType) {
    userParts.push({
      inlineData: {
        mimeType: attachedPhoto.mimeType,
        data: attachedPhoto.base64,
      },
    });
  }
  const filesContextBlock = appendUploadedFilesToParts(userParts, attachedFiles);
  const userTurnText = filesContextBlock
    ? `The user uploaded these files to use as source material, data, design reference, or existing assets for building the requested website/web app:\n\n${filesContextBlock}\n\nUser request:\n${baseTurnText}`
    : baseTurnText;

  userParts.push({ text: userTurnText });

  contents.push({
    role: 'user',
    parts: userParts,
  });

  return contents;
}

/**
 * Streams a website or web application build from the Express server's Gemini SSE endpoint,
 * providing real-time explanation and processing stage updates with zero browser-side API calls.
 */
export async function generateWebApp({
  prompt,
  model,
  uiLang,
  apiKey = '',
  currentHtml,
  history = [],
  attachedPhoto,
  attachedFiles,
  forceSinhalaReply = false,
  signal,
  onProgress,
}: GenerateAppParams): Promise<GenerateAppResult> {
  const trimmedKey = apiKey.trim();

  const promptLanguage = detectPromptLanguage(prompt);
  const isRefinement = Boolean(currentHtml?.trim());
  const systemInstruction = buildSystemInstruction(
    uiLang,
    promptLanguage,
    isRefinement,
    Boolean(attachedPhoto),
    forceSinhalaReply
  );
  const contents = buildConversationContents(
    prompt,
    currentHtml,
    history,
    attachedPhoto,
    attachedFiles
  );

  onProgress?.(parseStreamingBuildOutput('', uiLang));

  let response: Response;
  try {
    response = await fetchWithNetworkRetry('/api/generate-stream', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        systemInstruction,
        contents,
        ...(trimmedKey ? { userApiKey: trimmedKey } : {}),
      }),
      signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw mapGeminiError(null, 'aborted', uiLang);
    }
    const msg = err instanceof Error ? err.message : 'Failed to fetch';
    throw mapGeminiError(null, msg, uiLang);
  }

  if (!response.ok) {
    const errData = await readJsonSafely<ServerStreamChunk>(response);
    const errMsg = errData?.error?.message || `HTTP ${response.status}`;
    throw mapGeminiError(errData?.error?.code ?? response.status, errMsg, uiLang);
  }

  let fullTextBuffer = '';

  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('text/event-stream') && response.body) {
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let sseRemainder = '';

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        sseRemainder += decoder.decode(value, { stream: true });
        const lines = sseRemainder.split('\n');
        sseRemainder = lines.pop() ?? '';

        for (const rawLine of lines) {
          const line = rawLine.trim();
          if (!line.startsWith('data:')) continue;
          const jsonStr = line.slice(5).trim();
          if (!jsonStr || jsonStr === '[DONE]') continue;

          try {
            const chunk = JSON.parse(jsonStr) as ServerStreamChunk;
            if (chunk.error) {
              throw mapGeminiError(chunk.error.code ?? 500, chunk.error.message || '', uiLang);
            }
            if (chunk.reset) {
              fullTextBuffer = '';
              onProgress?.(parseStreamingBuildOutput('', uiLang));
            }
            if (chunk.text) {
              fullTextBuffer += chunk.text;
              onProgress?.(parseStreamingBuildOutput(fullTextBuffer, uiLang));
            }
          } catch (parseErr) {
            if (parseErr && typeof parseErr === 'object' && 'code' in parseErr) {
              throw parseErr;
            }
          }
        }
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        throw mapGeminiError(null, 'aborted', uiLang);
      }
      if (err && typeof err === 'object' && 'code' in err) {
        throw err;
      }
      const msg = err instanceof Error ? err.message : 'Stream interrupted';
      throw mapGeminiError(null, msg, uiLang);
    }
  } else {
    const data = await readJsonSafely<ServerStreamChunk>(response);
    if (!data) {
      throw mapGeminiError(
        response.status || 502,
        uiLang === 'si'
          ? 'සේවාදායකයෙන් හිස් ප්‍රතිචාරයක් ලැබුණි. නැවත උත්සාහ කරන්න.'
          : 'Received an empty response from the server. Please try again.',
        uiLang
      );
    }
    if (data.error) {
      throw mapGeminiError(data.error.code ?? response.status, data.error.message || '', uiLang);
    }
    fullTextBuffer = (data.text ?? '').trim();
    onProgress?.(parseStreamingBuildOutput(fullTextBuffer, uiLang));
  }

  const extracted = extractHtmlFromResponse(fullTextBuffer);

  if (!extracted.html || !extracted.isValidHtml) {
    throw {
      code: 'EMPTY_RESPONSE',
      message:
        uiLang === 'si'
          ? 'වලංගු HTML කේතයක් ලැබුණේ නැත. කරුණාකර ඔබේ විස්තරය තවත් පැහැදිලි කර නැවත උත්සාහ කරන්න.'
          : 'Gemini did not return a complete HTML document. Please refine your prompt and try again.',
    };
  }

  const fallbackSummary =
    uiLang === 'si'
      ? 'නව වෙබ් යෙදුම සාර්ථකව නිර්මාණය කරන ලදී.'
      : 'Generated interactive web application.';

  const finalHtml = attachedPhoto?.dataUrl
    ? injectUploadedPhotoAsset(extracted.html, attachedPhoto.dataUrl)
    : extracted.html;

  return {
    html: finalHtml,
    summary: extracted.summary || fallbackSummary,
    explanation: extracted.explanation || extracted.summary || fallbackSummary,
    rawText: fullTextBuffer,
    promptLanguage,
    ...(extracted.repairSuggestions?.length
      ? { repairSuggestions: extracted.repairSuggestions }
      : {}),
  };
}

export interface ChatStreamParams {
  prompt: string;
  model: string;
  uiLang: Language;
  apiKey?: string;
  hasServerKey?: boolean;
  history?: RevisionItem[];
  attachedPhoto?: PhotoAttachment | null;
  attachedFiles?: UploadedProjectFile[];
  deviceContext?: DeviceContextSnapshot;
  savedNotes?: SavedNote[];
  focusedNote?: SavedNote | null;
  forceSinhalaReply?: boolean;
  liveVoiceMode?: boolean;
  websiteInspectTarget?: string;
  strictSpreadsheetMode?: boolean;
  signal?: AbortSignal;
  onChunk?: (
    text: string,
    sources: GroundingSource[],
    entityPhoto?: EntityPhotoInfo | null,
    entityPhotos?: EntityPhotoInfo[]
  ) => void;
}

export interface ChatStreamResult {
  text: string;
  sources: GroundingSource[];
  entityPhoto?: EntityPhotoInfo;
  entityPhotos?: EntityPhotoInfo[];
  promptLanguage: 'en' | 'si' | 'mixed';
}

/**
 * Streams a friendly, Google-Search-grounded conversational answer from /api/chat-stream.
 */
export async function streamConversationalChat({
  prompt,
  model,
  uiLang,
  apiKey = '',
  history = [],
  attachedPhoto,
  attachedFiles,
  deviceContext,
  savedNotes = [],
  focusedNote = null,
  forceSinhalaReply = false,
  liveVoiceMode = false,
  websiteInspectTarget,
  strictSpreadsheetMode = false,
  signal,
  onChunk,
}: ChatStreamParams): Promise<ChatStreamResult> {
  const trimmedKey = apiKey.trim();

  const promptLanguage = detectPromptLanguage(prompt);
  const contents: GeminiContent[] = [];

  // Include recent chat context compactly so follow-up questions feel natural without slowing TTFT
  const recentChatHistory = history.filter((r) => r.kind === 'chat_reply').slice(-6);
  const compactHistoryText = (text: string, maxLen: number) =>
    text.length > maxLen ? `${text.slice(0, maxLen).trimEnd()}…` : text;
  recentChatHistory.forEach((rev, idx) => {
    const isOlderTurn = idx < recentChatHistory.length - 2;
    const pText = rev.prompt.trim();
    const eText = rev.explanation.trim();
    if (pText && eText) {
      contents.push({
        role: 'user',
        parts: [{ text: isOlderTurn ? compactHistoryText(pText, 600) : pText }],
      });
      contents.push({
        role: 'model',
        parts: [{ text: isOlderTurn ? compactHistoryText(eText, 900) : eText }],
      });
    }
  });

  const userParts: GeminiPart[] = [];
  if (attachedPhoto?.base64 && attachedPhoto?.mimeType) {
    userParts.push({
      inlineData: {
        mimeType: attachedPhoto.mimeType,
        data: attachedPhoto.base64,
      },
    });
  }
  const filesContextBlock = appendUploadedFilesToParts(userParts, attachedFiles);
  const userMessageText = filesContextBlock
    ? `Attached file details for our conversation:\n\n${filesContextBlock}\n\nUser message:\n${prompt}`
    : prompt;
  userParts.push({ text: userMessageText });
  contents.push({ role: 'user', parts: userParts });

  const enableSearch = strictSpreadsheetMode
    ? false
    : liveVoiceMode
      ? Boolean(websiteInspectTarget) || needsWebSearchGrounding(prompt)
      : needsWebSearchGrounding(prompt);

  let response: Response;
  try {
    response = await fetchWithNetworkRetry('/api/chat-stream', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        language: uiLang,
        promptLanguage,
        enableSearch,
        forceSinhalaReply,
        liveVoiceMode,
        strictSpreadsheetMode,
        ...(websiteInspectTarget ? { websiteInspectTarget } : {}),
        ...(deviceContext ? { deviceContext } : {}),
        ...(savedNotes.length > 0 ? { savedNotes } : {}),
        ...(focusedNote ? { focusedNote } : {}),
        contents,
        ...(trimmedKey ? { userApiKey: trimmedKey } : {}),
      }),
      signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw mapGeminiError(null, 'aborted', uiLang);
    }
    const msg = err instanceof Error ? err.message : 'Failed to fetch';
    throw mapGeminiError(null, msg, uiLang);
  }

  if (!response.ok) {
    const errData = await readJsonSafely<ServerStreamChunk>(response);
    const errMsg = errData?.error?.message || `HTTP ${response.status}`;
    throw mapGeminiError(errData?.error?.code ?? response.status, errMsg, uiLang);
  }

  let fullText = '';
  const allSources: GroundingSource[] = [];
  const seenUris = new Set<string>();
  let entityPhoto: EntityPhotoInfo | null = null;
  let entityPhotos: EntityPhotoInfo[] = [];

  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('text/event-stream') && response.body) {
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let sseRemainder = '';

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        sseRemainder += decoder.decode(value, { stream: true });
        const lines = sseRemainder.split('\n');
        sseRemainder = lines.pop() ?? '';

        for (const rawLine of lines) {
          const line = rawLine.trim();
          if (!line.startsWith('data:')) continue;
          const jsonStr = line.slice(5).trim();
          if (!jsonStr || jsonStr === '[DONE]') continue;

          try {
            const chunk = JSON.parse(jsonStr) as ServerStreamChunk;
            if (chunk.error) {
              throw mapGeminiError(chunk.error.code ?? 500, chunk.error.message || '', uiLang);
            }
            let updated = false;
            if (chunk.reset) {
              fullText = '';
              allSources.length = 0;
              seenUris.clear();
              updated = true;
            }
            if (chunk.text) {
              fullText += chunk.text;
              updated = true;
            }
            if (Array.isArray(chunk.sources)) {
              for (const src of chunk.sources) {
                if (src?.uri && !seenUris.has(src.uri)) {
                  seenUris.add(src.uri);
                  allSources.push(src);
                  updated = true;
                }
              }
            }
            if (Array.isArray(chunk.entityPhotos) && chunk.entityPhotos.length > 0) {
              const validPhotos = chunk.entityPhotos.filter((p) => p?.url);
              if (validPhotos.length > 0) {
                entityPhotos = validPhotos;
                entityPhoto = validPhotos[0];
                updated = true;
              }
            } else if (chunk.entityPhoto?.url) {
              entityPhoto = chunk.entityPhoto;
              if (entityPhotos.length === 0) {
                entityPhotos = [chunk.entityPhoto];
              }
              updated = true;
            }
            if (updated) {
              onChunk?.(fullText, [...allSources], entityPhoto, entityPhotos);
            }
          } catch (parseErr) {
            if (parseErr && typeof parseErr === 'object' && 'code' in parseErr) {
              throw parseErr;
            }
          }
        }
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        throw mapGeminiError(null, 'aborted', uiLang);
      }
      if (err && typeof err === 'object' && 'code' in err) {
        throw err;
      }
      const msg = err instanceof Error ? err.message : 'Stream interrupted';
      throw mapGeminiError(null, msg, uiLang);
    }
  } else {
    const data = await readJsonSafely<ServerStreamChunk>(response);
    if (data?.error) {
      throw mapGeminiError(data.error.code ?? response.status, data.error.message || '', uiLang);
    }
    fullText = (data?.text ?? '').trim();
    if (Array.isArray(data?.sources)) {
      for (const src of data.sources) {
        if (src?.uri && !seenUris.has(src.uri)) {
          seenUris.add(src.uri);
          allSources.push(src);
        }
      }
    }
    if (Array.isArray(data?.entityPhotos) && data.entityPhotos.length > 0) {
      const validPhotos = data.entityPhotos.filter((p) => p?.url);
      if (validPhotos.length > 0) {
        entityPhotos = validPhotos;
        entityPhoto = validPhotos[0];
      }
    } else if (data?.entityPhoto?.url) {
      entityPhoto = data.entityPhoto;
      entityPhotos = [data.entityPhoto];
    }
    onChunk?.(fullText, [...allSources], entityPhoto, entityPhotos);
  }

  return {
    text: fullText.trim(),
    sources: allSources,
    ...(entityPhoto ? { entityPhoto } : {}),
    ...(entityPhotos.length > 0 ? { entityPhotos } : {}),
    promptLanguage,
  };
}

/**
 * Tests the Gemini API connection through the server endpoint.
 */
export async function testGeminiConnection(
  apiKey: string,
  model: string,
  uiLang: Language,
  hasServerKey: boolean
): Promise<{ ok: boolean; viaServer: boolean; message: string }> {
  const trimmedKey = apiKey.trim();
  if (!trimmedKey && !hasServerKey) {
    return {
      ok: false,
      viaServer: false,
      message:
        uiLang === 'si'
          ? 'පරීක්ෂා කිරීමට පෙර API යතුරක් ඇතුළත් කරන්න.'
          : 'Enter an API key before testing the connection.',
    };
  }

  try {
    const res = await fetchWithNetworkRetry('/api/test-key', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        ...(trimmedKey ? { userApiKey: trimmedKey } : {}),
      }),
    });

    const data = await readJsonSafely<ServerStreamChunk & { ok?: boolean }>(res);
    if (!res.ok || !data || data.error) {
      const mapped = mapGeminiError(
        data?.error?.code ?? res.status,
        data?.error?.message || `HTTP ${res.status}`,
        uiLang
      );
      return { ok: false, viaServer: !trimmedKey, message: mapped.message };
    }

    return {
      ok: true,
      viaServer: !trimmedKey,
      message: !trimmedKey
        ? uiLang === 'si'
          ? 'සේවාදායකයේ Gemini යතුර සාර්ථකව පරීක්ෂා කරන ලදී.'
          : 'Server runtime Gemini key verified successfully.'
        : uiLang === 'si'
          ? 'සම්බන්ධතාවය සාර්ථකයි. Gemini API ප්‍රතිචාර දැක්වීය.'
          : 'Connection verified. Gemini API responded successfully.',
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Failed to fetch';
    return {
      ok: false,
      viaServer: !trimmedKey,
      message: mapGeminiError(null, msg, uiLang).message,
    };
  }
}

/**
 * Transcribes a recorded voice clip through the server's Gemini transcription endpoint.
 */
export async function transcribeAudio({
  audioBase64,
  mimeType,
  uiLang,
  apiKey = '',
  signal,
}: {
  audioBase64: string;
  mimeType: string;
  uiLang: Language;
  apiKey?: string;
  signal?: AbortSignal;
}): Promise<string> {
  const trimmedKey = apiKey.trim();
  const res = await fetchWithNetworkRetry('/api/transcribe', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      audioBase64,
      mimeType,
      language: uiLang,
      ...(trimmedKey ? { userApiKey: trimmedKey } : {}),
    }),
    signal,
  });

  const data = await readJsonSafely<ServerStreamChunk & { text?: string }>(res);
  if (!res.ok || !data || data.error) {
    throw mapGeminiError(
      data?.error?.code ?? res.status,
      data?.error?.message || `HTTP ${res.status}`,
      uiLang
    );
  }
  return cleanTranscribedSpeech(data.text ?? '');
}

/**
 * Uses Gemini on the server to suggest a creative website prompt or enhance an existing draft.
 */
export async function suggestPrompt({
  mode,
  draftPrompt,
  hasExistingApp,
  uiLang,
  apiKey = '',
}: {
  mode: 'inspire' | 'enhance' | 'refine';
  draftPrompt?: string;
  hasExistingApp: boolean;
  uiLang: Language;
  apiKey?: string;
}): Promise<string> {
  const trimmedKey = apiKey.trim();
  const res = await fetchWithNetworkRetry('/api/suggest-prompt', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      mode,
      draftPrompt,
      hasExistingApp,
      language: uiLang,
      ...(trimmedKey ? { userApiKey: trimmedKey } : {}),
    }),
  });

  const data = await readJsonSafely<ServerStreamChunk & { prompt?: string }>(res);
  if (!res.ok || !data || data.error) {
    throw mapGeminiError(
      data?.error?.code ?? res.status,
      data?.error?.message || `HTTP ${res.status}`,
      uiLang
    );
  }
  return (data.prompt ?? '').trim();
}

/**
 * Sends an uploaded photo and edit instruction to the server's Gemini multimodal endpoint,
 * returning calibrated Canvas photo editing settings, AI object layers, and an explanation.
 */
export async function editPhotoWithAi({
  photo,
  prompt,
  currentSettings,
  model,
  uiLang,
  apiKey = '',
}: {
  photo: PhotoAttachment;
  prompt: string;
  currentSettings: PhotoEditSettings;
  model?: string;
  uiLang: Language;
  apiKey?: string;
}): Promise<{ explanation: string; settings: PhotoEditSettings }> {
  const trimmedKey = apiKey.trim();
  const res = await fetchWithNetworkRetry('/api/edit-photo', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      imageBase64: photo.base64,
      mimeType: photo.mimeType,
      prompt,
      language: uiLang,
      currentSettings,
      ...(model ? { model } : {}),
      ...(trimmedKey ? { userApiKey: trimmedKey } : {}),
    }),
  });

  const data = await readJsonSafely<
    ServerStreamChunk & { explanation?: string; settings?: Partial<PhotoEditSettings> }
  >(res);
  if (!res.ok || !data || data.error) {
    throw mapGeminiError(
      data?.error?.code ?? res.status,
      data?.error?.message || `HTTP ${res.status}`,
      uiLang
    );
  }

  return {
    explanation: data.explanation || '',
    settings: clampPhotoSettings(data.settings ?? {}, currentSettings),
  };
}

/**
 * Generates a brand-new custom photo/artwork via /api/create-photo and rasterizes it
 * into a crisp PNG PhotoAttachment ready for Full-Screen View and Photo Studio editing.
 */
export async function createPhotoWithAi({
  prompt,
  model,
  uiLang,
  apiKey = '',
}: {
  prompt: string;
  model?: string;
  uiLang: Language;
  apiKey?: string;
}): Promise<{ title: string; explanation: string; photo: PhotoAttachment }> {
  const trimmedKey = apiKey.trim();
  const res = await fetchWithNetworkRetry('/api/create-photo', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      prompt,
      language: uiLang,
      ...(model ? { model } : {}),
      ...(trimmedKey ? { userApiKey: trimmedKey } : {}),
    }),
  });

  const data = await readJsonSafely<
    ServerStreamChunk & {
      title?: string;
      explanation?: string;
      width?: number;
      height?: number;
      svgArtwork?: string;
    }
  >(res);
  if (!res.ok || !data || data.error) {
    throw mapGeminiError(
      data?.error?.code ?? res.status,
      data?.error?.message || `HTTP ${res.status}`,
      uiLang
    );
  }

  const { rasterizeSvgArtworkToAttachment } = await import('../utils/photoEditor');
  const photo = await rasterizeSvgArtworkToAttachment(
    data.svgArtwork || '',
    data.width || 1200,
    data.height || 800,
    data.title || 'ai-photo'
  );

  return {
    title: data.title || 'AI Photo',
    explanation: data.explanation || '',
    photo,
  };
}

/**
 * Resolves a YouTube, Facebook, or TikTok video URL into a playable stream and 320p MP4 download handle.
 */
export async function resolveSocialVideoLink({
  url,
  uiLang,
}: {
  url: string;
  uiLang: Language;
}): Promise<VideoMediaItem> {
  const res = await fetchWithNetworkRetry('/api/video/resolve', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url, language: uiLang }),
  });

  const data = await readJsonSafely<
    ServerStreamChunk & Partial<VideoMediaItem>
  >(res);

  if (!res.ok || !data || data.error || !data.token) {
    throw {
      code: 'UNAVAILABLE',
      status: res.status,
      message:
        data?.error?.message ||
        (uiLang === 'si'
          ? 'මෙම වීඩියෝ සබැඳිය පූරණය කිරීමට නොහැකි විය.'
          : 'Could not load video from that link.'),
    };
  }

  return {
    token: data.token,
    platform: data.platform ?? 'youtube',
    originalUrl: data.originalUrl ?? url,
    title: data.title || 'Video',
    author: data.author,
    thumbnail: data.thumbnail,
    durationSec: data.durationSec,
    qualityLabel: data.qualityLabel || '320p MP4',
    downloadable: Boolean(data.downloadable),
    downloadUnavailableReason: data.downloadUnavailableReason,
    playUrl: data.playUrl,
    downloadUrl: data.downloadUrl,
    embedUrl: data.embedUrl,
  };
}

/**
 * Understands and edits one or multiple uploaded website/web-app source files via /api/edit-files.
 */
export async function editProjectFilesWithAi({
  files,
  prompt,
  model,
  uiLang,
  forceSinhalaReply = false,
  apiKey = '',
}: {
  files: UploadedProjectFile[];
  prompt: string;
  model: string;
  uiLang: Language;
  forceSinhalaReply?: boolean;
  apiKey?: string;
}): Promise<ProjectFilesEditBundle> {
  const trimmedKey = apiKey.trim();
  const res = await fetchWithNetworkRetry('/api/edit-files', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      files: files.map((f) => ({ path: f.path, content: f.content })),
      prompt,
      model,
      language: uiLang,
      forceSinhalaReply,
      ...(trimmedKey ? { userApiKey: trimmedKey } : {}),
    }),
  });

  const data = await readJsonSafely<
    ServerStreamChunk & Partial<ProjectFilesEditBundle>
  >(res);

  if (!res.ok || !data || data.error || !Array.isArray(data.files)) {
    throw mapGeminiError(
      data?.error?.code ?? res.status,
      data?.error?.message || `HTTP ${res.status}`,
      uiLang
    );
  }

  return {
    explanation: data.explanation || '',
    files: data.files,
    previewHtml: data.previewHtml,
    ...(Array.isArray(data.repairSuggestions) && data.repairSuggestions.length > 0
      ? { repairSuggestions: data.repairSuggestions }
      : {}),
  };
}

export interface SpreadsheetEditResponse {
  reply: string;
  modified: boolean;
  changesSummary: string[];
  updatedSheets: Array<{
    name: string;
    rows: Array<Array<string | number | boolean | null>>;
  }>;
}

/**
 * Edits actual cells/rows/columns/sheets inside a saved .xlsx workbook via POST /api/xlsx/edit.
 */
export async function editSpreadsheetWithAi({
  fileName,
  sheets,
  prompt,
  model,
  uiLang,
  forceSinhalaReply = false,
  apiKey = '',
}: {
  fileName: string;
  sheets: Array<{
    name: string;
    rows: Array<Array<string | number | boolean | null>>;
  }>;
  prompt: string;
  model: string;
  uiLang: Language;
  forceSinhalaReply?: boolean;
  apiKey?: string;
}): Promise<SpreadsheetEditResponse> {
  const trimmedKey = apiKey.trim();
  const res = await fetchWithNetworkRetry('/api/xlsx/edit', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fileName,
      sheets,
      prompt,
      model,
      language: uiLang,
      forceSinhalaReply,
      ...(trimmedKey ? { userApiKey: trimmedKey } : {}),
    }),
  });

  const data = await readJsonSafely<
    ServerStreamChunk & Partial<SpreadsheetEditResponse>
  >(res);

  if (!res.ok || !data || data.error) {
    throw mapGeminiError(
      data?.error?.code ?? res.status,
      data?.error?.message || `HTTP ${res.status}`,
      uiLang
    );
  }

  return {
    reply: typeof data.reply === 'string' ? data.reply : '',
    modified: Boolean(data.modified),
    changesSummary: Array.isArray(data.changesSummary) ? data.changesSummary : [],
    updatedSheets: Array.isArray(data.updatedSheets) ? data.updatedSheets : [],
  };
}

/**
 * Synthesizes natural friendly spoken WAV audio via POST /api/tts.
 */
export async function synthesizeSpeech({
  text,
  uiLang,
  voice = 'Zephyr',
  stylePreset = 'default',
  apiKey = '',
  signal,
}: {
  text: string;
  uiLang: Language;
  voice?: 'Zephyr' | 'Kore' | 'Puck';
  stylePreset?: 'default' | 'live_cute';
  apiKey?: string;
  signal?: AbortSignal;
}): Promise<{ audioBase64: string; mimeType: string }> {
  const trimmedKey = apiKey.trim();
  const res = await fetchWithNetworkRetry('/api/tts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      text,
      language: uiLang,
      voice,
      stylePreset,
      ...(trimmedKey ? { userApiKey: trimmedKey } : {}),
    }),
    signal,
  });

  const data = await readJsonSafely<
    ServerStreamChunk & { audioBase64?: string; mimeType?: string }
  >(res);
  if (!res.ok || !data || data.error || !data.audioBase64) {
    throw mapGeminiError(
      data?.error?.code ?? res.status,
      data?.error?.message || `HTTP ${res.status}`,
      uiLang
    );
  }

  return {
    audioBase64: data.audioBase64,
    mimeType: data.mimeType || 'audio/wav',
  };
}

/**
 * Selectively distills ONLY essential new facts/plans/decisions from a focused-note conversation
 * back into the user's saved note via POST /api/notes/distill.
 */
export async function distillFocusedNote({
  currentTitle,
  currentContent,
  userMessage,
  assistantReply,
  uiLang,
  apiKey = '',
}: {
  currentTitle: string;
  currentContent: string;
  userMessage: string;
  assistantReply: string;
  uiLang: Language;
  apiKey?: string;
}): Promise<{
  shouldUpdate: boolean;
  updatedTitle: string;
  updatedContent: string;
  addedSummary?: string;
}> {
  const trimmedKey = apiKey.trim();
  try {
    const res = await fetchWithNetworkRetry('/api/notes/distill', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        currentTitle,
        currentContent,
        userMessage,
        assistantReply,
        language: uiLang,
        ...(trimmedKey ? { userApiKey: trimmedKey } : {}),
      }),
    });
    if (!res.ok) {
      return {
        shouldUpdate: false,
        updatedTitle: currentTitle,
        updatedContent: currentContent,
      };
    }
    const data = await readJsonSafely<{
      shouldUpdate?: boolean;
      updatedTitle?: string;
      updatedContent?: string;
      addedSummary?: string;
    }>(res);
    if (!data || !data.shouldUpdate || !data.updatedContent?.trim()) {
      return {
        shouldUpdate: false,
        updatedTitle: currentTitle,
        updatedContent: currentContent,
      };
    }
    return {
      shouldUpdate: true,
      updatedTitle: data.updatedTitle?.trim() || currentTitle,
      updatedContent: data.updatedContent.trim(),
      addedSummary: data.addedSummary?.trim() || undefined,
    };
  } catch {
    return {
      shouldUpdate: false,
      updatedTitle: currentTitle,
      updatedContent: currentContent,
    };
  }
}

/**
 * Generates a structured multi-character story or short story script with distinct voices.
 */
export async function createStoryDramaWithAi({
  prompt,
  model,
  uiLang,
  forceSinhalaReply = false,
  targetDurationMinutes,
  soundEffectsEnabled,
  apiKey = '',
  signal,
}: {
  prompt: string;
  model?: string;
  uiLang: Language;
  forceSinhalaReply?: boolean;
  targetDurationMinutes?: number;
  soundEffectsEnabled?: boolean;
  apiKey?: string;
  signal?: AbortSignal;
}): Promise<StoryDramaData> {
  const trimmedKey = apiKey.trim();
  const res = await fetchWithNetworkRetry('/api/story', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      prompt,
      ...(model ? { model } : {}),
      language: uiLang,
      forceSinhalaReply,
      ...(typeof targetDurationMinutes === 'number' ? { targetDurationMinutes } : {}),
      ...(typeof soundEffectsEnabled === 'boolean' ? { soundEffectsEnabled } : {}),
      ...(trimmedKey ? { userApiKey: trimmedKey } : {}),
    }),
    signal,
  });

  const data = await readJsonSafely<ServerStreamChunk & Partial<StoryDramaData>>(res);
  if (!res.ok || !data || data.error || !Array.isArray(data.lines)) {
    throw mapGeminiError(
      data?.error?.code ?? res.status,
      data?.error?.message || `HTTP ${res.status}`,
      uiLang
    );
  }

  return {
    title: data.title || (uiLang === 'si' ? 'අපූරු කෙටි කතාව' : 'Short Story'),
    genre: data.genre || (uiLang === 'si' ? 'කෙටි කතාව' : 'Short Story'),
    synopsis: data.synopsis || '',
    ...(data.moral ? { moral: data.moral } : {}),
    language: data.language === 'en' ? 'en' : 'si',
    targetDurationMinutes:
      typeof data.targetDurationMinutes === 'number'
        ? data.targetDurationMinutes
        : targetDurationMinutes,
    soundEffectsEnabled:
      typeof data.soundEffectsEnabled === 'boolean'
        ? data.soundEffectsEnabled
        : soundEffectsEnabled ?? true,
    narratorVoice: 'Zephyr',
    characters: Array.isArray(data.characters) ? data.characters : [],
    lines: data.lines,
  };
}

/**
 * Synthesizes sweet female narrator voice audio across all story paragraphs into a single MP3
 * along with per-paragraph timings for live voice-synced typing.
 */
export async function synthesizeStoryAudioWithAi({
  characters,
  lines,
  language,
  soundEffectsEnabled = true,
  apiKey = '',
  signal,
}: {
  characters: StoryCharacter[];
  lines: StoryDialogueLine[];
  language: Language;
  soundEffectsEnabled?: boolean;
  apiKey?: string;
  signal?: AbortSignal;
}): Promise<{
  audioBase64: string;
  mimeType: string;
  durationSec: number;
  lineTimings: StoryLineTiming[];
}> {
  const trimmedKey = apiKey.trim();
  const res = await fetchWithNetworkRetry('/api/story/audio', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      characters,
      lines,
      language,
      soundEffectsEnabled,
      ...(trimmedKey ? { userApiKey: trimmedKey } : {}),
    }),
    signal,
  });

  const data = await readJsonSafely<
    ServerStreamChunk & {
      audioBase64?: string;
      mimeType?: string;
      durationSec?: number;
      lineTimings?: StoryLineTiming[];
    }
  >(res);
  if (!res.ok || !data || data.error || !data.audioBase64) {
    throw mapGeminiError(
      data?.error?.code ?? res.status,
      data?.error?.message || `HTTP ${res.status}`,
      language
    );
  }

  return {
    audioBase64: data.audioBase64,
    mimeType: data.mimeType || 'audio/mpeg',
    durationSec: typeof data.durationSec === 'number' ? data.durationSec : 0,
    lineTimings: Array.isArray(data.lineTimings) ? data.lineTimings : [],
  };
}

/**
 * Resolves a requested song name into a playable & downloadable MP3 session via POST /api/song/resolve.
 */
export async function resolveSongMp3({
  query,
  uiLang,
  signal,
}: {
  query: string;
  uiLang: Language;
  signal?: AbortSignal;
}): Promise<import('../types/builder').SongMediaItem> {
  const res = await fetchWithNetworkRetry('/api/song/resolve', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      query,
      language: uiLang,
    }),
    signal,
  });

  const data = await readJsonSafely<
    ServerStreamChunk & Partial<import('../types/builder').SongMediaItem>
  >(res);

  if (!res.ok || !data || data.error || !data.token) {
    throw mapGeminiError(
      data?.error?.code ?? res.status,
      data?.error?.message || `HTTP ${res.status}`,
      uiLang
    );
  }

  return {
    token: data.token,
    query: data.query || query,
    title: data.title || query,
    artist: data.artist,
    thumbnail: data.thumbnail,
    durationSec: data.durationSec,
    sourceUrl: data.sourceUrl,
    playUrl: data.playUrl,
    downloadUrl: data.downloadUrl,
  };
}

/**
 * Searches YouTube for a video query via POST /api/video/search and returns a playable embed card.
 */
export async function searchPlayableVideo({
  query,
  uiLang,
  signal,
}: {
  query: string;
  uiLang: Language;
  signal?: AbortSignal;
}): Promise<VideoMediaItem> {
  const res = await fetchWithNetworkRetry('/api/video/search', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, language: uiLang }),
    signal,
  });

  const data = await readJsonSafely<ServerStreamChunk & Partial<VideoMediaItem>>(res);
  if (!res.ok || !data || data.error || !data.token) {
    throw {
      code: 'UNAVAILABLE',
      status: res.status,
      message:
        data?.error?.message ||
        (uiLang === 'si'
          ? `"${query}" සඳහා YouTube එකේ වීඩියෝවක් සොයාගත නොහැකි විය.`
          : `Could not find a YouTube video for "${query}".`),
    };
  }

  return {
    token: data.token,
    platform: data.platform ?? 'youtube',
    mediaKind: data.mediaKind ?? 'video',
    originalUrl: data.originalUrl ?? '',
    title: data.title || query,
    author: data.author,
    thumbnail: data.thumbnail,
    durationSec: data.durationSec,
    durationText: data.durationText,
    qualityLabel: data.qualityLabel || 'YouTube Player',
    downloadable: false,
    downloadUnavailableReason: data.downloadUnavailableReason,
    embedUrl: data.embedUrl,
    alternatives: Array.isArray(data.alternatives) ? data.alternatives : undefined,
  };
}

/**
 * Searches YouTube and Internet Archive for an online movie/film via POST /api/film/search.
 */
export async function searchOnlineFilm({
  query,
  uiLang,
  signal,
}: {
  query: string;
  uiLang: Language;
  signal?: AbortSignal;
}): Promise<VideoMediaItem> {
  const res = await fetchWithNetworkRetry('/api/film/search', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, language: uiLang }),
    signal,
  });

  const data = await readJsonSafely<ServerStreamChunk & Partial<VideoMediaItem>>(res);
  if (!res.ok || !data || data.error || !data.token) {
    throw {
      code: 'UNAVAILABLE',
      status: res.status,
      message:
        data?.error?.message ||
        (uiLang === 'si'
          ? `"${query}" චිත්‍රපටය අන්තර්ජාලයේ සොයාගත නොහැකි විය.`
          : `Could not find the film "${query}" online.`),
    };
  }

  return {
    token: data.token,
    platform: data.platform ?? 'youtube',
    mediaKind: data.mediaKind ?? 'film',
    originalUrl: data.originalUrl ?? '',
    title: data.title || query,
    author: data.author,
    thumbnail: data.thumbnail,
    durationSec: data.durationSec,
    durationText: data.durationText,
    qualityLabel: data.qualityLabel || 'Film Player',
    downloadable: false,
    downloadUnavailableReason: data.downloadUnavailableReason,
    embedUrl: data.embedUrl,
    alternatives: Array.isArray(data.alternatives) ? data.alternatives : undefined,
  };
}

export interface AdminNewIdeaSuggestion {
  titleSi: string;
  explanationSi: string;
  aiStudioPromptSi: string;
}

/**
 * Fetches 3 fresh, non-duplicate Sinhala improvement ideas for Admin Help -> Fix -> New
 * with automatic 2x network/fetch timeout retry.
 */
export async function fetchAdminNewIdeas(
  existingTitles: string[],
  uiLang: Language = 'si',
  apiKey = '',
  signal?: AbortSignal
): Promise<AdminNewIdeaSuggestion[]> {
  const trimmedKey = apiKey.trim();
  let res: Response;
  try {
    res = await fetchWithNetworkRetry(
      '/api/admin-help/new-ideas',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          existingTitles: existingTitles.slice(0, 40),
          ...(trimmedKey ? { userApiKey: trimmedKey } : {}),
        }),
        signal,
      },
      { maxRetries: 2, timeoutMs: 25_000 }
    );
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError' && signal?.aborted) {
      throw mapGeminiError(null, 'aborted', uiLang);
    }
    const msg = err instanceof Error ? err.message : 'Failed to fetch';
    throw mapGeminiError(null, msg, uiLang);
  }

  const data = await readJsonSafely<{
    ideas?: AdminNewIdeaSuggestion[];
    error?: { code?: number; message?: string };
  }>(res);

  if (!res.ok || data?.error) {
    throw mapGeminiError(
      data?.error?.code ?? res.status,
      data?.error?.message || `HTTP ${res.status}`,
      uiLang
    );
  }

  return Array.isArray(data?.ideas) ? data.ideas : [];
}

export interface LotteryTicketScanResponse {
  ticket: {
    readable: boolean;
    lotteryName: string;
    board?: 'NLB' | 'DLB' | '';
    drawNumber?: string;
    drawDate?: string;
    letter?: string;
    zodiac?: string;
    numbers: string[];
    notesSi?: string;
  };
  comparison: import('../utils/lotteryHelpers').TicketMatchResult;
  latestDrawDateSi?: string;
  fetchedAtLabelSi?: string;
}

/**
 * Scans a Sri Lanka lottery ticket photo through the server's Gemini vision endpoint
 * and compares it against the live NLB/DLB lottery results database.
 */
export async function scanLotteryTicketPhoto({
  imageBase64,
  mimeType,
  uiLang = 'si',
  apiKey = '',
  signal,
}: {
  imageBase64: string;
  mimeType: string;
  uiLang?: Language;
  apiKey?: string;
  signal?: AbortSignal;
}): Promise<LotteryTicketScanResponse> {
  const trimmedKey = apiKey.trim();
  let res: Response;
  try {
    res = await fetchWithNetworkRetry(
      '/api/lottery/scan-ticket',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64,
          mimeType,
          ...(trimmedKey ? { userApiKey: trimmedKey } : {}),
        }),
        signal,
      },
      { maxRetries: 2, timeoutMs: 30_000 }
    );
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError' && signal?.aborted) {
      throw mapGeminiError(null, 'aborted', uiLang);
    }
    const msg = err instanceof Error ? err.message : 'Failed to fetch';
    throw mapGeminiError(null, msg, uiLang);
  }

  const data = await readJsonSafely<
    LotteryTicketScanResponse & { error?: { code?: number; message?: string } }
  >(res);

  if (!res.ok || !data || data.error) {
    throw mapGeminiError(
      data?.error?.code ?? res.status,
      data?.error?.message || `HTTP ${res.status}`,
      uiLang
    );
  }

  return data;
}

/**
 * Summarizes the latest Sri Lanka news headlines into natural spoken Sinhala
 * ready to be read aloud by the app's Live Voice / TTS engine.
 */
export async function fetchNewsSpeechSummary({
  items,
  uiLang = 'si',
  apiKey = '',
  signal,
}: {
  items: Array<{ title: string; snippet?: string; sourceName?: string }>;
  uiLang?: Language;
  apiKey?: string;
  signal?: AbortSignal;
}): Promise<string> {
  const trimmedKey = apiKey.trim();
  const res = await fetchWithNetworkRetry(
    '/api/news/summary-speech',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        items: items.slice(0, 6),
        ...(trimmedKey ? { userApiKey: trimmedKey } : {}),
      }),
      signal,
    },
    { maxRetries: 2, timeoutMs: 14_000 }
  );

  const data = await readJsonSafely<{
    summary?: string;
    error?: { code?: number; message?: string };
  }>(res);

  if (!res.ok || data?.error || !data?.summary) {
    throw mapGeminiError(
      data?.error?.code ?? res.status,
      data?.error?.message || `HTTP ${res.status}`,
      uiLang
    );
  }

  return data.summary.trim();
}

export interface ProductStorePriceInfo {
  storeName: string;
  priceRangeLkr: string;
  availabilitySi: string;
  url?: string;
}

export interface ProductPriceCheckResponse {
  identified: boolean;
  productNameSi: string;
  productNameEn: string;
  brand: string;
  categorySi: string;
  averagePriceLkr: string;
  summarySi: string;
  buyingTipsSi: string;
  stores: ProductStorePriceInfo[];
  sources: GroundingSource[];
}

export async function analyzeProductPriceSriLanka({
  imageBase64,
  mimeType,
  extraNote = '',
  uiLang = 'si',
  apiKey = '',
  signal,
}: {
  imageBase64: string;
  mimeType: string;
  extraNote?: string;
  uiLang?: Language;
  apiKey?: string;
  signal?: AbortSignal;
}): Promise<ProductPriceCheckResponse> {
  const trimmedKey = apiKey.trim();
  const res = await fetchWithNetworkRetry(
    '/api/product/price-check',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        imageBase64,
        mimeType,
        extraNote,
        ...(trimmedKey ? { userApiKey: trimmedKey } : {}),
      }),
      signal,
    },
    { maxRetries: 2, timeoutMs: 35_000 }
  );

  const data = await readJsonSafely<
    ProductPriceCheckResponse & { error?: { code?: number; message?: string } }
  >(res);

  if (!res.ok || !data || data.error) {
    throw mapGeminiError(
      data?.error?.code ?? res.status,
      data?.error?.message || `HTTP ${res.status}`,
      uiLang
    );
  }
  return data;
}

export interface ParsedVoiceReminderResponse {
  understood: boolean;
  replySi: string;
  replyEn: string;
  reminders: Array<{
    title: string;
    notes: string;
    dueAtIso: string;
    repeat: 'none' | 'daily' | 'weekly';
    priority: 'low' | 'normal' | 'high';
  }>;
}

export async function parseVoiceReminders({
  text,
  uiLang = 'si',
  apiKey = '',
  signal,
}: {
  text: string;
  uiLang?: Language;
  apiKey?: string;
  signal?: AbortSignal;
}): Promise<ParsedVoiceReminderResponse> {
  const trimmedKey = apiKey.trim();
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Colombo';
  const res = await fetchWithNetworkRetry(
    '/api/reminders/parse-voice',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text,
        nowIso: new Date().toISOString(),
        timeZone,
        ...(trimmedKey ? { userApiKey: trimmedKey } : {}),
      }),
      signal,
    },
    { maxRetries: 2, timeoutMs: 22_000 }
  );

  const data = await readJsonSafely<
    ParsedVoiceReminderResponse & { error?: { code?: number; message?: string } }
  >(res);

  if (!res.ok || !data || data.error) {
    throw mapGeminiError(
      data?.error?.code ?? res.status,
      data?.error?.message || `HTTP ${res.status}`,
      uiLang
    );
  }
  return data;
}

export interface VoiceNoteCommandResponse {
  action: 'create' | 'append' | 'replace' | 'rename' | 'search' | 'delete' | 'unknown';
  targetNoteId: string;
  newTitle: string;
  content: string;
  searchQuery: string;
  replySi: string;
  replyEn: string;
}

export async function interpretVoiceNoteCommand({
  transcript,
  notes,
  activeNoteId = '',
  uiLang = 'si',
  apiKey = '',
  signal,
}: {
  transcript: string;
  notes: SavedNote[];
  activeNoteId?: string;
  uiLang?: Language;
  apiKey?: string;
  signal?: AbortSignal;
}): Promise<VoiceNoteCommandResponse> {
  const trimmedKey = apiKey.trim();
  const res = await fetchWithNetworkRetry(
    '/api/voice-notes/command',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        transcript,
        notes: notes.slice(0, 30).map((n) => ({
          id: n.id,
          title: n.title,
          content: n.content.slice(0, 400),
        })),
        activeNoteId,
        ...(trimmedKey ? { userApiKey: trimmedKey } : {}),
      }),
      signal,
    },
    { maxRetries: 2, timeoutMs: 22_000 }
  );

  const data = await readJsonSafely<
    VoiceNoteCommandResponse & { error?: { code?: number; message?: string } }
  >(res);

  if (!res.ok || !data || data.error) {
    throw mapGeminiError(
      data?.error?.code ?? res.status,
      data?.error?.message || `HTTP ${res.status}`,
      uiLang
    );
  }
  return data;
}

export interface CodeAwareAdminPromptResponse {
  aiStudioPromptSi: string;
  matchedFiles: string[];
}

/**
 * Generates a live codebase-grounded Sinhala AI Studio prompt for an Admin Help entry.
 */
export async function generateCodeAwareAdminPrompt({
  folder,
  titleSi,
  explanationSi,
  rawError,
  userPrompt,
  uiLang = 'si',
  apiKey = '',
  signal,
}: {
  folder: 'error' | 'bugs' | 'issue' | 'new' | 'fix';
  titleSi: string;
  explanationSi?: string;
  rawError?: string;
  userPrompt?: string;
  uiLang?: Language;
  apiKey?: string;
  signal?: AbortSignal;
}): Promise<CodeAwareAdminPromptResponse> {
  const trimmedKey = apiKey.trim();
  const res = await fetchWithNetworkRetry(
    '/api/admin-help/generate-prompt',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        folder,
        titleSi,
        explanationSi,
        rawError,
        userPrompt,
        ...(trimmedKey ? { userApiKey: trimmedKey } : {}),
      }),
      signal,
    },
    { maxRetries: 2, timeoutMs: 30_000 }
  );

  const data = await readJsonSafely<
    CodeAwareAdminPromptResponse & { error?: { code?: number; message?: string } }
  >(res);

  if (!res.ok || !data || data.error || !data.aiStudioPromptSi) {
    throw mapGeminiError(
      data?.error?.code ?? res.status,
      data?.error?.message || `HTTP ${res.status}`,
      uiLang
    );
  }
  return data;
}






