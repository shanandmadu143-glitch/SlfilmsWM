import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  abbreviateTeamName,
  extractCricinfoMatchId,
  parseCricinfoRssTitle,
  parseLiveMatchPrompt,
  pickBestMatchIptvChannels,
} from './matchHelpers.ts';
import type { IptvChannelItem } from './iptvHelpers.ts';

describe('parseLiveMatchPrompt', () => {
  it('detects Sinhala, Singlish, and English cricket score requests', () => {
    const sl = parseLiveMatchPrompt('Sri Lanka match එකේ ලකුණු කොහොමද?');
    assert.ok(sl);
    assert.equal(sl?.focusTeam, 'Sri Lanka');

    const en = parseLiveMatchPrompt('Show live cricket match');
    assert.ok(en);
    assert.equal(en?.focusTeam, null);

    const si = parseLiveMatchPrompt('අද ක්‍රිකට් මැච් එකේ ලකුණු කීයද?');
    assert.ok(si);

    const vs = parseLiveMatchPrompt('Australia vs New Zealand live score');
    assert.ok(vs);
    assert.equal(vs?.focusTeam, 'Australia');
  });

  it('ignores app building and unrelated prompts', () => {
    assert.equal(parseLiveMatchPrompt('Build a cricket live score app'), null);
    assert.equal(parseLiveMatchPrompt('Sri Lanka weather today'), null);
    assert.equal(parseLiveMatchPrompt('අද ලොතරැයි ප්‍රතිඵල'), null);
    assert.equal(parseLiveMatchPrompt('Hello how are you?'), null);
  });
});

describe('parseCricinfoRssTitle', () => {
  it('parses live batting match with two scores', () => {
    const m = parseCricinfoRssTitle(
      'Sydney Sixers 169/7  v Brisbane Heat 142/6 *',
      'http://www.cricinfo.com/ci/engine/match/1545509.html?CMP=OTC-RSS'
    );
    assert.ok(m);
    assert.equal(m?.status, 'live');
    assert.equal(m?.teamA.name, 'Sydney Sixers');
    assert.equal(m?.teamA.score, '169/7');
    assert.equal(m?.teamA.wickets, '7');
    assert.equal(m?.teamA.isBatting, false);
    assert.equal(m?.teamB.name, 'Brisbane Heat');
    assert.equal(m?.teamB.score, '142/6');
    assert.equal(m?.teamB.isBatting, true);
    assert.equal(m?.id, 'cric-1545509');
    assert.equal(m?.matchUrl, 'https://www.cricinfo.com/ci/engine/match/1545509.html');
  });

  it('parses upcoming match with no scores', () => {
    const m = parseCricinfoRssTitle(
      'South Africa Women v India Women',
      'http://www.cricinfo.com/ci/engine/match/1548868.html?CMP=OTC-RSS'
    );
    assert.ok(m);
    assert.equal(m?.status, 'upcoming');
    assert.equal(m?.statusLabelSi, 'ළඟදීම');
    assert.equal(m?.teamA.shortName, 'SA-W');
    assert.equal(m?.teamB.shortName, 'IND-W');
  });

  it('abbreviates common teams and extracts match ID', () => {
    assert.equal(abbreviateTeamName('Sri Lanka'), 'SL');
    assert.equal(abbreviateTeamName('New Zealand'), 'NZ');
    assert.equal(extractCricinfoMatchId('https://www.cricinfo.com/ci/engine/match/1528713.html'), '1528713');
  });
});

describe('pickBestMatchIptvChannels', () => {
  it('ranks live cricket & Sri Lanka sports channels ahead of offline generic ones', () => {
    const sample: IptvChannelItem[] = [
      {
        id: 'Generic.us',
        name: 'Random TV',
        altNames: [],
        country: 'US',
        categories: ['general'],
        logoUrl: '',
        streamUrl: 'http://example.com/a.m3u8',
        quality: '360p',
        isLive: false,
      },
      {
        id: 'TalentTV.lk',
        name: 'Talent TV',
        altNames: [],
        country: 'LK',
        categories: ['sports'],
        logoUrl: 'https://example.com/logo.png',
        streamUrl: 'https://example.com/lk.m3u8',
        quality: '360p',
        isLive: true,
      },
      {
        id: 'WillowCricket.us',
        name: 'Willow Cricket',
        altNames: [],
        country: 'US',
        categories: ['sports'],
        logoUrl: 'https://example.com/w.png',
        streamUrl: 'https://example.com/w.m3u8',
        quality: '360p',
        isLive: true,
      },
    ];
    const ranked = pickBestMatchIptvChannels(sample, null);
    assert.equal(ranked[0].id, 'WillowCricket.us');
    assert.equal(ranked[1].id, 'TalentTV.lk');
    assert.equal(ranked[2].id, 'Generic.us');
  });
});
