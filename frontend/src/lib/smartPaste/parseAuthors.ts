import type { AuthorBlockData, ImportAffiliation, ImportAuthor } from './types';

// The front-matter between the title and the abstract:
//   Arun Kumar¹, Balaji S.², and Priya Sharma³
//   ¹Department of CSE, ABC Institute of Technology, Chennai, India
//   Email: a@x.com, b@x.com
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
/** Leading marker on an affiliation line: "¹", "^1", "<sup>1</sup>", "1 " or "1Department". */
const AFF_MARKER = new RegExp(`^\\s*(?:([${SUP_CLASS}]+)|\\^\\{?(\\d+)\\}?|<sup>(\\d+)</sup>|(\\d{1,2})(?=\\s|[A-Z]))\\s*`);

const AFF_WORDS = /\b(?:department|dept\.?|school|faculty|division|university|universit[äé]|institute|institution|college|laborator(?:y|ies)|lab|cent(?:er|re)|academy|polytechnic|inc\.?|corp(?:oration)?\.?|ltd\.?|llc|gmbh|hospital|ministry|research)\b/i;
const DEPT_WORDS = /^(?:department|dept\.?|school|faculty|division)\b/i;
const INST_WORDS = /\b(?:university|universit[äé]|institute|institution|college|academy|polytechnic|inc\.?|corp(?:oration)?\.?|ltd\.?|llc|gmbh|hospital|ministry|laborator(?:y|ies)|cent(?:er|re))\b/i;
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

function parseNames(line: string): ImportAuthor[] {
  const authors: ImportAuthor[] = [];
  const pieces = line.split(/\s*,\s*(?:and\s+)?|\s+and\s+|\s*&\s*/);
  for (const piece of pieces) {
    let name = piece.trim();
    const keys: string[] = [];
    let m: RegExpExecArray | null;
    while ((m = NAME_MARKER.exec(name)) !== null && m[0].trim()) {
      keys.unshift(...markerKeys(m[0]));
      name = name.slice(0, m.index).trim();
    }
    if (!name) {
      // "Kumar¹,²" splits into "Kumar¹" and "²": the lone marker belongs to the previous name.
      if (keys.length && authors.length) authors[authors.length - 1].affiliationKeys.push(...keys);
      continue;
    }
    authors.push({ name, email: '', affiliationKeys: keys });
  }
  return authors;
}

function parseAffiliation(text: string, key: string): ImportAffiliation {
  const parts = text.split(/\s*,\s*/).map(p => p.trim()).filter(Boolean);
  const aff: ImportAffiliation = { key, department: '', institution: '', city: '', country: '' };
  if (!parts.length) return aff;

  let inst = parts.findIndex(p => INST_WORDS.test(p) && !DEPT_WORDS.test(p));
  if (inst < 0) inst = parts.findIndex(p => !DEPT_WORDS.test(p));
  if (inst < 0) inst = 0;

  aff.department = parts.slice(0, inst).join(', ');
  aff.institution = parts[inst];
  const rest = parts.slice(inst + 1);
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

  for (const raw of lines) {
    const line = raw.trim();
    if (!line || /^\d{1,4}$/.test(line)) continue;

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
      const key = m ? (supToDigits(m[1] ?? '') || m[2] || m[3] || m[4]) : String(affiliations.length + 1);
      const text = m ? line.slice(m[0].length) : line;
      // An affiliation line may end with an e-mail: "…, India (a@x.com)".
      const found = extractEmails(text);
      emails.push(...found);
      let clean = text;
      for (const e of found) clean = clean.split(e).join('');
      clean = clean.replace(/[\s(),;]+$/, '').replace(/\b(?:e-?mails?)\s*:?\s*$/i, '').trim();
      affiliations.push(parseAffiliation(clean, key));
      continue;
    }
    if (!affiliations.length) authors.push(...parseNames(line));
  }

  // E-mails are matched to authors in order.
  emails.forEach((e, i) => { if (authors[i]) authors[i].email = e; });

  // Authors without a marker: one affiliation for everyone, or one each in order.
  const keys = new Set(affiliations.map(a => a.key));
  authors.forEach((a, i) => {
    a.affiliationKeys = a.affiliationKeys.filter(k => keys.has(k));
    if (a.affiliationKeys.length || !affiliations.length) return;
    const aff = affiliations.length === authors.length ? affiliations[i] : affiliations[0];
    a.affiliationKeys = [aff.key];
  });

  return { authors, affiliations };
}
