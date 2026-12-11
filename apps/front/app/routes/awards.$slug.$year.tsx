import type {Route} from './+types/awards.$slug.$year';
import {
  AvailabilitySummaryLine,
  hasJudgedAvailability,
  isMostlyUnwatchable,
} from '@/components/editorial/availability-summary-line';
import {AwardMovieRow} from '@/components/editorial/award-movie-row';
import {Masthead} from '@/components/editorial/masthead';
import {SiteFooter} from '@/components/editorial/site-footer';
import {YearNavLink} from '@/components/editorial/year-nav-link';
import {DEFAULT_LOCALE, getLocaleFromRequest, type Locale} from '@/lib/locale';
import {NOINDEX_FOLLOW, SITE_URL, buildSocialMeta} from '@/lib/meta';
import {isYearPageWorthIndexing} from '@/lib/award-page';
import {awardHeading} from '@/lib/awards';
import type {AwardYearDetailData, AwardsListData} from '@/lib/api-types';
import {loadApiJson, tryApiJson} from '@/lib/api';
import {nextAwards, type NextAwards} from '@/lib/next-awards';
import {NextAwardsSection} from '@/components/editorial/next-awards-section';

function buildItemList(award: AwardYearDetailData): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: `${awardHeading(award)} ${award.year}`,
    itemListElement: award.movies.map((movie, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      url: `${SITE_URL}/movies/${movie.uid}`,
      name: movie.title,
    })),
  };
}

export function meta({loaderData}: Route.MetaArgs): Route.MetaDescriptors {
  const {award, locale} = loaderData as {
    award: AwardYearDetailData;
    locale?: Locale;
  };
  const heading = awardHeading(award);
  const title = award.ceremonyNumber
    ? `${heading} ${award.year}年（第${award.ceremonyNumber}回） | SHINE`
    : `${heading} ${award.year}年 | SHINE`;
  const winner = award.movies.find(movie => movie.isWinner);
  const description = winner?.title
    ? `${award.year}年の${heading}。受賞は『${winner.title}』。ノミネート含む全${award.movies.length}作品の一覧。`
    : `${award.year}年の${heading}の受賞・ノミネート作品一覧。`;

  return [
    ...buildSocialMeta({
      title,
      description,
      path: `/awards/${award.slug}/${award.year}`,
      locale: locale ?? DEFAULT_LOCALE,
      imageUrl: `${SITE_URL}/og/home.png`,
      largeImage: true,
    }),
    {'script:ld+json': buildItemList(award)},
    ...(isYearPageWorthIndexing(award.movies.length) ? [] : [NOINDEX_FOLLOW]),
  ];
}

export async function loader({context, request, params}: Route.LoaderArgs) {
  if (!/^\d{4}$/.test(params.year ?? '')) {
    throw new Response('Not Found', {status: 404});
  }

  const locale = getLocaleFromRequest(request);

  const [award, list] = await Promise.all([
    loadApiJson<AwardYearDetailData>(
      context,
      `/awards/${params.slug}/${params.year}`,
      {label: 'award year', signal: request.signal},
    ),
    tryApiJson<AwardsListData>(context, '/awards', {signal: request.signal}),
  ]);
  return {
    award,
    locale,
    nextAwards: nextAwards(params.slug, list?.awards ?? []),
  };
}

export default function AwardYearPage({loaderData}: Route.ComponentProps) {
  const {award, nextAwards: next} = loaderData as {
    award: AwardYearDetailData;
    nextAwards?: NextAwards;
  };
  const locale = 'ja';
  const heading = awardHeading(award);
  const hasSummary = hasJudgedAvailability(award.availabilitySummary);
  const hidesUnwatchableMarks = isMostlyUnwatchable(award.availabilitySummary);
  const hasLosingMovie = award.movies.some(movie => !movie.isWinner);
  const filmYear =
    award.movies.find(movie => movie.isWinner)?.movieYear ?? award.year;

  return (
    <div className="min-h-screen bg-paper text-ink">
      <div className="max-w-4xl mx-auto px-4 py-8">
        <Masthead locale={locale} />

        <nav className="font-label text-[10px] text-ink-muted mb-4">
          <a href="/awards" className="text-ink-muted">
            映画賞・リスト
          </a>
          {' / '}
          <a href={`/awards/${award.slug}`} className="text-ink-muted">
            {heading}
          </a>
        </nav>

        <div className="flex items-baseline gap-3 mb-2">
          <h1 className="font-display font-bold text-4xl md:text-5xl leading-none">
            {award.year}
          </h1>
          {award.ceremonyNumber && (
            <span className="font-label text-xs text-ink-muted">
              第{award.ceremonyNumber}回
            </span>
          )}
        </div>
        <p
          className={`font-label text-xs text-ink-muted ${hasSummary ? 'mb-2' : 'mb-8'}`}>
          {heading} 全 {award.movies.length} 本
        </p>
        <AvailabilitySummaryLine
          summary={award.availabilitySummary}
          unavailableHref={`/awards/${award.slug}/unavailable`}
          className={hidesUnwatchableMarks ? 'mb-1' : 'mb-8'}
        />
        {hidesUnwatchableMarks && (
          <p className="font-label text-xs text-ink-muted mb-8">
            札の無い作品は日本で観られない
          </p>
        )}

        <div className="border-t-[3px] border-ink">
          {award.movies.map(movie => (
            <AwardMovieRow
              key={movie.uid}
              movie={movie}
              showUnwatchableMark={!hidesUnwatchableMarks}
              showsWinnerMark={hasLosingMovie}
            />
          ))}
        </div>

        <div className="flex items-center justify-between border-t-2 border-ink mt-8 pt-3">
          <YearNavLink
            href={`/awards/${award.slug}/${award.previousYear}`}
            year={award.previousYear}
            label="PREV"
          />
          <a
            href={`/awards/${award.slug}`}
            className="font-label text-[10px] text-ink-muted no-underline">
            年の一覧
          </a>
          <YearNavLink
            href={`/awards/${award.slug}/${award.nextYear}`}
            year={award.nextYear}
            label="NEXT"
          />
        </div>

        <a
          href={`/years/${filmYear}`}
          className="mt-6 inline-block border border-ink px-3 py-1.5 font-label text-xs font-bold no-underline text-ink">
          {filmYear}年の映画をまとめて見る
        </a>

        {next && <NextAwardsSection next={next} />}

        <SiteFooter locale={locale} />
      </div>
    </div>
  );
}
