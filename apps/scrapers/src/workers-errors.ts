import {queryCloudflareGraphql} from './common/cloudflare-graphql';

const MONITORED_SCRIPTS = ['shine-api', 'shine-front', 'shine-og'];

export type CloudflareCredentials = {
  token: string;
  account: string;
};

export type WorkerInvocations = {
  scriptName: string;
  requests: number;
  errors: number;
};

type GraphqlResponse = {
  data?: {
    viewer?: {
      accounts?: Array<{
        workersInvocationsAdaptive?: Array<{
          dimensions: {scriptName: string};
          sum: {requests: number; errors: number};
        }>;
      }>;
    };
  };
  errors?: Array<{message: string}>;
};

function invocationsQuery(
  account: string,
  from: Date,
  to: Date,
  scripts: string[],
): string {
  return `query {
  viewer {
    accounts(filter: {accountTag: "${account}"}) {
      workersInvocationsAdaptive(
        limit: 100
        filter: {scriptName_in: ${JSON.stringify(scripts)}, datetime_geq: "${from.toISOString()}", datetime_leq: "${to.toISOString()}"}
      ) {
        dimensions {
          scriptName
        }
        sum {
          requests
          errors
        }
      }
    }
  }
}`;
}

export async function fetchWorkerInvocations(
  credentials: CloudflareCredentials,
  from: Date,
  to: Date,
  fetchImpl: typeof fetch = fetch,
  scripts: string[] = MONITORED_SCRIPTS,
): Promise<WorkerInvocations[]> {
  const body = await queryCloudflareGraphql<GraphqlResponse>(
    credentials.token,
    invocationsQuery(credentials.account, from, to, scripts),
    fetchImpl,
  );

  const rows =
    body.data?.viewer?.accounts?.[0]?.workersInvocationsAdaptive ?? [];
  return rows.map(row => ({
    scriptName: row.dimensions.scriptName,
    requests: row.sum.requests,
    errors: row.sum.errors,
  }));
}

export function evaluateWorkerErrors(
  invocations: WorkerInvocations[],
  windowHours: number,
): {alerts: string[]; summary: string} {
  const alerts = invocations
    .filter(invocation => invocation.errors > 0)
    .map(invocation => {
      const rate =
        invocation.requests > 0
          ? (invocation.errors / invocation.requests) * 100
          : 0;
      return `${invocation.scriptName} が直近${windowHours}時間で ${invocation.errors.toLocaleString('en-US')} 件失敗（${invocation.requests.toLocaleString('en-US')} リクエスト中 ${rate.toFixed(2)}%）`;
    });

  const detail =
    invocations.length > 0
      ? invocations
          .map(
            invocation =>
              `${invocation.scriptName} ${invocation.requests.toLocaleString('en-US')} req / ${invocation.errors.toLocaleString('en-US')} err`,
          )
          .join('、')
      : '記録が無い';

  return {alerts, summary: `Workers 直近${windowHours}時間: ${detail}`};
}
