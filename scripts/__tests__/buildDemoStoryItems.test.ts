import { describe, expect, it } from 'vitest';
import { buildDemoStoryItems } from '../buildDemoStoryItems.js';

describe('buildDemoStoryItems', () => {
  it('builds the same four items on each run', () => {
    const items = buildDemoStoryItems();

    expect(buildDemoStoryItems()).toEqual(items);
    expect(items).toHaveLength(4);

    /*
    Example:
      [
        { pk: 'STORY#S1', sk: 'META', ... },
        { pk: 'STORY#S1', sk: 'CHAPTER#A', ... },
        { pk: 'STORY#S1', sk: 'CHAPTER#B', ... },
        { pk: 'STORY#S1', sk: 'CHAPTER#C', ... },
      ]
    */
    expect(new Set(items.map((item) => item.pk)).size).toBe(1);
    expect(new Set(items.map((item) => item.sk)).size).toBe(4);
  });

  it('links two distinct children to the root chapter', () => {
    /*
    Example:
      story = {
        rootChapterId: 'A', ...
      }

      root = {
        chapterId: 'A', parentChapterId: null, depth: 0, ...
      }

      children = [
        { chapterId: 'B', parentChapterId: 'A', depth: 1, ... },
        { chapterId: 'C', parentChapterId: 'A', depth: 1, ... },
      ]
    */
    const [story, root, ...children] = buildDemoStoryItems();

    expect(story.rootChapterId).toBe(root.chapterId);
    expect(root.parentChapterId).toBeNull();
    expect(root.depth).toBe(0);

    expect(children).toHaveLength(2);
    expect(children[0].chapterId).not.toBe(children[1].chapterId);

    for (const child of children) {
      expect(child.parentChapterId).toBe(root.chapterId);
      expect(child.depth).toBe(1);
    }
  });

  it('assigns index keys only to the expected items', () => {
    const items = buildDemoStoryItems();
    const [story, , ...children] = items;

    function itemsWith(key: string) {
      return items.filter((item) => key in item);
    }

    /*
    Example (simplified UUIDs):
      [
        {
          pk: 'STORY#S1',
          sk: 'META',
          feedPk: 'FEED#GLOBAL',
          feedSk: '2026-12-01T10:00:00.000Z#S1',
          authorPk: 'AUTHOR#U1',
          authorSk: '2026-12-01T10:00:00.000Z#S1',
          ...
        },
        {
          pk: 'STORY#S1',
          sk: 'CHAPTER#A',
          ...
        },
        {
          pk: 'STORY#S1',
          sk: 'CHAPTER#B',
          parentPk: 'PARENT#S1#A',
          parentSk: '2026-12-01T11:00:00.000Z#B',
          ...
        },
        {
          pk: 'STORY#S1',
          sk: 'CHAPTER#C',
          parentPk: 'PARENT#S1#A',
          parentSk: '2026-12-01T12:00:00.000Z#C',
          ...
        },
      ]
    */
    expect(itemsWith('feedPk')).toEqual([story]);
    expect(itemsWith('feedSk')).toEqual([story]);

    expect(itemsWith('authorPk')).toEqual([story]);
    expect(itemsWith('authorSk')).toEqual([story]);

    expect(itemsWith('parentPk')).toEqual(children);
    expect(itemsWith('parentSk')).toEqual(children);
  });
});
