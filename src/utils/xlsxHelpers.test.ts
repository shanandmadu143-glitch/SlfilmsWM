import assert from 'node:assert/strict';
import test from 'node:test';
import * as XLSX from 'xlsx';
import {
  buildSummaryFromSheets,
  buildXlsxBytesFromSheets,
  columnIndexToLetter,
  columnLetterToIndex,
  extractWorkbookFromBuffer,
  isXlsxDownloadIntent,
  isXlsxEditIntent,
  isXlsxQuestionIntent,
  parseSinhalaVoiceToExcelEdits,
} from './xlsxHelpers.ts';

test('columnIndexToLetter maps indices to Excel column letters', () => {
  assert.equal(columnIndexToLetter(0), 'A');
  assert.equal(columnIndexToLetter(25), 'Z');
  assert.equal(columnIndexToLetter(26), 'AA');
  assert.equal(columnIndexToLetter(27), 'AB');
});

test('extractWorkbookFromBuffer and buildXlsxBytesFromSheets roundtrip preserves edits', () => {
  const wb = XLSX.utils.book_new();
  const ws1 = XLSX.utils.aoa_to_sheet([
    ['Item', 'Qty', 'Price'],
    ['Apple', 10, 150],
    ['Mango', 5, 200],
  ]);
  const ws2 = XLSX.utils.aoa_to_sheet([
    ['Month', 'Total'],
    ['Jan', 2500],
  ]);
  XLSX.utils.book_append_sheet(wb, ws1, 'Sales');
  XLSX.utils.book_append_sheet(wb, ws2, 'Summary');

  const initialBytes = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
  const extracted = extractWorkbookFromBuffer(initialBytes, 'shop.xlsx');
  assert.deepEqual(extracted.sheetNames, ['Sales', 'Summary']);
  assert.equal(extracted.totalRows, 5);
  assert.match(extracted.summaryText, /Sheet: Sales/);
  assert.match(extracted.summaryText, /Columns: A, B, C/);
  assert.match(extracted.summaryText, /Apple \| 10 \| 150/);

  // Modify a cell and add a row, rebuild .xlsx, and verify persistence
  const editedSheets = extracted.sheets.map((s) =>
    s.name === 'Sales'
      ? {
          ...s,
          rows: [
            s.rows[0],
            ['Apple', 10, 180],
            s.rows[2],
            ['Orange', 8, 120],
          ],
        }
      : s
  );
  const rebuiltBytes = buildXlsxBytesFromSheets(editedSheets);
  const reExtracted = extractWorkbookFromBuffer(rebuiltBytes, 'shop.xlsx');
  assert.equal(reExtracted.totalRows, 6);
  assert.equal(reExtracted.sheets[0].rows[1][2], 180);
  assert.equal(reExtracted.sheets[0].rows[3][0], 'Orange');
  assert.equal(reExtracted.sheets[1].rows[1][1], 2500);

  const summary = buildSummaryFromSheets(reExtracted.sheets, 'shop.xlsx');
  assert.match(summary, /Orange \| 8 \| 120/);
});

test('isXlsxDownloadIntent triggers only on explicit download requests without edit verbs', () => {
  assert.equal(isXlsxDownloadIntent('xlsx එක download කරන්න'), true);
  assert.equal(isXlsxDownloadIntent('Download the updated excel file'), true);
  assert.equal(isXlsxDownloadIntent('ෆයිල් එක බාගන්න'), true);
  assert.equal(isXlsxDownloadIntent('Apple price එක 200 කරලා download කරන්න'), false);
  assert.equal(isXlsxDownloadIntent('What is the total price?'), false);
});

test('isXlsxEditIntent catches English and Sinhala cell/row edits without hijacking website builds', () => {
  assert.equal(isXlsxEditIntent('Change Apple price to 200'), true);
  assert.equal(isXlsxEditIntent('Apple මිල 200 ලෙස වෙනස් කරන්න'), true);
  assert.equal(isXlsxEditIntent('අලුත් row එකක් එකතු කරන්න'), true);
  assert.equal(isXlsxEditIntent('Row 2 මකන්න'), true);
  assert.equal(isXlsxEditIntent('Add a new column called Discount'), true);
  assert.equal(isXlsxEditIntent('Build a website dashboard from this excel'), false);
  assert.equal(isXlsxEditIntent('What is the price of Apple?'), false);
});

test('isXlsxQuestionIntent catches factual Sinhala and English queries accurately', () => {
  assert.equal(isXlsxQuestionIntent('Apple මිල කීයද?'), true);
  assert.equal(isXlsxQuestionIntent('xlsx file එකේ තියෙන දේවල් කියන්න'), true);
  assert.equal(isXlsxQuestionIntent('What is the total quantity?'), true);
  assert.equal(isXlsxQuestionIntent('How many rows are in Sales sheet?'), true);
  assert.equal(isXlsxQuestionIntent('Change Apple price to 200'), false);
  assert.equal(isXlsxQuestionIntent('download xlsx'), false);
  assert.equal(isXlsxQuestionIntent('Create a dashboard website for this data'), false);
});

test('columnLetterToIndex and parseSinhalaVoiceToExcelEdits support Sinhala dictation into Excel cells', () => {
  assert.equal(columnLetterToIndex('A'), 0);
  assert.equal(columnLetterToIndex('Z'), 25);
  assert.equal(columnLetterToIndex('AA'), 26);

  const sheet = {
    name: 'Sheet1',
    rows: [
      ['නම', 'මුදල'],
      ['නිමල්', 1000],
    ],
  };

  // Explicit cell reference
  const explicit = parseSinhalaVoiceToExcelEdits('A1 එකට 500', sheet);
  assert.equal(explicit.length, 1);
  assert.deepEqual(
    { row: explicit[0].row, col: explicit[0].col, value: explicit[0].value },
    { row: 0, col: 0, value: 500 }
  );

  const explicitStr = parseSinhalaVoiceToExcelEdits('B2 සඳුන් දාන්න', sheet);
  assert.equal(explicitStr[0].row, 1);
  assert.equal(explicitStr[0].col, 1);
  assert.equal(explicitStr[0].value, 'සඳුන්');

  // Comma-separated row -> next row (index 2)
  const commaRow = parseSinhalaVoiceToExcelEdits('කමල්, 1500, 2000', sheet);
  assert.equal(commaRow.length, 3);
  assert.equal(commaRow[0].row, 2);
  assert.equal(commaRow[0].value, 'කමල්');
  assert.equal(commaRow[1].value, 1500);
  assert.equal(commaRow[2].value, 2000);

  // Label + number pair -> next row col A & col B
  const pair = parseSinhalaVoiceToExcelEdits('සීනි රුපියල් 450', sheet);
  assert.equal(pair.length, 2);
  assert.equal(pair[0].row, 2);
  assert.equal(pair[0].value, 'සීනි');
  assert.equal(pair[1].value, 450);

  // Single value into selected active cell
  const active = parseSinhalaVoiceToExcelEdits('750', sheet, { row: 1, col: 1 });
  assert.equal(active.length, 1);
  assert.equal(active[0].row, 1);
  assert.equal(active[0].col, 1);
  assert.equal(active[0].value, 750);
});
