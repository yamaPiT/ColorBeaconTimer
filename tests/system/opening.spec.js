/**
 * ファイル名：tests/system/opening.spec.js
 * バージョン番号：5.0.0
 * 作成日：2026-12-26
 * プログラマ名：Haru (DADA Programmer)
 * ファイルの概要：オープニング第1〜第5シーンの表示・文言・遷移・BGM切替・無音フォールバック・連続押下排他・ウィンドウ前面化/閉鎖・オフライン完結性・AI手動スクリーンショットを検証する Playwright 総合テスト。
 * 対応機能ID（トレーサビリティ）：UNIT-001, UNIT-002, UNIT-005, UNIT-006, UNIT-008, UNIT-009, UNIT-010, UNIT-011, UNIT-012 / REQ-001, REQ-006 / TC-001〜TC-011, TC-013, TC-014
 */

import { test, expect } from "@playwright/test";
import {
  captureManualScreenshot,
  inspectForbiddenControls,
  inspectLayoutConstraints,
  isElementActuallyVisible,
  launchExtensionContext,
  loadSw105OpeningTexts,
  openAppWindow,
  probeWindowsGetAllUrls,
  triggerActionClick,
} from "./helpers/extension-fixture.js";

/**
 * 関数名：readDisplayedSceneTexts
 * 戻り値：{Promise<{title: string | null, jaLines: string[], enLines: string[]}>} 画面に表示中のタイトル・日英本文行
 * 引数：{import("@playwright/test").Page} page - app.html ページ
 * 関数の概要：オープニング第1〜第4シーンの DOM からタイトルと各 <p> 行の原文を抽出する。
 * 対応機能ID（トレーサビリティ）：TC-001〜TC-004
 * @param {import("@playwright/test").Page} page
 */
async function readDisplayedSceneTexts(page) {
  return page.evaluate(() => {
    const titleEl = document.querySelector('[data-testid="scene-title"]');
    const jaLines = Array.from(document.querySelectorAll('[data-testid="scene-ja-text"] p')).map(
      (p) => p.textContent ?? "",
    );
    const enLines = Array.from(document.querySelectorAll('[data-testid="scene-en-text"] p')).map(
      (p) => p.textContent ?? "",
    );
    return {
      title: titleEl && !titleEl.hidden ? titleEl.textContent : null,
      jaLines,
      enLines,
    };
  });
}

/**
 * 関数名：assertCleanLayoutAndNoForbiddenControls
 * 戻り値：{Promise<void>}
 * 引数：{import("@playwright/test").Page} page - app.html ページ
 * 引数：{string} contextLabel - 失敗時診断ラベル
 * 関数の概要：実ビューポート幅 640px以上・非重複・見切れなし・スクロールバーなし・禁止ボタン/進捗バー不在を一括検証する。
 * 対応機能ID（トレーサビリティ）：TC-001〜TC-004, TC-006, TC-008, TC-014
 * @param {import("@playwright/test").Page} page
 * @param {string} contextLabel
 */
async function assertCleanLayoutAndNoForbiddenControls(page, contextLabel) {
  const layout = await inspectLayoutConstraints(page);
  expect(layout.innerWidth, `${contextLabel}: innerWidth >= 640`).toBeGreaterThanOrEqual(640);
  expect(layout.hasAnyScrollOverflow, `${contextLabel}: no scrollbars (${JSON.stringify(layout.scrollOverflow)})`).toBe(false);
  expect(layout.clippedItems, `${contextLabel}: no clipped items`).toEqual([]);
  expect(layout.overlaps, `${contextLabel}: no overlapping items`).toEqual([]);

  const controls = await inspectForbiddenControls(page);
  expect(controls.progressCount, `${contextLabel}: no progress bar`).toBe(0);
  expect(controls.forbiddenButtons, `${contextLabel}: no forbidden buttons`).toEqual([]);
}

test.describe("オープニング表示・遷移・BGM・異常系・オフライン検証 (TC-001〜TC-011, TC-013, TC-014)", () => {
  test("TC-001〜TC-005: 新規起動・第1〜第4シーン一字一句表示・BGM切替・Back逆遷移", async () => {
    // Arrange (準備): SW105 正本から第1〜第4シーン文言を動的抽出し、拡張機能環境を起動する
    const expectedScenes = loadSw105OpeningTexts();
    const env = await launchExtensionContext();
    try {
      // Act (実行): TC-001 専用ウィンドウを新規起動する
      const { page, clickResult } = await openAppWindow(env.context, env.serviceWorker);

      // Assert (検証): TC-001 第1シーン表示・無音・ボタン構成・レイアウト・全角コロン不在
      expect(clickResult.created).toBe(true);
      let state = await page.evaluate(() => window.__CBT_STATE__);
      expect(state.timer.state).toBe("opening_1");
      expect(state.audio.activeBgmKey).toBeNull();
      expect(state.audio.activeSourceCount).toBe(0);
      expect(await isElementActuallyVisible(page, "btn-next")).toBe(true);
      expect(await isElementActuallyVisible(page, "btn-back")).toBe(false);
      expect(await isElementActuallyVisible(page, "btn-exit")).toBe(false);
      let displayed = await readDisplayedSceneTexts(page);
      expect(displayed).toEqual({
        title: expectedScenes[0].title,
        jaLines: expectedScenes[0].jaLines,
        enLines: expectedScenes[0].enLines,
      });
      expect(JSON.stringify(displayed).includes("：")).toBe(false);
      await assertCleanLayoutAndNoForbiddenControls(page, "TC-001 scene1");

      // 第1シーン表示中（閲覧時間相当の短時間待機）に無音先読みが行われる想定で NEXT を押下する
      await page.waitForTimeout(1500);

      // Act (実行): TC-002 第1シーン NEXT 押下 → 第2シーン遷移 & 音声有効化
      const s2Start = Date.now();
      await page.getByTestId("btn-next").click();
      await page.waitForFunction(
        () => window.__CBT_STATE__.timer.state === "opening_2" && window.__CBT_STATE__.audio.activeBgmKey === "gymnopedie1",
        { timeout: 3000 },
      );
      const s2Elapsed = Date.now() - s2Start;
      console.log(
        `[METRICS TC-002] startLatencyMs=${(await page.evaluate(() => window.__CBT_STATE__.audio.lastStartLatencyMs)).toFixed(2)}, s2Elapsed=${s2Elapsed}ms`,
      );

      // Assert (検証): TC-002 《泉》写真・BGM 開始 0.5秒以内・本文一字一句・ボタン・レイアウト
      state = await page.evaluate(() => window.__CBT_STATE__);
      expect(state.audio.unlocked).toBe(true);
      expect(state.audio.activeSourceCount).toBe(1);
      expect(state.audio.lastStartLatencyMs).toBeLessThanOrEqual(500);
      expect(s2Elapsed).toBeLessThanOrEqual(1500);
      expect(await isElementActuallyVisible(page, "btn-back")).toBe(true);
      expect(await isElementActuallyVisible(page, "btn-next")).toBe(true);
      expect(await isElementActuallyVisible(page, "btn-exit")).toBe(false);
      await page.waitForFunction(
        () => {
          const img = document.querySelector('[data-testid="scene-image"]');
          return Boolean(img && !img.hidden && img.complete && img.naturalWidth > 0);
        },
        { timeout: 3000 },
      );
      const s2Img = await page.evaluate(() => {
        const img = document.querySelector('[data-testid="scene-image"]');
        return { hidden: img.hidden, src: img.getAttribute("src"), complete: img.complete, naturalWidth: img.naturalWidth };
      });
      expect(s2Img.hidden).toBe(false);
      expect(s2Img.src).toContain("fountain-stieglitz.jpg");
      expect(s2Img.naturalWidth).toBeGreaterThan(0);
      displayed = await readDisplayedSceneTexts(page);
      expect(displayed).toEqual({
        title: expectedScenes[1].title,
        jaLines: expectedScenes[1].jaLines,
        enLines: expectedScenes[1].enLines,
      });
      expect(JSON.stringify(displayed).includes("：")).toBe(false);
      await assertCleanLayoutAndNoForbiddenControls(page, "TC-002 scene2");

      // Act (実行): TC-003 第2シーン NEXT 押下 → 第3シーン遷移
      await page.getByTestId("btn-next").click();
      await page.waitForFunction(
        () => window.__CBT_STATE__.timer.state === "opening_3" && window.__CBT_STATE__.audio.activeBgmKey === "cosmicHeartbeat",
        { timeout: 3000 },
      );

      // Assert (検証): TC-003 旧 BGM 0.2秒以内停止・SVG表示・新 BGM 0.5秒以内開始・本文一字一句
      state = await page.evaluate(() => window.__CBT_STATE__);
      console.log(
        `[METRICS TC-003] stopLatencyMs=${state.audio.lastStopLatencyMs.toFixed(2)}, startLatencyMs=${state.audio.lastStartLatencyMs.toFixed(2)}`,
      );
      expect(state.audio.lastStopLatencyMs).toBeLessThanOrEqual(200);
      expect(state.audio.lastStartLatencyMs).toBeLessThanOrEqual(500);
      expect(state.audio.activeSourceCount).toBe(1);
      await page.waitForFunction(
        () => {
          const img = document.querySelector('[data-testid="scene-image"]');
          return Boolean(img && !img.hidden && img.complete && img.naturalWidth > 0);
        },
        { timeout: 3000 },
      );
      const s3Img = await page.evaluate(() => {
        const img = document.querySelector('[data-testid="scene-image"]');
        return { hidden: img.hidden, src: img.getAttribute("src"), naturalWidth: img.naturalWidth };
      });
      expect(s3Img.hidden).toBe(false);
      expect(s3Img.src).toContain("three-face-dadaism.svg");
      expect(s3Img.naturalWidth).toBeGreaterThan(0);
      displayed = await readDisplayedSceneTexts(page);
      expect(displayed).toEqual({
        title: expectedScenes[2].title,
        jaLines: expectedScenes[2].jaLines,
        enLines: expectedScenes[2].enLines,
      });
      expect(JSON.stringify(displayed).includes("：")).toBe(false);
      await assertCleanLayoutAndNoForbiddenControls(page, "TC-003 scene3");

      // Act (実行): TC-004 第3シーン NEXT 押下 → 第4シーン遷移
      await page.getByTestId("btn-next").click();
      await page.waitForFunction(
        () => window.__CBT_STATE__.timer.state === "opening_4" && window.__CBT_STATE__.audio.activeBgmKey === "spaceAdventureSynth",
        { timeout: 3000 },
      );

      // Assert (検証): TC-004 旧 BGM 0.2秒以内停止・新 BGM 0.5秒以内開始・本文一字一句（SW105記載どおり）
      state = await page.evaluate(() => window.__CBT_STATE__);
      console.log(
        `[METRICS TC-004] stopLatencyMs=${state.audio.lastStopLatencyMs.toFixed(2)}, startLatencyMs=${state.audio.lastStartLatencyMs.toFixed(2)}`,
      );
      expect(state.audio.lastStopLatencyMs).toBeLessThanOrEqual(200);
      expect(state.audio.lastStartLatencyMs).toBeLessThanOrEqual(500);
      expect(state.audio.activeSourceCount).toBe(1);
      displayed = await readDisplayedSceneTexts(page);
      expect(displayed).toEqual({
        title: expectedScenes[3].title,
        jaLines: expectedScenes[3].jaLines,
        enLines: expectedScenes[3].enLines,
      });
      expect(JSON.stringify(displayed).includes("：")).toBe(false);
      await assertCleanLayoutAndNoForbiddenControls(page, "TC-004 scene4");

      // Act (実行) & Assert (検証): TC-005 Back ボタン逆遷移（第4→第3→第2→第1）
      await page.getByTestId("btn-back").click();
      await page.waitForFunction(
        () => window.__CBT_STATE__.timer.state === "opening_3" && window.__CBT_STATE__.audio.activeBgmKey === "cosmicHeartbeat",
        { timeout: 3000 },
      );
      state = await page.evaluate(() => window.__CBT_STATE__);
      expect(state.audio.lastStopLatencyMs).toBeLessThanOrEqual(200);
      expect(state.audio.lastStartLatencyMs).toBeLessThanOrEqual(500);

      await page.getByTestId("btn-back").click();
      await page.waitForFunction(
        () => window.__CBT_STATE__.timer.state === "opening_2" && window.__CBT_STATE__.audio.activeBgmKey === "gymnopedie1",
        { timeout: 3000 },
      );
      state = await page.evaluate(() => window.__CBT_STATE__);
      expect(state.audio.lastStopLatencyMs).toBeLessThanOrEqual(200);
      expect(state.audio.lastStartLatencyMs).toBeLessThanOrEqual(500);

      await page.getByTestId("btn-back").click();
      await page.waitForFunction(
        () => window.__CBT_STATE__.timer.state === "opening_1" && window.__CBT_STATE__.audio.activeBgmKey === null,
        { timeout: 3000 },
      );
      state = await page.evaluate(() => window.__CBT_STATE__);
      expect(state.audio.lastStopLatencyMs).toBeLessThanOrEqual(200);
      expect(state.audio.activeSourceCount).toBe(0);
      expect(await isElementActuallyVisible(page, "btn-back")).toBe(false);
      expect(env.pageErrors).toEqual([]);
    } finally {
      await env.close();
    }
  });

  test("TC-006 & TC-013: 第5シーン5秒自動拡大・設定移行と全工程オフライン完結", async () => {
    // Arrange (準備): ネットワーク監視付きで起動し第4シーンまで進める
    const env = await launchExtensionContext();
    try {
      const { page } = await openAppWindow(env.context, env.serviceWorker);
      for (let i = 0; i < 3; i += 1) {
        await page.getByTestId("btn-next").click();
      }
      await page.waitForFunction(
        () => window.__CBT_STATE__.timer.state === "opening_4" && window.__CBT_STATE__.audio.activeBgmKey === "spaceAdventureSynth",
        { timeout: 5000 },
      );

      // Act (実行): 第4シーン NEXT 押下で第5シーンへ遷移し、無操作で自動完了時間を実測する
      const scene5StartMs = Date.now();
      await page.getByTestId("btn-next").click();
      await page.waitForFunction(() => window.__CBT_STATE__.timer.state === "opening_5", { timeout: 2000 });
      const s5State = await page.evaluate(() => window.__CBT_STATE__);
      expect(s5State.audio.lastStopLatencyMs).toBeLessThanOrEqual(200);
      expect(s5State.audio.activeBgmKey).toBeNull();
      expect(s5State.audio.activeSourceCount).toBe(0);
      expect(await isElementActuallyVisible(page, "scene-ja-text")).toBe(false);
      expect(await isElementActuallyVisible(page, "btn-back")).toBe(false);
      expect(await isElementActuallyVisible(page, "btn-next")).toBe(false);
      expect(await isElementActuallyVisible(page, "btn-exit")).toBe(false);
      expect(await isElementActuallyVisible(page, "beacon-lamp")).toBe(true);

      await page.waitForFunction(() => window.__CBT_STATE__.timer.state === "config", { timeout: 7000 });
      const scene5ElapsedMs = Date.now() - scene5StartMs;

      // Assert (検証): TC-006 拡大時間 5000ms ±200ms かつ設定画面に禁止ボタンなし・無音
      expect(scene5ElapsedMs).toBeGreaterThanOrEqual(4800);
      expect(scene5ElapsedMs).toBeLessThanOrEqual(5200);
      const cfgState = await page.evaluate(() => window.__CBT_STATE__);
      expect(cfgState.audio.activeBgmKey).toBeNull();
      expect(cfgState.audio.activeSourceCount).toBe(0);
      expect(await isElementActuallyVisible(page, "btn-back")).toBe(false);
      expect(await isElementActuallyVisible(page, "btn-next")).toBe(false);
      expect(await isElementActuallyVisible(page, "btn-exit")).toBe(false);
      await assertCleanLayoutAndNoForbiddenControls(page, "TC-006 config");

      // Assert (検証): TC-013 外部 HTTP/HTTPS/WebSocket 通信試行 0件
      expect(env.network.externalRequests).toEqual([]);
      expect(env.pageErrors).toEqual([]);
      console.log(`[METRICS TC-006] scene5ElapsedMs=${scene5ElapsedMs}, externalRequests=${env.network.externalRequests.length}`);
    } finally {
      await env.close();
    }
  });

  test("TC-007: 第5シーン拡大中の画面クリックによる即時スキップ", async () => {
    // Arrange (準備): 第5シーンまで遷移する
    const env = await launchExtensionContext();
    try {
      const { page } = await openAppWindow(env.context, env.serviceWorker);
      for (let i = 0; i < 4; i += 1) {
        await page.getByTestId("btn-next").click();
      }
      await page.waitForFunction(() => window.__CBT_STATE__.timer.state === "opening_5", { timeout: 3000 });

      // Act (実行): 約 1秒経過後に第5シーン領域を 1回クリックする
      await page.waitForTimeout(1000);
      await page.getByTestId("scene5-stage").click();
      await page.waitForFunction(() => window.__CBT_STATE__.timer.state === "config", { timeout: 1000 });

      // Assert (検証): 無音のまま設定画面へ即座に移行し、前シーン文章・Back/NEXT/EXIT が非表示
      const state = await page.evaluate(() => window.__CBT_STATE__);
      expect(state.timer.state).toBe("config");
      expect(state.audio.activeBgmKey).toBeNull();
      expect(await isElementActuallyVisible(page, "scene-ja-text")).toBe(false);
      expect(await isElementActuallyVisible(page, "btn-back")).toBe(false);
      expect(await isElementActuallyVisible(page, "btn-next")).toBe(false);
      expect(await isElementActuallyVisible(page, "btn-exit")).toBe(false);
      expect(env.pageErrors).toEqual([]);
    } finally {
      await env.close();
    }
  });

  test("TC-008: 第1〜第4シーンの自動遷移防止（10秒放置＋ボタン外クリック無効・進捗バーなし）", async () => {
    // Arrange (準備): 拡張機能環境を起動する
    const env = await launchExtensionContext();
    try {
      const { page } = await openAppWindow(env.context, env.serviceWorker);
      const expectedStates = [
        { state: "opening_1", bgm: null },
        { state: "opening_2", bgm: "gymnopedie1" },
        { state: "opening_3", bgm: "cosmicHeartbeat" },
        { state: "opening_4", bgm: "spaceAdventureSynth" },
      ];

      // Act (実行) & Assert (検証): 全 4シーン各々でボタン外クリック＋10.1秒放置しても状態・BGM が変化しない
      for (let i = 0; i < expectedStates.length; i += 1) {
        const expected = expectedStates[i];
        await page.waitForFunction((st) => window.__CBT_STATE__.timer.state === st, expected.state, { timeout: 3000 });

        // ボタン外領域をクリック（本文エリアおよびコンテナ上部）
        await page.getByTestId("scene-ja-text").click();
        await page.getByTestId("scene-container").click({ position: { x: 20, y: 20 } });
        await page.waitForTimeout(10100);

        const afterState = await page.evaluate(() => window.__CBT_STATE__);
        expect(afterState.timer.state, `scene ${i + 1} stays after 10s`).toBe(expected.state);
        expect(afterState.audio.activeBgmKey, `scene ${i + 1} bgm unchanged`).toBe(expected.bgm);
        const controls = await inspectForbiddenControls(page);
        expect(controls.progressCount).toBe(0);

        if (i < expectedStates.length - 1) {
          await page.getByTestId("btn-next").click();
        }
      }
      expect(env.pageErrors).toEqual([]);
    } finally {
      await env.close();
    }
  });

  test("TC-009: BGM 読み込み不能・デコード失敗・出力不可時の無音フォールバック継続", async () => {
    // Arrange (準備): SWP6 TC-009 の 3種障害注入モードを定義する
    const failureModes = ["bgm-fetch-fail", "bgm-decode-fail", "audio-context-unavailable"];

    // Act (実行) & Assert (検証): 各障害下で例外停止せず第1シーン〜カウントダウン開始まで動作継続
    for (const mode of failureModes) {
      const env = await launchExtensionContext({ failureMode: mode });
      try {
        const { page } = await openAppWindow(env.context, env.serviceWorker);
        // 第1→第2→第3→第4→第5→設定→カウントダウン開始
        for (let i = 0; i < 4; i += 1) {
          await page.getByTestId("btn-next").click();
          await page.waitForTimeout(120);
        }
        await page.waitForFunction(() => window.__CBT_STATE__.timer.state === "opening_5", { timeout: 3000 });
        await page.getByTestId("scene5-stage").click();
        await page.waitForFunction(() => window.__CBT_STATE__.timer.state === "config", { timeout: 3000 });
        await page.getByTestId("btn-start").click();
        await page.waitForFunction(() => window.__CBT_STATE__.timer.state === "running", { timeout: 3000 });

        const state = await page.evaluate(() => window.__CBT_STATE__);
        expect(state.timer.state, `${mode}: reaches running`).toBe("running");
        expect(state.audio.activeSourceCount, `${mode}: silent fallback activeSourceCount=0`).toBe(0);
        expect(state.audio.lastError, `${mode}: records diagnostic error`).not.toBeNull();
        expect(env.pageErrors, `${mode}: zero uncaught pageerrors`).toEqual([]);
      } finally {
        await env.close();
      }
    }
  });

  test("TC-010: オープニング遷移ボタン連続押下時の重複再生防止", async () => {
    // Arrange (準備): 拡張機能環境を起動する
    const env = await launchExtensionContext();
    try {
      const { page } = await openAppWindow(env.context, env.serviceWorker);

      // Act (実行): 初回 NEXT 後、0.1秒以内間隔で NEXT / Back を 6回連続押下し第3シーンに到達させる
      const clicks = ["btn-next", "btn-next", "btn-back", "btn-next", "btn-next", "btn-back"];
      for (const testId of clicks) {
        await page.getByTestId(testId).click();
        await page.waitForTimeout(40);
        const midState = await page.evaluate(() => window.__CBT_STATE__);
        expect(midState.audio.activeSourceCount).toBeLessThanOrEqual(1);
      }

      // 安定後の最終状態（1→2→3→2→3→4→3 = opening_3 / cosmicHeartbeat）を確認する
      await page.waitForTimeout(400);
      const finalState = await page.evaluate(() => window.__CBT_STATE__);
      expect(finalState.timer.state).toBe("opening_3");
      expect(finalState.audio.activeBgmKey).toBe("cosmicHeartbeat");
      expect(finalState.audio.activeSourceCount).toBe(1);
      expect(env.pageErrors).toEqual([]);
    } finally {
      await env.close();
    }
  });

  test("TC-011: 既存ウィンドウ前面化（permissions:[] URL可視性確認含む）と閉鎖時後始末", async () => {
    // Arrange (準備): 第2シーン表示・BGM 再生状態を作る
    const env = await launchExtensionContext();
    try {
      const { page } = await openAppWindow(env.context, env.serviceWorker);
      await page.getByTestId("btn-next").click();
      await page.waitForFunction(
        () => window.__CBT_STATE__.timer.state === "opening_2" && window.__CBT_STATE__.audio.activeBgmKey === "gymnopedie1",
        { timeout: 3000 },
      );

      // permissions: [] 下での chrome.windows.getAll URL 取得可否を実測記録する（SW205 UNIT-008）
      const urlProbe = await probeWindowsGetAllUrls(env.serviceWorker);
      console.log(`[PROBE UNIT-008 permissions:[]] ${JSON.stringify(urlProbe)}`);

      // Act (実行): (1) アイコン再クリック
      const pagesBefore = env.context.pages().length;
      const refocusResult = await triggerActionClick(env.serviceWorker);
      await page.waitForTimeout(200);

      // Assert (検証): 新規ウィンドウは開かず前面化のみ、第2シーン状態が維持される
      expect(refocusResult.created).toBe(false);
      expect(refocusResult.focused).toBe(true);
      expect(env.context.pages().length).toBe(pagesBefore);
      const stateAfterRefocus = await page.evaluate(() => window.__CBT_STATE__);
      expect(stateAfterRefocus.timer.state).toBe("opening_2");
      expect(stateAfterRefocus.audio.activeBgmKey).toBe("gymnopedie1");

      // Act (実行): (2) 専用ウィンドウ閉鎖 → activeWindowId 解放確認（0.2秒以内）
      const closeStart = Date.now();
      await page.close();
      await new Promise((r) => setTimeout(r, 150));
      const activeIdAfterClose = await env.serviceWorker.evaluate(() =>
        globalThis.__cbtWindowController.getActiveWindowId(),
      );
      const closeElapsed = Date.now() - closeStart;

      // Assert (検証): 保持 ID が解放されエラーなく終了する
      expect(activeIdAfterClose).toBeNull();
      expect(closeElapsed).toBeLessThanOrEqual(2000);
      expect(env.pageErrors).toEqual([]);
    } finally {
      await env.close();
    }
  });

  test("TC-014 (AI手動確認証跡取得): 第1〜第5シーンと設定画面のスクリーンショット取得", async () => {
    // Arrange (準備): 拡張機能環境を起動する
    const env = await launchExtensionContext();
    try {
      const { page } = await openAppWindow(env.context, env.serviceWorker);

      // Act (実行): 第1〜第4シーンのレイアウト確認とスクリーンショット保存
      for (let scene = 1; scene <= 4; scene += 1) {
        await assertCleanLayoutAndNoForbiddenControls(page, `TC-014 scene${scene}`);
        await captureManualScreenshot(page, `tc014-scene${scene}.png`);
        await page.getByTestId("btn-next").click();
        await page.waitForTimeout(250);
      }

      // 第5シーン（拡大途中）のスクリーンショット保存
      await page.waitForFunction(() => window.__CBT_STATE__.timer.state === "opening_5", { timeout: 3000 });
      await page.waitForTimeout(2500);
      await captureManualScreenshot(page, "tc014-scene5.png");

      // 設定画面のスクリーンショット保存とレイアウト確認
      await page.getByTestId("scene5-stage").click();
      await page.waitForFunction(() => window.__CBT_STATE__.timer.state === "config", { timeout: 3000 });
      await assertCleanLayoutAndNoForbiddenControls(page, "TC-014 config");
      await captureManualScreenshot(page, "tc014-config.png");

      // Assert (検証): 証跡取得完了・未捕捉例外 0件
      expect(env.pageErrors).toEqual([]);
    } finally {
      await env.close();
    }
  });
});
