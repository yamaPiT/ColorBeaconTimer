/**
 * ファイル名：tests/unit/long-press.test.js
 * バージョン番号：5.0.0
 * 作成日：2026-12-26
 * プログラマ名：Haru (DADA Programmer)
 * ファイルの概要：UNIT-004 単押し・2秒長押し早送り・解放停止・キャンセル・境界停止を注入タイマーで決定論的に検証する単体テスト。
 * 対応機能ID（トレーサビリティ）：UNIT-004 / REQ-002 / TC-015, TC-016, TC-017, TC-018, TC-019
 */

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { TIMER_CONFIG } from "../../extension/src/constants.js";
import { stepSettingMs } from "../../extension/src/timer-logic.js";
import { createLongPressController } from "../../extension/src/long-press.js";

/**
 * 関数名：createFakeTimers
 * 戻り値：{Object} 決定論的仮想タイマー（now, setTimeoutFn, clearTimeoutFn, setIntervalFn, clearIntervalFn, advanceBy, activeCount）
 * 引数：なし
 * 関数の概要：実時間待機なしで setTimeout / setInterval をミリ秒単位で正確に進行させるテスト用タイマーハーネスを生成する。
 * 対応機能ID（トレーサビリティ）：UNIT-004
 */
function createFakeTimers() {
  let currentMs = 0;
  let nextId = 1;
  const tasks = new Map();

  /**
   * 関数名：setTimeoutFn
   * 戻り値：{number} タイマーID
   * 引数：{Function} fn - 実行コールバック
   * 引数：{number} delay - 遅延ミリ秒
   * 関数の概要：単発タイマーを仮想タイムラインへ登録する。
   * 対応機能ID（トレーサビリティ）：UNIT-004
   */
  function setTimeoutFn(fn, delay) {
    const id = nextId++;
    tasks.set(id, { id, fn, runAt: currentMs + delay, interval: null });
    return id;
  }

  /**
   * 関数名：clearTimeoutFn
   * 戻り値：{void}
   * 引数：{number} id - タイマーID
   * 関数の概要：登録済みの単発タイマーを削除する。
   * 対応機能ID（トレーサビリティ）：UNIT-004
   */
  function clearTimeoutFn(id) {
    tasks.delete(id);
  }

  /**
   * 関数名：setIntervalFn
   * 戻り値：{number} タイマーID
   * 引数：{Function} fn - 反復コールバック
   * 引数：{number} interval - 間隔ミリ秒
   * 関数の概要：反復タイマーを仮想タイムラインへ登録する。
   * 対応機能ID（トレーサビリティ）：UNIT-004
   */
  function setIntervalFn(fn, interval) {
    const id = nextId++;
    tasks.set(id, { id, fn, runAt: currentMs + interval, interval });
    return id;
  }

  /**
   * 関数名：clearIntervalFn
   * 戻り値：{void}
   * 引数：{number} id - タイマーID
   * 関数の概要：登録済みの反復タイマーを削除する。
   * 対応機能ID（トレーサビリティ）：UNIT-004
   */
  function clearIntervalFn(id) {
    tasks.delete(id);
  }

  /**
   * 関数名：advanceBy
   * 戻り値：{void}
   * 引数：{number} deltaMs - 経過させるミリ秒
   * 関数の概要：仮想時刻を deltaMs だけ進め、発火時刻に達したタイマーを順序どおり実行する。
   * 対応機能ID（トレーサビリティ）：UNIT-004
   */
  function advanceBy(deltaMs) {
    const targetMs = currentMs + deltaMs;
    while (true) {
      let earliest = null;
      for (const task of tasks.values()) {
        if (task.runAt <= targetMs && (earliest === null || task.runAt < earliest.runAt || (task.runAt === earliest.runAt && task.id < earliest.id))) {
          earliest = task;
        }
      }

      if (earliest === null) {
        currentMs = targetMs;
        break;
      }

      currentMs = earliest.runAt;
      if (earliest.interval === null) {
        tasks.delete(earliest.id);
      } else {
        earliest.runAt += earliest.interval;
      }
      earliest.fn();
    }
  }

  return {
    now: () => currentMs,
    setTimeoutFn,
    clearTimeoutFn,
    setIntervalFn,
    clearIntervalFn,
    advanceBy,
    activeCount: () => tasks.size,
  };
}

describe("UNIT-004: 単押し・2秒長押し早送り・境界停止・キャンセル (TC-015〜TC-019)", () => {
  it("2000ms 未満の単押しでは押下中に増減せず pressEnd 時に 1回だけ onStep が呼ばれる (TC-015)", () => {
    // Arrange (準備): 仮想タイマーと +1/-1 記録用コントローラを初期化する
    const timers = createFakeTimers();
    const calls = [];
    const controller = createLongPressController({
      onStep: (dir) => {
        calls.push({ at: timers.now(), dir });
        return true;
      },
      setTimeoutFn: timers.setTimeoutFn,
      clearTimeoutFn: timers.clearTimeoutFn,
      setIntervalFn: timers.setIntervalFn,
      clearIntervalFn: timers.clearIntervalFn,
    });

    // Act (実行): 押下後 1999ms まで保持して解放する
    controller.pressStart(1);
    timers.advanceBy(1999);
    const beforeReleaseCount = calls.length;
    controller.pressEnd();
    timers.advanceBy(1000);

    // Assert (検証): 解放前 0回、解放時に 1回のみ発火し、残存タイマーが 0件であることを確認する
    assert.equal(beforeReleaseCount, 0);
    assert.deepEqual(calls, [{ at: 1999, dir: 1 }]);
    assert.equal(timers.activeCount(), 0);
  });

  it("連続押下 2000ms 保持後 2200ms で初回発火し、3000ms で 5回 (+50秒) 達して解放時に追加増減しない (TC-017)", () => {
    // Arrange (準備): 初期時刻 1:00 (60000ms) から開始する
    const timers = createFakeTimers();
    let settingMs = TIMER_CONFIG.MIN_SETTING_MS;
    const stepTimes = [];
    const controller = createLongPressController({
      onStep: (dir) => {
        const nextMs = stepSettingMs(settingMs, dir * TIMER_CONFIG.STEP_MS);
        const changed = nextMs !== settingMs;
        settingMs = nextMs;
        stepTimes.push(timers.now());
        return changed;
      },
      setTimeoutFn: timers.setTimeoutFn,
      clearTimeoutFn: timers.clearTimeoutFn,
      setIntervalFn: timers.setIntervalFn,
      clearIntervalFn: timers.clearIntervalFn,
    });

    // Act (実行): 0ms 押下 → 2000ms → 2200ms → 3000ms で解放 → 3500ms まで待機
    controller.pressStart(1);
    timers.advanceBy(2000);
    const at2000Ms = settingMs;
    const countAt2000 = stepTimes.length;

    timers.advanceBy(200);
    const at2200Ms = settingMs;
    const countAt2200 = stepTimes.length;

    timers.advanceBy(800);
    const at3000Ms = settingMs;
    const countAt3000 = stepTimes.length;

    controller.pressEnd();
    timers.advanceBy(500);

    // Assert (検証): 2000ms まで 1:00 維持、2200ms 初回、3000ms で 5回 (1:50)、解放後追加増減なしを確認する
    assert.equal(at2000Ms, 60000);
    assert.equal(countAt2000, 0);
    assert.equal(at2200Ms, 70000);
    assert.equal(countAt2200, 1);
    assert.equal(at3000Ms, 110000);
    assert.equal(countAt3000, 5);
    assert.deepEqual(stepTimes, [2200, 2400, 2600, 2800, 3000]);
    assert.equal(settingMs, 110000);
    assert.equal(timers.activeCount(), 0);
  });

  it("3:00 からのマイナス長押しが 1:00 到達で自動停止・固定され解放後も減少しない (TC-018)", () => {
    // Arrange (準備): 初期時刻 3:00 (180000ms) で下限到達時に false を返すハンドラを用意する
    const timers = createFakeTimers();
    let settingMs = TIMER_CONFIG.MAX_SETTING_MS;
    let calls = 0;
    const controller = createLongPressController({
      onStep: (dir) => {
        calls += 1;
        const nextMs = stepSettingMs(settingMs, dir * TIMER_CONFIG.STEP_MS);
        settingMs = nextMs;
        return nextMs > TIMER_CONFIG.MIN_SETTING_MS;
      },
      setTimeoutFn: timers.setTimeoutFn,
      clearTimeoutFn: timers.clearTimeoutFn,
      setIntervalFn: timers.setIntervalFn,
      clearIntervalFn: timers.clearIntervalFn,
    });

    // Act (実行): -1 長押しを 5500ms 継続したのち解放し、さらに 1000ms 待機する
    controller.pressStart(-1);
    timers.advanceBy(5500);
    const activeAfterLimit = timers.activeCount();
    controller.pressEnd();
    timers.advanceBy(1000);

    // Assert (検証): 12ステップ (3:00 -> 1:00) で停止・固定され、タイマーも自動停止することを確認する
    assert.equal(settingMs, 60000);
    assert.equal(calls, 12);
    assert.equal(activeAfterLimit, 0);
  });

  it("pressCancel および dispose により長押し・単押しともに中断され、重複 pressStart や無効状態は無視される (TC-019)", () => {
    // Arrange (準備): 有効フラグを切り替え可能なコントローラを用意する
    const timers = createFakeTimers();
    let enabled = true;
    const calls = [];
    const controller = createLongPressController({
      isEnabled: () => enabled,
      onStep: (dir) => {
        calls.push(dir);
        return true;
      },
      setTimeoutFn: timers.setTimeoutFn,
      clearTimeoutFn: timers.clearTimeoutFn,
      setIntervalFn: timers.setIntervalFn,
      clearIntervalFn: timers.clearIntervalFn,
    });

    // Act (実行): 長押し中に重複 pressStart を行い、2400ms で pressCancel する
    controller.pressStart(1);
    controller.pressStart(-1);
    timers.advanceBy(2400);
    controller.pressCancel();
    timers.advanceBy(1000);

    // 単押し中に pressCancel した場合は単押し発火しない
    controller.pressStart(-1);
    timers.advanceBy(500);
    controller.pressCancel();
    controller.pressEnd();

    // 無効状態では pressStart が無視される
    enabled = false;
    controller.pressStart(1);
    controller.pressEnd();

    // 有効状態で 2400ms 押下中に dispose すると即停止する
    enabled = true;
    controller.pressStart(1);
    timers.advanceBy(2200);
    controller.dispose();
    timers.advanceBy(1000);

    // Assert (検証): 期待どおりのステップ回数（2400ms 分の 2回 + dispose 前の 1回）のみ発火していることを確認する
    assert.deepEqual(calls, [1, 1, 1]);
    assert.equal(timers.activeCount(), 0);
  });
});
