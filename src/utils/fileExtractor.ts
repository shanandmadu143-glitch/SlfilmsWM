import * as XLSX from 'xlsx';

export const TEXT_CODE_EXT_RX =
  /\.(html?|css|scss|sass|less|js|mjs|cjs|ts|tsx|jsx|vue|svelte|astro|json|svg|txt|md|markdown|csv|tsv|xml|yml|yaml|toml|env|ini|conf|log|sql|prisma|graphql|gql|php|py|rb|java|kt|go|rs|c|cpp|h|sh|bat|ps1|htaccess)$/i;

export const TEXT_CODE_BASENAME_RX =
  /^(dockerfile|makefile|procfile|\.gitignore|\.gitattributes|\.env(\.[a-z0-9_-]+)?|\.htaccess|robots\.txt)$/i;

export const SPREADSHEET_EXT_RX = /\.(xlsx|xls|xlsm|xlsb|ods)$/i;

export const VIDEO_EXT_RX = /\.(mp4|webm|mov|m4v|avi|mkv|mpeg|mpg|3gp|ogv)$/i;

export const AUDIO_EXT_RX = /\.(mp3|wav|ogg|webm|m4a|aac|flac|opus|3gpp)$/i;

export const RASTER_IMAGE_EXT_RX = /\.(png|jpe?g|webp|gif|bmp|avif|heic|heif)$/i;

export function isTextCodeFile(fileName: string, mimeType = ''): boolean {
  const lowerMime = mimeType.toLowerCase();
  const baseName = fileName.split('/').pop() || fileName;
  if (
    lowerMime.startsWith('text/') ||
    lowerMime === 'application/json' ||
    lowerMime === 'application/javascript' ||
    lowerMime === 'application/typescript' ||
    lowerMime === 'application/xml' ||
    lowerMime === 'image/svg+xml'
  ) {
    return true;
  }
  return TEXT_CODE_EXT_RX.test(fileName) || TEXT_CODE_BASENAME_RX.test(baseName);
}

export function isSpreadsheetFile(fileName: string, mimeType = ''): boolean {
  const lowerMime = mimeType.toLowerCase();
  if (
    lowerMime.includes('spreadsheetml') ||
    lowerMime.includes('ms-excel') ||
    lowerMime.includes('opendocument.spreadsheet')
  ) {
    return true;
  }
  return SPREADSHEET_EXT_RX.test(fileName);
}

export function isVideoFile(fileName: string, mimeType = ''): boolean {
  const lowerMime = mimeType.toLowerCase();
  if (lowerMime.startsWith('video/')) return true;
  // Note: .webm can be audio or video; only treat as video by extension if mime isn't audio/
  if (/\.webm$/i.test(fileName) && lowerMime.startsWith('audio/')) return false;
  return VIDEO_EXT_RX.test(fileName);
}

export function isAudioFile(fileName: string, mimeType = ''): boolean {
  const lowerMime = mimeType.toLowerCase();
  if (lowerMime.startsWith('audio/')) return true;
  if (/\.webm$/i.test(fileName)) return false;
  return AUDIO_EXT_RX.test(fileName);
}

export function isPdfFile(fileName: string, mimeType = ''): boolean {
  return mimeType.toLowerCase() === 'application/pdf' || /\.pdf$/i.test(fileName);
}

export function isRasterImageFile(fileName: string, mimeType = ''): boolean {
  const lowerMime = mimeType.toLowerCase();
  if (lowerMime === 'image/svg+xml') return false;
  if (lowerMime.startsWith('image/')) return true;
  return RASTER_IMAGE_EXT_RX.test(fileName);
}

export function inferVideoMimeType(fileName: string, mimeType = ''): string {
  const clean = mimeType.split(';')[0].trim().toLowerCase();
  if (clean.startsWith('video/')) return clean;
  if (/\.webm$/i.test(fileName)) return 'video/webm';
  if (/\.mov$/i.test(fileName)) return 'video/quicktime';
  if (/\.avi$/i.test(fileName)) return 'video/x-msvideo';
  if (/\.mkv$/i.test(fileName)) return 'video/x-matroska';
  if (/\.3gp$/i.test(fileName)) return 'video/3gpp';
  if (/\.mpe?g$/i.test(fileName)) return 'video/mpeg';
  return 'video/mp4';
}

export function inferAudioMimeType(fileName: string, mimeType = ''): string {
  const clean = mimeType.split(';')[0].trim().toLowerCase();
  if (clean.startsWith('audio/')) return clean;
  if (/\.wav$/i.test(fileName)) return 'audio/wav';
  if (/\.ogg$/i.test(fileName)) return 'audio/ogg';
  if (/\.m4a$/i.test(fileName)) return 'audio/mp4';
  if (/\.aac$/i.test(fileName)) return 'audio/aac';
  if (/\.flac$/i.test(fileName)) return 'audio/flac';
  if (/\.webm$/i.test(fileName)) return 'audio/webm';
  return 'audio/mpeg';
}

export function inferImageMimeType(fileName: string, mimeType = ''): string {
  const clean = mimeType.split(';')[0].trim().toLowerCase();
  if (clean === 'image/jpg') return 'image/jpeg';
  if (clean.startsWith('image/')) return clean;
  if (/\.jpe?g$/i.test(fileName)) return 'image/jpeg';
  if (/\.webp$/i.test(fileName)) return 'image/webp';
  if (/\.gif$/i.test(fileName)) return 'image/gif';
  return 'image/png';
}

export interface ParsedSpreadsheetResult {
  sheetNames: string[];
  totalRows: number;
  summaryText: string;
}

/**
 * Parses an Excel/ODS spreadsheet buffer (.xlsx, .xls, .xlsm, .ods) into a compact,
 * AI-friendly readable text bundle containing sheet names, headers, and row tables.
 */
export function parseSpreadsheetBuffer(
  buffer: ArrayBuffer | Uint8Array,
  fileName: string,
  maxChars = 36_000
): ParsedSpreadsheetResult {
  const workbook = XLSX.read(buffer, { type: 'array', cellDates: true });
  const sheetNames = workbook.SheetNames ?? [];
  const sections: string[] = [
    `[Excel / Spreadsheet Workbook: ${fileName} | Sheets (${sheetNames.length}): ${sheetNames.join(', ')}]`,
  ];

  let totalRows = 0;
  let usedChars = sections[0].length;

  for (const name of sheetNames.slice(0, 12)) {
    const sheet = workbook.Sheets[name];
    if (!sheet) continue;

    const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
      header: 1,
      defval: '',
      blankrows: false,
    });
    totalRows += rows.length;

    const header = `\n### Sheet: ${name} (${rows.length} non-empty rows)`;
    if (usedChars + header.length > maxChars) break;
    sections.push(header);
    usedChars += header.length;

    const maxRowsPerSheet = Math.min(rows.length, 160);
    for (let r = 0; r < maxRowsPerSheet; r += 1) {
      const cells = Array.isArray(rows[r])
        ? rows[r].slice(0, 30).map((cell) => {
            if (cell instanceof Date) {
              return cell.toISOString().slice(0, 10);
            }
            const str = String(cell ?? '')
              .replace(/\r?\n+/g, ' ')
              .replace(/\|/g, '/')
              .trim();
            return str.slice(0, 120);
          })
        : [];
      const rowLine = `R${r + 1}: ${cells.join(' | ')}`;
      if (usedChars + rowLine.length + 1 > maxChars) {
        sections.push('...(additional rows truncated for prompt size)');
        usedChars = maxChars;
        break;
      }
      sections.push(rowLine);
      usedChars += rowLine.length + 1;
    }

    if (rows.length > maxRowsPerSheet && usedChars < maxChars) {
      sections.push(`...(${rows.length - maxRowsPerSheet} more rows in sheet "${name}")`);
    }
  }

  return {
    sheetNames,
    totalRows,
    summaryText: sections.join('\n'),
  };
}

/**
 * Extracts optional <!-- REPAIR_TIPS_START --> ... <!-- REPAIR_TIPS_END --> suggestions
 * from generated build text, returning cleaned text + individual suggestion items.
 */
export function extractRepairTipsBlock(rawText: string): {
  cleanedText: string;
  suggestions: string[];
} {
  const text = rawText ?? '';
  const match = text.match(/<!--\s*REPAIR_TIPS_START\s*-->([\s\S]*?)<!--\s*REPAIR_TIPS_END\s*-->/i);
  if (!match) {
    return { cleanedText: text, suggestions: [] };
  }

  const suggestions = match[1]
    .split(/\r?\n/)
    .map((line) => line.replace(/^[-*•\d.)\s]+/, '').trim())
    .filter((line) => line.length >= 6 && line.length <= 220)
    .slice(0, 4);

  const cleanedText = text.replace(match[0], '').trim();
  return { cleanedText, suggestions };
}
