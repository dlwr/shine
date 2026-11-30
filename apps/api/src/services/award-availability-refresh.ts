import type {FetchLike} from '@shine/availability';
import {
  and,
  eq,
  inArray,
  isNotNull,
  isNull,
  ne,
  runInChunks,
  type Database,
} from '@shine/database';
import {movieAvailabilityChecks} from '@shine/database/schema/movie-availability-checks';
import {movies} from '@shine/database/schema/movies';
import type {AwardDetail} from '../types/awards';

const STALE_AFTER_SECONDS = 7 * 24 * 60 * 60;
const MAX_MOVIES_PER_OPEN = 20;

export function staleAvailabilityCandidates(
  award: Pick<AwardDetail, 'years'>,
  nowEpoch: number,
): string[] {
  const checkedAtByUid = new Map<string, number | undefined>();
  for (const group of award.years) {
    for (const movie of group.movies) {
      checkedAtByUid.set(movie.uid, movie.availabilityCheckedAt);
    }
  }

  return checkedAtByUid
    .entries()
    .filter(
      ([, checkedAt]) =>
        checkedAt === undefined || nowEpoch - checkedAt > STALE_AFTER_SECONDS,
    )
    .toArray()
    .toSorted(([, a], [, b]) => (a ?? Infinity) - (b ?? Infinity))
    .slice(0, MAX_MOVIES_PER_OPEN)
    .map(([uid]) => uid);
}

export async function refreshStaleTmdbChecks(
  database: Database,
  movieUids: string[],
  options: {apiKey: string; nowEpoch: number; fetchImpl?: FetchLike},
): Promise<{refreshed: number; alreadyFresh: number}> {
  if (movieUids.length === 0) {
    return {refreshed: 0, alreadyFresh: 0};
  }

  const {apiKey, nowEpoch, fetchImpl} = options;
  const [targets, confirmed] = await Promise.all([
    database
      .select({uid: movies.uid, tmdbId: movies.tmdbId})
      .from(movies)
      .where(
        and(
          inArray(movies.uid, movieUids),
          isNull(movies.deletedAt),
          isNotNull(movies.tmdbId),
        ),
      ),
    // キャッシュ済みの応答は colo に 10 分残るので、取り直した直後の表示でも古い確認日が届く
    database
      .select({
        movieUid: movieAvailabilityChecks.movieUid,
        checkedAt: movieAvailabilityChecks.checkedAt,
      })
      .from(movieAvailabilityChecks)
      .where(
        and(
          inArray(movieAvailabilityChecks.movieUid, movieUids),
          eq(movieAvailabilityChecks.source, 'tmdb'),
          ne(movieAvailabilityChecks.status, 'error'),
        ),
      )
      .orderBy(movieAvailabilityChecks.checkedAt),
  ]);

  const confirmedAt = new Map(
    confirmed.map(row => [row.movieUid, row.checkedAt]),
  );
  const stale = targets.filter(
    movie => nowEpoch - (confirmedAt.get(movie.uid) ?? 0) > STALE_AFTER_SECONDS,
  );
  const alreadyFresh = targets.length - stale.length;
  if (stale.length === 0) {
    return {refreshed: 0, alreadyFresh};
  }

  const {checkTmdbProviders} = await import('@shine/availability');
  const results = await Promise.all(
    stale.map(async movie => ({
      movieUid: movie.uid,
      ...(await checkTmdbProviders(movie.tmdbId!, apiKey, fetchImpl)),
    })),
  );
  const rows = results
    .filter(result => result.status !== 'error')
    .map(result => ({
      movieUid: result.movieUid,
      source: result.source,
      status: result.status,
      detail: result.detail,
      checkedAt: nowEpoch,
    }));
  await runInChunks(rows, chunk =>
    database.insert(movieAvailabilityChecks).values(chunk),
  );

  return {refreshed: rows.length, alreadyFresh};
}
