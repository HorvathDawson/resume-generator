import { describe, expect, it } from 'vitest';
import { blankDocument } from '../../model/defaults';
import { libraryFromDocs, mergeLibraries } from '../library';
import type { Library } from '../library';

const [a, b, c] = ['A', 'B', 'C'].map((title) => ({ ...blankDocument(), title }));
const base = libraryFromDocs('Mine', [a, b]);
const [pathA, pathB] = Object.keys(base.files);
const edit = (lib: Library, path: string, title: string): Library => ({ ...lib, files: { ...lib.files, [path]: { ...lib.files[path], title } } });
const titles = (lib: Library) => Object.values(lib.files).map((d) => d.title).sort();

describe('merging two tabs', () => {
  it('keeps edits to different resumes', () => {
    expect(titles(mergeLibraries(base, edit(base, pathA, 'A1'), edit(base, pathB, 'B2')))).toEqual(['A1', 'B2']);
  });
  it('prefers this tab when both edited the same resume', () => {
    expect(titles(mergeLibraries(base, edit(base, pathA, 'mine'), edit(base, pathA, 'theirs')))).toEqual(['B', 'mine']);
  });
  it('takes in resumes the other tab added or deleted, but not deletions of edited ones', () => {
    const theirs: Library = { ...base, files: { [pathA]: a, 'resumes/c.resume.json': c } };
    expect(titles(mergeLibraries(base, base, theirs))).toEqual(['A', 'C']);
    expect(titles(mergeLibraries(base, edit(base, pathB, 'B1'), theirs))).toEqual(['A', 'B1', 'C']);
  });
  it('keeps this tab’s own additions and deletions', () => {
    const mine: Library = { ...base, files: { [pathB]: b, 'resumes/c.resume.json': c } };
    expect(titles(mergeLibraries(base, mine, base))).toEqual(['B', 'C']);
  });
});
