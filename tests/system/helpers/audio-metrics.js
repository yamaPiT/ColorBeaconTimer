/**
 * ファイル名：tests/system/helpers/audio-metrics.js
 * バージョン番号：5.0.0
 * 作成日：2026-12-26
 * プログラマ名：Haru (DADA Programmer)
 * ファイルの概要：純 JS による PCM WAV 波形・RMS・ループ境界・有声 F0・後半ピーク比・高域 RMS の定量解析、および Chromium Web Audio decodeAudioData を用いた OGG/全音源の実効音量計測ヘルパ。
 * 対応機能ID（トレーサビリティ）：UNIT-012 / REQ-001, REQ-005 / TC-012, TC-031, TC-032
 */

import fs from "node:fs";
import path from "node:path";
import { AUDIO_CONFIG } from "../../../extension/src/constants.js";

/** 無音とみなす正規化振幅閾値（ループ境界ギャップ判定用） */
const SILENCE_AMPLITUDE_THRESHOLD = 0.001;

/** クリッピング判定の正規化振幅上限（decodeAudioData / 浮動小数チェック用） */
const CLIPPING_ABS_LIMIT = 1.0;

/**
 * 関数名：computeLinearRms
 * 戻り値：{number} 二乗平均平方根（RMS、0以上）
 * 引数：{Float64Array | Float32Array | number[]} samples - 正規化サンプル配列
 * 引数：{number} [start=0] - 開始インデックス（含む）
 * 引数：{number} [end=samples.length] - 終了インデックス（含まない）
 * 関数の概要：指定区間の正規化サンプル配列から RMS 値を算出する。
 * 対応機能ID（トレーサビリティ）：UNIT-012 / TC-012, TC-031, TC-032
 * @param {Float64Array | Float32Array | number[]} samples
 * @param {number} [start]
 * @param {number} [end]
 * @returns {number}
 */
export function computeLinearRms(samples, start = 0, end = samples.length) {
  // 有効サンプル範囲を確定する
  const from = Math.max(0, start);
  const to = Math.min(samples.length, end);
  const count = to - from;
  if (count <= 0) {
    return 0;
  }

  // 二乗和を積算して RMS を求める
  let sumSq = 0;
  for (let i = from; i < to; i += 1) {
    const v = samples[i];
    sumSq += v * v;
  }
  return Math.sqrt(sumSq / count);
}

/**
 * 関数名：linearToDbfs
 * 戻り値：{number} dBFS 値（無音時は -Infinity）
 * 引数：{number} linearValue - 線形振幅または RMS 値
 * 関数の概要：線形振幅・RMS 値を 20*log10(value) の dBFS 値へ変換する。
 * 対応機能ID（トレーサビリティ）：UNIT-012 / TC-012, TC-031, TC-032
 * @param {number} linearValue
 * @returns {number}
 */
export function linearToDbfs(linearValue) {
  if (!(linearValue > 0)) {
    return -Infinity;
  }
  return 20 * Math.log10(linearValue);
}

/**
 * 関数名：computeEffectiveRmsDbfs
 * 戻り値：{number} GainNode ゲイン適用後の実効 RMS dBFS 値
 * 引数：{number} rawRmsDbfs - ファイル本来の全区間 RMS（dBFS）
 * 引数：{number} gain - 再生時に適用する GainNode ゲイン係数
 * 関数の概要：SW205 表8 規定の式（rawRmsDbfs + 20 * log10(gain)）で再生時実効音量を算出する。
 * 対応機能ID（トレーサビリティ）：UNIT-012 / TC-012, TC-032
 * @param {number} rawRmsDbfs
 * @param {number} gain
 * @returns {number}
 */
export function computeEffectiveRmsDbfs(rawRmsDbfs, gain) {
  if (!Number.isFinite(rawRmsDbfs) || !(gain > 0)) {
    throw new RangeError(`Invalid input for computeEffectiveRmsDbfs: rawRmsDbfs=${rawRmsDbfs}, gain=${gain}`);
  }
  return rawRmsDbfs + 20 * Math.log10(gain);
}

/**
 * 関数名：computeMedian
 * 戻り値：{number | null} 中央値（空配列時は null）
 * 引数：{number[]} values - 数値配列
 * 関数の概要：数値配列のコピーを昇順ソートして中央値を返す。
 * 対応機能ID（トレーサビリティ）：UNIT-012 / TC-031
 * @param {number[]} values
 * @returns {number | null}
 */
function computeMedian(values) {
  if (!Array.isArray(values) || values.length === 0) {
    return null;
  }
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) {
    return sorted[mid];
  }
  return (sorted[mid - 1] + sorted[mid]) / 2;
}

/**
 * 関数名：estimateFrameF0Hz
 * 戻り値：{number | null} 推定基本周波数 F0（Hz、無声時は null）
 * 引数：{Float64Array} samples - モノラル正規化波形
 * 引数：{number} sampleRate - サンプリングレート（Hz）
 * 引数：{number} start - フレーム開始サンプル位置
 * 引数：{number} frameSize - フレーム長（サンプル数）
 * 引数：{number} minF0 - 探索下限周波数（Hz）
 * 引数：{number} maxF0 - 探索上限周波数（Hz）
 * 関数の概要：正規化自己相関関数（放物線補間付き）を用いて有声フレームの F0 を推定する。
 * 対応機能ID（トレーサビリティ）：UNIT-012 / TC-031
 * @param {Float64Array} samples
 * @param {number} sampleRate
 * @param {number} start
 * @param {number} frameSize
 * @param {number} minF0
 * @param {number} maxF0
 * @returns {number | null}
 */
function estimateFrameF0Hz(samples, sampleRate, start, frameSize, minF0, maxF0) {
  // 低エネルギー無音フレームを除外する
  const rms = computeLinearRms(samples, start, start + frameSize);
  if (rms < 0.04) {
    return null;
  }

  // 平均値（DC成分）を除去したフレームを作成する
  let mean = 0;
  for (let i = 0; i < frameSize; i += 1) {
    mean += samples[start + i];
  }
  mean /= frameSize;

  const frame = new Float64Array(frameSize);
  let energy0 = 0;
  for (let i = 0; i < frameSize; i += 1) {
    const v = samples[start + i] - mean;
    frame[i] = v;
    energy0 += v * v;
  }
  if (energy0 <= 1e-12) {
    return null;
  }

  const minLag = Math.max(1, Math.floor(sampleRate / maxF0));
  const maxLag = Math.min(frameSize - 2, Math.floor(sampleRate / minF0));
  if (minLag >= maxLag) {
    return null;
  }

  // 探索ラグ範囲の正規化自己相関を算出する
  const corr = new Float64Array(maxLag + 2);
  let bestLag = -1;
  let bestCorr = -Infinity;
  for (let lag = minLag; lag <= maxLag; lag += 1) {
    let sum = 0;
    let e1 = 0;
    let e2 = 0;
    const len = frameSize - lag;
    for (let i = 0; i < len; i += 1) {
      const a = frame[i];
      const b = frame[i + lag];
      sum += a * b;
      e1 += a * a;
      e2 += b * b;
    }
    const denom = Math.sqrt(e1 * e2);
    const val = denom > 1e-12 ? sum / denom : 0;
    corr[lag] = val;
    if (val > bestCorr) {
      bestCorr = val;
      bestLag = lag;
    }
  }

  // 有声周期性閾値を下回るフレームは無声（子音・無音）として除外する
  if (bestLag < 0 || bestCorr < 0.45) {
    return null;
  }

  // 放物線補間でサブサンプル精度のラグを求める
  let refinedLag = bestLag;
  if (bestLag > minLag && bestLag < maxLag) {
    const left = corr[bestLag - 1];
    const center = corr[bestLag];
    const right = corr[bestLag + 1];
    const denom = left - 2 * center + right;
    if (Math.abs(denom) > 1e-12) {
      const shift = 0.5 * (left - right) / denom;
      if (Math.abs(shift) <= 1) {
        refinedLag = bestLag + shift;
      }
    }
  }

  return sampleRate / refinedLag;
}

/**
 * 関数名：computeVoicedF0Median
 * 戻り値：{number | null} 有声フレーム F0 中央値（Hz）
 * 引数：{Float64Array} samples - モノラル正規化波形
 * 引数：{number} sampleRate - サンプリングレート（Hz）
 * 引数：{number} [start=0] - 開始サンプル位置
 * 引数：{number} [end=samples.length] - 終了サンプル位置
 * 関数の概要：指定区間を 30ms 窓・10ms ホップで走査し、有声フレーム群の F0 中央値を返す。
 * 対応機能ID（トレーサビリティ）：UNIT-012 / TC-031
 * @param {Float64Array} samples
 * @param {number} sampleRate
 * @param {number} [start]
 * @param {number} [end]
 * @returns {number | null}
 */
function computeVoicedF0Median(samples, sampleRate, start = 0, end = samples.length) {
  const frameSize = Math.max(256, Math.round(sampleRate * 0.03));
  const hopSize = Math.max(64, Math.round(sampleRate * 0.01));
  const f0Values = [];

  for (let pos = start; pos + frameSize <= end; pos += hopSize) {
    const f0 = estimateFrameF0Hz(samples, sampleRate, pos, frameSize, 70, 300);
    if (f0 !== null && Number.isFinite(f0)) {
      f0Values.push(f0);
    }
  }

  return computeMedian(f0Values);
}

/**
 * 関数名：computeBandRmsByFft
 * 戻り値：{number} 指定周波数帯域の RMS 値（Parseval 定理に基づく時間領域等価 RMS）
 * 引数：{Float64Array} samples - モノラル正規化波形
 * 引数：{number} sampleRate - サンプリングレート（Hz）
 * 引数：{number} start - 開始サンプル位置
 * 引数：{number} end - 終了サンプル位置
 * 引数：{number} lowHz - 帯域下限周波数（Hz）
 * 引数：{number} highHz - 帯域上限周波数（Hz）
 * 関数の概要：Radix-2 Cooley-Tukey FFT を用いて指定帯域（例: 3kHz〜8kHz）のエネルギーから帯域 RMS を算出する。
 * 対応機能ID（トレーサビリティ）：UNIT-012 / TC-031
 * @param {Float64Array} samples
 * @param {number} sampleRate
 * @param {number} start
 * @param {number} end
 * @param {number} lowHz
 * @param {number} highHz
 * @returns {number}
 */
function computeBandRmsByFft(samples, sampleRate, start, end, lowHz, highHz) {
  const len = end - start;
  if (len <= 0) {
    return 0;
  }

  // 2 のべき乗サイズにゼロパディングする
  let fftSize = 1;
  while (fftSize < len) {
    fftSize *= 2;
  }

  const real = new Float64Array(fftSize);
  const imag = new Float64Array(fftSize);
  for (let i = 0; i < len; i += 1) {
    real[i] = samples[start + i];
  }

  // ビット反転並べ替え
  let j = 0;
  for (let i = 0; i < fftSize; i += 1) {
    if (i < j) {
      const tr = real[i];
      real[i] = real[j];
      real[j] = tr;
      const ti = imag[i];
      imag[i] = imag[j];
      imag[j] = ti;
    }
    let bit = fftSize >> 1;
    while (bit > 0 && (j & bit) !== 0) {
      j ^= bit;
      bit >>= 1;
    }
    j |= bit;
  }

  // 反復型バタフライ演算
  for (let size = 2; size <= fftSize; size *= 2) {
    const half = size >> 1;
    const theta = (-2 * Math.PI) / size;
    const wStepReal = Math.cos(theta);
    const wStepImag = Math.sin(theta);

    for (let block = 0; block < fftSize; block += size) {
      let wr = 1;
      let wi = 0;
      for (let k = 0; k < half; k += 1) {
        const evenIdx = block + k;
        const oddIdx = evenIdx + half;
        const tr = wr * real[oddIdx] - wi * imag[oddIdx];
        const ti = wr * imag[oddIdx] + wi * real[oddIdx];
        real[oddIdx] = real[evenIdx] - tr;
        imag[oddIdx] = imag[evenIdx] - ti;
        real[evenIdx] += tr;
        imag[evenIdx] += ti;

        const nextWr = wr * wStepReal - wi * wStepImag;
        wi = wr * wStepImag + wi * wStepReal;
        wr = nextWr;
      }
    }
  }

  // Parseval の定理により、実信号の対象周波数ビン（正負対称で 2倍）のパワー合計を算出する
  const nyquistBin = fftSize >> 1;
  let bandPower = 0;
  for (let bin = 1; bin < nyquistBin; bin += 1) {
    const freqHz = (bin * sampleRate) / fftSize;
    if (freqHz >= lowHz && freqHz <= highHz) {
      const magSq = real[bin] * real[bin] + imag[bin] * imag[bin];
      bandPower += 2 * magSq;
    }
  }

  // ゼロパディング前の元長 len で正規化し時間領域の帯域 RMS を返す
  return Math.sqrt(bandPower / (fftSize * len));
}

/**
 * 関数名：analyzeWavFile
 * 戻り値：{Object} WAV 形式・振幅・RMS・ループ境界・F0・ピーク比・高域 RMS の計測結果オブジェクト
 * 引数：{Buffer | Uint8Array | string} bufferOrPath - WAV バイト列またはファイルパス
 * 関数の概要：外部ツールに依存しない純 JS で RIFF/WAVE 非圧縮 PCM WAV を解析し、SW105 表2 の全定量指標を算出する。
 * 対応機能ID（トレーサビリティ）：UNIT-012 / REQ-001, REQ-005 / TC-012, TC-031, TC-032
 * @param {Buffer | Uint8Array | string} bufferOrPath
 */
export function analyzeWavFile(bufferOrPath) {
  // パス文字列が渡された場合は同期読み込みする
  const raw = typeof bufferOrPath === "string" ? fs.readFileSync(bufferOrPath) : Buffer.from(bufferOrPath);
  if (raw.length < 44) {
    throw new Error(`Invalid WAV data: too short (${raw.length} bytes)`);
  }

  // RIFF / WAVE ヘッダを検証する
  const riffId = raw.toString("ascii", 0, 4);
  const waveId = raw.toString("ascii", 8, 12);
  if (riffId !== "RIFF" || waveId !== "WAVE") {
    throw new Error(`Invalid WAV header: expected RIFF/WAVE, got ${riffId}/${waveId}`);
  }

  // fmt / data チャンクを走査して読み出す
  let fmt = null;
  let dataOffset = -1;
  let dataSize = 0;
  let offset = 12;

  while (offset + 8 <= raw.length) {
    const chunkId = raw.toString("ascii", offset, offset + 4);
    const chunkSize = raw.readUInt32LE(offset + 4);
    const bodyStart = offset + 8;

    if (chunkId === "fmt ") {
      fmt = {
        audioFormat: raw.readUInt16LE(bodyStart),
        numChannels: raw.readUInt16LE(bodyStart + 2),
        sampleRate: raw.readUInt32LE(bodyStart + 4),
        byteRate: raw.readUInt32LE(bodyStart + 8),
        blockAlign: raw.readUInt16LE(bodyStart + 12),
        bitsPerSample: raw.readUInt16LE(bodyStart + 14),
      };
    } else if (chunkId === "data") {
      dataOffset = bodyStart;
      dataSize = Math.min(chunkSize, raw.length - bodyStart);
    }

    offset = bodyStart + chunkSize + (chunkSize % 2);
  }

  if (!fmt || dataOffset < 0) {
    throw new Error("Invalid WAV file: missing fmt or data chunk");
  }
  if (fmt.audioFormat !== 1 || fmt.bitsPerSample !== 16) {
    throw new Error(
      `Unsupported WAV format: audioFormat=${fmt.audioFormat}, bitsPerSample=${fmt.bitsPerSample} (expected PCM 16-bit)`,
    );
  }

  const bytesPerFrame = fmt.numChannels * 2;
  const numFrames = Math.floor(dataSize / bytesPerFrame);
  const channelSamples = Array.from({ length: fmt.numChannels }, () => new Float64Array(numFrames));
  const monoMix = new Float64Array(numFrames);

  // 16-bit リトルエンディアン整数サンプルを [-1.0, 1.0] 正規化 float へ変換する
  let peakNormalized = 0;
  let clippingCount = 0;
  let allSamplesSumSq = 0;
  let totalSampleCount = 0;

  for (let frame = 0; frame < numFrames; frame += 1) {
    let mixSum = 0;
    for (let ch = 0; ch < fmt.numChannels; ch += 1) {
      const sampleOffset = dataOffset + frame * bytesPerFrame + ch * 2;
      const int16 = raw.readInt16LE(sampleOffset);
      const norm = int16 / 32768;
      channelSamples[ch][frame] = norm;
      mixSum += norm;

      const absNorm = Math.abs(norm);
      if (absNorm > peakNormalized) {
        peakNormalized = absNorm;
      }
      if (int16 <= -32768 || int16 >= 32767) {
        clippingCount += 1;
      }
      allSamplesSumSq += norm * norm;
      totalSampleCount += 1;
    }
    monoMix[frame] = mixSum / fmt.numChannels;
  }

  const rms = totalSampleCount > 0 ? Math.sqrt(allSamplesSumSq / totalSampleCount) : 0;
  const rmsDbfs = linearToDbfs(rms);
  const durationSec = fmt.sampleRate > 0 ? numFrames / fmt.sampleRate : 0;

  // ループ境界の無音ギャップ（先頭・末尾の無音区間合計秒数）を算出する
  let leadingSilence = 0;
  while (leadingSilence < numFrames) {
    let frameMax = 0;
    for (let ch = 0; ch < fmt.numChannels; ch += 1) {
      frameMax = Math.max(frameMax, Math.abs(channelSamples[ch][leadingSilence]));
    }
    if (frameMax >= SILENCE_AMPLITUDE_THRESHOLD) {
      break;
    }
    leadingSilence += 1;
  }

  let trailingSilence = 0;
  while (trailingSilence < numFrames - leadingSilence) {
    const idx = numFrames - 1 - trailingSilence;
    let frameMax = 0;
    for (let ch = 0; ch < fmt.numChannels; ch += 1) {
      frameMax = Math.max(frameMax, Math.abs(channelSamples[ch][idx]));
    }
    if (frameMax >= SILENCE_AMPLITUDE_THRESHOLD) {
      break;
    }
    trailingSilence += 1;
  }
  const loopGapSec = fmt.sampleRate > 0 ? (leadingSilence + trailingSilence) / fmt.sampleRate : 0;

  // ループ接続点正規化振幅差（全チャンネル最大絶対差）を算出する
  let loopSeamDiff = 0;
  if (numFrames > 1) {
    for (let ch = 0; ch < fmt.numChannels; ch += 1) {
      const diff = Math.abs(channelSamples[ch][numFrames - 1] - channelSamples[ch][0]);
      if (diff > loopSeamDiff) {
        loopSeamDiff = diff;
      }
    }
  }

  // 前半 65% / 後半 35% のピーク・RMS・有声 F0・後半 3kHz〜8kHz 高域 RMS を算出する
  const splitIndex = Math.floor(numFrames * 0.65);
  let firstHalfPeak = 0;
  for (let i = 0; i < splitIndex; i += 1) {
    firstHalfPeak = Math.max(firstHalfPeak, Math.abs(monoMix[i]));
  }
  let secondHalfPeak = 0;
  for (let i = splitIndex; i < numFrames; i += 1) {
    secondHalfPeak = Math.max(secondHalfPeak, Math.abs(monoMix[i]));
  }

  const firstHalfRms = computeLinearRms(monoMix, 0, splitIndex);
  const secondHalfRms = computeLinearRms(monoMix, splitIndex, numFrames);
  const secondHalfPeakRatio = firstHalfPeak > 0 ? secondHalfPeak / firstHalfPeak : 0;
  const secondHalfHighBandRms = computeBandRmsByFft(monoMix, fmt.sampleRate, splitIndex, numFrames, 3000, 8000);

  const voicedF0MedianHz = computeVoicedF0Median(monoMix, fmt.sampleRate, 0, numFrames);
  const firstHalfF0MedianHz = computeVoicedF0Median(monoMix, fmt.sampleRate, 0, splitIndex);
  const secondHalfF0MedianHz = computeVoicedF0Median(monoMix, fmt.sampleRate, splitIndex, numFrames);

  return {
    audioFormat: fmt.audioFormat,
    numChannels: fmt.numChannels,
    sampleRate: fmt.sampleRate,
    bitsPerSample: fmt.bitsPerSample,
    numFrames,
    durationSec,
    peakNormalized,
    clippingCount,
    rms,
    rmsDbfs,
    loopGapSec,
    loopSeamDiff,
    firstHalfPeak,
    secondHalfPeak,
    secondHalfPeakRatio,
    firstHalfRms,
    secondHalfRms,
    secondHalfHighBandRms,
    voicedF0MedianHz,
    firstHalfF0MedianHz,
    secondHalfF0MedianHz,
  };
}

/**
 * 関数名：decodeAudioMetricsInBrowser
 * 戻り値：{Promise<Object>} Chromium decodeAudioData による実測音響指標
 * 引数：{import("@playwright/test").Page} page - 拡張機能ページ（chrome-extension:// オリジン）
 * 引数：{string} relativePath - 拡張機能ルートからの相対音声パス
 * 関数の概要：Playwright 経由で Chromium の Web Audio decodeAudioData を呼び出し、OGG/WAV のデコード後ピーク・クリッピング・RMS dBFS を計測する。
 * 対応機能ID（トレーサビリティ）：UNIT-012 / REQ-001, REQ-005 / TC-012, TC-032
 * @param {import("@playwright/test").Page} page
 * @param {string} relativePath
 */
export async function decodeAudioMetricsInBrowser(page, relativePath) {
  return page.evaluate(
    async ({ relPath, clipLimit }) => {
      const targetUrl = chrome.runtime.getURL(relPath);
      const response = await fetch(targetUrl);
      if (!response.ok) {
        throw new Error(`Failed to fetch ${relPath}: ${response.status}`);
      }
      const arrayBuffer = await response.arrayBuffer();
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      const ctx = new AudioCtx();
      try {
        const audioBuffer = await ctx.decodeAudioData(arrayBuffer);
        const channels = audioBuffer.numberOfChannels;
        const length = audioBuffer.length;
        let maxAbs = 0;
        let clippingCount = 0;
        let sumSq = 0;
        let sampleCount = 0;

        for (let ch = 0; ch < channels; ch += 1) {
          const data = audioBuffer.getChannelData(ch);
          for (let i = 0; i < data.length; i += 1) {
            const v = data[i];
            const absV = Math.abs(v);
            if (absV > maxAbs) {
              maxAbs = absV;
            }
            if (absV >= clipLimit) {
              clippingCount += 1;
            }
            sumSq += v * v;
            sampleCount += 1;
          }
        }

        const rms = sampleCount > 0 ? Math.sqrt(sumSq / sampleCount) : 0;
        const rmsDbfs = rms > 0 ? 20 * Math.log10(rms) : -Infinity;

        return {
          relativePath: relPath,
          sampleRate: audioBuffer.sampleRate,
          numberOfChannels: channels,
          durationSec: audioBuffer.duration,
          length,
          maxAbs,
          clippingCount,
          rms,
          rmsDbfs,
        };
      } finally {
        if (typeof ctx.close === "function") {
          await ctx.close();
        }
      }
    },
    { relPath: relativePath, clipLimit: CLIPPING_ABS_LIMIT },
  );
}

/**
 * 関数名：measureAllEffectiveVolumes
 * 戻り値：{Promise<Object>} 4音源の raw/effective RMS dBFS・ピーク・最大音圧差計測結果
 * 引数：{import("@playwright/test").Page} page - 拡張機能ページ
 * 引数：{Record<string, string>} audioPaths - ASSET_PATHS.AUDIO
 * 関数の概要：extension/src/constants.js から直接 import した AUDIO_CONFIG.GAINS を用い、BGM 3曲とジュワッチの再生時実効音量差を算出する。
 * 対応機能ID（トレーサビリティ）：UNIT-012 / REQ-001, REQ-005 / TC-012, TC-032
 * @param {import("@playwright/test").Page} page
 * @param {Record<string, string>} audioPaths
 */
export async function measureAllEffectiveVolumes(page, audioPaths) {
  const entries = {};
  for (const key of ["gymnopedie1", "cosmicHeartbeat", "spaceAdventureSynth", "juwacchi"]) {
    const relPath = audioPaths[key];
    const decoded = await decodeAudioMetricsInBrowser(page, relPath);
    const gain = AUDIO_CONFIG.GAINS[key];
    const effectiveRmsDbfs = computeEffectiveRmsDbfs(decoded.rmsDbfs, gain);
    const effectivePeak = decoded.maxAbs * gain;
    entries[key] = {
      ...decoded,
      gain,
      effectiveRmsDbfs,
      effectivePeak,
    };
  }

  // BGM 3曲の最大 RMS dBFS 差および 4音源全体の最大 RMS dBFS 差を算出する
  const bgmValues = ["gymnopedie1", "cosmicHeartbeat", "spaceAdventureSynth"].map(
    (k) => entries[k].effectiveRmsDbfs,
  );
  const allValues = Object.values(entries).map((e) => e.effectiveRmsDbfs);

  return {
    entries,
    bgmMaxSpreadDb: Math.max(...bgmValues) - Math.min(...bgmValues),
    allMaxSpreadDb: Math.max(...allValues) - Math.min(...allValues),
  };
}

/**
 * 関数名：loadAudioAbsolutePath
 * 戻り値：{string} 拡張機能ディレクトリ基準のアセット絶対パス
 * 引数：{string} extensionDir - extension ディレクトリパス
 * 引数：{string} relativePath - 拡張機能ルートからの相対パス
 * 関数の概要：相対アセットパスを OS 非依存の絶対パスへ結合する。
 * 対応機能ID（トレーサビリティ）：UNIT-012
 * @param {string} extensionDir
 * @param {string} relativePath
 * @returns {string}
 */
export function loadAudioAbsolutePath(extensionDir, relativePath) {
  return path.join(extensionDir, relativePath);
}
