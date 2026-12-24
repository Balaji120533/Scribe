import { docxXmlToText, type ReadResult } from './docxText';

export { docxXmlToText, type ReadResult };

/**
 * Import-from-device: turn an uploaded file into the plain text that
 * `parseDraft` already understands. Supports .docx, .txt and .md.
 *
 * Nothing here classifies or rewrites content. A .docx is a zip, read with the
 * browser's built-in DecompressionStream (no dependencies); docxText.ts turns
 * its XML into text, and the rule-based parser then runs on that text exactly
 * as it does for a paste.
 */

export const MAX_FILE_BYTES = 10 * 1024 * 1024;
/** Cap on the inflated document.xml — guards against zip bombs. */
const MAX_XML_BYTES = 40 * 1024 * 1024;

export const ACCEPTED_FILES = '.docx,.txt,.md,.markdown,text/plain,text/markdown';

export class FileReadError extends Error {}

// ---------------------------------------------------------------- zip

async function inflateRaw(data: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([new Uint8Array(data)]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > MAX_XML_BYTES) {
      await reader.cancel();
      throw new FileReadError('This document is too large to read.');
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let at = 0;
  for (const c of chunks) { out.set(c, at); at += c.length; }
  return out;
}

/** Read one entry out of a zip (no ZIP64, no encryption — fine for .docx). */
export async function unzipEntry(buf: ArrayBuffer, name: string): Promise<Uint8Array | null> {
  const view = new DataView(buf);
  const bytes = new Uint8Array(buf);
  let eocd = -1;
  for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 22 - 65535); i--) {
    if (view.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new FileReadError('This is not a valid .docx file.');

  const count = view.getUint16(eocd + 10, true);
  let p = view.getUint32(eocd + 16, true);
  const decoder = new TextDecoder('utf-8');
  for (let i = 0; i < count; i++) {
    if (p + 46 > buf.byteLength || view.getUint32(p, true) !== 0x02014b50) break;
    const method = view.getUint16(p + 10, true);
    const csize = view.getUint32(p + 20, true);
    const nlen = view.getUint16(p + 28, true);
    const elen = view.getUint16(p + 30, true);
    const clen = view.getUint16(p + 32, true);
    const local = view.getUint32(p + 42, true);
    const fname = decoder.decode(bytes.subarray(p + 46, p + 46 + nlen));
    if (fname === name) {
      const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
      const data = bytes.subarray(start, start + csize);
      if (method === 0) return data;
      if (method === 8) return inflateRaw(data);
      throw new FileReadError('This .docx uses a compression format that is not supported.');
    }
    p += 46 + nlen + elen + clen;
  }
  return null;
}

// ---------------------------------------------------------------- entry point

const TEXT_EXT = /\.(txt|md|markdown|text)$/i;

export async function readDraftFile(file: File): Promise<ReadResult> {
  if (file.size > MAX_FILE_BYTES) {
    throw new FileReadError('That file is larger than 10 MB.');
  }
  const name = file.name.toLowerCase();

  if (name.endsWith('.docx')) {
    const buf = await file.arrayBuffer();
    const doc = await unzipEntry(buf, 'word/document.xml');
    if (!doc) throw new FileReadError('This does not look like a Word (.docx) document.');
    const dec = new TextDecoder('utf-8');
    const part = async (name: string) => {
      const data = await unzipEntry(buf, name);
      return data ? dec.decode(data) : null;
    };
    const result = docxXmlToText(dec.decode(doc), await part('word/numbering.xml'), await part('word/styles.xml'));
    if (!result.text.trim()) throw new FileReadError('No text was found in this document.');
    return result;
  }

  if (name.endsWith('.doc')) {
    throw new FileReadError('Old .doc files are not supported — open it in Word and save as .docx.');
  }
  if (name.endsWith('.pdf')) {
    throw new FileReadError('PDF text cannot be read reliably — copy the text and use “Paste text”, or save the document as .docx.');
  }

  if (TEXT_EXT.test(name) || file.type.indexOf('text/') === 0) {
    const raw = await file.text();
    const text = raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw;
    if (text.indexOf('\u0000') >= 0) throw new FileReadError('This looks like a binary file, not text.');
    if (!text.trim()) throw new FileReadError('The file is empty.');
    return { text, notes: [] };
  }

  throw new FileReadError('Unsupported file type. Use a .docx, .txt or .md file.');
}
