import type {
  AvailabilitySource,
  FetchLike,
  MovieToCheck,
  SourceRunners,
} from '@shine/availability';
import {and, eq, isNull, type Environment} from '@shine/database';
import {
  loadLatestResults,
  type LatestSourceResult,
} from '@shine/availability/checker';
import {movies} from '@shine/database/schema/movies';
import {translations} from '@shine/database/schema/translations';
import {BaseService} from './base-service';

const RETRY_DELAY_MS = 250;

const loadAvailability = async () => import('@shine/availability');

export type AvailabilityCheckResult = {
  available: boolean;
  availability: Array<{
    source: string;
    detail: string | undefined;
    checkedAt: number;
  }>;
};

export type KnownAvailability = Pick<
  AvailabilityCheckResult,
  'availability'
> & {
  needsCheck: boolean;
};

const ON_DEMAND_SOURCES: AvailabilitySource[] = ['tmdb', 'unext', 'discas'];

function okResults(
  known: LatestSourceResult[],
): AvailabilityCheckResult['availability'] {
  return known
    .filter(result => result.status === 'ok')
    .map(result => ({
      source: result.source,
      detail: result.detail,
      checkedAt: result.checkedAt,
    }));
}

function shouldRefresh(known: LatestSourceResult[]): boolean {
  return known.length === 0 || known.some(result => !result.isFresh);
}

export function buildOnDemandRunners(
  environment: Environment,
  fetchImpl: FetchLike = fetch,
  options: {visitorCountry?: string} = {},
): SourceRunners {
  const tmdbApiKey = environment.TMDB_API_KEY ?? '';
  const alternativeTitlesCache = new Map<string, Promise<string[]>>();

  // 検索クエリは先頭のタイトルが使われるため、別題は必ず後ろに足す
  async function titlesForSearch(movie: MovieToCheck): Promise<string[]> {
    if (!tmdbApiKey || !movie.tmdbId) {
      return movie.japaneseTitles;
    }

    let pending = alternativeTitlesCache.get(movie.uid);
    if (!pending) {
      const {fetchJapaneseAlternativeTitles} = await loadAvailability();
      pending = fetchJapaneseAlternativeTitles(
        movie.tmdbId,
        tmdbApiKey,
        fetchImpl,
      );
      alternativeTitlesCache.set(movie.uid, pending);
    }

    const alternativeTitles = await pending;
    return [...new Set([...movie.japaneseTitles, ...alternativeTitles])];
  }

  const runners: SourceRunners = {
    async tmdb(movie) {
      if (!tmdbApiKey || !movie.tmdbId) {
        return {
          source: 'tmdb',
          status: 'error',
          detail: 'No TMDb ID (check skipped)',
        };
      }

      const {checkTmdbProviders} = await loadAvailability();
      return checkTmdbProviders(movie.tmdbId, tmdbApiKey, fetchImpl);
    },
    async unext(movie) {
      const {checkUnext} = await loadAvailability();
      return checkUnext(await titlesForSearch(movie), fetchImpl, {
        year: movie.year,
      });
    },
  };

  // DISCAS は日本国外の訪問から起きたアクセスに 403 を返す
  const {visitorCountry} = options;
  if (visitorCountry === undefined || visitorCountry === 'JP') {
    runners.discas = async movie => {
      const {checkDiscas} = await loadAvailability();
      return checkDiscas(await titlesForSearch(movie), fetchImpl, {
        year: movie.year,
      });
    };
  }

  return runners;
}

async function refreshQuietly(check: () => Promise<unknown>): Promise<void> {
  try {
    await check();
  } catch (error) {
    console.error('Error refreshing availability:', error);
  }
}

export class AvailabilityService extends BaseService {
  async loadKnown(movieUid: string): Promise<KnownAvailability> {
    const known = await loadLatestResults(
      this.database,
      movieUid,
      ON_DEMAND_SOURCES,
      Math.floor(Date.now() / 1000),
    );

    return {availability: okResults(known), needsCheck: shouldRefresh(known)};
  }

  async checkMovie(
    movieUid: string,
    runners: SourceRunners,
    options: {defer?: (task: Promise<void>) => void} = {},
  ): Promise<AvailabilityCheckResult | undefined> {
    const movie = await this.loadMovie(movieUid);
    if (!movie) {
      return undefined;
    }

    const {checkMovieAvailability} = await loadAvailability();
    const nowEpoch = Math.floor(Date.now() / 1000);
    const check = () =>
      checkMovieAvailability(this.database, movie, {
        sourceRunners: runners,
        retryDelayMs: RETRY_DELAY_MS,
      });

    if (options.defer) {
      const known = await loadLatestResults(
        this.database,
        movie.uid,
        ON_DEMAND_SOURCES,
        nowEpoch,
      );
      if (known.length > 0) {
        if (shouldRefresh(known)) {
          options.defer(refreshQuietly(check));
        }

        return {
          available: known.some(result => result.status === 'ok'),
          availability: okResults(known),
        };
      }
    }

    const decision = await check();
    return {
      available: decision.available,
      availability: decision.results
        .filter(result => result.status === 'ok')
        .map(result => ({
          source: result.source,
          detail: result.detail,
          checkedAt: nowEpoch,
        })),
    };
  }

  private async loadMovie(movieUid: string): Promise<MovieToCheck | undefined> {
    const movieRows = await this.database
      .select({
        uid: movies.uid,
        year: movies.year,
        imdbId: movies.imdbId,
        tmdbId: movies.tmdbId,
      })
      .from(movies)
      .where(and(eq(movies.uid, movieUid), isNull(movies.deletedAt)))
      .limit(1);

    const movie = movieRows[0];
    if (!movie) {
      return undefined;
    }

    const titleRows = await this.database
      .select({
        languageCode: translations.languageCode,
        content: translations.content,
      })
      .from(translations)
      .where(
        and(
          eq(translations.resourceUid, movieUid),
          eq(translations.resourceType, 'movie_title'),
        ),
      );

    const japaneseTitles = titleRows
      .filter(row => row.languageCode === 'ja')
      .map(row => row.content)
      .filter(title => title.trim() !== '');

    return {
      uid: movie.uid,
      japaneseTitles,
      tmdbId: movie.tmdbId ?? undefined,
      imdbId: movie.imdbId ?? undefined,
      year: movie.year ?? undefined,
    };
  }
}
