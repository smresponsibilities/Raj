/**
 * Pure MediaRecorder MIME rules for 1-tap 9:16 Shorts clips. iOS Safari records
 * MP4 (H.264 + AAC), Chromium/Firefox fall back to WebM — probe Safari's format
 * first and always trust the recorder's actual mimeType after construction.
 */

export const RECORDING_MIME_CANDIDATES: readonly string[] = [
  'video/mp4;codecs=avc1,mp4a.40.2',
  'video/mp4',
  'video/webm;codecs=vp9,opus',
  'video/webm',
];

function browserSupportProbe(mime: string): boolean {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') return false;
  try {
    return MediaRecorder.isTypeSupported(mime);
  } catch (err) {
    console.warn('[recording] MediaRecorder.isTypeSupported failed', err);
    return false;
  }
}

/** Probes the ordered MIME candidates with an injectable support predicate. */
export function pickMimeType(
  isSupported: (mime: string) => boolean = browserSupportProbe,
  candidates: readonly string[] = RECORDING_MIME_CANDIDATES,
): string {
  for (const mime of candidates) {
    let supported = false;
    try {
      supported = Boolean(isSupported(mime));
    } catch (err) {
      console.warn('[recording] MIME probe threw for', mime, err);
      supported = false;
    }
    if (supported) return mime;
  }
  return '';
}

/** The final blob type always follows `recorder.mimeType`, falling back to the requested type. */
export function resolveRecordingMime(recorderMime: string | null | undefined, requested: string): string {
  const actual = typeof recorderMime === 'string' ? recorderMime.trim() : '';
  if (actual.length > 0) return actual;
  const fallback = typeof requested === 'string' ? requested.trim() : '';
  return fallback.length > 0 ? fallback : 'video/webm';
}

/** Maps the effective MIME type to a download/share file extension. */
export function extensionForMime(mime: string): 'mp4' | 'webm' {
  return (mime || '').toLowerCase().includes('mp4') ? 'mp4' : 'webm';
}
