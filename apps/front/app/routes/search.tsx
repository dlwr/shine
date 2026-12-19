import type {Route} from './+types/search';
import type {ProminentPerson} from '@/lib/people';
import type {
  AwardSummaryData,
  AwardsListData,
  MovieSearchData,
  PeopleSearchData,
} from '@/lib/api-types';
import {Masthead} from '@/components/editorial/masthead';
import {PeopleStrip} from '@/components/editorial/people-strip';
import {SearchBox} from '@/components/editorial/search-box';
import {SearchRow} from '@/components/editorial/search-row';
import {SiteFooter} from '@/components/editorial/site-footer';
import {matchAwards} from '@/lib/award-search';
import {awardHeading} from '@/lib/awards';
import {selectBestPoster} from '@/lib/poster';
import {DEFAULT_LOCALE, getLocaleFromRequest, type Locale} from '@/lib/locale';
import {NOINDEX_FOLLOW, buildSocialMeta} from '@/lib/meta';
import {tryApiJson, resolveApiUrl, type LoadContext} from '@/lib/api';

type SearchMovieData = MovieSearchData['movies'][number];
type SearchPaginationData = MovieSearchData['pagination'];

const AWARD_LIMIT = 12;

export function meta({loaderData}: Route.MetaArgs): Route.MetaDescriptors {
  const {searchQuery, locale} = loaderData as {
    searchQuery: string;
    locale?: Locale;
  };

  const copy = searchQuery
    ? {
        title: `「${searchQuery}」の検索結果 | SHINE`,
        description: `「${searchQuery}」に一致する映画と映画人を SHINE で探す。`,
      }
    : {
        title: '映画を検索 | SHINE',
        description:
          '映画のタイトルや映画人の名前から、SHINE に収録された映画と人物を検索できます。',
      };

  return [
    ...buildSocialMeta({
      ...copy,
      path: '/search',
      locale: locale ?? DEFAULT_LOCALE,
    }),
    NOINDEX_FOLLOW,
  ];
}

export async function loader({context, request}: Route.LoaderArgs) {
  const url = new URL(request.url);
  const searchQuery = url.searchParams.get('q') || '';
  const page = url.searchParams.get('page') || '1';
  const limit = url.searchParams.get('limit') || '20';
  const locale = getLocaleFromRequest(request);
  const apiUrl = resolveApiUrl(context);

  if (!searchQuery) {
    return {
      searchQuery: '',
      searchResults: undefined,
      people: [] as ProminentPerson[],
      awards: [] as AwardSummaryData[],
      apiUrl,
      locale,
    };
  }

  const isFirstPage = page === '1';
  const [searchResults, people, awards] = await Promise.all([
    fetchMovies(context, searchQuery, page, limit, request.signal),
    isFirstPage
      ? fetchPeople(context, searchQuery, request.signal)
      : Promise.resolve([]),
    isFirstPage
      ? fetchAwards(context, searchQuery, request.signal)
      : Promise.resolve([]),
  ]);

  if (!searchResults) {
    return {
      searchQuery,
      error: '検索に失敗しました',
      people,
      awards,
      apiUrl,
      locale,
    };
  }

  return {
    searchQuery,
    searchResults,
    people,
    awards,
    apiUrl,
    locale,
  };
}

async function fetchAwards(
  context: LoadContext,
  searchQuery: string,
  signal: AbortSignal,
): Promise<AwardSummaryData[]> {
  try {
    const body = await tryApiJson<AwardsListData>(context, '/awards', {
      signal,
    });
    return body ? matchAwards(body.awards, searchQuery) : [];
  } catch {
    return [];
  }
}

function awardCount(award: AwardSummaryData): string {
  return award.grouping === 'person'
    ? `${award.personCount} 人`
    : `${award.movieCount} 本`;
}

function AwardMatches({awards}: {awards: AwardSummaryData[]}) {
  if (awards.length === 0) {
    return;
  }

  const shown = awards.slice(0, AWARD_LIMIT);
  const hiddenCount = awards.length - shown.length;

  return (
    <section aria-label="映画賞" className="mb-8">
      <h3 className="font-display text-xl font-bold">映画賞</h3>
      <ul className="list-none border-b-2 border-ink p-0">
        {shown.map(award => (
          <li key={award.slug} className="border-t-2 border-ink">
            <a
              href={`/awards/${award.slug}`}
              className="flex items-baseline gap-3 py-2 text-ink no-underline">
              <span className="flex-1 font-display text-base font-extrabold leading-tight">
                {awardHeading(award)}
              </span>
              <span className="shrink-0 font-label text-[10px] text-ink-muted">
                {awardCount(award)}
              </span>
            </a>
          </li>
        ))}
      </ul>
      {hiddenCount > 0 && (
        <p className="mt-2 font-label text-xs text-ink-muted">
          ほか {hiddenCount} 件は
          <a href="/awards" className="text-ink underline">
            映画賞・リストの一覧
          </a>
          で
        </p>
      )}
    </section>
  );
}

async function fetchMovies(
  context: LoadContext,
  searchQuery: string,
  page: string,
  limit: string,
  signal: AbortSignal,
) {
  try {
    return await tryApiJson<MovieSearchData>(
      context,
      `/movies/search?q=${encodeURIComponent(searchQuery)}&page=${page}&limit=${limit}`,
      {signal},
    );
  } catch {
    return;
  }
}

async function fetchPeople(
  context: LoadContext,
  searchQuery: string,
  signal: AbortSignal,
): Promise<ProminentPerson[]> {
  try {
    const body = await tryApiJson<PeopleSearchData>(
      context,
      `/people/search?q=${encodeURIComponent(searchQuery)}&locale=ja`,
      {signal},
    );
    if (!body) {
      return [];
    }

    return body.people;
  } catch {
    return [];
  }
}

export default function Search({loaderData}: Route.ComponentProps) {
  const {
    searchQuery,
    searchResults,
    people = [],
    awards = [],
    apiUrl,
    error,
  } = loaderData as {
    searchQuery: string;
    searchResults?: {
      movies: SearchMovieData[];
      pagination: SearchPaginationData;
    };
    people?: ProminentPerson[];
    awards?: AwardSummaryData[];
    apiUrl: string;
    error?: string;
  };

  const locale = 'ja';

  return (
    <div className="min-h-screen bg-paper text-ink">
      <div className="max-w-4xl mx-auto px-4 py-8">
        <Masthead locale={locale} />

        <h2 className="font-display font-bold text-2xl md:text-3xl mb-6">
          検索
        </h2>

        <div className="mb-8">
          <SearchBox
            apiUrl={apiUrl}
            label="映画・映画人・映画賞を探す"
            placeholder="題名・人物名・映画賞の名前..."
            defaultValue={searchQuery}
          />
        </div>

        {/* エラー表示 */}
        {error && (
          <div className="border border-ink p-4 mb-6">
            <p className="font-label text-sm">{error}</p>
          </div>
        )}

        <AwardMatches awards={awards} />

        <PeopleStrip people={people} />

        {/* 検索結果 */}
        {searchResults && (
          <div>
            {searchResults.movies.length > 0 && (
              <p className="font-label text-xs text-ink-muted mb-4">
                映画 {searchResults.pagination.totalCount} 本
              </p>
            )}

            {searchResults.movies.length === 0 &&
            people.length === 0 &&
            awards.length === 0 ? (
              <div className="text-center py-12">
                <p className="font-label text-sm">
                  検索結果が見つかりませんでした
                </p>
                <p className="font-label text-xs text-ink-muted mt-2">
                  別のキーワードで検索してみてください
                </p>
              </div>
            ) : (
              <div>
                {searchResults.movies.map(item => {
                  const posterUrl = selectBestPoster(item.posterUrls, locale);

                  return (
                    <SearchRow
                      key={item.uid}
                      movie={{
                        uid: item.uid,
                        title: item.title ?? 'Unknown Title',
                        year: item.year,
                        posterUrl,
                        hasWinner: item.hasNominations,
                      }}
                      locale={locale}
                    />
                  );
                })}
              </div>
            )}

            {/* ページネーション */}
            {searchResults.pagination.totalPages > 1 && (
              <div className="mt-8 flex justify-center gap-2">
                {searchResults.pagination.hasPrevPage && (
                  <a
                    href={`/search?q=${encodeURIComponent(searchQuery)}&page=${
                      searchResults.pagination.currentPage - 1
                    }`}
                    className="font-label text-xs border border-ink px-4 py-2">
                    前のページ
                  </a>
                )}

                <span className="font-label text-xs px-4 py-2">
                  {searchResults.pagination.currentPage} /{' '}
                  {searchResults.pagination.totalPages}
                </span>

                {searchResults.pagination.hasNextPage && (
                  <a
                    href={`/search?q=${encodeURIComponent(searchQuery)}&page=${
                      searchResults.pagination.currentPage + 1
                    }`}
                    className="font-label text-xs border border-ink px-4 py-2">
                    次のページ
                  </a>
                )}
              </div>
            )}
          </div>
        )}

        <SiteFooter locale={locale} />
      </div>
    </div>
  );
}
