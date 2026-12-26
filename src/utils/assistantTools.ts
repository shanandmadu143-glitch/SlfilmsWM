export interface UserReminder {
  id: string;
  title: string;
  notes?: string;
  dueAtMs: number; // 0 if unscheduled
  repeat: 'none' | 'daily' | 'weekly';
  priority: 'low' | 'normal' | 'high';
  completed: boolean;
  notified: boolean;
  createdAtMs: number;
  updatedAtMs: number;
}

export function formatReminderDueLabel(dueAtMs: number, language: 'en' | 'si'): string {
  if (!dueAtMs || dueAtMs <= 0) {
    return language === 'si' ? 'වේලාවක් නියම නැත' : 'No time set';
  }
  const date = new Date(dueAtMs);
  if (Number.isNaN(date.getTime())) {
    return language === 'si' ? 'වේලාවක් නියම නැත' : 'No time set';
  }
  try {
    return new Intl.DateTimeFormat(language === 'si' ? 'si-LK' : 'en-US', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(date);
  } catch {
    return date.toLocaleString();
  }
}

export function getReminderTimingStatus(
  reminder: Pick<UserReminder, 'dueAtMs' | 'completed'>,
  nowMs: number = Date.now()
): 'done' | 'unscheduled' | 'overdue' | 'due_now' | 'upcoming' {
  if (reminder.completed) return 'done';
  if (!reminder.dueAtMs || reminder.dueAtMs <= 0) return 'unscheduled';
  const diff = reminder.dueAtMs - nowMs;
  if (diff < -60_000) return 'overdue';
  if (diff <= 30_000) return 'due_now';
  return 'upcoming';
}

export function computeNextRepeatDueMs(
  currentDueAtMs: number,
  repeat: UserReminder['repeat'],
  nowMs: number = Date.now()
): number {
  if (!currentDueAtMs || currentDueAtMs <= 0 || repeat === 'none') return 0;
  const stepMs = repeat === 'daily' ? 24 * 60 * 60 * 1000 : 7 * 24 * 60 * 60 * 1000;
  let next = currentDueAtMs + stepMs;
  while (next <= nowMs + 10_000) {
    next += stepMs;
  }
  return next;
}

export function buildVoiceNoteFileName(title: string, noteId: string): string {
  const safeBase = (title || 'voice-note')
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, ' ')
    .replace(/\s+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);
  const shortId = (noteId || String(Date.now())).replace(/[^a-zA-Z0-9_-]/g, '').slice(-6);
  return `${safeBase || 'note'}_${shortId}.txt`;
}

export function scoreNoteSearchMatch(
  note: { title: string; content: string },
  query: string
): number {
  const clean = (query || '').trim().toLowerCase();
  if (!clean) return 1;
  const title = (note.title || '').toLowerCase();
  const content = (note.content || '').toLowerCase();
  if (title === clean) return 100;
  if (title.includes(clean)) return 60;
  if (content.includes(clean)) return 35;

  const tokens = clean.split(/\s+/).filter((t) => t.length >= 2);
  if (tokens.length === 0) return 0;
  let score = 0;
  for (const tok of tokens) {
    if (title.includes(tok)) score += 20;
    else if (content.includes(tok)) score += 10;
  }
  return score;
}

/**
 * Decides whether a spoken Excel instruction should be sent to the full Gemini AI
 * spreadsheet assistant (for complex row/column/formula/delete/sort/bulk commands)
 * vs. handled instantaneously by local coordinate dictation.
 */
export function shouldUseAiForVoiceExcelCommand(transcript: string): boolean {
  const clean = (transcript || '').trim();
  if (!clean) return false;
  // Simple explicit single cell coordinate like "A1 500" or "B2 එකට කමල්" can run locally & instantly
  if (
    /^(?:cell\s+|කොටුව\s*)?[A-Za-z]{1,2}\d{1,4}\s*(?:එකට|ට|to|=|:)?\s+[^\s,;]{1,24}(?:\s*(?:දාන්න|ලියන්න))?$/i.test(
      clean
    )
  ) {
    return false;
  }

  // Complex row/col/delete/percentage/formula/sort/replace/lookup commands -> Gemini AI!
  return /(?:delete|remove|drop|insert|sort|filter|sum|total|average|avg|percent|%|multiply|divide|increase|decrease|rename|clear|replace|change\s+all|column|col\b|formula|sheet|where|all\s+rows|above|below|under|මකන්න|මකා|අයින්|ඉවත්|වෙනස්|වැඩි\s*කර|අඩු\s*කර|එකතුව|මුළු|සාමාන්‍යය|පිළිවෙල|sort|තීරුව|තීරු|පේළිය|පේළි|සියල්ල|හැම|ගණනය|ප්‍රතිශත|%|sheet|ගුණ|බෙද)/i.test(
    clean
  );
}
