import '@testing-library/jest-dom';
import {render, screen} from '@testing-library/react';
import {describe, expect, it} from 'vitest';
import AboutPage, {meta} from './about';

describe('AboutPage', () => {
  it('運営者を GitHub のアカウントへのリンクで載せる', () => {
    render(<AboutPage />);

    expect(screen.getByRole('link', {name: 'dlwr'})).toHaveAttribute(
      'href',
      'https://github.com/dlwr',
    );
  });

  it('受賞データの出どころを書く', () => {
    render(<AboutPage />);

    expect(
      screen.getByText(/Wikipedia の日本語版・英語版の各賞の記事/),
    ).toBeVisible();
  });

  it('配信情報の提供元を書く', () => {
    render(<AboutPage />);

    expect(screen.getByText(/データ提供 JustWatch/)).toBeVisible();
  });

  it('賞のページの確認を取り直す日数を書く', () => {
    render(<AboutPage />);

    expect(screen.getByText(/確認が 7 日より古い受賞作/)).toBeVisible();
  });

  it('誤りの連絡先を載せる', () => {
    render(<AboutPage />);

    expect(screen.getByRole('link', {name: 'GitHub の issue'})).toHaveAttribute(
      'href',
      'https://github.com/dlwr/shine/issues',
    );
  });

  it('題を付ける', () => {
    expect(meta()).toContainEqual({title: 'SHINE について | SHINE'});
  });
});
