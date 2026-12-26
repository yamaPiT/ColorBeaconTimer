/**
 * ファイル名：tests/unit/compliance-assets.test.js
 * バージョン番号：5.0.0
 * 作成日：2026-12-26
 * プログラマ名：Haru (DADA Programmer)
 * ファイルの概要：UNIT-001 に関わる流用 10ファイルの実在・バイト数・SHA-256・SOURCES.md 整合性および AUDIO_CONFIG の検証を行う単体テスト。
 * 対応機能ID（トレーサビリティ）：UNIT-001 / REQ-001, REQ-005, REQ-006 / TC-012, TC-031, TC-032, TC-041
 */

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import {
  ASSET_PATHS,
  AUDIO_CONFIG,
  JUWACCHI_GAIN,
} from "../../extension/src/constants.js";

/** リポジトリルートディレクトリ */
const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const EXTENSION_DIR = path.join(REPO_ROOT, "extension");
const SW205_PATH = path.join(REPO_ROOT, "docs/artifacts/SW205_ソフトウェアアーキテクチャ設計書.md");

/**
 * 関数名：computeSha256
 * 戻り値：{string} 64文字小文字16進数の SHA-256 ダイジェスト
 * 引数：{string} filePath - 対象ファイルの絶対パス
 * 関数の概要：指定ファイルのバイト列から SHA-256 ハッシュ値を計算する。
 * 対応機能ID（トレーサビリティ）：UNIT-001 / TC-041
 * @param {string} filePath
 * @returns {string}
 */
function computeSha256(filePath) {
  // ファイルを同期読み込みして SHA-256 ダイジェストを生成する
  const buffer = fs.readFileSync(filePath);
  return crypto.createHash("sha256").update(buffer).digest("hex");
}

/**
 * 関数名：parseSw205AssetExpectations
 * 戻り値：{Map<string, {bytes: number, sha256: string}>} ファイル名をキーとする期待サイズと SHA-256 のマップ
 * 引数：{string} sw205Text - SW205 マークダウン全文
 * 関数の概要：SW205 第5章表3および第6章のアセット実測値定義を動的抽出し、ハードコードを避けて照合基準を構築する。
 * 対応機能ID（トレーサビリティ）：UNIT-001 / TC-041
 * @param {string} sw205Text
 * @returns {Map<string, {bytes: number, sha256: string}>}
 */
function parseSw205AssetExpectations(sw205Text) {
  const expectedMap = new Map();

  // 第5章 表3の音声 4ファイル行を抽出する
  const tableRowPattern = /\|\s*`[^`]+`[^|]*\|\s*`extension\/assets\/audio\/([^`]+)`\s*\|[^|]*?([\d,]+)\s*bytes\s*\|\s*`([0-9a-f]{64})`/g;
  for (const match of sw205Text.matchAll(tableRowPattern)) {
    const fileName = match[1];
    const bytes = Number(match[2].replaceAll(",", ""));
    const sha256 = match[3];
    expectedMap.set(fileName, { bytes, sha256 });
  }

  // 第6章の流用画像・アイコン 6ファイル箇条書きを抽出する
  const bulletPattern = /-\s*`([^`]+)`:\s*`([\d,]+)`\s*bytes\s*\/\s*SHA-256\s*`([0-9a-f]{64})`/g;
  for (const match of sw205Text.matchAll(bulletPattern)) {
    const fileName = match[1];
    const bytes = Number(match[2].replaceAll(",", ""));
    const sha256 = match[3];
    expectedMap.set(fileName, { bytes, sha256 });
  }

  return expectedMap;
}

describe("UNIT-001: 流用アセット 10ファイルの実在・SHA-256・SOURCES.md 整合 (TC-041)", () => {
  it("ASSET_PATHS に定義された画像3点・音声4点・アイコン3点および SOURCES.md がすべて実在する", () => {
    // Arrange (準備): 10ファイルと SOURCES.md の相対パス一覧を収集する
    const relativePaths = [
      ...Object.values(ASSET_PATHS.IMAGES),
      ...Object.values(ASSET_PATHS.AUDIO),
      ...Object.values(ASSET_PATHS.ICONS),
    ];

    // Act (実行) & Assert (検証): 10ファイル＋SOURCES.md が欠落なく実在することを確認する
    assert.equal(relativePaths.length, 10);
    for (const relPath of relativePaths) {
      const absPath = path.join(EXTENSION_DIR, relPath);
      assert.equal(fs.existsSync(absPath), true, `Missing asset: ${relPath}`);
    }
    const sourcesAbsPath = path.join(EXTENSION_DIR, ASSET_PATHS.SOURCES);
    assert.equal(fs.existsSync(sourcesAbsPath), true, "Missing SOURCES.md");
  });

  it("流用 10ファイルのサイズ・SHA-256 が SW205 および SOURCES.md の記録と一致する", () => {
    // Arrange (準備): SOURCES.md と SW205 から照合基準を読み込む
    const sourcesText = fs.readFileSync(path.join(EXTENSION_DIR, ASSET_PATHS.SOURCES), "utf8");
    const sw205Text = fs.readFileSync(SW205_PATH, "utf8");
    const sw205Expectations = parseSw205AssetExpectations(sw205Text);
    const relativePaths = [
      ...Object.values(ASSET_PATHS.IMAGES),
      ...Object.values(ASSET_PATHS.AUDIO),
      ...Object.values(ASSET_PATHS.ICONS),
    ];

    // Act (実行) & Assert (検証): 全 10件のファイル名・サイズ・SHA-256・SOURCES.md 記載を照合する
    assert.equal(sw205Expectations.size, 10);
    for (const relPath of relativePaths) {
      const fileName = path.basename(relPath);
      const absPath = path.join(EXTENSION_DIR, relPath);
      const actualBytes = fs.statSync(absPath).size;
      const actualSha256 = computeSha256(absPath);
      const expected = sw205Expectations.get(fileName);

      assert.ok(expected, `Expected SW205 entry for ${fileName}`);
      assert.equal(actualBytes, expected.bytes, `Byte size mismatch for ${fileName}`);
      assert.equal(actualSha256, expected.sha256, `SHA-256 mismatch for ${fileName}`);

      // SOURCES.md の表内にファイル名およびライセンス記載が存在することを確認する
      const rowMatch = sourcesText
        .split(/\r?\n/)
        .find((line) => line.startsWith(`| ${fileName} |`));
      assert.ok(rowMatch, `SOURCES.md missing row for ${fileName}`);
      assert.match(rowMatch, /(MIT License|Public Domain|PD-1923|VOICEVOX)/);

      // SOURCES.md にサイズ・SHA-256 の記載がある 5点は SOURCES.md 側とも一致確認する
      if (rowMatch.includes("SHA-256")) {
        assert.equal(rowMatch.includes(expected.sha256), true, `SOURCES.md SHA-256 mismatch for ${fileName}`);
        const formattedBytes = expected.bytes.toLocaleString("en-US");
        assert.equal(rowMatch.includes(formattedBytes), true, `SOURCES.md byte size mismatch for ${fileName}`);
      }
    }
  });
});

describe("UNIT-001: AUDIO_CONFIG ゲイン・ピコン・待機上限の仕様整合 (TC-012, TC-032)", () => {
  it("AUDIO_CONFIG.GAINS・JUWACCHI_GAIN・PICON・TIMEOUTS が SW205 設計値と完全一致する", () => {
    // Arrange (準備): SW205 3.2節・5.1節で定められた期待値を用意する
    const expectedGains = {
      gymnopedie1: 1.0,
      cosmicHeartbeat: 0.22,
      spaceAdventureSynth: 0.18,
      juwacchi: 0.17,
    };
    const expectedPicon = {
      frequencyHz: 880,
      durationMs: 150,
      peakGain: 0.30,
      attackMs: 5,
      releaseMs: 15,
    };
    const expectedTimeouts = {
      piconWaitMs: 500,
      juwacchiLoadMs: 2000,
      juwacchiMinPlayWaitMs: 1500,
      juwacchiPlayMarginMs: 500,
    };

    // Act (実行) & Assert (検証): 各定数と別名定数の一致を確認する
    assert.deepEqual(AUDIO_CONFIG.GAINS, expectedGains);
    assert.equal(AUDIO_CONFIG.JUWACCHI_GAIN, expectedGains.juwacchi);
    assert.equal(JUWACCHI_GAIN, expectedGains.juwacchi);
    assert.deepEqual(AUDIO_CONFIG.PICON, expectedPicon);
    assert.deepEqual(AUDIO_CONFIG.TIMEOUTS, expectedTimeouts);
  });
});
