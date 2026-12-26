import * as XLSX from 'xlsx';

export type SpreadsheetCell = string | number | boolean | null;

export interface SpreadsheetSheetData {
  name: string;
  rows: SpreadsheetCell[][];
}

export interface SavedXlsxFile {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  sheetNames: string[];
  totalRows: number;
  sheets: SpreadsheetSheetData[];
  summaryText: string;
  createdAtMs: number;
  updatedAtMs: number;
}

const MAX_SHEETS = 20;
const MAX_ROWS_PER_SHEET = 2000;
const MAX_COLS_PER_ROW = 50;

export function columnIndexToLetter(index: number): string {
  let n = index;
  let result = '';
  while (n >= 0) {
    result = String.fromCharCode((n % 26) + 65) + result;
    n = Math.floor(n / 26) - 1;
  }
  return result || 'A';
}

export function normalizeCellValue(raw: unknown): SpreadsheetCell {
  if (raw === null || raw === undefined) return '';
  if (raw instanceof Date) {
    if (Number.isNaN(raw.getTime())) return '';
    return raw.toISOString().slice(0, 10);
  }
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? raw : '';
  }
  if (typeof raw === 'boolean') return raw;
  return String(raw).trim();
}

export function sanitizeSheetsPayload(rawSheets: unknown): SpreadsheetSheetData[] {
  if (!Array.isArray(rawSheets)) return [];
  const result: SpreadsheetSheetData[] = [];
  for (const rawSheet of rawSheets.slice(0, MAX_SHEETS)) {
    if (!rawSheet || typeof rawSheet !== 'object') continue;
    const rec = rawSheet as { name?: unknown; rows?: unknown };
    const name =
      typeof rec.name === 'string' && rec.name.trim()
        ? rec.name.trim().slice(0, 31)
        : `Sheet${result.length + 1}`;
    const rawRows = Array.isArray(rec.rows) ? rec.rows : [];
    const rows: SpreadsheetCell[][] = [];
    for (const row of rawRows.slice(0, MAX_ROWS_PER_SHEET)) {
      if (!Array.isArray(row)) continue;
      const cells = row.slice(0, MAX_COLS_PER_ROW).map(normalizeCellValue);
      rows.push(cells);
    }
    result.push({ name, rows });
  }
  return result;
}

export function countTotalRows(sheets: SpreadsheetSheetData[]): number {
  return sheets.reduce((acc, sheet) => acc + sheet.rows.length, 0);
}

/**
 * Formats structured workbook sheets into a compact, exact AI-readable table
 * preserving sheet names, row numbers, and column letters for accurate Q&A.
 */
export function buildSummaryFromSheets(
  sheets: SpreadsheetSheetData[],
  fileName: string,
  maxChars = 48_000
): string {
  const sheetNames = sheets.map((s) => s.name);
  const sections: string[] = [
    `[Excel / Spreadsheet Workbook: ${fileName} | Sheets (${sheetNames.length}): ${sheetNames.join(', ')}]`,
  ];
  let usedChars = sections[0].length;

  for (const sheet of sheets.slice(0, MAX_SHEETS)) {
    const maxCols = sheet.rows.reduce((m, r) => Math.max(m, r.length), 0);
    const colGuide =
      maxCols > 0
        ? ` | Columns: ${Array.from({ length: Math.min(maxCols, 30) }, (_, i) => columnIndexToLetter(i)).join(', ')}`
        : '';
    const header = `\n### Sheet: ${sheet.name} (${sheet.rows.length} rows${colGuide})`;
    if (usedChars + header.length > maxChars) break;
    sections.push(header);
    usedChars += header.length;

    const maxRowsToEmit = Math.min(sheet.rows.length, 500);
    for (let r = 0; r < maxRowsToEmit; r += 1) {
      const cells = sheet.rows[r].slice(0, 35).map((cell) => {
        const str = String(cell ?? '')
          .replace(/\r?\n+/g, ' ')
          .replace(/\|/g, '/')
          .trim();
        return str.slice(0, 140);
      });
      const rowLine = `R${r + 1}: ${cells.join(' | ')}`;
      if (usedChars + rowLine.length + 1 > maxChars) {
        sections.push('...(additional rows omitted to fit prompt size)');
        usedChars = maxChars;
        break;
      }
      sections.push(rowLine);
      usedChars += rowLine.length + 1;
    }

    if (sheet.rows.length > maxRowsToEmit && usedChars < maxChars) {
      sections.push(`...(${sheet.rows.length - maxRowsToEmit} more rows in sheet "${sheet.name}")`);
    }
  }

  return sections.join('\n');
}

/**
 * Extracts ALL structured sheets + AI summary table from an Excel/ODS binary buffer.
 */
export function extractWorkbookFromBuffer(
  buffer: ArrayBuffer | Uint8Array,
  fileName: string,
  maxSummaryChars = 48_000
): {
  sheetNames: string[];
  totalRows: number;
  sheets: SpreadsheetSheetData[];
  summaryText: string;
} {
  const workbook = XLSX.read(buffer, { type: 'array', cellDates: true });
  const rawSheetNames = workbook.SheetNames ?? [];
  const sheets: SpreadsheetSheetData[] = [];

  for (const name of rawSheetNames.slice(0, MAX_SHEETS)) {
    const ws = workbook.Sheets[name];
    if (!ws) continue;
    const rawRows = XLSX.utils.sheet_to_json<unknown[]>(ws, {
      header: 1,
      defval: '',
      blankrows: false,
    });
    const rows = rawRows
      .slice(0, MAX_ROWS_PER_SHEET)
      .map((row) =>
        Array.isArray(row) ? row.slice(0, MAX_COLS_PER_ROW).map(normalizeCellValue) : []
      );
    sheets.push({ name, rows });
  }

  const sheetNames = sheets.map((s) => s.name);
  const totalRows = countTotalRows(sheets);
  const summaryText = buildSummaryFromSheets(sheets, fileName, maxSummaryChars);
  return { sheetNames, totalRows, sheets, summaryText };
}

/**
 * Rebuilds a real downloadable .xlsx binary buffer from structured sheets.
 */
export function buildXlsxBytesFromSheets(sheets: SpreadsheetSheetData[]): Uint8Array {
  const wb = XLSX.utils.book_new();
  const safeSheets = sheets.length > 0 ? sheets : [{ name: 'Sheet1', rows: [] }];
  const usedNames = new Set<string>();

  for (let i = 0; i < safeSheets.length; i += 1) {
    const sheet = safeSheets[i];
    let baseName = (sheet.name || `Sheet${i + 1}`)
      .replace(/[\\/?*[\]:]/g, ' ')
      .trim()
      .slice(0, 31);
    if (!baseName) baseName = `Sheet${i + 1}`;
    let finalName = baseName;
    let suffix = 2;
    while (usedNames.has(finalName.toLowerCase())) {
      const tail = ` ${suffix}`;
      finalName = `${baseName.slice(0, 31 - tail.length)}${tail}`;
      suffix += 1;
    }
    usedNames.add(finalName.toLowerCase());

    const ws = XLSX.utils.aoa_to_sheet(sheet.rows);
    XLSX.utils.book_append_sheet(wb, ws, finalName);
  }

  const out = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer | Uint8Array;
  return out instanceof Uint8Array ? out : new Uint8Array(out);
}

export function triggerXlsxDownload(sheets: SpreadsheetSheetData[], fileName: string): void {
  const bytes = buildXlsxBytesFromSheets(sheets);
  const safeName = fileName.toLowerCase().endsWith('.xlsx')
    ? fileName
    : `${fileName.replace(/\.[^.]+$/, '') || 'spreadsheet'}.xlsx`;
  const blob = new Blob([bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = safeName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function estimateBytesFromSheets(sheets: SpreadsheetSheetData[]): number {
  try {
    return new Blob([JSON.stringify(sheets)]).size;
  } catch {
    return JSON.stringify(sheets).length;
  }
}

/**
 * Returns true ONLY when the user explicitly requests downloading/exporting an .xlsx file.
 */
export function isXlsxDownloadIntent(prompt: string): boolean {
  const trimmed = (prompt ?? '').trim();
  if (!trimmed) return false;
  const asksDownload =
    /\b(download|export|save\s+as\s+xlsx|give\s+me\s+(?:the\s+)?(?:xlsx|excel|file|sheet)\s*(?:to\s*)?download)\b/i.test(
      trimmed
    ) ||
    /(?:ඩවුන්ලෝඩ්|download\s*කර|බාගන්න|බාගත\s*කර|export\s*කර)/i.test(trimmed);
  if (!asksDownload) return false;
  // Don't intercept if they are simultaneously asking to edit data first (e.g., "update X and download")
  const hasEditVerb =
    /\b(change|edit|modify|update|add\s+(?:a\s+)?(?:new\s+)?(?:row|col|column|sheet|entry|item|value)|delete\s+(?:a\s+)?(?:row|col|column|sheet|entry|item)|remove\s+(?:a\s+)?(?:row|col|column|sheet|entry|item)|replace|set\s+[a-z0-9]+|rename|sort)\b/i.test(
      trimmed
    ) ||
    /(?:වෙනස්\s*කර|වෙනස්කම්\s*කර|එකතු\s*කර|මකන්න|මකා|අයින්\s*කර|ඉවත්\s*කර|සංස්කරණ|ලෙස\s*කර|(?:\d|["'])\s*(?:කරලා|කර|කොට)|(?:update|edit|change|add|delete|remove)\s*කර)/i.test(
      trimmed
    );
  return !hasEditVerb;
}

/**
 * Returns true when the user wants the AI to modify/update/add/delete/calculate cells
 * inside the active .xlsx workbook (NOT build an unrelated website).
 */
export function isXlsxEditIntent(prompt: string): boolean {
  const trimmed = (prompt ?? '').trim();
  if (!trimmed) return false;
  const asksWebsiteBuild =
    /\b(build|create|make)\s+(?:a|an|me\s+a)?\s*(?:website|web\s*site|web\s*app|webapp|dashboard|landing\s*page|html\s*page|app)\b/i.test(
      trimmed
    ) || /(?:වෙබ්\s*අඩවියක්|වෙබ්\s*ඇප්\s*එකක්|dashboard\s*එකක්\s*හදන්න)/i.test(trimmed);
  if (asksWebsiteBuild) return false;

  const hasEnglishEdit =
    /\b(edit|update|change|modify|replace|set|add\s+(?:a\s+)?(?:new\s+)?(?:row|rows|column|columns|col|sheet|entry|record|item|total|sum|formula|data|value)|delete\s+(?:a\s+)?(?:row|rows|column|columns|col|sheet|entry|record|item)|remove\s+(?:a\s+)?(?:row|rows|column|columns|col|sheet|entry|record|item)|insert|append|rename|fix|correct|sort|calculate\s+and\s+(?:save|add|put|write)|put\s+the\s+total|fill|clear\s+(?:row|cell|column)|increase|decrease)\b/i.test(
      trimmed
    );

  const hasSinhalaEdit =
    /(?:වෙනස්\s*කර|වෙනස්කම්\s*කර|update\s*කර|edit\s*කර|change\s*කර|add\s*කර|එකතු\s*කර|අලුත්\s*(?:row|පේළි|column|තීරු|දත්ත)|මකන්න|මකා\s*දම|ඉවත්\s*කර|අයින්\s*කර|delete\s*කර|remove\s*කර|හරිගස්ස|නිවැරදි\s*කර|sort\s*කර|පිළිවෙලට\s*හද|දාන්න|ලියන්න|save\s*කර|ගණනය\s*කරලා\s*(?:දාන්න|save|එකතු)|ලෙස\s*කර|(?:\d|["'])\s*(?:කරලා|කර|කොට))/i.test(
      trimmed
    );

  return hasEnglishEdit || hasSinhalaEdit;
}

/**
 * Returns true when the user is asking a factual question about the active .xlsx workbook's data.
 */
export function isXlsxQuestionIntent(prompt: string): boolean {
  const trimmed = (prompt ?? '').trim();
  if (!trimmed) return false;
  if (isXlsxEditIntent(trimmed) || isXlsxDownloadIntent(trimmed)) return false;

  const asksWebsiteBuild =
    /\b(build|create|make)\s+(?:a|an|me\s+a)?\s*(?:website|web\s*site|web\s*app|webapp|dashboard|landing\s*page|html\s*page|app)\b/i.test(
      trimmed
    ) || /(?:වෙබ්\s*අඩවියක්|වෙබ්\s*ඇප්\s*එකක්|dashboard\s*එකක්\s*හදන්න)/i.test(trimmed);
  if (asksWebsiteBuild) return false;

  return (
    trimmed.includes('?') ||
    /\b(what|which|who|where|when|how\s+many|how\s+much|total|sum|average|avg|count|min|max|highest|lowest|find|search|lookup|list|show|read|tell\s+me|explain|summarize|summary|check|rows?|columns?|sheet|cell|value|price|amount|name|details|data|xlsx|excel)\b/i.test(
      trimmed
    ) ||
    /(?:කීයද|කීයක්ද|මොනවද|මොකද්ද|මොකක්ද|කවුද|කොහෙද|කවදද|කියන්න|පෙන්වන්න|හොයන්න|විස්තර|තියෙන්නේ|තියෙන|දත්ත|ගණන|එකතුව|මුළු|වැඩිම|අඩුම|සාමාන්‍යය|sheet|row|column|xlsx|excel|එක්සෙල්|ෆයිල්\s*එකේ|ගොනුවේ)/i.test(
      trimmed
    )
  );
}

export interface VoiceExcelCellEdit {
  row: number; // 0-indexed
  col: number; // 0-indexed
  value: string | number;
  label: string; // e.g., "A1 = 500"
}

export function columnLetterToIndex(colLetters: string): number {
  const clean = (colLetters || '').trim().toUpperCase();
  if (!/^[A-Z]+$/.test(clean)) return 0;
  let index = 0;
  for (let i = 0; i < clean.length; i += 1) {
    index = index * 26 + (clean.charCodeAt(i) - 64);
  }
  return Math.max(0, index - 1);
}

function parseScalarCellValue(raw: string): string | number {
  const cleaned = raw.trim().replace(/^["']|["']$/g, '').trim();
  if (!cleaned) return '';
  const numCandidate = cleaned.replace(/,/g, '');
  if (/^-?\d+(?:\.\d+)?$/.test(numCandidate)) {
    const n = Number(numCandidate);
    if (Number.isFinite(n)) return n;
  }
  return cleaned;
}

/**
 * Parses spoken Sinhala/Singlish/English dictation into concrete cell edits for an Excel sheet.
 * Supports:
 * 1. Explicit cell coordinates: "A1 එකට 500", "B2 සඳුන්", "C3 = 1250", "A1 ට කමල් දාන්න"
 * 2. Comma/semicolon separated row entry: "කමල්, 1500, 2000" -> next empty row
 * 3. Natural label + trailing number pair: "කමල් 1500" / "සීනි 450" -> next empty row (col 0 & col 1)
 * 4. Single value -> writes into the currently selected activeCell (fallback next row col 0)
 */
export function parseSinhalaVoiceToExcelEdits(
  transcript: string,
  sheet: SpreadsheetSheetData,
  activeCell?: { row: number; col: number } | null
): VoiceExcelCellEdit[] {
  const trimmed = (transcript ?? '').replace(/[.!।]+$/, '').trim();
  if (!trimmed) return [];

  // 1) Explicit cell reference (e.g., "A1 එකට 500", "B2 සඳුන්", "C3 = 1200", "cell D4 900")
  const explicitMatch = trimmed.match(
    /^(?:cell\s+|කොටුව\s*)?([A-Za-z]{1,2})(\d{1,4})\s*(?:එකට|ට|to|=|:|is|ලෙස)?\s+([\s\S]+?)(?:\s*(?:දාන්න|ලියන්න|save\s*කරන්න|වෙනස්\s*කරන්න|කරන්න|දමන්න))?$/i
  );
  if (explicitMatch?.[1] && explicitMatch?.[2] && explicitMatch?.[3]) {
    const col = columnLetterToIndex(explicitMatch[1]);
    const row = Math.max(0, Number(explicitMatch[2]) - 1);
    if (col < MAX_COLS_PER_ROW && row < MAX_ROWS_PER_SHEET) {
      const value = parseScalarCellValue(explicitMatch[3]);
      const coord = `${columnIndexToLetter(col)}${row + 1}`;
      return [{ row, col, value, label: `${coord} = ${String(value)}` }];
    }
  }

  // Find next empty row (append after last non-empty row)
  let nextRowIdx = sheet.rows.length;
  for (let r = sheet.rows.length - 1; r >= 0; r -= 1) {
    const hasData = (sheet.rows[r] ?? []).some((c) => String(c ?? '').trim() !== '');
    if (hasData) {
      nextRowIdx = r + 1;
      break;
    }
    if (r === 0) nextRowIdx = 0;
  }

  // 2) Comma/semicolon separated row values: "කමල්, 1500, 2000"
  if (trimmed.includes(',') || trimmed.includes(';')) {
    const parts = trimmed
      .split(/[,;]+/)
      .map((p) => p.replace(/\s*(?:දාන්න|ලියන්න|එකතු\s*කරන්න)$/i, '').trim())
      .filter(Boolean);
    if (parts.length >= 2) {
      return parts.slice(0, MAX_COLS_PER_ROW).map((part, col) => {
        const value = parseScalarCellValue(part);
        const coord = `${columnIndexToLetter(col)}${nextRowIdx + 1}`;
        return { row: nextRowIdx, col, value, label: `${coord} = ${String(value)}` };
      });
    }
  }

  // 3) Natural label + trailing number pair: "කමල් 1500" or "සීනි රුපියල් 450"
  const pairMatch = trimmed.match(
    /^([\s\S]+?)\s+(?:රුපියල්|rs\.?|lkr)?\s*(-?\d[\d,]*(?:\.\d+)?)(?:\s*(?:දාන්න|ලියන්න|එකතු\s*කරන්න|ක්))?$/i
  );
  if (pairMatch?.[1] && pairMatch?.[2]) {
    const labelText = pairMatch[1].replace(/[\s:=-]+$/, '').trim();
    const numValue = parseScalarCellValue(pairMatch[2]);
    if (labelText && !/^[A-Za-z]{1,2}\d+$/.test(labelText) && typeof numValue === 'number') {
      return [
        {
          row: nextRowIdx,
          col: 0,
          value: labelText,
          label: `A${nextRowIdx + 1} = ${labelText}`,
        },
        {
          row: nextRowIdx,
          col: 1,
          value: numValue,
          label: `B${nextRowIdx + 1} = ${numValue}`,
        },
      ];
    }
  }

  // 4) Single spoken value -> active selected cell (or nextRowIdx col 0)
  const cleanSingle = trimmed
    .replace(/\s*(?:දාන්න|ලියන්න|save\s*කරන්න|වෙනස්\s*කරන්න)$/i, '')
    .trim();
  const value = parseScalarCellValue(cleanSingle);
  const targetRow = activeCell ? Math.max(0, Math.min(MAX_ROWS_PER_SHEET - 1, activeCell.row)) : nextRowIdx;
  const targetCol = activeCell ? Math.max(0, Math.min(MAX_COLS_PER_ROW - 1, activeCell.col)) : 0;
  const coord = `${columnIndexToLetter(targetCol)}${targetRow + 1}`;
  return [{ row: targetRow, col: targetCol, value, label: `${coord} = ${String(value)}` }];
}
