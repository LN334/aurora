import { net } from "electron";
import { upstreamHeaders } from "../pure/remote-headers";

/**
 * 取流前的 16KB 探针。
 *
 * 上游说「给你 320k 的地址」的时候，回的可能是 100 字节的空 m4a、防盗链的错误页，
 * 或者一段根本放不出声的数据。这种流照单全收的表现是：界面显示在播，进度条走，
 * 耳朵里没有声——最难查的一类。所以在把地址交给 <audio> 之前，先自己拉一小段看。
 *
 * 只读前 64KB：有的服务器不认 Range，会把整首歌塞过来，读完就 cancel。
 * 探针本身超时或网络失败时不算「假流」——那是探针的问题，让它照常播。
 */

export interface ProbeResult {
  /** 探针跑完了没有。false 表示超时/网络失败，结论不可信。 */
  resolved: boolean;
  status: number;
  bytes: number;
  contentType: string;
  /** 上游明确回的是空文件、错误页或 JSON 报错。 */
  fake: boolean;
  /** 人话原因，界面与日志都用它。 */
  reason: string;
}

const WANT_BYTES = 16384;
const CAP_BYTES = 65536;
const DEFAULT_TIMEOUT_MS = 4000;

/** 前几十字节像不像音频容器。认不出不代表放不了，只用来补充说明。 */
function looksLikeAudio(buf: Buffer): boolean {
  if (buf.length < 4) return false;
  if (buf[0] === 0x49 && buf[1] === 0x44 && buf[2] === 0x33) return true; // "ID3"
  const head = buf.subarray(0, 4).toString("latin1");
  if (head === "fLaC" || head === "OggS" || head === "RIFF") return true;
  if (buf.subarray(4, 8).toString("latin1") === "ftyp") return true; // m4a/mp4
  /* MPEG 帧同步：FF Ex / FF Fx。有些 mp3 前面带一大段 ID3v2 填充，往后扫一小段。 */
  for (let i = 0; i < Math.min(buf.length - 1, 2048); i++) {
    if (buf[i] === 0xff && (buf[i + 1] & 0xe0) === 0xe0) return true;
  }
  return false;
}

/** 只读到 cap 个字节就掐断，避免不认 Range 的服务器把整首歌灌进来。 */
async function readCapped(res: Response, cap: number): Promise<Buffer> {
  const body = res.body;
  if (!body) return Buffer.alloc(0);
  const reader = body.getReader();
  const chunks: Buffer[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      chunks.push(Buffer.from(value));
      total += value.length;
      if (total >= cap) break;
    }
  } finally {
    void reader.cancel().catch(() => undefined);
  }
  return Buffer.concat(chunks).subarray(0, cap);
}

export async function probeStream(url: string, timeoutMs = DEFAULT_TIMEOUT_MS): Promise<ProbeResult> {
  const base: ProbeResult = { resolved: false, status: 0, bytes: 0, contentType: "", fake: false, reason: "" };
  let target: URL;
  try {
    target = new URL(url);
  } catch {
    return { ...base, reason: "地址不合法" };
  }

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), Math.max(800, timeoutMs));
  try {
    const res = await net.fetch(target.toString(), {
      headers: { ...upstreamHeaders(target), range: "bytes=0-" + (WANT_BYTES - 1) },
      signal: ctrl.signal,
      redirect: "follow",
    });
    const type = (res.headers.get("content-type") ?? "").toLowerCase();
    const body = await readCapped(res, CAP_BYTES);
    const out: ProbeResult = {
      resolved: true,
      status: res.status,
      bytes: body.length,
      contentType: type,
      fake: false,
      reason: "",
    };

    /* 4xx/5xx：上游这次真的没给东西，换下一家。 */
    if (!res.ok) {
      out.fake = true;
      out.reason = "上游回 HTTP " + res.status;
      return out;
    }
    /* 几百字节的「音频」、防盗链的错误页、JSON 报错：都是假流。 */
    if (body.length < 4096) {
      out.fake = true;
      out.reason = "上游回的是空文件";
      return out;
    }
    if (type.startsWith("text/") || type.includes("json") || type.includes("html")) {
      out.fake = true;
      out.reason = "上游回的不是音频";
      return out;
    }
    if (!looksLikeAudio(body)) {
      /* 加密或非常见封装会认不出，因此只记一笔，不据此拦。 */
      out.reason = "认不出音频格式";
    }
    return out;
  } catch (err) {
    const timeout = ctrl.signal.aborted;
    return {
      ...base,
      reason: timeout ? "探针超时" : err instanceof Error ? err.message : "探针失败",
    };
  } finally {
    clearTimeout(timer);
  }
}
