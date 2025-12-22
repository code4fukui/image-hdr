// ImageHDR.js (ESM)
// <image-hdr> : Float16Array RGBA(HDR linear) を WebGPU で表示（トーンマップ）
// data は Float16Array(値)でもOK。内部で half bits(Uint16) に pack して rgba16float texture に upload します。

import { packFloat16RGBAtoBitsU16 } from "./floatutil.js";

class ImageHDR extends HTMLElement {
  static get observedAttributes() {
    return ["exposure", "mode", "gain"];
  }

  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._w = 0;
    this._h = 0;
    this._data = null;          // Float16Array / Float32Array (values)
    this._bits = null;          // Uint16Array (half bits)
    this._exposure = 1.0;
    this._gain = 1.0;
    this._mode = "aces";        // "aces" | "reinhard" | "linear"

    this._gpu = null;
    this._canvas = document.createElement("canvas");
    this._canvas.style.width = "100%";
    this._canvas.style.height = "100%";
    this._canvas.style.display = "block";

    const style = document.createElement("style");
    style.textContent = `
      :host{display:block; contain:content;}
      canvas{image-rendering:auto;}
    `;
    this.shadowRoot.append(style, this._canvas);

    this._resizeObserver = new ResizeObserver(() => this._configureCanvas());
  }

  connectedCallback() {
    this._resizeObserver.observe(this);
    this._init().catch(err => console.error(err));
  }
  disconnectedCallback() {
    this._resizeObserver.disconnect();
    cancelAnimationFrame(this._raf);
  }

  attributeChangedCallback(name, _old, val) {
    if (name === "exposure") this.exposure = Number(val);
    if (name === "gain") this.gain = Number(val);
    if (name === "mode") this.mode = String(val);
  }

  set size({ width, height }) {
    this._w = width | 0;
    this._h = height | 0;
    this._configureTexture();
  }
  get size() { return { width: this._w, height: this._h }; }

  set data(rgbaFloat16Values) {
    // rgbaFloat16Values: Float16Array or Float32Array, length = w*h*4
    this._data = rgbaFloat16Values;
    this._bits = rgbaFloat16Values ? packFloat16RGBAtoBitsU16(rgbaFloat16Values) : null;
    this._upload();
  }
  get data() { return this._data; }

  set exposure(v) { this._exposure = Number.isFinite(v) ? v : 1.0; this._writeParams(); }
  get exposure() { return this._exposure; }

  set gain(v) { this._gain = Number.isFinite(v) ? v : 1.0; this._writeParams(); }
  get gain() { return this._gain; }

  set mode(v) { this._mode = (v === "linear" || v === "reinhard" || v === "aces") ? v : "aces"; this._writeParams(); }
  get mode() { return this._mode; }

  // 便利: 一発セット
  setImage(width, height, rgbaFloat16Values) {
    this._w = width | 0;
    this._h = height | 0;
    this._data = rgbaFloat16Values;
    this._bits = rgbaFloat16Values ? packFloat16RGBAtoBitsU16(rgbaFloat16Values) : null;
    this._configureTexture();
    this._upload();
  }

  async _init() {
    if (!("gpu" in navigator)) throw new Error("WebGPU not supported");
    const adapter = await navigator.gpu.requestAdapter();
    if (!adapter) throw new Error("No GPU adapter");
    const device = await adapter.requestDevice();
    const ctx = this._canvas.getContext("webgpu");

    //const format = navigator.gpu.getPreferredCanvasFormat(); // bgra8unorm
    ctx.configure({
      device,
      format: "rgba16float",
      toneMapping: { mode: "extended" }, // 白(1.0)より明るい値をクランプしない
      alphaMode: "premultiplied",
      // colorSpace: "display-p3", // ブラウザによっては効くが “HDR出力” にはならない
    });
    const cfg = ctx.getConfiguration?.();
    if (cfg?.toneMapping?.mode !== "extended") {
      console.warn("HDR canvas (extended) not active on this environment");
    }

    const sampler = device.createSampler({
      magFilter: "linear",
      minFilter: "linear",
    });

    // params uniform: exposure, gain, mode
    const paramBuf = device.createBuffer({
      size: 16,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });

    // パイプラインの target format は configure と同じにする
    const format = "rgba16float";

    const shader = device.createShaderModule({
      code: /* wgsl */`
        struct Params {
          exposure: f32,
          gain: f32,
          mode: u32,
          _pad: u32,
        };
        @group(0) @binding(0) var t: texture_2d<f32>;
        @group(0) @binding(1) var s: sampler;
        @group(0) @binding(2) var<uniform> p: Params;

        fn tonemap_reinhard(x: vec3<f32>) -> vec3<f32> {
          return x / (vec3<f32>(1.0) + x);
        }

        fn tonemap_aces(x: vec3<f32>) -> vec3<f32> {
          let a = 2.51;
          let b = 0.03;
          let c = 2.43;
          let d = 0.59;
          let e = 0.14;
          return clamp((x*(a*x + b)) / (x*(c*x + d) + e), vec3<f32>(0.0), vec3<f32>(1.0));
        }

        struct VSOut { @builtin(position) pos: vec4<f32>, @location(0) uv: vec2<f32> };

        @vertex fn vs(@builtin(vertex_index) i: u32) -> VSOut {
          var pos = array<vec2<f32>,6>(
            vec2<f32>(-1.0,-1.0), vec2<f32>( 1.0,-1.0), vec2<f32>(-1.0, 1.0),
            vec2<f32>(-1.0, 1.0), vec2<f32>( 1.0,-1.0), vec2<f32>( 1.0, 1.0)
          );
          var uv = array<vec2<f32>,6>(
            vec2<f32>(0.0,1.0), vec2<f32>(1.0,1.0), vec2<f32>(0.0,0.0),
            vec2<f32>(0.0,0.0), vec2<f32>(1.0,1.0), vec2<f32>(1.0,0.0)
          );
          var o: VSOut;
          o.pos = vec4<f32>(pos[i], 0.0, 1.0);
          o.uv = uv[i];
          return o;
        }

        // HDR canvas (extended) では 1.0 を超える色も出せる。
        // ここでは「HDR値を見せる」ために mode=linear のとき clamp しない方が都合が良い場合がある。
        @fragment fn fs(in: VSOut) -> @location(0) vec4<f32> {
          var c = textureSample(t, s, in.uv).rgb;
          c = c * (p.exposure * p.gain);

          /*
          if (p.mode == 1u) {
            c = tonemap_reinhard(max(c, vec3<f32>(0.0)));
          } else if (p.mode == 2u) {
            c = tonemap_aces(max(c, vec3<f32>(0.0)));
          } else {
            // linear: HDR canvas ならクランプしない（HDR階調の確認用）
            // SDR環境だと toneMapping.standard 相当で見える範囲に収まる
            c = max(c, vec3<f32>(0.0));
          }
          */
          return vec4<f32>(c, 1.0);
        }
      `,
    });

    const pipeline = device.createRenderPipeline({
      layout: "auto",
      vertex: { module: shader, entryPoint: "vs" },
      fragment: { module: shader, entryPoint: "fs", targets: [{ format }] },
      primitive: { topology: "triangle-list" },
    });

    this._gpu = { adapter, device, ctx, format, sampler, paramBuf, pipeline, bindGroup: null, tex: null, view: null };
    // 1x1 dummy texture so bindGroup is always valid
    this._w = this._w || 1;
    this._h = this._h || 1;
    this._configureTexture();
    this._configureCanvas();
    this._writeParams();
    this._frame();
  }

  _configureCanvas() {
    if (!this._gpu) return;
    const dpr = window.devicePixelRatio || 1;
    const rect = this.getBoundingClientRect();
    const w = Math.max(1, Math.floor(rect.width * dpr));
    const h = Math.max(1, Math.floor(rect.height * dpr));
    if (this._canvas.width !== w) this._canvas.width = w;
    if (this._canvas.height !== h) this._canvas.height = h;
  }

  _configureTexture() {
    if (!this._gpu) return;
    const { device } = this._gpu;

    const w = Math.max(1, this._w|0);
    const h = Math.max(1, this._h|0);

    // recreate texture
    this._gpu.tex?.destroy?.();
    const tex = device.createTexture({
      size: { width: this._w, height: this._h },
      format: "rgba16float",
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
    });
    const view = tex.createView();

    this._gpu.tex = tex;
    this._gpu.view = view;

    this._gpu.bindGroup = device.createBindGroup({
      layout: this._gpu.pipeline.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: view },
        { binding: 1, resource: this._gpu.sampler },
        { binding: 2, resource: { buffer: this._gpu.paramBuf } },
      ],
    });

    // upload current data if any
    this._upload();
  }

  _writeParams() {
    if (!this._gpu) return;
    const mode = this._mode === "linear" ? 0 : this._mode === "reinhard" ? 1 : 2;
    const buf = new ArrayBuffer(16);
    const dv = new DataView(buf);
    dv.setFloat32(0, this._exposure, true);
    dv.setFloat32(4, this._gain, true);
    dv.setUint32(8, mode, true);
    dv.setUint32(12, 0, true);
    this._gpu.device.queue.writeBuffer(this._gpu.paramBuf, 0, buf);
  }

  _upload() {
    if (!this._gpu || !this._gpu.tex) return;
    if (!this._bits) return;
    if (this._bits.length !== this._w * this._h * 4) return;
    //if (this._bits.length !== this._w * this._h * 4) throw new Error("data length mismatch");

    // upload half-bits as raw bytes to rgba16float texture
    const bytes = new Uint8Array(this._bits.buffer);
    this._gpu.device.queue.writeTexture(
      { texture: this._gpu.tex },
      bytes,
      { bytesPerRow: this._w * 4 * 2, rowsPerImage: this._h },
      { width: this._w, height: this._h }
    );
  }

  _frame = () => {
    if (!this._gpu) return;
    const { device, ctx, pipeline, bindGroup } = this._gpu;
    const encoder = device.createCommandEncoder();
    const pass = encoder.beginRenderPass({
      colorAttachments: [{
        view: ctx.getCurrentTexture().createView(),
        loadOp: "clear",
        storeOp: "store",
      }],
    });
    pass.setPipeline(pipeline);
    if (bindGroup) pass.setBindGroup(0, bindGroup);
    pass.draw(6);
    pass.end();
    device.queue.submit([encoder.finish()]);
    this._raf = requestAnimationFrame(this._frame);
  };
}

customElements.define("image-hdr", ImageHDR);

export { ImageHDR };
