import {and, eq, inArray, isNull} from '@shine/database';
import {awardCeremonies} from '@shine/database/schema/award-ceremonies';
import {movies} from '@shine/database/schema/movies';
import {nominations} from '@shine/database/schema/nominations';
import {people} from '@shine/database/schema/people';
import type {
  PersonAwardDetail,
  PersonAwardFirstPick,
  PersonAwardYearGroup,
} from '../types/awards';
import {personAwardDefinitions} from './award-definitions';
import {compareCodePoints, compareNominees} from './award-page-ordering';
import {resolveCategoryUids} from './award-category-queries';
import {BaseService} from './base-service';
import {movieTitleColumns} from './movie-title-columns';
import {personLocalizedName} from './person-name';
import {localizedPosterUrl} from './localized-poster-url';
import {
  availabilityStatusOf,
  loadMovieAvailabilityByMovie,
  type MovieAvailability,
} from './watchable-availability';

const FIRST_PICK_COUNT = 3;

function spreadPicks<T>(candidates: T[], count: number): T[] {
  if (candidates.length <= count) {
    return candidates;
  }

  const last = candidates.length - 1;
  return Array.from(
    {length: count},
    (_, index) => candidates[Math.round((index * last) / (count - 1))]!,
  );
}

export class PersonAwardsService extends BaseService {
  async getPersonAwardBySlug(
    slug: string,
  ): Promise<PersonAwardDetail | undefined> {
    const definition = personAwardDefinitions.find(
      entry => entry.slug === slug,
    );
    if (!definition) {
      return undefined;
    }

    const categoryUids = await resolveCategoryUids(this.database, definition);
    if (categoryUids.length === 0) {
      return undefined;
    }

    const rows = await this.database
      .select({
        personUid: people.uid,
        personName: people.name,
        profilePath: people.profilePath,
        jaName: personLocalizedName('ja').as('jaName'),
        isWinner: nominations.isWinner,
        ceremonyYear: awardCeremonies.year,
        ceremonyNumber: awardCeremonies.ceremonyNumber,
        movieUid: movies.uid,
        movieYear: movies.year,
        ...movieTitleColumns(),
      })
      .from(nominations)
      .innerJoin(
        awardCeremonies,
        eq(nominations.ceremonyUid, awardCeremonies.uid),
      )
      .innerJoin(movies, eq(nominations.movieUid, movies.uid))
      .innerJoin(people, eq(nominations.personUid, people.uid))
      .where(
        and(
          inArray(nominations.categoryUid, categoryUids),
          isNull(movies.deletedAt),
        ),
      );

    if (rows.length === 0) {
      return undefined;
    }

    const groups = new Map<number, PersonAwardYearGroup>();
    for (const row of rows) {
      let group = groups.get(row.ceremonyYear);
      if (!group) {
        group = {
          year: row.ceremonyYear,
          ceremonyNumber: row.ceremonyNumber ?? undefined,
          nominees: [],
        };
        groups.set(row.ceremonyYear, group);
      }

      let nominee = group.nominees.find(entry => entry.uid === row.personUid);
      if (!nominee) {
        nominee = {
          uid: row.personUid,
          name: row.jaName ?? row.personName,
          originalName: row.personName,
          profilePath: row.profilePath ?? undefined,
          isWinner: false,
          movies: [],
        };
        group.nominees.push(nominee);
      }

      nominee.isWinner ||= row.isWinner === 1;
      if (nominee.movies.every(movie => movie.uid !== row.movieUid)) {
        nominee.movies.push({
          uid: row.movieUid,
          title: row.jaTitle ?? row.defaultTitle ?? undefined,
          movieYear: row.movieYear ?? undefined,
        });
      }
    }

    const years = groups
      .values()
      .toArray()
      .toSorted((a, b) => b.year - a.year);
    for (const group of years) {
      group.nominees.sort(compareNominees);
      for (const nominee of group.nominees) {
        nominee.movies.sort((a, b) =>
          compareCodePoints(a.title ?? '', b.title ?? ''),
        );
      }
    }

    const winnerMovies = years.flatMap(group =>
      group.nominees
        .filter(nominee => nominee.isWinner)
        .flatMap(nominee => nominee.movies),
    );
    const availabilityByMovie = await loadMovieAvailabilityByMovie(
      this.database,
      [...new Set(winnerMovies.map(movie => movie.uid))],
    );
    const firstPicks = await this.findFirstPicks(years, availabilityByMovie);
    for (const movie of winnerMovies) {
      const availability = availabilityByMovie.get(movie.uid);
      movie.availabilityStatus = availability?.status ?? 'unchecked';
      if (availability?.watchable.length) {
        movie.availability = availability.watchable;
      }

      if (availability?.tmdbCheckedAt !== undefined) {
        movie.availabilityCheckedAt = availability.tmdbCheckedAt;
      }
    }

    return {
      slug: definition.slug,
      name: definition.name,
      organization: definition.organization,
      description: definition.description,
      grouping: 'person',
      years,
      ...(firstPicks.length > 0 && {firstPicks}),
    };
  }

  private async findFirstPicks(
    years: PersonAwardYearGroup[],
    availabilityByMovie: Map<string, MovieAvailability>,
  ): Promise<PersonAwardFirstPick[]> {
    const candidates = [];
    for (const group of years.slice(1)) {
      const pick = group.nominees
        .filter(nominee => nominee.isWinner)
        .flatMap(nominee => nominee.movies.map(movie => ({nominee, movie})))
        .find(
          ({movie}) =>
            availabilityStatusOf(availabilityByMovie, movie.uid) ===
            'watchable',
        );
      if (pick) {
        candidates.push({group, ...pick});
      }
    }

    const picks = spreadPicks(candidates, FIRST_PICK_COUNT);
    if (picks.length === 0) {
      return [];
    }

    const posters = await this.database
      .select({uid: movies.uid, posterUrl: localizedPosterUrl('ja')})
      .from(movies)
      .where(
        inArray(
          movies.uid,
          picks.map(pick => pick.movie.uid),
        ),
      );
    const posterByMovie = new Map(
      posters.map(poster => [poster.uid, poster.posterUrl]),
    );

    return picks.map(pick => ({
      year: pick.group.year,
      ceremonyNumber: pick.group.ceremonyNumber,
      personName: pick.nominee.name,
      movie: {
        ...pick.movie,
        posterUrl: posterByMovie.get(pick.movie.uid) ?? undefined,
      },
    }));
  }
}
