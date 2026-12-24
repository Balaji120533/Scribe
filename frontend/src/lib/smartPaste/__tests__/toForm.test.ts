import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { emptyForm, type PaperForm } from '@/types/paper-form';
import { convertCitations } from '../citations';
import { mergeTarget, mergeWithPrevious, retypeBlock, splitBlock } from '../edit';
import { isFormEmpty, parseDraft, summarizeImport, toForm } from '../index';

const load = (name: string) => readFileSync(join(__dirname, '..', '__fixtures__', name), 'utf8');

function existingPaper(): PaperForm {
  return {
    ...emptyForm(),
    title: 'Existing title',
    abstract: 'Existing abstract.',
    keywords: 'a, b',
    sections: [{ id: 's0', heading: 'Old Section', content: [{ id: 'p0', kind: 'paragraph', text: 'Old text.' }] }],
    references: Array.from({ length: 12 }, (_, i) => ({
      id: `r${i}`, authors: 'X', title: `Old ref ${i + 1}`, venue: '', year: '2000', doi: '', url: '',
    })),
  };
}

describe('convertCitations', () => {
  const opts = { offset: 0, maxRef: 6 };
  it.each([
    ['as shown in [1].', 'as shown in [CITE 1].'],
    ['prior work [2, 4] and', 'prior work [CITE 2], [CITE 4] and'],
    ['methods [4]–[6] scale', 'methods [CITE 4]–[CITE 6] scale'],
    ['see [2-3]', 'see [CITE 2]–[CITE 3]'],
    ['x in [0, 1]', 'x in [0, 1]'],
    ['ref [9] missing', 'ref [9] missing'],
    ['already [CITE 1]', 'already [CITE 1]'],
  ])('%s', (input, expected) => {
    expect(convertCitations(input, opts)).toBe(expected);
  });

  it('adds the offset', () => {
    expect(convertCitations('[1], [2, 3]', { offset: 12, maxRef: 3 })).toBe('[CITE 13], [CITE 14], [CITE 15]');
  });

  it('leaves text alone when there are no references', () => {
    expect(convertCitations('see [1]', { offset: 0, maxRef: 0 })).toBe('see [1]');
  });
});

describe('toForm — replace mode', () => {
  const blocks = parseDraft(load('a-clean-ieee.txt'));
  const form = toForm(blocks, emptyForm(), 'replace');

  it('fills title, abstract and keywords', () => {
    expect(form.title).toBe('Lightweight Federated Learning for Anomaly Detection in Smart Grids');
    expect(form.abstract).toMatch(/^Smart grids generate/);
    expect(form.keywords).toBe('federated learning, anomaly detection, smart grid, edge computing');
  });

  it('builds one section per heading with its content', () => {
    expect(form.sections.map(s => s.heading)).toEqual([
      'INTRODUCTION', 'RELATED WORK', 'PROPOSED METHOD', 'RESULTS', 'CONCLUSION',
    ]);
    expect(form.sections[1].content.map(c => c.kind)).toEqual([
      'subsection', 'paragraph', 'subsection', 'paragraph',
    ]);
    expect(form.sections[2].content.map(c => c.kind)).toEqual(['paragraph', 'equation', 'paragraph', 'figure']);
    const table = form.sections[3].content[0];
    expect(table).toMatchObject({ kind: 'table', headerRow: true, wide: false, center: true });
  });

  it('lets a table with many columns span both columns of the page', () => {
    const next = toForm(parseDraft(load('g-word-messy-draft.txt')), emptyForm(), 'replace');
    const tables = next.sections.flatMap(x => x.content).filter(c => c.kind === 'table') as { wide: boolean }[];
    expect(tables.map(t => t.wide)).toEqual([false, false, true, false]);
  });

  it('creates structured references and converts citations', () => {
    expect(form.references).toHaveLength(6);
    expect(form.references[0]).toMatchObject({ authors: 'A. Smith, B. Jones', year: '2019' });
    const intro = form.sections[0].content[1];
    expect(intro).toMatchObject({ kind: 'paragraph' });
    expect((intro as { text: string }).text).toContain('[CITE 2], [CITE 4]');
    const related = form.sections[1].content[3] as { text: string };
    expect(related.text).toContain('[CITE 4]–[CITE 6]');
  });

  it('drops ignored blocks (author lines, "References" heading)', () => {
    const allText = JSON.stringify(form.sections);
    expect(allText).not.toContain('Anna University');
    expect(allText).not.toContain('REFERENCES');
  });

  it('fills authors and affiliations from the author block', () => {
    expect(form.authors.map(a => [a.name, a.email, a.affiliationKeys])).toEqual([
      ['R. Kumar', 'rkumar@annauniv.edu', ['1']],
      ['S. Iyer', 'siyer@annauniv.edu', ['1']],
      ['M. Chen', '', ['1']],
    ]);
    expect(form.affiliations).toEqual([{
      id: '1', department: 'Department of Electrical Engineering',
      institution: 'Anna University', city: 'Chennai', country: 'India',
    }]);
  });

  it('renumbers affiliation ids and keeps each author on the right one', () => {
    const next = toForm(parseDraft(load('e-markdown-smart-campus.txt')), emptyForm(), 'replace');
    expect(next.affiliations.map(a => a.id)).toEqual(['1', '2', '3']);
    expect(next.authors.map(a => [a.name, a.affiliationKeys[0]])).toEqual([
      ['Arun Kumar', '1'], ['Balaji S.', '2'], ['Priya Sharma', '3'],
    ]);
    expect(next.affiliations[1].department).toBe('Department of Information Technology');
  });

  it('keeps existing authors when the draft has none', () => {
    const base = existingPaper();
    const next = toForm(parseDraft('Title Only\n\nAbstract—Text.\n\nI. INTRO\n\nBody.'), base, 'replace');
    expect(next.authors).toBe(base.authors);
    expect(next.affiliations).toBe(base.affiliations);
  });

  it('puts content before the first heading into an Introduction section', () => {
    const next = toForm(parseDraft('Just some intro text.\n\nMore text.'), emptyForm(), 'replace');
    expect(next.sections).toHaveLength(1);
    expect(next.sections[0].heading).toBe('Introduction');
    expect(next.sections[0].content).toHaveLength(2);
  });
});

describe('toForm — append mode', () => {
  const blocks = parseDraft(load('a-clean-ieee.txt'));
  const base = existingPaper();
  const form = toForm(blocks, base, 'append');

  it('keeps existing title/abstract/keywords and sections', () => {
    expect(form.title).toBe('Existing title');
    expect(form.abstract).toBe('Existing abstract.');
    expect(form.sections[0]).toBe(base.sections[0]);
    expect(form.sections).toHaveLength(6);
  });

  it('appends references and shifts citation numbers', () => {
    expect(form.references).toHaveLength(18);
    const intro = form.sections[1].content[0] as { text: string };
    expect(intro.text).toContain('[CITE 13]');
    expect(summarizeImport(blocks, base, 'append').citationOffset).toBe(12);
  });

  it('keeps the paper\'s named authors in append mode', () => {
    const named = { ...base, authors: [{ id: 'x', name: 'Existing Author', email: '', affiliationKeys: ['1'] }] };
    const next = toForm(blocks, named, 'append');
    expect(next.authors).toBe(named.authors);
    expect(summarizeImport(blocks, named, 'append').authors).toBe(0);
  });

  it('fills authors in append mode when the paper has none yet', () => {
    expect(form.authors.map(a => a.name)).toEqual(['R. Kumar', 'S. Iyer', 'M. Chen']);
  });

  it('does not shift citations when the draft has no references of its own', () => {
    const next = toForm(parseDraft('II. MORE\n\nAs in [3].'), base, 'append');
    const p = next.sections[1].content[0] as { text: string };
    expect(p.text).toBe('As in [CITE 3].');
  });
});

describe('summarizeImport / isFormEmpty', () => {
  it('summarises fixture (a)', () => {
    const s = summarizeImport(parseDraft(load('a-clean-ieee.txt')), emptyForm(), 'replace');
    expect(s).toEqual({ authors: 3, sections: 5, blocks: 13, references: 6, figuresNeedingImages: 1, citationOffset: 0 });
  });

  it('detects an empty form', () => {
    expect(isFormEmpty(emptyForm())).toBe(true);
    expect(isFormEmpty(existingPaper())).toBe(false);
  });
});

describe('review edits', () => {
  it('retype re-derives fields from raw', () => {
    const [b] = parseDraft('I. RESULTS');
    const sub = retypeBlock(b, 'subheading', { level: 3 });
    expect(sub).toMatchObject({ type: 'subheading', level: 3, text: 'RESULTS', confidence: 'high' });
    const back = retypeBlock(sub, 'paragraph');
    expect(back.text).toBe('I. RESULTS');
  });

  it('merges a paragraph into the previous one, skipping ignored blocks', () => {
    const blocks = parseDraft('I. A\n\nFirst half of a\n\n12\n\nsentence that continues.');
    const i = blocks.length - 1;
    expect(mergeTarget(blocks, i)).toBe(1);
    const merged = mergeWithPrevious(blocks, i);
    expect(merged).toHaveLength(3);
    expect(merged[1].text).toBe('First half of a sentence that continues.');
  });

  it('splits a block before a line', () => {
    const blocks = parseDraft('I. A\n\nShort Heading\nBody line one.\nBody line two.');
    const split = splitBlock(blocks, 1, 1);
    expect(split.map(b => b.text)).toEqual(['A', 'Short Heading', 'Body line one. Body line two.']);
  });
});
