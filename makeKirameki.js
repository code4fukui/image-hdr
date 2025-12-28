// 疑似乱数
const seed = 43758.5453;       // ノイズ用
function hash(n) {
  return fract(Math.sin(n) * seed);
}
function fract(x) {
  return x - Math.floor(x);
}

// HDR sparkle sample into Float16Array (RGBA float16)
export const makeKirameki = (width, height, opt = {}) => {
  const w = width;
  const h = height;
  const f16 = new Float16Array(w * h * 4);

  // キラメキパラメータ
  const glowStrength = opt.glowStrength ?? 1.0;     // 中心の放射光
  const rayStrength  = opt.rayStrength ?? 4.0;      // 光条（レイ）
  const sparkleStrength = opt.sparkleStrength ?? 20.0;  // 点滅ポイント

  // メイン生成ループ
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;

      // 正規化座標 (0-1)
      const uvx = x / w;
      const uvy = y / h;

      // 中心基準 (-1~1)
      const px = (uvx - 0.5) * 2.0;
      const py = (uvy - 0.5) * 2.0;

      const r2 = px * px + py * py;
      const r = Math.sqrt(r2) + 1e-6;

      // ===== ベース色（青～紫系） =====
      const rcol = 0.08 + 0.4 * uvy;
      const gcol = 0.10 + 0.3 * (1 - uvy);
      const bcol = 0.20 + 0.6 * uvx;

      // ===== HDR要素 =====
      // 核：中心の強い光（輝度 > 1）
      const core = glowStrength * Math.exp(-6.0 * r2);

      // 放射状の光条（レイ）
      const angle = Math.atan2(py, px);
      const rays = Math.max(Math.sin(angle * 10.0) * Math.cos(angle * 6.0), 0.0);
      const rayGlow = rayStrength * rays * Math.exp(-r * 3.0);

      // 細かいキラキラ（ノイズ sparkle）
      const noise = hash(x * 13.123 + y * 71.7);
      const sparkle = Math.pow(Math.max(noise - 0.85, 0.0), 5.0); // シャープで点状に
      const spark = sparkleStrength * sparkle;

      // 輝度合成 HDR → 値が 1 より大きいことがある, alpha は 1(不透明)
      f16[i    ] = rcol + 2.5 * core + 1.5 * rayGlow + spark;
      f16[i + 1] = gcol + 2.0 * core + 1.8 * rayGlow + spark;
      f16[i + 2] = bcol + 1.7 * core + 2.2 * rayGlow + spark;
      f16[i + 3] = 1.0;
    }
  }
  return { width, height, data: f16 };
};
