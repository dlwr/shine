import type {AwardSummaryData} from '@/lib/api-types';
import {awardHeading} from '@/lib/awards';

const KANA_VARIANTS: Array<[RegExp, string]> = [
  [/ヴァ/g, 'バ'],
  [/ヴィ/g, 'ビ'],
  [/ヴェ/g, 'ベ'],
  [/ヴォ/g, 'ボ'],
  [/ヴ/g, 'ブ'],
  [/ツィ/g, 'チ'],
];

const ALIASES: Array<[string, string]> = [
  ['キネ旬', 'キネマ旬報'],
  ['日アカ', '日本アカデミー賞'],
  ['オスカー', 'アカデミー賞'],
];

function normalize(text: string): string {
  let normalized = text
    .normalize('NFKC')
    .toLowerCase()
    .replaceAll(/[\s・()「」-]/g, '')
    .replaceAll('最優秀', '');
  for (const [pattern, replacement] of KANA_VARIANTS) {
    normalized = normalized.replaceAll(pattern, () => replacement);
  }

  for (const [alias, canonical] of ALIASES) {
    normalized = normalized.replaceAll(alias, () => canonical);
  }

  return normalized;
}

function searchableText(award: AwardSummaryData): string {
  return `${normalize(awardHeading(award))} ${award.slug.replaceAll('-', '')}`;
}

export function matchAwards(
  awards: AwardSummaryData[],
  query: string,
): AwardSummaryData[] {
  const terms = query
    .split(/\s+/)
    .map(term => normalize(term))
    .filter(term => term.length > 0);
  if (terms.join('').length < 2) {
    return [];
  }

  return awards.filter(award => {
    const text = searchableText(award);
    return terms.every(term => text.includes(term));
  });
}
