import type { ReferenceEntry } from '@/types/paper-form';

/**
 * What one detected block of a pasted draft will become in the form.
 * `heading` is a top-level section; `subheading` maps to a ContentItem of
 * kind 'subsection'; `authors` is the front-matter between title and
 * abstract, parsed into authors and affiliations for the Authors tab;
 * `ignore` blocks (page numbers, running headers, placeholder notes, the
 * "References" heading itself) are shown in review but dropped on apply.
 */
export type ImportBlockType =
  | 'title' | 'authors' | 'abstract' | 'keywords'
  | 'heading'
  | 'subheading'
  | 'paragraph' | 'list' | 'equation' | 'figure' | 'table'
  | 'reference'
  | 'ignore';

export type Confidence = 'high' | 'low';

export type ReferenceFields = Omit<ReferenceEntry, 'id'>;

export interface ImportAuthor {
  name: string;
  email: string;
  /** Keys of ImportAffiliation entries ("1", "2", …). */
  affiliationKeys: string[];
}

export interface ImportAffiliation {
  /** The marker used in the draft ("1" for "¹"), or its position. */
  key: string;
  department: string;
  institution: string;
  city: string;
  country: string;
}

export interface AuthorBlockData {
  authors: ImportAuthor[];
  affiliations: ImportAffiliation[];
}

export interface ImportBlock {
  id: string;
  type: ImportBlockType;
  /** Exact source slice (after line-ending normalisation). Never modified. */
  raw: string;
  /** `raw` minus the allowed transformations only (marker removal, whitespace). */
  text: string;
  confidence: Confidence;
  /** Which rule fired — shown on low-confidence cards. */
  reason: string;
  level?: 2 | 3;
  listStyle?: 'bullet' | 'numbered';
  items?: string[];
  latex?: string;
  caption?: string;
  rows?: string[][];
  ref?: ReferenceFields;
  /** authors only: the parsed authors and affiliations. */
  authorData?: AuthorBlockData;
}

export type ImportMode = 'replace' | 'append';

export const BLOCK_TYPE_LABEL: Record<ImportBlockType, string> = {
  title: 'Title',
  authors: 'Authors',
  abstract: 'Abstract',
  keywords: 'Keywords',
  heading: 'Section heading',
  subheading: 'Sub-heading',
  paragraph: 'Paragraph',
  list: 'List',
  equation: 'Equation',
  figure: 'Figure caption',
  table: 'Table',
  reference: 'Reference',
  ignore: 'Ignore',
};

export const BLOCK_TYPES = Object.keys(BLOCK_TYPE_LABEL) as ImportBlockType[];
