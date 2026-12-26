import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  isAllowedLotteryDetailUrl,
  parseLotteryDetailHtml,
  parseLotteryResultsLkHtml,
} from '../../server/lottery.ts';
import {
  buildLotterySpeechTextSi,
  formatLotteryDateToSinhala,
  isSriLankaLotteryPrompt,
  localizeLotteryNameToSinhala,
  localizeZodiacToSinhala,
  translatePrizePatternToSinhala,
} from './lotteryHelpers.ts';

describe('lotteryHelpers', () => {
  it('detects English, Sinhala, and Singlish lottery prompts without hijacking builds', () => {
    const positives = [
      'lottery',
      'Lottery',
      'sri lanka lottery',
      'nlb',
      'dlb',
      'govisetha',
      'ලොතරැයි',
      'ලොතරැයි දිනුම්',
      'අද ලොතරැයි',
      'මහජන සම්පත',
      'lottery results pennanna',
    ];
    for (const p of positives) {
      assert.equal(isSriLankaLotteryPrompt(p), true, `Expected true for "${p}"`);
    }

    const negatives = [
      'build a lottery website',
      'create a lottery checker web app',
      'hello how are you',
      'news',
      'tv',
    ];
    for (const n of negatives) {
      assert.equal(isSriLankaLotteryPrompt(n), false, `Expected false for "${n}"`);
    }
  });

  it('localizes lottery names, zodiac signs, dates, and prize patterns into Sinhala', () => {
    assert.equal(localizeLotteryNameToSinhala('Mahajana Sampatha'), 'මහජන සම්පත');
    assert.equal(localizeLotteryNameToSinhala('Govisetha'), 'ගොවිසෙත');
    assert.equal(localizeLotteryNameToSinhala('Lagna Wasana'), 'ලග්න වාසනාව');
    assert.equal(localizeLotteryNameToSinhala('Ada Kotipathi'), 'අද කෝටිපති');
    assert.equal(localizeZodiacToSinhala('Scorpio'), 'වෘශ්චික');
    assert.equal(localizeZodiacToSinhala('Virgo'), 'කන්‍යා');
    assert.equal(formatLotteryDateToSinhala('Dec 22, 2026'), '2026 දෙසැම්බර් 22');
    assert.equal(
      formatLotteryDateToSinhala('Tuesday, December 22, 2026'),
      '2026 දෙසැම්බර් 22 (අඟහරුවාදා)'
    );
    assert.match(translatePrizePatternToSinhala('4 Numbers + English Letter'), /අංක 4/);
  });

  it('validates allowed lottery detail URLs safely', () => {
    assert.equal(
      isAllowedLotteryDetailUrl('https://lotteryresults.lk/results/ada-kotipathi/draw-3209/'),
      true
    );
    assert.equal(isAllowedLotteryDetailUrl('http://127.0.0.1/admin'), false);
    assert.equal(isAllowedLotteryDetailUrl('https://evil.example.com/results'), false);
  });

  it('parses NLB/DLB cards including zodiac, super ball, and multi-tier rows', () => {
    const sampleHtml = `
      <div class="lrlk-v1040-home-summary">
        <div><span>Latest draw date</span><strong>Tuesday, December 22, 2026</strong></div>
        <div><span>Last updated</span><strong>Dec 22, 2026 11:00 PM</strong></div>
      </div>
      <article class="lrlk-v1200-result-card">
        <div class="lrlk-v1200-card-head">
          <div class="lrlk-v1200-logo"><img data-src="https://lotteryresults.lk/wp-content/uploads/2026/06/mega.png" /></div>
          <div class="lrlk-v1200-card-title">
            <span class="lrlk-v1200-board-name">NLB lottery</span>
            <h3><a href="https://lotteryresults.lk/results/mega-power/draw-2757/">Mega Power</a></h3>
          </div>
        </div>
        <div class="lrlk-v1200-draw-meta"><span>Draw <strong>2757</strong></span><span>Dec 22, 2026</span></div>
        <div class="lrlk-v1200-winning">
          <div class="lrlk-nlb-number-row">
            <span class="lrlk-ball lrlk-letter">Z</span>
            <span class="lrlk-ball lrlk-super-number">12</span>
            <span class="lrlk-ball lrlk-number">9</span>
            <span class="lrlk-ball lrlk-number">30</span>
          </div>
        </div><div class="lrlk-v1200-card-footer"></div>
      </article>
      <article class="lrlk-v1200-result-card">
        <div class="lrlk-v1200-card-head">
          <div class="lrlk-v1200-logo"></div>
          <div class="lrlk-v1200-card-title">
            <span class="lrlk-v1200-board-name">DLB lottery</span>
            <h3><a href="https://lotteryresults.lk/results/lagna-wasana/draw-5095/">Lagna Wasana</a></h3>
          </div>
        </div>
        <div class="lrlk-v1200-draw-meta"><span>Draw <strong>5095</strong></span><span>Dec 22, 2026</span></div>
        <div class="lrlk-v1200-winning">
          <div class="lrlk-zodiac-line"><span class="lrlk-zodiac-label"><strong>Scorpio</strong><small>වෘශ්චික</small></span></div>
          <div class="lrlk-nlb-number-row">
            <span class="lrlk-ball lrlk-number">35</span>
            <span class="lrlk-ball lrlk-number">37</span>
          </div>
        </div><div class="lrlk-v1200-card-footer"></div>
      </article>
    `;
    const parsed = parseLotteryResultsLkHtml(sampleHtml);
    assert.equal(parsed.draws.length, 2);
    assert.equal(parsed.nlbCount, 1);
    assert.equal(parsed.dlbCount, 1);
    const mega = parsed.draws.find((d) => d.slug === 'mega-power');
    assert.ok(mega);
    assert.equal(mega.nameSi, 'මෙගා පවර්');
    assert.equal(mega.balls[0].kind, 'letter');
    assert.equal(mega.balls[1].kind, 'super');
    const lagna = parsed.draws.find((d) => d.slug === 'lagna-wasana');
    assert.ok(lagna);
    assert.equal(lagna.zodiacSi, 'වෘශ්චික');
    assert.match(buildLotterySpeechTextSi(parsed.draws), /ලග්න වාසනාව/);
  });

  it('parses prize breakdown tables accurately', () => {
    const html = `
      <div>Super Prize: Rs. 50,000,000</div>
      <table>
        <tr><td>Any 2 Numbers</td><td>Rs.200</td></tr>
        <tr><td>4 Numbers + English Letter</td><td>Rs.50,000,000</td></tr>
      </table>
    `;
    const detail = parseLotteryDetailHtml(
      html,
      'https://lotteryresults.lk/results/ada-kotipathi/draw-3209/'
    );
    assert.equal(detail.drawNumber, '3209');
    assert.equal(detail.prizeTiers.length, 2);
    assert.equal(detail.prizeTiers[1].prize, 'රු. 50,000,000');
    assert.match(detail.prizeTiers[1].patternSi, /අංක 4/);
  });

  it('compares scanned lottery ticket numbers against live draws accurately', async () => {
    const { compareScannedTicketWithDraws } = await import('./lotteryHelpers.ts');
    const draws = [
      {
        id: 'govisetha-1',
        slug: 'govisetha',
        board: 'NLB' as const,
        boardNameSi: 'ජාතික ලොතරැයි මණ්ඩලය',
        nameEn: 'Govisetha',
        nameSi: 'ගොවිසෙත',
        drawNumber: '4100',
        drawDateEn: 'Dec 24, 2026',
        drawDateSi: '2026 දෙසැම්බර් 24',
        detailUrl: 'https://lotteryresults.lk/results/govisetha/draw-4100/',
        balls: [
          { value: 'K', kind: 'letter' as const },
          { value: '09', kind: 'number' as const },
          { value: '24', kind: 'number' as const },
          { value: '45', kind: 'number' as const },
          { value: '62', kind: 'number' as const },
        ],
      },
    ];

    const fullWin = compareScannedTicketWithDraws(
      {
        readable: true,
        lotteryName: 'Govisetha',
        drawNumber: '4100',
        letter: 'k',
        numbers: ['9', '24', '45', '62'],
      },
      draws
    );
    assert.equal(fullWin.statusLevel, 'winner');
    assert.equal(fullWin.matchCount, 4);
    assert.equal(fullWin.letterMatched, true);
    assert.equal(fullWin.isPotentialWinner, true);

    const partial = compareScannedTicketWithDraws(
      {
        readable: true,
        lotteryName: 'ගොවිසෙත',
        drawNumber: '4099',
        letter: 'A',
        numbers: ['09', '11', '45', '77'],
      },
      draws
    );
    assert.equal(partial.statusLevel, 'partial');
    assert.equal(partial.matchCount, 2);
    assert.equal(partial.letterMatched, false);
    assert.equal(partial.drawDateMismatch, true);

    const blurry = compareScannedTicketWithDraws(
      { readable: false, lotteryName: '', numbers: [] },
      draws
    );
    assert.equal(blurry.statusLevel, 'unreadable');
    assert.equal(blurry.isPotentialWinner, false);
  });
});

