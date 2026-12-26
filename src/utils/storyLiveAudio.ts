import { generateSceneSfxPcm16 } from './audioMp3';
import type { StorySfxCue } from './storyScript';

/**
 * Lightweight procedural Web Audio ambience bed for live browser Story playback
 * so even without pre-rendered MP3 audio, closing your eyes plays gentle scene SFX.
 */
export class StoryAmbiencePlayer {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private currentSource: AudioBufferSourceNode | null = null;
  private activeCue: StorySfxCue = 'none';

  public setCue(cue: StorySfxCue): void {
    if (typeof window === 'undefined') return;
    if (cue === this.activeCue) return;
    this.activeCue = cue;

    this.stopCurrentSource();
    if (!cue || cue === 'none') return;

    try {
      if (!this.ctx) {
        const Ctx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!Ctx) return;
        this.ctx = new Ctx();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = 0.28;
        this.masterGain.connect(this.ctx.destination);
      }

      if (this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {});
      }

      const sampleRate = 24000;
      const durationSamples = sampleRate * 4;
      const pcm = generateSceneSfxPcm16(cue, durationSamples, sampleRate, 77);
      const audioBuf = this.ctx.createBuffer(1, pcm.length, sampleRate);
      const channel = audioBuf.getChannelData(0);
      for (let i = 0; i < pcm.length; i += 1) {
        channel[i] = pcm[i] / 32768;
      }

      const source = this.ctx.createBufferSource();
      source.buffer = audioBuf;
      source.loop = true;
      source.connect(this.masterGain!);
      source.start(0);
      this.currentSource = source;
    } catch {
      // Non-fatal if AudioContext is restricted
    }
  }

  private stopCurrentSource(): void {
    if (this.currentSource) {
      try {
        this.currentSource.stop();
        this.currentSource.disconnect();
      } catch {
        // ignore
      }
      this.currentSource = null;
    }
  }

  public stop(): void {
    this.activeCue = 'none';
    this.stopCurrentSource();
  }

  public dispose(): void {
    this.stop();
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
      this.masterGain = null;
    }
  }
}
