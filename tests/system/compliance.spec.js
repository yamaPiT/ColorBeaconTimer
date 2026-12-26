/**
 * ファイル名：tests/system/compliance.spec.js
 * バージョン番号：5.0.0
 * 作成日：2026-12-26
 * プログラマ名：Haru (DADA Programmer)
 * ファイルの概要：ジュワッチ許諾表記、禁止語 15語（SW105 動的抽出・リテラル直書きなし）、許容「風」境界値、配布文書出典/SHA-256、manifest 132文字境界、位置づけ・2特徴、README 簡素化、外部通信不在・流用アセット整合を検証する Playwright 総合テスト。
 * 対応機能ID（トレーサビリティ）：UNIT-001, UNIT-002, UNIT-006, UNIT-009, UNIT-011, UNIT-012 / REQ-005, REQ-006 / TC-034〜TC-041
 */

import fs from "node:fs";
import path from "node:path";
import { test, expect } from "@playwright/test";
import { ASSET_PATHS } from "../../extension/src/constants.js";
import {
  computeFileSha256,
  EXTENSION_DIR,
  launchExtensionContext,
  LICENSE_PATH,
  loadForbiddenTermsFromSw105,
  MANIFEST_PATH,
  openAppWindow,
  README_PATH,
  SOURCES_PATH,
  STORE_LISTING_PATH,
  SW105_PATH,
  SW205_PATH,
  SWP6_PATH,
} from "./helpers/extension-fixture.js";

/**
 * 関数名：listFilesRecursive
 * 戻り値：{string[]} 指定ディレクトリ配下の全ファイル絶対パス
 * 引数：{string} dir - 探索起点ディレクトリ
 * 関数の概要：ディレクトリを再帰走査してファイル一覧を返す。
 * 対応機能ID（トレーサビリティ）：TC-035, TC-041
 * @param {string} dir
 * @returns {string[]}
 */
function listFilesRecursive(dir) {
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...listFilesRecursive(full));
    } else {
      results.push(full);
    }
  }
  return results;
}

/**
 * 関数名：extractMarkdownSection
 * 戻り値：{string} 指定見出しから次の同階層以上見出し直前までの本文
 * 引数：{string} markdown - マークダウン全文
 * 引数：{string} headingPattern - 見出し行にマッチする正規表現文字列（例: "^## 機能概要"）
 * 関数の概要：README.md / LICENSE 等の対象節だけを抽出して局所検証を行う。
 * 対応機能ID（トレーサビリティ）：TC-037, TC-040
 * @param {string} markdown
 * @param {string} headingPattern
 * @returns {string}
 */
function extractMarkdownSection(markdown, headingPattern) {
  const lines = markdown.split(/\r?\n/);
  const regex = new RegExp(headingPattern);
  const start = lines.findIndex((l) => regex.test(l));
  if (start < 0) {
    throw new Error(`Section not found: ${headingPattern}`);
  }
  const levelMatch = lines[start].match(/^(#+)\s/);
  const level = levelMatch ? levelMatch[1].length : 2;
  const body = [];
  for (let i = start + 1; i < lines.length; i += 1) {
    const nextHeading = lines[i].match(/^(#+)\s/);
    if (nextHeading && nextHeading[1].length <= level) {
      break;
    }
    body.push(lines[i]);
  }
  return body.join("\n");
}

/**
 * 関数名：validateDescriptionLength
 * 戻り値：{boolean} 132文字以内なら true、超過なら false
 * 引数：{string} text - manifest description 文字列
 * 関数の概要：Chrome MV3 仕様上限（132文字以内）を判定する境界値検証ヘルパ。
 * 対応機能ID（トレーサビリティ）：TC-038
 * @param {string} text
 * @returns {boolean}
 */
function validateDescriptionLength(text) {
  return Array.from(text).length <= 132;
}

/**
 * 関数名：hasExpressionViolation
 * 戻り値：{string[]} 違反ヒットした語句の配列
 * 引数：{string} text - 検証対象テキスト
 * 引数：{string[]} expressionWords - SW105 処理(9)から動的抽出した 2語
 * 関数の概要：禁止表現 2語のみを検出し、単独語「風」や許容表現を誤検知しないことを確認する。
 * 対応機能ID（トレーサビリティ）：TC-036
 * @param {string} text
 * @param {string[]} expressionWords
 * @returns {string[]}
 */
function hasExpressionViolation(text, expressionWords) {
  return expressionWords.filter((word) => text.includes(word));
}

test.describe("コンプライアンス・権利・文書・オフライン検証 (TC-034〜TC-041)", () => {
  test("TC-034: ジュワッチ音声の再配布許諾・クレジット表記と禁止方式 6項目不使用の根拠照合", () => {
    // Arrange (準備): SW105 から禁止表現語を動的抽出し、対象 5文書を読み込む
    const forbidden = loadForbiddenTermsFromSw105();
    const officialWord = forbidden.expressionWords[1];
    const docs = [
      ["SW205", fs.readFileSync(SW205_PATH, "utf8")],
      ["README.md", fs.readFileSync(README_PATH, "utf8")],
      ["LICENSE", fs.readFileSync(LICENSE_PATH, "utf8")],
      ["SOURCES.md", fs.readFileSync(SOURCES_PATH, "utf8")],
      ["store-listing.txt", fs.readFileSync(STORE_LISTING_PATH, "utf8")],
    ];

    // Act & Assert: 5文書すべてに話者クレジット・スタイル・再配布許諾・禁止方式 6項目不使用が記載（#4 はリテラル直書き回避で照合）
    for (const [name, content] of docs) {
      expect(content.includes("VOICEVOX:玄野武宏"), `${name} credit`).toBe(true);
      expect(content.includes("ノーマル"), `${name} style`).toBe(true);
      expect(content.includes("再配布"), `${name} redistribution`).toBe(true);
      expect(content.includes("ピッチ下げ"), `${name} prohibited #1`).toBe(true);
      expect(content.includes("継ぎ接ぎ"), `${name} prohibited #2`).toBe(true);
      expect(content.includes("人声録音") || content.includes("人の声の録音"), `${name} prohibited #3`).toBe(true);
      expect(
        content.includes("権利元由来") || content.includes(`${officialWord}音声`),
        `${name} prohibited #4`,
      ).toBe(true);
      expect(content.includes("実行時再合成"), `${name} prohibited #5`).toBe(true);
      expect(content.includes("外部通信"), `${name} prohibited #6`).toBe(true);
    }
  });

  test("TC-035 & TC-036: 禁止名称 8文字列・禁止表現 2語の全成果物不在と許容「風」境界検証", async () => {
    // Arrange (準備): SW105 から禁止語を動的抽出し、静的成果物と全画面表示文字を収集する
    const forbidden = loadForbiddenTermsFromSw105();
    const manifestRaw = fs.readFileSync(MANIFEST_PATH, "utf8");
    const manifest = JSON.parse(manifestRaw);
    const storeListing = fs.readFileSync(STORE_LISTING_PATH, "utf8");
    const readme = fs.readFileSync(README_PATH, "utf8");
    const license = fs.readFileSync(LICENSE_PATH, "utf8");
    const extensionRelPaths = listFilesRecursive(EXTENSION_DIR).map((f) =>
      path.relative(EXTENSION_DIR, f),
    );

    // 画面表示文字を全状態（第1〜第4・設定・カウントダウン・終了演出）で収集する
    const env = await launchExtensionContext();
    let allScreenTexts = "";
    try {
      const { page } = await openAppWindow(env.context, env.serviceWorker);
      await page.clock.install();
      await page.reload({ waitUntil: "domcontentloaded" });
      await page.waitForFunction(() => Boolean(window.__CBT_STATE__), { timeout: 10000 });

      const chunks = [];
      for (let i = 0; i < 4; i += 1) {
        chunks.push(await page.evaluate(() => document.body.innerText));
        await page.getByTestId("btn-next").click();
      }
      await page.getByTestId("scene5-stage").click();
      chunks.push(await page.evaluate(() => document.body.innerText));
      for (let i = 0; i < 6; i += 1) {
        await page.getByTestId("btn-minus").click();
      }
      await page.getByTestId("btn-start").click();
      await page.clock.runFor(50);
      chunks.push(await page.evaluate(() => document.body.innerText));
      for (let elapsed = 0; elapsed < 66000; elapsed += 200) {
        await page.clock.runFor(200);
        if ((await page.evaluate(() => window.__CBT_STATE__.timer.state)) === "ending_fx") {
          break;
        }
      }
      chunks.push(await page.evaluate(() => document.body.innerText));
      allScreenTexts = chunks.join("\n");
    } finally {
      await env.close();
    }

    // Assert (検証): TC-035 禁止名称 8文字列が全対象で 0件（大文字小文字区別なし）
    const targets = [
      ["extension file names", extensionRelPaths.join("\n")],
      ["manifest.json", manifestRaw],
      ["store-listing.txt", storeListing],
      ["README.md", readme],
      ["LICENSE", license],
      ["all screen texts", allScreenTexts],
    ];
    for (const [label, text] of targets) {
      const lower = text.toLowerCase();
      for (const name of forbidden.names) {
        expect(lower.includes(name.toLowerCase()), `TC-035 ${label} contains forbidden name`).toBe(false);
      }
    }

    // Assert (検証): TC-036 禁止表現 2語が画面・manifest.description・store-listing に 0件
    for (const [label, text] of [
      ["all screen texts", allScreenTexts],
      ["manifest.description", manifest.description],
      ["store-listing.txt", storeListing],
    ]) {
      expect(hasExpressionViolation(text, forbidden.expressionWords), `TC-036 ${label}`).toEqual([]);
    }

    // 許容表現（「風」単独・シルエット風・レトロフューチャー風）は違反扱いしない
    for (const allowed of ["風", "シルエット風", "レトロフューチャー風"]) {
      expect(hasExpressionViolation(allowed, forbidden.expressionWords)).toEqual([]);
    }
  });

  test("TC-037: 配布文書 3箇所の出典・ライセンス・SHA-256 記載検証", () => {
    // Arrange (準備): 配布文書 3箇所と実ファイル SHA-256 を用意する
    const readme = fs.readFileSync(README_PATH, "utf8");
    const readmeCredits = extractMarkdownSection(readme, "^## クレジット");
    const readmeLicense = extractMarkdownSection(readme, "^## 📄 ライセンス");
    const license = fs.readFileSync(LICENSE_PATH, "utf8");
    const licenseThirdParty = extractMarkdownSection(license, "^Third-Party Notices");
    const sources = fs.readFileSync(SOURCES_PATH, "utf8");

    const fountainSha = computeFileSha256(path.join(EXTENSION_DIR, ASSET_PATHS.IMAGES.fountain));
    const gymnopedieSha = computeFileSha256(path.join(EXTENSION_DIR, ASSET_PATHS.AUDIO.gymnopedie1));
    const cosmicSha = computeFileSha256(path.join(EXTENSION_DIR, ASSET_PATHS.AUDIO.cosmicHeartbeat));
    const synthSha = computeFileSha256(path.join(EXTENSION_DIR, ASSET_PATHS.AUDIO.spaceAdventureSynth));

    const threeLocations = [
      ["README.md クレジット", readmeCredits],
      ["README.md ライセンス", readmeLicense],
      ["LICENSE Third-Party Notices", licenseThirdParty],
      ["SOURCES.md", sources],
    ];

    // Act & Assert: 3箇所すべてに《泉》・『ジムノペディ第1番』6項目・BGM2曲・オリジナル方針・SHA-256 記載
    for (const [label, body] of threeLocations) {
      expect(body.includes("PD-1923"), `${label}: fountain PD-1923`).toBe(true);
      expect(body.includes(fountainSha), `${label}: fountain sha256`).toBe(true);
      expect(body.includes("エリック・サティ") || body.includes("Erik Satie"), `${label}: Satie`).toBe(true);
      expect(body.includes("Robin Alciatore"), `${label}: performer`).toBe(true);
      expect(body.includes("https://commons.wikimedia.org/wiki/File:Erik_Satie"), `${label}: url`).toBe(true);
      expect(body.includes("Public Domain"), `${label}: PD license`).toBe(true);
      expect(body.includes("1925年"), `${label}: expiry basis`).toBe(true);
      expect(body.includes(gymnopedieSha), `${label}: gymnopedie sha256`).toBe(true);

      expect(body.includes("cosmic-heartbeat.wav"), `${label}: cosmic filename`).toBe(true);
      expect(body.includes(cosmicSha), `${label}: cosmic sha256`).toBe(true);
      expect(body.includes("space-adventure-synth.wav"), `${label}: synth filename`).toBe(true);
      expect(body.includes(synthSha), `${label}: synth sha256`).toBe(true);
      expect(body.includes("MIT License"), `${label}: MIT License`).toBe(true);
      expect(body.includes("±3.0 dB"), `${label}: ±3.0 dB`).toBe(true);
      expect(body.includes("3要素"), `${label}: 3 elements`).toBe(true);
      expect(body.includes("4要素"), `${label}: 4 elements`).toBe(true);
    }
  });

  test("TC-038: ストア説明文の日英併記・132文字上限境界値・仕様反映検証", () => {
    // Arrange (準備): manifest.json, store-listing.txt, 配布文書3箇所を読み込む
    const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, "utf8"));
    const storeListing = fs.readFileSync(STORE_LISTING_PATH, "utf8");
    const juwacchiSha = computeFileSha256(path.join(EXTENSION_DIR, ASSET_PATHS.AUDIO.juwacchi));

    // Assert (検証): manifest.description が日英併記かつ 132文字以内（境界値 132=合格, 133=違反）
    expect(/[\u3040-\u30ff\u4e00-\u9faf]/.test(manifest.description)).toBe(true);
    expect(/[A-Za-z]/.test(manifest.description)).toBe(true);
    expect(validateDescriptionLength(manifest.description)).toBe(true);
    expect(validateDescriptionLength("a".repeat(132))).toBe(true);
    expect(validateDescriptionLength("a".repeat(133))).toBe(false);

    // store-listing.txt 日英併記・男性話者クレジット
    expect(/[\u3040-\u30ff\u4e00-\u9faf]/.test(storeListing)).toBe(true);
    expect(/[A-Za-z]/.test(storeListing)).toBe(true);
    expect(storeListing.includes("VOICEVOX:玄野武宏")).toBe(true);

    // 配布文書 3箇所に BGM2曲・日英併記・640px・EXIT・ジュワッチ仕様・SHA-256
    for (const [label, filePath] of [
      ["README.md", README_PATH],
      ["LICENSE", LICENSE_PATH],
      ["SOURCES.md", SOURCES_PATH],
    ]) {
      const content = fs.readFileSync(filePath, "utf8");
      expect(content.includes("640px"), `${label}: 640px`).toBe(true);
      expect(content.includes("EXIT"), `${label}: EXIT`).toBe(true);
      expect(content.includes("0.70"), `${label}: 0.70s`).toBe(true);
      expect(content.includes("0.20"), `${label}: RMS 0.20`).toBe(true);
      expect(content.includes("±3.0 dB"), `${label}: ±3.0 dB`).toBe(true);
      expect(content.includes("VOICEVOX:玄野武宏"), `${label}: credit`).toBe(true);
      expect(content.includes(juwacchiSha), `${label}: juwacchi sha256`).toBe(true);
    }
  });

  test("TC-039: 位置づけ・旧位置づけ 5語句排除・DADA 2特徴の記載検証（全8文書）", () => {
    // Arrange (準備): SW105 から禁止 5語句を動的抽出し、対象 8文書を読み込む
    const forbidden = loadForbiddenTermsFromSw105();
    const allEight = [
      ["README.md", fs.readFileSync(README_PATH, "utf8"), false],
      ["LICENSE", fs.readFileSync(LICENSE_PATH, "utf8"), false],
      ["SOURCES.md", fs.readFileSync(SOURCES_PATH, "utf8"), false],
      ["manifest.json", fs.readFileSync(MANIFEST_PATH, "utf8"), false],
      ["store-listing.txt", fs.readFileSync(STORE_LISTING_PATH, "utf8"), false],
      ["SW105", fs.readFileSync(SW105_PATH, "utf8"), true],
      ["SWP6", fs.readFileSync(SWP6_PATH, "utf8"), false],
      ["SW205", fs.readFileSync(SW205_PATH, "utf8"), false],
    ];

    // Act & Assert: 全8文書に位置づけ明記、旧位置づけ5語句排除（SW105の例外明記行を除く）
    for (const [name, content, isSw105] of allEight) {
      expect(content.includes("DADAプロセスを用いたプログラム開発例"), `${name}: positioning`).toBe(true);

      const filteredContent = isSw105
        ? content
            .split(/\r?\n/)
            .filter(
              (line) =>
                !line.includes("ではない") &&
                !line.includes("処理（11）位置づけと特徴") &&
                !line.includes("が記載されていないこと"),
            )
            .join("\n")
        : content;

      for (const term of forbidden.legacyTerms) {
        expect(filteredContent.includes(term), `${name} must not contain legacy term`).toBe(false);
      }
    }

    // 開発文書3文書 + README.md に DADA 2特徴明記
    for (const [name, filePath] of [
      ["README.md", README_PATH],
      ["SW105", SW105_PATH],
      ["SWP6", SWP6_PATH],
      ["SW205", SW205_PATH],
    ]) {
      const content = fs.readFileSync(filePath, "utf8");
      expect(content.includes("REV101_"), `${name}: feature 1 REV101_*`).toBe(true);
      expect(content.includes("自己校正レビュー"), `${name}: feature 1 self-correction`).toBe(true);
      expect(content.includes("Phase 5") && content.includes("要求改訂"), `${name}: feature 2 Phase 5 revision loop`).toBe(true);
    }
  });

  test("TC-040: README.md の簡素化と権利・出典・SHA-256 記載維持検証", () => {
    // Arrange (準備): README.md を読み込む
    const readme = fs.readFileSync(README_PATH, "utf8");
    const overview = extractMarkdownSection(readme, "^## 機能概要");
    const credits = extractMarkdownSection(readme, "^## クレジット");
    const license = extractMarkdownSection(readme, "^## 📄 ライセンス");

    // Assert (検証): ## 開発状況 不在、機能概要に詳細数値・計算式・個別許容誤差なし、SW105参照あり
    expect(/^## 開発状況$/m.test(readme)).toBe(false);
    expect(overview.includes("SW105")).toBe(true);
    expect(overview.includes("0.1 + 0.9")).toBe(false);
    expect(overview.includes("±0.05")).toBe(false);
    expect(overview.includes("±0.2")).toBe(false);
    expect(overview.includes("dBFS")).toBe(false);
    expect(overview.includes("連想ゲーム")).toBe(false);

    // クレジット・ライセンス節に権利・出典・SHA-256 が維持されていること
    expect(credits.includes("SHA-256")).toBe(true);
    expect(license.includes("SHA-256")).toBe(true);
  });

  test("TC-041: 外部通信不在・最小権限・流用アセット 10ファイル整合検証", () => {
    // Arrange (準備): manifest.json, extension/src/*.js, SOURCES.md, SW205 を読み込む
    const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, "utf8"));
    const sourcesText = fs.readFileSync(SOURCES_PATH, "utf8");
    const sw205Text = fs.readFileSync(SW205_PATH, "utf8");

    // Assert (検証): manifest 最小権限・外部通信遮断 CSP
    expect(manifest.permissions).toEqual([]);
    expect(manifest.host_permissions).toBeUndefined();
    expect(manifest.content_security_policy?.extension_pages).toContain("connect-src 'self'");

    // extension/src/*.js 全文に外部 URL / WebSocket / XHR / sendBeacon 等が存在しない
    const srcFiles = listFilesRecursive(path.join(EXTENSION_DIR, "src")).filter((f) => f.endsWith(".js"));
    expect(srcFiles.length).toBeGreaterThanOrEqual(10);
    const forbiddenNetPattern = /https?:\/\/|wss?:\/\/|XMLHttpRequest|\bWebSocket\b|\bEventSource\b|sendBeacon|chrome\.identity|chrome\.storage/i;
    for (const srcFile of srcFiles) {
      const code = fs.readFileSync(srcFile, "utf8");
      expect(forbiddenNetPattern.test(code), `${path.basename(srcFile)} has forbidden network/storage API`).toBe(false);
    }

    // 流用 10ファイルのサイズ・SHA-256 を SOURCES.md および SW205 と照合する
    const expectedMap = new Map();
    const audioRowRe = /\|\s*`[^`]+`[^|]*\|\s*`extension\/assets\/audio\/([^`]+)`\s*\|[^|]*?([\d,]+)\s*bytes\s*\|\s*`([0-9a-f]{64})`/g;
    for (const m of sw205Text.matchAll(audioRowRe)) {
      expectedMap.set(m[1], { bytes: Number(m[2].replaceAll(",", "")), sha256: m[3] });
    }
    const bulletRe = /-\s*`([^`]+)`:\s*`([\d,]+)`\s*bytes\s*\/\s*SHA-256\s*`([0-9a-f]{64})`/g;
    for (const m of sw205Text.matchAll(bulletRe)) {
      expectedMap.set(m[1], { bytes: Number(m[2].replaceAll(",", "")), sha256: m[3] });
    }

    const allTen = [
      ...Object.values(ASSET_PATHS.IMAGES),
      ...Object.values(ASSET_PATHS.AUDIO),
      ...Object.values(ASSET_PATHS.ICONS),
    ];
    expect(allTen.length).toBe(10);
    expect(expectedMap.size).toBe(10);

    for (const rel of allTen) {
      const fileName = path.basename(rel);
      const abs = path.join(EXTENSION_DIR, rel);
      expect(fs.existsSync(abs), `exists: ${rel}`).toBe(true);
      const actualBytes = fs.statSync(abs).size;
      const actualSha = computeFileSha256(abs);
      const expected = expectedMap.get(fileName);
      expect(actualBytes, `bytes: ${fileName}`).toBe(expected.bytes);
      expect(actualSha, `sha256: ${fileName}`).toBe(expected.sha256);

      const sourcesRow = sourcesText.split(/\r?\n/).find((l) => l.startsWith(`| ${fileName} |`));
      expect(sourcesRow, `SOURCES.md row: ${fileName}`).toBeTruthy();
      if (sourcesRow.includes("SHA-256")) {
        expect(sourcesRow.includes(expected.sha256), `SOURCES.md sha256: ${fileName}`).toBe(true);
        expect(sourcesRow.includes(expected.bytes.toLocaleString("en-US")), `SOURCES.md bytes: ${fileName}`).toBe(true);
      }
    }
  });
});
