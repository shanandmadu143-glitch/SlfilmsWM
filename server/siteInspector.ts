import { createServerGeminiClient } from './gemini.ts';
import { assertPublicRemoteUrl } from './videoExtractor.ts';

export interface WebsiteInspectionReport {
  requestedTarget: string;
  finalUrl: string;
  accessible: boolean;
  statusCode?: number;
  blockedReason?: string;
  title?: string;
  description?: string;
  generator?: string;
  serverHeader?: string;
  poweredBy?: string;
  techStack: string[];
  fonts: string[];
  cssVariables: string[];
  semanticTags: string[];
  stylesheetCount: number;
  scriptCount: number;
  externalHosts: string[];
  headings: string[];
  textExcerpt: string;
  geminiUrlSummary?: string;
}

const INSPECTOR_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const MAX_HTML_BYTES = 1_200_000;

const COMMON_FILE_EXTENSIONS = new Set([
  'xlsx',
  'xls',
  'csv',
  'mp3',
  'mp4',
  'wav',
  'ogg',
  'webm',
  'png',
  'jpg',
  'jpeg',
  'webp',
  'gif',
  'svg',
  'pdf',
  'zip',
  'rar',
  'json',
  'xml',
  'txt',
  'doc',
  'docx',
]);

export function normalizeWebsiteCandidate(rawInput: string): string | null {
  const trimmed = (rawInput ?? '').trim();
  if (!trimmed) return null;

  const explicitUrl = trimmed.match(/https?:\/\/[^\s<>"'`]+/i);
  let candidate = explicitUrl ? explicitUrl[0] : trimmed;

  if (!explicitUrl) {
    const domainMatch = trimmed.match(
      /\b([a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9-]{2,})+)\b/
    );
    if (!domainMatch) return null;
    const ext = domainMatch[1].split('.').pop()?.toLowerCase() ?? '';
    if (COMMON_FILE_EXTENSIONS.has(ext)) return null;
    candidate = `https://${domainMatch[1]}`;
  }

  candidate = candidate.replace(/[),.;!?]+$/, '');

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

function decodeBasicEntities(input: string): string {
  return input
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, ' ');
}

function extractMetaContent(html: string, key: string): string | undefined {
  const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const forward = new RegExp(
    `<meta[^>]+(?:name|property)=["']${escaped}["'][^>]+content=["']([^"']+)["'][^>]*>`,
    'i'
  );
  const reverse = new RegExp(
    `<meta[^>]+content=["']([^"']+)["'][^>]+(?:name|property)=["']${escaped}["'][^>]*>`,
    'i'
  );
  const match = html.match(forward) ?? html.match(reverse);
  const val = match?.[1]?.trim();
  return val ? decodeBasicEntities(val).slice(0, 320) : undefined;
}

function extractAllMatches(text: string, regex: RegExp, limit: number): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  let m: RegExpExecArray | null;
  while ((m = regex.exec(text)) !== null && out.length < limit) {
    const val = (m[1] ?? '').trim();
    if (val && !seen.has(val)) {
      seen.add(val);
      out.push(val);
    }
  }
  return out;
}

function detectTechStack(html: string, headers: Headers): string[] {
  const stack = new Set<string>();
  const lowerHtml = html.toLowerCase();
  const server = (headers.get('server') ?? '').toLowerCase();
  const powered = (headers.get('x-powered-by') ?? '').toLowerCase();

  if (headers.get('cf-ray') || server.includes('cloudflare')) stack.add('Cloudflare CDN/WAF');
  if (headers.get('x-vercel-id') || server.includes('vercel')) stack.add('Vercel');
  if (headers.get('x-nf-request-id') || server.includes('netlify')) stack.add('Netlify');
  if (powered.includes('next.js') || lowerHtml.includes('__next_data__') || lowerHtml.includes('/_next/')) {
    stack.add('Next.js (React SSR/SSG)');
  }
  if (
    lowerHtml.includes('data-reactroot') ||
    lowerHtml.includes('react-dom') ||
    lowerHtml.includes('__react') ||
    lowerHtml.includes('/static/js/')
  ) {
    stack.add('React');
  }
  if (lowerHtml.includes('__nuxt__') || lowerHtml.includes('/_nuxt/')) stack.add('Nuxt (Vue)');
  if (lowerHtml.includes('data-v-') || lowerHtml.includes('vue.global') || lowerHtml.includes('__vue')) {
    stack.add('Vue.js');
  }
  if (lowerHtml.includes('ng-version') || lowerHtml.includes('<app-root')) stack.add('Angular');
  if (lowerHtml.includes('__svelte') || lowerHtml.includes('_app/immutable')) stack.add('Svelte / SvelteKit');
  if (lowerHtml.includes('/@vite/client') || lowerHtml.includes('vite')) stack.add('Vite');
  if (lowerHtml.includes('tailwindcss') || /--tw-[a-z-]+/.test(lowerHtml)) stack.add('Tailwind CSS');
  if (lowerHtml.includes('bootstrap')) stack.add('Bootstrap');
  if (lowerHtml.includes('wp-content/') || lowerHtml.includes('wp-includes/')) stack.add('WordPress (PHP)');
  if (lowerHtml.includes('cdn.shopify.com') || lowerHtml.includes('shopify.theme')) stack.add('Shopify Liquid');
  if (lowerHtml.includes('wixstatic.com')) stack.add('Wix');
  if (lowerHtml.includes('squarespace.com')) stack.add('Squarespace');
  if (lowerHtml.includes('firebase')) stack.add('Firebase');
  if (lowerHtml.includes('googletagmanager.com') || lowerHtml.includes('google-analytics.com')) {
    stack.add('Google Tag Manager / Analytics');
  }
  if (lowerHtml.includes('jquery')) stack.add('jQuery');
  if (lowerHtml.includes('gsap')) stack.add('GSAP Animation');
  if (lowerHtml.includes('three.min.js') || lowerHtml.includes('three.module')) stack.add('Three.js / WebGL');
  if (powered.includes('express')) stack.add('Express.js');
  if (powered.includes('php')) stack.add('PHP');
  if (server.includes('nginx')) stack.add('Nginx');
  if (server.includes('apache')) stack.add('Apache');

  if (lowerHtml.includes('<!doctype html>')) {
    stack.add('HTML5');
  }
  if (/<style[\s>]/i.test(html) || /<link[^>]+rel=["']stylesheet["']/i.test(html)) {
    stack.add('CSS3');
  }
  if (/<script[\s>]/i.test(html)) {
    stack.add('JavaScript');
  }

  return Array.from(stack);
}

async function readBoundedHtml(response: Response): Promise<string> {
  if (!response.body) {
    return (await response.text()).slice(0, MAX_HTML_BYTES);
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      const remaining = MAX_HTML_BYTES - total;
      if (remaining <= 0) break;
      chunks.push(value.length > remaining ? value.subarray(0, remaining) : value);
      total += Math.min(value.length, remaining);
      if (total >= MAX_HTML_BYTES) break;
    }
  }
  try {
    await reader.cancel();
  } catch {
    // ignore cancel error
  }
  return Buffer.concat(chunks).toString('utf8');
}

async function safeFetchSiteWithRedirects(
  initialUrl: string,
  maxHops = 5
): Promise<{ response: Response; finalUrl: string }> {
  let currentUrl = initialUrl;
  for (let hop = 0; hop <= maxHops; hop++) {
    const valid = await assertPublicRemoteUrl(currentUrl);
    const response = await fetch(valid.toString(), {
      method: 'GET',
      redirect: 'manual',
      headers: {
        'User-Agent': INSPECTOR_UA,
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9',
      },
      signal: AbortSignal.timeout(8000),
    });

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location');
      if (!location) {
        return { response, finalUrl: valid.toString() };
      }
      currentUrl = new URL(location, valid).toString();
      continue;
    }

    return { response, finalUrl: valid.toString() };
  }

  throw new Error('Too many redirects while inspecting website.');
}

async function fetchGroundedWebsiteContextWithGeminiServer(
  targetUrl: string,
  userQuestion: string,
  overrideApiKey?: string
): Promise<string> {
  try {
    const ai = createServerGeminiClient(overrideApiKey);
    const interaction = await ai.interactions.create({
      model: 'gemini-3.5-flash-lite',
      input: `Inspect ${targetUrl} and summarize factually what this website does, its main sections/services, and its visible frontend/web tech architecture to help answer: ${userQuestion.slice(0, 400)}`,
      tools: [{ type: 'url_context' }, { type: 'google_search' }],
      store: false,
    });
    return (interaction.output_text ?? '').trim().slice(0, 1800);
  } catch {
    return '';
  }
}

export async function inspectWebsiteServer(
  rawTarget: string,
  userQuestion = '',
  overrideApiKey?: string
): Promise<WebsiteInspectionReport | null> {
  const normalizedUrl = normalizeWebsiteCandidate(rawTarget);
  if (!normalizedUrl) return null;

  try {
    // Ensure SSRF guard passes before touching the network
    await assertPublicRemoteUrl(normalizedUrl);
  } catch (err) {
    return {
      requestedTarget: rawTarget,
      finalUrl: normalizedUrl,
      accessible: false,
      blockedReason: err instanceof Error ? err.message : 'Blocked website target.',
      techStack: [],
      fonts: [],
      cssVariables: [],
      semanticTags: [],
      stylesheetCount: 0,
      scriptCount: 0,
      externalHosts: [],
      headings: [],
      textExcerpt: '',
    };
  }

  try {
    const { response, finalUrl } = await safeFetchSiteWithRedirects(normalizedUrl);
    const statusCode = response.status;
    const html = await readBoundedHtml(response);

    const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const title = titleMatch?.[1]
      ? decodeBasicEntities(titleMatch[1].replace(/\s+/g, ' ').trim()).slice(0, 180)
      : undefined;
    const description =
      extractMetaContent(html, 'description') ||
      extractMetaContent(html, 'og:description');
    const generator = extractMetaContent(html, 'generator');
    const serverHeader = response.headers.get('server') ?? undefined;
    const poweredBy = response.headers.get('x-powered-by') ?? undefined;

    const techStack = detectTechStack(html, response.headers);

    const fonts = extractAllMatches(
      html,
      /fonts\.googleapis\.com\/css2?\?family=([^"'&>]+)/gi,
      6
    ).map((f) => decodeURIComponent(f).replace(/\+/g, ' '));

    const cssVariables = extractAllMatches(
      html,
      /(--[a-zA-Z0-9_-]{2,40})\s*:/g,
      12
    );

    const semanticCandidates = [
      'header',
      'nav',
      'main',
      'section',
      'article',
      'aside',
      'footer',
      'form',
      'canvas',
      'video',
    ];
    const semanticTags = semanticCandidates.filter((tag) =>
      new RegExp(`<${tag}[\\s>]`, 'i').test(html)
    );

    const stylesheetCount = (
      html.match(/<link[^>]+rel=["']stylesheet["']/gi)?.length ?? 0
    ) + (html.match(/<style[\s>]/gi)?.length ?? 0);

    const scriptCount = html.match(/<script[\s>]/gi)?.length ?? 0;

    const scriptSrcHosts = extractAllMatches(
      html,
      /<(?:script|link)[^>]+(?:src|href)=["'](https?:\/\/[^/"' >]+)/gi,
      16
    )
      .map((u) => {
        try {
          return new URL(u).hostname;
        } catch {
          return '';
        }
      })
      .filter(Boolean);
    const externalHosts = Array.from(new Set(scriptSrcHosts)).slice(0, 10);

    const headings = extractAllMatches(
      html,
      /<h[12][^>]*>([\s\S]*?)<\/h[12]>/gi,
      8
    )
      .map((h) => decodeBasicEntities(h.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()))
      .filter((h) => h.length > 1)
      .slice(0, 8);

    const strippedText = decodeBasicEntities(
      html
        .replace(/<script[\s\S]*?<\/script>/gi, ' ')
        .replace(/<style[\s\S]*?<\/style>/gi, ' ')
        .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
        .replace(/<[^>]+>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
    ).slice(0, 1800);

    const looksBlockedOrThin = statusCode >= 400 || strippedText.length < 120;
    const geminiUrlSummary = looksBlockedOrThin
      ? await fetchGroundedWebsiteContextWithGeminiServer(finalUrl, userQuestion, overrideApiKey)
      : '';

    return {
      requestedTarget: rawTarget,
      finalUrl,
      accessible: statusCode < 400,
      statusCode,
      title,
      description,
      generator,
      serverHeader,
      poweredBy,
      techStack,
      fonts,
      cssVariables,
      semanticTags,
      stylesheetCount,
      scriptCount,
      externalHosts,
      headings,
      textExcerpt: strippedText,
      ...(geminiUrlSummary ? { geminiUrlSummary } : {}),
    };
  } catch (err) {
    const geminiUrlSummary = await fetchGroundedWebsiteContextWithGeminiServer(
      normalizedUrl,
      userQuestion,
      overrideApiKey
    );
    return {
      requestedTarget: rawTarget,
      finalUrl: normalizedUrl,
      accessible: false,
      blockedReason: err instanceof Error ? err.message : 'Direct site fetch failed.',
      techStack: [],
      fonts: [],
      cssVariables: [],
      semanticTags: [],
      stylesheetCount: 0,
      scriptCount: 0,
      externalHosts: [],
      headings: [],
      textExcerpt: '',
      ...(geminiUrlSummary ? { geminiUrlSummary } : {}),
    };
  }
}

export function formatWebsiteReportForPrompt(report: WebsiteInspectionReport): string {
  const lines: string[] = [
    `[LIVE WEBSITE DEEP INSPECTION REPORT]`,
    `Target URL: ${report.finalUrl}`,
    `HTTP Access: ${report.accessible ? `OK (${report.statusCode ?? 200})` : `Restricted/Timeout (${report.statusCode ?? report.blockedReason ?? 'unavailable'})`}`,
  ];

  if (report.title) lines.push(`Page Title: ${report.title}`);
  if (report.description) lines.push(`Meta Description: ${report.description}`);
  if (report.generator) lines.push(`Generator Meta: ${report.generator}`);
  if (report.serverHeader) lines.push(`Server Header: ${report.serverHeader}`);
  if (report.poweredBy) lines.push(`X-Powered-By: ${report.poweredBy}`);
  if (report.techStack.length > 0) {
    lines.push(`Detected Coding & Tech Stack: ${report.techStack.join(', ')}`);
  }
  if (report.fonts.length > 0) {
    lines.push(`Web Fonts: ${report.fonts.join(', ')}`);
  }
  if (report.cssVariables.length > 0) {
    lines.push(`CSS Custom Properties Sample: ${report.cssVariables.join(', ')}`);
  }
  if (report.semanticTags.length > 0) {
    lines.push(`DOM Semantic Structure Tags: <${report.semanticTags.join('>, <')}>`);
  }
  lines.push(
    `Assets Summary: ${report.stylesheetCount} style/CSS blocks, ${report.scriptCount} script tags${
      report.externalHosts.length > 0 ? `, external hosts: ${report.externalHosts.join(', ')}` : ''
    }`
  );
  if (report.headings.length > 0) {
    lines.push(`Key Headings: ${report.headings.join(' | ')}`);
  }
  if (report.textExcerpt) {
    lines.push(`Visible Page Content Excerpt:\n${report.textExcerpt}`);
  }
  if (report.geminiUrlSummary) {
    lines.push(`URL Context & Search Summary:\n${report.geminiUrlSummary}`);
  }
  return lines.join('\n');
}
