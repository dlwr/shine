import {describe, expect, it} from 'vitest';
import {buildAvailabilityLabels} from './availability-labels';

describe('buildAvailabilityLabels', () => {
  it('tmdbの見放題サービスをラベルにする', () => {
    const labels = buildAvailabilityLabels([
      {source: 'tmdb', detail: 'U-NEXT(見放題), Amazon Video(レンタル)'},
    ]);

    expect(labels).toContain('U-NEXT 見放題');
  });

  it('見放題が無くレンタルのみなら「レンタル配信あり」', () => {
    const labels = buildAvailabilityLabels([
      {source: 'tmdb', detail: 'Amazon Video(レンタル), Apple TV Store(購入)'},
    ]);

    expect(labels).toEqual(['レンタル配信あり']);
  });

  it('discasソースがあれば宅配レンタルを足す', () => {
    const labels = buildAvailabilityLabels([{source: 'discas'}]);

    expect(labels).toContain('宅配レンタル');
  });

  it('unextソースは見放題サービスと重複しなければ足す', () => {
    expect(buildAvailabilityLabels([{source: 'unext'}])).toContain('U-NEXT');
    expect(
      buildAvailabilityLabels([
        {source: 'tmdb', detail: 'U-NEXT(見放題)'},
        {source: 'unext'},
      ]),
    ).toEqual(['U-NEXT 見放題']);
  });

  it('同じ見放題サービスの重複を除く', () => {
    const labels = buildAvailabilityLabels([
      {source: 'tmdb', detail: 'U-NEXT(見放題), U-NEXT(見放題)'},
    ]);

    expect(labels).toEqual(['U-NEXT 見放題']);
  });

  it('TMDb のサービス名を絞り込みと同じ名前に寄せ、広告つきプランと追加チャンネルをまとめる', () => {
    const labels = buildAvailabilityLabels([
      {
        source: 'tmdb',
        detail:
          'Amazon Prime Video(見放題), Amazon Prime Video with Ads(見放題), FOD Channel Amazon Channel(見放題), Netflix Standard with Ads(見放題), Netflix(見放題), Disney Plus(見放題), HBO Max on U-Next(見放題)',
      },
    ]);

    expect(labels).toEqual([
      'Prime Video 見放題',
      'Netflix 見放題',
      'Disney+ 見放題',
      'U-NEXT 見放題',
    ]);
  });

  it('Prime Video の見放題が無ければ追加チャンネルを 1 つにまとめて出す', () => {
    const labels = buildAvailabilityLabels([
      {
        source: 'tmdb',
        detail:
          'FOD Channel Amazon Channel(見放題), Plus Shochiku Amazon Channel(見放題), FOD(見放題)',
      },
    ]);

    expect(labels).toEqual(['Prime Video チャンネル 見放題', 'FOD 見放題']);
  });

  it('availabilityが空なら空配列', () => {
    expect(buildAvailabilityLabels([])).toEqual([]);
  });
});
