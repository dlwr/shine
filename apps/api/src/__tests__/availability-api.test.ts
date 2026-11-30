import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {getDatabase, type Environment} from '@shine/database';
import {movieAvailabilityChecks} from '@shine/database/schema/movie-availability-checks';
import {movies} from '@shine/database/schema/movies';
import {translations} from '@shine/database/schema/translations';
import {migrate} from '@shine/database/testing';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {moviesRoutes} from '../routes/movies';

const currentDirectory = path.dirname(fileURLToPath(import.meta.url));
const migrationsFolder = path.resolve(
  currentDirectory,
  '../../../../packages/database/migrations',
);

async function createTestEnvironment(): Promise<{
  environment: Environment;
  database: ReturnType<typeof getDatabase>;
}> {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'shine-test-'));
  const environment: Environment = {
    DATABASE_FILE_URL: `file:${path.join(directory, 'test.db')}`,
  };
  const database = getDatabase(environment);
  await migrate(database, {migrationsFolder});

  await database.insert(movies).values({uid: 'movie-a', year: 2023});
  await database.insert(translations).values({
    resourceType: 'movie_title',
    resourceUid: 'movie-a',
    languageCode: 'ja',
    content: '落下の解剖学',
  });

  return {environment, database};
}

describe('POST /movies/:id/availability/check', () => {
  let environment: Environment;
  let database: ReturnType<typeof getDatabase>;

  beforeEach(async () => {
    ({environment, database} = await createTestEnvironment());
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('unavailable', {status: 503})),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('存在しない映画には404を返す', async () => {
    const response = await moviesRoutes.request(
      '/no-such-movie/availability/check',
      {method: 'POST'},
      environment,
    );

    expect(response.status).toBe(404);
  });

  it('新鮮なキャッシュがあればokの結果を返す', async () => {
    await database.insert(movieAvailabilityChecks).values({
      movieUid: 'movie-a',
      source: 'unext',
      status: 'ok',
      detail: 'Matched: 落下の解剖学',
      checkedAt: Math.floor(Date.now() / 1000) - 60,
    });

    const response = await moviesRoutes.request(
      '/movie-a/availability/check',
      {method: 'POST'},
      environment,
    );

    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      availability: Array<{source: string; detail?: string}>;
    };
    expect(body.availability).toHaveLength(1);
    expect(body.availability[0]?.source).toBe('unext');
  });

  it('古い結果があれば外部確認を待たずにそれを返す', async () => {
    await database.insert(movieAvailabilityChecks).values({
      movieUid: 'movie-a',
      source: 'unext',
      status: 'ok',
      detail: 'Matched (stale)',
      checkedAt: Math.floor(Date.now() / 1000) - 30 * 24 * 60 * 60,
    });
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Promise<Response>(() => {})),
    );

    const response = await moviesRoutes.request(
      '/movie-a/availability/check',
      {method: 'POST'},
      environment,
      {waitUntil: vi.fn(), passThroughOnException: vi.fn(), props: {}},
    );

    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      availability: Array<{source: string; detail?: string}>;
    };
    expect(body.availability).toEqual([
      expect.objectContaining({source: 'unext', detail: 'Matched (stale)'}),
    ]);
  });

  it('日本国外の訪問では DISCAS へ取りに行かない', async () => {
    await database.insert(movieAvailabilityChecks).values({
      movieUid: 'movie-a',
      source: 'discas',
      status: 'ok',
      detail: 'Matched (stale)',
      checkedAt: Math.floor(Date.now() / 1000) - 30 * 24 * 60 * 60,
    });
    const fetchMock = vi.fn(
      async () => new Response('unavailable', {status: 503}),
    );
    vi.stubGlobal('fetch', fetchMock);
    const request = new Request('http://localhost/movie-a/availability/check', {
      method: 'POST',
    });
    Object.defineProperty(request, 'cf', {value: {country: 'SG'}});
    const background: Array<Promise<unknown>> = [];

    await moviesRoutes.fetch(request, environment, {
      waitUntil(task: Promise<unknown>) {
        background.push(task);
      },
      passThroughOnException: vi.fn(),
      props: {},
    });
    await Promise.all(background);

    const urls = fetchMock.mock.calls.map(call => String(call.at(0)));
    expect(urls.filter(url => url.includes('tsite.jp'))).toEqual([]);
  });

  it('同一IPからの過剰リクエストには429を返す', async () => {
    await database.insert(movieAvailabilityChecks).values([
      {
        movieUid: 'movie-a',
        source: 'unext',
        status: 'ok',
        detail: 'Matched',
        checkedAt: Math.floor(Date.now() / 1000) - 60,
      },
      {
        movieUid: 'movie-a',
        source: 'discas',
        status: 'ng',
        detail: 'No match',
        checkedAt: Math.floor(Date.now() / 1000) - 60,
      },
      {
        movieUid: 'movie-a',
        source: 'tmdb',
        status: 'ng',
        detail: 'No JP providers',
        checkedAt: Math.floor(Date.now() / 1000) - 60,
      },
    ]);

    let lastStatus = 0;
    for (let index = 0; index < 31; index++) {
      const response = await moviesRoutes.request(
        '/movie-a/availability/check',
        {method: 'POST', headers: {'cf-connecting-ip': '203.0.113.7'}},
        environment,
      );
      lastStatus = response.status;
    }

    expect(lastStatus).toBe(429);
  });

  it('上限を超えたら 429 を返す', async () => {
    const response = await moviesRoutes.request(
      '/movie-a/availability/check',
      {method: 'POST', headers: {'cf-connecting-ip': '203.0.113.7'}},
      {
        ...environment,
        AVAILABILITY_RATE_LIMITER: {
          async limit() {
            return {success: false};
          },
        },
      },
    );

    expect(response.status).toBe(429);
  });

  it('service binding 越しでも訪問者の IP で数える', async () => {
    const keys: string[] = [];

    await moviesRoutes.request(
      '/no-such-movie/availability/check',
      {method: 'POST', headers: {'x-real-ip': '203.0.113.9'}},
      {
        ...environment,
        AVAILABILITY_RATE_LIMITER: {
          async limit({key}) {
            keys.push(key);
            return {success: true};
          },
        },
      },
    );

    expect(keys).toEqual(['203.0.113.9']);
  });
});
