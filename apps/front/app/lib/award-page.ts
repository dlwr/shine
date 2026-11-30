import {awardHeading} from '@/lib/awards';
import {SITE_URL} from '@/lib/meta';

export type {
  AwardDetailData,
  AwardMovieEntryData,
  AwardPageData,
  AwardPaginationData,
  AwardYearGroupData,
  PersonAwardDetailData,
} from './api-types';
import type {
  AwardDetailData,
  AwardMovieEntryData,
  AwardPageData,
  PersonAwardDetailData,
} from './api-types';

const STRUCTURED_DATA_ITEM_LIMIT = 100;

export function isYearPageWorthIndexing(filmCount: number): boolean {
  return filmCount >= 3;
}

function yearRange(award: AwardPageData): {first?: number; last?: number} {
  return {first: award.years.at(-1)?.year, last: award.years[0]?.year};
}

function countNominees(award: PersonAwardDetailData): number {
  return new Set(
    award.years.flatMap(group => group.nominees.map(nominee => nominee.uid)),
  ).size;
}

export function hasLosingNominee(award: PersonAwardDetailData): boolean {
  return award.years.some(group =>
    group.nominees.some(nominee => !nominee.isWinner),
  );
}

function countPersonWinners(award: PersonAwardDetailData): number {
  return new Set(
    award.years.flatMap(group =>
      group.nominees
        .filter(nominee => nominee.isWinner)
        .map(nominee => nominee.uid),
    ),
  ).size;
}

function countMovies(award: AwardDetailData): number {
  let count = 0;
  for (const group of award.years) {
    count += group.filmCount;
  }

  return count;
}

function countWinners(award: AwardDetailData): number {
  let count = 0;
  for (const group of award.years) {
    count += group.movies.length;
  }

  return count;
}

export function buildAwardItemList(
  award: AwardPageData,
): Record<string, unknown> {
  const items =
    award.grouping === 'person'
      ? award.years.flatMap(group =>
          group.nominees
            .filter(nominee => nominee.isWinner)
            .map(nominee => ({
              url: `${SITE_URL}/people/${nominee.uid}`,
              name: nominee.name,
            })),
        )
      : award.years.flatMap(group =>
          group.movies.map(movie => ({
            url: `${SITE_URL}/movies/${movie.uid}`,
            name: movie.title,
          })),
        );
  const pagination = award.grouping === 'person' ? undefined : award.pagination;
  const offset = pagination ? (pagination.page - 1) * pagination.perPage : 0;

  return {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: awardHeading(award),
    itemListElement: items
      .slice(0, STRUCTURED_DATA_ITEM_LIMIT)
      .map((item, index) => ({
        '@type': 'ListItem',
        position: offset + index + 1,
        ...item,
      })),
  };
}

export function awardPagePath(award: AwardPageData): string {
  const page = award.grouping === 'person' ? 1 : (award.pagination?.page ?? 1);
  return page > 1
    ? `/awards/${award.slug}?page=${page}`
    : `/awards/${award.slug}`;
}

export function awardPageTitle(award: AwardPageData): string {
  const heading = awardHeading(award);
  const {first, last} = yearRange(award);

  if (award.grouping === 'person') {
    return `${heading} 歴代受賞者一覧（${first}–${last}） | SHINE`;
  }

  if (award.grouping === 'year') {
    return `${heading} 歴代受賞作一覧と配信状況（${first}–${last}） | SHINE`;
  }

  const page = award.pagination?.page ?? 1;
  const pageSuffix = page > 1 ? `（${page}ページ目）` : '';
  return `${heading} 全${countMovies(award)}作品${pageSuffix} | SHINE`;
}

export function awardSummaryLine(award: AwardPageData): string {
  const {first, last} = yearRange(award);

  if (award.grouping === 'person') {
    const winners = `${first}–${last} 受賞 ${countPersonWinners(award)} 人`;
    return hasLosingNominee(award)
      ? `${winners}・ノミネート ${countNominees(award)} 人`
      : winners;
  }

  if (award.grouping === 'year') {
    return `${first}–${last} 受賞 ${countWinners(award)} 本・全 ${award.availabilitySummary.total} 本`;
  }

  return `全 ${countMovies(award)} 本`;
}

function ceremonyLabel(group: {year: number; ceremonyNumber?: number}): string {
  return group.ceremonyNumber === undefined
    ? `${group.year}年`
    : `第${group.ceremonyNumber}回（${group.year}年）`;
}

export function awardLeadText(award: AwardPageData): string | undefined {
  const {first, last} = yearRange(award);

  if (award.grouping === 'person') {
    const latest = award.years.find(group =>
      group.nominees.some(nominee => nominee.isWinner),
    );
    const winner = latest?.nominees.find(nominee => nominee.isWinner);
    const latestText =
      latest && winner
        ? `最新の受賞者は${ceremonyLabel(latest)}の${winner.name}。`
        : '';
    const nomineesText = hasLosingNominee(award)
      ? `とノミネート${countNominees(award)}人`
      : '';
    return `${latestText}${first}年から${last}年までの受賞者${countPersonWinners(award)}人${nomineesText}を収録。${awardStreamingText(award) ?? ''}`;
  }

  if (award.grouping !== 'year') {
    return undefined;
  }

  const latest = award.years.find(group =>
    group.movies.some(movie => movie.title),
  );
  const latestTitle = latest?.movies.find(movie => movie.title)?.title;
  const latestText = latest
    ? `最新の受賞作は${ceremonyLabel(latest)}の『${latestTitle}』。`
    : '';
  return `${latestText}${first}年から${last}年までの受賞作${countWinners(award)}本を収録。${awardStreamingText(award) ?? ''}`;
}

type CheckedMovie = Pick<
  AwardMovieEntryData,
  'uid' | 'availability' | 'availabilityCheckedAt'
>;

function shownMovies(award: AwardPageData): CheckedMovie[] {
  if (award.grouping !== 'person') {
    return award.years.flatMap(group => group.movies);
  }

  const winnerMovies = award.years.flatMap(group =>
    group.nominees
      .filter(nominee => nominee.isWinner)
      .flatMap(nominee => nominee.movies),
  );
  return new Map(winnerMovies.map(movie => [movie.uid, movie]))
    .values()
    .toArray();
}

const STREAMING_SOURCES = new Set(['tmdb', 'unext']);

function isStreaming(movie: CheckedMovie): boolean {
  return (
    movie.availability?.some(entry => STREAMING_SOURCES.has(entry.source)) ??
    false
  );
}

export function awardStreamingText(award: AwardPageData): string | undefined {
  if (award.grouping === 'list') {
    return undefined;
  }

  const winners = shownMovies(award);
  const hasCheckedWinner = winners.some(
    movie => movie.availabilityCheckedAt !== undefined || isStreaming(movie),
  );
  if (!hasCheckedWinner) {
    return undefined;
  }

  const streaming = winners.filter(movie => isStreaming(movie)).length;
  const label = award.grouping === 'person' ? '受賞の対象作' : '受賞作';
  return `${label}${winners.length}本のうち、いま日本で配信されているのは${streaming}本。`;
}

export function availabilityCheckedRange(
  award: AwardPageData,
): {oldest: number; newest: number} | undefined {
  const checkedAt = shownMovies(award)
    .map(movie => movie.availabilityCheckedAt)
    .filter(value => value !== undefined);
  if (checkedAt.length === 0) {
    return undefined;
  }

  return {oldest: Math.min(...checkedAt), newest: Math.max(...checkedAt)};
}
