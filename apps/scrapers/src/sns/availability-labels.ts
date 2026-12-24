import {parseTmdbOfferings, subscriptionServices} from '@shine/availability';

/**
 * 可用性チェック結果を投稿用ラベルへ変換する。
 * apps/front の AvailabilityBadges と同じ表記に揃える。
 */
export type AvailabilityEntry = {
  source: string;
  detail?: string;
};

export function buildAvailabilityLabels(
  availability: AvailabilityEntry[],
): string[] {
  const labels: string[] = [];

  const tmdb = availability.find(entry => entry.source === 'tmdb');
  const offerings = parseTmdbOfferings(tmdb?.detail ?? '');
  const subscribedServices = subscriptionServices(offerings);
  for (const service of subscribedServices) {
    labels.push(`${service} 見放題`);
  }

  if (
    subscribedServices.length === 0 &&
    offerings.some(offering => offering.kind !== '見放題')
  ) {
    labels.push('レンタル配信あり');
  }

  if (
    availability.some(entry => entry.source === 'unext') &&
    !subscribedServices.includes('U-NEXT')
  ) {
    labels.push('U-NEXT');
  }

  if (availability.some(entry => entry.source === 'discas')) {
    labels.push('宅配レンタル');
  }

  return labels;
}
