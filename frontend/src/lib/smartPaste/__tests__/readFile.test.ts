import { describe, expect, it } from 'vitest';
import { deflateRawSync } from 'node:zlib';
import { FileReadError, docxXmlToText, readDraftFile, unzipEntry } from '../readFile';
import { parseDraft } from '../index';

const para = (text: string, style = '', extra = '') =>
  `<w:p>${style || extra ? `<w:pPr>${style ? `<w:pStyle w:val="${style}"/>` : ''}${extra}</w:pPr>` : ''}<w:r><w:t xml:space="preserve">${text}</w:t></w:r></w:p>`;

const doc = (body: string) =>
  `<?xml version="1.0"?><w:document xmlns:w="w" xmlns:m="m"><w:body>${body}</w:body></w:document>`;

/** Minimal zip writer: one entry, stored (0) or deflated (8). */
function zip(entries: Record<string, string>, method: 0 | 8): ArrayBuffer {
  const enc = new TextEncoder();
  const parts: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  for (const [name, content] of Object.entries(entries)) {
    const nameB = enc.encode(name);
    const raw = enc.encode(content);
    const data = method === 8 ? new Uint8Array(deflateRawSync(raw)) : raw;
    const local = new Uint8Array(30 + nameB.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(8, method, true);
    lv.setUint32(18, data.length, true);
    lv.setUint32(22, raw.length, true);
    lv.setUint16(26, nameB.length, true);
    local.set(nameB, 30);
    const cen = new Uint8Array(46 + nameB.length);
    const cv = new DataView(cen.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(10, method, true);
    cv.setUint32(20, data.length, true);
    cv.setUint32(24, raw.length, true);
    cv.setUint16(28, nameB.length, true);
    cv.setUint32(42, offset, true);
    cen.set(nameB, 46);
    parts.push(local, data);
    central.push(cen);
    offset += local.length + data.length;
  }
  const cenSize = central.reduce((n, c) => n + c.length, 0);
  const end = new Uint8Array(22);
  const ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, central.length, true);
  ev.setUint16(10, central.length, true);
  ev.setUint32(12, cenSize, true);
  ev.setUint32(16, offset, true);
  const all = [...parts, ...central, end];
  const out = new Uint8Array(all.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of all) { out.set(p, at); at += p.length; }
  return out.buffer;
}

describe('docxXmlToText', () => {
  it('maps Word styles to Markdown marks and parses with parseDraft', () => {
    const xml = doc(
      para('Smart Campus Energy', 'Title') +
      para('Abstract— We study campus energy.') +
      para('Introduction', 'Heading1') +
      para('Body text here.') +
      para('Design', 'Heading2'),
    );
    const { text } = docxXmlToText(xml);
    expect(text).toBe(
      '# Smart Campus Energy\n\nAbstract— We study campus energy.\n\n## Introduction\n\nBody text here.\n\n### Design',
    );
    const types = parseDraft(text).map(b => b.type);
    expect(types).toEqual(['title', 'abstract', 'heading', 'paragraph', 'subheading']);
  });

  it('treats a leading Heading 1 as the title only when it is not a known section name', () => {
    const a = docxXmlToText(doc(para('My Paper Title', 'Heading1') + para('Introduction', 'Heading1'))).text;
    expect(a.startsWith('# My Paper Title')).toBe(true);
    expect(a).toContain('## Introduction');
    const b = docxXmlToText(doc(para('Introduction', 'Heading1') + para('Text.'))).text;
    expect(b.startsWith('## Introduction')).toBe(true);
  });

  it('turns superscript author markers into ¹²³ and keeps other superscripts alone', () => {
    const xml = doc(
      `<w:p><w:r><w:t>Arun Kumar</w:t></w:r><w:r><w:rPr><w:vertAlign w:val="superscript"/></w:rPr><w:t>1,2</w:t></w:r>` +
      `<w:r><w:t>, 4</w:t></w:r><w:r><w:rPr><w:vertAlign w:val="superscript"/></w:rPr><w:t>th</w:t></w:r></w:p>`,
    );
    expect(docxXmlToText(xml).text).toBe('Arun Kumar¹,², 4th');
  });

  it('reads bullet and numbered lists using numbering.xml, as tight line groups', () => {
    const numbering =
      '<w:numbering>' +
      '<w:abstractNum w:abstractNumId="0"><w:lvl w:ilvl="0"><w:numFmt w:val="bullet"/></w:lvl></w:abstractNum>' +
      '<w:abstractNum w:abstractNumId="1"><w:lvl w:ilvl="0"><w:numFmt w:val="decimal"/></w:lvl></w:abstractNum>' +
      '<w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>' +
      '<w:num w:numId="2"><w:abstractNumId w:val="1"/></w:num>' +
      '</w:numbering>';
    const li = (t: string, id: number) => para(t, '', `<w:numPr><w:ilvl w:val="0"/><w:numId w:val="${id}"/></w:numPr>`);
    const { text } = docxXmlToText(doc(para('Lead-in text here.') + li('first', 1) + li('second', 1) + para('Between.') + li('one', 2) + li('two', 2)), numbering);
    expect(text).toBe('Lead-in text here.\n\n- first\n- second\n\nBetween.\n\n1. one\n2. two');
    expect(parseDraft(text).filter(b => b.type === 'list').map(b => b.listStyle)).toEqual(['bullet', 'numbered']);
  });

  it('joins a Table caption with its rows and writes cells tab-separated', () => {
    const cell = (t: string) => `<w:tc>${para(t)}</w:tc>`;
    const row = (...c: string[]) => `<w:tr>${c.map(cell).join('')}</w:tr>`;
    const xml = doc(
      para('Table I. Results') +
      `<w:tbl>${row('Method', 'Accuracy')}${row('A', '91.2')}</w:tbl>` +
      para('After.'),
    );
    const { text } = docxXmlToText(xml);
    expect(text).toBe('Table I. Results\nMethod\tAccuracy\nA\t91.2\n\nAfter.');
    const table = parseDraft(text).find(b => b.type === 'table');
    expect(table?.rows).toEqual([['Method', 'Accuracy'], ['A', '91.2']]);
  });

  it('decodes XML entities and ignores deleted text', () => {
    const xml = doc(
      `<w:p><w:r><w:t>R&amp;D &lt;5&gt; &#8212; &quot;ok&quot;</w:t></w:r><w:del><w:r><w:delText>gone</w:delText></w:r></w:del></w:p>`,
    );
    expect(docxXmlToText(xml).text).toBe('R&D <5> — "ok"');
  });

  const omath = '<m:oMath><m:sSub><m:e><m:r><m:t>x</m:t></m:r></m:e><m:sub><m:r><m:t>2</m:t></m:r></m:sub></m:sSub></m:oMath>';
  const cell = (inner: string, pr = '') => `<w:tc>${pr ? `<w:tcPr>${pr}</w:tcPr>` : ''}${inner}</w:tc>`;
  const tr = (...cells: string[]) => `<w:tr>${cells.join('')}</w:tr>`;
  const run = (t: string) => `<w:r><w:t xml:space="preserve">${t}</w:t></w:r>`;

  it('keeps an equation inside a sentence, as plain text', () => {
    const { text, notes } = docxXmlToText(doc(`<w:p>${run('The value ')}${omath}${run(' is small.')}</w:p>`));
    expect(text).toBe('The value x₂ is small.');
    expect(notes[0]).toMatch(/1 equation inside sentences.*x₂/);
  });

  it('turns an equation on its own line into an equation block, with or without a layout table', () => {
    const { text } = docxXmlToText(doc(
      para('Before.')
      + `<w:tbl>${tr(cell(`<w:p>${omath}</w:p>`), cell(para('(1)')))}</w:tbl>`
      + `<w:p><w:r><w:tab/></w:r>${omath}<w:r><w:tab/><w:t>(A.2)</w:t></w:r></w:p>`
      + `<w:p>${run('so that')}<m:oMathPara>${omath}</m:oMathPara>${run('holds.')}</w:p>`,
    ));
    expect(text).toBe('Before.\n\n$$ x_{2} $$ (1)\n\n$$ x_{2} $$ (A.2)\n\nso that\n\n$$ x_{2} $$\n\nholds.');
    const eqs = parseDraft(text).filter(b => b.type === 'equation');
    expect(eqs.map(b => b.latex)).toEqual(['x_{2}', 'x_{2}', 'x_{2}']);
  });

  it('keeps the columns of merged cells and moves a full-width note below the table', () => {
    const { text } = docxXmlToText(doc(
      para('Table I. Results')
      + `<w:tbl>${tr(cell(para('Method'), '<w:vMerge w:val="restart"/>'), cell(para('Latency'), '<w:gridSpan w:val="2"/>'))}`
      + tr(cell('<w:p/>', '<w:vMerge/>'), cell(para('p50')), cell(para('|p99|')))
      + tr(cell(para('Ours')), cell(para('1')), cell(para('2')))
      + `${tr(cell(para('Note: lower is better.'), '<w:gridSpan w:val="3"/>'))}</w:tbl>`,
    ));
    const blocks = parseDraft(text);
    expect(blocks.find(b => b.type === 'table')).toMatchObject({
      confidence: 'high', rows: [['Method', 'Latency', ''], ['', 'p50', '|p99|'], ['Ours', '1', '2']],
    });
    expect(blocks[blocks.length - 1]).toMatchObject({ type: 'paragraph', text: 'Note: lower is better.' });
  });

  it('unwraps one-column boxes and picture columns, counting each image once', () => {
    const picture = '<w:p><w:r><w:drawing></w:drawing></w:r></w:p>';
    const { text, notes } = docxXmlToText(doc(
      `<w:tbl>${tr(cell(picture), cell(para('First bio.')))}${tr(cell(picture), cell(para('Second bio.')))}</w:tbl>`,
    ));
    expect(text).toBe('First bio.\n\nSecond bio.');
    expect(notes).toEqual([expect.stringContaining('2 images skipped')]);
  });

  it('reads lists whose numbering comes from the paragraph style', () => {
    const styles = '<w:styles><w:style w:type="paragraph" w:styleId="ListNumber"><w:pPr><w:numPr><w:numId w:val="5"/></w:numPr></w:pPr></w:style>'
      + '<w:style w:type="paragraph" w:styleId="MyList"><w:basedOn w:val="ListNumber"/></w:style></w:styles>';
    const numbering = '<w:numbering><w:abstractNum w:abstractNumId="7"><w:lvl w:ilvl="0"><w:numFmt w:val="decimal"/></w:lvl></w:abstractNum>'
      + '<w:num w:numId="5"><w:abstractNumId w:val="7"/></w:num></w:numbering>';
    const xml = doc(para('one', 'ListNumber') + para('two', 'MyList') + para('• typed') + para('• by hand') + para('¹ Dept. of X', 'ListBullet'));
    expect(docxXmlToText(xml, numbering, styles).text).toBe('1. one\n2. two\n\n• typed\n• by hand\n\n¹ Dept. of X');
  });

  it('mentions footnotes', () => {
    const { notes } = docxXmlToText(doc(`<w:p>${run('Text')}<w:r><w:footnoteReference w:id="1"/></w:r></w:p>`));
    expect(notes).toEqual([expect.stringContaining('1 footnote left out')]);
  });

  it('reports equations and images it cannot carry over', () => {
    const xml = doc(
      para('Text') +
      '<w:p><m:oMathPara><m:oMath><m:r><m:t>x</m:t></m:r></m:oMath></m:oMathPara></w:p>' +
      '<w:p><w:r><w:drawing></w:drawing></w:r></w:p>',
    );
    const { notes } = docxXmlToText(xml);
    expect(notes).toHaveLength(2);
    expect(notes[0]).toContain('1 Word equation');
    expect(notes[1]).toContain('1 image skipped');
  });
});

describe('unzipEntry', () => {
  const xml = doc(para('Hello'));
  it.each([0, 8] as const)('reads a method-%i entry', async method => {
    const buf = zip({ 'word/document.xml': xml, 'other.txt': 'x' }, method);
    const out = await unzipEntry(buf, 'word/document.xml');
    expect(new TextDecoder().decode(out!)).toBe(xml);
    expect(await unzipEntry(buf, 'missing.xml')).toBeNull();
  });
  it('rejects data that is not a zip', async () => {
    await expect(unzipEntry(new TextEncoder().encode('plain text').buffer as ArrayBuffer, 'a')).rejects.toBeInstanceOf(FileReadError);
  });
});

describe('readDraftFile', () => {
  it('reads a .docx end to end', async () => {
    const buf = zip({ 'word/document.xml': doc(para('Title Here', 'Title') + para('Abstract— Short.')) }, 8);
    const file = new File([buf], 'draft.docx');
    const { text } = await readDraftFile(file);
    expect(text).toBe('# Title Here\n\nAbstract— Short.');
  });
  it('reads .txt and .md as-is and strips a BOM', async () => {
    expect((await readDraftFile(new File(['﻿# Hi\n\nText'], 'a.md'))).text).toBe('# Hi\n\nText');
    expect((await readDraftFile(new File(['Plain'], 'a.txt'))).text).toBe('Plain');
  });
  it('explains unsupported or empty files', async () => {
    await expect(readDraftFile(new File(['x'], 'a.pdf'))).rejects.toThrow(/PDF/);
    await expect(readDraftFile(new File(['x'], 'a.doc'))).rejects.toThrow(/\.docx/);
    await expect(readDraftFile(new File(['x'], 'a.png'))).rejects.toThrow(/Unsupported/);
    await expect(readDraftFile(new File(['  \n'], 'a.txt'))).rejects.toThrow(/empty/);
    await expect(readDraftFile(new File([new Uint8Array([97, 0, 98])], 'a.txt'))).rejects.toThrow(/binary/);
    await expect(readDraftFile(new File([zip({ 'x.xml': '<a/>' }, 0)], 'a.docx'))).rejects.toThrow(/Word/);
  });
});
