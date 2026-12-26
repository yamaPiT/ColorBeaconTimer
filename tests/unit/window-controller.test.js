/**
 * ファイル名：tests/unit/window-controller.test.js
 * バージョン番号：5.0.0
 * 作成日：2026-12-26
 * プログラマ名：Haru (DADA Programmer)
 * ファイルの概要：UNIT-008 専用ウィンドウ単一起動(700×720px)・前面化・閉鎖検知・Service Worker リスナ配線および Stage 2 全成果物の禁止語 0件検証を行う単体テスト。
 * 対応機能ID（トレーサビリティ）：UNIT-008 / REQ-001, REQ-002, REQ-003, REQ-004, REQ-005, REQ-006, REQ-007 / TC-001, TC-011, TC-022, TC-035, TC-036, TC-039, TC-045
 */

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { WINDOW_CONFIG } from "../../extension/src/constants.js";
import { createWindowController } from "../../extension/src/window-controller.js";
import { registerBackgroundListeners } from "../../extension/src/background.js";

/** リポジトリルートおよび SW105 正本パス */
const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const SW105_PATH = path.join(REPO_ROOT, "docs/artifacts/SW105_ソフトウェア要求仕様書.md");

/**
 * 関数名：createChromeMock
 * 戻り値：{Object} chrome.action / chrome.windows / chrome.runtime モックと呼出記録
 * 引数：なし
 * 関数の概要：UNIT-008 単体テストおよび background.js リスナ登録検証用のモック環境を生成する。
 * 対応機能ID（トレーサビリティ）：UNIT-008
 */
function createChromeMock() {
  let nextId = 101;
  const openWindows = new Map();
  const createCalls = [];
  const updateCalls = [];
  const clickedListeners = [];
  const removedListeners = [];

  const windowsApi = {
    async create(opts) {
      createCalls.push(opts);
      const win = {
        id: nextId++,
        type: opts.type,
        width: opts.width,
        height: opts.height,
        focused: opts.focused,
        tabs: [{ url: opts.url }],
      };
      openWindows.set(win.id, win);
      return win;
    },
    async get(id) {
      if (!openWindows.has(id)) {
        throw new Error(`Window ${id} not found`);
      }
      return openWindows.get(id);
    },
    async getAll(query) {
      const results = [];
      for (const win of openWindows.values()) {
        if (!query?.windowTypes || query.windowTypes.includes(win.type)) {
          results.push(win);
        }
      }
      return results;
    },
    async update(id, props) {
      updateCalls.push({ id, props });
      const win = openWindows.get(id);
      if (!win) {
        throw new Error(`Window ${id} not found`);
      }
      Object.assign(win, props);
      return win;
    },
    onRemoved: {
      addListener(fn) {
        removedListeners.push(fn);
      },
    },
  };

  const actionApi = {
    onClicked: {
      addListener(fn) {
        clickedListeners.push(fn);
      },
    },
  };

  const runtimeApi = {
    getURL(relativePath) {
      return `chrome-extension://mock-ext-id/${relativePath}`;
    },
  };

  return {
    windowsApi,
    actionApi,
    runtimeApi,
    openWindows,
    createCalls,
    updateCalls,
    clickedListeners,
    removedListeners,
  };
}

/**
 * 関数名：loadForbiddenTermsFromSw105
 * 戻り値：{string[]} SW105 から動的に抽出した禁止語 15語の配列
 * 引数：なし
 * 関数の概要：SW105 表1・REQ-006 処理(9)・処理(11) から禁止語 15語をリテラル直書きなしで抽出する。
 * 対応機能ID（トレーサビリティ）：UNIT-008 / REQ-006
 */
function loadForbiddenTermsFromSw105() {
  const lines = fs.readFileSync(SW105_PATH, "utf8").split(/\r?\n/);
  const extractQuoted = (text) => Array.from(text.matchAll(/「([^」]+)」/g), (m) => m[1]);

  const table1Line = lines.find((line) => line.startsWith("| 禁止名称リスト |"));
  assert.ok(table1Line);
  const names = extractQuoted(table1Line.split("合計8文字列である")[0]);

  const proc9Line = lines.find((line) => line.includes("処理（9）表現規制"));
  assert.ok(proc9Line);
  const twoWords = extractQuoted(proc9Line.split("を書かない")[0]);

  const proc11Line = lines.find((line) => line.includes("処理（11）位置づけと特徴"));
  assert.ok(proc11Line);
  const fiveTerms = extractQuoted(proc11Line.split("を記載しない")[0].split("文書内に")[1]);

  return [...names, ...twoWords, ...fiveTerms];
}

describe("UNIT-008: 専用ウィンドウ単一起動・前面化・閉鎖検知 (TC-001, TC-011, TC-022, TC-045)", () => {
  it("未起動時は 700×720 の popup を 1つ作成し、起動中の再クリックでは focused:true 更新のみ行う", async () => {
    // Arrange (準備): Chrome API モックとウィンドウコントローラを初期化する
    const mock = createChromeMock();
    const controller = createWindowController({
      windowsApi: mock.windowsApi,
      runtimeApi: mock.runtimeApi,
    });

    // Act (実行): アイコンを 2回クリックする
    const firstClick = await controller.handleActionClick();
    const secondClick = await controller.handleActionClick();

    // Assert (検証): 1回目は 700x720 popup 新規作成、2回目は新規作成せず focused:true のみ更新することを確認する
    assert.equal(firstClick.created, true);
    assert.equal(firstClick.windowId, 101);
    assert.equal(mock.createCalls.length, 1);
    assert.deepEqual(mock.createCalls[0], {
      url: "chrome-extension://mock-ext-id/app.html",
      type: "popup",
      width: WINDOW_CONFIG.WIDTH,
      height: WINDOW_CONFIG.HEIGHT,
      focused: true,
    });

    assert.equal(secondClick.created, false);
    assert.equal(secondClick.focused, true);
    assert.equal(secondClick.windowId, 101);
    assert.equal(mock.createCalls.length, 1);
    assert.deepEqual(mock.updateCalls, [{ id: 101, props: { focused: true } }]);
    assert.equal(controller.getActiveWindowId(), 101);
  });

  it("handleWindowRemoved で保持 ID が null に戻り、次回クリックで新規ウィンドウが再起動する", async () => {
    // Arrange (準備): 専用ウィンドウを 1回起動する
    const mock = createChromeMock();
    const controller = createWindowController({
      windowsApi: mock.windowsApi,
      runtimeApi: mock.runtimeApi,
    });
    const first = await controller.handleActionClick();

    // Act (実行): 他ウィンドウ ID の除去通知（無関係）と正規ウィンドウ ID の除去通知を送り、再クリックする
    controller.handleWindowRemoved(999);
    const idAfterOther = controller.getActiveWindowId();
    mock.openWindows.delete(first.windowId);
    controller.handleWindowRemoved(first.windowId);
    const idAfterClose = controller.getActiveWindowId();
    const relaunched = await controller.handleActionClick();

    // Assert (検証): 正規 ID 閉鎖後のみ null へ戻り、再クリックで新規ウィンドウ 102 が開くことを確認する
    assert.equal(idAfterOther, 101);
    assert.equal(idAfterClose, null);
    assert.equal(relaunched.created, true);
    assert.equal(relaunched.windowId, 102);
    assert.equal(mock.createCalls.length, 2);
  });

  it("Service Worker 再起動による保持 ID 消失時も getAll で既存ポップアップを検出して前面化する", async () => {
    // Arrange (準備): 先行ウィンドウが存在する状態のモックに対し、新規コントローラ（保持 ID=null）を生成する
    const mock = createChromeMock();
    const existing = await mock.windowsApi.create({
      url: mock.runtimeApi.getURL("app.html"),
      type: "popup",
      width: 700,
      height: 720,
      focused: false,
    });
    const restartedController = createWindowController({
      windowsApi: mock.windowsApi,
      runtimeApi: mock.runtimeApi,
    });

    // Act (実行): 保持 ID が null の状態でアイコンをクリックする
    const result = await restartedController.handleActionClick();

    // Assert (検証): 新規作成せず既存ウィンドウを前面化し、保持 ID を復元することを確認する
    assert.equal(result.created, false);
    assert.equal(result.windowId, existing.id);
    assert.equal(mock.createCalls.length, 1);
    assert.equal(restartedController.getActiveWindowId(), existing.id);
  });

  it("registerBackgroundListeners は action.onClicked / windows.onRemoved を登録し __cbtWindowController を公開束縛する", async () => {
    // Arrange (準備): Chrome モックと分離用グローバルオブジェクトを用意する
    const mock = createChromeMock();
    const fakeGlobal = {};

    // Act (実行): リスナを登録し、登録された onClicked と onRemoved リスナを発火させる
    const controller = registerBackgroundListeners({
      actionApi: mock.actionApi,
      windowsApi: mock.windowsApi,
      runtimeApi: mock.runtimeApi,
      targetGlobal: fakeGlobal,
    });
    assert.equal(fakeGlobal.__cbtWindowController, controller);
    assert.equal(mock.clickedListeners.length, 1);
    assert.equal(mock.removedListeners.length, 1);

    await mock.clickedListeners[0]();
    const activeId = controller.getActiveWindowId();
    mock.openWindows.delete(activeId);
    mock.removedListeners[0](activeId);

    // Assert (検証): リスナ経由での起動と閉鎖リセットが連動することを確認する
    assert.equal(activeId, 101);
    assert.equal(controller.getActiveWindowId(), null);
  });
});

describe("Stage 2 成果物: 禁止語 15語の動的抽出検査 (TC-035, TC-036, TC-039)", () => {
  it("Stage 2 全ソースコードおよび単体テストに禁止語 15語が 0件である", () => {
    // Arrange (準備): SW105 から禁止語 15語を抽出し、Stage 2 全ファイル一覧を用意する
    const forbiddenTerms = loadForbiddenTermsFromSw105();
    const stage2Files = [
      "extension/src/state-machine.js",
      "extension/src/audio-controller.js",
      "extension/src/ending-dots.js",
      "extension/src/window-controller.js",
      "extension/src/background.js",
      "tests/unit/state-machine.test.js",
      "tests/unit/audio-controller.test.js",
      "tests/unit/ending-dots.test.js",
      "tests/unit/window-controller.test.js",
    ];

    // Act (実行) & Assert (検証): 大文字・小文字区別なしで全ファイルに禁止語が 0件であることを確認する
    assert.equal(forbiddenTerms.length, 15);
    for (const relPath of stage2Files) {
      const contentLower = fs.readFileSync(path.join(REPO_ROOT, relPath), "utf8").toLowerCase();
      for (const term of forbiddenTerms) {
        assert.equal(
          contentLower.includes(term.toLowerCase()),
          false,
          `Forbidden term detected in ${relPath}: ${term}`,
        );
      }
    }
  });
});
