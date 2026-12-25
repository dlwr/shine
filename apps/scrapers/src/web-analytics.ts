import {setTimeout as sleep} from 'node:timers/promises';
import {queryCloudflareGraphql} from './common/cloudflare-graphql';

const HOUR_MS = 3_600_000;
const TRAFFIC_ROW_LIMIT = 1000;

const RETRY_DELAYS_MS = [60_000, 180_000];

// 窓の始端が 7 日より前だと窓全体が 10 単位のサンプル推定に落ちるので、1 時間縮めて崖を踏まない
const LEADING_INDICATOR_WINDOW_HOURS = 7 * 24 - 1;

export const DEFAULT_CLOUDFLARE_ACCOUNT_ID = '2097531fd91db13e3e83de98d54962f1';
const DEFAULT_WEB_ANALYTICS_SITE_TAG = '9602f73a32304a60b7a170124731564a';
const SITE_HOST = 'shine-film.com';

export type WebAnalyticsCredentials = {
  token: string;
  account: string;
  siteTag: string;
};

export function resolveWebAnalyticsCredentials(
  environment: NodeJS.ProcessEnv,
): WebAnalyticsCredentials | undefined {
  const token = environment.CLOUDFLARE_API_TOKEN || '';
  if (!token) {
    return undefined;
  }

  return {
    token,
    account: environment.CLOUDFLARE_ACCOUNT_ID || DEFAULT_CLOUDFLARE_ACCOUNT_ID,
    siteTag:
      environment.CF_WEB_ANALYTICS_SITE_TAG || DEFAULT_WEB_ANALYTICS_SITE_TAG,
  };
}

export type PageTraffic = {
  path: string;
  pageviews: number;
  visits: number;
  onwardPageviews: number;
  searchVisits: number;
  googleVisits: number;
};

const GOOGLE_HOST = /(^|\.)google\.[a-z.]+$/;
const OTHER_SEARCH_HOST = /(^|\.)(bing\.com|duckduckgo\.com)$|^search\.yahoo\./;

export type MonthlyPickPage = {
  month: string;
  title: string;
  path: string;
};

type GraphqlResponse = {
  data?: {
    viewer?: {
      accounts?: Array<{
        rumPageloadEventsAdaptiveGroups?: Array<{
          count: number;
          sum: {visits: number};
          dimensions: {date: string; requestPath: string; refererHost: string};
        }>;
      }>;
    };
  };
  errors?: Array<{message: string}>;
};

export function leadingIndicatorWindow(now: Date): {from: Date; to: Date} {
  return {
    from: new Date(now.getTime() - LEADING_INDICATOR_WINDOW_HOURS * HOUR_MS),
    to: now,
  };
}

function trafficQuery(
  credentials: WebAnalyticsCredentials,
  from: Date,
  to: Date,
): string {
  return `query {
  viewer {
    accounts(filter: {accountTag: "${credentials.account}"}) {
      rumPageloadEventsAdaptiveGroups(
        limit: ${TRAFFIC_ROW_LIMIT}
        filter: {siteTag: "${credentials.siteTag}", countryName: "JP", bot: 0, userAgentOS_neq: "Unknown", datetime_geq: "${from.toISOString()}", datetime_leq: "${to.toISOString()}"}
      ) {
        count
        sum {
          visits
        }
        dimensions {
          date
          requestPath
          refererHost
        }
      }
    }
  }
}`;
}

export async function fetchJapanPageTraffic(
  credentials: WebAnalyticsCredentials,
  from: Date,
  to: Date,
  fetchImpl: typeof fetch = fetch,
): Promise<PageTraffic[]> {
  const body = await queryCloudflareGraphql<GraphqlResponse>(
    credentials.token,
    trafficQuery(credentials, from, to),
    fetchImpl,
  );

  const rows =
    body.data?.viewer?.accounts?.[0]?.rumPageloadEventsAdaptiveGroups;
  if (!rows || rows.length === 0) {
    throw new Error(
      'Cloudflare GraphQL が空応答を返しました（記録が 1 件も無い窓は想定しない）',
    );
  }

  if (rows.length >= TRAFFIC_ROW_LIMIT) {
    throw new Error(
      `Cloudflare GraphQL の行数が上限 ${TRAFFIC_ROW_LIMIT} に達したので数え漏れがある`,
    );
  }

  const byPath = new Map<string, PageTraffic>();
  for (const row of rows) {
    const path = row.dimensions.requestPath;
    const page = byPath.get(path) ?? {
      path,
      pageviews: 0,
      visits: 0,
      onwardPageviews: 0,
      searchVisits: 0,
      googleVisits: 0,
    };
    const {refererHost} = row.dimensions;
    page.pageviews += row.count;
    page.visits += row.sum.visits;
    if (refererHost === SITE_HOST) {
      page.onwardPageviews += row.count;
    }

    if (GOOGLE_HOST.test(refererHost)) {
      page.googleVisits += row.sum.visits;
    }

    if (GOOGLE_HOST.test(refererHost) || OTHER_SEARCH_HOST.test(refererHost)) {
      page.searchVisits += row.sum.visits;
    }
    byPath.set(path, page);
  }

  return byPath.values().toArray();
}

function tokyoDateTime(date: Date): string {
  return date
    .toLocaleString('sv-SE', {
      timeZone: 'Asia/Tokyo',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    })
    .replace(',', '');
}

function isSampled(traffic: PageTraffic[]): boolean {
  return (
    traffic.length > 0 &&
    traffic.every(page => page.pageviews % 10 === 0 && page.visits % 10 === 0)
  );
}

export async function leadingIndicatorReport(
  credentials: WebAnalyticsCredentials,
  monthlyPicks: MonthlyPickPage[],
  now: Date,
  fetchImpl: typeof fetch = fetch,
  wait: (ms: number) => Promise<unknown> = sleep,
): Promise<string> {
  let result:
    {traffic: PageTraffic[]; window: {from: Date; to: Date}} | undefined;
  let lastError: unknown;
  let elapsed = 0;
  for (const delay of [0, ...RETRY_DELAYS_MS]) {
    if (delay > 0) {
      await wait(delay);
      elapsed += delay;
    }

    const window = leadingIndicatorWindow(new Date(now.getTime() + elapsed));
    try {
      result = {
        traffic: await fetchJapanPageTraffic(
          credentials,
          window.from,
          window.to,
          fetchImpl,
        ),
        window,
      };
    } catch (error) {
      lastError = error;
      continue;
    }

    if (!isSampled(result.traffic)) {
      break;
    }
  }

  if (!result) {
    throw lastError;
  }

  return formatLeadingIndicator(result.traffic, monthlyPicks, result.window);
}

function isVisitorPath(path: string): boolean {
  return path !== '/admin' && !path.startsWith('/admin/');
}

export function formatLeadingIndicator(
  allTraffic: PageTraffic[],
  monthlyPicks: MonthlyPickPage[],
  window: {from: Date; to: Date},
  topPaths = 5,
): string {
  const traffic = allTraffic.filter(page => isVisitorPath(page.path));
  const total = {
    pageviews: 0,
    visits: 0,
    onwardPageviews: 0,
    searchVisits: 0,
    googleVisits: 0,
  };
  for (const page of traffic) {
    total.pageviews += page.pageviews;
    total.visits += page.visits;
    total.onwardPageviews += page.onwardPageviews;
    total.searchVisits += page.searchVisits;
    total.googleVisits += page.googleVisits;
  }
  const byPath = new Map(traffic.map(page => [page.path, page]));
  const top = traffic
    .toSorted((a, b) => b.pageviews - a.pageviews)
    .slice(0, topPaths)
    .map(page => `${page.path} ${page.pageviews}`)
    .join('、');

  return [
    `KPI（国=Japan、bot・OS 不明・/admin を除外、${tokyoDateTime(window.from)} 〜 ${tokyoDateTime(window.to)} JST）${isSampled(traffic) ? '（値が全部 10 の倍数なのでサンプル推定の可能性がある）' : ''}`,
    `回遊（サイト内から次のページを開いた回数）: ${total.onwardPageviews}`,
    `検索流入（検索エンジンからの訪問）: ${total.searchVisits}（うち Google ${total.googleVisits}）`,
    `全体: PV ${total.pageviews} / 訪問 ${total.visits}`,
    ...monthlyPicks.map(pick => {
      const page = byPath.get(pick.path);
      return `${pick.month} ${pick.title}: PV ${page?.pageviews ?? 0} / 訪問 ${page?.visits ?? 0}`;
    }),
    `上位のパス: ${top || 'なし'}`,
  ].join('\n');
}
