/**
 * ファイル名：extension/src/background.js
 * バージョン番号：5.0.0
 * 作成日：2026-12-26
 * プログラマ名：Haru (DADA Programmer)
 * ファイルの概要：MV3 Service Worker 起動時に chrome.action.onClicked と chrome.windows.onRemoved を配線し、UNIT-008 コントローラを globalThis.__cbtWindowController へ公開束縛するモジュール。
 * 対応機能ID（トレーサビリティ）：UNIT-008 / REQ-001, REQ-002, REQ-003, REQ-004, REQ-005, REQ-007 / TC-001, TC-011, TC-022, TC-045
 */

import { createWindowController } from "./window-controller.js";

/**
 * 関数名：registerBackgroundListeners
 * 戻り値：{Readonly<{handleActionClick: () => Promise<Readonly<Object>>, handleWindowRemoved: (windowId: number) => void, getActiveWindowId: () => number | null}>} 生成・登録されたウィンドウコントローラ
 * 引数：{Object} [deps] - Chrome API モックまたは実体群
 * 引数：{Object} [deps.chromeApi] - chrome 互換ルートオブジェクト
 * 引数：{Object} [deps.actionApi] - chrome.action 互換オブジェクト
 * 引数：{Object} [deps.windowsApi] - chrome.windows 互換オブジェクト
 * 引数：{Object} [deps.runtimeApi] - chrome.runtime 互換オブジェクト
 * 引数：{Object} [deps.targetGlobal] - __cbtWindowController 束縛先（既定 globalThis）
 * 関数の概要：UNIT-008 コントローラを生成し、アイコン押下・ウィンドウ閉鎖リスナの登録と globalThis.__cbtWindowController 公開束縛を行う。
 * 対応機能ID（トレーサビリティ）：UNIT-008 / REQ-001 / TC-001, TC-011
 * @param {Object} [deps]
 */
export function registerBackgroundListeners(deps = {}) {
  const chromeApi = deps.chromeApi ?? globalThis.chrome;
  const actionApi = deps.actionApi ?? chromeApi?.action;
  const windowsApi = deps.windowsApi ?? chromeApi?.windows;
  const runtimeApi = deps.runtimeApi ?? chromeApi?.runtime;
  const targetGlobal = deps.targetGlobal ?? globalThis;

  if (!actionApi || !actionApi.onClicked || typeof actionApi.onClicked.addListener !== "function") {
    throw new TypeError("actionApi.onClicked.addListener is required");
  }
  if (!windowsApi || !windowsApi.onRemoved || typeof windowsApi.onRemoved.addListener !== "function") {
    throw new TypeError("windowsApi.onRemoved.addListener is required");
  }

  // UNIT-008 コントローラを生成し、Chrome イベントとテスト観測用グローバルへ束縛する
  const controller = createWindowController({
    windowsApi,
    runtimeApi,
    width: deps.width,
    height: deps.height,
    pagePath: deps.pagePath,
  });

  actionApi.onClicked.addListener(() => controller.handleActionClick());
  windowsApi.onRemoved.addListener((windowId) => controller.handleWindowRemoved(windowId));

  targetGlobal.__cbtWindowController = controller;
  return controller;
}

// Chrome Service Worker 実行環境で読み込まれた場合のみ自動配線を実行する
if (globalThis.chrome?.action?.onClicked && globalThis.chrome?.windows?.onRemoved) {
  registerBackgroundListeners({ chromeApi: globalThis.chrome });
}
