import {beforeEach, describe, expect, it, vi} from 'vitest';
import {
  fetchJapanPageTraffic,
  formatLeadingIndicator,
  leadingIndicatorReport,
  leadingIndicatorWindow,
  type PageTraffic,
} from '../web-analytics';

const credentials = {token: 'token', account: 'account', siteTag: 'site'};

function trafficResponse(
  rows: Array<{
    path: string;
    pageviews: number;
    visits: number;
    refererHost?: string;
  }>,
): Response {
  return Response.json(
    {
      data: {
        viewer: {
          accounts: [
            {
              rumPageloadEventsAdaptiveGroups: rows.map(row => ({
                count: row.pageviews,
                sum: {visits: row.visits},
                dimensions: {
                  requestPath: row.path,
                  refererHost: row.refererHost ?? '',
                },
              })),
            },
          ],
        },
      },
    },
    {status: 200},
  );
}

describe('leadingIndicatorWindow', () => {
  it('7 日の崖を踏まないよう、直近 7 日から 1 時間縮めた窓にする', () => {
    const now = new Date('2026-09-22T09:00:00.000Z');

    expect(leadingIndicatorWindow(now)).toStrictEqual({
      from: new Date('2026-09-15T10:00:00.000Z'),
      to: now,
    });
  });
});

describe('fetchJapanPageTraffic', () => {
  it('パスごとの PV と訪問を返す', async () => {
    const fetchImpl = vi.fn(async () =>
      trafficResponse([
        {path: '/', pageviews: 60, visits: 20},
        {path: '/quiz', pageviews: 40, visits: 10},
      ]),
    );

    const result = await fetchJapanPageTraffic(
      credentials,
      new Date('2026-09-15T00:00:00.000Z'),
      new Date('2026-09-22T00:00:00.000Z'),
      fetchImpl,
    );

    expect(result).toStrictEqual([
      {
        path: '/',
        pageviews: 60,
        visits: 20,
        onwardPageviews: 0,
        searchVisits: 0,
        googleVisits: 0,
      },
      {
        path: '/quiz',
        pageviews: 40,
        visits: 10,
        onwardPageviews: 0,
        searchVisits: 0,
        googleVisits: 0,
      },
    ]);
  });

  it('サイト内から開いた PV をパスごとに数える', async () => {
    const fetchImpl = vi.fn(async () =>
      trafficResponse([
        {
          path: '/movies/a',
          pageviews: 2,
          visits: 2,
          refererHost: 'www.bing.com',
        },
        {
          path: '/movies/a',
          pageviews: 3,
          visits: 0,
          refererHost: 'shine-film.com',
        },
      ]),
    );

    const result = await fetchJapanPageTraffic(
      credentials,
      new Date('2026-09-15T00:00:00.000Z'),
      new Date('2026-09-22T00:00:00.000Z'),
      fetchImpl,
    );

    expect(result).toStrictEqual([
      {
        path: '/movies/a',
        pageviews: 5,
        visits: 2,
        onwardPageviews: 3,
        searchVisits: 2,
        googleVisits: 0,
      },
    ]);
  });

  it('検索エンジンからの訪問をパスごとに数え、Google は別にも数える', async () => {
    const fetchImpl = vi.fn(async () =>
      trafficResponse([
        {
          path: '/people/a',
          pageviews: 3,
          visits: 3,
          refererHost: 'www.bing.com',
        },
        {
          path: '/people/a',
          pageviews: 2,
          visits: 2,
          refererHost: 'www.google.co.jp',
        },
        {
          path: '/people/a',
          pageviews: 1,
          visits: 1,
          refererHost: 'search.yahoo.co.jp',
        },
        {path: '/people/a', pageviews: 4, visits: 4, refererHost: 't.co'},
        {path: '/people/a', pageviews: 5, visits: 5, refererHost: ''},
      ]),
    );

    const [page] = await fetchJapanPageTraffic(
      credentials,
      new Date('2026-09-15T00:00:00.000Z'),
      new Date('2026-09-22T00:00:00.000Z'),
      fetchImpl,
    );

    expect(page).toMatchObject({searchVisits: 6, googleVisits: 2});
  });

  it('日ごとに割った行をパスごとに足す', async () => {
    const fetchImpl = vi.fn(async () =>
      Response.json({
        data: {
          viewer: {
            accounts: [
              {
                rumPageloadEventsAdaptiveGroups: [
                  {
                    count: 3,
                    sum: {visits: 1},
                    dimensions: {date: '2026-09-15', requestPath: '/'},
                  },
                  {
                    count: 2,
                    sum: {visits: 0},
                    dimensions: {date: '2026-09-15', requestPath: '/quiz'},
                  },
                  {
                    count: 4,
                    sum: {visits: 2},
                    dimensions: {date: '2026-09-16', requestPath: '/'},
                  },
                ],
              },
            ],
          },
        },
      }),
    );

    const result = await fetchJapanPageTraffic(
      credentials,
      new Date('2026-09-15T00:00:00.000Z'),
      new Date('2026-09-22T00:00:00.000Z'),
      fetchImpl,
    );

    expect(result).toStrictEqual([
      {
        path: '/',
        pageviews: 7,
        visits: 3,
        onwardPageviews: 0,
        searchVisits: 0,
        googleVisits: 0,
      },
      {
        path: '/quiz',
        pageviews: 2,
        visits: 0,
        onwardPageviews: 0,
        searchVisits: 0,
        googleVisits: 0,
      },
    ]);
  });

  it('窓全体を 1 行に集めると 10 単位のサンプル推定に落ちるので、日で割って取る', async () => {
    const fetchImpl = vi.fn(async () =>
      trafficResponse([{path: '/', pageviews: 1, visits: 1}]),
    );

    await fetchJapanPageTraffic(
      credentials,
      new Date('2026-09-15T00:00:00.000Z'),
      new Date('2026-09-22T00:00:00.000Z'),
      fetchImpl,
    );

    const [, init] = fetchImpl.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    const {query} = JSON.parse(init.body as string) as {query: string};
    expect(query).toMatch(
      /dimensions\s*\{\s*date\s+requestPath\s+refererHost\s*\}/,
    );
  });

  it('日本からの人の閲覧に絞り、窓を filter に入れる', async () => {
    const fetchImpl = vi.fn(async () =>
      trafficResponse([{path: '/', pageviews: 1, visits: 1}]),
    );

    await fetchJapanPageTraffic(
      credentials,
      new Date('2026-09-15T00:00:00.000Z'),
      new Date('2026-09-22T00:00:00.000Z'),
      fetchImpl,
    );

    const [, init] = fetchImpl.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    const {query} = JSON.parse(init.body as string) as {query: string};
    expect(query).toContain('siteTag: "site"');
    expect(query).toContain('countryName: "JP"');
    expect(query).toContain('bot: 0');
    expect(query).toContain('2026-09-15T00:00:00.000Z');
    expect(query).toContain('2026-09-22T00:00:00.000Z');
  });

  it('OS の分からない閲覧は自動操作とみて除く', async () => {
    const fetchImpl = vi.fn(async () =>
      trafficResponse([{path: '/', pageviews: 1, visits: 1}]),
    );

    await fetchJapanPageTraffic(
      credentials,
      new Date('2026-09-15T00:00:00.000Z'),
      new Date('2026-09-22T00:00:00.000Z'),
      fetchImpl,
    );

    const [, init] = fetchImpl.mock.calls[0] as unknown as [
      string,
      {body: string},
    ];
    expect((JSON.parse(init.body) as {query: string}).query).toContain(
      'userAgentOS_neq: "Unknown"',
    );
  });

  it('GraphQL のエラーを例外にする', async () => {
    const fetchImpl = vi.fn(async () =>
      Response.json(
        {errors: [{message: 'unauthorized'}]},
        {
          status: 200,
        },
      ),
    );

    await expect(
      fetchJapanPageTraffic(
        credentials,
        new Date('2026-09-15T00:00:00.000Z'),
        new Date('2026-09-22T00:00:00.000Z'),
        fetchImpl,
      ),
    ).rejects.toThrow('unauthorized');
  });

  it('accounts の無い応答は空応答として例外にする', async () => {
    const fetchImpl = vi.fn(async () =>
      Response.json({data: {viewer: {accounts: []}}}, {status: 200}),
    );

    await expect(
      fetchJapanPageTraffic(
        credentials,
        new Date('2026-09-15T00:00:00.000Z'),
        new Date('2026-09-22T00:00:00.000Z'),
        fetchImpl,
      ),
    ).rejects.toThrow('空応答');
  });

  it('行数が上限に達した応答は数え漏れがあるので例外にする', async () => {
    const fetchImpl = vi.fn(async () =>
      trafficResponse(
        Array.from({length: 1000}, (_, index) => ({
          path: `/movies/${index}`,
          pageviews: 1,
          visits: 1,
        })),
      ),
    );

    await expect(
      fetchJapanPageTraffic(
        credentials,
        new Date('2026-09-15T00:00:00.000Z'),
        new Date('2026-09-22T00:00:00.000Z'),
        fetchImpl,
      ),
    ).rejects.toThrow('上限');
  });

  it('記録が 0 件の応答も空応答として例外にする', async () => {
    const fetchImpl = vi.fn(async () => trafficResponse([]));

    await expect(
      fetchJapanPageTraffic(
        credentials,
        new Date('2026-09-15T00:00:00.000Z'),
        new Date('2026-09-22T00:00:00.000Z'),
        fetchImpl,
      ),
    ).rejects.toThrow('空応答');
  });

  it('HTTP エラーを例外にする', async () => {
    const fetchImpl = vi.fn(async () => new Response('', {status: 500}));

    await expect(
      fetchJapanPageTraffic(
        credentials,
        new Date('2026-09-15T00:00:00.000Z'),
        new Date('2026-09-22T00:00:00.000Z'),
        fetchImpl,
      ),
    ).rejects.toThrow('HTTP 500');
  });
});

describe('leadingIndicatorReport', () => {
  const now = new Date('2026-09-22T09:00:00.000Z');
  const wait = vi.fn(async () => {});

  beforeEach(() => {
    wait.mockClear();
  });

  it('空応答なら待ってやり直す', async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(trafficResponse([]))
      .mockResolvedValueOnce(
        trafficResponse([{path: '/', pageviews: 3, visits: 1}]),
      );

    const report = await leadingIndicatorReport(
      credentials,
      [],
      now,
      fetchImpl,
      wait,
    );

    expect(report).toContain('全体: PV 3 / 訪問 1');
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(wait).toHaveBeenCalledTimes(1);
  });

  it('3 回とも空応答なら例外にする', async () => {
    const fetchImpl = vi.fn(async () => trafficResponse([]));

    await expect(
      leadingIndicatorReport(credentials, [], now, fetchImpl, wait),
    ).rejects.toThrow('空応答');
    expect(fetchImpl).toHaveBeenCalledTimes(3);
  });

  it('サンプル推定なら待ってやり直し、正しい値に戻ればそれを使う', async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(
        trafficResponse([{path: '/', pageviews: 40, visits: 20}]),
      )
      .mockResolvedValueOnce(
        trafficResponse([{path: '/', pageviews: 35, visits: 23}]),
      );

    const report = await leadingIndicatorReport(
      credentials,
      [],
      now,
      fetchImpl,
      wait,
    );

    expect(report).toContain('全体: PV 35 / 訪問 23');
    expect(report).not.toContain('サンプル推定');
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('取り直すときは待った分だけ窓をずらす（同じクエリはキャッシュされた空応答が返り続ける）', async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(trafficResponse([]))
      .mockResolvedValueOnce(
        trafficResponse([{path: '/', pageviews: 3, visits: 1}]),
      );

    const report = await leadingIndicatorReport(
      credentials,
      [],
      now,
      fetchImpl,
      wait,
    );

    const queries = fetchImpl.mock.calls.map(call => {
      const [, init] = call as unknown as [string, RequestInit];
      return (JSON.parse(init.body as string) as {query: string}).query;
    });
    expect(queries[0]).toContain('datetime_geq: "2026-09-15T10:00:00.000Z"');
    expect(queries[1]).toContain('datetime_geq: "2026-09-15T10:01:00.000Z"');
    expect(queries[1]).toContain('datetime_leq: "2026-09-22T09:01:00.000Z"');
    expect(report).toContain('2026-09-15 19:01 〜 2026-09-22 18:01 JST');
  });

  it('サンプル推定のままなら最後の値に注記を付けて返す', async () => {
    const fetchImpl = vi.fn(async () =>
      trafficResponse([{path: '/', pageviews: 40, visits: 20}]),
    );

    const report = await leadingIndicatorReport(
      credentials,
      [],
      now,
      fetchImpl,
      wait,
    );

    expect(report).toContain('全体: PV 40 / 訪問 20');
    expect(report).toContain('サンプル推定');
    expect(fetchImpl).toHaveBeenCalledTimes(3);
  });

  it('サンプル推定の後に空応答なら、サンプル推定の値を返す', async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(
        trafficResponse([{path: '/', pageviews: 40, visits: 20}]),
      )
      .mockImplementation(async () => trafficResponse([]));

    const report = await leadingIndicatorReport(
      credentials,
      [],
      now,
      fetchImpl,
      wait,
    );

    expect(report).toContain('全体: PV 40 / 訪問 20');
    expect(report).toContain('サンプル推定');
  });
});

describe('formatLeadingIndicator', () => {
  const traffic: PageTraffic[] = [
    {
      path: '/',
      pageviews: 60,
      visits: 20,
      onwardPageviews: 0,
      searchVisits: 0,
      googleVisits: 0,
    },
    {
      path: '/quiz',
      pageviews: 40,
      visits: 10,
      onwardPageviews: 4,
      searchVisits: 0,
      googleVisits: 0,
    },
    {
      path: '/admin/movies/selections',
      pageviews: 14,
      visits: 3,
      onwardPageviews: 11,
      searchVisits: 4,
      googleVisits: 4,
    },
    {
      path: '/movies/sep',
      pageviews: 9,
      visits: 1,
      onwardPageviews: 8,
      searchVisits: 0,
      googleVisits: 0,
    },
    {
      path: '/people',
      pageviews: 5,
      visits: 2,
      onwardPageviews: 3,
      searchVisits: 0,
      googleVisits: 0,
    },
  ];
  const window = {
    from: new Date('2026-09-15T10:00:00.000Z'),
    to: new Date('2026-09-22T09:00:00.000Z'),
  };
  const picks = [
    {month: '2026-09', title: 'ぬいぐるみ', path: '/movies/sep'},
    {month: '2026-08', title: 'リアリティー', path: '/movies/aug'},
  ];

  it('見出しに窓を JST で出す', () => {
    const [heading] = formatLeadingIndicator(traffic, picks, window).split(
      '\n',
      1,
    );

    expect(heading).toBe(
      'KPI（国=Japan、bot・OS 不明・/admin を除外、2026-09-15 19:00 〜 2026-09-22 18:00 JST）',
    );
  });

  it('回遊としてサイト内から開いた PV を /admin を除いて足す', () => {
    expect(formatLeadingIndicator(traffic, picks, window)).toContain(
      '回遊（サイト内から次のページを開いた回数）: 15',
    );
  });

  it('検索流入として検索エンジンからの訪問を /admin を除いて足し、Google を内訳で出す', () => {
    const searched = traffic.map(page =>
      page.path === '/people'
        ? {...page, searchVisits: 2, googleVisits: 1}
        : page.path === '/'
          ? {...page, searchVisits: 7, googleVisits: 0}
          : page,
    );

    expect(formatLeadingIndicator(searched, picks, window)).toContain(
      '検索流入（検索エンジンからの訪問）: 9（うち Google 1）',
    );
  });

  it('全体の PV と訪問はパスごとの値を足す', () => {
    expect(formatLeadingIndicator(traffic, picks, window)).toContain(
      '全体: PV 114 / 訪問 33',
    );
  });

  it('月替わりの映画ページを月ごとに出す', () => {
    expect(formatLeadingIndicator(traffic, picks, window)).toContain(
      '2026-09 ぬいぐるみ: PV 9 / 訪問 1',
    );
  });

  it('記録の無い映画ページは 0 にする', () => {
    expect(formatLeadingIndicator(traffic, picks, window)).toContain(
      '2026-08 リアリティー: PV 0 / 訪問 0',
    );
  });

  it('/admin 配下は本人の操作なので全体にも上位にも数えない', () => {
    const report = formatLeadingIndicator(traffic, picks, window);

    expect(report).toContain('全体: PV 114 / 訪問 33');
    expect(report).toContain(
      '上位のパス: / 60、/quiz 40、/movies/sep 9、/people 5',
    );
  });

  it('入口の上位を PV 順に出す', () => {
    expect(formatLeadingIndicator(traffic, picks, window, 3)).toContain(
      '上位のパス: / 60、/quiz 40、/movies/sep 9',
    );
  });

  it('値が全部 10 の倍数ならサンプル値だと注記する', () => {
    const sampled: PageTraffic[] = [
      {
        path: '/',
        pageviews: 60,
        visits: 20,
        onwardPageviews: 0,
        searchVisits: 0,
        googleVisits: 0,
      },
      {
        path: '/quiz',
        pageviews: 40,
        visits: 10,
        onwardPageviews: 10,
        searchVisits: 0,
        googleVisits: 0,
      },
    ];

    expect(formatLeadingIndicator(sampled, picks, window)).toContain(
      '（値が全部 10 の倍数なのでサンプル推定の可能性がある）',
    );
  });

  it('記録が無ければその旨を出す', () => {
    expect(formatLeadingIndicator([], picks, window)).toContain(
      '全体: PV 0 / 訪問 0',
    );
  });
});
