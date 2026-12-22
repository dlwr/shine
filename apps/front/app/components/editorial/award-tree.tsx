export type AwardNomination = {
  uid: string;
  isWinner: boolean;
  specialMention?: string;
  person?: {uid: string; name: string};
  category: {name: string; displayName?: string; awardPageSlug?: string};
  ceremony: {uid: string; year: number; number?: number};
  organization: {
    uid: string;
    name: string;
    shortName?: string;
    displayName?: string;
    slug?: string;
    hasYearPages?: boolean;
  };
};

export const RANK_MENTION_PATTERN = /^(\d+位|次点)$/;

export function isListSelection(nomination: {
  specialMention?: string;
  organization: {slug?: string; hasYearPages?: boolean};
}): boolean {
  if (RANK_MENTION_PATTERN.test(nomination.specialMention ?? '')) {
    return true;
  }

  return (
    Boolean(nomination.organization.slug) &&
    !nomination.organization.hasYearPages
  );
}

function categoryHref(nomination: AwardNomination): string | undefined {
  if (nomination.category.awardPageSlug) {
    return `/awards/${nomination.category.awardPageSlug}`;
  }

  const {slug, hasYearPages} = nomination.organization;
  return slug && hasYearPages ? `/awards/${slug}` : undefined;
}

function rowOrder(nomination: AwardNomination): number {
  return (nomination.isWinner ? 0 : 2) + (nomination.person ? 1 : 0);
}

type Grouped = {
  organization: AwardNomination['organization'];
  ceremonies: Record<
    string,
    {ceremony: AwardNomination['ceremony']; items: AwardNomination[]}
  >;
};

export function AwardTree({nominations}: {nominations: AwardNomination[]}) {
  if (nominations.length === 0) {
    return;
  }

  const byOrg: Record<string, Grouped> = {};
  for (const nomination of nominations) {
    const orgKey = nomination.organization.uid;
    byOrg[orgKey] ??= {
      organization: nomination.organization,
      ceremonies: {},
    };

    const ceremonyKey = nomination.ceremony.uid;
    byOrg[orgKey].ceremonies[ceremonyKey] ??= {
      ceremony: nomination.ceremony,
      items: [],
    };

    byOrg[orgKey].ceremonies[ceremonyKey].items.push(nomination);
  }

  return (
    <div className="border border-ink">
      {Object.values(byOrg).map(group =>
        Object.values(group.ceremonies).map(({ceremony, items}) => (
          <div key={`${group.organization.uid}-${ceremony.uid}`}>
            {(() => {
              const headerText = `${
                group.organization.displayName ??
                group.organization.shortName ??
                group.organization.name
              } · ${ceremony.year}`;
              const linked =
                items.find(item => item.organization.slug)?.organization ??
                group.organization;
              const slug = linked.slug;
              const href =
                slug && linked.hasYearPages
                  ? `/awards/${slug}/${ceremony.year}`
                  : slug && `/awards/${slug}`;
              return href ? (
                <a
                  href={href}
                  className="block bg-ink px-3 py-1 font-display text-xs font-extrabold text-paper no-underline">
                  {headerText}
                </a>
              ) : (
                <div className="bg-ink px-3 py-1 font-display text-xs font-extrabold text-paper">
                  {headerText}
                </div>
              );
            })()}
            {items
              .toSorted((a, b) => rowOrder(a) - rowOrder(b))
              .map(nomination => {
                const href = categoryHref(nomination);
                return (
                  <div
                    key={nomination.uid}
                    className="flex items-center justify-between gap-3 border-b border-ink/20 px-3 py-1.5 text-sm last:border-b-0">
                    <span className="min-w-0">
                      {href ? (
                        <a href={href} className="text-ink underline">
                          {nomination.category.displayName ??
                            nomination.category.name}
                        </a>
                      ) : (
                        (nomination.category.displayName ??
                        nomination.category.name)
                      )}
                      {nomination.person && (
                        <a
                          href={`/people/${nomination.person.uid}`}
                          className="ml-2 text-ink underline">
                          {nomination.person.name}
                        </a>
                      )}
                      {nomination.specialMention && (
                        <span className="ml-2 font-label text-xs text-ink-muted">
                          {nomination.specialMention}
                        </span>
                      )}
                    </span>
                    {nomination.isWinner ? (
                      <span className="shrink-0 whitespace-nowrap border border-brand px-1.5 py-0.5 font-display text-xs leading-none text-brand">
                        受賞
                      </span>
                    ) : (
                      <span className="shrink-0 whitespace-nowrap border border-ink-muted px-1.5 py-0.5 font-display text-xs leading-none text-ink-muted">
                        {isListSelection(nomination) ? '選出' : 'ノミネート'}
                      </span>
                    )}
                  </div>
                );
              })}
          </div>
        )),
      )}
    </div>
  );
}
