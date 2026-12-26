import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { createServer as createViteServer } from 'vite';
import { attachCallSignalingServer } from './server/callSignaling.ts';
import {
  extractEntityVisualQuery,
  lookupGroundedOgImages,
  resolveEntityPhotos,
  type ExtractedEntityVisualQuery,
} from './server/entityPhoto.ts';
import {
  getFollowUpPhotoCount,
  getRequestedPhotoCount,
  isAffirmativePhotoFollowUp,
  isExplicitPhotoSearchRequest,
  isMissingPhotoComplaint,
  isStallSearchPromiseReply,
  shouldSkipEntityPhotoLookup,
} from './src/utils/entityPhotoHelpers.ts';
import { attachExternalWebProxyRoutes } from './server/externalWebProxy.ts';
import { handleIptvStreamProxy, queryIptvChannels } from './server/iptvCatalog.ts';
import { getLiveCricketMatchFeed } from './server/matchLive.ts';
import {
  findRelevantCodebaseFiles,
  getLiveCodebaseMapSummary,
} from './server/codebaseMap.ts';
import { resolveAppAdvisorMode } from './src/utils/appAdvisor.ts';
import { gatherLiveFactsForChat, type LiveFactsContext } from './server/liveFacts.ts';
import {
  handleBrowserAsset,
  handleBrowserProbe,
  handleBrowserReader,
  handleBrowserSearch,
  handleBrowserView,
} from './server/webBrowser.ts';
import {
  analyzePhotoEditWithGeminiServer,
  buildFriendlyChatSystemInstruction,
  createPhotoWithGeminiServer,
  describeGooglePhotoWithGeminiServer,
  distillFocusedNoteWithGeminiServer,
  editProjectFilesWithGeminiServer,
  editSpreadsheetWithGeminiServer,
  fetchDetailedNewsReportWithGeminiServer,
  generateAdminNewIdeasWithGeminiServer,
  generateCodeAwareAiStudioPromptServer,
  generateStoryWithGeminiServer,
  translateNewsHeadlinesToSinhalaServer,
  generateWithGeminiServer,
  getFallbackModel,
  isTransientRetryableError,
  normalizeFreeServerModel,
  normalizeServerGeminiError,
  resolveServerApiKey,
  streamGroundedChatWithGeminiServer,
  streamWithGeminiServer,
  suggestPromptWithGeminiServer,
  summarizeSriLankaNewsForSpeechServer,
  scanLotteryTicketWithGeminiServer,
  synthesizeSpeechWithGeminiServer,
  synthesizeStoryAudioServer,
  transcribeAudioWithGeminiServer,
  type ChatDeviceContext,
  type ChatSavedNoteContext,
  type GeminiTurnContent,
  type ServerSpreadsheetCell,
  type ServerSpreadsheetSheet,
  type ServerStoryCharacter,
  type ServerStoryDialogueLine,
} from './server/gemini.ts';
import {
  analyzeProductPriceSriLankaServer,
  interpretVoiceNoteCommandServer,
  parseVoiceRemindersServer,
} from './server/assistantTools.ts';
import {
  deleteDriveStorageFile,
  downloadDriveStorageFile,
  extractBearerToken,
  fetchDriveImageBytes,
  isValidDriveFileId,
  listDriveFolders,
  listDriveImageFiles,
  listDriveStorageFiles,
  updateDriveStorageFile,
  uploadFileToDriveStorage,
} from './server/googleDrive.ts';
import {
  fetchRelatedNewsCoverage,
  fetchSriLankaNewsFeed,
  formatSriLankaTimeLabel,
  formatSriLankaTimeLabelSinhala,
  isSafeHttpNewsUrl,
} from './server/news.ts';
import { exploreWebsiteVideos, isBlockedAdultDomain } from './server/siteVideoExplorer.ts';
import {
  fetchSriLankaLotteryDetail,
  fetchSriLankaLotteryResults,
  isAllowedLotteryDetailUrl,
} from './server/lottery.ts';
import { compareScannedTicketWithDraws } from './src/utils/lotteryHelpers.ts';
import {
  formatWebsiteReportForPrompt,
  inspectWebsiteServer,
} from './server/siteInspector.ts';
import {
  getResolvedSong,
  openUpstreamSongStream,
  prepareSongMp3DownloadFile,
  resolveSongByName,
} from './server/songExtractor.ts';
import {
  getResolvedVideo,
  openUpstreamVideoStream,
  prepare320pDownloadFile,
  resolveSocialVideo,
} from './server/videoExtractor.ts';
import {
  searchOnlineFilm,
  searchPlayableYouTubeVideo,
} from './server/videoSearch.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3000);

interface GenerateBody {
  model?: unknown;
  systemInstruction?: unknown;
  contents?: unknown;
  userApiKey?: unknown;
}

function parseGenerateRequest(body: GenerateBody) {
  const model = normalizeFreeServerModel(body?.model, 'gemini-3.5-flash-lite');
  const systemInstruction =
    typeof body?.systemInstruction === 'string' ? body.systemInstruction : undefined;
  const userApiKey =
    typeof body?.userApiKey === 'string' && body.userApiKey.trim()
      ? body.userApiKey.trim()
      : undefined;
  const contents = Array.isArray(body?.contents)
    ? (body.contents as GeminiTurnContent[])
    : undefined;

  return { model, systemInstruction, userApiKey, contents };
}

async function startServer() {
  const app = express();
  app.set('trust proxy', true);
  attachExternalWebProxyRoutes(app);
  app.use(express.json({ limit: '28mb' }));

  app.get('/api/config', (_req, res) => {
    const hasServerKey = Boolean(resolveServerApiKey());
    res.json({ hasServerKey });
  });

  app.post('/api/test-key', async (req, res) => {
    const { model, userApiKey } = parseGenerateRequest((req.body ?? {}) as GenerateBody);
    const activeKey = resolveServerApiKey(userApiKey);
    if (!activeKey) {
      res.status(400).json({
        error: { code: 400, message: 'Server GEMINI_API_KEY is not configured.' },
      });
      return;
    }

    try {
      const text = await generateWithGeminiServer({
        model,
        contents: 'Reply with OK',
        overrideApiKey: userApiKey,
      });
      res.json({ ok: true, text });
    } catch (err) {
      const normalized = normalizeServerGeminiError(err);
      res.status(normalized.status).json({
        error: { code: normalized.status, message: normalized.message },
      });
    }
  });

  app.post('/api/generate', async (req, res) => {
    const { model, systemInstruction, userApiKey, contents } = parseGenerateRequest(
      (req.body ?? {}) as GenerateBody
    );

    if (!resolveServerApiKey(userApiKey)) {
      res.status(400).json({
        error: { code: 400, message: 'Server GEMINI_API_KEY is not configured.' },
      });
      return;
    }

    if (!contents || contents.length === 0) {
      res.status(400).json({
        error: { code: 400, message: 'Missing Gemini conversation contents.' },
      });
      return;
    }

    try {
      const text = await generateWithGeminiServer({
        model,
        contents,
        systemInstruction,
        overrideApiKey: userApiKey,
      });
      res.json({ text });
    } catch (err) {
      const normalized = normalizeServerGeminiError(err);
      res.status(normalized.status).json({
        error: { code: normalized.status, message: normalized.message },
      });
    }
  });

  app.post('/api/transcribe', async (req, res) => {
    const body = (req.body ?? {}) as {
      audioBase64?: unknown;
      mimeType?: unknown;
      language?: unknown;
      userApiKey?: unknown;
    };
    const audioBase64 = typeof body.audioBase64 === 'string' ? body.audioBase64.trim() : '';
    const mimeType =
      typeof body.mimeType === 'string' && body.mimeType.startsWith('audio/')
        ? body.mimeType.split(';')[0]
        : 'audio/webm';
    const language = body.language === 'si' ? 'si' : 'en';
    const userApiKey =
      typeof body.userApiKey === 'string' && body.userApiKey.trim()
        ? body.userApiKey.trim()
        : undefined;

    if (!resolveServerApiKey(userApiKey)) {
      res.status(400).json({
        error: { code: 400, message: 'Server GEMINI_API_KEY is not configured.' },
      });
      return;
    }

    if (!audioBase64 || audioBase64.length > 5_500_000) {
      res.status(400).json({
        error: { code: 400, message: 'Missing or oversized audio payload.' },
      });
      return;
    }

    try {
      const text = await transcribeAudioWithGeminiServer({
        audioBase64,
        mimeType,
        language,
        overrideApiKey: userApiKey,
      });
      res.json({ text });
    } catch (err) {
      const normalized = normalizeServerGeminiError(err);
      res.status(normalized.status).json({
        error: { code: normalized.status, message: normalized.message },
      });
    }
  });

  app.post('/api/tts', async (req, res) => {
    const body = (req.body ?? {}) as {
      text?: unknown;
      language?: unknown;
      voice?: unknown;
      stylePreset?: unknown;
      userApiKey?: unknown;
    };
    const text = typeof body.text === 'string' ? body.text.trim().slice(0, 1800) : '';
    const language = body.language === 'en' ? 'en' : 'si';
    const stylePreset = body.stylePreset === 'live_cute' ? 'live_cute' : 'default';
    const voiceRaw = typeof body.voice === 'string' ? body.voice : 'Zephyr';
    const voice =
      voiceRaw === 'Kore' || voiceRaw === 'Puck' || voiceRaw === 'Charon' || voiceRaw === 'Fenrir'
        ? voiceRaw
        : 'Zephyr';
    const userApiKey =
      typeof body.userApiKey === 'string' && body.userApiKey.trim()
        ? body.userApiKey.trim()
        : undefined;

    if (!resolveServerApiKey(userApiKey)) {
      res.status(400).json({
        error: { code: 400, message: 'Server GEMINI_API_KEY is not configured.' },
      });
      return;
    }

    if (!text) {
      res.status(400).json({
        error: { code: 400, message: 'Missing text for speech synthesis.' },
      });
      return;
    }

    try {
      const result = await synthesizeSpeechWithGeminiServer({
        text,
        language,
        voice,
        stylePreset,
        overrideApiKey: userApiKey,
      });
      res.json(result);
    } catch (err) {
      const normalized = normalizeServerGeminiError(err);
      res.status(normalized.status).json({
        error: { code: normalized.status, message: normalized.message },
      });
    }
  });

  app.post('/api/suggest-prompt', async (req, res) => {
    const body = (req.body ?? {}) as {
      mode?: unknown;
      draftPrompt?: unknown;
      hasExistingApp?: unknown;
      language?: unknown;
      userApiKey?: unknown;
    };
    const mode =
      body.mode === 'enhance' || body.mode === 'refine' ? body.mode : 'inspire';
    const draftPrompt =
      typeof body.draftPrompt === 'string' ? body.draftPrompt.slice(0, 2000) : undefined;
    const hasExistingApp = Boolean(body.hasExistingApp);
    const language = body.language === 'si' ? 'si' : 'en';
    const userApiKey =
      typeof body.userApiKey === 'string' && body.userApiKey.trim()
        ? body.userApiKey.trim()
        : undefined;

    if (!resolveServerApiKey(userApiKey)) {
      res.status(400).json({
        error: { code: 400, message: 'Server GEMINI_API_KEY is not configured.' },
      });
      return;
    }

    try {
      const prompt = await suggestPromptWithGeminiServer({
        mode,
        draftPrompt,
        hasExistingApp,
        language,
        overrideApiKey: userApiKey,
      });
      res.json({ prompt });
    } catch (err) {
      const normalized = normalizeServerGeminiError(err);
      res.status(normalized.status).json({
        error: { code: normalized.status, message: normalized.message },
      });
    }
  });

  app.post('/api/admin-help/new-ideas', async (req, res) => {
    const body = (req.body ?? {}) as {
      existingTitles?: unknown;
      userApiKey?: unknown;
    };
    const existingTitles = Array.isArray(body.existingTitles)
      ? body.existingTitles
          .filter((item): item is string => typeof item === 'string')
          .map((item) => item.trim().slice(0, 120))
          .filter(Boolean)
          .slice(0, 40)
      : [];
    const userApiKey =
      typeof body.userApiKey === 'string' && body.userApiKey.trim()
        ? body.userApiKey.trim()
        : undefined;

    if (!resolveServerApiKey(userApiKey)) {
      res.status(400).json({
        error: { code: 400, message: 'Server GEMINI_API_KEY is not configured.' },
      });
      return;
    }

    try {
      const ideas = await generateAdminNewIdeasWithGeminiServer({
        existingTitles,
        overrideApiKey: userApiKey,
      });
      res.json({ ideas });
    } catch (err) {
      const normalized = normalizeServerGeminiError(err);
      res.status(normalized.status).json({
        error: { code: normalized.status, message: normalized.message },
      });
    }
  });

  app.post('/api/admin-help/generate-prompt', async (req, res) => {
    const body = (req.body ?? {}) as {
      folder?: unknown;
      titleSi?: unknown;
      explanationSi?: unknown;
      rawError?: unknown;
      userPrompt?: unknown;
      userApiKey?: unknown;
    };
    const userApiKey = typeof body.userApiKey === 'string' ? body.userApiKey : undefined;
    if (!resolveServerApiKey(userApiKey)) {
      res.status(400).json({
        error: { code: 400, message: 'Server GEMINI_API_KEY is not configured.' },
      });
      return;
    }

    const folderRaw = typeof body.folder === 'string' ? body.folder : 'fix';
    const folder: 'error' | 'bugs' | 'issue' | 'new' | 'fix' =
      folderRaw === 'error' ||
      folderRaw === 'bugs' ||
      folderRaw === 'issue' ||
      folderRaw === 'new' ||
      folderRaw === 'fix'
        ? folderRaw
        : 'fix';
    const titleSi = typeof body.titleSi === 'string' ? body.titleSi.trim().slice(0, 220) : '';
    const explanationSi =
      typeof body.explanationSi === 'string' ? body.explanationSi.trim().slice(0, 600) : '';
    const rawError = typeof body.rawError === 'string' ? body.rawError.trim().slice(0, 800) : '';
    const userPrompt =
      typeof body.userPrompt === 'string' ? body.userPrompt.trim().slice(0, 500) : '';

    if (!titleSi && !explanationSi && !rawError) {
      res.status(400).json({
        error: { code: 400, message: 'Missing Admin Help entry details.' },
      });
      return;
    }

    try {
      const result = await generateCodeAwareAiStudioPromptServer({
        folder,
        titleSi: titleSi || rawError.slice(0, 80) || 'යෙදුම් වෙනස්කම',
        explanationSi,
        rawError,
        userPrompt,
        overrideApiKey: userApiKey,
      });
      res.json(result);
    } catch (err) {
      const normalized = normalizeServerGeminiError(err);
      res.status(normalized.status).json({
        error: { code: normalized.status, message: normalized.message },
      });
    }
  });

  app.post('/api/edit-photo', async (req, res) => {
    const body = (req.body ?? {}) as {
      imageBase64?: unknown;
      mimeType?: unknown;
      prompt?: unknown;
      language?: unknown;
      currentSettings?: unknown;
      model?: unknown;
      userApiKey?: unknown;
    };

    const imageBase64 = typeof body.imageBase64 === 'string' ? body.imageBase64.trim() : '';
    const mimeType =
      typeof body.mimeType === 'string' && body.mimeType.startsWith('image/')
        ? body.mimeType.split(';')[0]
        : 'image/jpeg';
    const prompt = typeof body.prompt === 'string' ? body.prompt.trim().slice(0, 2000) : '';
    const language = body.language === 'si' ? 'si' : 'en';
    const requestedModel = normalizeFreeServerModel(body.model, 'gemini-4-hydrogen');
    const currentSettings =
      body.currentSettings && typeof body.currentSettings === 'object'
        ? (body.currentSettings as Record<string, unknown>)
        : {};
    const userApiKey =
      typeof body.userApiKey === 'string' && body.userApiKey.trim()
        ? body.userApiKey.trim()
        : undefined;

    if (!resolveServerApiKey(userApiKey)) {
      res.status(400).json({
        error: { code: 400, message: 'Server GEMINI_API_KEY is not configured.' },
      });
      return;
    }

    if (!imageBase64 || imageBase64.length > 10_500_000 || !prompt) {
      res.status(400).json({
        error: { code: 400, message: 'Missing or oversized image or edit instruction.' },
      });
      return;
    }

    try {
      const result = await analyzePhotoEditWithGeminiServer({
        imageBase64,
        mimeType,
        prompt,
        language,
        currentSettings,
        model: requestedModel,
        overrideApiKey: userApiKey,
      });
      res.json(result);
    } catch (err) {
      const normalized = normalizeServerGeminiError(err);
      res.status(normalized.status).json({
        error: { code: normalized.status, message: normalized.message },
      });
    }
  });

  app.post('/api/create-photo', async (req, res) => {
    const body = (req.body ?? {}) as {
      prompt?: unknown;
      language?: unknown;
      model?: unknown;
      userApiKey?: unknown;
    };

    const prompt = typeof body.prompt === 'string' ? body.prompt.trim().slice(0, 2000) : '';
    const language = body.language === 'si' ? 'si' : 'en';
    const requestedModel = normalizeFreeServerModel(body.model, 'gemini-4-hydrogen');
    const userApiKey =
      typeof body.userApiKey === 'string' && body.userApiKey.trim()
        ? body.userApiKey.trim()
        : undefined;

    if (!resolveServerApiKey(userApiKey)) {
      res.status(400).json({
        error: { code: 400, message: 'Server GEMINI_API_KEY is not configured.' },
      });
      return;
    }

    if (!prompt) {
      res.status(400).json({
        error: { code: 400, message: 'Missing photo creation prompt.' },
      });
      return;
    }

    try {
      const result = await createPhotoWithGeminiServer({
        prompt,
        language,
        model: requestedModel,
        overrideApiKey: userApiKey,
      });
      res.json(result);
    } catch (err) {
      const normalized = normalizeServerGeminiError(err);
      res.status(normalized.status).json({
        error: { code: normalized.status, message: normalized.message },
      });
    }
  });

  app.post('/api/generate-stream', async (req, res) => {
    const { model, systemInstruction, userApiKey, contents } = parseGenerateRequest(
      (req.body ?? {}) as GenerateBody
    );

    if (!resolveServerApiKey(userApiKey)) {
      res.status(400).json({
        error: { code: 400, message: 'Server GEMINI_API_KEY is not configured.' },
      });
      return;
    }

    if (!contents || contents.length === 0) {
      res.status(400).json({
        error: { code: 400, message: 'Missing Gemini conversation contents.' },
      });
      return;
    }

    const controller = new AbortController();
    let clientDisconnected = false;
    res.on('close', () => {
      if (!res.writableEnded) {
        clientDisconnected = true;
        controller.abort();
      }
    });

    try {
      const maxStreamAttempts = 3;
      const streamAndPipe = async (targetModel: string, attempt = 0) => {
        let emittedAnyChunk = false;
        const { stream, activeModel } = await streamWithGeminiServer({
          model: targetModel,
          contents,
          systemInstruction,
          overrideApiKey: userApiKey,
          abortSignal: controller.signal,
        });

        if (!res.headersSent) {
          req.socket?.setNoDelay?.(true);
          res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
          res.setHeader('Cache-Control', 'no-cache, no-transform');
          res.setHeader('Connection', 'keep-alive');
          res.setHeader('X-Accel-Buffering', 'no');
          res.flushHeaders?.();
          res.write(': stream-open\n\n');
        }

        try {
          for await (const chunk of stream) {
            if (clientDisconnected || controller.signal.aborted) break;
            const text = chunk.text ?? '';
            if (text) {
              emittedAnyChunk = true;
              res.write(`data: ${JSON.stringify({ text })}\n\n`);
            }
          }
        } catch (streamErr) {
          const nextModel = getFallbackModel(activeModel) || activeModel;
          if (
            !clientDisconnected &&
            !controller.signal.aborted &&
            attempt + 1 < maxStreamAttempts &&
            isTransientRetryableError(streamErr)
          ) {
            if (emittedAnyChunk) {
              res.write(`data: ${JSON.stringify({ reset: true })}\n\n`);
            }
            const delayMs = attempt === 0 ? 250 : 650;
            await new Promise((resolve) => setTimeout(resolve, delayMs));
            if (!clientDisconnected && !controller.signal.aborted) {
              await streamAndPipe(nextModel, attempt + 1);
              return;
            }
          }
          throw streamErr;
        }
      };

      await streamAndPipe(model);

      if (!clientDisconnected && !controller.signal.aborted) {
        res.write('data: [DONE]\n\n');
      }
      res.end();
    } catch (err) {
      if (clientDisconnected) {
        if (!res.writableEnded) {
          res.end();
        }
        return;
      }
      const normalized = normalizeServerGeminiError(err);
      if (!res.headersSent) {
        res.status(normalized.status).json({
          error: { code: normalized.status, message: normalized.message },
        });
      } else {
        res.write(
          `data: ${JSON.stringify({ error: { code: normalized.status, message: normalized.message } })}\n\n`
        );
        res.end();
      }
    }
  });

  app.get('/api/geocode', async (req, res) => {
    const lat = Number(req.query.lat);
    const lon = Number(req.query.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) {
      res.status(400).json({ error: { code: 400, message: 'Invalid coordinates.' } });
      return;
    }

    try {
      const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(
        lat.toFixed(5)
      )}&lon=${encodeURIComponent(lon.toFixed(5))}&accept-language=en`;
      const upstream = await fetch(url, {
        headers: { 'User-Agent': 'WasanaAIStudio/1.0' },
        signal: AbortSignal.timeout(5000),
      });
      if (!upstream.ok) {
        res.json({ locationLabel: `${lat.toFixed(4)}, ${lon.toFixed(4)}` });
        return;
      }
      const data = (await upstream.json()) as {
        display_name?: string;
        address?: {
          city?: string;
          town?: string;
          village?: string;
          suburb?: string;
          state?: string;
          country?: string;
        };
      };
      const addr = data.address;
      const city = addr?.city || addr?.town || addr?.village || addr?.suburb || '';
      const country = addr?.country || '';
      const shortParts = [city, addr?.state, country].filter(Boolean);
      const locationLabel =
        shortParts.length > 0
          ? shortParts.join(', ')
          : data.display_name || `${lat.toFixed(4)}, ${lon.toFixed(4)}`;

      res.json({
        locationLabel,
        city,
        country,
      });
    } catch {
      res.json({ locationLabel: `${lat.toFixed(4)}, ${lon.toFixed(4)}` });
    }
  });

  app.post('/api/edit-files', async (req, res) => {
    const body = (req.body ?? {}) as {
      files?: unknown;
      prompt?: unknown;
      language?: unknown;
      forceSinhalaReply?: unknown;
      model?: unknown;
      userApiKey?: unknown;
    };

    const prompt = typeof body.prompt === 'string' ? body.prompt.trim().slice(0, 4000) : '';
    const language = body.language === 'si' ? 'si' : 'en';
    const forceSinhalaReply = Boolean(body.forceSinhalaReply);
    const requestedModel = normalizeFreeServerModel(body.model, 'gemini-4-hydrogen');
    const userApiKey =
      typeof body.userApiKey === 'string' && body.userApiKey.trim()
        ? body.userApiKey.trim()
        : undefined;

    if (!resolveServerApiKey(userApiKey)) {
      res.status(400).json({
        error: { code: 400, message: 'Server GEMINI_API_KEY is not configured.' },
      });
      return;
    }

    if (!prompt || !Array.isArray(body.files) || body.files.length === 0) {
      res.status(400).json({
        error: { code: 400, message: 'Missing project files or edit instruction.' },
      });
      return;
    }

    let totalBytes = 0;
    const validFiles = body.files
      .slice(0, 25)
      .map((item) => {
        const rec = (item ?? {}) as Record<string, unknown>;
        const filePath = typeof rec.path === 'string' ? rec.path.trim().slice(0, 200) : '';
        const content = typeof rec.content === 'string' ? rec.content : '';
        totalBytes += content.length;
        return filePath ? { path: filePath, content } : null;
      })
      .filter((f): f is { path: string; content: string } => f !== null);

    if (validFiles.length === 0 || totalBytes > 1_200_000) {
      res.status(400).json({
        error: { code: 400, message: 'Invalid or oversized file bundle (max 1.2MB).' },
      });
      return;
    }

    try {
      const result = await editProjectFilesWithGeminiServer({
        files: validFiles,
        prompt,
        language,
        model: requestedModel,
        overrideApiKey: userApiKey,
        forceSinhalaReply,
      });
      res.json(result);
    } catch (err) {
      const normalized = normalizeServerGeminiError(err);
      res.status(normalized.status).json({
        error: { code: normalized.status, message: normalized.message },
      });
    }
  });

  app.post('/api/xlsx/edit', async (req, res) => {
    const body = (req.body ?? {}) as {
      fileName?: unknown;
      sheets?: unknown;
      prompt?: unknown;
      language?: unknown;
      forceSinhalaReply?: unknown;
      model?: unknown;
      userApiKey?: unknown;
    };

    const fileName =
      typeof body.fileName === 'string' && body.fileName.trim()
        ? body.fileName.trim().slice(0, 180)
        : 'spreadsheet.xlsx';
    const prompt = typeof body.prompt === 'string' ? body.prompt.trim().slice(0, 4000) : '';
    const language = body.language === 'si' ? 'si' : 'en';
    const forceSinhalaReply = Boolean(body.forceSinhalaReply);
    const requestedModel = normalizeFreeServerModel(body.model, 'gemini-4-hydrogen');
    const userApiKey =
      typeof body.userApiKey === 'string' && body.userApiKey.trim()
        ? body.userApiKey.trim()
        : undefined;

    if (!resolveServerApiKey(userApiKey)) {
      res.status(400).json({
        error: { code: 400, message: 'Server GEMINI_API_KEY is not configured.' },
      });
      return;
    }

    if (!prompt || !Array.isArray(body.sheets) || body.sheets.length === 0) {
      res.status(400).json({
        error: { code: 400, message: 'Missing spreadsheet sheets or edit instruction.' },
      });
      return;
    }

    const validSheets: ServerSpreadsheetSheet[] = body.sheets
      .slice(0, 20)
      .map((sheetObj, idx) => {
        if (!sheetObj || typeof sheetObj !== 'object') return null;
        const rec = sheetObj as { name?: unknown; rows?: unknown };
        const name =
          typeof rec.name === 'string' && rec.name.trim()
            ? rec.name.trim().slice(0, 31)
            : `Sheet${idx + 1}`;
        const rawRows = Array.isArray(rec.rows) ? rec.rows : [];
        const rows: ServerSpreadsheetCell[][] = rawRows
          .slice(0, 2000)
          .map((row) => {
            if (!Array.isArray(row)) return [];
            return row.slice(0, 50).map((cell): ServerSpreadsheetCell => {
              if (cell === null || cell === undefined) return '';
              if (typeof cell === 'number' && Number.isFinite(cell)) return cell;
              if (typeof cell === 'boolean') return cell;
              return String(cell).slice(0, 500);
            });
          });
        return { name, rows };
      })
      .filter((s): s is ServerSpreadsheetSheet => s !== null);

    if (validSheets.length === 0 || JSON.stringify(validSheets).length > 1_600_000) {
      res.status(400).json({
        error: { code: 400, message: 'Invalid or oversized spreadsheet data (max 1.6MB).' },
      });
      return;
    }

    try {
      const result = await editSpreadsheetWithGeminiServer({
        fileName,
        sheets: validSheets,
        prompt,
        language,
        model: requestedModel,
        overrideApiKey: userApiKey,
        forceSinhalaReply,
      });
      res.json(result);
    } catch (err) {
      const normalized = normalizeServerGeminiError(err);
      res.status(normalized.status).json({
        error: { code: normalized.status, message: normalized.message },
      });
    }
  });

  app.post('/api/chat-stream', async (req, res) => {
    const body = (req.body ?? {}) as GenerateBody & {
      language?: unknown;
      promptLanguage?: unknown;
      deviceContext?: unknown;
      enableSearch?: unknown;
      savedNotes?: unknown;
      focusedNote?: unknown;
      forceSinhalaReply?: unknown;
      liveVoiceMode?: unknown;
      websiteInspectTarget?: unknown;
      strictSpreadsheetMode?: unknown;
    };
    const { model, userApiKey, contents } = parseGenerateRequest(body);
    const websiteInspectTarget =
      typeof body.websiteInspectTarget === 'string'
        ? body.websiteInspectTarget.trim().slice(0, 400)
        : '';
    const liveVoiceMode = Boolean(body.liveVoiceMode);
    const strictSpreadsheetMode = Boolean(body.strictSpreadsheetMode);
    const shouldEnableSearch = strictSpreadsheetMode
      ? false
      : websiteInspectTarget
        ? true
        : typeof body.enableSearch === 'boolean'
          ? body.enableSearch
          : true;
    const language = body.language === 'si' ? 'si' : 'en';
    const forceSinhalaReply = Boolean(body.forceSinhalaReply);
    const promptLanguage =
      body.promptLanguage === 'si' || body.promptLanguage === 'mixed'
        ? body.promptLanguage
        : 'en';
    const rawCtx =
      body.deviceContext && typeof body.deviceContext === 'object'
        ? (body.deviceContext as Record<string, unknown>)
        : undefined;
    const deviceContext: ChatDeviceContext | undefined = rawCtx
      ? {
          dateTimeLabel: typeof rawCtx.dateTimeLabel === 'string' ? rawCtx.dateTimeLabel.slice(0, 120) : undefined,
          dateIso: typeof rawCtx.dateIso === 'string' ? rawCtx.dateIso.slice(0, 20) : undefined,
          timeLabel: typeof rawCtx.timeLabel === 'string' ? rawCtx.timeLabel.slice(0, 40) : undefined,
          timeZone: typeof rawCtx.timeZone === 'string' ? rawCtx.timeZone.slice(0, 80) : undefined,
          locationLabel: typeof rawCtx.locationLabel === 'string' ? rawCtx.locationLabel.slice(0, 200) : undefined,
          city: typeof rawCtx.city === 'string' ? rawCtx.city.slice(0, 80) : undefined,
          country: typeof rawCtx.country === 'string' ? rawCtx.country.slice(0, 80) : undefined,
          latitude: typeof rawCtx.latitude === 'number' ? rawCtx.latitude : undefined,
          longitude: typeof rawCtx.longitude === 'number' ? rawCtx.longitude : undefined,
          locationStatus: typeof rawCtx.locationStatus === 'string' ? rawCtx.locationStatus.slice(0, 20) : undefined,
        }
      : undefined;

    const sanitizeNote = (item: unknown): ChatSavedNoteContext | null => {
      if (!item || typeof item !== 'object') return null;
      const rec = item as Record<string, unknown>;
      const id = typeof rec.id === 'string' ? rec.id.slice(0, 128) : '';
      const content = typeof rec.content === 'string' ? rec.content.trim().slice(0, 4000) : '';
      const title =
        typeof rec.title === 'string' && rec.title.trim()
          ? rec.title.trim().slice(0, 160)
          : content.slice(0, 68);
      if (!content) return null;
      return {
        id: id || 'note',
        title,
        content,
        createdAtMs: typeof rec.createdAtMs === 'number' ? rec.createdAtMs : undefined,
      };
    };

    const savedNotes: ChatSavedNoteContext[] = Array.isArray(body.savedNotes)
      ? body.savedNotes
          .slice(0, 40)
          .map(sanitizeNote)
          .filter((n): n is ChatSavedNoteContext => n !== null)
      : [];
    const focusedNote = sanitizeNote(body.focusedNote) ?? undefined;

    if (!resolveServerApiKey(userApiKey)) {
      res.status(400).json({
        error: { code: 400, message: 'Server GEMINI_API_KEY is not configured.' },
      });
      return;
    }

    if (!contents || contents.length === 0) {
      res.status(400).json({
        error: { code: 400, message: 'Missing Gemini conversation contents.' },
      });
      return;
    }

    let websiteReportSummary: string | undefined;
    if (websiteInspectTarget) {
      const lastTurn = contents[contents.length - 1];
      const userQuestion =
        lastTurn?.parts?.map((p) => p.text ?? '').join(' ').trim() || websiteInspectTarget;
      const report = await inspectWebsiteServer(websiteInspectTarget, userQuestion, userApiKey);
      if (report) {
        websiteReportSummary = formatWebsiteReportForPrompt(report);
      }
    }

    const lastTurnPreview = contents[contents.length - 1];
    const latestUserPromptForMode = (lastTurnPreview?.parts ?? [])
      .map((p) => (typeof p.text === 'string' ? p.text : ''))
      .join(' ')
      .trim();
    const lastModelTurnText =
      [...contents]
        .slice(0, -1)
        .reverse()
        .find((turn) => turn.role === 'model')
        ?.parts?.map((p) => (typeof p.text === 'string' ? p.text : ''))
        .join(' ')
        .trim() ?? '';
    const hasInlineAttachmentForMode = Boolean(
      (lastTurnPreview?.parts ?? []).some((p) => Boolean(p.inlineData?.data))
    );
    const recentAdvisorContext = contents
      .slice(Math.max(0, contents.length - 5), -1)
      .map((turn) =>
        (turn.parts ?? [])
          .map((p) => (typeof p.text === 'string' ? p.text : ''))
          .join(' ')
          .trim()
      )
      .filter(Boolean)
      .join('\n');
    const appAdvisorMode = strictSpreadsheetMode
      ? 'none'
      : resolveAppAdvisorMode(latestUserPromptForMode, recentAdvisorContext);

    const isExplicitPhotoAsk = isExplicitPhotoSearchRequest(latestUserPromptForMode);
    const isMissingComplaint = isMissingPhotoComplaint(latestUserPromptForMode);
    const isPhotoConfirmFollowUp = isAffirmativePhotoFollowUp(
      latestUserPromptForMode,
      lastModelTurnText
    );
    const isPhotoWantedNow =
      appAdvisorMode === 'none' &&
      (isExplicitPhotoAsk || isMissingComplaint || isPhotoConfirmFollowUp);
    const shouldOfferPhotoAfterAnswer =
      appAdvisorMode === 'none' &&
      !strictSpreadsheetMode &&
      !liveVoiceMode &&
      !websiteInspectTarget &&
      !hasInlineAttachmentForMode &&
      !isPhotoWantedNow &&
      !shouldSkipEntityPhotoLookup(latestUserPromptForMode);
    const photoOfferMode: 'ask' | 'deliver_confirmed' | 'explicit_requested' | 'none' =
      isPhotoConfirmFollowUp && appAdvisorMode === 'none'
        ? 'deliver_confirmed'
        : (isExplicitPhotoAsk || isMissingComplaint) && appAdvisorMode === 'none'
          ? 'explicit_requested'
          : shouldOfferPhotoAfterAnswer
            ? 'ask'
            : 'none';

    const effectiveEnableSearch =
      strictSpreadsheetMode || appAdvisorMode !== 'none'
        ? false
        : websiteInspectTarget
          ? true
          : isPhotoConfirmFollowUp
            ? false
            : shouldEnableSearch;

    let liveFacts: LiveFactsContext | null = null;
    if (effectiveEnableSearch && latestUserPromptForMode.length >= 3) {
      liveFacts = await gatherLiveFactsForChat({
        prompt: latestUserPromptForMode,
        latitude: deviceContext?.latitude,
        longitude: deviceContext?.longitude,
        city: deviceContext?.city,
        timeZone: deviceContext?.timeZone,
      }).catch(() => null);
    }

    const codebaseSnapshot =
      appAdvisorMode !== 'none' ? getLiveCodebaseMapSummary() : undefined;
    const matchedCodebaseFiles =
      appAdvisorMode !== 'none'
        ? findRelevantCodebaseFiles(`${latestUserPromptForMode} ${recentAdvisorContext}`, 8)
        : [];

    const baseSystemInstruction = buildFriendlyChatSystemInstruction(
      language,
      promptLanguage,
      deviceContext,
      savedNotes,
      focusedNote,
      forceSinhalaReply,
      liveVoiceMode,
      websiteReportSummary,
      strictSpreadsheetMode,
      photoOfferMode,
      appAdvisorMode,
      codebaseSnapshot,
      matchedCodebaseFiles
    );
    const systemInstruction = liveFacts?.summary
      ? `${baseSystemInstruction}\n\n${liveFacts.summary}\n[LIVE DATA REQUIREMENT]\nUse ONLY the exact verified real-time figures above to answer what the user asked right now. State exact numbers (temperature °C, rain probability %, rainfall mm, exchange rates, or headlines) accurately in plain everyday language.${photoOfferMode === 'ask' ? '\nAfter answering, end on a new line with ONE short friendly question asking if they would like to see real photo(s) related to this (Sinhala: "මේ ගැන සැබෑ ඡායාරූප බලන්න කැමතිද?" / English: "Would you like to see real photos of this?").' : ''}`
      : baseSystemInstruction;
    const controller = new AbortController();
    let clientDisconnected = false;
    res.on('close', () => {
      if (!res.writableEnded) {
        clientDisconnected = true;
        controller.abort();
      }
    });

    try {
      const seenUris = new Set<string>();
      const maxStreamAttempts = 3;
      const lastTurn = contents[contents.length - 1];
      const latestUserPromptText = (lastTurn?.parts ?? [])
        .map((p) => (typeof p.text === 'string' ? p.text : ''))
        .join(' ')
        .trim();
      const hasInlineAttachment = Boolean(
        (lastTurn?.parts ?? []).some((p) => Boolean(p.inlineData?.data))
      );
      const shouldLookupEntityPhoto =
        !strictSpreadsheetMode &&
        !websiteInspectTarget &&
        !hasInlineAttachment &&
        isPhotoWantedNow &&
        latestUserPromptText.length >= 2;

      let entityPhotosEmitted = false;
      let resolvedEntityQuery: ExtractedEntityVisualQuery | null = null;
      const emitEntityPhotos = (photos: Awaited<ReturnType<typeof resolveEntityPhotos>>) => {
        if (
          !photos ||
          photos.length === 0 ||
          entityPhotosEmitted ||
          clientDisconnected ||
          controller.signal.aborted ||
          res.writableEnded ||
          !res.headersSent
        ) {
          return;
        }
        entityPhotosEmitted = true;
        res.write(
          `data: ${JSON.stringify({
            entityPhoto: photos[0],
            entityPhotos: photos,
          })}\n\n`
        );
      };

      const recentPhotoContext = contents
        .slice(Math.max(0, contents.length - 5), -1)
        .map((turn) => {
          const text = (turn.parts ?? [])
            .map((p) => (typeof p.text === 'string' ? p.text : ''))
            .join(' ')
            .replace(/\s+/g, ' ')
            .trim();
          return text ? `${turn.role === 'model' ? 'Assistant' : 'User'}: ${text.slice(0, 260)}` : '';
        })
        .filter(Boolean)
        .join('\n');

      const requestedPhotoCount = isPhotoConfirmFollowUp
        ? getFollowUpPhotoCount(latestUserPromptText, lastModelTurnText)
        : getRequestedPhotoCount(latestUserPromptText);
      let readyEntityPhotos: Awaited<ReturnType<typeof resolveEntityPhotos>> = [];

      const entityPhotosTask: Promise<Awaited<ReturnType<typeof resolveEntityPhotos>>> =
        shouldLookupEntityPhoto
          ? (async () => {
              const extracted = await extractEntityVisualQuery(
                latestUserPromptText,
                userApiKey,
                recentPhotoContext,
                isPhotoConfirmFollowUp
              );
              if (!extracted || clientDisconnected || controller.signal.aborted) return [];
              resolvedEntityQuery = extracted;
              const photos = await resolveEntityPhotos(
                extracted,
                forceSinhalaReply ? 'si' : language,
                [],
                requestedPhotoCount
              );
              if (photos.length > 0) {
                readyEntityPhotos = photos;
                emitEntityPhotos(photos);
              }
              return photos;
            })().catch(() => [])
          : Promise.resolve([]);

      let lastEmittedText = '';
      const streamAndPipe = async (
        targetModel: string,
        enableSearch: boolean,
        attempt = 0,
        overrideInstruction?: string
      ) => {
        let emittedAnyChunk = false;
        let streamedText = '';
        const { stream, activeModel, searchUsed } = await streamGroundedChatWithGeminiServer({
          model: targetModel,
          contents,
          systemInstruction: overrideInstruction ?? systemInstruction,
          overrideApiKey: userApiKey,
          abortSignal: controller.signal,
          enableSearch,
        });

        if (!res.headersSent) {
          req.socket?.setNoDelay?.(true);
          res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
          res.setHeader('Cache-Control', 'no-cache, no-transform');
          res.setHeader('Connection', 'keep-alive');
          res.setHeader('X-Accel-Buffering', 'no');
          res.flushHeaders?.();
          res.write(': stream-open\n\n');
        }
        if (liveFacts?.sources?.length) {
          const freshSources = liveFacts.sources.filter((s) => {
            if (!s.uri || seenUris.has(s.uri)) return false;
            seenUris.add(s.uri);
            return true;
          });
          if (freshSources.length > 0) {
            res.write(`data: ${JSON.stringify({ sources: freshSources })}\n\n`);
          }
        }
        if (readyEntityPhotos.length > 0 && !entityPhotosEmitted) {
          emitEntityPhotos(readyEntityPhotos);
        }

        try {
          for await (const chunk of stream) {
            if (clientDisconnected || controller.signal.aborted) break;

            const groundingChunks =
              chunk.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
            const newSources: Array<{ title: string; uri: string }> = [];
            for (const g of groundingChunks) {
              const uri = g.web?.uri?.trim();
              if (uri && !seenUris.has(uri)) {
                seenUris.add(uri);
                newSources.push({
                  title: g.web?.title?.trim() || uri,
                  uri,
                });
              }
            }

            const text = chunk.text ?? '';
            if (text) streamedText += text;
            if (text || newSources.length > 0) {
              emittedAnyChunk = true;
              res.write(
                `data: ${JSON.stringify({
                  ...(text ? { text } : {}),
                  ...(newSources.length > 0 ? { sources: newSources } : {}),
                })}\n\n`
              );
            }
          }
          lastEmittedText = streamedText;
        } catch (streamErr) {
          if (!clientDisconnected && !controller.signal.aborted) {
            const { status } = normalizeServerGeminiError(streamErr);
            if (
              !emittedAnyChunk &&
              searchUsed &&
              (status === 429 || status === 400 || status === 403 || status === 503)
            ) {
              await streamAndPipe(activeModel, false, attempt, overrideInstruction);
              return;
            }
            const nextModel = getFallbackModel(activeModel) || activeModel;
            if (attempt + 1 < maxStreamAttempts && isTransientRetryableError(streamErr)) {
              if (emittedAnyChunk) {
                seenUris.clear();
                res.write(`data: ${JSON.stringify({ reset: true })}\n\n`);
              }
              const delayMs = attempt === 0 ? 120 : 350;
              await new Promise((resolve) => setTimeout(resolve, delayMs));
              if (!clientDisconnected && !controller.signal.aborted) {
                await streamAndPipe(nextModel, false, attempt + 1, overrideInstruction);
                return;
              }
            }
          }
          throw streamErr;
        }
      };

      await streamAndPipe(model, effectiveEnableSearch);

      // Guardrail: if the model ever accidentally emitted a stalling "let me search Google / wait a moment"
      // promise instead of the live answer, reset the bubble and immediately re-answer with live search.
      if (
        !strictSpreadsheetMode &&
        !isPhotoConfirmFollowUp &&
        !clientDisconnected &&
        !controller.signal.aborted &&
        isStallSearchPromiseReply(lastEmittedText)
      ) {
        seenUris.clear();
        res.write(`data: ${JSON.stringify({ reset: true })}\n\n`);
        const antiStallInstruction = `${systemInstruction}\n\nSTRICT CORRECTION: Your previous draft stalled by promising to search later. DO NOT say "let me search", "one moment", or "පොඩ්ඩක් ඉන්නකෝ". Answer the user's EXACT question RIGHT NOW using live Google Search results with verified current facts.`;
        await streamAndPipe(getFallbackModel(model) || model, true, 1, antiStallInstruction);
      }

      // Give the parallel photo resolver a smart window to deliver if it hasn't yet,
      // and fall back to parallel grounded og:image scraping for newer products/items missing on Wikipedia.
      if (shouldLookupEntityPhoto && !entityPhotosEmitted && !clientDisconnected && !controller.signal.aborted) {
        const photoWaitCapMs = isExplicitPhotoAsk ? 4800 : 2500;
        const fastPhotos = await Promise.race([
          entityPhotosTask,
          new Promise<never[]>((resolve) => setTimeout(() => resolve([]), photoWaitCapMs)),
        ]);
        if (fastPhotos.length > 0) {
          emitEntityPhotos(fastPhotos);
        } else if (resolvedEntityQuery && seenUris.size > 0 && !liveVoiceMode) {
          const querySnapshot = resolvedEntityQuery as ExtractedEntityVisualQuery;
          const caption = forceSinhalaReply || language === 'si' ? querySnapshot.captionSi : querySnapshot.captionEn;
          const ogPhotos = await lookupGroundedOgImages(
            Array.from(seenUris),
            caption,
            querySnapshot.kind,
            requestedPhotoCount
          ).catch(() => []);
          if (ogPhotos.length > 0) {
            emitEntityPhotos(ogPhotos);
          }
        }
      }

      if (!clientDisconnected && !controller.signal.aborted) {
        res.write('data: [DONE]\n\n');
      }
      res.end();
    } catch (err) {
      if (clientDisconnected) {
        if (!res.writableEnded) {
          res.end();
        }
        return;
      }
      const normalized = normalizeServerGeminiError(err);
      if (!res.headersSent) {
        res.status(normalized.status).json({
          error: { code: normalized.status, message: normalized.message },
        });
      } else {
        res.write(
          `data: ${JSON.stringify({ error: { code: normalized.status, message: normalized.message } })}\n\n`
        );
        res.end();
      }
    }
  });

  app.post('/api/notes/distill', async (req, res) => {
    const body = (req.body ?? {}) as {
      currentTitle?: unknown;
      currentContent?: unknown;
      userMessage?: unknown;
      assistantReply?: unknown;
      language?: unknown;
      userApiKey?: unknown;
    };

    const currentTitle =
      typeof body.currentTitle === 'string' ? body.currentTitle.trim().slice(0, 160) : '';
    const currentContent =
      typeof body.currentContent === 'string' ? body.currentContent.trim().slice(0, 4000) : '';
    const userMessage =
      typeof body.userMessage === 'string' ? body.userMessage.trim().slice(0, 2000) : '';
    const assistantReply =
      typeof body.assistantReply === 'string' ? body.assistantReply.trim().slice(0, 2000) : '';
    const language = body.language === 'si' ? 'si' : 'en';
    const userApiKey =
      typeof body.userApiKey === 'string' && body.userApiKey.trim()
        ? body.userApiKey.trim()
        : undefined;

    if (!resolveServerApiKey(userApiKey) || !currentContent || !userMessage) {
      res.json({
        shouldUpdate: false,
        updatedTitle: currentTitle,
        updatedContent: currentContent,
        addedSummary: '',
      });
      return;
    }

    try {
      const result = await distillFocusedNoteWithGeminiServer({
        currentTitle: currentTitle || currentContent.slice(0, 68),
        currentContent,
        userMessage,
        assistantReply,
        language,
        overrideApiKey: userApiKey,
      });
      res.json(result);
    } catch {
      res.json({
        shouldUpdate: false,
        updatedTitle: currentTitle,
        updatedContent: currentContent,
        addedSummary: '',
      });
    }
  });

  app.post('/api/story', async (req, res) => {
    const body = (req.body ?? {}) as {
      prompt?: unknown;
      model?: unknown;
      language?: unknown;
      forceSinhalaReply?: unknown;
      targetDurationMinutes?: unknown;
      soundEffectsEnabled?: unknown;
      userApiKey?: unknown;
    };

    const prompt = typeof body.prompt === 'string' ? body.prompt.trim().slice(0, 2500) : '';
    const requestedModel = normalizeFreeServerModel(body.model, 'gemini-3.5-flash-lite');
    const language = body.language === 'si' ? 'si' : 'en';
    const forceSinhalaReply = Boolean(body.forceSinhalaReply);
    const targetDurationMinutes =
      typeof body.targetDurationMinutes === 'number' && Number.isFinite(body.targetDurationMinutes)
        ? body.targetDurationMinutes
        : undefined;
    const soundEffectsEnabled =
      typeof body.soundEffectsEnabled === 'boolean' ? body.soundEffectsEnabled : undefined;
    const userApiKey =
      typeof body.userApiKey === 'string' && body.userApiKey.trim()
        ? body.userApiKey.trim()
        : undefined;

    if (!resolveServerApiKey(userApiKey)) {
      res.status(400).json({
        error: { code: 400, message: 'Server GEMINI_API_KEY is not configured.' },
      });
      return;
    }

    if (!prompt) {
      res.status(400).json({
        error: { code: 400, message: 'Missing story prompt.' },
      });
      return;
    }

    try {
      const story = await generateStoryWithGeminiServer({
        prompt,
        model: requestedModel,
        language,
        forceSinhalaReply,
        targetDurationMinutes,
        soundEffectsEnabled,
        overrideApiKey: userApiKey,
      });
      res.json(story);
    } catch (err) {
      const normalized = normalizeServerGeminiError(err);
      res.status(normalized.status).json({
        error: { code: normalized.status, message: normalized.message },
      });
    }
  });

  app.post('/api/story/audio', async (req, res) => {
    const body = (req.body ?? {}) as {
      characters?: unknown;
      lines?: unknown;
      language?: unknown;
      soundEffectsEnabled?: unknown;
      userApiKey?: unknown;
    };

    const characters = Array.isArray(body.characters)
      ? (body.characters as ServerStoryCharacter[])
      : [];
    const lines = Array.isArray(body.lines)
      ? (body.lines as ServerStoryDialogueLine[])
      : [];
    const language = body.language === 'si' ? 'si' : 'en';
    const soundEffectsEnabled =
      typeof body.soundEffectsEnabled === 'boolean' ? body.soundEffectsEnabled : true;
    const userApiKey =
      typeof body.userApiKey === 'string' && body.userApiKey.trim()
        ? body.userApiKey.trim()
        : undefined;

    if (!resolveServerApiKey(userApiKey)) {
      res.status(400).json({
        error: { code: 400, message: 'Server GEMINI_API_KEY is not configured.' },
      });
      return;
    }

    if (lines.length === 0) {
      res.status(400).json({
        error: { code: 400, message: 'Missing dialogue lines to synthesize.' },
      });
      return;
    }

    try {
      const audio = await synthesizeStoryAudioServer({
        characters,
        lines,
        language,
        soundEffectsEnabled,
        overrideApiKey: userApiKey,
      });
      res.json(audio);
    } catch (err) {
      const normalized = normalizeServerGeminiError(err);
      res.status(normalized.status).json({
        error: { code: normalized.status, message: normalized.message },
      });
    }
  });

  app.post('/api/video/resolve', async (req, res) => {
    const body = (req.body ?? {}) as { url?: unknown; language?: unknown };
    const url = typeof body.url === 'string' ? body.url.trim().slice(0, 1200) : '';
    const language = body.language === 'si' ? 'si' : 'en';

    if (!url) {
      res.status(400).json({ error: { code: 400, message: 'Missing video link URL.' } });
      return;
    }

    try {
      const record = await resolveSocialVideo(url, language);
      const encodedToken = encodeURIComponent(record.token);
      res.json({
        token: record.token,
        platform: record.platform,
        originalUrl: record.originalUrl,
        title: record.title,
        author: record.author,
        thumbnail: record.thumbnail,
        durationSec: record.durationSec,
        qualityLabel: record.qualityLabel,
        downloadable: record.downloadable,
        downloadUnavailableReason: record.downloadUnavailableReason,
        playUrl: record.directVideoUrl ? `/api/video/stream?token=${encodedToken}` : undefined,
        downloadUrl: record.directVideoUrl ? `/api/video/download?token=${encodedToken}` : undefined,
        embedUrl: record.embedUrl,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not resolve video link.';
      res.status(400).json({ error: { code: 400, message: msg } });
    }
  });

  app.post('/api/video/search', async (req, res) => {
    const body = (req.body ?? {}) as { query?: unknown; language?: unknown };
    const query = typeof body.query === 'string' ? body.query.trim().slice(0, 120) : '';
    const language = body.language === 'en' ? 'en' : 'si';

    if (!query || query.length < 2) {
      res.status(400).json({
        error: {
          code: 400,
          message:
            language === 'si'
              ? 'කරුණාකර වීඩියෝවේ නම ලබාදෙන්න.'
              : 'Missing video search query.',
        },
      });
      return;
    }

    try {
      const result = await searchPlayableYouTubeVideo(query, language);
      res.json({
        token: result.token,
        platform: result.platform,
        mediaKind: result.mediaKind,
        originalUrl: result.originalUrl,
        title: result.title,
        author: result.author,
        thumbnail: result.thumbnail,
        durationSec: result.durationSec,
        durationText: result.durationText,
        qualityLabel: result.qualityLabel,
        downloadable: false,
        embedUrl: result.embedUrl,
        downloadUnavailableReason: result.statusNote,
        alternatives: result.alternatives,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not find YouTube video.';
      res.status(404).json({ error: { code: 404, message: msg } });
    }
  });

  app.post('/api/film/search', async (req, res) => {
    const body = (req.body ?? {}) as { query?: unknown; language?: unknown };
    const query = typeof body.query === 'string' ? body.query.trim().slice(0, 120) : '';
    const language = body.language === 'en' ? 'en' : 'si';

    if (!query || query.length < 2) {
      res.status(400).json({
        error: {
          code: 400,
          message:
            language === 'si'
              ? 'කරුණාකර චිත්‍රපටයේ නම ලබාදෙන්න.'
              : 'Missing film name query.',
        },
      });
      return;
    }

    try {
      const result = await searchOnlineFilm(query, language);
      res.json({
        token: result.token,
        platform: result.platform,
        mediaKind: result.mediaKind,
        originalUrl: result.originalUrl,
        title: result.title,
        author: result.author,
        thumbnail: result.thumbnail,
        durationSec: result.durationSec,
        durationText: result.durationText,
        qualityLabel: result.qualityLabel,
        downloadable: false,
        embedUrl: result.embedUrl,
        downloadUnavailableReason: result.statusNote,
        alternatives: result.alternatives,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not find film online.';
      res.status(404).json({ error: { code: 404, message: msg } });
    }
  });

  app.get('/api/video/stream', async (req, res) => {
    const token = typeof req.query.token === 'string' ? req.query.token : '';
    const record = getResolvedVideo(token);
    if (!record || !record.directVideoUrl) {
      res.status(404).json({ error: { code: 404, message: 'Video stream session expired or unavailable.' } });
      return;
    }

    try {
      const rangeHeader = typeof req.headers.range === 'string' ? req.headers.range : undefined;
      const upstream = await openUpstreamVideoStream(record, rangeHeader);
      if (!upstream.body) {
        res.status(502).end();
        return;
      }

      res.status(upstream.status);
      res.setHeader('Content-Type', upstream.headers.get('content-type') || 'video/mp4');
      res.setHeader('Accept-Ranges', 'bytes');
      const len = upstream.headers.get('content-length');
      if (len) res.setHeader('Content-Length', len);
      const range = upstream.headers.get('content-range');
      if (range) res.setHeader('Content-Range', range);

      const nodeStream = Readable.fromWeb(
        upstream.body as unknown as import('node:stream/web').ReadableStream
      );
      req.on('close', () => {
        nodeStream.destroy();
      });
      nodeStream.on('error', () => {
        if (!res.headersSent) res.status(502).end();
        else res.end();
      });
      nodeStream.pipe(res);
    } catch (err) {
      if (!res.headersSent) {
        const msg = err instanceof Error ? err.message : 'Video streaming failed.';
        res.status(502).json({ error: { code: 502, message: msg } });
      }
    }
  });

  app.get('/api/video/download', async (req, res) => {
    const token = typeof req.query.token === 'string' ? req.query.token : '';
    const record = getResolvedVideo(token);
    if (!record || !record.directVideoUrl) {
      res.status(404).json({ error: { code: 404, message: 'Video download session expired or unavailable.' } });
      return;
    }

    let prepared: Awaited<ReturnType<typeof prepare320pDownloadFile>> | null = null;
    try {
      prepared = await prepare320pDownloadFile(record);
      const stat = await fs.promises.stat(prepared.filePath);

      res.setHeader('Content-Type', 'video/mp4');
      res.setHeader('Content-Length', String(stat.size));
      res.setHeader('Content-Disposition', `attachment; filename="${prepared.fileName}"`);

      const readStream = fs.createReadStream(prepared.filePath);
      const finishCleanup = () => {
        void prepared?.cleanup();
      };
      res.on('close', finishCleanup);
      res.on('finish', finishCleanup);
      readStream.on('error', () => {
        finishCleanup();
        if (!res.headersSent) res.status(500).end();
        else res.end();
      });
      readStream.pipe(res);
    } catch (err) {
      await prepared?.cleanup();
      if (!res.headersSent) {
        const msg = err instanceof Error ? err.message : 'Could not prepare 320p video download.';
        res.status(502).json({ error: { code: 502, message: msg } });
      }
    }
  });

  app.post('/api/song/resolve', async (req, res) => {
    const body = (req.body ?? {}) as { query?: unknown; language?: unknown };
    const query = typeof body.query === 'string' ? body.query.trim().slice(0, 160) : '';
    const language = body.language === 'en' ? 'en' : 'si';

    if (!query) {
      res.status(400).json({
        error: {
          code: 400,
          message: language === 'si' ? 'සිංදුවේ නම ඇතුළත් කරන්න.' : 'Missing song title.',
        },
      });
      return;
    }

    try {
      const record = await resolveSongByName(query, language);
      const encodedToken = encodeURIComponent(record.token);
      res.json({
        token: record.token,
        query: record.query,
        title: record.title,
        artist: record.artist,
        thumbnail: record.thumbnail,
        durationSec: record.durationSec,
        sourceUrl: record.sourceUrl,
        playUrl: `/api/song/stream?token=${encodedToken}`,
        downloadUrl: `/api/song/download?token=${encodedToken}`,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not resolve song MP3.';
      res.status(400).json({ error: { code: 400, message: msg } });
    }
  });

  app.get('/api/song/stream', async (req, res) => {
    const token = typeof req.query.token === 'string' ? req.query.token : '';
    const record = getResolvedSong(token);
    if (!record) {
      res.status(404).json({ error: { code: 404, message: 'Song stream session expired or unavailable.' } });
      return;
    }

    try {
      const rangeHeader = typeof req.headers.range === 'string' ? req.headers.range : undefined;
      const upstream = await openUpstreamSongStream(record, rangeHeader);
      if (!upstream.body) {
        res.status(502).end();
        return;
      }

      res.status(upstream.status);
      res.setHeader('Content-Type', upstream.headers.get('content-type') || 'audio/mp4');
      res.setHeader('Accept-Ranges', 'bytes');
      const len = upstream.headers.get('content-length');
      if (len) res.setHeader('Content-Length', len);
      const range = upstream.headers.get('content-range');
      if (range) res.setHeader('Content-Range', range);

      const nodeStream = Readable.fromWeb(
        upstream.body as unknown as import('node:stream/web').ReadableStream
      );
      req.on('close', () => {
        nodeStream.destroy();
      });
      nodeStream.on('error', () => {
        if (!res.headersSent) res.status(502).end();
        else res.end();
      });
      nodeStream.pipe(res);
    } catch (err) {
      if (!res.headersSent) {
        const msg = err instanceof Error ? err.message : 'Song streaming failed.';
        res.status(502).json({ error: { code: 502, message: msg } });
      }
    }
  });

  app.get('/api/song/download', async (req, res) => {
    const token = typeof req.query.token === 'string' ? req.query.token : '';
    const record = getResolvedSong(token);
    if (!record) {
      res.status(404).json({ error: { code: 404, message: 'Song download session expired or unavailable.' } });
      return;
    }

    let prepared: Awaited<ReturnType<typeof prepareSongMp3DownloadFile>> | null = null;
    try {
      prepared = await prepareSongMp3DownloadFile(record);
      const stat = await fs.promises.stat(prepared.filePath);

      res.setHeader('Content-Type', 'audio/mpeg');
      res.setHeader('Content-Length', String(stat.size));
      res.setHeader('Content-Disposition', `attachment; filename="${prepared.fileName}"`);

      const readStream = fs.createReadStream(prepared.filePath);
      const finishCleanup = () => {
        void prepared?.cleanup();
      };
      res.on('close', finishCleanup);
      res.on('finish', finishCleanup);
      readStream.on('error', () => {
        finishCleanup();
        if (!res.headersSent) res.status(500).end();
        else res.end();
      });
      readStream.pipe(res);
    } catch (err) {
      await prepared?.cleanup();
      if (!res.headersSent) {
        const msg = err instanceof Error ? err.message : 'Could not prepare MP3 download.';
        res.status(502).json({ error: { code: 502, message: msg } });
      }
    }
  });

  // ── Google Drive Photo Gallery Proxy & Gemini Vision Analysis ─────────────
  app.get('/api/google-drive/images', async (req, res) => {
    const token = extractBearerToken(req.headers.authorization);
    if (!token) {
      res.status(401).json({ error: { code: 401, message: 'Google Drive sign-in required.' } });
      return;
    }
    const pageToken = typeof req.query.pageToken === 'string' ? req.query.pageToken : undefined;
    const folderId = typeof req.query.folderId === 'string' ? req.query.folderId : undefined;
    const searchQuery = typeof req.query.q === 'string' ? req.query.q : undefined;
    try {
      const result = await listDriveImageFiles(token, {
        pageToken,
        folderId,
        searchQuery,
      });
      res.json(result);
    } catch (err: unknown) {
      const status =
        err && typeof err === 'object' && 'status' in err && typeof err.status === 'number'
          ? err.status
          : 502;
      const message =
        err && typeof err === 'object' && 'message' in err && typeof err.message === 'string'
          ? err.message
          : 'Could not list Google Drive photos.';
      res.status(status).json({ error: { code: status, message } });
    }
  });

  app.get('/api/google-drive/folders', async (req, res) => {
    const token = extractBearerToken(req.headers.authorization);
    if (!token) {
      res.status(401).json({ error: { code: 401, message: 'Google Drive sign-in required.' } });
      return;
    }
    try {
      const folders = await listDriveFolders(token);
      res.json({ folders });
    } catch (err: unknown) {
      const status =
        err && typeof err === 'object' && 'status' in err && typeof err.status === 'number'
          ? err.status
          : 502;
      const message =
        err && typeof err === 'object' && 'message' in err && typeof err.message === 'string'
          ? err.message
          : 'Could not list Google Drive folders.';
      res.status(status).json({ error: { code: status, message } });
    }
  });

  app.get('/api/google-drive/files/:fileId/thumbnail', async (req, res) => {
    const token = extractBearerToken(req.headers.authorization);
    if (!token) {
      res.status(401).json({ error: { code: 401, message: 'Google Drive sign-in required.' } });
      return;
    }
    const fileId = String(req.params.fileId || '');
    if (!isValidDriveFileId(fileId)) {
      res.status(400).json({ error: { code: 400, message: 'Invalid Google Drive file ID.' } });
      return;
    }
    try {
      const { buffer, mimeType } = await fetchDriveImageBytes(token, fileId, true);
      res.setHeader('Content-Type', mimeType);
      res.setHeader('Cache-Control', 'private, max-age=1800');
      res.send(buffer);
    } catch (err: unknown) {
      const status =
        err && typeof err === 'object' && 'status' in err && typeof err.status === 'number'
          ? err.status
          : 502;
      const message =
        err && typeof err === 'object' && 'message' in err && typeof err.message === 'string'
          ? err.message
          : 'Could not load Google Drive thumbnail.';
      res.status(status).json({ error: { code: status, message } });
    }
  });

  app.get('/api/google-drive/files/:fileId/media', async (req, res) => {
    const token = extractBearerToken(req.headers.authorization);
    if (!token) {
      res.status(401).json({ error: { code: 401, message: 'Google Drive sign-in required.' } });
      return;
    }
    const fileId = String(req.params.fileId || '');
    if (!isValidDriveFileId(fileId)) {
      res.status(400).json({ error: { code: 400, message: 'Invalid Google Drive file ID.' } });
      return;
    }
    try {
      const { buffer, mimeType } = await fetchDriveImageBytes(token, fileId, false);
      res.setHeader('Content-Type', mimeType);
      res.setHeader('Cache-Control', 'private, max-age=1800');
      res.send(buffer);
    } catch (err: unknown) {
      const status =
        err && typeof err === 'object' && 'status' in err && typeof err.status === 'number'
          ? err.status
          : 502;
      const message =
        err && typeof err === 'object' && 'message' in err && typeof err.message === 'string'
          ? err.message
          : 'Could not load Google Drive photo.';
      res.status(status).json({ error: { code: status, message } });
    }
  });

  app.post('/api/google-drive/describe', async (req, res) => {
    const token = extractBearerToken(req.headers.authorization);
    if (!token) {
      res.status(401).json({ error: { code: 401, message: 'Google Drive sign-in required.' } });
      return;
    }
    const body = (req.body ?? {}) as {
      driveFileId?: string;
      filename?: string;
      createTime?: string;
      metadataSummary?: string;
      language?: 'en' | 'si';
      question?: string;
      userApiKey?: string;
    };
    const fileId = typeof body.driveFileId === 'string' ? body.driveFileId.trim() : '';
    if (!isValidDriveFileId(fileId)) {
      res.status(400).json({ error: { code: 400, message: 'Invalid Google Drive file ID.' } });
      return;
    }
    try {
      // Use upscaled thumbnail first if fast & compact, falling back to original media bytes
      const { buffer, mimeType } = await fetchDriveImageBytes(token, fileId, true);
      const result = await describeGooglePhotoWithGeminiServer({
        base64: buffer.toString('base64'),
        mimeType,
        filename: typeof body.filename === 'string' ? body.filename.slice(0, 180) : undefined,
        createTime: typeof body.createTime === 'string' ? body.createTime.slice(0, 80) : undefined,
        metadataSummary:
          typeof body.metadataSummary === 'string' ? body.metadataSummary.slice(0, 400) : undefined,
        language: body.language === 'en' ? 'en' : 'si',
        userQuestion: typeof body.question === 'string' ? body.question.slice(0, 500) : undefined,
        overrideApiKey: typeof body.userApiKey === 'string' ? body.userApiKey : undefined,
      });
      res.json(result);
    } catch (err: unknown) {
      const normalized = normalizeServerGeminiError(err);
      const status =
        err && typeof err === 'object' && 'status' in err && typeof err.status === 'number'
          ? err.status
          : normalized.status;
      res.status(status).json({ error: { code: status, message: normalized.message } });
    }
  });

  // ── Google Drive Unified Storage (Any File Format, Auto Folder-by-Format) ──
  app.get('/api/google-drive/storage/files', async (req, res) => {
    const token = extractBearerToken(req.headers.authorization);
    if (!token) {
      res.status(401).json({ error: { code: 401, message: 'Google Drive sign-in required.' } });
      return;
    }
    try {
      const files = await listDriveStorageFiles(token);
      res.json({ files });
    } catch (err: unknown) {
      const status =
        err && typeof err === 'object' && 'status' in err && typeof err.status === 'number'
          ? err.status
          : 502;
      const message =
        err && typeof err === 'object' && 'message' in err && typeof err.message === 'string'
          ? err.message
          : 'Could not list Google Drive storage files.';
      res.status(status).json({ error: { code: status, message } });
    }
  });

  app.post('/api/google-drive/storage/upload', async (req, res) => {
    const token = extractBearerToken(req.headers.authorization);
    if (!token) {
      res.status(401).json({ error: { code: 401, message: 'Google Drive sign-in required.' } });
      return;
    }
    const body = (req.body ?? {}) as {
      fileName?: string;
      mimeType?: string;
      base64?: string;
      folderName?: string;
    };
    const fileName = typeof body.fileName === 'string' ? body.fileName.trim() : '';
    const mimeType =
      typeof body.mimeType === 'string' && body.mimeType.trim()
        ? body.mimeType.trim()
        : 'application/octet-stream';
    const rawBase64 = typeof body.base64 === 'string' ? body.base64.trim() : '';
    if (!fileName || !rawBase64) {
      res.status(400).json({ error: { code: 400, message: 'fileName and base64 are required.' } });
      return;
    }
    const cleanBase64 = rawBase64.includes(',') ? rawBase64.split(',')[1] || '' : rawBase64;
    try {
      const dataBuffer = Buffer.from(cleanBase64, 'base64');
      const file = await uploadFileToDriveStorage(token, {
        fileName,
        mimeType,
        dataBuffer,
        folderName: typeof body.folderName === 'string' ? body.folderName : undefined,
      });
      res.status(201).json({ file });
    } catch (err: unknown) {
      const status =
        err && typeof err === 'object' && 'status' in err && typeof err.status === 'number'
          ? err.status
          : 502;
      const message =
        err && typeof err === 'object' && 'message' in err && typeof err.message === 'string'
          ? err.message
          : 'Could not upload file to Google Drive.';
      res.status(status).json({ error: { code: status, message } });
    }
  });

  app.get('/api/google-drive/storage/files/:fileId/download', async (req, res) => {
    const token = extractBearerToken(req.headers.authorization);
    if (!token) {
      res.status(401).json({ error: { code: 401, message: 'Google Drive sign-in required.' } });
      return;
    }
    const fileId = String(req.params.fileId || '');
    if (!isValidDriveFileId(fileId)) {
      res.status(400).json({ error: { code: 400, message: 'Invalid Google Drive file ID.' } });
      return;
    }
    try {
      const { buffer, mimeType, fileName } = await downloadDriveStorageFile(token, fileId);
      const isInlinePreview = req.query.preview === '1' && mimeType.startsWith('image/');
      res.setHeader('Content-Type', mimeType);
      res.setHeader(
        'Content-Disposition',
        `${isInlinePreview ? 'inline' : 'attachment'}; filename="${fileName.replace(/["\\\r\n]/g, '_')}"`
      );
      res.setHeader('Cache-Control', 'private, max-age=1800');
      res.send(buffer);
    } catch (err: unknown) {
      const status =
        err && typeof err === 'object' && 'status' in err && typeof err.status === 'number'
          ? err.status
          : 502;
      const message =
        err && typeof err === 'object' && 'message' in err && typeof err.message === 'string'
          ? err.message
          : 'Could not download file from Google Drive.';
      res.status(status).json({ error: { code: status, message } });
    }
  });

  app.patch('/api/google-drive/storage/files/:fileId', async (req, res) => {
    const token = extractBearerToken(req.headers.authorization);
    if (!token) {
      res.status(401).json({ error: { code: 401, message: 'Google Drive sign-in required.' } });
      return;
    }
    const fileId = String(req.params.fileId || '');
    if (!isValidDriveFileId(fileId)) {
      res.status(400).json({ error: { code: 400, message: 'Invalid Google Drive file ID.' } });
      return;
    }
    const body = (req.body ?? {}) as { base64?: string; mimeType?: string };
    const rawBase64 = typeof body.base64 === 'string' ? body.base64.trim() : '';
    if (!rawBase64) {
      res.status(400).json({ error: { code: 400, message: 'base64 content is required.' } });
      return;
    }
    const cleanBase64 = rawBase64.includes(',') ? rawBase64.split(',')[1] || '' : rawBase64;
    const mimeType =
      typeof body.mimeType === 'string' && body.mimeType.trim()
        ? body.mimeType.trim()
        : 'application/octet-stream';
    try {
      const dataBuffer = Buffer.from(cleanBase64, 'base64');
      const updated = await updateDriveStorageFile(token, fileId, { dataBuffer, mimeType });
      res.json({ ok: true, file: updated });
    } catch (err: unknown) {
      const status =
        err && typeof err === 'object' && 'status' in err && typeof err.status === 'number'
          ? err.status
          : 502;
      const message =
        err && typeof err === 'object' && 'message' in err && typeof err.message === 'string'
          ? err.message
          : 'Could not update file in Google Drive.';
      res.status(status).json({ error: { code: status, message } });
    }
  });

  app.delete('/api/google-drive/storage/files/:fileId', async (req, res) => {
    const token = extractBearerToken(req.headers.authorization);
    if (!token) {
      res.status(401).json({ error: { code: 401, message: 'Google Drive sign-in required.' } });
      return;
    }
    const fileId = String(req.params.fileId || '');
    if (!isValidDriveFileId(fileId)) {
      res.status(400).json({ error: { code: 400, message: 'Invalid Google Drive file ID.' } });
      return;
    }
    try {
      await deleteDriveStorageFile(token, fileId);
      res.json({ ok: true });
    } catch (err: unknown) {
      const status =
        err && typeof err === 'object' && 'status' in err && typeof err.status === 'number'
          ? err.status
          : 502;
      const message =
        err && typeof err === 'object' && 'message' in err && typeof err.message === 'string'
          ? err.message
          : 'Could not delete file from Google Drive.';
      res.status(status).json({ error: { code: status, message } });
    }
  });

  app.post('/api/photos/describe', async (req, res) => {
    const body = (req.body ?? {}) as {
      base64?: string;
      mimeType?: string;
      filename?: string;
      createTime?: string;
      metadataSummary?: string;
      language?: 'en' | 'si';
      question?: string;
      userApiKey?: string;
    };
    const base64 = typeof body.base64 === 'string' ? body.base64.trim() : '';
    const mimeType = typeof body.mimeType === 'string' ? body.mimeType.split(';')[0].trim().toLowerCase() : 'image/jpeg';
    if (!base64 || base64.length > 14_000_000) {
      res.status(400).json({ error: { code: 400, message: 'Invalid or oversized photo data.' } });
      return;
    }
    if (!/^image\/(jpeg|jpg|png|webp|gif|heic|heif|avif|bmp)$/.test(mimeType)) {
      res.status(415).json({ error: { code: 415, message: 'Unsupported image format.' } });
      return;
    }
    try {
      const result = await describeGooglePhotoWithGeminiServer({
        base64,
        mimeType: mimeType === 'image/jpg' ? 'image/jpeg' : mimeType,
        filename: typeof body.filename === 'string' ? body.filename.slice(0, 180) : undefined,
        createTime: typeof body.createTime === 'string' ? body.createTime.slice(0, 80) : undefined,
        metadataSummary:
          typeof body.metadataSummary === 'string' ? body.metadataSummary.slice(0, 400) : undefined,
        language: body.language === 'en' ? 'en' : 'si',
        userQuestion: typeof body.question === 'string' ? body.question.slice(0, 500) : undefined,
        overrideApiKey: typeof body.userApiKey === 'string' ? body.userApiKey : undefined,
      });
      res.json(result);
    } catch (err: unknown) {
      const normalized = normalizeServerGeminiError(err);
      res.status(normalized.status).json({ error: { code: normalized.status, message: normalized.message } });
    }
  });

  // ── Live Sri Lanka News Feed & Grounded Article Detail ────────────────────
  const translatedNewsCache = new Map<
    'en' | 'si',
    { ts: number; payload: { fetchedAtIso: string; fetchedAtLabel: string; language: 'en' | 'si'; items: unknown[] } }
  >();
  app.get('/api/news/sri-lanka', async (req, res) => {
    const lang: 'si' = 'si';
    const fresh = req.query.fresh === '1' || req.query.fresh === 'true';
    const cachedRes = !fresh ? translatedNewsCache.get(lang) : undefined;
    if (cachedRes && Date.now() - cachedRes.ts < 60_000) {
      res.json(cachedRes.payload);
      return;
    }
    try {
      const feed = await fetchSriLankaNewsFeed(lang, { fresh });
      let items = feed.items;

      if (items.length > 0 && resolveServerApiKey()) {
        const translateBatch = async (batchItems: typeof items, timeoutMs: number) => {
          const chunks: typeof items[] = [];
          for (let i = 0; i < batchItems.length; i += 14) {
            chunks.push(batchItems.slice(i, i + 14));
          }
          const settled = await Promise.allSettled(
            chunks.map((chunk) =>
              Promise.race([
                translateNewsHeadlinesToSinhalaServer({
                  items: chunk.map((it) => ({
                    id: it.id,
                    title: it.title,
                    snippet: it.snippet,
                  })),
                }),
                new Promise<Array<{ id: string; title: string; snippet?: string }>>((resolve) =>
                  setTimeout(() => resolve([]), timeoutMs)
                ),
              ])
            )
          );
          const patchById = new Map<string, { id: string; title: string; snippet?: string }>();
          for (const resItem of settled) {
            if (resItem.status === 'fulfilled') {
              for (const p of resItem.value) patchById.set(p.id, p);
            }
          }
          return patchById;
        };

        try {
          const firstPass = await translateBatch(items, 15000);
          items = items.map((it) => {
            const patch = firstPass.get(it.id);
            if (!patch) return it;
            return {
              ...it,
              title: patch.title || it.title,
              snippet: patch.snippet ? patch.snippet : it.snippet,
            };
          });

          // Fast retry pass for any items still lacking Sinhala script
          const stillEnglish = items.filter((it) => !/[\u0D80-\u0DFF]/.test(it.title));
          if (stillEnglish.length > 0) {
            const retryPass = await translateBatch(stillEnglish, 12000);
            items = items.map((it) => {
              const patch = retryPass.get(it.id);
              if (!patch) return it;
              return {
                ...it,
                title: patch.title || it.title,
                snippet: patch.snippet ? patch.snippet : it.snippet,
              };
            });
          }

          // Strictly show Sinhala-only headlines once we have verified Sinhala stories
          const sinhalaOnly = items
            .filter((it) => /[\u0D80-\u0DFF]/.test(it.title))
            .map((it) => ({
              ...it,
              snippet: it.snippet && !/[\u0D80-\u0DFF]/.test(it.snippet) ? '' : it.snippet,
            }));
          if (sinhalaOnly.length >= 4) {
            items = sinhalaOnly;
          }
        } catch {
          const sinhalaOnly = items.filter((it) => /[\u0D80-\u0DFF]/.test(it.title));
          if (sinhalaOnly.length > 0) items = sinhalaOnly;
        }
      }

      const payload = {
        fetchedAtIso: feed.fetchedAtIso,
        fetchedAtLabel: feed.fetchedAtLabel,
        language: lang,
        items,
      };
      translatedNewsCache.set(lang, { ts: Date.now(), payload });
      res.json(payload);
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'මේ මොහොතේ ශ්‍රී ලංකා පුවත් ලබා ගැනීමට නොහැකි විය.';
      res.status(502).json({ error: { code: 502, message } });
    }
  });

  app.post('/api/news/sri-lanka/detail', async (req, res) => {
    const body = (req.body ?? {}) as {
      title?: string;
      originalTitle?: string;
      sourceName?: string;
      publishedTimeLabel?: string;
      snippet?: string;
      url?: string;
      language?: 'en' | 'si';
      userApiKey?: string;
    };
    const title = typeof body.title === 'string' ? body.title.trim().slice(0, 260) : '';
    const originalTitle =
      typeof body.originalTitle === 'string' ? body.originalTitle.trim().slice(0, 260) : title;
    if (!title && !originalTitle) {
      res.status(400).json({ error: { code: 400, message: 'පුවත් ශීර්ෂපාඨය හමු නොවීය.' } });
      return;
    }
    const rawUrl = typeof body.url === 'string' ? body.url.trim() : '';
    const safeUrl = rawUrl && isSafeHttpNewsUrl(rawUrl) ? rawUrl : undefined;
    const snippet = typeof body.snippet === 'string' ? body.snippet.trim().slice(0, 400) : undefined;
    const nowLabel = formatSriLankaTimeLabelSinhala(Date.now());

    try {
      const relatedCoverage = await fetchRelatedNewsCoverage(originalTitle || title, safeUrl);
      const detail = await fetchDetailedNewsReportWithGeminiServer({
        title: title || originalTitle,
        originalTitle,
        sourceName: typeof body.sourceName === 'string' ? body.sourceName.slice(0, 100) : undefined,
        publishedTimeLabel:
          typeof body.publishedTimeLabel === 'string'
            ? body.publishedTimeLabel.slice(0, 100)
            : undefined,
        snippet,
        url: safeUrl,
        relatedCoverage,
        language: 'si',
        currentSriLankaDateTime: nowLabel,
        overrideApiKey: typeof body.userApiKey === 'string' ? body.userApiKey : undefined,
      });
      res.json({
        ...detail,
        fetchedAtMs: Date.now(),
      });
    } catch (err: unknown) {
      const normalized = normalizeServerGeminiError(err);
      res.status(normalized.status).json({ error: { code: normalized.status, message: normalized.message } });
    }
  });

  // ── Live Sri Lanka Lottery Results (NLB & DLB) ────────────────────────────
  app.get('/api/lottery/sri-lanka', async (req, res) => {
    const fresh = req.query.fresh === '1' || req.query.fresh === 'true';
    try {
      const data = await fetchSriLankaLotteryResults({ fresh });
      res.json(data);
    } catch (err: unknown) {
      const message =
        err instanceof Error
          ? err.message
          : 'මේ මොහොතේ ලොතරැයි දිනුම් විස්තර ලබා ගැනීමට නොහැකි විය.';
      res.status(502).json({ error: { code: 502, message } });
    }
  });

  app.get('/api/lottery/sri-lanka/detail', async (req, res) => {
    const url = typeof req.query.url === 'string' ? req.query.url.trim() : '';
    if (!url || !isAllowedLotteryDetailUrl(url)) {
      res.status(400).json({ error: { code: 400, message: 'වලංගු නොවන ලොතරැයි සබැඳියකි.' } });
      return;
    }
    try {
      const detail = await fetchSriLankaLotteryDetail(url);
      res.json(detail);
    } catch (err: unknown) {
      const message =
        err instanceof Error
          ? err.message
          : 'ත්‍යාග වගුව ලබා ගැනීමට නොහැකි විය.';
      res.status(502).json({ error: { code: 502, message } });
    }
  });

  app.post('/api/lottery/scan-ticket', async (req, res) => {
    const body = (req.body ?? {}) as {
      imageBase64?: unknown;
      mimeType?: unknown;
      userApiKey?: unknown;
    };
    const rawBase64 = typeof body.imageBase64 === 'string' ? body.imageBase64.trim() : '';
    const imageBase64 = rawBase64.replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, '');
    const rawMime = typeof body.mimeType === 'string' ? body.mimeType.trim().toLowerCase() : 'image/jpeg';
    const ALLOWED_IMAGE_MIMES = new Set([
      'image/jpeg',
      'image/jpg',
      'image/png',
      'image/webp',
      'image/gif',
      'image/heic',
      'image/heif',
    ]);
    const mimeType = ALLOWED_IMAGE_MIMES.has(rawMime)
      ? rawMime === 'image/jpg'
        ? 'image/jpeg'
        : rawMime
      : 'image/jpeg';
    const userApiKey =
      typeof body.userApiKey === 'string' && body.userApiKey.trim()
        ? body.userApiKey.trim()
        : undefined;

    if (!resolveServerApiKey(userApiKey)) {
      res.status(400).json({
        error: { code: 400, message: 'Server GEMINI_API_KEY is not configured.' },
      });
      return;
    }

    // Limit base64 payload to ~8 MB decoded (~11M base64 chars)
    if (!imageBase64 || imageBase64.length > 11_000_000) {
      res.status(400).json({
        error: { code: 400, message: 'වලංගු ඡායාරූපයක් ලබා දෙන්න (උපරිම 8 MB).' },
      });
      return;
    }

    try {
      const [ticket, liveFeed] = await Promise.all([
        scanLotteryTicketWithGeminiServer({
          imageBase64,
          mimeType,
          overrideApiKey: userApiKey,
        }),
        fetchSriLankaLotteryResults({ fresh: false }).catch(() => null),
      ]);

      const comparison = compareScannedTicketWithDraws(ticket, liveFeed?.draws ?? []);
      res.json({
        ticket,
        comparison,
        latestDrawDateSi: liveFeed?.latestDrawDateSi ?? '',
        fetchedAtLabelSi: liveFeed?.fetchedAtLabelSi ?? '',
      });
    } catch (err: unknown) {
      const normalized = normalizeServerGeminiError(err);
      res.status(normalized.status).json({
        error: { code: normalized.status, message: normalized.message },
      });
    }
  });

  app.post('/api/news/summary-speech', async (req, res) => {
    const body = (req.body ?? {}) as {
      items?: unknown;
      userApiKey?: unknown;
    };
    const rawItems = Array.isArray(body.items) ? body.items : [];
    const items = rawItems
      .filter((it): it is Record<string, unknown> => Boolean(it && typeof it === 'object'))
      .slice(0, 6)
      .map((it) => ({
        title: typeof it.title === 'string' ? it.title.trim().slice(0, 220) : '',
        snippet: typeof it.snippet === 'string' ? it.snippet.trim().slice(0, 240) : '',
        sourceName: typeof it.sourceName === 'string' ? it.sourceName.trim().slice(0, 80) : '',
      }))
      .filter((it) => it.title.length > 0);

    const userApiKey =
      typeof body.userApiKey === 'string' && body.userApiKey.trim()
        ? body.userApiKey.trim()
        : undefined;

    if (!resolveServerApiKey(userApiKey)) {
      res.status(400).json({
        error: { code: 400, message: 'Server GEMINI_API_KEY is not configured.' },
      });
      return;
    }

    if (items.length === 0) {
      res.status(400).json({
        error: { code: 400, message: 'No news headlines provided.' },
      });
      return;
    }

    try {
      const summary = await summarizeSriLankaNewsForSpeechServer({
        items,
        overrideApiKey: userApiKey,
      });
      res.json({ summary });
    } catch (err: unknown) {
      const normalized = normalizeServerGeminiError(err);
      res.status(normalized.status).json({
        error: { code: normalized.status, message: normalized.message },
      });
    }
  });

  // ── Sri Lanka Product Photo Price & Store Finder ──────────────────────────
  app.post('/api/product/price-check', async (req, res) => {
    const body = (req.body ?? {}) as {
      imageBase64?: unknown;
      mimeType?: unknown;
      extraNote?: unknown;
      userApiKey?: unknown;
    };
    const rawBase64 = typeof body.imageBase64 === 'string' ? body.imageBase64.trim() : '';
    const imageBase64 = rawBase64.replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, '');
    const rawMime = typeof body.mimeType === 'string' ? body.mimeType.trim().toLowerCase() : 'image/jpeg';
    const ALLOWED_IMAGE_MIMES = new Set([
      'image/jpeg',
      'image/jpg',
      'image/png',
      'image/webp',
      'image/gif',
      'image/heic',
      'image/heif',
    ]);
    const mimeType = ALLOWED_IMAGE_MIMES.has(rawMime)
      ? rawMime === 'image/jpg'
        ? 'image/jpeg'
        : rawMime
      : 'image/jpeg';
    const extraNote = typeof body.extraNote === 'string' ? body.extraNote.trim().slice(0, 300) : '';
    const userApiKey =
      typeof body.userApiKey === 'string' && body.userApiKey.trim()
        ? body.userApiKey.trim()
        : undefined;

    if (!resolveServerApiKey(userApiKey)) {
      res.status(400).json({ error: { code: 400, message: 'Server GEMINI_API_KEY is not configured.' } });
      return;
    }

    if (!imageBase64 || imageBase64.length > 11_000_000) {
      res.status(400).json({
        error: { code: 400, message: 'වලංගු ඡායාරූපයක් ලබා දෙන්න (උපරිම 8 MB).' },
      });
      return;
    }

    try {
      const result = await analyzeProductPriceSriLankaServer({
        imageBase64,
        mimeType,
        extraNote,
        overrideApiKey: userApiKey,
      });
      res.json(result);
    } catch (err: unknown) {
      const normalized = normalizeServerGeminiError(err);
      res.status(normalized.status).json({
        error: { code: normalized.status, message: normalized.message },
      });
    }
  });

  // ── Voice Daily Tasks & Timed Reminders Parser ────────────────────────────
  app.post('/api/reminders/parse-voice', async (req, res) => {
    const body = (req.body ?? {}) as {
      text?: unknown;
      nowIso?: unknown;
      timeZone?: unknown;
      userApiKey?: unknown;
    };
    const text = typeof body.text === 'string' ? body.text.trim().slice(0, 1200) : '';
    const nowIso =
      typeof body.nowIso === 'string' && !Number.isNaN(Date.parse(body.nowIso))
        ? body.nowIso
        : new Date().toISOString();
    const timeZone =
      typeof body.timeZone === 'string' && body.timeZone.trim()
        ? body.timeZone.trim().slice(0, 80)
        : 'Asia/Colombo';
    const userApiKey =
      typeof body.userApiKey === 'string' && body.userApiKey.trim()
        ? body.userApiKey.trim()
        : undefined;

    if (!resolveServerApiKey(userApiKey)) {
      res.status(400).json({ error: { code: 400, message: 'Server GEMINI_API_KEY is not configured.' } });
      return;
    }
    if (!text) {
      res.status(400).json({ error: { code: 400, message: 'Missing voice task text.' } });
      return;
    }

    try {
      const result = await parseVoiceRemindersServer({
        text,
        nowIso,
        timeZone,
        overrideApiKey: userApiKey,
      });
      res.json(result);
    } catch (err: unknown) {
      const normalized = normalizeServerGeminiError(err);
      res.status(normalized.status).json({
        error: { code: normalized.status, message: normalized.message },
      });
    }
  });

  // ── Private Voice Notes Command Interpreter ───────────────────────────────
  app.post('/api/voice-notes/command', async (req, res) => {
    const body = (req.body ?? {}) as {
      transcript?: unknown;
      notes?: unknown;
      activeNoteId?: unknown;
      userApiKey?: unknown;
    };
    const transcript =
      typeof body.transcript === 'string' ? body.transcript.trim().slice(0, 2000) : '';
    const activeNoteId =
      typeof body.activeNoteId === 'string' ? body.activeNoteId.trim().slice(0, 128) : '';
    const userApiKey =
      typeof body.userApiKey === 'string' && body.userApiKey.trim()
        ? body.userApiKey.trim()
        : undefined;

    if (!resolveServerApiKey(userApiKey)) {
      res.status(400).json({ error: { code: 400, message: 'Server GEMINI_API_KEY is not configured.' } });
      return;
    }
    if (!transcript) {
      res.status(400).json({ error: { code: 400, message: 'Missing voice note transcript.' } });
      return;
    }

    const notes = Array.isArray(body.notes)
      ? body.notes
          .slice(0, 30)
          .map((item) => {
            if (!item || typeof item !== 'object') return null;
            const rec = item as { id?: unknown; title?: unknown; content?: unknown };
            const id = typeof rec.id === 'string' ? rec.id.trim().slice(0, 128) : '';
            if (!id) return null;
            return {
              id,
              title: typeof rec.title === 'string' ? rec.title.slice(0, 160) : '',
              content: typeof rec.content === 'string' ? rec.content.slice(0, 600) : '',
            };
          })
          .filter((n): n is { id: string; title: string; content: string } => n !== null)
      : [];

    try {
      const result = await interpretVoiceNoteCommandServer({
        transcript,
        notes,
        activeNoteId,
        overrideApiKey: userApiKey,
      });
      res.json(result);
    } catch (err: unknown) {
      const normalized = normalizeServerGeminiError(err);
      res.status(normalized.status).json({
        error: { code: normalized.status, message: normalized.message },
      });
    }
  });

  // ── Safe Public Website Video Explorer ────────────────────────────────────
  app.post('/api/site-videos/explore', async (req, res) => {
    const body = (req.body ?? {}) as { url?: string; query?: string };
    const rawUrl = typeof body.url === 'string' ? body.url.trim() : '';
    if (!rawUrl) {
      res.status(400).json({ error: { code: 400, message: 'Missing website URL.' } });
      return;
    }

    const normalized = /^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`;
    if (isBlockedAdultDomain(normalized)) {
      let host = rawUrl;
      try {
        host = new URL(normalized).hostname;
      } catch {
        // ignore
      }
      res.status(403).json({
        siteUrl: normalized,
        siteHost: host,
        siteTitle: host,
        videos: [],
        totalFound: 0,
        blockedReason: 'ADULT_SITE_BLOCKED',
        error: {
          code: 403,
          message: 'Scanning or playing videos from explicit adult websites is not supported.',
        },
      });
      return;
    }

    const query = typeof body.query === 'string' ? body.query.trim().slice(0, 100) : undefined;
    try {
      const result = await exploreWebsiteVideos(normalized, query);
      if (result.blockedReason === 'ADULT_SITE_BLOCKED') {
        res.status(403).json({
          ...result,
          error: {
            code: 403,
            message: 'Scanning or playing videos from explicit adult websites is not supported.',
          },
        });
        return;
      }
      res.json(result);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Could not inspect website videos.';
      const status = /private|localhost|internal|invalid|scheme|unsupported/i.test(msg) ? 400 : 502;
      res.status(status).json({ error: { code: status, message: msg } });
    }
  });

  // ── Live IPTV Catalog & SSRF-Safe HLS Stream Relay ────────────────────────
  app.get('/api/iptv/channels', async (req, res) => {
    try {
      const q = typeof req.query.q === 'string' ? req.query.q.slice(0, 80) : '';
      const country =
        typeof req.query.country === 'string' ? req.query.country.slice(0, 10) : '';
      const category =
        typeof req.query.category === 'string' ? req.query.category.slice(0, 32) : '';
      const limitRaw = typeof req.query.limit === 'string' ? Number(req.query.limit) : 60;
      const limit = Number.isFinite(limitRaw) ? limitRaw : 60;
      const workingOnly =
        req.query.workingOnly === '0' || req.query.workingOnly === 'false' ? false : true;
      const version =
        typeof req.query.version === 'string' ? req.query.version.trim().slice(0, 64) : '';
      const force = req.query.force === '1' || req.query.force === 'true';

      const result = await queryIptvChannels({
        q,
        country,
        category,
        limit,
        workingOnly,
        version: version || undefined,
        force,
      });
      res.setHeader('Cache-Control', force ? 'no-store' : 'public, max-age=60');
      res.json(result);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unable to fetch IPTV channels.';
      res.status(502).json({ error: { code: 502, message: msg } });
    }
  });

  app.get('/api/iptv/stream', (req, res) => {
    void handleIptvStreamProxy(req, res);
  });

  // ── Live Cricket Scores + Matched IPTV Sports Channels ──────────────────────
  app.get('/api/matches/live', async (req, res) => {
    try {
      const q = typeof req.query.q === 'string' ? req.query.q.slice(0, 120) : '';
      const force = req.query.force === '1' || req.query.force === 'true';
      const result = await getLiveCricketMatchFeed({ query: q, force });
      res.setHeader('Cache-Control', force ? 'no-store' : 'public, max-age=30');
      res.json(result);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unable to fetch live cricket matches.';
      res.status(502).json({ error: { code: 502, message: msg } });
    }
  });

  // ── Fullscreen In-App Google-Style Web Browser Search, Visual Proxy & Reader ─
  app.get('/api/browser/search', (req, res) => {
    void handleBrowserSearch(req, res);
  });

  app.get('/api/browser/reader', (req, res) => {
    void handleBrowserReader(req, res);
  });

  app.get('/api/browser/view', (req, res) => {
    void handleBrowserView(req, res);
  });

  app.get('/api/browser/asset', (req, res) => {
    void handleBrowserAsset(req, res);
  });

  app.get('/api/browser/probe', (req, res) => {
    void handleBrowserProbe(req, res);
  });

  app.use(
    '/api',
    (
      err: unknown,
      _req: express.Request,
      res: express.Response,
      _next: express.NextFunction
    ) => {
      const normalized = normalizeServerGeminiError(err);
      if (!res.headersSent) {
        res.status(normalized.status).json({
          error: { code: normalized.status, message: normalized.message },
        });
      }
    }
  );

  const httpServer = http.createServer(app);
  attachCallSignalingServer(httpServer);

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Gemini WebForge AI server listening on http://localhost:${PORT}`);
  });
}

startServer();
