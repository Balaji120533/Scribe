import { describe, expect, it } from 'vitest';
import { parseAuthorBlock } from '../parseAuthors';

describe('parseAuthorBlock', () => {
  it('membership grades, name suffixes, and authors matched to affiliations by e-mail', () => {
    const r = parseAuthorBlock([
      'Elena Rossi-Bianchi*,† (Senior Member, IEEE), Sébastien Müller-Kowalski, Jr. (Graduate Student Member, IEEE), Mei-Ling Chen, III† (Fellow, IEEE), and K. Wójcik, Member, IEEE',
      '¹ Department of ECE, Politecnico di Torino, 10129 Turin, Italy (e-mail: k.wojcik@polito.it; e.rossi-bianchi@polito.it; ORCID: 0000-0002-1825-0097)',
      '² Institute for Resilient Systems, ETH-Style Research Lab, 8092 Zurich, Switzerland (e-mail: s.mueller@example.ch)',
      '³ Edge Intelligence Laboratory, Pacific Bay University, San Jose, CA 95112 USA (e-mail: ml.chen@example.edu)',
    ]);
    expect(r.authors.map(a => [a.name, a.email, a.affiliationKeys])).toEqual([
      ['Elena Rossi-Bianchi', 'e.rossi-bianchi@polito.it', ['1']],
      ['Sébastien Müller-Kowalski, Jr.', 's.mueller@example.ch', ['2']],
      ['Mei-Ling Chen, III', 'ml.chen@example.edu', ['3']],
      ['K. Wójcik', 'k.wojcik@polito.it', ['1']],
    ]);
    expect(r.affiliations.map(a => [a.department, a.institution, a.city, a.country])).toEqual([
      ['Department of ECE', 'Politecnico di Torino', '10129 Turin', 'Italy'],
      ['', 'Institute for Resilient Systems, ETH-Style Research Lab', '8092 Zurich', 'Switzerland'],
      ['Edge Intelligence Laboratory', 'Pacific Bay University', 'San Jose, CA 95112', 'USA'],
    ]);
  });

  it('superscript markers map authors to numbered affiliations', () => {
    const r = parseAuthorBlock([
      'Arun Kumar¹, Balaji S.², and Priya Sharma¹,²',
      '¹Department of CSE, ABC Institute of Technology, Chennai, India',
      '²XYZ University, Bengaluru, Karnataka, India',
    ]);
    expect(r.authors.map(a => [a.name, a.affiliationKeys])).toEqual([
      ['Arun Kumar', ['1']], ['Balaji S.', ['2']], ['Priya Sharma', ['1', '2']],
    ]);
    expect(r.affiliations[1]).toEqual({
      key: '2', department: '', institution: 'XYZ University', city: 'Bengaluru, Karnataka', country: 'India',
    });
  });

  it('caret and <sup> markers', () => {
    const r = parseAuthorBlock(['A. One^1, B. Two<sup>2</sup>', '^1 MIT, USA', '<sup>2</sup>ETH Zurich, Switzerland']);
    expect(r.authors.map(a => [a.name, a.affiliationKeys])).toEqual([['A. One', ['1']], ['B. Two', ['2']]]);
    expect(r.affiliations.map(a => [a.institution, a.country])).toEqual([['MIT', 'USA'], ['ETH Zurich', 'Switzerland']]);
  });

  it('no markers and one affiliation: everyone shares it', () => {
    const r = parseAuthorBlock(['J. Doe and A. Roe', 'Institute of Technology, Pune']);
    expect(r.authors.map(a => a.affiliationKeys)).toEqual([['1'], ['1']]);
    expect(r.affiliations[0]).toMatchObject({ institution: 'Institute of Technology', city: 'Pune', country: '' });
  });

  it('no markers and one affiliation per author: matched in order', () => {
    const r = parseAuthorBlock(['A. One, B. Two', 'Stanford University, USA', 'University of Tokyo, Japan']);
    expect(r.authors.map(a => a.affiliationKeys)).toEqual([['1'], ['2']]);
  });

  it('e-mails: an Email: line, {a, b}@domain groups, and an address at the end of an affiliation', () => {
    expect(parseAuthorBlock(['A. One, B. Two', 'Anna University, India', 'Email: one@x.org, two@x.org'])
      .authors.map(a => a.email)).toEqual(['one@x.org', 'two@x.org']);
    expect(parseAuthorBlock(['A. One and B. Two', 'Anna University, India', '{one, two}@annauniv.edu'])
      .authors.map(a => a.email)).toEqual(['one@annauniv.edu', 'two@annauniv.edu']);
    const r = parseAuthorBlock(['A. One', 'Dept. of EE, Anna University, Chennai, India (one@x.org)']);
    expect(r.authors[0].email).toBe('one@x.org');
    expect(r.affiliations[0]).toMatchObject({ department: 'Dept. of EE', institution: 'Anna University', country: 'India' });
  });

  it('returns nothing when there are no names', () => {
    expect(parseAuthorBlock([])).toEqual({ authors: [], affiliations: [] });
  });
});

describe('parseAuthorBlock — plain digits and corresponding author', () => {
  it('reads "Name1", "Name2*", a ";"-separated affiliation line and a "*Corresponding author" e-mail', () => {
    const d = parseAuthorBlock([
      'A. One1, B. Two2*, and C. Three3',
      '1,2 School of Computing, X Institute of Technology, Chennai, India; 3 Department of Physics, Y University, Japan',
      '*Corresponding author: two@x.edu',
    ]);
    expect(d.authors.map(a => [a.name, a.email, a.affiliationKeys])).toEqual([
      ['A. One', '', ['1']],
      ['B. Two', 'two@x.edu', ['1']],
      ['C. Three', '', ['3']],
    ]);
    expect(d.affiliations.map(a => [a.key, a.institution, a.country])).toEqual([
      ['1', 'X Institute of Technology', 'India'],
      ['3', 'Y University', 'Japan'],
    ]);
  });
  it('does not treat digits inside a name line as markers when separated by a space', () => {
    const d = parseAuthorBlock(['Unit 7 Team', 'X University, India']);
    expect(d.authors.map(a => a.name)).toEqual(['Unit 7 Team']);
  });
});
