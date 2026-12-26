import crypto from 'node:crypto';
import type express from 'express';

export type SupportedExternalProxySite = 'facebook' | 'tiktok';

interface SiteProxyConfig {
  defaultUrl: string;
  defaultOrigin: string;
  hostRegex: RegExp;
}

const SITE_CONFIGS: Record<SupportedExternalProxySite, SiteProxyConfig> = {
  facebook: {
    defaultUrl: 'https://m.facebook.com/?wtsid=rdr_03Y9NnKqxkROQrBCU',
    defaultOrigin: 'https://www.facebook.com',
    hostRegex: /^(?:[a-z0-9-]+\.)*facebook\.com$/i,
  },
  tiktok: {
    defaultUrl: 'https://www.tiktok.com/en/',
    defaultOrigin: 'https://www.tiktok.com',
    hostRegex: /^(?:[a-z0-9-]+\.)*tiktok(?:v)?\.com$/i,
  },
};

const DESKTOP_CHROME_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

interface ProxySession {
  id: string;
  cookies: Record<SupportedExternalProxySite, Map<string, string>>;
  activeOrigin: Record<SupportedExternalProxySite, string>;
  lastUsedMs: number;
}

const proxySessions = new Map<string, ProxySession>();
const SESSION_TTL_MS = 60 * 60 * 1000;
const MAX_SESSIONS = 300;
const SESSION_TOKEN_PATH_RX = /^__s\/([a-f0-9]{16,64})(?:\/(.*))?$/i;

function pruneSessions(): void {
  const now = Date.now();
  for (const [id, session] of proxySessions.entries()) {
    if (now - session.lastUsedMs > SESSION_TTL_MS) {
      proxySessions.delete(id);
    }
  }
  while (proxySessions.size > MAX_SESSIONS) {
    const oldest = proxySessions.keys().next().value;
    if (!oldest) break;
    proxySessions.delete(oldest);
  }
}

function parseCookiesHeader(rawCookieHeader: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!rawCookieHeader) return result;
  for (const part of rawCookieHeader.split(';')) {
    const eqIdx = part.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = part.slice(0, eqIdx).trim();
    const val = part.slice(eqIdx + 1).trim();
    if (key) result[key] = val;
  }
  return result;
}

function isRequestHttps(req: express.Request): boolean {
  const protoHeader = req.headers['x-forwarded-proto'];
  const proto = Array.isArray(protoHeader) ? protoHeader[0] : protoHeader;
  return (
    req.secure ||
    proto?.split(',')[0]?.trim().toLowerCase() === 'https' ||
    req.headers['x-forwarded-protocol'] === 'https'
  );
}

function createEmptySession(id: string): ProxySession {
  return {
    id,
    cookies: {
      facebook: new Map<string, string>(),
      tiktok: new Map<string, string>(),
    },
    activeOrigin: {
      facebook: SITE_CONFIGS.facebook.defaultOrigin,
      tiktok: SITE_CONFIGS.tiktok.defaultOrigin,
    },
    lastUsedMs: Date.now(),
  };
}

function getOrCreateSession(
  req: express.Request,
  res: express.Response,
  preferredSid?: string
): { session: ProxySession; wasRecovered: boolean } {
  pruneSessions();
  const parsed = parseCookiesHeader(req.headers.cookie);
  const candidateSid = preferredSid || parsed.wasana_ext_sid;
  let session = candidateSid ? proxySessions.get(candidateSid) : undefined;
  let wasRecovered = Boolean(session);

  if (!session) {
    const sid = preferredSid || crypto.randomBytes(16).toString('hex');
    session = createEmptySession(sid);
    proxySessions.set(sid, session);
    wasRecovered = false;
  } else {
    session.lastUsedMs = Date.now();
  }

  // Always refresh CHIPS Partitioned cookie as an additional persistence layer alongside __s/<sid> URL routing
  const isHttps = isRequestHttps(req);
  const cookieFlags = isHttps
    ? 'Path=/ext-frame; HttpOnly; SameSite=None; Secure; Partitioned'
    : 'Path=/ext-frame; HttpOnly; SameSite=Lax';
  if (!parsed.wasana_ext_sid || parsed.wasana_ext_sid !== session.id) {
    res.append('Set-Cookie', `wasana_ext_sid=${session.id}; ${cookieFlags}`);
  }

  return { session, wasRecovered };
}

function getSetCookieList(headers: Headers): string[] {
  const getSetCookie = (headers as unknown as { getSetCookie?: () => string[] }).getSetCookie;
  const rawList = typeof getSetCookie === 'function' ? getSetCookie.call(headers) : [];
  if (rawList.length > 0) return rawList;
  const fallback = headers.get('set-cookie');
  return fallback ? [fallback] : [];
}

function storeResponseCookies(
  headers: Headers,
  jar: Map<string, string>,
  req?: express.Request,
  res?: express.Response,
  site?: SupportedExternalProxySite
): void {
  const setCookies = getSetCookieList(headers);
  const isHttps = Boolean(req && isRequestHttps(req));

  for (const raw of setCookies) {
    const firstPart = raw.split(';')[0] ?? '';
    const eqIdx = firstPart.indexOf('=');
    if (eqIdx <= 0) continue;
    const name = firstPart.slice(0, eqIdx).trim();
    const value = firstPart.slice(eqIdx + 1).trim();
    if (!name || name === 'wasana_ext_sid') continue;
    if (value === 'deleted' || /max-age=0\b/i.test(raw)) {
      jar.delete(name);
    } else {
      jar.set(name, value);
    }

    // Mirror non-HttpOnly cookies (like passport_csrf_token) to iframe browser document.cookie
    if (res && site && !/;\s*httponly\b/i.test(raw)) {
      let cleaned = raw
        .replace(/;\s*domain=[^;]*/gi, '')
        .replace(/;\s*path=[^;]*/gi, '')
        .replace(/;\s*samesite=[^;]*/gi, '')
        .replace(/;\s*partitioned\b/gi, '')
        .replace(/;\s*secure\b/gi, '');
      cleaned += site === 'tiktok' ? '; Path=/' : `; Path=/ext-frame/${site}`;
      if (isHttps) {
        cleaned += '; SameSite=None; Secure; Partitioned';
      } else {
        cleaned += '; SameSite=Lax';
      }
      res.append('Set-Cookie', cleaned);
    }
  }
}

function buildCookieHeader(jar: Map<string, string>): string {
  const pairs: string[] = [];
  for (const [k, v] of jar.entries()) {
    pairs.push(`${k}=${v}`);
  }
  return pairs.join('; ');
}

function isAllowedHost(site: SupportedExternalProxySite, hostname: string): boolean {
  if (!hostname || hostname.length > 253) return false;
  return SITE_CONFIGS[site].hostRegex.test(hostname);
}

function isAllowedUpstreamUrl(site: SupportedExternalProxySite, urlStr: string): boolean {
  try {
    const parsed = new URL(urlStr);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    return isAllowedHost(site, parsed.hostname);
  } catch {
    return false;
  }
}

function rewriteHtmlForProxy(
  html: string,
  site: SupportedExternalProxySite,
  sessionId: string,
  currentHost: string,
  _upstreamPath: string
): string {
  // Embed session token in basePrefix so every sub-request, AJAX login, and navigation keeps session state even if 3P cookies are blocked inside AI Studio's outer iframe
  const basePrefix = `/ext-frame/${site}/__s/${sessionId}`;
  const hostPrefix = `${basePrefix}/__h/${currentHost}`;
  const hostPattern =
    site === 'facebook'
      ? '((?:[a-z0-9-]+\\.)*facebook\\.com)'
      : '((?:[a-z0-9-]+\\.)*tiktok(?:v)?\\.com)';

  // Strip restrictive CSP / X-Frame-Options meta tags that could block inline proxy shims or media inside nested iframes
  let rewritten = html
    .replace(/<meta[^>]+http-equiv=["']?\s*(?:Content-Security-Policy|X-Frame-Options)\s*["']?[^>]*>/gi, '')
    .replace(/<base[^>]*>/gi, '');

  if (site === 'facebook') {
    rewritten = rewritten
      .replace(new RegExp(`https?:\\/\\/${hostPattern}\\/`, 'gi'), `${basePrefix}/__h/$1/`)
      .replace(
        new RegExp(`https?:\\/\\/${hostPattern}(?=["'\\s<>])`, 'gi'),
        `${basePrefix}/__h/$1/`
      )
      .replace(new RegExp(`https?:\\\\\\/\\\\\\/${hostPattern}\\\\\\/`, 'gi'), `${basePrefix}/__h/$1\\/`)
      .replace(new RegExp(`\\/\\/${hostPattern}\\/`, 'gi'), `${basePrefix}/__h/$1/`);
  } else {
    // Only rewrite HTML attributes/links on TikTok so embedded JSON/JS config preserves canonical origins while network calls route via shim
    rewritten = rewritten.replace(
      new RegExp(`\\b(href|src|action)=(["'])(?:https?:)?\\/\\/${hostPattern}(\\/[^"']*)?\\2`, 'gi'),
      (_m, attr, q, host, rest) => `${attr}=${q}${basePrefix}/__h/${host}${rest || '/'}${q}`
    );
  }

  // Upgrade external CDN protocol-relative attributes (e.g. //sf16-website-login.neutral.ttwstatic.com/...) to explicit https://
  rewritten = rewritten.replace(
    /\b(href|src|action)=(["'])\/\/([a-z0-9.-]+[^"']*)\2/gi,
    '$1=$2https://$3$2'
  );

  // Rewrite root-relative HTML attributes (href="/...", src="/...", action="/...") unless already /ext-frame/ or //
  rewritten = rewritten.replace(
    /\b(href|src|action)=(["'])\/(?!\/|ext-frame\/)/gi,
    `$1=$2${hostPrefix}/`
  );

  // Rewrite root-relative image paths inside srcset attributes
  rewritten = rewritten.replace(
    /\bsrcset=(["'])([^"']+)\1/gi,
    (_m, q: string, srcsetVal: string) => {
      const updated = srcsetVal
        .split(',')
        .map((entry) => {
          const trimmed = entry.trim();
          if (trimmed.startsWith('//')) return `https:${trimmed}`;
          if (trimmed.startsWith('/') && !trimmed.startsWith('/ext-frame/')) {
            return `${hostPrefix}${trimmed}`;
          }
          return trimmed;
        })
        .join(', ');
      return `srcset=${q}${updated}${q}`;
    }
  );

  const isPostWafTikTokApp =
    site === 'tiktok' &&
    (html.includes('id="loginContainer"') || html.includes('__UNIVERSAL_DATA_FOR_REHYDRATION__'));
  const safeUpstreamPath = _upstreamPath && _upstreamPath.startsWith('/') ? _upstreamPath : '/en/';
  const replacePathSnippet = isPostWafTikTokApp
    ? `try{if(window.history&&typeof window.history.replaceState==="function"){window.history.replaceState(null,"",${JSON.stringify(
        safeUpstreamPath
      )}+window.location.search+window.location.hash);}}catch(e){}`
    : '';
  const cookieDefaultPath = site === 'tiktok' ? '/' : `/ext-frame/${site}`;

  // Runtime shim: cookies + fetch/XHR/sendBeacon + anchor/form/window.open routing per allowlisted host with session token.
  // TikTok's React Router requires pathname "/login" via replaceState to render #loginContainer instead of a blank fallback route.
  const hostLiteralRegex =
    site === 'facebook'
      ? '/^(?:https?:)?\\/\\/((?:[a-z0-9-]+\\.)*facebook\\.com)(\\/.*)?$/i'
      : '/^(?:https?:)?\\/\\/((?:[a-z0-9-]+\\.)*tiktok(?:v)?\\.com)(\\/.*)?$/i';
  const shimScript = `<script>(function(){try{${replacePathSnippet}var p="${basePrefix}";var hp="${hostPrefix}";var hr=${hostLiteralRegex};var selfHttps="https://"+window.location.host+"/";var selfHttp="http://"+window.location.host+"/";function rw(u){if(typeof u!=="string")return u;var t=u.trim();if(!t||t.charAt(0)==="#"||/^javascript:/i.test(t)||/^data:/i.test(t)||/^blob:/i.test(t))return u;if(t.indexOf(p+"/")===0||t===p)return t;if(/^\\/ext-frame\\/(?:tiktok|facebook)\\/(?!__s\\/)/i.test(t)){var rest=t.replace(/^\\/ext-frame\\/(?:tiktok|facebook)/i,"");return p+rest;}if(t.indexOf(selfHttps)===0){var sr="/"+t.slice(selfHttps.length);return /^\\/ext-frame\\//i.test(sr)?rw(sr):hp+sr;}if(t.indexOf(selfHttp)===0){var sr2="/"+t.slice(selfHttp.length);return /^\\/ext-frame\\//i.test(sr2)?rw(sr2):hp+sr2;}var m=hr.exec(t);if(m)return p+"/__h/"+m[1]+(m[2]||"/");if(t.charAt(0)==="/"&&t.charAt(1)!=="/")return hp+t;return u;}var desc=Object.getOwnPropertyDescriptor(Document.prototype,"cookie")||Object.getOwnPropertyDescriptor(HTMLDocument.prototype,"cookie");if(desc&&desc.set&&desc.get){Object.defineProperty(document,"cookie",{configurable:true,get:function(){return desc.get.call(document);},set:function(v){try{var s=String(v).replace(/;\\s*domain=[^;]*/ig,"").replace(/;\\s*partitioned\\b/ig,"");if(!/;\\s*path=/i.test(s))s+="; Path=${cookieDefaultPath}";if(window.location.protocol==="https:"){if(!/;\\s*samesite=/i.test(s))s+="; SameSite=None; Secure";s+="; Partitioned";}}catch(e){return desc.set.call(document,v);}return desc.set.call(document,s);}});}var of=window.fetch;if(of){window.fetch=function(input,init){try{if(typeof input==="string"){input=rw(input);}else if(typeof URL!=="undefined"&&input instanceof URL){input=rw(input.toString());}else if(input&&typeof input.url==="string"){var nu=rw(input.url);if(nu!==input.url)input=new Request(nu,input);}}catch(e){}return of.call(this,input,init);};}var ox=XMLHttpRequest.prototype.open;XMLHttpRequest.prototype.open=function(){try{var args=Array.prototype.slice.call(arguments);if(typeof args[1]==="string"){args[1]=rw(args[1]);}else if(typeof URL!=="undefined"&&args[1] instanceof URL){args[1]=rw(args[1].toString());}return ox.apply(this,args);}catch(e){return ox.apply(this,arguments);}};if(navigator&&typeof navigator.sendBeacon==="function"){var ob=navigator.sendBeacon.bind(navigator);navigator.sendBeacon=function(u,d){try{if(typeof u==="string")u=rw(u);}catch(e){}return ob(u,d);};}document.addEventListener("submit",function(ev){try{var f=ev.target;if(f&&f.tagName==="FORM"){var act=f.getAttribute("action");if(act){f.setAttribute("action",rw(act));}else{f.setAttribute("action",hp+window.location.pathname);}}}catch(e){}},true);document.addEventListener("click",function(ev){try{var el=ev.target;while(el&&el.tagName!=="A")el=el.parentElement;if(!el)return;var rawHref=el.getAttribute("href");if(!rawHref)return;var next=rw(rawHref);if(next!==rawHref){el.setAttribute("href",next);}}catch(e){}},true);var origOpen=window.open;window.open=function(u){if(typeof u==="string"){var next=rw(u);if(next.indexOf(p)===0){window.location.href=next;return window;}}return origOpen?origOpen.apply(window,arguments):null;};}catch(e){}})();</script>`;

  const viewportTag = /<meta[^>]+name=["']viewport["']/i.test(rewritten)
    ? ''
    : '<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />';
  const mobileStyle =
    site === 'facebook'
      ? '<style>html,body{min-height:100dvh!important;overflow-x:hidden!important;-webkit-text-size-adjust:100%;}@media(max-width:1024px){html,body{min-width:0!important;max-width:100vw!important;overflow-x:hidden!important;}[role="banner"]{display:none!important;}[role="main"],main{width:100%!important;min-width:0!important;max-width:100vw!important;min-height:calc(100dvh - 140px)!important;padding:24px 16px!important;margin:0!important;display:flex!important;flex-direction:column!important;align-items:center!important;justify-content:center!important;box-sizing:border-box!important;}[role="main"] *,main *{max-width:100%!important;box-sizing:border-box!important;}[role="main"]>div,main>div{width:100%!important;max-width:440px!important;margin:0 auto!important;padding-left:0!important;padding-right:0!important;display:flex!important;flex-direction:column!important;align-items:center!important;}[role="main"]>div>div,[role="main"]>div>div>div,[role="main"]>div>div>div>div{width:100%!important;padding-left:0!important;padding-right:0!important;align-items:center!important;}[role="main"] form,main form{width:100%!important;max-width:400px!important;margin:0 auto!important;box-sizing:border-box!important;}[role="main"] input,main input{font-size:16px!important;}[role="contentinfo"]{width:100%!important;min-width:0!important;max-width:100vw!important;padding:12px 16px 24px!important;box-sizing:border-box!important;}}</style>'
      : '<style>html,body{height:auto!important;min-height:100dvh!important;overflow-y:auto!important;overflow-x:hidden!important;-webkit-text-size-adjust:100%;}#loginContainer,[class*="DivLoginContainer"],[class*="DivBodyContainer"]{height:auto!important;min-height:auto!important;max-height:none!important;overflow-y:visible!important;padding-bottom:24px!important;}[class*="DivBottomContainer"],[class*="DivFooterContainer"],[class*="DivAgreement"]{position:relative!important;bottom:auto!important;margin-top:16px!important;}@media(max-width:1024px){html,body{min-width:0!important;max-width:100vw!important;overflow-x:hidden!important;}#loginContainer{width:100%!important;max-width:440px!important;margin:0 auto!important;padding:16px 20px 28px!important;box-sizing:border-box!important;display:flex!important;flex-direction:column!important;align-items:center!important;}[class*="DivBodyContainer"],[class*="DivLoginContainer"]{width:100%!important;display:flex!important;flex-direction:column!important;align-items:center!important;justify-content:center!important;margin:0 auto!important;}[class*="DivHeaderContainer"],header{padding-left:16px!important;padding-right:16px!important;box-sizing:border-box!important;}input{font-size:16px!important;}}</style>';
  const headInject = `${viewportTag}${mobileStyle}${shimScript}`;

  if (/<head[^>]*>/i.test(rewritten)) {
    rewritten = rewritten.replace(/<head([^>]*)>/i, `<head$1>${headInject}`);
  } else {
    rewritten = `${headInject}${rewritten}`;
  }

  return rewritten;
}

function resolveTargetUrl(
  site: SupportedExternalProxySite,
  req: express.Request,
  session: ProxySession,
  strippedPath: string
): string {
  const cfg = SITE_CONFIGS[site];
  const queryIdx = req.originalUrl.indexOf('?');
  const rawQuery = queryIdx >= 0 ? req.originalUrl.slice(queryIdx) : '';

  if (!strippedPath && !rawQuery) {
    return cfg.defaultUrl;
  }

  const hostMatch = strippedPath.match(/^__h\/([^/]+)(\/.*)?$/);
  if (hostMatch) {
    const requestedHost = hostMatch[1].toLowerCase();
    const restPath = hostMatch[2] || '/';
    if (isAllowedHost(site, requestedHost)) {
      const candidate = `https://${requestedHost}${restPath}${rawQuery}`;
      if (isAllowedUpstreamUrl(site, candidate)) {
        return candidate;
      }
    }
    return cfg.defaultUrl;
  }

  const origin = session.activeOrigin[site] || cfg.defaultOrigin;
  const normalizedPath = strippedPath.startsWith('/') ? strippedPath : `/${strippedPath}`;
  const candidate = `${origin}${normalizedPath}${rawQuery}`;
  if (!isAllowedUpstreamUrl(site, candidate)) {
    return cfg.defaultUrl;
  }
  return candidate;
}

export function attachExternalWebProxyRoutes(app: express.Express): void {
  const rawBodyParser = (
    req: express.Request,
    _res: express.Response,
    next: express.NextFunction
  ) => {
    if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS' || req.readableEnded) {
      next();
      return;
    }
    const chunks: Buffer[] = [];
    let total = 0;
    req.on('data', (chunk: Buffer) => {
      total += chunk.length;
      if (total <= 2 * 1024 * 1024) {
        chunks.push(chunk);
      }
    });
    req.on('end', () => {
      (req as express.Request & { rawProxyBody?: Buffer }).rawProxyBody = Buffer.concat(chunks);
      next();
    });
    req.on('error', () => next());
  };

  const handleProxy = async (req: express.Request, res: express.Response) => {
    const rawSite = String(req.params.site || '').toLowerCase();
    if (rawSite !== 'facebook' && rawSite !== 'tiktok') {
      res.status(404).send('Unsupported web app target.');
      return;
    }
    const site: SupportedExternalProxySite = rawSite;
    const rawWildcard = req.params[0] ?? '';
    const sessionPathMatch = rawWildcard.match(SESSION_TOKEN_PATH_RX);
    const urlSid = sessionPathMatch?.[1];
    const strippedWildcard = sessionPathMatch ? (sessionPathMatch[2] ?? '') : rawWildcard;

    const { session } = getOrCreateSession(req, res, urlSid);

    // For initial frame load without __s/<sid> in the URL, redirect immediately to the cookie-less session URL
    if (!urlSid && req.method === 'GET' && !rawWildcard) {
      res.redirect(302, `/ext-frame/${site}/__s/${session.id}/`);
      return;
    }

    const jar = session.cookies[site];

    // Merge browser-side document.cookie WAF/CSRF tokens only for TikTok (never leak TikTok Path=/ cookies to Facebook)
    if (site === 'tiktok') {
      const clientCookies = parseCookiesHeader(req.headers.cookie);
      for (const [ck, cv] of Object.entries(clientCookies)) {
        if (ck && ck !== 'wasana_ext_sid') {
          jar.set(ck, cv);
        }
      }
    }

    let currentUrl = resolveTargetUrl(site, req, session, strippedWildcard);
    // Short-circuit noisy third-party telemetry/monitor beacons so embedded pages stay fast & error-free
    if (
      site === 'tiktok' &&
      /(?:^https?:\/\/mon\.tiktokv\.com\/|\/monitor_browser\/collect\/|\/ttwid\/check\/|\/web\/report)/i.test(
        currentUrl
      )
    ) {
      res.status(204).end();
      return;
    }
    let currentMethod = req.method.toUpperCase();
    let currentBody: Buffer | undefined =
      currentMethod === 'GET' || currentMethod === 'HEAD'
        ? undefined
        : (req as express.Request & { rawProxyBody?: Buffer }).rawProxyBody;

    try {
      let upstreamRes: Response | null = null;
      let finalHost = new URL(SITE_CONFIGS[site].defaultOrigin).hostname;
      let finalPath = '/en/';

      for (let hop = 0; hop < 7; hop += 1) {
        if (!isAllowedUpstreamUrl(site, currentUrl)) {
          res.status(403).send('Blocked external target.');
          return;
        }

        const parsedUrl = new URL(currentUrl);
        finalHost = parsedUrl.hostname;
        finalPath = parsedUrl.pathname || '/';
        const isNavigation =
          currentMethod === 'GET' &&
          (req.headers['sec-fetch-dest'] === 'iframe' ||
            req.headers['sec-fetch-dest'] === 'document' ||
            !strippedWildcard ||
            (typeof req.headers.accept === 'string' && req.headers.accept.includes('text/html')));

        const headers: Record<string, string> = {
          'User-Agent': DESKTOP_CHROME_UA,
          Accept:
            typeof req.headers.accept === 'string' &&
            req.headers.accept &&
            req.headers.accept !== '*/*'
              ? req.headers.accept
              : 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
          'Accept-Language':
            typeof req.headers['accept-language'] === 'string' && req.headers['accept-language']
              ? req.headers['accept-language']
              : 'en-US,en;q=0.9',
        };

        if (isNavigation) {
          headers['Sec-Fetch-Dest'] = 'document';
          headers['Sec-Fetch-Mode'] = 'navigate';
          headers['Sec-Fetch-Site'] = hop === 0 && !strippedWildcard ? 'none' : 'same-origin';
          headers['Upgrade-Insecure-Requests'] = '1';
          if (hop > 0 || strippedWildcard) {
            headers.Referer = `${SITE_CONFIGS[site].defaultOrigin}/`;
          }
        } else {
          headers.Referer = `${SITE_CONFIGS[site].defaultOrigin}/`;
          headers.Origin = SITE_CONFIGS[site].defaultOrigin;
        }

        // Forward custom TikTok/Facebook app headers (e.g., x-tt-*, x-secsdk-*, x-requested-with)
        for (const [hk, hv] of Object.entries(req.headers)) {
          const lower = hk.toLowerCase();
          if (
            typeof hv === 'string' &&
            (lower.startsWith('x-tt-') ||
              lower.startsWith('x-secsdk-') ||
              lower.startsWith('tt-') ||
              lower === 'x-requested-with' ||
              lower === 'x-fb-lsd' ||
              lower === 'x-asbd-id')
          ) {
            headers[hk] = hv;
          }
        }

        if (typeof req.headers['content-type'] === 'string' && currentBody) {
          headers['Content-Type'] = req.headers['content-type'];
        }

        const cookieHeader = buildCookieHeader(jar);
        if (cookieHeader) {
          headers.Cookie = cookieHeader;
        }

        const attempt = await fetch(currentUrl, {
          method: currentMethod,
          headers,
          body: currentBody && currentBody.length > 0 ? new Uint8Array(currentBody) : undefined,
          redirect: 'manual',
          signal: AbortSignal.timeout(15000),
        });

        storeResponseCookies(attempt.headers, jar, req, res, site);

        if (
          attempt.status >= 300 &&
          attempt.status < 400 &&
          attempt.headers.get('location')
        ) {
          const nextLocation = new URL(attempt.headers.get('location')!, currentUrl).toString();
          if (isAllowedUpstreamUrl(site, nextLocation)) {
            currentUrl = nextLocation;
            if (attempt.status !== 307 && attempt.status !== 308) {
              currentMethod = 'GET';
              currentBody = undefined;
            }
            continue;
          }
        }

        upstreamRes = attempt;
        const ct = attempt.headers.get('content-type') || '';
        if (ct.includes('text/html') || ct.includes('application/xhtml+xml')) {
          session.activeOrigin[site] = parsedUrl.origin;
        }
        break;
      }

      if (!upstreamRes) {
        res.status(502).send('Too many upstream redirects.');
        return;
      }

      const contentType = upstreamRes.headers.get('content-type') || 'text/html; charset=utf-8';
      res.removeHeader('X-Frame-Options');
      res.removeHeader('Content-Security-Policy');
      res.status(upstreamRes.status);
      res.setHeader('Content-Type', contentType);
      res.setHeader('Cache-Control', 'no-store');

      if (contentType.includes('text/html') || contentType.includes('application/xhtml+xml')) {
        const html = await upstreamRes.text();
        const rewritten = rewriteHtmlForProxy(html, site, session.id, finalHost, finalPath);
        res.send(rewritten);
        return;
      }

      const buf = Buffer.from(await upstreamRes.arrayBuffer());
      res.send(buf);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to load web app.';
      const acceptsJson =
        typeof req.headers.accept === 'string' &&
        req.headers.accept.includes('application/json') &&
        !req.headers.accept.includes('text/html');
      if (acceptsJson || req.method !== 'GET') {
        res.status(502).json({ error: message });
        return;
      }
      res.status(502).send(`<!doctype html><html><body style="font-family:sans-serif;background:#0a0b10;color:#e2e8f0;display:flex;align-items:center;justify-content:center;min-height:100vh;padding:24px;text-align:center;"><div><h3>Could not load page right now</h3><p style="opacity:.75;font-size:14px;">${message.replace(/</g, '&lt;')}</p></div></body></html>`);
    }
  };

  app.all('/ext-frame/:site', rawBodyParser, handleProxy);
  app.all('/ext-frame/:site/*', rawBodyParser, handleProxy);
}
