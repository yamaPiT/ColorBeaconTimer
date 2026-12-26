/**
 * ファイル名：extension/src/opening-content.js
 * バージョン番号：5.0.0
 * 作成日：2026-12-26
 * プログラマ名：Haru (DADA Programmer)
 * ファイルの概要：オープニング第1〜第4シーンのタイトル・日英本文・画像参照・BGM キー・ボタン表示設定を SW105 REQ-001 正本どおりに提供するモジュール。
 * 対応機能ID（トレーサビリティ）：UNIT-002 / REQ-001, REQ-006 / TC-001, TC-002, TC-003, TC-004, TC-014, TC-035, TC-036
 */

import { ASSET_PATHS } from "./constants.js";

/**
 * オープニング第1〜第4シーンの不変データ配列。
 * 第4シーン日本語2行目は SW105 v5.0 正本どおりの文字列を保持する（R006 PO照会待ち）。
 * @type {ReadonlyArray<Readonly<{
 *   sceneNumber: number,
 *   title: string | null,
 *   jaLines: ReadonlyArray<string>,
 *   enLines: ReadonlyArray<string>,
 *   imagePath: string | null,
 *   imageAlt: string | null,
 *   bgmKey: string | null,
 *   hasBack: boolean,
 *   hasNext: boolean
 * }>>}
 */
export const OPENING_SCENES = Object.freeze([
  Object.freeze({
    sceneNumber: 1,
    title: null,
    jaLines: Object.freeze([
      "このソフトウェアは、 DADA（Document-and-Agent-Driven Agile）プロセスで開発しました。",
    ]),
    enLines: Object.freeze([
      "This software was developed using the DADA (Document-and-Agent-Driven Agile) process.",
    ]),
    imagePath: null,
    imageAlt: null,
    bgmKey: null,
    hasBack: false,
    hasNext: true,
  }),
  Object.freeze({
    sceneNumber: 2,
    title: "連想ゲーム1 / Association Game 1",
    jaLines: Object.freeze([
      "・ダダと言えば、前衛的な芸術運動のダダイズム",
      "・中心人物の一人であるマルセル・デュシャンの代表作は、写真の大量生産の小便器を倒して \"R.Mutt\"と署名した「泉」。",
      "・流れる曲はダダにも関わったサティの名曲「ジムノペディ第1番」",
    ]),
    enLines: Object.freeze([
      "• Speaking of \"Dada,\" it brings to mind Dadaism, the avant-garde art movement.",
      "• One of its key figures, Marcel Duchamp, created his iconic work \"Fountain\" (pictured) by turning a mass-produced urinal on its side and signing it \"R.Mutt\".",
      "• The music playing is \"Gymnopédie No. 1,\" a masterpiece by Erik Satie, who was also associated with Dada.",
    ]),
    imagePath: ASSET_PATHS.IMAGES.fountain,
    imageAlt: "Marcel Duchamp Fountain photograph by Alfred Stieglitz / アルフレッド・スティーグリッツ撮影《泉》",
    bgmKey: "gymnopedie1",
    hasBack: true,
    hasNext: true,
  }),
  Object.freeze({
    sceneNumber: 3,
    title: "連想ゲーム2 / Association Game 2",
    jaLines: Object.freeze([
      "・ダダと言えば、ダダイズムの影響を受けて命名された宇宙怪獣（1967年1月22日放送のTV番組）",
      "・お約束通りにヒーローに倒されたが根強い人気があり、スイス大使館で2016年に開催されたダダイズム100周年パーティーに招待された。",
      "・流れる曲は宇宙をイメージする高周波音に心臓の鼓動音が重なるオリジナル音楽",
    ]),
    enLines: Object.freeze([
      "• Speaking of \"Dada,\" it also brings to mind the space monster named under the influence of Dadaism (a TV show broadcast on January 22, 1967).",
      "• Although defeated by the hero as expected, it remained deeply popular and was invited to the Dadaism 100th Anniversary Party held at the Swiss Embassy in 2016.",
      "• The music playing is an original piece layering a heartbeat-like pulse over a high-frequency cosmic tone.",
    ]),
    imagePath: ASSET_PATHS.IMAGES.threeFace,
    imageAlt: "Original monochrome geometric three-face silhouette illustration / オリジナル三面シルエット風イラスト",
    bgmKey: "cosmicHeartbeat",
    hasBack: true,
    hasNext: true,
  }),
  Object.freeze({
    sceneNumber: 4,
    title: "連想ゲーム3 / Association Game 3",
    jaLines: Object.freeze([
      "・ダダを倒したのは、胸にランプが光る、あのヒーロー。",
      "・そして、続くカラービームタイマーのプログラムは、DADA（Document-and-Agent-Driven Agile）プロセスで開発された",
      "・流れる曲は1970〜80年代レトロフューチャー風の宇宙冒険シンセサイザー音楽",
    ]),
    enLines: Object.freeze([
      "• The one who defeated Dada was that hero with a glowing lamp on his chest.",
      "• And the ColorBeaconTimer program that follows was developed using the DADA (Document-and-Agent-Driven Agile) process.",
      "• The music playing is 1970s–80s retro-futuristic space-adventure synthesizer music.",
    ]),
    imagePath: null,
    imageAlt: null,
    bgmKey: "spaceAdventureSynth",
    hasBack: true,
    hasNext: true,
  }),
]);

/**
 * 関数名：getOpeningScene
 * 戻り値：{Readonly<{sceneNumber: number, title: string | null, jaLines: ReadonlyArray<string>, enLines: ReadonlyArray<string>, imagePath: string | null, imageAlt: string | null, bgmKey: string | null, hasBack: boolean, hasNext: boolean}>} 指定シーンの凍結データ
 * 引数：{number} sceneNumber - オープニングシーン番号（1〜4の整数）
 * 関数の概要：指定された番号（1〜4）に対応するオープニングシーン定義を返す。範囲外または非整数を指定した場合は RangeError を送出する。
 * 対応機能ID（トレーサビリティ）：UNIT-002 / REQ-001
 * @param {number} sceneNumber
 */
export function getOpeningScene(sceneNumber) {
  // 1〜4 の整数であるかを検証し、不正値は RangeError とする
  if (!Number.isInteger(sceneNumber) || sceneNumber < 1 || sceneNumber > OPENING_SCENES.length) {
    throw new RangeError(`Invalid opening scene number: ${sceneNumber}. Expected integer 1..4.`);
  }

  // 1-indexed のシーン番号を配列インデックスへ変換して返す
  return OPENING_SCENES[sceneNumber - 1];
}
