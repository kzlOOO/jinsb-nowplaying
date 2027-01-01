# HomeNowPlaying (jinsb Tweak)

ホーム画面最下部（ドック領域）に Now Playing 風の半透明ブラーカードを表示する `jinsb` 用スクリプト Tweak です（ターゲット: iPhone 17 Pro / iOS 27.2.1）。

## 構成

- `tweaks/HomeNowPlaying/package.json` — Tweak メタデータおよび設定スキーマ (`prefs`)
- `tweaks/HomeNowPlaying/tweak.js` — Tweak 本体（JavaScript / JavaScriptCore）
- `source.json` — 単一ファイル完結型（inline）ソース（`default_source.json` 準拠）
- `repo.json` / `packages/*.json` — 標準ディレクトリ型ソース（SHA-256 検証付き）
- `scripts/build_source.py` — `tweaks/` から `source.json`・`repo.json`・`packages/*.json` を再生成するビルドスクリプト

## jinsb の Sources への追加方法

GitHub（`kzlOOO/jinsb-nowplaying`）へ push 後、jinsb の **Sources** タブで `+` を押し、以下のいずれかの URL を追加してください：

- **Raw URL（`source.json` を直接指定・推奨）**
  ```
  https://raw.githubusercontent.com/kzlOOO/jinsb-nowplaying/main/source.json
  ```
- **GitHub Pages（`repo.json` を自動参照）**
  ```
  https://kzlOOO.github.io/jinsb-nowplaying
  ```

## 再ビルド方法

`tweaks/HomeNowPlaying/tweak.js` または `package.json` を編集した後、以下を実行して配布用 JSON を同期します：

```bash
python3 scripts/build_source.py
```

## Step 1 動作確認（Log タブ）

Inject 後、jinsb の **Log** タブに以下のように出力されます：

- 成功時: `[JS com.kzlooo.homenowplaying] View add SUCCESS (start): parent=SBRootFolderView (matched=SBRootFolderView) cardFrame=[...] parentBounds=[...]`
- 失敗時: `[JS com.kzlooo.homenowplaying] View add FAILED (...): ...`
