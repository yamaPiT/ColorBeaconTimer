/**
 * ファイル名：tests/unit/ending-dots.test.js
 * バージョン番号：5.0.0
 * 作成日：2026-12-26
 * プログラマ名：Haru (DADA Programmer)
 * ファイルの概要：UNIT-007 終了演出の白色一色（#FFFFFF）120ドット生成、全4象限360度分布、2種類以上速度、外側放射移動と画面外再スポーンを検証する単体テスト。
 * 対応機能ID（トレーサビリティ）：UNIT-007 / REQ-007 / TC-042, TC-043, TC-046, TC-047
 */

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { ENDING_CONFIG } from "../../extension/src/constants.js";
import { createEndingDotsRenderer } from "../../extension/src/ending-dots.js";

/**
 * 関数名：createSeededRandom
 * 戻り値：{() => number} 決定論的疑似乱数関数（[0, 1)）
 * 引数：{number} [seed=123456789] - 初期シード値
 * 関数の概要：テストの再現性を保つ線形合同法 PRNG を生成する。
 * 対応機能ID（トレーサビリティ）：UNIT-007
 * @param {number} [seed]
 */
function createSeededRandom(seed = 123456789) {
  let state = seed >>> 0;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

describe("UNIT-007: 白色一色 #FFFFFF ドット生成と 360度放射分布 (TC-042, TC-043)", () => {
  it("120個の全ドットが #FFFFFF のみであり、全4象限に分布し 2種類以上の速度を持つ", () => {
    // Arrange (準備): 非 #FFFFFF の誤指定を与えつつ決定論的乱数でレンダラーを生成する
    const renderer = createEndingDotsRenderer({
      color: "#FF0000",
      randomFn: createSeededRandom(42),
    });

    // Act (実行): 640x640 キャンバスで初期化しスナップショットを取得する
    renderer.init(640, 640);
    const snap = renderer.getSnapshot();

    // Assert (検証): 120個・全 #FFFFFF・全4象限分布・速度範囲と多様性を検証する
    assert.equal(snap.color, ENDING_CONFIG.DOT_COLOR);
    assert.equal(snap.count, 120);
    assert.equal(snap.dots.length, 120);

    const quadrants = new Set();
    const speeds = new Set();
    for (const dot of snap.dots) {
      assert.equal(dot.color, "#FFFFFF");
      assert.equal(dot.x, 320);
      assert.equal(dot.y, 320);
      assert.ok(dot.speedPxPerSec >= 60 && dot.speedPxPerSec <= 280);
      speeds.add(dot.speedPxPerSec);

      const deg = ((dot.angleRad * 180) / Math.PI) % 360;
      if (deg < 90) quadrants.add(1);
      else if (deg < 180) quadrants.add(2);
      else if (deg < 270) quadrants.add(3);
      else quadrants.add(4);
    }

    assert.deepEqual([...quadrants].sort(), [1, 2, 3, 4]);
    assert.ok(speeds.size >= 2);
  });

  it("step(deltaMs) で中央から外側へ放射移動し、画面外到達時は中央へ再スポーンして永続飛散する", () => {
    // Arrange (準備): 初期配置から小刻みに進めて中心からの距離変化と再スポーンを観測する
    const renderer = createEndingDotsRenderer({
      randomFn: createSeededRandom(99),
    });
    renderer.init(200, 200);
    const centerX = 100;
    const centerY = 100;

    // Act (実行): 100ms 経過（半径増大）と 5000ms 経過（全ドットが画面外到達→再スポーン）を実行する
    renderer.step(100);
    const after100ms = renderer.getSnapshot();
    renderer.step(5000);
    const afterRespawn = renderer.getSnapshot();

    // Assert (検証): 100ms 後は全ドットが中央から外側へ移動しており、5000ms 後も 120個が中央へ再スポーンして維持される
    for (const dot of after100ms.dots) {
      const dist = Math.hypot(dot.x - centerX, dot.y - centerY);
      assert.ok(dist > 0);
      const expectedDist = (dot.speedPxPerSec * 100) / 1000;
      assert.ok(Math.abs(dist - expectedDist) < 1e-6);
    }

    assert.equal(afterRespawn.count, 120);
    for (const dot of afterRespawn.dots) {
      assert.equal(dot.x, centerX);
      assert.equal(dot.y, centerY);
      assert.equal(dot.color, "#FFFFFF");
    }
  });

  it("draw(ctx) は #FFFFFF のみで描画し、不正サイズ(<=0)や null ctx を安全スキップ・dispose で解放する", () => {
    // Arrange (準備): Canvas 2D コンテキストモックを用意する
    const fillCalls = [];
    const mockCtx = {
      fillStyle: "",
      clearRectCalls: 0,
      clearRect() {
        this.clearRectCalls += 1;
      },
      beginPath() {},
      arc() {},
      fill() {
        fillCalls.push(this.fillStyle);
      },
    };
    const renderer = createEndingDotsRenderer({
      randomFn: createSeededRandom(7),
    });

    // Act (実行): 不正サイズでのスキップ → 正常初期化描画 → dispose 後の再描画確認を行う
    renderer.init(0, 400);
    renderer.draw(mockCtx);
    const skippedCount = fillCalls.length;

    renderer.init(400, 400);
    renderer.draw(null);
    renderer.draw(mockCtx);
    const drawnCount = fillCalls.length;

    renderer.dispose();
    const disposedSnap = renderer.getSnapshot();

    // Assert (検証): 不正サイズスキップ・#FFFFFF 120回描画・dispose 後の空スナップショットを確認する
    assert.equal(skippedCount, 0);
    assert.equal(drawnCount, 120);
    assert.equal(fillCalls.every((c) => c === "#FFFFFF"), true);
    assert.equal(disposedSnap.count, 0);
    assert.equal(disposedSnap.dots.length, 0);
  });
});
