import type { AuthorBlockData, ImportAffiliation, ImportAuthor } from './types';

// The front-matter between the title and the abstract:
//   Arun Kumar¹, Balaji S.², and Priya Sharma³
//   ¹Department of CSE, ABC Institute of Technology, Chennai, India
//   Email: a@x.com, b@x.com
// or, with plain digits and a corresponding-author line:
//   N. R. Iyer1, Balaji S.2*, and M. Chen3
//   1,2 School of Computing, X Institute, Chennai, India; 3 Dept. of EE, Y University, Singapore
//   *Corresponding author: b@x.edu
// Splits it into authors and affiliations. Every value is a slice of the
// input — nothing is invented or reworded.

const SUP_DIGITS: Record<string, string> = {
  '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4', '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9',
};
const SUP_CLASS = '⁰¹²³⁴⁵⁶⁷⁸⁹';

/** Trailing affiliation marker on a name: "¹", "¹,²", "^1", "^{1,2}", "<sup>2</sup>", "*", "†". */
const NAME_MARKER = new RegExp(
  `(?:[${SUP_CLASS}]+(?:\\s*,\\s*[${SUP_CLASS}]+)*|\\^\\{?\\d+(?:\\s*,\\s*\\d+)*\\}?|<sup>[^<]*</sup>|[*†‡§]+)\\s*$`,
);
/** Plain digits glued to the end of a name: "Iyer1", "S.2", "Chen1,2". */
const PLAIN_NAME_MARKER = /([A-Za-z.])(\d{1,2}(?:\s*,\s*\d{1,2})*)$/;
/** Leading marker on an affiliation line: "¹", "¹,²", "^1", "<sup>1</sup>", "1 ", "1,2 " or "1Department". */
const AFF_MARKER = new RegExp(
  `^\\s*(?:([${SUP_CLASS}]+(?:\\s*,\\s*[${SUP_CLASS}]+)*)|\\^\\{?(\\d+(?:\\s*,\\s*\\d+)*)\\}?|<sup>([\\d,\\s]+)</sup>|(\\d{1,2}(?:\\s*,\\s*\\d{1,2})*)(?=\\s|[A-Z]))\\s*`,
);
/** "1,2 School …; 3 Department …": several marked affiliations on one line. */
const AFF_SPLIT = new RegExp(
  `\\s*;\\s*(?=[${SUP_CLASS}]|\\^|<sup>|\\d{1,2}(?:\\s*,\\s*\\d{1,2})*\\s*[A-Z])`,
);
/** "*Corresponding author: x@y.org" — the symbol says whose e-mail it is. */
const SYMBOL_EMAIL = /^\s*([*†‡§]+)\s*(?:corresponding\s+authors?|e-?mails?|contact)?\s*[:\-–—]?\s*\S*@/i;

const AFF_WORDS = /\b(?:department|dept\.?|school|faculty|division|university|universit[äé]|institute|institution|college|laborator(?:y|ies)|lab|cent(?:er|re)|academy|polytechnic|inc\.?|corp(?:oration)?\.?|ltd\.?|llc|gmbh|hospital|ministry|research)\b/i;
const DEPT_WORDS = /^(?:department|dept\.?|school|faculty|division)\b/i;
const INST_WORDS = /\b(?:university|universit[äé]|institute|institution|college|academy|polytechnic|inc\.?|corp(?:oration)?\.?|ltd\.?|llc|gmbh|hospital|ministry|laborator(?:y|ies)|cent(?:er|re))\b/i;
const UNIVERSITY = /\b(?:universit\w*|polit[eé]cni\w*|polytechnic\w*)\b/i;
/** "(Senior Member, IEEE)" after a name — the paper form has no field for it. */
const GRADE = /\s*\(\s*(?:(?:graduate|student|senior|life|associate|affiliate)\s+)*(?:member|fellow)\s*(?:,\s*[A-Z]{2,5}\s*)?\)/gi;
/** The same without brackets: "J. Smith, Senior Member, IEEE, and …". */
const BARE_GRADE = /,\s*(?:(?:graduate|student|senior|life|associate|affiliate)\s+)*(?:member|fellow)\s*,\s*(?:IEEE|ACM|IET|OSA)\b/gi;
/** "Jr.", "III": part of the name before the comma, not another author. */
const NAME_SUFFIX = /^(?:Jr|Sr)\.?$|^(?:II|III|IV)$/;
/** "(e-mail: a@x.org; ORCID: …)" at the end of an affiliation. */
const CONTACT_NOTE = /\s*\(\s*(?:e-?mails?|contact|orcid)\b[^()]*\)/gi;
/** Places whose names contain an institution word. */
const CITY_WORDS = /^(?:college (?:station|park)|university (?:park|city|heights)|research triangle)/i;
const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
const GROUP_EMAIL = /\{([^}]+)\}\s*@\s*([\w-]+(?:\.[\w-]+)+)/g;

const COUNTRIES = new Set([
  'india', 'usa', 'u.s.a.', 'us', 'united states', 'united states of america', 'uk', 'u.k.',
  'united kingdom', 'england', 'scotland', 'china', 'p.r. china', 'japan', 'korea', 'south korea',
  'republic of korea', 'germany', 'france', 'italy', 'spain', 'portugal', 'canada', 'australia',
  'new zealand', 'singapore', 'malaysia', 'indonesia', 'thailand', 'vietnam', 'taiwan', 'hong kong',
  'brazil', 'mexico', 'netherlands', 'the netherlands', 'belgium', 'switzerland', 'austria',
  'sweden', 'norway', 'denmark', 'finland', 'poland', 'greece', 'turkey', 'israel', 'iran',
  'saudi arabia', 'uae', 'united arab emirates', 'qatar', 'egypt', 'south africa', 'nigeria',
  'pakistan', 'bangladesh', 'sri lanka', 'nepal', 'ireland', 'russia',
]);

function supToDigits(s: string): string {
  return s.replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]/g, c => SUP_DIGITS[c]);
}

/** Digits named by a marker; symbols (*, †) carry no affiliation number. */
function markerKeys(marker: string): string[] {
  return (supToDigits(marker).match(/\d+/g) ?? []).map(String);
}

function extractEmails(line: string): string[] {
  const out: string[] = [];
  let rest = line.replace(GROUP_EMAIL, (_m, users: string, domain: string) => {
    for (const u of users.split(/\s*,\s*/)) if (u.trim()) out.push(`${u.trim()}@${domain}`);
    return ' ';
  });
  rest = rest.replace(/\b(?:e-?mails?|contact)\s*:/gi, ' ');
  for (const m of rest.match(EMAIL) ?? []) out.push(m.replace(/[.,;]+$/, ''));
  return out;
}

/** Lower-case letters only, accents removed: "Müller" → ["muller", "mueller"]. */
function folded(s: string): string[] {
  const strip = (t: string) => t.normalize('NFD').replace(/[^A-Za-z]/g, '').toLowerCase();
  const plainForm = s.replace(/ł/g, 'l').replace(/Ł/g, 'L').replace(/[øØ]/g, 'o').replace(/ß/g, 'ss');
  const german = plainForm.replace(/ä/gi, 'ae').replace(/ö/gi, 'oe').replace(/ü/gi, 'ue');
  return [strip(plainForm), strip(german)];
}

/** How clearly an e-mail address spells out a name (0 = not at all). */
function emailMatch(email: string, name: string): number {
  const local = email.split('@')[0].replace(/[^A-Za-z]/g, '').toLowerCase();
  const words = name.split(/[\s,]+/).filter(w => !NAME_SUFFIX.test(w));
  const has = (w: string, min: number) => folded(w).some(f => f.length >= min && local.includes(f));
  if (has(words[words.length - 1] ?? '', 3)) return 3;
  if (words.some(w => w.split('-').some(part => has(part, 4)))) return 2;
  return 0;
}

function parseNames(input: string, symbols: Map<ImportAuthor, string>): ImportAuthor[] {
  const authors: ImportAuthor[] = [];
  const line = input.replace(GRADE, '').replace(BARE_GRADE, '');
  const pieces = line.split(/\s*,\s*(?:and\s+)?|\s+and\s+|\s*&\s*/);
  for (const piece of pieces) {
    let name = piece.trim();
    const keys: string[] = [];
    let symbol = '';
    // Peel markers off the end, any mix: "S.2*", "Kumar¹†", "Chen^{1,2}".
    for (;;) {
      const m = NAME_MARKER.exec(name);
      if (m && m[0].trim()) {
        const mark = m[0].trim();
        keys.unshift(...markerKeys(mark));
        if (/^[*†‡§]+$/.test(mark)) symbol += mark;
        name = name.slice(0, m.index).trim();
        continue;
      }
      const p = PLAIN_NAME_MARKER.exec(name);
      if (p) {
        keys.unshift(...markerKeys(p[2]));
        name = name.slice(0, p.index + 1).trim();
        continue;
      }
      break;
    }
    if (!name) {
      // "Kumar¹,²" splits into "Kumar¹" and "²": the lone marker belongs to the previous name.
      const prev = authors[authors.length - 1];
      if (prev) {
        prev.affiliationKeys.push(...keys);
        if (symbol) symbols.set(prev, (symbols.get(prev) ?? '') + symbol);
      }
      continue;
    }
    const before = authors[authors.length - 1];
    if (before && NAME_SUFFIX.test(name)) {
      before.name += `, ${name}`;
      before.affiliationKeys.push(...keys);
      if (symbol) symbols.set(before, (symbols.get(before) ?? '') + symbol);
      continue;
    }
    const author: ImportAuthor = { name, email: '', affiliationKeys: keys };
    if (symbol) symbols.set(author, symbol);
    authors.push(author);
  }
  return authors;
}

function parseAffiliation(text: string, key: string): ImportAffiliation {
  const parts = text.split(/\s*,\s*/).map(p => p.trim()).filter(Boolean);
  const aff: ImportAffiliation = { key, department: '', institution: '', city: '', country: '' };
  if (!parts.length) return aff;

  // "Edge Laboratory, Pacific Bay University": the university is the institution.
  let inst = parts.findIndex(p => UNIVERSITY.test(p) && !DEPT_WORDS.test(p));
  if (inst < 0) inst = parts.findIndex(p => INST_WORDS.test(p) && !DEPT_WORDS.test(p));
  if (inst < 0) inst = parts.findIndex(p => !DEPT_WORDS.test(p));
  if (inst < 0) inst = 0;

  aff.department = parts.slice(0, inst).join(', ');
  // "Institute for X, Y Research Lab, Zurich": both belong to the institution.
  let last = inst;
  while (last + 1 < parts.length && AFF_WORDS.test(parts[last + 1]) && !CITY_WORDS.test(parts[last + 1])) last++;
  aff.institution = parts.slice(inst, last + 1).join(', ');
  const rest = parts.slice(last + 1);
  // "San Jose, CA 95112 USA": the state and postcode go with the city.
  const tail = rest[rest.length - 1]?.split(/\s+/) ?? [];
  if (tail.length > 1 && !COUNTRIES.has(tail.join(' ').toLowerCase())) {
    const at = tail.findIndex((_, i) => i > 0 && COUNTRIES.has(tail.slice(i).join(' ').toLowerCase()));
    if (at > 0) rest.splice(rest.length - 1, 1, tail.slice(0, at).join(' '), tail.slice(at).join(' '));
  }
  if (rest.length === 1) {
    if (COUNTRIES.has(rest[0].toLowerCase())) aff.country = rest[0];
    else aff.city = rest[0];
  } else if (rest.length > 1) {
    aff.country = rest[rest.length - 1];
    aff.city = rest.slice(0, -1).join(', ');
  }
  return aff;
}

function isAffiliationLine(line: string): boolean {
  return AFF_MARKER.test(line) && /[A-Za-z]{3}/.test(line.replace(AFF_MARKER, '')) || AFF_WORDS.test(line);
}

/**
 * Splits author front-matter lines (Markdown markup already removed) into
 * authors and affiliations. The first lines without an "@" or affiliation
 * wording are the author names.
 */
export function parseAuthorBlock(lines: string[]): AuthorBlockData {
  const authors: ImportAuthor[] = [];
  const affiliations: ImportAffiliation[] = [];
  const emails: string[] = [];
  /** E-mail address → the affiliation it was printed with. */
  const emailAff = new Map<string, string>();
  const symbols = new Map<ImportAuthor, string>();
  const symbolEmails: { symbol: string; email: string }[] = [];
  /** "1,2 School …" → marker 2 is another name for affiliation 1. */
  const alias: Record<string, string> = {};

  const split = lines.flatMap(l => (AFF_MARKER.test(l) && AFF_SPLIT.test(l) ? l.split(AFF_SPLIT) : [l]));

  for (const raw of split) {
    const line = raw.trim().replace(/^[-•▪◦‣]\s+/, '');
    if (!line || /^\d{1,4}$/.test(line)) continue;

    // "*Corresponding author: x@y.org"
    const sym = SYMBOL_EMAIL.exec(line);
    if (sym && authors.length) {
      for (const e of extractEmails(line)) symbolEmails.push({ symbol: sym[1], email: e });
      continue;
    }

    // A line that is only e-mail addresses (plus an "Email:" label).
    const leftover = line
      .replace(GROUP_EMAIL, '').replace(EMAIL, '')
      .replace(/\b(?:e-?mails?|contact)\s*:/gi, '')
      .replace(/[\s,;:{}()]/g, '');
    if (line.includes('@') && leftover.length < 4) {
      emails.push(...extractEmails(line));
      continue;
    }
    if (authors.length && isAffiliationLine(line)) {
      const m = AFF_MARKER.exec(line);
      const found = m ? markerKeys(m[1] ?? m[2] ?? m[3] ?? m[4] ?? '') : [];
      const key = found[0] ?? String(affiliations.length + 1);
      for (const k of found.slice(1)) alias[k] = key;
      const text = m ? line.slice(m[0].length) : line;
      // An affiliation line may end with an e-mail: "…, India (a@x.com)".
      const inline = extractEmails(text);
      emails.push(...inline);
      for (const e of inline) emailAff.set(e, key);
      let clean = text.replace(CONTACT_NOTE, '');
      for (const e of inline) clean = clean.split(e).join('');
      clean = clean.replace(/[\s(),;]+$/, '').replace(/\b(?:e-?mails?)\s*:?\s*$/i, '').trim();
      affiliations.push(parseAffiliation(clean, key));
      continue;
    }
    if (!affiliations.length) authors.push(...parseNames(line, symbols));
  }

  // E-mails flagged with a symbol go to the author carrying that symbol; the
  // rest are matched, in order, to the authors still without one.
  for (const { symbol, email } of symbolEmails) {
    const owner = authors.find(a => !a.email && (symbols.get(a) ?? '').includes(symbol));
    if (owner) owner.email = email;
    else emails.push(email);
  }
  // An address that spells out one author's name is theirs, whatever the order.
  const unplaced = emails.filter(e => {
    const free = authors.filter(a => !a.email).map(a => ({ a, score: emailMatch(e, a.name) }));
    const best = Math.max(0, ...free.map(f => f.score));
    const top = free.filter(f => f.score === best);
    if (best === 0 || top.length !== 1) return true;
    top[0].a.email = e;
    return false;
  });
  const noEmail = authors.filter(a => !a.email);
  unplaced.forEach((e, i) => { if (noEmail[i]) noEmail[i].email = e; });

  // Authors without a marker: the affiliation listing their e-mail, else one
  // affiliation for everyone, or one each in order.
  const keys = new Set(affiliations.map(a => a.key));
  authors.forEach((a, i) => {
    a.affiliationKeys = a.affiliationKeys
      .map(k => alias[k] ?? k)
      .filter((k, j, all) => keys.has(k) && all.indexOf(k) === j);
    if (a.affiliationKeys.length || !affiliations.length) return;
    const aff = affiliations.length === authors.length ? affiliations[i] : affiliations[0];
    a.affiliationKeys = [(a.email && emailAff.get(a.email)) || aff.key];
  });

  return { authors, affiliations };
}
