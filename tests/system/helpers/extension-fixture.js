/**
 * ファイル名：tests/system/helpers/extension-fixture.js
 * バージョン番号：5.0.0
 * 作成日：2026-12-26
 * プログラマ名：Haru (DADA Programmer)
 * ファイルの概要：Playwright による Chrome MV3 拡張機能ロード、serviceWorker 起動配線、障害注入、ネットワーク監視、レイアウト計測、および SW105 動的禁止語抽出を提供する統合テスト支援モジュール。
 * 対応機能ID（トレーサビリティ）：UNIT-012 / REQ-001, REQ-002, REQ-003, REQ-004, REQ-005, REQ-006, REQ-007 / TC-001〜TC-047
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

/** リポジトリルートおよび主要ドキュメント・成果物パス定数 */
export const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
export const EXTENSION_DIR = path.join(REPO_ROOT, "extension");
export const SW105_PATH = path.join(REPO_ROOT, "docs/artifacts/SW105_ソフトウェア要求仕様書.md");
export const SWP6_PATH = path.join(REPO_ROOT, "docs/artifacts/SWP6_ソフトウェア総合テスト仕様書・報告書.md");
export const SW205_PATH = path.join(REPO_ROOT, "docs/artifacts/SW205_ソフトウェアアーキテクチャ設計書.md");
export const SOURCES_PATH = path.join(EXTENSION_DIR, "assets/SOURCES.md");
export const README_PATH = path.join(REPO_ROOT, "README.md");
export const LICENSE_PATH = path.join(REPO_ROOT, "LICENSE");
export const MANIFEST_PATH = path.join(EXTENSION_DIR, "manifest.json");
export const STORE_LISTING_PATH = path.join(EXTENSION_DIR, "store-listing.txt");
export const MANUAL_SCREENSHOT_DIR = path.join(REPO_ROOT, "test-results/manual-screenshots");

/**
 * 関数名：computeFileSha256
 * 戻り値：{string} 64文字小文字16進数の SHA-256 ダイジェスト
 * 引数：{string} filePath - 対象ファイルの絶対パス
 * 関数の概要：対象ファイルを読み込み、SHA-256 ハッシュ文字列を返す。
 * 対応機能ID（トレーサビリティ）：UNIT-012 / TC-037, TC-041
 * @param {string} filePath
 * @returns {string}
 */
export function computeFileSha256(filePath) {
  if (!fs.existsSync(filePath)) {
    throw new Error(`Required file not found for SHA-256: ${filePath}`);
  }
  const buffer = fs.readFileSync(filePath);
  return crypto.createHash("sha256").update(buffer).digest("hex");
}

/**
 * 関数名：loadForbiddenTermsFromSw105
 * 戻り値：{Readonly<{names: string[], expressionWords: string[], legacyTerms: string[], all: string[]}>} 動的抽出した禁止語 15語の区分別配列
 * 引数：なし
 * 関数の概要：SW105 表1（禁止名称 8文字列・許容語「風」除外）・REQ-006 処理（9）（2語）・処理（11）（5語句）を動的抽出し、リテラル直書きなしで SSOT 照合を行う。
 * 対応機能ID（トレーサビリティ）：UNIT-012 / REQ-006 / TC-035, TC-036, TC-039
 */
export function loadForbiddenTermsFromSw105() {
  if (!fs.existsSync(SW105_PATH)) {
    throw new Error(`SW105 not found: ${SW105_PATH}`);
  }
  const lines = fs.readFileSync(SW105_PATH, "utf8").split(/\r?\n/);
  const extractQuoted = (text) => Array.from(text.matchAll(/「([^」]+)」/g), (match) => match[1]);

  // 1. 表1 禁止名称リスト（8文字列）
  const table1Line = lines.find((line) => line.startsWith("| 禁止名称リスト |"));
  if (!table1Line) {
    throw new Error("Failed to locate 禁止名称リスト row in SW105");
  }
  const names = extractQuoted(table1Line.split("合計8文字列である")[0]);
  if (names.length !== 8) {
    throw new Error(`Expected 8 forbidden names from SW105 Table 1, got ${names.length}`);
  }

  // 2. REQ-006 処理（9）表現規制（2語）
  const proc9Line = lines.find((line) => line.includes("処理（9）表現規制"));
  if (!proc9Line) {
    throw new Error("Failed to locate 処理（9）表現規制 line in SW105");
  }
  const expressionWords = extractQuoted(proc9Line.split("を書かない")[0]);
  if (expressionWords.length !== 2) {
    throw new Error(`Expected 2 expression words from SW105 REQ-006(9), got ${expressionWords.length}`);
  }

  // 3. REQ-006 処理（11）位置づけと特徴（旧位置づけ 5語句）
  const proc11Line = lines.find((line) => line.includes("処理（11）位置づけと特徴"));
  if (!proc11Line) {
    throw new Error("Failed to locate 処理（11）位置づけと特徴 line in SW105");
  }
  const legacyTerms = extractQuoted(proc11Line.split("を記載しない")[0].split("文書内に")[1]);
  if (legacyTerms.length !== 5) {
    throw new Error(`Expected 5 legacy terms from SW105 REQ-006(11), got ${legacyTerms.length}`);
  }

  return Object.freeze({
    names,
    expressionWords,
    legacyTerms,
    all: [...names, ...expressionWords, ...legacyTerms],
  });
}

/**
 * 関数名：loadSw105OpeningTexts
 * 戻り値：{ReadonlyArray<{sceneNumber: number, title: string | null, jaLines: string[], enLines: string[]}>} SW105 正本から動的抽出したオープニング第1〜第4シーン文言
 * 引数：なし
 * 関数の概要：SW105 REQ-001 のシーン定義箇条書きから、タイトル・日本語行・英語行を一字一句のまま抽出する。
 * 対応機能ID（トレーサビリティ）：UNIT-012 / REQ-001 / TC-001〜TC-004
 */
export function loadSw105OpeningTexts() {
  const text = fs.readFileSync(SW105_PATH, "utf8");
  const lines = text.split(/\r?\n/);
  const markers = [
    { sceneNumber: 1, prefix: "  - 処理（第1シーン・DADA開発説明）:" },
    { sceneNumber: 2, prefix: "  - 処理（第2シーン・連想ゲーム1）:" },
    { sceneNumber: 3, prefix: "  - 処理（第3シーン・連想ゲーム2）:" },
    { sceneNumber: 4, prefix: "  - 処理（第4シーン・連想ゲーム3）:" },
  ];

  const scenes = [];
  for (const marker of markers) {
    const startIdx = lines.findIndex((line) => line.startsWith(marker.prefix));
    if (startIdx < 0) {
      throw new Error(`Failed to locate scene ${marker.sceneNumber} definition in SW105`);
    }

    let title = null;
    const jaLines = [];
    const enLines = [];
    for (let i = startIdx + 1; i < lines.length; i += 1) {
      const line = lines[i];
      if (!line.startsWith("    - ")) {
        break;
      }
      const titleMatch = line.match(/^    - タイトル:\s*`(.+)`$/);
      const jaMatch = line.match(/^    - 日本語\d+行目:\s*`(.+)`$/);
      const enMatch = line.match(/^    - 英語\d+行目:\s*`(.+)`$/);
      if (titleMatch) {
        title = titleMatch[1];
      } else if (jaMatch) {
        jaLines.push(jaMatch[1]);
      } else if (enMatch) {
        enLines.push(enMatch[1]);
      }
    }

    scenes.push({
      sceneNumber: marker.sceneNumber,
      title,
      jaLines,
      enLines,
    });
  }

  return Object.freeze(scenes);
}

/**
 * 関数名：injectAudioFailure
 * 戻り値：{Promise<void>}
 * 引数：{import("@playwright/test").BrowserContext} context - 対象ブラウザコンテキスト
 * 引数：{"bgm-fetch-fail" | "bgm-decode-fail" | "audio-context-unavailable" | "juwacchi-fail"} mode - 障害注入種別
 * 関数の概要：ポップアップ生成前に addInitScript() で fetch / AudioContext 障害スタブを注入し、本番コード非侵襲で異常系（TC-009, TC-033, TC-046）を検証する。
 * 対応機能ID（トレーサビリティ）：UNIT-012 / REQ-001, REQ-005, REQ-007 / TC-009, TC-033, TC-046
 * @param {import("@playwright/test").BrowserContext} context
 * @param {"bgm-fetch-fail" | "bgm-decode-fail" | "audio-context-unavailable" | "juwacchi-fail"} mode
 */
export async function injectAudioFailure(context, mode) {
  await context.addInitScript((failureMode) => {
    // 1. AudioContext 利用不可シミュレーション
    if (failureMode === "audio-context-unavailable") {
      Object.defineProperty(window, "AudioContext", {
        configurable: true,
        writable: true,
        value: function BrokenAudioContext() {
          throw new Error("Simulated AudioContext unavailable");
        },
      });
      Object.defineProperty(window, "webkitAudioContext", {
        configurable: true,
        writable: true,
        value: undefined,
      });
      return;
    }

    // 2. BGM 取得失敗（404 応答）
    if (failureMode === "bgm-fetch-fail") {
      const origFetch = window.fetch.bind(window);
      window.fetch = async (input, init) => {
        const url = typeof input === "string" ? input : input?.url || "";
        if (
          url.includes("gymnopedie1.ogg") ||
          url.includes("cosmic-heartbeat.wav") ||
          url.includes("space-adventure-synth.wav")
        ) {
          return new Response("Simulated missing audio", { status: 404, statusText: "Not Found" });
        }
        return origFetch(input, init);
      };
      return;
    }

    // 3. BGM デコード失敗（破損バイナリを返して decodeAudioData を失敗させる）
    if (failureMode === "bgm-decode-fail") {
      const origFetch = window.fetch.bind(window);
      window.fetch = async (input, init) => {
        const url = typeof input === "string" ? input : input?.url || "";
        if (
          url.includes("gymnopedie1.ogg") ||
          url.includes("cosmic-heartbeat.wav") ||
          url.includes("space-adventure-synth.wav")
        ) {
          return new Response(new Uint8Array([0, 1, 2, 3, 4, 5]), {
            status: 200,
            headers: { "Content-Type": "application/octet-stream" },
          });
        }
        return origFetch(input, init);
      };
      return;
    }

    // 4. ジュワッチ音声取得・再生失敗
    if (failureMode === "juwacchi-fail") {
      const origFetch = window.fetch.bind(window);
      window.fetch = async (input, init) => {
        const url = typeof input === "string" ? input : input?.url || "";
        if (url.includes("juwacchi.wav")) {
          return new Response("Simulated juwacchi missing", { status: 404, statusText: "Not Found" });
        }
        return origFetch(input, init);
      };
    }
  }, mode);
}

/**
 * 関数名：installNetworkMonitor
 * 戻り値：{{externalRequests: string[], clear: () => void}} 外部通信監視ハンドル
 * 引数：{import("@playwright/test").BrowserContext} context - 監視対象コンテキスト
 * 関数の概要：chrome-extension://・data:・blob: 以外の外部 HTTP/HTTPS/WebSocket リクエストを捕捉し、オフライン完結性を検証する。
 * 対応機能ID（トレーサビリティ）：UNIT-012 / REQ-001, REQ-005, REQ-006 / TC-013, TC-032
 * @param {import("@playwright/test").BrowserContext} context
 */
export function installNetworkMonitor(context) {
  const externalRequests = [];
  context.on("request", (request) => {
    const url = request.url();
    const isLocalAllowed =
      url.startsWith("chrome-extension://") ||
      url.startsWith("data:") ||
      url.startsWith("blob:") ||
      url.startsWith("about:") ||
      url.startsWith("chrome://");
    if (!isLocalAllowed) {
      externalRequests.push(`${request.method()} ${url}`);
    }
  });

  return {
    externalRequests,
    clear() {
      externalRequests.length = 0;
    },
  };
}

/**
 * 関数名：launchExtensionContext
 * 戻り値：{Promise<{context: import("@playwright/test").BrowserContext, serviceWorker: import("@playwright/test").Worker, extensionId: string, browserVersion: string, network: Object, consoleErrors: string[], pageErrors: string[], close: () => Promise<void>}>} 起動済み拡張機能テスト環境
 * 引数：{Object} [options] - 起動オプション
 * 引数：{"bgm-fetch-fail" | "bgm-decode-fail" | "audio-context-unavailable" | "juwacchi-fail"} [options.failureMode] - 起動前障害注入モード
 * 引数：{boolean} [options.headless=true] - headless=true 時は --headless=new で拡張機能対応 Chromium を起動する
 * 関数の概要：一時プロファイルで Chrome MV3 拡張機能をロードし、Service Worker・ネットワーク監視・エラー収集を備えた実行環境を構築する。
 * 対応機能ID（トレーサビリティ）：UNIT-012 / REQ-001〜REQ-007
 * @param {Object} [options]
 */
export async function launchExtensionContext(options = {}) {
  if (!fs.existsSync(MANIFEST_PATH)) {
    throw new Error(`Extension manifest not found: ${MANIFEST_PATH}`);
  }

  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "cbt-pw-"));
  const headless = options.headless ?? true;
  const args = [
    `--disable-extensions-except=${EXTENSION_DIR}`,
    `--load-extension=${EXTENSION_DIR}`,
    "--force-device-scale-factor=1",
    "--disable-gpu-sandbox",
    "--no-sandbox",
  ];
  if (headless) {
    args.push("--headless=new");
  }

  const context = await chromium.launchPersistentContext(userDataDir, {
    headless: false,
    args,
    viewport: null,
  });

  // 障害注入はポップアップ起動前に context 単位で登録する
  if (options.failureMode) {
    await injectAudioFailure(context, options.failureMode);
  }

  const network = installNetworkMonitor(context);
  const consoleErrors = [];
  const pageErrors = [];

  context.on("page", (p) => {
    p.on("pageerror", (err) => {
      pageErrors.push(err.message || String(err));
    });
    p.on("console", (msg) => {
      if (msg.type() === "error") {
        consoleErrors.push(msg.text());
      }
    });
  });

  // MV3 Service Worker の起動を待機し拡張機能 ID を抽出する
  let serviceWorker = context.serviceWorkers()[0];
  if (!serviceWorker) {
    serviceWorker = await context.waitForEvent("serviceworker", { timeout: 15000 });
  }
  const swUrl = serviceWorker.url();
  const idMatch = swUrl.match(/^chrome-extension:\/\/([^/]+)\//);
  if (!idMatch) {
    await context.close();
    fs.rmSync(userDataDir, { recursive: true, force: true });
    throw new Error(`Failed to extract extension ID from serviceWorker URL: ${swUrl}`);
  }
  const extensionId = idMatch[1];

  // globalThis.__cbtWindowController が公開束縛されていることを確認する
  await serviceWorker.waitForFunction?.(() => Boolean(globalThis.__cbtWindowController));
  const hasController = await serviceWorker.evaluate(() => Boolean(globalThis.__cbtWindowController));
  if (!hasController) {
    await context.close();
    fs.rmSync(userDataDir, { recursive: true, force: true });
    throw new Error("globalThis.__cbtWindowController is not bound in service worker");
  }

  const browserVersion = context.browser()?.version() ?? "unknown";

  async function close() {
    try {
      await context.close();
    } finally {
      fs.rmSync(userDataDir, { recursive: true, force: true });
    }
  }

  return {
    context,
    serviceWorker,
    extensionId,
    browserVersion,
    network,
    consoleErrors,
    pageErrors,
    close,
  };
}

/**
 * 関数名：triggerActionClick
 * 戻り値：{Promise<{created: boolean, focused: boolean, windowId: number | null}>} handleActionClick 返却値
 * 引数：{import("@playwright/test").Worker} serviceWorker - 拡張機能 Service Worker
 * 関数の概要：Service Worker 内の正規起動ハンドラ（globalThis.__cbtWindowController.handleActionClick）を呼び出す。
 * 対応機能ID（トレーサビリティ）：UNIT-012 / UNIT-008 / TC-001, TC-011, TC-022, TC-045
 * @param {import("@playwright/test").Worker} serviceWorker
 */
export async function triggerActionClick(serviceWorker) {
  return serviceWorker.evaluate(() => globalThis.__cbtWindowController.handleActionClick());
}

/**
 * 関数名：openAppWindow
 * 戻り値：{Promise<{page: import("@playwright/test").Page, clickResult: Object}>} 専用ウィンドウの Page と起動結果
 * 引数：{import("@playwright/test").BrowserContext} context - ブラウザコンテキスト
 * 引数：{import("@playwright/test").Worker} serviceWorker - 拡張機能 Service Worker
 * 引数：{Object} [options] - オプション
 * 引数：{boolean} [options.installClock=false] - true の場合は遷移後に参照するため任意設定（通常は context 側）
 * 関数の概要：正規 chrome.windows.create 経路で app.html 専用ウィンドウを開き、DOM 準備完了済みの Page を返す。
 * 対応機能ID（トレーサビリティ）：UNIT-012 / UNIT-008 / TC-001
 * @param {import("@playwright/test").BrowserContext} context
 * @param {import("@playwright/test").Worker} serviceWorker
 */
export async function openAppWindow(context, serviceWorker) {
  const existingPages = new Set(context.pages());
  const pagePromise = context.waitForEvent("page", { timeout: 15000 });
  const clickResult = await triggerActionClick(serviceWorker);

  let page = context.pages().find((p) => !existingPages.has(p) && p.url().endsWith("/app.html"));
  if (!page) {
    page = await pagePromise;
  }

  await page.waitForLoadState("domcontentloaded");
  await page.waitForFunction(() => Boolean(window.__CBT_STATE__), { timeout: 10000 });
  return { page, clickResult };
}

/**
 * 関数名：probeWindowsGetAllUrls
 * 戻り値：{Promise<Object>} permissions: [] 下での chrome.windows.getAll URL 可視性計測結果
 * 引数：{import("@playwright/test").Worker} serviceWorker - 拡張機能 Service Worker
 * 関数の概要：SW205 UNIT-008 の実機確認事項（permissions: [] 下で getAll の tab.url / pendingUrl が取得できるか）を計測する。
 * 対応機能ID（トレーサビリティ）：UNIT-008 / UNIT-012 / TC-011
 * @param {import("@playwright/test").Worker} serviceWorker
 */
export async function probeWindowsGetAllUrls(serviceWorker) {
  return serviceWorker.evaluate(async () => {
    const popups = await chrome.windows.getAll({ populate: true, windowTypes: ["popup"] });
    return {
      popupCount: popups.length,
      tabs: popups.flatMap((w) =>
        (w.tabs || []).map((t) => ({
          windowId: w.id,
          hasUrl: typeof t.url === "string" && t.url.length > 0,
          url: t.url ?? null,
          hasPendingUrl: typeof t.pendingUrl === "string" && t.pendingUrl.length > 0,
          pendingUrl: t.pendingUrl ?? null,
        })),
      ),
    };
  });
}

/**
 * 関数名：inspectLayoutConstraints
 * 戻り値：{Promise<Object>} 実ビューポート幅・スクロール有無・可視要素の重複/見切れ検出結果
 * 引数：{import("@playwright/test").Page} page - 対象ページ
 * 関数の概要：実ビューポート幅 640px以上・水平/垂直スクロールバーなし・主要可視要素同士の非重複・ビューポート内収まりを計測する。
 * 対応機能ID（トレーサビリティ）：UNIT-012 / REQ-001, REQ-003, REQ-007 / TC-001〜TC-004, TC-014, TC-020, TC-021, TC-023, TC-047
 * @param {import("@playwright/test").Page} page
 */
export async function inspectLayoutConstraints(page) {
  return page.evaluate(() => {
    const docEl = document.documentElement;
    const body = document.body;
    const appRoot = document.querySelector('[data-testid="app-root"]');
    const innerWidth = window.innerWidth;
    const innerHeight = window.innerHeight;

    const scrollOverflow = {
      docHorizontal: docEl.scrollWidth > docEl.clientWidth,
      docVertical: docEl.scrollHeight > docEl.clientHeight,
      bodyHorizontal: body.scrollWidth > body.clientWidth,
      bodyVertical: body.scrollHeight > body.clientHeight,
      rootHorizontal: appRoot ? appRoot.scrollWidth > appRoot.clientWidth : false,
      rootVertical: appRoot ? appRoot.scrollHeight > appRoot.clientHeight : false,
      docSizes: { sw: docEl.scrollWidth, cw: docEl.clientWidth, sh: docEl.scrollHeight, ch: docEl.clientHeight },
    };

    // 互いに重なってはいけない主要リーフ可視要素を収集する
    const candidateTestIds = [
      "scene-title",
      "scene-image",
      "scene-ja-text",
      "scene-en-text",
      "btn-back",
      "btn-next",
      "beacon-lamp",
      "timer-display",
      "btn-plus",
      "btn-minus",
      "btn-start",
      "ending-canvas",
      "btn-exit",
    ];

    const visibleRects = [];
    const clippedItems = [];
    for (const id of candidateTestIds) {
      const el = document.querySelector(`[data-testid="${id}"]`);
      if (!el || el.hidden) {
        continue;
      }
      const style = window.getComputedStyle(el);
      if (style.display === "none" || style.visibility === "hidden") {
        continue;
      }
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) {
        continue;
      }

      // 第5シーンの拡大途中はランプのみ中央配置なので見切れ閾値を許容誤差 2px で判定する
      const tolerance = 2;
      if (
        rect.left < -tolerance ||
        rect.top < -tolerance ||
        rect.right > innerWidth + tolerance ||
        rect.bottom > innerHeight + tolerance
      ) {
        clippedItems.push({
          id,
          rect: { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom },
          viewport: { innerWidth, innerHeight },
        });
      }

      visibleRects.push({
        id,
        left: rect.left,
        top: rect.top,
        right: rect.right,
        bottom: rect.bottom,
      });
    }

    const overlaps = [];
    for (let i = 0; i < visibleRects.length; i += 1) {
      for (let j = i + 1; j < visibleRects.length; j += 1) {
        const a = visibleRects[i];
        const b = visibleRects[j];
        const overlapX = Math.min(a.right, b.right) - Math.max(a.left, b.left);
        const overlapY = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        if (overlapX > 1 && overlapY > 1) {
          overlaps.push({ a: a.id, b: b.id, overlapX, overlapY });
        }
      }
    }

    return {
      innerWidth,
      innerHeight,
      hasAnyScrollOverflow:
        scrollOverflow.docHorizontal ||
        scrollOverflow.docVertical ||
        scrollOverflow.bodyHorizontal ||
        scrollOverflow.bodyVertical ||
        scrollOverflow.rootHorizontal ||
        scrollOverflow.rootVertical,
      scrollOverflow,
      visibleIds: visibleRects.map((v) => v.id),
      clippedItems,
      overlaps,
    };
  });
}

/**
 * 関数名：inspectForbiddenControls
 * 戻り値：{Promise<Object>} 進捗バーおよび禁止ボタン（ストップ・一時停止・リセット・言語切替）検出結果
 * 引数：{import("@playwright/test").Page} page - 対象ページ
 * 関数の概要：DOM 上に進捗バーや仕様外ボタンが存在しないことを確認するための検査情報を返す。
 * 対応機能ID（トレーサビリティ）：UNIT-012 / REQ-001, REQ-003 / TC-001, TC-008, TC-020, TC-021
 * @param {import("@playwright/test").Page} page
 */
export async function inspectForbiddenControls(page) {
  return page.evaluate(() => {
    const progressCount = document.querySelectorAll('progress, [role="progressbar"], .progress-bar').length;
    const buttons = Array.from(document.querySelectorAll("button")).map((btn) => ({
      id: btn.id || btn.getAttribute("data-testid") || "",
      text: (btn.textContent || "").trim(),
      hidden: btn.hidden,
      disabled: btn.disabled,
    }));

    const forbiddenLabelPattern = /stop|pause|reset|lang|language|english|japanese|ストップ|停止|一時停止|リセット|言語|日本語|英語切替/i;
    const forbiddenButtons = buttons.filter((b) => forbiddenLabelPattern.test(b.text) || forbiddenLabelPattern.test(b.id));

    return {
      progressCount,
      buttons,
      forbiddenButtons,
    };
  });
}

/**
 * 関数名：captureManualScreenshot
 * 戻り値：{Promise<string>} 保存したスクリーンショットの絶対パス
 * 引数：{import("@playwright/test").Page} page - 対象ページ
 * 引数：{string} filename - 保存ファイル名（例: tc014-scene1.png）
 * 関数の概要：AI 手動確認項目（TC-014, TC-023, TC-047）のスクリーンショットを .gitignore 配下の test-results/manual-screenshots/ へ保存する。
 * 対応機能ID（トレーサビリティ）：UNIT-012 / TC-014, TC-023, TC-047
 * @param {import("@playwright/test").Page} page
 * @param {string} filename
 */
export async function captureManualScreenshot(page, filename) {
  fs.mkdirSync(MANUAL_SCREENSHOT_DIR, { recursive: true });
  const filePath = path.join(MANUAL_SCREENSHOT_DIR, filename);
  await page.screenshot({ path: filePath, fullPage: false });
  return filePath;
}

/**
 * 関数名：advanceToConfigViaClicks
 * 戻り値：{Promise<void>}
 * 引数：{import("@playwright/test").Page} page - app.html ページ
 * 関数の概要：第1シーンから NEXT ボタンを 4回押して第5シーンへ進み、画面クリックで設定画面（config）へ到達させる。
 * 対応機能ID（トレーサビリティ）：UNIT-012 / TC-015〜TC-030, TC-042〜TC-047
 * @param {import("@playwright/test").Page} page
 */
export async function advanceToConfigViaClicks(page) {
  for (let i = 0; i < 4; i += 1) {
    await page.getByTestId("btn-next").click();
  }
  await page.waitForFunction(() => window.__CBT_STATE__.timer.state === "opening_5", { timeout: 5000 });
  await page.getByTestId("scene5-stage").click();
  await page.waitForFunction(() => window.__CBT_STATE__.timer.state === "config", { timeout: 5000 });
}

/**
 * 関数名：isElementActuallyVisible
 * 戻り値：{Promise<boolean>} 要素が非 hidden・display!=none・矩形ありで可視かどうか
 * 引数：{import("@playwright/test").Page} page - app.html ページ
 * 引数：{string} testId - data-testid 属性値
 * 関数の概要：指定 data-testid 要素が DOM 上で実際に描画・表示されているかを厳密に判定する。
 * 対応機能ID（トレーサビリティ）：UNIT-012 / TC-044
 * @param {import("@playwright/test").Page} page
 * @param {string} testId
 */
export async function isElementActuallyVisible(page, testId) {
  return page.evaluate((id) => {
    const el = document.querySelector(`[data-testid="${id}"]`);
    if (!el || el.hidden) {
      return false;
    }
    const style = window.getComputedStyle(el);
    if (style.display === "none" || style.visibility === "hidden" || Number(style.opacity) === 0) {
      return false;
    }
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }, testId);
}
