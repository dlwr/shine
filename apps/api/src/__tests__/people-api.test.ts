import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {getDatabase, type Environment} from '@shine/database';
import {awardCategories} from '@shine/database/schema/award-categories';
import {awardCeremonies} from '@shine/database/schema/award-ceremonies';
import {awardOrganizations} from '@shine/database/schema/award-organizations';
import {movieAvailabilityChecks} from '@shine/database/schema/movie-availability-checks';
import {movieCredits} from '@shine/database/schema/movie-credits';
import {nominations} from '@shine/database/schema/nominations';
import {movies} from '@shine/database/schema/movies';
import {people} from '@shine/database/schema/people';
import {translations} from '@shine/database/schema/translations';
import {migrate} from '@shine/database/testing';
import {beforeEach, describe, expect, it} from 'vitest';
import {peopleRoutes} from '../routes/people';

const currentDirectory = path.dirname(fileURLToPath(import.meta.url));
const migrationsFolder = path.resolve(
  currentDirectory,
  '../../../../packages/database/migrations',
);

type PersonResponse = {
  name: string;
  credits: Array<{
    title: string;
    job?: string;
    availabilityStatus: string;
    availability?: Array<{source: string; detail?: string}>;
  }>;
};

async function createTestEnvironment(): Promise<Environment> {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'shine-test-'));
  const environment: Environment = {
    DATABASE_FILE_URL: `file:${path.join(directory, 'test.db')}`,
  };
  const database = getDatabase(environment);
  await migrate(database, {migrationsFolder});

  await database.insert(movies).values({uid: 'movie-ran', year: 1985});
  await database.insert(translations).values({
    resourceType: 'movie_title',
    resourceUid: 'movie-ran',
    languageCode: 'ja',
    content: '乱',
    isDefault: 1,
  });
  await database.insert(people).values({
    uid: '2c5d7e1a-6f3b-4a8c-9d0e-1f2a3b4c5d6e',
    tmdbId: 5026,
    name: '黒澤明',
  });
  await database.insert(movieCredits).values({
    movieUid: 'movie-ran',
    personUid: '2c5d7e1a-6f3b-4a8c-9d0e-1f2a3b4c5d6e',
    creditId: 'c1',
    department: 'Directing',
    job: 'Director',
  });

  return environment;
}

describe('GET /people/:id', () => {
  let environment: Environment;

  beforeEach(async () => {
    environment = await createTestEnvironment();
  });

  it('人物と参加作品を返す', async () => {
    const response = await peopleRoutes.request(
      '/2c5d7e1a-6f3b-4a8c-9d0e-1f2a3b4c5d6e',
      {},
      environment,
    );

    const body = (await response.json()) as PersonResponse;
    expect(body.name).toBe('黒澤明');
    expect(body.credits.map(credit => credit.title)).toEqual(['乱']);
  });

  it('日本で観られる参加作に配信の確認結果を付ける', async () => {
    await getDatabase(environment).insert(movieAvailabilityChecks).values({
      movieUid: 'movie-ran',
      source: 'tmdb',
      status: 'ok',
      detail: 'Netflix(見放題)',
    });

    const response = await peopleRoutes.request(
      '/2c5d7e1a-6f3b-4a8c-9d0e-1f2a3b4c5d6e',
      {},
      environment,
    );

    const body = (await response.json()) as PersonResponse;
    expect(body.credits[0].availabilityStatus).toBe('watchable');
    expect(body.credits[0].availability).toMatchObject([
      {source: 'tmdb', detail: 'Netflix(見放題)'},
    ]);
  });

  it('確認結果の無い参加作には配信を付けない', async () => {
    const response = await peopleRoutes.request(
      '/2c5d7e1a-6f3b-4a8c-9d0e-1f2a3b4c5d6e',
      {},
      environment,
    );

    const body = (await response.json()) as PersonResponse;
    expect(body.credits[0].availability).toBeUndefined();
  });

  it('7日間キャッシュする', async () => {
    const response = await peopleRoutes.request(
      '/2c5d7e1a-6f3b-4a8c-9d0e-1f2a3b4c5d6e',
      {},
      environment,
    );

    expect(response.headers.get('X-Cache-TTL')).toBe('604800');
  });

  it('存在しない人物には404を返す', async () => {
    const response = await peopleRoutes.request(
      '/00000000-0000-4000-8000-000000000000',
      {},
      environment,
    );

    expect(response.status).toBe(404);
  });

  it('uid の形式でない id には DB を引かずに404を返す', async () => {
    const response = await peopleRoutes.request(
      '/null',
      {},
      {DATABASE_FILE_URL: 'file:/nonexistent/shine.db'},
    );

    expect(response.status).toBe(404);
  });
});

describe('GET /people', () => {
  let environment: Environment;

  beforeEach(async () => {
    environment = await createTestEnvironment();
  });

  it('個人賞にノミネートされた人物の一覧と件数を返す', async () => {
    const database = getDatabase(environment);
    await database.insert(movies).values([
      {uid: 'movie-kagemusha', year: 1980},
      {uid: 'movie-dreams', year: 1990},
    ]);
    await database.insert(movieCredits).values(
      ['movie-kagemusha', 'movie-dreams'].map(movieUid => ({
        movieUid,
        personUid: '2c5d7e1a-6f3b-4a8c-9d0e-1f2a3b4c5d6e',
        creditId: `c-${movieUid}`,
        department: 'Directing',
        job: 'Director',
      })),
    );
    await database
      .insert(awardOrganizations)
      .values({uid: 'org-academy', name: 'Academy Awards'});
    await database.insert(awardCategories).values({
      uid: 'cat-director',
      organizationUid: 'org-academy',
      name: 'Academy Award for Best Director',
    });
    await database.insert(awardCeremonies).values({
      uid: 'ceremony-1986',
      organizationUid: 'org-academy',
      year: 1986,
      ceremonyNumber: 58,
    });
    await database.insert(nominations).values({
      movieUid: 'movie-ran',
      ceremonyUid: 'ceremony-1986',
      categoryUid: 'cat-director',
      personUid: '2c5d7e1a-6f3b-4a8c-9d0e-1f2a3b4c5d6e',
      isWinner: 0,
    });

    const response = await peopleRoutes.request('/?limit=10', {}, environment);

    const body = (await response.json()) as {
      people: Array<{uid: string; name: string; movieCount: number}>;
      pagination: {totalCount: number};
    };
    expect(response.status).toBe(200);
    expect(body.people).toEqual([
      {
        uid: '2c5d7e1a-6f3b-4a8c-9d0e-1f2a3b4c5d6e',
        name: '黒澤明',
        movieCount: 3,
      },
    ]);
    expect(body.pagination.totalCount).toBe(1);
  });

  it('個人賞の無い人物は何本に関わっていても一覧に入れない', async () => {
    const database = getDatabase(environment);
    await database.insert(movies).values([
      {uid: 'movie-kagemusha', year: 1980},
      {uid: 'movie-dreams', year: 1990},
    ]);
    await database.insert(movieCredits).values(
      ['movie-kagemusha', 'movie-dreams'].map(movieUid => ({
        movieUid,
        personUid: '2c5d7e1a-6f3b-4a8c-9d0e-1f2a3b4c5d6e',
        creditId: `c-${movieUid}`,
        department: 'Directing',
        job: 'Director',
      })),
    );

    const response = await peopleRoutes.request('/?limit=10', {}, environment);

    const body = (await response.json()) as {
      people: unknown[];
      pagination: {totalCount: number};
    };
    expect(body.people).toEqual([]);
    expect(body.pagination.totalCount).toBe(0);
  });

  it('ページ番号が不正なら400を返す', async () => {
    const response = await peopleRoutes.request('/?page=0', {}, environment);

    expect(response.status).toBe(400);
  });
});

describe('GET /people/search', () => {
  let environment: Environment;

  beforeEach(async () => {
    environment = await createTestEnvironment();
  });

  it('名前に一致する人物を返す', async () => {
    const response = await peopleRoutes.request(
      '/search?q=%E9%BB%92%E6%BE%A4',
      {},
      environment,
    );

    expect(response.status).toBe(200);
    const body = (await response.json()) as {people: Array<{name: string}>};
    expect(body.people.map(person => person.name)).toEqual(['黒澤明']);
  });

  it('一致しなければ空の配列を返す', async () => {
    const response = await peopleRoutes.request(
      '/search?q=nobody',
      {},
      environment,
    );

    const body = (await response.json()) as {people: unknown[]};
    expect(body.people).toEqual([]);
  });

  it('検索語が無ければ400を返す', async () => {
    const response = await peopleRoutes.request('/search', {}, environment);

    expect(response.status).toBe(400);
  });

  it('空白だけの検索語は400を返す', async () => {
    const response = await peopleRoutes.request(
      '/search?q=%20%20',
      {},
      environment,
    );

    expect(response.status).toBe(400);
  });
});

describe('GET /people/prominent', () => {
  let environment: Environment;

  beforeEach(async () => {
    environment = await createTestEnvironment();
  });

  it('監督と俳優のランキングを返す', async () => {
    const response = await peopleRoutes.request('/prominent', {}, environment);

    const body = (await response.json()) as {
      directors: unknown[];
      actors: unknown[];
    };
    expect(response.status).toBe(200);
    expect(body).toEqual({directors: [], actors: []});
  });

  it('limit で役割ごとの人数を絞る', async () => {
    await insertAwardedDirectors(environment, 3);

    const response = await peopleRoutes.request(
      '/prominent?limit=2',
      {},
      environment,
    );

    const body = (await response.json()) as {directors: unknown[]};
    expect(body.directors).toHaveLength(2);
  });

  it('limit が正の整数でなければ400を返す', async () => {
    const response = await peopleRoutes.request(
      '/prominent?limit=0',
      {},
      environment,
    );

    expect(response.status).toBe(400);
  });
});

async function insertAwardedDirectors(
  environment: Environment,
  count: number,
): Promise<void> {
  const database = getDatabase(environment);
  await database
    .insert(awardOrganizations)
    .values({uid: 'org-japan-academy', name: 'Japan Academy Awards'});
  await database.insert(awardCategories).values({
    uid: 'cat-director',
    organizationUid: 'org-japan-academy',
    name: '監督賞',
  });
  await database.insert(awardCeremonies).values({
    uid: 'ceremony-1990',
    organizationUid: 'org-japan-academy',
    year: 1990,
  });
  await database.insert(people).values(
    Array.from({length: count}, (_, index) => ({
      uid: `person-director-${index}`,
      tmdbId: 100 + index,
      name: `監督${index}`,
    })),
  );
  await database.insert(nominations).values(
    Array.from({length: count}, (_, index) => ({
      movieUid: 'movie-ran',
      ceremonyUid: 'ceremony-1990',
      categoryUid: 'cat-director',
      personUid: `person-director-${index}`,
      isWinner: 1,
    })),
  );
}
