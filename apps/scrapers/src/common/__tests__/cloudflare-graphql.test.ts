import {describe, expect, it, vi} from 'vitest';
import {queryCloudflareGraphql} from '../cloudflare-graphql';

describe('queryCloudflareGraphql', () => {
  it('時間切れは 1 回だけやり直す', async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockRejectedValueOnce(new DOMException('timeout', 'TimeoutError'))
      .mockResolvedValueOnce(Response.json({data: {ok: true}}));

    await expect(
      queryCloudflareGraphql('token', '{}', fetchImpl),
    ).resolves.toEqual({data: {ok: true}});
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('5xx は 1 回だけやり直し、続けて落ちたら投げる', async () => {
    const fetchImpl = vi.fn<typeof fetch>(
      async () => new Response('', {status: 502}),
    );

    await expect(
      queryCloudflareGraphql('token', '{}', fetchImpl),
    ).rejects.toThrow('HTTP 502');
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('4xx と GraphQL のエラーはやり直さない', async () => {
    const forbidden = vi.fn<typeof fetch>(
      async () => new Response('', {status: 403}),
    );
    await expect(
      queryCloudflareGraphql('token', '{}', forbidden),
    ).rejects.toThrow('HTTP 403');
    expect(forbidden).toHaveBeenCalledTimes(1);

    const unauthorized = vi.fn<typeof fetch>(async () =>
      Response.json({errors: [{message: 'not authorized'}]}),
    );
    await expect(
      queryCloudflareGraphql('token', '{}', unauthorized),
    ).rejects.toThrow('not authorized');
    expect(unauthorized).toHaveBeenCalledTimes(1);
  });
});
