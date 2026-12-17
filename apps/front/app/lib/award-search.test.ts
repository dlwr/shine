import {describe, expect, it} from 'vitest';
import {matchAwards} from './award-search';
import type {AwardSummaryData} from '@/lib/api-types';

function award(
  slug: string,
  organization: string,
  name: string,
): AwardSummaryData {
  return {
    slug,
    organization,
    name,
    description: '',
    grouping: 'year',
    movieCount: 10,
    firstYear: 2000,
    lastYear: 2025,
  };
}

const awards = [
  award('palme-dor', 'カンヌ国際映画祭', 'パルム・ドール'),
  award('venice-golden-lion', 'ヴェネツィア国際映画祭', '金獅子賞'),
  award('academy-best-picture', 'アカデミー賞', '作品賞'),
  award('japan-academy-lead-actor', '日本アカデミー賞', '最優秀主演男優賞'),
  award('kinema-junpo-foreign', 'キネマ旬報', '外国映画ベスト・テン'),
  award('golden-globe-drama', 'ゴールデングローブ賞', '作品賞（ドラマ部門）'),
];

function slugs(query: string): string[] {
  return matchAwards(awards, query).map(match => match.slug);
}

describe('matchAwards', () => {
  it('団体名と賞の名前の部分一致で引く', () => {
    expect(slugs('カンヌ')).toEqual(['palme-dor']);
    expect(slugs('パルムドール')).toEqual(['palme-dor']);
    expect(slugs('作品賞')).toEqual([
      'academy-best-picture',
      'golden-globe-drama',
    ]);
  });

  it('表記の揺れと略称を寄せる', () => {
    expect(slugs('ベネチア')).toEqual(['venice-golden-lion']);
    expect(slugs('キネ旬 ベストテン')).toEqual(['kinema-junpo-foreign']);
    expect(slugs('ゴールデン・グローブ')).toEqual(['golden-globe-drama']);
    expect(slugs('日本アカデミー賞主演男優賞')).toEqual([
      'japan-academy-lead-actor',
    ]);
    expect(slugs('オスカー 作品賞')).toEqual(['academy-best-picture']);
  });

  it('空白で区切った語は全部含むものだけ', () => {
    expect(slugs('アカデミー 男優')).toEqual(['japan-academy-lead-actor']);
  });

  it('英字は slug でも引く', () => {
    expect(slugs('palme')).toEqual(['palme-dor']);
    expect(slugs('golden lion')).toEqual(['venice-golden-lion']);
  });

  it('1 文字の検索では出さない', () => {
    expect(slugs('賞')).toEqual([]);
    expect(slugs(' ')).toEqual([]);
  });
});
