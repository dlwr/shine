import {formatCheckedDate} from '@/components/editorial/availability-badges';
import type {JapanAvailabilitySummaryData} from '@/lib/api-types';

export function hasJudgedAvailability(
  summary: JapanAvailabilitySummaryData | undefined,
): summary is JapanAvailabilitySummaryData {
  return (
    summary !== undefined &&
    summary.watchable + summary.rentalOnly + summary.unwatchable > 0
  );
}

export function isMostlyUnwatchable(
  summary: JapanAvailabilitySummaryData | undefined,
): boolean {
  return (
    summary !== undefined &&
    summary.unchecked === 0 &&
    summary.unwatchable * 2 > summary.total
  );
}

export function AvailabilitySummaryLine({
  summary,
  unavailableHref,
  className = '',
}: {
  summary: JapanAvailabilitySummaryData | undefined;
  unavailableHref?: string;
  className?: string;
}) {
  if (!hasJudgedAvailability(summary)) {
    return;
  }

  const unavailableLabel = `観られない ${summary.unwatchable} 本`;

  return (
    <p
      className={`flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm ${className}`}>
      <span className="font-bold">
        日本で観られる {summary.watchable} / {summary.total} 本
      </span>
      {summary.rentalOnly > 0 && (
        <span className="font-label text-xs text-ink-muted">
          宅配レンタルのみ {summary.rentalOnly} 本
        </span>
      )}
      {summary.unwatchable > 0 &&
        (unavailableHref ? (
          <a
            href={unavailableHref}
            className="font-label text-xs text-ink underline decoration-dotted underline-offset-2">
            {unavailableLabel}
          </a>
        ) : (
          <span className="font-label text-xs text-ink-muted">
            {unavailableLabel}
          </span>
        ))}
    </p>
  );
}

export function AvailabilityCheckedNote({
  range,
  className = '',
}: {
  range: {oldest: number; newest: number} | undefined;
  className?: string;
}) {
  if (!range) {
    return;
  }

  const oldest = formatCheckedDate(range.oldest);
  const newest = formatCheckedDate(range.newest);

  return (
    <p className={`font-label text-[10px] text-ink-muted ${className}`}>
      配信状況の確認 {oldest === newest ? newest : `${oldest}〜${newest}`}
      ・配信情報の提供 JustWatch
    </p>
  );
}
