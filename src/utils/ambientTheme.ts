export type AmbientParticleKind =
  | 'rain'
  | 'storm'
  | 'sunbeams'
  | 'stars'
  | 'clouds'
  | 'fog'
  | 'snow'
  | 'petals'
  | 'lanterns'
  | 'fireworks'
  | 'hearts'
  | 'leaves';

export interface AmbientCalendarEvent {
  id: string;
  dateKey: string; // MM-DD or YYYY-MM-DD
  titleEn: string;
  titleSi: string;
  significanceEn?: string;
  significanceSi?: string;
  sceneImageUrl?: string;
  region: 'lk' | 'global';
  themeId: AmbientThemeId;
}

export type AmbientThemeId =
  | 'storm'
  | 'rain'
  | 'clear_day'
  | 'clear_night'
  | 'partly_cloudy'
  | 'cloudy'
  | 'fog'
  | 'snow'
  | 'poya'
  | 'vesak'
  | 'new_year_lk'
  | 'independence_lk'
  | 'deepavali'
  | 'eid'
  | 'pongal'
  | 'christmas'
  | 'new_year_global'
  | 'valentine'
  | 'womens_day'
  | 'earth_day'
  | 'halloween';

export interface AmbientWeatherSnapshot {
  temperatureC: number;
  weatherCode: number;
  isDay: boolean;
  labelEn: string;
  labelSi: string;
  locationLabel: string;
  fetchedAtMs: number;
}

export type AmbientTimeOfDay = 'dawn' | 'morning' | 'day' | 'sunset' | 'night';

export interface AmbientVisualTheme {
  id: AmbientThemeId;
  source: 'holiday' | 'weather' | 'blended';
  particleKind: AmbientParticleKind;
  weatherParticleKind?: AmbientParticleKind | null;
  timeOfDay: AmbientTimeOfDay;
  bgBase: string;
  skyGradient: string;
  glowA: string;
  glowB: string;
  labelEn: string;
  labelSi: string;
  subLabelEn?: string;
  subLabelSi?: string;
  region?: 'lk' | 'global';
  isHoliday: boolean;
  holidayTitleEn?: string;
  holidayTitleSi?: string;
  significanceEn?: string;
  significanceSi?: string;
  sceneImageUrl: string;
  sceneFilter: string;
}

// Verified Sri Lankan Poya & movable holiday dates (2025–2027)
const DATED_EVENTS: AmbientCalendarEvent[] = [
  // 2025 Sri Lanka
  { id: 'lk-poya-2025-01', dateKey: '2025-01-13', titleEn: 'Duruthu Full Moon Poya', titleSi: 'දුරුතු පුර පසළොස්වක පොහොය', significanceEn: "Buddha's First Visit to Sri Lanka", significanceSi: 'බුදුන් වහන්සේගේ ප්‍රථම ලංකාගමනය', sceneImageUrl: '/assets/ambient/poya-general.jpg', region: 'lk', themeId: 'poya' },
  { id: 'lk-vesak-2025', dateKey: '2025-05-12', titleEn: 'Vesak Full Moon Poya', titleSi: 'වෙසක් පුර පසළොස්වක පොහොය', significanceEn: 'Birth, Enlightenment & Parinirvana', significanceSi: 'බුද්ධ තෙමඟුල සිහිකිරීම', sceneImageUrl: '/assets/ambient/vesak-lk.jpg', region: 'lk', themeId: 'vesak' },
  { id: 'lk-unduvap-2025', dateKey: '2025-12-04', titleEn: 'Unduvap Full Moon Poya', titleSi: 'උඳුවප් පුර පසළොස්වක පොහොය', significanceEn: 'Arrival of Sanghamitta Theri & Jaya Sri Maha Bodhi', significanceSi: 'සංඝමිත්තා තෙරණිය හා ශ්‍රී මහා බෝධීන් වහන්සේ වැඩමවීම', sceneImageUrl: '/assets/ambient/poya-unduvap.jpg', region: 'lk', themeId: 'poya' },

  // 2026 Sri Lanka Poya Days & Movable Festivals
  { id: 'lk-poya-2026-01', dateKey: '2026-01-03', titleEn: 'Duruthu Full Moon Poya', titleSi: 'දුරුතු පුර පසළොස්වක පොහොය', significanceEn: "Buddha's First Visit to Sri Lanka", significanceSi: 'බුදුන් වහන්සේගේ ප්‍රථම ලංකාගමනය', sceneImageUrl: '/assets/ambient/poya-general.jpg', region: 'lk', themeId: 'poya' },
  { id: 'lk-poya-2026-02', dateKey: '2026-02-01', titleEn: 'Navam Full Moon Poya', titleSi: 'නවම් පුර පසළොස්වක පොහොය', significanceEn: 'First Buddhist Council & Chief Disciples', significanceSi: 'ප්‍රථම ධර්ම සංගායනාව හා අග්‍රශ්‍රාවක පත්වීම', sceneImageUrl: '/assets/ambient/poya-general.jpg', region: 'lk', themeId: 'poya' },
  { id: 'lk-shivaratri-2026', dateKey: '2026-02-15', titleEn: 'Maha Shivaratri', titleSi: 'මහා ශිවරාත්‍රී දිනය', sceneImageUrl: '/assets/ambient/deepavali-lk.jpg', region: 'lk', themeId: 'poya' },
  { id: 'lk-poya-2026-03', dateKey: '2026-03-02', titleEn: 'Medin Full Moon Poya', titleSi: 'මැදින් පුර පසළොස්වක පොහොය', significanceEn: "Buddha's First Visit to Kimbulwathpura", significanceSi: 'බුදුන් වහන්සේ කිඹුල්වත්පුරට වැඩමවීම', sceneImageUrl: '/assets/ambient/poya-general.jpg', region: 'lk', themeId: 'poya' },
  { id: 'lk-eid-fitr-2026', dateKey: '2026-03-20', titleEn: 'Eid al-Fitr (Ramazan)', titleSi: 'රාමසාන් උත්සවය', sceneImageUrl: '/assets/ambient/weather-night.jpg', region: 'lk', themeId: 'eid' },
  { id: 'lk-poya-2026-04', dateKey: '2026-04-01', titleEn: 'Bak Full Moon Poya', titleSi: 'බක් පුර පසළොස්වක පොහොය', significanceEn: "Buddha's Second Visit to Nagadeepa", significanceSi: 'නාගදීපයට වැඩමවීම', sceneImageUrl: '/assets/ambient/poya-general.jpg', region: 'lk', themeId: 'poya' },
  { id: 'lk-vesak-2026-1', dateKey: '2026-05-01', titleEn: 'Vesak Full Moon Poya', titleSi: 'වෙසක් පුර පසළොස්වක පොහොය', significanceEn: 'Birth, Enlightenment & Parinirvana', significanceSi: 'බුද්ධ තෙමඟුල සිහිකිරීම', sceneImageUrl: '/assets/ambient/vesak-lk.jpg', region: 'lk', themeId: 'vesak' },
  { id: 'lk-vesak-2026-2', dateKey: '2026-05-02', titleEn: 'Vesak Festival Day', titleSi: 'වෙසක් උත්සව දිනය', significanceEn: 'Lanterns & Compassion', significanceSi: 'වෙසක් පහන් හා මෛත්‍රී දිනය', sceneImageUrl: '/assets/ambient/vesak-lk.jpg', region: 'lk', themeId: 'vesak' },
  { id: 'lk-eid-adha-2026', dateKey: '2026-05-27', titleEn: 'Eid al-Adha (Hajji)', titleSi: 'හජ්ජි උත්සවය', sceneImageUrl: '/assets/ambient/weather-night.jpg', region: 'lk', themeId: 'eid' },
  { id: 'lk-poson-2026', dateKey: '2026-06-29', titleEn: 'Poson Full Moon Poya', titleSi: 'පොසොන් පුර පසළොස්වක පොහොය', significanceEn: 'Arahant Mahinda & Arrival of Buddhism', significanceSi: 'මිහිඳු හිමියන්ගේ ලංකාගමනය', sceneImageUrl: '/assets/ambient/poya-general.jpg', region: 'lk', themeId: 'poya' },
  { id: 'lk-esala-2026', dateKey: '2026-07-29', titleEn: 'Esala Full Moon Poya', titleSi: 'ඇසළ පුර පසළොස්වක පොහොය', significanceEn: 'First Sermon (Dhammacakkappavattana)', significanceSi: 'දම්සක් පැවතුම් සූත්‍ර දේශනය', sceneImageUrl: '/assets/ambient/poya-general.jpg', region: 'lk', themeId: 'poya' },
  { id: 'lk-nikini-2026', dateKey: '2026-08-27', titleEn: 'Nikini Full Moon Poya', titleSi: 'නිකිණි පුර පසළොස්වක පොහොය', significanceEn: 'First Buddhist Council', significanceSi: 'ප්‍රථම ධර්ම සංගායනාව', sceneImageUrl: '/assets/ambient/poya-general.jpg', region: 'lk', themeId: 'poya' },
  { id: 'lk-binara-2026', dateKey: '2026-09-26', titleEn: 'Binara Full Moon Poya', titleSi: 'බිනර පුර පසළොස්වක පොහොය', significanceEn: 'Founding of Bhikkhuni Order', significanceSi: 'භික්ෂුණී ශාසනය ආරම්භ වීම', sceneImageUrl: '/assets/ambient/poya-unduvap.jpg', region: 'lk', themeId: 'poya' },
  { id: 'lk-vap-2026', dateKey: '2026-10-25', titleEn: 'Vap Full Moon Poya', titleSi: 'වප් පුර පසළොස්වක පොහොය', significanceEn: 'Katina Pinkama & Mission to Sri Lanka', significanceSi: 'කඨින පින්කම් සමය ආරම්භය', sceneImageUrl: '/assets/ambient/poya-general.jpg', region: 'lk', themeId: 'poya' },
  { id: 'lk-deepavali-2026', dateKey: '2026-11-08', titleEn: 'Deepavali Festival', titleSi: 'දීපවාලී උත්සවය', significanceEn: 'Festival of Lights', significanceSi: 'ආලෝකයේ උත්සවය', sceneImageUrl: '/assets/ambient/deepavali-lk.jpg', region: 'lk', themeId: 'deepavali' },
  { id: 'lk-il-2026', dateKey: '2026-11-24', titleEn: 'Il Full Moon Poya', titleSi: 'ඉල් පුර පසළොස්වක පොහොය', significanceEn: 'Completion of Vas Retreat', significanceSi: 'වස් පවාරණය හා මෛත්‍රී බෝසත් විවරණය', sceneImageUrl: '/assets/ambient/poya-general.jpg', region: 'lk', themeId: 'poya' },
  { id: 'lk-unduvap-2026', dateKey: '2026-12-23', titleEn: 'Unduvap Full Moon Poya', titleSi: 'උඳුවප් පුර පසළොස්වක පොහොය', significanceEn: 'Sanghamitta Theri & Jaya Sri Maha Bodhi', significanceSi: 'සංඝමිත්තා තෙරණිය හා ශ්‍රී මහා බෝධීන් වහන්සේ වැඩමවීම', sceneImageUrl: '/assets/ambient/poya-unduvap.jpg', region: 'lk', themeId: 'poya' },

  // 2027 Sri Lanka Poya Days & Movable Festivals
  { id: 'lk-poya-2027-01', dateKey: '2027-01-22', titleEn: 'Duruthu Full Moon Poya', titleSi: 'දුරුතු පුර පසළොස්වක පොහොය', significanceEn: "Buddha's First Visit to Sri Lanka", significanceSi: 'බුදුන් වහන්සේගේ ප්‍රථම ලංකාගමනය', sceneImageUrl: '/assets/ambient/poya-general.jpg', region: 'lk', themeId: 'poya' },
  { id: 'lk-poya-2027-02', dateKey: '2027-02-20', titleEn: 'Navam Full Moon Poya', titleSi: 'නවම් පුර පසළොස්වක පොහොය', sceneImageUrl: '/assets/ambient/poya-general.jpg', region: 'lk', themeId: 'poya' },
  { id: 'lk-eid-fitr-2027', dateKey: '2027-03-10', titleEn: 'Eid al-Fitr (Ramazan)', titleSi: 'රාමසාන් උත්සවය', sceneImageUrl: '/assets/ambient/weather-night.jpg', region: 'lk', themeId: 'eid' },
  { id: 'lk-poya-2027-03', dateKey: '2027-03-22', titleEn: 'Medin Full Moon Poya', titleSi: 'මැදින් පුර පසළොස්වක පොහොය', sceneImageUrl: '/assets/ambient/poya-general.jpg', region: 'lk', themeId: 'poya' },
  { id: 'lk-poya-2027-04', dateKey: '2027-04-20', titleEn: 'Bak Full Moon Poya', titleSi: 'බක් පුර පසළොස්වක පොහොය', sceneImageUrl: '/assets/ambient/poya-general.jpg', region: 'lk', themeId: 'poya' },
  { id: 'lk-eid-adha-2027', dateKey: '2027-05-17', titleEn: 'Eid al-Adha (Hajji)', titleSi: 'හජ්ජි උත්සවය', sceneImageUrl: '/assets/ambient/weather-night.jpg', region: 'lk', themeId: 'eid' },
  { id: 'lk-vesak-2027-1', dateKey: '2027-05-20', titleEn: 'Vesak Full Moon Poya', titleSi: 'වෙසක් පුර පසළොස්වක පොහොය', significanceEn: 'Birth, Enlightenment & Parinirvana', significanceSi: 'බුද්ධ තෙමඟුල සිහිකිරීම', sceneImageUrl: '/assets/ambient/vesak-lk.jpg', region: 'lk', themeId: 'vesak' },
  { id: 'lk-vesak-2027-2', dateKey: '2027-05-21', titleEn: 'Vesak Festival Day', titleSi: 'වෙසක් උත්සව දිනය', sceneImageUrl: '/assets/ambient/vesak-lk.jpg', region: 'lk', themeId: 'vesak' },
  { id: 'lk-poson-2027', dateKey: '2027-06-18', titleEn: 'Poson Full Moon Poya', titleSi: 'පොසොන් පුර පසළොස්වක පොහොය', significanceEn: 'Arahant Mahinda & Arrival of Buddhism', significanceSi: 'මිහිඳු හිමියන්ගේ ලංකාගමනය', sceneImageUrl: '/assets/ambient/poya-general.jpg', region: 'lk', themeId: 'poya' },
  { id: 'lk-esala-2027', dateKey: '2027-07-18', titleEn: 'Esala Full Moon Poya', titleSi: 'ඇසළ පුර පසළොස්වක පොහොය', sceneImageUrl: '/assets/ambient/poya-general.jpg', region: 'lk', themeId: 'poya' },
  { id: 'lk-nikini-2027', dateKey: '2027-08-16', titleEn: 'Nikini Full Moon Poya', titleSi: 'නිකිණි පුර පසළොස්වක පොහොය', sceneImageUrl: '/assets/ambient/poya-general.jpg', region: 'lk', themeId: 'poya' },
  { id: 'lk-binara-2027', dateKey: '2027-09-15', titleEn: 'Binara Full Moon Poya', titleSi: 'බිනර පුර පසළොස්වක පොහොය', sceneImageUrl: '/assets/ambient/poya-unduvap.jpg', region: 'lk', themeId: 'poya' },
  { id: 'lk-vap-2027', dateKey: '2027-10-14', titleEn: 'Vap Full Moon Poya', titleSi: 'වප් පුර පසළොස්වක පොහොය', sceneImageUrl: '/assets/ambient/poya-general.jpg', region: 'lk', themeId: 'poya' },
  { id: 'lk-deepavali-2027', dateKey: '2027-10-29', titleEn: 'Deepavali Festival', titleSi: 'දීපවාලී උත්සවය', significanceEn: 'Festival of Lights', significanceSi: 'ආලෝකයේ උත්සවය', sceneImageUrl: '/assets/ambient/deepavali-lk.jpg', region: 'lk', themeId: 'deepavali' },
  { id: 'lk-il-2027', dateKey: '2027-11-13', titleEn: 'Il Full Moon Poya', titleSi: 'ඉල් පුර පසළොස්වක පොහොය', sceneImageUrl: '/assets/ambient/poya-general.jpg', region: 'lk', themeId: 'poya' },
  { id: 'lk-unduvap-2027', dateKey: '2027-12-13', titleEn: 'Unduvap Full Moon Poya', titleSi: 'උඳුවප් පුර පසළොස්වක පොහොය', significanceEn: 'Sanghamitta Theri & Jaya Sri Maha Bodhi', significanceSi: 'සංඝමිත්තා තෙරණිය හා ශ්‍රී මහා බෝධීන් වහන්සේ වැඩමවීම', sceneImageUrl: '/assets/ambient/poya-unduvap.jpg', region: 'lk', themeId: 'poya' },
];

// Annual fixed Sri Lankan & international celebrations (MM-DD)
const ANNUAL_EVENTS: AmbientCalendarEvent[] = [
  { id: 'gl-newyear', dateKey: '01-01', titleEn: "New Year's Day", titleSi: 'අලුත් අවුරුදු දිනය', sceneImageUrl: '/assets/ambient/independence-lk.jpg', region: 'global', themeId: 'new_year_global' },
  { id: 'lk-pongal', dateKey: '01-14', titleEn: 'Thai Pongal', titleSi: 'තෛපොංගල් දිනය', significanceEn: 'Harvest Thanksgiving', significanceSi: 'අස්වනු මංගල්‍යය', sceneImageUrl: '/assets/ambient/avurudu-lk.jpg', region: 'lk', themeId: 'pongal' },
  { id: 'lk-independence', dateKey: '02-04', titleEn: 'Sri Lanka Independence Day', titleSi: 'ශ්‍රී ලංකා නිදහස් දිනය', significanceEn: 'National Freedom Celebration', significanceSi: 'ජාතික නිදහස් සැමරුම', sceneImageUrl: '/assets/ambient/independence-lk.jpg', region: 'lk', themeId: 'independence_lk' },
  { id: 'gl-valentine', dateKey: '02-14', titleEn: "Valentine's Day", titleSi: 'ආදරවන්තයින්ගේ දිනය', sceneImageUrl: '/assets/ambient/weather-sunset.jpg', region: 'global', themeId: 'valentine' },
  { id: 'gl-womens-day', dateKey: '03-08', titleEn: "International Women's Day", titleSi: 'ජාත්‍යන්තර කාන්තා දිනය', sceneImageUrl: '/assets/ambient/weather-clear-day.jpg', region: 'global', themeId: 'womens_day' },
  { id: 'lk-avurudu-eve', dateKey: '04-13', titleEn: 'Sinhala & Tamil New Year Eve', titleSi: 'සිංහල හා දෙමළ අලුත් අවුරුදු උදාව', significanceEn: 'Traditional Dawn & Hearth', significanceSi: 'අවුරුදු උදාව හා චාරිත්‍ර', sceneImageUrl: '/assets/ambient/avurudu-lk.jpg', region: 'lk', themeId: 'new_year_lk' },
  { id: 'lk-avurudu', dateKey: '04-14', titleEn: 'Sinhala & Tamil New Year', titleSi: 'සිංහල හා දෙමළ අලුත් අවුරුද්ද', significanceEn: 'Prosperity & Tradition', significanceSi: 'සාම්ප්‍රදායික අවුරුදු සිරිත', sceneImageUrl: '/assets/ambient/avurudu-lk.jpg', region: 'lk', themeId: 'new_year_lk' },
  { id: 'gl-earth-day', dateKey: '04-22', titleEn: 'Earth Day', titleSi: 'ලෝක මිහිතල දිනය', sceneImageUrl: '/assets/ambient/weather-clear-day.jpg', region: 'global', themeId: 'earth_day' },
  { id: 'gl-env-day', dateKey: '06-05', titleEn: 'World Environment Day', titleSi: 'ලෝක පරිසර දිනය', sceneImageUrl: '/assets/ambient/weather-clear-day.jpg', region: 'global', themeId: 'earth_day' },
  { id: 'lk-childrens-day', dateKey: '10-01', titleEn: "World Children's Day", titleSi: 'ලෝක ළමා දිනය', sceneImageUrl: '/assets/ambient/weather-clear-day.jpg', region: 'lk', themeId: 'new_year_lk' },
  { id: 'lk-teachers-day', dateKey: '10-06', titleEn: "Teachers' Day", titleSi: 'ගුරු දිනය', sceneImageUrl: '/assets/ambient/poya-general.jpg', region: 'lk', themeId: 'poya' },
  { id: 'gl-halloween', dateKey: '10-31', titleEn: 'Halloween', titleSi: 'හැලොවීන් රාත්‍රිය', sceneImageUrl: '/assets/ambient/weather-night.jpg', region: 'global', themeId: 'halloween' },
  { id: 'gl-xmas-eve', dateKey: '12-24', titleEn: 'Christmas Eve', titleSi: 'නත්තල් උදාව', significanceEn: 'Peace & Warmth', significanceSi: 'සාමයේ රාත්‍රිය', sceneImageUrl: '/assets/ambient/christmas-lk.jpg', region: 'global', themeId: 'christmas' },
  { id: 'gl-xmas', dateKey: '12-25', titleEn: 'Christmas Day', titleSi: 'නත්තල් දිනය', significanceEn: 'Peace & Joy', significanceSi: 'සාමයේ හා සතුටේ නත්තල', sceneImageUrl: '/assets/ambient/christmas-lk.jpg', region: 'global', themeId: 'christmas' },
  { id: 'gl-nye', dateKey: '12-31', titleEn: "New Year's Eve", titleSi: 'වසර අවසාන රාත්‍රිය', sceneImageUrl: '/assets/ambient/independence-lk.jpg', region: 'global', themeId: 'new_year_global' },
];

export const AMBIENT_PALETTES: Record<
  AmbientThemeId,
  Pick<AmbientVisualTheme, 'particleKind' | 'bgBase' | 'skyGradient' | 'glowA' | 'glowB'>
> = {
  storm: {
    particleKind: 'storm',
    bgBase: '#040711',
    skyGradient: 'radial-gradient(ellipse 90% 55% at 50% -8%, rgba(44, 66, 112, 0.48) 0%, rgba(15, 24, 46, 0.62) 44%, rgba(4, 7, 17, 0.96) 100%)',
    glowA: 'radial-gradient(ellipse at center, rgba(64, 92, 146, 0.34) 0%, rgba(18, 28, 52, 0.14) 55%, transparent 78%)',
    glowB: 'radial-gradient(ellipse at center, rgba(78, 108, 165, 0.28) 0%, rgba(15, 24, 46, 0.12) 55%, transparent 78%)',
  },
  rain: {
    particleKind: 'rain',
    bgBase: '#050914',
    skyGradient: 'radial-gradient(ellipse 90% 55% at 50% -8%, rgba(48, 82, 128, 0.44) 0%, rgba(14, 27, 48, 0.62) 46%, rgba(5, 9, 20, 0.96) 100%)',
    glowA: 'radial-gradient(ellipse at center, rgba(56, 112, 168, 0.3) 0%, rgba(16, 32, 58, 0.12) 56%, transparent 78%)',
    glowB: 'radial-gradient(ellipse at center, rgba(72, 126, 176, 0.22) 0%, rgba(16, 32, 58, 0.1) 56%, transparent 78%)',
  },
  clear_day: {
    particleKind: 'sunbeams',
    bgBase: '#071324',
    skyGradient: 'radial-gradient(ellipse 95% 60% at 72% -10%, rgba(56, 148, 214, 0.44) 0%, rgba(18, 58, 104, 0.56) 44%, rgba(7, 19, 36, 0.96) 100%)',
    glowA: 'radial-gradient(ellipse at center, rgba(251, 191, 36, 0.2) 0%, rgba(56, 189, 248, 0.14) 48%, transparent 78%)',
    glowB: 'radial-gradient(ellipse at center, rgba(56, 189, 248, 0.26) 0%, rgba(14, 116, 144, 0.1) 56%, transparent 78%)',
  },
  clear_night: {
    particleKind: 'stars',
    bgBase: '#040611',
    skyGradient: 'radial-gradient(ellipse 90% 55% at 68% -6%, rgba(56, 74, 146, 0.38) 0%, rgba(14, 19, 44, 0.65) 45%, rgba(4, 6, 17, 0.98) 100%)',
    glowA: 'radial-gradient(ellipse at center, rgba(165, 180, 252, 0.2) 0%, rgba(49, 46, 129, 0.12) 55%, transparent 78%)',
    glowB: 'radial-gradient(ellipse at center, rgba(96, 165, 250, 0.16) 0%, rgba(15, 23, 42, 0.08) 55%, transparent 78%)',
  },
  partly_cloudy: {
    particleKind: 'clouds',
    bgBase: '#07111F',
    skyGradient: 'radial-gradient(ellipse 92% 58% at 50% -10%, rgba(71, 112, 162, 0.42) 0%, rgba(22, 38, 66, 0.6) 46%, rgba(7, 17, 31, 0.96) 100%)',
    glowA: 'radial-gradient(ellipse at center, rgba(148, 184, 224, 0.24) 0%, rgba(30, 58, 95, 0.12) 55%, transparent 78%)',
    glowB: 'radial-gradient(ellipse at center, rgba(125, 211, 252, 0.16) 0%, rgba(15, 23, 42, 0.1) 56%, transparent 78%)',
  },
  cloudy: {
    particleKind: 'clouds',
    bgBase: '#070B14',
    skyGradient: 'radial-gradient(ellipse 95% 58% at 50% -8%, rgba(71, 85, 105, 0.42) 0%, rgba(23, 30, 46, 0.64) 48%, rgba(7, 11, 20, 0.96) 100%)',
    glowA: 'radial-gradient(ellipse at center, rgba(100, 116, 139, 0.28) 0%, rgba(30, 41, 59, 0.14) 55%, transparent 78%)',
    glowB: 'radial-gradient(ellipse at center, rgba(148, 163, 184, 0.16) 0%, rgba(15, 23, 42, 0.1) 55%, transparent 78%)',
  },
  fog: {
    particleKind: 'fog',
    bgBase: '#080D15',
    skyGradient: 'radial-gradient(ellipse 100% 60% at 50% 10%, rgba(148, 163, 184, 0.28) 0%, rgba(30, 41, 59, 0.56) 50%, rgba(8, 13, 21, 0.96) 100%)',
    glowA: 'radial-gradient(ellipse at center, rgba(203, 213, 225, 0.18) 0%, rgba(71, 85, 105, 0.1) 60%, transparent 80%)',
    glowB: 'radial-gradient(ellipse at center, rgba(148, 163, 184, 0.16) 0%, rgba(30, 41, 59, 0.08) 60%, transparent 80%)',
  },
  snow: {
    particleKind: 'snow',
    bgBase: '#060D1A',
    skyGradient: 'radial-gradient(ellipse 92% 58% at 50% -10%, rgba(125, 178, 232, 0.34) 0%, rgba(22, 42, 74, 0.58) 46%, rgba(6, 13, 26, 0.96) 100%)',
    glowA: 'radial-gradient(ellipse at center, rgba(186, 230, 253, 0.22) 0%, rgba(56, 189, 248, 0.08) 56%, transparent 78%)',
    glowB: 'radial-gradient(ellipse at center, rgba(224, 242, 254, 0.18) 0%, rgba(30, 58, 138, 0.08) 56%, transparent 78%)',
  },
  poya: {
    particleKind: 'stars',
    bgBase: '#060916',
    skyGradient: 'radial-gradient(ellipse 90% 56% at 72% 4%, rgba(226, 232, 240, 0.34) 0%, rgba(45, 58, 112, 0.45) 40%, rgba(6, 9, 22, 0.96) 100%)',
    glowA: 'radial-gradient(ellipse at center, rgba(254, 249, 195, 0.28) 0%, rgba(148, 163, 184, 0.12) 52%, transparent 78%)',
    glowB: 'radial-gradient(ellipse at center, rgba(191, 219, 254, 0.2) 0%, rgba(30, 41, 82, 0.1) 55%, transparent 78%)',
  },
  vesak: {
    particleKind: 'lanterns',
    bgBase: '#090714',
    skyGradient: 'radial-gradient(ellipse 90% 58% at 50% -4%, rgba(245, 158, 11, 0.28) 0%, rgba(88, 28, 135, 0.24) 44%, rgba(9, 7, 20, 0.97) 100%)',
    glowA: 'radial-gradient(ellipse at center, rgba(251, 191, 36, 0.28) 0%, rgba(217, 119, 6, 0.1) 55%, transparent 78%)',
    glowB: 'radial-gradient(ellipse at center, rgba(244, 114, 182, 0.18) 0%, rgba(99, 102, 241, 0.1) 55%, transparent 78%)',
  },
  new_year_lk: {
    particleKind: 'petals',
    bgBase: '#120A07',
    skyGradient: 'radial-gradient(ellipse 92% 58% at 50% -8%, rgba(245, 158, 11, 0.36) 0%, rgba(180, 83, 9, 0.28) 44%, rgba(18, 10, 7, 0.96) 100%)',
    glowA: 'radial-gradient(ellipse at center, rgba(253, 224, 71, 0.24) 0%, rgba(234, 88, 12, 0.1) 56%, transparent 78%)',
    glowB: 'radial-gradient(ellipse at center, rgba(248, 113, 113, 0.18) 0%, rgba(120, 53, 15, 0.1) 56%, transparent 78%)',
  },
  independence_lk: {
    particleKind: 'fireworks',
    bgBase: '#0E0609',
    skyGradient: 'radial-gradient(ellipse 92% 58% at 50% -8%, rgba(159, 18, 57, 0.42) 0%, rgba(21, 128, 61, 0.18) 48%, rgba(14, 6, 9, 0.96) 100%)',
    glowA: 'radial-gradient(ellipse at center, rgba(245, 158, 11, 0.24) 0%, rgba(159, 18, 57, 0.12) 55%, transparent 78%)',
    glowB: 'radial-gradient(ellipse at center, rgba(34, 197, 94, 0.2) 0%, rgba(234, 88, 12, 0.1) 55%, transparent 78%)',
  },
  deepavali: {
    particleKind: 'lanterns',
    bgBase: '#110714',
    skyGradient: 'radial-gradient(ellipse 92% 58% at 50% -8%, rgba(245, 158, 11, 0.34) 0%, rgba(126, 34, 206, 0.28) 46%, rgba(17, 7, 20, 0.97) 100%)',
    glowA: 'radial-gradient(ellipse at center, rgba(251, 191, 36, 0.3) 0%, rgba(234, 88, 12, 0.12) 54%, transparent 78%)',
    glowB: 'radial-gradient(ellipse at center, rgba(192, 132, 252, 0.22) 0%, rgba(88, 28, 135, 0.12) 54%, transparent 78%)',
  },
  eid: {
    particleKind: 'stars',
    bgBase: '#051214',
    skyGradient: 'radial-gradient(ellipse 92% 58% at 62% -6%, rgba(16, 185, 129, 0.3) 0%, rgba(6, 78, 59, 0.34) 44%, rgba(5, 18, 20, 0.97) 100%)',
    glowA: 'radial-gradient(ellipse at center, rgba(251, 191, 36, 0.24) 0%, rgba(16, 185, 129, 0.12) 56%, transparent 78%)',
    glowB: 'radial-gradient(ellipse at center, rgba(52, 211, 153, 0.2) 0%, rgba(6, 95, 70, 0.1) 56%, transparent 78%)',
  },
  pongal: {
    particleKind: 'sunbeams',
    bgBase: '#120C06',
    skyGradient: 'radial-gradient(ellipse 92% 58% at 50% -8%, rgba(249, 115, 22, 0.34) 0%, rgba(180, 83, 9, 0.26) 46%, rgba(18, 12, 6, 0.97) 100%)',
    glowA: 'radial-gradient(ellipse at center, rgba(253, 224, 71, 0.26) 0%, rgba(249, 115, 22, 0.1) 56%, transparent 78%)',
    glowB: 'radial-gradient(ellipse at center, rgba(74, 222, 128, 0.16) 0%, rgba(22, 101, 52, 0.08) 56%, transparent 78%)',
  },
  christmas: {
    particleKind: 'snow',
    bgBase: '#050F12',
    skyGradient: 'radial-gradient(ellipse 92% 58% at 50% -8%, rgba(22, 101, 52, 0.36) 0%, rgba(15, 36, 48, 0.56) 46%, rgba(5, 15, 18, 0.97) 100%)',
    glowA: 'radial-gradient(ellipse at center, rgba(220, 38, 38, 0.22) 0%, rgba(153, 27, 27, 0.08) 56%, transparent 78%)',
    glowB: 'radial-gradient(ellipse at center, rgba(251, 191, 36, 0.24) 0%, rgba(22, 101, 52, 0.1) 56%, transparent 78%)',
  },
  new_year_global: {
    particleKind: 'fireworks',
    bgBase: '#060718',
    skyGradient: 'radial-gradient(ellipse 92% 58% at 50% -8%, rgba(245, 158, 11, 0.28) 0%, rgba(55, 48, 163, 0.36) 46%, rgba(6, 7, 24, 0.97) 100%)',
    glowA: 'radial-gradient(ellipse at center, rgba(253, 224, 71, 0.24) 0%, rgba(99, 102, 241, 0.12) 55%, transparent 78%)',
    glowB: 'radial-gradient(ellipse at center, rgba(56, 189, 248, 0.2) 0%, rgba(124, 58, 237, 0.12) 55%, transparent 78%)',
  },
  valentine: {
    particleKind: 'hearts',
    bgBase: '#12070F',
    skyGradient: 'radial-gradient(ellipse 92% 58% at 50% -8%, rgba(225, 29, 72, 0.32) 0%, rgba(136, 19, 55, 0.26) 44%, rgba(18, 7, 15, 0.97) 100%)',
    glowA: 'radial-gradient(ellipse at center, rgba(251, 113, 133, 0.24) 0%, rgba(190, 18, 60, 0.1) 56%, transparent 78%)',
    glowB: 'radial-gradient(ellipse at center, rgba(244, 114, 182, 0.2) 0%, rgba(112, 26, 117, 0.1) 56%, transparent 78%)',
  },
  womens_day: {
    particleKind: 'petals',
    bgBase: '#0E0717',
    skyGradient: 'radial-gradient(ellipse 92% 58% at 50% -8%, rgba(147, 51, 234, 0.34) 0%, rgba(88, 28, 135, 0.28) 46%, rgba(14, 7, 23, 0.97) 100%)',
    glowA: 'radial-gradient(ellipse at center, rgba(216, 180, 254, 0.22) 0%, rgba(126, 34, 206, 0.1) 56%, transparent 78%)',
    glowB: 'radial-gradient(ellipse at center, rgba(251, 191, 36, 0.16) 0%, rgba(107, 33, 168, 0.1) 56%, transparent 78%)',
  },
  earth_day: {
    particleKind: 'leaves',
    bgBase: '#05120E',
    skyGradient: 'radial-gradient(ellipse 92% 58% at 50% -8%, rgba(16, 185, 129, 0.32) 0%, rgba(6, 78, 59, 0.34) 46%, rgba(5, 18, 14, 0.97) 100%)',
    glowA: 'radial-gradient(ellipse at center, rgba(52, 211, 153, 0.22) 0%, rgba(5, 150, 105, 0.1) 56%, transparent 78%)',
    glowB: 'radial-gradient(ellipse at center, rgba(56, 189, 248, 0.18) 0%, rgba(14, 116, 144, 0.1) 56%, transparent 78%)',
  },
  halloween: {
    particleKind: 'lanterns',
    bgBase: '#0E0710',
    skyGradient: 'radial-gradient(ellipse 92% 58% at 50% -8%, rgba(234, 88, 12, 0.32) 0%, rgba(88, 28, 135, 0.3) 48%, rgba(14, 7, 16, 0.97) 100%)',
    glowA: 'radial-gradient(ellipse at center, rgba(249, 115, 22, 0.26) 0%, rgba(154, 52, 18, 0.12) 56%, transparent 78%)',
    glowB: 'radial-gradient(ellipse at center, rgba(168, 85, 247, 0.22) 0%, rgba(88, 28, 135, 0.12) 56%, transparent 78%)',
  },
};

export function getSriLankaDateIso(date: Date = new Date()): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Colombo',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

export function getSriLankaHour(date: Date = new Date()): number {
  try {
    const raw = Number(
      new Intl.DateTimeFormat('en-US', {
        timeZone: 'Asia/Colombo',
        hour: '2-digit',
        hour12: false,
      }).format(date)
    );
    return Number.isFinite(raw) ? raw % 24 : 12;
  } catch {
    return date.getUTCHours();
  }
}

export function getSriLankaTimeOfDay(date: Date = new Date()): AmbientTimeOfDay {
  const hour = getSriLankaHour(date);
  if (hour >= 5 && hour < 7) return 'dawn';
  if (hour >= 7 && hour < 11) return 'morning';
  if (hour >= 11 && hour < 16) return 'day';
  if (hour >= 16 && hour < 19) return 'sunset';
  return 'night';
}

function getTimeOfDayGlowOverlay(timeOfDay: AmbientTimeOfDay): string | null {
  switch (timeOfDay) {
    case 'dawn':
      return 'linear-gradient(180deg, rgba(251, 146, 60, 0.14) 0%, rgba(129, 140, 248, 0.1) 45%, transparent 100%)';
    case 'morning':
      return 'linear-gradient(180deg, rgba(56, 189, 248, 0.12) 0%, rgba(253, 224, 71, 0.05) 42%, transparent 100%)';
    case 'day':
      return 'linear-gradient(180deg, rgba(14, 165, 233, 0.1) 0%, transparent 65%)';
    case 'sunset':
      return 'linear-gradient(180deg, rgba(249, 115, 22, 0.18) 0%, rgba(190, 24, 93, 0.1) 45%, transparent 100%)';
    case 'night':
    default:
      return null;
  }
}

export function findCalendarSpecialDay(dateIso: string): AmbientCalendarEvent | null {
  const clean = (dateIso || '').trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) return null;
  const mmdd = clean.slice(5, 10);

  // Exact Sri Lankan dated/lunar events take priority
  const exact = DATED_EVENTS.find((ev) => ev.dateKey === clean);
  if (exact) return exact;

  // Fixed annual Sri Lankan & global celebrations
  const annual = ANNUAL_EVENTS.find((ev) => ev.dateKey === mmdd);
  if (annual) return annual;

  return null;
}

export function mapWmoCodeToTheme(
  weatherCode: number,
  isDay: boolean
): {
  themeId: AmbientThemeId;
  labelEn: string;
  labelSi: string;
} {
  if (weatherCode >= 95) {
    return { themeId: 'storm', labelEn: 'Thunderstorm', labelSi: 'අකුණු සහිත වැසි' };
  }
  if ((weatherCode >= 71 && weatherCode <= 77) || weatherCode === 85 || weatherCode === 86) {
    return { themeId: 'snow', labelEn: 'Snowfall', labelSi: 'හිම පතනය' };
  }
  if (
    (weatherCode >= 51 && weatherCode <= 67) ||
    (weatherCode >= 80 && weatherCode <= 82)
  ) {
    return { themeId: 'rain', labelEn: 'Rainy', labelSi: 'වැසි සහිතයි' };
  }
  if (weatherCode === 45 || weatherCode === 48) {
    return { themeId: 'fog', labelEn: 'Misty / Foggy', labelSi: 'මීදුම් සහිතයි' };
  }
  if (weatherCode === 3) {
    return { themeId: 'cloudy', labelEn: 'Overcast', labelSi: 'වලාකුළු සහිතයි' };
  }
  if (weatherCode === 1 || weatherCode === 2) {
    return { themeId: 'partly_cloudy', labelEn: 'Partly Cloudy', labelSi: 'අර්ධ වලාකුළු' };
  }
  return isDay
    ? { themeId: 'clear_day', labelEn: 'Clear Sky', labelSi: 'පැහැදිලි අහස' }
    : { themeId: 'clear_night', labelEn: 'Clear Night', labelSi: 'තරු පිරි රාත්‍රිය' };
}

function getTimeOfDayWeatherSky(
  baseThemeId: AmbientThemeId,
  timeOfDay: AmbientTimeOfDay,
  baseGradient: string
): string {
  const overlay = getTimeOfDayGlowOverlay(timeOfDay);
  if (!overlay || baseThemeId === 'storm' || baseThemeId === 'rain') {
    return baseGradient;
  }
  return `${overlay}, ${baseGradient}`;
}

function resolveWeatherSceneImage(
  themeId: AmbientThemeId | null,
  timeOfDay: AmbientTimeOfDay
): string {
  if (themeId === 'rain' || themeId === 'storm') return '/assets/ambient/weather-rain.jpg';
  if (themeId === 'cloudy' || themeId === 'partly_cloudy' || themeId === 'fog') {
    return timeOfDay === 'sunset' ? '/assets/ambient/weather-sunset.jpg' : '/assets/ambient/weather-cloudy.jpg';
  }
  if (themeId === 'clear_night' || themeId === 'snow') return '/assets/ambient/weather-night.jpg';
  if (timeOfDay === 'dawn' || timeOfDay === 'sunset') return '/assets/ambient/weather-sunset.jpg';
  if (timeOfDay === 'night') return '/assets/ambient/weather-night.jpg';
  return '/assets/ambient/weather-clear-day.jpg';
}

function resolveSceneFilter(
  weatherThemeId: AmbientThemeId | null,
  timeOfDay: AmbientTimeOfDay,
  isHoliday: boolean
): string {
  if (weatherThemeId === 'storm') {
    return isHoliday
      ? 'brightness(0.56) saturate(0.86) contrast(1.08)'
      : 'brightness(0.52) saturate(0.78) contrast(1.12)';
  }
  if (weatherThemeId === 'rain') {
    return isHoliday
      ? 'brightness(0.60) saturate(0.92) contrast(1.06)'
      : 'brightness(0.60) saturate(0.86) contrast(1.06)';
  }
  if (weatherThemeId === 'fog') {
    return 'brightness(0.68) saturate(0.72) contrast(0.94)';
  }
  if (weatherThemeId === 'cloudy' || weatherThemeId === 'partly_cloudy') {
    return isHoliday
      ? 'brightness(0.72) saturate(0.96) contrast(1.04)'
      : 'brightness(0.66) saturate(0.90) contrast(1.05)';
  }
  if (timeOfDay === 'sunset' || timeOfDay === 'dawn') {
    return isHoliday
      ? 'brightness(0.74) saturate(1.05) sepia(0.08)'
      : 'brightness(0.70) saturate(1.08)';
  }
  if (timeOfDay === 'morning' || timeOfDay === 'day') {
    return isHoliday
      ? 'brightness(0.72) saturate(1.02)'
      : 'brightness(0.62) saturate(0.96) contrast(1.04)';
  }
  return 'brightness(0.74) saturate(1.04)';
}

export function resolveAmbientTheme(
  dateIso: string,
  weather?: AmbientWeatherSnapshot | null,
  now: Date = new Date()
): AmbientVisualTheme {
  const timeOfDay = getSriLankaTimeOfDay(now);
  const holiday = findCalendarSpecialDay(dateIso);
  const weatherMapped = weather
    ? mapWmoCodeToTheme(weather.weatherCode, weather.isDay)
    : null;
  const weatherPalette = weatherMapped ? AMBIENT_PALETTES[weatherMapped.themeId] : null;
  const tempLabel = weather ? `${Math.round(weather.temperatureC)}°C` : '';
  const locEn = weather?.locationLabel || 'Colombo';
  const locSi = !weather?.locationLabel || weather.locationLabel === 'Colombo' ? 'කොළඹ' : weather.locationLabel;

  if (holiday) {
    const palette = AMBIENT_PALETTES[holiday.themeId];
    const overlayKind =
      weatherPalette && weatherPalette.particleKind !== palette.particleKind
        ? weatherPalette.particleKind
        : null;
    const blendedSky = weatherPalette
      ? getTimeOfDayWeatherSky(
          weatherMapped!.themeId,
          timeOfDay,
          `${palette.skyGradient.replace('0.96)', '0.52)').replace('0.97)', '0.52)')}, ${weatherPalette.skyGradient.replace('0.96)', '0.45)')}`
        )
      : getTimeOfDayWeatherSky(holiday.themeId, timeOfDay, palette.skyGradient);

    const sceneImageUrl =
      holiday.sceneImageUrl ||
      (holiday.themeId === 'vesak'
        ? '/assets/ambient/vesak-lk.jpg'
        : holiday.themeId === 'poya'
          ? '/assets/ambient/poya-general.jpg'
          : resolveWeatherSceneImage(weatherMapped?.themeId ?? null, timeOfDay));

    const weatherSuffixEn = weatherMapped
      ? `${weatherMapped.labelEn} ${tempLabel} · ${locEn}`
      : holiday.region === 'lk'
        ? 'Sri Lankan Calendar'
        : 'Global Celebration';
    const weatherSuffixSi = weatherMapped
      ? `${weatherMapped.labelSi} ${tempLabel} · ${locSi}`
      : holiday.region === 'lk'
        ? 'ශ්‍රී ලංකා දින දර්ශනය'
        : 'විදෙස් සැමරුම';

    return {
      id: holiday.themeId,
      source: weatherMapped ? 'blended' : 'holiday',
      ...palette,
      skyGradient: blendedSky,
      weatherParticleKind: overlayKind,
      timeOfDay,
      labelEn: holiday.titleEn,
      labelSi: holiday.titleSi,
      subLabelEn: holiday.significanceEn
        ? `${holiday.significanceEn} · ${weatherSuffixEn}`
        : weatherSuffixEn,
      subLabelSi: holiday.significanceSi
        ? `${holiday.significanceSi} · ${weatherSuffixSi}`
        : weatherSuffixSi,
      region: holiday.region,
      isHoliday: true,
      holidayTitleEn: holiday.titleEn,
      holidayTitleSi: holiday.titleSi,
      significanceEn: holiday.significanceEn,
      significanceSi: holiday.significanceSi,
      sceneImageUrl,
      sceneFilter: resolveSceneFilter(weatherMapped?.themeId ?? null, timeOfDay, true),
    };
  }

  if (weatherMapped && weatherPalette) {
    const timeLabelEn =
      timeOfDay === 'dawn'
        ? 'Dawn'
        : timeOfDay === 'morning'
          ? 'Morning'
          : timeOfDay === 'sunset'
            ? 'Sunset'
            : timeOfDay === 'night'
              ? 'Night'
              : 'Day';
    const timeLabelSi =
      timeOfDay === 'dawn'
        ? 'හිමිදිරිය'
        : timeOfDay === 'morning'
          ? 'උදෑසන'
          : timeOfDay === 'sunset'
            ? 'සැන්දෑව'
            : timeOfDay === 'night'
              ? 'රාත්‍රිය'
              : 'දහවල';

    return {
      id: weatherMapped.themeId,
      source: 'weather',
      ...weatherPalette,
      skyGradient: getTimeOfDayWeatherSky(
        weatherMapped.themeId,
        timeOfDay,
        weatherPalette.skyGradient
      ),
      weatherParticleKind: null,
      timeOfDay,
      labelEn: `${weatherMapped.labelEn} · ${tempLabel}`,
      labelSi: `${weatherMapped.labelSi} · ${tempLabel}`,
      subLabelEn: `${timeLabelEn} · ${locEn}`,
      subLabelSi: `${timeLabelSi} · ${locSi}`,
      isHoliday: false,
      sceneImageUrl: resolveWeatherSceneImage(weatherMapped.themeId, timeOfDay),
      sceneFilter: resolveSceneFilter(weatherMapped.themeId, timeOfDay, false),
    };
  }

  // Calm time-of-day fallback while live weather loads
  const isDay = timeOfDay === 'morning' || timeOfDay === 'day';
  const fallbackId: AmbientThemeId =
    timeOfDay === 'dawn' || timeOfDay === 'sunset'
      ? 'clear_day'
      : isDay
        ? 'partly_cloudy'
        : 'clear_night';
  return {
    id: fallbackId,
    source: 'weather',
    ...AMBIENT_PALETTES[fallbackId],
    skyGradient: getTimeOfDayWeatherSky(
      fallbackId,
      timeOfDay,
      AMBIENT_PALETTES[fallbackId].skyGradient
    ),
    weatherParticleKind: null,
    timeOfDay,
    labelEn: isDay ? 'Colombo Sky' : 'Clear Night',
    labelSi: isDay ? 'කොළඹ අහස' : 'සාමකාමී රාත්‍රිය',
    subLabelEn: 'Live Weather',
    subLabelSi: 'සජීවී කාලගුණය',
    isHoliday: false,
    sceneImageUrl: resolveWeatherSceneImage(fallbackId, timeOfDay),
    sceneFilter: resolveSceneFilter(fallbackId, timeOfDay, false),
  };
}
