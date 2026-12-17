import { describe, expect, it } from 'vitest';
import { gsiKeys, tableKeys } from '../keyBuilders.js';

const date = new Date('2026-12-13T11:00:00+01:00');
const utcTimestamp = '2026-12-13T10:00:00.000Z';

describe('tableKeys', () => {
  it('keeps a story and its chapters in the same partition', () => {
    expect(tableKeys.story('S1')).toEqual({
      pk: 'STORY#S1',
      sk: 'META',
    });
    expect(tableKeys.chapter('S1', 'A')).toEqual({
      pk: 'STORY#S1',
      sk: 'CHAPTER#A',
    });
  });

  it.each([
    { pk: 'JOB#J1', sk: 'META', build: () => tableKeys.job('J1') },
    {
      pk: 'USER#U1',
      sk: 'REQ#R1',
      build: () => tableKeys.requestRecord('U1', 'R1'),
    },
    { pk: 'OUTBOX#E1', sk: 'EVENT', build: () => tableKeys.outbox('E1') },
  ])('builds the key $pk / $sk', ({ pk, sk, build }) => {
    expect(build()).toEqual({ pk, sk });
  });

  it.each([
    { time: '2026-12-14T00:59:59.999+01:00', day: '2026-12-13' },
    { time: '2026-12-14T01:00:00.000+01:00', day: '2026-12-14' },
  ])('uses the UTC day $day for both quotas at $time', ({ time, day }) => {
    expect(tableKeys.quota('U1', new Date(time))).toEqual({
      user: { pk: 'QUOTA#U1', sk: `DAY#${day}` },
      global: { pk: 'QUOTA#GLOBAL', sk: `DAY#${day}` },
    });
  });
});

describe('gsiKeys', () => {
  it.each([
    {
      index: 'AuthorIndex',
      build: () => gsiKeys.author('U1', 'S1', date),
      expected: { authorPk: 'AUTHOR#U1', authorSk: `${utcTimestamp}#S1` },
    },
    {
      index: 'FeedIndex',
      build: () => gsiKeys.feed('S1', date),
      expected: { feedPk: 'FEED#GLOBAL', feedSk: `${utcTimestamp}#S1` },
    },
    {
      index: 'JobOwnerIndex',
      build: () => gsiKeys.jobOwner('U1', 'J1', date),
      expected: { jobOwnerPk: 'OWNER#U1', jobOwnerSk: `${utcTimestamp}#J1` },
    },
  ])('builds the keys for $index', ({ build, expected }) => {
    expect(build()).toEqual(expected);
  });

  it('keeps children of different parents in separate partitions', () => {
    expect(gsiKeys.parent('S1', 'A', 'B', date)).toEqual({
      parentPk: 'PARENT#S1#A',
      parentSk: `${utcTimestamp}#B`,
    });
    expect(gsiKeys.parent('S1', 'B', 'C', date)).toEqual({
      parentPk: 'PARENT#S1#B',
      parentSk: `${utcTimestamp}#C`,
    });
  });
});
