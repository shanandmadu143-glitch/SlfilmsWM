import test from 'node:test';
import assert from 'node:assert/strict';
import {
  WASANA_APP_KNOWLEDGE_SUMMARY,
  extractAiStudioPromptCard,
  isAboutThisAppDiscussion,
  isPromptRequestForAiStudio,
  resolveAppAdvisorMode,
} from './appAdvisor';

test('WASANA_APP_KNOWLEDGE_SUMMARY accurately lists built Wasana AI features and creator', () => {
  assert.ok(WASANA_APP_KNOWLEDGE_SUMMARY.includes('WAYL Ranaweera'));
  assert.ok(WASANA_APP_KNOWLEDGE_SUMMARY.includes('Open-Meteo'));
  assert.ok(WASANA_APP_KNOWLEDGE_SUMMARY.includes('Voice Notes'));
  assert.ok(WASANA_APP_KNOWLEDGE_SUMMARY.includes('Excel'));
  assert.ok(WASANA_APP_KNOWLEDGE_SUMMARY.includes('Reminders'));
  assert.ok(WASANA_APP_KNOWLEDGE_SUMMARY.includes('Product Photo Price Finder'));
  assert.ok(WASANA_APP_KNOWLEDGE_SUMMARY.includes('Lottery Scanner'));
});

test('isPromptRequestForAiStudio catches Sinhala, Singlish, and English prompt/promt requests', () => {
  assert.equal(isPromptRequestForAiStudio('ඒක හදන්න ai studio එකට දෙන්න promt එකක් ලබාදෙන්න'), true);
  assert.equal(isPromptRequestForAiStudio('මට 100%ක් වැඩ කරන සිංහල prompt එකක් දෙන්න'), true);
  assert.equal(isPromptRequestForAiStudio('Give me an AI Studio prompt for this feature'), true);
  assert.equal(isPromptRequestForAiStudio('copy කරගන්න prompt එක දෙන්න'), true);
  assert.equal(isPromptRequestForAiStudio('Build a coffee shop website'), false);
  assert.equal(isPromptRequestForAiStudio('කොළඹ කාලගුණය කොහොමද?'), false);
});

test('isAboutThisAppDiscussion detects questions and planning chats about Wasana AI itself', () => {
  assert.equal(isAboutThisAppDiscussion('මෙම ai app එකේ තියෙන දේවල් මොනවද?'), true);
  assert.equal(isAboutThisAppDiscussion('මේ app එකට අලුතින් PDF merge එකතු කරන්න පුලුවන්ද?'), true);
  assert.equal(isAboutThisAppDiscussion('තව මොනවද වෙනස්කම් කරන්න ඕන?'), true);
  assert.equal(isAboutThisAppDiscussion('Can we add dark/light theme toggle to this app?'), true);
  assert.equal(isAboutThisAppDiscussion('Build a bakery website'), false);
  assert.equal(isAboutThisAppDiscussion('අද ඩොලර් එකේ මිල කීයද?'), false);
});

test('resolveAppAdvisorMode routes prompt requests, app questions, and general follow-ups cleanly', () => {
  assert.equal(resolveAppAdvisorMode('ඒකට ai studio promt එකක් දෙන්න'), 'generate_prompt');
  assert.equal(resolveAppAdvisorMode('මෙම ai app එක ගැන කියන්න'), 'discuss_app');
  assert.equal(
    resolveAppAdvisorMode('ඔව්, mobile එකටත් button එකක් දාන්න', 'මෙය Wasana AI වෙත එකතු කරන්න පුළුවන්. වෙනස්කම් මොනවද?'),
    'discuss_app'
  );
  assert.equal(resolveAppAdvisorMode('කොළඹ කාලගුණය කොහොමද?'), 'none');
  assert.equal(resolveAppAdvisorMode('සීගිරිය ඡායාරූප පෙන්වන්න'), 'none');
});

test('extractAiStudioPromptCard cleanly parses marker-wrapped copyable Sinhala prompt blocks', () => {
  const reply = [
    'මෙන්න ඔබ කතාබස් කළ විශේෂාංගය සඳහා සම්පූර්ණ AI Studio Prompt එක:',
    '<!-- AI_STUDIO_PROMPT_START -->',
    'මෙම වාසනා (Wasana AI) යෙදුමට PDF Merge විශේෂාංගය එක් කරන්න...',
    '<!-- AI_STUDIO_PROMPT_END -->',
    'මෙය copy කර AI Studio වෙත ලබාදෙන්න.',
  ].join('\n');

  const card = extractAiStudioPromptCard(reply);
  assert.ok(card);
  assert.equal(card?.beforeText, 'මෙන්න ඔබ කතාබස් කළ විශේෂාංගය සඳහා සම්පූර්ණ AI Studio Prompt එක:');
  assert.equal(card?.promptText, 'මෙම වාසනා (Wasana AI) යෙදුමට PDF Merge විශේෂාංගය එක් කරන්න...');
  assert.equal(card?.afterText, 'මෙය copy කර AI Studio වෙත ලබාදෙන්න.');
  assert.equal(extractAiStudioPromptCard('Plain answer without prompt markers'), null);
});
