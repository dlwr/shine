import {describe, expect, it} from 'vitest';
import {render, screen} from '@testing-library/react';
import '@testing-library/jest-dom';
import {AwardTree, type AwardNomination} from './award-tree';

const noms: AwardNomination[] = [
  {
    uid: 'n1',
    isWinner: true,
    category: {name: 'Best Actor'},
    ceremony: {uid: 'c1', year: 1995},
    organization: {
      uid: 'o1',
      name: 'Some New Award',
      shortName: 'SNA',
      slug: 'some-new-award',
      hasYearPages: true,
    },
  },
  {
    uid: 'n2',
    isWinner: false,
    category: {name: 'Best Picture'},
    ceremony: {uid: 'c1', year: 1995},
    organization: {
      uid: 'o1',
      name: 'Some New Award',
      shortName: 'SNA',
      slug: 'some-new-award',
      hasYearPages: true,
    },
  },
];

const japaneseNoms: AwardNomination[] = [
  {
    uid: 'n5',
    isWinner: false,
    specialMention: '5位',
    category: {name: 'Best Japanese Film', displayName: '日本映画ベスト・テン'},
    ceremony: {uid: 'c4', year: 1950},
    organization: {
      uid: 'o4',
      name: 'Kinema Junpo',
      displayName: 'キネマ旬報',
      slug: 'kinema-junpo-japanese',
      hasYearPages: true,
    },
  },
];

describe('AwardTree', () => {
  it('同じ回の中は受賞を先に、作品の賞を個人賞より先に並べる', () => {
    const organization = {uid: 'o9', name: 'Academy Awards'};
    const ceremony = {uid: 'c9', year: 2019};
    render(
      <AwardTree
        nominations={[
          {
            uid: 'a',
            isWinner: false,
            person: {uid: 'p1', name: '主演の人'},
            category: {name: 'Actor in a Leading Role'},
            ceremony,
            organization,
          },
          {
            uid: 'b',
            isWinner: false,
            category: {name: 'Best Film Editing'},
            ceremony,
            organization,
          },
          {
            uid: 'c',
            isWinner: true,
            person: {uid: 'p2', name: '助演の人'},
            category: {name: 'Actor in a Supporting Role'},
            ceremony,
            organization,
          },
          {
            uid: 'd',
            isWinner: true,
            category: {name: 'Best Picture'},
            ceremony,
            organization,
          },
        ]}
      />,
    );
    const labels = screen
      .getAllByText(/^(Actor in a|Best )/)
      .map(element => element.textContent);
    expect(labels).toEqual([
      'Best Picture',
      'Actor in a Supporting Role助演の人',
      'Best Film Editing',
      'Actor in a Leading Role主演の人',
    ]);
  });

  it('組織ヘッダとカテゴリ行を描画する', () => {
    render(<AwardTree nominations={noms} />);
    expect(screen.getByText(/SNA|Some New Award/)).toBeInTheDocument();
    expect(screen.getByText('Best Actor')).toBeInTheDocument();
  });

  it('受賞とノミネートのバッジを出す', () => {
    render(<AwardTree nominations={noms} />);
    expect(screen.getByText('受賞')).toBeInTheDocument();
    expect(screen.getByText('ノミネート')).toBeInTheDocument();
  });

  it('リスト型の賞（年別ページの無い賞ページ）は選出と出す', () => {
    render(
      <AwardTree
        nominations={[
          {
            uid: 'n9',
            isWinner: false,
            category: {name: 'Selected Films'},
            ceremony: {uid: 'c9', year: 2025},
            organization: {
              uid: 'o9',
              name: 'POPEYE',
              slug: 'popeye-21st-century',
              hasYearPages: false,
            },
          },
        ]}
      />,
    );
    expect(screen.getByText('選出')).toBeInTheDocument();
    expect(screen.queryByText('ノミネート')).not.toBeInTheDocument();
  });

  it('nominations 空なら何も描画しない', () => {
    const {container} = render(<AwardTree nominations={[]} />);
    expect(container.firstChild).toBeNull();
  });

  it('年別ページを持つ組織のヘッダは /awards/:slug/:year へリンクする', () => {
    render(<AwardTree nominations={noms} />);
    expect(screen.getByRole('link', {name: /SNA · 1995/})).toHaveAttribute(
      'href',
      '/awards/some-new-award/1995',
    );
  });

  it('年別ページを持つ賞の部門名は、その部門の賞ページへリンクする', () => {
    render(<AwardTree nominations={noms} />);
    expect(screen.getByRole('link', {name: 'Best Actor'})).toHaveAttribute(
      'href',
      '/awards/some-new-award',
    );
  });

  it('年別ページがない賞の部門名はリンクしない（ヘッダが同じ賞ページへリンクする）', () => {
    render(
      <AwardTree
        nominations={[
          {
            uid: 'n4',
            isWinner: false,
            category: {name: 'Top 100'},
            ceremony: {uid: 'c3', year: 2022},
            organization: {
              uid: 'o3',
              name: 'Variety',
              slug: 'variety-top-100',
              hasYearPages: false,
            },
          },
        ]}
      />,
    );
    expect(
      screen.queryByRole('link', {name: 'Top 100'}),
    ).not.toBeInTheDocument();
  });

  it('年別ページがない組織のヘッダは /awards/:slug へリンクする', () => {
    render(
      <AwardTree
        nominations={[
          {
            uid: 'n4',
            isWinner: false,
            category: {name: 'Top 100'},
            ceremony: {uid: 'c3', year: 2022},
            organization: {
              uid: 'o3',
              name: 'Variety',
              slug: 'variety-top-100',
              hasYearPages: false,
            },
          },
        ]}
      />,
    );
    expect(screen.getByRole('link', {name: /Variety · 2022/})).toHaveAttribute(
      'href',
      '/awards/variety-top-100',
    );
  });

  it('日本語の表示名があれば組織ヘッダに使う', () => {
    render(<AwardTree nominations={japaneseNoms} />);
    expect(
      screen.getByRole('link', {name: /キネマ旬報 · 1950/}),
    ).toBeInTheDocument();
  });

  it('日本語の表示名があればカテゴリ行に使う', () => {
    render(<AwardTree nominations={japaneseNoms} />);
    expect(screen.getByText('日本映画ベスト・テン')).toBeInTheDocument();
  });

  it('順位があれば表示する', () => {
    render(<AwardTree nominations={japaneseNoms} />);
    expect(screen.getByText('5位')).toBeInTheDocument();
  });

  it('ベスト・テンの順位はノミネートでなく選出と出す', () => {
    render(<AwardTree nominations={japaneseNoms} />);
    expect(screen.getByText('選出')).toBeInTheDocument();
    expect(screen.queryByText('ノミネート')).not.toBeInTheDocument();
  });

  it('slugがない組織のヘッダはリンクしない', () => {
    render(
      <AwardTree
        nominations={[
          {
            uid: 'n3',
            isWinner: false,
            category: {name: 'Some Prize'},
            ceremony: {uid: 'c2', year: 2000},
            organization: {uid: 'o2', name: 'Unknown Org'},
          },
        ]}
      />,
    );
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  it('個人賞の部門名は、その部門の個人賞のページへリンクする', () => {
    render(
      <AwardTree
        nominations={[
          {
            uid: 'n7',
            isWinner: false,
            category: {
              name: '主演男優賞',
              awardPageSlug: 'blue-ribbon-lead-actor',
            },
            person: {uid: 'person-ogata', name: '緒形拳'},
            ceremony: {uid: 'c6', year: 1983},
            organization: {uid: 'o6', name: 'Blue Ribbon Awards'},
          },
        ]}
      />,
    );
    expect(screen.getByRole('link', {name: '主演男優賞'})).toHaveAttribute(
      'href',
      '/awards/blue-ribbon-lead-actor',
    );
  });

  it('先頭の行が賞ページを持たない部門でも、同じ回に賞ページを持つ部門があればヘッダをリンクする', () => {
    const ceremony = {uid: 'c7', year: 2004};
    render(
      <AwardTree
        nominations={[
          {
            uid: 'n8',
            isWinner: false,
            category: {
              name: '主演男優賞',
              awardPageSlug: 'japan-academy-lead-actor',
            },
            person: {uid: 'person-nakai', name: '中井貴一'},
            ceremony,
            organization: {
              uid: 'o7',
              name: 'Japan Academy Awards',
              displayName: '日本アカデミー賞',
              hasYearPages: false,
            },
          },
          {
            uid: 'n9',
            isWinner: false,
            category: {name: '優秀作品賞'},
            ceremony,
            organization: {
              uid: 'o7',
              name: 'Japan Academy Awards',
              displayName: '日本アカデミー賞',
              slug: 'japan-academy-best-picture',
              hasYearPages: true,
            },
          },
        ]}
      />,
    );
    expect(
      screen.getByRole('link', {name: /日本アカデミー賞 · 2004/}),
    ).toHaveAttribute('href', '/awards/japan-academy-best-picture/2004');
  });

  it('個人賞は受賞者名を出す', () => {
    render(
      <AwardTree
        nominations={[
          {
            uid: 'n6',
            isWinner: true,
            category: {name: '監督賞'},
            person: {uid: 'person-lee', name: '李相日'},
            ceremony: {uid: 'c5', year: 2026},
            organization: {uid: 'o5', name: 'Japan Academy Awards'},
          },
        ]}
      />,
    );
    expect(screen.getByRole('link', {name: '李相日'})).toHaveAttribute(
      'href',
      '/people/person-lee',
    );
  });
});
