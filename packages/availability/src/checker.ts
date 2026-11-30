import {and, eq, getDatabase, inArray, ne} from '@shine/database';
import {movieAvailabilityChecks} from '@shine/database/schema/movie-availability-checks';
import type {
  AvailabilitySource,
  AvailabilityStatus,
  SourceCheckResult,
} from './types';

const DAY_SECONDS = 24 * 60 * 60;
const OK_TTL_SECONDS = 7 * DAY_SECONDS;
const NG_TTL_SECONDS = 90 * DAY_SECONDS;

export type MovieToCheck = {
  uid: string;
  // U-NEXT・DISCAS の検索と照合に使う。原題で探すと同名の別作品や楽曲に当たる
  japaneseTitles: string[];
  tmdbId?: number;
  imdbId?: string;
  year?: number;
};

export type SourceRunner = (movie: MovieToCheck) => Promise<SourceCheckResult>;

export type SourceRunners = Partial<Record<AvailabilitySource, SourceRunner>>;

export type AvailabilityDecision = {
  available: boolean;
  results: Array<SourceCheckResult & {fromCache: boolean}>;
};

type Database = ReturnType<typeof getDatabase>;

function isFresh(
  status: AvailabilityStatus,
  checkedAt: number,
  nowEpoch: number,
): boolean {
  if (status === 'ok') {
    return nowEpoch - checkedAt <= OK_TTL_SECONDS;
  }

  if (status === 'ng') {
    return nowEpoch - checkedAt <= NG_TTL_SECONDS;
  }

  return false;
}

async function loadKnownResult(
  database: Database,
  movieUid: string,
  source: AvailabilitySource,
  nowEpoch: number,
): Promise<{result: SourceCheckResult; isFresh: boolean} | undefined> {
  const rows = await database
    .select({
      status: movieAvailabilityChecks.status,
      detail: movieAvailabilityChecks.detail,
      checkedAt: movieAvailabilityChecks.checkedAt,
    })
    .from(movieAvailabilityChecks)
    .where(
      and(
        eq(movieAvailabilityChecks.movieUid, movieUid),
        eq(movieAvailabilityChecks.source, source),
      ),
    )
    .orderBy(movieAvailabilityChecks.checkedAt);

  const known = rows.findLast(row => row.status !== 'error');
  if (!known) {
    return undefined;
  }

  return {
    result: {source, status: known.status, detail: known.detail ?? undefined},
    isFresh: isFresh(known.status, known.checkedAt, nowEpoch),
  };
}

export type LatestSourceResult = SourceCheckResult & {
  checkedAt: number;
  isFresh: boolean;
};

export async function loadLatestResults(
  database: Database,
  movieUid: string,
  sources: AvailabilitySource[],
  nowEpoch: number,
): Promise<LatestSourceResult[]> {
  if (sources.length === 0) {
    return [];
  }

  const rows = await database
    .select({
      source: movieAvailabilityChecks.source,
      status: movieAvailabilityChecks.status,
      detail: movieAvailabilityChecks.detail,
      checkedAt: movieAvailabilityChecks.checkedAt,
    })
    .from(movieAvailabilityChecks)
    .where(
      and(
        eq(movieAvailabilityChecks.movieUid, movieUid),
        inArray(movieAvailabilityChecks.source, sources),
      ),
    )
    .orderBy(movieAvailabilityChecks.checkedAt);

  const latestBySource = new Map<AvailabilitySource, LatestSourceResult>();
  for (const row of rows) {
    const previous = latestBySource.get(row.source);
    if (previous && row.status === 'error' && previous.status !== 'error') {
      continue;
    }

    latestBySource.set(row.source, {
      source: row.source,
      status: row.status,
      detail: row.detail ?? undefined,
      checkedAt: row.checkedAt,
      isFresh: isFresh(row.status, row.checkedAt, nowEpoch),
    });
  }

  return latestBySource.values().toArray();
}

const DEFAULT_RETRY_DELAY_MS = 3000;

const sleep = async (ms: number) =>
  new Promise(resolve => {
    setTimeout(resolve, ms);
  });

export async function deleteNonOkChecks(
  database: Database,
  movieUid: string,
): Promise<void> {
  await database
    .delete(movieAvailabilityChecks)
    .where(
      and(
        eq(movieAvailabilityChecks.movieUid, movieUid),
        ne(movieAvailabilityChecks.status, 'ok'),
      ),
    );
}

export async function checkMovieAvailability(
  database: Database,
  movie: MovieToCheck,
  options: {sourceRunners: SourceRunners; now?: Date; retryDelayMs?: number},
): Promise<AvailabilityDecision> {
  const now = options.now ?? new Date();
  const nowEpoch = Math.floor(now.getTime() / 1000);
  const retryDelayMs = options.retryDelayMs ?? DEFAULT_RETRY_DELAY_MS;
  const results: AvailabilityDecision['results'] = [];

  for (const [source, runner] of Object.entries(options.sourceRunners) as Array<
    [AvailabilitySource, SourceRunner]
  >) {
    const known = await loadKnownResult(database, movie.uid, source, nowEpoch);
    if (known?.isFresh) {
      results.push({...known.result, fromCache: true});
      continue;
    }

    let result = await runner(movie);
    if (result.status === 'error') {
      await sleep(retryDelayMs);
      result = await runner(movie);
    }

    results.push(
      known && result.status === 'error'
        ? {...known.result, fromCache: true}
        : {...result, fromCache: false},
    );
    await database.insert(movieAvailabilityChecks).values({
      movieUid: movie.uid,
      source: result.source,
      status: result.status,
      detail: result.detail,
      checkedAt: nowEpoch,
    });
  }

  return {
    available: results.some(result => result.status === 'ok'),
    results,
  };
}
