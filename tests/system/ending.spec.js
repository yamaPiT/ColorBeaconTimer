/**
 * ファイル名：tests/system/ending.spec.js
 * バージョン番号：5.0.0
 * 作成日：2026-12-26
 * プログラマ名：Haru (DADA Programmer)
 * ファイルの概要：終了演出の既存表示消去、白色一色（#FFFFFF）ドット360度放射状飛散、全10状態の EXIT 排他表示、自動復帰不発生、EXIT連続押下終了・再起動復帰、異常系・閉鎖、および AI 手動スクリーンショットを検証する Playwright 総合テスト。
 * 対応機能ID（トレーサビリティ）：UNIT-005, UNIT-006, UNIT-007, UNIT-008, UNIT-009, UNIT-010 / REQ-007 / TC-042〜TC-047
 */

import { test, expect } from "@playwright/test";
import {
  captureManualScreenshot,
  inspectLayoutConstraints,
  isElementActuallyVisible,
  launchExtensionContext,
  openAppWindow,
} from "./helpers/extension-fixture.js";

/**
 * 関数名：reachEndingFxWithClock
 * 戻り値：{Promise<Object>} 各中間状態で記録した EXIT 可視性履歴
 * 引数：{import("@playwright/test").Page} page - 仮想クロック導入済みページ
 * 関数の概要：全10状態（第1〜第5・設定・カウントダウン・ピコン・ジュワッチ・終了演出）を順番に遷移させつつ EXIT ボタン可視性を記録して ending_fx へ到達する。
 * 対応機能ID（トレーサビリティ）：TC-042〜TC-047
 * @param {import("@playwright/test").Page} page
 */
async function reachEndingFxWithClock(page) {
  const exitVisibility = {};

  // オープニング第1〜第4シーン
  for (let scene = 1; scene <= 4; scene += 1) {
    await page.waitForFunction((st) => window.__CBT_STATE__.timer.state === st, `opening_${scene}`, { timeout: 3000 });
    exitVisibility[`opening_${scene}`] = await isElementActuallyVisible(page, "btn-exit");
    await page.getByTestId("btn-next").click();
  }

  // 第5シーン
  await page.waitForFunction(() => window.__CBT_STATE__.timer.state === "opening_5", { timeout: 3000 });
  exitVisibility.opening_5 = await isElementActuallyVisible(page, "btn-exit");
  await page.getByTestId("scene5-stage").click();

  // 設定画面（1:00）
  await page.waitForFunction(() => window.__CBT_STATE__.timer.state === "config", { timeout: 3000 });
  exitVisibility.config = await isElementActuallyVisible(page, "btn-exit");
  for (let i = 0; i < 6; i += 1) {
    await page.getByTestId("btn-minus").click();
  }

  // カウントダウン
  await page.getByTestId("btn-start").click();
  await page.clock.runFor(50);
  exitVisibility.running = await isElementActuallyVisible(page, "btn-exit");

  // 60秒経過させて ending_picon → ending_juwacchi → ending_fx を順次通過
  for (let elapsed = 0; elapsed < 60000; elapsed += 200) {
    await page.clock.runFor(200);
    const st = await page.evaluate(() => window.__CBT_STATE__.timer.state);
    if (st === "ending_picon") {
      break;
    }
  }

  exitVisibility.ending_picon = await isElementActuallyVisible(page, "btn-exit");
  for (let i = 0; i < 80; i += 1) {
    await page.clock.runFor(50);
    const st = await page.evaluate(() => window.__CBT_STATE__.timer.state);
    if (st === "ending_juwacchi" && exitVisibility.ending_juwacchi === undefined) {
      exitVisibility.ending_juwacchi = await isElementActuallyVisible(page, "btn-exit");
    }
    if (st === "ending_fx") {
      exitVisibility.ending_fx = await isElementActuallyVisible(page, "btn-exit");
      break;
    }
  }

  return exitVisibility;
}

test.describe("終了演出（表示消去・白色360度ドット・EXIT排他・終了/再起動）検証 (TC-042〜TC-047)", () => {
  test("TC-042, TC-043, TC-044, TC-045, TC-047(証跡): 全10状態EXIT排他・白色ドット360度分布・自動復帰なし・EXIT連打終了", async () => {
    // Arrange (準備): 仮想クロックで全10状態を通過し ending_fx へ到達する
    const env = await launchExtensionContext();
    try {
      const { page } = await openAppWindow(env.context, env.serviceWorker);
      await page.clock.install();
      await page.reload({ waitUntil: "domcontentloaded" });
      await page.waitForFunction(() => Boolean(window.__CBT_STATE__), { timeout: 10000 });

      const exitVisibility = await reachEndingFxWithClock(page);

      // Assert (検証): TC-044 全9状態で EXIT 非表示、ending_fx のみ可視
      expect(exitVisibility).toEqual({
        opening_1: false,
        opening_2: false,
        opening_3: false,
        opening_4: false,
        opening_5: false,
        config: false,
        running: false,
        ending_picon: false,
        ending_juwacchi: false,
        ending_fx: true,
      });

      // Assert (検証): TC-042 既存表示全消去・キャンバスと EXIT ボタンのみ表示
      expect(await isElementActuallyVisible(page, "timer-display")).toBe(false);
      expect(await isElementActuallyVisible(page, "btn-plus")).toBe(false);
      expect(await isElementActuallyVisible(page, "btn-minus")).toBe(false);
      expect(await isElementActuallyVisible(page, "btn-start")).toBe(false);
      expect(await isElementActuallyVisible(page, "beacon-lamp")).toBe(false);
      expect(await isElementActuallyVisible(page, "ending-canvas")).toBe(true);
      expect((await page.getByTestId("btn-exit").textContent()).trim()).toBe("EXIT");

      // TC-047 レイアウト検証・スクリーンショット取得（少し動かして飛散が見える状態で撮影）
      await page.clock.runFor(80);
      const snap1 = await page.evaluate(() => window.__CBT_STATE__.ending);
      await page.clock.runFor(220);
      const snap2 = await page.evaluate(() => window.__CBT_STATE__.ending);
      await page.clock.runFor(350);
      const snap3 = await page.evaluate(() => window.__CBT_STATE__.ending);

      const layout = await inspectLayoutConstraints(page);
      expect(layout.innerWidth).toBeGreaterThanOrEqual(640);
      expect(layout.hasAnyScrollOverflow).toBe(false);
      expect(layout.clippedItems).toEqual([]);
      expect(layout.overlaps).toEqual([]);
      await captureManualScreenshot(page, "tc047-ending-fx.png");

      // Assert (検証): TC-043 白色一色(#FFFFFF)・非白0件・4象限360度分布・2種類以上の速度・移動継続
      for (const snap of [snap1, snap2, snap3]) {
        expect(snap).not.toBeNull();
        expect(snap.count).toBeGreaterThanOrEqual(2);
        expect(snap.color).toBe("#FFFFFF");
        const nonWhite = snap.dots.filter((d) => d.color.toUpperCase() !== "#FFFFFF");
        expect(nonWhite.length).toBe(0);
      }

      const quadrants = new Set(
        snap1.dots.map((d) => {
          const deg = ((d.angleRad * 180) / Math.PI + 360) % 360;
          return Math.floor(deg / 90);
        }),
      );
      expect(quadrants.size).toBe(4);

      const uniqueSpeeds = new Set(snap1.dots.map((d) => Math.round(d.speedPxPerSec * 100)));
      expect(uniqueSpeeds.size).toBeGreaterThanOrEqual(2);

      // 複数時点で座標が実際に変化し放射移動し続けていること
      const movedCount = snap1.dots.filter(
        (dot, idx) => dot.x !== snap2.dots[idx].x || dot.y !== snap2.dots[idx].y,
      ).length;
      expect(movedCount).toBeGreaterThan(0);

      // Act (実行): TC-045 (1) 5秒間放置しても自動復帰・リセットが発生しない
      await page.clock.runFor(5000);
      const after5s = await page.evaluate(() => window.__CBT_STATE__.timer.state);
      expect(after5s).toBe("ending_fx");

      // Act (実行): TC-045 (2) EXIT ボタンを連続 2回クリック → エラーなく閉鎖
      const closePromise = page.waitForEvent("close", { timeout: 5000 });
      await page.getByTestId("btn-exit").dblclick();
      await closePromise;
      await new Promise((r) => setTimeout(r, 150));
      expect(
        await env.serviceWorker.evaluate(() => globalThis.__cbtWindowController.getActiveWindowId()),
      ).toBeNull();

      // Act (実行): TC-045 (3) 終了後の再起動でオープニング第1シーンから開始
      const { page: restarted, clickResult } = await openAppWindow(env.context, env.serviceWorker);
      expect(clickResult.created).toBe(true);
      expect(await restarted.evaluate(() => window.__CBT_STATE__.timer.state)).toBe("opening_1");
      expect(env.pageErrors).toEqual([]);
    } finally {
      await env.close();
    }
  });

  test("TC-046: 音声失敗時の終了演出移行および終了演出中ウィンドウ閉鎖", async () => {
    // (1) ジュワッチ失敗モック下でも既存表示消去・白色ドット・EXIT ボタン表示へ移行する
    const env = await launchExtensionContext({ failureMode: "juwacchi-fail" });
    try {
      const { page } = await openAppWindow(env.context, env.serviceWorker);
      await page.clock.install();
      await page.reload({ waitUntil: "domcontentloaded" });
      await page.waitForFunction(() => Boolean(window.__CBT_STATE__), { timeout: 10000 });

      for (let i = 0; i < 4; i += 1) {
        await page.getByTestId("btn-next").click();
      }
      await page.getByTestId("scene5-stage").click();
      for (let i = 0; i < 6; i += 1) {
        await page.getByTestId("btn-minus").click();
      }
      await page.getByTestId("btn-start").click();
      for (let elapsed = 0; elapsed < 66000; elapsed += 200) {
        await page.clock.runFor(200);
        const st = await page.evaluate(() => window.__CBT_STATE__.timer.state);
        if (st === "ending_fx") {
          break;
        }
      }

      expect(await page.evaluate(() => window.__CBT_STATE__.timer.state)).toBe("ending_fx");
      expect(await isElementActuallyVisible(page, "timer-display")).toBe(false);
      expect(await isElementActuallyVisible(page, "ending-canvas")).toBe(true);
      expect(await isElementActuallyVisible(page, "btn-exit")).toBe(true);

      // (2) 終了演出画面で専用ウィンドウを閉鎖 → エラーなく終了・保持 ID 解放
      await page.close();
      await new Promise((r) => setTimeout(r, 150));
      expect(
        await env.serviceWorker.evaluate(() => globalThis.__cbtWindowController.getActiveWindowId()),
      ).toBeNull();
      expect(env.pageErrors).toEqual([]);
    } finally {
      await env.close();
    }
  });
});
