import '@testing-library/jest-dom';
import {render, screen} from '@testing-library/react';
import {beforeEach, describe, expect, it, vi} from 'vitest';
import AwardYearPage, {loader, meta} from './awards.$slug.$year';
import type {Route} from './+types/awards.$slug.$year';
import {createMockContext} from '@/lib/test-context';

vi.stubGlobal('fetch', vi.fn());

const mockAwardYear = {
  slug: 'palme-dor',
  name: 'パルム・ドール',
  organization: 'カンヌ国際映画祭',
  description:
    'カンヌ国際映画祭の最高賞パルム・ドールの歴代受賞作と公式出品作の一覧。',
  year: 2023,
  ceremonyNumber: 76,
  movies: [
    {
      uid: 'movie-winner',
      title: '落下の解剖学',
      movieYear: 2023,
      posterUrl: 'https://example.com/poster.jpg',
      isWinner: true,
    },
    {
      uid: 'movie-nominee',
      title: '怪物',
      movieYear: 2023,
      posterUrl: undefined,
      isWinner: false,
    },
  ],
  previousYear: 2022,
  nextYear: undefined,
};

const cast = <T,>(value?: unknown): T => value as T;

type LoaderArguments = Route.LoaderArgs;
type ComponentProperties = Route.ComponentProps;
type LoaderData = ComponentProperties['loaderData'];

const createLoaderArguments = (
  context: unknown,
  request: Request,
  parameters: Record<string, string>,
): LoaderArguments =>
  cast<LoaderArguments>({
    context,
    request,
    params: parameters,
    matches: [],
  });

const createComponentProperties = (
  loaderData: LoaderData,
): ComponentProperties =>
  cast<ComponentProperties>({
    loaderData,
    params: {slug: 'palme-dor', year: '2023'},
    matches: [],
  });

const renderPage = (award: unknown) =>
  render(
    <AwardYearPage
      {...createComponentProperties(cast<LoaderData>({award, locale: 'ja'}))}
    />,
  );

const robotsOf = (movieCount: number) =>
  (
    meta(
      cast<Route.MetaArgs>({
        loaderData: {
          award: {
            ...mockAwardYear,
            movies: Array.from({length: movieCount}, (_, index) => ({
              ...mockAwardYear.movies[1],
              uid: `movie-${index}`,
            })),
          },
          locale: 'ja',
        },
      }),
    ) as Array<{name?: string; content?: string}>
  ).find(entry => entry.name === 'robots')?.content;

describe('Award year page', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  describe('loader', () => {
    it('APIから年別の賞データを取得する', async () => {
      const mockFetch = vi.mocked(fetch);
      mockFetch.mockImplementation(async input =>
        String(input).endsWith('/awards')
          ? ({ok: false, status: 500} as Response)
          : ({
              ok: true,
              status: 200,
              json: async () => mockAwardYear,
            } as Response),
      );

      const request = new Request(
        'http://localhost:3000/awards/palme-dor/2023',
      );
      const result = await loader(
        createLoaderArguments(createMockContext(), request, {
          slug: 'palme-dor',
          year: '2023',
        }),
      );

      expect(mockFetch).toHaveBeenCalledWith(
        'http://localhost:8787/awards/palme-dor/2023',
        expect.anything(),
      );
      expect(result.award.year).toBe(2023);
    });

    it('賞の一覧が取れなければ次に見る賞は空にする', async () => {
      vi.mocked(fetch).mockImplementation(async input =>
        String(input).endsWith('/awards')
          ? ({ok: false, status: 500} as Response)
          : ({
              ok: true,
              status: 200,
              json: async () => mockAwardYear,
            } as Response),
      );

      const result = await loader(
        createLoaderArguments(
          createMockContext(),
          new Request('http://localhost:3000/awards/palme-dor/2023'),
          {slug: 'palme-dor', year: '2023'},
        ),
      );

      expect(result.nextAwards).toEqual({
        sameOrganization: [],
        otherOrganizations: [],
      });
    });

    it('賞の一覧から次に見る賞を選ぶ', async () => {
      vi.mocked(fetch).mockImplementation(async input =>
        String(input).endsWith('/awards')
          ? ({
              ok: true,
              status: 200,
              json: async () => ({
                awards: [
                  {
                    slug: 'palme-dor',
                    name: 'パルム・ドール',
                    organization: 'カンヌ国際映画祭',
                    grouping: 'festival',
                  },
                  {
                    slug: 'golden-lion',
                    name: '金獅子賞',
                    organization: 'ヴェネツィア国際映画祭',
                    grouping: 'festival',
                  },
                ],
              }),
            } as Response)
          : ({
              ok: true,
              status: 200,
              json: async () => mockAwardYear,
            } as Response),
      );

      const result = await loader(
        createLoaderArguments(
          createMockContext(),
          new Request('http://localhost:3000/awards/palme-dor/2023'),
          {slug: 'palme-dor', year: '2023'},
        ),
      );

      expect(
        result.nextAwards.otherOrganizations.map(award => award.slug),
      ).toEqual(['golden-lion']);
    });

    it('APIが404を返したら404 Responseをthrowする', async () => {
      const mockFetch = vi.mocked(fetch);
      mockFetch.mockImplementation(async input =>
        String(input).endsWith('/awards')
          ? ({ok: false, status: 500} as Response)
          : ({
              ok: false,
              status: 404,
              json: async () => ({error: 'Award not found'}),
            } as Response),
      );

      const request = new Request(
        'http://localhost:3000/awards/palme-dor/1800',
      );
      await expect(
        loader(
          createLoaderArguments(createMockContext(), request, {
            slug: 'palme-dor',
            year: '1800',
          }),
        ),
      ).rejects.toMatchObject({status: 404});
    });

    it('数字4桁でないyearはAPIを呼ばず404をthrowする', async () => {
      const mockFetch = vi.mocked(fetch);

      const request = new Request('http://localhost:3000/awards/palme-dor/abc');
      await expect(
        loader(
          createLoaderArguments(createMockContext(), request, {
            slug: 'palme-dor',
            year: 'abc',
          }),
        ),
      ).rejects.toMatchObject({status: 404});
      expect(mockFetch).not.toHaveBeenCalled();
    });
  });

  describe('meta', () => {
    it('回数付きのタイトルと受賞作入りのdescriptionを組み立てる', () => {
      const result = meta(
        cast<Route.MetaArgs>({
          loaderData: {award: mockAwardYear, locale: 'ja'},
        }),
      );

      const title = result.find(
        entry => 'title' in entry && typeof entry.title === 'string',
      ) as {title: string} | undefined;
      expect(title?.title).toBe(
        'カンヌ国際映画祭 パルム・ドール 2023年（第76回） | SHINE',
      );

      const description = result.find(
        entry => 'name' in entry && entry.name === 'description',
      ) as {content: string} | undefined;
      expect(description?.content).toContain('落下の解剖学');
    });

    it('出品作が 2 本以下の回は noindex にする', () => {
      expect(robotsOf(2)).toBe('noindex, follow');
    });

    it('出品作が 3 本以上の回は index させる', () => {
      expect(robotsOf(3)).toBeUndefined();
    });
  });

  describe('component', () => {
    it('年・回数・作品リストを描画する', () => {
      render(
        <AwardYearPage
          {...createComponentProperties(
            cast<LoaderData>({award: mockAwardYear, locale: 'ja'}),
          )}
        />,
      );

      expect(screen.getByText('2023')).toBeInTheDocument();
      expect(screen.getByText('第76回')).toBeInTheDocument();
      expect(screen.getByText('落下の解剖学')).toBeInTheDocument();
      expect(screen.getByText('怪物')).toBeInTheDocument();
      expect(screen.getByText('受賞')).toBeInTheDocument();
    });

    it('順位を持つ賞は順位を表示する', () => {
      const award = {
        ...mockAwardYear,
        movies: [
          {...mockAwardYear.movies[0], specialMention: '1位'},
          {...mockAwardYear.movies[1], specialMention: '2位'},
        ],
      };

      render(
        <AwardYearPage
          {...createComponentProperties(
            cast<LoaderData>({award, locale: 'ja'}),
          )}
        />,
      );

      expect(screen.getByText('1位')).toBeInTheDocument();
      expect(screen.getByText('2位')).toBeInTheDocument();
    });

    it('受賞作のほかに出品作が無い回は受賞の札を出さない', () => {
      const award = {
        ...mockAwardYear,
        movies: [mockAwardYear.movies[0]],
      };

      render(
        <AwardYearPage
          {...createComponentProperties(
            cast<LoaderData>({award, locale: 'ja'}),
          )}
        />,
      );

      expect(screen.getByText('落下の解剖学')).toBeInTheDocument();
      expect(screen.queryByText('受賞')).not.toBeInTheDocument();
    });

    it('順位を持つ賞は受賞バッジを出さない', () => {
      const award = {
        ...mockAwardYear,
        movies: [
          {...mockAwardYear.movies[0], specialMention: '1位'},
          {...mockAwardYear.movies[1], specialMention: '2位'},
        ],
      };

      render(
        <AwardYearPage
          {...createComponentProperties(
            cast<LoaderData>({award, locale: 'ja'}),
          )}
        />,
      );

      expect(screen.queryByText('受賞')).not.toBeInTheDocument();
    });

    describe('順位ではない注記', () => {
      const NOTE = 'Parasite became the first foreign language film to win.';
      const notedAward = {
        ...mockAwardYear,
        movies: [
          {...mockAwardYear.movies[0], specialMention: NOTE},
          {...mockAwardYear.movies[1], specialMention: '次点'},
        ],
      };

      it('注記は順位の欄に入れない', () => {
        renderPage(notedAward);

        expect(screen.getByText(NOTE)).not.toHaveClass('w-7');
      });

      it('注記つきの受賞作にも 受賞を出す', () => {
        renderPage(notedAward);

        expect(screen.getByText('受賞')).toBeInTheDocument();
      });

      it('次点は順位の欄に出す', () => {
        renderPage(notedAward);

        expect(screen.getByText('次点')).toHaveClass('w-7');
      });
    });

    it('前年へのリンクを表示し、次年がなければ出さない', () => {
      render(
        <AwardYearPage
          {...createComponentProperties(
            cast<LoaderData>({award: mockAwardYear, locale: 'ja'}),
          )}
        />,
      );

      expect(screen.getByRole('link', {name: '前の年 2022'})).toHaveAttribute(
        'href',
        '/awards/palme-dor/2022',
      );
      expect(screen.queryByText(/次の年 2024/)).not.toBeInTheDocument();
    });

    it('次に見る賞を出す', () => {
      render(
        <AwardYearPage
          {...createComponentProperties(
            cast<LoaderData>({
              award: mockAwardYear,
              locale: 'ja',
              nextAwards: {
                sameOrganization: [],
                otherOrganizations: [
                  {
                    slug: 'golden-lion',
                    name: '金獅子賞',
                    organization: 'ヴェネツィア国際映画祭',
                  },
                ],
              },
            }),
          )}
        />,
      );

      expect(
        screen.getByRole('link', {name: 'ヴェネツィア国際映画祭 金獅子賞'}),
      ).toHaveAttribute('href', '/awards/golden-lion');
    });

    it('受賞作の製作年の映画一覧へのリンクを出す', () => {
      renderPage({
        ...mockAwardYear,
        year: 2000,
        movies: [{...mockAwardYear.movies[0], movieYear: 1999}],
      });

      expect(
        screen.getByRole('link', {name: '1999年の映画をまとめて見る'}),
      ).toHaveAttribute('href', '/years/1999');
    });

    it('受賞作の製作年が無ければ授賞年の映画一覧へ向ける', () => {
      renderPage({
        ...mockAwardYear,
        movies: [{...mockAwardYear.movies[0], movieYear: undefined}],
      });

      expect(
        screen.getByRole('link', {name: '2023年の映画をまとめて見る'}),
      ).toHaveAttribute('href', '/years/2023');
    });

    describe('視聴手段', () => {
      const watchableAward = {
        ...mockAwardYear,
        movies: [
          {
            ...mockAwardYear.movies[0],
            availability: [
              {
                source: 'tmdb',
                detail: 'U-NEXT(見放題)',
                checkedAt: 1_700_000_000,
              },
            ],
          },
          {
            ...mockAwardYear.movies[1],
            availability: [{source: 'discas', checkedAt: 1_700_000_000}],
          },
          {
            uid: 'movie-unavailable',
            title: '枯れ葉',
            isWinner: false,
          },
        ],
      };

      it('受賞作の行に視聴手段を出す', () => {
        renderPage(watchableAward);

        expect(screen.getByText('U-NEXT 見放題')).toBeInTheDocument();
      });

      it('ノミネート作の行に視聴手段を出す', () => {
        renderPage(watchableAward);

        expect(screen.getByText('宅配レンタル')).toBeInTheDocument();
      });

      it('行全体が映画ページへのリンクなので視聴手段はリンクにしない', () => {
        renderPage(watchableAward);

        expect(screen.getByText('U-NEXT 見放題').tagName).toBe('SPAN');
      });

      it('行ごとの確認日は出さない', () => {
        renderPage(watchableAward);

        expect(screen.queryByText(/時点/)).not.toBeInTheDocument();
      });

      it('日本で観られる本数を見出しの下に出す', () => {
        renderPage({
          ...watchableAward,
          availabilitySummary: {
            total: 3,
            watchable: 1,
            rentalOnly: 1,
            unwatchable: 1,
            unchecked: 0,
          },
        });

        expect(screen.getByText('日本で観られる 1 / 3 本')).toBeInTheDocument();
        expect(
          screen.getByRole('link', {name: '観られない 1 本'}),
        ).toHaveAttribute('href', '/awards/palme-dor/unavailable');
      });

      it('判定された作品が無ければ本数を出さない', () => {
        renderPage({
          ...mockAwardYear,
          availabilitySummary: {
            total: 2,
            watchable: 0,
            rentalOnly: 0,
            unwatchable: 0,
            unchecked: 2,
          },
        });

        expect(screen.queryByText(/日本で観られる/)).not.toBeInTheDocument();
      });

      it('観られない作品の行に印を付ける', () => {
        renderPage({
          ...watchableAward,
          movies: [
            ...watchableAward.movies.slice(0, 2),
            {...watchableAward.movies[2], availabilityStatus: 'unwatchable'},
          ],
        });

        expect(screen.getByText('日本で観られない')).toBeInTheDocument();
      });

      it('観られない作品が過半なら行ごとの印を省いて一言にまとめる', () => {
        renderPage({
          ...mockAwardYear,
          movies: mockAwardYear.movies.map(movie => ({
            ...movie,
            availabilityStatus: 'unwatchable',
          })),
          availabilitySummary: {
            total: 2,
            watchable: 0,
            rentalOnly: 0,
            unwatchable: 2,
            unchecked: 0,
          },
        });

        expect(screen.queryByText('日本で観られない')).not.toBeInTheDocument();
        expect(
          screen.getByText('札の無い作品は日本で観られない'),
        ).toBeInTheDocument();
      });

      it('未確認の作品があれば観られない作品が過半でも印を残す', () => {
        renderPage({
          ...mockAwardYear,
          movies: [
            {...mockAwardYear.movies[0], availabilityStatus: 'unwatchable'},
            mockAwardYear.movies[1],
          ],
          availabilitySummary: {
            total: 3,
            watchable: 0,
            rentalOnly: 0,
            unwatchable: 2,
            unchecked: 1,
          },
        });

        expect(screen.getByText('日本で観られない')).toBeInTheDocument();
        expect(
          screen.queryByText('札の無い作品は日本で観られない'),
        ).not.toBeInTheDocument();
      });
    });
  });
});
