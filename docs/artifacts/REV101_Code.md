# (REV101) コードレビュー記録表

【運用ルール】
1. **独立レビュー役（Code Reviewer）**が、ソースコード（`extension/`）およびテストコード（`tests/unit/`・`tests/system/`）をコーディング規約・`SW205` 設計・`BUG101` 修正内容に照らしてレビューし、指摘事項を本記録表に記入する。
2. **作成役（Programmer）**は指摘箇所を修正し、「対応結果・修正内容」を追記してステータスを `解決済（再確認待ち）` へ更新する。レビュー役は再確認合格時のみ `Closed` へ更新する（最大 2 周）。

## 第1回レビュー（Phase 4・方式A クリーンコンテキスト / code-reviewer）

- **発生日**: 2026-12-26
- **対象ファイル**:
  - `extension/src/*.js`（全 11ファイル：`constants.js`, `opening-content.js`, `timer-logic.js`, `long-press.js`, `state-machine.js`, `audio-controller.js`, `ending-dots.js`, `window-controller.js`, `background.js`, `ui-renderer.js`, `app.js`）
  - `extension/app.html`, `extension/app.css`, `extension/manifest.json`, `extension/store-listing.txt`
  - `tests/unit/*.test.js`（全 8ファイル）
  - `tests/system/helpers/*.js`（全 2ファイル）および `tests/system/*.spec.js`（全 5ファイル）
- **入力根拠**:
  - `docs/guidelines/coding_guidelines.md`
  - `docs/process/last_phase_summary.md`
  - `docs/artifacts/SW205_ソフトウェアアーキテクチャ設計書.md`（版数 `0.1`、承認済）
  - `docs/artifacts/SW105_ソフトウェア要求仕様書.md`（版数 `5.0`、禁止語動的抽出元）
  - `docs/artifacts/BUG101_バグ管理表.md`（`B001` 再確認対象）
  - `docs/process/check_report.md`（直前確定済み結果を参照・再利用）
- **立場**: Phase 4 独立コードレビュー役（Code Reviewer）。`extension/`・`tests/`・`SW105`・`SWP6`・`SW205`・`TM101`・`REV101_Test.md` は一切変更していない（役割の純化）。従来型プログラム案件のため、`agent_def_phase_addon.md` / `agent_design_principles.md` は参照していない。
- **確定済み機械検証結果の参照（`docs/process/check_report.md`・`2026-12-26 11:41:45`）**:
  - `DADA-VERIFY: NG | scope=phase=4 | High=2 / Mid=0 / 要確認=1 | cache=MISS | decision1=off (local_fallback_after_error) | model=gemini-decision-2 | elapsed=1.0231s`
  - `REQ↔TC`: 7/7件、`REQ↔UNIT`: 7/7件、`UNIT↔コード`: 12/12件、`自動TC↔テストコード`: 44/44件、報告書 `TC結果`: 47/47件。
  - 上記 `High=2` はいずれも `BUG101_バグ管理表.md:25`（`B001` が `解決済（再確認待ち）` であること）に起因しており、本レビューでの **`B001` `Closed` 更新後に親工程で `dada_verify.py --phase 4`（`--reuse-cache` なし）を再実行して終了コード `0` を確認する**。
  - `要確認=1` は引き継ぎ済み `REV101_Test.md` の未解決 2件（`R006`, `R012`）であり、本レビュー対象外。
- **独立再実行・静的走査結果**:
  - 単体テスト再実行（`node --test tests/unit/*.test.js` 全 8ファイル）: **39/39 Pass / fail 0 / skipped 0 / todo 0 / 375.0ms**（規約上限 15秒以内）
  - 禁止語 15語走査（`SW105` 表1 8文字列・`REQ-006` 処理（9）2語・処理（11）5語句を動的抽出、大文字小文字区別なし）: 対象 31ファイル（`extension/`・`tests/unit/`・`tests/system/`・`BUG101`）で **`HITS=0`**
  - `Skip` 構文監査（Python 7構文＋JS/Playwright `.skip` / `test.fixme` / `it.skip` / `describe.skip` / `skip:`）: **`SKIP_HITS=0`**
  - 外部通信・保存・秘密情報パターン走査（`extension/src/*.js`・`app.html`・`app.css`・`manifest.json`）: **`NET_SEC_HITS=0`**
  - `manifest.json` 実測: `version="5.0.0"`、`permissions=[]`、`default_popup=undefined`、`description` 長 `105文字`（コードポイント・UTF-16 ともに `<= 132文字`）
  - 保護対象アセット 10ファイル（`extension/assets/` 7点・`extension/icons/` 3点）: 実ファイルサイズ・SHA-256 を全 10件再計算し、`SW205` 第5章表3・第6章および `compliance-assets.test.js` と **10/10 完全一致**を確認した（なお `git status` は Worktree 参照先 `.git` がサンドボックス外のため終了コード `1`、ハッシュ実測で無改変を裏付け）。
- **`B001`（`BUG-001`）独立再確認結果**: **合格 → `Closed` へ更新**
  - `extension/src/audio-controller.js:266-291`（`preloadBgm()`）は `ensureAudioContext()` を呼ばず `OfflineAudioContext(2, 1, 44100)` でデコードするため、`unlock()` 状態・`audioCtx`・ユーザージェスチャ文脈へ一切干渉しない。
  - `inFlightLoadPromises`（`audio-controller.js:82, 219-221, 246-254`）により、先読み中に `playBgm("gymnopedie1")` が呼ばれた場合も同一 Promise を共有して二重 `fetch` / 二重デコードを回避する。失敗時は `decodedBufferCache` へ保存せず `finally` で自己比較後にエントリを削除するため、次回 `playBgm()` で安全に再試行できる。
  - `playbackGeneration`（`audio-controller.js:560, 588`）により、非同期デコード中にシーン切替・`stopAll()` が発生しても旧結果による重複・誤再生は起きない。
  - `preloadBgm()` 内の `catch` は `lastError` を汚染せず、`playBgm()` 側で共有 Promise 失敗を捕捉した場合のみ `myGen === playbackGeneration` 条件下で `lastError` を記録する。
  - `extension/src/app.js:489-493` は初期描画 `renderCurrent()` 直後に非ブロッキング起動し、例外を抑止している。
  - 単体回帰テスト（`tests/unit/audio-controller.test.js:537-580`）を含め `39/39 Pass`、総合テスト `TC-002` も `0.5秒以内` 基準達成を確認した。
- **指摘件数サマリ**: **High 0件 / Mid 0件 / Low 6件（`R001`〜`R006`） / 計 6件**
- **レビュー判定**: **REVIEW: APPROVED**（Round 1 / 未解決 High 0件・`B001` `Closed` 更新済。親工程で `dada_verify.py --phase 4` を再実行し終了コード `0` を確定すること）

### 合格観点と証拠引用

- **設計一致（公開 IF・定数・スキーマ）**:
  - `UNIT-001`（`extension/src/constants.js:41-180`）: 全定数が `deepFreeze` され、`WINDOW_CONFIG`（`700×720`・最小 `640`）・`AUDIO_CONFIG.GAINS` 統一 4キー・`AUDIO_CONFIG.PICON`（`880Hz`・`150ms`・`0.30`・`5ms`/`15ms`）・`APP_STATES` 10種が `SW205` 3.2節・表4と一致。
  - `UNIT-002`〜`UNIT-005`（`opening-content.js`・`timer-logic.js`・`long-press.js`・`state-machine.js`）: `SW105` `REQ-001` 一字一句一致・全角コロン 0件、周期固定赤色線形加速点滅と `red_on -> red_off` のみの `PLAY_PICON` 発火、`isExitVisible` の `ending_fx` 排他性がいずれも単体テスト `39/39 Pass` で実証済。
  - `UNIT-006`（`audio-controller.js:688-889`）: `playEndingSequence` の `endingGeneration` 無効化・`stopAll()` 時の `onJuwacchiStart` 抑止・`{ completed: false, cancelled: true, error: null }` 返却・待機上限（`500ms` / `2000ms` / `max(duration+500ms, 1500ms)`）が `SW205` と一致。
  - `UNIT-008`（`window-controller.js:13, 158-167`, `background.js:39-51`）: `windowsApi` 必須 5メソッド検証、`inFlightActionPromise` 連打直列化、`globalThis.__cbtWindowController` 公開束縛が `SW205` と一致。
  - `UNIT-009`・`UNIT-010`（`extension/app.html:16-90`, `extension/app.css:11-13`, `ui-renderer.js:13-30`, `app.js:158-193, 479-484`）: `SW205` 表5 全 16 `data-testid` と同名 `id` が一致、`[hidden] { display: none !important; }` による厳密非表示、`cancelled: true` 時の `finishEndingAudio()` 非遷移、`windowCloseTriggered` による `window.close()` 1回保証、読み取り専用凍結 `window.__CBT_STATE__` を確認。
  - `UNIT-011`・`UNIT-012`（`manifest.json:1-27`, `store-listing.txt:1-60`, `extension-fixture.js:54-101`, `audio-metrics.js`）: 最小権限・CSP `connect-src 'self'`・禁止語動的抽出 SSOT・純 JS WAV 解析＋Chromium `decodeAudioData` が `SW205` と一致。
- **規約・安全性・テスト品質**:
  - `extension/` 全 13ファイル（JS 11・HTML 1・CSS 1）および `tests/unit/`・`tests/system/` 全 15ファイルにファイルヘッダ（6項目）・関数ヘッダ（5項目）・`UNIT-ID`/`REQ-ID`/`TC-ID` トレーサビリティが記載されている（`coding_guidelines.md` 第1・2節準拠）。
  - 単体テストは `tests/unit/*.test.js` 全体で `375.0ms`（15秒上限を大幅達成）で `Skip` 構文は `0件`。`app.js:420-455` の `dispose()` で全 DOM / Window リスナ・rAF・タイマー・音声・ドット配列を対で解放しておりリークなし。

### 指摘一覧（Round 1）

| 指摘ID | 発生日 | 対象ファイル・箇所 | 指摘内容 | 対応結果・修正内容 | ステータス |
| :--- | :--- | :--- | :--- | :--- | :--- |
| R001 | 2026-12-26 | `extension/src/audio-controller.js:266-291` | 【重要度: Low】`[ASDoQ:保守性-持続可能性]` `preloadBgm()` が BGM 3曲を順次先読みする際、`stopAll()` 呼び出し後にループを打ち切る中断フラグがないため、`opening_1` 表示直後にウィンドウを閉じた場合でも後続曲の `fetch` / `decodeAudioData` が継続する余地がある。❌ Before: `for (const bgmKey of ["gymnopedie1", "cosmicHeartbeat", "spaceAdventureSynth"]) { ... await loadDecodedBuffer(offlineCtx, track.path); }` ✅ After: `stopAll()` でインクリメントされる世代（または `preloadCancelled` フラグ）をループ先頭で確認し、破棄済みなら早期 `return` して不要な先読みを止める。 | —（Low・次版改善候補） | Open |
| R002 | 2026-12-26 | `tests/unit/audio-controller.test.js:537-580` | 【重要度: Low】`[ASDoQ:目的適合性-網羅性]`（`coding_guidelines.md` 第2節） `B001` の `preloadBgm` 回帰テストは成功・失敗時の `unlocked`・`lastError` 非汚染を確認しているが、(1) `playBgm()` 時にキャッシュ再利用され `fetchImpl` が二重呼出されないことの直接アサート、(2) `preloadBgm()` 進行中に `playBgm()` を同時呼出した際の `inFlightLoadPromises` 共有アサートが不足している。また L574 が `// Act & Assert:` で統合表記になっている。❌ Before: `await ac.preloadBgm(); ... await ac.playBgm("gymnopedie1");`（`fetch` 回数・同時実行検証なし） ✅ After: `fetchCalls` カウンタで先読み後の `playBgm()` が `fetch` 0回追加であること、および手動解決 `fetch` で先読み中 `playBgm()` が同一 Promise を共有（`fetch` 計 1回）することをアサートし、AAA コメントを 3段分離する。 | —（Low・次版テスト強化候補） | Open |
| R003 | 2026-12-26 | `extension/src/audio-controller.js:907-916` / `docs/artifacts/SW205_ソフトウェアアーキテクチャ設計書.md:271-273` | 【重要度: Low】`[ASDoQ:整合性-一貫性]` `B001` 最小修正で追加した公開メソッド `preloadBgm()` は `SW205` 表2「第1シーン表示中に先読み可能」と整合する一方、3.2節 `UNIT-006` 公開インターフェース一覧には未記載である。❌ Before: `SW205` `UNIT-006` 公開 IF 列挙に `preloadBgm()` が未記載 ✅ After: 次期改訂または `SW205` 追補時に `UNIT-006` 戻り値・出力欄へ `preloadBgm()`（非 `unlock` 先読み・`inFlightLoadPromises` 共有）を追記して SSOT 一貫性を維持する。 | —（Low・次版文書同期候補） | Open |
| R004 | 2026-12-26 | `extension/src/audio-controller.js:389-400` | 【重要度: Low】`[ASDoQ:保守性-持続可能性]` 終了ピコン（`playEndingSequence`）では `waitUntilDone` の二重タイマー（`150ms`/`500ms`）により `cleanupEntry()` 実行が保証されるが、通常赤点滅時の `playPicon("red_off")` は `osc.onended` のみで `activeOneShotEntries` から削除するため、`AudioContext` が `suspended` のまま等の異常環境では `stopAll()` まで Set に参照が残留し得る。❌ Before: `osc.onended = cleanupEntry; osc.start(t0); if (typeof osc.stop === "function") { osc.stop(t0 + durationSec); }`（`playPicon` 経路に保険掃除なし） ✅ After: `playPicon` 経由でも `AUDIO_CONFIG.TIMEOUTS.piconWaitMs` 後に `cleanupEntry()` を呼ぶ保険クリーンアップ、または上限件数での古い参照掃除を検討する。 | —（Low・次版改善候補） | Open |
| R005 | 2026-12-26 | `tests/system/compliance.spec.js:118-126` | 【重要度: Low】`[ASDoQ:目的適合性-網羅性]` `TC-034` の禁止方式 6項目チェックが `#1` ピッチ下げ、`#2` 継ぎ接ぎ、`#3` 人声録音、`#5` 実行時再合成、`#6` 外部通信の 5項目のみを検証しており、`#4`（`SW105` `REQ-005` 記載の権利元由来音声不使用）の検査アサーションが欠落している。❌ Before: `prohibited #1`, `#2`, `#3`, `#5`, `#6` の 5行のみ検査 ✅ After: `expect(content.includes("権利元由来音声"), `${name} prohibited #4`).toBe(true);` 等の検査行（禁止語リテラル直書きを避け、`SW105` `REQ-005` 記載表現と照合する形式）を追加し、6項目すべてを機械検証する。 | `compliance.spec.js` `TC-034` に禁止方式 `#4` 検査行を追加（`SW105` 処理（9）2語目を動的抽出し、`権利元由来` または動的抽出語＋`音声` でリテラル直書きなし照合）。`npm run test:system` 再実行で `Pass` 確認。 | Closed |
| R006 | 2026-12-26 | `tests/system/opening.spec.js:90-91` / `docs/artifacts/BUG101_バグ管理表.md:25` / `docs/artifacts/SWP6_ソフトウェア総合テスト仕様書・報告書.md:251` | 【重要度: Low】`[ASDoQ:整合性-無矛盾性]` (a) `opening.spec.js` L91 の `waitForTimeout(1500)` は第1シーン閲覧時間中の先読み完了前提（`SW205` 表2 準拠）であり改ざんではないが、起動直後（0〜300ms）即押し時のレイテンシは未計測である。(b) `B001` 改善後の `TC-002` 実測レイテンシ記載が `BUG101` L25 で `startLatencyMs=1.00`、`SWP6` L251 で `1.40ms` と軽微に異なっている（ともに基準 `0.5秒以内` 達成）。❌ Before: `BUG101`: `startLatencyMs=1.00` / `SWP6`: `1.40ms`（測定回差異の注記なし） ✅ After: 同一最終実行ログの実測値に統一（または測定回ごとの差異である旨を注記）し、必要に応じ次版で起動直後即押しケースの計測項目を追加する。 | —（Low・`test-reviewer` 共有事項） | Open |

---

## Round 2（差分再確認・完了 / code-reviewer）

- **実施日**: 2026-12-26
- **確認対象**: `tests/system/compliance.spec.js:112-138`（`R005`）、`tests/system/opening.spec.js:270-273`（`TC-006` 厳密化）、`docs/process/check_report.md`（`2026-12-26 11:52:49`）
- **確認結果**:
  - **`R005`（`Closed`）**: `compliance.spec.js:114-135` で `loadForbiddenTermsFromSw105().expressionWords[1]` を動的抽出し、リテラル直書きゼロで禁止方式 `#4`（`権利元由来` または動的抽出語＋`音声`）を照合している。`#1`〜`#6` 全 6項目の網羅を確認。
  - **`TC-006` 厳密化（確認済・良好）**: `opening.spec.js:272` の上限が `5250` → `5200` へ更新され、`SW105` 表5 基準（`5秒 ±0.2秒` = `4800〜5200ms`）と厳密一致した。
  - **機械検証・遵守確認**: `check_report.md` は `DADA-VERIFY: OK | scope=phase=4 | High=0 / Mid=0 / 要確認=2`（exit `0`、`BUG101` 未解決 0件）。変更 2ファイル＋`REV101_Code.md` の禁止語 15語走査 `HITS=0`、`Skip` 構文 `SKIPS=0`。
  - **残件**: `R001`〜`R004`, `R006`（計 5件、すべて **Low**・次版改善候補）は `Open` 維持。
- **集計**: **Closed 1件（`R005`） / Open 5件（High 0 / Mid 0 / Low 5）**
- **最終判定**: **REVIEW: APPROVED**（Round 2 / 完了）
