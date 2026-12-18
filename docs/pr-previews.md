# PR の動作確認環境

同一リポジトリから `main` への PR は、`pull_request` の CI で PR の head をビルドする。**リポジトリ所有者が `preview` ラベルを付けると**、その時点の head の CI 成功を待ち、成果物から Web と API の Workers Preview を公開する。Tailos が生成した PR も同じ手順で公開できる。公開ジョブは `main` のデプロイ手順で成果物をアップロードする。Web の Access チャレンジと API の疎通・GitHub ログインの開始を確認したあと、PR コメントに Web URL と公開した SHA を表示する。

PR #123 の Web URL は `https://pr-123.preview.tailos.app`。ブラウザーと SSR は `/api/v1` を使い、Web は対応する API の `workers.dev` デプロイ固有 URL へ転送する。Worker から Preview のカスタムドメインに転送すると Cloudflare で 1053 が返るため、この経路を使う。本番の Service Binding は本番の API を指すため、Preview には設定しない。Cookie は Web ホスト限定の `__Host-tailos-preview.session_token` で、署名鍵も PR ごとに異なる。 [Cloudflare Issue #119](https://github.com/cloudflare/developer-platform/issues/119)

## 初回設定

1. [本番の Cloudflare Access 設定](deploy.md#cloudflare-access-の設定)を済ませる。Preview 用に **Self-hosted** のアプリケーションを追加し、`*.preview.tailos.app` をパス指定なしで保護する。本番と同じメール条件を指定し、Preview 専用の AUD を取得する。親ドメインにも Web のルートを割り当てる場合は、`preview.tailos.app` を同じアプリケーションの保護対象に加える。
2. Cloudflare に親 Worker `tailos-preview-web` と `tailos-preview-api`、Preview 用の D1 `tailos-preview` と非公開 R2 `tailos-preview-run-artifacts` を用意する。共有リソースにはテストデータを使う。Cloudflare アカウントに `workers.dev` のサブドメインを用意する。
3. GitHub に Preview 専用 OAuth App を登録する。コールバック `https://preview.tailos.app/api/v1/auth/callback/github` で **wildcard matching** を使う場合は、GitHub の照合対象となるホストとパスが管理下にあることを確認する。各 PR は自身の Web URL の同じパスに戻る。 [GitHub の照合仕様](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/authorizing-oauth-apps#redirect-urls)
4. GitHub Actions の Environment `preview` を作り、デプロイ元を `main` に制限する。次の変数と Secret を登録する。公開・削除用トークンには Worker の編集と、共有リソースの照合に必要な D1・R2 の読み取りを付与する。Worker 権限は可能な範囲で Preview 用の 2 つの親 Worker に限定する。セットアップ用トークンには Worker の編集、`tailos.app` ゾーンの Workers Routes Write、D1 Write を付与する。各トークンは対応するジョブでのみ使い、PR のビルドや Worker の実行環境には渡さない。現在は本番と Preview が同じ Cloudflare アカウントにあるため、アカウント全体を対象にする権限は本番リソースにも及ぶ。 [Cloudflare Workers の権限範囲](https://developers.cloudflare.com/workers/authorization/workers/)
5. **Actions → Set up PR Preview resources → Run workflow** で `main` を選んで実行する。Web の親 Worker に `preview.tailos.app` を **Preview only** で割り当てる。API の親 Worker は `workers.dev` の Preview URLs を有効にし、通常の `workers.dev` URL を無効にする。最後に共有 D1 に `main` の migration を適用し、ログイン済みの確認者にサンプルを投入する。初回公開時に固定 URL と API のデプロイ固有 URL の両方で DNS と TLS を確認する。 [Cloudflare の Preview ドメイン設定](https://developers.cloudflare.com/workers/previews/custom-domains/)
6. リポジトリに `preview` ラベルを用意し、リポジトリ変数 `TAILOS_PREVIEW_ENABLED=true` を登録する。設定前に開いた PR は、Preview のビルドを含む `main` を取り込んで CI を実行してから、リポジトリ所有者がラベルを付ける。

| 種別 | 設定名 | 内容 |
| --- | --- | --- |
| リポジトリ変数 | `TAILOS_PREVIEW_ENABLED` | 設定完了後に `true` |
| Environment 変数 | `TAILOS_PREVIEW_CLOUDFLARE_ACCOUNT_ID` | Preview 用 Cloudflare アカウント ID |
| Environment 変数 | `TAILOS_PREVIEW_D1_DATABASE_ID` | `tailos-preview` の UUID |
| Environment 変数 | `TAILOS_PREVIEW_GITHUB_OAUTH_CLIENT_ID` | Preview 用 OAuth App の Client ID |
| Environment 変数 | `TAILOS_PREVIEW_ACCESS_AUD` | Preview Web 専用 Access アプリケーションの AUD |
| Environment Secret | `TAILOS_PREVIEW_CLOUDFLARE_API_TOKEN` | Preview 用 Cloudflare API トークン |
| Environment Secret | `TAILOS_PREVIEW_SETUP_CLOUDFLARE_API_TOKEN` | Preview URL の設定と共有 D1 の migration・シード用 Cloudflare API トークン |
| Environment Secret | `TAILOS_PREVIEW_GITHUB_OAUTH_CLIENT_SECRET` | Preview 用 OAuth App の Client Secret |
| Environment Secret | `TAILOS_PREVIEW_AUTH_SECRET` | 32 文字以上の乱数。例として `openssl rand -base64 32` |

## リポジトリ選択用の GitHub App

Project のリポジトリ選択を Preview で検証する場合は、Preview 専用の GitHub App を用意する。ログインには引き続き初回設定の Preview 専用 OAuth App を使う。

1. GitHub の **Settings → Developer settings → GitHub Apps → New GitHub App** で App を作成する。**Homepage URL** には Tailos リポジトリの URL を入力する。**Webhook → Active** をオフにし、**Where can this GitHub App be installed?** は **Only on this account** を選ぶ。リポジトリ権限は **Metadata: Read-only** のみを使い、Callback URL と Webhook URL は空欄にする。 [GitHub App の作成](https://docs.github.com/en/apps/creating-github-apps/registering-a-github-app/registering-a-github-app)
2. App の管理画面の **General** で数値の **App ID** を控え、**Private keys → Generate a private key** で PEM を取得する。**Install App** から自分のアカウントにインストールし、**Only select repositories** で検証用リポジトリだけを選ぶ。 [秘密鍵の生成](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/managing-private-keys-for-github-apps) · [App のインストール](https://docs.github.com/en/apps/using-github-apps/installing-your-own-github-app)
3. Tailos リポジトリの **Settings → Environments → preview** に次の二つを登録する。 [GitHub Actions の Environment](https://docs.github.com/en/actions/how-tos/managing-workflow-runs-and-deployments/managing-environments-for-deployment)

   | 種別 | 設定名 | 内容 |
   | --- | --- | --- |
   | Environment variable | `TAILOS_PREVIEW_GH_APP_ID` | Preview 専用 GitHub App の数値の App ID |
   | Environment secret | `TAILOS_PREVIEW_GH_APP_PRIVATE_KEY` | ダウンロードした PEM の全文。ヘッダーとフッター、改行を含む |

4. 設定を取り込む変更が `main` に入ったあと、対象 PR の `preview` ラベルを外して付け直す。公開済みの Web Preview にログインし、Project のリポジトリ選択に検証用リポジトリが表示されることを確認する。

両方が空なら Preview は従来どおり公開され、リポジトリ選択は未設定時のエラーを返す。片方だけ設定されている場合は公開前に設定エラーを返す。公開される Worker のうち秘密鍵が渡るのは、所有者が `preview` ラベルで承認した head の API Worker だけなので、テスト用リポジトリに限定した App を使う。App の利用を終了するときは Environment から両方の設定を削除し、公開済みのデプロイでも鍵が使えなくなるよう GitHub App 側で秘密鍵を失効させる。

## 動作確認用のサンプル

1. PR コメントの Web URL を開き、Access と GitHub ログインを完了する。初回ログインで共有 D1 にアカウントが登録される。まだ誰もログインしていない場合、セットアップはサンプルを作らずに完了する。
2. **Actions → Set up PR Preview resources → Run workflow** で `main` を選ぶ。指定した UUID が `tailos-preview` を指すことを照合し、migration の成功後に登録済みの各 GitHub ユーザーを所有者としてサンプルを投入する。認証用のユーザーや Cookie は作成しない。新しい確認者が初めてログインしたら再実行する。
3. 画面を再読み込みし、Project 一覧から **Preview project** を開く。Routine **Review a sample issue** が無効であること、Session 一覧から **Release checklist** を開くと質問と回答、成功済みの Run が確認できることを確認する。
4. 再実行しても同じサンプルは重複せず、変更した名前や別 PR で作ったデータは残る。各 PR は同じデータを参照する。下記の CLI による migration だけではサンプルは投入されない。

## 共有 D1 のスキーマ

共有 D1 への適用には **Set up PR Preview resources** を `main` から手動実行する。再実行時は設定済みの Preview URL を維持し、未適用の migration を適用する。公開済み Preview とのスキーマ互換性は実行前に確認する。

CLI で手動適用する場合は、Preview 用リソースがある Cloudflare アカウントを指定し、`main` の checkout に D1 用の一時設定を用意する。次のファイルは `apps/api` に作り、利用後に削除する。

```json
{
  "d1_databases": [
    {
      "binding": "DB",
      "database_name": "tailos-preview",
      "database_id": "PREVIEW-DATABASE-UUID",
      "migrations_dir": "migrations"
    }
  ]
}
```

```sh
pnpm --dir apps/api exec wrangler d1 migrations apply DB --remote --config wrangler.preview-db.local.jsonc
```

Preview を消しても D1 の行と R2 のオブジェクトは残る。

## migration を伴う機能の確認

機能 PR の Preview に新しい D1 スキーマが必要な場合は、スキーマ変更と機能実装を別の PR にする。共有 D1 は公開済みの別の Preview も使うため、`preview` ラベルによる公開時には PR 固有の migration を適用しない。

1. 新しいテーブルや NULL を許容する列の追加など、稼働中の本番と公開済み Preview のコードが引き続き動く migration を先行 PR にして `main` にマージする。
2. `main` の migration が本番 D1 と Preview 用の共有 D1 に適用されたことを確認する。本番 D1 には通常の Deploy で適用し、Preview 用 D1 には [共有 D1 のスキーマ](#共有-d1-のスキーマ) の手順で適用する。
3. 機能 PR に最新の `main` を取り込み、リポジトリ所有者が `preview` ラベルを付けて動作確認する。機能 PR は先にドラフトで作成できる。

列の削除や改名が必要なら、追加した列への切り替えを先に済ませる。旧列を参照する本番コードと公開済み Preview がなくなったことを確認してから、別の migration で旧列を削除する。

## 確認と削除

- 新しいコミットを公開するには、その差分を確認して `preview` ラベルを付け直す。公開待ちの間に push またはラベルの取り外しがあれば、その公開は進まない。CI が失敗した場合や成果物の期限が切れた場合は、CI を再実行して成功後にラベルを付け直す。ラベルを外す操作は公開済みの Preview を削除しない。
- CI は未認証の Web へのアクセスが Access に転送されることと、専用プロキシ資格情報を使った API の応答・GitHub OAuth のリダイレクトを確認する。PR コメントのリンクを開き、Access と GitHub のログインを完了して画面をリロードする。別 PR の URL でも個別にログインできることを確認する。
- close・merge 後は `pr-<番号>` の Web と API を削除する。削除ジョブが失敗した場合は、次の日次実行か **Actions → Preview → Run workflow** で再照合できる。照合は Cloudflare に残る Preview を列挙し、GitHub 上で閉じた PR に対応する分だけを削除する。
- Runner、GitHub App Webhook、Cron はこの環境の確認対象外。稼働中の別 PR や共有 D1・R2 に影響がないことは、2 本のテスト PR で確認する。
