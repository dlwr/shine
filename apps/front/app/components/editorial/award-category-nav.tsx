import type {AwardSummaryData} from '@/lib/api-types';

export function AwardCategoryNav({
  categories,
  current,
}: {
  categories: AwardSummaryData[];
  current: string;
}) {
  return (
    <nav
      aria-label="同じ賞の部門"
      className="mb-4 flex flex-wrap gap-x-4 gap-y-1 font-label text-xs">
      {categories.map(category =>
        category.slug === current ? (
          <span
            key={category.slug}
            aria-current="page"
            className="font-bold text-ink">
            {category.name}
          </span>
        ) : (
          <a
            key={category.slug}
            href={`/awards/${category.slug}`}
            className="text-ink-muted">
            {category.name}
          </a>
        ),
      )}
    </nav>
  );
}
