import '@testing-library/jest-dom';
import {render, screen, within} from '@testing-library/react';
import {describe, expect, it} from 'vitest';
import PersonPage, {meta, type PersonData} from './people.$id';
import type {Route} from './+types/people.$id';

const person: PersonData = {
  uid: 'person-kurosawa',
  name: '黒澤明',
  originalName: '黒澤明',
  credits: [
    {
      movieUid: 'movie-ran',
      title: '乱',
      year: 1985,
      posterUrl: 'https://example.com/ran.jpg',
      jobs: ['Director', 'Screenplay'],
      awards: [
        {slug: 'academy-best-picture', isWinner: false},
        {slug: '1001-movies', isWinner: true},
      ],
      personAwards: [
        {
          slug: 'japan-academy-director',
          organization: '日本アカデミー賞',
          category: '監督賞',
          year: 1986,
          isWinner: true,
        },
      ],
      availabilityStatus: 'unchecked',
    },
    {
      movieUid: 'movie-taxi',
      title: '影武者',
      year: 1980,
      jobs: [],
      character: 'Extra',
      awards: [{slug: 'palme-dor', isWinner: true}],
      personAwards: [
        {
          slug: 'japan-academy-director',
          organization: '日本アカデミー賞',
          category: '監督賞',
          year: 1981,
          isWinner: false,
        },
      ],
      availabilityStatus: 'watchable',
    },
  ],
  awards: [
    {
      slug: 'palme-dor',
      shortLabel: 'カンヌ',
      name: 'パルム・ドール',
      organization: 'カンヌ国際映画祭',
      grouping: 'year',
    },
    {
      slug: 'academy-best-picture',
      shortLabel: 'アカデミー',
      name: '作品賞',
      organization: 'アカデミー賞',
      grouping: 'year',
    },
    {
      slug: '1001-movies',
      shortLabel: '1001本',
      name: '死ぬまでに観たい映画1001本',
      organization: '1001 Movies You Must See Before You Die',
      grouping: 'list',
    },
  ],
  collaborators: [
    {
      uid: 'person-nakadai',
      name: '仲代達矢',
      sharedMovieCount: 11,
      sampleMovieTitle: '乱',
    },
  ],
};

const loaderData = {person, locale: 'ja' as const};

const plainCredit = (movieUid: string) => ({
  movieUid,
  title: movieUid,
  year: 1985,
  jobs: ['Director'],
  awards: [],
  personAwards: [],
  availabilityStatus: 'unchecked' as const,
});

const robotsOf = (credits: PersonData['credits']) =>
  (
    meta({
      loaderData: {person: {...person, credits}, locale: 'ja'},
    } as Route.MetaArgs) as Array<{name?: string; content?: string}>
  ).find(descriptor => descriptor.name === 'robots')?.content;

const googlebotOf = (credits: PersonData['credits']) =>
  (
    meta({
      loaderData: {person: {...person, credits}, locale: 'ja'},
    } as Route.MetaArgs) as Array<{name?: string; content?: string}>
  ).find(descriptor => descriptor.name === 'googlebot')?.content;

const timelineOf = () =>
  screen.getByRole('heading', {name: /年表/}).closest('section')!;

function renderPage(overrides: Partial<PersonData> = {}) {
  render(
    <PersonPage
      loaderData={{person: {...person, ...overrides}, locale: 'ja' as const}}
      params={{id: 'person-kurosawa'}}
      matches={[] as never}
    />,
  );
}

describe('PersonPage', () => {
  it('日本で観られる参加作を「まず観るなら」に出す', () => {
    renderPage();

    const section = screen
      .getByRole('heading', {name: /まず観るなら/})
      .closest('section');
    expect(section?.querySelector('a')).toHaveAttribute(
      'href',
      '/movies/movie-taxi',
    );
  });

  it('日本で観られる参加作が無ければ「まず観るなら」を出さない', () => {
    renderPage({credits: [plainCredit('movie-a')]});

    expect(screen.queryByRole('heading', {name: /まず観るなら/})).toBeNull();
  });

  it('日本で観られない参加作に印を出す', () => {
    renderPage({
      credits: [{...plainCredit('movie-a'), availabilityStatus: 'unwatchable'}],
    });

    expect(screen.getByText('日本で観られない')).toBeInTheDocument();
  });

  it('日本で観られる参加作に配信サービスを出す', () => {
    renderPage({
      credits: [
        {
          ...plainCredit('movie-a'),
          availabilityStatus: 'watchable',
          availability: [
            {
              source: 'tmdb',
              detail: 'Netflix(見放題)',
              checkedAt: 1_700_000_000,
            },
          ],
        },
      ],
    });

    expect(screen.getByText('Netflix 見放題')).toBeInTheDocument();
  });

  it('宅配レンタルだけの参加作は印を重ねず札を 1 つ出す', () => {
    renderPage({
      credits: [
        {
          ...plainCredit('movie-a'),
          availabilityStatus: 'rental_only',
          availability: [
            {source: 'discas', detail: undefined, checkedAt: 1_700_000_000},
          ],
        },
      ],
    });

    expect(screen.getAllByText('宅配レンタルのみ・要確認')).toHaveLength(1);
  });

  it('人物名を見出しに出す', () => {
    renderPage();

    expect(
      screen.getByRole('heading', {name: '黒澤明', level: 1}),
    ).toBeInTheDocument();
  });

  it('人物名の見出しは中黒の後で折り返し、語の途中で切らない', () => {
    renderPage();

    expect(screen.getByRole('heading', {name: '黒澤明', level: 1})).toHaveClass(
      'break-keep',
      'wrap-anywhere',
    );
  });

  it('参加作品を映画ページへリンクする', () => {
    renderPage();

    expect(screen.getByRole('link', {name: /乱 poster/})).toHaveAttribute(
      'href',
      '/movies/movie-ran',
    );
  });

  it('作品数を出す', () => {
    renderPage();

    expect(screen.getByText(/参加作 2 本/)).toBeInTheDocument();
  });

  it('タイトルに人物名を含む', () => {
    const descriptors = meta({
      loaderData,
    } as Route.MetaArgs) as Array<{title?: string}>;

    expect(descriptors[0].title).toContain('黒澤明');
  });

  describe('robots', () => {
    it('個人賞の無い人物は noindex にする', () => {
      expect(robotsOf([plainCredit('a'), plainCredit('b')])).toBe(
        'noindex, follow',
      );
    });

    it('個人賞が無ければ3本以上でも noindex にする', () => {
      expect(
        robotsOf([plainCredit('a'), plainCredit('b'), plainCredit('c')]),
      ).toBe('noindex, follow');
    });

    it('個人賞のある人物は1本でも index させる', () => {
      expect(robotsOf([person.credits[0]])).toBeUndefined();
    });

    it('個人賞のある人物は Google にだけ noindex にする', () => {
      expect(googlebotOf([person.credits[0]])).toBe('noindex, follow');
    });

    it('個人賞の無い人物には googlebot を重ねて付けない', () => {
      expect(googlebotOf([plainCredit('a')])).toBeUndefined();
    });
  });

  it('複数の役割を並べて出す', () => {
    renderPage();

    expect(screen.getByText('監督・脚本')).toBeInTheDocument();
  });

  it('顔写真を出す', () => {
    renderPage({profilePath: '/kurosawa.jpg'});

    expect(screen.getByRole('img', {name: '黒澤明'})).toHaveAttribute(
      'src',
      'https://image.tmdb.org/t/p/w342/kurosawa.jpg',
    );
  });

  it('OG画像に人物カードを指定する', () => {
    const descriptors = meta({
      loaderData,
    } as Route.MetaArgs) as Array<{property?: string; content?: string}>;

    expect(descriptors).toContainEqual({
      property: 'og:image',
      content: 'https://shine-film.com/og/person.png?id=person-kurosawa',
    });
  });

  it('参加作に賞の短縮ラベルを出す', () => {
    renderPage();

    expect(screen.getByText('カンヌ')).toBeInTheDocument();
  });

  it('リスト型の賞も短縮ラベルを出す', () => {
    renderPage();

    expect(screen.getByText('1001本')).toBeInTheDocument();
  });

  it('年度制の賞の勝敗を出す', () => {
    renderPage();

    expect(
      screen.getByText(
        (_, element) =>
          element?.textContent === '参加作の受賞 1本 / ノミネート 2本',
      ),
    ).toBeInTheDocument();
  });

  it('年度制の賞に縁が無ければ勝敗を出さない', () => {
    renderPage({
      credits: [
        {
          movieUid: 'movie-ran',
          title: '乱',
          year: 1985,
          jobs: ['Director'],
          awards: [{slug: '1001-movies', isWinner: true}],
          personAwards: [],
          availabilityStatus: 'unchecked',
        },
      ],
    });

    expect(screen.queryByText(/参加作の/)).not.toBeInTheDocument();
  });

  it('受賞が無ければノミネートの数だけを出す', () => {
    renderPage({
      credits: [
        {
          movieUid: 'movie-taxi',
          title: '影武者',
          year: 1980,
          jobs: [],
          awards: [{slug: 'palme-dor', isWinner: false}],
          personAwards: [
            {
              slug: 'japan-academy-director',
              organization: '日本アカデミー賞',
              category: '監督賞',
              year: 1981,
              isWinner: false,
            },
          ],
          availabilityStatus: 'unchecked',
        },
      ],
    });

    expect(screen.getByText('ノミネート 1本')).toBeInTheDocument();
    expect(screen.getByText('1ノミネート')).toBeInTheDocument();
    expect(screen.queryByText(/\d作?受賞|受賞 \d/)).not.toBeInTheDocument();
  });

  it('参加作の行に個人賞を団体の略称と部門で出す', () => {
    renderPage();

    expect(
      screen
        .getAllByText('日本アカデミー 監督')
        .filter(element => element.closest('a')),
    ).toHaveLength(2);
  });

  it('個人賞の通算成績を出す', () => {
    renderPage();

    expect(
      screen.getByText(
        (_, element) =>
          element?.textContent ===
          '日本アカデミー賞 監督賞 1受賞 / 2ノミネート',
      ),
    ).toBeInTheDocument();
  });

  it('個人賞の通算成績の行は空白・括弧の前で折り返し、部門名の途中で切らない', () => {
    renderPage();

    expect(
      screen.getByText(
        (_, element) =>
          element?.tagName === 'P' &&
          element.textContent === '日本アカデミー賞 監督賞 1受賞 / 2ノミネート',
      ),
    ).toHaveClass('break-keep', 'wrap-anywhere');
  });

  it('個人賞の通算成績は上位 3 部門まで出し、残りは畳む', () => {
    const categories = ['監督賞', '脚本賞', '撮影賞', '編集賞'];
    renderPage({
      credits: [
        {
          movieUid: 'movie-ran',
          title: '乱',
          year: 1985,
          jobs: ['Director'],
          awards: [],
          personAwards: categories.map((category, index) => ({
            slug: undefined,
            organization: '毎日映画コンクール',
            category,
            year: 1985,
            isWinner: index < 3,
          })),
          availabilityStatus: 'unchecked',
        },
      ],
    });

    expect(
      screen
        .getByText(
          (_, element) =>
            element?.tagName === 'P' &&
            element.textContent === '毎日映画コンクール 編集賞 1ノミネート',
        )
        .closest('details'),
    ).toHaveTextContent('ほか1部門');
  });

  it('受賞とノミネートが同じ数の部門は受賞の数だけを出す', () => {
    renderPage({
      credits: [
        {
          movieUid: 'movie-ran',
          title: '乱',
          year: 1985,
          jobs: ['Director'],
          awards: [],
          personAwards: [
            {
              slug: undefined,
              organization: '毎日映画コンクール',
              category: '監督賞',
              year: 1985,
              isWinner: true,
            },
          ],
          availabilityStatus: 'unchecked',
        },
      ],
    });

    expect(
      screen.getByText(
        (_, element) =>
          element?.tagName === 'P' &&
          element.textContent === '毎日映画コンクール 監督賞 1受賞',
      ),
    ).toBeInTheDocument();
  });

  it('個人賞の受賞数は語の途中で折り返さない', () => {
    renderPage();

    expect(
      screen.getByText(
        (_, element) =>
          element?.tagName === 'SPAN' && element.textContent === '1受賞',
      ),
    ).toHaveClass('whitespace-nowrap');
  });

  it('個人賞のノミネート数は語の途中で折り返さない', () => {
    renderPage();

    expect(screen.getByText('2ノミネート')).toHaveClass('whitespace-nowrap');
  });

  it('年度制の賞のノミネート数は語の途中で折り返さない', () => {
    renderPage();

    expect(screen.getByText('ノミネート 2本')).toHaveClass('whitespace-nowrap');
  });

  it('個人賞の通算成績から賞ページへリンクする', () => {
    renderPage();

    expect(
      screen.getByRole('link', {name: '日本アカデミー賞 監督賞'}),
    ).toHaveAttribute('href', '/awards/japan-academy-director');
  });

  it('個人賞が無ければ通算成績を出さない', () => {
    renderPage({
      credits: [
        {
          movieUid: 'movie-ran',
          title: '乱',
          year: 1985,
          jobs: ['Director'],
          awards: [],
          personAwards: [],
          availabilityStatus: 'unchecked',
        },
      ],
    });

    expect(screen.queryByText(/監督賞/)).not.toBeInTheDocument();
  });

  it('タイトルを役割つきの映画一覧にする', () => {
    const descriptors = meta({
      loaderData,
    } as Route.MetaArgs) as Array<{title?: string}>;

    expect(descriptors[0].title).toBe(
      '黒澤明の監督・出演映画一覧（全2本） | SHINE',
    );
  });

  it('出演だけの人物は出演映画一覧にする', () => {
    const credits: PersonData['credits'] = [
      {...plainCredit('a'), jobs: [], character: 'Extra'},
    ];
    const descriptors = meta({
      loaderData: {person: {...person, credits}, locale: 'ja'},
    } as Route.MetaArgs) as Array<{title?: string}>;

    expect(descriptors[0].title).toBe('黒澤明の出演映画一覧（全1本） | SHINE');
  });

  it('説明文に受賞の重い順で代表作を出す', () => {
    const descriptors = meta({
      loaderData,
    } as Route.MetaArgs) as Array<{name?: string; content?: string}>;

    expect(
      descriptors.find(descriptor => descriptor.name === 'description')
        ?.content,
    ).toContain('代表作に『乱』（1985）、『影武者』（1980）');
  });

  it('説明文に受賞作の本数を含む', () => {
    const descriptors = meta({
      loaderData,
    } as Route.MetaArgs) as Array<{name?: string; content?: string}>;

    expect(
      descriptors.find(descriptor => descriptor.name === 'description')
        ?.content,
    ).toContain('1本が受賞');
  });

  it('個人賞の受賞歴を作品×団体の表で出す', () => {
    renderPage();

    expect(screen.getByRole('rowheader', {name: /影武者/})).toBeInTheDocument();
  });

  it('個人賞が無ければ受賞歴の見出しを出さない', () => {
    renderPage({
      credits: person.credits.map(credit => ({...credit, personAwards: []})),
    });

    expect(screen.queryByText('受賞歴')).toBeNull();
  });

  it('個人賞があれば受賞歴の見出しを出す', () => {
    renderPage();

    expect(screen.getByText('受賞歴')).toBeInTheDocument();
  });

  it('よく組む人を人物ページへリンクする', () => {
    renderPage();

    expect(screen.getByRole('link', {name: /仲代達矢/})).toHaveAttribute(
      'href',
      '/people/person-nakadai',
    );
  });

  it('よく組む人に共通作品の本数を出す', () => {
    renderPage();

    expect(screen.getByRole('link', {name: /仲代達矢/})).toHaveTextContent(
      '11本',
    );
  });

  it('よく組む人に代表の共通作品の題名を出す', () => {
    renderPage();

    expect(screen.getByRole('link', {name: /仲代達矢/})).toHaveTextContent(
      '『乱』',
    );
  });

  it('よく組む人がいなければ見出しを出さない', () => {
    renderPage({collaborators: []});

    expect(screen.queryByRole('heading', {name: 'よく組む人'})).toBeNull();
  });

  it('よく組む人がいれば見出しを出す', () => {
    renderPage();

    expect(
      screen.getByRole('heading', {name: 'よく組む人'}),
    ).toBeInTheDocument();
  });

  describe('年表', () => {
    const threeCredits = [
      ...person.credits,
      {...plainCredit('movie-dodeskaden'), title: 'どですかでん', year: 1970},
    ];

    it('参加作が2本以下なら出さない', () => {
      renderPage();

      expect(screen.queryByRole('heading', {name: /年表/})).toBeNull();
    });

    it('閉じた状態で年代の幅と本数だけを見せる', () => {
      renderPage({credits: threeCredits});

      const details = timelineOf().querySelector('details')!;
      expect(details.open).toBe(false);
      expect(details.querySelector('summary')).toHaveTextContent(
        '年表 1970年代〜1980年代・3本',
      );
    });

    it('参加作を10年ごとの帯に並べる', () => {
      renderPage({credits: threeCredits});

      expect(timelineOf()).toHaveTextContent('1970年代1本');
    });

    it('参加作を映画ページへリンクする', () => {
      renderPage({credits: threeCredits});

      expect(
        within(timelineOf()).getByRole('link', {name: /どですかでん/}),
      ).toHaveAttribute('href', '/movies/movie-dodeskaden');
    });

    it('受賞作に受賞の印を付ける', () => {
      renderPage({credits: threeCredits});

      expect(
        within(timelineOf()).getByRole('link', {name: '1985 乱 受賞'}),
      ).toBeInTheDocument();
    });
  });
});
