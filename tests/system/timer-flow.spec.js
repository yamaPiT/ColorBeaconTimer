/**
 * ファイル名：tests/system/timer-flow.spec.js
 * バージョン番号：5.0.0
 * 作成日：2026-12-26
 * プログラマ名：Haru (DADA Programmer)
 * ファイルの概要：設定時刻変更（単押し/境界/2秒長押し早送り/ポインタ離脱）・スタート開始・操作無効化・青色点灯・残ミリ秒丸め境界・赤色線形加速点滅・ピコン音・残時間0音声シーケンス・障害フォールバックを検証する Playwright 総合テスト。
 * 対応機能ID（トレーサビリティ）：UNIT-001, UNIT-003, UNIT-004, UNIT-005, UNIT-006, UNIT-008, UNIT-009, UNIT-010 / REQ-002, REQ-003, REQ-004, REQ-005 / TC-015〜TC-030, TC-033
 */

import { test, expect } from "@playwright/test";
import { computeDisplaySeconds, formatClock } from "../../extension/src/timer-logic.js";
import {
  advanceToConfigViaClicks,
  captureManualScreenshot,
  inspectForbiddenControls,
  inspectLayoutConstraints,
  isElementActuallyVisible,
  launchExtensionContext,
  openAppWindow,
} from "./helpers/extension-fixture.js";

/**
 * 関数名：parseClockToSeconds
 * 戻り値：{number} M:SS 形式文字列を秒数整数へ変換した値
 * 引数：{string} text - 表示テキスト（例: "2:10"）
 * 関数の概要：タイマー表示文字列から秒数整数を算出する。
 * 対応機能ID（トレーサビリティ）：TC-015〜TC-018
 * @param {string} text
 * @returns {number}
 */
function parseClockToSeconds(text) {
  const match = String(text).trim().match(/^(\d+):(\d{2})$/);
  if (!match) {
    throw new Error(`Invalid clock text: ${text}`);
  }
  return Number(match[1]) * 60 + Number(match[2]);
}

/**
 * 関数名：pressAndHoldLocator
 * 戻り値：{Promise<void>}
 * 引数：{import("@playwright/test").Page} page - 対象ページ
 * 引数：{import("@playwright/test").Locator} locator - 対象ボタンロケータ
 * 引数：{number} durationMs - 連続押下時間（ミリ秒）
 * 引数：{boolean} [releaseOutside=false] - true 時はボタン外へ移動してから解放する
 * 関数の概要：実ポインタ操作（move → down → wait → optional outside move → up）を実行する。
 * 対応機能ID（トレーサビリティ）：TC-017, TC-018, TC-019
 * @param {import("@playwright/test").Page} page
 * @param {import("@playwright/test").Locator} locator
 * @param {number} durationMs
 * @param {boolean} [releaseOutside]
 */
async function pressAndHoldLocator(page, locator, durationMs, releaseOutside = false) {
  const box = await locator.boundingBox();
  if (!box) {
    throw new Error("Target button has no bounding box");
  }
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  await page.waitForTimeout(durationMs);
  if (releaseOutside) {
    await page.mouse.move(10, 10);
    await page.waitForTimeout(100);
  }
  await page.mouse.up();
}

/**
 * 関数名：stepClockWithRaf
 * 戻り値：{Promise<void>}
 * 引数：{import("@playwright/test").Page} page - 仮想クロック導入済みページ
 * 引数：{number} totalMs - 進める合計ミリ秒
 * 引数：{number} stepMs - 1ステップあたりのミリ秒
 * 関数の概要：Playwright 仮想クロックを stepMs 刻みで進め、rAF 駆動ループを精度よく進行させる。
 * 対応機能ID（トレーサビリティ）：TC-024, TC-026, TC-027, TC-028, TC-030
 * @param {import("@playwright/test").Page} page
 * @param {number} totalMs
 * @param {number} stepMs
 */
async function stepClockWithRaf(page, totalMs, stepMs) {
  let elapsed = 0;
  while (elapsed < totalMs) {
    const chunk = Math.min(stepMs, totalMs - elapsed);
    await page.clock.runFor(chunk);
    elapsed += chunk;
  }
}

/**
 * 関数名：installClockAndReload
 * 戻り値：{Promise<void>}
 * 引数：{import("@playwright/test").Page} page - app.html ページ
 * 関数の概要：仮想クロックをインストールして app.html をリロードし、rAF/performance.now を決定論的制御下に置く。
 * 対応機能ID（トレーサビリティ）：TC-024, TC-026〜TC-030, TC-033
 * @param {import("@playwright/test").Page} page
 */
async function installClockAndReload(page) {
  await page.clock.install();
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => Boolean(window.__CBT_STATE__), { timeout: 10000 });
}

test.describe("設定時刻・カウントダウン・点滅・ピコン・終了音声検証 (TC-015〜TC-030, TC-033)", () => {
  test("TC-015 & TC-016: 初期値2:00・単押し増減・上下限1:00/3:00クランプ", async () => {
    // Arrange (準備): 設定画面を表示する
    const env = await launchExtensionContext();
    try {
      const { page } = await openAppWindow(env.context, env.serviceWorker);
      await advanceToConfigViaClicks(page);

      // Assert (検証): 初期値 2:00
      expect(await page.getByTestId("timer-display").textContent()).toBe("2:00");

      // Act & Assert: TC-015 ＋1回→2:10、−1回目→2:00、−2回目→1:50
      await page.getByTestId("btn-plus").click();
      expect(await page.getByTestId("timer-display").textContent()).toBe("2:10");
      await page.getByTestId("btn-minus").click();
      expect(await page.getByTestId("timer-display").textContent()).toBe("2:00");
      await page.getByTestId("btn-minus").click();
      expect(await page.getByTestId("timer-display").textContent()).toBe("1:50");

      // Act & Assert: TC-016 上限 3:00 到達後の＋単押しは 3:00 固定
      for (let i = 0; i < 8; i += 1) {
        await page.getByTestId("btn-plus").click();
      }
      expect(await page.getByTestId("timer-display").textContent()).toBe("3:00");
      await page.getByTestId("btn-plus").click();
      expect(await page.getByTestId("timer-display").textContent()).toBe("3:00");

      // 下限 1:00 到達後の−単押しは 1:00 固定
      for (let i = 0; i < 13; i += 1) {
        await page.getByTestId("btn-minus").click();
      }
      expect(await page.getByTestId("timer-display").textContent()).toBe("1:00");
      await page.getByTestId("btn-minus").click();
      expect(await page.getByTestId("timer-display").textContent()).toBe("1:00");
      expect(env.pageErrors).toEqual([]);
    } finally {
      await env.close();
    }
  });

  test("TC-017: ＋ボタン2秒長押し早送りと解放時停止（追加+10秒なし）", async () => {
    // Arrange (準備): 設定画面で 1:00 に合わせる
    const env = await launchExtensionContext();
    try {
      const { page } = await openAppWindow(env.context, env.serviceWorker);
      await advanceToConfigViaClicks(page);
      for (let i = 0; i < 6; i += 1) {
        await page.getByTestId("btn-minus").click();
      }
      expect(await page.getByTestId("timer-display").textContent()).toBe("1:00");

      // Act (実行): ＋ボタンを連続押下（1.8秒時点確認 → 3.0秒時点で解放 → 0.5秒待機）
      const plusBtn = page.getByTestId("btn-plus");
      const box = await plusBtn.boundingBox();
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.down();
      await page.waitForTimeout(1750);
      const beforeThresholdText = await page.getByTestId("timer-display").textContent();
      await page.waitForTimeout(1250);
      await page.mouse.up();
      const atReleaseText = await page.getByTestId("timer-display").textContent();
      await page.waitForTimeout(500);
      const afterWaitText = await page.getByTestId("timer-display").textContent();

      // Assert (検証): 2秒未満は 1:00、3.0秒時は 1:50 ±10秒（100〜120秒）、解放後変化なし
      expect(beforeThresholdText).toBe("1:00");
      const releaseSec = parseClockToSeconds(atReleaseText);
      expect(releaseSec).toBeGreaterThanOrEqual(100);
      expect(releaseSec).toBeLessThanOrEqual(120);
      expect(afterWaitText).toBe(atReleaseText);
      expect(env.pageErrors).toEqual([]);
      console.log(`[METRICS TC-017] before1.75s=${beforeThresholdText}, at3.0s=${atReleaseText}, after0.5s=${afterWaitText}`);
    } finally {
      await env.close();
    }
  });

  test("TC-018: −ボタン長押し早送りによる下限1:00停止・固定", async () => {
    // Arrange (準備): 設定画面で 3:00 に合わせる
    const env = await launchExtensionContext();
    try {
      const { page } = await openAppWindow(env.context, env.serviceWorker);
      await advanceToConfigViaClicks(page);
      for (let i = 0; i < 6; i += 1) {
        await page.getByTestId("btn-plus").click();
      }
      expect(await page.getByTestId("timer-display").textContent()).toBe("3:00");

      // Act (実行): −ボタンを 1.75秒まで保持確認後、合計 5.5秒間連続押下して解放する
      const minusBtn = page.getByTestId("btn-minus");
      const box = await minusBtn.boundingBox();
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.down();
      await page.waitForTimeout(1750);
      const beforeThresholdText = await page.getByTestId("timer-display").textContent();
      await page.waitForTimeout(3750);
      await page.mouse.up();
      const atReleaseText = await page.getByTestId("timer-display").textContent();
      await page.waitForTimeout(400);
      const afterWaitText = await page.getByTestId("timer-display").textContent();

      // Assert (検証): 2秒未満は 3:00、5.5秒時点で 1:00 固定、解放後も変化なし
      expect(beforeThresholdText).toBe("3:00");
      expect(atReleaseText).toBe("1:00");
      expect(afterWaitText).toBe("1:00");
      expect(env.pageErrors).toEqual([]);
    } finally {
      await env.close();
    }
  });

  test("TC-019: 長押し中のポインタボタン外離脱停止および設定画面閉鎖", async () => {
    // Arrange (準備): 設定画面で 1:00 に合わせる
    const env = await launchExtensionContext();
    try {
      const { page } = await openAppWindow(env.context, env.serviceWorker);
      await advanceToConfigViaClicks(page);
      for (let i = 0; i < 6; i += 1) {
        await page.getByTestId("btn-minus").click();
      }

      // Act (実行): (1) ＋長押し 2.4秒時点でポインタをボタン外へ移動・解除
      await pressAndHoldLocator(page, page.getByTestId("btn-plus"), 2400, true);
      const textAfterLeave = await page.getByTestId("timer-display").textContent();
      await page.waitForTimeout(600);
      const textAfterWait = await page.getByTestId("timer-display").textContent();

      // Assert (検証): 早送りが停止して値が増加しないこと
      expect(textAfterWait).toBe(textAfterLeave);

      // Act (実行): (2) 設定画面で専用ウィンドウを閉鎖する
      await page.close();
      await new Promise((r) => setTimeout(r, 150));
      const activeId = await env.serviceWorker.evaluate(() =>
        globalThis.__cbtWindowController.getActiveWindowId(),
      );
      expect(activeId).toBeNull();
      expect(env.pageErrors).toEqual([]);
    } finally {
      await env.close();
    }
  });

  test("TC-020, TC-021, TC-023 (証跡取得): 画面構成・開始・操作無効化・スクリーンショット", async () => {
    // Arrange (準備): 設定画面を表示する
    const env = await launchExtensionContext();
    try {
      const { page } = await openAppWindow(env.context, env.serviceWorker);
      await advanceToConfigViaClicks(page);

      // Assert (検証): TC-020 設定画面構成・幅・禁止ボタン不在・ラベル
      const cfgLayout = await inspectLayoutConstraints(page);
      expect(cfgLayout.innerWidth).toBeGreaterThanOrEqual(640);
      expect(cfgLayout.hasAnyScrollOverflow).toBe(false);
      expect(cfgLayout.clippedItems).toEqual([]);
      expect(cfgLayout.overlaps).toEqual([]);
      const cfgControls = await inspectForbiddenControls(page);
      expect(cfgControls.progressCount).toBe(0);
      expect(cfgControls.forbiddenButtons).toEqual([]);
      expect(await page.getByTestId("btn-start").textContent()).toBe("スタート / START");
      expect(await isElementActuallyVisible(page, "btn-back")).toBe(false);
      expect(await isElementActuallyVisible(page, "btn-next")).toBe(false);
      expect(await isElementActuallyVisible(page, "btn-exit")).toBe(false);

      // TC-023 設定画面スクリーンショット
      await captureManualScreenshot(page, "tc023-config.png");

      // Act (実行): スタート押下 → 1秒間隔減少を確認する
      await page.getByTestId("btn-start").click();
      await page.waitForFunction(() => window.__CBT_STATE__.timer.state === "running", { timeout: 2000 });
      const t0 = await page.getByTestId("timer-display").textContent();
      await page.waitForTimeout(1050);
      const t1 = await page.getByTestId("timer-display").textContent();
      expect(parseClockToSeconds(t0) - parseClockToSeconds(t1)).toBeGreaterThanOrEqual(1);
      expect(parseClockToSeconds(t0) - parseClockToSeconds(t1)).toBeLessThanOrEqual(2);

      // TC-023 カウントダウン画面（青点灯）スクリーンショット
      await captureManualScreenshot(page, "tc023-countdown-blue.png");

      // Act (実行): TC-021 カウントダウン中の＋/−/スタート操作は無効で残時間・状態に影響しない
      const beforeClicks = await page.evaluate(() => window.__CBT_STATE__.timer.settingMs);
      expect(await page.getByTestId("btn-plus").isDisabled()).toBe(true);
      expect(await page.getByTestId("btn-minus").isDisabled()).toBe(true);
      expect(await page.getByTestId("btn-start").isDisabled()).toBe(true);
      await page.getByTestId("btn-plus").click({ force: true });
      await page.getByTestId("btn-minus").click({ force: true });
      await page.getByTestId("btn-start").click({ force: true });

      const afterClicks = await page.evaluate(() => window.__CBT_STATE__.timer);
      expect(afterClicks.state).toBe("running");
      expect(afterClicks.settingMs).toBe(beforeClicks);
      const runLayout = await inspectLayoutConstraints(page);
      expect(runLayout.innerWidth).toBeGreaterThanOrEqual(640);
      expect(runLayout.hasAnyScrollOverflow).toBe(false);
      expect(runLayout.clippedItems).toEqual([]);
      expect(runLayout.overlaps).toEqual([]);
      const runControls = await inspectForbiddenControls(page);
      expect(runControls.progressCount).toBe(0);
      expect(runControls.forbiddenButtons).toEqual([]);
      expect(await isElementActuallyVisible(page, "btn-exit")).toBe(false);
      expect(env.pageErrors).toEqual([]);
    } finally {
      await env.close();
    }
  });

  test("TC-022: カウントダウン中ウィンドウ閉鎖と再起動時のオープニング第1シーン復帰", async () => {
    // Arrange (準備): 1:50 でカウントダウン開始する
    const env = await launchExtensionContext();
    try {
      const { page } = await openAppWindow(env.context, env.serviceWorker);
      await advanceToConfigViaClicks(page);
      await page.getByTestId("btn-minus").click();
      await page.getByTestId("btn-start").click();
      await page.waitForTimeout(1200);

      // Act (実行): ウィンドウを閉鎖し、アイコン再クリックで再起動する
      await page.close();
      await new Promise((r) => setTimeout(r, 150));
      const { page: reopened, clickResult } = await openAppWindow(env.context, env.serviceWorker);

      // Assert (検証): 前回時刻を引き継がず第1シーンから開始し、初期設定値 2:00 へ戻る
      expect(clickResult.created).toBe(true);
      const state = await reopened.evaluate(() => window.__CBT_STATE__);
      expect(state.timer.state).toBe("opening_1");
      expect(state.timer.settingMs).toBe(120000);
      expect(env.pageErrors).toEqual([]);
    } finally {
      await env.close();
    }
  });

  test("TC-025: 残ミリ秒から表示秒（M:SS）への切り上げ丸め境界値検証", async () => {
    // Arrange (準備): SWP6 TC-025 の全 7境界値と期待出力
    const cases = [
      [60001, 61, "1:01"],
      [60000, 60, "1:00"],
      [59999, 60, "1:00"],
      [1001, 2, "0:02"],
      [1000, 1, "0:01"],
      [1, 1, "0:01"],
      [0, 0, "0:00"],
    ];

    // Act & Assert: 純粋関数直接検証
    for (const [ms, expectedSec, expectedText] of cases) {
      expect(computeDisplaySeconds(ms), `ms=${ms} seconds`).toBe(expectedSec);
      expect(formatClock(ms), `ms=${ms} formatted`).toBe(expectedText);
    }
  });

  test("TC-024, TC-026, TC-027, TC-023(赤点滅証跡): 青色点灯→赤色線形加速点滅周期と消灯ピコン音", async () => {
    // Arrange (準備): 仮想クロック下で設定画面（2:00）へ進める
    const env = await launchExtensionContext();
    try {
      const { page } = await openAppWindow(env.context, env.serviceWorker);
      await installClockAndReload(page);
      for (let i = 0; i < 4; i += 1) {
        await page.getByTestId("btn-next").click();
      }
      await page.getByTestId("scene5-stage").click();
      await page.clock.runFor(50);

      // Act (実行): 2:00 開始 → 60000ms 超（59秒経過）まで 1秒刻みで青色点灯・無音・1秒減少を確認
      await page.getByTestId("btn-start").click();
      await page.clock.runFor(20);
      for (let sec = 1; sec <= 59; sec += 1) {
        await page.clock.runFor(1000);
        const s = await page.evaluate(() => window.__CBT_STATE__);
        expect(s.timer.beaconMode, `TC-024 at ${sec}s`).toBe("blue_on");
        expect(s.audio.piconPlayCount, `TC-024 silent at ${sec}s`).toBe(0);
        expect(s.timer.displayText, `TC-024 clock at ${sec}s`).toBe(formatClock(120000 - sec * 1000 - 20));
      }

      // 残り 60000ms 到達（rAF フレーム刻みの丸め差を吸収し最大 100ms 進めて red_blink 移行を確定させる）
      await page.clock.runFor(960);
      let s60 = await page.evaluate(() => window.__CBT_STATE__);
      for (let extra = 0; extra < 10 && s60.timer.beaconMode !== "red_blink"; extra += 1) {
        await page.clock.runFor(20);
        s60 = await page.evaluate(() => window.__CBT_STATE__);
      }
      expect(s60.timer.beaconMode).toBe("red_blink");
      expect(s60.timer.blinkPhase).toBe("red_on");
      expect(s60.timer.currentHalfPeriodMs).toBe(1000);

      // TC-023 赤点滅スクリーンショットを保存
      await captureManualScreenshot(page, "tc023-countdown-red.png");

      // 全赤点滅周期の遷移を 20ms 刻みで精密記録する（t=60, t=35, t<=10, ピコン音タイミング）
      const transitions = [];
      let prevState = s60;
      let prevTimeMs = s60.timer.remainingMs;
      for (let step = 0; step < 3050; step += 1) {
        await page.clock.runFor(20);
        const curr = await page.evaluate(() => window.__CBT_STATE__);
        if (curr.timer.state !== "running") {
          break;
        }
        if (curr.timer.blinkPhase !== prevState.timer.blinkPhase) {
          transitions.push({
            fromPhase: prevState.timer.blinkPhase,
            toPhase: curr.timer.blinkPhase,
            remainingMs: curr.timer.remainingMs,
            cycleStartRemainingMs: prevTimeMs,
            halfPeriodMs: prevState.timer.currentHalfPeriodMs,
            piconDelta: curr.audio.piconPlayCount - prevState.audio.piconPlayCount,
            newHalfPeriodMs: curr.timer.currentHalfPeriodMs,
          });
          prevTimeMs = curr.timer.remainingMs;
        } else {
          // 同一位相内で halfPeriodMs が途中変化しないことを確認する
          expect(curr.timer.currentHalfPeriodMs).toBe(prevState.timer.currentHalfPeriodMs);
        }
        prevState = curr;
      }

      // Assert (検証): TC-026 初回周期(t=60)・t=35付近・t<=10の計算値と実測許容誤差(±50ms)
      const firstOff = transitions.find((tr) => tr.fromPhase === "red_on" && tr.toPhase === "red_off");
      expect(firstOff).toBeTruthy();
      expect(firstOff.halfPeriodMs).toBe(1000);
      expect(Math.abs(60000 - firstOff.remainingMs - 1000)).toBeLessThanOrEqual(50);

      const near35 = transitions.find(
        (tr) => tr.fromPhase === "red_on" && tr.remainingMs <= 36000 && tr.remainingMs >= 33500,
      );
      expect(near35).toBeTruthy();
      expect(Math.abs(near35.halfPeriodMs - 550)).toBeLessThanOrEqual(50);

      const fastTransitions = transitions.filter((tr) => tr.remainingMs <= 9800 && tr.fromPhase === "red_on");
      expect(fastTransitions.length).toBeGreaterThanOrEqual(3);
      for (const ft of fastTransitions) {
        expect(ft.halfPeriodMs).toBe(100);
      }

      // Assert (検証): TC-027 消灯遷移時のみピコン音1回、点灯遷移時は 0回（最低 5周期以上）
      const toOff = transitions.filter((tr) => tr.fromPhase === "red_on" && tr.toPhase === "red_off");
      const toOn = transitions.filter((tr) => tr.fromPhase === "red_off" && tr.toPhase === "red_on");
      expect(toOff.length).toBeGreaterThanOrEqual(5);
      for (const ev of toOff) {
        expect(ev.piconDelta).toBe(1);
      }
      for (const ev of toOn) {
        expect(ev.piconDelta).toBe(0);
      }
      expect(env.network.externalRequests).toEqual([]);
      expect(env.pageErrors).toEqual([]);
      console.log(
        `[METRICS TC-026/027] totalTransitions=${transitions.length}, toOff=${toOff.length}, near35Half=${near35.halfPeriodMs}ms, fastCount=${fastTransitions.length}`,
      );
    } finally {
      await env.close();
    }
  });

  test("TC-028: 設定時刻 1:00 開始時の即時赤色点滅境界", async () => {
    // Arrange (準備): 仮想クロック下で設定時刻 1:00 を用意する
    const env = await launchExtensionContext();
    try {
      const { page } = await openAppWindow(env.context, env.serviceWorker);
      await installClockAndReload(page);
      for (let i = 0; i < 4; i += 1) {
        await page.getByTestId("btn-next").click();
      }
      await page.getByTestId("scene5-stage").click();
      await page.clock.runFor(20);
      for (let i = 0; i < 6; i += 1) {
        await page.getByTestId("btn-minus").click();
      }
      expect(await page.getByTestId("timer-display").textContent()).toBe("1:00");

      // Act (実行): スタート押下直後および 1020ms 経過を確認する
      await page.getByTestId("btn-start").click();
      await page.clock.runFor(20);
      const sStart = await page.evaluate(() => window.__CBT_STATE__);
      await page.clock.runFor(1000);
      const sAfter1s = await page.evaluate(() => window.__CBT_STATE__);

      // Assert (検証): 青区間を経由せず即座に赤色点滅 (1000ms) し、1.0s で消灯＆ピコン1回
      expect(sStart.timer.beaconMode).toBe("red_blink");
      expect(sStart.timer.blinkPhase).toBe("red_on");
      expect(sStart.timer.currentHalfPeriodMs).toBe(1000);
      expect(sAfter1s.timer.blinkPhase).toBe("red_off");
      expect(sAfter1s.audio.piconPlayCount).toBe(1);
      expect(env.pageErrors).toEqual([]);
    } finally {
      await env.close();
    }
  });

  test("TC-029: 赤色点滅・ピコン音発生中の専用ウィンドウ閉鎖", async () => {
    // Arrange (準備): 仮想クロックで 1:00 開始 → 残り 30秒の赤点滅状態を作る
    const env = await launchExtensionContext();
    try {
      const { page } = await openAppWindow(env.context, env.serviceWorker);
      await installClockAndReload(page);
      for (let i = 0; i < 4; i += 1) {
        await page.getByTestId("btn-next").click();
      }
      await page.getByTestId("scene5-stage").click();
      for (let i = 0; i < 6; i += 1) {
        await page.getByTestId("btn-minus").click();
      }
      await page.getByTestId("btn-start").click();
      await stepClockWithRaf(page, 30000, 100);
      const mid = await page.evaluate(() => window.__CBT_STATE__);
      expect(mid.timer.beaconMode).toBe("red_blink");
      expect(mid.audio.piconPlayCount).toBeGreaterThan(0);

      // Act (実行): 赤点滅中に専用ウィンドウを閉鎖する
      await page.close();
      await new Promise((r) => setTimeout(r, 150));
      const activeId = await env.serviceWorker.evaluate(() =>
        globalThis.__cbtWindowController.getActiveWindowId(),
      );

      // Assert (検証): 保持 ID が解放されエラーゼロ
      expect(activeId).toBeNull();
      expect(env.pageErrors).toEqual([]);
    } finally {
      await env.close();
    }
  });

  test("TC-030: 残時間0到達時の消灯・ピコン音・ジュワッチ順次再生と終了演出移行", async () => {
    // Arrange (準備): 仮想クロックで残時間 0ms 直前まで進め、順次状態遷移を監視する
    const env = await launchExtensionContext();
    try {
      const { page } = await openAppWindow(env.context, env.serviceWorker);
      await installClockAndReload(page);
      for (let i = 0; i < 4; i += 1) {
        await page.getByTestId("btn-next").click();
      }
      await page.getByTestId("scene5-stage").click();
      for (let i = 0; i < 6; i += 1) {
        await page.getByTestId("btn-minus").click();
      }
      await page.getByTestId("btn-start").click();
      await stepClockWithRaf(page, 59500, 100);

      // Act (実行): 0ms 到達後、仮想クロック小刻み進めで ending_picon → ending_juwacchi → ending_fx を確認
      const stateBeforeZero = await page.evaluate(() => window.__CBT_STATE__.audio);
      await stepClockWithRaf(page, 600, 50);

      const sEndingPicon = await page.evaluate(() => window.__CBT_STATE__);
      expect(sEndingPicon.timer.state).toBe("ending_picon");
      expect(sEndingPicon.timer.displayText).toBe("0:00");
      expect(sEndingPicon.timer.beaconMode).toBe("off");
      // 残り 500ms 間の最終 red_off ピコンを除き、末尾の終了ピコン (ending_picon) がちょうど 1回のみ発火していること
      const deltaEvents = sEndingPicon.audio.piconEvents.slice(
        Math.max(0, sEndingPicon.audio.piconEvents.length - (sEndingPicon.audio.piconPlayCount - stateBeforeZero.piconPlayCount)),
      );
      const endingEvents = deltaEvents.filter((e) => e.blinkPhase === "ending_picon" && e.reason === "ending");
      expect(endingEvents.length).toBe(1);
      expect(sEndingPicon.audio.lastPiconPhase).toBe("ending_picon");
      expect(sEndingPicon.audio.piconEvents[sEndingPicon.audio.piconEvents.length - 1].blinkPhase).toBe("ending_picon");
      expect(await isElementActuallyVisible(page, "btn-exit")).toBe(false);

      // ピコン終了 → ジュワッチ再生開始 → 再生完了（最大タイムアウト込み）を仮想クロックで進める
      let sawJuwacchi = false;
      for (let i = 0; i < 80; i += 1) {
        await page.clock.runFor(50);
        const cur = await page.evaluate(() => window.__CBT_STATE__);
        if (cur.timer.state === "ending_juwacchi") {
          sawJuwacchi = true;
          expect(await isElementActuallyVisible(page, "btn-exit")).toBe(false);
        }
        if (cur.timer.state === "ending_fx") {
          break;
        }
      }

      const sFinal = await page.evaluate(() => window.__CBT_STATE__);
      expect(sawJuwacchi).toBe(true);
      expect(sFinal.timer.state).toBe("ending_fx");
      expect(await isElementActuallyVisible(page, "btn-exit")).toBe(true);
      expect(env.network.externalRequests).toEqual([]);
      expect(env.pageErrors).toEqual([]);
    } finally {
      await env.close();
    }
  });

  test("TC-033: ジュワッチ音声失敗フォールバックおよび再生中ウィンドウ閉鎖", async () => {
    // (1) ジュワッチ音声欠損モック下で残時間 0 到達 → 例外停止せず終了演出へ移行
    const failEnv = await launchExtensionContext({ failureMode: "juwacchi-fail" });
    try {
      const { page } = await openAppWindow(failEnv.context, failEnv.serviceWorker);
      await installClockAndReload(page);
      for (let i = 0; i < 4; i += 1) {
        await page.getByTestId("btn-next").click();
      }
      await page.getByTestId("scene5-stage").click();
      for (let i = 0; i < 6; i += 1) {
        await page.getByTestId("btn-minus").click();
      }
      await page.getByTestId("btn-start").click();
      await stepClockWithRaf(page, 60100, 100);
      for (let i = 0; i < 60; i += 1) {
        await page.clock.runFor(100);
        const st = await page.evaluate(() => window.__CBT_STATE__.timer.state);
        if (st === "ending_fx") {
          break;
        }
      }
      const s = await page.evaluate(() => window.__CBT_STATE__);
      expect(s.timer.state).toBe("ending_fx");
      expect(s.audio.juwacchiState).toBe("error");
      expect(await isElementActuallyVisible(page, "btn-exit")).toBe(true);
      expect(failEnv.pageErrors).toEqual([]);
    } finally {
      await failEnv.close();
    }

    // (2) ジュワッチ音声再生中の専用ウィンドウ閉鎖 → エラーなく停止・解放
    const closeEnv = await launchExtensionContext();
    try {
      const { page } = await openAppWindow(closeEnv.context, closeEnv.serviceWorker);
      await installClockAndReload(page);
      for (let i = 0; i < 4; i += 1) {
        await page.getByTestId("btn-next").click();
      }
      await page.getByTestId("scene5-stage").click();
      for (let i = 0; i < 6; i += 1) {
        await page.getByTestId("btn-minus").click();
      }
      await page.getByTestId("btn-start").click();
      await stepClockWithRaf(page, 60100, 100);
      for (let i = 0; i < 30; i += 1) {
        await page.clock.runFor(50);
        const st = await page.evaluate(() => window.__CBT_STATE__.timer.state);
        if (st === "ending_juwacchi") {
          break;
        }
      }
      const beforeClose = await page.evaluate(() => window.__CBT_STATE__.timer.state);
      expect(beforeClose).toBe("ending_juwacchi");
      await page.close();
      await new Promise((r) => setTimeout(r, 150));
      const activeId = await closeEnv.serviceWorker.evaluate(() =>
        globalThis.__cbtWindowController.getActiveWindowId(),
      );
      expect(activeId).toBeNull();
      expect(closeEnv.pageErrors).toEqual([]);
    } finally {
      await closeEnv.close();
    }
  });
});
