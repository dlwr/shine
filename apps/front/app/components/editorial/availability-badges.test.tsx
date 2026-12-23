import {describe, expect, it} from 'vitest';
import {render, screen} from '@testing-library/react';
import '@testing-library/jest-dom';
import {AvailabilityBadges} from './availability-badges';

const checkedAt = 1_784_067_000;

describe('AvailabilityBadges', () => {
  it('見放題のサービスをサービス名ごとにバッジ表示する', () => {
    render(
      <AvailabilityBadges
        availability={[
          {
            source: 'tmdb',
            detail:
              'U-NEXT(見放題), Hulu(見放題), Amazon Video(レンタル), Apple TV Store(購入)',
            checkedAt,
          },
        ]}
      />,
    );

    expect(screen.getByText('U-NEXT 見放題')).toBeInTheDocument();
    expect(screen.getByText('Hulu 見放題')).toBeInTheDocument();
    expect(screen.queryByText(/Amazon Video/)).not.toBeInTheDocument();
  });

  it('HBO Max on U-Next は U-NEXT の見放題にまとめる', () => {
    render(
      <AvailabilityBadges
        availability={[
          {
            source: 'tmdb',
            detail: 'U-NEXT(見放題), HBO Max on U-Next(見放題), Hulu(見放題)',
            checkedAt,
          },
        ]}
      />,
    );

    expect(
      screen.getAllByText(/見放題$/).map(badge => badge.textContent),
    ).toEqual(['U-NEXT 見放題', 'Hulu 見放題']);
  });

  it('広告つきプランは元のサービスと同じバッジにまとめる', () => {
    render(
      <AvailabilityBadges
        availability={[
          {
            source: 'tmdb',
            detail:
              'Amazon Prime Video(見放題), Amazon Prime Video with Ads(見放題), Netflix Standard with Ads(見放題)',
            checkedAt,
          },
        ]}
      />,
    );

    expect(
      screen.getAllByText(/見放題$/).map(badge => badge.textContent),
    ).toEqual(['Prime Video 見放題', 'Netflix 見放題']);
  });

  it('Prime Video の追加チャンネルは 1 つのバッジにまとめる', () => {
    render(
      <AvailabilityBadges
        availability={[
          {
            source: 'tmdb',
            detail:
              'FOD(見放題), FOD Channel Amazon Channel(見放題), Asia Premium Amazon Channel (見放題), Toei Animation Channel  Amazon Channel(見放題)',
            checkedAt,
          },
        ]}
      />,
    );

    expect(
      screen.getAllByText(/見放題$/).map(badge => badge.textContent),
    ).toEqual(['FOD 見放題', 'Prime Video チャンネル 見放題']);
  });

  it('Prime Video の見放題があれば追加チャンネルのバッジは出さない', () => {
    render(
      <AvailabilityBadges
        availability={[
          {
            source: 'tmdb',
            detail:
              'Amazon Prime Video(見放題), FOD Channel Amazon Channel(見放題), Disney Plus(見放題)',
            checkedAt,
          },
        ]}
      />,
    );

    expect(
      screen.getAllByText(/見放題$/).map(badge => badge.textContent),
    ).toEqual(['Prime Video 見放題', 'Disney+ 見放題']);
  });

  it('見放題がない場合はレンタル配信ありバッジを出し、一覧をtitleに入れる', () => {
    render(
      <AvailabilityBadges
        availability={[
          {
            source: 'tmdb',
            detail: 'Amazon Video(レンタル), Apple TV Store(購入)',
            checkedAt,
          },
        ]}
      />,
    );

    const badge = screen.getByText('レンタル配信あり');
    expect(badge).toHaveAttribute(
      'title',
      expect.stringContaining('Amazon Video(レンタル)'),
    );
  });

  it('見放題があればレンタル配信ありバッジは出さない', () => {
    render(
      <AvailabilityBadges
        availability={[
          {
            source: 'tmdb',
            detail: 'U-NEXT(見放題), Amazon Video(レンタル)',
            checkedAt,
          },
        ]}
      />,
    );

    expect(screen.queryByText('レンタル配信あり')).not.toBeInTheDocument();
  });

  it('U-NEXT直接検索のヒットは見放題バッジと重複しない場合のみ表示する', () => {
    render(
      <AvailabilityBadges
        availability={[
          {source: 'tmdb', detail: 'Hulu(見放題)', checkedAt},
          {source: 'unext', detail: 'Matched: 映画X', checkedAt},
        ]}
      />,
    );

    expect(screen.getByText('U-NEXT')).toBeInTheDocument();
  });

  it('tmdbの見放題にU-NEXTがあればU-NEXT直接ヒットのバッジは重複させない', () => {
    render(
      <AvailabilityBadges
        availability={[
          {source: 'tmdb', detail: 'U-NEXT(見放題)', checkedAt},
          {source: 'unext', detail: 'Matched: 映画X', checkedAt},
        ]}
      />,
    );

    expect(screen.getByText('U-NEXT 見放題')).toBeInTheDocument();
    expect(screen.queryByText(/^U-NEXT$/)).not.toBeInTheDocument();
  });

  it('DISCASとGEOは宅配レンタルバッジ1つに統合し、内訳をtitleに入れる', () => {
    render(
      <AvailabilityBadges
        availability={[
          {source: 'discas', detail: 'Matched: 映画X', checkedAt},
          {source: 'geo', detail: 'Matched: 映画X', checkedAt},
        ]}
      />,
    );

    const badge = screen.getByText('宅配レンタル');
    expect(badge).toHaveAttribute('title', 'TSUTAYA DISCAS / ゲオ宅配レンタル');
  });

  it('GEOだけの場合も宅配レンタルバッジを出す', () => {
    render(
      <AvailabilityBadges
        availability={[{source: 'geo', detail: 'Matched: 映画X', checkedAt}]}
      />,
    );

    expect(screen.getByText('宅配レンタル')).toHaveAttribute(
      'title',
      'ゲオ宅配レンタル',
    );
  });

  it('宅配レンタルのみの作品は宅配レンタルバッジに要確認を添える', () => {
    render(
      <AvailabilityBadges
        isRentalOnly
        availability={[{source: 'discas', detail: 'Matched: 映画X', checkedAt}]}
      />,
    );

    expect(screen.getByText('宅配レンタルのみ・要確認')).toBeInTheDocument();
    expect(screen.queryByText('宅配レンタル')).not.toBeInTheDocument();
  });

  it('U-NEXTの見放題バッジはU-NEXTの検索に飛ばす', () => {
    render(
      <AvailabilityBadges
        availability={[{source: 'tmdb', detail: 'U-NEXT(見放題)', checkedAt}]}
        movieTitle="浮雲"
        tmdbId={123}
      />,
    );

    expect(screen.getByRole('link', {name: 'U-NEXT 見放題'})).toHaveAttribute(
      'href',
      `https://video.unext.jp/freeword?query=${encodeURIComponent('浮雲')}`,
    );
  });

  it('U-NEXT以外の見放題バッジはTMDbの配信ページに飛ばす', () => {
    render(
      <AvailabilityBadges
        availability={[{source: 'tmdb', detail: 'Hulu(見放題)', checkedAt}]}
        movieTitle="浮雲"
        tmdbId={123}
      />,
    );

    expect(screen.getByRole('link', {name: 'Hulu 見放題'})).toHaveAttribute(
      'href',
      'https://www.themoviedb.org/movie/123/watch?locale=JP',
    );
  });

  it('レンタル配信ありバッジもTMDbの配信ページに飛ばす', () => {
    render(
      <AvailabilityBadges
        availability={[
          {source: 'tmdb', detail: 'Amazon Video(レンタル)', checkedAt},
        ]}
        movieTitle="浮雲"
        tmdbId={123}
      />,
    );

    expect(
      screen.getByRole('link', {name: 'レンタル配信あり'}),
    ).toHaveAttribute(
      'href',
      'https://www.themoviedb.org/movie/123/watch?locale=JP',
    );
  });

  it('TMDb IDが無ければJustWatchの検索に飛ばす', () => {
    render(
      <AvailabilityBadges
        availability={[{source: 'tmdb', detail: 'Hulu(見放題)', checkedAt}]}
        movieTitle="浮雲"
      />,
    );

    expect(screen.getByRole('link', {name: 'Hulu 見放題'})).toHaveAttribute(
      'href',
      expect.stringContaining('justwatch.com/jp'),
    );
  });

  it('宅配レンタルは Shift_JIS のフォームで DISCAS の検索に送る', () => {
    render(
      <AvailabilityBadges
        availability={[{source: 'discas', detail: 'Matched: 映画X', checkedAt}]}
        movieTitle="浮雲"
        tmdbId={123}
      />,
    );

    const button = screen.getByRole('button', {name: '宅配レンタル'});
    const form = button.closest('form');
    expect(form).toHaveAttribute(
      'action',
      'https://movie-tsutaya.tsite.jp/netdvd/dvd/searchDvdBd.do',
    );
    expect(form).toHaveAttribute('accept-charset', 'Shift_JIS');
    expect(form?.querySelector('input')).toHaveValue('浮雲');
  });

  it('ゲオだけなら euc-jp のフォームでゲオの検索に送る', () => {
    render(
      <AvailabilityBadges
        availability={[{source: 'geo', detail: 'Matched: 映画X', checkedAt}]}
        movieTitle="浮雲"
      />,
    );

    const form = screen
      .getByRole('button', {name: '宅配レンタル'})
      .closest('form');
    expect(form).toHaveAttribute(
      'action',
      'https://rental.geo-online.co.jp/search2/',
    );
    expect(form).toHaveAttribute('accept-charset', 'euc-jp');
  });

  it('映画名が無ければ宅配レンタルはボタンにしない', () => {
    render(
      <AvailabilityBadges
        availability={[{source: 'discas', detail: 'Matched: 映画X', checkedAt}]}
      />,
    );

    expect(screen.getByText('宅配レンタル')).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('映画名が無ければリンクにしない', () => {
    render(
      <AvailabilityBadges
        availability={[{source: 'tmdb', detail: 'U-NEXT(見放題)', checkedAt}]}
      />,
    );

    expect(screen.getByText('U-NEXT 見放題')).toBeInTheDocument();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  it('チェック日時を表示する', () => {
    render(
      <AvailabilityBadges
        availability={[{source: 'geo', detail: 'Matched', checkedAt}]}
      />,
    );

    expect(screen.getByText(/2026-07-15\s*時点/)).toBeInTheDocument();
  });

  it('TMDb の配信情報から出した札には JustWatch の提供と添える', () => {
    render(
      <AvailabilityBadges
        availability={[{source: 'tmdb', detail: 'U-NEXT(見放題)', checkedAt}]}
      />,
    );

    expect(screen.getByText(/配信情報の提供 JustWatch/)).toBeInTheDocument();
  });

  it('TMDb の配信情報を使っていなければ JustWatch とは添えない', () => {
    render(
      <AvailabilityBadges
        availability={[{source: 'geo', detail: 'Matched', checkedAt}]}
      />,
    );

    expect(screen.queryByText(/JustWatch/)).not.toBeInTheDocument();
  });

  it('チェック日時を出さない場所では JustWatch とも添えない', () => {
    render(
      <AvailabilityBadges
        availability={[{source: 'tmdb', detail: 'U-NEXT(見放題)', checkedAt}]}
        showCheckedDate={false}
      />,
    );

    expect(screen.queryByText(/JustWatch/)).not.toBeInTheDocument();
  });

  it('availabilityが空なら何も描画しない', () => {
    const {container} = render(<AvailabilityBadges availability={[]} />);

    expect(container).toBeEmptyDOMElement();
  });

  it('availability未指定でも何も描画しない', () => {
    const {container} = render(<AvailabilityBadges />);

    expect(container).toBeEmptyDOMElement();
  });
});
