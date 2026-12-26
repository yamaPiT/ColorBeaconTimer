/**
 * ファイル名：extension/src/audio-controller.js
 * バージョン番号：5.0.0
 * 作成日：2026-12-26
 * プログラマ名：Haru (DADA Programmer)
 * ファイルの概要：Web Audio API を用いた BGM 3曲のシームレスループ再生・即時停止・ゲイン調整、880Hz ピコン音合成、ジュワッチ順次再生、および無音フォールバック診断を提供する音声制御モジュール。
 * 対応機能ID（トレーサビリティ）：UNIT-006 / REQ-001, REQ-004, REQ-005, REQ-006, REQ-007 / TC-002〜TC-006, TC-009〜TC-013, TC-027〜TC-030, TC-032, TC-033, TC-041, TC-046
 */

import { ASSET_PATHS, AUDIO_CONFIG } from "./constants.js";

/**
 * BGM キー別のアセットパスと再生ゲイン設定。
 * @type {Readonly<Record<string, Readonly<{path: string, gain: number}>>>}
 */
const BGM_TRACKS = Object.freeze({
  gymnopedie1: Object.freeze({
    path: ASSET_PATHS.AUDIO.gymnopedie1,
    gain: AUDIO_CONFIG.GAINS.gymnopedie1,
  }),
  cosmicHeartbeat: Object.freeze({
    path: ASSET_PATHS.AUDIO.cosmicHeartbeat,
    gain: AUDIO_CONFIG.GAINS.cosmicHeartbeat,
  }),
  spaceAdventureSynth: Object.freeze({
    path: ASSET_PATHS.AUDIO.spaceAdventureSynth,
    gain: AUDIO_CONFIG.GAINS.spaceAdventureSynth,
  }),
});

/** 診断用 piconEvents 配列の最大保持件数 */
const MAX_PICON_EVENTS = 50;

/**
 * 関数名：formatErrorMessage
 * 戻り値：{string} 診断記録用のエラー文字列
 * 引数：{unknown} error - 捕捉された例外または文字列
 * 関数の概要：捕捉された例外オブジェクトを安全な人間可読文字列へ変換する。
 * 対応機能ID（トレーサビリティ）：UNIT-006
 * @param {unknown} error
 * @returns {string}
 */
function formatErrorMessage(error) {
  if (error instanceof Error) {
    return error.message || error.name;
  }
  return String(error ?? "Unknown audio error");
}

/**
 * 関数名：createAudioController
 * 戻り値：{Readonly<{unlock: () => boolean, playBgm: (bgmKey: string) => Promise<Object>, stopBgm: () => void, playPicon: (phase?: string) => Object, playEndingSequence: (onJuwacchiStart?: () => void) => Promise<Object>, stopAll: () => void, getAudioState: () => Readonly<Object>}>} 音声コントローラ
 * 引数：{Object} [deps] - テストまたは実行環境から注入する Web Audio・fetch・タイマー依存
 * 関数の概要：BGM 3曲・合成ピコン音・ジュワッチ音声の再生と世代番号（playbackGeneration / endingGeneration）による重複・逆転防止、および異常時無音フォールバックを統括する。
 * 対応機能ID（トレーサビリティ）：UNIT-006 / REQ-001, REQ-004, REQ-005, REQ-006, REQ-007
 * @param {Object} [deps]
 */
export function createAudioController(deps = {}) {
  // 依存関数の既定値を束縛する（ブラウザ実体およびテストモックの両対応）
  const audioContextFactory =
    deps.audioContextFactory ??
    (() => {
      const ContextCtor = globalThis.AudioContext || globalThis.webkitAudioContext;
      return typeof ContextCtor === "function" ? new ContextCtor() : null;
    });
  const fetchImpl =
    deps.fetchImpl ?? (typeof globalThis.fetch === "function" ? globalThis.fetch.bind(globalThis) : null);
  const resolveUrl =
    deps.resolveUrl ??
    ((relativePath) => {
      if (globalThis.chrome?.runtime?.getURL) {
        return globalThis.chrome.runtime.getURL(relativePath);
      }
      return relativePath;
    });
  const setTimeoutFn = deps.setTimeoutFn ?? globalThis.setTimeout.bind(globalThis);
  const clearTimeoutFn = deps.clearTimeoutFn ?? globalThis.clearTimeout.bind(globalThis);
  const nowFn =
    deps.nowFn ??
    (() => (globalThis.performance && typeof globalThis.performance.now === "function" ? globalThis.performance.now() : Date.now()));

  /** 音声コンテキストとデコード済みバッファキャッシュ・進行中ロード共有マップ */
  let audioCtx = null;
  const decodedBufferCache = new Map();
  const inFlightLoadPromises = new Map();

  /** 世代番号・アクティブノード・タイマー管理 */
  let playbackGeneration = 0;
  let endingGeneration = 0;
  let activeBgmEntry = null;
  const activeOneShotEntries = new Set();
  const activeWaitCancellers = new Set();

  /** 診断スナップショット状態（SW205 表6 audio 準拠） */
  let unlocked = false;
  let activeBgmKey = null;
  let lastStartLatencyMs = null;
  let lastStopLatencyMs = null;
  let piconPlayCount = 0;
  let lastPiconPhase = null;
  const piconEvents = [];
  let juwacchiState = "idle";
  let lastError = null;
  let isEndingActive = false;

  /**
   * 関数名：getActiveSourceCount
   * 戻り値：{number} 現在再生中の BGM および単発ノード総数
   * 引数：なし
   * 関数の概要：現在停止されていない再生中ソースノード数を算出する。
   * 対応機能ID（トレーサビリティ）：UNIT-006
   */
  function getActiveSourceCount() {
    return (activeBgmEntry ? 1 : 0) + activeOneShotEntries.size;
  }

  /**
   * 関数名：ensureAudioContext
   * 戻り値：{Object | null} 利用可能な AudioContext インスタンス、生成不可時は null
   * 引数：なし
   * 関数の概要：未生成の場合のみ AudioContext を同期生成し、例外発生時は lastError を記録して null を返す。
   * 対応機能ID（トレーサビリティ）：UNIT-006 / REQ-001
   */
  function ensureAudioContext() {
    if (audioCtx) {
      return audioCtx;
    }

    try {
      const created = audioContextFactory();
      if (!created) {
        lastError = "AudioContext is unavailable";
        return null;
      }
      audioCtx = created;
      return audioCtx;
    } catch (error) {
      lastError = formatErrorMessage(error);
      return null;
    }
  }

  /**
   * 関数名：stopNodeSafely
   * 戻り値：{void}
   * 引数：{Object | null} entry - source と gain を持つ再生ノード組
   * 関数の概要：再生ノードとゲインノードを例外非送出で停止・切断する。
   * 対応機能ID（トレーサビリティ）：UNIT-006
   * @param {Object | null} entry
   */
  function stopNodeSafely(entry) {
    if (!entry) {
      return;
    }

    if (entry.source) {
      try {
        entry.source.onended = null;
      } catch {
        // 無視
      }
      try {
        if (typeof entry.source.stop === "function") {
          entry.source.stop(0);
        }
      } catch {
        // 既に停止済みの場合は無視する
      }
      try {
        if (typeof entry.source.disconnect === "function") {
          entry.source.disconnect();
        }
      } catch {
        // 無視
      }
    }

    if (entry.gain && typeof entry.gain.disconnect === "function") {
      try {
        entry.gain.disconnect();
      } catch {
        // 無視
      }
    }
  }

  /**
   * 関数名：stopActiveBgmInternal
   * 戻り値：{void}
   * 引数：{number} [startedAtMs] - 停止開始時刻（計測用）
   * 関数の概要：現在再生中の BGM ノードを同期停止し、activeBgmKey と停止レイテンシを更新する。
   * 対応機能ID（トレーサビリティ）：UNIT-006 / REQ-001
   * @param {number} [startedAtMs]
   */
  function stopActiveBgmInternal(startedAtMs = nowFn()) {
    if (!activeBgmEntry) {
      activeBgmKey = null;
      return;
    }

    const entry = activeBgmEntry;
    activeBgmEntry = null;
    activeBgmKey = null;
    stopNodeSafely(entry);
    lastStopLatencyMs = Math.max(0, nowFn() - startedAtMs);
  }

  /**
   * 関数名：loadDecodedBuffer
   * 戻り値：{Promise<Object>} デコード済み AudioBuffer
   * 引数：{Object} ctx - AudioContext
   * 引数：{string} relativePath - 拡張機能ルートからの相対アセットパス
   * 関数の概要：音声ファイルをオフライン fetch して decodeAudioData でデコードし、成功結果のみキャッシュする。
   * 対応機能ID（トレーサビリティ）：UNIT-006 / REQ-001, REQ-005
   * @param {Object} ctx
   * @param {string} relativePath
   */
  async function loadDecodedBuffer(ctx, relativePath) {
    if (decodedBufferCache.has(relativePath)) {
      return decodedBufferCache.get(relativePath);
    }

    if (inFlightLoadPromises.has(relativePath)) {
      return inFlightLoadPromises.get(relativePath);
    }

    if (typeof fetchImpl !== "function") {
      throw new Error("fetch implementation is unavailable");
    }

    const loadPromise = (async () => {
      const targetUrl = resolveUrl(relativePath);
      const response = await fetchImpl(targetUrl);
      if (!response || response.ok === false) {
        throw new Error(`Failed to fetch audio asset: ${relativePath} (${response?.status ?? "no-response"})`);
      }

      const arrayBuffer = await response.arrayBuffer();
      if (typeof ctx.decodeAudioData !== "function") {
        throw new Error("AudioContext.decodeAudioData is unavailable");
      }

      const decoded = await ctx.decodeAudioData(arrayBuffer);
      if (!decoded) {
        throw new Error(`Decoded buffer is empty: ${relativePath}`);
      }

      decodedBufferCache.set(relativePath, decoded);
      return decoded;
    })();

    inFlightLoadPromises.set(relativePath, loadPromise);
    try {
      return await loadPromise;
    } finally {
      if (inFlightLoadPromises.get(relativePath) === loadPromise) {
        inFlightLoadPromises.delete(relativePath);
      }
    }
  }

  /**
   * 関数名：preloadBgm
   * 戻り値：{Promise<void>}
   * 引数：なし
   * 関数の概要：AudioContext の unlock 状態に触れず、OfflineAudioContext で BGM 3曲を先読みデコードして初回再生開始を 0.5秒以内へ短縮する（BUG-001 対策）。
   * 対応機能ID（トレーサビリティ）：UNIT-006 / REQ-001 / TC-002〜TC-004
   */
  async function preloadBgm() {
    const OfflineCtxCtor = deps.offlineAudioContextFactory
      ? () => deps.offlineAudioContextFactory()
      : () => (typeof globalThis.OfflineAudioContext === "function" ? new globalThis.OfflineAudioContext(2, 1, 44100) : null);

    let offlineCtx = null;
    try {
      offlineCtx = OfflineCtxCtor();
    } catch {
      return;
    }
    if (!offlineCtx || typeof offlineCtx.decodeAudioData !== "function") {
      return;
    }

    // 第2シーン BGM を最優先し、続けて第3・第4シーン BGM をバックグラウンド先読みする（失敗は lastError を汚さず playBgm 時に再試行）
    for (const bgmKey of ["gymnopedie1", "cosmicHeartbeat", "spaceAdventureSynth"]) {
      const track = BGM_TRACKS[bgmKey];
      if (!track || decodedBufferCache.has(track.path)) {
        continue;
      }
      try {
        await loadDecodedBuffer(offlineCtx, track.path);
      } catch {
        // 先読み失敗は無音フォールバックおよび本再生時の診断記録に委ねる
      }
    }
  }

  /**
   * 関数名：recordPiconDiagnostic
   * 戻り値：{void}
   * 引数：{string} phase - 発火フェーズ（"red_off" または "ending_picon"）
   * 関数の概要：ピコン音発火回数・最終フェーズ・最大50件のイベント履歴を更新する。
   * 対応機能ID（トレーサビリティ）：UNIT-006 / REQ-004, REQ-005
   * @param {string} phase
   */
  function recordPiconDiagnostic(phase) {
    piconPlayCount += 1;
    lastPiconPhase = phase;
    piconEvents.push(
      Object.freeze({
        timestampMs: nowFn(),
        blinkPhase: phase,
        reason: phase === "ending_picon" ? "ending" : "blink_off",
      }),
    );

    // 履歴上限 50件を超えた古い項目を先頭から破棄する
    while (piconEvents.length > MAX_PICON_EVENTS) {
      piconEvents.shift();
    }
  }

  /**
   * 関数名：triggerPiconOscillator
   * 戻り値：{Readonly<{started: boolean, error: string | null, waitUntilDone: (maxWaitMs: number, expectedEndingGen?: number) => Promise<{cancelled: boolean}>}>} 実行結果と完了待機関数
   * 引数：{string} phase - ピコン音の発火フェーズ
   * 関数の概要：880Hz・150ms・ピーク 0.30（attack 5ms / release 15ms）の正弦波ピコン音を生成・再生する。
   * 対応機能ID（トレーサビリティ）：UNIT-006 / REQ-004, REQ-005
   * @param {string} phase
   */
  function triggerPiconOscillator(phase) {
    const ctx = ensureAudioContext();
    if (!ctx) {
      return {
        started: false,
        error: lastError,
        waitUntilDone: async () => ({ cancelled: false }),
      };
    }

    // サスペンド状態であれば非同期再開を試みる（ジェスチャ外でも例外は握りつぶす）
    if (ctx.state === "suspended" && typeof ctx.resume === "function") {
      try {
        Promise.resolve(ctx.resume()).catch((err) => {
          lastError = formatErrorMessage(err);
        });
      } catch (err) {
        lastError = formatErrorMessage(err);
      }
    }

    try {
      if (typeof ctx.createOscillator !== "function" || typeof ctx.createGain !== "function") {
        throw new Error("Web Audio oscillator/gain creation is unavailable");
      }

      const osc = ctx.createOscillator();
      const gainNode = ctx.createGain();
      const { frequencyHz, durationMs, peakGain, attackMs, releaseMs } = AUDIO_CONFIG.PICON;
      const t0 = typeof ctx.currentTime === "number" && Number.isFinite(ctx.currentTime) ? ctx.currentTime : 0;
      const durationSec = durationMs / 1000;
      const attackSec = attackMs / 1000;
      const releaseSec = releaseMs / 1000;

      // 880Hz 正弦波を設定する
      osc.type = "sine";
      if (osc.frequency && typeof osc.frequency.setValueAtTime === "function") {
        osc.frequency.setValueAtTime(frequencyHz, t0);
      } else if (osc.frequency) {
        osc.frequency.value = frequencyHz;
      }

      // クリックノイズを防ぐ attack 5ms / release 15ms のエンベロープを適用する
      if (gainNode.gain && typeof gainNode.gain.setValueAtTime === "function") {
        gainNode.gain.setValueAtTime(0, t0);
        if (typeof gainNode.gain.linearRampToValueAtTime === "function") {
          gainNode.gain.linearRampToValueAtTime(peakGain, t0 + attackSec);
          gainNode.gain.setValueAtTime(peakGain, Math.max(t0 + attackSec, t0 + durationSec - releaseSec));
          gainNode.gain.linearRampToValueAtTime(0, t0 + durationSec);
        } else {
          gainNode.gain.value = peakGain;
        }
      } else if (gainNode.gain) {
        gainNode.gain.value = peakGain;
      }

      osc.connect(gainNode);
      gainNode.connect(ctx.destination);

      const entry = { source: osc, gain: gainNode };
      activeOneShotEntries.add(entry);

      let notifyEnded = null;
      const endedPromise = new Promise((resolve) => {
        notifyEnded = resolve;
      });

      const cleanupEntry = () => {
        if (activeOneShotEntries.delete(entry)) {
          stopNodeSafely(entry);
        }
        if (notifyEnded) {
          const fn = notifyEnded;
          notifyEnded = null;
          fn();
        }
      };

      osc.onended = cleanupEntry;
      osc.start(t0);
      if (typeof osc.stop === "function") {
        osc.stop(t0 + durationSec);
      }

      recordPiconDiagnostic(phase);

      /**
       * 関数名：waitUntilDone
       * 戻り値：{Promise<{cancelled: boolean}>} 待機完了結果
       * 引数：{number} maxWaitMs - 待機上限ミリ秒
       * 引数：{number} [expectedEndingGen] - 終了シーケンス世代番号
       * 関数の概要：オシレータ終了、規定再生時間、または安全待機上限（500ms）のいずれかで待機を完了する。
       * 対応機能ID（トレーサビリティ）：UNIT-006
       */
      const waitUntilDone = (maxWaitMs, expectedEndingGen) => {
        return new Promise((resolve) => {
          let settled = false;
          let durationTimerId = null;
          let safetyTimerId = null;

          const finish = (cancelled) => {
            if (settled) {
              return;
            }
            settled = true;
            if (durationTimerId !== null) {
              clearTimeoutFn(durationTimerId);
              durationTimerId = null;
            }
            if (safetyTimerId !== null) {
              clearTimeoutFn(safetyTimerId);
              safetyTimerId = null;
            }
            activeWaitCancellers.delete(cancelWait);
            cleanupEntry();
            resolve({ cancelled });
          };

          const cancelWait = () => finish(true);
          activeWaitCancellers.add(cancelWait);

          // 既に世代が無効化されていれば即時キャンセル終了する
          if (expectedEndingGen !== undefined && expectedEndingGen !== endingGeneration) {
            finish(true);
            return;
          }

          endedPromise.then(() => {
            const wasCancelled = expectedEndingGen !== undefined && expectedEndingGen !== endingGeneration;
            finish(wasCancelled);
          });

          // onended が発火しない環境・モックでも 150ms で次工程へ進み、上限 500ms を超えないよう二重タイマーで保護する
          durationTimerId = setTimeoutFn(() => {
            const wasCancelled = expectedEndingGen !== undefined && expectedEndingGen !== endingGeneration;
            finish(wasCancelled);
          }, durationMs);

          safetyTimerId = setTimeoutFn(() => {
            const wasCancelled = expectedEndingGen !== undefined && expectedEndingGen !== endingGeneration;
            finish(wasCancelled);
          }, maxWaitMs);
        });
      };

      return { started: true, error: null, waitUntilDone };
    } catch (error) {
      lastError = formatErrorMessage(error);
      return {
        started: false,
        error: lastError,
        waitUntilDone: async () => ({ cancelled: false }),
      };
    }
  }

  /**
   * 関数名：awaitWithTimeoutAndCancel
   * 戻り値：{Promise<{status: "ok" | "timeout" | "cancelled" | "error", value?: unknown, error?: string}>} 待機結果
   * 引数：{() => Promise<unknown>} runAsync - 実行する非同期処理
   * 引数：{number} timeoutMs - 安全タイムアウト（ミリ秒）
   * 引数：{number} expectedEndingGen - 監視対象の終了世代番号
   * 関数の概要：非同期処理・安全タイムアウト・stopAll キャンセルの3者を競合させ、終了時のタイマー漏れを防ぐ。
   * 対応機能ID（トレーサビリティ）：UNIT-006
   */
  function awaitWithTimeoutAndCancel(runAsync, timeoutMs, expectedEndingGen) {
    return new Promise((resolve) => {
      let settled = false;
      let timerId = null;

      const finish = (outcome) => {
        if (settled) {
          return;
        }
        settled = true;
        if (timerId !== null) {
          clearTimeoutFn(timerId);
          timerId = null;
        }
        activeWaitCancellers.delete(cancelFn);
        resolve(outcome);
      };

      const cancelFn = () => finish({ status: "cancelled" });
      activeWaitCancellers.add(cancelFn);

      if (expectedEndingGen !== endingGeneration) {
        finish({ status: "cancelled" });
        return;
      }

      timerId = setTimeoutFn(() => {
        finish({ status: "timeout", error: `Audio operation timed out after ${timeoutMs}ms` });
      }, timeoutMs);

      Promise.resolve()
        .then(runAsync)
        .then((value) => {
          if (expectedEndingGen !== endingGeneration) {
            finish({ status: "cancelled" });
          } else {
            finish({ status: "ok", value });
          }
        })
        .catch((err) => {
          if (expectedEndingGen !== endingGeneration) {
            finish({ status: "cancelled" });
          } else {
            finish({ status: "error", error: formatErrorMessage(err) });
          }
        });
    });
  }

  /**
   * 関数名：unlock
   * 戻り値：{boolean} 音声有効化の同期開始に成功したか否か
   * 引数：なし
   * 関数の概要：ユーザージェスチャ内で同期的に AudioContext を生成して resume() を開始し、ジェスチャ文脈を保ったまま自動再生制限を解除する。
   * 対応機能ID（トレーサビリティ）：UNIT-006 / REQ-001 / TC-002
   */
  function unlock() {
    const ctx = ensureAudioContext();
    if (!ctx) {
      return false;
    }

    try {
      // await せず同期的に resume() を起動し、Promise を保持してジェスチャ文脈を失わないようにする
      if (typeof ctx.resume === "function") {
        const resumePromise = Promise.resolve(ctx.resume());
        resumePromise.catch((err) => {
          lastError = formatErrorMessage(err);
        });
      }
      unlocked = true;
      return true;
    } catch (error) {
      lastError = formatErrorMessage(error);
      return false;
    }
  }

  /**
   * 関数名：playBgm
   * 戻り値：{Promise<Readonly<{started: boolean, bgmKey: string | null, error: string | null}>>} 再生開始結果
   * 引数：{string} bgmKey - BGM トラックキー（gymnopedie1 / cosmicHeartbeat / spaceAdventureSynth）
   * 関数の概要：既存 BGM を即時停止したうえで指定 BGM をオフライン読込・ループ再生し、非同期中に世代が進んだ場合は旧ロード結果を破棄する。
   * 対応機能ID（トレーサビリティ）：UNIT-006 / REQ-001 / TC-002〜TC-006, TC-009, TC-010, TC-012, TC-013
   * @param {string} bgmKey
   */
  async function playBgm(bgmKey) {
    const requestStartedAt = nowFn();
    playbackGeneration += 1;
    const myGen = playbackGeneration;

    // 既存 BGM はロード開始前に即時停止して重複再生を防ぐ
    stopActiveBgmInternal(requestStartedAt);

    const track = BGM_TRACKS[bgmKey];
    if (!track) {
      lastError = `Unknown BGM key: ${String(bgmKey)}`;
      return Object.freeze({ started: false, bgmKey: null, error: lastError });
    }

    const ctx = ensureAudioContext();
    if (!ctx) {
      return Object.freeze({ started: false, bgmKey: null, error: lastError });
    }

    try {
      if (ctx.state === "suspended" && typeof ctx.resume === "function") {
        Promise.resolve(ctx.resume()).catch((err) => {
          lastError = formatErrorMessage(err);
        });
      }

      const buffer = await loadDecodedBuffer(ctx, track.path);

      // 非同期デコード中にシーン遷移や停止が起きた場合はこの結果を破棄する
      if (myGen !== playbackGeneration) {
        return Object.freeze({ started: false, bgmKey: null, error: null });
      }

      if (typeof ctx.createBufferSource !== "function" || typeof ctx.createGain !== "function") {
        throw new Error("Web Audio BufferSource/Gain creation is unavailable");
      }

      const source = ctx.createBufferSource();
      const gainNode = ctx.createGain();
      source.buffer = buffer;
      source.loop = true;

      if (gainNode.gain && typeof gainNode.gain.setValueAtTime === "function") {
        const t0 = typeof ctx.currentTime === "number" && Number.isFinite(ctx.currentTime) ? ctx.currentTime : 0;
        gainNode.gain.setValueAtTime(track.gain, t0);
      } else if (gainNode.gain) {
        gainNode.gain.value = track.gain;
      }

      source.connect(gainNode);
      gainNode.connect(ctx.destination);

      const entry = { source, gain: gainNode };
      activeBgmEntry = entry;
      activeBgmKey = bgmKey;

      source.onended = () => {
        if (activeBgmEntry === entry) {
          activeBgmEntry = null;
          activeBgmKey = null;
        }
        stopNodeSafely(entry);
      };

      source.start(0);
      lastStartLatencyMs = Math.max(0, nowFn() - requestStartedAt);
      return Object.freeze({ started: true, bgmKey, error: null });
    } catch (error) {
      if (myGen === playbackGeneration) {
        stopActiveBgmInternal(requestStartedAt);
        lastError = formatErrorMessage(error);
      }
      return Object.freeze({ started: false, bgmKey: null, error: lastError });
    }
  }

  /**
   * 関数名：stopBgm
   * 戻り値：{void}
   * 引数：なし
   * 関数の概要：再生中または非同期読込中の BGM 世代を無効化し、既存 BGM を即時停止する。
   * 対応機能ID（トレーサビリティ）：UNIT-006 / REQ-001 / TC-005, TC-006, TC-011
   */
  function stopBgm() {
    playbackGeneration += 1;
    stopActiveBgmInternal(nowFn());
  }

  /**
   * 関数名：playPicon
   * 戻り値：{Readonly<{started: boolean, error: string | null}>} 再生開始結果
   * 引数：{string} [phase="red_off"] - ピコン発火フェーズ（"red_off" または "ending_picon"）
   * 関数の概要：単発の合成ピコン音を再生し、診断情報を記録する（失敗時は無音フォールバック）。
   * 対応機能ID（トレーサビリティ）：UNIT-006 / REQ-004 / TC-027, TC-028
   * @param {string} [phase]
   */
  function playPicon(phase = "red_off") {
    const result = triggerPiconOscillator(phase);
    return Object.freeze({
      started: result.started,
      error: result.error,
    });
  }

  /**
   * 関数名：playEndingSequence
   * 戻り値：{Promise<Readonly<{completed: boolean, cancelled: boolean, error: string | null}>>} 終了音声シーケンス完了結果
   * 引数：{() => void} [onJuwacchiStart] - ジュワッチ再生開始直前に呼ばれる通知コールバック
   * 関数の概要：ピコン音再生後にジュワッチ音声をオフライン読込・単発再生し、待機上限超過・破損時は無音フォールバック、stopAll 時は即時キャンセルとして resolve する。
   * 対応機能ID（トレーサビリティ）：UNIT-006 / REQ-005, REQ-007 / TC-030, TC-032, TC-033, TC-046
   * @param {() => void} [onJuwacchiStart]
   */
  async function playEndingSequence(onJuwacchiStart) {
    endingGeneration += 1;
    const myEndingGen = endingGeneration;
    isEndingActive = true;
    juwacchiState = "idle";

    // BGM が残っていれば即時停止する
    stopBgm();

    // 1. ピコン音（880Hz, 150ms）を 1回再生し、待機上限 500ms 以内で完了を待つ
    const piconHandle = triggerPiconOscillator("ending_picon");
    if (piconHandle.started) {
      const piconWait = await piconHandle.waitUntilDone(AUDIO_CONFIG.TIMEOUTS.piconWaitMs, myEndingGen);
      if (piconWait.cancelled || myEndingGen !== endingGeneration) {
        isEndingActive = false;
        juwacchiState = "cancelled";
        return Object.freeze({ completed: false, cancelled: true, error: null });
      }
    }

    if (myEndingGen !== endingGeneration) {
      isEndingActive = false;
      juwacchiState = "cancelled";
      return Object.freeze({ completed: false, cancelled: true, error: null });
    }

    const ctx = ensureAudioContext();
    if (!ctx) {
      isEndingActive = false;
      juwacchiState = "error";
      return Object.freeze({ completed: true, cancelled: false, error: lastError });
    }

    // 2. ジュワッチ音声を上限 2000ms 以内でオフライン読込・デコードする
    juwacchiState = "loading";
    const loadOutcome = await awaitWithTimeoutAndCancel(
      () => loadDecodedBuffer(ctx, ASSET_PATHS.AUDIO.juwacchi),
      AUDIO_CONFIG.TIMEOUTS.juwacchiLoadMs,
      myEndingGen,
    );

    if (loadOutcome.status === "cancelled" || myEndingGen !== endingGeneration) {
      isEndingActive = false;
      juwacchiState = "cancelled";
      return Object.freeze({ completed: false, cancelled: true, error: null });
    }

    if (loadOutcome.status !== "ok") {
      isEndingActive = false;
      juwacchiState = "error";
      lastError = loadOutcome.error ?? "Failed to load juwacchi audio";
      return Object.freeze({ completed: true, cancelled: false, error: lastError });
    }

    const buffer = loadOutcome.value;

    // 3. ジュワッチ BufferSource をゲイン 0.17 で 1回再生し、再生開始時にコールバック通知する
    let entry = null;
    try {
      if (typeof ctx.createBufferSource !== "function" || typeof ctx.createGain !== "function") {
        throw new Error("Web Audio BufferSource/Gain creation is unavailable");
      }

      const source = ctx.createBufferSource();
      const gainNode = ctx.createGain();
      source.buffer = buffer;
      source.loop = false;

      if (gainNode.gain && typeof gainNode.gain.setValueAtTime === "function") {
        const t0 = typeof ctx.currentTime === "number" && Number.isFinite(ctx.currentTime) ? ctx.currentTime : 0;
        gainNode.gain.setValueAtTime(AUDIO_CONFIG.GAINS.juwacchi, t0);
      } else if (gainNode.gain) {
        gainNode.gain.value = AUDIO_CONFIG.GAINS.juwacchi;
      }

      source.connect(gainNode);
      gainNode.connect(ctx.destination);

      entry = { source, gain: gainNode };
      activeOneShotEntries.add(entry);

      let notifyEnded = null;
      const endedPromise = new Promise((resolve) => {
        notifyEnded = resolve;
      });
      source.onended = () => {
        if (activeOneShotEntries.delete(entry)) {
          stopNodeSafely(entry);
        }
        if (notifyEnded) {
          const fn = notifyEnded;
          notifyEnded = null;
          fn();
        }
      };

      // 再生直前の世代最終確認（キャンセル時の onJuwacchiStart 発火抑止）
      if (myEndingGen !== endingGeneration) {
        activeOneShotEntries.delete(entry);
        stopNodeSafely(entry);
        isEndingActive = false;
        juwacchiState = "cancelled";
        return Object.freeze({ completed: false, cancelled: true, error: null });
      }

      juwacchiState = "playing";
      if (typeof onJuwacchiStart === "function") {
        try {
          onJuwacchiStart();
        } catch (cbError) {
          lastError = formatErrorMessage(cbError);
        }
      }

      source.start(0);

      const durationSec = typeof buffer?.duration === "number" && Number.isFinite(buffer.duration) && buffer.duration > 0
        ? buffer.duration
        : 0.7;
      const playWaitMs = Math.max(
        Math.ceil(durationSec * 1000) + AUDIO_CONFIG.TIMEOUTS.juwacchiPlayMarginMs,
        AUDIO_CONFIG.TIMEOUTS.juwacchiMinPlayWaitMs,
      );

      const playOutcome = await awaitWithTimeoutAndCancel(() => endedPromise, playWaitMs, myEndingGen);

      // 待機終了後に対象ノードを確実に片付ける
      if (activeOneShotEntries.delete(entry)) {
        stopNodeSafely(entry);
      }

      if (playOutcome.status === "cancelled" || myEndingGen !== endingGeneration) {
        isEndingActive = false;
        juwacchiState = "cancelled";
        return Object.freeze({ completed: false, cancelled: true, error: null });
      }

      if (playOutcome.status !== "ok") {
        isEndingActive = false;
        juwacchiState = "error";
        lastError = playOutcome.error ?? "Juwacchi playback failed";
        return Object.freeze({ completed: true, cancelled: false, error: lastError });
      }

      isEndingActive = false;
      juwacchiState = "done";
      return Object.freeze({ completed: true, cancelled: false, error: null });
    } catch (error) {
      if (entry && activeOneShotEntries.delete(entry)) {
        stopNodeSafely(entry);
      }
      if (myEndingGen !== endingGeneration) {
        isEndingActive = false;
        juwacchiState = "cancelled";
        return Object.freeze({ completed: false, cancelled: true, error: null });
      }
      isEndingActive = false;
      juwacchiState = "error";
      lastError = formatErrorMessage(error);
      return Object.freeze({ completed: true, cancelled: false, error: lastError });
    }
  }

  /**
   * 関数名：stopAll
   * 戻り値：{void}
   * 引数：なし
   * 関数の概要：playbackGeneration と endingGeneration を無効化し、進行中の全再生ノードおよび安全タイマーを即時停止・解除する。
   * 対応機能ID（トレーサビリティ）：UNIT-006 / REQ-001, REQ-003, REQ-004, REQ-005, REQ-007 / TC-011, TC-022, TC-029, TC-033, TC-045
   */
  function stopAll() {
    const stopRequestedAt = nowFn();
    playbackGeneration += 1;
    endingGeneration += 1;

    // 1. BGM および全単発ノード（ピコン・ジュワッチ）を即時停止する
    stopActiveBgmInternal(stopRequestedAt);
    for (const entry of Array.from(activeOneShotEntries)) {
      activeOneShotEntries.delete(entry);
      stopNodeSafely(entry);
    }

    // 2. 終了シーケンスが進行中であれば状態を cancelled に更新し、待機中の全コールバックを解放する
    if (isEndingActive) {
      isEndingActive = false;
      juwacchiState = "cancelled";
    }
    for (const cancelWait of Array.from(activeWaitCancellers)) {
      cancelWait();
    }
  }

  /**
   * 関数名：getAudioState
   * 戻り値：{Readonly<Object>} 現在の音声診断スナップショット（SW205 表6 audio 準拠）
   * 引数：なし
   * 関数の概要：読み取り専用の音声診断スナップショットを深い凍結複製として返す。
   * 対応機能ID（トレーサビリティ）：UNIT-006
   */
  function getAudioState() {
    return Object.freeze({
      unlocked,
      activeBgmKey,
      activeSourceCount: getActiveSourceCount(),
      lastStartLatencyMs,
      lastStopLatencyMs,
      piconPlayCount,
      lastPiconPhase,
      piconEvents: Object.freeze(piconEvents.map((ev) => Object.freeze({ ...ev }))),
      juwacchiState,
      lastError,
    });
  }

  return Object.freeze({
    unlock,
    preloadBgm,
    playBgm,
    stopBgm,
    playPicon,
    playEndingSequence,
    stopAll,
    getAudioState,
  });
}
