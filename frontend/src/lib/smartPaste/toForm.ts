import type {
  AffiliationEntry, AuthorEntry, ContentItem, PaperForm, ReferenceEntry, SectionEntry,
} from '@/types/paper-form';
import { uid } from '@/types/paper-form';
import { convertCitations } from './citations';
import { EMPTY_GRID } from './derive';
import type { ImportBlock, ImportMode } from './types';

export interface ImportSummary {
  authors: number;
  sections: number;
  /** Content blocks placed into sections (paragraphs, lists, figures, …). */
  blocks: number;
  references: number;
  figuresNeedingImages: number;
  /** Amount added to every citation number (append mode); 0 when unchanged. */
  citationOffset: number;
}

/** A table with more columns than this is unreadable in one column, so it spans both. */
const WIDE_COLUMNS = 6;

const blankParagraph = (): ContentItem => ({ id: uid(), kind: 'paragraph', text: '' });

/** True when the form has no user content yet (fresh paper). */
export function isFormEmpty(form: PaperForm): boolean {
  return !form.title.trim()
    && !form.abstract.trim()
    && form.references.length === 0
    && form.sections.every(s => s.content.every(i => i.kind === 'paragraph' && !i.text.trim()));
}

function citationPlan(blocks: ImportBlock[], current: PaperForm, mode: ImportMode) {
  const newRefs = blocks.filter(b => b.type === 'reference').length;
  if (newRefs === 0) {
    // The draft has no reference list of its own, so its "[n]" can only mean
    // the paper's existing references — keep the numbers as typed.
    const existing = mode === 'append' ? current.references.length : 0;
    return { offset: 0, maxRef: existing };
  }
  return { offset: mode === 'append' ? current.references.length : 0, maxRef: newRefs };
}

/**
 * Authors blocks → form authors + affiliations. Affiliation ids are
 * renumbered "1", "2", … across all blocks; author keys follow them.
 */
export function authorsFromBlocks(blocks: ImportBlock[]): { authors: AuthorEntry[]; affiliations: AffiliationEntry[] } {
  const authors: AuthorEntry[] = [];
  const affiliations: AffiliationEntry[] = [];
  for (const b of blocks) {
    if (b.type !== 'authors' || !b.authorData) continue;
    const idFor = new Map<string, string>();
    for (const a of b.authorData.affiliations) {
      const id = String(affiliations.length + 1);
      idFor.set(a.key, id);
      affiliations.push({ id, department: a.department, institution: a.institution, city: a.city, country: a.country });
    }
    for (const a of b.authorData.authors) {
      authors.push({
        id: uid(),
        name: a.name,
        email: a.email,
        affiliationKeys: a.affiliationKeys.map(k => idFor.get(k)).filter((k): k is string => !!k),
      });
    }
  }
  // The Authors tab expects every author to point at an affiliation.
  if (authors.length && !affiliations.length) {
    affiliations.push({ id: '1', institution: '', department: '', city: '', country: '' });
  }
  for (const a of authors) if (!a.affiliationKeys.length) a.affiliationKeys = [affiliations[0].id];
  return { authors, affiliations };
}

const hasNamedAuthor = (form: PaperForm) => form.authors.some(a => a.name.trim());

/**
 * Detected blocks → a new PaperForm. Pure: the caller applies the result
 * with a single onChange. `ignore` blocks are dropped. Authors and
 * affiliations are replaced only when the draft has some (append mode: only
 * when the paper has no named author yet). Conference is never touched.
 */
export function toForm(blocks: ImportBlock[], current: PaperForm, mode: ImportMode): PaperForm {
  const kept = blocks.filter(b => b.type !== 'ignore');
  const plan = citationPlan(kept, current, mode);
  const cite = (s: string) => convertCitations(s, plan);

  const titles: string[] = [];
  const abstracts: string[] = [];
  const keywords: string[] = [];
  const references: ReferenceEntry[] = [];
  const sections: SectionEntry[] = [];
  let section: SectionEntry | null = null;

  const target = (): SectionEntry => {
    if (!section) {
      section = { id: uid(), heading: 'Introduction', content: [] };
      sections.push(section);
    }
    return section;
  };

  for (const b of kept) {
    switch (b.type) {
      case 'title':    if (b.text) titles.push(b.text); break;
      case 'abstract': if (b.text) abstracts.push(b.text); break;
      case 'keywords': if (b.text) keywords.push(b.text); break;

      case 'heading':
        section = { id: uid(), heading: b.text, content: [] };
        sections.push(section);
        break;

      case 'subheading':
        target().content.push({ id: uid(), kind: 'subsection', level: b.level ?? 2, text: b.text });
        break;

      case 'paragraph':
        if (b.text) target().content.push({ id: uid(), kind: 'paragraph', text: cite(b.text) });
        break;

      case 'list': {
        const items = (b.items?.length ? b.items : [b.text]).map(cite);
        target().content.push({ id: uid(), kind: 'list', style: b.listStyle ?? 'bullet', items });
        break;
      }

      case 'equation':
        target().content.push({ id: uid(), kind: 'equation', latex: b.latex ?? b.text });
        break;

      case 'figure':
        target().content.push({
          id: uid(), kind: 'figure', imageRef: '', filename: '',
          caption: cite(b.caption ?? b.text), wide: false,
        });
        break;

      case 'table': {
        const rows = b.rows?.length ? b.rows.map(r => [...r]) : EMPTY_GRID();
        target().content.push({
          id: uid(), kind: 'table', caption: cite(b.caption ?? b.text),
          rows, headerRow: rows.length >= 2, wide: rows[0].length > WIDE_COLUMNS, center: true,
        });
        break;
      }

      case 'reference':
        references.push({
          id: uid(),
          authors: b.ref?.authors ?? '',
          title: b.ref?.title ?? b.text,
          venue: b.ref?.venue ?? '',
          year: b.ref?.year ?? '',
          doi: b.ref?.doi ?? '',
          url: b.ref?.url ?? '',
        });
        break;
    }
  }

  // ContentBuilder expects every section to hold at least one item.
  for (const s of sections) if (s.content.length === 0) s.content.push(blankParagraph());

  const parsed = authorsFromBlocks(kept);
  const people = parsed.authors.length
    && (mode === 'replace' || !hasNamedAuthor(current))
    ? parsed
    : { authors: current.authors, affiliations: current.affiliations };

  const title = titles.join(' ');
  const abstract = abstracts.join(' ');
  const kw = keywords.join(', ');

  if (mode === 'replace') {
    return {
      ...current,
      ...people,
      title: title || current.title,
      abstract: abstract || current.abstract,
      keywords: kw || current.keywords,
      sections: sections.length
        ? sections
        : [{ id: uid(), heading: 'Introduction', content: [blankParagraph()] }],
      references,
    };
  }

  return {
    ...current,
    ...people,
    title: current.title.trim() ? current.title : title || current.title,
    abstract: current.abstract.trim() ? current.abstract : abstract || current.abstract,
    keywords: current.keywords.trim() ? current.keywords : kw || current.keywords,
    sections: [...current.sections, ...sections],
    references: [...current.references, ...references],
  };
}

export function summarizeImport(blocks: ImportBlock[], current: PaperForm, mode: ImportMode): ImportSummary {
  const kept = blocks.filter(b => b.type !== 'ignore');
  const contentTypes = new Set(['subheading', 'paragraph', 'list', 'equation', 'figure', 'table']);
  const hasPreHeadingContent = (() => {
    for (const b of kept) {
      if (b.type === 'heading') return false;
      if (contentTypes.has(b.type)) return true;
    }
    return false;
  })();
  const parsed = authorsFromBlocks(kept);
  return {
    authors: parsed.authors.length && (mode === 'replace' || !hasNamedAuthor(current)) ? parsed.authors.length : 0,
    sections: kept.filter(b => b.type === 'heading').length + (hasPreHeadingContent ? 1 : 0),
    blocks: kept.filter(b => contentTypes.has(b.type)).length,
    references: kept.filter(b => b.type === 'reference').length,
    figuresNeedingImages: kept.filter(b => b.type === 'figure').length,
    citationOffset: citationPlan(kept, current, mode).offset,
  };
}
