import { describe, expect, it } from 'vitest';
import { downloadFileName } from '../downloadName';

describe('downloadFileName', () => {
  it.each([
    ['Smart Campus: An IoT-Based Energy System', 'docx', 'Smart Campus An IoT-Based Energy System.docx'],
    ['A/B "testing" <fast> | ok?', 'pdf', 'A B testing fast ok.pdf'],
    ['  Many   spaces  ', 'pdf', 'Many spaces.pdf'],
    ['Ends with dots...', 'docx', 'Ends with dots.docx'],
    ['.hidden', 'docx', 'hidden.docx'],
    ['Édge Intelligence — für Gebäude', 'docx', 'Édge Intelligence — für Gebäude.docx'],
    ['', 'docx', 'IEEE paper.docx'],
    ['  ?:* ', 'pdf', 'IEEE paper.pdf'],
    ['NUL', 'docx', 'NUL_.docx'],
    ['line\nbreak\ttab', 'docx', 'line break tab.docx'],
  ])('%j → %s', (title, ext, expected) => {
    expect(downloadFileName(title, ext)).toBe(expected);
  });

  it('caps long titles at 100 characters', () => {
    const name = downloadFileName('x'.repeat(300), 'docx');
    expect(name).toBe('x'.repeat(100) + '.docx');
  });
});
