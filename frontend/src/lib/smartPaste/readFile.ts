import { isKnownHeading } from './patterns';

/**
 * Import-from-device: turn an uploaded file into the plain text that
 * `parseDraft` already understands. Supports .docx, .txt and .md.
 *
 * Nothing here classifies or rewrites content. A .docx is only flattened into
 * text: Word heading styles become Markdown `#` marks, list paragraphs become
 * list lines, tables become tab-separated rows and superscript digits become
 * ¹²³ (the author-marker form `parseAuthors` reads). The rule-based parser then
 * runs on that text exactly as it does for a paste. No dependencies: a .docx is
 * a zip, read with the browser's built-in DecompressionStream.
 */

export const MAX_FILE_BYTES = 10 * 1024 * 1024;
/** Cap on the inflated document.xml — guards against zip bombs. */
const MAX_XML_BYTES = 40 * 1024 * 1024;

export const ACCEPTED_FILES = '.docx,.txt,.md,.markdown,text/plain,text/markdown';

export interface ReadResult {
  text: string;
  /** Things in the file that could not be carried over (shown to the user). */
  notes: string[];
}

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

// ---------------------------------------------------------------- docx xml

const SUPERSCRIPT: Record<string, string> = {
  '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹',
};

function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (m, e: string) => {
    const k = e.toLowerCase();
    if (k === 'amp') return '&';
    if (k === 'lt') return '<';
    if (k === 'gt') return '>';
    if (k === 'quot') return '"';
    if (k === 'apos') return "'";
    const code = k.charAt(1) === 'x' ? parseInt(k.slice(2), 16) : parseInt(k.slice(1), 10);
    return code > 0 && code < 0x110000 ? String.fromCodePoint(code) : m;
  });
}

interface NumberingInfo {
  /** numId → abstractNumId */
  nums: Record<string, string>;
  /** abstractNumId → numFmt of level 0 */
  fmts: Record<string, string>;
}

function parseNumbering(xml: string | null): NumberingInfo {
  const info: NumberingInfo = { nums: {}, fmts: {} };
  if (!xml) return info;
  const abs = /<w:abstractNum\b[^>]*w:abstractNumId="(\d+)"[^>]*>([\s\S]*?)<\/w:abstractNum>/g;
  let m: RegExpExecArray | null;
  while ((m = abs.exec(xml))) {
    const lvl = /<w:lvl\b[^>]*w:ilvl="0"[^>]*>([\s\S]*?)<\/w:lvl>/.exec(m[2]);
    const fmt = lvl ? /<w:numFmt\b[^>]*w:val="([^"]*)"/.exec(lvl[1]) : null;
    info.fmts[m[1]] = fmt ? fmt[1] : 'decimal';
  }
  const num = /<w:num\b[^>]*w:numId="(\d+)"[^>]*>([\s\S]*?)<\/w:num>/g;
  while ((m = num.exec(xml))) {
    const a = /<w:abstractNumId\b[^>]*w:val="(\d+)"/.exec(m[2]);
    if (a) info.nums[m[1]] = a[1];
  }
  return info;
}

function runsText(para: string): string {
  const runs = /<w:r(?:\s[^>]*)?>[\s\S]*?<\/w:r>/g;
  let out = '';
  let m: RegExpExecArray | null;
  while ((m = runs.exec(para))) {
    const run = m[0];
    const sup = /<w:vertAlign\b[^>]*w:val="superscript"/.test(run);
    let text = '';
    const tok = /<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>|<w:tab\s*\/>|<w:br\b[^>]*\/>|<w:cr\s*\/>|<w:noBreakHyphen\s*\/>/g;
    let t: RegExpExecArray | null;
    while ((t = tok.exec(run))) {
      if (t[1] !== undefined) text += decodeEntities(t[1]);
      else if (t[0].indexOf('<w:tab') === 0) text += '\t';
      else if (t[0].indexOf('<w:noBreakHyphen') === 0) text += '-';
      else text += '\n';
    }
    if (sup && /^[0-9,*†‡ ]+$/.test(text)) {
      text = text.replace(/[0-9]/g, d => SUPERSCRIPT[d]);
    }
    out += text;
  }
  return out;
}

interface Para { text: string; style: string; numId: string | null }

function readParagraph(xml: string): Para {
  const style = /<w:pStyle\b[^>]*w:val="([^"]*)"/.exec(xml);
  const num = /<w:numPr>[\s\S]*?<w:numId\b[^>]*w:val="(\d+)"/.exec(xml);
  return {
    text: runsText(xml).replace(/[ \t]+$/gm, '').replace(/^\n+|\n+$/g, ''),
    style: style ? style[1] : '',
    numId: num && num[1] !== '0' ? num[1] : null,
  };
}

/**
 * word/document.xml (+ optional numbering.xml) → plain text for `parseDraft`.
 * Exported for tests.
 */
export function docxXmlToText(documentXml: string, numberingXml: string | null = null): ReadResult {
  const xml = documentXml.replace(/<mc:Fallback>[\s\S]*?<\/mc:Fallback>/g, '');
  const numbering = parseNumbering(numberingXml);
  const notes: string[] = [];

  const equations = (xml.match(/<m:oMath(?:Para)?[\s>]/g) || []).length;
  const mathParas = (xml.match(/<m:oMathPara[\s>]/g) || []).length;
  const eqCount = mathParas || equations;
  const images = (xml.match(/<w:drawing[\s>]|<w:pict[\s>]/g) || []).length;

  const hasTitleStyle = /<w:pStyle\b[^>]*w:val="Title"/i.test(xml);

  type Piece = { kind: 'p' | 'list' | 'table'; text: string };
  const pieces: Piece[] = [];
  const counters: Record<string, number> = {};
  let titleDone = false;

  const re = /<w:tbl(?:\s[^>]*)?>[\s\S]*?<\/w:tbl>|<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml))) {
    const chunk = m[0];
    if (chunk.indexOf('<w:tbl') === 0) {
      const rows: string[] = [];
      const rowRe = /<w:tr(?:\s[^>]*)?>[\s\S]*?<\/w:tr>/g;
      let r: RegExpExecArray | null;
      while ((r = rowRe.exec(chunk))) {
        const cells: string[] = [];
        const cellRe = /<w:tc(?:\s[^>]*)?>[\s\S]*?<\/w:tc>/g;
        let c: RegExpExecArray | null;
        while ((c = cellRe.exec(r[0]))) {
          const paras: string[] = [];
          const pRe = /<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g;
          let p: RegExpExecArray | null;
          while ((p = pRe.exec(c[0]))) {
            const t = readParagraph(p[0]).text.replace(/\s+/g, ' ').trim();
            if (t) paras.push(t);
          }
          cells.push(paras.join(' '));
        }
        if (cells.some(x => x)) rows.push(cells.join('\t'));
      }
      if (rows.length) pieces.push({ kind: 'table', text: rows.join('\n') });
      for (const k of Object.keys(counters)) delete counters[k];
      continue;
    }

    const para = readParagraph(chunk);
    if (!para.text.trim()) continue;

    let line = para.text;
    const style = para.style;
    const heading = /^heading\s*([1-6])$/i.exec(style);
    const isTitleStyle = /^title$/i.test(style);

    if (para.numId && !heading && !isTitleStyle) {
      const abs = numbering.nums[para.numId];
      const fmt = abs !== undefined ? numbering.fmts[abs] : 'bullet';
      let marker = '- ';
      if (fmt !== 'bullet' && fmt !== 'none') {
        counters[para.numId] = (counters[para.numId] || 0) + 1;
        marker = counters[para.numId] + '. ';
      }
      pieces.push({ kind: 'list', text: marker + line.replace(/\n/g, ' ') });
      continue;
    }
    // Any non-list paragraph ends a numbered run.
    for (const k of Object.keys(counters)) delete counters[k];

    if (isTitleStyle && !titleDone) {
      line = '# ' + line.replace(/\n/g, ' ');
      titleDone = true;
    } else if (heading) {
      const lvl = Number(heading[1]);
      const flat = line.replace(/\n/g, ' ');
      if (lvl === 1 && !titleDone && !hasTitleStyle && pieces.length === 0 && !isKnownHeading(flat) && flat.length <= 250) {
        line = '# ' + flat;
        titleDone = true;
      } else {
        line = (lvl === 1 ? '## ' : lvl === 2 ? '### ' : '#### ') + flat;
      }
    }
    pieces.push({ kind: 'p', text: line });
  }

  let text = '';
  let prev: Piece | null = null;
  for (const piece of pieces) {
    if (prev) {
      const tight =
        (prev.kind === 'list' && piece.kind === 'list') ||
        (piece.kind === 'table' && prev.kind === 'p' && /^\s*table\s+([IVXLC]+|\d+)\b/i.test(prev.text));
      text += tight ? '\n' : '\n\n';
    }
    text += piece.text;
    prev = piece;
  }

  if (eqCount > 0) {
    notes.push(`${eqCount} Word equation${eqCount === 1 ? '' : 's'} can't be read from a file — add ${eqCount === 1 ? 'it' : 'them'} as equation blocks after importing.`);
  }
  if (images > 0) {
    notes.push(`${images} image${images === 1 ? '' : 's'} skipped — upload ${images === 1 ? 'it' : 'them'} on the figure blocks after importing.`);
  }
  return { text, notes };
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
    const numbering = await unzipEntry(buf, 'word/numbering.xml');
    const dec = new TextDecoder('utf-8');
    const result = docxXmlToText(dec.decode(doc), numbering ? dec.decode(numbering) : null);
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
