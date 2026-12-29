import '@testing-library/jest-dom';
import {render, screen} from '@testing-library/react';
import {describe, expect, it} from 'vitest';
import {ErrorPage} from './error-page';

describe('ErrorPage', () => {
  it('404 は日本語の見出しと探し直す導線を出す', () => {
    render(<ErrorPage status={404} />);

    expect(
      screen.getByRole('heading', {level: 1, name: 'ページが見つかりません'}),
    ).toBeVisible();
    expect(screen.getByRole('search')).toHaveAttribute('action', '/search');
    expect(
      screen.getByRole('searchbox', {name: '題名・人物名・映画賞の名前'}),
    ).toHaveAttribute('name', 'q');
    expect(screen.getByRole('link', {name: 'トップページへ'})).toHaveAttribute(
      'href',
      '/',
    );
    expect(document.title).toBe('ページが見つかりません | SHINE');
  });

  it('404 以外はエラーの見出しを出す', () => {
    render(<ErrorPage status={500} />);

    expect(
      screen.getByRole('heading', {level: 1, name: 'エラーが発生しました'}),
    ).toBeVisible();
  });

  it('索引に入れない', () => {
    render(<ErrorPage status={404} />);

    expect(document.querySelector('meta[name="robots"]')).toHaveAttribute(
      'content',
      'noindex',
    );
  });

  it('英語のロケールでは英語で出す', () => {
    render(<ErrorPage status={404} locale="en" />);

    expect(
      screen.getByRole('heading', {level: 1, name: 'Page not found'}),
    ).toBeVisible();
  });
});
