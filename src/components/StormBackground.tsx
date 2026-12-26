import { useEffect, useMemo, useRef, useState } from 'react';
import {
  getSriLankaDateIso,
  resolveAmbientTheme,
  type AmbientWeatherSnapshot,
} from '../utils/ambientTheme';
import type { Language } from '../types/builder';

interface StormBackgroundProps {
  language?: Language;
  latitude?: number;
  longitude?: number;
  locationLabel?: string;
}

const WEATHER_CACHE_KEY = 'wasana_ambient_weather_v1';
const WEATHER_CACHE_TTL_MS = 30 * 60 * 1000;
const DEFAULT_COORDS = { lat: 6.9271, lon: 79.8612, label: 'Colombo' };

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  phase: number;
  hue: string;
}

interface BoltSegment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

interface ActiveBolt {
  segments: BoltSegment[];
  alpha: number;
  flashAlpha: number;
}

interface FireworkSpark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  color: string;
}

function buildLightningSegments(startX: number, height: number): BoltSegment[] {
  const segments: BoltSegment[] = [];
  let cx = startX;
  let cy = 0;
  const maxY = height * (0.52 + Math.random() * 0.24);
  while (cy < maxY) {
    const nx = cx + (Math.random() - 0.46) * 44;
    const ny = cy + 18 + Math.random() * 28;
    segments.push({ x1: cx, y1: cy, x2: nx, y2: ny });
    if (Math.random() < 0.26 && cy > height * 0.14) {
      let bx = nx;
      let by = ny;
      const dir = Math.random() < 0.5 ? -1 : 1;
      for (let b = 0; b < 3; b += 1) {
        const bnx = bx + dir * (14 + Math.random() * 24);
        const bny = by + 16 + Math.random() * 20;
        segments.push({ x1: bx, y1: by, x2: bnx, y2: bny });
        bx = bnx;
        by = bny;
      }
    }
    cx = nx;
    cy = ny;
  }
  return segments;
}

function readCachedWeather(): AmbientWeatherSnapshot | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(WEATHER_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AmbientWeatherSnapshot;
    if (
      !parsed ||
      typeof parsed.temperatureC !== 'number' ||
      typeof parsed.weatherCode !== 'number' ||
      Date.now() - (parsed.fetchedAtMs || 0) > WEATHER_CACHE_TTL_MS
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function StormBackground({
  language = 'en',
  latitude,
  longitude,
  locationLabel,
}: StormBackgroundProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const sceneImgRef = useRef<HTMLImageElement | null>(null);
  const [dateIso, setDateIso] = useState(() => getSriLankaDateIso());
  const [weather, setWeather] = useState<AmbientWeatherSnapshot | null>(() => readCachedWeather());
  const [sceneLoaded, setSceneLoaded] = useState(false);

  // Refresh Sri Lankan calendar date & time-of-day every 10 minutes
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const timer = window.setInterval(() => {
      const nextDate = getSriLankaDateIso();
      setDateIso((prev) => (prev === nextDate ? prev : nextDate));
      setTick((n) => n + 1);
    }, 10 * 60 * 1000);
    return () => window.clearInterval(timer);
  }, []);

  // Fetch real live weather from Open-Meteo (free, no API key required)
  useEffect(() => {
    let cancelled = false;
    const lat = typeof latitude === 'number' && Number.isFinite(latitude) ? latitude : DEFAULT_COORDS.lat;
    const lon = typeof longitude === 'number' && Number.isFinite(longitude) ? longitude : DEFAULT_COORDS.lon;
    const locLabel = locationLabel?.trim() || DEFAULT_COORDS.label;

    const cached = readCachedWeather();
    if (cached && cached.locationLabel === locLabel) {
      setWeather(cached);
      return;
    }

    const fetchLiveWeather = async () => {
      try {
        const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(
          3
        )}&longitude=${lon.toFixed(3)}&current=temperature_2m,weather_code,is_day&timezone=Asia%2FColombo`;
        const res = await fetch(url, { signal: AbortSignal.timeout(7000) });
        if (!res.ok) return;
        const json = (await res.json()) as {
          current?: { temperature_2m?: number; weather_code?: number; is_day?: number };
        };
        const temp = json.current?.temperature_2m;
        const code = json.current?.weather_code;
        if (typeof temp !== 'number' || typeof code !== 'number') return;

        const snapshot: AmbientWeatherSnapshot = {
          temperatureC: temp,
          weatherCode: code,
          isDay: json.current?.is_day === 1,
          labelEn: '',
          labelSi: '',
          locationLabel: locLabel,
          fetchedAtMs: Date.now(),
        };
        if (!cancelled) {
          setWeather(snapshot);
          try {
            window.localStorage.setItem(WEATHER_CACHE_KEY, JSON.stringify(snapshot));
          } catch {
            // ignore storage errors
          }
        }
      } catch {
        // Keep calm fallback theme silently
      }
    };

    void fetchLiveWeather();
    return () => {
      cancelled = true;
    };
  }, [latitude, longitude, locationLabel]);

  const theme = useMemo(
    () => resolveAmbientTheme(dateIso, weather, new Date()),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [dateIso, weather, tick]
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    let width = 0;
    let height = 0;
    let dpr = 1;
    let rafId = 0;
    let particles: Particle[] = [];
    let weatherOverlayParticles: Particle[] = [];
    let bolt: ActiveBolt | null = null;
    let sparks: FireworkSpark[] = [];
    let nextEventAt = performance.now() + 2400;

    const kind = theme.particleKind;
    const overlayKind = theme.weatherParticleKind ?? null;

    const initParticles = (w: number, h: number) => {
      const baseCount =
        kind === 'rain' || kind === 'storm'
          ? Math.min(120, Math.max(55, Math.floor((w * h) / 13500)))
          : kind === 'stars'
            ? Math.min(95, Math.max(45, Math.floor((w * h) / 15000)))
            : kind === 'snow' || kind === 'petals' || kind === 'leaves'
              ? Math.min(60, Math.max(28, Math.floor((w * h) / 24000)))
              : kind === 'lanterns' || kind === 'hearts'
                ? 22
                : kind === 'clouds' || kind === 'fog'
                  ? 10
                  : 18;

      const petalColors = ['#fbbf24', '#f59e0b', '#fb7185', '#fde68a', '#c084fc'];
      const leafColors = ['#34d399', '#10b981', '#6ee7b7', '#2dd4bf'];
      const lanternColors = ['#fbbf24', '#f59e0b', '#fde68a', '#fb923c'];

      particles = Array.from({ length: baseCount }, (_, idx) => {
        const depth = 0.45 + Math.random() * 0.75;
        return {
          x: Math.random() * (w + 180) - 90,
          y: Math.random() * h,
          vx:
            kind === 'clouds' || kind === 'fog'
              ? 0.22 + depth * 0.35
              : kind === 'snow' || kind === 'petals' || kind === 'leaves'
                ? (Math.random() - 0.5) * 0.9
                : kind === 'rain' || kind === 'storm'
                  ? -(14 + Math.random() * 10) * depth * 0.2
                  : (Math.random() - 0.5) * 0.3,
          vy:
            kind === 'rain' || kind === 'storm'
              ? (13 + Math.random() * 11) * depth
              : kind === 'snow'
                ? 0.8 + depth * 1.3
                : kind === 'petals' || kind === 'leaves'
                  ? 0.7 + depth * 1.1
                  : kind === 'lanterns' || kind === 'hearts'
                    ? -(0.35 + depth * 0.55)
                    : 0,
          size:
            kind === 'rain' || kind === 'storm'
              ? (12 + Math.random() * 16) * depth
              : kind === 'clouds' || kind === 'fog'
                ? 180 + Math.random() * 240
                : kind === 'lanterns'
                  ? 6 + Math.random() * 8
                  : kind === 'stars'
                    ? 0.9 + Math.random() * 2.1
                    : kind === 'snow'
                      ? 1.5 + Math.random() * 3.0
                      : kind === 'petals' || kind === 'leaves'
                        ? 4 + Math.random() * 5
                        : kind === 'hearts'
                          ? 6 + Math.random() * 6
                          : 2 + Math.random() * 3,
          alpha:
            kind === 'stars'
              ? 0.25 + Math.random() * 0.65
              : kind === 'clouds' || kind === 'fog'
                ? 0.045 + Math.random() * 0.055
                : 0.22 + depth * 0.3,
          phase: Math.random() * Math.PI * 2,
          hue:
            kind === 'petals'
              ? petalColors[idx % petalColors.length]
              : kind === 'leaves'
                ? leafColors[idx % leafColors.length]
                : kind === 'lanterns'
                  ? lanternColors[idx % lanternColors.length]
                  : '#fef08a',
        };
      });

      if (overlayKind === 'rain' || overlayKind === 'storm') {
        const dropCount = Math.min(72, Math.max(36, Math.floor((w * h) / 22000)));
        weatherOverlayParticles = Array.from({ length: dropCount }, () => {
          const depth = 0.5 + Math.random() * 0.6;
          return {
            x: Math.random() * (w + 140) - 70,
            y: Math.random() * h,
            vx: -(12 + Math.random() * 8) * depth * 0.2,
            vy: (12 + Math.random() * 10) * depth,
            size: (11 + Math.random() * 14) * depth,
            alpha: 0.16 + depth * 0.14,
            phase: 0,
            hue: '#bae6fd',
          };
        });
      } else if (overlayKind === 'clouds' || overlayKind === 'fog') {
        weatherOverlayParticles = Array.from({ length: 7 }, () => {
          const depth = 0.4 + Math.random() * 0.6;
          return {
            x: Math.random() * (w + 200) - 100,
            y: Math.random() * (h * 0.62),
            vx: 0.18 + depth * 0.28,
            vy: 0,
            size: 160 + Math.random() * 200,
            alpha: overlayKind === 'fog' ? 0.055 : 0.042,
            phase: 0,
            hue: '#cbd5e1',
          };
        });
      } else {
        weatherOverlayParticles = [];
      }
    };

    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      initParticles(width, height);
    };

    resize();
    window.addEventListener('resize', resize);

    let lastFrameAt = 0;

    const renderFrame = (now: number) => {
      if (!prefersReducedMotion && now - lastFrameAt < 34) {
        rafId = window.requestAnimationFrame(renderFrame);
        return;
      }
      lastFrameAt = now;
      ctx.clearRect(0, 0, width, height);

      if (kind === 'storm' && !prefersReducedMotion) {
        if (now >= nextEventAt) {
          bolt = {
            segments: buildLightningSegments(width * (0.15 + Math.random() * 0.7), height),
            alpha: 0.9,
            flashAlpha: 0.22,
          };
          nextEventAt = now + 3800 + Math.random() * 5200;
        }
        if (bolt && bolt.flashAlpha > 0.005) {
          const originX = bolt.segments[0]?.x1 ?? width * 0.5;
          const glow = ctx.createRadialGradient(originX, height * 0.08, 10, originX, height * 0.25, Math.max(width, height) * 0.6);
          glow.addColorStop(0, `rgba(170, 205, 255, ${bolt.flashAlpha})`);
          glow.addColorStop(1, 'rgba(6, 10, 22, 0)');
          ctx.fillStyle = glow;
          ctx.fillRect(0, 0, width, height);
          bolt.flashAlpha *= 0.84;
        }
        if (bolt && bolt.alpha > 0.03) {
          ctx.strokeStyle = `rgba(125, 185, 255, ${bolt.alpha * 0.3})`;
          ctx.lineWidth = 6;
          ctx.beginPath();
          for (const s of bolt.segments) {
            ctx.moveTo(s.x1, s.y1);
            ctx.lineTo(s.x2, s.y2);
          }
          ctx.stroke();
          ctx.strokeStyle = `rgba(232, 244, 255, ${bolt.alpha * 0.92})`;
          ctx.lineWidth = 1.8;
          ctx.stroke();
          bolt.alpha *= 0.85;
          if (bolt.alpha <= 0.03 && bolt.flashAlpha <= 0.006) bolt = null;
        }
      }

      if (kind === 'rain' || kind === 'storm') {
        ctx.lineCap = 'round';
        ctx.strokeStyle = 'rgba(172, 205, 248, 0.24)';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        for (const p of particles) {
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(p.x - p.size * 0.2, p.y + p.size);
          if (!prefersReducedMotion) {
            p.x += p.vx;
            p.y += p.vy;
            if (p.y > height + 24 || p.x < -60) {
              p.x = Math.random() * (width + 180) - 40;
              p.y = -20 - Math.random() * 50;
            }
          }
        }
        ctx.stroke();
      } else if (kind === 'stars') {
        const hasBuiltInMoon = /poya-|vesak-|weather-night/.test(theme.sceneImageUrl);
        if (!hasBuiltInMoon) {
          // Soft moon halo for clear night scenes without a painted moon
          const moonX = width * 0.82;
          const moonY = height * 0.16;
          const halo = ctx.createRadialGradient(moonX, moonY, 6, moonX, moonY, 90);
          halo.addColorStop(0, 'rgba(226, 232, 240, 0.28)');
          halo.addColorStop(1, 'rgba(6, 9, 22, 0)');
          ctx.fillStyle = halo;
          ctx.beginPath();
          ctx.arc(moonX, moonY, 90, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = 'rgba(226, 232, 240, 0.72)';
          ctx.beginPath();
          ctx.arc(moonX, moonY, 16, 0, Math.PI * 2);
          ctx.fill();
        }

        const isPoya = theme.id === 'poya';
        for (const p of particles) {
          const twinkle = 0.55 + 0.45 * Math.sin(now * 0.0018 + p.phase);
          if (isPoya && p.y > height * 0.52) {
            // Subtle warm golden oil-lamp / lotus bokeh embers rising near the temple pond
            const glow = ctx.createRadialGradient(p.x, p.y, 0.5, p.x, p.y, p.size * 3.4);
            glow.addColorStop(0, `rgba(253, 224, 71, ${p.alpha * 0.42 * twinkle})`);
            glow.addColorStop(1, 'rgba(251, 191, 36, 0)');
            ctx.fillStyle = glow;
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.size * 3.4, 0, Math.PI * 2);
            ctx.fill();
            if (!prefersReducedMotion) {
              p.y -= 0.16;
              p.x += Math.sin(now * 0.001 + p.phase) * 0.2;
              if (p.y < height * 0.48) p.y = height - 8;
            }
          } else {
            ctx.fillStyle = `rgba(226, 238, 255, ${p.alpha * twinkle * 0.72})`;
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      } else if (kind === 'sunbeams') {
        const beamGrad = ctx.createLinearGradient(width * 0.85, 0, width * 0.2, height * 0.85);
        beamGrad.addColorStop(0, 'rgba(253, 224, 71, 0.12)');
        beamGrad.addColorStop(0.5, 'rgba(56, 189, 248, 0.05)');
        beamGrad.addColorStop(1, 'rgba(7, 19, 36, 0)');
        ctx.fillStyle = beamGrad;
        ctx.beginPath();
        ctx.moveTo(width * 0.55, 0);
        ctx.lineTo(width, 0);
        ctx.lineTo(width * 0.65, height);
        ctx.lineTo(width * 0.08, height);
        ctx.closePath();
        ctx.fill();
        for (const p of particles) {
          ctx.fillStyle = `rgba(253, 224, 71, ${p.alpha * 0.35})`;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
          ctx.fill();
          if (!prefersReducedMotion) {
            p.x += Math.sin(now * 0.0005 + p.phase) * 0.18;
            p.y += 0.15;
            if (p.y > height + 10) p.y = -10;
          }
        }
      } else if (kind === 'snow') {
        for (const p of particles) {
          ctx.fillStyle = `rgba(224, 242, 254, ${p.alpha})`;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
          ctx.fill();
          if (!prefersReducedMotion) {
            p.x += p.vx + Math.sin(now * 0.001 + p.phase) * 0.35;
            p.y += p.vy;
            if (p.y > height + 12) {
              p.y = -12;
              p.x = Math.random() * width;
            }
          }
        }
      } else if (kind === 'clouds' || kind === 'fog') {
        for (const p of particles) {
          const g = ctx.createRadialGradient(p.x, p.y, 12, p.x, p.y, p.size);
          g.addColorStop(0, `rgba(148, 178, 214, ${p.alpha})`);
          g.addColorStop(1, 'rgba(15, 23, 42, 0)');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
          ctx.fill();
          if (!prefersReducedMotion) {
            p.x += p.vx;
            if (p.x - p.size > width) p.x = -p.size;
          }
        }
      } else if (kind === 'lanterns') {
        for (const p of particles) {
          const glow = ctx.createRadialGradient(p.x, p.y, 2, p.x, p.y, p.size * 3.2);
          glow.addColorStop(0, 'rgba(253, 224, 71, 0.35)');
          glow.addColorStop(1, 'rgba(251, 146, 60, 0)');
          ctx.fillStyle = glow;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size * 3.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = p.hue;
          ctx.globalAlpha = 0.72;
          ctx.fillRect(p.x - p.size * 0.45, p.y - p.size * 0.6, p.size * 0.9, p.size * 1.2);
          ctx.globalAlpha = 1;
          if (!prefersReducedMotion) {
            p.y += p.vy;
            p.x += Math.sin(now * 0.0008 + p.phase) * 0.3;
            if (p.y < -30) {
              p.y = height + 24;
              p.x = Math.random() * width;
            }
          }
        }
      } else if (kind === 'petals' || kind === 'leaves') {
        for (const p of particles) {
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(now * 0.001 + p.phase);
          ctx.fillStyle = p.hue;
          ctx.globalAlpha = p.alpha * 0.7;
          ctx.beginPath();
          ctx.ellipse(0, 0, p.size, p.size * 0.55, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
          if (!prefersReducedMotion) {
            p.x += p.vx + Math.sin(now * 0.0012 + p.phase) * 0.4;
            p.y += p.vy;
            if (p.y > height + 16) {
              p.y = -16;
              p.x = Math.random() * width;
            }
          }
        }
      } else if (kind === 'hearts') {
        for (const p of particles) {
          ctx.fillStyle = `rgba(251, 113, 133, ${p.alpha * 0.5})`;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size * 0.6, 0, Math.PI * 2);
          ctx.fill();
          if (!prefersReducedMotion) {
            p.y += p.vy;
            p.x += Math.sin(now * 0.0008 + p.phase) * 0.25;
            if (p.y < -20) {
              p.y = height + 20;
              p.x = Math.random() * width;
            }
          }
        }
      } else if (kind === 'fireworks' && !prefersReducedMotion) {
        if (now >= nextEventAt && sparks.length < 180) {
          const cx = width * (0.18 + Math.random() * 0.64);
          const cy = height * (0.14 + Math.random() * 0.28);
          const palette = ['#fbbf24', '#fb7185', '#34d399', '#60a5fa', '#fde68a'];
          const color = palette[Math.floor(Math.random() * palette.length)];
          for (let i = 0; i < 24; i += 1) {
            const ang = (Math.PI * 2 * i) / 24;
            const spd = 1.2 + Math.random() * 2.2;
            sparks.push({ x: cx, y: cy, vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd, life: 1, color });
          }
          nextEventAt = now + 2600 + Math.random() * 2200;
        }
        sparks = sparks.filter((s) => s.life > 0.04);
        for (const s of sparks) {
          ctx.fillStyle = s.color;
          ctx.globalAlpha = s.life * 0.72;
          ctx.beginPath();
          ctx.arc(s.x, s.y, 2.2 * s.life, 0, Math.PI * 2);
          ctx.fill();
          s.x += s.vx;
          s.y += s.vy;
          s.vy += 0.035;
          s.life *= 0.96;
        }
        ctx.globalAlpha = 1;
      }

      // Blended live weather climate overlay layer on special calendar days
      if (overlayKind && weatherOverlayParticles.length > 0) {
        if (overlayKind === 'rain' || overlayKind === 'storm') {
          ctx.lineCap = 'round';
          ctx.strokeStyle = 'rgba(172, 205, 248, 0.2)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          for (const wp of weatherOverlayParticles) {
            ctx.moveTo(wp.x, wp.y);
            ctx.lineTo(wp.x - wp.size * 0.2, wp.y + wp.size);
            if (!prefersReducedMotion) {
              wp.x += wp.vx;
              wp.y += wp.vy;
              if (wp.y > height + 24 || wp.x < -60) {
                wp.x = Math.random() * (width + 160) - 30;
                wp.y = -20 - Math.random() * 40;
              }
            }
          }
          ctx.stroke();
        } else if (overlayKind === 'clouds' || overlayKind === 'fog') {
          for (const wp of weatherOverlayParticles) {
            const g = ctx.createRadialGradient(wp.x, wp.y, 10, wp.x, wp.y, wp.size);
            g.addColorStop(0, `rgba(186, 212, 244, ${wp.alpha})`);
            g.addColorStop(1, 'rgba(15, 23, 42, 0)');
            ctx.fillStyle = g;
            ctx.beginPath();
            ctx.arc(wp.x, wp.y, wp.size, 0, Math.PI * 2);
            ctx.fill();
            if (!prefersReducedMotion) {
              wp.x += wp.vx;
              if (wp.x - wp.size > width) wp.x = -wp.size;
            }
          }
        }
      }

      if (!prefersReducedMotion) {
        rafId = window.requestAnimationFrame(renderFrame);
      }
    };

    renderFrame(performance.now());

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, [theme.id, theme.particleKind, theme.weatherParticleKind, theme.sceneImageUrl]);

  useEffect(() => {
    const img = sceneImgRef.current;
    if (img && img.complete && img.naturalWidth > 0) {
      setSceneLoaded(true);
    } else {
      setSceneLoaded(false);
    }
  }, [theme.sceneImageUrl]);

  const captionPrimary = language === 'si' ? theme.labelSi : theme.labelEn;
  const captionSecondary = language === 'si' ? theme.subLabelSi : theme.subLabelEn;

  return (
    <div
      aria-hidden="true"
      data-testid="storm-background"
      data-ambient-theme={theme.id}
      data-ambient-source={theme.source}
      data-ambient-scene={theme.sceneImageUrl}
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden transition-colors duration-700"
      style={{ backgroundColor: theme.bgBase }}
    >
      {/* Dynamic Sky Base Gradient (fallback while artwork loads) */}
      <div className="absolute inset-0 transition-all duration-700" style={{ background: theme.skyGradient }} />

      {/* Full-Scene Cultural & Live Weather Landscape Artwork */}
      {/* Desktop & tablet (>= sm) full-bleed scenic layer */}
      <img
        ref={sceneImgRef}
        key={`${theme.sceneImageUrl}-desktop`}
        src={theme.sceneImageUrl}
        alt=""
        fetchPriority="high"
        onLoad={() => setSceneLoaded(true)}
        className={`hidden sm:block absolute inset-0 h-full w-full scale-[1.02] object-cover object-center transition-opacity duration-1000 ${
          sceneLoaded ? 'opacity-100' : 'opacity-0'
        }`}
        style={{ filter: theme.sceneFilter }}
      />

      {/* Mobile (< sm) softly blurred full-bleed atmospheric backdrop (inline filter preserves blur cleanly) */}
      <img
        key={`${theme.sceneImageUrl}-mobile-bg`}
        src={theme.sceneImageUrl}
        alt=""
        onLoad={() => setSceneLoaded(true)}
        className={`block sm:hidden absolute inset-0 h-full w-full scale-125 object-cover object-center transition-opacity duration-1000 ${
          sceneLoaded ? 'opacity-65' : 'opacity-0'
        }`}
        style={{ filter: `${theme.sceneFilter} blur(28px)` }}
      />

      {/* Mobile portrait seamless uncropped panoramic showcase so monk, chaitya, Bodhi tree & moon are all visible */}
      <div
        className={`pointer-events-none absolute inset-x-0 top-[20%] z-[1] sm:hidden transition-opacity duration-1000 ${
          sceneLoaded ? 'opacity-100' : 'opacity-0'
        }`}
        style={{
          WebkitMaskImage:
            'linear-gradient(to bottom, transparent 0%, rgba(0,0,0,0.94) 16%, rgba(0,0,0,1) 50%, rgba(0,0,0,0.92) 82%, transparent 100%)',
          maskImage:
            'linear-gradient(to bottom, transparent 0%, rgba(0,0,0,0.94) 16%, rgba(0,0,0,1) 50%, rgba(0,0,0,0.92) 82%, transparent 100%)',
        }}
      >
        <img
          src={theme.sceneImageUrl}
          alt=""
          fetchPriority="high"
          onLoad={() => setSceneLoaded(true)}
          className="h-auto w-full object-contain"
          style={{
            filter: theme.sceneFilter.replace(/brightness\(([\d.]+)\)/, (_, v) =>
              `brightness(${Math.min(1.04, Number(v) + 0.16).toFixed(2)})`
            ),
          }}
        />
      </div>

      {/* Blended Atmosphere Tint for Live Weather & Time of Day */}
      <div
        className="absolute inset-0 opacity-45 mix-blend-multiply transition-all duration-700"
        style={{ background: theme.skyGradient }}
      />

      {/* Subtle Soft Radial Scrim Behind Central Text & Composer (keeps stupa/monk/horizon vivid!) */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse 52% 40% at 50% 62%, rgba(4, 8, 18, 0.52) 0%, rgba(4, 8, 18, 0.22) 55%, rgba(4, 8, 18, 0.08) 100%)',
        }}
      />

      {/* Top Subtle Readability Gradient for Header Bar */}
      <div
        className="absolute inset-x-0 top-0 h-28"
        style={{
          background:
            'linear-gradient(to bottom, rgba(4, 7, 16, 0.68) 0%, rgba(4, 7, 16, 0.2) 65%, transparent 100%)',
        }}
      />

      {/* Live Holiday / Weather Canvas Particles (clouds, rain, lightning, lotus/lamp embers, lanterns, petals) */}
      <canvas ref={canvasRef} className="absolute inset-0 z-[2] h-full w-full" />

      {/* Soft Bottom Vignette for Crisp Chat & Input Readability */}
      <div
        className="absolute inset-x-0 bottom-0 h-44"
        style={{
          background:
            'linear-gradient(to top, rgba(3, 6, 14, 0.82) 0%, rgba(3, 6, 14, 0.28) 58%, transparent 100%)',
        }}
      />

      {/* Subtle Unboxed Ambient Calendar + Cultural Significance + Weather Caption */}
      {/* Desktop (>= lg): compact 2-line caption safely left of centered composer */}
      <div
        data-testid="ambient-theme-caption"
        className={`hidden lg:flex fixed bottom-4 left-4 z-10 max-w-[290px] flex-col gap-0.5 text-[11px] leading-snug text-slate-100/82 select-none drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)] ${
          language === 'si' ? 'font-sinhala' : ''
        }`}
      >
        <span className="font-medium text-amber-100/95">{captionPrimary}</span>
        {captionSecondary && (
          <span className="line-clamp-2 text-[10.5px] text-slate-200/75">{captionSecondary}</span>
        )}
      </div>

      {/* Mobile & Tablet (< lg): crisp unboxed line safely below top header bar */}
      <div
        data-testid="ambient-theme-caption-mobile"
        className={`flex lg:hidden fixed top-[62px] inset-x-4 z-10 flex-col gap-0.5 text-[11px] leading-snug text-slate-100/88 select-none drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)] ${
          language === 'si' ? 'font-sinhala' : ''
        }`}
      >
        <span className="truncate font-medium text-amber-100/95">{captionPrimary}</span>
        {captionSecondary && (
          <span className="truncate text-[10px] text-slate-200/78">{captionSecondary}</span>
        )}
      </div>
    </div>
  );
}
