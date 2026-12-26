/**
 * ファイル名：extension/src/timer-logic.js
 * バージョン番号：5.0.0
 * 作成日：2026-12-26
 * プログラマ名：Haru (DADA Programmer)
 * ファイルの概要：設定時刻クランプ、残ミリ秒の切り上げ丸め、分:秒フォーマット、ビーコン色判定、赤色線形加速点滅の半周期算出を提供する純粋ロジックモジュール。
 * 対応機能ID（トレーサビリティ）：UNIT-003 / REQ-002, REQ-004 / TC-015, TC-016, TC-017, TC-018, TC-024, TC-025, TC-026, TC-028
 */

import { TIMER_CONFIG } from "./constants.js";

/**
 * 関数名：assertFiniteNumber
 * 戻り値：{void}
 * 引数：{number} value - 検査対象の数値
 * 引数：{string} paramName - エラーメッセージ用の引数名
 * 関数の概要：引数が有限数値であることを検証し、NaN・Infinity・非数値の場合は TypeError を送出する。
 * 対応機能ID（トレーサビリティ）：UNIT-003
 * @param {number} value
 * @param {string} paramName
 */
function assertFiniteNumber(value, paramName) {
  // 有限な number 型のみを許可し、非有限数値・他型を早期に拒否する
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new TypeError(`${paramName} must be a finite number, received: ${String(value)}`);
  }
}

/**
 * 関数名：clampSettingMs
 * 戻り値：{number} 下限 60000ms〜上限 180000ms にクランプされた設定時刻（ミリ秒）
 * 引数：{number} ms - 入力設定時刻（ミリ秒）
 * 関数の概要：設定時刻を有効範囲（1:00〜3:00、60000〜180000ms）に丸め込む。
 * 対応機能ID（トレーサビリティ）：UNIT-003 / REQ-002 / TC-016
 * @param {number} ms
 * @returns {number}
 */
export function clampSettingMs(ms) {
  // 入力値検証
  assertFiniteNumber(ms, "ms");

  // MIN_SETTING_MS〜MAX_SETTING_MS の閉区間へクランプする
  return Math.min(TIMER_CONFIG.MAX_SETTING_MS, Math.max(TIMER_CONFIG.MIN_SETTING_MS, ms));
}

/**
 * 関数名：stepSettingMs
 * 戻り値：{number} 加減算後にクランプされた設定時刻（ミリ秒）
 * 引数：{number} currentMs - 現在の設定時刻（ミリ秒）
 * 引数：{number} deltaMs - 増減量（ミリ秒、例: +10000 または -10000）
 * 関数の概要：現在の設定時刻に増減量を加え、有効範囲（60000〜180000ms）に固定した結果を返す。
 * 対応機能ID（トレーサビリティ）：UNIT-003 / REQ-002 / TC-015, TC-016, TC-017, TC-018
 * @param {number} currentMs
 * @param {number} deltaMs
 * @returns {number}
 */
export function stepSettingMs(currentMs, deltaMs) {
  // 入力値検証
  assertFiniteNumber(currentMs, "currentMs");
  assertFiniteNumber(deltaMs, "deltaMs");

  // 加算結果を範囲クランプして返す
  return clampSettingMs(currentMs + deltaMs);
}

/**
 * 関数名：computeDisplaySeconds
 * 戻り値：{number} 表示用の切り上げ整数秒（0以上）
 * 引数：{number} remainingMs - 残時間（ミリ秒）
 * 関数の概要：残ミリ秒を 1000 で割った小数点以下切り上げの整数秒を算出する（0ms 以下は 0 を返す）。
 * 対応機能ID（トレーサビリティ）：UNIT-003 / REQ-004 / TC-025
 * @param {number} remainingMs
 * @returns {number}
 */
export function computeDisplaySeconds(remainingMs) {
  // 入力値検証
  assertFiniteNumber(remainingMs, "remainingMs");

  // 0ms 以下は 0秒表示に固定する
  if (remainingMs <= 0) {
    return 0;
  }

  // 1000ms で割り切れる場合は商、端数がある場合は切り上げの整数秒を返す
  return Math.ceil(remainingMs / 1000);
}

/**
 * 関数名：formatClock
 * 戻り値：{string} M:SS 形式の時刻表示文字列（例: "2:00", "0:01"）
 * 引数：{number} remainingMs - 残時間（ミリ秒）
 * 関数の概要：残ミリ秒を切り上げ整数秒に変換し、分:秒（秒は 2桁ゼロ埋め）形式で返す。
 * 対応機能ID（トレーサビリティ）：UNIT-003 / REQ-002, REQ-004 / TC-015, TC-025
 * @param {number} remainingMs
 * @returns {string}
 */
export function formatClock(remainingMs) {
  // 切り上げ整数秒を算出する（非有限数は内部で TypeError 送出）
  const totalSeconds = computeDisplaySeconds(remainingMs);

  // 分と秒（2桁ゼロ埋め）へ分解してフォーマットする
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

/**
 * 関数名：getBeaconColorMode
 * 戻り値：{"blue_on" | "red_blink" | "off"} カラービーコンの表示モード
 * 引数：{number} remainingMs - 残時間（ミリ秒）
 * 関数の概要：残ミリ秒のみに基づいてカラービーコンの状態（60000ms超: 青点灯、60000ms以下〜1ms: 赤点滅、0ms以下: 消灯）を判定する。
 * 対応機能ID（トレーサビリティ）：UNIT-003 / REQ-004 / TC-024, TC-026, TC-028
 * @param {number} remainingMs
 * @returns {"blue_on" | "red_blink" | "off"}
 */
export function getBeaconColorMode(remainingMs) {
  // 入力値検証
  assertFiniteNumber(remainingMs, "remainingMs");

  // 残時間 0ms 以下は消灯
  if (remainingMs <= 0) {
    return "off";
  }

  // 60000ms 超は青色点灯
  if (remainingMs > TIMER_CONFIG.RED_SWITCH_MS) {
    return "blue_on";
  }

  // 60000ms 以下かつ 0ms 超は赤色線形加速点滅
  return "red_blink";
}

/**
 * 関数名：computeRedBlinkHalfPeriodMs
 * 戻り値：{number} 点灯時間および消灯時間に等しい半周期（ミリ秒、整数 100〜1000）
 * 引数：{number} remainingMs - 周期開始時の残時間（ミリ秒）
 * 関数の概要：SW105 REQ-004 の線形加速式に基づき赤色点滅の半周期（ミリ秒）を算出する。定義域外は 100ms〜1000ms にクランプする。
 * 対応機能ID（トレーサビリティ）：UNIT-003 / REQ-004 / TC-026, TC-028
 * @param {number} remainingMs
 * @returns {number}
 */
export function computeRedBlinkHalfPeriodMs(remainingMs) {
  // 入力値検証
  assertFiniteNumber(remainingMs, "remainingMs");

  // 60000ms 超は最大半周期 1000ms にクランプする
  if (remainingMs > TIMER_CONFIG.RED_SWITCH_MS) {
    return TIMER_CONFIG.MAX_BLINK_HALF_PERIOD_MS;
  }

  // 10000ms 以下（0ms 以下含む）は最小半周期 100ms に固定する
  if (remainingMs <= TIMER_CONFIG.FAST_BLINK_THRESHOLD_MS) {
    return TIMER_CONFIG.MIN_BLINK_HALF_PERIOD_MS;
  }

  // 10s < t <= 60s の区間は 0.1 + 0.9 * (t - 10) / 50 秒をミリ秒整数で算出する
  const spanMs = TIMER_CONFIG.RED_SWITCH_MS - TIMER_CONFIG.FAST_BLINK_THRESHOLD_MS;
  const deltaHalfPeriodMs = TIMER_CONFIG.MAX_BLINK_HALF_PERIOD_MS - TIMER_CONFIG.MIN_BLINK_HALF_PERIOD_MS;
  const computedMs =
    TIMER_CONFIG.MIN_BLINK_HALF_PERIOD_MS +
    deltaHalfPeriodMs * ((remainingMs - TIMER_CONFIG.FAST_BLINK_THRESHOLD_MS) / spanMs);

  return Math.round(computedMs);
}
