/**
 * File name for a downloaded paper: "<paper title>.docx". Characters that are
 * not allowed in file names on Windows/macOS/Linux are dropped, spaces are
 * tidied and the length is capped. An empty title falls back to "IEEE paper".
 */
const RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)$/i;

export function downloadFileName(title: string, ext: string): string {
  let base = title
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/[\\/:*?"<>|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 100)
    .replace(/^\.+/, '')
    .replace(/[.\s]+$/, '')
    .trim();
  if (!base) base = 'IEEE paper';
  if (RESERVED.test(base)) base += '_';
  return `${base}.${ext.replace(/^\./, '')}`;
}
