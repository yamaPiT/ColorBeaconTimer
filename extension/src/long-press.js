/**
 * ファイル名：extension/src/long-press.js
 * バージョン番号：5.0.0
 * 作成日：2026-12-26
 * プログラマ名：Haru (DADA Programmer)
 * ファイルの概要：設定画面の＋/−ボタンに対する単押し（2秒未満）および 2秒長押し後の 0.2秒間隔早送り・境界自動停止・キャンセルを注入タイマーで制御するモジュール。
 * 対応機能ID（トレーサビリティ）：UNIT-004 / REQ-002 / TC-015, TC-016, TC-017, TC-018, TC-019
 */

import { TIMER_CONFIG } from "./constants.js";

/**
 * 関数名：createLongPressController
 * 戻り値：{Readonly<{pressStart: (direction: 1 | -1) => void, pressEnd: () => void, pressCancel: () => void, dispose: () => void}>} 長押し制御コントローラ
 * 引数：{Object} options - コールバックとタイマー関数群
 * 引数：{(direction: 1 | -1) => boolean} options.onStep - 増減実行コールバック（境界到達等で継続不可時は false を返す）
 * 引数：{() => boolean} [options.isEnabled] - 操作有効判定関数
 * 引数：{typeof setTimeout} [options.setTimeoutFn] - 遅延タイマー登録関数
 * 引数：{typeof clearTimeout} [options.clearTimeoutFn] - 遅延タイマー解除関数
 * 引数：{typeof setInterval} [options.setIntervalFn] - 反復タイマー登録関数
 * 引数：{typeof clearInterval} [options.clearIntervalFn] - 反復タイマー解除関数
 * 引数：{number} [options.delayMs] - 長押し判定待ち時間（既定 2000ms）
 * 引数：{number} [options.intervalMs] - 早送り反復間隔（既定 200ms）
 * 関数の概要：単押し・2秒長押し早送り・境界停止・ポインタ離脱解除を制御するコントローラを生成する。
 * 対応機能ID（トレーサビリティ）：UNIT-004 / REQ-002 / TC-015, TC-016, TC-017, TC-018, TC-019
 * @param {Object} options
 * @param {(direction: 1 | -1) => boolean} options.onStep
 * @param {() => boolean} [options.isEnabled]
 * @param {typeof setTimeout} [options.setTimeoutFn]
 * @param {typeof clearTimeout} [options.clearTimeoutFn]
 * @param {typeof setInterval} [options.setIntervalFn]
 * @param {typeof clearInterval} [options.clearIntervalFn]
 * @param {number} [options.delayMs]
 * @param {number} [options.intervalMs]
 */
export function createLongPressController(options) {
  if (!options || typeof options.onStep !== "function") {
    throw new TypeError("options.onStep must be a function");
  }

  // 依存関数と時間定数の既定値を束縛する
  const onStep = options.onStep;
  const isEnabled = typeof options.isEnabled === "function" ? options.isEnabled : () => true;
  const setTimeoutFn = options.setTimeoutFn ?? globalThis.setTimeout.bind(globalThis);
  const clearTimeoutFn = options.clearTimeoutFn ?? globalThis.clearTimeout.bind(globalThis);
  const setIntervalFn = options.setIntervalFn ?? globalThis.setInterval.bind(globalThis);
  const clearIntervalFn = options.clearIntervalFn ?? globalThis.clearInterval.bind(globalThis);
  const delayMs = options.delayMs ?? TIMER_CONFIG.LONG_PRESS_DELAY_MS;
  const intervalMs = options.intervalMs ?? TIMER_CONFIG.LONG_PRESS_INTERVAL_MS;

  /** 押下状態管理変数 */
  let isPressed = false;
  let isLongPressActive = false;
  let activeDirection = null;
  let delayTimerId = null;
  let intervalTimerId = null;

  /**
   * 関数名：clearTimers
   * 戻り値：{void}
   * 引数：なし
   * 関数の概要：登録済みの遅延タイマーと反復タイマーを安全に解除する。
   * 対応機能ID（トレーサビリティ）：UNIT-004
   */
  function clearTimers() {
    // 2秒判定用タイマーの解除
    if (delayTimerId !== null) {
      clearTimeoutFn(delayTimerId);
      delayTimerId = null;
    }

    // 0.2秒早送り用タイマーの解除
    if (intervalTimerId !== null) {
      clearIntervalFn(intervalTimerId);
      intervalTimerId = null;
    }
  }

  /**
   * 関数名：resetState
   * 戻り値：{void}
   * 引数：なし
   * 関数の概要：タイマーをすべて解除し、押下中フラグと方向状態を初期化する。
   * 対応機能ID（トレーサビリティ）：UNIT-004
   */
  function resetState() {
    clearTimers();
    isPressed = false;
    isLongPressActive = false;
    activeDirection = null;
  }

  /**
   * 関数名：pressStart
   * 戻り値：{void}
   * 引数：{1 | -1} direction - 加算(+1)または減算(-1)の方向
   * 関数の概要：ボタン押下開始を受け付け、2000ms 継続後に 200ms 間隔の早送りループを開始する。
   * 対応機能ID（トレーサビリティ）：UNIT-004 / REQ-002 / TC-015, TC-017, TC-018
   * @param {1 | -1} direction
   */
  function pressStart(direction) {
    // 押下中の重複開始、操作無効状態、または不正方向は無視する
    if (isPressed || !isEnabled() || (direction !== 1 && direction !== -1)) {
      return;
    }

    isPressed = true;
    isLongPressActive = false;
    activeDirection = direction;

    // 2000ms 連続押下完了時に早送りモードへ移行し、初回ステップは 200ms 後（2200ms 時点）に発火する
    delayTimerId = setTimeoutFn(() => {
      delayTimerId = null;
      if (!isPressed || !isEnabled()) {
        resetState();
        return;
      }

      isLongPressActive = true;
      intervalTimerId = setIntervalFn(() => {
        if (!isPressed || !isEnabled()) {
          resetState();
          return;
        }

        // ステップ実行結果が false（上限・下限到達）なら反復タイマーのみ自動停止する
        const canContinue = onStep(activeDirection);
        if (canContinue === false) {
          clearTimers();
        }
      }, intervalMs);
    }, delayMs);
  }

  /**
   * 関数名：pressEnd
   * 戻り値：{void}
   * 引数：なし
   * 関数の概要：ボタン解放時にタイマーを停止し、長押し未移行（2秒未満）だった場合のみ単押しステップを 1回実行する。
   * 対応機能ID（トレーサビリティ）：UNIT-004 / REQ-002 / TC-015, TC-017
   */
  function pressEnd() {
    // 未押下時の解放は無視する
    if (!isPressed) {
      return;
    }

    // 長押し未突入かつ有効状態のときだけ単押し分を 1回実行する
    const shouldFireSingleStep = !isLongPressActive && isEnabled();
    const direction = activeDirection;
    resetState();

    if (shouldFireSingleStep) {
      onStep(direction);
    }
  }

  /**
   * 関数名：pressCancel
   * 戻り値：{void}
   * 引数：なし
   * 関数の概要：ポインタのボタン外離脱やフォーカス喪失時に単押しを実行せず押下状態を中断・解除する。
   * 対応機能ID（トレーサビリティ）：UNIT-004 / REQ-002 / TC-019
   */
  function pressCancel() {
    // 未押下時は何もしない
    if (!isPressed) {
      return;
    }

    resetState();
  }

  /**
   * 関数名：dispose
   * 戻り値：{void}
   * 引数：なし
   * 関数の概要：ウィンドウ閉鎖やコントローラ破棄時に全タイマーを解除して状態を初期化する。
   * 対応機能ID（トレーサビリティ）：UNIT-004 / REQ-002 / TC-019
   */
  function dispose() {
    resetState();
  }

  return Object.freeze({
    pressStart,
    pressEnd,
    pressCancel,
    dispose,
  });
}
