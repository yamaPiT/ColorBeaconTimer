/**
 * ファイル名：tests/unit/state-machine.test.js
 * バージョン番号：5.0.0
 * 作成日：2026-12-26
 * プログラマ名：Haru (DADA Programmer)
 * ファイルの概要：UNIT-005 アプリケーション状態遷移機械の 10状態遷移、第5シーン5秒進行、周期固定赤色線形加速点滅、離散イベント、および EXIT 表示排他性の単体テスト。
 * 対応機能ID（トレーサビリティ）：UNIT-005 / REQ-001, REQ-002, REQ-003, REQ-004, REQ-005, REQ-007 / TC-001〜TC-008, TC-010, TC-016, TC-020〜TC-022, TC-024, TC-026〜TC-028, TC-030, TC-033, TC-042, TC-044〜TC-046
 */

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { APP_STATES, TIMER_CONFIG } from "../../extension/src/constants.js";
import { createAppStateMachine } from "../../extension/src/state-machine.js";

/**
 * 関数名：advanceToConfig
 * 戻り値：{ReturnType<typeof createAppStateMachine>} config 状態へ進めた状態遷移機械
 * 引数：{ReturnType<typeof createAppStateMachine>} sm - 初期状態の状態遷移機械
 * 関数の概要：opening_1 から第4シーンを経て skipScene5 により config 状態まで遷移させるテスト補助関数。
 * 対応機能ID（トレーサビリティ）：UNIT-005
 * @param {ReturnType<typeof createAppStateMachine>} sm
 */
function advanceToConfig(sm) {
  sm.next();
  sm.next();
  sm.next();
  sm.next();
  sm.skipScene5();
  return sm;
}

describe("UNIT-005: オープニング遷移と自動遷移防止 (TC-001〜TC-008, TC-010)", () => {
  it("第1〜第4シーンは tick(10000) で自動遷移せず、NEXT/Back に応じて BGM・アンロックイベントを正確に発行する", () => {
    // Arrange (準備): 初期状態（opening_1）の遷移機械を生成する
    const sm = createAppStateMachine();
    const initial = sm.getSnapshot();

    // Act (実行): 第1シーン放置 → Back無視 → 第1〜第5シーン前進・後退を実行する
    const idle1 = sm.tick(10000);
    const ignoredBack = sm.back();
    const ignoredSkip1 = sm.skipScene5();
    const to2 = sm.next();
    const idle2 = sm.tick(10000);
    const to3 = sm.next();
    const idle3 = sm.tick(10000);
    const to4 = sm.next();
    const idle4 = sm.tick(10000);
    const backTo3 = sm.back();
    const backTo2 = sm.back();
    const backTo1 = sm.back();
    sm.next();
    sm.next();
    sm.next();
    const to5 = sm.next();

    // Assert (検証): 各状態の不変スナップショットと離散イベント配列を検証する
    assert.equal(initial.state, APP_STATES.OPENING_1);
    assert.equal(initial.settingMs, 120000);
    assert.equal(initial.displayText, "2:00");
    assert.equal(initial.beaconMode, "off");
    assert.equal(initial.isExitVisible, false);

    assert.equal(idle1.snapshot.state, APP_STATES.OPENING_1);
    assert.equal(idle1.events.length, 0);
    assert.equal(ignoredBack.snapshot.state, APP_STATES.OPENING_1);
    assert.equal(ignoredSkip1.snapshot.state, APP_STATES.OPENING_1);

    assert.equal(to2.snapshot.state, APP_STATES.OPENING_2);
    assert.deepEqual(to2.events, [
      { type: "UNLOCK_AUDIO" },
      { type: "PLAY_BGM", bgmKey: "gymnopedie1" },
    ]);
    assert.equal(idle2.snapshot.state, APP_STATES.OPENING_2);

    assert.equal(to3.snapshot.state, APP_STATES.OPENING_3);
    assert.deepEqual(to3.events, [{ type: "PLAY_BGM", bgmKey: "cosmicHeartbeat" }]);
    assert.equal(idle3.snapshot.state, APP_STATES.OPENING_3);

    assert.equal(to4.snapshot.state, APP_STATES.OPENING_4);
    assert.deepEqual(to4.events, [{ type: "PLAY_BGM", bgmKey: "spaceAdventureSynth" }]);
    assert.equal(idle4.snapshot.state, APP_STATES.OPENING_4);

    assert.equal(backTo3.snapshot.state, APP_STATES.OPENING_3);
    assert.deepEqual(backTo3.events, [{ type: "PLAY_BGM", bgmKey: "cosmicHeartbeat" }]);
    assert.equal(backTo2.snapshot.state, APP_STATES.OPENING_2);
    assert.deepEqual(backTo2.events, [{ type: "PLAY_BGM", bgmKey: "gymnopedie1" }]);
    assert.equal(backTo1.snapshot.state, APP_STATES.OPENING_1);
    assert.deepEqual(backTo1.events, [{ type: "STOP_BGM" }]);

    assert.equal(to5.snapshot.state, APP_STATES.OPENING_5);
    assert.equal(to5.snapshot.beaconMode, "blue_on");
    assert.deepEqual(to5.events, [{ type: "STOP_BGM" }]);
  });

  it("opening_5 は tick(5000) の積算および skipScene5() の双方で config（120000ms）へ遷移する", () => {
    // Arrange (準備): 2つの状態遷移機械を opening_5 まで進める
    const smTimer = createAppStateMachine();
    const smSkip = createAppStateMachine();
    for (const sm of [smTimer, smSkip]) {
      sm.next();
      sm.next();
      sm.next();
      sm.next();
    }

    // Act (実行): 一方は 4999ms + 1ms 経過させ、もう一方は skipScene5() を呼ぶ
    const mid = smTimer.tick(4999);
    const done = smTimer.tick(1);
    const skipped = smSkip.skipScene5();

    // Assert (検証): 4999ms で維持、5000ms 到達と skipScene5 で config (120000ms) に遷移することを確認する
    assert.equal(mid.snapshot.state, APP_STATES.OPENING_5);
    assert.equal(mid.snapshot.scene5ElapsedMs, 4999);
    assert.equal(done.snapshot.state, APP_STATES.CONFIG);
    assert.equal(done.snapshot.settingMs, TIMER_CONFIG.DEFAULT_SETTING_MS);
    assert.equal(done.snapshot.beaconMode, "blue_on");
    assert.equal(skipped.snapshot.state, APP_STATES.CONFIG);
    assert.equal(skipped.snapshot.settingMs, TIMER_CONFIG.DEFAULT_SETTING_MS);
  });
});

describe("UNIT-005: 時刻設定・カウントダウン・周期固定赤色点滅・終了遷移 (TC-016, TC-020〜TC-030, TC-044〜TC-046)", () => {
  it("config で 1:00〜3:00 の設定変更ができ、running 中の不正コマンドは例外なく無視される", () => {
    // Arrange (準備): config 状態の遷移機械を準備する
    const sm = advanceToConfig(createAppStateMachine());

    // Act (実行): 上限・下限まで変更し、その後開始して不正コマンドを送る
    for (let i = 0; i < 10; i += 1) {
      sm.adjustSetting(1);
    }
    const atMax = sm.getSnapshot();
    for (let i = 0; i < 15; i += 1) {
      sm.adjustSetting(-1);
    }
    const atMin = sm.getSnapshot();
    sm.adjustSetting(1);
    sm.startCountdown();
    const afterInvalidAdjust = sm.adjustSetting(1);
    const afterInvalidNext = sm.next();
    const afterInvalidBack = sm.back();
    const afterInvalidExit = sm.requestExit();

    // Assert (検証): 境界クランプおよび running 中の操作無視を確認する
    assert.equal(atMax.settingMs, 180000);
    assert.equal(atMax.displayText, "3:00");
    assert.equal(atMin.settingMs, 60000);
    assert.equal(atMin.displayText, "1:00");
    assert.equal(afterInvalidAdjust.snapshot.state, APP_STATES.RUNNING);
    assert.equal(afterInvalidAdjust.snapshot.remainingMs, 70000);
    assert.equal(afterInvalidNext.snapshot.state, APP_STATES.RUNNING);
    assert.equal(afterInvalidBack.snapshot.state, APP_STATES.RUNNING);
    assert.equal(afterInvalidExit.snapshot.exitRequested, false);
    assert.equal(afterInvalidExit.events.length, 0);
  });

  it("running で 60000ms 到達時に red_on・halfPeriodMs=1000 で開始し、周期途中で変化せず red_on->red_off 時のみ PLAY_PICON が 1回発火する", () => {
    // Arrange (準備): 初期値 2:00 (120000ms) でカウントダウンを開始する
    const sm = advanceToConfig(createAppStateMachine());
    sm.startCountdown();

    // Act (実行): 59999ms → +1ms (60000ms到達) → +500ms → +500ms (red_off遷移) → +1000ms (次周期開始)
    const beforeRed = sm.tick(59999);
    const atRedStart = sm.tick(1);
    const midRedOn = sm.tick(500);
    const atRedOff = sm.tick(500);
    const nextCycle = sm.tick(1000);

    // Assert (検証): 青点灯維持、60000ms 即時切替、周期内 halfPeriodMs=1000 固定、red_off 時のみ PLAY_PICON 発火を確認する
    assert.equal(beforeRed.snapshot.beaconMode, "blue_on");
    assert.equal(beforeRed.snapshot.remainingMs, 60001);
    assert.equal(beforeRed.events.length, 0);

    assert.equal(atRedStart.snapshot.remainingMs, 60000);
    assert.equal(atRedStart.snapshot.beaconMode, "red_blink");
    assert.equal(atRedStart.snapshot.blinkPhase, "red_on");
    assert.equal(atRedStart.snapshot.currentHalfPeriodMs, 1000);
    assert.equal(atRedStart.events.length, 0);

    assert.equal(midRedOn.snapshot.blinkPhase, "red_on");
    assert.equal(midRedOn.snapshot.currentHalfPeriodMs, 1000);
    assert.equal(midRedOn.snapshot.phaseElapsedMs, 500);
    assert.equal(midRedOn.events.length, 0);

    assert.equal(atRedOff.snapshot.remainingMs, 59000);
    assert.equal(atRedOff.snapshot.blinkPhase, "red_off");
    assert.equal(atRedOff.snapshot.currentHalfPeriodMs, 1000);
    assert.deepEqual(atRedOff.events, [{ type: "PLAY_PICON", phase: "red_off", reason: "blink_off" }]);

    assert.equal(nextCycle.snapshot.remainingMs, 58000);
    assert.equal(nextCycle.snapshot.blinkPhase, "red_on");
    assert.equal(nextCycle.snapshot.currentHalfPeriodMs, 964);
    assert.equal(nextCycle.events.length, 0);
  });

  it("1:00 (60000ms) 開始時は青色区間を経由せず即座に赤色点滅で開始し、35000ms・10000ms 境界周期および 0ms 終了遷移を満たす", () => {
    // Arrange (準備): 1:00 設定の遷移機械を用意する
    const sm = advanceToConfig(createAppStateMachine());
    for (let i = 0; i < 6; i += 1) {
      sm.adjustSetting(-1);
    }

    // Act (実行): カウントダウン開始 → 35000ms 付近の周期確認 → 10000ms 以下周期確認 → 0ms 終了まで進行する
    const started = sm.startCountdown();
    // 60000 -> 58000 (cycle 1: 2000ms) -> ... 1ms 刻みではなく周期を意識しつつ 35000ms 境界まで進める
    sm.tick(25000);
    // 35000ms 以降の次周期開始点を捉えるため、現在周期の残りを進める
    let snap = sm.getSnapshot();
    const toNextOn =
      (snap.blinkPhase === "red_on"
        ? snap.currentHalfPeriodMs - snap.phaseElapsedMs + snap.currentHalfPeriodMs
        : snap.currentHalfPeriodMs - snap.phaseElapsedMs);
    sm.tick(toNextOn);
    const midCycleSnap = sm.getSnapshot();

    // 残時間 10000ms 以下まで進めて最小半周期 100ms を確認し、最後に 50ms 残しから 0ms へ進める
    sm.tick(midCycleSnap.remainingMs - 9000);
    snap = sm.getSnapshot();
    const toSmallOn =
      (snap.blinkPhase === "red_on"
        ? snap.currentHalfPeriodMs - snap.phaseElapsedMs + snap.currentHalfPeriodMs
        : snap.currentHalfPeriodMs - snap.phaseElapsedMs);
    sm.tick(toSmallOn);
    const fastCycleSnap = sm.getSnapshot();

    sm.tick(fastCycleSnap.remainingMs - 50);
    const toEnding = sm.tick(50);

    // Assert (検証): 即時赤色点滅・最小半周期 100ms・残時間 0 の ending_picon 遷移と BEGIN_ENDING_AUDIO 1回発火を確認する
    assert.equal(started.snapshot.beaconMode, "red_blink");
    assert.equal(started.snapshot.blinkPhase, "red_on");
    assert.equal(started.snapshot.currentHalfPeriodMs, 1000);

    assert.equal(fastCycleSnap.currentHalfPeriodMs, 100);
    assert.equal(toEnding.snapshot.state, APP_STATES.ENDING_PICON);
    assert.equal(toEnding.snapshot.remainingMs, 0);
    assert.equal(toEnding.snapshot.displayText, "0:00");
    assert.equal(toEnding.snapshot.beaconMode, "off");
    assert.equal(toEnding.snapshot.isExitVisible, false);
    assert.deepEqual(toEnding.events, [{ type: "BEGIN_ENDING_AUDIO" }]);
  });

  it("全10状態のうち isExitVisible は ending_fx のみ true、他9状態は false であり、requestExit は 1回だけ CLOSE_WINDOW を発行する", () => {
    // Arrange (準備): 10状態を順に辿るため遷移機械を生成し、各状態の isExitVisible を記録する
    const sm = createAppStateMachine();
    const observedStates = [];

    // Act (実行): 全10状態へ遷移して isExitVisible を収集し、ending_fx で requestExit を 2回呼ぶ
    observedStates.push({ state: sm.getSnapshot().state, exit: sm.getSnapshot().isExitVisible }); // opening_1
    sm.next();
    observedStates.push({ state: sm.getSnapshot().state, exit: sm.getSnapshot().isExitVisible }); // opening_2
    sm.next();
    observedStates.push({ state: sm.getSnapshot().state, exit: sm.getSnapshot().isExitVisible }); // opening_3
    sm.next();
    observedStates.push({ state: sm.getSnapshot().state, exit: sm.getSnapshot().isExitVisible }); // opening_4
    sm.next();
    observedStates.push({ state: sm.getSnapshot().state, exit: sm.getSnapshot().isExitVisible }); // opening_5
    sm.skipScene5();
    observedStates.push({ state: sm.getSnapshot().state, exit: sm.getSnapshot().isExitVisible }); // config
    sm.startCountdown();
    observedStates.push({ state: sm.getSnapshot().state, exit: sm.getSnapshot().isExitVisible }); // running
    sm.tick(120000);
    observedStates.push({ state: sm.getSnapshot().state, exit: sm.getSnapshot().isExitVisible }); // ending_picon
    sm.startEndingJuwacchi();
    observedStates.push({ state: sm.getSnapshot().state, exit: sm.getSnapshot().isExitVisible }); // ending_juwacchi
    sm.finishEndingAudio();
    observedStates.push({ state: sm.getSnapshot().state, exit: sm.getSnapshot().isExitVisible }); // ending_fx

    const firstExit = sm.requestExit();
    const secondExit = sm.requestExit();

    // Assert (検証): 全10状態が網羅され、ending_fx のみ isExitVisible=true、CLOSE_WINDOW が 1回のみ発火することを確認する
    assert.equal(observedStates.length, 10);
    for (const item of observedStates) {
      assert.equal(item.exit, item.state === APP_STATES.ENDING_FX);
    }
    assert.equal(firstExit.snapshot.exitRequested, true);
    assert.deepEqual(firstExit.events, [{ type: "CLOSE_WINDOW" }]);
    assert.equal(secondExit.snapshot.exitRequested, true);
    assert.equal(secondExit.events.length, 0);
  });

  it("tick に負値または非有限数値を渡すと RangeError / TypeError を送出する", () => {
    // Arrange (準備): 初期状態の状態遷移機械を生成する
    const sm = createAppStateMachine();

    // Act (実行) & Assert (検証): 負値で RangeError、非有限値で TypeError が送出されることを確認する
    assert.throws(() => sm.tick(-1), RangeError);
    assert.throws(() => sm.tick(NaN), TypeError);
    assert.throws(() => sm.tick(Infinity), TypeError);
    assert.throws(() => sm.tick("100"), TypeError);
  });
});
