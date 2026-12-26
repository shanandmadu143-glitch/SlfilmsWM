import type { StreamingBuildState } from '../types/builder';

/**
 * Advances `currentDisplayed` toward `targetText` smoothly along word boundaries,
 * adapting step size so live words visibly type out while keeping pace with fast streams.
 */
export function advanceTypedText(currentDisplayed: string, targetText: string): string {
  const target = targetText ?? '';
  if (!target) return '';

  const current = currentDisplayed ?? '';
  if (!target.startsWith(current)) {
    return target;
  }
  if (current.length >= target.length) {
    return target;
  }

  const remaining = target.slice(current.length);
  const wordsTarget =
    remaining.length <= 14
      ? 2
      : remaining.length <= 55
        ? 4
        : remaining.length <= 150
          ? 7
          : 12;

  let offset = 0;
  let wordsAdvanced = 0;
  const wordRegex = /\s*\S+\s*/g;

  while (wordsAdvanced < wordsTarget) {
    const match = wordRegex.exec(remaining);
    if (!match) break;
    offset = match.index + match[0].length;
    wordsAdvanced += 1;
  }

  if (offset === 0) {
    offset = Math.min(remaining.length, wordsTarget * 6);
  }

  // Ensure large bursts (> 200 chars ahead) catch up rapidly without lagging behind the stream
  if (remaining.length > 200 && offset < Math.floor(remaining.length * 0.36)) {
    const approx = Math.floor(remaining.length * 0.36);
    const nextBoundary = remaining.indexOf(' ', approx);
    offset = nextBoundary > approx ? nextBoundary + 1 : approx;
  }

  return target.slice(0, current.length + offset);
}

/**
 * Counts visible words in a streamed or typed text snippet.
 */
export function countDisplayedWords(text: string): number {
  const trimmed = (text ?? '').trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

/**
 * Computes deterministic 12..98 progress percentage for active web app streaming builds.
 */
export function computeBuildProgressPercent(streamingState: StreamingBuildState | null): number {
  if (!streamingState) return 14;
  const stages = streamingState.stages;
  const byId = new Map(stages.map((s) => [s.id, s.state]));

  if (byId.get('finalize') === 'done') return 97;
  if (byId.get('logic') === 'active' || byId.get('logic') === 'done') {
    const bonus = Math.min(10, Math.floor((streamingState.linesCount || 0) / 18));
    return Math.min(94, 82 + bonus);
  }
  if (byId.get('structure') === 'active' || byId.get('structure') === 'done') {
    const bonus = Math.min(18, Math.floor((streamingState.linesCount || 0) / 8));
    return Math.min(80, 58 + bonus);
  }
  if (byId.get('plan') === 'active' || byId.get('plan') === 'done') {
    const planBonus = Math.min(18, Math.floor((streamingState.explanationText?.length || 0) / 18));
    return Math.min(54, 34 + planBonus);
  }
  return 18;
}
