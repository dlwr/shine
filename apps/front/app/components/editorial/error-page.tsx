import {Masthead} from './masthead';
import {SiteFooter} from './site-footer';

const COPY = {
  ja: {
    notFoundTitle: 'ページが見つかりません',
    notFoundLead:
      'お探しのページは移動したか、削除された可能性があります。映画は題名や人物名で探せます。',
    errorTitle: 'エラーが発生しました',
    errorLead:
      'ページを表示できませんでした。時間をおいてもう一度開いてみてください。',
    searchLabel: '題名・人物名・映画賞の名前',
    searchButton: '検索',
    home: 'トップページへ',
  },
  en: {
    notFoundTitle: 'Page not found',
    notFoundLead:
      'The page may have moved or been removed. You can search films by title or person.',
    errorTitle: 'Something went wrong',
    errorLead: 'This page could not be shown. Please try again later.',
    searchLabel: 'Title, person or award',
    searchButton: 'Search',
    home: 'Back to home',
  },
} as const;

const LINK_CLASS =
  'inline-block font-label text-xs font-bold border border-ink px-3 py-1.5 no-underline text-ink';

export function ErrorPage({
  status,
  locale = 'ja',
  stack,
}: {
  status?: number;
  locale?: string;
  stack?: string;
}) {
  const copy = locale === 'en' ? COPY.en : COPY.ja;
  const isNotFound = status === 404;
  const title = isNotFound ? copy.notFoundTitle : copy.errorTitle;

  return (
    <div className="min-h-screen bg-paper text-ink">
      <title>{`${title} | SHINE`}</title>
      <meta name="robots" content="noindex" />
      <div className="max-w-4xl mx-auto px-4 py-8">
        <Masthead locale={locale} />
        <h1 className="font-display font-bold text-2xl md:text-3xl mb-3">
          {title}
        </h1>
        <p className="text-sm leading-relaxed mb-5">
          {isNotFound ? copy.notFoundLead : copy.errorLead}
        </p>
        <form
          action="/search"
          method="get"
          role="search"
          className="flex flex-wrap gap-2 mb-4">
          <input
            type="search"
            name="q"
            aria-label={copy.searchLabel}
            placeholder={copy.searchLabel}
            className="min-w-0 flex-1 border border-ink bg-surface px-3 py-1.5 text-sm text-ink"
          />
          <button type="submit" className={LINK_CLASS}>
            {copy.searchButton}
          </button>
        </form>
        <a href="/" className={LINK_CLASS}>
          {copy.home}
        </a>
        {stack && (
          <pre className="mt-6 w-full p-4 overflow-x-auto text-xs">
            <code>{stack}</code>
          </pre>
        )}
        <SiteFooter locale={locale} />
      </div>
    </div>
  );
}
