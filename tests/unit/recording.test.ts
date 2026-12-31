import { describe, expect, it } from 'vitest';
import {
  RECORDING_MIME_CANDIDATES,
  extensionForMime,
  pickMimeType,
  resolveRecordingMime,
} from '../../src/camera/recordingRules';

describe('9:16 Shorts recorder MIME rules', () => {
  it('probes Safari MP4 first, then MP4, then WebM VP9/Opus, then WebM', () => {
    expect(RECORDING_MIME_CANDIDATES).toEqual([
      'video/mp4;codecs=avc1,mp4a.40.2',
      'video/mp4',
      'video/webm;codecs=vp9,opus',
      'video/webm',
    ]);
  });

  it('picks the first supported Safari/iOS MP4 candidate', () => {
    const safari = pickMimeType((mime) => mime.startsWith('video/mp4') || mime === 'video/webm');
    expect(safari).toBe('video/mp4;codecs=avc1,mp4a.40.2');
    const genericMp4 = pickMimeType((mime) => mime === 'video/mp4' || mime === 'video/webm');
    expect(genericMp4).toBe('video/mp4');
  });

  it('falls back to WebM VP9/Opus or plain WebM when MP4 is unsupported', () => {
    expect(pickMimeType((mime) => mime === 'video/webm;codecs=vp9,opus' || mime === 'video/webm')).toBe(
      'video/webm;codecs=vp9,opus',
    );
    expect(pickMimeType((mime) => mime === 'video/webm')).toBe('video/webm');
  });

  it('returns empty when nothing is supported and survives throwing probes', () => {
    expect(pickMimeType(() => false)).toBe('');
    const pick = pickMimeType((mime) => {
      if (mime === RECORDING_MIME_CANDIDATES[0]) throw new Error('probe failed');
      return mime === 'video/mp4';
    });
    expect(pick).toBe('video/mp4');
  });

  it('uses recorder.mimeType after construction for the final Blob type and extension', () => {
    const requested = 'video/mp4;codecs=avc1,mp4a.40.2';
    const actualMp4 = resolveRecordingMime('video/mp4', requested);
    expect(actualMp4).toBe('video/mp4');
    expect(extensionForMime(actualMp4)).toBe('mp4');

    const actualWebm = resolveRecordingMime('video/webm;codecs=vp9,opus', requested);
    expect(actualWebm).toBe('video/webm;codecs=vp9,opus');
    expect(extensionForMime(actualWebm)).toBe('webm');

    expect(extensionForMime('video/mp4;codecs=avc1')).toBe('mp4');
    expect(extensionForMime('')).toBe('webm');
    expect(resolveRecordingMime('', '')).toBe('video/webm');
    expect(resolveRecordingMime(undefined, 'video/mp4')).toBe('video/mp4');
    expect(resolveRecordingMime('  ', requested)).toBe(requested);
  });

  it('trusts a recorder-reported MIME that differs from the requested one', () => {
    const actual = resolveRecordingMime('video/mp4;codecs=avc1', 'video/webm;codecs=vp9,opus');
    expect(actual).toBe('video/mp4;codecs=avc1');
    expect(extensionForMime(actual)).toBe('mp4');
  });
});
