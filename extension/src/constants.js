/**
 * ファイル名：extension/src/constants.js
 * バージョン番号：5.0.0
 * 作成日：2026-12-26
 * プログラマ名：Haru (DADA Programmer)
 * ファイルの概要：ウィンドウ寸法、タイマー定数、音声ゲイン、ピコン合成パラメータ、終了演出設定、流用アセットパス、および画面状態列挙を一元定義する不変定数モジュール。
 * 対応機能ID（トレーサビリティ）：UNIT-001 / REQ-001, REQ-002, REQ-003, REQ-004, REQ-005, REQ-006, REQ-007 / TC-001〜TC-004, TC-006, TC-012, TC-015, TC-017, TC-018, TC-020, TC-024, TC-026, TC-031, TC-032, TC-041, TC-043
 */

/**
 * 関数名：deepFreeze
 * 戻り値：{T} 再帰的に凍結された対象オブジェクト
 * 引数：{T} target - 凍結対象のオブジェクトまたは配列
 * 関数の概要：オブジェクトおよびそのネストされたプロパティを再帰的に Object.freeze し、実行時の改変を防止する。
 * 対応機能ID（トレーサビリティ）：UNIT-001
 * @template T
 * @param {T} target
 * @returns {T}
 */
function deepFreeze(target) {
  // null またはプリミティブ値はそのまま返す
  if (target === null || typeof target !== "object") {
    return target;
  }

  // 子プロパティを先に凍結して循環や一部未凍結を防ぐ
  for (const key of Object.keys(target)) {
    deepFreeze(target[key]);
  }

  return Object.freeze(target);
}

/**
 * 専用ウィンドウの寸法設定（外寸 700×720px、最小実ビューポート幅 640px、初期ページパス）。
 * @type {Readonly<{WIDTH: number, HEIGHT: number, MIN_VIEWPORT_WIDTH: number, PAGE_PATH: string}>}
 */
export const WINDOW_CONFIG = deepFreeze({
  WIDTH: 700,
  HEIGHT: 720,
  MIN_VIEWPORT_WIDTH: 640,
  PAGE_PATH: "app.html",
});

/**
 * タイマー時刻設定・長押し早送り・第5シーン拡大・赤色線形加速点滅の時間定数（ミリ秒）。
 * @type {Readonly<{
 *   DEFAULT_SETTING_MS: number,
 *   MIN_SETTING_MS: number,
 *   MAX_SETTING_MS: number,
 *   STEP_MS: number,
 *   LONG_PRESS_DELAY_MS: number,
 *   LONG_PRESS_INTERVAL_MS: number,
 *   SCENE5_DURATION_MS: number,
 *   RED_SWITCH_MS: number,
 *   FAST_BLINK_THRESHOLD_MS: number,
 *   MIN_BLINK_HALF_PERIOD_MS: number,
 *   MAX_BLINK_HALF_PERIOD_MS: number
 * }>}
 */
export const TIMER_CONFIG = deepFreeze({
  DEFAULT_SETTING_MS: 120000,
  MIN_SETTING_MS: 60000,
  MAX_SETTING_MS: 180000,
  STEP_MS: 10000,
  LONG_PRESS_DELAY_MS: 2000,
  LONG_PRESS_INTERVAL_MS: 200,
  SCENE5_DURATION_MS: 5000,
  RED_SWITCH_MS: 60000,
  FAST_BLINK_THRESHOLD_MS: 10000,
  MIN_BLINK_HALF_PERIOD_MS: 100,
  MAX_BLINK_HALF_PERIOD_MS: 1000,
});

/**
 * 音声再生ゲイン・ピコン合成パラメータ・再生待機タイムアウト定数。
 * 流用音声ファイルのバイナリと SHA-256 を維持したまま実効音量を ±3.0 dB 以内に揃える。
 * @type {Readonly<{
 *   GAINS: Readonly<{gymnopedie1: number, cosmicHeartbeat: number, spaceAdventureSynth: number, juwacchi: number}>,
 *   JUWACCHI_GAIN: number,
 *   PICON: Readonly<{frequencyHz: number, durationMs: number, peakGain: number, attackMs: number, releaseMs: number}>,
 *   TIMEOUTS: Readonly<{piconWaitMs: number, juwacchiLoadMs: number, juwacchiMinPlayWaitMs: number, juwacchiPlayMarginMs: number}>
 * }>}
 */
export const AUDIO_CONFIG = deepFreeze({
  GAINS: {
    gymnopedie1: 1.0,
    cosmicHeartbeat: 0.22,
    spaceAdventureSynth: 0.18,
    juwacchi: 0.17,
  },
  JUWACCHI_GAIN: 0.17,
  PICON: {
    frequencyHz: 880,
    durationMs: 150,
    peakGain: 0.30,
    attackMs: 5,
    releaseMs: 15,
  },
  TIMEOUTS: {
    piconWaitMs: 500,
    juwacchiLoadMs: 2000,
    juwacchiMinPlayWaitMs: 1500,
    juwacchiPlayMarginMs: 500,
  },
});

/**
 * SOURCES.md に記載の別名定数（AUDIO_CONFIG.GAINS.juwacchi と同値）。
 * @type {number}
 */
export const JUWACCHI_GAIN = AUDIO_CONFIG.GAINS.juwacchi;

/**
 * 終了演出の白色一色ドット飛散パラメータ。
 * @type {Readonly<{DOT_COLOR: string, DOT_COUNT: number, MIN_SPEED_PX_PER_SEC: number, MAX_SPEED_PX_PER_SEC: number, DOT_RADIUS_PX: number}>}
 */
export const ENDING_CONFIG = deepFreeze({
  DOT_COLOR: "#FFFFFF",
  DOT_COUNT: 120,
  MIN_SPEED_PX_PER_SEC: 60,
  MAX_SPEED_PX_PER_SEC: 280,
  DOT_RADIUS_PX: 2.5,
});

/**
 * 凍結流用アセット（extension/assets/ 7点・extension/icons/ 3点）の拡張機能ルートからの相対パス。
 * @type {Readonly<{
 *   IMAGES: Readonly<{fountain: string, threeFace: string, blueLamp: string}>,
 *   AUDIO: Readonly<{gymnopedie1: string, cosmicHeartbeat: string, spaceAdventureSynth: string, juwacchi: string}>,
 *   ICONS: Readonly<{icon16: string, icon48: string, icon128: string}>,
 *   SOURCES: string
 * }>}
 */
export const ASSET_PATHS = deepFreeze({
  IMAGES: {
    fountain: "assets/images/fountain-stieglitz.jpg",
    threeFace: "assets/images/three-face-dadaism.svg",
    blueLamp: "assets/images/blue-lamp.svg",
  },
  AUDIO: {
    gymnopedie1: "assets/audio/gymnopedie1.ogg",
    cosmicHeartbeat: "assets/audio/cosmic-heartbeat.wav",
    spaceAdventureSynth: "assets/audio/space-adventure-synth.wav",
    juwacchi: "assets/audio/juwacchi.wav",
  },
  ICONS: {
    icon16: "icons/icon16.png",
    icon48: "icons/icon48.png",
    icon128: "icons/icon128.png",
  },
  SOURCES: "assets/SOURCES.md",
});

/**
 * アプリケーション状態遷移機械（UNIT-005）が管理する 10種類の内部状態ID。
 * @type {Readonly<{
 *   OPENING_1: string,
 *   OPENING_2: string,
 *   OPENING_3: string,
 *   OPENING_4: string,
 *   OPENING_5: string,
 *   CONFIG: string,
 *   RUNNING: string,
 *   ENDING_PICON: string,
 *   ENDING_JUWACCHI: string,
 *   ENDING_FX: string
 * }>}
 */
export const APP_STATES = deepFreeze({
  OPENING_1: "opening_1",
  OPENING_2: "opening_2",
  OPENING_3: "opening_3",
  OPENING_4: "opening_4",
  OPENING_5: "opening_5",
  CONFIG: "config",
  RUNNING: "running",
  ENDING_PICON: "ending_picon",
  ENDING_JUWACCHI: "ending_juwacchi",
  ENDING_FX: "ending_fx",
});
