import '@testing-library/jest-dom';
import {render, screen, waitFor} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import MovieDetail, {action, loader, meta} from './movies.$id';
import type {Route} from './+types/movies.$id';
import {createMockContext as createTestContext} from '@/lib/test-context';

// Cloudflare環境のモック
const createMockContext = (apiUrl = 'http://localhost:8787') =>
  createTestContext(apiUrl, {PUBLIC_TURNSTILE_SITE_KEY: 'test-site-key'});

// 映画詳細データのモック
const mockMovieDetail = {
  uid: 'movie-123',
  year: 2023,
  originalLanguage: 'ja',
  imdbId: 'tt1234567',
  tmdbId: 123_456,
  runtime: 129,
  imdbUrl: 'https://www.imdb.com/title/tt1234567/',
  posterUrl: 'https://example.com/poster-large.jpg',
  title: 'パルム・ドール受賞作品',
  description: 'カンヌ国際映画祭でパルム・ドールを受賞した作品',
  nominations: [
    {
      uid: 'nom-1',
      isWinner: true,
      category: {
        uid: 'cat-1',
        name: "Palme d'Or",
        displayName: 'パルム・ドール',
      },
      ceremony: {
        uid: 'cer-1',
        number: 76,
        year: 2023,
      },
      organization: {
        uid: 'org-1',
        name: 'Cannes Film Festival',
        shortName: 'Cannes',
        displayName: 'カンヌ国際映画祭',
        hasYearPages: true,
      },
    },
    {
      uid: 'nom-2',
      isWinner: false,
      category: {
        uid: 'cat-2',
        name: 'Best Picture',
        displayName: '作品賞',
      },
      ceremony: {
        uid: 'cer-2',
        number: 96,
        year: 2024,
      },
      organization: {
        uid: 'org-2',
        name: 'Academy Awards',
        shortName: 'Oscars',
        displayName: 'アカデミー賞',
        hasYearPages: true,
      },
    },
  ],
  articleLinks: [
    {
      uid: 'article-1',
      url: 'https://example.com/article1',
      title: '映画レビュー記事',
      description: 'この映画についての詳細なレビュー',
    },
    {
      uid: 'article-2',
      url: 'https://example.com/article2',
      title: '監督インタビュー',
      description: '監督が語る製作秘話',
    },
  ],
  worthIndexing: true,
  knownAvailability: {availability: [], needsCheck: true},
};

const mockRelatedMovies = [
  {
    uid: 'related-1',
    title: '関連映画A',
    year: 2022,
    posterUrl: 'https://example.com/related-a.jpg',
  },
  {
    uid: 'related-2',
    title: '関連映画B',
    year: 2021,
    posterUrl: undefined,
  },
];

// Fetchのモック
vi.stubGlobal('fetch', vi.fn());

const cast = <T,>(value?: unknown): T => value as T;

type LoaderResult = Route.ComponentProps['loaderData'];
type LoaderArguments = Route.LoaderArgs;
type MetaArguments = Route.MetaArgs;
type ComponentProperties = Route.ComponentProps;
type Matches = ComponentProperties['matches'];
type ActionArguments = Route.ActionArgs;
const movieRoutePattern = '/movies/:id';

type LoaderOverrides = Partial<
  Omit<LoaderArguments, 'context' | 'request' | 'params'>
> & {
  matches?: Matches;
};

const createLoaderArguments = (
  context: LoaderArguments['context'],
  request: LoaderArguments['request'],
  parameters: LoaderArguments['params'],
  overrides: LoaderOverrides = {},
): LoaderArguments =>
  cast<LoaderArguments>({
    context,
    request,
    params: parameters,
    unstable_pattern: movieRoutePattern,
    matches: [],
    ...overrides,
  });

const createMetaArguments = (
  loaderData: MetaArguments['loaderData'],
  parameters: MetaArguments['params'],
  monthlyUid?: string,
): MetaArguments =>
  cast<MetaArguments>({
    loaderData,
    params: parameters,
    location: {
      pathname: '/movies/movie-123',
      search: '',
      hash: '',
      state: undefined,
      key: 'movies-id-test',
    },
    matches: monthlyUid
      ? [{id: 'root', loaderData: {monthly: {uid: monthlyUid}}}]
      : [],
  });

const createLoaderData = (
  overrides: Partial<LoaderResult> = {},
): LoaderResult => ({
  movieDetail: mockMovieDetail,
  turnstileSiteKey: 'test-site-key',
  locale: 'ja',
  apiUrl: 'http://localhost:8787',
  ...overrides,
});

const successMeta = () =>
  meta(
    createMetaArguments(
      {
        movieDetail: mockMovieDetail,
        locale: 'ja',
        apiUrl: 'http://localhost:8787',
      },
      {id: 'movie-123'},
    ),
  );

const monthlyMeta = () =>
  meta(
    createMetaArguments(
      {
        movieDetail: mockMovieDetail,
        locale: 'ja',
        apiUrl: 'http://localhost:8787',
      },
      {id: 'movie-123'},
      'movie-123',
    ),
  );

const createMatches = (
  loaderData: LoaderResult,
  parameters: ComponentProperties['params'],
  monthlyUid?: string,
): Matches =>
  cast<Matches>([
    {
      id: 'root',
      params: {},
      pathname: '/',
      data: undefined,
      handle: undefined,
      ...(monthlyUid && {loaderData: {monthly: {uid: monthlyUid}}}),
    },
    {
      id: 'routes/movies.$id',
      params: parameters,
      pathname: `/movies/${parameters.id ?? ''}`,
      data: loaderData,
      handle: undefined,
    },
  ]);

const createParameters = (id: string): ComponentProperties['params'] =>
  cast<ComponentProperties['params']>({id});

const createActionData = (): ComponentProperties['actionData'] =>
  cast<ComponentProperties['actionData']>();

const createActionArguments = (
  context: ActionArguments['context'],
  request: ActionArguments['request'],
  parameters: ActionArguments['params'],
): ActionArguments =>
  cast<ActionArguments>({
    context,
    request,
    params: parameters,
    unstable_pattern: movieRoutePattern,
    matches: [],
  });

describe('MovieDetail Component', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  describe('loader', () => {
    it('共有で渡された ?link= の URL を返す', async () => {
      const mockFetch = vi.mocked(fetch);
      mockFetch.mockResolvedValue({
        ok: true,
        json: async () => mockMovieDetail,
      } as Response);
      const request = new Request(
        'http://localhost:3000/movies/movie-123?link=https%3A%2F%2Fexample.com%2Fpost',
      );

      const result = await loader(
        createLoaderArguments(createMockContext(), request, {id: 'movie-123'}),
      );

      expect(result).toMatchObject({sharedLink: 'https://example.com/post'});
    });

    it('指定されたIDの映画詳細データを正常に取得する', async () => {
      const mockFetch = vi.mocked(fetch);
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => mockMovieDetail,
      } as Response);
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({movies: mockRelatedMovies}),
      } as Response);

      const context = createMockContext();
      const parameters = {id: 'movie-123'};
      const request = new Request('http://localhost:3000/movies/movie-123');
      const result = await loader(
        createLoaderArguments(context, request, parameters, {
          matches: createMatches(
            createLoaderData(),
            createParameters(parameters.id),
          ),
        }),
      );

      expect(mockFetch).toHaveBeenCalledWith(
        'http://localhost:8787/movies/movie-123',
        {
          signal: request.signal,
        },
      );
      expect(mockFetch).toHaveBeenCalledWith(
        'http://localhost:8787/movies/movie-123/related?locale=ja&limit=6',
        {
          signal: request.signal,
        },
      );
      expect(result).toMatchObject({
        movieDetail: mockMovieDetail,
        turnstileSiteKey: 'test-site-key',
        locale: 'ja',
        apiUrl: 'http://localhost:8787',
      });
      await expect(
        (result as {relatedMovies: Promise<unknown>}).relatedMovies,
      ).resolves.toEqual(mockRelatedMovies);
    });

    it('2 手先の映画を取りに行く', async () => {
      const mockFetch = vi.mocked(fetch);
      mockFetch.mockImplementation(async input =>
        String(input).includes('/connect/hops')
          ? ({
              ok: true,
              json: async () => ({hops: [{posterUrl: 'x', links: []}]}),
            } as Response)
          : ({ok: true, json: async () => mockMovieDetail} as Response),
      );

      const context = createMockContext();
      const parameters = {id: 'movie-123'};
      const request = new Request('http://localhost:3000/movies/movie-123');
      const result = await loader(
        createLoaderArguments(context, request, parameters, {
          matches: createMatches(
            createLoaderData(),
            createParameters(parameters.id),
          ),
        }),
      );

      await expect((result as {hops: Promise<unknown>}).hops).resolves.toEqual([
        {posterUrl: 'x', links: []},
      ]);
    });

    it('関連映画の応答を待たずに返す', async () => {
      const mockFetch = vi.mocked(fetch);
      mockFetch.mockImplementation(async input =>
        String(input).includes('/related')
          ? new Promise<Response>(() => {})
          : ({ok: true, json: async () => mockMovieDetail} as Response),
      );

      const context = createMockContext();
      const parameters = {id: 'movie-123'};
      const request = new Request('http://localhost:3000/movies/movie-123');
      const result = await loader(
        createLoaderArguments(context, request, parameters, {
          matches: createMatches(
            createLoaderData(),
            createParameters(parameters.id),
          ),
        }),
      );

      expect(result).toMatchObject({movieDetail: mockMovieDetail});
    });

    it('関連映画の取得に失敗しても詳細は返す', async () => {
      const mockFetch = vi.mocked(fetch);
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => mockMovieDetail,
      } as Response);
      mockFetch.mockRejectedValueOnce(new Error('Network error'));

      const context = createMockContext();
      const parameters = {id: 'movie-123'};
      const request = new Request('http://localhost:3000/movies/movie-123');
      const result = await loader(
        createLoaderArguments(context, request, parameters, {
          matches: createMatches(
            createLoaderData(),
            createParameters(parameters.id),
          ),
        }),
      );

      expect(result).toMatchObject({movieDetail: mockMovieDetail});
      await expect(
        (result as {relatedMovies: Promise<unknown>}).relatedMovies,
      ).resolves.toEqual([]);
    });

    it('存在しない映画IDの場合は404エラーを返す', async () => {
      const mockFetch = vi.mocked(fetch);
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 404,
      } as Response);

      const context = createMockContext();
      const parameters = {id: 'non-existent'};
      const request = new Request('http://localhost:3000/movies/non-existent');
      const result = await loader(
        createLoaderArguments(context, request, parameters, {
          matches: createMatches(
            createLoaderData(),
            createParameters(parameters.id),
          ),
        }),
      );

      expect(result).toMatchObject({
        data: {error: '映画が見つかりませんでした', status: 404, locale: 'ja'},
        init: {status: 404},
      });
    });

    it('API接続エラーの場合はエラー情報を返す', async () => {
      const mockFetch = vi.mocked(fetch);
      mockFetch.mockRejectedValueOnce(new Error('Network error'));

      const context = createMockContext();
      const parameters = {id: 'movie-123'};
      const request = new Request('http://localhost:3000/movies/movie-123');
      const result = await loader(
        createLoaderArguments(context, request, parameters, {
          matches: createMatches(
            createLoaderData(),
            createParameters(parameters.id),
          ),
        }),
      );

      expect(result).toMatchObject({
        data: {error: 'APIへの接続に失敗しました', status: 500, locale: 'ja'},
        init: {status: 500},
      });
    });
  });

  describe('meta', () => {
    it('タイトルに映画名と製作年を含む', () => {
      expect(successMeta()).toContainEqual({
        title: 'パルム・ドール受賞作品 (2023) | SHINE',
      });
    });

    it('説明文に選出元の団体名とあらすじを日本語で含む', () => {
      expect(successMeta()).toContainEqual({
        name: 'description',
        content:
          '『パルム・ドール受賞作品』(2023年)。カンヌ国際映画祭・アカデミー賞に選出。カンヌ国際映画祭でパルム・ドールを受賞した作品',
      });
    });

    it('あらすじが無い場合は配信状況の案内を返す', () => {
      const result = meta(
        createMetaArguments(
          {
            movieDetail: {...mockMovieDetail, description: undefined},
            locale: 'ja',
          },
          {id: 'movie-123'},
        ),
      );

      expect(result).toContainEqual({
        name: 'description',
        content:
          '『パルム・ドール受賞作品』(2023年)。カンヌ国際映画祭・アカデミー賞に選出。いま配信・レンタルで観られるかをまとめています。',
      });
    });

    it('長いあらすじは120文字に切り詰める', () => {
      const result = meta(
        createMetaArguments(
          {
            movieDetail: {...mockMovieDetail, description: 'あ'.repeat(200)},
            locale: 'ja',
          },
          {id: 'movie-123'},
        ),
      );
      const descriptor = result.find(
        item => 'name' in item && item.name === 'description',
      ) as {content: string};

      expect([...descriptor.content]).toHaveLength(120);
    });

    it('切り詰めたあらすじの末尾に三点リーダーを付ける', () => {
      const result = meta(
        createMetaArguments(
          {
            movieDetail: {...mockMovieDetail, description: 'あ'.repeat(200)},
            locale: 'ja',
          },
          {id: 'movie-123'},
        ),
      );
      const descriptor = result.find(
        item => 'name' in item && item.name === 'description',
      ) as {content: string};

      expect(descriptor.content.endsWith('…')).toBe(true);
    });

    it('og:imageに生成カードのURLを返す', () => {
      expect(successMeta()).toContainEqual({
        property: 'og:image',
        content: 'https://shine-film.com/og/movie.png?id=movie-123',
      });
    });

    describe('今月の1本', () => {
      beforeEach(() => {
        vi.useFakeTimers({now: new Date('2026-12-05T05:00:00Z')});
      });

      afterEach(() => {
        vi.useRealTimers();
      });

      it('タイトルで今月の1本だと名乗る', () => {
        expect(monthlyMeta()).toContainEqual({
          title: 'パルム・ドール受賞作品 (2023) — 2026年12月の1本 | SHINE',
        });
      });

      it('共有カードの題にも同じ文字列を使う', () => {
        expect(monthlyMeta()).toContainEqual({
          property: 'og:title',
          content: 'パルム・ドール受賞作品 (2023) — 2026年12月の1本 | SHINE',
        });
      });

      it('説明文の先頭で今月の1本だと伝える', () => {
        const descriptor = monthlyMeta().find(
          item => 'name' in item && item.name === 'description',
        ) as {content: string};

        expect(descriptor.content).toContain(
          '『パルム・ドール受賞作品』(2023年)。2026年12月の1本。',
        );
      });

      it('今月の1本でない映画は名乗らない', () => {
        const result = meta(
          createMetaArguments(
            {movieDetail: mockMovieDetail, locale: 'ja'},
            {id: 'movie-123'},
            'other-movie',
          ),
        );

        expect(result).toContainEqual({
          title: 'パルム・ドール受賞作品 (2023) | SHINE',
        });
      });
    });

    it('twitter:cardはsummary_large_imageになる', () => {
      expect(successMeta()).toContainEqual({
        name: 'twitter:card',
        content: 'summary_large_image',
      });
    });

    it('ポスターが無くてもog:imageは生成カードを返す', () => {
      const result = meta(
        createMetaArguments(
          {
            movieDetail: {...mockMovieDetail, posterUrl: undefined},
            locale: 'ja',
          },
          {id: 'movie-123'},
        ),
      );

      expect(result).toContainEqual({
        property: 'og:image',
        content: 'https://shine-film.com/og/movie.png?id=movie-123',
      });
    });

    it('og:urlに映画詳細ページの絶対URLを返す', () => {
      expect(successMeta()).toContainEqual({
        property: 'og:url',
        content: 'https://shine-film.com/movies/movie-123',
      });
    });

    it('og:typeはarticleになる', () => {
      expect(successMeta()).toContainEqual({
        property: 'og:type',
        content: 'article',
      });
    });

    it('選出情報が無い場合は団体名を省いた説明文を返す', () => {
      const result = meta(
        createMetaArguments(
          {
            movieDetail: {
              ...mockMovieDetail,
              nominations: [],
              description: undefined,
            },
            locale: 'ja',
          },
          {id: 'movie-123'},
        ),
      );

      expect(result).toContainEqual({
        name: 'description',
        content:
          '『パルム・ドール受賞作品』(2023年)。いま配信・レンタルで観られるかをまとめています。',
      });
    });

    it('エラー状態の場合はエラー用のタイトルを返す', () => {
      const result = meta(
        createMetaArguments(
          {error: '映画が見つかりませんでした', status: 404, locale: 'ja'},
          {id: 'movie-123'},
        ),
      );

      expect(result).toContainEqual({title: '映画が見つかりません | SHINE'});
    });

    it('schema.org MovieのJSON-LDを返す', () => {
      const jsonLd = successMeta().find(
        descriptor => 'script:ld+json' in descriptor,
      ) as {'script:ld+json': Record<string, unknown>} | undefined;

      expect(jsonLd?.['script:ld+json']).toMatchObject({
        '@context': 'https://schema.org',
        '@type': 'Movie',
        name: 'パルム・ドール受賞作品',
        url: 'https://shine-film.com/movies/movie-123',
        image: 'https://example.com/poster-large.jpg',
        datePublished: '2023',
        sameAs: 'https://www.imdb.com/title/tt1234567/',
      });
    });

    it('JSON-LDのawardには受賞したノミネーションだけを含める', () => {
      const jsonLd = successMeta().find(
        descriptor => 'script:ld+json' in descriptor,
      ) as {'script:ld+json': Record<string, unknown>};

      expect(jsonLd['script:ld+json'].award).toEqual([
        'カンヌ国際映画祭 パルム・ドール (2023)',
      ]);
    });

    it('ポスターが無ければJSON-LDにimageキーを含めない', () => {
      const result = meta(
        createMetaArguments(
          {
            movieDetail: {...mockMovieDetail, posterUrl: undefined},
            locale: 'ja',
          },
          {id: 'movie-123'},
        ),
      );
      const jsonLd = result.find(
        descriptor => 'script:ld+json' in descriptor,
      ) as {'script:ld+json': Record<string, unknown>};

      expect('image' in jsonLd['script:ld+json']).toBe(false);
    });

    it('エラー状態の場合はJSON-LDを返さない', () => {
      const result = meta(
        createMetaArguments(
          {error: '映画が見つかりませんでした', status: 404, locale: 'ja'},
          {id: 'movie-123'},
        ),
      );

      expect(result.some(descriptor => 'script:ld+json' in descriptor)).toBe(
        false,
      );
    });
  });

  describe('Component', () => {
    it('関連映画のリンクを表示する', async () => {
      const loaderData = createLoaderData({
        relatedMovies: Promise.resolve(mockRelatedMovies),
      });
      const parameters = createParameters('movie-123');

      render(
        <MovieDetail
          loaderData={loaderData}
          actionData={createActionData()}
          params={parameters}
          matches={createMatches(loaderData, parameters)}
        />,
      );

      const link = await screen.findByRole('link', {name: /関連映画A/});
      expect(link).toHaveAttribute('href', '/movies/related-1');
      expect(screen.getByText('関連映画')).toBeInTheDocument();
    });

    it('共有で渡された URL を投稿欄に入れておく', () => {
      const loaderData = createLoaderData({
        relatedMovies: Promise.resolve([]),
        sharedLink: 'https://example.com/post',
      });
      const parameters = createParameters('movie-123');

      render(
        <MovieDetail
          loaderData={loaderData}
          actionData={createActionData()}
          params={parameters}
          matches={createMatches(loaderData, parameters)}
        />,
      );

      expect(screen.getByLabelText('URL（任意）')).toHaveValue(
        'https://example.com/post',
      );
    });

    it('今月の1本でなければ記事・ポストの欄は関連映画の後に出る', async () => {
      const loaderData = createLoaderData({
        relatedMovies: Promise.resolve(mockRelatedMovies),
      });
      const parameters = createParameters('movie-123');

      render(
        <MovieDetail
          loaderData={loaderData}
          actionData={createActionData()}
          params={parameters}
          matches={createMatches(loaderData, parameters)}
        />,
      );

      const related = await screen.findByText('関連映画');
      expect(
        related.compareDocumentPosition(
          screen.getByText('観た人の記事・ポスト'),
        ) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    });

    it('上映時間を表示する', () => {
      const loaderData = createLoaderData({relatedMovies: Promise.resolve([])});
      const parameters = createParameters('movie-123');

      render(
        <MovieDetail
          loaderData={loaderData}
          actionData={createActionData()}
          params={parameters}
          matches={createMatches(loaderData, parameters)}
        />,
      );

      expect(screen.getByText('129分')).toBeInTheDocument();
    });

    it('公開日を年月日で表示する', () => {
      const loaderData = createLoaderData({
        movieDetail: {...mockMovieDetail, releaseDate: '2023-05-07'},
        relatedMovies: Promise.resolve([]),
      });
      const parameters = createParameters('movie-123');

      render(
        <MovieDetail
          loaderData={loaderData}
          actionData={createActionData()}
          params={parameters}
          matches={createMatches(loaderData, parameters)}
        />,
      );

      expect(screen.getByText('2023年5月7日')).toBeInTheDocument();
    });

    it('公開日が無ければ公開の行を出さない', () => {
      const loaderData = createLoaderData({relatedMovies: Promise.resolve([])});
      const parameters = createParameters('movie-123');

      render(
        <MovieDetail
          loaderData={loaderData}
          actionData={createActionData()}
          params={parameters}
          matches={createMatches(loaderData, parameters)}
        />,
      );

      expect(screen.queryByText('公開')).not.toBeInTheDocument();
    });

    it('上映時間が無ければ上映の行を出さない', () => {
      const loaderData = createLoaderData({
        movieDetail: {...mockMovieDetail, runtime: undefined},
        relatedMovies: Promise.resolve([]),
      });
      const parameters = createParameters('movie-123');

      render(
        <MovieDetail
          loaderData={loaderData}
          actionData={createActionData()}
          params={parameters}
          matches={createMatches(loaderData, parameters)}
        />,
      );

      expect(screen.queryByText('上映')).not.toBeInTheDocument();
    });

    it('受賞とノミネートの数を団体名と並べて賞の一覧へつなぐ', () => {
      const loaderData = createLoaderData({relatedMovies: Promise.resolve([])});
      const parameters = createParameters('movie-123');

      render(
        <MovieDetail
          loaderData={loaderData}
          actionData={createActionData()}
          params={parameters}
          matches={createMatches(loaderData, parameters)}
        />,
      );

      expect(
        screen.getByRole('link', {
          name: 'カンヌ国際映画祭・アカデミー賞\u{3000}受賞 1・ノミネート 1',
        }),
      ).toHaveAttribute('href', '#awards');
    });

    it('ベスト・テンの順位は選出として数える', () => {
      const loaderData = createLoaderData({
        movieDetail: {
          ...mockMovieDetail,
          nominations: [
            ...mockMovieDetail.nominations,
            {
              uid: 'nom-4',
              isWinner: false,
              specialMention: '5位',
              category: {uid: 'cat-4', name: 'Best Foreign Film'},
              ceremony: {uid: 'cer-4', number: undefined, year: 2019},
              organization: {
                uid: 'org-4',
                name: 'Kinema Junpo',
                shortName: undefined,
                slug: 'kinema-junpo-foreign',
                hasYearPages: true,
              },
            },
          ],
        },
        relatedMovies: Promise.resolve([]),
      });
      const parameters = createParameters('movie-123');

      render(
        <MovieDetail
          loaderData={loaderData}
          actionData={createActionData()}
          params={parameters}
          matches={createMatches(loaderData, parameters)}
        />,
      );

      expect(
        screen.getByRole('link', {
          name: 'カンヌ国際映画祭・アカデミー賞・Kinema Junpo\u{3000}受賞 1・ノミネート 1・選出 1',
        }),
      ).toHaveAttribute('href', '#awards');
    });

    it('リスト型の賞への選出はノミネートと分けて数える', () => {
      const loaderData = createLoaderData({
        movieDetail: {
          ...mockMovieDetail,
          nominations: [
            ...mockMovieDetail.nominations,
            {
              uid: 'nom-3',
              isWinner: false,
              category: {uid: 'cat-3', name: 'Selected Films'},
              ceremony: {uid: 'cer-3', number: undefined, year: 2025},
              organization: {
                uid: 'org-3',
                name: 'POPEYE',
                shortName: undefined,
                slug: 'popeye-21st-century',
                hasYearPages: false,
              },
            },
          ],
        },
        relatedMovies: Promise.resolve([]),
      });
      const parameters = createParameters('movie-123');

      render(
        <MovieDetail
          loaderData={loaderData}
          actionData={createActionData()}
          params={parameters}
          matches={createMatches(loaderData, parameters)}
        />,
      );

      expect(
        screen.getByRole('link', {
          name: 'カンヌ国際映画祭・アカデミー賞・POPEYE\u{3000}受賞 1・ノミネート 1・選出 1',
        }),
      ).toHaveAttribute('href', '#awards');
    });

    it('配信が見つからなければ情報なしと書く', async () => {
      vi.mocked(fetch).mockResolvedValueOnce({
        ok: true,
        json: async () => ({available: false, availability: []}),
      } as Response);
      const loaderData = createLoaderData({relatedMovies: Promise.resolve([])});
      const parameters = createParameters('movie-123');

      render(
        <MovieDetail
          loaderData={loaderData}
          actionData={createActionData()}
          params={parameters}
          matches={createMatches(loaderData, parameters)}
        />,
      );

      expect(
        await screen.findByText('配信・宅配レンタルの情報なし'),
      ).toBeInTheDocument();
    });

    it('「観た」トグルを表示する', () => {
      const loaderData = createLoaderData({relatedMovies: Promise.resolve([])});
      const parameters = createParameters('movie-123');

      render(
        <MovieDetail
          loaderData={loaderData}
          actionData={createActionData()}
          params={parameters}
          matches={createMatches(loaderData, parameters)}
        />,
      );

      expect(screen.getByRole('button', {name: '観た'})).toHaveAttribute(
        'aria-pressed',
        'false',
      );
    });

    it('関連映画が無ければセクションを出さない', () => {
      const loaderData = createLoaderData({relatedMovies: Promise.resolve([])});
      const parameters = createParameters('movie-123');

      render(
        <MovieDetail
          loaderData={loaderData}
          actionData={createActionData()}
          params={parameters}
          matches={createMatches(loaderData, parameters)}
        />,
      );

      expect(screen.queryByText('関連映画')).not.toBeInTheDocument();
    });

    it('監督と出演者を表示する', () => {
      const loaderData = createLoaderData({
        movieDetail: {
          ...mockMovieDetail,
          credits: {
            cast: [{uid: 'p1', name: '西島秀俊', character: 'Yusuke Kafuku'}],
            crew: [{uid: 'p2', name: '濱口竜介', job: 'Director'}],
          },
        },
      });
      const parameters = createParameters('movie-123');

      render(
        <MovieDetail
          loaderData={loaderData}
          actionData={createActionData()}
          params={parameters}
          matches={createMatches(loaderData, parameters)}
        />,
      );

      expect(screen.getByText('濱口竜介')).toBeInTheDocument();
      expect(screen.getByText('西島秀俊', {exact: false})).toBeInTheDocument();
    });

    it('クレジットが無ければセクションを出さない', () => {
      const loaderData = createLoaderData();
      const parameters = createParameters('movie-123');

      render(
        <MovieDetail
          loaderData={loaderData}
          actionData={createActionData()}
          params={parameters}
          matches={createMatches(loaderData, parameters)}
        />,
      );

      expect(screen.queryByText('監督・出演')).not.toBeInTheDocument();
    });

    it('あらすじを表示する', () => {
      const loaderData = createLoaderData();
      const parameters = createParameters('movie-123');

      render(
        <MovieDetail
          loaderData={loaderData}
          actionData={createActionData()}
          params={parameters}
          matches={createMatches(loaderData, parameters)}
        />,
      );

      expect(
        screen.getByText('カンヌ国際映画祭でパルム・ドールを受賞した作品'),
      ).toBeInTheDocument();
    });

    it('あらすじが無ければセクションを出さない', () => {
      const loaderData = createLoaderData({
        movieDetail: {...mockMovieDetail, description: undefined},
      });
      const parameters = createParameters('movie-123');

      render(
        <MovieDetail
          loaderData={loaderData}
          actionData={createActionData()}
          params={parameters}
          matches={createMatches(loaderData, parameters)}
        />,
      );

      expect(screen.queryByText('あらすじ')).not.toBeInTheDocument();
    });

    it('映画詳細データが正常に表示される', () => {
      const loaderData = createLoaderData();
      const parameters = createParameters('movie-123');

      render(
        <MovieDetail
          loaderData={loaderData}
          actionData={createActionData()}
          params={parameters}
          matches={createMatches(loaderData, parameters)}
        />,
      );

      // 映画タイトルがh1として表示される
      expect(
        screen.getByRole('heading', {level: 1, name: 'パルム・ドール受賞作品'}),
      ).toBeInTheDocument();

      // 年号がBigYearのaria-labelとして確認できる
      expect(screen.getAllByText('2023')[0]).toBeInTheDocument();

      // 年号は年別ページへのリンク
      expect(screen.getByRole('link', {name: '2023'})).toHaveAttribute(
        'href',
        '/years/2023',
      );

      // IMDb情報がメタラインに表示される
      expect(screen.getByText(/IMDb tt1234567/)).toBeInTheDocument();

      // WatchMenuのIMDbリンクが表示される
      expect(screen.getByRole('link', {name: /IMDb/})).toBeInTheDocument();

      // ポスター画像がPosterFrameのalt属性で表示される
      const posterImage = screen.getByAltText('パルム・ドール受賞作品 poster');
      expect(posterImage).toBeInTheDocument();
      expect(posterImage).toHaveAttribute(
        'src',
        'https://example.com/poster-large.jpg',
      );
    });

    it('視聴可否が未チェックならオンデマンドチェックの結果を表示する', async () => {
      const mockFetch = vi.mocked(fetch);
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          available: true,
          availability: [
            {source: 'tmdb', detail: 'U-NEXT(見放題)', checkedAt: 1},
          ],
        }),
      } as Response);

      const loaderData = createLoaderData();
      const parameters = createParameters('movie-123');

      render(
        <MovieDetail
          loaderData={loaderData}
          actionData={createActionData()}
          params={parameters}
          matches={createMatches(loaderData, parameters)}
        />,
      );

      expect(screen.getByText('配信状況を確認中…')).toBeInTheDocument();

      expect(await screen.findByText('U-NEXT 見放題')).toBeInTheDocument();
      expect(mockFetch).toHaveBeenCalledWith(
        'http://localhost:8787/movies/movie-123/availability/check',
        {method: 'POST'},
      );
    });

    it('確認済みの視聴可否があればチェックを待たずに最初から表示する', () => {
      const mockFetch = vi.mocked(fetch);
      const loaderData = createLoaderData({
        movieDetail: {
          ...mockMovieDetail,
          knownAvailability: {
            availability: [
              {source: 'tmdb', detail: 'U-NEXT(見放題)', checkedAt: 1},
            ],
            needsCheck: false,
          },
        },
      });
      const parameters = createParameters('movie-123');

      render(
        <MovieDetail
          loaderData={loaderData}
          actionData={createActionData()}
          params={parameters}
          matches={createMatches(loaderData, parameters)}
        />,
      );

      expect(screen.queryByText('配信状況を確認中…')).not.toBeInTheDocument();
      expect(screen.getByText('U-NEXT 見放題')).toBeInTheDocument();
      expect(mockFetch).not.toHaveBeenCalledWith(
        'http://localhost:8787/movies/movie-123/availability/check',
        {method: 'POST'},
      );
    });

    it('受賞・ノミネート情報が正しく表示される', () => {
      const loaderData = createLoaderData();
      const parameters = createParameters('movie-123');

      render(
        <MovieDetail
          loaderData={loaderData}
          actionData={createActionData()}
          params={parameters}
          matches={createMatches(loaderData, parameters)}
        />,
      );

      // AwardTreeによる受賞表示
      expect(screen.getByText('受賞')).toBeInTheDocument();

      // AwardTreeによるノミネート表示
      expect(screen.getByText('ノミネート')).toBeInTheDocument();
    });

    it('404エラー状態が正常に表示される', () => {
      const loaderData = cast<LoaderResult>({
        error: '映画が見つかりませんでした',
        status: 404,
      });
      const parameters = createParameters('movie-123');

      render(
        <MovieDetail
          loaderData={loaderData}
          actionData={createActionData()}
          params={parameters}
          matches={createMatches(loaderData, parameters)}
        />,
      );

      expect(screen.getByText('映画が見つかりません')).toBeInTheDocument();
      expect(
        screen.getByText('映画が見つかりませんでした'),
      ).toBeInTheDocument();
    });

    it('サーバーエラー状態が正常に表示される', () => {
      const loaderData = cast<LoaderResult>({
        error: 'APIへの接続に失敗しました',
        status: 500,
      });
      const parameters = createParameters('movie-123');

      render(
        <MovieDetail
          loaderData={loaderData}
          actionData={createActionData()}
          params={parameters}
          matches={createMatches(loaderData, parameters)}
        />,
      );

      expect(screen.getByText('エラーが発生しました')).toBeInTheDocument();
      expect(screen.getByText('APIへの接続に失敗しました')).toBeInTheDocument();
    });

    it('賞の一覧ページへのナビゲーションを表示する', () => {
      const loaderData = createLoaderData();
      const parameters = createParameters('movie-123');

      render(
        <MovieDetail
          loaderData={loaderData}
          actionData={createActionData()}
          params={parameters}
          matches={createMatches(loaderData, parameters)}
        />,
      );

      expect(screen.getByRole('link', {name: 'Awards'})).toHaveAttribute(
        'href',
        '/awards',
      );
    });

    it('検索ページへのナビゲーションを表示する', () => {
      const loaderData = createLoaderData();
      const parameters = createParameters('movie-123');

      render(
        <MovieDetail
          loaderData={loaderData}
          actionData={createActionData()}
          params={parameters}
          matches={createMatches(loaderData, parameters)}
        />,
      );

      expect(screen.getByRole('link', {name: 'Search'})).toHaveAttribute(
        'href',
        '/search',
      );
    });

    it('ホームページへの戻るリンクが表示される', () => {
      const loaderData = createLoaderData();
      const parameters = createParameters('movie-123');

      render(
        <MovieDetail
          loaderData={loaderData}
          actionData={createActionData()}
          params={parameters}
          matches={createMatches(loaderData, parameters)}
        />,
      );

      const backLinks = screen.getAllByRole('link', {name: /SHINE/});
      expect(backLinks.length).toBeGreaterThanOrEqual(1);
      expect(backLinks[0]).toBeInTheDocument();
      expect(backLinks[0]).toHaveAttribute('href', '/');
    });
  });

  describe('記事リンク機能', () => {
    it('記事リンクが正しく表示される', () => {
      const loaderData = createLoaderData();
      const parameters = createParameters('movie-123');

      render(
        <MovieDetail
          loaderData={loaderData}
          actionData={createActionData()}
          params={parameters}
          matches={createMatches(loaderData, parameters)}
        />,
      );

      expect(screen.getByText('観た人の記事・ポスト')).toBeInTheDocument();

      // 記事リンクが表示される
      expect(screen.getByText('映画レビュー記事')).toBeInTheDocument();
      expect(
        screen.getByText('この映画についての詳細なレビュー'),
      ).toBeInTheDocument();
      expect(screen.getByText('監督インタビュー')).toBeInTheDocument();
      expect(screen.getByText('監督が語る製作秘話')).toBeInTheDocument();

      // 記事リンクが正しいURLにリンクしている
      const articleLink1 = screen.getByRole('link', {
        name: /映画レビュー記事/,
      });
      expect(articleLink1).toHaveAttribute(
        'href',
        'https://example.com/article1',
      );
      expect(articleLink1).toHaveAttribute('target', '_blank');
      expect(articleLink1).toHaveAttribute('rel', 'noopener noreferrer');

      const articleLink2 = screen.getByRole('link', {
        name: /監督インタビュー/,
      });
      expect(articleLink2).toHaveAttribute(
        'href',
        'https://example.com/article2',
      );
      expect(articleLink2).toHaveAttribute('target', '_blank');
      expect(articleLink2).toHaveAttribute('rel', 'noopener noreferrer');
    });

    it('記事リンク投稿フォームが表示される', () => {
      const loaderData = createLoaderData();
      const parameters = createParameters('movie-123');

      render(
        <MovieDetail
          loaderData={loaderData}
          actionData={createActionData()}
          params={parameters}
          matches={createMatches(loaderData, parameters)}
        />,
      );

      expect(screen.getByText('観たら、ひとこと残す')).toBeInTheDocument();

      expect(screen.getByLabelText('ひとこと')).toBeInTheDocument();
      expect(screen.getByLabelText('URL（任意）')).toBeInTheDocument();

      // 投稿ボタンが存在する
      expect(
        screen.getByRole('button', {name: '投稿する'}),
      ).toBeInTheDocument();
    });

    it('記事リンクがない場合は空の状態が表示される', () => {
      const movieDetailWithoutArticles = {
        ...mockMovieDetail,
        articleLinks: [],
      };

      const loaderData = {
        movieDetail: movieDetailWithoutArticles,
      };
      const parameters = createParameters('movie-123');

      render(
        <MovieDetail
          loaderData={cast<LoaderResult>(loaderData)}
          actionData={createActionData()}
          params={parameters}
          matches={createMatches(cast<LoaderResult>(loaderData), parameters)}
        />,
      );

      expect(screen.getByText('観た人の記事・ポスト')).toBeInTheDocument();
      expect(screen.getByText('まだ誰も書いていません。')).toBeInTheDocument();
    });

    it('今月の1本で記事リンクがない場合は同じ月に観ている人がいることを添える', () => {
      const loaderData = {
        movieDetail: {...mockMovieDetail, articleLinks: []},
      };
      const parameters = createParameters('movie-123');

      render(
        <MovieDetail
          loaderData={cast<LoaderResult>(loaderData)}
          actionData={createActionData()}
          params={parameters}
          matches={createMatches(
            cast<LoaderResult>(loaderData),
            parameters,
            'movie-123',
          )}
        />,
      );

      expect(
        screen.getByText('今月はみんなでこの1本を観ています。'),
      ).toBeInTheDocument();
    });

    it('URL のないひとことだけの投稿は本文として表示される', () => {
      const loaderData = {
        movieDetail: {
          ...mockMovieDetail,
          articleLinks: [{uid: 'article-2', description: '音がすごかった'}],
        },
      };
      const parameters = createParameters('movie-123');

      render(
        <MovieDetail
          loaderData={cast<LoaderResult>(loaderData)}
          actionData={createActionData()}
          params={parameters}
          matches={createMatches(cast<LoaderResult>(loaderData), parameters)}
        />,
      );

      expect(screen.getByText('音がすごかった')).toBeInTheDocument();
      expect(
        screen.queryByRole('link', {name: '音がすごかった'}),
      ).not.toBeInTheDocument();
    });

    it('タイトル欄は URL を入れるまで出ない', async () => {
      const user = userEvent.setup();
      const loaderData = createLoaderData();
      const parameters = createParameters('movie-123');

      render(
        <MovieDetail
          loaderData={loaderData}
          actionData={createActionData()}
          params={parameters}
          matches={createMatches(loaderData, parameters)}
        />,
      );

      expect(screen.queryByLabelText(/^タイトル/)).not.toBeInTheDocument();

      await user.type(
        screen.getByLabelText('URL（任意）'),
        'https://example.com/review',
      );

      expect(screen.getByLabelText(/^タイトル/)).toBeInTheDocument();
    });

    it('何も書いていないと投稿できない', () => {
      const loaderData = createLoaderData();
      const parameters = createParameters('movie-123');

      render(
        <MovieDetail
          loaderData={loaderData}
          actionData={createActionData()}
          params={parameters}
          matches={createMatches(loaderData, parameters)}
        />,
      );

      expect(screen.getByRole('button', {name: '投稿する'})).toBeDisabled();
    });

    it('ひとことだけ書けば投稿できる', async () => {
      const user = userEvent.setup();
      const loaderData = createLoaderData();
      const parameters = createParameters('movie-123');

      render(
        <MovieDetail
          loaderData={loaderData}
          actionData={createActionData()}
          params={parameters}
          matches={createMatches(loaderData, parameters)}
        />,
      );

      await user.type(screen.getByLabelText('ひとこと'), '音がすごかった');

      expect(screen.getByRole('button', {name: '投稿する'})).toBeEnabled();
    });

    it('X に書きに行くリンクに映画ページの URL が入る', () => {
      const loaderData = createLoaderData();
      const parameters = createParameters('movie-123');

      render(
        <MovieDetail
          loaderData={loaderData}
          actionData={createActionData()}
          params={parameters}
          matches={createMatches(loaderData, parameters)}
        />,
      );

      const href = screen
        .getByRole('link', {name: 'X に書く'})
        .getAttribute('href');

      expect(href).toContain('https://x.com/intent/post?text=');
      expect(href).toContain(
        encodeURIComponent('https://shine-film.com/movies/movie-123'),
      );
    });

    it('Bluesky に書きに行くリンクがある', () => {
      const loaderData = createLoaderData();
      const parameters = createParameters('movie-123');

      render(
        <MovieDetail
          loaderData={loaderData}
          actionData={createActionData()}
          params={parameters}
          matches={createMatches(loaderData, parameters)}
        />,
      );

      expect(
        screen.getByRole('link', {name: 'Bluesky に書く'}),
      ).toHaveAttribute(
        'href',
        expect.stringContaining('https://bsky.app/intent/compose?text='),
      );
    });

    it('記事・ポストの欄にはホームから飛べるアンカーがある', () => {
      const loaderData = createLoaderData();
      const parameters = createParameters('movie-123');

      render(
        <MovieDetail
          loaderData={loaderData}
          actionData={createActionData()}
          params={parameters}
          matches={createMatches(loaderData, parameters)}
        />,
      );

      const section = document.querySelector('#article-links');
      expect(section).not.toBeNull();
      expect(section).toHaveTextContent('観た人の記事・ポスト');
    });

    it('今月の1本なら記事・ポストの欄は関連映画より前に出る', async () => {
      const loaderData = createLoaderData({
        relatedMovies: Promise.resolve(mockRelatedMovies),
      });
      const parameters = createParameters('movie-123');

      render(
        <MovieDetail
          loaderData={loaderData}
          actionData={createActionData()}
          params={parameters}
          matches={createMatches(loaderData, parameters, 'movie-123')}
        />,
      );

      const related = await screen.findByText('関連映画');
      const articles = screen.getByText('観た人の記事・ポスト');
      expect(
        articles.compareDocumentPosition(related) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    });

    it('視聴手段はあらすじより前に出る', () => {
      const loaderData = createLoaderData();
      const parameters = createParameters('movie-123');

      render(
        <MovieDetail
          loaderData={loaderData}
          actionData={createActionData()}
          params={parameters}
          matches={createMatches(loaderData, parameters)}
        />,
      );

      expect(
        screen
          .getByText(/を観る方法（配信・レンタル）/)
          .compareDocumentPosition(screen.getByText('あらすじ')) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    });

    it('今月の1本なら記事・ポストの欄はキャストより前に出る', () => {
      const loaderData = createLoaderData({
        movieDetail: {
          ...mockMovieDetail,
          credits: {
            cast: [{uid: 'p1', name: '西島秀俊', character: 'Yusuke Kafuku'}],
            crew: [{uid: 'p2', name: '濱口竜介', job: 'Director'}],
          },
        },
      });
      const parameters = createParameters('movie-123');

      render(
        <MovieDetail
          loaderData={loaderData}
          actionData={createActionData()}
          params={parameters}
          matches={createMatches(loaderData, parameters, 'movie-123')}
        />,
      );

      expect(
        screen
          .getByText('観た人の記事・ポスト')
          .compareDocumentPosition(screen.getByText('監督・出演')) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    });

    it('長いあらすじは折りたたみ、続きを読むで全文を開く', async () => {
      const description = 'あ'.repeat(300);
      const loaderData = createLoaderData({
        movieDetail: {...mockMovieDetail, description},
      });
      const parameters = createParameters('movie-123');

      render(
        <MovieDetail
          loaderData={loaderData}
          actionData={createActionData()}
          params={parameters}
          matches={createMatches(loaderData, parameters)}
        />,
      );

      const toggle = screen.getByRole('button', {name: '続きを読む'});
      expect(toggle).toHaveAttribute('aria-expanded', 'false');
      await userEvent.click(toggle);
      expect(toggle).toHaveAttribute('aria-expanded', 'true');
    });

    it('短いあらすじには続きを読むを出さない', () => {
      const loaderData = createLoaderData();
      const parameters = createParameters('movie-123');

      render(
        <MovieDetail
          loaderData={loaderData}
          actionData={createActionData()}
          params={parameters}
          matches={createMatches(loaderData, parameters)}
        />,
      );

      expect(
        screen.queryByRole('button', {name: '続きを読む'}),
      ).not.toBeInTheDocument();
    });

    it('URLの説明文にポストも貼れることを書く', () => {
      const loaderData = createLoaderData();
      const parameters = createParameters('movie-123');

      render(
        <MovieDetail
          loaderData={loaderData}
          actionData={createActionData()}
          params={parameters}
          matches={createMatches(loaderData, parameters)}
        />,
      );

      expect(screen.getByLabelText('URL（任意）')).toHaveAttribute(
        'placeholder',
        'ブログ、Filmarks のレビュー、X・Bluesky のポストの URL',
      );
    });

    it('タイトルを取れないXのポストURLはアカウント名からタイトルを埋める', async () => {
      vi.mocked(fetch).mockResolvedValueOnce({ok: false} as Response);
      const user = userEvent.setup();
      const loaderData = createLoaderData();
      const parameters = createParameters('movie-123');

      render(
        <MovieDetail
          loaderData={loaderData}
          actionData={createActionData()}
          params={parameters}
          matches={createMatches(loaderData, parameters)}
        />,
      );

      await user.type(
        screen.getByLabelText('URL（任意）'),
        'https://x.com/shine_film/status/1234567890',
      );

      await waitFor(() => {
        expect(screen.getByLabelText(/^タイトル/)).toHaveValue(
          '@shine_film のポスト',
        );
      });
    });

    it('タイトルを取れないBlueskyのポストURLはハンドルからタイトルを埋める', async () => {
      vi.mocked(fetch).mockResolvedValueOnce({ok: false} as Response);
      const user = userEvent.setup();
      const loaderData = createLoaderData();
      const parameters = createParameters('movie-123');

      render(
        <MovieDetail
          loaderData={loaderData}
          actionData={createActionData()}
          params={parameters}
          matches={createMatches(loaderData, parameters)}
        />,
      );

      await user.type(
        screen.getByLabelText('URL（任意）'),
        'https://bsky.app/profile/shine-film.com/post/3kabc',
      );

      await waitFor(() => {
        expect(screen.getByLabelText(/^タイトル/)).toHaveValue(
          '@shine-film.com のポスト',
        );
      });
    });

    it('タイトルを取れない他のURLはホスト名でタイトルを埋める', async () => {
      vi.mocked(fetch).mockResolvedValueOnce({ok: false} as Response);
      const user = userEvent.setup();
      const loaderData = createLoaderData();
      const parameters = createParameters('movie-123');

      render(
        <MovieDetail
          loaderData={loaderData}
          actionData={createActionData()}
          params={parameters}
          matches={createMatches(loaderData, parameters)}
        />,
      );

      await user.type(
        screen.getByLabelText('URL（任意）'),
        'https://note.com/someone/n/abcdef',
      );

      await waitFor(() => {
        expect(screen.getByLabelText(/^タイトル/)).toHaveValue('note.com');
      });
    });
  });

  describe('action', () => {
    it('admin トークンがあれば Authorization ヘッダで API に渡す', async () => {
      const mockFetch = vi.mocked(fetch);
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({success: true}),
      } as Response);

      const formData = new FormData();
      formData.append('description', 'よかった');
      formData.append('captchaToken', 'test-token');
      formData.append('adminToken', 'admin-jwt');

      const request = {
        formData: async () => formData,
        signal: undefined,
      } as unknown as Request;

      await action(
        createActionArguments(createMockContext(), request, {id: 'movie-123'}),
      );

      const [, init] = mockFetch.mock.calls[0] as [string, RequestInit];
      expect(init.headers).toMatchObject({
        Authorization: 'Bearer admin-jwt',
      });
    });

    it('記事リンク投稿が正常に処理される', async () => {
      const mockFetch = vi.mocked(fetch);
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({success: true}),
      } as Response);

      const formData = new FormData();
      formData.append('url', 'https://example.com/new-article');
      formData.append('title', '新しい記事');
      formData.append('description', '新しい記事の説明');
      formData.append('captchaToken', 'test-token');

      const context = createMockContext();
      const parameters = {id: 'movie-123'};
      const request = {
        formData: async () => formData,
        signal: undefined,
      } as unknown as Request;

      const result = await action(
        createActionArguments(context, request, parameters),
      );

      expect(mockFetch).toHaveBeenCalledWith(
        'http://localhost:8787/movies/movie-123/article-links',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            url: 'https://example.com/new-article',
            title: '新しい記事',
            description: '新しい記事の説明',
            captchaToken: 'test-token',
          }),
          signal: undefined,
        },
      );

      expect(result).toBeInstanceOf(Response);
      if (!(result instanceof Response)) {
        throw new TypeError('Expected redirect Response');
      }

      expect(result.status).toBe(303);
      expect(result.headers.get('Location')).toBe(
        '/movies/movie-123#article-links',
      );
    });

    it('記事リンク投稿でバリデーションエラーが発生する', async () => {
      const mockFetch = vi.mocked(fetch);
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 400,
        json: async () => ({error: 'URLが無効です'}),
      } as Response);

      const formData = new FormData();
      formData.append('url', 'invalid-url');
      formData.append('title', '記事タイトル');
      formData.append('description', '記事の説明');
      formData.append('captchaToken', 'test-token');

      const context = createMockContext();
      const parameters = {id: 'movie-123'};
      const request = {
        formData: async () => formData,
        signal: undefined,
      } as unknown as Request;

      const result = await action(
        createActionArguments(context, request, parameters),
      );

      expect(result).toEqual({
        success: false,
        error: 'URLが無効です',
      });
    });

    it('記事リンク投稿でレート制限エラーが発生する', async () => {
      const mockFetch = vi.mocked(fetch);
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 429,
        json: async () => ({error: '投稿制限に達しました'}),
      } as Response);

      const formData = new FormData();
      formData.append('url', 'https://example.com/article');
      formData.append('title', '記事タイトル');
      formData.append('description', '記事の説明');
      formData.append('captchaToken', 'test-token');

      const context = createMockContext();
      const parameters = {id: 'movie-123'};
      const request = {
        formData: async () => formData,
        signal: undefined,
      } as unknown as Request;

      const result = await action(
        createActionArguments(context, request, parameters),
      );

      expect(result).toEqual({
        success: false,
        error: '投稿制限に達しました',
      });
    });

    it('認証トークンがない場合はエラーを返す', async () => {
      const mockFetch = vi.mocked(fetch);
      const formData = new FormData();
      formData.append('url', 'https://example.com/article');
      formData.append('title', '記事タイトル');
      formData.append('description', '記事の説明');

      const context = createMockContext();
      const parameters = {id: 'movie-123'};
      const request = {
        formData: async () => formData,
        signal: undefined,
      } as unknown as Request;

      const result = await action(
        createActionArguments(context, request, parameters),
      );

      expect(mockFetch).not.toHaveBeenCalled();
      expect(result).toEqual({
        success: false,
        error: '認証に失敗しました。少し待ってから再度お試しください。',
      });
    });
  });
});
