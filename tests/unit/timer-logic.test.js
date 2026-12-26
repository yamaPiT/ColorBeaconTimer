/**
 * ファイル名：tests/unit/timer-logic.test.js
 * バージョン番号：5.0.0
 * 作成日：2026-12-26
 * プログラマ名：Haru (DADA Programmer)
 * ファイルの概要：UNIT-001（定数不変性・状態列挙）および UNIT-003（時刻クランプ・切り上げ丸め・ビーコン色判定・赤色線形加速点滅）の単体テスト。
 * 対応機能ID（トレーサビリティ）：UNIT-001, UNIT-003 / REQ-002, REQ-004 / TC-015, TC-016, TC-024, TC-025, TC-026, TC-028
 */

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  WINDOW_CONFIG,
  TIMER_CONFIG,
  AUDIO_CONFIG,
  ENDING_CONFIG,
  ASSET_PATHS,
  APP_STATES,
} from "../../extension/src/constants.js";
import {
  clampSettingMs,
  stepSettingMs,
  computeDisplaySeconds,
  formatClock,
  getBeaconColorMode,
  computeRedBlinkHalfPeriodMs,
} from "../../extension/src/timer-logic.js";

describe("UNIT-001: システム定数の不変性と規定値", () => {
  it("全定数オブジェクトおよびネストオブジェクトが Object.freeze されている", () => {
    // Arrange (準備): 検査対象の公開定数オブジェクトをまとめる
    const targets = [
      WINDOW_CONFIG,
      TIMER_CONFIG,
      AUDIO_CONFIG,
      AUDIO_CONFIG.GAINS,
      AUDIO_CONFIG.PICON,
      AUDIO_CONFIG.TIMEOUTS,
      ENDING_CONFIG,
      ASSET_PATHS,
      ASSET_PATHS.IMAGES,
      ASSET_PATHS.AUDIO,
      ASSET_PATHS.ICONS,
      APP_STATES,
    ];

    // Act (実行) & Assert (検証): すべて凍結済みで不変であることを確認する
    for (const target of targets) {
      assert.equal(Object.isFrozen(target), true);
    }
    assert.equal(WINDOW_CONFIG.WIDTH, 700);
    assert.equal(WINDOW_CONFIG.HEIGHT, 720);
    assert.equal(WINDOW_CONFIG.MIN_VIEWPORT_WIDTH, 640);
    assert.equal(TIMER_CONFIG.DEFAULT_SETTING_MS, 120000);
    assert.equal(TIMER_CONFIG.MIN_SETTING_MS, 60000);
    assert.equal(TIMER_CONFIG.MAX_SETTING_MS, 180000);
    assert.equal(TIMER_CONFIG.STEP_MS, 10000);
    assert.equal(ENDING_CONFIG.DOT_COLOR, "#FFFFFF");
    assert.equal(ENDING_CONFIG.DOT_COUNT, 120);
    assert.deepEqual(Object.values(APP_STATES), [
      "opening_1",
      "opening_2",
      "opening_3",
      "opening_4",
      "opening_5",
      "config",
      "running",
      "ending_picon",
      "ending_juwacchi",
      "ending_fx",
    ]);
  });
});

describe("UNIT-003: 設定時刻のクランプと単押し増減 (TC-015, TC-016)", () => {
  it("初期値 2:00 からの 10秒単位増減と 1:00〜3:00 クランプを行う", () => {
    // Arrange (準備): 初期値・下限・上限のテスト基準値を用意する
    const initialMs = TIMER_CONFIG.DEFAULT_SETTING_MS;
    const minMs = TIMER_CONFIG.MIN_SETTING_MS;
    const maxMs = TIMER_CONFIG.MAX_SETTING_MS;

    // Act (実行): 増減および範囲外クランプを実行する
    const plusOne = stepSettingMs(initialMs, TIMER_CONFIG.STEP_MS);
    const minusOne = stepSettingMs(initialMs, -TIMER_CONFIG.STEP_MS);
    const clampedUpper = stepSettingMs(maxMs, TIMER_CONFIG.STEP_MS);
    const clampedLower = stepSettingMs(minMs, -TIMER_CONFIG.STEP_MS);
    const directClampLow = clampSettingMs(0);
    const directClampHigh = clampSettingMs(999999);

    // Assert (検証): 仕様どおりの値に収まることを確認する
    assert.equal(plusOne, 130000);
    assert.equal(minusOne, 110000);
    assert.equal(clampedUpper, 180000);
    assert.equal(clampedLower, 60000);
    assert.equal(directClampLow, 60000);
    assert.equal(directClampHigh, 180000);
  });
});

describe("UNIT-003: 残ミリ秒の切り上げ丸めと M:SS フォーマット (TC-025)", () => {
  it("SWP6 TC-025 の全境界値を正確に切り上げ丸め・フォーマットする", () => {
    // Arrange (準備): TC-025 に定義された境界ミリ秒と期待文字列のペアを用意する
    const cases = [
      { ms: 60001, expectedSec: 61, expectedText: "1:01" },
      { ms: 60000, expectedSec: 60, expectedText: "1:00" },
      { ms: 59999, expectedSec: 60, expectedText: "1:00" },
      { ms: 1001, expectedSec: 2, expectedText: "0:02" },
      { ms: 1000, expectedSec: 1, expectedText: "0:01" },
      { ms: 1, expectedSec: 1, expectedText: "0:01" },
      { ms: 0, expectedSec: 0, expectedText: "0:00" },
      { ms: -50, expectedSec: 0, expectedText: "0:00" },
    ];

    // Act (実行) & Assert (検証): 各境界値で秒数と表示文字列を検証する
    for (const item of cases) {
      assert.equal(computeDisplaySeconds(item.ms), item.expectedSec);
      assert.equal(formatClock(item.ms), item.expectedText);
    }
  });
});

describe("UNIT-003: ビーコン色モード判定と赤色線形加速点滅半周期 (TC-024, TC-026, TC-028)", () => {
  it("残時間 60000ms 超で青点灯、60000ms 以下で赤点滅、0ms で消灯を返す", () => {
    // Arrange (準備): 色境界前後の残ミリ秒を用意する
    const blueBoundary = 60001;
    const redBoundary = 60000;
    const lowRed = 1;
    const zeroMs = 0;

    // Act (実行): 各残時間でビーコン色モードを取得する
    const modeBlue = getBeaconColorMode(blueBoundary);
    const modeRedTop = getBeaconColorMode(redBoundary);
    const modeRedBottom = getBeaconColorMode(lowRed);
    const modeOff = getBeaconColorMode(zeroMs);

    // Assert (検証): 青・赤・消灯の切り替え境界を検証する
    assert.equal(modeBlue, "blue_on");
    assert.equal(modeRedTop, "red_blink");
    assert.equal(modeRedBottom, "red_blink");
    assert.equal(modeOff, "off");
  });

  it("赤色点滅の半周期が 60000ms=1000ms, 35000ms=550ms, 10000ms以下=100ms かつ定義域外をクランプする", () => {
    // Arrange (準備): 計算式検証用の残時間配列を定義する
    const testCases = [
      { ms: 70000, expectedHalfPeriodMs: 1000 },
      { ms: 60000, expectedHalfPeriodMs: 1000 },
      { ms: 35000, expectedHalfPeriodMs: 550 },
      { ms: 10000, expectedHalfPeriodMs: 100 },
      { ms: 500, expectedHalfPeriodMs: 100 },
      { ms: 0, expectedHalfPeriodMs: 100 },
    ];

    // Act (実行) & Assert (検証): 全ケースで半周期ミリ秒が期待値に一致することを確認する
    for (const testCase of testCases) {
      assert.equal(computeRedBlinkHalfPeriodMs(testCase.ms), testCase.expectedHalfPeriodMs);
    }
  });

  it("NaN や Infinity 等の非有限数値入力時に TypeError を送出する", () => {
    // Arrange (準備): 異常入力値一覧を用意する
    const invalidInputs = [NaN, Infinity, -Infinity, "60000", null, undefined];

    // Act (実行) & Assert (検証): 全純粋関数が TypeError を送出することを確認する
    for (const invalid of invalidInputs) {
      assert.throws(() => clampSettingMs(invalid), TypeError);
      assert.throws(() => stepSettingMs(invalid, 10000), TypeError);
      assert.throws(() => stepSettingMs(60000, invalid), TypeError);
      assert.throws(() => computeDisplaySeconds(invalid), TypeError);
      assert.throws(() => formatClock(invalid), TypeError);
      assert.throws(() => getBeaconColorMode(invalid), TypeError);
      assert.throws(() => computeRedBlinkHalfPeriodMs(invalid), TypeError);
    }
  });
});
