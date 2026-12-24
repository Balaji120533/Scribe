import { describe, expect, it } from 'vitest';
import { isLinearEquation, linearToLatex } from '../linearMath';
import { parseDraft } from '../index';

const EQ1 = 'L_pred(θ) = (1/N) Σ_(i=1)^N w_i · |P_i − P̂_i|  +  λ ||θ||₂²                 (1)';
const EQ2 = 'J(u) = α E(u) + β max(0, |T_in(u) − T_ref| − δ)^2 + γ ||u_t − u_(t−1)||₁       (2)';

describe('isLinearEquation', () => {
  it.each([
    EQ1,
    EQ2,
    'E = mc²',
    'y_t = Σ_(k=0)^K a_k x_(t−k)\t(3)',
    'R_E = [(E_base − E_method) / E_base] × 100%',
    'f(x) ≤ g(x) (4a)',
  ])('detects %s', line => expect(isLinearEquation(line)).toBe(true));

  it.each([
    'The objective combines energy, comfort deviation, and switching cost:',
    'subject to:  u_t ∈ U;  T_min ≤ T_in,t ≤ T_max;  and  B_t ≥ B_min. Here B_t denotes the gateway budget.',
    'The relative energy reduction is computed as R_E = [(E_base − E_method) / E_base] × 100%. For the proposed configuration it is 11%.',
    'Equation (1), as supplied by the author (linearized text):',
    'This result agrees with the bound in (2)',
    'Zone sensors -> edge gateway -> local inference/control',
    'x = 5',
    '$$a = b$$',
  ])('leaves prose alone: %s', line => expect(isLinearEquation(line)).toBe(false));
});

describe('linearToLatex', () => {
  it('converts the stress-test equations', () => {
    expect(linearToLatex(EQ1.replace(/\s*\(1\)$/, ''))).toBe(
      'L_{pred}(\\theta) = (1/N) \\sum_{i=1}^N w_i \\cdot |P_i - \\hat{P}_i| + \\lambda \\|\\theta\\|_{2}^{2}',
    );
    expect(linearToLatex(EQ2.replace(/\s*\(2\)$/, ''))).toBe(
      'J(u) = \\alpha E(u) + \\beta \\max(0, |T_{in}(u) - T_{ref}| - \\delta)^2 + \\gamma \\|u_t - u_{t-1}\\|_{1}',
    );
  });

  it.each([
    ['E = mc²', 'E = mc^{2}'],
    ['x ∈ ℝ, a ≠ b', 'x \\in \\mathbb{R}, a \\neq b'],
    ['Σ x_i', '\\Sigma x_i'],
    ['Δt → 0', '\\Delta t \\to 0'],
    ['θ̃ = θ', '\\tilde{\\theta} = \\theta'],
    ['T_min ≤ T ≤ T_max', 'T_{min} \\leq T \\leq T_{max}'],
    ['log(x) + exp(y)', '\\log(x) + \\exp(y)'],
    ['a_(i,j)^(n+1)', 'a_{i,j}^{n+1}'],
    ['x₁₂ = 30°', 'x_{12} = 30^\\circ'],
  ])('%s → %s', (input, expected) => expect(linearToLatex(input)).toBe(expected));
});

describe('parseDraft with plain-text equations', () => {
  const draft = [
    'I. METHOD',
    '',
    'The model is trained to minimize a weighted loss:',
    '',
    EQ1,
    '',
    'The objective combines energy and comfort:',
    '',
    EQ2,
    '',
    'subject to:  u_t ∈ U;  T_min ≤ T_in,t ≤ T_max;  and  B_t ≥ B_min. Here B_t denotes the remaining budget.',
  ].join('\n');

  it('makes each one an equation block flagged for review, without its number', () => {
    const blocks = parseDraft(draft);
    const eqs = blocks.filter(b => b.type === 'equation');
    expect(eqs).toHaveLength(2);
    for (const b of eqs) {
      expect(b.confidence).toBe('low');
      expect(b.reason).toMatch(/plain text/);
      expect(b.latex).not.toMatch(/\(\d\)\s*$/);
    }
    expect(eqs[0].latex).toContain('\\sum_{i=1}^N');
    expect(eqs[0].raw.trim()).toBe(EQ1);
    expect(blocks.filter(b => b.type === 'paragraph')).toHaveLength(3);
  });

  it('leaves $$ … $$ equations as they were (high confidence, no conversion)', () => {
    const [b] = parseDraft('I. M\n\n$$\\alpha_i = 1$$').filter(x => x.type === 'equation');
    expect(b.confidence).toBe('high');
    expect(b.latex).toBe('\\alpha_i = 1');
  });
});
