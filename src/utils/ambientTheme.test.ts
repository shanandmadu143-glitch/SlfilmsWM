import assert from 'node:assert/strict';
import test from 'node:test';
import {
  findCalendarSpecialDay,
  getSriLankaDateIso,
  getSriLankaTimeOfDay,
  mapWmoCodeToTheme,
  resolveAmbientTheme,
} from './ambientTheme.ts';

test('findCalendarSpecialDay detects Sri Lankan Poya, Avurudu, Independence, and global celebrations', () => {
  assert.equal(findCalendarSpecialDay('2026-12-23')?.themeId, 'poya');
  assert.equal(findCalendarSpecialDay('2026-05-01')?.themeId, 'vesak');
  assert.equal(findCalendarSpecialDay('2026-04-14')?.themeId, 'new_year_lk');
  assert.equal(findCalendarSpecialDay('2026-02-04')?.themeId, 'independence_lk');
  assert.equal(findCalendarSpecialDay('2026-12-25')?.themeId, 'christmas');
  assert.equal(findCalendarSpecialDay('2026-02-14')?.themeId, 'valentine');
  assert.equal(findCalendarSpecialDay('2026-10-31')?.themeId, 'halloween');
  assert.equal(findCalendarSpecialDay('2026-01-01')?.themeId, 'new_year_global');
  assert.equal(findCalendarSpecialDay('2026-12-22'), null);
});

test('mapWmoCodeToTheme maps live WMO weather codes accurately', () => {
  assert.equal(mapWmoCodeToTheme(95, true).themeId, 'storm');
  assert.equal(mapWmoCodeToTheme(61, true).themeId, 'rain');
  assert.equal(mapWmoCodeToTheme(45, false).themeId, 'fog');
  assert.equal(mapWmoCodeToTheme(3, true).themeId, 'cloudy');
  assert.equal(mapWmoCodeToTheme(2, true).themeId, 'partly_cloudy');
  assert.equal(mapWmoCodeToTheme(0, true).themeId, 'clear_day');
  assert.equal(mapWmoCodeToTheme(0, false).themeId, 'clear_night');
  assert.equal(mapWmoCodeToTheme(73, false).themeId, 'snow');
});

test('getSriLankaTimeOfDay classifies Asia/Colombo hours accurately', () => {
  // Asia/Colombo is UTC+5:30
  assert.equal(getSriLankaTimeOfDay(new Date('2026-12-23T00:00:00Z')), 'dawn'); // 05:30 SLT
  assert.equal(getSriLankaTimeOfDay(new Date('2026-12-23T03:00:00Z')), 'morning'); // 08:30 SLT
  assert.equal(getSriLankaTimeOfDay(new Date('2026-12-23T07:00:00Z')), 'day'); // 12:30 SLT
  assert.equal(getSriLankaTimeOfDay(new Date('2026-12-23T12:00:00Z')), 'sunset'); // 17:30 SLT
  assert.equal(getSriLankaTimeOfDay(new Date('2026-12-23T16:00:00Z')), 'night'); // 21:30 SLT
});

test('resolveAmbientTheme blends calendar holidays with live weather and reflects time-of-day on regular days', () => {
  const rainyWeather = {
    temperatureC: 27,
    weatherCode: 61,
    isDay: false,
    labelEn: 'Rainy',
    labelSi: 'වැසි සහිතයි',
    locationLabel: 'Colombo',
    fetchedAtMs: Date.now(),
  };

  // Unduvap Poya + live rain -> blended with rain overlay, stupa/monk scene, and cultural significance
  const blendedTheme = resolveAmbientTheme('2026-12-23', rainyWeather, new Date('2026-12-23T03:00:00Z'));
  assert.equal(blendedTheme.source, 'blended');
  assert.equal(blendedTheme.isHoliday, true);
  assert.equal(blendedTheme.id, 'poya');
  assert.equal(blendedTheme.region, 'lk');
  assert.equal(blendedTheme.weatherParticleKind, 'rain');
  assert.equal(blendedTheme.sceneImageUrl, '/assets/ambient/poya-unduvap.jpg');
  assert.match(blendedTheme.significanceSi ?? '', /සංඝමිත්තා/);
  assert.match(blendedTheme.subLabelEn ?? '', /Sanghamitta Theri/);
  assert.match(blendedTheme.subLabelEn ?? '', /Rainy 27°C/);

  // Holiday without live weather yet
  const holidayOnly = resolveAmbientTheme('2026-12-23', null, new Date('2026-12-23T03:00:00Z'));
  assert.equal(holidayOnly.source, 'holiday');
  assert.equal(holidayOnly.isHoliday, true);
  assert.equal(holidayOnly.sceneImageUrl, '/assets/ambient/poya-unduvap.jpg');

  // Vesak uses Vesak lantern scene
  const vesakTheme = resolveAmbientTheme('2026-05-01', null, new Date('2026-05-01T14:00:00Z'));
  assert.equal(vesakTheme.sceneImageUrl, '/assets/ambient/vesak-lk.jpg');

  // Regular day with live rain -> full monsoon courtyard scene
  const normalDayTheme = resolveAmbientTheme('2026-12-22', rainyWeather, new Date('2026-12-22T12:00:00Z'));
  assert.equal(normalDayTheme.source, 'weather');
  assert.equal(normalDayTheme.isHoliday, false);
  assert.equal(normalDayTheme.id, 'rain');
  assert.equal(normalDayTheme.timeOfDay, 'sunset');
  assert.equal(normalDayTheme.sceneImageUrl, '/assets/ambient/weather-rain.jpg');
  assert.match(normalDayTheme.labelEn, /27°C/);
  assert.match(normalDayTheme.subLabelEn ?? '', /Sunset/);

  // Regular clear day vs cloudy Colombo skyline
  const clearMorning = resolveAmbientTheme(
    '2026-12-22',
    { ...rainyWeather, weatherCode: 0, isDay: true },
    new Date('2026-12-22T03:00:00Z')
  );
  assert.equal(clearMorning.sceneImageUrl, '/assets/ambient/weather-clear-day.jpg');
  const cloudyDay = resolveAmbientTheme(
    '2026-12-22',
    { ...rainyWeather, weatherCode: 2, isDay: true },
    new Date('2026-12-22T07:00:00Z')
  );
  assert.equal(cloudyDay.sceneImageUrl, '/assets/ambient/weather-cloudy.jpg');

  assert.match(getSriLankaDateIso(new Date('2026-12-22T19:00:00Z')), /^\d{4}-\d{2}-\d{2}$/);
});
