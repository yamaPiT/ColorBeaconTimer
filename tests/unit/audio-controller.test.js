/**
 * ファイル名：tests/unit/audio-controller.test.js
 * バージョン番号：5.0.0
 * 作成日：2026-12-26
 * プログラマ名：Haru (DADA Programmer)
 * ファイルの概要：UNIT-006 Web Audio API 音声制御の unlock 同期開始、playbackGeneration / endingGeneration 無効化、ピコン 50件上限・待機上限・破損フォールバックを検証する単体テスト。
 * 対応機能ID（トレーサビリティ）：UNIT-006 / REQ-001, REQ-004, REQ-005, REQ-007 / TC-002〜TC-006, TC-009〜TC-012, TC-027, TC-030, TC-032, TC-033, TC-046
 */

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { AUDIO_CONFIG } from "../../extension/src/constants.js";
import { createAudioController } from "../../extension/src/audio-controller.js";

/**
 * 関数名：createFakeTimers
 * 戻り値：{Object} 決定論的仮想タイマー（nowFn, setTimeoutFn, clearTimeoutFn, advanceBy, activeCount）
 * 引数：なし
 * 関数の概要：待機上限テスト（500ms / 2000ms / 1500ms）を実時間待機なしで検証するための仮想タイマーを生成する。
 * 対応機能ID（トレーサビリティ）：UNIT-006
 */
function createFakeTimers() {
  let currentMs = 0;
  let nextId = 1;
  const tasks = new Map();

  /**
   * 関数名：setTimeoutFn
   * 戻り値：{number} タイマーID
   * 引数：{Function} fn - 実行コールバック
   * 引数：{number} delay - 遅延ミリ秒
   * 関数の概要：仮想タイムラインに単発タイマーを登録する。
   * 対応機能ID（トレーサビリティ）：UNIT-006
   */
  function setTimeoutFn(fn, delay) {
    const id = nextId++;
    tasks.set(id, { id, fn, runAt: currentMs + delay });
    return id;
  }

  /**
   * 関数名：clearTimeoutFn
   * 戻り値：{void}
   * 引数：{number} id - タイマーID
   * 関数の概要：登録済みの単発タイマーを削除する。
   * 対応機能ID（トレーサビリティ）：UNIT-006
   */
  function clearTimeoutFn(id) {
    tasks.delete(id);
  }

  /**
   * 関数名：flushMicrotasks
   * 戻り値：{Promise<void>} マイクロタスクキュー空転後の Promise
   * 引数：なし
   * 関数の概要：Promise チェーン上の非同期継続がすべてタイマー登録まで進むようマイクロタスクをフラッシュする。
   * 対応機能ID（トレーサビリティ）：UNIT-006
   */
  async function flushMicrotasks() {
    for (let i = 0; i < 25; i += 1) {
      await Promise.resolve();
    }
  }

  /**
   * 関数名：advanceBy
   * 戻り値：{Promise<void>} マイクロタスクを含めて進行完了する Promise
   * 引数：{number} deltaMs - 経過させるミリ秒
   * 関数の概要：時刻を進めて期限到来タイマーを発火させ、マイクロタスクをフラッシュする。
   * 対応機能ID（トレーサビリティ）：UNIT-006
   */
  async function advanceBy(deltaMs) {
    await flushMicrotasks();
    const targetMs = currentMs + deltaMs;
    while (true) {
      let earliest = null;
      for (const task of tasks.values()) {
        if (task.runAt <= targetMs && (earliest === null || task.runAt < earliest.runAt || (task.runAt === earliest.runAt && task.id < earliest.id))) {
          earliest = task;
        }
      }
      if (earliest === null) {
        currentMs = targetMs;
        break;
      }
      currentMs = earliest.runAt;
      tasks.delete(earliest.id);
      earliest.fn();
      await flushMicrotasks();
    }
  }

  return {
    nowFn: () => currentMs,
    setTimeoutFn,
    clearTimeoutFn,
    advanceBy,
    flushMicrotasks,
    activeCount: () => tasks.size,
  };
}

/**
 * 関数名：createMockAudioEnv
 * 戻り値：{Object} AudioContext モックと記録ログ
 * 引数：{Object} [options] - デコード遅延や破損・時間長シミュレーション設定
 * 関数の概要：Web Audio API の GainNode / BufferSourceNode / OscillatorNode を模倣する決定的モックを生成する。
 * 対応機能ID（トレーサビリティ）：UNIT-006
 * @param {Object} [options]
 */
function createMockAudioEnv(options = {}) {
  const createdContexts = [];
  const bufferSources = [];
  const oscillators = [];
  const gains = [];
  let resumeCalls = 0;

  /**
   * 関数名：createAudioParam
   * 戻り値：{Object} AudioParam モック
   * 引数：{number} initialValue - 初期値
   * 関数の概要：setValueAtTime / linearRampToValueAtTime の呼出履歴を記録するモックを返す。
   * 対応機能ID（トレーサビリティ）：UNIT-006
   */
  function createAudioParam(initialValue) {
    const events = [];
    return {
      value: initialValue,
      events,
      setValueAtTime(v, t) {
        this.value = v;
        events.push({ op: "set", v, t });
      },
      linearRampToValueAtTime(v, t) {
        this.value = v;
        events.push({ op: "ramp", v, t });
      },
    };
  }

  /**
   * 関数名：createContext
   * 戻り値：{Object} AudioContext モック
   * 引数：なし
   * 関数の概要：テスト観測用の AudioContext インスタンスを生成する。
   * 対応機能ID（トレーサビリティ）：UNIT-006
   */
  function createContext() {
    const ctx = {
      state: "suspended",
      currentTime: 0,
      destination: { kind: "destination" },
      resume() {
        resumeCalls += 1;
        this.state = "running";
        return Promise.resolve();
      },
      createGain() {
        const gainNode = {
          gain: createAudioParam(1),
          connectedTo: null,
          disconnected: false,
          connect(dest) {
            this.connectedTo = dest;
            return dest;
          },
          disconnect() {
            this.disconnected = true;
          },
        };
        gains.push(gainNode);
        return gainNode;
      },
      createBufferSource() {
        const node = {
          buffer: null,
          loop: false,
          started: false,
          stopped: false,
          disconnected: false,
          onended: null,
          gainNode: null,
          connect(dest) {
            this.gainNode = dest;
            return dest;
          },
          disconnect() {
            this.disconnected = true;
          },
          start() {
            this.started = true;
          },
          stop() {
            this.stopped = true;
          },
          emitEnded() {
            if (typeof this.onended === "function") {
              this.onended();
            }
          },
        };
        bufferSources.push(node);
        return node;
      },
      createOscillator() {
        const osc = {
          type: "sine",
          frequency: createAudioParam(440),
          started: false,
          stopped: false,
          stopAt: null,
          disconnected: false,
          onended: null,
          gainNode: null,
          connect(dest) {
            this.gainNode = dest;
            return dest;
          },
          disconnect() {
            this.disconnected = true;
          },
          start() {
            this.started = true;
          },
          stop(when) {
            this.stopped = true;
            this.stopAt = when;
          },
          emitEnded() {
            if (typeof this.onended === "function") {
              this.onended();
            }
          },
        };
        oscillators.push(osc);
        return osc;
      },
      async decodeAudioData(arrayBuffer) {
        if (options.decodeImpl) {
          return options.decodeImpl(arrayBuffer);
        }
        return { duration: options.defaultDurationSec ?? 0.7 };
      },
    };
    createdContexts.push(ctx);
    return ctx;
  }

  return {
    audioContextFactory: createContext,
    fetchImpl:
      options.fetchImpl ??
      (async (url) => ({
        ok: true,
        status: 200,
        async arrayBuffer() {
          return new ArrayBuffer(16);
        },
        url,
      })),
    createdContexts,
    bufferSources,
    oscillators,
    gains,
    getResumeCalls: () => resumeCalls,
  };
}

describe("UNIT-006: unlock・BGM 切替・playbackGeneration 制御 (TC-002〜TC-006, TC-010, TC-012)", () => {
  it("unlock() は同期的に AudioContext を生成し resume() を開始する", () => {
    // Arrange (準備): 音声モック環境でコントローラを生成する
    const env = createMockAudioEnv();
    const timers = createFakeTimers();
    const ac = createAudioController({
      audioContextFactory: env.audioContextFactory,
      fetchImpl: env.fetchImpl,
      setTimeoutFn: timers.setTimeoutFn,
      clearTimeoutFn: timers.clearTimeoutFn,
      nowFn: timers.nowFn,
    });

    // Act (実行): await なしで同期的に unlock() を呼ぶ
    const ok = ac.unlock();
    const state = ac.getAudioState();

    // Assert (検証): 同期呼出直後にコンテキスト生成・resume開始・unlocked=true となることを確認する
    assert.equal(ok, true);
    assert.equal(env.createdContexts.length, 1);
    assert.equal(env.getResumeCalls(), 1);
    assert.equal(state.unlocked, true);
  });

  it("playBgm 切替時に既存ソースが即時停止され、同時再生数が最大 1本・各規定ゲインで再生される", async () => {
    // Arrange (準備): BGM 3曲の再生環境を用意する
    const env = createMockAudioEnv();
    const timers = createFakeTimers();
    const ac = createAudioController({
      audioContextFactory: env.audioContextFactory,
      fetchImpl: env.fetchImpl,
      setTimeoutFn: timers.setTimeoutFn,
      clearTimeoutFn: timers.clearTimeoutFn,
      nowFn: timers.nowFn,
    });
    ac.unlock();

    // Act (実行): 第2 → 第3 → 第4シーンへ切り替え、最後に stopBgm() を呼ぶ
    await ac.playBgm("gymnopedie1");
    const stateAfter1 = ac.getAudioState();
    await ac.playBgm("cosmicHeartbeat");
    const stateAfter2 = ac.getAudioState();
    await ac.playBgm("spaceAdventureSynth");
    const stateAfter3 = ac.getAudioState();
    ac.stopBgm();
    const stateStopped = ac.getAudioState();

    // Assert (検証): 常に 1本のみ再生・旧ノード停止済み・ゲイン値が AUDIO_CONFIG と一致することを確認する
    assert.equal(stateAfter1.activeBgmKey, "gymnopedie1");
    assert.equal(stateAfter1.activeSourceCount, 1);
    assert.equal(stateAfter2.activeBgmKey, "cosmicHeartbeat");
    assert.equal(stateAfter2.activeSourceCount, 1);
    assert.equal(env.bufferSources[0].stopped, true);
    assert.equal(stateAfter3.activeBgmKey, "spaceAdventureSynth");
    assert.equal(stateAfter3.activeSourceCount, 1);
    assert.equal(env.bufferSources[1].stopped, true);
    assert.equal(env.bufferSources[0].gainNode.gain.value, AUDIO_CONFIG.GAINS.gymnopedie1);
    assert.equal(env.bufferSources[1].gainNode.gain.value, AUDIO_CONFIG.GAINS.cosmicHeartbeat);
    assert.equal(env.bufferSources[2].gainNode.gain.value, AUDIO_CONFIG.GAINS.spaceAdventureSynth);
    assert.equal(stateStopped.activeBgmKey, null);
    assert.equal(stateStopped.activeSourceCount, 0);
    assert.equal(env.bufferSources[2].stopped, true);
  });

  it("非同期デコード中の BGM 連続切替時は playbackGeneration により旧シーン BGM が破棄される (TC-010)", async () => {
    // Arrange (準備): 手動解決可能な fetch を注入して非同期競合を再現する
    const pendingResolvers = new Map();
    const env = createMockAudioEnv({
      fetchImpl: (url) =>
        new Promise((resolve) => {
          pendingResolvers.set(url, () =>
            resolve({
              ok: true,
              status: 200,
              async arrayBuffer() {
                return new ArrayBuffer(8);
              },
            }),
          );
        }),
    });
    const ac = createAudioController({
      audioContextFactory: env.audioContextFactory,
      fetchImpl: env.fetchImpl,
      resolveUrl: (p) => p,
    });

    // Act (実行): 第2シーン再生開始後、完了前に第3シーンへ切り替え、遅れて第2シーン fetch を解決する
    const p1 = ac.playBgm("gymnopedie1");
    const p2 = ac.playBgm("cosmicHeartbeat");
    pendingResolvers.get("assets/audio/cosmic-heartbeat.wav")();
    await p2;
    pendingResolvers.get("assets/audio/gymnopedie1.ogg")();
    const r1 = await p1;
    const state = ac.getAudioState();

    // Assert (検証): 旧シーン結果は破棄され、第3シーンのみ 1本再生されていることを確認する
    assert.equal(r1.started, false);
    assert.equal(env.bufferSources.length, 1);
    assert.equal(state.activeBgmKey, "cosmicHeartbeat");
    assert.equal(state.activeSourceCount, 1);
  });
});

describe("UNIT-006: ピコン合成・診断50件上限・終了音声シーケンス・キャンセル・待機上限 (TC-009, TC-027, TC-030, TC-033, TC-046)", () => {
  it("playPicon は 880Hz/150ms/ピーク0.30 で合成再生し、piconEvents を最大 50件に制限する", () => {
    // Arrange (準備): コントローラを用意する
    const env = createMockAudioEnv();
    const timers = createFakeTimers();
    const ac = createAudioController({
      audioContextFactory: env.audioContextFactory,
      fetchImpl: env.fetchImpl,
      setTimeoutFn: timers.setTimeoutFn,
      clearTimeoutFn: timers.clearTimeoutFn,
      nowFn: timers.nowFn,
    });

    // Act (実行): 55回 playPicon を呼ぶ
    for (let i = 0; i < 55; i += 1) {
      ac.playPicon("red_off");
    }
    const state = ac.getAudioState();
    const firstOsc = env.oscillators[0];

    // Assert (検証): 55回カウントされつつ piconEvents は 50件上限・最新フェーズ記録・880Hz 正弦波であることを確認する
    assert.equal(state.piconPlayCount, 55);
    assert.equal(state.lastPiconPhase, "red_off");
    assert.equal(state.piconEvents.length, 50);
    assert.equal(firstOsc.type, "sine");
    assert.equal(firstOsc.frequency.value, 880);
    assert.equal(firstOsc.stopAt, 0.15);
    assert.equal(firstOsc.gainNode.gain.events[1].v, 0.30);
  });

  it("playEndingSequence はピコン音後にジュワッチをゲイン 0.17 で 1回再生し、onJuwacchiStart を通知して完了する", async () => {
    // Arrange (準備): 仮想タイマーと AudioContext モックで終了シーケンス環境を整える
    const env = createMockAudioEnv({ defaultDurationSec: 0.7 });
    const timers = createFakeTimers();
    const ac = createAudioController({
      audioContextFactory: env.audioContextFactory,
      fetchImpl: env.fetchImpl,
      setTimeoutFn: timers.setTimeoutFn,
      clearTimeoutFn: timers.clearTimeoutFn,
      nowFn: timers.nowFn,
    });
    let juwacchiStartedCalls = 0;

    // Act (実行): playEndingSequence を開始し、150ms でピコン完了させ、続いてジュワッチ onended を発火する
    const seqPromise = ac.playEndingSequence(() => {
      juwacchiStartedCalls += 1;
    });
    await timers.advanceBy(150);
    assert.equal(juwacchiStartedCalls, 1);
    assert.equal(ac.getAudioState().juwacchiState, "playing");
    env.bufferSources[0].emitEnded();
    const outcome = await seqPromise;

    // Assert (検証): 完了値・ジュワッチゲイン 0.17・ピコンフェーズ ending_picon・残タイマー 0件を検証する
    assert.deepEqual(outcome, { completed: true, cancelled: false, error: null });
    assert.equal(env.bufferSources[0].loop, false);
    assert.equal(env.bufferSources[0].gainNode.gain.value, AUDIO_CONFIG.GAINS.juwacchi);
    assert.equal(ac.getAudioState().lastPiconPhase, "ending_picon");
    assert.equal(ac.getAudioState().juwacchiState, "done");
    assert.equal(timers.activeCount(), 0);
  });

  it("stopAll() は endingGeneration を無効化し、onJuwacchiStart 発火を抑止して cancelled:true で resolve する", async () => {
    // Arrange (準備): ジュワッチ読込が未完了のまま待機するモックを用意する
    const env = createMockAudioEnv({
      fetchImpl: () => new Promise(() => {}),
    });
    const timers = createFakeTimers();
    const ac = createAudioController({
      audioContextFactory: env.audioContextFactory,
      fetchImpl: env.fetchImpl,
      setTimeoutFn: timers.setTimeoutFn,
      clearTimeoutFn: timers.clearTimeoutFn,
      nowFn: timers.nowFn,
    });
    let juwacchiStartedCalls = 0;

    // Act (実行): playEndingSequence 開始後、ピコン中に stopAll() を呼ぶ
    const seqPromise = ac.playEndingSequence(() => {
      juwacchiStartedCalls += 1;
    });
    await Promise.resolve();
    ac.stopAll();
    const outcome = await seqPromise;

    // Assert (検証): 即時 cancelled:true で返り、onJuwacchiStart が呼ばれず、ノード・タイマーが解放されることを確認する
    assert.deepEqual(outcome, { completed: false, cancelled: true, error: null });
    assert.equal(juwacchiStartedCalls, 0);
    assert.equal(env.oscillators[0].stopped, true);
    assert.equal(ac.getAudioState().juwacchiState, "cancelled");
    assert.equal(ac.getAudioState().activeSourceCount, 0);
    assert.equal(timers.activeCount(), 0);
  });

  it("ジュワッチ破損・読込タイムアウト(2000ms)・再生タイムアウト時は例外を出さずフォールバックで resolve する", async () => {
    // Arrange (準備): 1) デコード失敗コントローラ、2) 読込ハングコントローラ、3) 再生ハングコントローラを用意する
    const brokenEnv = createMockAudioEnv({
      decodeImpl: async () => {
        throw new Error("corrupt audio");
      },
    });
    const timers = createFakeTimers();
    const brokenAc = createAudioController({
      audioContextFactory: brokenEnv.audioContextFactory,
      fetchImpl: brokenEnv.fetchImpl,
      setTimeoutFn: timers.setTimeoutFn,
      clearTimeoutFn: timers.clearTimeoutFn,
      nowFn: timers.nowFn,
    });

    const hangLoadEnv = createMockAudioEnv({
      fetchImpl: () => new Promise(() => {}),
    });
    const hangLoadAc = createAudioController({
      audioContextFactory: hangLoadEnv.audioContextFactory,
      fetchImpl: hangLoadEnv.fetchImpl,
      setTimeoutFn: timers.setTimeoutFn,
      clearTimeoutFn: timers.clearTimeoutFn,
      nowFn: timers.nowFn,
    });

    const hangPlayEnv = createMockAudioEnv({ defaultDurationSec: 2.0 });
    const hangPlayAc = createAudioController({
      audioContextFactory: hangPlayEnv.audioContextFactory,
      fetchImpl: hangPlayEnv.fetchImpl,
      setTimeoutFn: timers.setTimeoutFn,
      clearTimeoutFn: timers.clearTimeoutFn,
      nowFn: timers.nowFn,
    });

    // Act (実行): 3種類の異常終了シーケンスをそれぞれ完了まで進める
    const brokenPromise = brokenAc.playEndingSequence();
    await timers.advanceBy(150);
    const brokenRes = await brokenPromise;

    const hangLoadPromise = hangLoadAc.playEndingSequence();
    await timers.advanceBy(150);
    await timers.advanceBy(2000);
    const hangLoadRes = await hangLoadPromise;

    const hangPlayPromise = hangPlayAc.playEndingSequence();
    await timers.advanceBy(150);
    // duration=2.0s なので再生待機上限は max(2000+500, 1500) = 2500ms
    await timers.advanceBy(2499);
    assert.equal(hangPlayAc.getAudioState().juwacchiState, "playing");
    await timers.advanceBy(1);
    const hangPlayRes = await hangPlayPromise;

    // Assert (検証): すべて completed:true, cancelled:false, error 非空で安全解決することを検証する
    assert.equal(brokenRes.completed, true);
    assert.equal(brokenRes.cancelled, false);
    assert.match(brokenRes.error, /corrupt audio/);

    assert.equal(hangLoadRes.completed, true);
    assert.equal(hangLoadRes.cancelled, false);
    assert.match(hangLoadRes.error, /timed out after 2000ms/);

    assert.equal(hangPlayRes.completed, true);
    assert.equal(hangPlayRes.cancelled, false);
    assert.match(hangPlayRes.error, /timed out after 2500ms/);
    assert.equal(timers.activeCount(), 0);
  });

  it("preloadBgm は unlock 状態と lastError を汚さずに BGM を先読みデコードし、失敗時はキャッシュしない (BUG-001)", async () => {
    // Arrange (準備): OfflineAudioContext モック（成功ケース・失敗ケース）を用意する
    let offlineDecodeCalls = 0;
    const env = createMockAudioEnv();
    const ac = createAudioController({
      audioContextFactory: env.audioContextFactory,
      offlineAudioContextFactory: () => ({
        async decodeAudioData() {
          offlineDecodeCalls += 1;
          return { duration: 12 };
        },
      }),
      fetchImpl: env.fetchImpl,
    });

    // Act (実行): 先読み後に unlock → playBgm を実行する
    await ac.preloadBgm();
    const stateBeforeUnlock = ac.getAudioState();
    ac.unlock();
    await ac.playBgm("gymnopedie1");

    // Assert (検証): 先読み時は未 unlock・無音・エラー 0件、本再生でキャッシュ再利用される
    assert.equal(offlineDecodeCalls, 3);
    assert.equal(stateBeforeUnlock.unlocked, false);
    assert.equal(stateBeforeUnlock.activeSourceCount, 0);
    assert.equal(stateBeforeUnlock.lastError, null);
    assert.equal(ac.getAudioState().activeBgmKey, "gymnopedie1");

    // Arrange (準備): fetch 失敗時の先読みが lastError を汚さないことを確認する
    const failEnv = createMockAudioEnv({
      fetchImpl: async () => ({ ok: false, status: 404, async arrayBuffer() { return new ArrayBuffer(0); } }),
    });
    const failAc = createAudioController({
      audioContextFactory: failEnv.audioContextFactory,
      offlineAudioContextFactory: () => ({ async decodeAudioData() { return { duration: 1 }; } }),
      fetchImpl: failEnv.fetchImpl,
    });

    // Act & Assert: 先読み失敗時は lastError が null、本再生時のみ lastError が記録される
    await failAc.preloadBgm();
    assert.equal(failAc.getAudioState().lastError, null);
    const playRes = await failAc.playBgm("gymnopedie1");
    assert.equal(playRes.started, false);
    assert.notEqual(failAc.getAudioState().lastError, null);
  });
});
