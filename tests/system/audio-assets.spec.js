/**
 * ファイル名：tests/system/audio-assets.spec.js
 * バージョン番号：5.0.0
 * 作成日：2026-12-26
 * プログラマ名：Haru (DADA Programmer)
 * ファイルの概要：流用 BGM 3曲およびジュワッチ音声ファイルの形式・振幅・RMS・有声 F0・後半ピーク比・高域 RMS・ループ境界・再生時実効音量差（±3.0 dB以内）を検証する Playwright 総合テスト。
 * 対応機能ID（トレーサビリティ）：UNIT-001, UNIT-006, UNIT-012 / REQ-001, REQ-005 / TC-012, TC-031, TC-032
 */

import { test, expect } from "@playwright/test";
import { ASSET_PATHS, AUDIO_CONFIG } from "../../extension/src/constants.js";
import {
  analyzeWavFile,
  computeEffectiveRmsDbfs,
  loadAudioAbsolutePath,
  measureAllEffectiveVolumes,
} from "./helpers/audio-metrics.js";
import {
  EXTENSION_DIR,
  launchExtensionContext,
  openAppWindow,
} from "./helpers/extension-fixture.js";

test.describe("音声アセット定量基準・音量統一・オフライン検証 (TC-012, TC-031, TC-032)", () => {
  test("TC-012: 第2〜第4シーン BGM 音声ファイルの形式・振幅・ループ境界・音量統一（±3.0 dB）", async () => {
    // Arrange (準備): 第3・第4シーン PCM WAV ファイルを純 JS 解析する
    const cosmic = analyzeWavFile(loadAudioAbsolutePath(EXTENSION_DIR, ASSET_PATHS.AUDIO.cosmicHeartbeat));
    const synth = analyzeWavFile(loadAudioAbsolutePath(EXTENSION_DIR, ASSET_PATHS.AUDIO.spaceAdventureSynth));

    // Assert (検証): WAV 2ファイルの SW105 表2 基準
    for (const [label, m] of [
      ["cosmic-heartbeat.wav", cosmic],
      ["space-adventure-synth.wav", synth],
    ]) {
      expect(m.audioFormat, `${label} PCM`).toBe(1);
      expect(m.sampleRate, `${label} >= 44100Hz`).toBeGreaterThanOrEqual(44100);
      expect(m.bitsPerSample, `${label} 16bit`).toBe(16);
      expect(m.numChannels, `${label} stereo`).toBe(2);
      expect(m.peakNormalized, `${label} peak >= 0.30`).toBeGreaterThanOrEqual(0.30);
      expect(m.peakNormalized, `${label} peak <= 0.95`).toBeLessThanOrEqual(0.95);
      expect(m.clippingCount, `${label} no clipping`).toBe(0);
      expect(m.loopGapSec, `${label} loop gap < 0.05s`).toBeLessThan(0.05);
      expect(m.loopSeamDiff, `${label} loop seam <= 0.05`).toBeLessThanOrEqual(0.05);
    }

    // Act (実行): Chromium decodeAudioData で OGG を含む BGM 3曲のクリッピング不在と実効音量差を計測する
    const env = await launchExtensionContext();
    try {
      const { page } = await openAppWindow(env.context, env.serviceWorker);
      const volumes = await measureAllEffectiveVolumes(page, ASSET_PATHS.AUDIO);
      const g = volumes.entries.gymnopedie1;
      const c = volumes.entries.cosmicHeartbeat;
      const s = volumes.entries.spaceAdventureSynth;

      // Assert (検証): 第2シーン OGG 非クリッピングおよび BGM 3曲間の実効 RMS dBFS 差 ±3.0 dB以内
      expect(g.maxAbs).toBeLessThan(1.0);
      expect(g.clippingCount).toBe(0);
      expect(c.effectivePeak).toBeLessThan(1.0);
      expect(s.effectivePeak).toBeLessThan(1.0);

      // AUDIO_CONFIG.GAINS 直接 import 値で計算一致確認
      expect(computeEffectiveRmsDbfs(c.rmsDbfs, AUDIO_CONFIG.GAINS.cosmicHeartbeat)).toBeCloseTo(
        c.effectiveRmsDbfs,
        6,
      );
      expect(volumes.bgmMaxSpreadDb).toBeLessThanOrEqual(3.0);
      expect(env.network.externalRequests).toEqual([]);
      console.log(
        `[METRICS TC-012] cosmic(peak=${cosmic.peakNormalized.toFixed(4)}, gap=${cosmic.loopGapSec.toFixed(4)}, seam=${cosmic.loopSeamDiff.toFixed(4)}), ` +
          `synth(peak=${synth.peakNormalized.toFixed(4)}, gap=${synth.loopGapSec.toFixed(4)}, seam=${synth.loopSeamDiff.toFixed(4)}), ` +
          `effDbfs(g=${g.effectiveRmsDbfs.toFixed(2)}, c=${c.effectiveRmsDbfs.toFixed(2)}, s=${s.effectiveRmsDbfs.toFixed(2)}, spread=${volumes.bgmMaxSpreadDb.toFixed(2)}dB)`,
      );
    } finally {
      await env.close();
    }
  });

  test("TC-031: ジュワッチ音声ファイルの波形・RMS・F0・ピーク比・高域 RMS・時間定量検証", () => {
    // Arrange (準備): 純 JS で juwacchi.wav を解析する
    const m = analyzeWavFile(loadAudioAbsolutePath(EXTENSION_DIR, ASSET_PATHS.AUDIO.juwacchi));

    // Assert (検証): SW105 表2 の全定量基準
    expect(m.audioFormat).toBe(1);
    expect(m.sampleRate).toBeGreaterThanOrEqual(24000);
    expect(m.bitsPerSample).toBe(16);
    expect(m.numChannels).toBe(1);
    expect(m.durationSec).toBeGreaterThanOrEqual(0.55);
    expect(m.durationSec).toBeLessThanOrEqual(0.85);
    expect(m.peakNormalized).toBeGreaterThanOrEqual(0.85);
    expect(m.peakNormalized).toBeLessThanOrEqual(0.99);
    expect(m.clippingCount).toBe(0);
    expect(m.rms).toBeGreaterThanOrEqual(0.20);
    expect(m.rmsDbfs).toBeGreaterThanOrEqual(-14.0);

    expect(m.voicedF0MedianHz).not.toBeNull();
    expect(m.voicedF0MedianHz).toBeGreaterThanOrEqual(110);
    expect(m.voicedF0MedianHz).toBeLessThanOrEqual(180);

    expect(m.firstHalfF0MedianHz).not.toBeNull();
    expect(m.firstHalfF0MedianHz).toBeGreaterThanOrEqual(85);
    expect(m.firstHalfF0MedianHz).toBeLessThanOrEqual(200);

    expect(m.secondHalfF0MedianHz).not.toBeNull();
    expect(m.secondHalfF0MedianHz).toBeGreaterThanOrEqual(85);
    expect(m.secondHalfF0MedianHz).toBeLessThanOrEqual(200);

    expect(m.secondHalfPeakRatio).toBeGreaterThanOrEqual(0.25);
    expect(m.secondHalfPeakRatio).toBeLessThanOrEqual(0.85);
    expect(m.secondHalfHighBandRms).toBeLessThanOrEqual(m.firstHalfRms);

    console.log(
      `[METRICS TC-031] dur=${m.durationSec.toFixed(3)}s, peak=${m.peakNormalized.toFixed(4)}, rms=${m.rms.toFixed(4)} (${m.rmsDbfs.toFixed(2)} dBFS), ` +
        `f0=${m.voicedF0MedianHz.toFixed(1)}Hz, f0_1=${m.firstHalfF0MedianHz.toFixed(1)}Hz, f0_2=${m.secondHalfF0MedianHz.toFixed(1)}Hz, ` +
        `peakRatio2=${m.secondHalfPeakRatio.toFixed(4)}, highBand2=${m.secondHalfHighBandRms.toFixed(4)} <= rms1=${m.firstHalfRms.toFixed(4)}`,
    );
  });

  test("TC-032: ジュワッチ音声の再生時音量統一（BGM各曲との差 ±3.0 dB）とオフライン完結", async () => {
    // Arrange (準備): 拡張機能環境を起動して全4音源の実効音量を計測する
    const env = await launchExtensionContext();
    try {
      const { page } = await openAppWindow(env.context, env.serviceWorker);
      const volumes = await measureAllEffectiveVolumes(page, ASSET_PATHS.AUDIO);
      const j = volumes.entries.juwacchi;
      const g = volumes.entries.gymnopedie1;
      const c = volumes.entries.cosmicHeartbeat;
      const s = volumes.entries.spaceAdventureSynth;

      // Assert (検証): ジュワッチと BGM 3曲各々との実効 RMS dBFS 差が ±3.0 dB以内、音割れなし、外部通信 0件
      expect(j.effectivePeak).toBeLessThan(1.0);
      expect(Math.abs(j.effectiveRmsDbfs - g.effectiveRmsDbfs)).toBeLessThanOrEqual(3.0);
      expect(Math.abs(j.effectiveRmsDbfs - c.effectiveRmsDbfs)).toBeLessThanOrEqual(3.0);
      expect(Math.abs(j.effectiveRmsDbfs - s.effectiveRmsDbfs)).toBeLessThanOrEqual(3.0);
      expect(volumes.allMaxSpreadDb).toBeLessThanOrEqual(3.0);
      expect(env.network.externalRequests).toEqual([]);

      console.log(
        `[METRICS TC-032] juwacchiEff=${j.effectiveRmsDbfs.toFixed(2)} dBFS, diffs(g=${(j.effectiveRmsDbfs - g.effectiveRmsDbfs).toFixed(2)}, ` +
          `c=${(j.effectiveRmsDbfs - c.effectiveRmsDbfs).toFixed(2)}, s=${(j.effectiveRmsDbfs - s.effectiveRmsDbfs).toFixed(2)}) dB, externalRequests=0`,
      );
    } finally {
      await env.close();
    }
  });
});
