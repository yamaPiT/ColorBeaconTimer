# 実装進捗台帳 (Implementation Progress)

Phase 4 の実装状況を、会話の外に残すための台帳である。

- **対象設計書**: `docs/artifacts/SW205_ソフトウェアアーキテクチャ設計書.md`（版数: 5.0、承認済・Major 文書品質刷新・動作維持リベース）
- **対象要求・テスト仕様**: `SW105` v5.0 / `SWP6` v5.0
- **対象実装版**: `extension/` 版数 `4.8.0`（完全無変更・動作維持）
- **最終更新日**: 2026-12-23

## 実装順序の方針

v5.0 は**文書品質刷新・動作維持リベース（Major・自律型）**であり、`extension/`（`manifest.json` `"4.8.0"` 含むプログラム本体・同梱アセット）およびテストコード（`tests/`）は一切変更しない。既存 `UNIT-001`〜`UNIT-011` の実装・動作を維持したまま全回帰テストを実行し、実測結果を `SWP6` v5.0 第5〜6章および `TM101` v5.0 へ同期記録する。

## 進捗表

| UNIT-ID | ユニット名 | 対応要求 | 状態 | 実装ファイル | テスト | 備考 |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| UNIT-001 | 専用ウィンドウ起動 | REQ-001, REQ-002, REQ-003, REQ-004, REQ-005, REQ-006, REQ-007 | 完了（動作維持・無変更） | extension/src/background/window-launcher.js, extension/manifest.json | 全回帰 Pass | `manifest.json` `"4.8.0"`（126文字日英併記）無変更 |
| UNIT-002 | 画面状態遷移 | REQ-001, REQ-003, REQ-005, REQ-007 | 完了（動作維持・無変更） | extension/src/domain/app-state.js | 全回帰 Pass | 凍結・変更なし |
| UNIT-003 | オープニング進行計算 | REQ-001 | 完了（動作維持・無変更） | extension/src/domain/opening-timeline.js | 全回帰 Pass | 凍結・変更なし |
| UNIT-004 | 設定時刻管理 | REQ-002 | 完了（動作維持・無変更） | extension/src/domain/setting-time.js | 全回帰 Pass | 凍結・変更なし |
| UNIT-005 | 残時間と色区分計算 | REQ-004, REQ-005 | 完了（動作維持・無変更） | extension/src/domain/remaining-time.js | 全回帰 Pass | 凍結・変更なし |
| UNIT-006 | 赤色点滅周期計算 | REQ-004 | 完了（動作維持・無変更） | extension/src/domain/blink-interval.js | 全回帰 Pass | 凍結・変更なし |
| UNIT-007 | ピコン音合成 | REQ-004, REQ-005, REQ-006 | 完了（動作維持・無変更） | extension/src/audio/picon-synth.js | 全回帰 Pass | 凍結・変更なし |
| UNIT-008 | 同梱音声ファイル再生 | REQ-001, REQ-005, REQ-006 | 完了（動作維持・無変更） | extension/src/audio/juwacchi-player.js, extension/src/audio/opening-bgm-player.js, extension/assets/audio/gymnopedie1.ogg, extension/assets/audio/cosmic-heartbeat.wav, extension/assets/audio/space-adventure-synth.wav, extension/assets/audio/juwacchi.wav, extension/assets/SOURCES.md | 全回帰 Pass | 凍結・変更なし（3曲＋ジュワッチ音声・`SOURCES.md` 維持） |
| UNIT-009 | 終了ドット飛散計算 | REQ-007 | 完了（動作維持・無変更） | extension/src/domain/ending-dots.js | 全回帰 Pass | 凍結・変更なし |
| UNIT-010 | 画面描画 | REQ-001, REQ-002, REQ-003, REQ-004, REQ-005, REQ-006, REQ-007 | 完了（動作維持・無変更） | extension/src/view/renderer.js, extension/app.html, extension/app.css, extension/store-listing.txt | 全回帰 Pass | 凍結・変更なし |
| UNIT-011 | フレーム制御 | REQ-001, REQ-002, REQ-003, REQ-004, REQ-005, REQ-007 | 完了（動作維持・無変更） | extension/src/app/controller.js, extension/src/app/main.js, extension/src/domain/constants.js | 全回帰 Pass | 凍結・変更なし |

## SWP6テストの実行状況

完了（v5.0 Phase 4 文書品質刷新・動作維持リベース検証、判定: **Pass**、実施日: `2026-12-23`）。
- 実行環境: Windows 11（`10.0.26300`） / Node.js `v22.23.4` / Python `3.15.1` / Playwright Chromium `158.0.8127.18`（`chromium-1254`） / `@playwright/test` `^1.58.2`
- 案件単体テスト（`npm run test:unit`）: **72 / 72 Pass**（fail 0 / skipped 0 / 1771.3ms）
- DADA 共通回帰テスト（`python -m unittest discover -s tests`）: **135 / 135 Pass**（OK / 17.112s）
- Playwright 総合テスト（`npm run test:system`）: **11 / 11 passed**（10.0m、fail 0 / skipped 0）
  - `auto.spec.js:318`（22.6s）、`auto.spec.js:465`（57.3s）、`auto.spec.js:749`（2.1m）、`auto.spec.js:1010`（19.8s）、`auto.spec.js:1085`（1.1m）、`auto.spec.js:1217`（1.1m）、`auto.spec.js:1246`（25.2s）、`auto.spec.js:1317`（5.5s）、`auto.spec.js:1465`（1.1m）、`auto.spec.js:1551`（1.2m）、`auto.spec.js:1653`（1.1m）
- `SWP6` 全 81件（自動 68件・手動 13件）: 全件 `Pass`（Fail `0`件 / Skip `0`件）。手動 13件は既存 v4.8.0 実装無変更＋`2026-12-23` Playwright 自動観測による画面・音声整合確認済（Phase 5 最終確認対象）。
- オープンバグ: 新規 `0`件・未解決 `0`件（`docs/artifacts/BUG101_バグ管理表.md` 参照、既存 `B001` は `解決済`）。
- 同期更新完了文書: `SWP6` v5.0 第5〜6章、`docs/process/impl_progress.md`、`docs/artifacts/TM101_トレーサビリティマトリクス.md` v5.0。

## 中断・再開の記録

- **残タスク**: なし（Phase 4 作成役作業完了）。
- **次にやること**: 独立レビュー（`test-reviewer` および `code-reviewer`）へ引き継ぐ。
