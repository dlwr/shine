import type {AwardDetailData} from '@/lib/award-page';
import {serviceFilterCounts} from '@/lib/award-service-filter';

export function AwardServiceFilter({
  award,
  selected,
}: {
  award: AwardDetailData;
  selected: string | undefined;
}) {
  const filters = serviceFilterCounts(award);
  if (filters.length === 0) {
    return;
  }

  const basePath = `/awards/${award.slug}`;
  const linkClass =
    'text-ink underline decoration-dotted underline-offset-2 whitespace-nowrap';

  return (
    <nav
      aria-label="配信サービスで絞る"
      className="mb-6 flex flex-wrap items-baseline gap-x-4 gap-y-2 font-label text-xs">
      <span className="text-ink-muted">配信サービスで絞る</span>
      {selected ? (
        <a href={basePath} className={linkClass}>
          すべて
        </a>
      ) : (
        <span className="font-bold">すべて</span>
      )}
      {filters.map(filter =>
        filter.slug === selected ? (
          <span
            key={filter.slug}
            aria-current="page"
            className="font-bold whitespace-nowrap">
            {filter.label} {filter.count}
          </span>
        ) : (
          <a
            key={filter.slug}
            href={`${basePath}?service=${filter.slug}`}
            rel="nofollow"
            className={linkClass}>
            {filter.label} {filter.count}
          </a>
        ),
      )}
    </nav>
  );
}
