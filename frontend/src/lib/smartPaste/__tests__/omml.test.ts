import { describe, expect, it } from 'vitest';
import { ommlToLatex, ommlToText } from '../omml';

const r = (t: string, pr = '') => `<m:r>${pr ? `<m:rPr>${pr}</m:rPr>` : ''}<m:t xml:space="preserve">${t}</m:t></m:r>`;
const NOR = '<m:nor/>';
const BOLD = '<m:nor/><m:sty m:val="b"/>';
const sub = (e: string, s: string) => `<m:sSub><m:e>${e}</m:e><m:sub>${s}</m:sub></m:sSub>`;
const sup = (e: string, s: string) => `<m:sSup><m:e>${e}</m:e><m:sup>${s}</m:sup></m:sSup>`;
const frac = (a: string, b: string, pr = '') => `<m:f>${pr}<m:num>${a}</m:num><m:den>${b}</m:den></m:f>`;
const d = (e: string, beg = '(', end = ')') =>
  `<m:d><m:dPr><m:begChr m:val="${beg}"/><m:endChr m:val="${end}"/></m:dPr><m:e>${e}</m:e></m:d>`;
const nary = (chr: string, lo: string, hi: string, e: string) =>
  `<m:nary><m:naryPr><m:chr m:val="${chr}"/></m:naryPr><m:sub>${lo}</m:sub><m:sup>${hi}</m:sup><m:e>${e}</m:e></m:nary>`;
const matrix = (rows: string[][]) =>
  `<m:m>${rows.map(row => `<m:mr>${row.map(c => `<m:e>${c}</m:e>`).join('')}</m:mr>`).join('')}</m:m>`;
const math = (x: string) => `<m:oMath>${x}</m:oMath>`;

describe('ommlToLatex', () => {
  it.each<[string, string, string]>([
    ['script letters and infinity', sub(r('ℋ'), r('∞')), '\\mathcal{H}_{\\infty}'],
    ['bold and Greek', `${sub(r('Δ', BOLD), r('t'))}${r(' = ')}${sub(r('I', BOLD), r('N'))}`, '\\boldsymbol{\\Delta}_{t} = \\mathbf{I}_{N}'],
    ['minus sign in a script', sup(r('D'), r('−1/2')), 'D^{-1/2}'],
    ['fraction', frac(r('a+b'), r('c')), '\\frac{a+b}{c}'],
    ['sum with limits', nary('∑', r('i=1'), r('N'), sub(r('x'), r('i'))), '\\sum_{i=1}^{N} x_{i}'],
    ['matrix in square brackets', d(matrix([[r('a'), r('b')], [r('c'), r('d')]]), '[', ']'), '\\begin{bmatrix} a & b \\\\ c & d \\end{bmatrix}'],
    ['cases with words', d(matrix([[r('x,'), `${r('if ', NOR)}${r('x ≥ 0')}`], [r('−x,'), r('otherwise', NOR)]]), '{', ''),
      '\\begin{cases} x, & \\text{if }x \\geq 0 \\\\ -x, & \\mathrm{otherwise} \\end{cases}'],
    ['growing brackets', d(frac(r('a'), r('b'))), '\\left(\\frac{a}{b}\\right)'],
    ['a power of a bracket', sup(d(r('a+b')), r('2')), '(a+b)^{2}'],
    ['literal braces', r('t ∈ {0,1}'), 't \\in \\{0,1\\}'],
    ['a subscript typed inside a run', sup(r('‖z_t‖'), r('2')), '\\|z_{t}\\|^{2}'],
    ['accents', r('ē'), '\\bar{e}'],
    ['roots', `<m:rad><m:deg>${r('3')}</m:deg><m:e>${r('x')}</m:e></m:rad>`, '\\sqrt[3]{x}'],
    ['functions', `<m:func><m:fName>${r('max', NOR)}</m:fName><m:e>${d(r('x'))}</m:e></m:func>`, '\\max(x)'],
    ['a labelled underbrace',
      `<m:limLow><m:e><m:groupChr><m:groupChrPr><m:chr m:val="⏟"/></m:groupChrPr><m:e>${r('a+b')}</m:e></m:groupChr></m:e><m:lim>${r('edge compute', NOR)}</m:lim></m:limLow>`,
      '\\underbrace{a+b}_{\\text{edge compute}}'],
    ['deleted text is skipped', `${r('x')}<w:del>${r('gone')}</w:del>`, 'x'],
  ])('%s', (_name, xml, expected) => {
    expect(ommlToLatex(math(xml))).toEqual({ latex: expected, complete: true });
  });

  it('says when a construct is unknown, and keeps its symbols', () => {
    expect(ommlToLatex(math(`<m:newThing>${r('x')}</m:newThing>`))).toEqual({ latex: 'x', complete: false });
  });
});

describe('ommlToText', () => {
  it.each<[string, string]>([
    [sub(r('ℋ'), r('∞')), 'ℋ∞'],
    [sub(r('p'), r('99', NOR)), 'p₉₉'],
    [sup(r('γ'), r('2')), 'γ²'],
    [`${sub(r('q'), r('i'))}${d(r('t'))}`, 'q_i(t)'],
    [`<m:sSubSup><m:e>${r('τ')}</m:e><m:sub>${r('i')}</m:sub><m:sup>${r('e2e')}</m:sup></m:sSubSup>`, 'τ_i^{e2e}'],
    [frac(r('a+b'), r('c')), '(a+b)/c'],
    [`${r('S =')}${nary('∑', r('t=0'), r('∞'), r('x'))}`, 'S = ∑_{t=0}^∞ x'],
  ])('%#', (xml, expected) => expect(ommlToText(math(xml))).toBe(expected));
});
