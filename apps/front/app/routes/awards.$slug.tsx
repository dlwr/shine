import type {Route} from './+types/awards.$slug';
import {
  AvailabilityCheckedNote,
  AvailabilitySummaryLine,
} from '@/components/editorial/availability-summary-line';
import {AwardBody} from '@/components/editorial/award-body';
import {AwardServiceFilter} from '@/components/editorial/award-service-filter';
import {FirstPickSection} from '@/components/editorial/first-pick-section';
import {Masthead} from '@/components/editorial/masthead';
import {SiteFooter} from '@/components/editorial/site-footer';
import {DEFAULT_LOCALE, getLocaleFromRequest, type Locale} from '@/lib/locale';
import {NOINDEX_FOLLOW, SITE_URL, buildSocialMeta} from '@/lib/meta';
import {awardHeading} from '@/lib/awards';
import {
  availabilityCheckedRange,
  awardLeadText,
  awardPagePath,
  awardPageTitle,
  awardSummaryLine,
  buildAwardItemList,
  type AwardPageData,
} from '@/lib/award-page';
import {
  filterAwardByService,
  findServiceFilter,
} from '@/lib/award-service-filter';
import {loadApiJson, tryApiJson} from '@/lib/api';
import type {AwardSummaryData, AwardsListData} from '@/lib/api-types';
import {
  nextAwards,
  organizationCategories,
  type NextAwards,
} from '@/lib/next-awards';
import {NextAwardsSection} from '@/components/editorial/next-awards-section';
import {AwardCategoryNav} from '@/components/editorial/award-category-nav';
import {awardFirstPicks, personAwardFirstPicks} from '@/lib/first-pick';
import {awardRegulars} from '@/lib/award-regulars';
import {AwardRegularsSection} from '@/components/editorial/award-regulars-section';

export function meta({loaderData}: Route.MetaArgs): Route.MetaDescriptors {
  const {award, locale, service} = loaderData as {
    award: AwardPageData;
    locale?: Locale;
    service?: string;
  };
  const title = awardPageTitle(award);

  return [
    ...buildSocialMeta({
      title,
      description: [award.description, awardLeadText(award)]
        .filter(Boolean)
        .join(''),
      path: awardPagePath(award),
      locale: locale ?? DEFAULT_LOCALE,
      imageUrl: `${SITE_URL}/og/home.png`,
      largeImage: true,
    }),
    {'script:ld+json': buildAwardItemList(award)},
    ...(service ? [NOINDEX_FOLLOW] : []),
  ];
}

export async function loader({context, request, params}: Route.LoaderArgs) {
  const locale = getLocaleFromRequest(request);

  const {searchParams} = new URL(request.url);
  const page = searchParams.get('page') ?? '1';
  const [award, list] = await Promise.all([
    loadApiJson<AwardPageData>(
      context,
      `/awards/${params.slug}?page=${encodeURIComponent(page)}`,
      {label: 'award', signal: request.signal},
    ),
    tryApiJson<AwardsListData>(context, '/awards', {signal: request.signal}),
  ]);
  return {
    award,
    locale,
    nextAwards: nextAwards(params.slug, list?.awards ?? []),
    categories: organizationCategories(params.slug, list?.awards ?? []),
    service: findServiceFilter(searchParams.get('service'))?.slug,
  };
}

export default function AwardDetailPage({loaderData}: Route.ComponentProps) {
  const {
    award,
    nextAwards: next,
    categories,
    service,
  } = loaderData as {
    award: AwardPageData;
    nextAwards?: NextAwards;
    categories?: AwardSummaryData[];
    service?: string;
  };
  const shownAward =
    service && award.grouping === 'year'
      ? filterAwardByService(award, service)
      : award;
  const locale = 'ja';
  const heading = awardHeading(award);
  const leadText = awardLeadText(award);
  const firstPicks =
    award.grouping === 'person'
      ? personAwardFirstPicks(award)
      : awardFirstPicks(shownAward as typeof award);

  return (
    <div className="min-h-screen bg-paper text-ink">
      <div className="max-w-4xl mx-auto px-4 py-8">
        <Masthead locale={locale} />

        <nav className="font-label text-[10px] text-ink-muted mb-4">
          <a href="/awards" className="text-ink-muted">
            映画賞・リスト
          </a>
        </nav>

        <h1 className="font-display font-bold text-2xl md:text-3xl mb-2 break-keep wrap-anywhere">
          {heading}
        </h1>
        <p className="font-label text-xs text-ink-muted mb-4">
          {awardSummaryLine(award)}
        </p>
        {categories && categories.length > 0 && (
          <AwardCategoryNav categories={categories} current={award.slug} />
        )}
        {leadText && <p className="mb-4 text-sm leading-relaxed">{leadText}</p>}
        {award.grouping === 'person' ? (
          <AvailabilityCheckedNote
            range={availabilityCheckedRange(award)}
            className="mb-4"
          />
        ) : (
          <div className="mb-4">
            <AvailabilitySummaryLine
              summary={award.availabilitySummary}
              unavailableHref={`/awards/${award.slug}/unavailable`}
            />
            <AvailabilityCheckedNote
              range={availabilityCheckedRange(award)}
              className="mt-1"
            />
          </div>
        )}

        {award.grouping === 'year' && !award.subAward && (
          <a
            href={`/watched/${award.slug}`}
            className="inline-block mb-8 border border-ink px-3 py-1.5 font-label text-xs font-bold no-underline text-ink">
            受賞作、何本観た？
          </a>
        )}

        {firstPicks.length > 0 && <FirstPickSection picks={firstPicks} />}

        {award.grouping === 'person' && (
          <AwardRegularsSection regulars={awardRegulars(award)} />
        )}

        {award.grouping === 'year' && (
          <AwardServiceFilter award={award} selected={service} />
        )}

        {service && shownAward.years.length === 0 ? (
          <p className="font-label text-xs text-ink-muted py-2">
            この配信サービスで観られる受賞作はありません。
          </p>
        ) : (
          <AwardBody award={shownAward} />
        )}

        {next && (
          <NextAwardsSection
            next={
              categories && categories.length > 0
                ? {...next, sameOrganization: []}
                : next
            }
          />
        )}

        <SiteFooter locale={locale} />
      </div>
    </div>
  );
}
