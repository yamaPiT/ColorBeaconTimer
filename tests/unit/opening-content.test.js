/**
 * ファイル名：tests/unit/opening-content.test.js
 * バージョン番号：5.0.0
 * 作成日：2026-12-26
 * プログラマ名：Haru (DADA Programmer)
 * ファイルの概要：UNIT-002 オープニング日英コンテンツが SW105 REQ-001 正本と一字一句一致し、全角コロン 0件・禁止語 15語 0件であることを検証する単体テスト。
 * 対応機能ID（トレーサビリティ）：UNIT-002 / REQ-001, REQ-006 / TC-001, TC-002, TC-003, TC-004, TC-035, TC-036
 */

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { OPENING_SCENES, getOpeningScene } from "../../extension/src/opening-content.js";
import { ASSET_PATHS } from "../../extension/src/constants.js";

/** リポジトリルートおよび SW105 正本パス */
const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const SW105_PATH = path.join(REPO_ROOT, "docs/artifacts/SW105_ソフトウェア要求仕様書.md");

/**
 * 関数名：extractBacktickStrings
 * 戻り値：{string[]} バッククォートで囲まれた部分文字列の配列
 * 引数：{string} text - 抽出元文字列
 * 関数の概要：マークダウン行からバッククォート囲みの文字列リテラルを順序どおりに抽出する。
 * 対応機能ID（トレーサビリティ）：UNIT-002
 * @param {string} text
 * @returns {string[]}
 */
function extractBacktickStrings(text) {
  const results = [];
  for (const match of text.matchAll(/`([^`]+)`/g)) {
    results.push(match[1]);
  }
  return results;
}

/**
 * 関数名：extractJapaneseQuotedTerms
 * 戻り値：{string[]} 日本語カギカッコ「...」で囲まれた語句配列
 * 引数：{string} text - 抽出元文字列
 * 関数の概要：SW105 の禁止語定義文から「...」で囲まれた語句のみを抽出する。
 * 対応機能ID（トレーサビリティ）：UNIT-002 / REQ-006
 * @param {string} text
 * @returns {string[]}
 */
function extractJapaneseQuotedTerms(text) {
  const results = [];
  for (const match of text.matchAll(/「([^」]+)」/g)) {
    results.push(match[1]);
  }
  return results;
}

/**
 * 関数名：loadForbiddenTermsFromSw105
 * 戻り値：{string[]} SW105 から動的に抽出した禁止語 15語の配列
 * 引数：なし
 * 関数の概要：SW105 表1（8文字列）・REQ-006 処理(9)（2語）・処理(11)（5語句）を解析して禁止語 15語をメモリ上へ構築する。
 * 対応機能ID（トレーサビリティ）：UNIT-002 / REQ-006 / TC-035, TC-036, TC-039
 * @returns {string[]}
 */
function loadForbiddenTermsFromSw105() {
  const sw105Text = fs.readFileSync(SW105_PATH, "utf8");
  const lines = sw105Text.split(/\r?\n/);

  // 1. 表1の禁止名称リスト行から「合計8文字列である」より前の 8文字列を抽出する
  const table1Line = lines.find((line) => line.startsWith("| 禁止名称リスト |"));
  assert.ok(table1Line, "SW105 表1の禁止名称リスト行が見つかりません");
  const table1Scope = table1Line.split("合計8文字列である")[0];
  const forbiddenNames = extractJapaneseQuotedTerms(table1Scope);
  assert.equal(forbiddenNames.length, 8, "禁止名称リストは 8文字列である必要があります");

  // 2. REQ-006 処理(9) 行から禁止文言 2語を抽出する
  const proc9Line = lines.find((line) => line.includes("処理（9）表現規制"));
  assert.ok(proc9Line, "SW105 REQ-006 処理(9) 行が見つかりません");
  const proc9Scope = proc9Line.split("を書かない")[0];
  const forbiddenTwoWords = extractJapaneseQuotedTerms(proc9Scope);
  assert.equal(forbiddenTwoWords.length, 2, "表現規制禁止語は 2語である必要があります");

  // 3. REQ-006 処理(11) 行から旧位置づけ禁止 5語句を抽出する
  const proc11Line = lines.find((line) => line.includes("処理（11）位置づけと特徴"));
  assert.ok(proc11Line, "SW105 REQ-006 処理(11) 行が見つかりません");
  const proc11Scope = proc11Line.split("を記載しない")[0].split("文書内に")[1];
  const forbiddenFiveTerms = extractJapaneseQuotedTerms(proc11Scope);
  assert.equal(forbiddenFiveTerms.length, 5, "旧位置づけ禁止語句は 5語句である必要があります");

  return [...forbiddenNames, ...forbiddenTwoWords, ...forbiddenFiveTerms];
}

/**
 * 関数名：loadExpectedScenesFromSw105
 * 戻り値：{Array<{sceneNumber: number, title: string | null, jaLines: string[], enLines: string[]}>} SW105 から抽出した第1〜第4シーン定義
 * 引数：なし
 * 関数の概要：SW105 REQ-001 セクションの第1〜第4シーン仕様行をパースし、期待タイトルと日英各行を取得する。
 * 対応機能ID（トレーサビリティ）：UNIT-002 / REQ-001
 */
function loadExpectedScenesFromSw105() {
  const sw105Text = fs.readFileSync(SW105_PATH, "utf8");
  const lines = sw105Text.split(/\r?\n/);

  const sceneHeaders = [
    "処理（第1シーン・DADA開発説明）",
    "処理（第2シーン・連想ゲーム1）",
    "処理（第3シーン・連想ゲーム2）",
    "処理（第4シーン・連想ゲーム3）",
  ];

  // 各シーンのブロックを SW105 REQ-001 から切り出して本文行を集める
  return sceneHeaders.map((headerText, idx) => {
    const startIdx = lines.findIndex((line) => line.includes(headerText));
    assert.ok(startIdx >= 0, `SW105 に ${headerText} が見つかりません`);

    let title = null;
    const jaLines = [];
    const enLines = [];

    for (let i = startIdx + 1; i < lines.length; i++) {
      const line = lines[i];
      if (line.includes("- 処理（")) {
        break;
      }

      if (line.includes("タイトル:")) {
        title = extractBacktickStrings(line)[0];
      } else if (/日本語\d+行目:/.test(line)) {
        jaLines.push(extractBacktickStrings(line)[0]);
      } else if (/英語\d+行目:/.test(line)) {
        enLines.push(extractBacktickStrings(line)[0]);
      }
    }

    return {
      sceneNumber: idx + 1,
      title,
      jaLines,
      enLines,
    };
  });
}

describe("UNIT-002: SW105 REQ-001 との一字一句一致と全角コロン検査 (TC-001〜TC-004)", () => {
  it("第1〜第4シーンのタイトル・日英本文が SW105 REQ-001 正本と一字一句一致し、全角コロンを含まない", () => {
    // Arrange (準備): SW105 正本から第1〜第4シーンの期待文言を動的抽出する
    const expectedScenes = loadExpectedScenesFromSw105();

    // Act (実行) & Assert (検証): OPENING_SCENES と getOpeningScene の文言・全角コロン不在を検証する
    assert.equal(OPENING_SCENES.length, 4);
    assert.equal(Object.isFrozen(OPENING_SCENES), true);

    for (const expected of expectedScenes) {
      const actual = getOpeningScene(expected.sceneNumber);
      assert.equal(actual.sceneNumber, expected.sceneNumber);
      assert.equal(actual.title, expected.title);
      assert.deepEqual(actual.jaLines, expected.jaLines);
      assert.deepEqual(actual.enLines, expected.enLines);

      // タイトル・日本語・英語・alt の全文字列に全角コロン「：」が 0件であることを検証する
      const allStrings = [
        actual.title ?? "",
        actual.imageAlt ?? "",
        ...actual.jaLines,
        ...actual.enLines,
      ];
      for (const text of allStrings) {
        assert.equal(text.includes("："), false, `Full-width colon found in scene ${actual.sceneNumber}: ${text}`);
      }
    }
  });

  it("各シーンのボタン構成・画像パス・BGM キーが仕様どおりで、範囲外指定で RangeError を送出する", () => {
    // Arrange (準備): 期待メタデータと範囲外入力を用意する
    const invalidSceneNumbers = [0, 5, -1, 1.5, NaN, null, "1"];

    // Act (実行): 第1〜第4シーンを取得する
    const s1 = getOpeningScene(1);
    const s2 = getOpeningScene(2);
    const s3 = getOpeningScene(3);
    const s4 = getOpeningScene(4);

    // Assert (検証): メタデータ一致と範囲外 RangeError 送出を確認する
    assert.equal(s1.hasBack, false);
    assert.equal(s1.hasNext, true);
    assert.equal(s1.bgmKey, null);
    assert.equal(s1.imagePath, null);

    assert.equal(s2.hasBack, true);
    assert.equal(s2.hasNext, true);
    assert.equal(s2.bgmKey, "gymnopedie1");
    assert.equal(s2.imagePath, ASSET_PATHS.IMAGES.fountain);

    assert.equal(s3.hasBack, true);
    assert.equal(s3.hasNext, true);
    assert.equal(s3.bgmKey, "cosmicHeartbeat");
    assert.equal(s3.imagePath, ASSET_PATHS.IMAGES.threeFace);

    assert.equal(s4.hasBack, true);
    assert.equal(s4.hasNext, true);
    assert.equal(s4.bgmKey, "spaceAdventureSynth");
    assert.equal(s4.imagePath, null);

    for (const invalid of invalidSceneNumbers) {
      assert.throws(() => getOpeningScene(invalid), RangeError);
    }
  });
});

describe("UNIT-002 / Stage 1 成果物: 禁止語 15語の動的抽出検査 (TC-035, TC-036, TC-039)", () => {
  it("SW105 から動的抽出した禁止語 15語がオープニング本文と Stage 1 全ソース・テストに 0件である", () => {
    // Arrange (準備): SW105 から禁止語 15語を構築し、検査対象ファイル群を読み込む
    const forbiddenTerms = loadForbiddenTermsFromSw105();
    const targetFiles = [
      "extension/src/constants.js",
      "extension/src/opening-content.js",
      "extension/src/timer-logic.js",
      "extension/src/long-press.js",
      "tests/unit/timer-logic.test.js",
      "tests/unit/compliance-assets.test.js",
      "tests/unit/opening-content.test.js",
      "tests/unit/long-press.test.js",
    ];

    // Act (実行) & Assert (検証): 大文字・小文字区別なしで全ファイルおよびシーン文言に 0件であることを検証する
    assert.equal(forbiddenTerms.length, 15);
    for (const relPath of targetFiles) {
      const contentLower = fs.readFileSync(path.join(REPO_ROOT, relPath), "utf8").toLowerCase();
      for (const term of forbiddenTerms) {
        assert.equal(
          contentLower.includes(term.toLowerCase()),
          false,
          `Forbidden term detected in ${relPath}: ${term}`,
        );
      }
    }

    // 「風」を含む正当な表現が opening-content に残存していても禁止語として誤検知されないことも確認する
    const scene4Joined = getOpeningScene(4).jaLines.join("\n");
    assert.equal(scene4Joined.includes("レトロフューチャー風"), true);
  });
});
