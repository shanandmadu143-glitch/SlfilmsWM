export type LotteryBoard = 'NLB' | 'DLB';

export type LotteryBallKind = 'letter' | 'number' | 'super' | 'special' | 'promo';

export interface LotteryBall {
  value: string;
  kind: LotteryBallKind;
}

export interface LotteryPromoRow {
  labelSi: string;
  digits: string[];
}

export interface LotteryPrizeTier {
  patternSi: string;
  patternEn: string;
  prize: string;
}

export interface SriLankaLotteryDraw {
  id: string;
  slug: string;
  board: LotteryBoard;
  boardNameSi: string;
  nameEn: string;
  nameSi: string;
  drawNumber: string;
  drawDateEn: string;
  drawDateSi: string;
  logoUrl?: string;
  detailUrl: string;
  zodiacEn?: string;
  zodiacSi?: string;
  balls: LotteryBall[];
  tierRows?: LotteryBall[][];
  promoRows?: LotteryPromoRow[];
}

export interface SriLankaLotteryFeedData {
  fetchedAtIso: string;
  fetchedAtLabelSi: string;
  latestDrawDateEn: string;
  latestDrawDateSi: string;
  lastUpdatedLabelSi: string;
  totalLotteries: number;
  nlbCount: number;
  dlbCount: number;
  draws: SriLankaLotteryDraw[];
  sourceLabelSi: string;
}

export interface SriLankaLotteryDetailData {
  detailUrl: string;
  drawNumber: string;
  drawDateSi: string;
  superPrize?: string;
  nextSuperPrize?: string;
  prizeTiers: LotteryPrizeTier[];
}

const LOTTERY_NAME_SI_MAP: Array<[RegExp, string]> = [
  [/mahajana\s*sampatha/i, 'මහජන සම්පත'],
  [/govi\s*setha/i, 'ගොවිසෙත'],
  [/supiri\s*dhana\s*sampatha/i, 'සුපිරි ධන සම්පත'],
  [/dhana\s*nidhanaya/i, 'ධන නිධානය'],
  [/mega\s*power/i, 'මෙගා පවර්'],
  [/handahana/i, 'හඳහන'],
  [/ada\s*sampatha/i, 'අද සම්පත'],
  [/suba[\s-]*dawasak/i, 'සුබ දවසක්'],
  [/nlb\s*jaya/i, 'ජාතික ජය'],
  [/jathika\s*sampatha/i, 'ජාතික සම්පත'],
  [/lucky\s*7/i, 'ලකී 7'],
  [/mega\s*60/i, 'මෙගා 60'],
  [/ayubo/i, 'ආයුබෝ'],
  [/ada\s*kotipathi/i, 'අද කෝටිපති'],
  [/lagna\s*wasana/i, 'ලග්න වාසනාව'],
  [/super\s*ball/i, 'සුපර් බෝල්'],
  [/kapruka/i, 'කප්රුක'],
  [/shanida(?:\s*wasanawa)?/i, 'ශනිදා'],
  [/saturday\s*fortune/i, 'ශනිදා වාසනාව'],
  [/development\s*fortune/i, 'සංවර්ධන වාසනාව'],
  [/jayoda/i, 'ජයෝදා'],
  [/sasiri/i, 'සසිරි'],
  [/jaya\s*sampatha/i, 'ජය සම්පත'],
  [/valampuri/i, 'වලම්පුරි'],
  [/lucky\s*freedom/i, 'ලකී ෆ්‍රීඩම්'],
  [/waasi/i, 'වාසි'],
  [/kotipathi\s*kapruka/i, 'කෝටිපති කප්රුක'],
  [/^jaya$/i, 'ජය'],
];

export function localizeLotteryNameToSinhala(nameEn: string): string {
  const clean = (nameEn || '').trim();
  if (!clean) return 'ලොතරැයිය';
  if (/[\u0D80-\u0DFF]/.test(clean)) return clean;
  for (const [re, si] of LOTTERY_NAME_SI_MAP) {
    if (re.test(clean)) return si;
  }
  return clean;
}

const ZODIAC_SI_MAP: Record<string, string> = {
  aries: 'මේෂ',
  taurus: 'වෘෂභ',
  gemini: 'මිථුන',
  cancer: 'කටක',
  leo: 'සිංහ',
  virgo: 'කන්‍යා',
  libra: 'තුලා',
  scorpio: 'වෘශ්චික',
  sagittarius: 'ධනු',
  capricorn: 'මකර',
  aquarius: 'කුම්භ',
  pisces: 'මීන',
};

export function localizeZodiacToSinhala(zodiacEn: string): string {
  const key = (zodiacEn || '').trim().toLowerCase();
  return ZODIAC_SI_MAP[key] || zodiacEn;
}

const FULL_MONTH_SI: Record<string, string> = {
  january: 'ජනවාරි',
  jan: 'ජනවාරි',
  february: 'පෙබරවාරි',
  feb: 'පෙබරවාරි',
  march: 'මාර්තු',
  mar: 'මාර්තු',
  april: 'අප්‍රේල්',
  apr: 'අප්‍රේල්',
  may: 'මැයි',
  june: 'ජූනි',
  jun: 'ජූනි',
  july: 'ජූලි',
  jul: 'ජූලි',
  august: 'අගෝස්තු',
  aug: 'අගෝස්තු',
  september: 'සැප්තැම්බර්',
  sep: 'සැප්තැම්බර්',
  october: 'ඔක්තෝබර්',
  oct: 'ඔක්තෝබර්',
  november: 'නොවැම්බර්',
  nov: 'නොවැම්බර්',
  december: 'දෙසැම්බර්',
  dec: 'දෙසැම්බර්',
};

const WEEKDAY_SI: Record<string, string> = {
  monday: 'සඳුදා',
  tuesday: 'අඟහරුවාදා',
  wednesday: 'බදාදා',
  thursday: 'බ්‍රහස්පතින්දා',
  friday: 'සිකුරාදා',
  saturday: 'සෙනසුරාදා',
  sunday: 'ඉරිදා',
};

export function formatLotteryDateToSinhala(rawDate: string): string {
  const clean = (rawDate || '').replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  // Match e.g. "Tuesday, December 22, 2026" or "Dec 22, 2026"
  const m = clean.match(/^(?:([A-Za-z]+),\s*)?([A-Za-z]+)\s+(\d{1,2}),?\s+(\d{4})/);
  if (m) {
    const weekday = m[1] ? WEEKDAY_SI[m[1].toLowerCase()] : '';
    const month = FULL_MONTH_SI[m[2].toLowerCase()] ?? m[2];
    const day = m[3];
    const year = m[4];
    return `${year} ${month} ${day}${weekday ? ` (${weekday})` : ''}`;
  }
  // Match e.g. "Dec 22, 2026 11:00 PM"
  const mTime = clean.match(/^([A-Za-z]+)\s+(\d{1,2}),?\s+(\d{4})\s+(\d{1,2}:\d{2})\s*(AM|PM)/i);
  if (mTime) {
    const month = FULL_MONTH_SI[mTime[1].toLowerCase()] ?? mTime[1];
    const period = mTime[5].toUpperCase() === 'AM' ? 'පෙ.ව.' : 'ප.ව.';
    return `${mTime[3]} ${month} ${mTime[2]} · ${period} ${mTime[4]}`;
  }
  // Match "22-12-2026"
  const mDmy = clean.match(/^(\d{2})-(\d{2})-(\d{4})$/);
  if (mDmy) {
    const monthNames = Object.values(FULL_MONTH_SI).filter((_, idx) => idx % 2 === 0);
    const monthIdx = Number(mDmy[2]) - 1;
    const monthSi = monthNames[monthIdx] ?? mDmy[2];
    return `${mDmy[3]} ${monthSi} ${Number(mDmy[1])}`;
  }
  return clean;
}

export function translatePrizePatternToSinhala(raw: string): string {
  const s = (raw || '').replace(/\s+/g, ' ').trim();
  if (!s) return '';
  if (/[\u0D80-\u0DFF]/.test(s)) return s;

  return s
    .replace(/Any\s+Single\s+Number/gi, 'ඕනෑම තනි අංකයක්')
    .replace(/Any\s+English\s+Letter/gi, 'ඕනෑම ඉංග්‍රීසි අක්ෂරයක්')
    .replace(/English\s+Letter/gi, 'ඉංග්‍රීසි අක්ෂරය')
    .replace(/Zodiac\s+Sign/gi, 'ලග්නය')
    .replace(/Super\s+Number/gi, 'සුපිරි අංකය')
    .replace(/Special\s+Number/gi, 'විශේෂ අංකය')
    .replace(/Bonus\s+Number/gi, 'බෝනස් අංකය')
    .replace(/Any\s+(\d+)\s+Numbers?/gi, 'ඕනෑම අංක $1ක්')
    .replace(/All\s+(\d+)\s+Numbers?/gi, 'අංක $1ම')
    .replace(/(\d+)\s+Numbers?/gi, 'අංක $1ක්')
    .replace(/Last\s+(\d+)\s+Digits?/gi, 'අවසන් ඉලක්කම් $1')
    .replace(/First\s+(\d+)\s+Digits?/gi, 'මුල් ඉලක්කම් $1')
    .replace(/Correct\s+Order/gi, 'නිවැරදි පිළිවෙළට')
    .replace(/Any\s+Order/gi, 'ඕනෑම පිළිවෙළකට')
    .replace(/with\s+Letter/gi, '+ අක්ෂරය')
    .replace(/\bLetter\b/gi, 'අක්ෂරය')
    .replace(/\bExact\b/gi, 'නිවැරදිව')
    .replace(/\bMatch\b/gi, 'ගැලපීම')
    .replace(/\bWinning\s+pattern\b/gi, 'දිනුම් රටාව')
    .replace(/\s*\+\s*/g, ' + ');
}

export function formatPrizeAmountToSinhala(raw: string): string {
  const clean = (raw || '').replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  return clean.replace(/^Rs\.?\s*/i, 'රු. ');
}

/**
 * Detects requests for Sri Lanka lottery results (NLB / DLB / "lottery" / "ලොතරැයි" / "dinum")
 * without hijacking website build prompts.
 */
export function isSriLankaLotteryPrompt(prompt: string): boolean {
  const trimmed = (prompt ?? '').trim();
  if (!trimmed) return false;
  if (/https?:\/\//i.test(trimmed)) return false;

  const lower = trimmed.toLowerCase();

  const isBuildRequest =
    /\b(build|create|make|code|develop|design|clone|website|web\s*site|web\s*app|webapp|html|css|javascript|react|tailwind)\b/i.test(
      lower
    ) ||
    /(?:වෙබ්\s*අඩවිය|වෙබ්\s*ඇප්|ඇප්\s*එකක්\s*හදන්න|වෙබ්\s*සයිට්)/.test(trimmed);

  if (isBuildRequest) return false;

  // Standalone keywords
  if (
    /^(?:lottery|lotteries|lotary|lotery|lankalottery|nlb|dlb|sweep|sweeps|dinum|lotarai|govisetha|mahajana\s*sampatha|lagna\s*wasana|ada\s*kotipathi|dhana\s*nidhanaya|mega\s*power|handahana|kapruka|super\s*ball|shanida|sasiri|ලොතරැයි|ලොතරැයිය|ලොතරැයි\s*දිනුම්|දිනුම්|දිනුම්\s*අංක|අද\s*ලොතරැයි|අද\s*දිනුම්|ගොවිසෙත|මහජන\s*සම්පත|ලග්න\s*වාසනාව|අද\s*කෝටිපති|ධන\s*නිධානය|මෙගා\s*පවර්|හඳහන|කප්රුක|සුපර්\s*බෝල්|ශනිදා|සසිරි)[!.?\s]*$/i.test(
      trimmed
    )
  ) {
    return true;
  }

  const mentionsLottery =
    /\b(?:lottery|lotteries|lotary|lotery|nlb|dlb|sweep\s*results?|lotarai|govisetha|mahajana\s*sampatha|lagna\s*wasana|ada\s*kotipathi|supiri\s*dhana|dhana\s*nidhanaya)\b/i.test(
      lower
    ) ||
    /(?:ලොතරැයි|දිනුම්\s*අංක|දිනුම්\s*විස්තර|දිනුම්\s*ඇදීම|දිනුම්\s*ප්‍රතිඵල)/.test(trimmed);

  if (mentionsLottery) {
    return true;
  }

  return false;
}

export function buildLotterySpeechTextSi(draws: SriLankaLotteryDraw[]): string {
  const priorityNames = ['මහජන සම්පත', 'ගොවිසෙත', 'අද කෝටිපති', 'ලග්න වාසනාව', 'මෙගා පවර්', 'ධන නිධානය'];
  const picked: SriLankaLotteryDraw[] = [];
  for (const name of priorityNames) {
    const found = draws.find((d) => d.nameSi === name);
    if (found) picked.push(found);
  }
  const list = picked.length > 0 ? picked : draws.slice(0, 6);
  const intro = `ශ්‍රී ලංකාවේ නවතම ලොතරැයි දිනුම් අංක. මුළු ලොතරැයි ${draws.length}ක ප්‍රතිඵල ලබා ගත්තා.`;
  const parts = list.map((d) => {
    const zodiacPart = d.zodiacSi ? ` ලග්නය ${d.zodiacSi}.` : '';
    const ballsText = d.balls
      .filter((b) => b.kind !== 'promo')
      .map((b) => b.value)
      .join(', ');
    return `${d.nameSi}, වාරය ${d.drawNumber}.${zodiacPart} අංක: ${ballsText}.`;
  });
  return [intro, ...parts].join(' ');
}

export interface ScannedLotteryTicket {
  readable: boolean;
  lotteryName: string;
  board?: LotteryBoard | '';
  drawNumber?: string;
  drawDate?: string;
  letter?: string;
  zodiac?: string;
  numbers: string[];
  notesSi?: string;
}

export interface TicketMatchResult {
  matchedDraw: SriLankaLotteryDraw | null;
  lotteryNameSi: string;
  drawNumberExactMatch: boolean;
  drawDateMismatch: boolean;
  matchedNumbers: string[];
  unmatchedNumbers: string[];
  letterMatched: boolean | null;
  zodiacMatched: boolean | null;
  matchCount: number;
  winningNumbersCount: number;
  isPotentialWinner: boolean;
  statusLevel: 'winner' | 'partial' | 'no_match' | 'not_found' | 'unreadable';
  headlineSi: string;
  summarySi: string;
}

function normalizeLotteryKey(raw: string): string {
  return (raw || '')
    .toLowerCase()
    .replace(/[^a-z0-9\u0D80-\u0DFF]+/g, ' ')
    .trim();
}

function normalizeTicketNumber(raw: string): string {
  const digits = (raw || '').replace(/\D+/g, '');
  if (!digits) return '';
  // Preserve leading zeros only for comparison via canonical integer string when comparing multi-digit numbers
  return digits.replace(/^0+(?=\d)/, '');
}

/**
 * Compares an extracted lottery ticket photo result against live Sri Lanka lottery draws.
 */
export function compareScannedTicketWithDraws(
  ticket: ScannedLotteryTicket,
  draws: SriLankaLotteryDraw[]
): TicketMatchResult {
  if (!ticket.readable || (ticket.numbers.length === 0 && !ticket.letter && !ticket.zodiac)) {
    return {
      matchedDraw: null,
      lotteryNameSi: localizeLotteryNameToSinhala(ticket.lotteryName || ''),
      drawNumberExactMatch: false,
      drawDateMismatch: false,
      matchedNumbers: [],
      unmatchedNumbers: [],
      letterMatched: null,
      zodiacMatched: null,
      matchCount: 0,
      winningNumbersCount: 0,
      isPotentialWinner: false,
      statusLevel: 'unreadable',
      headlineSi: 'ටිකට් පත පැහැදිලිව කියවා ගැනීමට නොහැකි විය',
      summarySi:
        ticket.notesSi ||
        'කරුණාකර හොඳ ආලෝකයක් ඇති තැනක ටිකට් පතේ නම, වාර අංකය සහ අංක පැහැදිලිව පෙනෙන ලෙස නැවත ඡායාරූපයක් ගන්න.',
    };
  }

  const localizedName = localizeLotteryNameToSinhala(ticket.lotteryName || '');
  const targetNameKey = normalizeLotteryKey(ticket.lotteryName || '');
  const targetSiKey = normalizeLotteryKey(localizedName);
  const targetDrawNum = (ticket.drawNumber || '').replace(/\D+/g, '');

  // Find candidate draws by name (EN, SI, or slug)
  const nameCandidates = draws.filter((d) => {
    const enKey = normalizeLotteryKey(d.nameEn);
    const siKey = normalizeLotteryKey(d.nameSi);
    const slugKey = normalizeLotteryKey(d.slug);
    if (!targetNameKey && !targetSiKey) return false;
    return (
      (targetNameKey && (enKey === targetNameKey || slugKey === targetNameKey || enKey.includes(targetNameKey) || targetNameKey.includes(enKey))) ||
      (targetSiKey && (siKey === targetSiKey || siKey.includes(targetSiKey) || targetSiKey.includes(siKey)))
    );
  });

  // Prefer exact draw number match within name candidates, otherwise fall back to latest draw of that lottery
  let matchedDraw: SriLankaLotteryDraw | null = null;
  let drawNumberExactMatch = false;

  if (nameCandidates.length > 0) {
    if (targetDrawNum) {
      const exact = nameCandidates.find((d) => d.drawNumber.replace(/\D+/g, '') === targetDrawNum);
      if (exact) {
        matchedDraw = exact;
        drawNumberExactMatch = true;
      } else {
        matchedDraw = nameCandidates[0];
      }
    } else {
      matchedDraw = nameCandidates[0];
      drawNumberExactMatch = true;
    }
  } else if (targetDrawNum) {
    const byDraw = draws.find((d) => d.drawNumber.replace(/\D+/g, '') === targetDrawNum);
    if (byDraw) {
      matchedDraw = byDraw;
      drawNumberExactMatch = true;
    }
  }

  if (!matchedDraw) {
    return {
      matchedDraw: null,
      lotteryNameSi: localizedName,
      drawNumberExactMatch: false,
      drawDateMismatch: false,
      matchedNumbers: [],
      unmatchedNumbers: ticket.numbers,
      letterMatched: null,
      zodiacMatched: null,
      matchCount: 0,
      winningNumbersCount: 0,
      isPotentialWinner: false,
      statusLevel: 'not_found',
      headlineSi: 'මෙම ලොතරැයිය නවතම ප්‍රතිඵල ලැයිස්තුවේ හමු නොවීය',
      summarySi: `ටිකට් පතේ හඳුනාගත් නම: ${localizedName || 'හඳුනාගත නොහැකි විය'}${
        targetDrawNum ? ` (වාරය ${targetDrawNum})` : ''
      }. කරුණාකර ලොතරැයි ප්‍රතිඵල අලුත් කර නැවත පරීක්ෂා කරන්න හෝ නිල NLB/DLB වෙබ් අඩවිය බලන්න.`,
    };
  }

  const winningBalls = matchedDraw.balls.filter((b) => b.kind !== 'promo');
  const winningLetter = winningBalls.find((b) => b.kind === 'letter')?.value.trim().toUpperCase() || '';
  const winningNumBalls = winningBalls.filter((b) => b.kind !== 'letter');
  const winningNumPool = winningNumBalls.map((b) => normalizeTicketNumber(b.value)).filter(Boolean);

  // Match ticket numbers against winning numbers (consume each winning slot once)
  const remainingPool = [...winningNumPool];
  const matchedNumbers: string[] = [];
  const unmatchedNumbers: string[] = [];

  for (const rawNum of ticket.numbers) {
    const norm = normalizeTicketNumber(rawNum);
    if (!norm) continue;
    const foundIdx = remainingPool.indexOf(norm);
    if (foundIdx >= 0) {
      matchedNumbers.push(rawNum);
      remainingPool.splice(foundIdx, 1);
    } else {
      unmatchedNumbers.push(rawNum);
    }
  }

  let letterMatched: boolean | null = null;
  if (winningLetter && ticket.letter) {
    letterMatched = ticket.letter.trim().toUpperCase() === winningLetter;
  }

  let zodiacMatched: boolean | null = null;
  if (matchedDraw.zodiacSi && ticket.zodiac) {
    const tZodiacSi = localizeZodiacToSinhala(ticket.zodiac).trim().toLowerCase();
    const wZodiacSi = matchedDraw.zodiacSi.trim().toLowerCase();
    const wZodiacEn = (matchedDraw.zodiacEn || '').trim().toLowerCase();
    zodiacMatched =
      tZodiacSi === wZodiacSi || ticket.zodiac.trim().toLowerCase() === wZodiacEn;
  }

  const matchCount = matchedNumbers.length;
  const totalScore = matchCount + (letterMatched ? 1 : 0) + (zodiacMatched ? 1 : 0);
  const drawDateMismatch = Boolean(targetDrawNum && matchedDraw.drawNumber.replace(/\D+/g, '') !== targetDrawNum);

  let statusLevel: TicketMatchResult['statusLevel'] = 'no_match';
  let headlineSi = 'මෙම වාරයේ ජයග්‍රාහී අංක සමඟ ගැලපීමක් නැත';
  let isPotentialWinner = false;

  if (matchCount === winningNumPool.length && winningNumPool.length > 0 && letterMatched !== false && zodiacMatched !== false) {
    statusLevel = 'winner';
    headlineSi = 'සුබ පැතුම්! සියලුම අංක ගැලපේ!';
    isPotentialWinner = true;
  } else if (totalScore >= 1) {
    statusLevel = 'partial';
    headlineSi = `අංක ${matchCount}ක්${letterMatched ? ' + අක්ෂරය' : ''}${zodiacMatched ? ' + ලග්නය' : ''} ගැලපේ!`;
    isPotentialWinner = true;
  }

  const mismatchNote = drawDateMismatch
    ? ` (සැලකිය යුතුයි: ටිකට් පතේ වාරය ${targetDrawNum} වුවත් නවතම ලැබී ඇති ප්‍රතිඵලය වාරය ${matchedDraw.drawNumber} ය.)`
    : '';

  const summarySi = isPotentialWinner
    ? `${matchedDraw.nameSi} (වාරය ${matchedDraw.drawNumber}) සමඟ ඔබේ ටිකට් පතේ ${
        matchedNumbers.length > 0 ? `අංක ${matchedNumbers.join(', ')}` : ''
      }${letterMatched ? `${matchedNumbers.length > 0 ? ' සහ ' : ''}අක්ෂරය ${ticket.letter?.toUpperCase()}` : ''}${
        zodiacMatched ? ` සහ ලග්නය ${matchedDraw.zodiacSi}` : ''
      } ගැලපේ!${mismatchNote} ත්‍යාග හිමිකම් ලබා ගැනීමට පෙර නිල NLB / DLB ටිකට් පත සමඟ තහවුරු කර ගන්න.`
    : `${matchedDraw.nameSi} (වාරය ${matchedDraw.drawNumber}) ප්‍රතිඵලය සමඟ ඔබේ ටිකට් පතේ අංක ගැලපුණේ නැත.${mismatchNote}`;

  return {
    matchedDraw,
    lotteryNameSi: matchedDraw.nameSi,
    drawNumberExactMatch,
    drawDateMismatch,
    matchedNumbers,
    unmatchedNumbers,
    letterMatched,
    zodiacMatched,
    matchCount,
    winningNumbersCount: winningNumPool.length,
    isPotentialWinner,
    statusLevel,
    headlineSi,
    summarySi,
  };
}

