# (REV101) アーキテクチャ設計レビュー記録表

【運用ルール】
1. **独立レビュー役（Architecture Reviewer）**が、アーキテクチャ設計書（`SW205`）およびトレーサビリティマトリクス（`TM101`）をレビューし、指摘事項を本記録表に記入する。
2. **作成役（Architect）**は指摘箇所を修正し、「対応結果・修正内容」を追記してステータスを `解決済（再確認待ち）` へ更新する。レビュー役は再確認合格時のみ `Closed` へ更新する（最大 2 周）。

## 第1回レビュー（Phase 3・方式A クリーンコンテキスト / architecture-reviewer）

- **発生日**: 2026-12-26
- **対象文書**:
  - `docs/artifacts/SW205_ソフトウェアアーキテクチャ設計書.md`（版数 `0.1`、全 621行）
  - `docs/artifacts/TM101_トレーサビリティマトリクス.md`（版数 `0.2`、Phase 3 設計同期）
- **入力根拠**:
  - `docs/artifacts/SW105_ソフトウェア要求仕様書.md`（版数 `5.0`、承認済・凍結範囲）
  - `docs/artifacts/SWP6_ソフトウェア総合テスト仕様書・報告書.md`（版数 `0.1`、第1〜4章計画承認済）
  - `extension/assets/SOURCES.md`、`docs/guidelines/asdoq_checklist.md`、`docs/guidelines/coding_guidelines.md`
  - `package.json`、`playwright.config.js`、`README.md`、`LICENSE`
- **立場**: Phase 3 独立レビュー役（Architecture Reviewer）。`SW205`・`TM101`・`SW105`・`SWP6`・`REV101_Test.md` は一切編集していない（役割の純化）。従来型プログラム案件のため、`agent_def_phase_addon.md` / `agent_design_principles.md` は読み込んでいない。
- **適用プロファイル・重点特性**: `sw205`（`C1_purpose` 目的適合性、`C2_maintainability` 保守性、`C3_consistency` 整合性、`C5_readability` 可読性、および `asdoq_lint.py` 推奨 `C4_understandability`）
- **確定済み機械検証結果の参照（重複実行回避）**:
  - `docs/process/check_report.md`（`2026-12-26 10:57:59`）: `DADA-VERIFY: OK | scope=phase=3 | High=0 / Mid=0 / 要確認=1 | cache=MISS | decision1=off (local_fallback_after_error) | model=gemini-decision-2 | elapsed=0.367s`
  - `[dada_check]` `SW105` の `REQ-ID`: 7件、`REQ↔TC`: 7/7件、`REQ↔UNIT`: 7/7件。`要確認=1` は引き継ぎ済み `REV101_Test.md` の未解決 2件（`R006`, `R012`）であり、`SW205` 自体の機械エラーではない。`SW205` の曖昧語・指示語 1行（L26）は規範記述外の背景行として検出されている。
  - 補助確認（`PYTHONDONTWRITEBYTECODE=1` / `python -B`、`--decision off`、読取専用）:
    - `style_check.py lint`: `SW205` `STYLE-LINT: OK | Mid=0 / 要確認=0`、`TM101` `STYLE-LINT: OK | Mid=0 / 要確認=0`
    - `asdoq_lint.py --profile sw205 --decision off`: `ASDOQ-LINT: OK | High=0 / Mid=0 / 要確認=0`（構造クロスリファレンスにて `ステージ分割実装` 本文出現 0件および `5. 機能ユニット詳細` 希薄見出し 1文を補足確認）
- **独自スクリプト実測監査（読取専用）**:
  - `SW205` 3.2節ユニット数: **12件**（`UNIT-001`〜`UNIT-012`）、循環依存（DFS）: **0件**（DAG 成立）
  - トレーサビリティ突合: `SW205` 3.2節 `REQ↔UNIT` vs 表7 は不一致 **0件**、`TM101` 表1 vs `SW205` 表7 も不一致 **0件**。`SW205` 3.2節 `UNIT→TC` vs `TM101` 表2 および `TM101` 表1 vs 表2和集合も不一致 **0件**。全 47 `TC` を網羅（欠落 0件・余剰 0件）
  - `SWP6` 表2 `TC→REQ` vs `TM101` 表2: **不一致 0件**、`TM101` 表3 `表6` 行 vs 表2 Phase 5 連携和集合（24件）: **不一致 0件**、空セル: **0件**
  - `extension/manifest.json` `description` 文字数（`SW205` L475）: **105文字**（Python `len`・UTF-16 単位ともに `105 <= 132`）
  - 流用アセット 10ファイル実測（画像 3点・音声 4点・アイコン 3点）: 全 10点の存在・バイトサイズ・SHA-256 が `SW205` 表3 / 第6章と **10/10 完全一致**。WAV 3ファイルのサンプルレート・量子化ビット・ch数・長さ・ピーク・RMS・dBFS・ループ接続点振幅差も `SW205` 表3 と **小数第4位まで完全一致**
  - 再生時 `GainNode` 実効音量検算: `gymnopedie1.ogg` `-29.01 dBFS`（`gain=1.0`）、`cosmic-heartbeat.wav` `-28.97 dBFS`（`gain=0.22`, `+0.04 dB`）、`space-adventure-synth.wav` `-29.01 dBFS`（`gain=0.18`, `-0.00 dB`）、`juwacchi.wav` `-28.62 dBFS`（`gain=0.17`, `+0.39 dB` / 第3比 `+0.35 dB`）。4曲間最大差 **0.39 dB**（基準 `±3.0 dB以内`）
  - 禁止語 15語走査（`SW105` 表1 禁止名称 8・`REQ-006` 処理（9）2・処理（11）5、大文字/小文字区別なし）: `SW205` **0件** / `TM101` **0件** / `SWP6` **0件** / `manifest.json` `description` 案 **0件**
  - 実環境確認: Node.js `v22.23.4`、Python `3.15.1`、Worktree 直下 `node_modules/` 不在・`.venv/` 不在・`extension/src/` 不在（`SW205` L30〜31・`ADR-006` と一致）
  - Mermaid 4図ノード数上限（10ノード以下）: 図1 `6`・図2 `8`・図3 `5`・図4 `6`（上限超過 0件）、`[接続1]` ペア一致、図下・表上キャプション違反 0件
- **外部通信スモーク観察・年度マスタ監査**:
  - 外部 Web/API 通信機能は設計対象外（`SW205` L34、`SW105` 6.4節）のため、スモーク観察は対象外（適正）。
  - 年度・法改正・期限依存マスタは存在しない（`SW205` L34、適正）。
- **指摘件数サマリ**: **High 0件 / Mid 6件（`R001`〜`R006`） / Low 5件（`R007`〜`R011`） / 計 11件**
- **Phase 2 残課題（`REV101_Test.md`）確認状況（参考・本件カウント外）**:
  - `R012`（`TM101` 表3 `表5` 行 6 TC 同期漏れ）: `TM101` 表3 L100 を独立スクリプトで再検算し、`SWP6` L166 と **21件 / 21件 完全一致（差分 0件）** を確認した。指示どおり `REV101_Test.md` は未変更とし、Phase 4 `test-reviewer` での正式 `Closed` 更新対象として報告する。
  - `R006`（`SW105` L220 第4シーン日本語2行目と製品名の表記差異）: `SW205` `UNIT-002`（L205）と 8.2節（L605）は推測修正していない。`SW105` v5.0 正本どおり保持・PO 照会待ちの扱いが正しく引き継がれている。
- **差し戻し要否**: **要（Round 1 → Round 2 差分再確認）**。`High` は `0件` だが、Phase 4 の実行可能性・観測契約・図表整合に直結する `Mid` `6件` の解消が必須である。主な対象は MV3 `chrome.action.onClicked` 再呼出不能・`page.addInitScript`・`data-testid` / `window.__CBT_STATE__` 未定義・図4遷移欠落・`TC-041` 照合先齟齬である。
- **レビュー判定**: **REVIEW: REJECTED**（Round 1 / Open: High 0 / Mid 6 / Low 5）

### 合格項目と証拠引用（ASDoQ 重点特性別・反証結果）

- **C1 目的適合性・REQ-006 位置づけと2特徴**:
  - 合格根拠1（`SW205` L13・L15〜L19・L24〜L26）: 読み手・目的・適用範囲（スコープ内外）・凍結範囲が明示されている。`**DADAプロセスを用いたプログラム開発例**` および 2特徴（自己校正レビュー・頻繁な要求改訂）も `SW105` `REQ-006` 処理（11）と一致している。
  - 合格根拠2（`SW205` L13・L592〜L603）: `SWP6` 1.3節・2.1節・表1・表2の `TBD（Phase 3で確定）` が表6で漏れなく解消されている。
- **C2 保守性・ADR・環境棚卸し**:
  - 合格根拠1（`SW205` L549〜L589、`ADR-001`〜`ADR-006`）: 全 6件の ADR に「背景・決定・理由・捨てた選択肢」が揃っている。特に `ADR-001`（`"5.0.0"`）・`ADR-002`（Web Audio API）・`ADR-003`（`permissions: []` と `connect-src 'self'`）が妥当である。あわせて `ADR-005`（禁止語動的抽出）・`ADR-006`（Worktree `node_modules/` 不在対策）の根拠も妥当である。
  - 合格根拠2（`SW205` L30〜L32・L438、`coding_guidelines.md` L39）: 実環境ランタイム・未導入依存・単体テスト目標 `15秒以内` が実測および規約と一致している。
- **C3 整合性・網羅性・アセット・権利根拠**:
  - 合格根拠1（`SW205` L176〜L396・L611〜L621、`TM101` L21〜L101）: `SW105` 全 7 `REQ` と `SWP6` 全 47 `TC` が `UNIT-001`〜`UNIT-012` へ欠落・余剰ゼロで追跡可能である。循環依存も `0件` である。
  - 合格根拠2（`SW205` L448〜L467・L513〜L520、`SOURCES.md` L1〜L14、`README.md`・`LICENSE`）: 流用 10ファイルのサイズ・SHA-256 は一致している。ゲイン調整後の RMS dBFS 差も最大 `0.39 dB`（基準 `±3.0 dB以内`）である。`VOICEVOX:玄野武宏`（`speaker=11` `ノーマル` 採用、`speaker=39` は F0 `228.6 Hz` で不採用）の経緯・禁止 6項目不使用・クレジット表記も `SOURCES.md`・`LICENSE`・`README.md` と完全一致している。
  - 合格根拠3（`SW205` L470〜L480）: `manifest.json` の `description`（`105文字 <= 132文字`）・`permissions: []`・`host_permissions` 未指定・CSP `connect-src 'self'`・`"version": "5.0.0"` が `SW105` `REQ-006` と 6.4節に適合している。
- **C4 理解容易性・C5 可読性（合格部分）**:
  - 合格根拠（`SW205` L52〜L62・L427〜L438、`style_check.py lint`）: 表4（10状態）・表5（例外 17件）・表2（性能見積り 8項目）が構造化されている。AI-Slop・長文過多・英語風ダッシュ・太字乱用はいずれも `0件` である。Mermaid 4図も 10ノード以下・`[接続1]` 対・図下表上キャプション規則を満たしている。

### 指摘一覧（Round 1）

| 指摘ID | 発生日 | 対象ドキュメント・箇所 | 指摘内容 | 対応結果・修正内容 | ステータス |
| :--- | :--- | :--- | :--- | :--- | :--- |
| R001 | 2026-12-26 | `SW205` 5.4節 L503 / 3.2節 `UNIT-008` L300〜L307 | 【重要度: Mid】`[ASDoQ:整合性-無矛盾性]` Chrome MV3 の `chrome.action.onClicked` は登録済みリスナを取得したり通常拡張コンテキストから任意発火したりする公開 API を持たないため、`serviceWorker.evaluate` で「登録リスナを呼び出す」手順は実行不能である。また直後の L505「本番コードへテスト用分岐や改変バックドアを入れない」方針と、`handleActionClick` を Service Worker から直接呼び出す手順の関係が整理されていない。❌ Before: `続けて serviceWorker.evaluate 経由で chrome.action.onClicked の登録リスナ（または handleActionClick）を呼び出し、本物の chrome.windows.create 経路を検証する。` ✅ After: 起動・再クリック検証の具体的な呼び出し契約を 1通りに確定する（例: `background.js` はテスト専用分岐ではなく公開関数参照または `globalThis.__cbtWindowController` の起動トリガを `serviceWorker.evaluate` から呼ぶか、あるいは `chrome.runtime` 非依存で `UNIT-008` を呼び出し、`chrome.action.onClicked.addListener` への登録自体は `tests/unit/window-controller.test.js` のモック検証で担保する。L505 には「状態操作・障害注入分岐を入れない」旨の正確な境界を明記する）。 | `background.js` が正規起動ハンドラを `globalThis.__cbtWindowController` へ公開束縛し、`serviceWorker.evaluate` から `handleActionClick()` を呼ぶ契約に統一。`addListener` 登録自体は `registerBackgroundListeners(deps)` で単体検証し、5.4節へ状態改変・障害注入分岐を設けない境界を明記した。 | Closed |
| R002 | 2026-12-26 | `SW205` 5.4節 L505（`TC-009`・`TC-033`・`TC-046`） | 【重要度: Mid】`[ASDoQ:保守性-持続可能性]` 障害注入に `page.addInitScript` を指定しているが、`chrome.windows.create` で開かれる専用ポップアップはテスト開始時点ではまだ `Page` オブジェクトとして存在しないため、ポップアップの初期スクリプト実行前にスタブを注入できない（レースコンディションや初回 `fetch` 素通りが起きる）。❌ Before: `障害注入（TC-009・TC-033・TC-046）は page.addInitScript による fetch / AudioContext 失敗スタブ注入で再現し、` ✅ After: `障害注入（TC-009・TC-033・TC-046）は、ポップアップ生成前に browserContext.addInitScript() を登録して fetch / AudioContext 失敗スタブを注入し、初期ロード時から確実に再現する（対象 URL や対象音声キーで絞り込む場合はスクリプト内で行う）。` | `SW205` 5.4節をポップアップ生成前の `browserContext.addInitScript()` 登録とスクリプト内 URL・音声キー絞り込みへ修正した。 | Closed |
| R003 | 2026-12-26 | `SW205` 3.2節 `UNIT-009` L325・`UNIT-010` L336・6章 L511〜L512 | 【重要度: Mid】`[ASDoQ:理解容易性-非曖昧性（識別性）]` `UNIT-009` で「`data-testid` 属性と `id` 名を固定化する」と述べる一方、その属性名一覧が `SW205` 内のどこにも定義されていない。さらに `UNIT-010` の `window.__CBT_STATE__` についても、`UNIT-005` 状態スナップショット・`UNIT-006` 音声診断スナップショット・`UNIT-007` ドットスナップショットをフラットに統合するかネスト（例: `{ timer, audio, ending }`）するかが未定義のため、Phase 4 実装と Playwright テストで参照キーが食い違う恐れがある。❌ Before: `自動テストが参照する data-testid 属性と id 名を固定化し、外観調整時も属性名を維持する。` / `window.__CBT_STATE__（読み取り専用の凍結ゲッター経由で現在状態・残時間・点滅位相・半周期・BGM 状態・ピコン回数・ジュワッチ状態・ドットスナップショットを返却）` ✅ After: 5章または 6章に (1) 主要 UI 要素の `data-testid` 一覧（例: シーン領域・タイトル・日英本文・画像・`Back`・`NEXT`・ビーコン・設定時刻/残時間・`＋`・`−`・`スタート / START`・終了ドット canvas・`EXIT`）、(2) `window.__CBT_STATE__` の正確な JSON スキーマ（キー名・ネスト構造・型・凍結保証）を表形式で明記する。 | 5.4節に `表5`（主要 UI 要素 16種の `data-testid` 属性一覧）、6章に `表6`（`window.__CBT_STATE__` の `{ timer, audio, ending }` スキーマ・型・凍結複製契約）を追加した。既存表番号は `表7`〜`表9` へ整列し本文参照も更新した。 | Closed |
| R004 | 2026-12-26 | `SW205` 4.2節 図4 L413〜L416 / 3.2節 `UNIT-006` L269・L278 | 【重要度: Mid】`[ASDoQ:整合性-一貫性]` 図4（シーケンス図）で `playEndingSequence()` 直後に `finishEndingAudio()` が呼ばれており、3.2節 `UNIT-005`（L263）・`UNIT-006`（L269）・表4（L497〜L498）に必須定義した `ending_picon` → `ending_juwacchi` 遷移コールバック（`startEndingJuwacchi()`）が図から欠落している。あわせて、ジュワッチ再生中にウィンドウが閉じられた際（`TC-033 (2)`）に `stopAll()` が完了 Promise やコールバックを無効化せず `ending_fx` へ誤遷移するリスクに対するキャンセル契約が未規定である。❌ Before: `App->>AC: playEndingSequence()` / `App->>SM: finishEndingAudio()`（図4） / `playEndingSequence(onJuwacchiStart)`（キャンセル契約記載なし） ✅ After: 図4に `AC-->>App: ピコン完了 onJuwacchiStart()` および `App->>SM: startEndingJuwacchi()` を追加して本文・表4と一致させる。また `UNIT-006` に「`stopAll()` 呼び出し時は進行中の `playEndingSequence` の世代を無効化し、`onJuwacchiStart` 発火抑止および `finishEndingAudio()` 非遷移（または `{ cancelled: true }` 返却）で後続遷移を遮断する」契約を明記する。 | 図4へ `onJuwacchiStart()`・`startEndingJuwacchi()`・`{ completed, cancelled }` 応答を追加した。あわせて `UNIT-006`・`UNIT-010` へ `endingGeneration` 無効化・コールバック抑止・`cancelled: true` 時の `finishEndingAudio()` 非遷移契約を明記した。 | Closed |
| R005 | 2026-12-26 | `SW205` 3.2節 `UNIT-012` L365〜L378 / 6章 L513〜L520 / `SWP6` `TC-041` | 【重要度: Mid】`[ASDoQ:整合性-無矛盾性]` `SWP6` `TC-041` は「流用 10ファイルが改変・欠落なく存在し、`SOURCES.md` 記載のファイル名・サイズ・SHA-256 と一致する」と記載しているが、凍結済みの実ファイル `extension/assets/SOURCES.md` には自作 SVG 2点（`three-face-dadaism.svg`, `blue-lamp.svg`）とアイコン 3点（`icon16.png`, `icon48.png`, `icon128.png`）のバイトサイズおよび SHA-256 が記載されていない（記載があるのは《泉》写真と音声 4ファイルの計 5点のみ）。照合正本を `SW205` で明示しないと Phase 4 で `TC-041` の実装・合否判定が割れる。❌ Before: `配布文書出典/SHA-256`（5点と10点の照合元区分が未記載） ✅ After: `UNIT-012` 仕様および第6章に「`SOURCES.md` にサイズ・SHA-256 記載のある 5点（`fountain-stieglitz.jpg` と音声 4点）は `SOURCES.md` および `SW205` と照合し、`SOURCES.md` にハッシュ未記載の自作 SVG・アイコン 5点は凍結範囲のため `SOURCES.md` を改変せず `SW205` 第6章の実測サイズ・SHA-256 を正本として照合する（ファイル名・ライセンス記載は全 10点を `SOURCES.md` と照合）」と明記する。 | `UNIT-012` 検証条件および第6章へ、ファイル名・ライセンスは全 10点を `SOURCES.md` と照合し、サイズ・SHA-256 は記載あり 5点を `SOURCES.md` と `SW205` 双方・未記載の自作 SVG/アイコン 5点を `SW205` 第6章正本と照合する区分を明記した。 | Closed |
| R006 | 2026-12-26 | `SW205` 3.2節 `UNIT-001` L182・L192 / `UNIT-006` L269・L278 / 6章 L512 / 表5 #14 L543 | 【重要度: Mid】`[ASDoQ:保守性-持続可能性]` 音声再生とテスト観測の定量契約に 4点の不足・不統一がある。(1) `UNIT-001` L192 のゲイン定数名が BGM 3曲は拡張子付きファイル名（`gymnopedie1.ogg` 等）、ジュワッチだけ `JUWACCHI_GAIN`、`UNIT-006` 呼び出しキーは拡張子なし（`"gymnopedie1"`）と不統一。(2) ピコン音（`880Hz` 正弦波、`0.15秒`）のピークゲイン値とフェードエンベロープ（クリックノイズ・クリッピング防止）が未規定。(3) 表5 #14 の安全タイムアウト（`duration + 500ms` 以上）で、デコード前失敗やハング時に `duration` が不明な場合の固定上限ミリ秒が未規定。(4) `TC-002`〜`TC-005`（`0.5秒以内` 開始）および `TC-027`（消灯時のみ発火・点灯時非発火）を自動観測するため、`audio-controller` 診断スナップショットに `lastStartLatencyMs` や `piconEvents`（または直近発火時の `blinkPhase` 記録）がない。❌ Before: `ゲイン定数が gymnopedie1.ogg: 1.0、cosmic-heartbeat.wav: 0.22、space-adventure-synth.wav: 0.18、JUWACCHI_GAIN: 0.17 であること。` / `ピコン音（880Hz 正弦波、0.15秒、クリッピングなし）` / `安全タイムアウト（duration + 500ms 以上）` / `lastStopLatencyMs, piconPlayCount` ✅ After: (1) `AUDIO_CONFIG.GAINS` のキーを `bgmKey` と統一（または `JUWACCHI_GAIN` とファイル名対応表を明記）、(2) ピコン音のピークゲイン（`<= 0.5` 等）と線形/指数フェード（例: 立ち上がり/立ち下がり `5ms`）を規定、(3) `duration` 未確定時（ロード/デコード遅延）の固定安全タイムアウト値（例: `2000ms`）を規定、(4) 診断スナップショットへ `lastStartLatencyMs` と `lastPiconPhase`（または有界履歴）を追加する。 | (1) `AUDIO_CONFIG.GAINS` を 4統一キー（`gymnopedie1`/`cosmicHeartbeat`/`spaceAdventureSynth`/`juwacchi`）へ統一し `表3` に対応列を追加、(2) `AUDIO_CONFIG.PICON`（`880Hz`・`150ms`・ピーク `0.30`・`attack 5ms`・`release 15ms`）を規定、(3) 読込待機 `2000ms`・ピコン `500ms`・再生中 `max(duration+500ms, 1500ms)` を規定、(4) `表6` 診断スキーマへ `lastStartLatencyMs`・`lastPiconPhase`・`piconEvents`（最大50件）を追加した。 | Closed |
| R007 | 2026-12-26 | `SW205` 3.1節 図3 L116〜L125 / 3.2節 `UNIT-011` L356 | 【重要度: Low】`[ASDoQ:整合性-一貫性]` 図3で `UNIT-011`（`manifest.json`・`store-listing.txt`）が `U010` と `IN1`（Stage 1・2 公開 IF）へ依存し、`UNIT-011` L356 にも `依存先: UNIT-001, UNIT-008, UNIT-010` とあるが、`manifest.json` と `store-listing.txt` は静的配布ファイルであり `constants.js`（`UNIT-001`）や `app.js`（`UNIT-010`）をコード依存しない（`manifest.json` が直接参照するのは `src/background.js`［`UNIT-008`］とアイコン群のみ。`app.js` は `app.html`［`UNIT-009`］経由）。また図3の `IN1` が抽象束ねのため `UNIT-010` が `UNIT-008` に依存しているように誤読される余地がある。❌ Before: `U011["UNIT-011 manifest・掲載文"] --> U010` / `U011 --> IN1` / `- **依存先**: UNIT-001, UNIT-008, UNIT-010` ✅ After: `UNIT-011` の「参照構成要素（静的参照）」を `UNIT-008`（`background.js`）・`extension/icons/*` とコード依存なしへ区別するか、`IN1` の内訳を「`Stage 1` 定義」と「`Stage 2` I/O（`UNIT-005〜007`）」等へ補足注記して `UNIT-010` が `UNIT-008` 非依存である旨を明記する。 | `IN1` 内訳（`UNIT-001〜004` と `UNIT-005〜007`、`UNIT-010` は `UNIT-008` 非依存）を明記し、図3の `UNIT-011` を `UNIT-008` への点線静的参照へ変更。`UNIT-011` の依存先欄も静的参照として明記した。 | Closed |
| R008 | 2026-12-26 | `SW205` 1.2節 L32 / 8.1節 `ADR-004` / 8.2節 表6 L599〜L600 | 【重要度: Low】`[ASDoQ:理解容易性-非曖昧性（一意性）]` 音声定量検証の実装言語が `Node.js / Python 標準ライブラリ` と二択併記のままで、`tests/system/helpers/audio-metrics.js`（`UNIT-012`）が純 JS 実装なのか Python `-B` 子プロセス呼び出しかが一意に定まっていない。あわせて、(1) `gymnopedie1.ogg` のクリッピング判定閾値（例: `max(Math.abs(sample)) < 1.0`）、(2) `TC-032` で `UNIT-006` のゲイン定数を `import` して実効 RMS を計算する手順、(3) `playwright.config.js` に未設定の拡張機能ロード時 `headless` 方針（`launchPersistentContext` での `headless: false` または `--headless=new`、DPI スケール影響注記）が未明記。❌ Before: `WAV 3ファイルは Node.js / Python 標準ライブラリで解析（FFT/自己相関 F0/帯域 RMS/ループ接続点）。` / `--load-extension=extension を指定し` ✅ After: WAV 解析実装を 1つに確定し（例: 純 JS で `audio-metrics.js` 内実装、または `python -B` 補助スクリプト指定）、`gymnopedie1.ogg` のクリッピング閾値、`TC-032` のゲイン定数 `import` 手順、および `launchPersistentContext` の `headless` オプション方針を明記する。 | 1.2節・`UNIT-012`・`ADR-004`・8.2節 `表8` で、WAV 解析を純 JS（`audio-metrics.js`）に一意確定し、OGG 閾値 `max(Math.abs(sample)) < 1.0`・`AUDIO_CONFIG.GAINS` 直接 `import` 算出式・`launchPersistentContext` の `headless: false` 既定（非表示環境 `--headless=new`）および `--force-device-scale-factor=1` 方針を明記した。 | Closed |
| R009 | 2026-12-26 | `SW205` 3.2節 `UNIT-008` L302・L306 / 5.2節 L480 | 【重要度: Low】`[ASDoQ:保守性-持続可能性]` 2点の MV3 実装上の落とし穴が未明記である。(1) `UNIT-008` L306 は `chrome.windows.getAll` による既存ポップアップ URL 照合フォールバックを備えるが、L302 の `windowsApi` 注入インターフェース記述に `getAll` がなく、`permissions: []` 下で `tab.url` が取得可能か Phase 4 実機スモークで確認する旨もない。(2) 5.2節 L480 の `manifest.json` `action` 仕様で、`default_popup` を指定しないこと（指定すると `chrome.action.onClicked` が発火しない MV3 制約）が明記されていない。❌ Before: `引数・入力: { windowsApi, runtimeApi, ... }`（`getAll` 言及なし） / `` `action` / `icons`: `icons/icon16.png`・`icons/icon48.png`・`icons/icon128.png`（`action.default_title` は `"ColorBeaconTimer"`） `` ✅ After: `windowsApi` 必須メソッド一覧（`create`, `get`, `getAll`, `update`, `onRemoved`）および `permissions: []` 下の同一拡張機能 URL 取得可否の Phase 4 確認注記を追記し、5.2節に `action.default_popup` は未指定とする（`chrome.action.onClicked` 発火要件）旨を追記する。 | `UNIT-008` に `windowsApi` 必須 5メソッド（`create`/`get`/`getAll`/`update`/`onRemoved`）と Phase 4 実機確認注記を追記し、5.2節に `action.default_popup` 未指定（MV3 `onClicked` 発火要件）を追記した。 | Closed |
| R010 | 2026-12-26 | `SW205` 3.2節 `UNIT-001` L182 / `UNIT-003` L216・L226 / `UNIT-010` L343 | 【重要度: Low】`[ASDoQ:理解容易性-非曖昧性（一意性）]` 境界・非同期順序の細部 3点が曖昧である。(1) `UNIT-001` L182 の `APP_STATES`（10状態列挙）に `表4` 参照がない。(2) `UNIT-003` `computeRedBlinkHalfPeriodMs(remainingMs)` で `remainingMs <= 0` および `remainingMs > 60000` のときの挙動（`100ms` / `1000ms` クランプか `RangeError` か）が未規定。(3) `UNIT-010` L343 の `audioController.unlock()` 呼び出し直後の `playBgm("gymnopedie1")` について、`unlock()` が同期で `AudioContext` 生成＋`resume()` を開始し `await` なしでユーザージェスチャ文脈を保つか、非同期完了を待つかが未規定。❌ Before: `APP_STATES（10状態列挙）` / `computeRedBlinkHalfPeriodMs` 定義域外未規定 / `audioController.unlock() を呼んだ直後に playBgm("gymnopedie1") が実行されること。` ✅ After: `APP_STATES` に「（列挙値は表4の内部状態ID 10種と一致）」を添え、`computeRedBlinkHalfPeriodMs` の定義域外動作、および `unlock()` がユーザージェスチャ内で同期的に `AudioContext` を生成・`resume()` 開始した上で `playBgm` を呼ぶ非同期契約を明記する。 | `UNIT-001` `APP_STATES` へ `表4` 参照、`UNIT-003` `computeRedBlinkHalfPeriodMs` へ定義域外クランプ（`<=0 -> 100ms`, `>60000 -> 1000ms`）、`UNIT-006`/`UNIT-010` へ `unlock()` 同期開始契約をすべて追記した。 | Closed |
| R011 | 2026-12-26 | `SW205` 1.2節 L26 / 1.4節 表1 L61 / 5章 L440 | 【重要度: Low】`[ASDoQ:可読性-表記適切性]` 機械チェック・構造クロスリファレンスで検出された軽微な表記項目 3点がある。(1) 1.4節 表1 L61 登録用語 `ステージ分割実装` の本文出現が `0件` である（本文は `Stage 1〜4` 表記）。(2) 1.2節 L26 に指示語「これら」が残存（`dada_check` 検出 1行）。(3) 5章 L440 の導入が 1文のみで `asdoq_lint.py` で希薄見出し節として検出された。❌ Before: L61 `ステージ分割実装`（本文未登場） / L26 `これらは凍結範囲または別工程管理として本設計で変更しない。` / L440 導入 1文 ✅ After: L128 等で「`ステージ分割実装`」を 1回以上使用するか表1 を本文実語へ合わせ、L26 を「上記の対象外ファイル群は凍結範囲または別工程管理として本設計で変更しない。」へ改め、L440 導入を 2文構成にする。 | 3.1節本文へ `ステージ分割実装` を明記、1.2節を「`README.md` ほか対象外の 9項目は、」（指示語回避）へ修正、5章導入を 2文構成へ変更した。 | Closed |

---

## Round 2（差分再確認・完了 / architecture-reviewer）

- **実施日**: 2026-12-26
- **対象文書**: `docs/artifacts/SW205_ソフトウェアアーキテクチャ設計書.md`（版数 `0.1`、全 672行）、`docs/artifacts/TM101_トレーサビリティマトリクス.md`（版数 `0.2`、未変更）
- **不変更確認**: `SW205`・`TM101`・`SW105`・`SWP6`・`REV101_Test.md` はレビュー役未編集（役割の純化）。
- **確定済み機械検証結果の参照**: `docs/process/check_report.md`（`2026-12-26 11:05:52`）`DADA-VERIFY: OK | scope=phase=3 | High=0 / Mid=0 / 要確認=2`。`要確認=2` は本クローズ前の `REV101_Design.md` 11件と引き継ぎ済み `REV101_Test.md` 2件である。`SW205` の曖昧語警告も `0行` へ解消済みである。
- **補助確認（`PYTHONDONTWRITEBYTECODE=1` / `python -B`、読取専用）**:
  - `style_check.py lint`: `SW205` `STYLE-LINT: OK | Mid=0 / 要確認=0`
  - `asdoq_lint.py --profile sw205 --decision off`: `ASDOQ-LINT: OK | High=0 / Mid=0 / 要確認=0`（希薄見出し節 `[]`、`ステージ分割実装` 出現数 `1`、未定義図表参照 `[]`）
  - 独自検算: 禁止語 15語 **`0件`**、表キャプション `表1`〜`表9` 全一致・列数ミスマッチ **`0件`**、Mermaid 4図すべて 10ノード以下、`UNIT` 12件・循環依存 **`0件`**（`UNIT-011` は静的参照のみ）
- **差分再確認と `Closed` 更新根拠**:
  - **`R001`（Closed）**: `UNIT-008`（L303〜L306）・5.4節（L510〜L519）を確認。`globalThis.__cbtWindowController` 公開束縛・`registerBackgroundListeners(deps)` 単体検証・状態改変/障害注入分岐禁止が明記されている。
  - **`R002`（Closed）**: 5.4節（L516）を確認。ポップアップ生成前の `browserContext.addInitScript()` 登録と URL・音声キー絞り込みが明記されている。
  - **`R003`（Closed）**: 5.4節 `表5`（L525〜L543、16要素 `data-testid`）と 6章 `表6`（L552〜L558、`window.__CBT_STATE__` の `{ timer, audio, ending }` 凍結複製スキーマ）および `UNIT-009`・`UNIT-010` 参照を確認。
  - **`R004`（Closed）**: 図4（L420〜L425）を確認。`onJuwacchiStart()`・`startEndingJuwacchi()`・`{ completed, cancelled }` と `UNIT-006`（L276・L286）・`UNIT-010`（L349）の `endingGeneration` 無効化契約が一致している。
  - **`R005`（Closed）**: `UNIT-012`（L382）・6章（L560〜L571）を確認。10ファイル照合正本区分（名前/ライセンス=`SOURCES.md`、サイズ/SHA-256 は 5点=`SOURCES.md`+`SW205`・自作 5点=`SW205` 第6章）が明記されている。
  - **`R006`（Closed）**: `UNIT-001`（L193〜L194）・`表3`（L463〜L468）の 4統一キー、`AUDIO_CONFIG.PICON`（`880Hz`・`150ms`・ピーク `0.30`・`attack 5ms`・`release 15ms`）を確認。待機上限（`2000ms` / `500ms` / `max(duration+500ms, 1500ms)`）と `表6` の `lastStartLatencyMs`・`lastPiconPhase`・`piconEvents`（最大 50件）も確認。
  - **`R007`（Closed）**: 3.1節（L113）・図3（L115〜L126）・`UNIT-011`（L363）の `IN1` 内訳・`UNIT-008` 非依存注記・点線静的参照を確認。
  - **`R008`（Closed）**: 1.2節（L32）・`UNIT-012`（L383〜L384）・`ADR-004`（L618〜L622）・`表8`（L649〜L650）を確認。純 JS 一意確定・OGG 閾値・`AUDIO_CONFIG.GAINS` 直接 `import` 算出式・`headless: false`（`--headless=new`）・`--force-device-scale-factor=1` が明記されている。
  - **`R009`（Closed）**: `UNIT-008`（L304・L310）の `windowsApi` 必須 5メソッド・Phase 4 URL 取得確認注記と、5.2節（L490）の `action.default_popup` 未指定制約を確認。
  - **`R010`（Closed）**: `UNIT-001`（L184）`表4` 参照、`UNIT-003`（L219）定義域外クランプ、`UNIT-006`（L273）・`UNIT-010`（L348）`unlock()` 同期開始契約を確認。
  - **`R011`（Closed）**: 3.1節（L128）`ステージ分割実装`、1.2節（L26）指示語除去、5章冒頭（L448〜L449）2文構成を確認。
- **件数集計（Round 2 終了時点）**:
  - **Closed**: **11件**（`R001`〜`R006`［Mid 6］、`R007`〜`R011`［Low 5］）
  - **Open**: **0件**（**High 0件 / Mid 0件 / Low 0件**）
- **レビュー判定**: **REVIEW: APPROVED**（Open 0件・`dada_verify.py` 終了コード `0`・2周上限内完了。`REV101_Test.md` の `R006` PO 照会待ちおよび `R012` の Phase 4 `test-reviewer` クローズ手続きは引き続き申し送りとする）
