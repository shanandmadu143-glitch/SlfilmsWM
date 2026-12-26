import type { GeminiModelOption } from '../types/builder';

export type ModelTaskType =
  | 'web_build'
  | 'files_edit'
  | 'photo_edit'
  | 'photo_create'
  | 'video_extract'
  | 'chat_search'
  | 'voice_transcribe';

export const FREE_MODEL_CATALOG: GeminiModelOption[] = [
  {
    id: 'auto',
    label: 'Auto · Smart Free Router',
    descriptionEn:
      'Automatically switches between free specialized Gemini & media models for web apps, photos, video, and live search.',
    descriptionSi:
      'වෙබ් අඩවි, ඡායාරූප, වීඩියෝ, ගොනු සංස්කරණ සහ සෙවුම් සඳහා ගැලපෙන Free Model එක ස්වයංක්‍රීයව තෝරයි.',
  },
  {
    id: 'gemini-3.5-flash-lite',
    label: 'Gemini 3.5 Flash Lite (Free)',
    descriptionEn: 'Ultra-fast free model for chat, live search/prices, and rapid web prototypes',
    descriptionSi: 'වේගවත් සංවාද, සජීවී මිල ගණන්/තොරතුරු සහ ඉක්මන් වෙබ් අඩවි සඳහා',
  },
  {
    id: 'gemini-4-hydrogen',
    label: 'Gemini 4 Hydrogen (Free Studio)',
    descriptionEn: 'Deep reasoning free model for complex web apps, multi-file edits & photo compositing',
    descriptionSi: 'උසස් වෙබ් යෙදුම්, ගොනු කිහිපයක වෙනස්කම් සහ ඡායාරූප සංස්කරණ සඳහා',
  },
  {
    id: 'gemini-3.5-transcribe',
    label: 'Gemini 3.5 Transcribe (Free Audio)',
    descriptionEn: 'Specialized free voice & audio transcription paired with Flash Lite for replies',
    descriptionSi: 'සිංහල සහ ඉංග්‍රීසි කටහඬ හඳුනාගැනීමේ Free මාදිලිය',
  },
  {
    id: 'gemini-3.8-flash-lite-tts',
    label: 'Gemini 3.8 Flash Lite TTS (Free Voice)',
    descriptionEn: 'Lightweight free speech-ready assistant paired with Flash Lite text reasoning',
    descriptionSi: 'හඬ සහ වේගවත් පිළිතුරු සඳහා වූ Free මාදිලිය',
  },
];

export function resolveFreeModelForTask(
  selectedModel: string,
  task: ModelTaskType
): string {
  const chosen = (selectedModel || 'auto').trim();

  // Always select task-optimal free engine when user picks Auto OR a specialized audio-only model for text/code/vision
  const isAudioOnlySelection =
    chosen === 'gemini-3.5-transcribe' || chosen === 'gemini-3.8-flash-lite-tts';

  if (chosen === 'auto' || isAudioOnlySelection) {
    switch (task) {
      case 'web_build':
      case 'files_edit':
      case 'photo_edit':
      case 'photo_create':
        return 'gemini-4-hydrogen';
      case 'voice_transcribe':
        return 'gemini-3.5-transcribe';
      case 'video_extract':
      case 'chat_search':
      default:
        return 'gemini-3.5-flash-lite';
    }
  }

  if (chosen === 'gemini-3.5-flash-lite' || chosen === 'gemini-4-hydrogen') {
    return chosen;
  }

  return 'gemini-3.5-flash-lite';
}

export function getFreeModelBadgeLabel(modelId: string, lang: 'en' | 'si'): string {
  switch (modelId) {
    case 'gemini-4-hydrogen':
      return lang === 'si' ? 'Gemini 4 Hydrogen (නොමිලේ)' : 'Gemini 4 Hydrogen · Free';
    case 'gemini-3.5-transcribe':
      return lang === 'si' ? 'Gemini 3.5 Transcribe (නොමිලේ)' : 'Gemini 3.5 Transcribe · Free';
    case 'gemini-3.8-flash-lite-tts':
      return lang === 'si' ? 'Gemini 3.8 Flash Lite (නොමිලේ)' : 'Gemini 3.8 Flash Lite · Free';
    case 'gemini-3.5-flash-lite':
    default:
      return lang === 'si' ? 'Gemini 3.5 Flash Lite (නොමිලේ)' : 'Gemini 3.5 Flash Lite · Free';
  }
}
