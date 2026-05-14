# image-hdr

WebGPUを使用してリニアなハイダイナミックレンジ（HDR）画像データを表示するための `<image-hdr>` Webコンポーネントです。

このコンポーネントは、生のシーンリニア画像データ（輝度値が1.0を超えるデータ）を取り込み、ブラウザのネイティブなWebGPU HDRパイプラインを活用して、HDR対応ディスプレイにレンダリングするように設計されています。

## デモ

- [**HDR Gradation**](https://code4fukui.github.io/image-hdr/): 黒から明るい赤みがかったオレンジへのシンプルなグラデーションで、標準的な白よりもはるかに明るい値の表示をデモします。
- [**HDR Kirameki**](https://code4fukui.github.io/image-hdr/kirameki.html): 発光するコア、明るい光条（レイ）、きらめく点を持つ、プロシージャルに生成された「キラメキ」エフェクトで、複雑なHDRコンテンツをデモします。

## 機能

- **リニアHDRデータの表示**: `.exr`ファイルやプロシージャル生成などのソースから、生のピクセルデータをレンダリングします。
- **WebGPUによる描画**: WebGPUと `rgba16float` テクスチャを利用し、高性能なレンダリングを行います。
- **柔軟な入力**: RGBA値の `Float16Array` または `Float32Array` として画像データを受け付けます。
- **明るさの制御**: 画像の明るさを調整するための `exposure` および `gain` プロパティを提供します。
- **ネイティブHDR出力**: WebGPUの `toneMapping: "extended"` キャンバスモードを通じて、ブラウザに組み込まれたHDR機能を活用します。
- **レスポンシブ**: コンテナ要素に合わせて自動的にリサイズされます。

## 必要条件

- WebGPUをサポートするブラウザ。
- 真のHDR出力には、HDR対応ディスプレイとHDR用に設定されたオペレーティングシステムが必要です。これらがない場合、ブラウザはコンテンツを標準ダイナミックレンジ（SDR）画像にトーンマッピングして表示します。

## 使い方

まず、コンポーネントをインポートしてページに追加します。

```html
<script type="module" src="https://code4fukui.github.io/image-hdr/image-hdr.js"></script>

<image-hdr id="my-hdr-image"></image-hdr>
```

次に、画像データを提供します。データは `Float16Array` または `Float32Array` によるRGBA値のフラットな配列である必要があります。

```js
import { ImageHDR } from "https://code4fukui.github.io/image-hdr/image-hdr.js";

// プログラムでインスタンスを作成
const el = new ImageHDR();
document.body.appendChild(el);

// またはDOMから取得
// const el = document.getElementById("my-hdr-image");

// --- サンプルHDRデータの作成 ---
const w = 320;
const h = 180;
const f16 = new Float16Array(w * h * 4);

for (let y = 0; y < h; y++) {
  for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4;
    // 輝度が0.0から5.0に変化するグラデーションを作成
    const v = (x / (w - 1)) * 5.0; // 1.0を超えるHDR値
    f16[i] = v;           // R
    f16[i + 1] = v * 0.5; // G
    f16[i + 2] = v * 0.2; // B
    f16[i + 3] = 1.0;     // A
  }
}

// コンポーネントに画像データを設定
el.setImage({ width: w, height: h, data: f16 });

// 露出（exposure）を調整
el.exposure = 1.2;
```

## API

### プロパティ

- **`.setImage({ width, height, data })`**
  画像コンテンツを設定するメソッドです。
  - `width`: `number` - 画像の幅。
  - `height`: `number` - 画像の高さ。
  - `data`: `Float16Array | Float32Array` - RGBAピクセル値のフラットな配列。

- **`.exposure`**
  すべてのカラー値に対する乗数として機能する `number` です。デフォルト: `1.0`。

- **`.gain`**
  明るさに対する追加の乗数として機能する `number` で、`exposure` と共に適用されます。デフォルト: `1.0`。

### 属性

- **`exposure`**: `.exposure` プロパティを設定します。
  `<image-hdr exposure="1.5"></image-hdr>`

- **`gain`**: `.gain` プロパティを設定します。
  `<image-hdr gain="1.1"></image-hdr>`

## ライセンス

MIT License
