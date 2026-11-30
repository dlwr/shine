import type {getDatabase} from '@shine/database';
import {SEEDED_CHECKED_AT} from '../../api/src/__tests__/public-data-seed';
import {movieAvailabilityChecks} from '@shine/database/schema/movie-availability-checks';
import {movieCredits} from '@shine/database/schema/movie-credits';
import {movies} from '@shine/database/schema/movies';
import {nominations} from '@shine/database/schema/nominations';
import {people} from '@shine/database/schema/people';
import {translations} from '@shine/database/schema/translations';

type Database = ReturnType<typeof getDatabase>;

const longTitleMovieUid = 'movie-vrt-long-title';
const longNamePersonUid = '44444444-4444-4444-8444-444444444444';

export async function seedLayoutStressData(database: Database) {
  await database
    .insert(movies)
    .values({uid: longTitleMovieUid, year: 2000, originalLanguage: 'de'});
  await database.insert(translations).values([
    {
      resourceType: 'movie_title',
      resourceUid: longTitleMovieUid,
      languageCode: 'de',
      content:
        'Donaudampfschifffahrtselektrizitätenhauptbetriebswerkbauunterbeamtengesellschaft',
      isDefault: 1,
    },
    {
      resourceType: 'movie_title',
      resourceUid: longTitleMovieUid,
      languageCode: 'ja',
      content:
        'ドナウ汽船電気事業本工場工事部門下級官吏組合の長い長い一日とその後の三十年にわたる物語',
    },
    {
      resourceType: 'person_name',
      resourceUid: longNamePersonUid,
      languageCode: 'ja',
      content:
        'フリードリヒ・ヴィルヘルム・マクシミリアン・フォン・ホーエンツォレルン＝ジグマリンゲン',
    },
  ]);
  await database.insert(people).values({
    uid: longNamePersonUid,
    tmdbId: 4,
    name: 'Friedrich Wilhelm Maximilian von Hohenzollern-Sigmaringen',
  });
  await database.insert(movieCredits).values([
    {
      movieUid: longTitleMovieUid,
      personUid: longNamePersonUid,
      creditId: 'credit-vrt-1',
      department: 'Directing',
      job: 'Director',
    },
    {
      movieUid: 'movie-beauty',
      personUid: longNamePersonUid,
      creditId: 'credit-vrt-2',
      department: 'Writing',
      job: 'Screenplay',
    },
    {
      movieUid: 'movie-green',
      personUid: longNamePersonUid,
      creditId: 'credit-vrt-3',
      department: 'Writing',
      job: 'Screenplay',
    },
  ]);
  await database.insert(nominations).values([
    {
      uid: '58000000-0000-4000-8000-000000000001',
      movieUid: longTitleMovieUid,
      ceremonyUid: 'ceremony-2001',
      categoryUid: 'cat-picture',
      isWinner: 0,
    },
    {
      uid: 'd8000000-0000-4000-8000-000000000001',
      movieUid: longTitleMovieUid,
      ceremonyUid: 'ceremony-2001',
      categoryUid: 'cat-director',
      personUid: longNamePersonUid,
      isWinner: 1,
    },
  ]);
  await database.insert(movieAvailabilityChecks).values(
    (['unext', 'tmdb', 'discas'] as const).map(source => ({
      movieUid: longTitleMovieUid,
      source,
      status: 'ng' as const,
      checkedAt: SEEDED_CHECKED_AT,
    })),
  );
}
