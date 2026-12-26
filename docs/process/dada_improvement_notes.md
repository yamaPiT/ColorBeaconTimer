# DADAプロセス v7.3.3 改善メモ（実運用観察記録）

本ファイルは、`ColorBeaconTimer` を `SW105 v5.0` 原点から白紙再構築する過程（Phase 0〜5）で発見した、DADAプロセス v7.3.3 自体の違和感・詰まり・改善案を逐次記録するメモです。

| # | Phase | 重大度 | 対象箇所 | 観察内容・課題 | 改訂案 |
| :--- | :--- | :---: | :--- | :--- | :--- |
| IMP-001 | Phase 0 | Mid | `docs/guidelines/revision_guide.md` / `dada-process/SKILL.md` | 既存の承認済み `SW105` を原点に `SWP6`・`SW205`・コード・テストを白紙再構築する際、旧 `.regression_baseline.json` や旧 `REV101_*.md`・`BUG101`・`impl_progress.md` をどう初期化すべきか手順が未定義（残すと旧ベースラインとの誤デグレード検知や旧レビュー指摘の混入が起きる）。 | 「要件原点クリーンリビルド」パターン（初期化対象リスト・保全対象リスト・`.regression_baseline.json` のリセット扱い）をガイドに追記する。 |
| IMP-002 | Phase 0 | Low | `docs/guidelines/upgrade_guide.md` / `tools/release_audit.py` | Git Worktree + 標準サンドボックス環境では、ワークスペース外の `.git/worktrees/...` へのアクセスがブロックされ、`git` コマンドや `release_audit.py --scope git-history` が警告・制限に当たる。 | Worktree 運用時の検証手順（通常クローンまたは CI での履歴監査案内は v7.3.3 で追記済みだが、エージェント側サンドボックスの切替指針も簡潔に添えると迷わない）。 |
| IMP-003 | Phase 0 | Low | `SW105`（運用観点） / `requirements-engineer` | `SW105 v5.0` 冒頭・1.2節に「既存プログラム（`extension/` `"4.8.0"`）の動作を完全維持するリベース版」という改訂経緯記述が残っており、純粋な要件原点から白紙再構築すると文脈上の違和感が生じる。 | 要件本文（SSOT）と改訂経緯（バージョン履歴・リベース理由）を厳格に分離し、1.1/1.2 節には現版の不変要件のみを書く規約を強化するとよい。 |
| IMP-004 | Phase 0 | Low | `docs/guidelines/upgrade_guide.md` 第 7 章 / `tools/setup_adapter.py` | `upgrade_guide.md` 第 8 章の `--client auto` は `.github/` の存在だけで不在の `.github/copilot-instructions.md` を新規生成しようとする（既存入口の差分点検目的と乖離）。 | `setup_adapter.py generate --client auto` に「既存入口ファイルのみ対象」オプション（または `--dry-run` / `--check-existing`）を設けると安全になる。 |
| IMP-005 | Phase 0 | Low | `tools/agent_def_check.py` | 従来型プログラム案件に対して `agent_def_check.py all` を実行すると、`SW205` のエージェント定義専用欄（「レイヤー」「成果物パス」）や `EV-001` 未定義を Mid 指摘 13 件として出力し、アップグレード確認時にノイズと感じやすい。 | `--scan .agents` のような DADA 本体整合モード（または `--dada-self-check`）を用意するか、`upgrade_guide.md` に「従来型案件では SW205/SWP6 への Mid は対象外ノイズ」と明記すると親切。 |
| IMP-006 | Phase 2 | Mid | `tools/asdoq_lint.py` (`RULE-606`) | Markdown 表の列区切り `\|` をまたいで二重ヲ格（`RULE-606`）を誤検知する（例: `を表示中 \| CODE ボタンを`）。 | 表行はセル単位に分割してから助詞重複判定する。 |
| IMP-007 | Phase 2 | Mid | `test-engineer/references/SWP6_skeleton.md` | スケルトン第3.3節に「PO 実施項目は書かない」とある一方、実案件では `H-01`〜`H-03` との対応明示が必要になり判断に迷う。 | 「AI 手動（`SWP6` 合否対象）」と「PO 連携（`SWP6` 合否対象外）」の書き分け標準欄・注記例をスケルトンへ追加する。 |
| IMP-008 | Phase 2 | Mid | `docs/templates/` / `tools/dada_verify.py` / `tools/asdoq_lint.py` | `TM101` の標準テンプレートが未配置で、`dada_verify.py --phase 2` の標準走査対象外。また他文書表参照（例: `SW105 表4`）を未定義表参照として警告する。 | `TM101` テンプレート配置と `--phase` 連動、および `<文書ID> 表N` 形式の外部参照除外を実装する。 |
| IMP-009 | Phase 2 | Low | `test-engineer/SKILL.md` / `asdoq_writing_rules.md` | `REQ-006` のように開発文書自身も禁止語検査対象に含まれる場合、テスト仕様書本文に禁止語リテラルを転記すると自己違反になる。 | 「禁止語リストは元仕様書参照または外部定義で表現する」指針を追記する。 |
| IMP-010 | Phase 2 | Low | `tools/dada_check.py` / `requirements-reviewer` | 承認済 `SW105` 内でも製品名と日本語本文の表記ゆれ（「カラービームタイマー」と `ColorBeaconTimer`）がすり抜けていた。 | 用語定義・製品名との微細表記ゆれ検出補助（要確認レベル）があると上流で気づける。 |
| IMP-011 | Phase 2 | Low | `tools/dada_verify.py` / `docs/guidelines/` | サンドボックス等のネットワーク遮断環境で `--decision auto` 実行時、毎回 HTTP 403 WARN が標準出力に出る。 | 遮断環境では `--decision off` 推奨または環境に応じた静粛ログ案内をガイドへ追記する（WARN 文言も「課金切れ」固定ではなく HTTP 403 等の理由に即した表現が望ましい）。 |
| IMP-012 | Phase 2 | Low | `.agents/skills/test-engineer/SKILL.md` | `style_check.py snapshot` の初回取得タイミング（レビュー前か承認確定後か）の記述が曖昧。 | 新規作成時・修正時・承認時のスナップショット取得タイミングを明文化する。 |
| IMP-013 | Phase 2 | Mid | `tools/asdoq_lint.py` | 単一ファイル `SWP6` 検証時、Phase 2 で未実施プレースホルダ維持の `5.1`・`6.1`・`6.2` が「1文以下の希薄見出し節」として警告される。 | `--phase 2` 指定時は `SWP6` 第 5〜6 章プレースホルダ節を希薄判定から除外する。 |
| IMP-014 | Phase 2 | Mid | `tools/dada_check.py` | `SWP6` と `TM101` の Phase 5 連携集合（`H-01`〜`H-03`）の手作業同期ズレ（`R001`/`R002`）が機械検証をすり抜けた。 | `SWP6` ↔ `TM101` 間の Phase 5 連携・`TC-ID` 集合一致を自動照合するチェックを追加する。 |
| IMP-015 | Phase 2 | Low | `tools/dada_check.py` / `test-reviewer/SKILL.md` | `REV101` の ASDoQ タグ記法が旧文書 `【ASDoQ:...】` と現行 `[ASDoQ:特性-副特性]` で揺れがある。 | チェックツールで `[ASDoQ:...]` 統一形式を検査・案内する。 |
| IMP-016 | Phase 2 | Mid | `tools/dada_check.py`（未解決 `REV101` メッセージ） | 未解決 `REV101` の誘導文言に「対応してステータスを Closed / 解決済（承認済） にする」とあり、作成役が役割の純化に反して `Closed` を誤更新するリスクがある。 | 「作成役は `解決済（再確認待ち）` 止め、レビュー役のみ `Closed`」へ修正する。 |
| IMP-017 | Phase 2 | Low | `test-engineer/references/SWP6_skeleton.md` / `test-reviewer` | レビュー提案（`R011`）で小見出し `3.3.1`/`3.3.2` 追加を提案したが、`SWP6_skeleton.md` の見出し追加禁止ルールと衝突した。 | スケルトン側で Phase 5 連携区分枠を標準化するか、見出し許容範囲を明文化する。 |
| IMP-018 | Phase 2 | Low | `tools/dada_check.py` | Round 2 修正で `SWP6` `表5` に追記した 6 TC が `TM101` 表3 `表5` 行に未反映となる片側更新漏れ（`R012`）が起きた。 | `SWP6`「網羅性の確認」と `TM101` 表3 の `表1`〜`表6` 集合も機械照合対象に加える。 |
| IMP-019 | Phase 3 | Mid | `tools/asdoq_dictionary.json` / `SW205_skeleton.md` | スケルトン必須見出し `### 8.2 SWP6のTBD解消` 自体が `tbd_unresolved` High として誤検知された。 | 「TBD解消」等の既解消表現を辞書除外するか、見出し文言を見直す。 |
| IMP-020 | Phase 3 | Mid | `tools/dada_check.py` (`TBD_PLAN_HINTS`) | 既解決記録（`TBD-01`・解決済み）への言及が `tbd_unresolved` Mid に引っかかる。 | `TBD_PLAN_HINTS` に「解決済」を追加し、既解決 ID 参照の誤検知を抑止する。 |
| IMP-021 | Phase 3 | Low | `tools/style_check.py` (`long_sentence`) | `UNIT` 定義の `対応テスト` 行（`TC-001`〜`TC-047` 等の ID 列挙）が自然文 110 字制限に引っかかる。 | ID 列挙メタフィールド行を文長計測対象から除外する。 |
| IMP-022 | Phase 3 | Mid | `tools/dada_check.py` | `SW205` `UNIT` 定義・`SW205` 表7・`TM101` 表1〜表3 の 3 者双方向一致チェックが未自動化で手書き確認が必要だった。 | Phase 3 機械検証へ `UNIT↔REQ↔TC` 双方向整合チェックを追加する。 |
| IMP-023 | Phase 3 | Mid | `asdoq_checklist.md` / `SW205_skeleton.md` | 設計書内で `data-testid` や `window.__CBT_STATE__` 固定と述べつつ一覧・スキーマ定義を欠くパターンを機械検出できない。 | 設計チェックリストまたは任意助言に「テスト観測キー定義表の有無」を追加する。 |
| IMP-024 | Phase 3 | Low | `SW205` テンプレート注記（MV3 向け） | MV3 固有の自動テスト定石（`chrome.action.onClicked` 再呼出制約、`context.addInitScript`、`action.default_popup` 未指定等）が漏れやすい。 | Web/拡張機能向けの設計観点チェックリストまたは参考注記を整備する。 |
| IMP-025 | Phase 3 | Low | `tools/style_check.py` / `tools/dada_check.py` | Markdown 表内の絶対値縦棒 `\|sample\|` による列分裂が機械検出されない。 | `REV101_*.md` 等のテーブル行で列数不一致・未エスケープ縦棒を検出する。 |
| IMP-026 | Phase 3 | Low | `tools/style_check.py` / `tools/asdoq_lint.py` | 長大段落判定でコードスパン内の英語識別子が実長カウントされ、実質 2 文でも `long_paragraph` 扱いになる。 | コードスパンを短縮プレースホルダ長で計測する。 |
| IMP-027 | Phase 3 | Low | `architecture-reviewer` ほかレビュアー共通 | `REV101_Design.md` `R011` の `✅ After` 例文自体に指示語「上記」が含まれており、そのまま転記すると `dada_check.py` 第 4 条違反になる。 | レビュー役の `✅ After` 執筆チェックへ「指示語・曖昧語非混入」を追加する。 |
| IMP-028 | Phase 3 | Low | `tools/asdoq_lint.py` | 文書中盤へ表を挿入してリナンバリングする際、内部表番号と外部文書表番号（例: `SW105 表5`）の取り違えリスクがある。 | 内部表番号の連続性と外部文書修飾付き参照の分離チェックを追加する。 |
| IMP-029 | Phase 4 | **High** | `tools/dada_check.py` / `dada-process/SKILL.md` | **役割分離と先行 `dada_verify.py --phase 4` の衝突**: 作成役は `BUG101` を `解決済（再確認待ち）` 止めにする義務があるが、`dada_check.py` 4章（帳票）と 5章（報告）の両方が `解決済（再確認待ち）` を `High` 停止かつ二重計上するため、レビュー前の確定検証が必ず `NG (High=2)` になる。 | `--pre-review` 区分を設けるか、`解決済（再確認待ち）` はレビュー前は `要確認`（1件集約）とし、ゲート通過時のみ `High` 化する。 |
| IMP-030 | Phase 4 | Mid | `tools/dada_check.py`（`SWP6` 6.2節判定） | 同一行に `Pass` と `Fail` を含む行（例: `**判定: Pass**（...、Fail 0件・Skip 0件）`）をプレースホルダと誤認し「未記入 High」にする。 | `Pass / Conditional Pass / Fail` のスラッシュ区切り形式のみ除外し、実績行の誤検知をなくす。 |
| IMP-031 | Phase 4 | Low | `docs/guidelines/` / Playwright 運用指針 | 実 OGG 3.7MB 初回デコード遅延（`1106ms`）は単体テスト全Passでは見つからず総合テストで顕在化（`B001`）。また Playwright は別 spec 実行時に `test-results/` を消去するため手動証跡の保全に注意が必要。 | 総合テスト手順に「大容量アセットの実機事前先読み確認」と「手動証跡の保存先保全」の注記を加える。 |
| IMP-032 | Phase 4 | Mid | `tools/dada_check.py` (`code`) | `dada_check.py code` の Skip 検知が Python 7構文中心で、JS/Playwright の `.skip` / `test.fixme` は未検知。 | JS/TS/Playwright の Skip 構文（`.skip(`, `test.skip`, `test.fixme`, `it.skip`）を検知対象に追加する。 |
| IMP-033 | Phase 4 | Low | `.agents/skills/programmer/SKILL.md` | `B001` 修正後の `TC-002` 実測値が `BUG101`（`1.00ms`）と `SWP6`（`1.40ms`）で揺れていた。 | 最終再テスト実行ログの値を単一参照元として `BUG101`・`SWP6` へ転記する手順を明記する。 |
| IMP-034 | Phase 4 | Low | `.agents/skills/dada-process/SKILL.md` | `code-reviewer` が `BUG101` を `Closed` にした直後、`check_report.md`（旧キャッシュ `High=2`）が陳腐化する。 | `code-reviewer` 完了後に `--reuse-cache` なしの `dada_verify.py --phase 4` 再実行をフロー標準へ明記する。 |
| IMP-035 | Phase 4 | Mid | `tools/dada_check.py` (`report`) | `BUG101` で `B001` が `Closed` になった後、`SWP6` 6.1/6.3節や `TM101` L14 に旧表記「再確認待ち」が残留しても検知されない。 | `BUG101 Closed` ID の他文書内「再確認待ち」残留を機械検出する。 |
| IMP-036 | Phase 4 | Low | `test-engineer/references/SWP6_skeleton.md` | 第 1〜4 章（計画）を凍結したまま第 5〜6 章を締結する運用で、`TBD（Phase 3で確定）` が 50 箇所以上残留し紛らわしい。 | 1.3節または 5.1節に「計画章は凍結・確定値は 5.1節/`SW205`/`TM101` 参照」の定型注記を設ける。 |
| IMP-037 | Phase 4 | Low | `tools/dada_check.py` | Phase 2 `R004` で 6項目化を是正した `TC-034` が Phase 4 テスト実装で `#4` 欠落（`R013`）となる回帰漏れが起きた。 | 重要チェックリスト項目数（例: 禁止方式6項目）のテストアサート対応チェックを検討する。 |
| IMP-038 | Phase 4 | Low | `docs/guidelines/coding_guidelines.md` | 仕様許容誤差（`5秒 ±0.2秒` = `5200ms`）に対してテスト側マジックナンバー `5250ms` が混入した（`R018`）。 | テストコードでも `UNIT-001` 等の仕様許容誤差定数を直接参照する指針を 1 行追記する。 |
| IMP-039 | Phase 5 (CI) | **High** | `tools/release_audit.py` / `tests/test_v732_improvements.py` / `tests/test_v733_improvements.py` | **Linux CI での DADA 共通テスト 2 件失敗バグ**: `_sanitize_root_display()` はホーム配下パス（`C:\Users\...` / `/home/...`）のみ `<repo-root>` に置換するが、テスト側（`test_v732_improvements.py:125`, `test_v733_improvements.py:225`）が `tempfile.TemporaryDirectory()` の結果を無条件で `res["root"] == "<repo-root>"` とアサートしている。Windows では通るが、Ubuntu CI（`/tmp/...`）では必ず失敗する。 | `_sanitize_root_display()` を常に `<repo-root>` 返却へ統一するか、テスト側でホーム配下パス時と `/tmp` 時を正しく検証する（`TMPDIR` を `$HOME` 配下に置けば一時回避可）。 |

---

## 全工程総括サマリ（Phase 0〜4 完走時点）

- **記録件数**: 全 **39 件**（`IMP-001`〜`IMP-039`）
  - **High**: **2 件**（`IMP-029`, `IMP-039`）
  - **Mid**: **14 件**（`IMP-001`, `006`, `007`, `008`, `013`, `014`, `016`, `019`, `020`, `022`, `023`, `030`, `032`, `035`）
  - **Low**: **23 件**（運用ガイド・誤検知低減・テンプレート注記・ツール補助）
- **優先度の高い DADA プロセス改訂案 TOP 6**:
  1. **`IMP-039`（High・CI バグ）**: `tools/release_audit.py` の `_sanitize_root_display()` と `tests/test_v732_improvements.py:125`・`test_v733_improvements.py:225` の `/tmp` 前提不一致により Ubuntu GitHub Actions で必ず失敗するバグの修正。
  2. **`IMP-029`（High）**: 作成役が `BUG101` を `解決済（再確認待ち）` 止めにする役割分離規約と、`dada_check.py` 4章/5章がそれを二重に `High` 停止する矛盾の解消（`--pre-review` 区分、または `要確認` 集約化）。
  3. **`IMP-030`（Mid）**: `dada_check.py` の `SWP6` 6.2節総合判定抽出で、`**判定: Pass**（Fail 0件・Skip 0件）` をプレースホルダと誤認する正規表現修正。
  4. **`IMP-006` / `013` / `019` / `020`（Mid）**: `asdoq_lint.py` / `dada_check.py` / `asdoq_dictionary.json` の誤検知低減（表列 `|` またぎ二重ヲ格、`SWP6` Phase 2 プレースホルダ、`### 8.2 SWP6のTBD解消` 見出し、既解決 `TBD-01`）。
  5. **`IMP-008` / `014` / `022` / `035`（Mid）**: `TM101` 標準テンプレート配置と、`SWP6`↔`SW205`↔`TM101`↔`BUG101` 間の自動整合チェック（`Phase 5 連携`・`表5` 集合・`UNIT↔REQ↔TC` 双方向・`BUG101 Closed` 後の「再確認待ち」残留）。
  6. **`IMP-016` / `032` / `001`（Mid）**: 未解決 `REV101` 誘導文言の役割純化（「作成役は `解決済（再確認待ち）` 止め」）、`dada_check.py code` の JS/Playwright Skip 構文対応、および既存 `SW105` 原点の白紙再構築（クリーンリビルド）手順のガイド化。
