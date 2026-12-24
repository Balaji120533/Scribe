import { readFileSync, readdirSync } from 'node:fs';
import { linearToLatex } from '../linearMath';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseDraft } from '../index';
import { normalize, squash } from '../normalize';
import type { ImportBlock, ImportBlockType } from '../types';

const FIXTURE_DIR = join(__dirname, '..', '__fixtures__');
const fixtures = readdirSync(FIXTURE_DIR).filter(f => f.endsWith('.txt')).sort();
const load = (name: string) => readFileSync(join(FIXTURE_DIR, name), 'utf8');

const shape = (blocks: ImportBlock[]) =>
  blocks.map(b => ({
    type: b.type,
    confidence: b.confidence,
    text: b.text,
    ...(b.level ? { level: b.level } : {}),
    ...(b.items ? { items: b.items } : {}),
    ...(b.rows && b.type === 'table' ? { rows: b.rows } : {}),
    ...(b.ref ? { ref: b.ref } : {}),
  }));

const types = (blocks: ImportBlock[]) => blocks.map(b => b.type);
const ofType = (blocks: ImportBlock[], t: ImportBlockType) => blocks.filter(b => b.type === t);

describe('parseDraft — fixture snapshots', () => {
  it('has at least 4 fixtures', () => {
    expect(fixtures.length).toBeGreaterThanOrEqual(4);
  });

  for (const name of fixtures) {
    it(`matches snapshot: ${name}`, () => {
      expect(shape(parseDraft(load(name)))).toMatchSnapshot();
    });
  }
});

describe('parseDraft — no-rewrite invariant', () => {
  for (const name of fixtures) {
    const input = load(name);
    const blocks = parseDraft(input);

    it(`${name}: raw slices reproduce the input exactly`, () => {
      expect(squash(blocks.map(b => b.raw).join(''))).toBe(squash(normalize(input)));
    });

    it(`${name}: paragraph text is its raw text, whitespace aside`, () => {
      for (const b of ofType(blocks, 'paragraph')) expect(squash(b.text)).toBe(squash(b.raw));
    });

    it(`${name}: every block's text comes verbatim from its raw slice`, () => {
      // Markdown markup (#, *, _) is a removable marker, like "I." or "Fig. 1:".
      const unmark = (s: string) => squash(s).replace(/[#*_]/g, '');
      for (const b of blocks) {
        const raw = unmark(b.raw);
        if (b.type === 'list') {
          for (const item of b.items ?? []) expect(squash(b.raw)).toContain(squash(item));
        } else if (b.type === 'authors') {
          for (const a of b.authorData?.authors ?? []) {
            expect(raw).toContain(unmark(a.name));
            if (a.email) expect(raw).toContain(unmark(a.email.split('@')[0]));
          }
          for (const f of b.authorData?.affiliations ?? []) {
            for (const v of [f.department, f.institution, f.city, f.country]) expect(raw).toContain(unmark(v));
          }
        } else if (b.type === 'equation' && !/^\s*(\$|\\\[|\\begin\{)/.test(b.raw)) {
          // Rule (g): plain-text math → LaTeX, symbol for symbol and nothing else.
          expect(b.latex).toBe(linearToLatex(b.raw.trim().replace(/\s*\(\d{1,3}[a-z]?\)\s*$/, '')));
        } else {
          expect(raw).toContain(unmark(b.text));
        }
        if (b.type === 'reference' && b.ref) {
          for (const field of [b.ref.title, b.ref.venue, b.ref.year, b.ref.doi, b.ref.url]) {
            expect(raw).toContain(unmark(field));
          }
        }
      }
    });
  }
});

describe('parseDraft — fixture (a) clean IEEE draft', () => {
  const blocks = parseDraft(load('a-clean-ieee.txt'));

  it('finds title, abstract and keywords', () => {
    expect(ofType(blocks, 'title')[0]).toMatchObject({
      text: 'Lightweight Federated Learning for Anomaly Detection in Smart Grids',
      confidence: 'high',
    });
    expect(ofType(blocks, 'abstract')[0].text).toMatch(/^Smart grids generate/);
    expect(ofType(blocks, 'keywords')[0].text).toBe('federated learning, anomaly detection, smart grid, edge computing');
  });

  it('parses the author block, expanding {a, b}@domain e-mails', () => {
    expect(blocks[1]).toMatchObject({ type: 'authors', confidence: 'high' });
    expect(blocks[1].authorData).toEqual({
      authors: [
        { name: 'R. Kumar', email: 'rkumar@annauniv.edu', affiliationKeys: ['1'] },
        { name: 'S. Iyer', email: 'siyer@annauniv.edu', affiliationKeys: ['1'] },
        { name: 'M. Chen', email: '', affiliationKeys: ['1'] },
      ],
      affiliations: [{
        key: '1', department: 'Department of Electrical Engineering',
        institution: 'Anna University', city: 'Chennai', country: 'India',
      }],
    });
  });

  it('finds 5 sections with numbering removed', () => {
    expect(ofType(blocks, 'heading').map(b => b.text)).toEqual([
      'INTRODUCTION', 'RELATED WORK', 'PROPOSED METHOD', 'RESULTS', 'CONCLUSION',
    ]);
    expect(ofType(blocks, 'subheading').map(b => [b.text, b.level])).toEqual([
      ['Centralised Detectors', 2], ['Federated Approaches', 2],
    ]);
  });

  it('finds the equation, figure and table', () => {
    expect(ofType(blocks, 'equation')[0].latex).toBe(
      '\\mathcal{L} = \\frac{1}{N} \\sum_{i=1}^{N} \\lVert x_i - \\hat{x}_i \\rVert^2',
    );
    expect(ofType(blocks, 'figure')[0].caption).toBe('Overview of the proposed federated detection pipeline.');
    const table = ofType(blocks, 'table')[0];
    expect(table.caption).toBe('F1-score on the two datasets');
    expect(table.rows).toEqual([
      ['Method', 'Dataset A', 'Dataset B'],
      ['Centralised AE', '0.81', '0.77'],
      ['FedAvg', '0.84', '0.80'],
      ['Ours', '0.91', '0.88'],
    ]);
    expect(table.confidence).toBe('high');
  });

  it('parses all 6 references with high confidence', () => {
    const refs = ofType(blocks, 'reference');
    expect(refs).toHaveLength(6);
    expect(refs.every(r => r.confidence === 'high')).toBe(true);
  });

  it('has no low-confidence block', () => {
    expect(blocks.filter(b => b.confidence === 'low')).toHaveLength(0);
  });
});

describe('parseDraft — fixture (e) Markdown-formatted draft', () => {
  const blocks = parseDraft(load('e-markdown-smart-campus.txt'));

  it('reads "#" as the title and strips the markup', () => {
    expect(blocks[0]).toMatchObject({
      type: 'title', confidence: 'high',
      text: 'Smart Campus: An IoT-Based Intelligent Energy Management System',
    });
  });

  it('parses bold names with superscript markers, affiliations and an Email: line', () => {
    expect(blocks[1].type).toBe('authors');
    expect(blocks[1].confidence).toBe('high');
    expect(blocks[1].authorData?.authors).toEqual([
      { name: 'Arun Kumar', email: 'arunkumar@example.com', affiliationKeys: ['1'] },
      { name: 'Balaji S.', email: 'balaji@example.com', affiliationKeys: ['2'] },
      { name: 'Priya Sharma', email: 'priyasharma@example.com', affiliationKeys: ['3'] },
    ]);
    expect(blocks[1].authorData?.affiliations.map(a => [a.key, a.department, a.institution, a.city, a.country])).toEqual([
      ['1', 'Department of Computer Science and Engineering', 'ABC Institute of Technology', 'Chennai', 'India'],
      ['2', 'Department of Information Technology', 'ABC Institute of Technology', 'Chennai', 'India'],
      ['3', 'Department of Electrical and Electronics Engineering', 'ABC Institute of Technology', 'Chennai', 'India'],
    ]);
  });

  it('reads "## Abstract" and "**Index Terms—**"', () => {
    expect(ofType(blocks, 'abstract')[0].text).toMatch(/^The increasing demand for electrical energy/);
    expect(ofType(blocks, 'keywords')[0].text).toBe(
      'Internet of Things, Smart Campus, Energy Management, Machine Learning, Cloud Computing, Energy Optimization',
    );
  });

  it('reads "##" headings and "###" sub-headings', () => {
    expect(ofType(blocks, 'heading').map(b => b.text)).toEqual([
      'INTRODUCTION', 'RELATED WORK', 'PROPOSED METHODOLOGY', 'MATHEMATICAL MODEL',
      'EXPERIMENTAL RESULTS AND DISCUSSION', 'CONCLUSION',
    ]);
    expect(ofType(blocks, 'subheading').map(b => [b.text, b.level])).toEqual([
      ['Sensor Acquisition', 2], ['Data Transmission', 2], ['Data Processing', 2], ['Energy Optimization', 2],
    ]);
  });

  it('reads the bold figure caption and ignores the placeholder note', () => {
    expect(ofType(blocks, 'figure')[0].caption).toBe(
      'Architecture of the proposed IoT-based intelligent energy management system.',
    );
    const note = blocks.find(b => b.raw.startsWith('[FIGURE PLACEHOLDER'));
    expect(note).toMatchObject({ type: 'ignore', confidence: 'low' });
  });

  it('removes \\tag{n} from \\[ … \\] equations', () => {
    expect(ofType(blocks, 'equation').map(b => b.latex)).toEqual([
      'E = \\sum_{i=1}^{n} P_i \\Delta t',
      'P_{\\mathrm{avg}} = \\frac{1}{n}\\sum_{i=1}^{n}P_i',
      'MAE = \\frac{1}{n}\\sum_{i=1}^{n}|y_i-\\hat{y}_i|',
      'R = \\frac{E_b-E_a}{E_b}\\times 100',
    ]);
  });

  it('joins "**TABLE I**", its bold caption line and the rows into one table', () => {
    const tables = ofType(blocks, 'table');
    expect(tables.map(t => [t.caption, t.rows?.length, t.rows?.[0].length, t.confidence])).toEqual([
      ['DAILY ENERGY CONSUMPTION OF CAMPUS BUILDINGS', 6, 3, 'high'],
      ['COMPARISON OF ENERGY PREDICTION MODELS', 4, 3, 'high'],
    ]);
    expect(tables[0].rows?.[0]).toEqual(['Building', 'Before Optimization (kWh)', 'After Optimization (kWh)']);
  });

  it('reads "## REFERENCES" and strips *italic* venues', () => {
    const refs = ofType(blocks, 'reference');
    expect(refs).toHaveLength(5);
    expect(refs.every(r => r.confidence === 'high')).toBe(true);
    expect(refs[0].ref).toMatchObject({
      authors: 'J. Smith, R. Williams, K. Brown',
      venue: 'IEEE Internet of Things Journal',
      year: '2021',
    });
    expect(refs[2].ref?.venue).toBe('Proc. IEEE International Conference on Smart Computing');
  });

  it('flags only the placeholder note for review', () => {
    expect(blocks.filter(b => b.confidence === 'low').map(b => b.type)).toEqual(['ignore']);
  });

  it('keeps Markdown in paragraph text untouched', () => {
    for (const p of ofType(blocks, 'paragraph')) expect(squash(p.text)).toBe(squash(p.raw));
  });
});

describe('parseDraft — fixture (b) messy arabic-numbered draft', () => {
  const blocks = parseDraft(load('b-messy-arabic.txt'));

  it('joins hard-wrapped lines and keeps hyphenated words', () => {
    const intro = ofType(blocks, 'paragraph')[0];
    expect(intro.text).toContain('the non-linear, state-of-the-art patterns');
    expect(intro.text).not.toContain('\n');
  });

  it('splits the lead-in sentence from the bullet list', () => {
    const i = blocks.findIndex(b => b.type === 'list');
    expect(blocks[i - 1]).toMatchObject({ type: 'paragraph', text: 'Our contributions are:' });
    expect(blocks[i].items).toEqual([
      'a hybrid CNN-LSTM architecture for sensor grids,',
      'a data-cleaning pipeline that handles missing detector readings,',
      'an open benchmark built from two cities.',
    ]);
    expect(blocks[i].listStyle).toBe('bullet');
  });

  it('detects arabic section and sub-section levels', () => {
    expect(ofType(blocks, 'heading').map(b => b.text)).toEqual(['Introduction', 'Methodology', 'Results', 'Conclusion']);
    expect(ofType(blocks, 'subheading').map(b => [b.text, b.level])).toEqual([
      ['Data Preparation', 2], ['Handling Missing Values', 3], ['Model Architecture', 2],
    ]);
  });

  it('detects the numbered list, display equation, figure and pipe table', () => {
    const numbered = ofType(blocks, 'list').find(b => b.listStyle === 'numbered');
    expect(numbered?.items).toHaveLength(3);
    expect(ofType(blocks, 'equation')[0].latex).toBe('h_t = \\sigma(W_h x_t + U_h h_{t-1} + b_h)');
    expect(ofType(blocks, 'figure')[0].caption).toBe('Architecture of the hybrid CNN-LSTM model.');
    expect(ofType(blocks, 'table')[0].rows).toHaveLength(4);
  });

  it('parses the 3 labelled references, including a wrapped one', () => {
    const refs = ofType(blocks, 'reference');
    expect(refs).toHaveLength(3);
    expect(refs[2].ref).toMatchObject({
      title: 'Long short-term memory neural network for traffic speed prediction using remote microwave sensor data',
      venue: 'Transp. Res. C',
      year: '2015',
    });
  });
});

describe('parseDraft — fixture (c) unnumbered, ALL-CAPS headings, APA references', () => {
  const blocks = parseDraft(load('c-caps-apa.txt'));

  it('absorbs text that follows a bare ABSTRACT / KEYWORDS line', () => {
    expect(ofType(blocks, 'abstract')[0].text).toMatch(/^We evaluate whether/);
    expect(ofType(blocks, 'keywords')[0].text).toBe('eye tracking, reading fluency, mobile sensing');
  });

  it('finds the caps headings and flags the Title-Case one as low confidence', () => {
    expect(ofType(blocks, 'heading').map(b => [b.text, b.confidence])).toEqual([
      ['INTRODUCTION', 'high'],
      ['Study Design', 'low'],
      ['RESULTS', 'high'],
      ['DISCUSSION', 'high'],
    ]);
  });

  it('parses unlabelled APA references separated by blank lines', () => {
    const refs = ofType(blocks, 'reference');
    expect(refs).toHaveLength(3);
    expect(refs[1].ref).toMatchObject({
      authors: 'Krafka, K., Khosla, A., Kellnhofer, P., & Torralba, A.',
      year: '2016',
      title: 'Eye tracking for everyone',
      doi: '10.1109/CVPR.2016.239',
    });
  });
});

describe('parseDraft — fixture (d) edge cases', () => {
  const blocks = parseDraft(load('d-edge-cases.txt'));

  it('splits a title glued to its author lines and flags it', () => {
    expect(blocks[0]).toMatchObject({ type: 'title', confidence: 'low', text: 'Edge Computing for Low-Latency Video Analytics' });
    expect(blocks[1]).toMatchObject({ type: 'authors', confidence: 'high' });
    expect(blocks[1].authorData?.authors.map(a => a.name)).toEqual(['J. Doe', 'A. Roe']);
    expect(blocks[1].authorData?.affiliations[0]).toMatchObject({ institution: 'Institute of Technology', city: 'Pune' });
  });

  it('reads a bare "Abstract" line with text below it', () => {
    expect(ofType(blocks, 'abstract')[0].text).toMatch(/^Video analytics at the network edge/);
  });

  it('drops running headers and page numbers', () => {
    const noise = blocks.filter(b => b.type === 'ignore' && /page number|running header/.test(b.reason));
    expect(noise.map(b => b.text)).toEqual([
      'Proc. Workshop on Edge Systems 2024', '12', 'Proc. Workshop on Edge Systems 2024',
      '13', 'Proc. Workshop on Edge Systems 2024',
    ]);
  });

  it('parses references that have no [n] labels', () => {
    const refs = ofType(blocks, 'reference');
    expect(refs).toHaveLength(2);
    expect(refs[0].ref).toMatchObject({ title: 'The emergence of edge computing', venue: 'Computer', year: '2017' });
  });
});

describe('parseDraft — small inputs', () => {
  it('returns nothing for empty or whitespace-only input', () => {
    expect(parseDraft('')).toEqual([]);
    expect(parseDraft('  \n\n\t\n')).toEqual([]);
  });

  it('treats one sentence as a low-confidence paragraph', () => {
    const blocks = parseDraft('This is a single paragraph of text that ends with a full stop.');
    expect(types(blocks)).toEqual(['paragraph']);
    expect(blocks[0].confidence).toBe('low');
  });

  it('normalises CRLF line endings', () => {
    const blocks = parseDraft('Some Title\r\n\r\nAbstract—Text.\r\n\r\nI. INTRODUCTION\r\n\r\nBody.\r\n');
    expect(types(blocks)).toEqual(['title', 'abstract', 'heading', 'paragraph']);
  });

  it('does not treat prose starting with "Table 2 shows" or "Fig. 1 shows" as captions', () => {
    const blocks = parseDraft('I. RESULTS\n\nTable 2 shows the results.\n\nFig. 1 shows the setup.');
    expect(types(blocks)).toEqual(['heading', 'paragraph', 'paragraph']);
  });
});

describe('parseDraft — fixture (f) Word stress test (plain-text maths, caps title)', () => {
  const blocks = parseDraft(load('f-docx-stress-test.txt'));
  const of = (t: string) => blocks.filter(b => b.type === t);

  it('keeps the two-line ALL-CAPS title together', () => {
    expect(of('title').map(b => b.text)).toEqual([
      'ADAPTIVE EDGE INTELLIGENCE FOR ENERGY-AWARE SMART BUILDINGS: A MULTI-OBJECTIVE, CONTEXT-SENSITIVE FRAMEWORK',
    ]);
  });

  it('reads plain-digit markers, a "1,2" affiliation list and the corresponding-author e-mail', () => {
    const data = of('authors')[0].authorData!;
    expect(data.authors).toEqual([
      { name: 'N. R. Iyer', email: '', affiliationKeys: ['1'] },
      { name: 'Balaji S.', email: 'balaji.test@example.edu', affiliationKeys: ['1'] },
      { name: 'M. Chen', email: '', affiliationKeys: ['3'] },
    ]);
    expect(data.affiliations).toEqual([
      { key: '1', department: 'School of Computing', institution: 'Northshore Institute of Technology', city: 'Chennai', country: 'India' },
      { key: '3', department: 'Department of Electrical Engineering', institution: 'Eastlake University', city: '', country: 'Singapore' },
    ]);
  });

  it('detects "Fig. 1 (label):" and splits off the trailing placeholder note', () => {
    const fig = of('figure');
    expect(fig).toHaveLength(1);
    expect(fig[0].caption).toMatch(/^\(architecture overview\): Zone sensors/);
    expect(fig[0].caption).not.toContain('FIGURE OMITTED');
    const note = blocks[blocks.indexOf(fig[0]) + 1];
    expect(note.type).toBe('ignore');
    expect(note.text).toMatch(/^\[FIGURE OMITTED IN SOURCE/);
  });

  it('flags both plain-text equations for review', () => {
    expect(of('equation').map(b => b.confidence)).toEqual(['low', 'low']);
  });

  it('keeps author notes after the reference list out of reference [5]', () => {
    const refs = of('reference');
    expect(refs).toHaveLength(5);
    expect(refs[4].raw).not.toContain('AUTHOR NOTES');
    const tail = blocks.slice(blocks.indexOf(refs[4]) + 1);
    expect(tail.map(b => [b.type, b.confidence])).toEqual([['ignore', 'low'], ['ignore', 'low']]);
    expect(tail[0].text).toBe('AUTHOR NOTES / REMOVE BEFORE SUBMISSION');
  });

  it('finds every section and both tables', () => {
    expect(of('heading').map(b => b.text)).toEqual([
      'INTRODUCTION', 'RELATED WORK', 'SYSTEM MODEL AND PROPOSED METHOD', 'EXPERIMENTAL DESIGN',
      'RESULTS', 'DISCUSSION', 'CONCLUSION', 'ACKNOWLEDGMENT',
    ]);
    expect(of('table').map(b => b.rows?.length)).toEqual([7, 4]);
  });
});

describe('parseDraft — small cases for the stress-test fixes', () => {
  it('a single ALL-CAPS heading at the top is still split from the text below it', () => {
    const blocks = parseDraft('INTRODUCTION\nSome text follows here without a blank line.');
    expect(blocks[0].text).toBe('INTRODUCTION');
  });
  it('prose like "Fig. 2 (left) shows the result" is not a caption', () => {
    const blocks = parseDraft('I. RESULTS\n\nFig. 2 (left) shows the result of the experiment in detail.');
    expect(blocks.some(b => b.type === 'figure')).toBe(false);
  });
  it('an unlabeled reference list is unchanged (blank lines still separate entries)', () => {
    const refs = parseDraft('REFERENCES\n\nA. B, "One," J, 2020.\n\nC. D, "Two," J, 2021.').filter(b => b.type === 'reference');
    expect(refs).toHaveLength(2);
  });
});

describe('parseDraft — fixture (g) messy Word draft', () => {
  const blocks = parseDraft(load('g-word-messy-draft.txt'));
  const low = (t: ImportBlockType) => ofType(blocks, t).filter(b => b.confidence === 'low');

  it('sets the reviewer note aside and finds the real title', () => {
    expect(blocks[0]).toMatchObject({ type: 'ignore', confidence: 'low' });
    expect(ofType(blocks, 'title').map(b => b.text)).toEqual([
      'Adaptive Spatio-Temporal Hypergraph Attention for Sub-Millisecond Edge-Cloud Inference: A Closed-Loop ℋ∞ Stability Approach',
    ]);
  });

  it('reads 6 authors and 4 affiliations, and shows the funding footnote separately', () => {
    const { authors, affiliations } = ofType(blocks, 'authors')[0].authorData!;
    expect(authors.map(a => [a.name, a.affiliationKeys[0]])).toEqual([
      ['Elena Rossi-Bianchi', '1'], ['Krzysztof Wójcik', '1'], ['Subramanian Priyadarshini', '3'],
      ['Sébastien Müller-Kowalski, Jr.', '2'], ['Mei-Ling Chen, III', '4'], ['Tariq Al-Mansoori', '4'],
    ]);
    expect(authors.every(a => a.email)).toBe(true);
    expect(affiliations).toHaveLength(4);
    expect(blocks.find(b => b.raw.startsWith('*Authors E. Rossi'))).toMatchObject({ type: 'ignore', confidence: 'low' });
  });

  it('finds the sections and sub-headings without their numbering', () => {
    expect(ofType(blocks, 'heading').map(b => b.text)).toEqual([
      'NOMENCLATURE', 'INTRODUCTION', 'Related Work', 'SYSTEM MODEL & PROBLEM FORMULATION',
      'adaptive hypergraph architecture & control', 'EXPERIMENTAL EVALUATION & BENCHMARKS',
      'DISCUSSION, LIMITATIONS, AND THREATS TO VALIDITY', 'CONCLUSION', 'ACKNOWLEDGMENT', 'APPENDIX A: PROOF OF THEOREM 1',
    ]);
    expect(low('heading').map(b => b.text)).toEqual(['NOMENCLATURE']);
    expect(ofType(blocks, 'subheading').map(b => [b.text, b.level])).toEqual([
      ['Dynamic Hypergraph Representation', 2], ['Queueing and End-to-End Latency Dynamics', 3],
      ['Piecewise Thermal Throttling Model', 3], ['Low-Rank Kronecker Hypergraph Attention', 2],
      ['Switched LPV H∞ Offloading Controller', 2], ['Wide Multi-Column Performance Comparison', 2],
      ['Ablation Study and Sensitivity Under Adversarial Bursts', 2],
    ]);
  });

  it('has all 9 equations, and flags the long and the renumbered ones', () => {
    expect(ofType(blocks, 'equation')).toHaveLength(9);
    expect(low('equation').map(b => /\((A?\.?\d)\)$/.exec(b.raw)?.[1])).toEqual(['4', '7', 'A.1', 'A.2']);
  });

  it('has the lists, with algorithm steps as a numbered list', () => {
    expect(ofType(blocks, 'list').map(b => [b.listStyle, b.items!.length])).toEqual([
      ['numbered', 3], ['bullet', 5], ['numbered', 22], ['numbered', 3], ['bullet', 2],
    ]);
  });

  it('has 4 tables with aligned columns, and no table from the sentence "TABLE 1 summarizes …"', () => {
    const tables = ofType(blocks, 'table');
    expect(tables.map(b => [b.rows!.length, b.rows![0].length])).toEqual([[11, 2], [5, 6], [9, 8], [6, 4]]);
    expect(tables[2].rows![1][0]).toBe('');
    expect(tables[2].rows![1][3]).toBe('p50 (ms)');
    expect(blocks.find(b => b.raw.startsWith('TABLE 1 summarizes'))?.type).toBe('paragraph');
  });

  it('flags figures whose number will change', () => {
    expect(ofType(blocks, 'figure').map(b => b.confidence)).toEqual(['high', 'low', 'low', 'high']);
    expect(low('figure')[0].reason).toContain('Labelled Fig. 3');
  });

  it('flags the code listing and the references that need a look', () => {
    expect(low('paragraph').map(b => b.text.slice(0, 14))).toEqual(['{ "controller"']);
    expect(ofType(blocks, 'reference')).toHaveLength(18);
    expect(low('reference').map(b => /^\[(\d+)\]/.exec(b.raw)?.[1])).toEqual(['4', '5', '8', '15', '16']);
  });
});
