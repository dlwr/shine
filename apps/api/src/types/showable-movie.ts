export type MovieConnectionKind = 'director' | 'cast' | 'category';

export type ShowableMovie = {
  uid: string;
  title: string;
  year: number | undefined;
  posterUrl: string;
};
