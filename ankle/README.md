# 足関節 蹴り出し計測（試作版）
シール4点を貼った足の動画1本から、足関節の底背屈角度・角速度を計算するブラウザアプリ。`ankle-gait.html` を Edge / Chrome で開くだけで動く（インストール・通信は不要）。

- `src/ankle.js` シールの追跡、角度、蹴り出しの検出、センサー（Foot / Shark CSV）との時刻合わせ
- `src/video.js` MP4 / MOV の各コマの時刻の読み取りとコマの取り出し
- `src/app.js`, `index.html`, `style.css` 画面
- 作り直し：`npm i mp4box esbuild` のあと `python build.py`。PC用 `ankle-gait.html` と、iPad用 `../docs/ankle/`（GitHub Pagesで配信）ができる
- 計算の確認：`node src/test.js <yobi02 の results フォルダー>`

## 定義
- 足関節角度＝下腿（①下腿の上―②外くるぶし）と足部（③かかと―④小指の付け根）のなす角。底屈＋。0°は直角（仮）または立位
- 平滑化＝バターワース2次の往復。往復後に −3 dB が 10 Hz になるよう補正（既存のセンサー解析のガウシアン 10 Hz 相当に合わせた）
- 蹴り出し＝踵が上がり、④が接地中に起こる底屈角速度のピーク（40°/秒以上、角度幅5°以上）
- 接地・踵離れ・離地は③④の速度としきい値による推定。床反力では未検証

同梱ライブラリ：mp4box.js（BSD-3-Clause）
