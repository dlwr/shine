import '@testing-library/jest-dom';
import {render, screen} from '@testing-library/react';
import {beforeEach, describe, expect, it, vi} from 'vitest';
import YearPage, {loader, meta} from './years.$year';
import type {Route} from './+types/years.$year';
import {createMockContext} from '@/lib/test-context';

vi.stubGlobal('fetch', vi.fn());

const mockYear = {
  year: 1997,
  movies: [
    {
      uid: 'movie-hanabi',
      title: 'HANA-BI',
      posterUrl: 'https://example.com/hanabi.jpg',
      isWinner: true,
      awards: [
        {slug: 'venice-golden-lion', isWinner: true},
        {slug: 'kinema-junpo-japanese', isWinner: false},
      ],
    },
    {
      uid: 'movie-mononoke',
      title: 'もののけ姫',
      posterUrl: undefined,
      isWinner: true,
      awards: [{slug: 'kinema-junpo-japanese', isWinner: true}],
    },
    {
      uid: 'movie-unagi',
      title: 'うなぎ',
      posterUrl: undefined,
      isWinner: false,
      awards: [{slug: 'kinema-junpo-japanese', isWinner: false}],
    },
  ],
  awards: [
    {
      slug: 'venice-golden-lion',
      shortLabel: 'ヴェネツィア',
      name: '金獅子賞',
      organization: 'ヴェネツィア国際映画祭',
    },
    {
      slug: 'kinema-junpo-japanese',
      shortLabel: 'キネ旬日本',
      name: '日本映画ベスト・テン',
      organization: 'キネマ旬報',
    },
  ],
  previousYear: 1996,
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
    params: {year: '1997'},
    matches: [],
  });

describe('Year page', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  describe('loader', () => {
    it('APIから年別の映画データを取得する', async () => {
      const mockFetch = vi.mocked(fetch);
      mockFetch.mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => mockYear,
      } as Response);

      const request = new Request('http://localhost:3000/years/1997');
      const result = await loader(
        createLoaderArguments(createMockContext(), request, {year: '1997'}),
      );

      expect(mockFetch).toHaveBeenCalledWith(
        'http://localhost:8787/years/1997',
        expect.anything(),
      );
      expect(result.detail.year).toBe(1997);
    });

    it('APIが404を返したら404 Responseをthrowする', async () => {
      const mockFetch = vi.mocked(fetch);
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 404,
        json: async () => ({error: 'Year not found'}),
      } as Response);

      const request = new Request('http://localhost:3000/years/1800');
      await expect(
        loader(
          createLoaderArguments(createMockContext(), request, {year: '1800'}),
        ),
      ).rejects.toMatchObject({status: 404});
    });

    it('数字4桁でないyearはAPIを呼ばず404をthrowする', async () => {
      const mockFetch = vi.mocked(fetch);

      const request = new Request('http://localhost:3000/years/abc');
      await expect(
        loader(
          createLoaderArguments(createMockContext(), request, {year: 'abc'}),
        ),
      ).rejects.toMatchObject({status: 404});
      expect(mockFetch).not.toHaveBeenCalled();
    });
  });

  describe('meta', () => {
    it('年のタイトルと受賞作入りのdescriptionを組み立てる', () => {
      const result = meta(
        cast<Route.MetaArgs>({
          loaderData: {detail: mockYear, locale: 'ja'},
        }),
      );

      const title = result.find(
        entry => 'title' in entry && typeof entry.title === 'string',
      ) as {title: string} | undefined;
      expect(title?.title).toBe('1997年の映画 | SHINE');

      const description = result.find(
        entry => 'name' in entry && entry.name === 'description',
      ) as {content: string} | undefined;
      expect(description?.content).toContain('3本');
      expect(description?.content).toContain('『HANA-BI』');
      expect(description?.content).toContain('『もののけ姫』');
    });
  });

  describe('component', () => {
    it('年・本数・作品リストを描画する', () => {
      render(
        <YearPage
          {...createComponentProperties(
            cast<LoaderData>({detail: mockYear, locale: 'ja'}),
          )}
        />,
      );

      expect(screen.getAllByText('1997')[0]).toBeInTheDocument();
      expect(screen.getByText('3 本')).toBeInTheDocument();
      expect(screen.getByRole('link', {name: /HANA-BI/})).toHaveAttribute(
        'href',
        '/movies/movie-hanabi',
      );
      expect(screen.getByRole('link', {name: /うなぎ/})).toHaveAttribute(
        'href',
        '/movies/movie-unagi',
      );
    });

    it('映画ごとに賞の短縮ラベルを出し、受賞と選出を区別する', () => {
      render(
        <YearPage
          {...createComponentProperties(
            cast<LoaderData>({detail: mockYear, locale: 'ja'}),
          )}
        />,
      );

      expect(
        screen.getByTitle('ヴェネツィア国際映画祭 金獅子賞 受賞'),
      ).toHaveTextContent('ヴェネツィア');
      expect(
        screen.getByTitle('キネマ旬報 日本映画ベスト・テン 受賞'),
      ).toHaveTextContent('キネ旬日本');
      expect(
        screen.getAllByTitle('キネマ旬報 日本映画ベスト・テン 選出'),
      ).toHaveLength(2);
    });

    it('日本で観られる本数を本数の下に出す', () => {
      render(
        <YearPage
          {...createComponentProperties(
            cast<LoaderData>({
              detail: {
                ...mockYear,
                availabilitySummary: {
                  total: 3,
                  watchable: 2,
                  rentalOnly: 0,
                  unwatchable: 1,
                  unchecked: 0,
                },
              },
              locale: 'ja',
            }),
          )}
        />,
      );

      expect(screen.getByText('日本で観られる 2 / 3 本')).toBeInTheDocument();
      expect(screen.getByText('観られない 1 本')).toBeInTheDocument();
      expect(screen.queryByRole('link', {name: '観られない 1 本'})).toBeNull();
    });

    it('観られない映画の行に印を付ける', () => {
      render(
        <YearPage
          {...createComponentProperties(
            cast<LoaderData>({
              detail: {
                ...mockYear,
                movies: [
                  {...mockYear.movies[0], availabilityStatus: 'unwatchable'},
                  {...mockYear.movies[2], availabilityStatus: 'unwatchable'},
                ],
              },
              locale: 'ja',
            }),
          )}
        />,
      );

      expect(screen.getAllByText('日本で観られない')).toHaveLength(2);
    });

    it('観られる受賞作の行に配信サービスを出す', () => {
      render(
        <YearPage
          {...createComponentProperties(
            cast<LoaderData>({
              detail: {
                ...mockYear,
                movies: [
                  {
                    ...mockYear.movies[1],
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
              },
              locale: 'ja',
            }),
          )}
        />,
      );

      expect(screen.getByText('Netflix 見放題')).toBeInTheDocument();
    });

    it('宅配レンタルだけの受賞作は印を重ねず札を 1 つ出す', () => {
      render(
        <YearPage
          {...createComponentProperties(
            cast<LoaderData>({
              detail: {
                ...mockYear,
                movies: [
                  {
                    ...mockYear.movies[1],
                    availabilityStatus: 'rental_only',
                    availability: [
                      {source: 'discas', checkedAt: 1_700_000_000},
                    ],
                  },
                ],
              },
              locale: 'ja',
            }),
          )}
        />,
      );

      expect(screen.getAllByText('宅配レンタルのみ・要確認')).toHaveLength(1);
    });

    it('前年へのリンクを表示し、次年がなければ出さない', () => {
      render(
        <YearPage
          {...createComponentProperties(
            cast<LoaderData>({detail: mockYear, locale: 'ja'}),
          )}
        />,
      );

      expect(screen.getByRole('link', {name: '前の年 1996'})).toHaveAttribute(
        'href',
        '/years/1996',
      );
      expect(screen.queryByText(/次の年 1998/)).not.toBeInTheDocument();
    });

    it('年一覧へのリンクを置く', () => {
      render(
        <YearPage
          {...createComponentProperties(
            cast<LoaderData>({detail: mockYear, locale: 'ja'}),
          )}
        />,
      );

      expect(screen.getByRole('link', {name: '年の一覧'})).toHaveAttribute(
        'href',
        '/years',
      );
    });
  });
});
