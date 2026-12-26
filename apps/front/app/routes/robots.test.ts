import {describe, expect, it} from 'vitest';
import {loader} from './robots';

const robotsBody = async () => {
  const response = loader();
  return response.text();
};

describe('robots.txt', () => {
  it('sitemapの場所を宣言する', async () => {
    expect(await robotsBody()).toContain(
      'Sitemap: https://shine-film.com/sitemap.xml',
    );
  });

  it('すべてのクローラーにトップ配下を許可する', async () => {
    const body = await robotsBody();

    expect(body).toContain('User-agent: *');
    expect(body).toContain('Allow: /');
  });

  it('管理画面をクロール対象から除外する', async () => {
    expect(await robotsBody()).toContain('Disallow: /admin');
  });

  it('検索結果ページをクロール対象から除外する', async () => {
    expect(await robotsBody()).toContain('Disallow: /search');
  });

  it('映画の距離のページをクロール対象から除外する', async () => {
    expect(await robotsBody()).toContain('Disallow: /connect');
  });

  it('React Routerのマニフェストをクロール対象から除外する', async () => {
    expect(await robotsBody()).toContain('Disallow: /__manifest');
  });

  it('すべてのクローラーに学習・検索・AI の入力への利用を許す Content-Signal を宣言する', async () => {
    const body = await robotsBody();
    const [, group] = body.split('User-agent: *', 2);

    expect(group.split('\n\n', 1)[0]).toContain(
      'Content-Signal: ai-train=yes, search=yes, ai-input=yes',
    );
  });

  it('OG 画像を大量に取りに来るクローラーには OG 画像を除外し、全体の除外も引き継ぐ', async () => {
    const body = await robotsBody();
    const [, rest] = body.split('User-agent: AhrefsBot\n', 2);
    const group = rest.split('\n\n', 1)[0];

    expect(group).toContain('User-agent: ExaSearchBot-Images');
    expect(group).toContain('Disallow: /og/');
    expect(group).toContain('Disallow: /quiz/poster.png');
    for (const path of ['/admin', '/search', '/connect', '/__manifest']) {
      expect(group).toContain(`Disallow: ${path}\n`);
    }
  });

  it('すべてのクローラー向けの群では OG 画像を除外しない', async () => {
    const body = await robotsBody();
    const [, rest] = body.split('User-agent: *', 2);

    expect(rest.split('\n\n', 1)[0]).not.toContain('/og/');
  });

  it('プレーンテキストとして返す', () => {
    expect(loader().headers.get('content-type')).toContain('text/plain');
  });
});
