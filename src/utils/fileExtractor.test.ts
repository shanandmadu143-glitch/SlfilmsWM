import test from 'node:test';
import assert from 'node:assert/strict';
import * as XLSX from 'xlsx';
import {
  extractRepairTipsBlock,
  inferVideoMimeType,
  isAudioFile,
  isSpreadsheetFile,
  isTextCodeFile,
  isVideoFile,
  parseSpreadsheetBuffer,
} from './fileExtractor';

test('recognizes broad web app source files including Svelte, Vue, Prisma, GraphQL, and Dockerfile', () => {
  assert.equal(isTextCodeFile('src/App.tsx'), true);
  assert.equal(isTextCodeFile('components/Nav.vue'), true);
  assert.equal(isTextCodeFile('routes/+page.svelte'), true);
  assert.equal(isTextCodeFile('prisma/schema.prisma'), true);
  assert.equal(isTextCodeFile('schema.graphql'), true);
  assert.equal(isTextCodeFile('Dockerfile'), true);
  assert.equal(isTextCodeFile('.htaccess'), true);
  assert.equal(isTextCodeFile('clip.mp4'), false);
});

test('recognizes spreadsheet, video, and audio extensions accurately', () => {
  assert.equal(isSpreadsheetFile('sales-2026.xlsx'), true);
  assert.equal(isSpreadsheetFile('inventory.xls'), true);
  assert.equal(isSpreadsheetFile('budget.ods'), true);
  assert.equal(isSpreadsheetFile('index.html'), false);

  assert.equal(isVideoFile('demo.mp4'), true);
  assert.equal(isVideoFile('clip.mov'), true);
  assert.equal(isVideoFile('voice.webm', 'audio/webm'), false);
  assert.equal(inferVideoMimeType('screen.mov'), 'video/quicktime');

  assert.equal(isAudioFile('voice.mp3'), true);
  assert.equal(isAudioFile('recording.wav'), true);
  assert.equal(isAudioFile('demo.mp4'), false);
});

test('parseSpreadsheetBuffer extracts multi-sheet Excel rows into structured summary text', () => {
  const wb = XLSX.utils.book_new();
  const salesSheet = XLSX.utils.aoa_to_sheet([
    ['Item', 'Qty', 'Total_LKR'],
    ['Tea Packet', 10, 4500],
    ['Sugar 1kg', 4, 1400],
  ]);
  const staffSheet = XLSX.utils.aoa_to_sheet([
    ['Name', 'Role'],
    ['Kasun', 'Manager'],
  ]);
  XLSX.utils.book_append_sheet(wb, salesSheet, 'Sales');
  XLSX.utils.book_append_sheet(wb, staffSheet, 'Staff');

  const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
  const parsed = parseSpreadsheetBuffer(new Uint8Array(buf), 'shop-data.xlsx');

  assert.deepEqual(parsed.sheetNames, ['Sales', 'Staff']);
  assert.equal(parsed.totalRows, 5);
  assert.match(parsed.summaryText, /Sheet: Sales/);
  assert.match(parsed.summaryText, /Tea Packet \| 10 \| 4500/);
  assert.match(parsed.summaryText, /Sheet: Staff/);
  assert.match(parsed.summaryText, /Kasun \| Manager/);
});

test('extractRepairTipsBlock parses repair/upgrade bullets and cleans raw text', () => {
  const raw = `ඔබේ වෙබ් අඩවිය සූදානම්!
<!-- REPAIR_TIPS_START -->
- Add mobile responsive drawer menu
- Improve color contrast on buttons
- Connect form validation feedback
<!-- REPAIR_TIPS_END -->`;

  const res = extractRepairTipsBlock(raw);
  assert.equal(res.cleanedText, 'ඔබේ වෙබ් අඩවිය සූදානම්!');
  assert.deepEqual(res.suggestions, [
    'Add mobile responsive drawer menu',
    'Improve color contrast on buttons',
    'Connect form validation feedback',
  ]);
});
