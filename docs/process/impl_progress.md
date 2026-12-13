# 実装進捗台帳 (Implementation Progress)

Phase 4 の実装状況を、会話の外に残すための台帳である。

- **対象設計書**: `docs/artifacts/SW205_ソフトウェアアーキテクチャ設計書.md`（版数: 4.8、承認済・Minor 軽微設計差分）
- **対象要求・テスト仕様**: `SW105` v4.8 / `SWP6` v4.8
- **最終更新日**: 2026-12-08

## 実装順序の方針

依存先を持たない計算ユニット（`UNIT-002`〜`UNIT-006`, `UNIT-009`）、ウィンドウ起動（`UNIT-001`）、音声ユニット（`UNIT-007`, `UNIT-008`）、描画・アセット（`UNIT-010`）の順に実装し、最後にフレーム制御（`UNIT-011`）で統合する。v4.8 Minor（軽微設計差分）改訂では、凍結ユニット（`UNIT-002`, `UNIT-004`, `UNIT-005`, `UNIT-006`, `UNIT-007`, `UNIT-009`）および既存バイナリ（`gymnopedie1.ogg`, `space-adventure-synth.wav`, `juwacchi.wav`, 画像類）を不変としたまま、変更対象 5ユニット（`UNIT-001`, `UNIT-003`, `UNIT-008`, `UNIT-010`, `UNIT-011`）と新規創作楽曲 `extension/assets/audio/cosmic-heartbeat.wav`・配布文書4箇所を更新し、`tests/system/harness.js`・`tests/unit/*.test.js`・`tests/system/auto.spec.js` に `TC-081` 等を反映する。

## 進捗表

| UNIT-ID | ユニット名 | 対応要求 | 状態 | 実装ファイル | テスト | 備考 |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| UNIT-001 | 専用ウィンドウ起動 | REQ-001, REQ-002, REQ-003, REQ-004, REQ-005, REQ-006, REQ-007 | 完了 | extension/src/background/window-launcher.js, extension/manifest.json | 4件グリーン | `manifest.json` `"4.8.0"` 更新完了（126文字日英併記 `description` 維持） |
| UNIT-002 | 画面状態遷移 | REQ-001, REQ-003, REQ-005, REQ-007 | 完了（凍結） | extension/src/domain/app-state.js | 3件グリーン | v4.8 変更なし（凍結ユニット） |
| UNIT-003 | オープニング進行計算 | REQ-001 | 完了 | extension/src/domain/opening-timeline.js | 2件グリーン | `STATIC_SCENE_FRAMES[4].bgmTrack = "scene4"` へ更新完了 |
| UNIT-004 | 設定時刻管理 | REQ-002 | 完了（凍結） | extension/src/domain/setting-time.js | 2件グリーン | v4.8 変更なし（凍結ユニット） |
| UNIT-005 | 残時間と色区分計算 | REQ-004, REQ-005 | 完了（凍結） | extension/src/domain/remaining-time.js | 1件グリーン | v4.8 変更なし（凍結ユニット） |
| UNIT-006 | 赤色点滅周期計算 | REQ-004 | 完了（凍結） | extension/src/domain/blink-interval.js | 1件グリーン | v4.8 変更なし（凍結ユニット） |
| UNIT-007 | ピコン音合成 | REQ-004, REQ-005, REQ-006 | 完了（凍結） | extension/src/audio/picon-synth.js | 2件グリーン | v4.8 変更なし（凍結ユニット） |
| UNIT-008 | 同梱音声ファイル再生 | REQ-001, REQ-005, REQ-006 | 完了 | extension/src/audio/juwacchi-player.js, extension/src/audio/opening-bgm-player.js, extension/assets/audio/gymnopedie1.ogg, extension/assets/audio/cosmic-heartbeat.wav, extension/assets/audio/space-adventure-synth.wav, extension/assets/audio/juwacchi.wav, extension/assets/SOURCES.md | 16件グリーン | `cosmic-heartbeat.wav` 生成・`OPENING_BGM_GAINS.scene3 = 0.22` 確定・3曲化・`SOURCES.md` 10ファイル更新完了 |
| UNIT-009 | 終了ドット飛散計算 | REQ-007 | 完了（凍結） | extension/src/domain/ending-dots.js | 2件グリーン | v4.8 変更なし（凍結ユニット） |
| UNIT-010 | 画面描画 | REQ-001, REQ-002, REQ-003, REQ-004, REQ-005, REQ-006, REQ-007 | 完了 | extension/src/view/renderer.js, extension/app.html, extension/app.css, extension/store-listing.txt | 5件グリーン | `renderer.js` `scene3` 3行目更新・`scene4` 3行目追加完了 |
| UNIT-011 | フレーム制御 | REQ-001, REQ-002, REQ-003, REQ-004, REQ-005, REQ-007 | 完了 | extension/src/app/controller.js, extension/src/app/main.js, extension/src/domain/constants.js | 8件グリーン | `controller.js` `syncOpeningBgm` `scene4` 追加、`main.js` `decodeBgmTrack` 事前デコードへ `scene4` 追加完了 |

## SWP6テストの実行状況

完了（v4.8 Phase 4 実装・全テスト・手動実観測完了、判定: Pass）。
- 単体テスト (`npm run test:unit`): 17スイート・72項目 Pass（0 Fail / 0 Skipped、1.83s）。
- Python テスト (`python -m unittest discover -s tests -p "test_*.py"`): 73件 Pass（0 Fail / 0 Skipped、10.58s）。
- システム自動テスト (`npm run test:system`): 11テスト Pass（9.6m、0 Fail / 0 Skipped、自動 68件 `TC` 網羅、`TC-081` 追加・実ビューポート `686×683px` / 外寸 `700×720px`）。
- 手動テスト実観測（Playwright 画面・音声観測とスクリーンショット視覚確認・音声試聴）: 手動 13件すべて Pass（0 Fail）。画面観測は `TC-005`, `TC-007`, `TC-012`, `TC-024`, `TC-025`, `TC-044`, `TC-045`, `TC-050`, `TC-054` の 9件である。音声・複合観測は `TC-028`, `TC-033`, `TC-040`, `TC-064` の 4件である。
- 配布文書同期（`README.md`, `LICENSE`, `extension/assets/SOURCES.md`, `extension/store-listing.txt`）完了（`documents.test.js` 9件 Pass）。

## 中断・再開の記録

- **次にやること**: 全 81件テスト・手動実観測・機械検証 8種（すべて終了コード `0`・`High=0`）完了済みのため、`code-reviewer` および `test-reviewer` へ引き継ぐ。
