import fs from 'node:fs';
import path from 'node:path';

interface CachedCodebaseMap {
  summary: string;
  files: string[];
  routes: string[];
  collections: string[];
  expiresAt: number;
}

const CACHE_TTL_MS = 60_000;
let cachedMap: CachedCodebaseMap | null = null;

function listFilesSafe(relDir: string, extRegex: RegExp, excludeRegex?: RegExp): string[] {
  try {
    const absDir = path.join(process.cwd(), relDir);
    if (!fs.existsSync(absDir)) return [];
    return fs
      .readdirSync(absDir)
      .filter((name) => extRegex.test(name) && (!excludeRegex || !excludeRegex.test(name)))
      .sort()
      .map((name) => `${relDir}/${name}`);
  } catch {
    return [];
  }
}

function extractExpressRoutes(): string[] {
  try {
    const serverPath = path.join(process.cwd(), 'server.ts');
    if (!fs.existsSync(serverPath)) return [];
    const text = fs.readFileSync(serverPath, 'utf8');
    const rx = /app\.(get|post|put|patch|delete)\(\s*['"](\/api\/[^'"]+)['"]/gi;
    const found = new Set<string>();
    let match: RegExpExecArray | null;
    while ((match = rx.exec(text)) !== null) {
      found.add(`${match[1].toUpperCase()} ${match[2]}`);
    }
    return Array.from(found).sort();
  } catch {
    return [];
  }
}

function extractFirestoreCollections(): string[] {
  try {
    const rulesPath = path.join(process.cwd(), 'firestore.rules');
    if (!fs.existsSync(rulesPath)) return [];
    const text = fs.readFileSync(rulesPath, 'utf8');
    const rx = /match\s+(\/[a-zA-Z0-9_{}/-]+)\s*\{/g;
    const found = new Set<string>();
    let match: RegExpExecArray | null;
    while ((match = rx.exec(text)) !== null) {
      const p = match[1];
      if (p.includes('{userId}') || p.startsWith('/users')) {
        found.add(p);
      }
    }
    return Array.from(found).sort();
  } catch {
    return [];
  }
}

export function getLiveCodebaseSnapshot(): CachedCodebaseMap {
  if (cachedMap && Date.now() < cachedMap.expiresAt) {
    return cachedMap;
  }

  const components = listFilesSafe('src/components', /\.tsx$/);
  const services = listFilesSafe('src/services', /\.ts$/);
  const utils = listFilesSafe('src/utils', /\.ts$/, /\.test\.ts$/);
  const serverModules = listFilesSafe('server', /\.ts$/);
  const routes = extractExpressRoutes();
  const collections = extractFirestoreCollections();

  const files = ['src/App.tsx', 'server.ts', 'firestore.rules', ...components, ...services, ...utils, ...serverModules];

  const summary = [
    '[LIVE CODEBASE ARCHITECTURE SNAPSHOT — ACTUAL FILES IN THIS REPO]',
    `- Entry Points: src/App.tsx, server.ts, firestore.rules`,
    `- UI Components (${components.length}): ${components.map((f) => path.basename(f)).join(', ')}`,
    `- Client Services (${services.length}): ${services.map((f) => path.basename(f)).join(', ')}`,
    `- Shared Utils (${utils.length}): ${utils.map((f) => path.basename(f)).join(', ')}`,
    `- Server Modules (${serverModules.length}): ${serverModules.map((f) => path.basename(f)).join(', ')}`,
    `- Active Backend API Routes (${routes.length}): ${routes.slice(0, 45).join(', ')}`,
    collections.length > 0 ? `- Firestore Paths: ${collections.join(', ')}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  cachedMap = {
    summary,
    files,
    routes,
    collections,
    expiresAt: Date.now() + CACHE_TTL_MS,
  };
  return cachedMap;
}

export function getLiveCodebaseMapSummary(): string {
  return getLiveCodebaseSnapshot().summary;
}

interface KeywordFileRule {
  pattern: RegExp;
  paths: string[];
}

const KEYWORD_FILE_RULES: KeywordFileRule[] = [
  {
    pattern: /price|store|shop|භාණ්ඩ|මිල|වෙළඳසැල්|product/i,
    paths: ['src/components/ProductPriceFinderModal.tsx', 'server/assistantTools.ts', 'src/utils/assistantTools.ts', 'src/services/geminiService.ts'],
  },
  {
    pattern: /reminder|task|alert|alarm|මතක්|වැඩ|දෛනික/i,
    paths: ['src/components/RemindersModal.tsx', 'server/assistantTools.ts', 'src/services/firestoreService.ts', 'firestore.rules', 'src/utils/assistantTools.ts'],
  },
  {
    pattern: /voice\s*note|note|සටහන්|හඬ\s*සටහන්|txt/i,
    paths: ['src/components/VoiceNotesModal.tsx', 'server/assistantTools.ts', 'src/services/driveStorageService.ts', 'src/services/firestoreService.ts'],
  },
  {
    pattern: /excel|xlsx|spreadsheet|csv|sheet|row|column|පේළි|තීරු/i,
    paths: ['src/components/VoiceExcelEditorModal.tsx', 'src/utils/xlsxHelpers.ts', 'server/gemini.ts'],
  },
  {
    pattern: /lottery|ලොතරැයි|nlb|dlb|ticket|දිනුම්/i,
    paths: ['src/components/SriLankaLotteryView.tsx', 'server/lottery.ts', 'src/utils/lotteryHelpers.ts'],
  },
  {
    pattern: /news|පුවත්|bbc|rss|headline/i,
    paths: ['src/components/SriLankaNewsCard.tsx', 'server/news.ts'],
  },
  {
    pattern: /cricket|match|ලකුණු|ක්‍රිකට්|මැච්|scorecard|iptv/i,
    paths: ['src/components/LiveMatchCard.tsx', 'server/matchLive.ts', 'src/utils/matchHelpers.ts', 'src/services/matchService.ts', 'src/components/LiveIptvCard.tsx', 'server/iptvCatalog.ts'],
  },
  {
    pattern: /admin\s*help|ඇඩ්මින්|bug|error|issue|report\s*issue|fix\s*folder|new\s*idea|ප්‍රොම්ට්|prompt|promt/i,
    paths: ['src/components/AdminHelpCard.tsx', 'src/utils/adminHelp.ts', 'src/utils/appAdvisor.ts', 'server/codebaseMap.ts', 'server/gemini.ts'],
  },
  {
    pattern: /live\s*voice|mic|microphone|voice|හඬ|කටහඬ|tts|speech|wake|transcribe/i,
    paths: ['src/components/LiveVoiceOverlay.tsx', 'src/utils/voiceActivity.ts', 'src/utils/voicePlayer.ts', 'server/gemini.ts'],
  },
  {
    pattern: /video|film|song|mp3|iptv|story|drama|කතා|වීඩියෝ|ගීත|සින්දු|subtitle|srt|vtt|උපසිරැසි|චිත්‍රපට/i,
    paths: ['src/components/FreeSinhalaMoviePlayer.tsx', 'src/utils/subtitleHelpers.ts', 'src/components/VideoMediaModal.tsx', 'src/components/LiveIptvCard.tsx', 'src/components/StoryDramaCard.tsx', 'server/videoExtractor.ts', 'server/songExtractor.ts', 'server/iptvCatalog.ts'],
  },
  {
    pattern: /call|friend|contact|inbox|ඇමතුම්|යහළු/i,
    paths: ['src/components/WebCallModal.tsx', 'src/components/InboxModal.tsx', 'server/callSignaling.ts'],
  },
  {
    pattern: /browser|website|web\s*app|html|css|code|build|builder|canvas|manifest|වෙබ්/i,
    paths: ['src/components/WebBrowserModal.tsx', 'src/components/FullScreenCanvas.tsx', 'src/utils/codeParser.ts', 'server/webBrowser.ts', 'server/siteInspector.ts', 'server/gemini.ts'],
  },
  {
    pattern: /storage|1\s*gb|1gb|drive|upload|folder|file|ගබඩා|ගොනු|login|auth|firebase|firestore|account|ගිණුම/i,
    paths: ['src/services/driveStorageService.ts', 'src/services/firestoreService.ts', 'src/components/EmailAuthModal.tsx', 'firestore.rules'],
  },
  {
    pattern: /photo|image|picture|ඡායාරූප|පින්තූර|ෆොටෝ|studio|edit\s*photo|gallery|card/i,
    paths: ['server/entityPhoto.ts', 'src/utils/entityPhotoHelpers.ts', 'src/components/PhotoStudioCanvas.tsx', 'src/components/GooglePhotosCard.tsx'],
  },
  {
    pattern: /chat|reply|පිළිතුර|සෙවුම|search|stall|weather|කාලගුණ|වැසි|exchange|dollar|ඩොලර්|fx/i,
    paths: ['src/components/ChatStage.tsx', 'server/liveFacts.ts', 'server/gemini.ts', 'server.ts', 'src/utils/codeParser.ts'],
  },
  {
    pattern: /menu|drawer|nav|sidebar|theme|ui|mobile|desktop|button|බොත්තම|මෙනුව/i,
    paths: ['src/components/WorkspaceDrawer.tsx', 'src/components/TopNav.tsx', 'src/components/FloatingComposer.tsx', 'src/App.tsx'],
  },
];

/**
 * Matches a user bug report, question, or feature idea against real existing files in this repository
 * so generated AI Studio prompts name actual code files instead of guessing.
 */
export function findRelevantCodebaseFiles(query: string, maxFiles = 8): string[] {
  const text = (query ?? '').trim();
  if (!text) return ['src/App.tsx', 'server.ts'];

  const snapshot = getLiveCodebaseSnapshot();
  const existingSet = new Set(snapshot.files);
  const picked = new Set<string>();

  // 1. Highest priority: direct filename mentions inside the query
  const lower = text.toLowerCase();
  for (const file of snapshot.files) {
    const base = path.basename(file).toLowerCase();
    const stem = base.replace(/\.(tsx|ts)$/, '');
    if (stem.length >= 5 && lower.includes(stem)) {
      picked.add(file);
    }
  }

  // 2. Specific feature keyword rules before generic chat/photo rules
  for (const rule of KEYWORD_FILE_RULES) {
    if (rule.pattern.test(text)) {
      for (const p of rule.paths) {
        if (existingSet.has(p)) {
          picked.add(p);
        }
      }
    }
  }

  if (picked.size === 0) {
    return ['src/App.tsx', 'src/components/ChatStage.tsx', 'src/components/WorkspaceDrawer.tsx', 'server.ts'];
  }

  return Array.from(picked).slice(0, maxFiles);
}
