import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {getDatabase, type Environment} from '@shine/database';
import {awardCategories} from '@shine/database/schema/award-categories';
import {awardCeremonies} from '@shine/database/schema/award-ceremonies';
import {awardOrganizations} from '@shine/database/schema/award-organizations';
import {movies} from '@shine/database/schema/movies';
import {nominations} from '@shine/database/schema/nominations';
import {migrate} from '@shine/database/testing';
import {beforeEach, describe, expect, it} from 'vitest';
import {moviesRoutes} from '../routes/movies';

const currentDirectory = path.dirname(fileURLToPath(import.meta.url));
const migrationsFolder = path.resolve(
  currentDirectory,
  '../../../../packages/database/migrations',
);

function createMemoryKv(): KVNamespace {
  const store = new Map<string, string>();
  return {
    async get(key: string, type?: string | {type?: string}) {
      const raw = store.get(key);
      if (raw === undefined) {
        return null;
      }

      return type === 'json' ||
        (typeof type === 'object' && type.type === 'json')
        ? JSON.parse(raw)
        : raw;
    },
    async put(key: string, value: string) {
      store.set(key, value);
    },
    async delete(key: string) {
      store.delete(key);
    },
  } as unknown as KVNamespace;
}

async function createTestEnvironment(): Promise<Environment> {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'shine-test-'));
  const environment: Environment = {
    DATABASE_FILE_URL: `file:${path.join(directory, 'test.db')}`,
    CACHE_KV: createMemoryKv(),
  };
  const database = getDatabase(environment);
  await migrate(database, {migrationsFolder});

  await database.insert(movies).values([
    {uid: 'movie-b-1990', year: 1990},
    {uid: 'movie-a-1990', year: 1990},
    {uid: 'movie-1985', year: 1985},
    {uid: 'movie-2001', year: 2001},
    {uid: 'movie-deleted', year: 1970, deletedAt: 1},
    {uid: 'movie-without-win', year: 1995},
  ]);

  await database
    .insert(awardOrganizations)
    .values({uid: 'org-academy', name: 'Academy Awards'});
  await database.insert(awardCategories).values({
    uid: 'cat-picture',
    organizationUid: 'org-academy',
    name: 'Academy Award for Best Picture',
  });
  await database.insert(awardCeremonies).values({
    uid: 'ceremony-2002',
    organizationUid: 'org-academy',
    year: 2002,
    ceremonyNumber: 74,
  });
  await database.insert(nominations).values([
    ...[
      'movie-b-1990',
      'movie-a-1990',
      'movie-1985',
      'movie-2001',
      'movie-deleted',
    ].map(uid => ({
      movieUid: uid,
      ceremonyUid: 'ceremony-2002',
      categoryUid: 'cat-picture',
      isWinner: 1,
    })),
    {
      movieUid: 'movie-without-win',
      ceremonyUid: 'ceremony-2002',
      categoryUid: 'cat-picture',
      isWinner: 0,
    },
  ]);

  return environment;
}

async function requestUids(environment: Environment) {
  const response = await moviesRoutes.request('/uids', {}, environment);
  const body = (await response.json()) as {uids: string[]};
  return {response, body};
}

describe('GET /movies/uids', () => {
  let environment: Environment;

  beforeEach(async () => {
    environment = await createTestEnvironment();
  });

  it('論理削除と受賞の無い映画を除いた uid を年・uid の順で返す', async () => {
    const {response, body} = await requestUids(environment);

    expect(response.status).toBe(200);
    expect(body.uids).toEqual([
      'movie-1985',
      'movie-a-1990',
      'movie-b-1990',
      'movie-2001',
    ]);
  });

  it('2 回目は KV から返す', async () => {
    const first = await requestUids(environment);
    const second = await requestUids(environment);

    expect(first.response.headers.get('X-Cache-Status')).toBe('MISS');
    expect(second.response.headers.get('X-Cache-Status')).toBe('HIT');
    expect(second.body).toEqual(first.body);
  });

  it('1 日キャッシュする', async () => {
    const {response} = await requestUids(environment);

    expect(response.headers.get('X-Cache-TTL')).toBe('86400');
  });
});
