# gait_kinematics
動画から歩行の運動学的指標を計測するアプリの管理用リポジトリ。

| フォルダー | 内容 |
|---|---|
| `ankle/` | 足関節 蹴り出し計測（シール4点）。`ankle-gait.html` はPC用で、ダウンロードしてEdge / Chromeで開く。`src/` がソース |
| `docs/ankle/` | iPad用の公開版（GitHub Pages で配信）。`ankle/build.py` で作る |

## 注意
- **動画、計測結果、IDと氏名の対応表など、計測データは登録しない。** `.gitignore` で主な形式を除外している
- アプリはすべて端末の中で処理し、動画を外部に送らない
- 試作版。診断には使えない

## 更新のしかた
1. `ankle/src/` を編集する
2. `cd ankle && npm i mp4box esbuild && python build.py`（`ankle-gait.html` と `../docs/ankle/` を作り直す）
3. ブランチを作り、プルリクエストで main にマージする
