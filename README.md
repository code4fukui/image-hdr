# image-hdr

A HDR image element, image-hdr

## example

- [HDR Gradation](https://code4fukui.github.io/image-hdr/)
- [HDR Kirameki](https://code4fukui.github.io/image-hdr/kirameki.html)

## usage

```js
import { ImageHDR } from "https://code4fukui.github.io/image-hdr/image-hdr.js";

const el = new ImageHDR();
document.body.appendChild(el);

const w = 320;
const h = 180;
const f16 = new Float16Array(w * h * 4);
for (let y = 0; y < h; y++) {
  for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4;
    const v = (x / (w - 1)) * 5.0; // HDR（1.0超え）
    f16[i] = v;     // R
    f16[i + 1] = v * 0.5; // G
    f16[i + 2] = v * 0.2; // B
    f16[i + 3] = 1.0;   // A
  }
}
el.setImage({ width: w, height: h, data: f16 });
```
