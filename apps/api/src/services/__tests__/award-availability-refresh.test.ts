import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {eq, getDatabase, type Database} from '@shine/database';
import {movieAvailabilityChecks} from '@shine/database/schema/movie-availability-checks';
import {movies} from '@shine/database/schema/movies';
import {migrate} from '@shine/database/testing';
import {beforeEach, describe, expect, it, vi} from 'vitest';
import type {AwardMovieEntry} from '../../types/awards';
import {
  refreshStaleTmdbChecks,
  staleAvailabilityCandidates,
} from '../award-availability-refresh';

const currentDirectory = path.dirname(fileURLToPath(import.meta.url));
const migrationsFolder = path.resolve(
  currentDirectory,
  '../../../../../packages/database/migrations',
);

const DAY = 24 * 60 * 60;
const NOW = 1_800_000_000;

function entry(uid: string, availabilityCheckedAt?: number): AwardMovieEntry {
  return {
    uid,
    title: uid,
    movieYear: 2000,
    posterUrl: undefined,
    isWinner: true,
    availabilityStatus: 'unchecked',
    availabilityCheckedAt,
  };
}

function awardOf(...movieEntries: AwardMovieEntry[]) {
  return {
    years: [
      {
        year: 2000,
        ceremonyNumber: undefined,
        filmCount: 0,
        movies: movieEntries,
      },
    ],
  };
}

describe('取り直す候補', () => {
  it('確認が 7 日より古い映画だけを選ぶ', () => {
    const award = awardOf(
      entry('eight-days', NOW - 8 * DAY),
      entry('six-days', NOW - 6 * DAY),
      entry('today', NOW),
    );

    expect(staleAvailabilityCandidates(award, NOW)).toEqual(['eight-days']);
  });

  it('確認の古い順に並べる', () => {
    const award = awardOf(
      entry('ten-days', NOW - 10 * DAY),
      entry('thirty-days', NOW - 30 * DAY),
      entry('twenty-days', NOW - 20 * DAY),
    );

    expect(staleAvailabilityCandidates(award, NOW)).toEqual([
      'thirty-days',
      'twenty-days',
      'ten-days',
    ]);
  });

  it('確認日の無い映画は確認日のある映画の後に回す', () => {
    const award = awardOf(
      entry('never-a'),
      entry('ten-days', NOW - 10 * DAY),
      entry('never-b'),
      entry('twenty-days', NOW - 20 * DAY),
    );

    expect(staleAvailabilityCandidates(award, NOW)).toEqual([
      'twenty-days',
      'ten-days',
      'never-a',
      'never-b',
    ]);
  });

  it('20 本で打ち切る', () => {
    const award = awardOf(
      ...Array.from({length: 25}, (_, index) =>
        entry(`movie-${index}`, NOW - (40 - index) * DAY),
      ),
    );

    expect(staleAvailabilityCandidates(award, NOW)).toHaveLength(20);
  });

  it('複数の回に出た映画は 1 度だけ数える', () => {
    const award = {
      years: [
        ...awardOf(entry('twice', NOW - 10 * DAY)).years,
        ...awardOf(entry('twice', NOW - 10 * DAY)).years,
      ],
    };

    expect(staleAvailabilityCandidates(award, NOW)).toEqual(['twice']);
  });
});

function providersResponse(flatrate: string[]): Response {
  return Response.json({
    results: {
      JP: {flatrate: flatrate.map(name => ({provider_name: name}))},
    },
  });
}

describe('TMDb の確認の取り直し', () => {
  let database: Database;

  async function latestTmdbChecks(movieUid: string) {
    return database
      .select({
        status: movieAvailabilityChecks.status,
        detail: movieAvailabilityChecks.detail,
        checkedAt: movieAvailabilityChecks.checkedAt,
      })
      .from(movieAvailabilityChecks)
      .where(eq(movieAvailabilityChecks.movieUid, movieUid))
      .orderBy(movieAvailabilityChecks.checkedAt);
  }

  beforeEach(async () => {
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'shine-test-'));
    database = getDatabase({
      DATABASE_FILE_URL: `file:${path.join(directory, 'test.db')}`,
    });
    await migrate(database, {migrationsFolder});

    await database.insert(movies).values([
      {uid: 'movie-stale-ok', year: 2000, tmdbId: 101},
      {uid: 'movie-stale-ng', year: 2001, tmdbId: 102},
      {uid: 'movie-fresh', year: 2002, tmdbId: 103},
      {uid: 'movie-without-tmdb', year: 2003},
      {uid: 'movie-deleted', year: 2004, tmdbId: 105, deletedAt: 1},
    ]);
    await database.insert(movieAvailabilityChecks).values([
      {
        movieUid: 'movie-stale-ok',
        source: 'tmdb',
        status: 'ok',
        detail: 'Hulu(見放題)',
        checkedAt: NOW - 8 * DAY,
      },
      {
        movieUid: 'movie-stale-ng',
        source: 'tmdb',
        status: 'ng',
        detail: 'No JP providers',
        checkedAt: NOW - 8 * DAY,
      },
      {
        movieUid: 'movie-fresh',
        source: 'tmdb',
        status: 'ng',
        detail: 'No JP providers',
        checkedAt: NOW - 2 * DAY,
      },
    ]);
  });

  it('7 日より古い確認の映画に新しい確認を足す', async () => {
    const fetchImpl = vi.fn(async () => providersResponse(['Netflix']));

    await refreshStaleTmdbChecks(database, ['movie-stale-ok'], {
      apiKey: 'key',
      nowEpoch: NOW,
      fetchImpl,
    });

    const checks = await latestTmdbChecks('movie-stale-ok');
    expect(checks.at(-1)).toEqual({
      status: 'ok',
      detail: 'Netflix(見放題)',
      checkedAt: NOW,
    });
  });

  it('配信なしの確認も 7 日で取り直す', async () => {
    const fetchImpl = vi.fn(async () => providersResponse(['U-NEXT']));

    await refreshStaleTmdbChecks(database, ['movie-stale-ng'], {
      apiKey: 'key',
      nowEpoch: NOW,
      fetchImpl,
    });

    const checks = await latestTmdbChecks('movie-stale-ng');
    expect(checks.at(-1)?.status).toBe('ok');
  });

  it('7 日以内に確認済みの映画は TMDb に聞かない', async () => {
    const fetchImpl = vi.fn(async () => providersResponse(['Netflix']));

    await refreshStaleTmdbChecks(database, ['movie-fresh'], {
      apiKey: 'key',
      nowEpoch: NOW,
      fetchImpl,
    });

    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('TMDb の ID が無い映画は TMDb に聞かない', async () => {
    const fetchImpl = vi.fn(async () => providersResponse(['Netflix']));

    await refreshStaleTmdbChecks(database, ['movie-without-tmdb'], {
      apiKey: 'key',
      nowEpoch: NOW,
      fetchImpl,
    });

    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('論理削除された映画は TMDb に聞かない', async () => {
    const fetchImpl = vi.fn(async () => providersResponse(['Netflix']));

    await refreshStaleTmdbChecks(database, ['movie-deleted'], {
      apiKey: 'key',
      nowEpoch: NOW,
      fetchImpl,
    });

    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('TMDb が失敗したら確認を足さない', async () => {
    const fetchImpl = vi.fn(async () => new Response('', {status: 500}));

    await refreshStaleTmdbChecks(database, ['movie-stale-ok'], {
      apiKey: 'key',
      nowEpoch: NOW,
      fetchImpl,
    });

    expect(await latestTmdbChecks('movie-stale-ok')).toHaveLength(1);
  });

  it('足した確認の本数を返す', async () => {
    const fetchImpl = vi.fn(async () => providersResponse(['Netflix']));

    const {refreshed} = await refreshStaleTmdbChecks(
      database,
      ['movie-stale-ok', 'movie-stale-ng', 'movie-fresh', 'movie-without-tmdb'],
      {apiKey: 'key', nowEpoch: NOW, fetchImpl},
    );

    expect(refreshed).toBe(2);
  });

  it('すでに 7 日以内に確認済みだった本数を返す', async () => {
    const fetchImpl = vi.fn(async () => providersResponse(['Netflix']));

    const {alreadyFresh} = await refreshStaleTmdbChecks(
      database,
      ['movie-stale-ok', 'movie-stale-ng', 'movie-fresh', 'movie-without-tmdb'],
      {apiKey: 'key', nowEpoch: NOW, fetchImpl},
    );

    expect(alreadyFresh).toBe(1);
  });
});
