/**
 * ファイル名：extension/src/ending-dots.js
 * バージョン番号：5.0.0
 * 作成日：2026-12-26
 * プログラマ名：Haru (DADA Programmer)
 * ファイルの概要：終了演出画面においてキャンバス中央から白色一色（#FFFFFF）のドット120個を 360度放射状に永続飛散描画し、観測スナップショットを提供するモジュール。
 * 対応機能ID（トレーサビリティ）：UNIT-007 / REQ-007 / TC-042, TC-043, TC-046, TC-047
 */

import { ENDING_CONFIG } from "./constants.js";

/**
 * 関数名：createEndingDotsRenderer
 * 戻り値：{Readonly<{init: (width: number, height: number) => void, step: (deltaMs: number) => void, draw: (ctx: CanvasRenderingContext2D | null) => void, getSnapshot: () => Readonly<Object>, dispose: () => void}>} 終了ドット飛散レンダラー
 * 引数：{Object} [options] - ドット数・速度範囲・乱数関数の設定
 * 引数：{number} [options.dotCount=120] - 生成する白色ドット個数
 * 引数：{number} [options.minSpeedPxPerSec=60] - 最小飛散速度（px/秒）
 * 引数：{number} [options.maxSpeedPxPerSec=280] - 最大飛散速度（px/秒）
 * 引数：{string} [options.color="#FFFFFF"] - 白色規定色（非 #FFFFFF 指定時は既定 #FFFFFF を強制維持）
 * 引数：{() => number} [options.randomFn=Math.random] - 0以上1未満の乱数生成関数
 * 関数の概要：白色一色 #FFFFFF の 360度放射状ドット粒子群を生成・更新・描画し、非侵襲の観測スナップショットを返す。
 * 対応機能ID（トレーサビリティ）：UNIT-007 / REQ-007 / TC-042, TC-043, TC-046, TC-047
 * @param {Object} [options]
 */
export function createEndingDotsRenderer(options = {}) {
  // パラメータを規定値・制約範囲で正規化する（color は常に白色 #FFFFFF に固定する）
  const dotCount =
    Number.isInteger(options.dotCount) && options.dotCount > 0 ? options.dotCount : ENDING_CONFIG.DOT_COUNT;
  const minSpeedPxPerSec =
    typeof options.minSpeedPxPerSec === "number" && Number.isFinite(options.minSpeedPxPerSec) && options.minSpeedPxPerSec > 0
      ? options.minSpeedPxPerSec
      : ENDING_CONFIG.MIN_SPEED_PX_PER_SEC;
  const maxSpeedPxPerSec =
    typeof options.maxSpeedPxPerSec === "number" &&
    Number.isFinite(options.maxSpeedPxPerSec) &&
    options.maxSpeedPxPerSec >= minSpeedPxPerSec
      ? options.maxSpeedPxPerSec
      : Math.max(minSpeedPxPerSec, ENDING_CONFIG.MAX_SPEED_PX_PER_SEC);
  const resolvedColor =
    options.color === ENDING_CONFIG.DOT_COLOR ? ENDING_CONFIG.DOT_COLOR : ENDING_CONFIG.DOT_COLOR;
  const randomFn = typeof options.randomFn === "function" ? options.randomFn : Math.random;

  /** キャンバス寸法およびドット粒子配列 */
  let canvasWidth = 0;
  let canvasHeight = 0;
  let dots = [];

  /**
   * 関数名：spawnDotAtCenter
   * 戻り値：{{x: number, y: number, angleRad: number, speedPxPerSec: number, color: string}} 中央配置された新規ドット
   * 引数：なし
   * 関数の概要：キャンバス中心座標からランダムな角度（0〜2π）と速度で飛散する白色ドットを 1個生成する。
   * 対応機能ID（トレーサビリティ）：UNIT-007 / REQ-007 / TC-043
   */
  function spawnDotAtCenter() {
    const rawAngle = randomFn();
    const rawSpeed = randomFn();
    const angleUnit = typeof rawAngle === "number" && Number.isFinite(rawAngle) ? rawAngle % 1 : 0;
    const speedUnit =
      typeof rawSpeed === "number" && Number.isFinite(rawSpeed) ? Math.min(1, Math.max(0, rawSpeed)) : 0;

    return {
      x: canvasWidth / 2,
      y: canvasHeight / 2,
      angleRad: (angleUnit < 0 ? angleUnit + 1 : angleUnit) * Math.PI * 2,
      speedPxPerSec: minSpeedPxPerSec + speedUnit * (maxSpeedPxPerSec - minSpeedPxPerSec),
      color: resolvedColor,
    };
  }

  /**
   * 関数名：init
   * 戻り値：{void}
   * 引数：{number} width - キャンバス幅（px）
   * 引数：{number} height - キャンバス高さ（px）
   * 関数の概要：有効なキャンバス寸法を設定し、中央に 120個の白色ドットを初期配置する。幅・高さ 0以下は初期化をスキップする。
   * 対応機能ID（トレーサビリティ）：UNIT-007 / REQ-007 / TC-042, TC-043
   * @param {number} width
   * @param {number} height
   */
  function init(width, height) {
    if (
      typeof width !== "number" ||
      typeof height !== "number" ||
      !Number.isFinite(width) ||
      !Number.isFinite(height) ||
      width <= 0 ||
      height <= 0
    ) {
      canvasWidth = 0;
      canvasHeight = 0;
      dots = [];
      return;
    }

    canvasWidth = width;
    canvasHeight = height;
    dots = [];
    for (let i = 0; i < dotCount; i += 1) {
      dots.push(spawnDotAtCenter());
    }
  }

  /**
   * 関数名：step
   * 戻り値：{void}
   * 引数：{number} deltaMs - 経過時間（ミリ秒）
   * 関数の概要：各ドットを角度・速度に応じて外側へ移動させ、キャンバス外へ到達したドットを中央から再スポーンさせる。
   * 対応機能ID（トレーサビリティ）：UNIT-007 / REQ-007 / TC-043
   * @param {number} deltaMs
   */
  function step(deltaMs) {
    if (
      canvasWidth <= 0 ||
      canvasHeight <= 0 ||
      dots.length === 0 ||
      typeof deltaMs !== "number" ||
      !Number.isFinite(deltaMs) ||
      deltaMs <= 0
    ) {
      return;
    }

    const dtSec = deltaMs / 1000;
    for (let i = 0; i < dots.length; i += 1) {
      const dot = dots[i];
      dot.x += Math.cos(dot.angleRad) * dot.speedPxPerSec * dtSec;
      dot.y += Math.sin(dot.angleRad) * dot.speedPxPerSec * dtSec;

      // 画面外へ到達したら中央から新たな角度・速度で再スポーンして永続飛散を保つ
      if (dot.x < 0 || dot.x > canvasWidth || dot.y < 0 || dot.y > canvasHeight) {
        dots[i] = spawnDotAtCenter();
      }
    }
  }

  /**
   * 関数名：draw
   * 戻り値：{void}
   * 引数：{CanvasRenderingContext2D | null} ctx - 描画先 2D コンテキスト
   * 関数の概要：キャンバスをクリアし、白色一色（#FFFFFF）の円形ドット群を描画する。
   * 対応機能ID（トレーサビリティ）：UNIT-007 / REQ-007 / TC-043, TC-047
   * @param {CanvasRenderingContext2D | null} ctx
   */
  function draw(ctx) {
    if (!ctx || canvasWidth <= 0 || canvasHeight <= 0) {
      return;
    }

    if (typeof ctx.clearRect === "function") {
      ctx.clearRect(0, 0, canvasWidth, canvasHeight);
    }

    ctx.fillStyle = resolvedColor;
    for (const dot of dots) {
      if (typeof ctx.beginPath === "function" && typeof ctx.arc === "function" && typeof ctx.fill === "function") {
        ctx.beginPath();
        ctx.arc(dot.x, dot.y, ENDING_CONFIG.DOT_RADIUS_PX, 0, Math.PI * 2);
        ctx.fill();
      } else if (typeof ctx.fillRect === "function") {
        const size = ENDING_CONFIG.DOT_RADIUS_PX * 2;
        ctx.fillRect(dot.x - ENDING_CONFIG.DOT_RADIUS_PX, dot.y - ENDING_CONFIG.DOT_RADIUS_PX, size, size);
      }
    }
  }

  /**
   * 関数名：getSnapshot
   * 戻り値：{Readonly<{color: string, count: number, dots: ReadonlyArray<Readonly<Object>>}>} 終了演出診断スナップショット
   * 引数：なし
   * 関数の概要：SW205 表6 ending スキーマに準拠した読み取り専用のドット飛散スナップショットを返す。
   * 対応機能ID（トレーサビリティ）：UNIT-007 / REQ-007 / TC-043
   */
  function getSnapshot() {
    return Object.freeze({
      color: resolvedColor,
      count: dots.length,
      dots: Object.freeze(
        dots.map((dot) =>
          Object.freeze({
            x: dot.x,
            y: dot.y,
            angleRad: dot.angleRad,
            speedPxPerSec: dot.speedPxPerSec,
            color: resolvedColor,
          }),
        ),
      ),
    });
  }

  /**
   * 関数名：dispose
   * 戻り値：{void}
   * 引数：なし
   * 関数の概要：保持しているドット配列とキャンバス寸法を解放する。
   * 対応機能ID（トレーサビリティ）：UNIT-007
   */
  function dispose() {
    canvasWidth = 0;
    canvasHeight = 0;
    dots = [];
  }

  return Object.freeze({
    init,
    step,
    draw,
    getSnapshot,
    dispose,
  });
}
