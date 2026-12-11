import {AvailabilityBadges} from '@/components/editorial/availability-badges';
import {AvailabilityStatusMark} from '@/components/editorial/availability-status-mark';
import {AwardMovieRow, RankLabel} from '@/components/editorial/award-movie-row';
import {AwardYearFrame} from '@/components/editorial/award-year-frame';
import {PersonAwardYearSection} from '@/components/editorial/person-award-years';
import {PosterFrame} from '@/components/editorial/poster-frame';
import {
  hasLosingNominee,
  type AwardDetailData,
  type AwardMovieEntryData,
  type AwardPageData,
  type AwardPaginationData,
  type AwardYearGroupData,
} from '@/lib/award-page';

function ListRow({movie}: {movie: AwardMovieEntryData}) {
  const title = movie.title ?? 'Unknown Title';
  const rank = /^\d+位$/.test(movie.specialMention ?? '')
    ? movie.specialMention
    : undefined;
  const isRentalOnly = movie.availabilityStatus === 'rental_only';

  return (
    <a
      href={`/movies/${movie.uid}`}
      className="flex items-center gap-3 py-2 border-t-2 border-ink no-underline text-ink">
      {rank && <RankLabel rank={rank} />}
      <PosterFrame
        posterUrl={movie.posterUrl}
        alt={`${title} poster`}
        className="w-9 shrink-0"
        displaySize="w185"
      />
      <span className="flex-1 min-w-0 flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="font-display font-extrabold text-sm leading-none">
          {title}
        </span>
        <AvailabilityBadges
          availability={movie.availability}
          showCheckedDate={false}
          isRentalOnly={isRentalOnly}
        />
        {!(isRentalOnly && movie.availability?.length) && (
          <AvailabilityStatusMark status={movie.availabilityStatus} />
        )}
      </span>
      {movie.movieYear && (
        <span className="font-label text-xs text-ink-muted shrink-0">
          {movie.movieYear}
        </span>
      )}
    </a>
  );
}

function YearSection({
  award,
  group,
}: {
  award: AwardDetailData;
  group: AwardYearGroupData;
}) {
  const yearHref = `/awards/${award.slug}/${group.year}`;

  return (
    <AwardYearFrame
      year={group.year}
      ceremonyNumber={group.ceremonyNumber}
      href={yearHref}
      aside={
        group.filmCount > group.movies.length && (
          <a
            href={yearHref}
            aria-label={`${group.year}年の出品作${group.filmCount}本を見る`}
            className="mt-2 block font-label text-[10px] leading-snug text-ink-muted">
            全{group.filmCount}本
          </a>
        )
      }>
      {group.movies.length > 0 ? (
        group.movies.map(movie => (
          <AwardMovieRow
            key={movie.uid}
            movie={movie}
            isCompact
            showsWinnerMark={false}
          />
        ))
      ) : (
        <p className="font-label text-xs text-ink-muted py-2">受賞作なし</p>
      )}
    </AwardYearFrame>
  );
}

function Pagination({
  award,
  pagination,
}: {
  award: AwardDetailData;
  pagination: AwardPaginationData;
}) {
  if (pagination.totalPages <= 1) {
    return;
  }

  const pageHref = (page: number) =>
    page === 1 ? `/awards/${award.slug}` : `/awards/${award.slug}?page=${page}`;

  return (
    <nav className="flex items-center justify-between gap-4 border-t-2 border-ink pt-4 mt-6 font-label text-xs">
      {pagination.page > 1 ? (
        <a href={pageHref(pagination.page - 1)} className="text-ink">
          前の{pagination.perPage}件
        </a>
      ) : (
        <span />
      )}
      <span className="text-ink-muted">
        {pagination.page} / {pagination.totalPages}
      </span>
      {pagination.page < pagination.totalPages ? (
        <a href={pageHref(pagination.page + 1)} className="text-ink">
          次の{pagination.perPage}件
        </a>
      ) : (
        <span />
      )}
    </nav>
  );
}

export function AwardBody({award}: {award: AwardPageData}) {
  if (award.grouping === 'person') {
    const showsWinnerMark = hasLosingNominee(award);
    return (
      <div className="space-y-3">
        {award.years.map(group => (
          <PersonAwardYearSection
            key={group.year}
            group={group}
            showsWinnerMark={showsWinnerMark}
          />
        ))}
      </div>
    );
  }

  if (award.grouping === 'year') {
    return (
      <div className="space-y-3">
        {award.years.map(group => (
          <YearSection key={group.year} award={award} group={group} />
        ))}
      </div>
    );
  }

  return (
    <div>
      {award.years.flatMap(group =>
        group.movies.map(movie => <ListRow key={movie.uid} movie={movie} />),
      )}
      {award.pagination && (
        <Pagination award={award} pagination={award.pagination} />
      )}
    </div>
  );
}
