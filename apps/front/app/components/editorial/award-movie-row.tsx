import {RANK_MENTION_PATTERN} from '@/components/editorial/award-tree';
import {AvailabilityBadges} from '@/components/editorial/availability-badges';
import {AvailabilityStatusMark} from '@/components/editorial/availability-status-mark';
import {PosterFrame} from '@/components/editorial/poster-frame';
import type {AwardMovieEntryData} from '@/lib/award-page';

export function RankLabel({rank}: {rank: string}) {
  return (
    <span className="font-label text-[10px] text-ink-muted w-7 shrink-0 tabular-nums">
      {rank}
    </span>
  );
}

function Note({text}: {text: string}) {
  return (
    <span className="block font-label text-[10px] text-ink-muted leading-snug mt-1">
      {text}
    </span>
  );
}

export function AwardMovieRow({
  movie,
  isCompact = false,
  showUnwatchableMark = true,
  showsWinnerMark = true,
}: {
  movie: AwardMovieEntryData;
  isCompact?: boolean;
  showUnwatchableMark?: boolean;
  showsWinnerMark?: boolean;
}) {
  const title = movie.title ?? 'Unknown Title';
  const isRanked = RANK_MENTION_PATTERN.test(movie.specialMention ?? '');
  const rank = isRanked ? movie.specialMention : undefined;
  const note = isRanked ? undefined : movie.specialMention;
  const isRentalOnly = movie.availabilityStatus === 'rental_only';
  const markStatus =
    !showUnwatchableMark && movie.availabilityStatus === 'unwatchable'
      ? undefined
      : movie.availabilityStatus;

  if (movie.isWinner) {
    return (
      <a
        href={`/movies/${movie.uid}`}
        className={`flex items-center gap-4 no-underline text-ink ${isCompact ? 'py-2' : 'py-3'}`}>
        {rank && <RankLabel rank={rank} />}
        <PosterFrame
          posterUrl={movie.posterUrl}
          alt={`${title} poster`}
          className={`shrink-0 ${isCompact ? 'w-12' : 'w-16'}`}
          displaySize="w185"
        />
        <div className="flex-1 min-w-0">
          <span className="block font-display font-extrabold text-base md:text-lg leading-tight">
            {title}
          </span>
          {note && <Note text={note} />}
          <AvailabilityBadges
            availability={movie.availability}
            className="mt-1.5"
            showCheckedDate={false}
            isRentalOnly={isRentalOnly}
          />
          {!isRentalOnly && (
            <AvailabilityStatusMark status={markStatus} className="mt-1.5" />
          )}
        </div>
        {!rank && showsWinnerMark && (
          <span className="shrink-0 border border-brand px-1.5 py-0.5 font-display text-xs leading-none text-brand">
            受賞
          </span>
        )}
      </a>
    );
  }

  return (
    <a
      href={`/movies/${movie.uid}`}
      className="flex items-center gap-4 py-1.5 no-underline text-ink">
      {rank && <RankLabel rank={rank} />}
      <div className="flex-1 min-w-0">
        <span className="block font-label text-sm leading-tight">{title}</span>
        {note && <Note text={note} />}
        <AvailabilityBadges
          availability={movie.availability}
          className="mt-1"
          showCheckedDate={false}
          isRentalOnly={isRentalOnly}
        />
        {!isRentalOnly && (
          <AvailabilityStatusMark status={markStatus} className="mt-1" />
        )}
      </div>
    </a>
  );
}
