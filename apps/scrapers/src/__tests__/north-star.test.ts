import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {getDatabase, type Environment} from '@shine/database';
import {articleLinks} from '@shine/database/schema/article-links';
import {watchedMarks} from '@shine/database/schema/watched-marks';
import {movieSelections} from '@shine/database/schema/movie-selections';
import {movies} from '@shine/database/schema/movies';
import {translations} from '@shine/database/schema/translations';
import {migrate} from '@shine/database/testing';
import {describe, expect, it} from 'vitest';
import {DEFAULT_OWNER_URL_PREFIXES} from '@shine/utils';
import {
  collectMonthlyLinkCounts,
  findUnannouncedMonthlyLinks,
  formatNorthStarReport,
  markLinksAnnounced,
} from '../north-star';

const currentDirectory = path.dirname(fileURLToPath(import.meta.url));
const migrationsFolder = path.resolve(
  currentDirectory,
  '../../../../packages/database/migrations',
);

const defaultRules = {
  ownerUrlPrefixes: DEFAULT_OWNER_URL_PREFIXES,
  ownerIps: [],
};

async function createTestDatabase(): Promise<ReturnType<typeof getDatabase>> {
  const directory = await fs.mkdtemp(
    path.join(os.tmpdir(), 'shine-north-star-'),
  );
  const environment: Environment = {
    DATABASE_FILE_URL: `file:${path.join(directory, 'test.db')}`,
  };
  const database = getDatabase(environment);
  await migrate(database, {migrationsFolder});
  return database;
}

async function seedMonthlySelection(
  database: ReturnType<typeof getDatabase>,
  values: {movieUid: string; month: string; title: string},
): Promise<void> {
  await database.insert(movies).values({
    uid: values.movieUid,
    year: 2020,
    originalLanguage: 'ja',
  });
  await database.insert(translations).values({
    resourceType: 'movie_title',
    resourceUid: values.movieUid,
    languageCode: 'ja',
    content: values.title,
  });
  await database.insert(movieSelections).values({
    selectionType: 'monthly',
    selectionDate: `${values.month}-01`,
    movieId: values.movieUid,
  });
}

describe('collectMonthlyLinkCounts', () => {
  it('月替わりの映画に付いたリンクを投稿元ごとに数える', async () => {
    const database = await createTestDatabase();
    await seedMonthlySelection(database, {
      movieUid: 'movie-1',
      month: '2026-09',
      title: 'ある映画',
    });
    await database.insert(articleLinks).values([
      {
        movieUid: 'movie-1',
        url: 'https://scrapbox.io/yuta25/ある映画',
        title: '鑑賞ノート',
        submittedAt: new Date('2026-09-10T00:00:00+09:00'),
      },
      {
        movieUid: 'movie-1',
        url: 'https://example.com/review',
        title: '感想',
        submittedAt: new Date('2026-09-11T00:00:00+09:00'),
      },
      {
        movieUid: 'movie-1',
        url: 'https://example.com/local',
        title: 'テスト',
        submitterIp: '127.0.0.1',
        submittedAt: new Date('2026-09-12T00:00:00+09:00'),
      },
    ]);

    const counts = await collectMonthlyLinkCounts(database, defaultRules);

    expect(counts).toEqual([
      {
        month: '2026-09',
        movieUid: 'movie-1',
        title: 'ある映画',
        other: 1,
        owner: 1,
        test: 1,
        watched: 0,
      },
    ]);
  });

  it('前月20日の予告以降に付いた本人以外の「観た」を数える', async () => {
    const database = await createTestDatabase();
    await seedMonthlySelection(database, {
      movieUid: 'movie-1',
      month: '2026-09',
      title: 'ある映画',
    });
    await database.insert(watchedMarks).values([
      {
        movieUid: 'movie-1',
        submitterIp: '203.0.113.1',
        markedAt: new Date('2026-09-10T00:00:00+09:00'),
      },
      {
        movieUid: 'movie-1',
        submitterIp: '203.0.113.2',
        markedAt: new Date('2026-09-11T00:00:00+09:00'),
      },
      {
        movieUid: 'movie-1',
        submitterIp: '203.0.113.3',
        isOwner: true,
        markedAt: new Date('2026-09-12T00:00:00+09:00'),
      },
      {
        movieUid: 'movie-1',
        submitterIp: '203.0.113.4',
        markedAt: new Date('2026-08-19T23:59:00+09:00'),
      },
    ]);

    const counts = await collectMonthlyLinkCounts(database, defaultRules);

    expect(counts[0].watched).toBe(2);
  });

  it('本人の印が付いたリンクは URL が本人のものでなくても本人に数える', async () => {
    const database = await createTestDatabase();
    await seedMonthlySelection(database, {
      movieUid: 'movie-1',
      month: '2026-09',
      title: 'ある映画',
    });
    await database.insert(articleLinks).values({
      movieUid: 'movie-1',
      url: 'https://open.spotify.com/episode/abc',
      title: 'ポッドキャスト',
      submitterIp: '203.0.113.9',
      isOwnerSubmission: true,
      submittedAt: new Date('2026-09-14T09:24:00+09:00'),
    });

    const counts = await collectMonthlyLinkCounts(database, defaultRules);

    expect(counts[0]?.owner).toBe(1);
  });

  it('前月20日の予告より前に投稿されたリンクは数えない', async () => {
    const database = await createTestDatabase();
    await seedMonthlySelection(database, {
      movieUid: 'movie-1',
      month: '2026-09',
      title: 'ある映画',
    });
    await database.insert(articleLinks).values({
      movieUid: 'movie-1',
      url: 'https://example.com/older',
      title: '予告より前の感想',
      submittedAt: new Date('2026-08-19T23:59:00+09:00'),
    });

    const counts = await collectMonthlyLinkCounts(database, defaultRules);

    expect(counts[0]?.other).toBe(0);
  });

  it('前月20日の予告以降に投稿されたリンクは数える', async () => {
    const database = await createTestDatabase();
    await seedMonthlySelection(database, {
      movieUid: 'movie-1',
      month: '2026-09',
      title: 'ある映画',
    });
    await database.insert(articleLinks).values({
      movieUid: 'movie-1',
      url: 'https://example.com/preview',
      title: '予告を見て書いた感想',
      submittedAt: new Date('2026-08-20T00:00:00+09:00'),
    });

    const counts = await collectMonthlyLinkCounts(database, defaultRules);

    expect(counts[0]?.other).toBe(1);
  });

  it('1月の1本は前年12月20日から数える', async () => {
    const database = await createTestDatabase();
    await seedMonthlySelection(database, {
      movieUid: 'movie-1',
      month: '2027-01',
      title: 'ある映画',
    });
    await database.insert(articleLinks).values({
      movieUid: 'movie-1',
      url: 'https://example.com/december',
      title: '年末に書いた感想',
      submittedAt: new Date('2026-12-20T00:00:00+09:00'),
    });

    const counts = await collectMonthlyLinkCounts(database, defaultRules, {
      now: new Date('2027-01-05T12:00:00+09:00'),
    });

    expect(counts[0]?.other).toBe(1);
  });

  it('スパムとフラグ付きのリンクは数えない', async () => {
    const database = await createTestDatabase();
    await seedMonthlySelection(database, {
      movieUid: 'movie-1',
      month: '2026-09',
      title: 'ある映画',
    });
    await database.insert(articleLinks).values([
      {
        movieUid: 'movie-1',
        url: 'https://example.com/spam',
        title: 'スパム',
        isSpam: true,
        submittedAt: new Date('2026-09-10T00:00:00+09:00'),
      },
      {
        movieUid: 'movie-1',
        url: 'https://example.com/flagged',
        title: 'フラグ',
        isFlagged: true,
        submittedAt: new Date('2026-09-10T00:00:00+09:00'),
      },
    ]);

    const counts = await collectMonthlyLinkCounts(database, defaultRules);

    expect(counts[0]?.other).toBe(0);
  });

  it('新しい月から並べる', async () => {
    const database = await createTestDatabase();
    await seedMonthlySelection(database, {
      movieUid: 'movie-1',
      month: '2026-07',
      title: '7月の映画',
    });
    await seedMonthlySelection(database, {
      movieUid: 'movie-2',
      month: '2026-08',
      title: '8月の映画',
    });
    await seedMonthlySelection(database, {
      movieUid: 'movie-3',
      month: '2026-09',
      title: '9月の映画',
    });

    const counts = await collectMonthlyLinkCounts(database, defaultRules);

    expect(counts.map(count => count.month)).toEqual([
      '2026-09',
      '2026-08',
      '2026-07',
    ]);
  });

  it('まだ始まっていない月は除く', async () => {
    const database = await createTestDatabase();
    await seedMonthlySelection(database, {
      movieUid: 'movie-1',
      month: '2026-09',
      title: '9月の映画',
    });
    await seedMonthlySelection(database, {
      movieUid: 'movie-2',
      month: '2026-10',
      title: '10月の映画',
    });

    const counts = await collectMonthlyLinkCounts(database, defaultRules, {
      now: new Date('2026-09-05T12:00:00+09:00'),
    });

    expect(counts.map(count => count.month)).toEqual(['2026-09']);
  });

  it('soft delete された映画の月は除く', async () => {
    const database = await createTestDatabase();
    await seedMonthlySelection(database, {
      movieUid: 'movie-1',
      month: '2026-09',
      title: '消した映画',
    });
    await database
      .update(movies)
      .set({deletedAt: Math.floor(Date.now() / 1000)});

    const counts = await collectMonthlyLinkCounts(database, defaultRules);

    expect(counts).toEqual([]);
  });
});

describe('findUnannouncedMonthlyLinks', () => {
  const now = new Date('2026-09-20T12:00:00+09:00');

  it('今月の1本に付いた他人の未紹介リンクを返す', async () => {
    const database = await createTestDatabase();
    await seedMonthlySelection(database, {
      movieUid: 'movie-1',
      month: '2026-09',
      title: 'ある映画',
    });
    await database.insert(articleLinks).values([
      {
        uid: 'link-other',
        movieUid: 'movie-1',
        url: 'https://example.com/review',
        submitterIp: '203.0.113.9',
        submittedAt: new Date('2026-09-10T00:00:00+09:00'),
      },
      {
        uid: 'link-owner',
        movieUid: 'movie-1',
        url: 'https://scrapbox.io/yuta25/memo',
        submitterIp: '203.0.113.9',
        submittedAt: new Date('2026-09-11T00:00:00+09:00'),
      },
    ]);

    const found = await findUnannouncedMonthlyLinks(database, defaultRules, {
      now,
    });

    expect(found).toEqual({
      movieUid: 'movie-1',
      title: 'ある映画',
      year: 2020,
      linkUids: ['link-other'],
    });
  });

  it('本人の印が付いたリンクは紹介しない', async () => {
    const database = await createTestDatabase();
    await seedMonthlySelection(database, {
      movieUid: 'movie-1',
      month: '2026-09',
      title: 'ある映画',
    });
    await database.insert(articleLinks).values({
      uid: 'link-owner-flagged',
      movieUid: 'movie-1',
      url: 'https://open.spotify.com/episode/abc',
      submitterIp: '203.0.113.9',
      isOwnerSubmission: true,
      submittedAt: new Date('2026-09-14T09:24:00+09:00'),
    });

    expect(
      await findUnannouncedMonthlyLinks(database, defaultRules, {now}),
    ).toBeUndefined();
  });

  it('紹介済みのリンクは返さない', async () => {
    const database = await createTestDatabase();
    await seedMonthlySelection(database, {
      movieUid: 'movie-1',
      month: '2026-09',
      title: 'ある映画',
    });
    await database.insert(articleLinks).values({
      uid: 'link-announced',
      movieUid: 'movie-1',
      url: 'https://example.com/review',
      submitterIp: '203.0.113.9',
      submittedAt: new Date('2026-09-10T00:00:00+09:00'),
      announcedAt: new Date('2026-09-10T21:00:00+09:00'),
    });

    expect(
      await findUnannouncedMonthlyLinks(database, defaultRules, {now}),
    ).toBeUndefined();
  });

  it('前月20日の予告より前に貼られたリンクは返さない', async () => {
    const database = await createTestDatabase();
    await seedMonthlySelection(database, {
      movieUid: 'movie-1',
      month: '2026-09',
      title: 'ある映画',
    });
    await database.insert(articleLinks).values({
      uid: 'link-old',
      movieUid: 'movie-1',
      url: 'https://example.com/review',
      submitterIp: '203.0.113.9',
      submittedAt: new Date('2026-08-19T23:59:00+09:00'),
    });

    expect(
      await findUnannouncedMonthlyLinks(database, defaultRules, {now}),
    ).toBeUndefined();
  });

  it('前月20日の予告以降に貼られたリンクは返す', async () => {
    const database = await createTestDatabase();
    await seedMonthlySelection(database, {
      movieUid: 'movie-1',
      month: '2026-09',
      title: 'ある映画',
    });
    await database.insert(articleLinks).values({
      uid: 'link-preview',
      movieUid: 'movie-1',
      url: 'https://example.com/review',
      submitterIp: '203.0.113.9',
      submittedAt: new Date('2026-08-20T00:00:00+09:00'),
    });

    const announcement = await findUnannouncedMonthlyLinks(
      database,
      defaultRules,
      {now},
    );

    expect(announcement?.linkUids).toEqual(['link-preview']);
  });

  it('今月の月替わりが無ければ何も返さない', async () => {
    const database = await createTestDatabase();
    await seedMonthlySelection(database, {
      movieUid: 'movie-1',
      month: '2026-08',
      title: 'ある映画',
    });
    await database.insert(articleLinks).values({
      uid: 'link-other',
      movieUid: 'movie-1',
      url: 'https://example.com/review',
      submitterIp: '203.0.113.9',
      submittedAt: new Date('2026-09-10T00:00:00+09:00'),
    });

    expect(
      await findUnannouncedMonthlyLinks(database, defaultRules, {now}),
    ).toBeUndefined();
  });

  it('紹介済みにすると次からは返さない', async () => {
    const database = await createTestDatabase();
    await seedMonthlySelection(database, {
      movieUid: 'movie-1',
      month: '2026-09',
      title: 'ある映画',
    });
    await database.insert(articleLinks).values({
      uid: 'link-other',
      movieUid: 'movie-1',
      url: 'https://example.com/review',
      submitterIp: '203.0.113.9',
      submittedAt: new Date('2026-09-10T00:00:00+09:00'),
    });

    await markLinksAnnounced(database, ['link-other'], now);

    expect(
      await findUnannouncedMonthlyLinks(database, defaultRules, {now}),
    ).toBeUndefined();
  });
});

describe('formatNorthStarReport', () => {
  const now = new Date('2026-09-05T12:00:00+09:00');

  it('見出しで北極星と名乗る', () => {
    const {content} = formatNorthStarReport([], now);

    expect(content.split('\n', 1)[0]).toBe(
      '北極星（今月の1本に他人が付けたリンク）: 2026-09-05 時点',
    );
  });

  it('他人のリンクが付いた月の数を出す', () => {
    const {content} = formatNorthStarReport(
      [
        {
          month: '2026-09',
          movieUid: 'm9',
          title: '9月の映画',
          other: 0,
          owner: 1,
          test: 0,
          watched: 0,
        },
        {
          month: '2026-08',
          movieUid: 'm8',
          title: '8月の映画',
          other: 0,
          owner: 1,
          test: 0,
          watched: 0,
        },
      ],
      now,
    );

    expect(content).toContain('他人のリンクが付いた月: 0 / 2');
    expect(content).toContain('2026-09-05 時点');
  });

  it('月ごとの内訳を新しい順に並べる', () => {
    const {content} = formatNorthStarReport(
      [
        {
          month: '2026-09',
          movieUid: 'm9',
          title: '9月の映画',
          other: 0,
          owner: 1,
          test: 0,
          watched: 0,
        },
        {
          month: '2026-08',
          movieUid: 'm8',
          title: '8月の映画',
          other: 2,
          owner: 1,
          test: 0,
          watched: 0,
        },
      ],
      now,
    );

    expect(content).toContain(
      '2026-09 9月の映画: 他人 0 / 本人 1 / テスト 0 / 観た人 0',
    );
    expect(content).toContain('2026-08 8月の映画: 他人 2 / 本人 1');
  });

  it('はてなブックマーク数を渡すと月ごとに添える', () => {
    const {content} = formatNorthStarReport(
      [
        {
          month: '2026-09',
          movieUid: 'm9',
          title: '9月の映画',
          other: 0,
          owner: 1,
          test: 0,
          watched: 0,
        },
        {
          month: '2026-08',
          movieUid: 'm8',
          title: '8月の映画',
          other: 0,
          owner: 1,
          test: 0,
          watched: 0,
        },
        {
          month: '2026-07',
          movieUid: 'm7',
          title: '7月の映画',
          other: 0,
          owner: 1,
          test: 0,
          watched: 0,
        },
      ],
      now,
      new Map([
        ['https://shine-film.com/movies/m9', 4],
        ['https://shine-film.com/movies/m8', 0],
      ]),
    );

    expect(content).toContain('観た人 0 / はてブ 4');
  });

  it('はてなブックマーク数を渡さなければ添えない', () => {
    const {content} = formatNorthStarReport(
      [
        {
          month: '2026-09',
          movieUid: 'm9',
          title: '9月の映画',
          other: 0,
          owner: 1,
          test: 0,
          watched: 0,
        },
      ],
      now,
    );

    expect(content).not.toContain('はてブ');
  });

  it('他人のリンクが付いた月があれば達成として報せる', () => {
    const {content, hasOutsideLink} = formatNorthStarReport(
      [
        {
          month: '2026-08',
          movieUid: 'm8',
          title: '8月の映画',
          other: 1,
          owner: 1,
          test: 0,
          watched: 0,
        },
      ],
      now,
    );

    expect(hasOutsideLink).toBe(true);
    expect(content).toContain('🎉');
  });

  it('他人のリンクが無ければ達成にしない', () => {
    const {hasOutsideLink} = formatNorthStarReport(
      [
        {
          month: '2026-08',
          movieUid: 'm8',
          title: '8月の映画',
          other: 0,
          owner: 1,
          test: 3,
          watched: 0,
        },
      ],
      now,
    );

    expect(hasOutsideLink).toBe(false);
  });
});
