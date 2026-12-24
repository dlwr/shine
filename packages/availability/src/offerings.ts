const AD_TIER_SUFFIX = / (?:Standard )?with Ads$/;
const AMAZON_CHANNEL_SUFFIX = /\s+Amazon Channel$/;
export const PRIME_VIDEO = 'Prime Video';
export const AMAZON_CHANNELS = 'Prime Video チャンネル';

const SERVICE_ALIASES: Record<string, string> = {
  'HBO Max on U-Next': 'U-NEXT',
  'Amazon Prime Video': PRIME_VIDEO,
  'Disney Plus': 'Disney+',
};

function serviceName(name: string): string {
  const service = name.trim().replace(AD_TIER_SUFFIX, '');
  if (AMAZON_CHANNEL_SUFFIX.test(service)) {
    return AMAZON_CHANNELS;
  }

  return SERVICE_ALIASES[service] ?? service;
}

// tmdbソースのdetail形式: "U-NEXT(見放題), Amazon Video(レンタル), ..."
export function parseTmdbOfferings(detail: string): Array<{
  service: string;
  kind: string;
}> {
  return detail
    .split(', ')
    .map(entry =>
      /^(?<service>.+)\((?<kind>見放題|レンタル|購入)\)$/.exec(entry),
    )
    .filter(match => match !== null)
    .map(match => ({
      service: serviceName(match.groups!.service),
      kind: match.groups!.kind,
    }));
}

export function subscriptionServices(
  offerings: Array<{service: string; kind: string}>,
): string[] {
  const services = new Set(
    offerings
      .filter(offering => offering.kind === '見放題')
      .map(offering => offering.service),
  );
  if (services.has(PRIME_VIDEO)) {
    services.delete(AMAZON_CHANNELS);
  }

  return [...services];
}
