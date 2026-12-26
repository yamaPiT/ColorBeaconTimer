/**
 * ファイル名：extension/src/window-controller.js
 * バージョン番号：5.0.0
 * 作成日：2026-12-26
 * プログラマ名：Haru (DADA Programmer)
 * ファイルの概要：chrome.windows API を用いた 700×720px 専用ポップアップウィンドウの単一インスタンス起動、再クリック前面化、Service Worker 再起動復帰探索、および閉鎖検知を管理するモジュール。
 * 対応機能ID（トレーサビリティ）：UNIT-008 / REQ-001, REQ-002, REQ-003, REQ-004, REQ-005, REQ-007 / TC-001, TC-011, TC-019, TC-022, TC-029, TC-033, TC-045, TC-046
 */

import { WINDOW_CONFIG } from "./constants.js";

/** windowsApi に必須のメソッド一覧（SW205 3.2節規定） */
const REQUIRED_WINDOWS_METHODS = Object.freeze(["create", "get", "getAll", "update", "onRemoved"]);

/**
 * 関数名：createWindowController
 * 戻り値：{Readonly<{handleActionClick: () => Promise<Readonly<Object>>, handleWindowRemoved: (windowId: number) => void, getActiveWindowId: () => number | null}>} ウィンドウ管理コントローラ
 * 引数：{Object} deps - Chrome windows/runtime API およびウィンドウ設定
 * 引数：{Object} deps.windowsApi - chrome.windows 互換 API（create, get, getAll, update, onRemoved）
 * 引数：{Object} [deps.runtimeApi] - chrome.runtime 互換 API（getURL）
 * 引数：{number} [deps.width=700] - ポップアップ外寸幅（px）
 * 引数：{number} [deps.height=720] - ポップアップ外寸高さ（px）
 * 引数：{string} [deps.pagePath="app.html"] - 拡張機能ページの相対パス
 * 関数の概要：専用ウィンドウの単一インスタンス管理と既存ウィンドウ前面化を制御するコントローラを生成する。
 * 対応機能ID（トレーサビリティ）：UNIT-008 / REQ-001, REQ-003, REQ-007
 * @param {Object} deps
 */
export function createWindowController(deps) {
  if (!deps || !deps.windowsApi) {
    throw new TypeError("deps.windowsApi is required");
  }

  // 必須 5メソッドの存在を初期化時に検証する
  for (const methodName of REQUIRED_WINDOWS_METHODS) {
    if (deps.windowsApi[methodName] === undefined || deps.windowsApi[methodName] === null) {
      throw new TypeError(`deps.windowsApi.${methodName} is required`);
    }
  }

  const windowsApi = deps.windowsApi;
  const runtimeApi = deps.runtimeApi ?? null;
  const width = typeof deps.width === "number" && Number.isFinite(deps.width) ? deps.width : WINDOW_CONFIG.WIDTH;
  const height = typeof deps.height === "number" && Number.isFinite(deps.height) ? deps.height : WINDOW_CONFIG.HEIGHT;
  const pagePath = typeof deps.pagePath === "string" && deps.pagePath.length > 0 ? deps.pagePath : WINDOW_CONFIG.PAGE_PATH;

  /** 現在アクティブな専用ウィンドウID（未起動時は null）および多重起動防止ロック */
  let activeWindowId = null;
  let inFlightActionPromise = null;

  /**
   * 関数名：resolveTargetUrl
   * 戻り値：{string} 専用ウィンドウで開く拡張機能ページ URL
   * 引数：なし
   * 関数の概要：runtimeApi.getURL を用いて拡張機能内ページの絶対 URL を解決する。
   * 対応機能ID（トレーサビリティ）：UNIT-008
   */
  function resolveTargetUrl() {
    if (runtimeApi && typeof runtimeApi.getURL === "function") {
      return runtimeApi.getURL(pagePath);
    }
    return pagePath;
  }

  /**
   * 関数名：findExistingPopupWindow
   * 戻り値：{Promise<Object | null>} 既存の ColorBeaconTimer ポップアップウィンドウ、不在時は null
   * 引数：{string} targetUrl - 拡張機能ページ URL
   * 関数の概要：Service Worker 再起動による保持 ID 消失時に備え、popup ウィンドウ一覧から一致 URL を探索する。
   * 対応機能ID（トレーサビリティ）：UNIT-008 / REQ-001 / TC-011
   * @param {string} targetUrl
   */
  async function findExistingPopupWindow(targetUrl) {
    try {
      const popups = await windowsApi.getAll({ populate: true, windowTypes: ["popup"] });
      if (!Array.isArray(popups)) {
        return null;
      }

      for (const win of popups) {
        if (!win || !Array.isArray(win.tabs)) {
          continue;
        }
        const matchesApp = win.tabs.some(
          (tab) => tab && (tab.url === targetUrl || tab.pendingUrl === targetUrl),
        );
        if (matchesApp && win.id !== undefined && win.id !== null) {
          return win;
        }
      }
      return null;
    } catch {
      return null;
    }
  }

  /**
   * 関数名：executeActionClick
   * 戻り値：{Promise<Readonly<{created: boolean, focused: boolean, windowId: number | null}>>} 起動または前面化結果
   * 引数：なし
   * 関数の概要：保持 ID 検査・既存ポップアップ探索・新規作成の順で専用ウィンドウの単一起動または前面化を行う。
   * 対応機能ID（トレーサビリティ）：UNIT-008 / REQ-001 / TC-001, TC-011, TC-022, TC-045
   */
  async function executeActionClick() {
    const targetUrl = resolveTargetUrl();

    // 1. 保持中のウィンドウ ID が生存していれば新規作成せず前面化のみ行う
    if (activeWindowId !== null) {
      try {
        const existing = await windowsApi.get(activeWindowId);
        if (existing && existing.id !== undefined && existing.id !== null) {
          await windowsApi.update(existing.id, { focused: true });
          return Object.freeze({
            created: false,
            focused: true,
            windowId: existing.id,
          });
        }
      } catch {
        // 手動閉鎖等による不整合時は保持 ID を破棄して再探索・新規作成へ進む
        activeWindowId = null;
      }
    }

    // 2. Service Worker 再起動等で保持 ID が null の場合でも、既存ポップアップがあれば前面化する
    const discovered = await findExistingPopupWindow(targetUrl);
    if (discovered) {
      activeWindowId = discovered.id;
      await windowsApi.update(discovered.id, { focused: true });
      return Object.freeze({
        created: false,
        focused: true,
        windowId: discovered.id,
      });
    }

    // 3. 既存ウィンドウが存在しないため 700×720px の専用ポップアップを新規作成する
    const createdWindow = await windowsApi.create({
      url: targetUrl,
      type: "popup",
      width,
      height,
      focused: true,
    });

    activeWindowId = createdWindow && createdWindow.id !== undefined ? createdWindow.id : null;
    return Object.freeze({
      created: true,
      focused: true,
      windowId: activeWindowId,
    });
  }

  /**
   * 関数名：handleActionClick
   * 戻り値：{Promise<Readonly<{created: boolean, focused: boolean, windowId: number | null}>>} 起動または前面化結果
   * 引数：なし
   * 関数の概要：アイコン連続クリック時の競合を直列化しながら専用ウィンドウの起動または前面化を行う。
   * 対応機能ID（トレーサビリティ）：UNIT-008 / REQ-001 / TC-001, TC-011
   */
  function handleActionClick() {
    if (inFlightActionPromise) {
      return inFlightActionPromise;
    }

    inFlightActionPromise = executeActionClick().finally(() => {
      inFlightActionPromise = null;
    });
    return inFlightActionPromise;
  }

  /**
   * 関数名：handleWindowRemoved
   * 戻り値：{void}
   * 引数：{number} windowId - 閉じられたウィンドウの ID
   * 関数の概要：専用ウィンドウが閉じられたことを検知し、保持中の activeWindowId を null へ解放する。
   * 対応機能ID（トレーサビリティ）：UNIT-008 / REQ-001, REQ-002, REQ-003, REQ-004, REQ-005, REQ-007 / TC-011, TC-019, TC-022, TC-029, TC-033, TC-045, TC-046
   * @param {number} windowId
   */
  function handleWindowRemoved(windowId) {
    if (activeWindowId !== null && windowId === activeWindowId) {
      activeWindowId = null;
    }
  }

  /**
   * 関数名：getActiveWindowId
   * 戻り値：{number | null} 現在管理中の専用ウィンドウ ID
   * 引数：なし
   * 関数の概要：現在開いている専用ウィンドウの ID（未起動時は null）を返す。
   * 対応機能ID（トレーサビリティ）：UNIT-008
   */
  function getActiveWindowId() {
    return activeWindowId;
  }

  return Object.freeze({
    handleActionClick,
    handleWindowRemoved,
    getActiveWindowId,
  });
}
