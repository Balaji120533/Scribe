import { describe, expect, it } from 'vitest';
import { parseReference } from '../parseReference';
import type { ReferenceFields } from '../types';

const CASES: { name: string; input: string; expected: Partial<ReferenceFields>; ok?: boolean }[] = [
  {
    name: 'IEEE journal with doi',
    input: '[1] A. Smith and B. Jones, "Cyber-physical security of the smart grid," IEEE Trans. Smart Grid, vol. 10, no. 2, pp. 1234–1245, Mar. 2019, doi: 10.1109/TSG.2019.1234567.',
    expected: {
      authors: 'A. Smith, B. Jones',
      title: 'Cyber-physical security of the smart grid',
      venue: 'IEEE Trans. Smart Grid',
      year: '2019',
      doi: '10.1109/TSG.2019.1234567',
    },
  },
  {
    name: 'IEEE conference, Oxford comma "and"',
    input: '[2] K. He, X. Zhang, S. Ren, and J. Sun, "Deep residual learning for image recognition," in Proc. IEEE Conf. Comput. Vis. Pattern Recognit. (CVPR), 2016, pp. 770–778.',
    expected: {
      authors: 'K. He, X. Zhang, S. Ren, J. Sun',
      title: 'Deep residual learning for image recognition',
      venue: 'Proc. IEEE Conf. Comput. Vis. Pattern Recognit. (CVPR)',
      year: '2016',
    },
  },
  {
    name: 'year inside the venue name',
    input: '[3] L. Chen, "Sparse attention," in Proc. 2021 IEEE Int. Conf. Robot. Autom., 2021, pp. 1–7.',
    expected: { venue: 'Proc. 2021 IEEE Int. Conf. Robot. Autom.', year: '2021' },
  },
  {
    name: 'arXiv id is not taken as the year',
    input: '[4] J. Devlin, M.-W. Chang, K. Lee, and K. Toutanova, "BERT: Pre-training of deep bidirectional transformers for language understanding," arXiv:1810.04805, 2018.',
    expected: { venue: 'arXiv:1810.04805', year: '2018', title: 'BERT: Pre-training of deep bidirectional transformers for language understanding' },
  },
  {
    name: 'online reference with URL',
    input: '[5] P. Kairouz et al., "Advances and open problems in federated learning," Found. Trends Mach. Learn., vol. 14, pp. 1–210, 2021. [Online]. Available: https://arxiv.org/abs/1912.04977',
    expected: {
      authors: 'P. Kairouz et al.',
      venue: 'Found. Trends Mach. Learn.',
      year: '2021',
      url: 'https://arxiv.org/abs/1912.04977',
    },
  },
  {
    name: 'curly quotes and month before year',
    input: '[6] C. Wang, “Privacy risks of centralised telemetry,” in Proc. IEEE SmartGridComm, Oct. 2020, pp. 1–6.',
    expected: { title: 'Privacy risks of centralised telemetry', venue: 'Proc. IEEE SmartGridComm', year: '2020' },
  },
  {
    name: '"n." label and technical report',
    input: '1. D. Schrank, B. Eisele, and T. Lomax, "Urban mobility report," Texas A&M Transp. Inst., College Station, TX, USA, Tech. Rep., 2019.',
    expected: {
      authors: 'D. Schrank, B. Eisele, T. Lomax',
      venue: 'Texas A&M Transp. Inst., College Station, TX, USA, Tech. Rep.',
      year: '2019',
    },
  },
  {
    name: 'book-style IEEE reference without a year after the title',
    input: '[8] S. Haykin, "Neural Networks," Prentice Hall.',
    expected: { title: 'Neural Networks', venue: 'Prentice Hall', year: '' },
    ok: false,
  },
  {
    name: 'APA journal',
    input: 'Rayner, K. (1998). Eye movements in reading and information processing: 20 years of research. Psychological Bulletin, 124(3), 372–422.',
    expected: {
      authors: 'Rayner, K.',
      year: '1998',
      title: 'Eye movements in reading and information processing: 20 years of research',
      venue: 'Psychological Bulletin, 124(3), 372–422',
    },
  },
  {
    name: 'APA with doi URL',
    input: 'LeCun, Y., Bengio, Y., & Hinton, G. (2015). Deep learning. Nature, 521(7553), 436–444. https://doi.org/10.1038/nature14539',
    expected: {
      authors: 'LeCun, Y., Bengio, Y., & Hinton, G.',
      year: '2015',
      title: 'Deep learning',
      venue: 'Nature, 521(7553), 436–444',
      doi: '10.1038/nature14539',
      url: 'https://doi.org/10.1038/nature14539',
    },
  },
  {
    name: 'APA title ending in a question mark',
    input: 'Doe, J. (2020). Is attention all you need? Journal of Things, 3, 1–9.',
    expected: { title: 'Is attention all you need?', venue: 'Journal of Things, 3, 1–9', year: '2020' },
  },
  {
    name: 'unparseable string falls back to title',
    input: '[12] Some notes from a workshop handout',
    expected: { title: 'Some notes from a workshop handout', authors: '', year: '' },
    ok: false,
  },
];

describe('parseReference', () => {
  it.each(CASES)('$name', ({ input, expected, ok = true }) => {
    const parsed = parseReference(input);
    expect(parsed.ref).toMatchObject(expected);
    expect(parsed.ok).toBe(ok);
  });

  it('has at least 10 real-world cases', () => {
    expect(CASES.length).toBeGreaterThanOrEqual(10);
  });
});

describe('parseReference — books, standards and preprints', () => {
  it.each([
    ['[5] D. P. Bertsekas, Dynamic Programming and Optimal Control, 4th ed., vol. 1. Belmont, MA, USA: Athena Scientific, 2017.',
      { authors: 'D. P. Bertsekas', title: 'Dynamic Programming and Optimal Control', venue: '4th ed., vol. 1. Belmont, MA, USA: Athena Scientific', year: '2017' }],
    ['[16] K. Zhou, J. C. Doyle, and K. Glover, Robust and Optimal Control. Upper Saddle River, NJ, USA: Prentice-Hall, 1996.',
      { authors: 'K. Zhou, J. C. Doyle, K. Glover', title: 'Robust and Optimal Control', venue: 'Upper Saddle River, NJ, USA: Prentice-Hall', year: '1996' }],
    ['[8] IEEE Standard for Information Technology—Part 11: Wireless LAN, IEEE Std 802.11ax-2021, May 2021.',
      { authors: '', title: 'IEEE Standard for Information Technology—Part 11: Wireless LAN', venue: 'IEEE Std 802.11ax-2021', year: '2021' }],
  ])('%s', (input, expected) => {
    const p = parseReference(input);
    expect(p).toMatchObject({ ok: true, check: true });
    expect(p.ref).toMatchObject(expected);
  });

  it('uses the arXiv number as the venue when there is no other', () => {
    expect(parseReference('[7] S. Müller, "A title," 2026, arXiv:2603.09999 [cs.LG]. (synthetic preprint)').ref)
      .toMatchObject({ title: 'A title', venue: 'arXiv:2603.09999 [cs.LG]', year: '2026' });
  });
});
