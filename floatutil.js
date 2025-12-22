const _f32 = new Float32Array(1);
const _u32 = new Uint32Array(_f32.buffer);

// JS Number -> half bits (uint16)
export function f32ToF16Bits(x) {
  _f32[0] = x;
  const f = _u32[0];
  const sign = (f >>> 16) & 0x8000;
  const exp  = (f >>> 23) & 0xff;
  const mant = f & 0x7fffff;

  if (exp === 0xff) { // NaN/Inf
    if (mant === 0) return sign | 0x7c00;
    return sign | 0x7c00 | 0x0200;
  }

  const e = exp - 127 + 15;

  if (e <= 0) { // subnormal/zero
    if (e < -10) return sign;
    const m = mant | 0x800000;
    const shift = 1 - e;

    const halfMant0 = (m >>> (shift + 13));
    const roundBit = (m >>> (shift + 12)) & 1;
    const sticky = (m & ((1 << (shift + 12)) - 1)) ? 1 : 0;
    const halfMant = halfMant0 + (roundBit & (sticky | (halfMant0 & 1)));

    return sign | (halfMant & 0x03ff);
  }

  if (e >= 31) return sign | 0x7c00; // overflow -> Inf

  let halfMant0 = mant >>> 13;
  const round = (mant >>> 12) & 1;
  const sticky = (mant & 0xfff) ? 1 : 0;
  let halfMant = halfMant0 + (round & (sticky | (halfMant0 & 1)));

  if (halfMant === 0x400) { // mant overflow -> exp++
    halfMant = 0;
    const ee = e + 1;
    if (ee >= 31) return sign | 0x7c00;
    return sign | (ee << 10);
  }

  return sign | (e << 10) | (halfMant & 0x03ff);
}

export function packFloat16RGBAtoBitsU16(f16values /* Float16Array or Float32Array */) {
  // Float16Array の要素アクセスは JS Number になるので、その値を half bits に pack し直す
  const out = new Uint16Array(f16values.length);
  for (let i = 0; i < f16values.length; i++) out[i] = f32ToF16Bits(f16values[i]);
  return out;
}