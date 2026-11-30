import {getDatabase, type Environment} from '@shine/database';
import {type Context, Hono} from 'hono';
import type {
  AwardDetail,
  AwardUnavailableList,
  AwardYearDetail,
  PersonAwardDetail,
} from '../types/awards';
import type {AwardsListResponse} from '../types/responses';
import {AwardsService, PersonAwardsService} from '../services';
import {
  refreshStaleTmdbChecks,
  staleAvailabilityCandidates,
} from '../services/award-availability-refresh';
import {paginateAwardDetail} from '../services/award-page-ordering';
import {
  createCachedResponse,
  createETag,
  EdgeCache,
  IMPORTED_DATA_EDGE_TTL,
  shouldCheckETag,
  writeCacheAfterResponse,
} from '../utils/cache';
import {readThroughCache} from '../utils/read-through-cache';

export const awardsRoutes = new Hono<{Bindings: Environment}>();

const AWARDS_CACHE_TTL = 604_800;

type AwardsContext = Context<{Bindings: Environment}>;

export function readAwardList(
  c: AwardsContext,
  cache: EdgeCache,
): ReturnType<typeof readThroughCache<AwardsListResponse>> {
  return readThroughCache<AwardsListResponse>(c, cache, {
    key: 'awards:list:v20',
    ttl: AWARDS_CACHE_TTL,
    edgeTtl: IMPORTED_DATA_EDGE_TTL,
    load: async () => ({awards: await new AwardsService(c.env).listAwards()}),
  });
}

awardsRoutes.get('/', async c => {
  const cache = new EdgeCache(c.env.CACHE_KV);
  const {data: result, status} = await readAwardList(c, cache);

  const etag = createETag(result);
  if (shouldCheckETag(c.req, etag)) {
    return new Response(undefined, {status: 304, headers: {ETag: etag}});
  }

  return createCachedResponse(result, AWARDS_CACHE_TTL, {
    ETag: etag,
    'X-Cache-Status': status,
  });
});

const awardDetailKey = (slug: string) => `awards:${slug}:v11`;

const REFRESH_ATTEMPT_INTERVAL = 600;

function readAwardDetail(
  c: AwardsContext,
  cache: EdgeCache,
  slug: string,
): ReturnType<typeof readThroughCache<AwardDetail | PersonAwardDetail>> {
  return readThroughCache<AwardDetail | PersonAwardDetail>(c, cache, {
    key: awardDetailKey(slug),
    ttl: AWARDS_CACHE_TTL,
    edgeTtl: IMPORTED_DATA_EDGE_TTL,
    load: async () =>
      (await new AwardsService(c.env).getAwardBySlug(slug)) ??
      (await new PersonAwardsService(c.env).getPersonAwardBySlug(slug)),
  });
}

async function refreshStaleAvailability(
  c: AwardsContext,
  cache: EdgeCache,
  award: AwardDetail | PersonAwardDetail,
): Promise<void> {
  const apiKey = c.env.TMDB_API_KEY;
  const nowEpoch = Math.floor(Date.now() / 1000);
  const shownMovies =
    award.grouping === 'person'
      ? award.years.flatMap(group =>
          group.nominees
            .filter(nominee => nominee.isWinner)
            .flatMap(nominee => nominee.movies),
        )
      : award.years.flatMap(group => group.movies);
  const candidates = apiKey
    ? staleAvailabilityCandidates(shownMovies, nowEpoch)
    : [];
  if (!apiKey || candidates.length === 0) {
    return;
  }

  // TMDb が失敗している間も、開かれるたびに外へ聞きに行かないようにする
  const attemptKey = `awards:${award.slug}:availability-refresh`;
  const refresh = async () => {
    try {
      if (await cache.get(attemptKey)) {
        return;
      }

      await cache.set(attemptKey, true, REFRESH_ATTEMPT_INTERVAL);
      const {refreshed, alreadyFresh} = await refreshStaleTmdbChecks(
        getDatabase(c.env),
        candidates,
        {apiKey, nowEpoch},
      );
      // alreadyFresh は KV の応答が D1 より古いということなので、足していなくても作り直させる
      if (refreshed + alreadyFresh > 0) {
        await cache.delete(awardDetailKey(award.slug));
      }
    } catch (error) {
      console.error('Error refreshing award availability:', error);
    }
  };

  await writeCacheAfterResponse(c, refresh());
}

awardsRoutes.get('/:slug', async c => {
  const cache = new EdgeCache(c.env.CACHE_KV);
  const slug = c.req.param('slug');
  const pageParameter = Number(c.req.query('page') ?? '1');
  const page =
    Number.isSafeInteger(pageParameter) && pageParameter > 0
      ? pageParameter
      : 1;

  // ページはキャッシュキーに含めない。利用者入力でキー空間が広がるのを避けるため、
  // 全件を1キーに載せて読み出し後に切り出す
  const {data: full, status} = await readAwardDetail(c, cache, slug);

  if (!full) {
    return c.json({error: 'Award not found'}, 404);
  }

  const award =
    full.grouping === 'person' ? full : paginateAwardDetail(full, page);
  if (!award) {
    return c.json({error: 'Award not found'}, 404);
  }

  await refreshStaleAvailability(c, cache, full);

  const etag = createETag(award);
  if (shouldCheckETag(c.req, etag)) {
    return new Response(undefined, {status: 304, headers: {ETag: etag}});
  }

  return createCachedResponse(award, AWARDS_CACHE_TTL, {
    ETag: etag,
    'X-Cache-Status': status,
  });
});

awardsRoutes.get('/:slug/unavailable', async c => {
  const cache = new EdgeCache(c.env.CACHE_KV);
  const slug = c.req.param('slug');
  const {data: list, status} = await readThroughCache<AwardUnavailableList>(
    c,
    cache,
    {
      key: `awards:${slug}:unavailable:v1`,
      ttl: AWARDS_CACHE_TTL,
      edgeTtl: IMPORTED_DATA_EDGE_TTL,
      load: async () => new AwardsService(c.env).getAwardUnavailable(slug),
    },
  );

  if (!list) {
    return c.json({error: 'Award not found'}, 404);
  }

  const etag = createETag(list);
  if (shouldCheckETag(c.req, etag)) {
    return new Response(undefined, {status: 304, headers: {ETag: etag}});
  }

  return createCachedResponse(list, AWARDS_CACHE_TTL, {
    ETag: etag,
    'X-Cache-Status': status,
  });
});

export function readAwardYear(
  c: AwardsContext,
  cache: EdgeCache,
  slug: string,
  year: number,
): ReturnType<typeof readThroughCache<AwardYearDetail>> {
  return readThroughCache<AwardYearDetail>(c, cache, {
    key: `awards:${slug}:${year}:v5`,
    ttl: AWARDS_CACHE_TTL,
    edgeTtl: IMPORTED_DATA_EDGE_TTL,
    async load() {
      const {data: full} = await readAwardDetail(c, cache, slug);
      if (full?.grouping !== 'year') {
        return;
      }

      return new AwardsService(c.env).getAwardYear(
        slug,
        year,
        full.years.map(group => group.year),
      );
    },
  });
}

awardsRoutes.get('/:slug/:year', async c => {
  const cache = new EdgeCache(c.env.CACHE_KV);
  const year = Number(c.req.param('year'));
  if (!Number.isSafeInteger(year)) {
    return c.json({error: 'Award not found'}, 404);
  }

  const {data: award, status} = await readAwardYear(
    c,
    cache,
    c.req.param('slug'),
    year,
  );

  if (!award) {
    return c.json({error: 'Award not found'}, 404);
  }

  const etag = createETag(award);
  if (shouldCheckETag(c.req, etag)) {
    return new Response(undefined, {status: 304, headers: {ETag: etag}});
  }

  return createCachedResponse(award, AWARDS_CACHE_TTL, {
    ETag: etag,
    'X-Cache-Status': status,
  });
});
