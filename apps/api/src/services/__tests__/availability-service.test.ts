import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {getDatabase, type Environment} from '@shine/database';
import {movieAvailabilityChecks} from '@shine/database/schema/movie-availability-checks';
import {movies} from '@shine/database/schema/movies';
import {translations} from '@shine/database/schema/translations';
import {migrate} from '@shine/database/testing';
import {beforeEach, describe, expect, it} from 'vitest';
import {
  AvailabilityService,
  buildOnDemandRunners,
} from '../availability-service';
import type {SourceRunners} from '@shine/availability';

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

async function seedMovie(database: TestDatabase): Promise<void> {
  await database
    .insert(movies)
    .values({uid: 'movie-a', year: 2023, tmdbId: 123});
  await database.insert(translations).values([
    {
      resourceType: 'movie_title',
      resourceUid: 'movie-a',
      languageCode: 'ja',
      content: '落下の解剖学',
    },
    {
      resourceType: 'movie_title',
      resourceUid: 'movie-a',
      languageCode: 'en',
      content: 'Anatomy of a Fall',
      isDefault: 1,
    },
  ]);
}

describe('AvailabilityService.checkMovie', () => {
  let environment: Environment;
  let database: TestDatabase;

  beforeEach(async () => {
    ({environment, database} = await createTestEnvironment());
  });

  it('存在しない映画にはundefinedを返す', async () => {
    const service = new AvailabilityService(environment);
    const result = await service.checkMovie('no-such-movie', {});
    expect(result).toBeUndefined();
  });

  it('邦題だけをランナーへ渡す', async () => {
    await seedMovie(database);
    let receivedTitles: string[] = [];
    const runners: SourceRunners = {
      async unext(movie) {
        receivedTitles = movie.japaneseTitles;
        return {source: 'unext', status: 'ok', detail: 'Matched'};
      },
    };

    const service = new AvailabilityService(environment);
    await service.checkMovie('movie-a', runners);

    expect(receivedTitles).toEqual(['落下の解剖学']);
  });

  it('チェック結果を保存しokのみをavailabilityとして返す', async () => {
    await seedMovie(database);
    const runners: SourceRunners = {
      async unext() {
        return {source: 'unext', status: 'ok', detail: 'Matched: 落下の解剖学'};
      },
      async discas() {
        return {source: 'discas', status: 'ng', detail: 'No match'};
      },
    };

    const service = new AvailabilityService(environment);
    const result = await service.checkMovie('movie-a', runners);

    expect(result?.availability).toHaveLength(1);
    expect(result?.availability[0]).toMatchObject({
      source: 'unext',
      detail: 'Matched: 落下の解剖学',
    });

    const saved = await database.select().from(movieAvailabilityChecks);
    expect(saved).toHaveLength(2);
  });

  it('新鮮なキャッシュがあれば外部チェックを行わない', async () => {
    await seedMovie(database);
    await database.insert(movieAvailabilityChecks).values({
      movieUid: 'movie-a',
      source: 'unext',
      status: 'ok',
      detail: 'Matched (cached)',
      checkedAt: Math.floor(Date.now() / 1000) - 60,
    });

    let isRunnerCalled = false;
    const runners: SourceRunners = {
      async unext() {
        isRunnerCalled = true;
        return {source: 'unext', status: 'ok', detail: 'fresh'};
      },
    };

    const service = new AvailabilityService(environment);
    const result = await service.checkMovie('movie-a', runners);

    expect(isRunnerCalled).toBe(false);
    expect(result?.availability[0]?.detail).toBe('Matched (cached)');
  });

  it('古い結果があれば即座に返し、再確認は defer に渡す', async () => {
    await seedMovie(database);
    const staleEpoch = Math.floor(Date.now() / 1000) - 30 * 24 * 60 * 60;
    await database.insert(movieAvailabilityChecks).values({
      movieUid: 'movie-a',
      source: 'unext',
      status: 'ok',
      detail: 'Matched (stale)',
      checkedAt: staleEpoch,
    });

    let runnerCalls = 0;
    const runners: SourceRunners = {
      async unext() {
        runnerCalls++;
        return {source: 'unext', status: 'ng', detail: 'gone'};
      },
    };
    const deferred: Array<Promise<void>> = [];

    const service = new AvailabilityService(environment);
    const result = await service.checkMovie('movie-a', runners, {
      defer(task) {
        deferred.push(task);
      },
    });

    expect(result?.availability).toEqual([
      {source: 'unext', detail: 'Matched (stale)', checkedAt: staleEpoch},
    ]);
    expect(deferred).toHaveLength(1);

    await Promise.all(deferred);
    expect(runnerCalls).toBe(1);
    const saved = await database.select().from(movieAvailabilityChecks);
    expect(saved.map(row => row.status)).toEqual(['ok', 'ng']);
  });

  it('一度も確認していない映画は defer があっても同期で確認する', async () => {
    await seedMovie(database);
    const runners: SourceRunners = {
      async unext() {
        return {source: 'unext', status: 'ok', detail: 'Matched now'};
      },
    };
    const deferred: Array<Promise<void>> = [];

    const service = new AvailabilityService(environment);
    const result = await service.checkMovie('movie-a', runners, {
      defer(task) {
        deferred.push(task);
      },
    });

    expect(result?.availability[0]?.detail).toBe('Matched now');
    expect(deferred).toHaveLength(0);
  });

  it('新鮮な結果だけなら再確認を予約しない', async () => {
    await seedMovie(database);
    await database.insert(movieAvailabilityChecks).values({
      movieUid: 'movie-a',
      source: 'unext',
      status: 'ok',
      detail: 'Matched (cached)',
      checkedAt: Math.floor(Date.now() / 1000) - 60,
    });
    const runners: SourceRunners = {
      async unext() {
        throw new Error('should not run');
      },
    };
    const deferred: Array<Promise<void>> = [];

    const service = new AvailabilityService(environment);
    const result = await service.checkMovie('movie-a', runners, {
      defer(task) {
        deferred.push(task);
      },
    });

    expect(result?.availability[0]?.detail).toBe('Matched (cached)');
    expect(deferred).toHaveLength(0);
  });

  it('defer が無ければ古い結果を待って確認し直す', async () => {
    await seedMovie(database);
    await database.insert(movieAvailabilityChecks).values({
      movieUid: 'movie-a',
      source: 'unext',
      status: 'ok',
      detail: 'Matched (stale)',
      checkedAt: Math.floor(Date.now() / 1000) - 30 * 24 * 60 * 60,
    });
    const runners: SourceRunners = {
      async unext() {
        return {source: 'unext', status: 'ok', detail: 'Matched again'};
      },
    };

    const service = new AvailabilityService(environment);
    const result = await service.checkMovie('movie-a', runners);

    expect(result?.availability[0]?.detail).toBe('Matched again');
  });
});

describe('AvailabilityService.checkMovie の既知の結果', () => {
  let environment: Environment;
  let database: TestDatabase;

  beforeEach(async () => {
    ({environment, database} = await createTestEnvironment());
    await seedMovie(database);
  });

  it('runner を渡していない source の既知の結果も返す', async () => {
    const staleEpoch = Math.floor(Date.now() / 1000) - 30 * 24 * 60 * 60;
    await database.insert(movieAvailabilityChecks).values({
      movieUid: 'movie-a',
      source: 'discas',
      status: 'ok',
      detail: 'Matched (stale)',
      checkedAt: staleEpoch,
    });
    const runners: SourceRunners = {
      async unext() {
        return {source: 'unext', status: 'ng', detail: 'gone'};
      },
    };

    const service = new AvailabilityService(environment);
    const result = await service.checkMovie('movie-a', runners, {
      defer() {},
    });

    expect(result?.availability).toEqual([
      {source: 'discas', detail: 'Matched (stale)', checkedAt: staleEpoch},
    ]);
  });
});

describe('buildOnDemandRunners', () => {
  it('日本国外の訪問では DISCAS の runner を作らない', () => {
    const runners = buildOnDemandRunners({}, fetch, {visitorCountry: 'SG'});

    expect(Object.keys(runners)).toEqual(['tmdb', 'unext']);
  });

  it('日本の訪問では DISCAS の runner を作る', () => {
    const runners = buildOnDemandRunners({}, fetch, {visitorCountry: 'JP'});

    expect(Object.keys(runners)).toEqual(['tmdb', 'unext', 'discas']);
  });

  it('訪問者の国が分からなければ DISCAS の runner を作る', () => {
    const runners = buildOnDemandRunners({});

    expect(Object.keys(runners)).toEqual(['tmdb', 'unext', 'discas']);
  });
});

describe('AvailabilityService.loadKnown', () => {
  let environment: Environment;
  let database: TestDatabase;

  beforeEach(async () => {
    ({environment, database} = await createTestEnvironment());
    await seedMovie(database);
  });

  it('一度も確認していなければ空で確認を求める', async () => {
    const service = new AvailabilityService(environment);

    expect(await service.loadKnown('movie-a')).toEqual({
      availability: [],
      needsCheck: true,
    });
  });

  it('新鮮な結果だけなら source ごとの最新の ok を返し確認を求めない', async () => {
    const now = Math.floor(Date.now() / 1000);
    await database.insert(movieAvailabilityChecks).values([
      {
        movieUid: 'movie-a',
        source: 'tmdb',
        status: 'ng',
        detail: 'old',
        checkedAt: now - 120,
      },
      {
        movieUid: 'movie-a',
        source: 'tmdb',
        status: 'ok',
        detail: 'U-NEXT(見放題)',
        checkedAt: now - 60,
      },
      {
        movieUid: 'movie-a',
        source: 'discas',
        status: 'ng',
        detail: 'Not found',
        checkedAt: now - 60,
      },
    ]);
    const service = new AvailabilityService(environment);

    expect(await service.loadKnown('movie-a')).toEqual({
      availability: [
        {source: 'tmdb', detail: 'U-NEXT(見放題)', checkedAt: now - 60},
      ],
      needsCheck: false,
    });
  });

  it('古い結果があれば結果を返したうえで確認を求める', async () => {
    const staleEpoch = Math.floor(Date.now() / 1000) - 30 * 24 * 60 * 60;
    await database.insert(movieAvailabilityChecks).values({
      movieUid: 'movie-a',
      source: 'unext',
      status: 'ok',
      detail: 'Matched (stale)',
      checkedAt: staleEpoch,
    });
    const service = new AvailabilityService(environment);

    expect(await service.loadKnown('movie-a')).toEqual({
      availability: [
        {source: 'unext', detail: 'Matched (stale)', checkedAt: staleEpoch},
      ],
      needsCheck: true,
    });
  });

  it('オンデマンドで確認しない source の結果は含めない', async () => {
    await database.insert(movieAvailabilityChecks).values({
      movieUid: 'movie-a',
      source: 'geo',
      status: 'ok',
      detail: 'Matched',
      checkedAt: Math.floor(Date.now() / 1000) - 60,
    });
    const service = new AvailabilityService(environment);

    expect(await service.loadKnown('movie-a')).toEqual({
      availability: [],
      needsCheck: true,
    });
  });
});
