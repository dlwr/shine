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
import {translations} from '@shine/database/schema/translations';
import {migrate} from '@shine/database/testing';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {awardsRoutes} from '../routes/awards';

const currentDirectory = path.dirname(fileURLToPath(import.meta.url));
const migrationsFolder = path.resolve(
  currentDirectory,
  '../../../../packages/database/migrations',
);

async function createTestEnvironment(): Promise<Environment> {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'shine-test-'));
  const environment: Environment = {
    DATABASE_FILE_URL: `file:${path.join(directory, 'test.db')}`,
  };
  const database = getDatabase(environment);
  await migrate(database, {migrationsFolder});

  await database
    .insert(awardOrganizations)
    .values({uid: 'org-cannes', name: 'Cannes Film Festival'});
  await database.insert(awardCategories).values({
    uid: 'cat-palme',
    organizationUid: 'org-cannes',
    name: "Palme d'Or",
  });
  await database.insert(awardCeremonies).values({
    uid: 'ceremony-2023',
    organizationUid: 'org-cannes',
    year: 2023,
  });
  await database.insert(movies).values({uid: 'movie-a', year: 2023});
  await database.insert(translations).values({
    resourceType: 'movie_title',
    resourceUid: 'movie-a',
    languageCode: 'en',
    content: 'Anatomy of a Fall',
    isDefault: 1,
  });
  await database.insert(nominations).values({
    movieUid: 'movie-a',
    ceremonyUid: 'ceremony-2023',
    categoryUid: 'cat-palme',
    isWinner: 1,
  });

  return environment;
}

describe('GET /awards', () => {
  let environment: Environment;

  beforeEach(async () => {
    environment = await createTestEnvironment();
  });

  it('returns award summaries', async () => {
    const response = await awardsRoutes.request('/', {}, environment);

    expect(response.status).toBe(200);
    const body = (await response.json()) as {awards: Array<{slug: string}>};
    expect(body.awards.map(award => award.slug)).toEqual(['palme-dor']);
  });
});

describe('GET /awards/:slug', () => {
  let environment: Environment;

  beforeEach(async () => {
    environment = await createTestEnvironment();
  });

  it('returns the award detail', async () => {
    const response = await awardsRoutes.request('/palme-dor', {}, environment);

    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      slug: string;
      years: Array<{year: number}>;
    };
    expect(body.slug).toBe('palme-dor');
    expect(body.years[0]?.year).toBe(2023);
  });

  it('returns 404 for an unknown slug', async () => {
    const response = await awardsRoutes.request(
      '/no-such-award',
      {},
      environment,
    );

    expect(response.status).toBe(404);
  });
});

function createStubKv(): KVNamespace {
  const store = new Map<string, string>();
  return {
    async get(key: string) {
      const value = store.get(key);
      return value === undefined ? undefined : JSON.parse(value);
    },
    async put(key: string, value: string) {
      store.set(key, value);
    },
    async delete(key: string) {
      store.delete(key);
    },
  } as unknown as KVNamespace;
}

describe('GET /awards/:slug/:year', () => {
  let environment: Environment;

  beforeEach(async () => {
    environment = await createTestEnvironment();
    const database = getDatabase(environment);
    await database.insert(awardCeremonies).values([
      {uid: 'ceremony-2019', organizationUid: 'org-cannes', year: 2019},
      {uid: 'ceremony-2021', organizationUid: 'org-cannes', year: 2021},
    ]);
    await database.insert(movies).values({uid: 'movie-b', year: 2019});
    await database.insert(nominations).values({
      movieUid: 'movie-b',
      ceremonyUid: 'ceremony-2019',
      categoryUid: 'cat-palme',
      isWinner: 1,
    });
  });

  it('ノミネートのある前の回の年を返す', async () => {
    const response = await awardsRoutes.request(
      '/palme-dor/2023',
      {},
      environment,
    );
    const body = (await response.json()) as {previousYear?: number};

    expect(body.previousYear).toBe(2019);
  });

  it('最新の回では次の年を返さない', async () => {
    const response = await awardsRoutes.request(
      '/palme-dor/2023',
      {},
      environment,
    );
    const body = (await response.json()) as {nextYear?: number};

    expect(body.nextYear).toBeUndefined();
  });
});

describe('GET /awards/:slug/unavailable', () => {
  let environment: Environment;

  beforeEach(async () => {
    environment = await createTestEnvironment();
    const database = getDatabase(environment);
    await database.insert(movieAvailabilityChecks).values([
      {movieUid: 'movie-a', source: 'unext', status: 'ng'},
      {movieUid: 'movie-a', source: 'tmdb', status: 'ng'},
    ]);
  });

  it('観られない作品の一覧を返す', async () => {
    const response = await awardsRoutes.request(
      '/palme-dor/unavailable',
      {},
      environment,
    );

    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      slug: string;
      movies: Array<{uid: string}>;
      availabilitySummary: {unwatchable: number};
    };
    expect(body.slug).toBe('palme-dor');
    expect(body.movies.map(movie => movie.uid)).toEqual(['movie-a']);
    expect(body.availabilitySummary.unwatchable).toBe(1);
  });

  it('未知の slug には 404 を返す', async () => {
    const response = await awardsRoutes.request(
      '/no-such-award/unavailable',
      {},
      environment,
    );

    expect(response.status).toBe(404);
  });

  it('KV に載せる', async () => {
    environment.CACHE_KV = createStubKv();

    const first = await awardsRoutes.request(
      '/palme-dor/unavailable',
      {},
      environment,
    );
    const second = await awardsRoutes.request(
      '/palme-dor/unavailable',
      {},
      environment,
    );

    expect(first.headers.get('X-Cache-Status')).toBe('MISS');
    expect(second.headers.get('X-Cache-Status')).toBe('HIT');
  });
});

describe('X-Cache-Status header', () => {
  it('returns MISS on first request and HIT on second', async () => {
    const environment = await createTestEnvironment();
    environment.CACHE_KV = createStubKv();

    const first = await awardsRoutes.request('/', {}, environment);
    expect(first.headers.get('X-Cache-Status')).toBe('MISS');

    const second = await awardsRoutes.request('/', {}, environment);
    expect(second.headers.get('X-Cache-Status')).toBe('HIT');
  });
});

describe('edge TTL of KV reads', () => {
  it('lets the colo keep the awards list for 10 minutes', async () => {
    const environment = await createTestEnvironment();
    const get = vi.fn().mockResolvedValue(undefined);
    environment.CACHE_KV = {
      get,
      put: vi.fn(),
      delete: vi.fn(),
    } as unknown as KVNamespace;

    await awardsRoutes.request('/', {}, environment);

    expect(get).toHaveBeenCalledWith(
      'awards:list:v20',
      expect.objectContaining({type: 'json', cacheTtl: 600}),
    );
  });
});

describe('GET /awards/:slug の視聴可否の取り直し', () => {
  const DAY = 24 * 60 * 60;
  let environment: Environment;
  let fetchMock: ReturnType<typeof vi.fn>;

  async function insertTmdbCheck(daysAgo: number) {
    await getDatabase(environment)
      .insert(movieAvailabilityChecks)
      .values({
        movieUid: 'movie-a',
        source: 'tmdb',
        status: 'ng',
        checkedAt: Math.floor(Date.now() / 1000) - daysAgo * DAY,
      });
  }

  async function tmdbChecks() {
    return getDatabase(environment)
      .select({status: movieAvailabilityChecks.status})
      .from(movieAvailabilityChecks)
      .where(eq(movieAvailabilityChecks.movieUid, 'movie-a'));
  }

  beforeEach(async () => {
    environment = {
      ...(await createTestEnvironment()),
      CACHE_KV: createStubKv(),
      TMDB_API_KEY: 'key',
    };
    await getDatabase(environment)
      .update(movies)
      .set({tmdbId: 915_935})
      .where(eq(movies.uid, 'movie-a'));
    fetchMock = vi.fn(async () =>
      Response.json({
        results: {JP: {flatrate: [{provider_name: 'Netflix'}]}},
      }),
    );
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('確認が 7 日より古い受賞作の確認を足す', async () => {
    await insertTmdbCheck(8);

    await awardsRoutes.request('/palme-dor', {}, environment);

    const checks = await tmdbChecks();
    expect(checks.map(check => check.status)).toEqual(['ng', 'ok']);
  });

  it('確認を足したら賞ページのキャッシュを消す', async () => {
    await insertTmdbCheck(8);

    await awardsRoutes.request('/palme-dor', {}, environment);

    expect(
      await environment.CACHE_KV!.get('awards:palme-dor:v11'),
    ).toBeUndefined();
  });

  it('確認が 7 日以内なら TMDb に聞かない', async () => {
    await insertTmdbCheck(6);

    await awardsRoutes.request('/palme-dor', {}, environment);

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('確認が 7 日以内ならキャッシュを残す', async () => {
    await insertTmdbCheck(6);

    await awardsRoutes.request('/palme-dor', {}, environment);

    expect(
      await environment.CACHE_KV!.get('awards:palme-dor:v11'),
    ).toBeDefined();
  });

  it('TMDb が失敗しても、同じ賞では 10 分のあいだ聞き直さない', async () => {
    fetchMock.mockImplementation(async () => new Response('', {status: 500}));
    await insertTmdbCheck(8);

    await awardsRoutes.request('/palme-dor', {}, environment);
    await awardsRoutes.request('/palme-dor', {}, environment);

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('個人賞のページでも、受賞者の対象作の確認を足す', async () => {
    const database = getDatabase(environment);
    await database.insert(awardCategories).values({
      uid: 'cat-director',
      organizationUid: 'org-cannes',
      name: 'Best Director',
    });
    await database
      .insert(people)
      .values({uid: 'person-triet', tmdbId: 1, name: 'Justine Triet'});
    await database.insert(nominations).values({
      movieUid: 'movie-a',
      ceremonyUid: 'ceremony-2023',
      categoryUid: 'cat-director',
      personUid: 'person-triet',
      isWinner: 1,
    });
    await insertTmdbCheck(8);

    await awardsRoutes.request('/cannes-best-director', {}, environment);

    const checks = await tmdbChecks();
    expect(checks.map(check => check.status)).toEqual(['ng', 'ok']);
  });

  it('TMDb の鍵が無ければ確認を足さない', async () => {
    environment.TMDB_API_KEY = undefined;
    await insertTmdbCheck(8);

    await awardsRoutes.request('/palme-dor', {}, environment);

    expect(await tmdbChecks()).toHaveLength(1);
  });
});
