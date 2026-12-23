import type {ShowableMovie} from './showable-movie';

export type WatchedRecommendation = ShowableMovie & {reason: string};

export type WatchedRecommendationsResponse = {
  movies: WatchedRecommendation[];
};
