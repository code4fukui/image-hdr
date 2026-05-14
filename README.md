# image-hdr

> 日本語のREADMEはこちらです: [README.ja.md](README.ja.md)

A `<image-hdr>` Web Component for displaying linear High Dynamic Range (HDR) image data using WebGPU.

This component is designed to take raw, scene-linear image data (where brightness values can exceed 1.0) and render it on an HDR-capable display, leveraging the browser's native WebGPU HDR pipeline.

## Demo

- [**HDR Gradation**](https://code4fukui.github.io/image-hdr/): A simple gradient from black to a bright reddish-orange, demonstrating the display of values far brighter than standard white.
- [**HDR Kirameki**](https://code4fukui.github.io/image-hdr/kirameki.html): A procedurally generated "sparkle" effect with a glowing core, bright light rays, and glittering points, showcasing complex HDR content.

## Features

-   **Displays Linear HDR Data**: Renders raw pixel data from sources like `.exr` files or procedural generators.
-   **WebGPU Powered**: Utilizes WebGPU and `rgba16float` textures for high-performance rendering.
-   **Flexible Input**: Accepts image data as a `Float16Array` or `Float32Array` of RGBA values.
-   **Brightness Control**: Provides `exposure` and `gain` properties to adjust image brightness.
-   **Native HDR Output**: Leverages the browser's built-in HDR capabilities via the WebGPU `toneMapping: "extended"` canvas mode.
-   **Responsive**: Automatically resizes to fit its container element.

## Requirements

-   A browser with WebGPU support.
-   For true HDR output, an HDR-capable display and an operating system configured for HDR are required. Without them, the browser will tone-map the content down to a Standard Dynamic Range (SDR) image.

## Usage

First, import the component and add it to your page.

```html
<script type="module" src="https://code4fukui.github.io/image-hdr/image-hdr.js"></script>

<image-hdr id="my-hdr-image"></image-hdr>
```

Then, provide it with image data. The data should be a flat array of RGBA values in a `Float16Array` or `Float32Array`.

```js
import { ImageHDR } from "https://code4fukui.github.io/image-hdr/image-hdr.js";

// Create an instance programmatically
const el = new ImageHDR();
document.body.appendChild(el);

// Or get it from the DOM
// const el = document.getElementById("my-hdr-image");

// --- Create some sample HDR data ---
const w = 320;
const h = 180;
const f16 = new Float16Array(w * h * 4);

for (let y = 0; y < h; y++) {
  for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4;
    // Create a gradient where brightness goes from 0.0 to 5.0
    const v = (x / (w - 1)) * 5.0; // HDR values > 1.0
    f16[i] = v;         // R
    f16[i + 1] = v * 0.5; // G
    f16[i + 2] = v * 0.2; // B
    f16[i + 3] = 1.0;     // A
  }
}

// Set the image data on the component
el.setImage({ width: w, height: h, data: f16 });

// Adjust exposure
el.exposure = 1.2;
```

## API

### Properties

-   **`.setImage({ width, height, data })`**
    A method to set the image content.
    -   `width`: `number` - The width of the image.
    -   `height`: `number` - The height of the image.
    -   `data`: `Float16Array | Float32Array` - A flat array of RGBA pixel values.

-   **`.exposure`**
    A `number` that acts as a multiplier for all color values. Default: `1.0`.

-   **`.gain`**
    An additional `number` multiplier for brightness, applied alongside exposure. Default: `1.0`.

### Attributes

-   **`exposure`**: Sets the `.exposure` property.
    `<image-hdr exposure="1.5"></image-hdr>`

-   **`gain`**: Sets the `.gain` property.
    `<image-hdr gain="1.1"></image-hdr>`

## License

MIT License