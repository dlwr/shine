import type {AwardDetailData, AwardMovieEntryData} from './api-types';
import {parseTmdbOfferings} from '@shine/availability/offerings';

type ServiceFilter = {
  slug: string;
  label: string;
  /** TMDb の配信情報に出るサービス名。見放題があればこの絞り込みに入る */
  service?: string;
};

const RENTAL_SLUG = 'rental';

const SERVICE_FILTERS: ServiceFilter[] = [
  {slug: 'netflix', label: 'Netflix', service: 'Netflix'},
  {slug: 'prime-video', label: 'Prime Video', service: 'Prime Video'},
  {slug: 'u-next', label: 'U-NEXT', service: 'U-NEXT'},
  {slug: 'disney-plus', label: 'Disney+', service: 'Disney+'},
  {slug: 'hulu', label: 'Hulu', service: 'Hulu'},
  {slug: RENTAL_SLUG, label: 'レンタル・購入'},
];

export function findServiceFilter(
  slug: string | null | undefined,
): ServiceFilter | undefined {
  return SERVICE_FILTERS.find(filter => filter.slug === slug);
}

export function movieServiceSlugs(movie: AwardMovieEntryData): Set<string> {
  const availability = movie.availability ?? [];
  const offerings = availability
    .filter(entry => entry.source === 'tmdb' && entry.detail)
    .flatMap(entry => parseTmdbOfferings(entry.detail!));
  const subscriptions = new Set(
    offerings
      .filter(offering => offering.kind === '見放題')
      .map(offering => offering.service),
  );
  if (availability.some(entry => entry.source === 'unext')) {
    subscriptions.add('U-NEXT');
  }

  const hasPaidOffering = offerings.some(
    offering => offering.kind !== '見放題',
  );

  return new Set(
    SERVICE_FILTERS.filter(filter =>
      filter.service ? subscriptions.has(filter.service) : hasPaidOffering,
    ).map(filter => filter.slug),
  );
}

export function serviceFilterCounts(
  award: AwardDetailData,
): Array<ServiceFilter & {count: number}> {
  const slugs = award.years
    .flatMap(group => group.movies)
    .flatMap(movie => [...movieServiceSlugs(movie)]);

  return SERVICE_FILTERS.map(filter => ({
    ...filter,
    count: slugs.filter(slug => slug === filter.slug).length,
  })).filter(filter => filter.count > 0);
}

export function filterAwardByService(
  award: AwardDetailData,
  slug: string,
): AwardDetailData {
  return {
    ...award,
    years: award.years
      .map(group => ({
        ...group,
        movies: group.movies.filter(movie =>
          movieServiceSlugs(movie).has(slug),
        ),
      }))
      .filter(group => group.movies.length > 0),
  };
}
