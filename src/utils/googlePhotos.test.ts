import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildDriveImagesQuery,
  extractBearerToken,
  isAllowedDriveThumbnailUrl,
  isValidDriveFileId,
  normalizeDriveImageFile,
} from '../../server/googleDrive.ts';
import { classifyWorkspaceIntent, isGooglePhotosGalleryPrompt } from './codeParser.ts';

test('isGooglePhotosGalleryPrompt matches Google Drive and legacy Google Photos requests without hijacking build prompts', () => {
  assert.equal(isGooglePhotosGalleryPrompt('google drive gallery'), true);
  assert.equal(isGooglePhotosGalleryPrompt('google drive photos'), true);
  assert.equal(isGooglePhotosGalleryPrompt('show my google drive photos'), true);
  assert.equal(isGooglePhotosGalleryPrompt('google drive photo gallery එක පෙන්වන්න'), true);
  assert.equal(isGooglePhotosGalleryPrompt('ගූගල් ඩ්‍රයිව් පින්තූර පෙන්වන්න'), true);
  assert.equal(isGooglePhotosGalleryPrompt('drive gallery එක පෙන්වන්න'), true);
  assert.equal(isGooglePhotosGalleryPrompt('google photo gallery එක පෙන්වන්න'), true);
  assert.equal(isGooglePhotosGalleryPrompt('google photos'), true);

  // Must NOT hijack build/create website prompts
  assert.equal(isGooglePhotosGalleryPrompt('build a google drive photo gallery website'), false);
  assert.equal(isGooglePhotosGalleryPrompt('create a photo gallery web app with html and css'), false);
  assert.equal(isGooglePhotosGalleryPrompt('google drive වගේ වෙබ් අඩවියක් හදන්න'), false);

  assert.equal(classifyWorkspaceIntent('google drive photos එක පෙන්වන්න', false, false), 'google_photos');
  assert.equal(classifyWorkspaceIntent('google photo gallery එක පෙන්වන්න', false, false), 'google_photos');
});

test('isValidDriveFileId strictly allows valid Drive IDs and blocks traversal/injection', () => {
  assert.equal(isValidDriveFileId('1aBcDeFgHiJkLmNoPqRsTuVwXyZ_012-3'), true);
  assert.equal(isValidDriveFileId('../secret'), false);
  assert.equal(isValidDriveFileId('abc?alt=media'), false);
  assert.equal(isValidDriveFileId('short'), false);
  assert.equal(isValidDriveFileId(''), false);
});

test('isAllowedDriveThumbnailUrl permits only HTTPS Google image hosts and blocks SSRF', () => {
  assert.equal(isAllowedDriveThumbnailUrl('https://lh3.googleusercontent.com/drive-storage/abc=s640'), true);
  assert.equal(isAllowedDriveThumbnailUrl('https://lh3.google.com/u/0/d/abc=w640'), true);
  assert.equal(isAllowedDriveThumbnailUrl('https://lh5.ggpht.com/abc'), true);

  assert.equal(isAllowedDriveThumbnailUrl('http://lh3.googleusercontent.com/abc'), false);
  assert.equal(isAllowedDriveThumbnailUrl('https://127.0.0.1/photo.jpg'), false);
  assert.equal(isAllowedDriveThumbnailUrl('https://169.254.169.254/latest/meta-data'), false);
  assert.equal(isAllowedDriveThumbnailUrl('https://googleusercontent.com.evil.com/x'), false);
});

test('buildDriveImagesQuery builds safe folder and escaped search queries', () => {
  assert.equal(buildDriveImagesQuery(), "mimeType contains 'image/' and trashed = false");
  assert.equal(
    buildDriveImagesQuery({ folderId: '1aBcDeFgHiJkLmNo', searchQuery: "O'Reilly beach" }),
    "mimeType contains 'image/' and trashed = false and '1aBcDeFgHiJkLmNo' in parents and name contains 'O\\'Reilly beach'"
  );
  // Invalid folder ID is safely ignored
  assert.equal(
    buildDriveImagesQuery({ folderId: "' or '1'='1" }),
    "mimeType contains 'image/' and trashed = false"
  );
});

test('normalizeDriveImageFile parses Drive file metadata and EXIF cleanly', () => {
  const item = normalizeDriveImageFile({
    id: '1aBcDeFgHiJkLmNoPqRs',
    name: 'sunset.jpg',
    mimeType: 'image/jpeg',
    size: '204800',
    createdTime: '2026-08-12T10:20:00.000Z',
    description: 'Evening view at Galle Fort',
    imageMediaMetadata: {
      width: 4032,
      height: 3024,
      cameraMake: 'Google',
      cameraModel: 'Pixel 9',
      focalLength: 6.9,
      aperture: 1.7,
      isoSpeed: 64,
      exposureTime: 0.004,
    },
  });

  assert.ok(item);
  assert.equal(item?.driveFileId, '1aBcDeFgHiJkLmNoPqRs');
  assert.equal(item?.filename, 'sunset.jpg');
  assert.equal(item?.fileSize, 204800);
  assert.equal(item?.driveDescription, 'Evening view at Galle Fort');
  assert.equal(item?.metadata?.width, 4032);
  assert.equal(item?.metadata?.cameraModel, 'Pixel 9');
  assert.equal(item?.metadata?.exposureTime, '1/250s');

  // Invalid ID rejected
  assert.equal(normalizeDriveImageFile({ id: '../bad', name: 'x.jpg', mimeType: 'image/jpeg' }), null);
});

test('extractBearerToken extracts valid Bearer tokens and rejects malformed headers', () => {
  assert.equal(
    extractBearerToken('Bearer ya29.a0AfH6SMBxValidToken123456'),
    'ya29.a0AfH6SMBxValidToken123456'
  );
  assert.equal(extractBearerToken(undefined), null);
  assert.equal(extractBearerToken('Basic dXNlcjpwYXNz'), null);
  assert.equal(extractBearerToken('Bearer short'), null);
});
