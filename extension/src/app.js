/**
 * ファイル名：extension/src/app.js
 * バージョン番号：5.0.0
 * 作成日：2026-12-26
 * プログラマ名：Haru (DADA Programmer)
 * ファイルの概要：専用ウィンドウ起動時に状態遷移機械・長押し制御・音声制御・終了ドット飛散・DOM描画を統合配線し、rAF 駆動ループ、window.__CBT_STATE__ 読み取り専用凍結ゲッター、および pagehide/beforeunload 後始末を提供するコントローラ。
 * 対応機能ID（トレーサビリティ）：UNIT-010 / REQ-001, REQ-002, REQ-003, REQ-004, REQ-005, REQ-007 / TC-001〜TC-011, TC-014, TC-015, TC-017〜TC-024, TC-026〜TC-030, TC-033, TC-042, TC-044〜TC-047
 */

import { APP_STATES, WINDOW_CONFIG } from "./constants.js";
import { getOpeningScene } from "./opening-content.js";
import { createLongPressController } from "./long-press.js";
import { createAppStateMachine } from "./state-machine.js";
import { createAudioController } from "./audio-controller.js";
import { createEndingDotsRenderer } from "./ending-dots.js";
import { createUiRenderer } from "./ui-renderer.js";

/** 状態IDからオープニングシーン番号（1〜4）への対応表 */
const SCENE_NUMBER_BY_STATE = Object.freeze({
  [APP_STATES.OPENING_1]: 1,
  [APP_STATES.OPENING_2]: 2,
  [APP_STATES.OPENING_3]: 3,
  [APP_STATES.OPENING_4]: 4,
});

/**
 * 関数名：deepFreezeSnapshot
 * 戻り値：{T} 再帰的に凍結されたオブジェクト
 * 引数：{T} target - 凍結対象
 * 関数の概要：診断スナップショットを深い Object.freeze で不変化し、外部からの改変を防止する。
 * 対応機能ID（トレーサビリティ）：UNIT-010
 * @template T
 * @param {T} target
 * @returns {T}
 */
function deepFreezeSnapshot(target) {
  if (target === null || typeof target !== "object") {
    return target;
  }
  if (!Object.isFrozen(target)) {
    for (const key of Object.keys(target)) {
      deepFreezeSnapshot(target[key]);
    }
    Object.freeze(target);
  }
  return target;
}

/**
 * 関数名：bootstrapApp
 * 戻り値：{Readonly<{dispose: () => void, getDiagnosticState: () => Readonly<Object>}>} アプリケーション制御ハンドル
 * 引数：{Object} [deps] - ブラウザ実体またはテストモック依存
 * 引数：{Document} [deps.document] - 対象ドキュメント
 * 引数：{Window} [deps.window] - 対象ウィンドウ
 * 引数：{Object} [deps.audioControllerDeps] - createAudioController へ渡す依存設定
 * 引数：{Object} [deps.audioController] - テスト用の音声コントローラ直接注入
 * 引数：{(cb: FrameRequestCallback) => number} [deps.requestAnimationFrameFn] - アニメーションフレーム登録関数
 * 引数：{(id: number) => void} [deps.cancelAnimationFrameFn] - アニメーションフレーム解除関数
 * 引数：{() => number} [deps.nowFn] - 現在時刻（ミリ秒）取得関数
 * 引数：{Object} [deps.endingDotsOptions] - createEndingDotsRenderer へのオプション
 * 関数の概要：UNIT-001〜UNIT-009 を統合配線し、全画面操作・音声・rAF ループ・読み取り専用診断スナップショット・終了後始末を起動する。
 * 対応機能ID（トレーサビリティ）：UNIT-010 / REQ-001〜REQ-005, REQ-007
 * @param {Object} [deps]
 */
export function bootstrapApp(deps = {}) {
  const doc = deps.document ?? globalThis.document;
  const win = deps.window ?? globalThis.window;
  if (!doc) {
    throw new TypeError("deps.document is required");
  }

  const nowFn =
    deps.nowFn ??
    (() => (win?.performance && typeof win.performance.now === "function" ? win.performance.now() : Date.now()));
  const requestAnimationFrameFn =
    deps.requestAnimationFrameFn ??
    (typeof win?.requestAnimationFrame === "function"
      ? win.requestAnimationFrame.bind(win)
      : globalThis.requestAnimationFrame?.bind(globalThis));
  const cancelAnimationFrameFn =
    deps.cancelAnimationFrameFn ??
    (typeof win?.cancelAnimationFrame === "function"
      ? win.cancelAnimationFrame.bind(win)
      : globalThis.cancelAnimationFrame?.bind(globalThis));

  // 下層ユニット（状態遷移機械・音声制御・ドット飛散・DOM描画）を生成する
  const stateMachine = createAppStateMachine();
  const audioController = deps.audioController ?? createAudioController(deps.audioControllerDeps);
  const endingDots = createEndingDotsRenderer(deps.endingDotsOptions);
  const uiRenderer = createUiRenderer(doc);
  const elements = uiRenderer.getElements();

  /** 駆動ループ・終了制御用内部状態 */
  let disposed = false;
  let rafId = null;
  let lastFrameTimeMs = null;
  let endingCanvasInitialized = false;
  let windowCloseTriggered = false;

  /**
   * 関数名：renderCurrent
   * 戻り値：{Readonly<Object>} 描画に用いた最新タイマースナップショット
   * 引数：なし
   * 関数の概要：現在状態に対応するオープニングコンテンツを取得し、UI レンダラーへ最新状態を描画させる。
   * 対応機能ID（トレーサビリティ）：UNIT-010
   */
  function renderCurrent() {
    const snapshot = stateMachine.getSnapshot();
    const sceneNumber = SCENE_NUMBER_BY_STATE[snapshot.state];
    const sceneData = sceneNumber ? getOpeningScene(sceneNumber) : null;
    uiRenderer.render(snapshot, sceneData);
    return snapshot;
  }

  /**
   * 関数名：initializeEndingCanvas
   * 戻り値：{void}
   * 引数：なし
   * 関数の概要：終了演出キャンバスを実表示寸法に合わせてリサイズし、白色ドット群を初期化する。
   * 対応機能ID（トレーサビリティ）：UNIT-010 / REQ-007 / TC-042, TC-043
   */
  function initializeEndingCanvas() {
    const width = elements.endingCanvas.clientWidth || elements.endingCanvas.width || WINDOW_CONFIG.MIN_VIEWPORT_WIDTH;
    const height = elements.endingCanvas.clientHeight || elements.endingCanvas.height || 480;
    uiRenderer.resizeCanvas(width, height);
    endingDots.init(width, height);
    endingCanvasInitialized = true;

    const ctx = typeof elements.endingCanvas.getContext === "function" ? elements.endingCanvas.getContext("2d") : null;
    endingDots.draw(ctx);
  }

  /**
   * 関数名：dispatchEvents
   * 戻り値：{void}
   * 引数：{ReadonlyArray<Object>} events - UNIT-005 が発行した離散イベント配列
   * 関数の概要：UNLOCK_AUDIO・PLAY_BGM・STOP_BGM・PLAY_PICON・BEGIN_ENDING_AUDIO・CLOSE_WINDOW を下層ユニットへ順番に配信する。
   * 対応機能ID（トレーサビリティ）：UNIT-010 / REQ-001, REQ-004, REQ-005, REQ-007
   * @param {ReadonlyArray<Object>} events
   */
  function dispatchEvents(events) {
    if (!Array.isArray(events) || events.length === 0 || disposed) {
      return;
    }

    for (const ev of events) {
      if (!ev || disposed) {
        continue;
      }

      if (ev.type === "UNLOCK_AUDIO") {
        // ユーザージェスチャ内で同期的に AudioContext 生成・resume を開始する
        audioController.unlock();
      } else if (ev.type === "PLAY_BGM") {
        Promise.resolve(audioController.playBgm(ev.bgmKey)).catch(() => {
          // 音声コントローラ側でフォールバック処理済みのため例外抑止
        });
      } else if (ev.type === "STOP_BGM") {
        audioController.stopBgm();
      } else if (ev.type === "PLAY_PICON") {
        audioController.playPicon("red_off");
      } else if (ev.type === "BEGIN_ENDING_AUDIO") {
        // 終了ピコン（ending_picon）→ジュワッチ再生を順次起動し、cancelled:true 時は ending_fx へ遷移しない
        Promise.resolve(
          audioController.playEndingSequence(() => {
            if (disposed) {
              return;
            }
            stateMachine.startEndingJuwacchi();
            renderCurrent();
          }),
        )
          .then((outcome) => {
            if (disposed || outcome?.cancelled) {
              return;
            }
            stateMachine.finishEndingAudio();
            renderCurrent();
            initializeEndingCanvas();
          })
          .catch(() => {
            if (!disposed) {
              stateMachine.finishEndingAudio();
              renderCurrent();
              initializeEndingCanvas();
            }
          });
      } else if (ev.type === "CLOSE_WINDOW") {
        if (!windowCloseTriggered) {
          windowCloseTriggered = true;
          dispose();
          if (win && typeof win.close === "function") {
            win.close();
          }
        }
      }
    }
  }

  // 長押しコントローラを生成する（境界到達時は false を返して自動停止させる）
  const longPress = createLongPressController({
    isEnabled: () => !disposed && stateMachine.getSnapshot().state === APP_STATES.CONFIG,
    setTimeoutFn: deps.setTimeoutFn,
    clearTimeoutFn: deps.clearTimeoutFn,
    setIntervalFn: deps.setIntervalFn,
    clearIntervalFn: deps.clearIntervalFn,
    onStep: (direction) => {
      if (disposed) {
        return false;
      }
      const beforeMs = stateMachine.getSnapshot().settingMs;
      const res = stateMachine.adjustSetting(direction);
      dispatchEvents(res.events);
      renderCurrent();
      return res.snapshot.settingMs !== beforeMs;
    },
  });

  /**
   * 関数名：handleNextClick
   * 戻り値：{void}
   * 引数：なし
   * 関数の概要：オープニング NEXT ボタン押下時に次シーンへ遷移し、第1シーン時は同期 unlock 直後に BGM を開始する。
   * 対応機能ID（トレーサビリティ）：UNIT-010 / REQ-001 / TC-002〜TC-006, TC-010
   */
  function handleNextClick() {
    if (disposed) {
      return;
    }
    const res = stateMachine.next();
    dispatchEvents(res.events);
    renderCurrent();
  }

  /**
   * 関数名：handleBackClick
   * 戻り値：{void}
   * 引数：なし
   * 関数の概要：オープニング Back ボタン押下時に前シーンへ戻り、BGM を切り替える。
   * 対応機能ID（トレーサビリティ）：UNIT-010 / REQ-001 / TC-005
   */
  function handleBackClick() {
    if (disposed) {
      return;
    }
    const res = stateMachine.back();
    dispatchEvents(res.events);
    renderCurrent();
  }

  /**
   * 関数名：handleScene5Click
   * 戻り値：{void}
   * 引数：なし
   * 関数の概要：第5シーン拡大再生中の画面クリックで設定画面へスキップする。
   * 対応機能ID（トレーサビリティ）：UNIT-010 / REQ-001 / TC-007
   */
  function handleScene5Click() {
    if (disposed) {
      return;
    }
    const res = stateMachine.skipScene5();
    dispatchEvents(res.events);
    renderCurrent();
  }

  /**
   * 関数名：handleStartClick
   * 戻り値：{void}
   * 引数：なし
   * 関数の概要：スタートボタン押下でカウントダウンを開始する。
   * 対応機能ID（トレーサビリティ）：UNIT-010 / REQ-003, REQ-004 / TC-020, TC-028
   */
  function handleStartClick() {
    if (disposed) {
      return;
    }
    const res = stateMachine.startCountdown();
    dispatchEvents(res.events);
    renderCurrent();
  }

  /**
   * 関数名：handleExitClick
   * 戻り値：{void}
   * 引数：なし
   * 関数の概要：EXIT ボタン押下時に終了要求を発行し、連打時でも window.close() を 1回だけ実行する。
   * 対応機能ID（トレーサビリティ）：UNIT-010 / REQ-007 / TC-044, TC-045
   */
  function handleExitClick() {
    if (disposed) {
      return;
    }
    const res = stateMachine.requestExit();
    dispatchEvents(res.events);
    if (!disposed) {
      renderCurrent();
    }
  }

  /**
   * 関数名：createPointerDownHandler
   * 戻り値：{(event: PointerEvent) => void} ポインタ押下ハンドラ
   * 引数：{1 | -1} direction - 加算(+1)または減算(-1)方向
   * 関数の概要：主ポインタボタン押下時に長押し制御を開始する。
   * 対応機能ID（トレーサビリティ）：UNIT-010 / REQ-002 / TC-015, TC-017, TC-018
   * @param {1 | -1} direction
   */
  function createPointerDownHandler(direction) {
    return (event) => {
      if (disposed || (typeof event?.button === "number" && event.button !== 0)) {
        return;
      }
      longPress.pressStart(direction);
    };
  }

  const handlePlusDown = createPointerDownHandler(1);
  const handleMinusDown = createPointerDownHandler(-1);
  const handlePointerUp = () => longPress.pressEnd();
  const handlePointerCancel = () => longPress.pressCancel();

  /**
   * 関数名：handleWindowResize
   * 戻り値：{void}
   * 引数：なし
   * 関数の概要：終了演出表示中のリサイズ時にキャンバス寸法とドット座標系を再初期化する。
   * 対応機能ID（トレーサビリティ）：UNIT-010 / REQ-007
   */
  function handleWindowResize() {
    if (disposed || stateMachine.getSnapshot().state !== APP_STATES.ENDING_FX) {
      return;
    }
    initializeEndingCanvas();
  }

  /**
   * 関数名：handlePageUnload
   * 戻り値：{void}
   * 引数：なし
   * 関数の概要：pagehide / beforeunload 発火時に音声・タイマー・アニメーションループをすべて停止・解放する。
   * 対応機能ID（トレーサビリティ）：UNIT-010 / REQ-001, REQ-002, REQ-003, REQ-004, REQ-005, REQ-007
   */
  function handlePageUnload() {
    dispose();
  }

  /**
   * 関数名：onAnimationFrame
   * 戻り値：{void}
   * 引数：{number} [frameTimeMs] - rAF から渡されるタイムスタンプ
   * 関数の概要：実経過時間を算出して第5シーン・カウントダウン・終了ドット飛散を更新・描画する。
   * 対応機能ID（トレーサビリティ）：UNIT-010 / REQ-001, REQ-004, REQ-007
   * @param {number} [frameTimeMs]
   */
  function onAnimationFrame(frameTimeMs) {
    if (disposed) {
      return;
    }

    const currentMs = typeof frameTimeMs === "number" && Number.isFinite(frameTimeMs) ? frameTimeMs : nowFn();
    const deltaMs = lastFrameTimeMs === null ? 0 : Math.max(0, currentMs - lastFrameTimeMs);
    lastFrameTimeMs = currentMs;

    const currentState = stateMachine.getSnapshot().state;
    if (currentState === APP_STATES.OPENING_5 || currentState === APP_STATES.RUNNING) {
      const res = stateMachine.tick(deltaMs);
      dispatchEvents(res.events);
      renderCurrent();
    } else if (currentState === APP_STATES.ENDING_FX) {
      if (!endingCanvasInitialized) {
        initializeEndingCanvas();
      }
      endingDots.step(deltaMs);
      const ctx = typeof elements.endingCanvas.getContext === "function" ? elements.endingCanvas.getContext("2d") : null;
      endingDots.draw(ctx);
    }

    if (!disposed && typeof requestAnimationFrameFn === "function") {
      rafId = requestAnimationFrameFn(onAnimationFrame);
    }
  }

  /**
   * 関数名：getDiagnosticState
   * 戻り値：{Readonly<{timer: Readonly<Object>, audio: Readonly<Object>, ending: Readonly<Object> | null}>} SW205 表6 準拠の読み取り専用凍結スナップショット
   * 引数：なし
   * 関数の概要：現在のタイマー・音声・終了演出状態を収集し、深い Object.freeze を施した診断スナップショットを返す。
   * 対応機能ID（トレーサビリティ）：UNIT-010 / SW205 第6章 表6
   */
  function getDiagnosticState() {
    const timer = stateMachine.getSnapshot();
    const audio = audioController.getAudioState();
    const ending = timer.state === APP_STATES.ENDING_FX ? endingDots.getSnapshot() : null;
    return deepFreezeSnapshot({
      timer,
      audio,
      ending,
    });
  }

  /**
   * 関数名：dispose
   * 戻り値：{void}
   * 引数：なし
   * 関数の概要：イベントリスナ、長押しタイマー、音声再生、rAF ループ、終了ドット状態をすべて安全に解放する。
   * 対応機能ID（トレーサビリティ）：UNIT-010 / REQ-001〜REQ-005, REQ-007
   */
  function dispose() {
    if (disposed) {
      return;
    }
    disposed = true;

    // 1. アニメーションフレームを解除する
    if (rafId !== null && typeof cancelAnimationFrameFn === "function") {
      cancelAnimationFrameFn(rafId);
      rafId = null;
    }

    // 2. 長押しタイマー・全音声・ドット配列を即時停止・解放する
    longPress.dispose();
    audioController.stopAll();
    endingDots.dispose();

    // 3. DOM およびウィンドウのイベントリスナを解除する
    elements.btnNext.removeEventListener("click", handleNextClick);
    elements.btnBack.removeEventListener("click", handleBackClick);
    elements.scene5Stage.removeEventListener("click", handleScene5Click);
    elements.btnStart.removeEventListener("click", handleStartClick);
    elements.btnExit.removeEventListener("click", handleExitClick);

    elements.btnPlus.removeEventListener("pointerdown", handlePlusDown);
    elements.btnPlus.removeEventListener("pointerup", handlePointerUp);
    elements.btnPlus.removeEventListener("pointercancel", handlePointerCancel);
    elements.btnPlus.removeEventListener("pointerleave", handlePointerCancel);

    elements.btnMinus.removeEventListener("pointerdown", handleMinusDown);
    elements.btnMinus.removeEventListener("pointerup", handlePointerUp);
    elements.btnMinus.removeEventListener("pointercancel", handlePointerCancel);
    elements.btnMinus.removeEventListener("pointerleave", handlePointerCancel);

    if (win && typeof win.removeEventListener === "function") {
      win.removeEventListener("blur", handlePointerCancel);
      win.removeEventListener("resize", handleWindowResize);
      win.removeEventListener("pagehide", handlePageUnload);
      win.removeEventListener("beforeunload", handlePageUnload);
    }
  }

  // イベントリスナを登録する
  elements.btnNext.addEventListener("click", handleNextClick);
  elements.btnBack.addEventListener("click", handleBackClick);
  elements.scene5Stage.addEventListener("click", handleScene5Click);
  elements.btnStart.addEventListener("click", handleStartClick);
  elements.btnExit.addEventListener("click", handleExitClick);

  elements.btnPlus.addEventListener("pointerdown", handlePlusDown);
  elements.btnPlus.addEventListener("pointerup", handlePointerUp);
  elements.btnPlus.addEventListener("pointercancel", handlePointerCancel);
  elements.btnPlus.addEventListener("pointerleave", handlePointerCancel);

  elements.btnMinus.addEventListener("pointerdown", handleMinusDown);
  elements.btnMinus.addEventListener("pointerup", handlePointerUp);
  elements.btnMinus.addEventListener("pointercancel", handlePointerCancel);
  elements.btnMinus.addEventListener("pointerleave", handlePointerCancel);

  if (win && typeof win.addEventListener === "function") {
    win.addEventListener("blur", handlePointerCancel);
    win.addEventListener("resize", handleWindowResize);
    win.addEventListener("pagehide", handlePageUnload);
    win.addEventListener("beforeunload", handlePageUnload);
  }

  // window.__CBT_STATE__ を読み取り専用ゲッターとして公開する（SW205 表6）
  if (win && typeof Object.defineProperty === "function") {
    Object.defineProperty(win, "__CBT_STATE__", {
      configurable: true,
      enumerable: true,
      get: getDiagnosticState,
    });
  }

  // 初期状態（opening_1）を描画し、BGM 先読み（無音・非 unlock）および rAF 駆動ループを開始する
  renderCurrent();
  if (typeof audioController.preloadBgm === "function") {
    Promise.resolve(audioController.preloadBgm()).catch(() => {
      // 先読み失敗時は playBgm 時に診断記録・フォールバックする
    });
  }
  lastFrameTimeMs = nowFn();
  if (typeof requestAnimationFrameFn === "function") {
    rafId = requestAnimationFrameFn(onAnimationFrame);
  }

  return Object.freeze({
    dispose,
    getDiagnosticState,
  });
}

// ブラウザの専用ウィンドウコンテキストで読み込まれた場合のみ自動起動する
if (typeof globalThis.document !== "undefined" && typeof globalThis.window !== "undefined") {
  const doc = globalThis.document;
  if (doc.readyState === "loading") {
    doc.addEventListener("DOMContentLoaded", () => bootstrapApp(), { once: true });
  } else {
    bootstrapApp();
  }
}
