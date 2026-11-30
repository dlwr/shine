import type {ReactNode} from 'react';
import type {Route} from './+types/about';
import {Masthead} from '@/components/editorial/masthead';
import {SiteFooter} from '@/components/editorial/site-footer';
import {buildSocialMeta} from '@/lib/meta';

const OPERATOR_URL = 'https://github.com/dlwr';
const REPOSITORY_URL = 'https://github.com/dlwr/shine';
const ISSUES_URL = `${REPOSITORY_URL}/issues`;

export function meta(): Route.MetaDescriptors {
  return buildSocialMeta({
    title: 'SHINE について | SHINE',
    description:
      'SHINE を誰が運営しているか、映画賞の受賞データと配信状況をどこから集めてどう確かめているか、誤りを見つけたときの連絡先。',
    path: '/about',
    locale: 'ja',
  });
}

function Section({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <section id={id} className="border-t border-rule pt-4 mt-8">
      <h2 className="font-display font-bold text-xl mb-3">{title}</h2>
      <div className="space-y-3 text-sm leading-relaxed">{children}</div>
    </section>
  );
}

function ExternalLink({href, children}: {href: string; children: ReactNode}) {
  return (
    <a href={href} className="text-ink underline">
      {children}
    </a>
  );
}

export default function AboutPage() {
  return (
    <div className="min-h-screen bg-paper text-ink">
      <div className="max-w-4xl mx-auto px-4 py-8">
        <Masthead locale="ja" />

        <h1 className="font-display font-bold text-2xl md:text-3xl mb-3">
          SHINE について
        </h1>
        <p className="text-sm leading-relaxed">
          SHINE
          は、映画賞の受賞作と名作リストの映画を集めて、いま日本で配信やレンタルで観られるかを一緒に載せているサイトです。毎月
          1 本を選び、同じ月に同じ映画を観る人がいる場所を目指しています。
        </p>

        <Section id="operator" title="運営">
          <p>
            個人が趣味で運営しています。運営者は{' '}
            <ExternalLink href={OPERATOR_URL}>dlwr</ExternalLink>{' '}
            です。いまのところ、広告もアフィリエイトのリンクも載せていません。
          </p>
          <p>
            サイトのソースコードは{' '}
            <ExternalLink href={REPOSITORY_URL}>GitHub</ExternalLink>{' '}
            で公開しています。
          </p>
        </Section>

        <Section id="awards-data" title="受賞・ノミネートのデータ">
          <p>
            映画賞の受賞・ノミネートと映画リストは、主に Wikipedia
            の日本語版・英語版の各賞の記事から取り込んでいます。一部は IMDb
            のページによります。
          </p>
          <p>
            取り込んだあと、歴代受賞作の一覧記事と突き合わせて、抜けと取り違えを点検しています。同じ題名のリメイクや別の作品に結び付いてしまう誤りが起きやすく、残っていることがあります。
          </p>
          <p>
            授賞式の結果は、発表のあとに確かめてから反映します。当日のうちに載るとは限りません。
          </p>
        </Section>

        <Section id="movie-data" title="映画の情報">
          <p>
            題名・あらすじ・ポスター・監督と出演者は TMDb
            から取っています。邦題の一部は Wikidata と Wikipedia
            で補っています。
          </p>
        </Section>

        <Section id="availability" title="日本で観られるかの確認">
          <p>
            TMDb の配信情報（データ提供 JustWatch）と、U-NEXT・TSUTAYA DISCAS
            の検索結果で確かめています。
          </p>
          <p>
            賞のページには、配信状況を確認した日付を載せています。ページが開かれたときに、確認が
            7 日より古い受賞作を取り直します。
          </p>
          <p>
            映画のページは、開かれたときに確かめます。観られると分かった結果は 7
            日、見つからなかった結果は 90 日、そのまま使います。
          </p>
          <p>
            TSUTAYA DISCAS
            だけで見つかった作品は、題名の似た別の作品のことがあるので「宅配レンタルのみ・要確認」と出しています。
          </p>
          <p>
            配信は日々入れ替わるので、表示と実際が食い違うことがあります。観る前に各サービスで確かめてください。
          </p>
        </Section>

        <Section id="contact" title="誤りの連絡">
          <p>
            データの誤りや不具合は{' '}
            <ExternalLink href={ISSUES_URL}>GitHub の issue</ExternalLink>{' '}
            で知らせてください。
          </p>
        </Section>

        <SiteFooter locale="ja" />
      </div>
    </div>
  );
}
