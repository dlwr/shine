import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {eq, getDatabase, type Environment} from '@shine/database';
import {awardCategories} from '@shine/database/schema/award-categories';
import {awardCeremonies} from '@shine/database/schema/award-ceremonies';
import {awardOrganizations} from '@shine/database/schema/award-organizations';
import {movieAvailabilityChecks} from '@shine/database/schema/movie-availability-checks';
import {movies} from '@shine/database/schema/movies';
import {nominations} from '@shine/database/schema/nominations';
import {people} from '@shine/database/schema/people';
import {posterUrls} from '@shine/database/schema/poster-urls';
import {translations} from '@shine/database/schema/translations';
import {migrate} from '@shine/database/testing';
import {beforeEach, describe, expect, it} from 'vitest';
import {AwardsService} from '../awards-service';
import {PersonAwardsService} from '../person-awards-service';
import {
  awardPageLinkForOrganizationName,
  findPersonAwardDefinition,
  findPersonAwardOrganization,
  japaneseAwardNames,
} from '../award-definition-lookup';
import {paginateAwardDetail} from '../award-page-ordering';
import {personAwardDefinitions} from '../award-definitions';

const currentDirectory = path.dirname(fileURLToPath(import.meta.url));
const migrationsFolder = path.resolve(
  currentDirectory,
  '../../../../../packages/database/migrations',
);

type TestDatabase = ReturnType<typeof getDatabase>;

async function createTestEnvironment(): Promise<{
  environment: Environment;
  database: TestDatabase;
}> {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'shine-test-'));
  const environment: Environment = {
    DATABASE_FILE_URL: `file:${path.join(directory, 'test.db')}`,
  };
  const database = getDatabase(environment);
  await migrate(database, {migrationsFolder});
  return {environment, database};
}

async function seedCannes(database: TestDatabase): Promise<void> {
  await database
    .insert(awardOrganizations)
    .values({uid: 'org-cannes', name: 'Cannes Film Festival'});
  await database.insert(awardCategories).values({
    uid: 'cat-palme',
    organizationUid: 'org-cannes',
    name: "Palme d'Or",
  });
}

async function seedCannesCeremony(
  database: TestDatabase,
  uid: string,
  year: number,
  ceremonyNumber?: number,
): Promise<void> {
  await database
    .insert(awardCeremonies)
    .values({uid, organizationUid: 'org-cannes', year, ceremonyNumber});
}

async function seedMovie(
  database: TestDatabase,
  uid: string,
  title: string,
  options: {year?: number; jaTitle?: string} = {},
): Promise<void> {
  await database.insert(movies).values({uid, year: options.year ?? 2020});
  await database.insert(translations).values({
    resourceType: 'movie_title',
    resourceUid: uid,
    languageCode: 'en',
    content: title,
    isDefault: 1,
  });
  if (options.jaTitle) {
    await database.insert(translations).values({
      resourceType: 'movie_title',
      resourceUid: uid,
      languageCode: 'ja',
      content: options.jaTitle,
    });
  }
}

async function seedKinemaJunpo(database: TestDatabase): Promise<void> {
  await database
    .insert(awardOrganizations)
    .values({uid: 'org-kinejun', name: 'Kinema Junpo'});
  await database.insert(awardCategories).values({
    uid: 'cat-kj-japanese',
    organizationUid: 'org-kinejun',
    name: 'Best Japanese Film',
  });
  await database.insert(awardCeremonies).values({
    uid: 'ceremony-kj-1956',
    organizationUid: 'org-kinejun',
    year: 1956,
    ceremonyNumber: 30,
  });
  await seedMovie(database, 'movie-kj-1', 'Darkness at Noon');
  await seedMovie(database, 'movie-kj-2', 'Yoru no kawa');
  await seedMovie(database, 'movie-kj-3', 'Karakoram');
  await database.insert(nominations).values([
    {
      movieUid: 'movie-kj-3',
      ceremonyUid: 'ceremony-kj-1956',
      categoryUid: 'cat-kj-japanese',
      specialMention: '3位',
    },
    {
      movieUid: 'movie-kj-1',
      ceremonyUid: 'ceremony-kj-1956',
      categoryUid: 'cat-kj-japanese',
      isWinner: 1,
      specialMention: '1位',
    },
    {
      movieUid: 'movie-kj-2',
      ceremonyUid: 'ceremony-kj-1956',
      categoryUid: 'cat-kj-japanese',
      specialMention: '2位',
    },
  ]);
}

describe('AwardsService.getAwardYear ランキング', () => {
  let environment: Environment;
  let database: TestDatabase;
  let service: AwardsService;

  beforeEach(async () => {
    ({environment, database} = await createTestEnvironment());
    service = new AwardsService(environment);
    await seedKinemaJunpo(database);
  });

  it('順位の昇順で並べる', async () => {
    const result = await service.getAwardYear(
      'kinema-junpo-japanese',
      1956,
      [],
    );

    expect(result?.movies.map(movie => movie.uid)).toEqual([
      'movie-kj-1',
      'movie-kj-2',
      'movie-kj-3',
    ]);
  });

  it('順位を返す', async () => {
    const result = await service.getAwardYear(
      'kinema-junpo-japanese',
      1956,
      [],
    );

    expect(result?.movies.map(movie => movie.specialMention)).toEqual([
      '1位',
      '2位',
      '3位',
    ]);
  });
});

describe('AwardsService.getAwardBySlug', () => {
  let environment: Environment;
  let database: TestDatabase;
  let service: AwardsService;

  beforeEach(async () => {
    ({environment, database} = await createTestEnvironment());
    service = new AwardsService(environment);
  });

  it('returns undefined for an unknown slug', async () => {
    const result = await service.getAwardBySlug('no-such-award');
    expect(result).toBeUndefined();
  });

  it('returns undefined when the organization has no nominations', async () => {
    await seedCannes(database);
    const result = await service.getAwardBySlug('palme-dor');
    expect(result).toBeUndefined();
  });

  it('groups movies by ceremony year in descending order', async () => {
    await seedCannes(database);
    await seedCannesCeremony(database, 'ceremony-2021', 2021);
    await seedCannesCeremony(database, 'ceremony-2022', 2022);
    await seedCannesCeremony(database, 'ceremony-2023', 2023);
    await seedMovie(database, 'movie-a', 'Movie A');
    await seedMovie(database, 'movie-b', 'Movie B');
    await seedMovie(database, 'movie-c', 'Movie C');
    await database.insert(nominations).values([
      {
        movieUid: 'movie-b',
        ceremonyUid: 'ceremony-2022',
        categoryUid: 'cat-palme',
      },
      {
        movieUid: 'movie-a',
        ceremonyUid: 'ceremony-2021',
        categoryUid: 'cat-palme',
      },
      {
        movieUid: 'movie-c',
        ceremonyUid: 'ceremony-2023',
        categoryUid: 'cat-palme',
      },
    ]);

    const result = await service.getAwardBySlug('palme-dor');

    expect(result?.years.map(group => group.year)).toEqual([2023, 2022, 2021]);
  });

  it('places the winner before other nominees within a year', async () => {
    await seedCannes(database);
    await seedCannesCeremony(database, 'ceremony-2023', 2023, 76);
    await seedMovie(database, 'movie-a', 'A Nominee');
    await seedMovie(database, 'movie-b', 'B Winner');
    await seedMovie(database, 'movie-c', 'C Nominee');
    await database.insert(nominations).values([
      {
        movieUid: 'movie-a',
        ceremonyUid: 'ceremony-2023',
        categoryUid: 'cat-palme',
      },
      {
        movieUid: 'movie-b',
        ceremonyUid: 'ceremony-2023',
        categoryUid: 'cat-palme',
        isWinner: 1,
      },
      {
        movieUid: 'movie-c',
        ceremonyUid: 'ceremony-2023',
        categoryUid: 'cat-palme',
      },
    ]);

    const result = await service.getAwardBySlug('palme-dor');

    const yearGroup = result?.years[0];
    expect(yearGroup?.movies[0]).toMatchObject({
      uid: 'movie-b',
      isWinner: true,
    });
  });

  it('prefers the Japanese title over the default title', async () => {
    await seedCannes(database);
    await seedCannesCeremony(database, 'ceremony-2023', 2023);
    await seedMovie(database, 'movie-a', 'Anatomy of a Fall', {
      jaTitle: '落下の解剖学',
    });
    await database.insert(nominations).values({
      movieUid: 'movie-a',
      ceremonyUid: 'ceremony-2023',
      categoryUid: 'cat-palme',
      isWinner: 1,
    });

    const result = await service.getAwardBySlug('palme-dor');

    expect(result?.years[0]?.movies[0]?.title).toBe('落下の解剖学');
  });

  it('falls back to the default title when no Japanese title exists', async () => {
    await seedCannes(database);
    await seedCannesCeremony(database, 'ceremony-2023', 2023);
    await seedMovie(database, 'movie-a', 'Titane');
    await database.insert(nominations).values({
      movieUid: 'movie-a',
      ceremonyUid: 'ceremony-2023',
      categoryUid: 'cat-palme',
      isWinner: 1,
    });

    const result = await service.getAwardBySlug('palme-dor');

    expect(result?.years[0]?.movies[0]?.title).toBe('Titane');
  });

  it('uses the primary poster url', async () => {
    await seedCannes(database);
    await seedCannesCeremony(database, 'ceremony-2023', 2023);
    await seedMovie(database, 'movie-a', 'Movie A');
    await database.insert(posterUrls).values([
      {movieUid: 'movie-a', url: 'https://example.com/secondary.jpg'},
      {
        movieUid: 'movie-a',
        url: 'https://example.com/primary.jpg',
        isPrimary: 1,
      },
    ]);
    await database.insert(nominations).values({
      movieUid: 'movie-a',
      ceremonyUid: 'ceremony-2023',
      categoryUid: 'cat-palme',
      isWinner: 1,
    });

    const result = await service.getAwardBySlug('palme-dor');

    expect(result?.years[0]?.movies[0]?.posterUrl).toBe(
      'https://example.com/primary.jpg',
    );
  });

  it('merges Japan Academy categories and dedupes movies within a year', async () => {
    await database
      .insert(awardOrganizations)
      .values({uid: 'org-japan', name: 'Japan Academy Awards'});
    await database.insert(awardCategories).values([
      {uid: 'cat-yushu', organizationUid: 'org-japan', name: '優秀作品賞'},
      {uid: 'cat-saiyushu', organizationUid: 'org-japan', name: '最優秀作品賞'},
    ]);
    await database
      .insert(awardCeremonies)
      .values({uid: 'ceremony-2024', organizationUid: 'org-japan', year: 2024});
    await seedMovie(database, 'movie-winner', 'ゴジラ-1.0');
    await seedMovie(database, 'movie-nominee', '怪物');
    await database.insert(nominations).values([
      {
        movieUid: 'movie-winner',
        ceremonyUid: 'ceremony-2024',
        categoryUid: 'cat-yushu',
      },
      {
        movieUid: 'movie-winner',
        ceremonyUid: 'ceremony-2024',
        categoryUid: 'cat-saiyushu',
        isWinner: 1,
      },
      {
        movieUid: 'movie-nominee',
        ceremonyUid: 'ceremony-2024',
        categoryUid: 'cat-yushu',
      },
    ]);

    const result = await service.getAwardBySlug('japan-academy-best-picture');

    const yearGroup = result?.years[0];
    expect(yearGroup?.filmCount).toBe(2);
    expect(yearGroup?.movies).toHaveLength(1);
    expect(yearGroup?.movies[0]).toMatchObject({
      uid: 'movie-winner',
      isWinner: true,
    });
  });
});

describe('AwardsService.getAwardBySlug 年別グルーピング', () => {
  let environment: Environment;
  let database: TestDatabase;
  let service: AwardsService;

  beforeEach(async () => {
    ({environment, database} = await createTestEnvironment());
    service = new AwardsService(environment);
    await seedCannes(database);
    await seedCannesCeremony(database, 'ceremony-2023', 2023, 76);
    await seedMovie(database, 'movie-winner', 'Anatomy of a Fall');
    await seedMovie(database, 'movie-a', 'The Zone of Interest');
    await seedMovie(database, 'movie-b', 'Perfect Days');
    await database.insert(nominations).values([
      {
        movieUid: 'movie-winner',
        ceremonyUid: 'ceremony-2023',
        categoryUid: 'cat-palme',
        isWinner: 1,
      },
      {
        movieUid: 'movie-a',
        ceremonyUid: 'ceremony-2023',
        categoryUid: 'cat-palme',
      },
      {
        movieUid: 'movie-b',
        ceremonyUid: 'ceremony-2023',
        categoryUid: 'cat-palme',
      },
    ]);
  });

  it('受賞作のみを返す', async () => {
    const result = await service.getAwardBySlug('palme-dor');

    expect(result?.years[0]?.movies.map(movie => movie.uid)).toEqual([
      'movie-winner',
    ]);
  });

  it('最高賞には subAward を付けず、サブ賞には付ける', async () => {
    await database.insert(awardCategories).values({
      uid: 'cat-grand-prix',
      organizationUid: 'org-cannes',
      name: 'Grand Prix',
    });
    await database.insert(nominations).values({
      movieUid: 'movie-a',
      ceremonyUid: 'ceremony-2023',
      categoryUid: 'cat-grand-prix',
      isWinner: 1,
    });

    expect(await service.getAwardBySlug('palme-dor')).not.toHaveProperty(
      'subAward',
    );
    expect(await service.getAwardBySlug('cannes-grand-prix')).toMatchObject({
      subAward: true,
    });
  });

  it('出品作の総数をfilmCountで返す', async () => {
    const result = await service.getAwardBySlug('palme-dor');

    expect(result?.years[0]?.filmCount).toBe(3);
  });

  it('受賞作がない回も回次と件数を返す', async () => {
    await seedCannesCeremony(database, 'ceremony-1968', 1968, 21);
    await seedMovie(database, 'movie-c', 'Aborted Year Film');
    await database.insert(nominations).values({
      movieUid: 'movie-c',
      ceremonyUid: 'ceremony-1968',
      categoryUid: 'cat-palme',
    });

    const result = await service.getAwardBySlug('palme-dor');

    const group = result?.years.find(entry => entry.year === 1968);
    expect(group?.movies).toEqual([]);
    expect(group?.filmCount).toBe(1);
    expect(group?.ceremonyNumber).toBe(21);
  });

  it('ページ情報は返さない', async () => {
    const result = await service.getAwardBySlug('palme-dor');

    expect(result?.pagination).toBeUndefined();
  });
});

describe('AwardsService.getAwardBySlug リスト型のページ分割', () => {
  let environment: Environment;
  let database: TestDatabase;
  let service: AwardsService;

  beforeEach(async () => {
    ({environment, database} = await createTestEnvironment());
    service = new AwardsService(environment);
    await database.insert(awardOrganizations).values({
      uid: 'org-1001',
      name: '1001 Movies You Must See Before You Die',
    });
    await database.insert(awardCategories).values({
      uid: 'cat-1001',
      organizationUid: 'org-1001',
      name: 'Selected Films',
    });
    await database
      .insert(awardCeremonies)
      .values({uid: 'ceremony-1001', organizationUid: 'org-1001', year: 2025});

    const seeds = Array.from({length: 150}, (_, index) => ({
      uid: `movie-${String(index).padStart(3, '0')}`,
      title: `Film ${index}`,
      year: 2000 + index,
    }));
    await database
      .insert(movies)
      .values(seeds.map(seed => ({uid: seed.uid, year: seed.year})));
    await database.insert(translations).values(
      seeds.map(seed => ({
        resourceType: 'movie_title' as const,
        resourceUid: seed.uid,
        languageCode: 'en',
        content: seed.title,
        isDefault: 1,
      })),
    );
    await database.insert(nominations).values(
      seeds.map(seed => ({
        movieUid: seed.uid,
        ceremonyUid: 'ceremony-1001',
        categoryUid: 'cat-1001',
      })),
    );
  });

  it('サービスは全件を返しページ情報を持たない', async () => {
    const result = await service.getAwardBySlug('1001-movies');

    expect(result?.years[0]?.movies).toHaveLength(150);
    expect(result?.pagination).toBeUndefined();
  });

  it('1ページ目は100件を返す', async () => {
    const full = await service.getAwardBySlug('1001-movies');
    const result = paginateAwardDetail(full!, 1);

    expect(result?.years[0]?.movies).toHaveLength(100);
    expect(result?.pagination).toMatchObject({
      page: 1,
      perPage: 100,
      totalCount: 150,
      totalPages: 2,
    });
  });

  it('2ページ目は残りを返す', async () => {
    const full = await service.getAwardBySlug('1001-movies');
    const result = paginateAwardDetail(full!, 2);

    expect(result?.years[0]?.movies).toHaveLength(50);
    expect(result?.pagination?.page).toBe(2);
  });

  it('ページをまたいで重複しない', async () => {
    const full = await service.getAwardBySlug('1001-movies');
    const uids = [
      ...(paginateAwardDetail(full!, 1)?.years[0]?.movies ?? []),
      ...(paginateAwardDetail(full!, 2)?.years[0]?.movies ?? []),
    ].map(movie => movie.uid);

    expect(new Set(uids).size).toBe(150);
  });

  it('公開年の新しい順に並べる', async () => {
    const full = await service.getAwardBySlug('1001-movies');
    const years = (full?.years[0]?.movies ?? []).map(movie => movie.movieYear);

    expect(years).toEqual(years.toSorted((a, b) => (b ?? 0) - (a ?? 0)));
  });

  it('順位の付いた作品は順位の昇順で先頭に並べる', async () => {
    for (const [movieUid, rank] of [
      ['movie-010', '2位'],
      ['movie-140', '3位'],
      ['movie-000', '1位'],
    ] as const) {
      await database
        .update(nominations)
        .set({specialMention: rank})
        .where(eq(nominations.movieUid, movieUid));
    }

    const full = await service.getAwardBySlug('1001-movies');
    const uids = (full?.years[0]?.movies ?? [])
      .slice(0, 4)
      .map(movie => movie.uid);

    expect(uids).toEqual(['movie-000', 'movie-010', 'movie-140', 'movie-149']);
  });

  it('範囲外のページはundefinedを返す', async () => {
    const full = await service.getAwardBySlug('1001-movies');

    expect(paginateAwardDetail(full!, 3)).toBeUndefined();
  });

  it('filmCountは総数を返す', async () => {
    const full = await service.getAwardBySlug('1001-movies');
    const result = paginateAwardDetail(full!, 2);

    expect(result?.years[0]?.filmCount).toBe(150);
  });

  it('年別グルーピングの賞はそのまま返す', async () => {
    const award = {
      slug: 'palme-dor',
      name: 'x',
      organization: 'y',
      description: 'z',
      grouping: 'year' as const,
      availabilitySummary: {
        total: 0,
        watchable: 0,
        rentalOnly: 0,
        unwatchable: 0,
        unchecked: 0,
      },
      years: [{year: 2023, ceremonyNumber: 76, filmCount: 21, movies: []}],
    };

    expect(paginateAwardDetail(award, 1)).toBe(award);
  });
});

describe('AwardsService.listAwards', () => {
  let environment: Environment;
  let database: TestDatabase;
  let service: AwardsService;

  beforeEach(async () => {
    ({environment, database} = await createTestEnvironment());
    service = new AwardsService(environment);
  });

  it('returns only awards that have nominations', async () => {
    await seedCannes(database);
    await seedCannesCeremony(database, 'ceremony-2023', 2023);
    await seedMovie(database, 'movie-a', 'Movie A');
    await database.insert(nominations).values({
      movieUid: 'movie-a',
      ceremonyUid: 'ceremony-2023',
      categoryUid: 'cat-palme',
    });

    const result = await service.listAwards();

    expect(result.map(award => award.slug)).toEqual(['palme-dor']);
  });

  it('includes movie count and ceremony year range', async () => {
    await seedCannes(database);
    await seedCannesCeremony(database, 'ceremony-2021', 2021);
    await seedCannesCeremony(database, 'ceremony-2022', 2022);
    await seedCannesCeremony(database, 'ceremony-2023', 2023);
    await seedMovie(database, 'movie-a', 'Movie A');
    await seedMovie(database, 'movie-b', 'Movie B');
    await seedMovie(database, 'movie-c', 'Movie C');
    await database.insert(nominations).values([
      {
        movieUid: 'movie-a',
        ceremonyUid: 'ceremony-2021',
        categoryUid: 'cat-palme',
      },
      {
        movieUid: 'movie-b',
        ceremonyUid: 'ceremony-2022',
        categoryUid: 'cat-palme',
      },
      {
        movieUid: 'movie-c',
        ceremonyUid: 'ceremony-2023',
        categoryUid: 'cat-palme',
      },
    ]);

    const result = await service.listAwards();

    expect(result[0]).toMatchObject({
      slug: 'palme-dor',
      movieCount: 3,
      firstYear: 2021,
      lastYear: 2023,
    });
  });

  it('映画祭のサブ賞に subAward を立て、最高賞には付けない', async () => {
    await seedCannes(database);
    await database.insert(awardCategories).values({
      uid: 'cat-grand-prix',
      organizationUid: 'org-cannes',
      name: 'Grand Prix',
    });
    await seedCannesCeremony(database, 'ceremony-2023', 2023);
    await seedMovie(database, 'movie-a', 'Movie A');
    await seedMovie(database, 'movie-b', 'Movie B');
    await database.insert(nominations).values([
      {
        movieUid: 'movie-a',
        ceremonyUid: 'ceremony-2023',
        categoryUid: 'cat-palme',
        isWinner: 1,
      },
      {
        movieUid: 'movie-b',
        ceremonyUid: 'ceremony-2023',
        categoryUid: 'cat-grand-prix',
        isWinner: 1,
      },
    ]);

    const result = await service.listAwards();

    expect(result.find(award => award.slug === 'palme-dor')).not.toHaveProperty(
      'subAward',
    );
    expect(
      result.find(award => award.slug === 'cannes-grand-prix'),
    ).toMatchObject({subAward: true});
  });
});

describe('AwardsService.getAwardYear', () => {
  let environment: Environment;
  let database: TestDatabase;
  let service: AwardsService;

  beforeEach(async () => {
    ({environment, database} = await createTestEnvironment());
    service = new AwardsService(environment);
  });

  async function seedThreeCannesYears(): Promise<void> {
    await seedCannes(database);
    await seedCannesCeremony(database, 'ceremony-2019', 2019, 72);
    await seedCannesCeremony(database, 'ceremony-2021', 2021, 74);
    await seedCannesCeremony(database, 'ceremony-2023', 2023, 76);
    await seedMovie(database, 'movie-a', 'A Nominee');
    await seedMovie(database, 'movie-b', 'B Winner');
    await seedMovie(database, 'movie-c', 'C Other Year');
    await seedMovie(database, 'movie-d', 'D Other Year');
    await database.insert(nominations).values([
      {
        movieUid: 'movie-a',
        ceremonyUid: 'ceremony-2021',
        categoryUid: 'cat-palme',
      },
      {
        movieUid: 'movie-b',
        ceremonyUid: 'ceremony-2021',
        categoryUid: 'cat-palme',
        isWinner: 1,
      },
      {
        movieUid: 'movie-c',
        ceremonyUid: 'ceremony-2019',
        categoryUid: 'cat-palme',
      },
      {
        movieUid: 'movie-d',
        ceremonyUid: 'ceremony-2023',
        categoryUid: 'cat-palme',
      },
    ]);
  }

  it('returns the requested year with the winner first', async () => {
    await seedThreeCannesYears();

    const result = await service.getAwardYear('palme-dor', 2021, []);

    expect(result).toMatchObject({
      slug: 'palme-dor',
      year: 2021,
      ceremonyNumber: 74,
    });
    expect(result?.movies.map(movie => movie.uid)).toEqual([
      'movie-b',
      'movie-a',
    ]);
  });

  it('観られると判定された視聴手段を映画ごとに返す', async () => {
    await seedThreeCannesYears();
    await database.insert(movieAvailabilityChecks).values([
      {
        movieUid: 'movie-b',
        source: 'discas',
        status: 'ok',
        checkedAt: 1_700_000_000,
      },
      {
        movieUid: 'movie-b',
        source: 'tmdb',
        status: 'ok',
        detail: 'U-NEXT(見放題)',
        checkedAt: 1_700_000_100,
      },
    ]);

    const result = await service.getAwardYear('palme-dor', 2021, []);

    expect(result?.movies[0].availability).toEqual([
      {source: 'tmdb', detail: 'U-NEXT(見放題)', checkedAt: 1_700_000_100},
      {source: 'discas', detail: undefined, checkedAt: 1_700_000_000},
    ]);
  });

  it('最新の確認が ng の視聴手段は返さない', async () => {
    await seedThreeCannesYears();
    await database.insert(movieAvailabilityChecks).values([
      {
        movieUid: 'movie-b',
        source: 'unext',
        status: 'ok',
        checkedAt: 1_700_000_000,
      },
      {
        movieUid: 'movie-b',
        source: 'unext',
        status: 'ng',
        checkedAt: 1_700_000_200,
      },
    ]);

    const result = await service.getAwardYear('palme-dor', 2021, []);

    expect(result?.movies[0].availability).toBeUndefined();
  });

  it('確認の記録が無い映画には視聴手段を付けない', async () => {
    await seedThreeCannesYears();
    await database.insert(movieAvailabilityChecks).values({
      movieUid: 'movie-b',
      source: 'discas',
      status: 'ok',
      checkedAt: 1_700_000_000,
    });

    const result = await service.getAwardYear('palme-dor', 2021, []);

    expect(result?.movies[1].availability).toBeUndefined();
  });

  it('returns the neighboring ceremony years across gaps', async () => {
    await seedThreeCannesYears();

    const result = await service.getAwardYear(
      'palme-dor',
      2021,
      [2019, 2021, 2023],
    );

    expect(result?.previousYear).toBe(2019);
    expect(result?.nextYear).toBe(2023);
  });

  it('前後の年は渡された年の一覧から決める', async () => {
    await seedThreeCannesYears();

    const result = await service.getAwardYear(
      'palme-dor',
      2021,
      [2000, 2021, 2030],
    );

    expect(result?.previousYear).toBe(2000);
  });

  it('leaves neighbors undefined at the range edges', async () => {
    await seedThreeCannesYears();

    const oldest = await service.getAwardYear(
      'palme-dor',
      2019,
      [2019, 2021, 2023],
    );
    const newest = await service.getAwardYear(
      'palme-dor',
      2023,
      [2019, 2021, 2023],
    );

    expect(oldest?.previousYear).toBeUndefined();
    expect(oldest?.nextYear).toBe(2021);
    expect(newest?.previousYear).toBe(2021);
    expect(newest?.nextYear).toBeUndefined();
  });

  it('returns undefined for a year without a ceremony', async () => {
    await seedThreeCannesYears();

    const result = await service.getAwardYear('palme-dor', 2020, []);

    expect(result).toBeUndefined();
  });

  it('returns undefined for a list-grouping award', async () => {
    await database.insert(awardOrganizations).values({
      uid: 'org-1001',
      name: '1001 Movies You Must See Before You Die',
    });
    await database.insert(awardCategories).values({
      uid: 'cat-1001',
      organizationUid: 'org-1001',
      name: 'Selected Films',
    });
    await database.insert(awardCeremonies).values({
      uid: 'ceremony-1001',
      organizationUid: 'org-1001',
      year: 2021,
    });
    await seedMovie(database, 'movie-a', 'Movie A');
    await database.insert(nominations).values({
      movieUid: 'movie-a',
      ceremonyUid: 'ceremony-1001',
      categoryUid: 'cat-1001',
    });

    const result = await service.getAwardYear('1001-movies', 2021, []);

    expect(result).toBeUndefined();
  });
});

async function seedJapanAcademyDirector(database: TestDatabase): Promise<void> {
  await database
    .insert(awardOrganizations)
    .values({uid: 'org-jaa', name: 'Japan Academy Awards'});
  await database.insert(awardCategories).values([
    {uid: 'cat-jaa-director', organizationUid: 'org-jaa', name: '監督賞'},
    {uid: 'cat-jaa-picture', organizationUid: 'org-jaa', name: '優秀作品賞'},
  ]);
  await database.insert(awardCeremonies).values([
    {
      uid: 'ceremony-jaa-1990',
      organizationUid: 'org-jaa',
      year: 1990,
      ceremonyNumber: 13,
    },
    {
      uid: 'ceremony-jaa-1994',
      organizationUid: 'org-jaa',
      year: 1994,
      ceremonyNumber: 17,
    },
  ]);
  await database.insert(people).values([
    {uid: 'person-master', tmdbId: 1, name: '巨匠'},
    {uid: 'person-young', tmdbId: 2, name: '若手', profilePath: '/young.jpg'},
    {uid: 'person-foreign', tmdbId: 3, name: 'John Woo'},
  ]);
  await database.insert(translations).values({
    resourceType: 'person_name',
    resourceUid: 'person-foreign',
    languageCode: 'ja',
    content: 'ジョン・ウー',
  });
  await seedMovie(database, 'movie-a', 'Movie A', {
    year: 1989,
    jaTitle: '映画A',
  });
  await seedMovie(database, 'movie-b', 'Movie B', {
    year: 1989,
    jaTitle: '映画B',
  });
  await seedMovie(database, 'movie-c', 'Movie C', {
    year: 1993,
    jaTitle: '映画C',
  });
  await seedMovie(database, 'movie-d', 'Movie D', {
    year: 1993,
    jaTitle: '映画D',
  });
  await database
    .insert(movies)
    .values({uid: 'movie-deleted', year: 1993, deletedAt: 1});
  await database.insert(nominations).values([
    {
      movieUid: 'movie-a',
      ceremonyUid: 'ceremony-jaa-1990',
      categoryUid: 'cat-jaa-director',
      personUid: 'person-master',
      isWinner: 1,
    },
    {
      movieUid: 'movie-b',
      ceremonyUid: 'ceremony-jaa-1990',
      categoryUid: 'cat-jaa-director',
      personUid: 'person-master',
      isWinner: 1,
    },
    {
      movieUid: 'movie-c',
      ceremonyUid: 'ceremony-jaa-1994',
      categoryUid: 'cat-jaa-director',
      personUid: 'person-master',
      isWinner: 0,
    },
    {
      movieUid: 'movie-d',
      ceremonyUid: 'ceremony-jaa-1994',
      categoryUid: 'cat-jaa-director',
      personUid: 'person-young',
      isWinner: 1,
    },
    {
      movieUid: 'movie-c',
      ceremonyUid: 'ceremony-jaa-1994',
      categoryUid: 'cat-jaa-director',
      personUid: 'person-foreign',
      isWinner: 0,
    },
    {
      movieUid: 'movie-deleted',
      ceremonyUid: 'ceremony-jaa-1994',
      categoryUid: 'cat-jaa-director',
      personUid: 'person-young',
      isWinner: 0,
    },
    {
      movieUid: 'movie-d',
      ceremonyUid: 'ceremony-jaa-1994',
      categoryUid: 'cat-jaa-picture',
      isWinner: 1,
    },
  ]);
}

describe('PersonAwardsService.getPersonAwardBySlug', () => {
  let environment: Environment;
  let database: TestDatabase;
  let service: PersonAwardsService;

  beforeEach(async () => {
    ({environment, database} = await createTestEnvironment());
    service = new PersonAwardsService(environment);
    await seedJapanAcademyDirector(database);
  });

  it('grouping person で賞の名前を返す', async () => {
    const result = await service.getPersonAwardBySlug('japan-academy-director');

    expect(result).toMatchObject({
      slug: 'japan-academy-director',
      name: '最優秀監督賞',
      organization: '日本アカデミー賞',
      grouping: 'person',
    });
  });

  it('授賞式の年を新しい順に並べる', async () => {
    const result = await service.getPersonAwardBySlug('japan-academy-director');

    expect(result?.years.map(group => group.year)).toEqual([1994, 1990]);
  });

  it('回次を返す', async () => {
    const result = await service.getPersonAwardBySlug('japan-academy-director');

    expect(result?.years[0]?.ceremonyNumber).toBe(17);
  });

  it('受賞者を先頭に並べる', async () => {
    const result = await service.getPersonAwardBySlug('japan-academy-director');
    expect(result?.years[0]?.nominees.map(nominee => nominee.uid)).toEqual([
      'person-young',
      'person-foreign',
      'person-master',
    ]);
  });

  it('日本語名が無ければ英語名を返す', async () => {
    await database
      .insert(people)
      .values({uid: 'person-szor', tmdbId: 4_487_240, name: 'רחל שור'});
    await database.insert(translations).values({
      resourceType: 'person_name',
      resourceUid: 'person-szor',
      languageCode: 'en',
      content: 'Rachel Szor',
    });
    await database.insert(nominations).values({
      movieUid: 'movie-c',
      ceremonyUid: 'ceremony-jaa-1994',
      categoryUid: 'cat-jaa-director',
      personUid: 'person-szor',
      isWinner: 0,
    });

    const result = await service.getPersonAwardBySlug('japan-academy-director');

    expect(
      result?.years[0]?.nominees.find(nominee => nominee.uid === 'person-szor')
        ?.name,
    ).toBe('Rachel Szor');
  });

  it('同じ授賞式で複数作品が紐づく受賞は1人にまとめる', async () => {
    const result = await service.getPersonAwardBySlug('japan-academy-director');
    expect(result?.years[1]?.nominees).toHaveLength(1);
    expect(
      result?.years[1]?.nominees[0]?.movies.map(movie => movie.title),
    ).toEqual(['映画A', '映画B']);
  });

  it('人物の日本語名を優先する', async () => {
    const result = await service.getPersonAwardBySlug('japan-academy-director');
    expect(
      result?.years[0]?.nominees.find(
        nominee => nominee.uid === 'person-foreign',
      ),
    ).toMatchObject({name: 'ジョン・ウー', originalName: 'John Woo'});
  });

  it('人物の写真を返す', async () => {
    const result = await service.getPersonAwardBySlug('japan-academy-director');
    expect(result?.years[0]?.nominees[0]?.profilePath).toBe('/young.jpg');
  });

  it('削除済み映画のノミネートは除く', async () => {
    const result = await service.getPersonAwardBySlug('japan-academy-director');
    expect(
      result?.years[0]?.nominees
        .find(nominee => nominee.uid === 'person-young')
        ?.movies.map(movie => movie.uid),
    ).toEqual(['movie-d']);
  });

  it('作品賞のノミネートは混ぜない', async () => {
    const result = await service.getPersonAwardBySlug('japan-academy-director');
    expect(result?.years[0]?.nominees).toHaveLength(3);
  });

  it('まず観るなら は最新の回を除いた受賞作から日本で観られるものを選ぶ', async () => {
    await database.insert(movieAvailabilityChecks).values([
      {movieUid: 'movie-d', source: 'unext', status: 'ok', checkedAt: 1},
      {movieUid: 'movie-a', source: 'unext', status: 'ng', checkedAt: 1},
      {movieUid: 'movie-b', source: 'unext', status: 'ok', checkedAt: 1},
    ]);
    await database.insert(posterUrls).values({
      movieUid: 'movie-b',
      url: 'https://example.com/b.jpg',
      isPrimary: 1,
    });

    const result = await service.getPersonAwardBySlug('japan-academy-director');

    expect(result?.firstPicks).toEqual([
      {
        year: 1990,
        ceremonyNumber: 13,
        personName: '巨匠',
        movie: {
          uid: 'movie-b',
          title: '映画B',
          movieYear: 1989,
          posterUrl: 'https://example.com/b.jpg',
        },
      },
    ]);
  });

  it('まず観るなら は回ごとに 1 本、新しい回・中ほど・古い回の 3 本を選ぶ', async () => {
    const older = [1980, 1983, 1986];
    await database.insert(awardCeremonies).values(
      older.map(year => ({
        uid: `ceremony-jaa-${year}`,
        organizationUid: 'org-jaa',
        year,
        ceremonyNumber: year - 1977,
      })),
    );
    for (const year of older) {
      await seedMovie(database, `movie-${year}`, `Movie ${year}`, {
        year: year - 1,
        jaTitle: `映画${year}`,
      });
    }

    await database.insert(nominations).values(
      older.map(year => ({
        movieUid: `movie-${year}`,
        ceremonyUid: `ceremony-jaa-${year}`,
        categoryUid: 'cat-jaa-director',
        personUid: 'person-master',
        isWinner: 1,
      })),
    );
    await database.insert(movieAvailabilityChecks).values(
      ['movie-a', 'movie-b', ...older.map(year => `movie-${year}`)].map(
        movieUid => ({
          movieUid,
          source: 'unext' as const,
          status: 'ok' as const,
          checkedAt: 1,
        }),
      ),
    );

    const result = await service.getPersonAwardBySlug('japan-academy-director');

    expect(result?.firstPicks?.map(pick => pick.year)).toEqual([
      1990, 1983, 1980,
    ]);
    expect(result?.firstPicks?.[0]?.movie.uid).toBe('movie-a');
  });

  it('観られる受賞作が無ければ まず観るなら を返さない', async () => {
    const result = await service.getPersonAwardBySlug('japan-academy-director');
    expect(result).not.toHaveProperty('firstPicks');
  });

  it('受賞者の対象作に視聴手段を付ける', async () => {
    await database.insert(movieAvailabilityChecks).values({
      movieUid: 'movie-d',
      source: 'unext',
      status: 'ok',
      checkedAt: 1,
    });

    const result = await service.getPersonAwardBySlug('japan-academy-director');

    expect(result?.years[0]?.nominees[0]?.movies[0]?.availability).toEqual([
      {source: 'unext', detail: undefined, checkedAt: 1},
    ]);
  });

  it('受賞者の対象作に TMDb の確認日を付ける', async () => {
    await database.insert(movieAvailabilityChecks).values({
      movieUid: 'movie-d',
      source: 'tmdb',
      status: 'ng',
      checkedAt: 5,
    });

    const result = await service.getPersonAwardBySlug('japan-academy-director');

    expect(
      result?.years[0]?.nominees[0]?.movies[0]?.availabilityCheckedAt,
    ).toBe(5);
  });

  it('DISCAS でしか観られない受賞者の対象作は宅配レンタルのみと返す', async () => {
    await database.insert(movieAvailabilityChecks).values({
      movieUid: 'movie-d',
      source: 'discas',
      status: 'ok',
      checkedAt: 1,
    });

    const result = await service.getPersonAwardBySlug('japan-academy-director');

    expect(result?.years[0]?.nominees[0]?.movies[0]?.availabilityStatus).toBe(
      'rental_only',
    );
  });

  it('受賞していない候補の対象作には視聴手段を付けない', async () => {
    await database.insert(movieAvailabilityChecks).values({
      movieUid: 'movie-c',
      source: 'unext',
      status: 'ok',
      checkedAt: 1,
    });

    const result = await service.getPersonAwardBySlug('japan-academy-director');

    expect(
      result?.years[0]?.nominees.find(
        nominee => nominee.uid === 'person-master',
      )?.movies[0],
    ).not.toHaveProperty('availability');
  });

  it('年ページは持たない', async () => {
    const result = await new AwardsService(environment).getAwardYear(
      'japan-academy-director',
      1994,
      [],
    );

    expect(result).toBeUndefined();
  });
});

describe('AwardsService.listAwards 個人賞', () => {
  let environment: Environment;
  let database: TestDatabase;
  let service: AwardsService;

  beforeEach(async () => {
    ({environment, database} = await createTestEnvironment());
    service = new AwardsService(environment);
  });

  it('ノミネーションが無い個人賞は含めない', async () => {
    const result = await service.listAwards();

    expect(result.map(award => award.slug)).not.toContain(
      'japan-academy-director',
    );
  });

  it('個人賞を人数と年の範囲付きで含める', async () => {
    await seedJapanAcademyDirector(database);

    const result = await service.listAwards();

    expect(
      result.find(award => award.slug === 'japan-academy-director'),
    ).toMatchObject({
      grouping: 'person',
      personCount: 3,
      movieCount: 4,
      firstYear: 1990,
      lastYear: 1994,
    });
  });

  it('個人賞は作品賞の後に並べる', async () => {
    await seedJapanAcademyDirector(database);
    await seedCannes(database);
    await seedCannesCeremony(database, 'ceremony-2023', 2023);
    await database.insert(nominations).values({
      movieUid: 'movie-a',
      ceremonyUid: 'ceremony-2023',
      categoryUid: 'cat-palme',
    });

    const result = await service.listAwards();

    expect(result.map(award => award.slug)).toEqual([
      'palme-dor',
      'japan-academy-best-picture',
      'japan-academy-director',
    ]);
  });
});

describe('英国アカデミー賞の賞ページ', () => {
  it('作品賞は組織と部門から賞ページを引ける', () => {
    expect(
      awardPageLinkForOrganizationName(
        'British Academy Film Awards',
        'BAFTA Award for Best Film',
      ),
    ).toEqual({slug: 'bafta-best-film', hasYearPages: true});
  });

  it('個人賞5部門のページを定義している', () => {
    expect(
      personAwardDefinitions
        .filter(
          definition =>
            definition.organizationName === 'British Academy Film Awards',
        )
        .map(definition => [definition.slug, definition.categoryNames[0]]),
    ).toEqual([
      ['bafta-director', 'BAFTA Award for Best Direction'],
      ['bafta-lead-actor', 'BAFTA Award for Best Actor in a Leading Role'],
      ['bafta-lead-actress', 'BAFTA Award for Best Actress in a Leading Role'],
      [
        'bafta-supporting-actor',
        'BAFTA Award for Best Actor in a Supporting Role',
      ],
      [
        'bafta-supporting-actress',
        'BAFTA Award for Best Actress in a Supporting Role',
      ],
    ]);
  });
});

describe('ゴールデングローブ賞の賞ページ', () => {
  it('作品賞4部門は組織と部門から賞ページを引ける', () => {
    expect(
      [
        'Golden Globe Award for Best Motion Picture – Drama',
        'Golden Globe Award for Best Motion Picture – Musical or Comedy',
        'Golden Globe Award for Best Motion Picture – Non-English Language',
        'Golden Globe Award for Best Animated Feature Film',
      ].map(category =>
        awardPageLinkForOrganizationName('Golden Globe Awards', category),
      ),
    ).toEqual([
      {slug: 'golden-globe-drama', hasYearPages: true},
      {slug: 'golden-globe-musical-comedy', hasYearPages: true},
      {slug: 'golden-globe-non-english', hasYearPages: true},
      {slug: 'golden-globe-animated', hasYearPages: true},
    ]);
  });

  it('個人賞7部門のページを定義している', () => {
    expect(
      personAwardDefinitions
        .filter(
          definition => definition.organizationName === 'Golden Globe Awards',
        )
        .map(definition => [definition.slug, definition.categoryNames[0]]),
    ).toEqual([
      ['golden-globe-director', 'Golden Globe Award for Best Director'],
      [
        'golden-globe-lead-actor-drama',
        'Golden Globe Award for Best Actor in a Motion Picture – Drama',
      ],
      [
        'golden-globe-lead-actor-musical-comedy',
        'Golden Globe Award for Best Actor in a Motion Picture – Musical or Comedy',
      ],
      [
        'golden-globe-lead-actress-drama',
        'Golden Globe Award for Best Actress in a Motion Picture – Drama',
      ],
      [
        'golden-globe-lead-actress-musical-comedy',
        'Golden Globe Award for Best Actress in a Motion Picture – Musical or Comedy',
      ],
      [
        'golden-globe-supporting-actor',
        'Golden Globe Award for Best Supporting Actor – Motion Picture',
      ],
      [
        'golden-globe-supporting-actress',
        'Golden Globe Award for Best Supporting Actress – Motion Picture',
      ],
    ]);
  });
});

describe('日本の映画賞の個人賞ページ', () => {
  it('キネマ旬報の個人賞6部門のページを定義している', () => {
    expect(
      personAwardDefinitions
        .filter(definition => definition.organizationName === 'Kinema Junpo')
        .map(definition => [definition.slug, definition.categoryNames[0]]),
    ).toEqual([
      ['kinema-junpo-director', '日本映画監督賞'],
      ['kinema-junpo-lead-actor', '主演男優賞'],
      ['kinema-junpo-lead-actress', '主演女優賞'],
      ['kinema-junpo-supporting-actor', '助演男優賞'],
      ['kinema-junpo-supporting-actress', '助演女優賞'],
      ['kinema-junpo-foreign-director', '外国映画監督賞'],
    ]);
  });

  it('毎日映画コンクールの個人賞7部門のページを定義している', () => {
    expect(
      personAwardDefinitions
        .filter(
          definition => definition.organizationName === 'Mainichi Film Awards',
        )
        .map(definition => [definition.slug, definition.categoryNames[0]]),
    ).toEqual([
      ['mainichi-director', '監督賞'],
      ['mainichi-lead-actor', '男優主演賞'],
      ['mainichi-lead-actress', '女優主演賞'],
      ['mainichi-supporting-actor', '男優助演賞'],
      ['mainichi-supporting-actress', '女優助演賞'],
      ['mainichi-lead-performance', '主演俳優賞'],
      ['mainichi-supporting-performance', '助演俳優賞'],
    ]);
  });

  it('ブルーリボン賞と報知映画賞の個人賞5部門のページを定義している', () => {
    expect(
      personAwardDefinitions
        .filter(definition =>
          ['Blue Ribbon Awards', 'Hochi Film Awards'].includes(
            definition.organizationName,
          ),
        )
        .map(definition => definition.slug),
    ).toEqual([
      'blue-ribbon-director',
      'blue-ribbon-lead-actor',
      'blue-ribbon-lead-actress',
      'blue-ribbon-supporting-actor',
      'blue-ribbon-supporting-actress',
      'hochi-director',
      'hochi-lead-actor',
      'hochi-lead-actress',
      'hochi-supporting-actor',
      'hochi-supporting-actress',
    ]);
  });

  it('ヨコハマ映画祭と日刊スポーツ映画大賞の個人賞5部門のページを定義している', () => {
    expect(
      personAwardDefinitions
        .filter(definition =>
          ['Yokohama Film Festival', 'Nikkan Sports Film Awards'].includes(
            definition.organizationName,
          ),
        )
        .map(definition => [definition.slug, definition.categoryNames[0]]),
    ).toEqual([
      ['yokohama-director', '監督賞'],
      ['yokohama-lead-actor', '主演男優賞'],
      ['yokohama-lead-actress', '主演女優賞'],
      ['yokohama-supporting-actor', '助演男優賞'],
      ['yokohama-supporting-actress', '助演女優賞'],
      ['nikkan-sports-director', '監督賞'],
      ['nikkan-sports-lead-actor', '主演男優賞'],
      ['nikkan-sports-lead-actress', '主演女優賞'],
      ['nikkan-sports-supporting-actor', '助演男優賞'],
      ['nikkan-sports-supporting-actress', '助演女優賞'],
    ]);
    expect(
      findPersonAwardOrganization('Yokohama Film Festival')?.shortLabel,
    ).toBe('ヨコハマ');
    expect(
      findPersonAwardOrganization('Nikkan Sports Film Awards')?.shortLabel,
    ).toBe('日刊');
  });

  it('個人賞の部門はDBの日本語名をそのまま表示に使う', () => {
    expect(japaneseAwardNames('Kinema Junpo', '外国映画監督賞')).toEqual({
      organization: 'キネマ旬報',
    });
    expect(
      findPersonAwardDefinition('Mainichi Film Awards', '主演俳優賞'),
    ).toMatchObject({
      slug: 'mainichi-lead-performance',
      role: 'actor',
    });
  });
});

describe('AwardsService 日本で観られるか', () => {
  let environment: Environment;
  let database: TestDatabase;
  let service: AwardsService;

  beforeEach(async () => {
    ({environment, database} = await createTestEnvironment());
    service = new AwardsService(environment);
    await seedCannes(database);
    await seedCannesCeremony(database, 'ceremony-2019', 2019, 72);
    await seedCannesCeremony(database, 'ceremony-2021', 2021, 74);
    await seedCannesCeremony(database, 'ceremony-2023', 2023, 76);
    await seedMovie(database, 'movie-watchable', 'Watchable Winner');
    await seedMovie(database, 'movie-rental', 'Rental Only Nominee');
    await seedMovie(database, 'movie-old', 'Old Unwatchable Winner', {
      jaTitle: '古い観られない映画',
    });
    await seedMovie(database, 'movie-new', 'New Unwatchable Nominee');
    await seedMovie(database, 'movie-unchecked', 'Unchecked Nominee');
    await database.insert(nominations).values([
      {
        movieUid: 'movie-old',
        ceremonyUid: 'ceremony-2019',
        categoryUid: 'cat-palme',
        isWinner: 1,
      },
      {
        movieUid: 'movie-watchable',
        ceremonyUid: 'ceremony-2021',
        categoryUid: 'cat-palme',
        isWinner: 1,
      },
      {
        movieUid: 'movie-rental',
        ceremonyUid: 'ceremony-2021',
        categoryUid: 'cat-palme',
      },
      {
        movieUid: 'movie-new',
        ceremonyUid: 'ceremony-2023',
        categoryUid: 'cat-palme',
      },
      {
        movieUid: 'movie-unchecked',
        ceremonyUid: 'ceremony-2023',
        categoryUid: 'cat-palme',
      },
    ]);
    await database.insert(movieAvailabilityChecks).values([
      {
        movieUid: 'movie-watchable',
        source: 'unext',
        status: 'ok',
        checkedAt: 1_700_000_000,
      },
      {
        movieUid: 'movie-rental',
        source: 'unext',
        status: 'ng',
        checkedAt: 1_700_000_000,
      },
      {
        movieUid: 'movie-rental',
        source: 'discas',
        status: 'ok',
        checkedAt: 1_700_000_000,
      },
      {
        movieUid: 'movie-old',
        source: 'unext',
        status: 'ok',
        checkedAt: 1_700_000_000,
      },
      {
        movieUid: 'movie-old',
        source: 'unext',
        status: 'ng',
        checkedAt: 1_700_000_100,
      },
      {
        movieUid: 'movie-old',
        source: 'tmdb',
        status: 'error',
        checkedAt: 1_700_000_100,
      },
      {
        movieUid: 'movie-new',
        source: 'tmdb',
        status: 'ng',
        checkedAt: 1_700_000_000,
      },
      {
        movieUid: 'movie-new',
        source: 'discas',
        status: 'ng',
        checkedAt: 1_700_000_000,
      },
    ]);
  });

  describe('getAwardBySlug', () => {
    it('ノミネート全体の判定を集計する', async () => {
      const result = await service.getAwardBySlug('palme-dor');

      expect(result?.availabilitySummary).toEqual({
        total: 5,
        watchable: 1,
        rentalOnly: 1,
        unwatchable: 2,
        unchecked: 1,
      });
    });

    it('受賞作の行に判定を付ける', async () => {
      const result = await service.getAwardBySlug('palme-dor');

      expect(
        result?.years.map(group =>
          group.movies.map(movie => [movie.uid, movie.availabilityStatus]),
        ),
      ).toEqual([
        [],
        [['movie-watchable', 'watchable']],
        [['movie-old', 'unwatchable']],
      ]);
    });

    it('受賞作の行に観られる視聴手段を付ける', async () => {
      const result = await service.getAwardBySlug('palme-dor');

      expect(result?.years[1].movies[0].availability).toEqual([
        {source: 'unext', detail: undefined, checkedAt: 1_700_000_000},
      ]);
    });

    it('観られない受賞作の行には視聴手段を付けない', async () => {
      const result = await service.getAwardBySlug('palme-dor');

      expect(result?.years[2].movies[0].availability).toBeUndefined();
    });

    it('受賞作の行に TMDb の最新の確認日を付ける', async () => {
      await database.insert(movieAvailabilityChecks).values([
        {
          movieUid: 'movie-watchable',
          source: 'tmdb',
          status: 'ng',
          checkedAt: 1_700_000_300,
        },
        {
          movieUid: 'movie-watchable',
          source: 'tmdb',
          status: 'ng',
          checkedAt: 1_700_000_500,
        },
        {
          movieUid: 'movie-watchable',
          source: 'unext',
          status: 'ok',
          checkedAt: 1_700_000_900,
        },
      ]);

      const result = await service.getAwardBySlug('palme-dor');

      expect(result?.years[1].movies[0].availabilityCheckedAt).toBe(
        1_700_000_500,
      );
    });

    it('TMDb の確認が error だけの受賞作には確認日を付けない', async () => {
      const result = await service.getAwardBySlug('palme-dor');

      expect(result?.years[2].movies[0].availabilityCheckedAt).toBeUndefined();
    });
  });

  describe('getAwardYear', () => {
    it('その年の判定を集計する', async () => {
      const result = await service.getAwardYear('palme-dor', 2021, []);

      expect(result?.availabilitySummary).toEqual({
        total: 2,
        watchable: 1,
        rentalOnly: 1,
        unwatchable: 0,
        unchecked: 0,
      });
    });

    it('作品ごとに判定を付ける', async () => {
      const result = await service.getAwardYear('palme-dor', 2023, []);

      expect(
        result?.movies.map(movie => [movie.uid, movie.availabilityStatus]),
      ).toEqual([
        ['movie-new', 'unwatchable'],
        ['movie-unchecked', 'unchecked'],
      ]);
    });
  });

  describe('getAwardUnavailable', () => {
    it('観られない作品だけを授賞式の年の新しい順に返す', async () => {
      const result = await service.getAwardUnavailable('palme-dor');

      expect(result?.movies.map(movie => movie.uid)).toEqual([
        'movie-new',
        'movie-old',
      ]);
    });

    it('作品に題名・受賞・授賞式の年を付ける', async () => {
      const result = await service.getAwardUnavailable('palme-dor');

      expect(result?.movies[1]).toEqual({
        uid: 'movie-old',
        title: '古い観られない映画',
        movieYear: 2020,
        posterUrl: undefined,
        isWinner: true,
        ceremonyYears: [2019],
      });
    });

    it('賞の名前と集計を返す', async () => {
      const result = await service.getAwardUnavailable('palme-dor');

      expect(result).toMatchObject({
        slug: 'palme-dor',
        grouping: 'year',
        availabilitySummary: {total: 5, unwatchable: 2},
      });
      expect(result?.name).toBeTruthy();
    });

    it('未知の slug は undefined', async () => {
      expect(
        await service.getAwardUnavailable('no-such-award'),
      ).toBeUndefined();
    });

    it('削除済みの映画は除く', async () => {
      await database
        .update(movies)
        .set({deletedAt: 1})
        .where(eq(movies.uid, 'movie-new'));

      const result = await service.getAwardUnavailable('palme-dor');

      expect(result?.movies.map(movie => movie.uid)).toEqual(['movie-old']);
    });
  });
});
