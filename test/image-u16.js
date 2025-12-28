// u16-image.js  (ESM)
// <u16-image> に Uint16Array を渡して表示（グレースケール）
// 使い方例:
//   import "./u16-image.js";
//   const el = document.querySelector("u16-image");
//   el.setImage(u16, w, h);           // u16: Uint16Array(length=w*h)
//   el.gain = 1.0; el.offset = 0.0;   // 任意（明るさ調整）

class ImageU16 extends HTMLElement {
  static get observedAttributes() { return ["width", "height"]; }

  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this.canvas = document.createElement("canvas");
    this.canvas.style.cssText = "display:block;width:100%;height:100%";
    this.shadowRoot.append(this.canvas);

    this._w = 0; this._h = 0;
    this._gain = 1.0;
    this._offset = 0.0;
    this._needsDraw = false;
  }

  get gain() { return this._gain; }
  set gain(v) { this._gain = +v; this._markDraw(); }

  get offset() { return this._offset; }
  set offset(v) { this._offset = +v; this._markDraw(); }

  connectedCallback() {
    this._syncSizeFromAttrs();
    this._initOnce();
  }

  attributeChangedCallback() {
    this._syncSizeFromAttrs();
    this._recreateTexturesIfReady();
    this._markDraw();
  }

  _syncSizeFromAttrs() {
    const w = parseInt(this.getAttribute("width") || "0", 10);
    const h = parseInt(this.getAttribute("height") || "0", 10);
    if (w > 0 && h > 0) {
      this._w = w; this._h = h;
      this.canvas.width = w;
      this.canvas.height = h;
    }
  }

  async _initOnce() {
    if (this._initPromise) return this._initPromise;
    this._initPromise = (async () => {
      if (!navigator.gpu) throw new Error("WebGPU not supported");

      this.adapter = await navigator.gpu.requestAdapter();
      if (!this.adapter) throw new Error("No GPU adapter");
      this.device = await this.adapter.requestDevice();

      this.context = this.canvas.getContext("webgpu");
      this.presentationFormat = navigator.gpu.getPreferredCanvasFormat();
      this.context.configure({
        device: this.device,
        format: this.presentationFormat,
        alphaMode: "premultiplied",
      });

      // Fullscreen triangle (no vertex buffer)
      const shader = /* wgsl */`
struct Params { gain: f32, offset: f32, invMax: f32, _pad: f32 };
@group(0) @binding(0) var srcTex : texture_2d<u32>;     // r16uint -> u32
@group(0) @binding(1) var samp : sampler;              // unused (kept simple)
@group(0) @binding(2) var<uniform> p : Params;

@vertex fn vs(@builtin(vertex_index) vid: u32) -> @builtin(position) vec4<f32> {
  // Fullscreen triangle
  var pos = array<vec2<f32>, 3>(
    vec2<f32>(-1.0, -1.0),
    vec2<f32>( 3.0, -1.0),
    vec2<f32>(-1.0,  3.0)
  );
  return vec4<f32>(pos[vid], 0.0, 1.0);
}

@fragment fn fs(@builtin(position) pos: vec4<f32>) -> @location(0) vec4<f32> {
  let x = i32(pos.x);
  let y = i32(pos.y);
  // clamp to texture bounds
  let dims = textureDimensions(srcTex);
  if (x < 0 || y < 0 || x >= i32(dims.x) || y >= i32(dims.y)) { return vec4<f32>(0.0); }

  let raw = textureLoad(srcTex, vec2<i32>(x, y), 0).x;  // 0..65535
  var v = (f32(raw) * p.invMax) * p.gain + p.offset;    // normalize+gain+offset
  v = clamp(v, 0.0, 1.0);
  return vec4<f32>(v, v, v, 1.0);
}
      `;

      this.pipeline = this.device.createRenderPipeline({
        layout: "auto",
        vertex: { module: this.device.createShaderModule({ code: shader }), entryPoint: "vs" },
        fragment: {
          module: this.device.createShaderModule({ code: shader }),
          entryPoint: "fs",
          targets: [{ format: this.presentationFormat }],
        },
        primitive: { topology: "triangle-list" },
      });

      this.paramBuf = this.device.createBuffer({
        size: 16,
        usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
      });

      this._recreateTexturesIfReady();
      this._markDraw();
    })();
    return this._initPromise;
  }

  _recreateTexturesIfReady() {
    if (!this.device || !this._w || !this._h) return;

    // r16uint texture for the uint16 image
    this.srcTex = this.device.createTexture({
      size: [this._w, this._h, 1],
      format: "r16uint",
      usage: GPUTextureUsage.COPY_DST | GPUTextureUsage.TEXTURE_BINDING,
    });

    this.bindGroup = this.device.createBindGroup({
      layout: this.pipeline.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: this.srcTex.createView() },
        { binding: 1, resource: this.device.createSampler() },
        { binding: 2, resource: { buffer: this.paramBuf } },
      ],
    });
  }

  _markDraw() {
    this._needsDraw = true;
    if (this._raf) return;
    this._raf = requestAnimationFrame(() => {
      this._raf = 0;
      if (this._needsDraw) this.draw();
    });
  }

  /**
   * Uint16Array のグレースケール画像を設定して表示
   * @param {Uint16Array} u16 - length = w*h
   * @param {number} w
   * @param {number} h
   */
  async setImage(u16, w, h) {
    if (!(u16 instanceof Uint16Array)) throw new Error("u16 must be Uint16Array");
    if (w <= 0 || h <= 0) throw new Error("invalid w/h");
    if (u16.length < w * h) throw new Error("u16 length too small");

    this.setAttribute("width", String(w));
    this.setAttribute("height", String(h));
    await this._initOnce();
    this._recreateTexturesIfReady();

    // WebGPU copyBufferToTexture requires bytesPerRow multiple of 256.
    const bytesPerPixel = 2;
    const unpaddedBPR = w * bytesPerPixel;
    const paddedBPR = (unpaddedBPR + 255) & ~255;
    const upload = (paddedBPR === unpaddedBPR)
      ? new Uint8Array(u16.buffer, u16.byteOffset, w * h * 2)
      : (() => {
          const out = new Uint8Array(paddedBPR * h);
          const src = new Uint8Array(u16.buffer, u16.byteOffset, w * h * 2);
          for (let y = 0; y < h; y++) {
            out.set(src.subarray(y * unpaddedBPR, (y + 1) * unpaddedBPR), y * paddedBPR);
          }
          return out;
        })();

    // staging buffer
    const buf = this.device.createBuffer({
      size: upload.byteLength,
      usage: GPUBufferUsage.COPY_SRC | GPUBufferUsage.MAP_WRITE,
      mappedAtCreation: true,
    });
    new Uint8Array(buf.getMappedRange()).set(upload);
    buf.unmap();

    const enc = this.device.createCommandEncoder();
    enc.copyBufferToTexture(
      { buffer: buf, bytesPerRow: paddedBPR },
      { texture: this.srcTex },
      { width: w, height: h, depthOrArrayLayers: 1 }
    );
    this.device.queue.submit([enc.finish()]);

    // staging buffer is no longer needed; let GC collect (or keep a pool if you want)
    this._markDraw();
  }

  draw() {
    if (!this.device || !this.pipeline || !this.bindGroup || !this.srcTex) return;
    this._needsDraw = false;

    // params: gain, offset, invMax(=1/65535), pad
    const invMax = 1.0 / 65535.0;
    const params = new Float32Array([this._gain, this._offset, invMax, 0]);
    this.device.queue.writeBuffer(this.paramBuf, 0, params.buffer);

    const texView = this.context.getCurrentTexture().createView();
    const enc = this.device.createCommandEncoder();
    const pass = enc.beginRenderPass({
      colorAttachments: [{
        view: texView,
        clearValue: { r: 0, g: 0, b: 0, a: 1 },
        loadOp: "clear",
        storeOp: "store",
      }],
    });
    pass.setPipeline(this.pipeline);
    pass.setBindGroup(0, this.bindGroup);
    pass.draw(3);
    pass.end();
    this.device.queue.submit([enc.finish()]);
  }
}

customElements.define("image-u16", ImageU16);

export { U16Image };
