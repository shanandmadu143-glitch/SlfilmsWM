import { GoogleGenAI } from '@google/genai';

export interface ProductStorePrice {
  storeName: string;
  priceRangeLkr: string;
  availabilitySi: string;
  url?: string;
}

export interface ProductPriceCheckResult {
  identified: boolean;
  productNameSi: string;
  productNameEn: string;
  brand: string;
  categorySi: string;
  averagePriceLkr: string;
  summarySi: string;
  buyingTipsSi: string;
  stores: ProductStorePrice[];
  sources: Array<{ title: string; uri: string }>;
}

export interface ParsedVoiceReminderItem {
  title: string;
  notes: string;
  dueAtIso: string; // empty string if unscheduled
  repeat: 'none' | 'daily' | 'weekly';
  priority: 'low' | 'normal' | 'high';
}

export interface ParsedVoiceReminderResult {
  understood: boolean;
  replySi: string;
  replyEn: string;
  reminders: ParsedVoiceReminderItem[];
}

export type VoiceNoteActionType =
  | 'create'
  | 'append'
  | 'replace'
  | 'rename'
  | 'search'
  | 'delete'
  | 'unknown';

export interface VoiceNoteCommandResult {
  action: VoiceNoteActionType;
  targetNoteId: string;
  newTitle: string;
  content: string;
  searchQuery: string;
  replySi: string;
  replyEn: string;
}

function createToolsClient(overrideApiKey?: string): GoogleGenAI {
  const apiKey = (overrideApiKey || process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    throw { status: 400, message: 'Server GEMINI_API_KEY is not configured.' };
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function extractUrlCitations(interaction: {
  steps?: Array<{
    type?: string;
    content?: Array<{
      type?: string;
      annotations?: Array<{ type?: string; url?: string; title?: string }>;
    }>;
  }>;
}): Array<{ title: string; uri: string }> {
  const byUri = new Map<string, { title: string; uri: string }>();
  for (const step of interaction.steps ?? []) {
    if (step.type !== 'model_output') continue;
    for (const block of step.content ?? []) {
      if (block.type !== 'text') continue;
      for (const ann of block.annotations ?? []) {
        if (ann.type === 'url_citation' && ann.url && /^https?:\/\//i.test(ann.url)) {
          if (!byUri.has(ann.url)) {
            byUri.set(ann.url, {
              title: (ann.title || new URL(ann.url).hostname).slice(0, 140),
              uri: ann.url,
            });
          }
        }
      }
    }
  }
  return Array.from(byUri.values()).slice(0, 12);
}

function extractJsonObject(raw: string): Record<string, unknown> | null {
  const trimmed = (raw || '').trim();
  if (!trimmed) return null;
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  try {
    const parsed = JSON.parse(candidate);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
  } catch {
    const start = candidate.indexOf('{');
    const end = candidate.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try {
        const parsed = JSON.parse(candidate.slice(start, end + 1));
        return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
      } catch {
        return null;
      }
    }
    return null;
  }
}

function sanitizeSafeHttpsUrl(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  try {
    const u = new URL(trimmed);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Analyzes a product photo with Gemini Vision + Google Search grounding to find
 * major Sri Lankan stores and approximate LKR prices in clear Sinhala.
 */
export async function analyzeProductPriceSriLankaServer({
  imageBase64,
  mimeType,
  extraNote = '',
  overrideApiKey,
}: {
  imageBase64: string;
  mimeType: string;
  extraNote?: string;
  overrideApiKey?: string;
}): Promise<ProductPriceCheckResult> {
  const ai = createToolsClient(overrideApiKey);

  const prompt = [
    'You are a Sri Lankan shopping & market price expert.',
    'Analyze the attached product photo carefully, identify the exact product (brand, model, type, size if visible), and use Google Search to find major stores in Sri Lanka where this product (or closest equivalent) can be purchased along with realistic approximate prices in Sri Lankan Rupees (LKR / රු.).',
    extraNote ? `User extra note: "${extraNote.slice(0, 300)}"` : '',
    'Consider well-known Sri Lankan retailers/marketplaces when relevant (e.g., Daraz.lk, Kapruka, Abans, Singer, Softlogic, Keells, Cargills, Arpico, BuyAbans, SimplyTek, LifeMobile, Dialog, Ikman.lk, Glamours, etc.) — ONLY include stores genuinely relevant to this product category.',
    'Return ONLY a valid JSON object (no markdown commentary outside JSON) with these exact fields:',
    '{',
    '  "identified": true or false,',
    '  "productNameSi": "Clear Sinhala product name (with model/brand)",',
    '  "productNameEn": "Exact English product name",',
    '  "brand": "Brand name or empty string",',
    '  "categorySi": "Category in Sinhala (උදා: ජංගම දුරකථන, ගෘහ උපකරණ, ආහාර, ඇඳුම්)",',
    '  "averagePriceLkr": "Approximate overall LKR range e.g. රු. 12,500 - 15,000",',
    '  "summarySi": "Short helpful 2-3 sentence Sinhala explanation of what this item is and current Sri Lankan market pricing.",',
    '  "buyingTipsSi": "Short practical Sinhala buying tip (e.g., warranty, check official store, compare prices).",',
    '  "stores": [',
    '    { "storeName": "Store name", "priceRangeLkr": "රු. X - Y", "availabilitySi": "අන්තර්ජාලයෙන් / ශාඛාවල", "url": "optional exact https URL from search results" }',
    '  ]',
    '}',
    'Include 3 to 6 relevant Sri Lankan stores when identified. Never invent fake URLs — omit "url" if unsure.',
  ]
    .filter(Boolean)
    .join('\n');

  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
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
    tools: [{ type: 'google_search' }],
    store: false,
  });

  const rawText = interaction.output_text ?? '';
  const sources = extractUrlCitations(interaction);
  const parsed = extractJsonObject(rawText);

  if (!parsed) {
    return {
      identified: Boolean(rawText.trim()),
      productNameSi: 'හඳුනාගත් භාණ්ඩය',
      productNameEn: 'Identified Product',
      brand: '',
      categorySi: 'භාණ්ඩය',
      averagePriceLkr: 'මිල පරීක්ෂා කරන්න',
      summarySi: rawText.trim().slice(0, 900) || 'ඡායාරූපය පැහැදිලිව හඳුනාගත නොහැකි විය. කරුණාකර තවත් පැහැදිලි ඡායාරූපයක් ලබා දෙන්න.',
      buyingTipsSi: 'මිලදී ගැනීමට පෙර වගකීම (warranty) සහ නිල වෙළඳසැල් මිල ගණන් සසඳා බලන්න.',
      stores: [],
      sources,
    };
  }

  const rawStores = Array.isArray(parsed.stores) ? parsed.stores : [];
  const stores: ProductStorePrice[] = rawStores
    .slice(0, 8)
    .map((entry) => {
      if (!entry || typeof entry !== 'object') return null;
      const rec = entry as Record<string, unknown>;
      const storeName = typeof rec.storeName === 'string' ? rec.storeName.trim().slice(0, 120) : '';
      const priceRangeLkr = typeof rec.priceRangeLkr === 'string' ? rec.priceRangeLkr.trim().slice(0, 100) : '';
      if (!storeName) return null;
      const availabilitySi =
        typeof rec.availabilitySi === 'string' && rec.availabilitySi.trim()
          ? rec.availabilitySi.trim().slice(0, 120)
          : 'වෙළඳසැලෙන් පරීක්ෂා කරන්න';
      const url = sanitizeSafeHttpsUrl(rec.url);
      return {
        storeName,
        priceRangeLkr: priceRangeLkr || 'මිල විමසන්න',
        availabilitySi,
        ...(url ? { url } : {}),
      };
    })
    .filter((item): item is ProductStorePrice => item !== null);

  return {
    identified: Boolean(parsed.identified),
    productNameSi:
      typeof parsed.productNameSi === 'string' && parsed.productNameSi.trim()
        ? parsed.productNameSi.trim().slice(0, 180)
        : 'හඳුනා නොගත් භාණ්ඩය',
    productNameEn:
      typeof parsed.productNameEn === 'string' ? parsed.productNameEn.trim().slice(0, 180) : '',
    brand: typeof parsed.brand === 'string' ? parsed.brand.trim().slice(0, 100) : '',
    categorySi:
      typeof parsed.categorySi === 'string' && parsed.categorySi.trim()
        ? parsed.categorySi.trim().slice(0, 100)
        : 'සාමාන්‍ය භාණ්ඩ',
    averagePriceLkr:
      typeof parsed.averagePriceLkr === 'string' && parsed.averagePriceLkr.trim()
        ? parsed.averagePriceLkr.trim().slice(0, 120)
        : 'දළ මිල ලබාගත නොහැකි විය',
    summarySi:
      typeof parsed.summarySi === 'string' && parsed.summarySi.trim()
        ? parsed.summarySi.trim().slice(0, 900)
        : 'මෙම භාණ්ඩය සඳහා ශ්‍රී ලංකාවේ දළ වෙළඳපොළ තොරතුරු ලබාගත්තා.',
    buyingTipsSi:
      typeof parsed.buyingTipsSi === 'string' && parsed.buyingTipsSi.trim()
        ? parsed.buyingTipsSi.trim().slice(0, 500)
        : 'මිලදී ගැනීමට පෙර විශ්වාසවන්ත වෙළඳසැල් කිහිපයක මිල ගණන් සසඳා බලන්න.',
    stores,
    sources,
  };
}

/**
 * Parses a Sinhala or English voice transcript into structured daily tasks / timed reminders
 * relative to the user's current local timestamp and timezone.
 */
export async function parseVoiceRemindersServer({
  text,
  nowIso,
  timeZone,
  overrideApiKey,
}: {
  text: string;
  nowIso: string;
  timeZone: string;
  overrideApiKey?: string;
}): Promise<ParsedVoiceReminderResult> {
  const ai = createToolsClient(overrideApiKey);

  const instruction = [
    'You extract daily tasks and timed reminders from natural Sinhala, Singlish, or English voice transcripts.',
    `Current user local reference timestamp: ${nowIso}`,
    `User timezone: ${timeZone || 'Asia/Colombo'}`,
    '',
    `Voice transcript: "${text.slice(0, 1200)}"`,
    '',
    'Rules:',
    '1. Extract 1 or more distinct tasks/reminders mentioned by the user.',
    '2. Compute accurate ISO-8601 datetime strings (with timezone offset or Z) for `dueAtIso` when a time/date is mentioned (e.g., "හෙට උදේ 8ට" -> tomorrow 08:00 local, "අද හවස 5.30ට" -> today 17:30 local, "විනාඩි 15කින්" -> +15 minutes, "පැයකින්" -> +1 hour, "සෑම දිනකම උදේ 7ට" -> next 07:00 + repeat: "daily"). Leave `dueAtIso` empty ("") if no time/date is given.',
    '3. Keep `title` clear, natural, and in the language the user spoke (Sinhala Unicode if Sinhala/Singlish).',
    '4. `repeat` must be "none", "daily", or "weekly".',
    '5. `priority` must be "low", "normal", or "high" (use "high" for urgent/medicine/bills/important).',
    '6. Provide short warm confirmation messages in `replySi` and `replyEn`.',
  ].join('\n');

  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    input: instruction,
    generation_config: { thinking_level: 'low' },
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          understood: { type: 'boolean' },
          replySi: { type: 'string' },
          replyEn: { type: 'string' },
          reminders: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                title: { type: 'string' },
                notes: { type: 'string' },
                dueAtIso: { type: 'string' },
                repeat: { type: 'string', enum: ['none', 'daily', 'weekly'] },
                priority: { type: 'string', enum: ['low', 'normal', 'high'] },
              },
              required: ['title', 'notes', 'dueAtIso', 'repeat', 'priority'],
            },
          },
        },
        required: ['understood', 'replySi', 'replyEn', 'reminders'],
      },
    },
  });

  const parsed = JSON.parse(interaction.output_text?.trim() || '{}') as Partial<ParsedVoiceReminderResult>;
  const rawReminders = Array.isArray(parsed.reminders) ? parsed.reminders : [];

  const reminders: ParsedVoiceReminderItem[] = rawReminders
    .slice(0, 10)
    .map((item) => {
      const title = typeof item?.title === 'string' ? item.title.trim().slice(0, 200) : '';
      if (!title) return null;
      const repeat =
        item.repeat === 'daily' || item.repeat === 'weekly' ? item.repeat : 'none';
      const priority =
        item.priority === 'low' || item.priority === 'high' ? item.priority : 'normal';
      const dueAtIso =
        typeof item.dueAtIso === 'string' && item.dueAtIso.trim() && !Number.isNaN(Date.parse(item.dueAtIso))
          ? new Date(Date.parse(item.dueAtIso)).toISOString()
          : '';
      return {
        title,
        notes: typeof item.notes === 'string' ? item.notes.trim().slice(0, 1000) : '',
        dueAtIso,
        repeat,
        priority,
      };
    })
    .filter((r): r is ParsedVoiceReminderItem => r !== null);

  return {
    understood: Boolean(parsed.understood) && reminders.length > 0,
    replySi:
      typeof parsed.replySi === 'string' && parsed.replySi.trim()
        ? parsed.replySi.trim().slice(0, 320)
        : reminders.length > 0
          ? `මතක් කිරීම් ${reminders.length}ක් සාර්ථකව එකතු කළා.`
          : 'මතක් කිරීම පැහැදිලිව හඳුනාගත නොහැකි විය. නැවත කියන්න.',
    replyEn:
      typeof parsed.replyEn === 'string' && parsed.replyEn.trim()
        ? parsed.replyEn.trim().slice(0, 320)
        : reminders.length > 0
          ? `Added ${reminders.length} reminder${reminders.length > 1 ? 's' : ''}.`
          : 'Could not understand the reminder clearly. Please try again.',
    reminders,
  };
}

/**
 * Interprets a Sinhala or English voice command for managing private voice notes:
 * create new note, append to existing note, replace/edit content, rename, search, or delete.
 */
export async function interpretVoiceNoteCommandServer({
  transcript,
  notes,
  activeNoteId = '',
  overrideApiKey,
}: {
  transcript: string;
  notes: Array<{ id: string; title: string; content: string }>;
  activeNoteId?: string;
  overrideApiKey?: string;
}): Promise<VoiceNoteCommandResult> {
  const ai = createToolsClient(overrideApiKey);

  const compactNotes = notes.slice(0, 30).map((n) => ({
    id: n.id.slice(0, 128),
    title: n.title.slice(0, 100),
    snippet: n.content.slice(0, 180),
  }));

  const instruction = [
    'You interpret Sinhala, Singlish, or English voice commands for a private note-taking studio.',
    `Existing user notes: ${JSON.stringify(compactNotes)}`,
    activeNoteId ? `Currently open/selected note ID: "${activeNoteId}"` : 'No note is currently selected.',
    '',
    `Spoken transcript: "${transcript.slice(0, 2000)}"`,
    '',
    'Determine the user intent and return JSON:',
    '- "search": user asks to find/search/show a note (e.g., "සොයන්න", "පෙන්නන්න", "find", "search", "where is my note about..."). Put keywords in `searchQuery`.',
    '- "append": user wants to add text to an existing/selected note (e.g., "එකට එකතු කරන්න", "මේකට දාන්න", "add to ... note"). Set `targetNoteId` and `content` (ONLY the new text to append).',
    '- "replace": user wants to edit/replace/update the text of an existing/selected note (e.g., "වෙනස් කරන්න", "update", "replace"). Set `targetNoteId` and `content` (full replacement text).',
    '- "rename": user wants to rename a note title. Set `targetNoteId` and `newTitle`.',
    '- "delete": ONLY when the user explicitly asks to delete a specific note. Set `targetNoteId`.',
    '- "create": DEFAULT for any dictated note/idea/journal/list/reminder text when no edit/search/delete verb is spoken! Create a concise meaningful `newTitle` and keep the dictated text cleanly formatted in `content`.',
    '',
    'Never invent a targetNoteId that is not in the existing notes list.',
  ].join('\n');

  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    input: instruction,
    generation_config: { thinking_level: 'low' },
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          action: {
            type: 'string',
            enum: ['create', 'append', 'replace', 'rename', 'search', 'delete', 'unknown'],
          },
          targetNoteId: { type: 'string' },
          newTitle: { type: 'string' },
          content: { type: 'string' },
          searchQuery: { type: 'string' },
          replySi: { type: 'string' },
          replyEn: { type: 'string' },
        },
        required: ['action', 'targetNoteId', 'newTitle', 'content', 'searchQuery', 'replySi', 'replyEn'],
      },
    },
  });

  const parsed = JSON.parse(interaction.output_text?.trim() || '{}') as Partial<VoiceNoteCommandResult>;
  const validIds = new Set(notes.map((n) => n.id));
  const allowedActions: VoiceNoteActionType[] = [
    'create',
    'append',
    'replace',
    'rename',
    'search',
    'delete',
    'unknown',
  ];
  const action: VoiceNoteActionType =
    parsed.action && allowedActions.includes(parsed.action) ? parsed.action : 'create';
  const targetNoteId =
    typeof parsed.targetNoteId === 'string' && validIds.has(parsed.targetNoteId)
      ? parsed.targetNoteId
      : activeNoteId && validIds.has(activeNoteId) && (action === 'append' || action === 'replace' || action === 'rename')
        ? activeNoteId
        : '';

  return {
    action,
    targetNoteId,
    newTitle: typeof parsed.newTitle === 'string' ? parsed.newTitle.trim().slice(0, 140) : '',
    content: typeof parsed.content === 'string' ? parsed.content.trim().slice(0, 4000) : transcript.trim().slice(0, 4000),
    searchQuery: typeof parsed.searchQuery === 'string' ? parsed.searchQuery.trim().slice(0, 200) : '',
    replySi:
      typeof parsed.replySi === 'string' && parsed.replySi.trim()
        ? parsed.replySi.trim().slice(0, 280)
        : 'සටහන් විධානය ක්‍රියාත්මක කළා.',
    replyEn:
      typeof parsed.replyEn === 'string' && parsed.replyEn.trim()
        ? parsed.replyEn.trim().slice(0, 280)
        : 'Voice note command completed.',
  };
}
