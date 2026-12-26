/**
 * ファイル名：extension/src/state-machine.js
 * バージョン番号：5.0.0
 * 作成日：2026-12-26
 * プログラマ名：Haru (DADA Programmer)
 * ファイルの概要：全10状態の遷移、第5シーン拡大進行、周期固定の赤色線形加速点滅、離散イベント発行、および EXIT 表示排他制御を担うアプリケーション状態遷移機械。
 * 対応機能ID（トレーサビリティ）：UNIT-005 / REQ-001, REQ-002, REQ-003, REQ-004, REQ-005, REQ-007 / TC-001〜TC-008, TC-010, TC-016, TC-020〜TC-022, TC-024, TC-026〜TC-028, TC-030, TC-033, TC-042, TC-044〜TC-046
 */

import { APP_STATES, TIMER_CONFIG } from "./constants.js";
import {
  computeRedBlinkHalfPeriodMs,
  formatClock,
  getBeaconColorMode,
  stepSettingMs,
} from "./timer-logic.js";

/**
 * オープニング第2〜第4シーンと BGM キーの対応表。
 * @type {Readonly<Record<string, string>>}
 */
const SCENE_BGM_KEYS = Object.freeze({
  [APP_STATES.OPENING_2]: "gymnopedie1",
  [APP_STATES.OPENING_3]: "cosmicHeartbeat",
  [APP_STATES.OPENING_4]: "spaceAdventureSynth",
});

/**
 * 関数名：createAppStateMachine
 * 戻り値：{Readonly<{getSnapshot: () => Object, next: () => Object, back: () => Object, skipScene5: () => Object, adjustSetting: (direction: number) => Object, startCountdown: () => Object, startEndingJuwacchi: () => Object, finishEndingAudio: () => Object, requestExit: () => Object, tick: (deltaMs: number) => Object}>} 状態遷移機械インスタンス
 * 引数：なし
 * 関数の概要：SW205 3.2節・第6章表6に準拠した10状態の状態遷移機械を生成し、各コマンドに対する不変スナップショットと離散イベント配列を返す。
 * 対応機能ID（トレーサビリティ）：UNIT-005 / REQ-001, REQ-002, REQ-003, REQ-004, REQ-005, REQ-007
 */
export function createAppStateMachine() {
  /** 内部状態管理変数群（表6 timer スキーマ準拠） */
  let state = APP_STATES.OPENING_1;
  let settingMs = TIMER_CONFIG.DEFAULT_SETTING_MS;
  let remainingMs = TIMER_CONFIG.DEFAULT_SETTING_MS;
  let beaconMode = "off";
  let blinkPhase = "none";
  let currentHalfPeriodMs = 0;
  let phaseElapsedMs = 0;
  let scene5ElapsedMs = 0;
  let exitRequested = false;

  /**
   * 関数名：buildSnapshot
   * 戻り値：{Readonly<Object>} 現在の状態を複製・凍結したスナップショット（SW205 表6 timer 準拠）
   * 引数：なし
   * 関数の概要：現在の内部状態から読み取り専用の timer スナップショットを構築して返す。
   * 対応機能ID（トレーサビリティ）：UNIT-005
   * @returns {Readonly<Object>}
   */
  function buildSnapshot() {
    // 表示文字列・EXIT可視性を含む表6の全フィールドを不変オブジェクトとして生成する
    return Object.freeze({
      state,
      settingMs,
      remainingMs,
      displayText: formatClock(remainingMs),
      beaconMode,
      blinkPhase,
      currentHalfPeriodMs,
      phaseElapsedMs,
      scene5ElapsedMs,
      isExitVisible: state === APP_STATES.ENDING_FX,
      exitRequested,
    });
  }

  /**
   * 関数名：createResult
   * 戻り値：{Readonly<{snapshot: Readonly<Object>, events: ReadonlyArray<Object>}>} コマンド実行結果
   * 引数：{Array<Object>} events - 発生した離散イベント一覧
   * 関数の概要：最新スナップショットと凍結済み離散イベント配列のペアを返す。
   * 対応機能ID（トレーサビリティ）：UNIT-005
   * @param {Array<Object>} [events]
   */
  function createResult(events = []) {
    return Object.freeze({
      snapshot: buildSnapshot(),
      events: Object.freeze(events.map((ev) => Object.freeze({ ...ev }))),
    });
  }

  /**
   * 関数名：enterConfigState
   * 戻り値：{void}
   * 引数：なし
   * 関数の概要：第5シーン完了またはスキップ後に設定画面状態へ移行し、青色点灯ランプと設定時刻表示を初期化する。
   * 対応機能ID（トレーサビリティ）：UNIT-005 / REQ-001, REQ-002
   */
  function enterConfigState() {
    state = APP_STATES.CONFIG;
    scene5ElapsedMs = 0;
    remainingMs = settingMs;
    beaconMode = "blue_on";
    blinkPhase = "none";
    currentHalfPeriodMs = 0;
    phaseElapsedMs = 0;
  }

  /**
   * 関数名：enterEndingPicon
   * 戻り値：{void}
   * 引数：なし
   * 関数の概要：残時間 0 到達時にランプを消灯して終了音声待機状態（ending_picon）へ移行する。
   * 対応機能ID（トレーサビリティ）：UNIT-005 / REQ-005
   */
  function enterEndingPicon() {
    state = APP_STATES.ENDING_PICON;
    remainingMs = 0;
    beaconMode = "off";
    blinkPhase = "none";
    currentHalfPeriodMs = 0;
    phaseElapsedMs = 0;
  }

  /**
   * 関数名：next
   * 戻り値：{Readonly<{snapshot: Readonly<Object>, events: ReadonlyArray<Object>}>} 遷移結果
   * 引数：なし
   * 関数の概要：オープニング第1〜第4シーンの NEXT 操作を処理し、許可されていない状態では無視する。
   * 対応機能ID（トレーサビリティ）：UNIT-005 / REQ-001 / TC-001〜TC-006, TC-010
   */
  function next() {
    // 第1シーンからは音声アンロックと第2シーンBGM再生を発行する
    if (state === APP_STATES.OPENING_1) {
      state = APP_STATES.OPENING_2;
      return createResult([
        { type: "UNLOCK_AUDIO" },
        { type: "PLAY_BGM", bgmKey: SCENE_BGM_KEYS[APP_STATES.OPENING_2] },
      ]);
    }

    // 第2シーンからは第3シーンへ進み BGM を切り替える
    if (state === APP_STATES.OPENING_2) {
      state = APP_STATES.OPENING_3;
      return createResult([
        { type: "PLAY_BGM", bgmKey: SCENE_BGM_KEYS[APP_STATES.OPENING_3] },
      ]);
    }

    // 第3シーンからは第4シーンへ進み BGM を切り替える
    if (state === APP_STATES.OPENING_3) {
      state = APP_STATES.OPENING_4;
      return createResult([
        { type: "PLAY_BGM", bgmKey: SCENE_BGM_KEYS[APP_STATES.OPENING_4] },
      ]);
    }

    // 第4シーンからは BGM を停止して第5シーン（5秒拡大・青点灯）へ移る
    if (state === APP_STATES.OPENING_4) {
      state = APP_STATES.OPENING_5;
      scene5ElapsedMs = 0;
      beaconMode = "blue_on";
      return createResult([{ type: "STOP_BGM" }]);
    }

    // その他の状態では例外を出さず無視する
    return createResult();
  }

  /**
   * 関数名：back
   * 戻り値：{Readonly<{snapshot: Readonly<Object>, events: ReadonlyArray<Object>}>} 遷移結果
   * 引数：なし
   * 関数の概要：オープニング第2〜第4シーンの Back 操作を処理し、許可されていない状態では無視する。
   * 対応機能ID（トレーサビリティ）：UNIT-005 / REQ-001 / TC-005
   */
  function back() {
    // 第2シーンから第1シーンへ戻るときは無音化のため STOP_BGM を発行する
    if (state === APP_STATES.OPENING_2) {
      state = APP_STATES.OPENING_1;
      return createResult([{ type: "STOP_BGM" }]);
    }

    // 第3シーンから第2シーンへ戻る
    if (state === APP_STATES.OPENING_3) {
      state = APP_STATES.OPENING_2;
      return createResult([
        { type: "PLAY_BGM", bgmKey: SCENE_BGM_KEYS[APP_STATES.OPENING_2] },
      ]);
    }

    // 第4シーンから第3シーンへ戻る
    if (state === APP_STATES.OPENING_4) {
      state = APP_STATES.OPENING_3;
      return createResult([
        { type: "PLAY_BGM", bgmKey: SCENE_BGM_KEYS[APP_STATES.OPENING_3] },
      ]);
    }

    // 第1シーンや第5シーン以降では例外を出さず無視する
    return createResult();
  }

  /**
   * 関数名：skipScene5
   * 戻り値：{Readonly<{snapshot: Readonly<Object>, events: ReadonlyArray<Object>}>} 遷移結果
   * 引数：なし
   * 関数の概要：第5シーン再生中の画面クリック時に拡大演出を打ち切って設定画面へ即時遷移する。
   * 対応機能ID（トレーサビリティ）：UNIT-005 / REQ-001 / TC-007
   */
  function skipScene5() {
    if (state !== APP_STATES.OPENING_5) {
      return createResult();
    }

    enterConfigState();
    return createResult();
  }

  /**
   * 関数名：adjustSetting
   * 戻り値：{Readonly<{snapshot: Readonly<Object>, events: ReadonlyArray<Object>}>} 遷移結果
   * 引数：{number} direction - 増減方向（+1 または -1）
   * 関数の概要：設定画面状態でのみ 10秒単位で設定時刻を 1:00〜3:00 の範囲内で増減する。
   * 対応機能ID（トレーサビリティ）：UNIT-005 / REQ-002, REQ-003 / TC-015, TC-016, TC-021
   * @param {number} direction
   */
  function adjustSetting(direction) {
    // 設定状態以外または不正な方向値（+1/-1 以外）は無視する
    if (state !== APP_STATES.CONFIG || (direction !== 1 && direction !== -1)) {
      return createResult();
    }

    settingMs = stepSettingMs(settingMs, direction * TIMER_CONFIG.STEP_MS);
    remainingMs = settingMs;
    return createResult();
  }

  /**
   * 関数名：startCountdown
   * 戻り値：{Readonly<{snapshot: Readonly<Object>, events: ReadonlyArray<Object>}>} 遷移結果
   * 引数：なし
   * 関数の概要：設定画面からカウントダウンを開始し、初期残時間に応じた青点灯または赤点滅初期周期を設定する。
   * 対応機能ID（トレーサビリティ）：UNIT-005 / REQ-003, REQ-004 / TC-020, TC-024, TC-028
   */
  function startCountdown() {
    if (state !== APP_STATES.CONFIG) {
      return createResult();
    }

    state = APP_STATES.RUNNING;
    remainingMs = settingMs;
    beaconMode = getBeaconColorMode(remainingMs);
    phaseElapsedMs = 0;

    // 1:00 (60000ms) で開始した場合は青色区間を経由せず即座に赤色点滅（1000ms 半周期）で開始する
    if (beaconMode === "red_blink") {
      blinkPhase = "red_on";
      currentHalfPeriodMs = computeRedBlinkHalfPeriodMs(remainingMs);
    } else {
      blinkPhase = "none";
      currentHalfPeriodMs = 0;
    }

    return createResult();
  }

  /**
   * 関数名：startEndingJuwacchi
   * 戻り値：{Readonly<{snapshot: Readonly<Object>, events: ReadonlyArray<Object>}>} 遷移結果
   * 引数：なし
   * 関数の概要：ピコン音完了後にジュワッチ音声再生中状態（ending_juwacchi）へ移行する。
   * 対応機能ID（トレーサビリティ）：UNIT-005 / REQ-005 / TC-030
   */
  function startEndingJuwacchi() {
    if (state !== APP_STATES.ENDING_PICON) {
      return createResult();
    }

    state = APP_STATES.ENDING_JUWACCHI;
    return createResult();
  }

  /**
   * 関数名：finishEndingAudio
   * 戻り値：{Readonly<{snapshot: Readonly<Object>, events: ReadonlyArray<Object>}>} 遷移結果
   * 引数：なし
   * 関数の概要：終了音声（ピコン・ジュワッチ）の完了またはエラーフォールバック後に終了演出状態（ending_fx）へ移行する。
   * 対応機能ID（トレーサビリティ）：UNIT-005 / REQ-005, REQ-007 / TC-030, TC-033, TC-042, TC-044, TC-046
   */
  function finishEndingAudio() {
    if (state !== APP_STATES.ENDING_PICON && state !== APP_STATES.ENDING_JUWACCHI) {
      return createResult();
    }

    state = APP_STATES.ENDING_FX;
    beaconMode = "off";
    blinkPhase = "none";
    currentHalfPeriodMs = 0;
    phaseElapsedMs = 0;
    return createResult();
  }

  /**
   * 関数名：requestExit
   * 戻り値：{Readonly<{snapshot: Readonly<Object>, events: ReadonlyArray<Object>}>} 遷移結果
   * 引数：なし
   * 関数の概要：終了演出画面でのみ EXIT 操作を受け付け、重複しないよう 1回だけ CLOSE_WINDOW イベントを発行する。
   * 対応機能ID（トレーサビリティ）：UNIT-005 / REQ-007 / TC-044, TC-045
   */
  function requestExit() {
    if (state !== APP_STATES.ENDING_FX || exitRequested) {
      return createResult();
    }

    exitRequested = true;
    return createResult([{ type: "CLOSE_WINDOW" }]);
  }

  /**
   * 関数名：tick
   * 戻り値：{Readonly<{snapshot: Readonly<Object>, events: ReadonlyArray<Object>}>} 時間経過更新結果
   * 引数：{number} deltaMs - 経過ミリ秒（0以上の有限数値）
   * 関数の概要：第5シーンの 5秒拡大進行およびカウントダウン中の残時間減算・赤色点滅周期進行・終了遷移を更新する。
   * 対応機能ID（トレーサビリティ）：UNIT-005 / REQ-001, REQ-004, REQ-005 / TC-006, TC-008, TC-024, TC-026, TC-027, TC-028, TC-030
   * @param {number} deltaMs
   */
  function tick(deltaMs) {
    // 非有限数値および負値の経過時間は契約違反として拒否する
    if (typeof deltaMs !== "number" || !Number.isFinite(deltaMs)) {
      throw new TypeError(`deltaMs must be a finite number, received: ${String(deltaMs)}`);
    }
    if (deltaMs < 0) {
      throw new RangeError(`deltaMs must not be negative, received: ${deltaMs}`);
    }

    // 経過 0ms または第1〜第4シーン・設定・終了系状態では状態を進めない
    if (deltaMs === 0) {
      return createResult();
    }

    // 第5シーンは 5000ms 到達で設定画面へ自動遷移する
    if (state === APP_STATES.OPENING_5) {
      scene5ElapsedMs = Math.min(TIMER_CONFIG.SCENE5_DURATION_MS, scene5ElapsedMs + deltaMs);
      if (scene5ElapsedMs >= TIMER_CONFIG.SCENE5_DURATION_MS) {
        enterConfigState();
      }
      return createResult();
    }

    // カウントダウン中以外は時間経過で自動遷移しない
    if (state !== APP_STATES.RUNNING) {
      return createResult();
    }

    const events = [];
    let unprocessedMs = deltaMs;

    // 1. 青点灯区間（remainingMs > 60000）を先に消化する
    if (beaconMode === "blue_on") {
      const timeToRedMs = remainingMs - TIMER_CONFIG.RED_SWITCH_MS;
      if (unprocessedMs < timeToRedMs) {
        remainingMs -= unprocessedMs;
        return createResult(events);
      }

      // 60000ms 到達時点で即座に赤色点滅（red_on・半周期 1000ms）へ移行する
      remainingMs = TIMER_CONFIG.RED_SWITCH_MS;
      unprocessedMs -= timeToRedMs;
      beaconMode = "red_blink";
      blinkPhase = "red_on";
      currentHalfPeriodMs = computeRedBlinkHalfPeriodMs(remainingMs);
      phaseElapsedMs = 0;
    }

    // 2. 赤色点滅区間（0 < remainingMs <= 60000）を半周期境界単位で厳密に進行する
    while (unprocessedMs > 0 && remainingMs > 0 && beaconMode === "red_blink") {
      const remainingInHalfPeriod = Math.max(0, currentHalfPeriodMs - phaseElapsedMs);
      const stepMs = Math.min(unprocessedMs, remainingMs, remainingInHalfPeriod);

      remainingMs -= stepMs;
      phaseElapsedMs += stepMs;
      unprocessedMs -= stepMs;

      // 残時間 0 到達時は消灯・ピコン/ジュワッチ終了シーケンス開始へ即移行する
      if (remainingMs <= 0) {
        enterEndingPicon();
        events.push({ type: "BEGIN_ENDING_AUDIO" });
        break;
      }

      // 半周期完了時に点灯⇔消灯を切り替え、red_on -> red_off のみ PLAY_PICON を 1回発火する
      if (phaseElapsedMs >= currentHalfPeriodMs) {
        phaseElapsedMs = 0;
        if (blinkPhase === "red_on") {
          blinkPhase = "red_off";
          events.push({ type: "PLAY_PICON", phase: "red_off", reason: "blink_off" });
        } else {
          // 1周期完了後の次周期開始時に現在残時間で半周期を再算出し、その周期終了まで固定する
          blinkPhase = "red_on";
          currentHalfPeriodMs = computeRedBlinkHalfPeriodMs(remainingMs);
        }
      }
    }

    return createResult(events);
  }

  return Object.freeze({
    getSnapshot: buildSnapshot,
    next,
    back,
    skipScene5,
    adjustSetting,
    startCountdown,
    startEndingJuwacchi,
    finishEndingAudio,
    requestExit,
    tick,
  });
}
