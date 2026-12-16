import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { sampledByChapter, sampleOf } from './sample.ts';

const names = fc.uniqueArray(fc.string({ minLength: 1 }), { minLength: 1 });

describe('a sample of a group of files', () => {
  it('takes a quarter of the names, rounded up, so one at least, of their own', () => {
    fc.assert(
      fc.property(names, (group) => {
        const sample = sampleOf(group);
        expect(sample.size).toBe(Math.ceil(group.length / 4));
        expect([...sample].every((name) => group.includes(name))).toBe(true);
      }),
    );
  });

  it('takes the same names whatever order they come in', () => {
    fc.assert(
      fc.property(names, fc.nat(), (group, seed) => {
        const [shuffled = group] = fc.sample(
          fc.shuffledSubarray(group, { minLength: group.length }),
          { seed, numRuns: 1 },
        );
        expect(sampleOf(shuffled)).toEqual(sampleOf(group));
      }),
    );
  });
});

describe("each chapter's sample of the tree's files", () => {
  it('keeps every chapter, each by its own sample, in the order the files come', () => {
    const chapters = ['02-a', '03-b', '04-c'];
    const files = chapters.flatMap((chapter, at) =>
      Array.from({ length: 1 + at * 5 }, (_, each) => ({
        name: `${chapter}/f${String(each)}.ista`,
      })),
    );
    const sampled = sampledByChapter(files);
    for (const chapter of chapters) {
      const own = files
        .filter(({ name }) => name.startsWith(`${chapter}/`))
        .map(({ name }) => name);
      expect(
        sampled.filter(({ name }) => name.startsWith(`${chapter}/`)).map(({ name }) => name),
      ).toEqual(own.filter((name) => sampleOf(own).has(name)));
    }
    expect(sampled).toEqual(files.filter((file) => sampled.includes(file)));
  });
});
