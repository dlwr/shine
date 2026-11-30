import {describe, expect, it} from 'vitest';
import {
  availabilityCheckedRange,
  awardLeadText,
  awardPagePath,
  awardPageTitle,
  awardStreamingText,
  awardSummaryLine,
  buildAwardItemList,
  type AwardDetailData,
  type PersonAwardDetailData,
} from './award-page';

const movie = (uid: string) => ({
  uid,
  title: uid,
  isWinner: true,
  availabilityStatus: 'watchable' as const,
});

const availabilitySummary = {
  total: 0,
  watchable: 0,
  rentalOnly: 0,
  unwatchable: 0,
  unchecked: 0,
};

const yearAward: AwardDetailData = {
  slug: 'palme-dor',
  name: 'パルム・ドール',
  organization: 'カンヌ国際映画祭',
  description: '',
  grouping: 'year',
  availabilitySummary: {...availabilitySummary, total: 62},
  years: [
    {year: 2023, filmCount: 21, movies: [movie('m-2023')]},
    {year: 2022, filmCount: 18, movies: [movie('m-2022')]},
    {year: 2021, filmCount: 24, movies: []},
  ],
};

const listAward: AwardDetailData = {
  slug: 'popeye-21st-century',
  name: 'POPEYE',
  organization: 'POPEYE',
  description: '',
  grouping: 'list',
  availabilitySummary,
  years: [
    {year: 2025, filmCount: 3, movies: [movie('a'), movie('b'), movie('c')]},
  ],
  pagination: {page: 2, perPage: 50, totalCount: 103, totalPages: 3},
};

const winnerOnly = (award: PersonAwardDetailData): PersonAwardDetailData => ({
  ...award,
  years: award.years.map(group => ({
    ...group,
    nominees: group.nominees.filter(nominee => nominee.isWinner),
  })),
});

const personAward: PersonAwardDetailData = {
  slug: 'japan-academy-director',
  name: '最優秀監督賞',
  organization: '日本アカデミー賞',
  description: '',
  grouping: 'person',
  years: [
    {
      year: 1991,
      nominees: [
        {
          uid: 'p-1',
          name: '監督A',
          originalName: '監督A',
          isWinner: true,
          movies: [],
        },
        {
          uid: 'p-2',
          name: '監督B',
          originalName: '監督B',
          isWinner: false,
          movies: [],
        },
      ],
    },
    {
      year: 1990,
      nominees: [
        {
          uid: 'p-3',
          name: '監督C',
          originalName: '監督C',
          isWinner: true,
          movies: [],
        },
      ],
    },
  ],
};

describe('awardPagePath', () => {
  it('1ページ目は page を付けない', () => {
    expect(awardPagePath(yearAward)).toBe('/awards/palme-dor');
  });

  it('2ページ目以降は page を付ける', () => {
    expect(awardPagePath(listAward)).toBe('/awards/popeye-21st-century?page=2');
  });
});

describe('awardPageTitle', () => {
  it('年度制は歴代受賞作一覧と配信状況を出す', () => {
    expect(awardPageTitle(yearAward)).toBe(
      'カンヌ国際映画祭 パルム・ドール 歴代受賞作一覧と配信状況（2021–2023） | SHINE',
    );
  });

  it('リスト型は作品数とページ番号を出す', () => {
    expect(awardPageTitle(listAward)).toBe(
      'POPEYE 全3作品（2ページ目） | SHINE',
    );
  });
});

describe('awardSummaryLine', () => {
  it('年度制は受賞作数と、2 つの回に出た映画を 1 本と数えた出品作数を出す', () => {
    expect(awardSummaryLine(yearAward)).toBe('2021–2023 受賞 2 本・全 62 本');
  });

  it('リスト型は作品数だけを出す', () => {
    expect(awardSummaryLine(listAward)).toBe('全 3 本');
  });

  it('個人賞は受賞者数とノミネート数を出す', () => {
    expect(awardSummaryLine(personAward)).toBe(
      '1990–1991 受賞 2 人・ノミネート 3 人',
    );
  });

  it('候補の無い個人賞は受賞者数だけを出す', () => {
    expect(awardSummaryLine(winnerOnly(personAward))).toBe(
      '1990–1991 受賞 2 人',
    );
  });

  it('個人賞は同じ人の重ねての受賞・ノミネートを 1 人と数える', () => {
    const [latest, earlier] = personAward.years;
    const repeated: PersonAwardDetailData = {
      ...personAward,
      years: [
        latest,
        {
          ...earlier,
          nominees: [
            ...earlier.nominees,
            {...latest.nominees[0], isWinner: false},
          ],
        },
        {year: 1989, nominees: [{...latest.nominees[0], isWinner: true}]},
      ],
    };

    expect(awardSummaryLine(repeated)).toBe(
      '1989–1991 受賞 2 人・ノミネート 3 人',
    );
  });
});

describe('buildAwardItemList', () => {
  it('ページ送りの位置から番号を振る', () => {
    const list = buildAwardItemList(listAward) as {
      itemListElement: Array<{position: number}>;
    };

    expect(list.itemListElement.map(item => item.position)).toEqual([
      51, 52, 53,
    ]);
  });

  it('個人賞は受賞者だけを人物ページで並べる', () => {
    const list = buildAwardItemList(personAward) as {
      itemListElement: Array<{url: string}>;
    };

    expect(list.itemListElement.map(item => item.url)).toEqual([
      'https://shine-film.com/people/p-1',
      'https://shine-film.com/people/p-3',
    ]);
  });
});

describe('awardLeadText', () => {
  it('年度制は最新の受賞作を回次つきで出す', () => {
    const award = {
      ...yearAward,
      years: [
        {year: 2024, ceremonyNumber: 77, filmCount: 22, movies: []},
        ...yearAward.years,
      ],
    };

    expect(awardLeadText(award)).toContain(
      '最新の受賞作は2023年の『m-2023』。',
    );
  });

  it('回次があれば添える', () => {
    const award = {
      ...yearAward,
      years: [
        {
          year: 2023,
          ceremonyNumber: 76,
          filmCount: 21,
          movies: [movie('m-2023')],
        },
      ],
    };

    expect(awardLeadText(award)).toContain('第76回（2023年）の『m-2023』');
  });

  it('年度制は収録範囲と受賞作の本数を出す', () => {
    expect(awardLeadText(yearAward)).toContain(
      '2021年から2023年までの受賞作2本を収録。',
    );
  });

  it('個人賞は最新の受賞者を出す', () => {
    expect(awardLeadText(personAward)).toContain(
      '最新の受賞者は1991年の監督A。',
    );
  });

  it('個人賞は受賞者とノミネートの人数を出す', () => {
    expect(awardLeadText(personAward)).toContain(
      '1990年から1991年までの受賞者2人とノミネート3人を収録。',
    );
  });

  it('候補の無い個人賞は受賞者の人数だけを出す', () => {
    expect(awardLeadText(winnerOnly(personAward))).toContain(
      '1990年から1991年までの受賞者2人を収録。',
    );
  });

  it('リスト型は出さない', () => {
    expect(awardLeadText(listAward)).toBeUndefined();
  });
});

const checkedAward = (
  ...entries: Array<Partial<AwardDetailData['years'][number]['movies'][number]>>
): AwardDetailData => ({
  ...yearAward,
  years: entries.map((entry, index) => ({
    year: 2023 - index,
    filmCount: 20,
    movies: [{...movie(`m-${index}`), ...entry}],
  })),
});

const offering = (source: string) => ({
  source,
  detail: undefined,
  checkedAt: 1_700_000_000,
});

describe('awardStreamingText', () => {
  it('配信で観られる受賞作を数える', () => {
    const award = checkedAward(
      {availability: [offering('tmdb')], availabilityCheckedAt: 1},
      {availability: [offering('unext')], availabilityCheckedAt: 1},
      {availabilityStatus: 'unwatchable', availabilityCheckedAt: 1},
    );

    expect(awardStreamingText(award)).toBe(
      '受賞作3本のうち、いま日本で配信されているのは2本。',
    );
  });

  it('宅配レンタルだけの受賞作は配信に数えない', () => {
    const award = checkedAward(
      {availability: [offering('tmdb')], availabilityCheckedAt: 1},
      {availability: [offering('discas')], availabilityStatus: 'rental_only'},
    );

    expect(awardStreamingText(award)).toBe(
      '受賞作2本のうち、いま日本で配信されているのは1本。',
    );
  });

  it('配信の確認が済んだ受賞作が無ければ出さない', () => {
    expect(awardStreamingText(yearAward)).toBeUndefined();
  });

  it('リスト型は出さない', () => {
    const award = {
      ...checkedAward({availabilityCheckedAt: 1}),
      grouping: 'list' as const,
    };

    expect(awardStreamingText(award)).toBeUndefined();
  });
});

const personAwardWithMovies = (
  winnerMovie: Partial<
    PersonAwardDetailData['years'][number]['nominees'][number]['movies'][number]
  >,
  loserMovie: typeof winnerMovie = {},
): PersonAwardDetailData => ({
  ...personAward,
  years: [
    {
      year: 1991,
      nominees: [
        {
          ...personAward.years[0].nominees[0],
          movies: [{uid: 'm-winner', title: '受賞', ...winnerMovie}],
        },
        {
          ...personAward.years[0].nominees[1],
          movies: [{uid: 'm-loser', title: '候補', ...loserMovie}],
        },
      ],
    },
  ],
});

describe('個人賞の awardStreamingText', () => {
  it('受賞者の対象作のうち配信で観られる本数を出す', () => {
    const award = personAwardWithMovies({
      availability: [offering('tmdb')],
      availabilityCheckedAt: 1,
    });

    expect(awardStreamingText(award)).toBe(
      '受賞の対象作1本のうち、いま日本で配信されているのは1本。',
    );
  });

  it('受賞していない候補の対象作は数えない', () => {
    const award = personAwardWithMovies(
      {availabilityCheckedAt: 1},
      {availability: [offering('tmdb')], availabilityCheckedAt: 1},
    );

    expect(awardStreamingText(award)).toBe(
      '受賞の対象作1本のうち、いま日本で配信されているのは0本。',
    );
  });

  it('同じ対象作で 2 人が受賞していても 1 本と数える', () => {
    const [winner, loser] = personAward.years[0].nominees;
    const shared = {
      uid: 'm-shared',
      title: '共同',
      availability: [offering('tmdb')],
      availabilityCheckedAt: 1,
    };
    const award: PersonAwardDetailData = {
      ...personAward,
      years: [
        {
          year: 1991,
          nominees: [
            {...winner, movies: [shared]},
            {...loser, isWinner: true, movies: [shared]},
          ],
        },
      ],
    };

    expect(awardStreamingText(award)).toBe(
      '受賞の対象作1本のうち、いま日本で配信されているのは1本。',
    );
  });

  it('導入文の末尾に付ける', () => {
    const award = personAwardWithMovies({
      availability: [offering('tmdb')],
      availabilityCheckedAt: 1,
    });

    expect(awardLeadText(award)).toMatch(
      /収録。受賞の対象作1本のうち、いま日本で配信されているのは1本。$/,
    );
  });
});

describe('個人賞の availabilityCheckedRange', () => {
  it('受賞者の対象作の確認日から返す', () => {
    const award = personAwardWithMovies(
      {availabilityCheckedAt: 1_700_000_500},
      {availabilityCheckedAt: 1_700_000_100},
    );

    expect(availabilityCheckedRange(award)).toEqual({
      oldest: 1_700_000_500,
      newest: 1_700_000_500,
    });
  });
});

describe('availabilityCheckedRange', () => {
  it('確認日の一番古いものと新しいものを返す', () => {
    const award = checkedAward(
      {availabilityCheckedAt: 1_700_000_500},
      {availabilityCheckedAt: 1_700_000_100},
      {availabilityCheckedAt: 1_700_000_900},
    );

    expect(availabilityCheckedRange(award)).toEqual({
      oldest: 1_700_000_100,
      newest: 1_700_000_900,
    });
  });

  it('確認日が 1 つも無ければ返さない', () => {
    expect(availabilityCheckedRange(yearAward)).toBeUndefined();
  });
});
