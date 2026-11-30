const AD_TIER_SUFFIX = / (?:Standard )?with Ads$/;

const SERVICE_ALIASES: Record<string, string> = {
  'HBO Max on U-Next': 'U-NEXT',
};

function serviceName(name: string): string {
  const service = name.replace(AD_TIER_SUFFIX, '');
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
