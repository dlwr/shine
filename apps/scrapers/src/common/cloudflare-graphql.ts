const GRAPHQL_ENDPOINT = 'https://api.cloudflare.com/client/v4/graphql';
const GRAPHQL_TIMEOUT_MS = 30_000;
const GRAPHQL_ATTEMPTS = 2;

type GraphqlErrors = {errors?: Array<{message: string}>};

class RetryableGraphqlError extends Error {}

async function postGraphqlOnce<T extends GraphqlErrors>(
  token: string,
  query: string,
  fetchImpl: typeof fetch,
): Promise<T> {
  let response: Response;
  try {
    response = await fetchImpl(GRAPHQL_ENDPOINT, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${token}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({query}),
      signal: AbortSignal.timeout(GRAPHQL_TIMEOUT_MS),
    });
  } catch (error) {
    throw new RetryableGraphqlError(
      `Cloudflare GraphQL に繋がりませんでした: ${String(error)}`,
      {cause: error},
    );
  }

  if (!response.ok) {
    const message = `Cloudflare GraphQL が失敗しました: HTTP ${response.status}`;
    throw response.status >= 500
      ? new RetryableGraphqlError(message)
      : new Error(message);
  }

  const body = (await response.json()) as T;
  if (body.errors && body.errors.length > 0) {
    throw new Error(body.errors.map(error => error.message).join('; '));
  }

  return body;
}

export async function queryCloudflareGraphql<T extends GraphqlErrors>(
  token: string,
  query: string,
  fetchImpl: typeof fetch = fetch,
): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await postGraphqlOnce<T>(token, query, fetchImpl);
    } catch (error) {
      if (
        !(error instanceof RetryableGraphqlError) ||
        attempt >= GRAPHQL_ATTEMPTS
      ) {
        throw error;
      }
    }
  }
}
