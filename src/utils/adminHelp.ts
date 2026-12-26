/**
 * Pure helpers & persistent store for the "admin help" diagnostic and improvement hub.
 * Organizes real app events into:
 *   - Error hub:  error | bugs | issue
 *   - Fix hub:    new   | fix
 * Each entry contains a simple Sinhala explanation plus a ready-to-copy Sinhala prompt
 * tailored for AI Studio.
 */

export type AdminHelpSection = 'error_hub' | 'fix_hub';
export type AdminErrorFolder = 'error' | 'bugs' | 'issue';
export type AdminFixFolder = 'new' | 'fix';
export type AdminHelpFolder = AdminErrorFolder | AdminFixFolder;

export interface AdminHelpEntry {
  id: string;
  fingerprint: string;
  section: AdminHelpSection;
  folder: AdminHelpFolder;
  titleSi: string;
  explanationSi: string;
  aiStudioPromptSi: string;
  rawError?: string;
  userPrompt?: string;
  matchedFiles?: string[];
  source?: 'runtime' | 'api' | 'storage' | 'auth' | 'chat_feedback' | 'curated';
  completed?: boolean;
  count: number;
  firstSeenMs: number;
  lastSeenMs: number;
}

export const ADMIN_HELP_STORAGE_KEY = 'wasana_admin_help_v1';
export const ADMIN_HELP_DISMISSED_KEY = 'wasana_admin_help_dismissed_v1';
const MAX_ENTRIES = 60;

export function isAdminHelpCommand(rawPrompt: string): boolean {
  const cleaned = (rawPrompt || '')
    .trim()
    .toLowerCase()
    .replace(/[.!?]+$/g, '')
    .replace(/\s+/g, ' ');
  return (
    cleaned === 'admin help' ||
    cleaned === 'adminhelp' ||
    cleaned === 'admin-help' ||
    cleaned === 'admin panel' ||
    cleaned === 'ඇඩ්මින් උදව්' ||
    cleaned === 'ඇඩ්මින් හෙල්ප්'
  );
}

export function classifyDiagnosticToFolder(rawMessage: string, code?: string): AdminErrorFolder {
  const text = `${code || ''} ${rawMessage || ''}`.toLowerCase();

  // Issues: auth, verification, permissions, missing config, unsupported capabilities, quota/access
  if (
    /permission|insufficient|access_denied|access blocked|verification|unauthorized|forbidden|missing|not configured|unsupported|disabled|operation-not-allowed|auth\/|popup-blocked|popup-closed|starter tier|oauth/.test(
      text
    )
  ) {
    return 'issue';
  }

  // Bugs: parsing, type/undefined/null logic faults, mismatch, rendering, NaN, malformed JSON
  if (
    /syntaxerror|typeerror|referenceerror|cannot read propert|undefined is not|null is not|json|parse|nan|mismatch|invalid state|hydration|render|duplicate|bad response/.test(
      text
    )
  ) {
    return 'bugs';
  }

  // Errors: network, HTTP 4xx/5xx, timeout, rate limit, API failure, crash, quota overflow
  return 'error';
}

function makeFingerprint(folder: AdminHelpFolder, text: string): string {
  const normalized = (text || '')
    .toLowerCase()
    .replace(/[0-9a-f]{8,}/g, '#')
    .replace(/\d+/g, '#')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
  return `${folder}:${normalized || 'unknown'}`;
}

export function buildSinhalaDiagnosticRecord(params: {
  message: string;
  code?: string;
  userPrompt?: string;
  source?: AdminHelpEntry['source'];
  explicitSection?: AdminHelpSection;
  explicitFolder?: AdminHelpFolder;
  nowMs?: number;
}): AdminHelpEntry {
  const now = params.nowMs ?? Date.now();
  const raw = (params.message || 'Unknown error').trim().slice(0, 400);
  const code = (params.code || '').trim();
  const userPrompt = (params.userPrompt || '').trim().slice(0, 240);

  const folder: AdminHelpFolder =
    params.explicitFolder ?? classifyDiagnosticToFolder(raw, code);
  const section: AdminHelpSection =
    params.explicitSection ?? (folder === 'new' || folder === 'fix' ? 'fix_hub' : 'error_hub');

  const lower = `${code} ${raw}`.toLowerCase();
  let titleSi = 'තාක්ෂණික දෝෂයක් හමු වුණා';
  let explanationSi = `මෙම ගැටලුව සිදු වුණේ: "${raw}".`;
  let aiStudioPromptSi =
    `මෙම app එකේ හමු වූ "${raw}" ${code ? `(කේතය: ${code}) ` : ''}ගැටලුව නිවැරදිව පරීක්ෂා කරලා සම්පූර්ණයෙන්ම fix කරන්න.` +
    (userPrompt ? ` මෙය සිදු වුණේ "${userPrompt}" කියා උත්සාහ කරන විටයි.` : '') +
    ` මෙම error එක නැවත නොඑන ලෙස ආරක්ෂිතව handle කර, user ට සරල සිංහල පැහැදිලි කිරීමක් ලැබෙන ලෙස වැඩිදියුණු කරන්න.`;

  if (params.explicitFolder === 'fix' || folder === 'fix') {
    titleSi = 'AI පිළිතුර / ක්‍රියාව නිවැරදි කළ යුතුයි';
    explanationSi = userPrompt
      ? `"${userPrompt}" ඉල්ලීමට ලැබුණු ප්‍රතිඵලයේ දෝෂයක් හෝ අඩුපාඩුවක්: ${raw}`
      : `මෙහිදී සිදු වූ වරද / අඩුපාඩුව: ${raw}`;
    aiStudioPromptSi =
      `මෙම app එකේ පහත වැරැද්ද / අඩුපාඩුව නිවැරදි කරන්න: "${raw}".` +
      (userPrompt ? ` User ඉල්ලා සිටියේ: "${userPrompt}".` : '') +
      ` කරුණාකර මෙම ප්‍රශ්නය නිවැරදිව තේරුම් ගෙන, නිවැරදි පිළිතුරක් පමණක් ලබා දෙන ලෙසත්, නැවත එම අඩුපාඩුව සිදු නොවන ලෙසත් කේතය සහ AI උපදෙස් (prompt) වැඩිදියුණු කරන්න.`;
  } else if (/429|rate limit|quota.*exceeded.*api|resource_exhausted/.test(lower)) {
    titleSi = 'API ඉල්ලීම් සීමාව තාවකාලිකව පිරුණා';
    explanationSi =
      'AI සේවාවට එකවර වැඩි ඉල්ලීම් ප්‍රමාණයක් ගිය නිසා හෝ දෛනික සීමාවට ළඟා වූ නිසා පිළිතුර තාවකාලිකව නතර වුණා.';
    aiStudioPromptSi =
      'AI chat සහ media requests වලදී 429 හෝ quota limit error එකක් ආ විට ස්වයංක්‍රීයව වෙනත් free fallback model එකකට මාරු වී retry කරන ක්‍රමය ශක්තිමත් කරන්න. තවමත් අසාර්ථක නම් user ට තේරුම් ගත හැකි සරල සිංහල පණිවිඩයක් සහ retry බොත්තමක් පෙන්වන්න.';
  } else if (/1 gb|quota_exceeded/.test(lower)) {
    titleSi = '1 GB Storage ඉඩ සීමාව පිරී ඇත';
    explanationSi =
      'මෙම account එකේ 1 GB private storage folder එකේ ඉඩ සම්පූර්ණයෙන්ම පිරී ඇති නිසා අලුත් file එක save කරන්න බැරි වුණා.';
    aiStudioPromptSi =
      'Workspace → Storage එකේ 1 GB ඉඩ සීමාව පිරුණු විට user ට වැඩි ඉඩක් ගන්නා විශාල files පහසුවෙන් සොයා delete කරන්න පුළුවන් "Sort by size" option එකක් සහ clear ඉඩ පෙන්වන UI එකක් එකතු කරන්න.';
  } else if (/network|failed to fetch|offline|timeout|aborted/.test(lower)) {
    titleSi = 'අන්තර්ජාල හෝ සර්වර් සම්බන්ධතා දෝෂය';
    explanationSi =
      'අන්තර්ජාල සම්බන්ධතාවය දුර්වල වීම, timeout වීම හෝ server එකට සම්බන්ධ වෙන්න නොහැකි වීම නිසා මෙම ක්‍රියාව අසාර්ථක වුණා.';
    aiStudioPromptSi =
      'Network / fetch timeout error ආ විට ස්වයංක්‍රීයව 2 වතාවක් retry කරන්න. එසේත් සම්බන්ධ නොවේ නම් user ට අන්තර්ජාලය පරීක්ෂා කිරීමට සරල සිංහල උපදෙසක් සහ "නැවත උත්සාහ කරන්න" බොත්තමක් ලබාදෙන්න.';
  } else if (/permission|insufficient|unauthorized|forbidden/.test(lower)) {
    titleSi = 'අවසර (Permissions) ගැටලුවක්';
    explanationSi =
      'මෙම ක්‍රියාව කිරීමට account එකට හෝ database rules වලට අවශ්‍ය අවසරය ලැබිලා නැහැ.';
    aiStudioPromptSi =
      `මෙම "${raw}" permission error එක ඇති වීමට හේතුව පරීක්ෂා කරලා, Firebase security rules සහ client auth checks නිවැරදිව සමාන කරන්න. ඒ අතර user ගේ data ආරක්ෂාව අඩු නොකර අවසර නැති විට සරල සිංහල පැහැදිලි කිරීමක් පෙන්වන්න.`;
  } else if (/access blocked|verification|oauth|popup-blocked|operation-not-allowed/.test(lower)) {
    titleSi = 'Sign-In / ගිණුම් තහවුරු කිරීමේ ගැටලුවක්';
    explanationSi =
      'Google හෝ Firebase Auth සැකසුම් නිසා login වීම සම්පූර්ණ කරන්න බැරි වුණා (උදා: popup block වීම, Email/Password provider අක්‍රිය වීම හෝ Google verification).';
    aiStudioPromptSi =
      `Sign-In ක්‍රියාවලියේදී "${raw}" ගැටලුව ආ විට, කළ යුතු පියවර සරල සිංහලින් modal එකක් තුළ පැහැදිලිව පෙන්වන්න සහ Email/Password හෝ වෙනත් විකල්ප ක්‍රමයකට පහසුවෙන් මාරු විය හැකි ලෙස UI එක වැඩිදියුණු කරන්න.`;
  } else if (folder === 'bugs') {
    titleSi = 'App එකේ Logic / Bug ගැටලුවක්';
    explanationSi =
      `දත්ත කියවීමේ හෝ ක්‍රියාත්මක වීමේ වරදක් (bug එකක්) හමු වුණා: "${raw}". මෙවැනි දෝෂ නිසා සමහර විට පිළිතුරු වැරදි ලෙස හෝ අසම්පූර්ණ ලෙස පෙන්විය හැක.`;
    aiStudioPromptSi =
      `App එකේ "${raw}" යන bug එක සම්පූර්ණයෙන්ම fix කරන්න.` +
      (userPrompt ? ` මෙය සිදු වුණේ "${userPrompt}" ඉල්ලීමේදීයි.` : '') +
      ` අදාළ code path එකේ null/undefined check සහ JSON validation ශක්තිමත් කර, unit test එකක් එකතු කර මෙම bug එක නැවත නොඑන ලෙස තහවුරු කරන්න.`;
  } else if (folder === 'issue') {
    titleSi = 'සැකසුම් / භාවිත ගැටලුවක් (Issue)';
    explanationSi =
      `මෙම අංගය නිවැරදිව ක්‍රියා කිරීමට සැකසුමක් හෝ අවසරයක් අඩු වී ඇත: "${raw}".`;
    aiStudioPromptSi =
      `App එකේ "${raw}" යන issue එක විසඳන්න. එයට අදාළ අඩුපාඩුව පැහැදිලිව පරීක්ෂා කරලා, වඩාත් පහසු සහ දෝෂ රහිත fallback එකක් සහ සරල සිංහල මගපෙන්වීමක් එකතු කරන්න.`;
  }

  return {
    id: `ah-${now}-${Math.random().toString(36).slice(2, 8)}`,
    fingerprint: makeFingerprint(folder, `${code}:${raw}`),
    section,
    folder,
    titleSi,
    explanationSi,
    aiStudioPromptSi,
    rawError: raw,
    ...(userPrompt ? { userPrompt } : {}),
    source: params.source ?? 'runtime',
    count: 1,
    firstSeenMs: now,
    lastSeenMs: now,
  };
}

export const DEFAULT_NEW_IDEAS: AdminHelpEntry[] = [
  {
    id: 'idea-chat-history-search',
    fingerprint: 'new:chat-history-search',
    section: 'fix_hub',
    folder: 'new',
    titleSi: 'පැරණි Chat සෙවීමේ (Search) පහසුකම',
    explanationSi:
      'ඔබ මීට පෙර කතා කළ දේවල්, ලබාගත් පිළිතුරු සහ ගොනු ඉක්මනින් සොයා ගන්න chat තිරය උඩ search bar එකක් එකතු කළොත් කාලය ඉතිරි වෙනවා.',
    aiStudioPromptSi:
      'Chat screen එකේ ඉහළින් කුඩා search icon එකක් එකතු කරන්න. එය ඔබා පැරණි chat messages, සිංහල/ඉංග්‍රීසි පිළිතුරු සහ attached file names වහාම සොයා ගන්න පුළුවන් විදිහට හදන්න.',
    source: 'curated',
    count: 1,
    firstSeenMs: 1735000000000,
    lastSeenMs: 1735000000000,
  },
  {
    id: 'idea-storage-sort-filter',
    fingerprint: 'new:storage-sort-filter',
    section: 'fix_hub',
    folder: 'new',
    titleSi: 'Storage files ප්‍රමාණය අනුව පෙළගැස්වීම',
    explanationSi:
      '1 GB Storage folder එක තුළ විශාල files පහසුවෙන් හඳුනාගෙන ඉඩ නිදහස් කරගන්න "ලොකුම files", "අලුත්ම files", සහ file නම අනුව filter එකක් තිබුණොත් ඉතා ප්‍රයෝජනවත්.',
    aiStudioPromptSi:
      'Workspace → Storage folder එක තුළ "Newest", "Largest size", සහ "Name (A-Z)" ලෙස sort කළ හැකි කුඩා selector එකක් සහ file name එකෙන් search කළ හැකි search box එකක් එකතු කරන්න.',
    source: 'curated',
    count: 1,
    firstSeenMs: 1735000000001,
    lastSeenMs: 1735000000001,
  },
  {
    id: 'idea-export-chat-pdf',
    fingerprint: 'new:export-chat-pdf',
    section: 'fix_hub',
    folder: 'new',
    titleSi: 'AI පිළිතුරු PDF හෝ Text ලෙස Save කිරීම',
    explanationSi:
      'දිගු වැදගත් පිළිතුරු, සටහන් හෝ පාඩම් කෙලින්ම PDF හෝ .txt ගොනුවක් ලෙස බාගත කරගන්න පුළුවන් වුණොත් phone එකේම තබාගෙන කියවන්න ලේසියි.',
    aiStudioPromptSi:
      'සෑම AI පිළිතුරක් යටින්ම කුඩා "Save as PDF / TXT" බොත්තමක් එකතු කරන්න. සිංහල අකුරු නිවැරදිව පෙනෙන ලෙස එම පිළිතුර file එකක් ලෙස download කරගන්න හැකිවෙන්න හදන්න.',
    source: 'curated',
    count: 1,
    firstSeenMs: 1735000000002,
    lastSeenMs: 1735000000002,
  },
  {
    id: 'idea-quick-reply-feedback',
    fingerprint: 'new:quick-reply-feedback',
    section: 'fix_hub',
    folder: 'new',
    titleSi: 'වැරදි පිළිතුරක් එක click එකකින් Fix folder එකට යැවීම',
    explanationSi:
      'AI පිළිතුරක් වැරදි නම් හෝ අපේක්ෂිත දේ නොලැබුණොත්, ඒ පිළිතුර යටින් තියෙන කුඩා button එකකින් කෙලින්ම admin help → Fix folder එකට වාර්තා කරන්න පුළුවන්.',
    aiStudioPromptSi:
      'සෑම AI chat reply card එකකම කුඩා "Report Issue" icon එකක් එකතු කරන්න. එය ඔබපු විගස අදාළ ප්‍රශ්නය සහ වැරදි පිළිතුර admin help හි Fix → Fix folder එකට නිවැරදි සිංහල AI Studio prompt එකක් සමඟ ස්වයංක්‍රීයව එකතු වෙන්න හදන්න.',
    source: 'curated',
    count: 1,
    firstSeenMs: 1735000000003,
    lastSeenMs: 1735000000003,
  },
  {
    id: 'idea-cloud-cross-device-storage',
    fingerprint: 'new:cloud-cross-device-storage',
    section: 'fix_hub',
    folder: 'new',
    titleSi: 'වෙනත් උපාංග අතර (Cross-Device) 1 GB Cloud Storage',
    explanationSi:
      'දැනට 1 GB private folder එක ක්‍රියා කරන්නේ එම browser/device එකේමයි. Phone සහ Laptop අතර එකම files පෙන්වන්න Firebase Storage හෝ R2 වැනි cloud storage එකක් සම්බන්ධ කරන්න පුළුවන්.',
    aiStudioPromptSi:
      'Upgraded Firebase project එකක් මත Firebase Storage සක්‍රිය කර, සෑම logged-in user කෙනෙකුටම `users/{uid}/storage/` යටතේ 1 GB limit එක සහිත cross-device secure storage එකක් සාදා storage rules lock කරන්න.',
    source: 'curated',
    count: 1,
    firstSeenMs: 1735000000004,
    lastSeenMs: 1735000000004,
  },
];

export function recordAdminHelpEntry(
  existing: AdminHelpEntry[],
  incoming: AdminHelpEntry
): AdminHelpEntry[] {
  const idx = existing.findIndex((e) => e.fingerprint === incoming.fingerprint);
  if (idx >= 0) {
    const prev = existing[idx];
    const updated: AdminHelpEntry = {
      ...prev,
      count: prev.count + 1,
      lastSeenMs: incoming.lastSeenMs,
      ...(incoming.userPrompt ? { userPrompt: incoming.userPrompt } : {}),
    };
    const next = [...existing];
    next.splice(idx, 1);
    return [updated, ...next].slice(0, MAX_ENTRIES);
  }
  return [incoming, ...existing].slice(0, MAX_ENTRIES);
}

export function loadDismissedFingerprints(): Set<string> {
  if (typeof localStorage === 'undefined') return new Set<string>();
  try {
    const raw = localStorage.getItem(ADMIN_HELP_DISMISSED_KEY);
    if (!raw) return new Set<string>();
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Set<string>();
    return new Set(parsed.filter((s): s is string => typeof s === 'string' && s.length > 0));
  } catch {
    return new Set<string>();
  }
}

export function saveDismissedFingerprints(set: Set<string>): void {
  if (typeof localStorage === 'undefined') return;
  try {
    const list = Array.from(set).slice(-120);
    localStorage.setItem(ADMIN_HELP_DISMISSED_KEY, JSON.stringify(list));
  } catch {
    // ignore storage quota overflow
  }
}

export function loadAdminHelpEntries(): AdminHelpEntry[] {
  let saved: AdminHelpEntry[] = [];
  if (typeof localStorage !== 'undefined') {
    try {
      const raw = localStorage.getItem(ADMIN_HELP_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          saved = parsed.filter(
            (e): e is AdminHelpEntry =>
              Boolean(e) &&
              typeof e.id === 'string' &&
              typeof e.folder === 'string' &&
              typeof e.titleSi === 'string' &&
              typeof e.aiStudioPromptSi === 'string'
          );
        }
      }
    } catch {
      saved = [];
    }
  }
  // Ensure curated Fix -> New ideas are available unless deleted/dismissed or already saved
  const dismissed = loadDismissedFingerprints();
  const existingFingerprints = new Set(saved.map((e) => e.fingerprint));
  const missingIdeas = DEFAULT_NEW_IDEAS.filter(
    (idea) => !existingFingerprints.has(idea.fingerprint) && !dismissed.has(idea.fingerprint)
  );
  return [...saved, ...missingIdeas];
}

export function saveAdminHelpEntries(entries: AdminHelpEntry[]): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(ADMIN_HELP_STORAGE_KEY, JSON.stringify(entries.slice(0, MAX_ENTRIES)));
  } catch {
    // ignore storage quota overflow
  }
}

export function logAdminDiagnostic(params: {
  message: string;
  code?: string;
  userPrompt?: string;
  source?: AdminHelpEntry['source'];
  explicitSection?: AdminHelpSection;
  explicitFolder?: AdminHelpFolder;
}): AdminHelpEntry[] {
  const current = loadAdminHelpEntries();
  const entry = buildSinhalaDiagnosticRecord(params);
  const next = recordAdminHelpEntry(current, entry);
  saveAdminHelpEntries(next);
  return next;
}

export function addManualFixNote(params: {
  issueText: string;
  userPrompt?: string;
}): AdminHelpEntry[] {
  const cleanIssue = (params.issueText || '').trim();
  if (!cleanIssue) return loadAdminHelpEntries();
  return logAdminDiagnostic({
    message: cleanIssue,
    userPrompt: params.userPrompt,
    source: 'chat_feedback',
    explicitSection: 'fix_hub',
    explicitFolder: 'fix',
  });
}

export function updateAdminHelpEntryPrompt(
  id: string,
  aiStudioPromptSi: string,
  matchedFiles?: string[]
): AdminHelpEntry[] {
  const current = loadAdminHelpEntries();
  const cleanPrompt = (aiStudioPromptSi || '').trim();
  if (!cleanPrompt) return current;
  const next = current.map((entry) =>
    entry.id === id
      ? {
          ...entry,
          aiStudioPromptSi: cleanPrompt,
          ...(matchedFiles && matchedFiles.length > 0 ? { matchedFiles } : {}),
          lastSeenMs: Date.now(),
        }
      : entry
  );
  saveAdminHelpEntries(next);
  return next;
}

export function addManualNewIdea(params: {
  titleSi: string;
  explanationSi: string;
}): AdminHelpEntry[] {
  const cleanTitle = (params.titleSi || '').trim();
  const cleanDesc = (params.explanationSi || '').trim();
  if (!cleanTitle && !cleanDesc) return loadAdminHelpEntries();
  const now = Date.now();
  const title = cleanTitle || cleanDesc.slice(0, 60);
  const explanation = cleanDesc || cleanTitle;
  const entry: AdminHelpEntry = {
    id: `idea-${now}-${Math.random().toString(36).slice(2, 7)}`,
    fingerprint: makeFingerprint('new', `${title}:${explanation}`),
    section: 'fix_hub',
    folder: 'new',
    titleSi: title,
    explanationSi: explanation,
    aiStudioPromptSi:
      `මෙම app එක වැඩිදියුණු කිරීමට පහත අලුත් අදහස එලෙසම එකතු කරන්න: "${title}". ` +
      `විස්තරය: ${explanation}. මෙය ජංගම දුරකථන සහ පරිගණක දෙකේම පිරිසිදුව පෙනෙන ලෙසත්, දැනට ඇති features බිඳ නොදමන ලෙසත් නිවැරදිව ක්‍රියාත්මක කරන්න.`,
    source: 'chat_feedback',
    count: 1,
    firstSeenMs: now,
    lastSeenMs: now,
  };
  const next = recordAdminHelpEntry(loadAdminHelpEntries(), entry);
  saveAdminHelpEntries(next);
  return next;
}

export interface GeneratedAdminIdeaInput {
  titleSi: string;
  explanationSi: string;
  aiStudioPromptSi: string;
}

/**
 * Adds AI-generated fresh improvement ideas into Fix -> New without duplicating existing entries.
 */
export function addGeneratedNewIdeas(
  ideas: GeneratedAdminIdeaInput[]
): { entries: AdminHelpEntry[]; addedCount: number } {
  const current = loadAdminHelpEntries();
  const dismissed = loadDismissedFingerprints();
  const seenFingerprints = new Set([...current.map((e) => e.fingerprint), ...dismissed]);
  const seenTitles = new Set(current.map((e) => e.titleSi.trim().toLowerCase()));
  const now = Date.now();
  const fresh: AdminHelpEntry[] = [];

  for (let i = 0; i < ideas.length; i += 1) {
    const raw = ideas[i];
    const title = (raw?.titleSi || '').trim().slice(0, 120);
    const explanation = (raw?.explanationSi || '').trim().slice(0, 420);
    const prompt = (raw?.aiStudioPromptSi || '').trim().slice(0, 600);
    if (!title || !explanation || !prompt) continue;
    const fp = makeFingerprint('new', `${title}`);
    const normTitle = title.toLowerCase();
    if (seenFingerprints.has(fp) || seenTitles.has(normTitle)) continue;
    seenFingerprints.add(fp);
    seenTitles.add(normTitle);
    fresh.push({
      id: `idea-ai-${now}-${i}-${Math.random().toString(36).slice(2, 6)}`,
      fingerprint: fp,
      section: 'fix_hub',
      folder: 'new',
      titleSi: title,
      explanationSi: explanation,
      aiStudioPromptSi: prompt,
      source: 'chat_feedback',
      completed: false,
      count: 1,
      firstSeenMs: now + (ideas.length - i),
      lastSeenMs: now + (ideas.length - i),
    });
  }

  if (fresh.length === 0) {
    return { entries: current, addedCount: 0 };
  }

  const next = [...fresh, ...current].slice(0, MAX_ENTRIES);
  saveAdminHelpEntries(next);
  return { entries: next, addedCount: fresh.length };
}

export function toggleAdminHelpEntryCompleted(id: string): AdminHelpEntry[] {
  const next = loadAdminHelpEntries().map((e) =>
    e.id === id ? { ...e, completed: !e.completed } : e
  );
  saveAdminHelpEntries(next);
  return next;
}

/**
 * Removes completed/built ideas from Fix -> New (persisting their fingerprints so curated ones
 * do not reappear), while keeping all unbuilt ideas intact.
 */
export function pruneCompletedNewIdeas(): { entries: AdminHelpEntry[]; removedCount: number } {
  const current = loadAdminHelpEntries();
  const dismissed = loadDismissedFingerprints();
  let removedCount = 0;
  const remaining: AdminHelpEntry[] = [];

  for (const e of current) {
    if (e.folder === 'new' && e.completed === true) {
      removedCount += 1;
      dismissed.add(e.fingerprint);
    } else {
      remaining.push(e);
    }
  }

  if (removedCount > 0) {
    saveDismissedFingerprints(dismissed);
    saveAdminHelpEntries(remaining);
  }
  return { entries: remaining, removedCount };
}

export function removeAdminHelpEntry(id: string): AdminHelpEntry[] {
  const current = loadAdminHelpEntries();
  const target = current.find((e) => e.id === id);
  const next = current.filter((e) => e.id !== id);
  if (target && target.folder === 'new') {
    const dismissed = loadDismissedFingerprints();
    dismissed.add(target.fingerprint);
    saveDismissedFingerprints(dismissed);
  }
  saveAdminHelpEntries(next);
  return next;
}

export function clearAdminHelpFolder(folder: AdminHelpFolder): AdminHelpEntry[] {
  const current = loadAdminHelpEntries();
  if (folder === 'new') {
    const dismissed = loadDismissedFingerprints();
    for (const e of current) {
      if (e.folder === 'new') dismissed.add(e.fingerprint);
    }
    saveDismissedFingerprints(dismissed);
    const next = current.filter((e) => e.folder !== 'new');
    saveAdminHelpEntries(next);
    return next;
  }
  const next = current.filter((e) => e.folder !== folder || e.source === 'curated');
  saveAdminHelpEntries(next);
  return next;
}

export function groupAdminHelpByFolder(entries: AdminHelpEntry[]): {
  error: AdminHelpEntry[];
  bugs: AdminHelpEntry[];
  issue: AdminHelpEntry[];
  new: AdminHelpEntry[];
  fix: AdminHelpEntry[];
} {
  const grouped = {
    error: [] as AdminHelpEntry[],
    bugs: [] as AdminHelpEntry[],
    issue: [] as AdminHelpEntry[],
    new: [] as AdminHelpEntry[],
    fix: [] as AdminHelpEntry[],
  };
  for (const e of entries) {
    if (e.folder === 'error') grouped.error.push(e);
    else if (e.folder === 'bugs') grouped.bugs.push(e);
    else if (e.folder === 'issue') grouped.issue.push(e);
    else if (e.folder === 'new') grouped.new.push(e);
    else if (e.folder === 'fix') grouped.fix.push(e);
  }
  const byLatest = (a: AdminHelpEntry, b: AdminHelpEntry) => b.lastSeenMs - a.lastSeenMs;
  grouped.error.sort(byLatest);
  grouped.bugs.sort(byLatest);
  grouped.issue.sort(byLatest);
  grouped.new.sort(byLatest);
  grouped.fix.sort(byLatest);
  return grouped;
}
