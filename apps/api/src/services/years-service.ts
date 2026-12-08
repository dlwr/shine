import {and, eq, isNull, sql} from '@shine/database';
import {awardCategories} from '@shine/database/schema/award-categories';
import {awardCeremonies} from '@shine/database/schema/award-ceremonies';
import {awardOrganizations} from '@shine/database/schema/award-organizations';
import {movies} from '@shine/database/schema/movies';
import {nominations} from '@shine/database/schema/nominations';
import {
  awardPageNominations,
  findTopAwardPageDefinition,
} from './award-definition-lookup';
import {awardPageDefinitions} from './award-definitions';
import {adjacentYears} from './adjacent-years';
import {BaseService} from './base-service';
import type {YearDetail, YearMovie, YearSummary} from '../types/years';
import {localizedPosterUrl} from './localized-poster-url';
import {movieTitleColumns} from './movie-title-columns';
import {summarizeJapanAvailability} from './japan-availability';
import {
  availabilityStatusOf,
  loadMovieAvailabilityByMovie,
} from './watchable-availability';

function compareYearMovies(a: YearMovie, b: YearMovie): number {
  return (
    Number(b.isWinner) - Number(a.isWinner) ||
    b.awards.length - a.awards.length ||
    (a.title ?? '').localeCompare(b.title ?? '', 'ja') ||
    a.uid.localeCompare(b.uid)
  );
}

export class YearsService extends BaseService {
  async listYears(): Promise<YearSummary[]> {
    const rows = await this.database
      .select({
        year: movies.year,
        movieCount: sql<number>`COUNT(DISTINCT ${movies.uid})`,
        winnerCount: sql<number>`COUNT(DISTINCT CASE WHEN ${nominations.isWinner} = 1 THEN ${movies.uid} END)`,
      })
      .from(movies)
      .innerJoin(nominations, eq(nominations.movieUid, movies.uid))
      .innerJoin(
        awardCeremonies,
        eq(awardCeremonies.uid, nominations.ceremonyUid),
      )
      .innerJoin(
        awardOrganizations,
        eq(awardOrganizations.uid, awardCeremonies.organizationUid),
      )
      .innerJoin(
        awardCategories,
        eq(awardCategories.uid, nominations.categoryUid),
      )
      .where(and(isNull(movies.deletedAt), awardPageNominations()))
      .groupBy(movies.year);

    return rows
      .filter(
        (row): row is typeof row & {year: number} =>
          typeof row.year === 'number',
      )
      .map(row => ({
        year: row.year,
        movieCount: row.movieCount,
        winnerCount: row.winnerCount,
      }))
      .toSorted((a, b) => b.year - a.year);
  }

  async getYear(
    year: number,
    years: number[],
  ): Promise<YearDetail | undefined> {
    const rows = await this.database
      .select({
        movieUid: movies.uid,
        isWinner: nominations.isWinner,
        organizationName: awardOrganizations.name,
        categoryName: awardCategories.name,
        ...movieTitleColumns(),
        posterUrl: localizedPosterUrl('ja').as('posterUrl'),
      })
      .from(nominations)
      .innerJoin(
        awardCeremonies,
        eq(nominations.ceremonyUid, awardCeremonies.uid),
      )
      .innerJoin(
        awardOrganizations,
        eq(awardCeremonies.organizationUid, awardOrganizations.uid),
      )
      .innerJoin(
        awardCategories,
        eq(nominations.categoryUid, awardCategories.uid),
      )
      .innerJoin(movies, eq(nominations.movieUid, movies.uid))
      .where(
        and(
          eq(movies.year, year),
          isNull(movies.deletedAt),
          awardPageNominations(),
        ),
      );

    if (rows.length === 0) {
      return undefined;
    }

    const byUid = new Map<string, YearMovie>();
    for (const row of rows) {
      const slug = findTopAwardPageDefinition(
        row.organizationName,
        row.categoryName,
      )?.slug;
      if (!slug) {
        continue;
      }

      let movie = byUid.get(row.movieUid);
      if (!movie) {
        movie = {
          uid: row.movieUid,
          title: row.jaTitle ?? row.defaultTitle ?? undefined,
          posterUrl: row.posterUrl ?? undefined,
          isWinner: false,
          availabilityStatus: 'unchecked',
          awards: [],
        };
        byUid.set(row.movieUid, movie);
      }

      const isWinner = row.isWinner === 1;
      movie.isWinner ||= isWinner;

      const award = movie.awards.find(entry => entry.slug === slug);
      if (award) {
        award.isWinner ||= isWinner;
      } else {
        movie.awards.push({slug, isWinner});
      }
    }

    const slugOrder = new Map(
      awardPageDefinitions.map((definition, index) => [definition.slug, index]),
    );
    const movieEntries = byUid.values().toArray();
    for (const movie of movieEntries) {
      movie.awards.sort(
        (a, b) => (slugOrder.get(a.slug) ?? 0) - (slugOrder.get(b.slug) ?? 0),
      );
    }

    movieEntries.sort(compareYearMovies);

    const availabilityByMovie = await loadMovieAvailabilityByMovie(
      this.database,
      movieEntries.map(movie => movie.uid),
    );
    for (const movie of movieEntries) {
      movie.availabilityStatus = availabilityStatusOf(
        availabilityByMovie,
        movie.uid,
      );
      const watchable = availabilityByMovie.get(movie.uid)?.watchable;
      if (movie.isWinner && watchable?.length) {
        movie.availability = watchable;
      }
    }

    const presentSlugs = new Set(
      movieEntries.flatMap(movie => movie.awards.map(award => award.slug)),
    );
    const awards = awardPageDefinitions
      .filter(definition => presentSlugs.has(definition.slug))
      .map(definition => ({
        slug: definition.slug,
        shortLabel: definition.shortLabel,
        name: definition.name,
        organization: definition.organization,
      }));

    return {
      year,
      availabilitySummary: summarizeJapanAvailability(
        movieEntries.map(movie => movie.availabilityStatus),
      ),
      movies: movieEntries,
      awards,
      ...adjacentYears(years, year),
    };
  }
}
