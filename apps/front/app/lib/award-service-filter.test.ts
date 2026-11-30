import {describe, expect, it} from 'vitest';
import type {AwardDetailData, AwardMovieEntryData} from './award-page';
import {
  filterAwardByService,
  findServiceFilter,
  movieServiceSlugs,
  serviceFilterCounts,
} from './award-service-filter';

const movie = (
  uid: string,
  availability?: Array<{source: string; detail?: string}>,
): AwardMovieEntryData =>
  ({
    uid,
    title: uid,
    isWinner: true,
    availabilityStatus: 'watchable',
    availability: availability?.map(entry => ({
      detail: undefined,
      ...entry,
      checkedAt: 1_700_000_000,
    })),
  }) as AwardMovieEntryData;

const tmdb = (detail: string) => ({source: 'tmdb', detail});

const awardOf = (...moviesByYear: AwardMovieEntryData[][]): AwardDetailData =>
  ({
    slug: 'palme-dor',
    name: 'パルム・ドール',
    organization: 'カンヌ国際映画祭',
    description: '',
    grouping: 'year',
    availabilitySummary: {
      total: 0,
      watchable: 0,
      rentalOnly: 0,
      unwatchable: 0,
      unchecked: 0,
    },
    years: moviesByYear.map((movies, index) => ({
      year: 2023 - index,
      filmCount: 20,
      movies,
    })),
  }) as AwardDetailData;

describe('movieServiceSlugs', () => {
  it('見放題のあるサービスを拾う', () => {
    const slugs = movieServiceSlugs(
      movie('a', [tmdb('Netflix(見放題), Disney Plus(見放題)')]),
    );

    expect([...slugs]).toEqual(['netflix', 'disney-plus']);
  });

  it('広告つきプランは同じサービスに寄せる', () => {
    const slugs = movieServiceSlugs(
      movie('a', [tmdb('Amazon Prime Video with Ads(見放題)')]),
    );

    expect([...slugs]).toEqual(['prime-video']);
  });

  it('レンタルしか無いサービスは見放題のサービスに数えない', () => {
    const slugs = movieServiceSlugs(movie('a', [tmdb('Hulu(レンタル)')]));

    expect(slugs.has('hulu')).toBe(false);
  });

  it('レンタルか購入があれば rental に入れる', () => {
    const slugs = movieServiceSlugs(
      movie('a', [tmdb('Amazon Video(レンタル), Apple TV Store(購入)')]),
    );

    expect([...slugs]).toEqual(['rental']);
  });

  it('U-NEXT の検索で見つかった作品は U-NEXT に入れる', () => {
    const slugs = movieServiceSlugs(movie('a', [{source: 'unext'}]));

    expect([...slugs]).toEqual(['u-next']);
  });

  it('宅配レンタルだけの作品はどこにも入れない', () => {
    const slugs = movieServiceSlugs(movie('a', [{source: 'discas'}]));

    expect(slugs.size).toBe(0);
  });
});

describe('serviceFilterCounts', () => {
  it('サービスごとに受賞作の本数を数える', () => {
    const award = awardOf(
      [movie('a', [tmdb('Netflix(見放題)')])],
      [movie('b', [tmdb('Netflix(見放題), Hulu(見放題)')])],
      [movie('c', [tmdb('Hulu(見放題)')])],
      [movie('d', [tmdb('Hulu(見放題)')])],
    );

    expect(
      serviceFilterCounts(award).map(({slug, count}) => [slug, count]),
    ).toEqual([
      ['netflix', 2],
      ['hulu', 3],
    ]);
  });

  it('1 本も無いサービスは出さない', () => {
    const award = awardOf([movie('a', [tmdb('Netflix(見放題)')])]);

    expect(serviceFilterCounts(award).map(({slug}) => slug)).toEqual([
      'netflix',
    ]);
  });
});

describe('filterAwardByService', () => {
  it('選んだサービスで観られる受賞作だけを残す', () => {
    const award = awardOf([
      movie('a', [tmdb('Netflix(見放題)')]),
      movie('b', [tmdb('Hulu(見放題)')]),
    ]);

    expect(
      filterAwardByService(award, 'netflix').years[0].movies.map(
        entry => entry.uid,
      ),
    ).toEqual(['a']);
  });

  it('該当する受賞作の無い年は外す', () => {
    const award = awardOf(
      [movie('a', [tmdb('Netflix(見放題)')])],
      [movie('b', [tmdb('Hulu(見放題)')])],
      [movie('c', [tmdb('Netflix(見放題)')])],
    );

    expect(
      filterAwardByService(award, 'netflix').years.map(group => group.year),
    ).toEqual([2023, 2021]);
  });
});

describe('findServiceFilter', () => {
  it('知っているサービスを返す', () => {
    expect(findServiceFilter('prime-video')?.label).toBe('Prime Video');
  });

  it('知らない値は無視する', () => {
    expect(findServiceFilter('unknown')).toBeUndefined();
  });

  it('指定が無ければ返さない', () => {
    expect(findServiceFilter(null)).toBeUndefined();
  });
});
