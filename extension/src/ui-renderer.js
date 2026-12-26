/**
 * ファイル名：extension/src/ui-renderer.js
 * バージョン番号：5.0.0
 * 作成日：2026-12-26
 * プログラマ名：Haru (DADA Programmer)
 * ファイルの概要：状態スナップショットに基づき、オープニング第1〜第5シーン、設定画面、カウントダウン（青点灯/赤点滅/消灯）、および終了演出 Canvas・EXIT ボタンを DOM へ描画するレンダラー。
 * 対応機能ID（トレーサビリティ）：UNIT-009 / REQ-001, REQ-002, REQ-003, REQ-004, REQ-005, REQ-006, REQ-007 / TC-001〜TC-008, TC-014, TC-015, TC-020, TC-021, TC-023, TC-024, TC-030, TC-035, TC-036, TC-042, TC-044, TC-045, TC-047
 */

import { APP_STATES, TIMER_CONFIG } from "./constants.js";

/** SW205 表5 に定義された必須 16 data-testid と返却オブジェクトキーの対応表 */
const REQUIRED_ELEMENT_MAP = Object.freeze([
  ["appRoot", "app-root"],
  ["sceneContainer", "scene-container"],
  ["sceneTitle", "scene-title"],
  ["sceneJaText", "scene-ja-text"],
  ["sceneEnText", "scene-en-text"],
  ["sceneImage", "scene-image"],
  ["btnBack", "btn-back"],
  ["btnNext", "btn-next"],
  ["scene5Stage", "scene5-stage"],
  ["beaconLamp", "beacon-lamp"],
  ["timerDisplay", "timer-display"],
  ["btnPlus", "btn-plus"],
  ["btnMinus", "btn-minus"],
  ["btnStart", "btn-start"],
  ["endingCanvas", "ending-canvas"],
  ["btnExit", "btn-exit"],
]);

/** 第5シーン拡大開始時の最小スケール倍率 */
const SCENE5_MIN_SCALE = 0.2;

/**
 * 関数名：queryRequiredElement
 * 戻り値：{HTMLElement} 取得された必須 DOM 要素
 * 引数：{Document} rootDocument - 対象ドキュメント
 * 引数：{string} testId - SW205 表5 の data-testid 値
 * 関数の概要：data-testid または同名の id から必須 DOM 要素を取得し、欠損時は初期化エラーとして Error を送出する。
 * 対応機能ID（トレーサビリティ）：UNIT-009
 * @param {Document} rootDocument
 * @param {string} testId
 */
function queryRequiredElement(rootDocument, testId) {
  let element = null;
  if (typeof rootDocument.querySelector === "function") {
    element = rootDocument.querySelector(`[data-testid="${testId}"]`);
  }
  if (!element && typeof rootDocument.getElementById === "function") {
    element = rootDocument.getElementById(testId);
  }
  if (!element) {
    throw new Error(`Required DOM element missing: ${testId}`);
  }
  return element;
}

/**
 * 関数名：renderParagraphLines
 * 戻り値：{void}
 * 引数：{Document} rootDocument - 要素生成元の Document
 * 引数：{HTMLElement} container - 行要素の描画先コンテナ
 * 引数：{ReadonlyArray<string>} lines - 描画する文字列配列
 * 関数の概要：指定された文字列配列を 1行ずつ p 要素として描画し、全角読点直後の半角空白等を含む原文をそのまま保持する。
 * 対応機能ID（トレーサビリティ）：UNIT-009 / REQ-001 / TC-001〜TC-004
 * @param {Document} rootDocument
 * @param {HTMLElement} container
 * @param {ReadonlyArray<string>} lines
 */
function renderParagraphLines(rootDocument, container, lines) {
  // 既存子要素をクリアしてから行単位の <p> 要素を追加する
  container.textContent = "";
  for (const line of lines) {
    const p = rootDocument.createElement("p");
    p.textContent = line;
    container.appendChild(p);
  }
}

/**
 * 関数名：createUiRenderer
 * 戻り値：{Readonly<{render: (snapshot: Readonly<Object>, sceneData?: Readonly<Object> | null) => void, getElements: () => Readonly<Object>, resizeCanvas: (width: number, height: number) => void}>} UI レンダラーインスタンス
 * 引数：{Document} rootDocument - 描画対象ドキュメント
 * 関数の概要：SW205 表5 の全16要素を初期化時に検証・捕捉し、全10状態に応じた DOM 表示切替・第5シーン拡大・ビーコン発光切替・Canvas リサイズを実行する。
 * 対応機能ID（トレーサビリティ）：UNIT-009 / REQ-001, REQ-002, REQ-003, REQ-004, REQ-005, REQ-006, REQ-007
 * @param {Document} rootDocument
 */
export function createUiRenderer(rootDocument) {
  if (!rootDocument) {
    throw new Error("rootDocument is required");
  }

  // 表5の全16要素およびステージラッパー要素を取得する
  const rawElements = {};
  for (const [propKey, testId] of REQUIRED_ELEMENT_MAP) {
    rawElements[propKey] = queryRequiredElement(rootDocument, testId);
  }
  const elements = Object.freeze(rawElements);

  const timerStage =
    (typeof rootDocument.getElementById === "function" ? rootDocument.getElementById("timer-stage") : null) ??
    elements.timerDisplay.parentElement;
  const endingStage =
    (typeof rootDocument.getElementById === "function" ? rootDocument.getElementById("ending-stage") : null) ??
    elements.endingCanvas.parentElement;
  const beaconBlueImg =
    typeof elements.beaconLamp.querySelector === "function"
      ? elements.beaconLamp.querySelector(".beacon-lamp__blue-img")
      : null;
  const beaconDome =
    typeof elements.beaconLamp.querySelector === "function"
      ? elements.beaconLamp.querySelector(".beacon-lamp__dome")
      : null;

  /** 前回描画したシーン番号・画像パスを記憶し、不要な DOM 再構築と画像点滅を防ぐ */
  let lastRenderedSceneNumber = null;

  /**
   * 関数名：updateBeaconAppearance
   * 戻り値：{void}
   * 引数：{Readonly<Object>} snapshot - UNIT-005 状態スナップショット
   * 関数の概要：ビーコンランプの青点灯・赤点灯・赤消灯・消灯の表示クラス、属性、および内部画像/ドーム表示を更新する。
   * 対応機能ID（トレーサビリティ）：UNIT-009 / REQ-004, REQ-005 / TC-024, TC-026, TC-028, TC-030
   * @param {Readonly<Object>} snapshot
   */
  function updateBeaconAppearance(snapshot) {
    const isBlueOn = snapshot.beaconMode === "blue_on";
    const isRedOn = snapshot.beaconMode === "red_blink" && snapshot.blinkPhase === "red_on";
    const isRedOff = snapshot.beaconMode === "red_blink" && snapshot.blinkPhase === "red_off";
    const isOff = snapshot.beaconMode === "off" || (!isBlueOn && !isRedOn && !isRedOff);

    elements.beaconLamp.dataset.beaconMode = snapshot.beaconMode;
    elements.beaconLamp.dataset.blinkPhase = snapshot.blinkPhase;

    if (elements.beaconLamp.classList) {
      elements.beaconLamp.classList.toggle("is-blue-on", isBlueOn);
      elements.beaconLamp.classList.toggle("is-red-on", isRedOn);
      elements.beaconLamp.classList.toggle("is-red-off", isRedOff);
      elements.beaconLamp.classList.toggle("is-off", isOff);
    }

    if (beaconBlueImg) {
      beaconBlueImg.hidden = !isBlueOn;
    }
    if (beaconDome) {
      beaconDome.hidden = isBlueOn;
    }
  }

  /**
   * 関数名：renderOpeningTextScene
   * 戻り値：{void}
   * 引数：{Readonly<Object> | null | undefined} sceneData - UNIT-002 シーンデータ
   * 関数の概要：オープニング第1〜第4シーンのタイトル・画像・日英本文（空行区切り維持）・Back/NEXT ボタンを更新する。
   * 対応機能ID（トレーサビリティ）：UNIT-009 / REQ-001, REQ-006 / TC-001〜TC-005
   * @param {Readonly<Object> | null | undefined} sceneData
   */
  function renderOpeningTextScene(sceneData) {
    if (!sceneData) {
      return;
    }

    // 同一シーンでの再描画時は画像・本文の不要な再生成を省略する
    if (lastRenderedSceneNumber !== sceneData.sceneNumber) {
      lastRenderedSceneNumber = sceneData.sceneNumber;

      if (sceneData.title) {
        elements.sceneTitle.hidden = false;
        elements.sceneTitle.textContent = sceneData.title;
      } else {
        elements.sceneTitle.hidden = true;
        elements.sceneTitle.textContent = "";
      }

      if (sceneData.imagePath) {
        elements.sceneImage.hidden = false;
        elements.sceneImage.src = sceneData.imagePath;
        elements.sceneImage.alt = sceneData.imageAlt ?? "";
      } else {
        elements.sceneImage.hidden = true;
        if (typeof elements.sceneImage.removeAttribute === "function") {
          elements.sceneImage.removeAttribute("src");
        } else {
          elements.sceneImage.src = "";
        }
        elements.sceneImage.alt = "";
      }

      renderParagraphLines(rootDocument, elements.sceneJaText, sceneData.jaLines);
      renderParagraphLines(rootDocument, elements.sceneEnText, sceneData.enLines);
    }

    elements.btnBack.hidden = !sceneData.hasBack;
    elements.btnNext.hidden = !sceneData.hasNext;
  }

  /**
   * 関数名：render
   * 戻り値：{void}
   * 引数：{Readonly<Object>} snapshot - UNIT-005 の状態スナップショット
   * 引数：{Readonly<Object> | null} [sceneData=null] - オープニング第1〜第4シーン時のコンテンツデータ
   * 関数の概要：現在の状態に応じて全4領域の可視性、第5シーン5秒拡大倍率、ビーコン発光、ボタン有効/無効、および EXIT 排他表示を反映する。
   * 対応機能ID（トレーサビリティ）：UNIT-009 / REQ-001〜REQ-007
   * @param {Readonly<Object>} snapshot
   * @param {Readonly<Object> | null} [sceneData]
   */
  function render(snapshot, sceneData = null) {
    if (!snapshot) {
      return;
    }

    const { state } = snapshot;
    const isOpeningText =
      state === APP_STATES.OPENING_1 ||
      state === APP_STATES.OPENING_2 ||
      state === APP_STATES.OPENING_3 ||
      state === APP_STATES.OPENING_4;
    const isScene5 = state === APP_STATES.OPENING_5;
    const isTimerStage =
      state === APP_STATES.CONFIG ||
      state === APP_STATES.RUNNING ||
      state === APP_STATES.ENDING_PICON ||
      state === APP_STATES.ENDING_JUWACCHI;
    const isEndingFx = state === APP_STATES.ENDING_FX;

    elements.appRoot.dataset.appState = state;

    // 1. オープニング第1〜第4シーン領域の表示制御
    elements.sceneContainer.hidden = !isOpeningText;
    if (isOpeningText) {
      renderOpeningTextScene(sceneData);
    } else {
      lastRenderedSceneNumber = null;
    }

    // 2. 第5シーン領域（5秒かけて設定画面サイズまで拡大）
    elements.scene5Stage.hidden = !isScene5;
    if (isScene5) {
      if (elements.beaconLamp.parentElement !== elements.scene5Stage) {
        elements.scene5Stage.appendChild(elements.beaconLamp);
      }
      const progress = Math.min(1, Math.max(0, snapshot.scene5ElapsedMs / TIMER_CONFIG.SCENE5_DURATION_MS));
      const scale = SCENE5_MIN_SCALE + (1 - SCENE5_MIN_SCALE) * progress;
      elements.beaconLamp.style.transform = `scale(${scale.toFixed(4)})`;
    }

    // 3. 設定・カウントダウン・終了音声領域の表示制御
    if (timerStage) {
      timerStage.hidden = !isTimerStage;
    }
    if (isTimerStage) {
      if (timerStage && elements.beaconLamp.parentElement !== timerStage) {
        if (typeof timerStage.insertBefore === "function") {
          timerStage.insertBefore(elements.beaconLamp, elements.timerDisplay);
        } else {
          timerStage.appendChild(elements.beaconLamp);
        }
      }
      elements.beaconLamp.style.transform = "scale(1)";
      elements.timerDisplay.textContent = snapshot.displayText;

      // 設定状態のみ＋/−/スタートを有効化し、開始後はすべて無効化する
      const isConfig = state === APP_STATES.CONFIG;
      elements.btnPlus.disabled = !isConfig;
      elements.btnMinus.disabled = !isConfig;
      elements.btnStart.disabled = !isConfig;
      if (typeof elements.btnPlus.setAttribute === "function") {
        elements.btnPlus.setAttribute("aria-disabled", String(!isConfig));
        elements.btnMinus.setAttribute("aria-disabled", String(!isConfig));
        elements.btnStart.setAttribute("aria-disabled", String(!isConfig));
      }
    }

    // 4. ビーコン発光状態（第5シーンおよびタイマー領域でのみ表示）
    elements.beaconLamp.hidden = !(isScene5 || isTimerStage);
    if (isScene5 || isTimerStage) {
      updateBeaconAppearance(snapshot);
    }

    // 5. 終了演出領域および EXIT ボタン（ending_fx のみ表示、他9状態は厳密非表示）
    if (endingStage) {
      endingStage.hidden = !isEndingFx;
    }
    elements.endingCanvas.hidden = !isEndingFx;
    elements.btnExit.hidden = !snapshot.isExitVisible;
    elements.btnExit.disabled = !snapshot.isExitVisible || Boolean(snapshot.exitRequested);
  }

  /**
   * 関数名：getElements
   * 戻り値：{Readonly<Object>} 表5 全16要素の凍結マップ
   * 引数：なし
   * 関数の概要：初期化時に捕捉した全16の主要 UI 要素参照を返す。
   * 対応機能ID（トレーサビリティ）：UNIT-009
   */
  function getElements() {
    return elements;
  }

  /**
   * 関数名：resizeCanvas
   * 戻り値：{void}
   * 引数：{number} width - キャンバス描画幅（px）
   * 引数：{number} height - キャンバス描画高さ（px）
   * 関数の概要：終了演出用キャンバスの解像度を現在の実表示寸法に合わせて更新する（同値時は再設定によるクリアを回避）。
   * 対応機能ID（トレーサビリティ）：UNIT-009 / REQ-007 / TC-043, TC-047
   * @param {number} width
   * @param {number} height
   */
  function resizeCanvas(width, height) {
    if (typeof width !== "number" || typeof height !== "number" || !Number.isFinite(width) || !Number.isFinite(height)) {
      return;
    }
    const targetWidth = Math.max(1, Math.floor(width));
    const targetHeight = Math.max(1, Math.floor(height));
    if (elements.endingCanvas.width !== targetWidth) {
      elements.endingCanvas.width = targetWidth;
    }
    if (elements.endingCanvas.height !== targetHeight) {
      elements.endingCanvas.height = targetHeight;
    }
  }

  return Object.freeze({
    render,
    getElements,
    resizeCanvas,
  });
}
