import { describe, expect, it } from 'vitest';
import { latexForEngine } from '../engineLatex';

describe('latexForEngine', () => {
  it.each([
    ['a \\le b', 'a \\leq b'],
    ['a\\ge0', 'a\\geq 0'],
    ['\\left( x \\right)', '\\left( x \\right)'],
    ['\\leftarrow \\leq \\geq', '\\leftarrow \\leq \\geq'],
    ['\\lVert x \\rVert^2', '\\| x \\|^2'],
    ['\\sum\\limits_{i=1}^{N} x', '\\sum_{i=1}^{N} x'],
    ['\\bigl( x \\bigr)', '( x )'],
    ['\\bm{x} \\iff y', '\\boldsymbol {x} \\Leftrightarrow y'],
    ['\\operatorname*{argmin}_{x} f', '\\operatorname{argmin}_{x} f'],
    ['\\begin{cases} a, & x \\le 1 \\\\ b, & x > 1 \\end{cases}', '\\begin{cases} a, & x \\leq 1 \\\\ b, & x > 1 \\end{cases}'],
  ])('%s → %s', (input, expected) => expect(latexForEngine(input)).toBe(expected));

  it('sets an underbrace label below its term', () => {
    expect(latexForEngine('\\tau = \\underbrace{\\frac{a}{b_{i}}}_{\\text{edge}} + \\underbrace{c}_{\\text{RF}}')).toBe(
      '\\tau = \\underset{\\text{edge}}{\\frac{a}{b_{i}}} + \\underset{\\text{RF}}{c}',
    );
    expect(latexForEngine('\\overbrace{a+b}^{n}')).toBe('\\overset{n}{a+b}');
    expect(latexForEngine('\\underbrace{a} + b')).toBe('{a} + b');
  });
});
