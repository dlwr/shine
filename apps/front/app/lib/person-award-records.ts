import type {PersonalAward} from '@/components/editorial/award-tags';
import type {PersonData} from './api-types';

export function yearGroupedSlugs(person: PersonData): Set<string> {
  return new Set(
    person.awards
      .filter(award => award.grouping === 'year')
      .map(award => award.slug),
  );
}

export function awardRecord(person: PersonData): {
  won: number;
  nominated: number;
} {
  const yearGrouped = yearGroupedSlugs(person);
  const contested = person.credits.filter(credit =>
    credit.awards.some(award => yearGrouped.has(award.slug)),
  );

  return {
    won: contested.filter(credit =>
      credit.awards.some(
        award => yearGrouped.has(award.slug) && award.isWinner,
      ),
    ).length,
    nominated: contested.length,
  };
}

export type PersonalAwardRecord = {
  slug?: string;
  organization: string;
  category: string;
  won: number;
  nominated: number;
};

/** 第17回までは1回の受賞に複数作品が紐づくので、回数は授賞式ごとに数える */
export function personalAwardRecords(
  person: PersonData,
): PersonalAwardRecord[] {
  const ceremonies = new Map<string, PersonalAward>();

  for (const credit of person.credits) {
    for (const award of credit.personAwards) {
      const key = `${award.organization}|${award.category}|${award.year}`;
      const existing = ceremonies.get(key);
      if (existing) {
        existing.isWinner ||= award.isWinner;
      } else {
        ceremonies.set(key, {...award});
      }
    }
  }

  const records = new Map<string, PersonalAwardRecord>();
  for (const award of ceremonies.values()) {
    const key = `${award.organization} ${award.category}`;
    const record = records.get(key) ?? {
      slug: award.slug,
      organization: award.organization,
      category: award.category,
      won: 0,
      nominated: 0,
    };
    record.nominated++;
    if (award.isWinner) {
      record.won++;
    }

    records.set(key, record);
  }

  return records
    .values()
    .toArray()
    .toSorted((a, b) => b.won - a.won || b.nominated - a.nominated);
}
