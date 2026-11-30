import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {getDatabase, type Environment} from '@shine/database';
import {movieAvailabilityChecks} from '@shine/database/schema/movie-availability-checks';
import {movies} from '@shine/database/schema/movies';
import {migrate} from '@shine/database/testing';
import {beforeEach, describe, expect, it} from 'vitest';
import {loadMovieAvailabilityByMovie} from '../watchable-availability';

const currentDirectory = path.dirname(fileURLToPath(import.meta.url));
const migrationsFolder = path.resolve(
  currentDirectory,
  '../../../../../packages/database/migrations',
);

describe('loadMovieAvailabilityByMovie', () => {
  let database: ReturnType<typeof getDatabase>;

  beforeEach(async () => {
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'shine-test-'));
    const environment: Environment = {
      DATABASE_FILE_URL: `file:${path.join(directory, 'test.db')}`,
    };
    database = getDatabase(environment);
    await migrate(database, {migrationsFolder});
    await database.insert(movies).values({uid: 'movie-a', year: 1972});
  });

  it('does not let an error hide the previous result', async () => {
    await database.insert(movieAvailabilityChecks).values([
      {
        movieUid: 'movie-a',
        source: 'discas',
        status: 'ok',
        detail: 'Matched',
        checkedAt: 1000,
      },
      {
        movieUid: 'movie-a',
        source: 'discas',
        status: 'error',
        detail: 'HTTP 403',
        checkedAt: 2000,
      },
    ]);

    const result = await loadMovieAvailabilityByMovie(database, ['movie-a']);

    expect(result.get('movie-a')).toEqual({
      status: 'rental_only',
      watchable: [{source: 'discas', detail: 'Matched', checkedAt: 1000}],
    });
  });
});
