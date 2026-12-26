import assert from 'node:assert/strict';
import test from 'node:test';
import {
  USER_STORAGE_QUOTA_BYTES,
  canUploadWithinQuota,
  computeStorageQuota,
  formatStorageBytes,
  getStorageFolderCategory,
  groupStorageFilesByFolder,
  isValidFormatFolderName,
  mergeStorageFiles,
  resolveFormatFolderName,
  sanitizeStorageFileName,
  sanitizeStorageOwnerKey,
} from './storageHelpers.ts';

test('resolveFormatFolderName groups equivalent extensions and MIME types consistently', () => {
  assert.equal(resolveFormatFolderName('holiday.jpeg'), 'JPG');
  assert.equal(resolveFormatFolderName('selfie.JPG'), 'JPG');
  assert.equal(resolveFormatFolderName('logo.png'), 'PNG');
  assert.equal(resolveFormatFolderName('invoice.pdf'), 'PDF');
  assert.equal(resolveFormatFolderName('sales.xlsx'), 'XLSX');
  assert.equal(resolveFormatFolderName('clip.mp4'), 'MP4');
  assert.equal(resolveFormatFolderName('voice.mp3'), 'MP3');
  assert.equal(resolveFormatFolderName('readme.markdown'), 'MD');
  assert.equal(resolveFormatFolderName('index.htm'), 'HTML');
  assert.equal(resolveFormatFolderName('photo', 'image/png'), 'PNG');
  assert.equal(resolveFormatFolderName('doc', 'application/pdf'), 'PDF');
  assert.equal(resolveFormatFolderName('blob', 'application/octet-stream'), 'FILES');
});

test('isValidFormatFolderName allows clean uppercase format labels only', () => {
  assert.equal(isValidFormatFolderName('PNG'), true);
  assert.equal(isValidFormatFolderName('XLSX'), true);
  assert.equal(isValidFormatFolderName('7Z'), true);
  assert.equal(isValidFormatFolderName('../etc'), false);
  assert.equal(isValidFormatFolderName('lowercase'), false);
  assert.equal(isValidFormatFolderName(''), false);
});

test('getStorageFolderCategory maps folders to visual categories', () => {
  assert.equal(getStorageFolderCategory('JPG'), 'image');
  assert.equal(getStorageFolderCategory('PNG'), 'image');
  assert.equal(getStorageFolderCategory('XLSX'), 'spreadsheet');
  assert.equal(getStorageFolderCategory('PDF'), 'pdf');
  assert.equal(getStorageFolderCategory('MP4'), 'video');
  assert.equal(getStorageFolderCategory('MP3'), 'audio');
  assert.equal(getStorageFolderCategory('ZIP'), 'archive');
  assert.equal(getStorageFolderCategory('TXT'), 'text');
  assert.equal(getStorageFolderCategory('BIN'), 'other');
});

test('sanitizeStorageFileName strips directory traversal and unsafe characters', () => {
  assert.equal(sanitizeStorageFileName('../../secret/my:file?.pdf'), 'my_file_.pdf');
  assert.equal(sanitizeStorageFileName('  report   2026.xlsx '), 'report 2026.xlsx');
});

test('formatStorageBytes renders human-readable sizes including GB', () => {
  assert.equal(formatStorageBytes(0), '0 B');
  assert.equal(formatStorageBytes(512), '512 B');
  assert.equal(formatStorageBytes(2048), '2.0 KB');
  assert.equal(formatStorageBytes(1024 * 1024 * 2.5), '2.50 MB');
  assert.equal(formatStorageBytes(USER_STORAGE_QUOTA_BYTES), '1.00 GB');
});

test('sanitizeStorageOwnerKey enforces safe per-account storage namespaces', () => {
  assert.equal(sanitizeStorageOwnerKey(null), 'guest');
  assert.equal(sanitizeStorageOwnerKey('   '), 'guest');
  assert.equal(sanitizeStorageOwnerKey('user_abc-123'), 'user_abc-123');
  assert.equal(sanitizeStorageOwnerKey('../other/user:id'), 'otheruserid');
});

test('computeStorageQuota and canUploadWithinQuota enforce 1 GB per-account limit', () => {
  const halfGb = USER_STORAGE_QUOTA_BYTES / 2;
  const nearFull = USER_STORAGE_QUOTA_BYTES * 0.85;
  const q1 = computeStorageQuota([{ size: halfGb }]);
  assert.equal(q1.usedBytes, halfGb);
  assert.equal(q1.remainingBytes, halfGb);
  assert.equal(q1.percentUsed, 50);
  assert.equal(q1.isNearFull, false);
  assert.equal(q1.isFull, false);

  const q2 = computeStorageQuota([{ size: nearFull }]);
  assert.equal(q2.isNearFull, true);
  assert.equal(q2.isFull, false);

  assert.equal(canUploadWithinQuota(halfGb, halfGb), true);
  assert.equal(canUploadWithinQuota(halfGb, halfGb + 1), false);
  assert.equal(canUploadWithinQuota(USER_STORAGE_QUOTA_BYTES, 1), false);
});

test('mergeStorageFiles deduplicates local and Drive entries sharing driveFileId', () => {
  const local = [
    { id: 'loc-1', name: 'a.png', folderName: 'PNG', size: 100, updatedAtMs: 10, driveFileId: 'drive123456' },
    { id: 'loc-2', name: 'b.pdf', folderName: 'PDF', size: 200, updatedAtMs: 30 },
  ];
  const drive = [
    { id: 'drive-drive123456', name: 'a.png', folderName: 'PNG', size: 100, updatedAtMs: 20, driveFileId: 'drive123456' },
  ];
  const merged = mergeStorageFiles(local, drive);
  assert.equal(merged.length, 2);
  assert.equal(merged[0].id, 'loc-2');
  assert.equal(merged[1].driveFileId, 'drive123456');
  assert.equal(merged[1].updatedAtMs, 20);
});

test('groupStorageFilesByFolder puts same-format files into the same folder', () => {
  const groups = groupStorageFilesByFolder([
    { id: '1', name: 'one.png', folderName: 'PNG', size: 100, updatedAtMs: 10 },
    { id: '2', name: 'two.png', folderName: 'PNG', size: 300, updatedAtMs: 50 },
    { id: '3', name: 'doc.pdf', folderName: 'PDF', size: 500, updatedAtMs: 25 },
  ]);
  assert.equal(groups.length, 2);
  assert.equal(groups[0].folderName, 'PNG');
  assert.equal(groups[0].count, 2);
  assert.equal(groups[0].totalBytes, 400);
  assert.equal(groups[1].folderName, 'PDF');
  assert.equal(groups[1].count, 1);
});
