import type { AudioEngine } from '../audio/AudioEngine';
import { extensionForMime, pickMimeType, resolveRecordingMime } from './recordingRules';

export interface RecorderState {
  recording: boolean;
  paused: boolean;
  elapsedMs: number;
  mime: string;
  extension: string;
  clips: number;
  lastBytes: number;
  lastFilename: string;
  lastDurationMs: number;
  audioTrack: boolean;
}

export interface RecordedClip {
  blob: Blob;
  bytes: number;
  mime: string;
  extension: 'mp4' | 'webm';
  filename: string;
  durationMs: number;
  url: string;
}

export interface ClipRecorderOptions {
  canvas: HTMLCanvasElement;
  audio: AudioEngine;
  fps?: number;
  onState?: (state: RecorderState) => void;
  onWarning?: (message: string) => void;
  onComplete?: (clip: RecordedClip) => void;
}

interface AudioTap {
  stream: MediaStream;
  disconnect(): void;
}

const SHORTS_WIDTH = 540;
const SHORTS_HEIGHT = 960;

/**
 * 1-tap 9:16 YT Shorts recorder: merges canvas.captureStream video with a
 * MediaStreamAudioDestinationNode tap from the AudioEngine master gain, probes
 * Safari MP4 first, reads recorder.mimeType for the final Blob type, and stops
 * every track only inside recorder.onstop after the final chunks flush.
 */
export class ClipRecorder {
  private readonly canvas: HTMLCanvasElement;
  private readonly audio: AudioEngine;
  private readonly fps: number;
  private readonly options: ClipRecorderOptions;
  private recorder: MediaRecorder | null = null;
  private combinedStream: MediaStream | null = null;
  private audioTap: AudioTap | null = null;
  private cropCleanup: (() => void) | null = null;
  private visibilityHandler: (() => void) | null = null;
  private elapsedTimer: number | null = null;
  private chunks: Blob[] = [];
  private startTime = 0;
  private pausedAt = 0;
  private paused = false;
  private elapsedMs = 0;
  private actualMime = 'video/webm';
  private clipCount = 0;
  private lastClip: RecordedClip | null = null;
  private audioTrackConnected = false;

  constructor(options: ClipRecorderOptions) {
    this.canvas = options.canvas;
    this.audio = options.audio;
    this.fps = options.fps ?? 60;
    this.options = options;
  }

  get isRecording(): boolean {
    return this.recorder !== null;
  }

  getState(): RecorderState {
    const mime = this.lastClip?.mime ?? this.actualMime;
    return {
      recording: this.recorder !== null,
      paused: this.paused,
      elapsedMs: Math.round(this.recorder ? this.elapsedMs : (this.lastClip?.durationMs ?? this.elapsedMs)),
      mime,
      extension: extensionForMime(mime),
      clips: this.clipCount,
      lastBytes: this.lastClip?.bytes ?? 0,
      lastFilename: this.lastClip?.filename ?? '',
      lastDurationMs: Math.round(this.lastClip?.durationMs ?? 0),
      audioTrack: this.audioTrackConnected,
    };
  }

  /** Starts a clip. Returns false with a warning when hidden or unsupported. */
  start(options: { aspect916?: boolean } = {}): boolean {
    if (this.recorder) return false;
    if (typeof document !== 'undefined' && document.visibilityState !== 'visible') {
      this.options.onWarning?.('Keep the app on screen to record a clip');
      return false;
    }
    if (typeof MediaRecorder === 'undefined' || typeof this.canvas.captureStream !== 'function') {
      this.options.onWarning?.('Video clip recording is not supported on this browser');
      return false;
    }
    this.audio.unlock();
    const requestedMime = pickMimeType();
    let videoSource: HTMLCanvasElement = this.canvas;
    if (options.aspect916) {
      const crop = this.create916CropSource();
      if (crop) {
        videoSource = crop.canvas;
        this.cropCleanup = crop.stop;
      }
    }
    let sourceStream: MediaStream | null = null;
    try {
      sourceStream = videoSource.captureStream(this.fps);
    } catch (err) {
      console.warn('[ClipRecorder] captureStream failed', err);
      sourceStream = null;
    }
    if (!sourceStream) {
      this.releaseBeforeStart();
      this.options.onWarning?.('Video capture is not available on this browser');
      return false;
    }
    const combined = new MediaStream();
    for (const track of sourceStream.getVideoTracks()) combined.addTrack(track);
    const tap = this.audio.createRecordingTap();
    this.audioTap = tap;
    this.audioTrackConnected = false;
    if (tap) {
      for (const track of tap.stream.getAudioTracks()) {
        combined.addTrack(track);
        this.audioTrackConnected = true;
      }
    }
    let recorder: MediaRecorder | null = null;
    try {
      recorder = requestedMime
        ? new MediaRecorder(combined, { mimeType: requestedMime, videoBitsPerSecond: 8_000_000 })
        : new MediaRecorder(combined);
    } catch (err) {
      console.warn('[ClipRecorder] MediaRecorder rejected MIME, retrying default', requestedMime, err);
      try {
        recorder = new MediaRecorder(combined);
      } catch (err2) {
        console.warn('[ClipRecorder] MediaRecorder unavailable', err2);
        recorder = null;
      }
    }
    if (!recorder) {
      this.combinedStream = combined;
      this.releaseBeforeStart(true);
      this.options.onWarning?.('Clip recorder could not start');
      return false;
    }
    // Always trust the constructed recorder's actual MIME type for the final Blob.
    this.actualMime = resolveRecordingMime(recorder.mimeType, requestedMime);
    this.combinedStream = combined;
    this.recorder = recorder;
    this.chunks = [];
    recorder.ondataavailable = (ev: BlobEvent) => {
      if (ev.data && ev.data.size > 0) this.chunks.push(ev.data);
    };
    recorder.onerror = (ev: Event) => {
      console.warn('[ClipRecorder] recorder error', ev);
    };
    recorder.onstop = () => this.finishRecording();
    this.visibilityHandler = () => {
      const rec = this.recorder;
      if (!rec) return;
      if (document.visibilityState === 'hidden') {
        if (rec.state === 'recording') {
          try {
            rec.pause();
            this.paused = true;
            this.pausedAt = performance.now();
            this.options.onWarning?.('Recording paused — bring the app back on screen to resume');
          } catch (err) {
            console.warn('[ClipRecorder] pause failed', err);
          }
        }
      } else if (this.paused && rec.state === 'paused') {
        try {
          rec.resume();
          if (this.pausedAt > 0) this.startTime += performance.now() - this.pausedAt;
          this.pausedAt = 0;
          this.paused = false;
        } catch (err) {
          console.warn('[ClipRecorder] resume failed', err);
        }
      }
      this.emitState();
    };
    document.addEventListener('visibilitychange', this.visibilityHandler);
    try {
      recorder.start(250);
    } catch (err) {
      console.warn('[ClipRecorder] recorder.start failed', err);
      this.recorder = null;
      this.releaseBeforeStart(true);
      this.options.onWarning?.('Clip recording failed to start');
      return false;
    }
    this.startTime = performance.now();
    this.pausedAt = 0;
    this.paused = false;
    this.elapsedMs = 0;
    this.elapsedTimer = window.setInterval(() => {
      if (!this.recorder || this.paused) return;
      this.elapsedMs = Math.max(0, performance.now() - this.startTime);
      this.emitState();
    }, 100);
    this.emitState();
    return true;
  }

  /** Requests the recorder to stop; tracks are released inside recorder.onstop. */
  stop(): boolean {
    const rec = this.recorder;
    if (!rec) return false;
    if (rec.state !== 'inactive') {
      try {
        rec.stop();
      } catch (err) {
        console.warn('[ClipRecorder] stop failed', err);
        this.finishRecording();
      }
      return true;
    }
    this.finishRecording();
    return true;
  }

  downloadLast(): boolean {
    const clip = this.lastClip;
    if (!clip) return false;
    try {
      const link = document.createElement('a');
      link.download = clip.filename;
      link.href = clip.url;
      link.click();
      this.options.onWarning?.('');
      return true;
    } catch (err) {
      console.warn('[ClipRecorder] download failed', err);
      return false;
    }
  }

  async shareLast(): Promise<boolean> {
    const clip = this.lastClip;
    if (!clip) return false;
    try {
      const nav = navigator as Navigator & {
        canShare?: (data: { files?: File[] }) => boolean;
        share?: (data: { files?: File[]; title?: string; text?: string }) => Promise<void>;
      };
      if (typeof nav.share === 'function') {
        const file = new File([clip.blob], clip.filename, { type: clip.mime });
        const payload = { files: [file], title: 'MY NAME IS RAJ — 9:16 Shorts clip', text: 'Mystic City action clip' };
        if (typeof nav.canShare === 'function' ? nav.canShare({ files: [file] }) : true) {
          await nav.share(payload);
          return true;
        }
      }
    } catch (err) {
      console.warn('[ClipRecorder] share failed, saving instead', err);
    }
    return this.downloadLast();
  }

  dispose(): void {
    if (this.recorder) this.stop();
    this.releaseBeforeStart(true);
    if (this.lastClip) URL.revokeObjectURL(this.lastClip.url);
    this.lastClip = null;
  }

  private finishRecording(): void {
    const durationMs = Math.max(0, this.elapsedMs);
    const chunks = this.chunks;
    this.chunks = [];
    const mime = this.actualMime;
    const blob = new Blob(chunks, { type: mime });
    const bytes = blob.size;
    const extension = extensionForMime(mime);
    this.clipCount += 1;
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const filename = `raj-shorts-${stamp}.${extension}`;
    if (this.lastClip) URL.revokeObjectURL(this.lastClip.url);
    const url = URL.createObjectURL(blob);
    this.lastClip = { blob, bytes, mime, extension, filename, durationMs, url };
    this.recorder = null;
    // Tracks are stopped only now, after the final chunks have flushed.
    if (this.visibilityHandler) {
      document.removeEventListener('visibilitychange', this.visibilityHandler);
      this.visibilityHandler = null;
    }
    if (this.elapsedTimer !== null) {
      window.clearInterval(this.elapsedTimer);
      this.elapsedTimer = null;
    }
    if (this.combinedStream) {
      for (const track of this.combinedStream.getTracks()) {
        try {
          track.stop();
        } catch (err) {
          console.warn('[ClipRecorder] track stop failed', err);
        }
      }
      this.combinedStream = null;
    }
    if (this.cropCleanup) {
      this.cropCleanup();
      this.cropCleanup = null;
    }
    if (this.audioTap) {
      this.audioTap.disconnect();
      this.audioTap = null;
    }
    this.paused = false;
    this.pausedAt = 0;
    this.elapsedMs = durationMs;
    this.emitState();
    if (bytes > 0) {
      this.downloadLast();
      this.options.onComplete?.(this.lastClip);
    } else {
      this.options.onWarning?.('Recording produced an empty clip');
    }
  }

  private releaseBeforeStart(stopTracks = false): void {
    if (stopTracks && this.combinedStream) {
      for (const track of this.combinedStream.getTracks()) {
        try {
          track.stop();
        } catch (err) {
          console.warn('[ClipRecorder] track stop failed', err);
        }
      }
    }
    this.combinedStream = null;
    if (this.cropCleanup) {
      this.cropCleanup();
      this.cropCleanup = null;
    }
    if (this.audioTap) {
      this.audioTap.disconnect();
      this.audioTap = null;
    }
    if (this.visibilityHandler) {
      document.removeEventListener('visibilitychange', this.visibilityHandler);
      this.visibilityHandler = null;
    }
    if (this.elapsedTimer !== null) {
      window.clearInterval(this.elapsedTimer);
      this.elapsedTimer = null;
    }
  }

  /** Centre-crops live frames into a 9:16 canvas for real vertical Shorts output. */
  private create916CropSource(): { canvas: HTMLCanvasElement; stop: () => void } | null {
    try {
      const cropCanvas = document.createElement('canvas');
      cropCanvas.width = SHORTS_WIDTH;
      cropCanvas.height = SHORTS_HEIGHT;
      const ctx = cropCanvas.getContext('2d');
      if (!ctx) return null;
      let active = true;
      let raf = 0;
      const draw = (): void => {
        if (!active) return;
        try {
          const sw = this.canvas.width;
          const sh = this.canvas.height;
          if (sw > 0 && sh > 0) {
            const targetAspect = 9 / 16;
            let cw = sw;
            let ch = sh;
            if (sw / sh > targetAspect) {
              cw = Math.max(1, Math.round(sh * targetAspect));
              ch = sh;
            } else {
              cw = sw;
              ch = Math.max(1, Math.round(sw / targetAspect));
            }
            const sx = Math.max(0, Math.floor((sw - cw) / 2));
            const sy = Math.max(0, Math.floor((sh - ch) / 2));
            ctx.drawImage(this.canvas, sx, sy, cw, ch, 0, 0, SHORTS_WIDTH, SHORTS_HEIGHT);
          }
        } catch (err) {
          console.warn('[ClipRecorder] 9:16 crop draw failed', err);
        }
        raf = requestAnimationFrame(draw);
      };
      raf = requestAnimationFrame(draw);
      return {
        canvas: cropCanvas,
        stop: () => {
          active = false;
          cancelAnimationFrame(raf);
        },
      };
    } catch (err) {
      console.warn('[ClipRecorder] 9:16 crop unavailable', err);
      return null;
    }
  }

  private emitState(): void {
    this.options.onState?.(this.getState());
  }
}
