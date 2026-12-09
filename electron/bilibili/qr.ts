import { deflateSync } from "node:zlib";

/**
 * 自己画二维码。
 *
 * 四家音乐平台的扫码图都是上游直接给 data URL，B 站只给一串跳转链接
 * （`account.bilibili.com/h5/account-h5/auth/scan-web?qrcode_key=…`，131 字节），
 * 要自己把链接编成码。装个二维码库只为一张图不值当：本项目主进程零运行时依赖，
 * 打包体积和供应链都便宜。
 *
 * 只覆盖用得到的那一支：byte 模式（链接是 ASCII）、纠错等级 L（容量最大）、
 * 版本 1–10 自动取最小可容的那个。131 字节落在 v6（L 档 134 字节），所以从
 * v6 起是多块交织，RS 分块表按 ISO 18004 写死；用 jsQR 逐版本解码回读验证过。
 *
 * 对外两个函数：
 * - `qrMatrix(text)` 给矩阵（调试/验证用）；
 * - `qrPngDataUrl(text)` 给 <img src> 直接可用的 PNG。
 */

export interface QrMatrix {
  version: number;
  size: number;
  /** true 是深色模块。 */
  get(x: number, y: number): boolean;
}

/** 纠错等级 L 的分块表：总数据码字、块数、每块纠错码字。 */
const BLOCKS_L: Record<number, { data: number; blocks: number; ec: number }> = {
  1: { data: 19, blocks: 1, ec: 7 },
  2: { data: 34, blocks: 1, ec: 10 },
  3: { data: 55, blocks: 1, ec: 15 },
  4: { data: 80, blocks: 1, ec: 20 },
  5: { data: 108, blocks: 1, ec: 26 },
  6: { data: 136, blocks: 2, ec: 18 },
  7: { data: 156, blocks: 2, ec: 20 },
  8: { data: 194, blocks: 2, ec: 24 },
  9: { data: 232, blocks: 2, ec: 30 },
  10: { data: 274, blocks: 4, ec: 18 },
};

const MAX_VERSION = 10;

/** 版本 2 起才有校正图形，中心坐标按标准表；版本 1 没有。 */
const ALIGNMENT: Record<number, number[]> = {
  2: [6, 18],
  3: [6, 22],
  4: [6, 26],
  5: [6, 30],
  6: [6, 34],
  7: [6, 22, 38],
  8: [6, 24, 42],
  9: [6, 26, 46],
  10: [6, 28, 50],
};

/** 纠错等级 L 的两位编码。 */
const ECL_L = 1;

const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);

{
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255];
}

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

/** RS 生成多项式（最高次项系数固定为 1，不写进结果数组）。 */
function rsDivisor(degree: number): Uint8Array {
  const result = new Uint8Array(degree);
  result[degree - 1] = 1;
  let root = 1;
  for (let i = 0; i < degree; i++) {
    for (let j = 0; j < degree; j++) {
      result[j] = gfMul(result[j], root);
      if (j + 1 < degree) result[j] ^= result[j + 1];
    }
    root = gfMul(root, 2);
  }
  return result;
}

function rsRemainder(data: Uint8Array, divisor: Uint8Array): Uint8Array {
  const result = new Uint8Array(divisor.length);
  for (const byte of data) {
    const factor = byte ^ result[0];
    result.copyWithin(0, 1);
    result[result.length - 1] = 0;
    for (let i = 0; i < result.length; i++) result[i] ^= gfMul(divisor[i], factor);
  }
  return result;
}

function capacityOf(version: number): number {
  const spec = BLOCKS_L[version];
  /* 4 位模式 + 长度字段；v1–9 是 8 位，v10 起 16 位。 */
  const lengthBits = version < 10 ? 8 : 16;
  return (spec.data * 8 - 4 - lengthBits) >> 3;
}

function bitAt(value: number, index: number): boolean {
  return ((value >>> index) & 1) !== 0;
}

/** 位流：模式 0100 + 字符数 + 数据字节；补终止符与填充字节到整块数据码字。 */
function encodeData(bytes: Uint8Array, version: number): Uint8Array {
  const spec = BLOCKS_L[version];
  const bits: number[] = [];
  const push = (value: number, length: number): void => {
    for (let i = length - 1; i >= 0; i--) bits.push((value >>> i) & 1);
  };
  push(0b0100, 4);
  push(bytes.length, version < 10 ? 8 : 16);
  for (const byte of bytes) push(byte, 8);
  const capacity = spec.data * 8;
  push(0, Math.min(4, capacity - bits.length));
  while (bits.length % 8 !== 0) bits.push(0);
  for (let pad = 0xec; bits.length < capacity; pad ^= 0xec ^ 0x11) push(pad, 8);
  const out = new Uint8Array(spec.data);
  for (let i = 0; i < bits.length; i += 8) {
    let byte = 0;
    for (let j = 0; j < 8; j++) byte = (byte << 1) | bits[i + j];
    out[i >> 3] = byte;
  }
  return out;
}

/** 分块求纠错，再按列交错成最终码字流。 */
function interleave(data: Uint8Array, version: number): Uint8Array {
  const spec = BLOCKS_L[version];
  const divisor = rsDivisor(spec.ec);
  const short = Math.floor(spec.data / spec.blocks);
  const longer = spec.data % spec.blocks;
  const chunks: Uint8Array[] = [];
  const remainders: Uint8Array[] = [];
  let offset = 0;
  for (let i = 0; i < spec.blocks; i++) {
    /* 码字有余数时长块排在后面：ISO 18004 的块表就是按长度递增给的，
       交错读列也要按这个顺序，短块在前。 */
    const length = short + (i >= spec.blocks - longer ? 1 : 0);
    const chunk = data.subarray(offset, offset + length);
    offset += length;
    chunks.push(chunk);
    remainders.push(rsRemainder(chunk, divisor));
  }
  const out: number[] = [];
  for (let j = 0; j <= short; j++) {
    for (const chunk of chunks) if (j < chunk.length) out.push(chunk[j]);
  }
  for (let j = 0; j < spec.ec; j++) {
    for (const remainder of remainders) out.push(remainder[j]);
  }
  return Uint8Array.from(out);
}

function buildMatrix(version: number, codewords: Uint8Array): QrMatrix {
  const size = version * 4 + 17;
  const modules: boolean[][] = Array.from({ length: size }, () => new Array<boolean>(size).fill(false));
  const reserved: boolean[][] = Array.from({ length: size }, () =>
    new Array<boolean>(size).fill(false),
  );

  const set = (x: number, y: number, dark: boolean): void => {
    modules[y][x] = dark;
    reserved[y][x] = true;
  };

  const finder = (cx: number, cy: number): void => {
    for (let dy = -4; dy <= 4; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        const x = cx + dx;
        const y = cy + dy;
        if (x < 0 || x >= size || y < 0 || y >= size) continue;
        const distance = Math.max(Math.abs(dx), Math.abs(dy));
        set(x, y, distance !== 2 && distance !== 4);
      }
    }
  };

  finder(3, 3);
  finder(size - 4, 3);
  finder(3, size - 4);

  for (let i = 8; i < size - 8; i++) {
    set(i, 6, i % 2 === 0);
    set(6, i, i % 2 === 0);
  }

  for (const cx of ALIGNMENT[version] ?? []) {
    for (const cy of ALIGNMENT[version] ?? []) {
      /* 角落那三个位置已经被图形占用，跳过。 */
      if ((cx === 6 && cy === 6) || (cx === 6 && cy === size - 7) || (cx === size - 7 && cy === 6)) {
        continue;
      }
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          const distance = Math.max(Math.abs(dx), Math.abs(dy));
          set(cx + dx, cy + dy, distance !== 1);
        }
      }
    }
  }

  /* 格式信息与版本信息先占位，真正填在掩码选完以后。 */
  const reserveFormat = (): void => {
    for (let i = 0; i <= 8; i++) {
      if (i !== 6) {
        set(8, i, false);
        set(i, 8, false);
      }
    }
    for (let i = 0; i < 8; i++) {
      set(8, size - 1 - i, false);
      set(size - 1 - i, 8, false);
    }
    set(8, size - 8, true);
  };
  reserveFormat();

  if (version >= 7) {
    const bits = versionInfoBits(version);
    for (let i = 0; i < 18; i++) {
      const dark = bitAt(bits, i);
      const a = size - 11 + (i % 3);
      const b = Math.floor(i / 3);
      set(a, b, dark);
      set(b, a, dark);
    }
  }

  let bitIndex = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert++) {
      for (let j = 0; j < 2; j++) {
        const x = right - j;
        const upward = ((right + 1) & 2) === 0;
        const y = upward ? size - 1 - vert : vert;
        if (!reserved[y][x] && bitIndex < codewords.length * 8) {
          modules[y][x] = bitAt(codewords[bitIndex >> 3], 7 - (bitIndex & 7));
          bitIndex++;
        }
      }
    }
  }

  const maskOf = (mask: number) => (x: number, y: number): boolean => {
    switch (mask) {
      case 0:
        return (x + y) % 2 === 0;
      case 1:
        return y % 2 === 0;
      case 2:
        return x % 3 === 0;
      case 3:
        return (x + y) % 3 === 0;
      case 4:
        return (Math.floor(y / 2) + Math.floor(x / 3)) % 2 === 0;
      case 5:
        return ((x * y) % 2) + ((x * y) % 3) === 0;
      case 6:
        return (((x * y) % 2) + ((x * y) % 3)) % 2 === 0;
      default:
        return (((x + y) % 2) + ((x * y) % 3)) % 2 === 0;
    }
  };

  const applyMask = (mask: number): void => {
    const test = maskOf(mask);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        if (!reserved[y][x] && test(x, y)) modules[y][x] = !modules[y][x];
      }
    }
  };

  const drawFormat = (mask: number): void => {
    const data = (ECL_L << 3) | mask;
    let rem = data;
    for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
    const bits = ((data << 10) | rem) ^ 0x5412;
    for (let i = 0; i <= 5; i++) modules[i][8] = bitAt(bits, i);
    modules[7][8] = bitAt(bits, 6);
    modules[8][8] = bitAt(bits, 7);
    modules[8][7] = bitAt(bits, 8);
    for (let i = 9; i < 15; i++) modules[8][14 - i] = bitAt(bits, i);
    for (let i = 0; i < 8; i++) modules[8][size - 1 - i] = bitAt(bits, i);
    for (let i = 8; i < 15; i++) modules[size - 15 + i][8] = bitAt(bits, i);
    modules[size - 8][8] = true;
  };

  const penalty = (): number => {
    let score = 0;
    const line = (values: boolean[]): number => {
      let total = 0;
      let run = 1;
      for (let i = 1; i < values.length; i++) {
        if (values[i] === values[i - 1]) {
          run++;
          if (run === 5) total += 3;
          else if (run > 5) total++;
        } else {
          run = 1;
        }
      }
      /* 1011101 且两侧各有四个白模块，算一次 40 分。 */
      for (let i = 0; i + 6 < values.length; i++) {
        const window = values.slice(i, i + 7);
        if (window.join("") === "1011101") {
          const before = values.slice(Math.max(0, i - 4), i);
          const after = values.slice(i + 7, i + 11);
          if (before.every((v) => !v) || after.every((v) => !v)) total += 40;
        }
      }
      return total;
    };
    for (let i = 0; i < size; i++) {
      score += line(modules[i]);
      score += line(Array.from({ length: size }, (_v, j) => modules[j][i]));
    }
    for (let y = 0; y < size - 1; y++) {
      for (let x = 0; x < size - 1; x++) {
        const value = modules[y][x];
        if (
          value === modules[y][x + 1] &&
          value === modules[y + 1][x] &&
          value === modules[y + 1][x + 1]
        ) {
          score += 3;
        }
      }
    }
    const dark = modules.reduce((sum, row) => sum + row.filter(Boolean).length, 0);
    const ratio = (dark * 100) / (size * size);
    score += Math.floor(Math.abs(ratio - 50) / 5) * 10;
    return score;
  };

  let best = 0;
  let bestScore = Number.POSITIVE_INFINITY;
  for (let mask = 0; mask < 8; mask++) {
    applyMask(mask);
    drawFormat(mask);
    const score = penalty();
    if (score < bestScore) {
      bestScore = score;
      best = mask;
    }
    applyMask(mask);
  }
  applyMask(best);
  drawFormat(best);

  return {
    version,
    size,
    get: (x: number, y: number) => modules[y][x] === true,
  };
}

/** 版本信息：6 位版本号 + 12 位 BCH；v7 起才画。 */
function versionInfoBits(version: number): number {
  let rem = version;
  for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
  return (version << 12) | rem;
}

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ ((crc & 1) * 0xedb88320);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type: string, body: Uint8Array): Buffer {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(body.length, 0);
  const name = Buffer.from(type, "ascii");
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([name, body])), 0);
  return Buffer.concat([length, name, body, crc]);
}

/**
 * 白底黑码的灰度 PNG，每模块 `scale` 像素、四周留 `margin` 个模块的静区。
 *
 * 灰度（色彩类型 0）比 RGBA 小一半：扫码只需要亮暗，主进程也不必给每个像素
 * 拼四个通道。
 */
export function qrPngDataUrl(text: string, scale = 5, margin = 4): string {
  const matrix = qrMatrix(text);
  const modules = matrix.size + margin * 2;
  const pixels = modules * scale;
  const stride = pixels + 1;
  const raw = Buffer.alloc(stride * pixels, 0);

  for (let y = 0; y < pixels; y++) {
    const row = y * stride;
    raw[row] = 0;
    const moduleY = Math.floor(y / scale) - margin;
    for (let x = 0; x < pixels; x++) {
      const moduleX = Math.floor(x / scale) - margin;
      const dark =
        moduleX >= 0 && moduleX < matrix.size && moduleY >= 0 && moduleY < matrix.size
          ? matrix.get(moduleX, moduleY)
          : false;
      raw[row + 1 + x] = dark ? 0 : 255;
    }
  }

  const header = Buffer.alloc(13);
  header.writeUInt32BE(pixels, 0);
  header.writeUInt32BE(pixels, 4);
  header[8] = 8;
  header[9] = 0;
  header[10] = 0;
  header[11] = 0;
  header[12] = 0;

  const png = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", new Uint8Array(0)),
  ]);
  return "data:image/png;base64," + png.toString("base64");
}

/** 编成矩阵；放不下就向上抛，别静默给一张扫不出的码。 */
export function qrMatrix(text: string): QrMatrix {
  const bytes = new Uint8Array(Buffer.from(text, "utf8"));
  let version = 0;
  for (let candidate = 1; candidate <= MAX_VERSION; candidate++) {
    if (capacityOf(candidate) >= bytes.length) {
      version = candidate;
      break;
    }
  }
  if (!version) {
    throw new Error("内容太长，超过版本 " + MAX_VERSION + " 的容量（" + capacityOf(MAX_VERSION) + " 字节）");
  }
  const data = encodeData(bytes, version);
  return buildMatrix(version, interleave(data, version));
}
