# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

SHINE is a comprehensive movie database project designed to be the world's most organized movie database. It collects and organizes movie information, awards, nominations, and multilingual translations. The project is built on Cloudflare Workers with Cloudflare D1 (`shine-main`, moved from Turso on 2026-09-25).

## 価値と北極星（2026-12-01 に変更）

SHINE の価値は 3 つ。(1) 観たいときに観る映画が自動で決まる、(2) 同じ映画を同じ月に観る人がいる共時性、(3) 知られていない映画が個人とコミュニティに再発見される。北極星は優先度を付ける物差しの 1 つで、北極星に効かないことを候補から外す理由にしない

- **北極星**: 今月の1本に他人が付けたリンクの数（月）。共時性そのものを数える。2026-01〜12 の 12 か月とも 0 で、当面 0 のままになる前提で行き先として置く。日々の優先度は下の 2 本の KPI で付ける
- **なぜ戻したか**: 2026-10-27 に回遊を北極星にしたが、回遊は途中の指標で目的（共時性）ではない。北極星を目的に戻し、手前を 2 本の KPI で追う形にした（2026-12-01 に本人と決めた）
- **KPI 1 回遊**: 外から来た人がサイト内で次のページを開いた回数（週）。Cloudflare Web Analytics で国=Japan・bot と `/admin` を除き、リファラが shine-film.com の PV を数える。admin にログインしたことのある端末は beacon を読み込まないので本人は載らない（`lib/web-analytics.ts`）。OS の分からない閲覧（`userAgentOS` が Unknown）は自動操作のブラウザとみて KPI から除く（2026-11-24〜25 に 1 時間で 25 ページ開くセッションが 2 つあり、回遊 58 のうち 40 を占めていた）。基準は 2026-10-27 の週で約 10、2026-12-01 の週で 18。目標は 2026-12 末に週 30
- **KPI 2 検索流入**: 検索エンジンからの訪問（週、日本）。リファラが Google・Bing・DuckDuckGo・Yahoo! 検索の訪問を数え、Google は内訳で見る（`web-analytics.ts` の `GOOGLE_HOST`・`OTHER_SEARCH_HOST`）。基準は 2026-12-01 の週で 31（Bing 30・DuckDuckGo 1、Google 0）、目標は 2027-03 末に週 60（賞シーズンに倍、という仮置き）。Google は Search Console でも月 1 回見る
- **3 本目を始める線**: 2 本の KPI はどちらも人を連れてくる・留める側で、リンクを書いてもらう所には触らない。外からの訪問が週 100 を超えたら「来た人を参加（リンク・観た）に変える」施策を始める。それまで今月の1本の仕組み（ホームの帯・bot の月替わり枠・関連リンク欄）は残すだけにする
- **数え方**: `pnpm scrapers north-star-report`（北極星と KPI を出す。毎週月曜に GitHub Actions が Discord へ投稿する。survey にも出る）。他人のリンクは、URL が `https://scrapbox.io/yuta25/` で始まる投稿を本人、ループバック IP をテストとして除き、前月20日の予告（00:00 JST）以降の分を数える
- **動かす施策**: 回遊は、検索の着地先（人物・賞・映画ページ）から次の1本へ進む導線と、二本立てのような回遊したくなる切り口。検索流入は、賞ページを厚くすることと、Google 向けの索引を絞ること（下の「Google 向けの索引」。2026-11-30 から最優先で、判定は 2027-03 末）
- **北極星の外でもやる**: 価値 (1)(3) に効く機能（再発見の切り口・一覧・おすすめ）、見た目と体験の刷新、それ以外の作って面白いもの
- **保守**: 賞シーズンの速報と誤紐付けの修正。新しい賞は足さない
- **保留**: オープンデータ公開・技術記事（MCP の公開についての記事も出さない。2026-12-02 に本人が決めた）、視聴可否の全件バックフィル（選出作は cron が再抽選済み）、`/watched` の称号・ベストテン全体、月ごとの専用ページ
- **やらない**: インデックス促進・ページの量産・title の一斉変更（2026-07〜08 に出し切った。2026-09-04 からの Google の落ち込みは量産した薄いページへのサイト単位の品質評価。2026-11-30 から、索引を絞る・賞ページを厚くする・運営者とデータの出どころを書く、の 3 つに限って Google 向けの施策を解いた）、`/search` の robots の Disallow を外す、サービス名のリブランド（#420 で見送り）、邦題・ポスターの補完（天井）、TMDb への邦題・あらすじの一括投稿、TMDb キャストの上限（上位 10 名）を上げる、admin 認証の httpOnly Cookie 化、availability-check の定刻実行
- **索引の線**: 映画は「受賞が 1 件以上ある」（2026-11-30 に本人の判断で絞った。Bing でも映画ページへの検索流入は週 1 訪問で、索引に置く意味が薄かった。約 5,800 → 3,200 本）、人物は「個人賞のノミネートがある」だけを索引に入れ、それ以外は `noindex, follow` で sitemap から外す。映画の線は API の `movies-service.ts` の `worthIndexing` だけにあり、front の `movie-detail-meta.ts` は応答の `worthIndexing` を読む。人物の線は API（`people-ranking.ts`）と front（`person-detail-meta.ts`）の 2 か所にあるので、変えるときは両方
- **Google 向けの索引（2026-11-30 に本人と決めた）**: 上の線で索引に入る映画・人物ページにも `<meta name="googlebot" content="noindex, follow">` を付け、Google にだけ見せない（`GOOGLE_NOINDEX_FOLLOW`）。Google の索引を賞ページ・年ページ・`/years` に絞ってサイト単位の品質評価を戻すのが狙いで、Bing は人物ページが入口なのでそのまま見せる。sitemap は分けていない。賞の年ページ（`/awards/:slug/:year`）は出品作が 3 本以上ある回だけを索引に入れる（`isYearPageWorthIndexing`。1,671 ページのうち受賞作 1 本だけの回が 648 あった）。判定は 2027-03 末に Search Console で見る
- **入口を数えるとき**: RUM（Web Analytics）は国=Japan・bot 除外で、`refererHost`・`userAgentOS`・`date` で割る。`/admin` を開いている端末のセッションは本人なので除く。7 日より前の窓は 10 単位のサンプル推定に落ちる（値が全部 10 の倍数ならサンプル）ので、窓は取得時刻から 7 日以内にして `date` で割って足す

## Agent Ready と MCP（2026-11-19 に本人と合意）

- 北極星の外の「作って面白いもの」枠。目的は「AI で使いやすい映画データベース」として日本語圏の開発者の目に留まること。流入の目標は置かず、見るのは Agent Readiness のスコア（isitagentready.com）と MCP の呼び出し数だけ
- 実体のあるものだけを宣言する。やらない: OAuth 系（`openid-configuration`・`oauth-authorization-server`・`oauth-protected-resource`・`auth.md`）、Web Bot Auth、A2A の Agent Card、commerce（x402 など）、DNS のチェック（`dnsAid`・DNSSEC）、WebMCP、`llms.txt`、`poppy.json`
- MCP は `https://shine-film.com/mcp`（入口 `apps/api/src/routes/mcp.ts`、ツール `mcp-server.ts`、MCP SDK v2 の Streamable HTTP で状態なし）。front は `/mcp` だけを service binding `API` へ転送する。読み取り専用のベストエフォートで、ツールの名前・引数・返す形は予告なく変える（版管理・廃止の予告はしない。Server Card・ツールの説明・`/developers` にそう書いてある）
- 止め方: `apps/api/wrangler.toml` の `MCP_DISABLED` を `"true"` にして `pnpm run api:deploy:prod`（dashboard で変えても次のデプロイで戻る）。rate limit は IP ごとに毎分 60 回だが isolate ごとのメモリなので、実測では 1 つの IP から 4 秒で約 290 回通る
- Markdown 応答は `apps/front/app/lib/markdown-response.ts`（`Accept: text/markdown` の GET を Workers AI の `toMarkdown()` で変換、AI binding は production だけ。`ai` を消せば止まる）。HTML の応答の `Link` に Markdown 版・`/developers`（`service-doc`）・API Catalog を同じファイルで足す
- 発見用の公開物（Server Card は `/mcp/server-card` と `/.well-known/mcp/server-card.json`、`/.well-known/agent-skills/`・`api-catalog`・`ai-catalog.json`）は front の `routes/agent-discovery.ts` が返す。Skill の digest は応答時に `lib/shine-film-mcp-skill.md` から計算する。Server Card の版は `McpServerVersion`（API の `MCP_SERVER_VERSION` の型）で縛ってあり、MCP の版を上げると tsc が落ちる。内部の REST API（`shine-api`）は載せない（公開の契約にしない）
- スキャンの再実行: `POST https://isitagentready.com/api/scan` に `{"url":"https://shine-film.com"}`（コンテンツサイト向けは `"profile":"content"`）。`Link` と Markdown のチェックはトップページだけを見る

## 見た目と設計判断

- **見た目は「名画座の番組表」**（2026-09-28 に本人が選んだ）。既定は臙脂がかった暗い場内で OS 設定に追従しない。明るいテーマは水色の色上質紙に藍。見出し・題名・年は端末の明朝（Web フォントなし）、本文とラベルは端末のゴシック。朱は角印の意匠（ホームの「上映中」、受賞バッジの枠、帯の「今月の1本」）だけで、塗りつぶしには使わない。ラベルは日本語の見出しにし、英大文字・リンク末尾の → は使わない。太枠・ずらし影・等幅は使わない
- 新しい切り口はなるべく既存のページの節として足す（2026-10-28 に本人が「ゴテゴテしてきた」と言った）。Masthead には足さない。取り下げたページ（`/crossings` `/uncrowned` `/people/crossings` `/people/uncrowned` `/daily` `/weekly` `/languages`）は `routes/retired.tsx` が 301 で転送する
- `/years` の軸は授賞式年でなく `movies.year`。`/people` のランキングは `grouping: 'year'` の (組織, 部門) だけを数え、リスト型の賞は数えない
- 人物ページの受賞歴は年でなく作品を行にする（団体ごとに年の基準が違う）。日替わり選出はノミネーション数で重み付けするので、個人賞は除く
- workers.dev の Rate Limiting binding はこの account では上限が効かない（2026-09-25 に確認）。実際に効いているのは isolate ごとのメモリの Map と、ログインの失敗回数だけ
- オーナーは SNS の運用が苦手と言っている。アカウントを育てる系の施策は、こちらから具体案を出す

## 進め方

- 迷ったら止まって質問せず、仮定を置いて最後まで進め、置いた仮定を最終報告に短く並べる。確認を取るのは不可逆な操作だけ
- 完了はコミット（意味単位で分割）→ push → PR → CI が落ちたら直して push し直す、まで。CI が緑の自作の PR は確認なしでマージしてよい（main へのマージで本番に自動デプロイされる。dev 環境は使わない）
- ターンを終えるのは「完了した」「自分では進められない」「不可逆操作の確認が要る」のどれかだけ。「次は〜します」と書いて終えない、「続けますか？」と聞かない
- 本人名義で外に出るもの（SNS の投稿・リプライ・DM）の送信ボタンは押さない。文面を整えて投稿画面に入れるまでで渡す。TMDb へのポスター画像の投稿だけは許可済み
- PR の本文は Summary / Test Plan のような定型にせず、何をしたかを簡潔に書く。コミットメッセージと PR 本文にセッションの URL を付けない
- 実装計画・設計スペックなどの作業ドキュメントはコミットせず `tmp/` に置く
- 名前に `active` を使わない（何の状態かを具体的に名前にする）
- 応答は結論だけ短く。意見を求められたら忖度せず率直に言う
- 「なんかやろう」と言われたら `nanka-yarou` スキル（`.claude/skills/nanka-yarou/`）に従う

## Architecture

Key design patterns:

- Date-seeded movie selection (daily/weekly/monthly) with deterministic hash-based randomization, persisted in `movie_selections`
- Multilingual support through the `translations` table
- Awards / nominations tracking (organizations → ceremonies → categories → nominations)
- Credits (people → movie_credits) from TMDb; `/people/:id` で人物から映画を辿れる
- 個人賞は `nominations.personUid` で人物に紐づく。人物の同定は「その映画のクレジット名との照合」で行い、旧字体・異体字は `common/japanese-name.ts` で寄せる
- UUID primary keys; camelCase in schema mapped to snake_case in the database (`casing: 'snake_case'`)
- Soft delete on movies via `deleted_at` — every movie lookup (API and scrapers) must filter or skip soft-deleted rows
- 「日本で観られるか」の判定は `apps/api/src/services/japan-availability.ts` の 1 か所（source ごとの最新の確認で ok があれば観られる、DISCAS だけ ok は別作品の混入があるので「宅配レンタルのみ（要確認）」、ng があれば観られない、それ以外は未確認）。賞ページ・年別ページの `availabilitySummary` と `/awards/:slug/unavailable` はこれで数える
- 賞ページ（`/awards/:slug`）は「受賞作をいま日本でどこで観られるか」の一覧（2026-11-30 に本人と決めた。Google の AI 要約で代われない、日々変わる情報を主役にする）。受賞作の行に配信サービスを出し、年度制の賞は `?service=netflix` などで絞れる（`lib/award-service-filter.ts`。絞ったページは `noindex, follow` で canonical は元のページ。賞 × サービスの専用ページは量産しない）。個人賞のページは受賞者の対象作にだけ配信サービスを出す（候補の対象作には出さず、絞り込みも無い）。確認日を保つ cron は無く、賞ページが開かれたときに TMDb の確認が 7 日より古い受賞作を応答の後で 20 本まで取り直して、その賞の KV の鍵を消す（`award-availability-refresh.ts`。賞ごとに 10 分に 1 回まで、ng も 7 日で取り直す、失敗は記録しない）。映画ページを開いたときの確認（ok 7 日・ng 90 日、U-NEXT・DISCAS も見る）とは別の経路
- DISCAS は 2026-11-24 から、日本国外の訪問が起こしたアクセスに 403 を返す（判定は Worker の場所でなく訪問者の国に付いてくるので、API を `placement` で東京に置いても通らない。#892 で試して戻した）。API は訪問者の国が JP のときだけ DISCAS を確認する（`buildOnDemandRunners` の `visitorCountry`）。GitHub Actions の `availability-check` は米国から出るので通らない。確認が error のときは前の ok/ng をそのまま使い（`packages/availability/src/checker.ts`）、読む側（`loadLatestResults`・`watchable-availability.ts`）も error で前の結果を隠さない

## Common Commands

```bash
# Quality gates — run before every commit
pnpm lint:fix && pnpm check   # eslint --fix + prettier --write, then lint + tsc build
pnpm run test                 # vitest (node + jsdom projects)
pnpm knip                     # unused files, exports and dependencies (CI runs it; add one-off scripts to knip.json entry)
pnpm run test:api / test:front / test:scrapers / test:database

# Deploy (production only — dev environment is not used)
pnpm run api:deploy:prod
pnpm run front:deploy:prod
pnpm run og:deploy:prod       # OG images worker (shine-og)
```

## Database Schema

Important schema rules:

- All tables use UUID primary keys via `generateUUID()`
- **`translations`**: `resourceType` is an enum of `'movie_title' | 'movie_description'`; `content` holds the raw text (never `"title:..."` prefixed). Composite unique on `(resourceType, resourceUid, languageCode)`. Movie titles live ONLY here, not on `movies`
- `movies.deletedAt` implements soft delete; unique constraints on `imdbId`/`tmdbId` still include deleted rows, so dedup checks must NOT filter them out (skip instead of re-creating)
- **`nominations.personUid`**: 個人賞（監督賞・演技賞）は人物に紐づく。作品賞は `person_uid IS NULL` の部分ユニークインデックス、個人賞は人物を含む部分ユニークインデックスで一意性を担保しているので、作品側のクエリには `person_uid IS NULL` を付ける。作品賞の賞ページは `awardPageDefinitions`、個人賞の賞ページと `/people` のランキングは `personAwardDefinitions` で定義する（`award-definitions.ts` が `award-definitions/` の映画祭・年次賞・リストごとのファイルを結合する。組織の DB 名と日本語名は `award-definitions/organizations.ts` の定数を使う。ロジックは作品賞が `awards-service.ts`、個人賞が `person-awards-service.ts`、両者が使うカテゴリの解決と賞の要約が `award-category-queries.ts`。映画の題名の列は `movie-title-columns.ts` の `movieTitleColumns()`（ja と既定の 2 列）と `localizedMovieTitle(locale)`（ロケール→既定→en の 1 列）を使う）。`/years` は `awardPageNominations()` で作品賞に絞ること。映画祭のグランプリ・審査員賞は `subAward: true` で定義し、この集計からは除く（`findTopAwardPageDefinition`）
- **`people` / `movie_credits`**: 監督・出演者。`people.tmdbId` と `movie_credits.creditId`（TMDbの`credit_id`）が一意キー。日本人は `people.name` が日本語表記、外国人は `translations` の `person_name` に日本語名が入る二系統なので、表示・検索は両方を見る
- Schema fields are camelCase (`createdAt`) but map to snake_case columns; always reference schema fields in queries, never hardcoded column names
- **索引**: 外部キー列にはその列を先頭にした部分条件なしの索引を必ず置く（`foreign-key-indexes.test.ts` が検査する）。一意索引を `.where(...)` の部分索引に変えるときも先頭列の単独索引を残すこと。部分索引は WHERE の条件を含むクエリにしか使われず、#358 で `nominations.movie_uid` の索引が消えて `searchMovies` が映画ごとに全件走査になり、当時の Turso の読み取りが 600 倍になった
- 映画ごとに評価される相関サブクエリを持つクエリは、`movie-search-query-plan.test.ts` のように `EXPLAIN QUERY PLAN` で CORRELATED の下に SCAN が無いことをテストで固定する。公開の読み取り経路を足したら `public-read-query-plan.test.ts` の `exercises` にも足す（発行された SQL を全部拾って実行計画を検査する。詳細ページは `indexOnly`）。この 2 本はローカルの D1（`createD1TestDatabase`）で EXPLAIN する。本番は `ANALYZE` を流していないので実行計画はスキーマだけで決まり、ローカルの空 D1 と一致する。本番で `ANALYZE` を流すとこの前提が崩れる
- **検索索引**: 人物名（`people.name` と `person_name`）と映画題名（`movie_title`）は FTS5 の `person_search` / `movie_search` に文字 bigram で入り、`people`・`translations` のトリガーが `*_search_entries`（元の行の uid → FTS の rowid）を介して同期する（マイグレーション 0028。スキーマ TS には無い）。名前・題名の一致は `search-terms.ts` を通す（2 文字以上は MATCH、1 文字は LIKE）。FTS5 の UNINDEXED 列での削除は全件走査になるので、トリガーは対応表の索引で rowid を引く形を崩さない。drizzle-kit が `people` / `translations` を作り直すマイグレーション（`__new_*` への複製と DROP TABLE）を出すとトリガーが消えるので、同じマイグレーションで張り直す。`db:push` は使わない

## Environment Configuration

Local development reads `.dev.vars` at the repo root (loaded by `scripts/setup-database-environment.cjs` and `apps/scrapers/src/common/environment.ts`):

- `D1_PROXY_URL` / `D1_PROXY_KEY`（scrapers・手元の API 開発・GitHub Actions は D1 に proxy の worker `shine-database-proxy` 経由で繋ぐ。本番の API は binding `DB`）
- `DATABASE_FILE_URL`（`file:...` を渡すとそのローカルの SQLite を proxy より優先して使う。テストと手元の試し用）
- `ADMIN_PASSWORD`, `JWT_SECRET` (admin auth; JWT expires after 7 days)
- `TMDB_API_KEY`, `TMDB_LEAD_ACCESS_TOKEN`, `OMDB_API_KEY`
- `TURNSTILE_SECRET_KEY` / `PUBLIC_TURNSTILE_SITE_KEY`

Cloudflare Workers: non-secret vars go in `wrangler.jsonc`/`wrangler.toml` `vars`; secrets via `wrangler secret put`. React Router v7 reads env via loader context (`resolveApiUrl(context)` in `apps/front/app/lib/api.ts`).

## API Design

- Edge caching via `EdgeCache` (`apps/api/src/utils/cache.ts`, KV only: `new EdgeCache(c.env.CACHE_KV)`): cache keys include locale; writes use `set()`, reads use `get()`. After movie mutations call `invalidateMovieCaches()`. 映画詳細（`GET /movies/:id`）は KV に載せず D1 から返す（冷えた KV の読みが APAC の D1 より遅いため）
- 取り込みでしか変わらない 7 日 TTL の経路は `readThroughCache`（`apps/api/src/utils/read-through-cache.ts`）で読む。期限を過ぎた値はそのまま返して応答の後で作り直し（`X-Cache-Status: STALE`）、KV には TTL より 30 日長く残す。ルートの外（`QuizService` の出題プール）で使うときは service のコンストラクタに `c` を渡す（無ければ書き込みを待つ）。鍵に利用者入力が入る経路（`/people/search` など）には使わない（鍵空間が入力しだいで膨らむ）。反映を急ぐときは従来どおり鍵を消す
- **キャッシュ鍵の版**は `cache-key-version.test.ts` が固定する。公開経路が KV に書く中身の鍵の並びを `cache-payload-shapes.json` に記録してあり、応答の形が変わったのに鍵の版（`:v9` など）が同じだと落ちる。版を上げたら `UPDATE_CACHE_SHAPES=1 pnpm vitest run --project node apps/api/src/__tests__/cache-key-version.test.ts` で記録し直す（版を上げずに記録だけ更新することはできない）。テストデータ（`public-data-seed.ts`）を変えて形が変わっただけのときは、記録から該当の鍵を消してから記録し直す

## Frontend (React Router v7)

- Admin pages authenticate with a JWT held in localStorage
- API URL resolution: always `resolveApiUrl(context)` from `@/lib/api` — never hand-cast `context.cloudflare`
- Tests: Vitest + React Testing Library, co-located `*.test.tsx`
- **OG 画像**は別 worker `shine-og`（入口 `workers/og.ts`、設定 `wrangler.og.jsonc`、描画は `app/og/`）。front の `workers/app.ts` が `/og/*.png` と `/quiz/poster.png` を service binding `OG` へ転送するので URL は front と同じ。front の起動を軽くするための分離なので、front 側から `app/og/` の描画コードや `workers-og` を import しない（`front-imports.test.ts`）。パスを足すときは `app/og/paths.ts` と `router.ts` の両方に足す。ローカルは `pnpm og:dev`（`pnpm front:dev` では OG 画像は出ない）。`QUIZ_ANSWER_KEY` は API と `shine-og` の secret
- **Masthead のナビ**: 項目は `NAV_LINKS` に足す。ボタンの行は `flex-wrap` 前提で、横並び固定にすると狭い画面で必ずはみ出す（過去2回のデグレ原因）
- **VRT**（`apps/front/vrt/`）: seed を入れたローカル D1 に向けた API と front を時計を 2026-09-15 12:00 JST に固定して起動し、主要ページのスクショ比較（375/1280）と 375px のはみ出し検査（`scrollWidth <= clientWidth`）を回す。PR で front・api・packages を触ると `.github/workflows/vrt.yml` が走る。基準の更新は、push して CI の VRT を落とし `pnpm --filter @shine/front vrt:pull`（CI が落ちたページだけ撮り直して artifact `vrt-snapshots` に置いたものを取ってくる。引数なしで今のブランチの最新の run）。手元で撮るなら `vrt:update`（Docker の Linux で撮る。mac で撮ると字形が変わるので `--update-snapshots` を手元で直に使わない）。手元の mac で回せるのははみ出し検査だけ（`pnpm --filter @shine/front vrt vrt/overflow.spec.ts`）。見るページは `vrt/pages.ts`、VRT だけのデータは `vrt/seed.ts` に足す。`@playwright/test` を上げたら `vrt.yml` の container の版も合わせる

## Code Style and Conventions

- Run `pnpm lint:fix && pnpm check` before every commit
- No comments in code unless explicitly requested
- API URL convention: base URLs without trailing slash, paths start with `/`

## Development Guidelines

- TSエラーとLintエラーを絶対に無視するな
- **Foreign keys / cascading deletes**: most tables lack `onDelete: 'cascade'`. Movie deletion order: article_links → movie_credits → movie_availability_checks → movie_selections → nominations → reference_urls → translations → poster_urls → movies. When adding delete operations, grep the whole schema for FK references first
- **Scrapers**: `apps/scrapers/` 配下を編集する前に `new-scraper` スキルを読む（env読み込み・soft-deleteスキップ・TMDbユーティリティ・Wikipedia重複防止・dry-run・冪等性の必須パターン）。CLI は `pnpm scrapers <command> [options]` の単一エントリ（`apps/scrapers/src/cli.ts`）で、各 `*-cli.ts` は `createCommand()` を export するだけでトップレベルの副作用を持たない（`cli.test.ts` が検査する）。一覧は `pnpm scrapers --help`（用途ごとに分類して出る）。既存データを書き換える・消す修復系（`fix-*`）は既定が dry-run で、書き込むときだけ `--apply` を付ける。本番のデータを確かめるときは `pnpm scrapers sql "<SELECT ...>"`（読み取り専用。一時スクリプトを置かない）
- **Rate limiting / security**: public submission endpoints need rate limiting; external URL fetches must go through `validateExternalUrl()`
- **D1 の制約**: 1 文の bind 変数は 100 個まで（長い IN は `inChunks`、複数行 insert・IN の delete は `runInChunks`、コードの定数は `stringLiteral`）。`transaction()` は使えない（読み取りを先に済ませて書き込みを `runBatch` にまとめる）。async 関数から drizzle のビルダを 1 つ返すと thenable なので実行されてしまう（文は配列で返す）。`IN (SELECT value FROM json_each(?))` は結合の中では索引を使わない
- **D1 の読み取り量**: 課金はスキャン行数で、上限なしで課金される（Workers Paid の込みは月 250 億行、書き込み 5,000 万行）。`pnpm scrapers d1-usage-alert --dry-run` で直近 1 時間・24 時間・月累計を確認でき、GitHub Actions が毎時同じ確認をして Discord に警告する。重いクエリは `pnpm scrapers survey` の D1 の節（直近 24 時間の上位 5 文）か `wrangler d1 insights shine-main`
- **マイグレーション**: `pnpm db:generate` で生成し、`pnpm scrapers database-migrate`（dry-run）→ `--apply` で proxy 経由で流す（`create-migration` スキル）。表を作り直すマイグレーションで D1 は `PRAGMA foreign_keys=OFF` が効かないので `PRAGMA defer_foreign_keys = on` を使う。マイグレーションは D1 に 0 から流せる状態を保つ（`d1-migrations.test.ts` が libsql と同じスキーマになることを検査する。libSQL 独自の `ALTER COLUMN` は使わない）
- **バックアップと移し替え**: `pnpm scrapers database-backup` は D1 を proxy 経由で読んで SQLite ファイルにする（週次の workflow が age で暗号化して artifact に置く）。SQLite ファイルから D1 へは `pnpm scrapers d1-import-sql` で SQL にして `wrangler d1 execute <DB> --remote --file` で流す（空の D1 に。約 1.5 分）
- **Favicon**: `apps/front/public/favicon.svg` is the master; `favicon.ico`（16/32/48）と `apple-touch-icon.png`（180）はそこから `rsvg-convert` → `magick` で焼き直す（`magick <png...> favicon.ico`、PNG は `-strip -define png:compression-level=9` を付けないと倍に膨らむ）。下地の色は `styles/tokens.css` の `--brand` と同じで、ずれると `styles/brand-color.test.ts` が落ちる（OG カードの `og/render/template.ts` も同じテストで縛っている）
- **Testing DB code**: prefer real libsql `file:` databases with `migrate()` over deep drizzle mocks. D1 固有の振る舞い（変数 100 個・transaction 不可）に関わる経路と実行計画のテストは `@shine/database/testing` の `createD1TestDatabase`（wrangler のローカル D1）で通す。ローカル D1 は 1 クエリ約 7ms・起動約 2 秒と libsql よりずっと遅いので、それ以外のテストを D1 に寄せない
