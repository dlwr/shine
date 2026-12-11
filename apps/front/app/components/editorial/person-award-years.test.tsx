import '@testing-library/jest-dom';
import {render, screen, within} from '@testing-library/react';
import {describe, expect, it} from 'vitest';
import {
  PersonAwardYearSection,
  type PersonAwardYearGroupData,
} from './person-award-years';

function nominee(
  uid: string,
  name: string,
  title: string,
  isWinner = false,
): PersonAwardYearGroupData['nominees'][number] {
  return {
    uid,
    name,
    originalName: name,
    profilePath: undefined,
    isWinner,
    movies: [{uid: `movie-${uid}`, title, movieYear: 2020}],
  };
}

const group: PersonAwardYearGroupData = {
  year: 2021,
  ceremonyNumber: 44,
  nominees: [
    nominee('ninomiya', '二宮和也', '浅田家!'),
    nominee('kusanagi', '草彅剛', 'ミッドナイトスワン', true),
    nominee('sato', '佐藤浩市', 'Fukushima 50'),
  ],
};

describe('PersonAwardYearSection', () => {
  it('受賞者を先に、候補は一覧にまとめて出す', () => {
    render(<PersonAwardYearSection group={group} />);

    expect(screen.getByText('受賞')).toBeInTheDocument();
    const items = within(screen.getByRole('list')).getAllByRole('listitem');
    expect(items.map(item => item.textContent)).toEqual([
      '二宮和也浅田家!',
      '佐藤浩市Fukushima 50',
    ]);
    expect(screen.getByRole('link', {name: '草彅剛'})).toHaveAttribute(
      'href',
      '/people/kusanagi',
    );
  });

  it('受賞者と候補の名前に下線を引いて人物ページへのリンクと分かるようにする', () => {
    render(<PersonAwardYearSection group={group} />);

    expect(screen.getByRole('link', {name: '草彅剛'})).toHaveClass('underline');
    expect(screen.getByRole('link', {name: '二宮和也'})).toHaveClass(
      'underline',
    );
  });

  it('候補が受賞者だけなら一覧を出さない', () => {
    render(
      <PersonAwardYearSection
        group={{...group, nominees: [group.nominees[1]]}}
      />,
    );

    expect(screen.queryByRole('list')).not.toBeInTheDocument();
  });

  it('受賞者の対象作に配信サービスを出す', () => {
    const winner = {
      ...group.nominees[1],
      movies: [
        {
          ...group.nominees[1].movies[0],
          availabilityStatus: 'watchable' as const,
          availability: [
            {source: 'tmdb', detail: 'Netflix(見放題)', checkedAt: 1},
          ],
        },
      ],
    };

    render(<PersonAwardYearSection group={{...group, nominees: [winner]}} />);

    expect(screen.getByText('Netflix 見放題')).toBeInTheDocument();
  });

  it('宅配レンタルでしか観られない対象作は要確認と出す', () => {
    const winner = {
      ...group.nominees[1],
      movies: [
        {
          ...group.nominees[1].movies[0],
          availabilityStatus: 'rental_only' as const,
          availability: [{source: 'discas', detail: undefined, checkedAt: 1}],
        },
      ],
    };

    render(<PersonAwardYearSection group={{...group, nominees: [winner]}} />);

    expect(screen.getByText('宅配レンタルのみ・要確認')).toBeInTheDocument();
  });

  it('候補の無い賞では受賞の札を出さない', () => {
    render(
      <PersonAwardYearSection
        group={{...group, nominees: [group.nominees[1]]}}
        showsWinnerMark={false}
      />,
    );

    expect(screen.getByRole('link', {name: '草彅剛'})).toBeInTheDocument();
    expect(screen.queryByText('受賞')).not.toBeInTheDocument();
  });
});
