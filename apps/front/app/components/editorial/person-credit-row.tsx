import {AwardTags, PersonalAwardTags} from './award-tags';
import {AvailabilityBadges} from './availability-badges';
import {AvailabilityStatusMark} from './availability-status-mark';
import {PosterFrame} from './poster-frame';
import type {PersonData} from '@/lib/api-types';

type PersonCreditData = PersonData['credits'][number];
type PersonAwardData = PersonData['awards'][number];

const JOB_LABELS: Record<string, string> = {
  Director: '監督',
  Screenplay: '脚本',
  Writer: '脚本',
  Story: '原作',
  'Director of Photography': '撮影',
  Editor: '編集',
  'Original Music Composer': '音楽',
};

function roleLabel(credit: PersonCreditData): string {
  const labels = credit.jobs.map(job => JOB_LABELS[job] ?? job);

  if (credit.character !== undefined) {
    labels.push('出演');
  }

  return labels.length > 0 ? labels.join('・') : '出演';
}

export function PersonCreditRow({
  credit,
  legend,
}: {
  credit: PersonCreditData;
  legend: PersonAwardData[];
}) {
  const title = credit.title ?? 'Unknown Title';
  const isRentalOnly = credit.availabilityStatus === 'rental_only';

  return (
    <a
      href={`/movies/${credit.movieUid}`}
      className="flex items-center gap-3 py-2 border-t-2 border-ink no-underline text-ink">
      <PosterFrame
        posterUrl={credit.posterUrl}
        alt={`${title} poster`}
        className="w-9 shrink-0"
        displaySize="w185"
      />
      <span className="flex flex-1 flex-col gap-1">
        <span className="font-display font-extrabold text-sm leading-none">
          {title}
        </span>
        <AvailabilityBadges
          availability={credit.availability}
          showCheckedDate={false}
          isRentalOnly={isRentalOnly}
        />
        {!(isRentalOnly && credit.availability?.length) && (
          <AvailabilityStatusMark
            status={credit.availabilityStatus}
            className="self-start"
          />
        )}
        <PersonalAwardTags awards={credit.personAwards} />
        <AwardTags tags={credit.awards} legend={legend} />
      </span>
      <span className="font-label text-[10px] text-ink-muted shrink-0">
        {roleLabel(credit)}
      </span>
      {credit.year && (
        <span className="font-label text-xs text-ink-muted shrink-0 tabular-nums">
          {credit.year}
        </span>
      )}
    </a>
  );
}
