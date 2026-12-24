/** Beyond this many characters an equation shrinks to about 60 % to fit one column. */
export const MAX_EQUATION_WIDTH = 45;

const STACKED = /^\\(?:sum|prod|coprod|bigcup|bigcap|bigoplus|bigotimes|max|min|lim|sup|inf)$/;

/**
 * Roughly how wide a one-line equation is, in characters: a fraction is as wide
 * as its longer half, sub- and superscripts share their place and are smaller.
 * Environments (matrices, cases, aligned lines) count as their widest row.
 */
export function equationWidth(latex: string): number {
  let i = 0;

  const group = (): number => {
    while (latex[i] === ' ') i++;
    if (latex[i] !== '{') return token();
    i++;
    const w = run('}');
    i++;
    return w;
  };

  /** Consecutive _{…}^{…} after a symbol. */
  const scripts = (): number => {
    let w = 0;
    for (;;) {
      let j = i;
      while (latex[j] === ' ') j++;
      if (latex[j] !== '_' && latex[j] !== '^') return w * 0.65;
      i = j + 1;
      w = Math.max(w, group());
    }
  };

  const token = (): number => {
    const c = latex[i];
    if (c === undefined) return 0;
    if (c === '{') return group();
    if (c === '_' || c === '^') return scripts();
    if (c !== '\\') { i++; return c === ' ' || c === '&' ? 0 : 1; }
    const name = /^\\(?:[A-Za-z]+|[^A-Za-z])/.exec(latex.slice(i))?.[0] ?? '\\';
    i += name.length;
    if (/^\\[dt]?frac$/.test(name)) { const num = group(); return Math.max(num, group()); }
    if (/^\\(?:under|over)brace$/.test(name)) { const w = group(); return Math.max(w, scripts()); }
    if (/^\\(?:under|over)set$/.test(name)) { const label = group(); return Math.max(label * 0.65, group()); }
    if (/^\\(?:math[a-z]+|boldsymbol|text|operatorname|hat|bar|tilde|dot|ddot|vec|overline|underline|widehat|widetilde)$/.test(name)) return group();
    if (name === '\\sqrt') return 1 + group();
    if (name === '\\quad') return 2;
    if (/^\\(?:left|right|[,;:!\s])$/.test(name)) return 0;
    if (name === '\\begin') { group(); return environment(); }
    if (STACKED.test(name)) return Math.max(name.length > 4 ? 1.5 : name.length - 1, scripts());
    return 1;
  };

  const environment = (): number => {
    let widest = 0;
    let row = 0;
    while (i < latex.length && !latex.startsWith('\\end', i)) {
      if (latex.startsWith('\\\\', i)) { i += 2; widest = Math.max(widest, row); row = 0; continue; }
      if (latex[i] === '&') row += 1;
      row += token();
    }
    i += 4;
    group();
    return Math.max(widest, row) + 1;
  };

  const run = (close: string): number => {
    let w = 0;
    while (i < latex.length && latex[i] !== close) w += token();
    return w;
  };

  return run('');
}
