# SORAnarabi

X（旧Twitter）を、Discordのような画面でカラムを横に並べて読むための、個人用のブラウザ拡張機能です（Chrome / Edge）。

## インストール・アップデート（Windows）

1. [最新リリース](https://github.com/sora2424/SORAnarabi/releases/latest) から **SORAnarabi_setup.bat** をダウンロード
2. ダブルクリック（最新版を自動でダウンロードして、拡張機能ページを開きます）
3. 初回だけ：「デベロッパー モード」をオン →「パッケージ化されていない拡張機能を読み込む」→ 場所の欄で Ctrl+V → フォルダーの選択

絵付きの手順は [導入ガイド（PDF）](https://github.com/sora2424/SORAnarabi/releases/latest/download/SORAnarabi_guide.pdf) を見てください。

アップデートは、同じ bat をもう一度ダブルクリック → 拡張機能ページで SORAnarabi の ↻ を押すだけです。新しい版が出ると、アプリの左下にお知らせが出ます。

Mac の場合は、リリースから `SORAnarabi-extension.zip` をダウンロード・展開して、そのフォルダを読み込んでください。

## できること

- ワークスペースごとにカラムをまとめて切り替え（アカウントごとに分けられます）
- カラム：ホーム（最新順）、おすすめ、通知、メンション、ブックマーク、リスト、検索、ユーザー、ハッシュタグ、バズ（いいね数で話題の投稿）
- カラムごとの自動更新オン／オフ
- 広告（プロモーション）を表示しない
- いいね・リポスト・ブックマークの状態が色で一目で分かる
- 動画の音量は全動画で共通
- ダーク／ライト／OSに合わせる、アクセント色、文字の大きさ、カラム幅
- 投稿・返信（文字のみ）

## 安全について

- パスワードを SORAnarabi に入力することはありません。ブラウザで x.com にログインしている状態をそのまま使います。
- 通信先は x.com、abs.twimg.com（Xの公式ファイル）、api.github.com（新しい版があるかの確認だけ）です。外部のサーバーはありません。
- 設定はブラウザの中（chrome.storage.local）にだけ保存します。

## 注意

- Xの公開されていない内部APIを使っています。Xの仕様変更で動かなくなることがあります。
- 非公式クライアントの利用は、Xの規約上アカウントが制限される可能性がゼロではありません。自己責任で使ってください。
- X Corp. や TweetDeck とは関係ありません。

## フォルダ構成

- `extension/` 拡張機能の本体
- `installer/SORAnarabi_setup.bat` インストール／アップデート用（Windows）
- `docs/` 導入ガイド
- `dev/` 開発用（Xにつながずに画面を確認するための模擬データ）

`extension/content/xclient.js` は MIT ライセンスのコードを移植したものです。詳しくは [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) を見てください。
