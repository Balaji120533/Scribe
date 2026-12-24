/**
 * Unicode math characters → LaTeX, shared by the plain-text equation reader
 * (linearMath.ts) and the Word equation reader (omml.ts). Every command here
 * is one that both KaTeX (preview) and matplotlib (engine) can draw, which is
 * why it is `\leq` and not `\le`.
 */

export const GREEK: Record<string, string> = {
  α: '\\alpha', β: '\\beta', γ: '\\gamma', δ: '\\delta', ε: '\\varepsilon', ϵ: '\\epsilon', ζ: '\\zeta',
  η: '\\eta', θ: '\\theta', ϑ: '\\vartheta', ι: '\\iota', κ: '\\kappa', λ: '\\lambda', μ: '\\mu', ν: '\\nu',
  ξ: '\\xi', π: '\\pi', ρ: '\\rho', σ: '\\sigma', ς: '\\varsigma', τ: '\\tau', υ: '\\upsilon', φ: '\\varphi',
  ϕ: '\\phi', χ: '\\chi', ψ: '\\psi', ω: '\\omega', '\u00b5': '\\mu',
  Γ: '\\Gamma', Δ: '\\Delta', Θ: '\\Theta', Λ: '\\Lambda', Ξ: '\\Xi', Π: '\\Pi', Σ: '\\Sigma',
  Υ: '\\Upsilon', Φ: '\\Phi', Ψ: '\\Psi', Ω: '\\Omega', '\u2206': '\\Delta', '\u2126': '\\Omega',
};

export const SYMBOLS: Record<string, string> = {
  '∑': '\\sum', '∏': '\\prod', '∐': '\\coprod', '∫': '\\int', '∬': '\\iint', '∭': '\\iiint', '∮': '\\oint',
  '⋃': '\\bigcup', '⋂': '\\bigcap', '⨁': '\\bigoplus', '⨂': '\\bigotimes', '⋁': '\\bigvee', '⋀': '\\bigwedge',
  '√': '\\sqrt', '∞': '\\infty', '∂': '\\partial', '∇': '\\nabla',
  '≤': '\\leq', '⩽': '\\leq', '≥': '\\geq', '⩾': '\\geq', '≠': '\\neq', '≈': '\\approx',
  '≡': '\\equiv', '≅': '\\cong', '≃': '\\simeq', '∼': '\\sim', '≜': '\\triangleq', '≐': '\\doteq',
  '∝': '\\propto', '≪': '\\ll', '≫': '\\gg', '≺': '\\prec', '≻': '\\succ', '⪯': '\\preceq', '⪰': '\\succeq',
  '∈': '\\in', '∉': '\\notin', '∋': '\\ni', '⊂': '\\subset', '⊆': '\\subseteq', '⊃': '\\supset', '⊇': '\\supseteq',
  '∪': '\\cup', '∩': '\\cap', '∅': '\\emptyset', '∖': '\\setminus',
  '∀': '\\forall', '∃': '\\exists', '¬': '\\neg', '∧': '\\wedge', '∨': '\\vee',
  '→': '\\to', '←': '\\leftarrow', '↔': '\\leftrightarrow', '↦': '\\mapsto',
  '⇒': '\\Rightarrow', '⇐': '\\Leftarrow', '⇔': '\\Leftrightarrow',
  '×': '\\times', '·': '\\cdot', '⋅': '\\cdot', '÷': '\\div', '±': '\\pm', '∓': '\\mp',
  '⊗': '\\otimes', '⊕': '\\oplus', '⊙': '\\odot', '⊖': '\\ominus', '∘': '\\circ', '•': '\\bullet',
  '⋆': '\\star', '★': '\\star', '∗': '*', '†': '\\dagger', '‡': '\\ddagger', '⊤': '\\top', '⊥': '\\perp',
  '…': '\\ldots', '⋯': '\\cdots', '⋮': '\\vdots', '⋱': '\\ddots', '‖': '\\|', '∥': '\\|', '∣': '\\mid',
  '⟨': '\\langle', '⟩': '\\rangle', '⌊': '\\lfloor', '⌋': '\\rfloor', '⌈': '\\lceil', '⌉': '\\rceil',
  '°': '^\\circ', '′': "'", '″': "''", 'ℓ': '\\ell', 'ℏ': '\\hbar',
  '\u2212': '-', '\u2013': '-', '\u2010': '-', '\u2011': '-',
};

export const SUPER: Record<string, string> = {
  '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4', '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9',
  '⁺': '+', '⁻': '-', '⁼': '=', '⁽': '(', '⁾': ')', 'ⁿ': 'n', 'ⁱ': 'i', 'ᵀ': 'T',
};
export const SUB: Record<string, string> = {
  '₀': '0', '₁': '1', '₂': '2', '₃': '3', '₄': '4', '₅': '5', '₆': '6', '₇': '7', '₈': '8', '₉': '9',
  '₊': '+', '₋': '-', '₌': '=', '₍': '(', '₎': ')', 'ₐ': 'a', 'ₑ': 'e', 'ᵢ': 'i', 'ⱼ': 'j', 'ₖ': 'k', 'ₙ': 'n', 'ₜ': 't',
};

/** Combining accent → command. */
export const ACCENT: Record<string, string> = {
  '\u0302': '\\hat', '\u0303': '\\tilde', '\u0304': '\\bar', '\u0305': '\\bar', '\u0307': '\\dot',
  '\u0308': '\\ddot', '\u20d7': '\\vec', '\u0301': '\\acute', '\u0300': '\\grave', '\u0306': '\\breve',
  '\u030c': '\\check',
};

// Letterlike symbols that fill the holes in the Unicode math alphabets.
const LETTERLIKE: Record<string, string> = {
  ℋ: '\\mathcal{H}', ℰ: '\\mathcal{E}', ℱ: '\\mathcal{F}', ℒ: '\\mathcal{L}', ℳ: '\\mathcal{M}',
  ℛ: '\\mathcal{R}', ℬ: '\\mathcal{B}', ℐ: '\\mathcal{I}',
  ℝ: '\\mathbb{R}', ℕ: '\\mathbb{N}', ℤ: '\\mathbb{Z}', ℚ: '\\mathbb{Q}', ℂ: '\\mathbb{C}', ℙ: '\\mathbb{P}',
  ℍ: '\\mathbb{H}', ℌ: '\\mathfrak{H}', ℑ: '\\mathfrak{I}', ℜ: '\\mathfrak{R}', ℨ: '\\mathfrak{Z}', ℭ: '\\mathfrak{C}',
  ℎ: 'h',
};

/** First code point of each run of the Mathematical Alphanumeric block → font command ('' = plain italic). */
const ALPHABETS: [number, string][] = [
  [0x1d400, '\\mathbf'], [0x1d434, ''], [0x1d468, '\\boldsymbol'], [0x1d49c, '\\mathcal'], [0x1d4d0, '\\mathcal'],
  [0x1d504, '\\mathfrak'], [0x1d538, '\\mathbb'], [0x1d56c, '\\mathfrak'], [0x1d5a0, '\\mathsf'], [0x1d670, '\\mathtt'],
  [0x1d6a4, ''], [0x1d6a8, '\\boldsymbol'], [0x1d6e2, ''], [0x1d71c, '\\boldsymbol'], [0x1d756, '\\boldsymbol'],
  [0x1d7ce, '\\mathbf'], [0x1d7d8, '\\mathbb'], [0x1d7e2, '\\mathsf'], [0x1d7f6, '\\mathtt'],
];

/** "𝒢" → `\mathcal{G}`, "ℝ" → `\mathbb{R}`, "𝑥" → `x`; null for any other character. */
export function mathLetter(ch: string): string | null {
  if (LETTERLIKE[ch]) return LETTERLIKE[ch];
  const cp = ch.codePointAt(0) ?? 0;
  if (cp < 0x1d400 || cp > 0x1d7ff) return null;
  let font = '';
  for (const [start, cmd] of ALPHABETS) if (cp >= start) font = cmd;
  const base = ch.normalize('NFKD');
  const letter = GREEK[base] ?? base;
  return font ? `${font}{${letter}}` : letter;
}
