/**
 * URL builders for the private media scheme.
 *
 * Kept in their own module with no imports so both the audio engine and the
 * library-source layer can use them without a circular dependency.
 */

export const MEDIA_SCHEME = 'aurora-media'

/**
 * Stream URL for a local audio file.
 *
 * The path is fully percent-encoded and placed in a single path segment, which
 * avoids the ambiguity of putting a Windows drive letter into a URL path.
 */
export function mediaUrl(filePath: string): string {
  return `${MEDIA_SCHEME}://file/${encodeURIComponent(filePath)}`
}

/**
 * Cover art for a track, resolved main-side (embedded tag, then folder image).
 *
 * `px` 是可选的缩略边长：给出时主进程用 nativeImage 把它缩到这个尺寸再发。
 * 列表行只显示 40px，而内嵌封面常见 1000×1000——一张解码就是 4 MB 位图，
 * 几百行叠起来是几百兆常驻内存。不给就还是原图（播放页、舞台要的就是大的）。
 */
export function artUrl(filePath: string, px?: number): string {
  const size = px && px > 0 ? `${Math.round(px)}/` : ''
  return `${MEDIA_SCHEME}://art/${size}${encodeURIComponent(filePath)}`
}

/**
 * The scheme for media that lives on someone else's server.
 *
 * Online audio and artwork cannot be pointed at directly: the production CSP
 * allows no external origins, and the engine routes its element through Web
 * Audio, which silences any source the page is not allowed to read. Both the
 * audio element and the artwork therefore ask the main process for a
 * same-origin URL, and the main process fetches the upstream address with
 * Range support. The upstream URL is encoded into a single path segment so no
 * query string, fragment or ampersand in it can be mistaken for a parameter of
 * our own.
 */
export const REMOTE_SCHEME = 'aurora-remote'

/** Proxy URL for an upstream audio stream. */
export function remoteStreamUrl(upstream: string): string {
  return `${REMOTE_SCHEME}://stream/${encodeURIComponent(upstream)}`
}

/**
 * Proxy URL for an upstream image (cover art).
 *
 * `px` 是可选的缩略尺寸：给出时主进程把图缩到不超过这个边长再交给页面。
 * 列表行封面只显示 40px，而源图常见 600px——一张解码就是一兆多的位图，
 * 几百行叠起来是几十兆常驻内存，而屏幕上根本看不出差别。
 */
/**
 * 一起听的房间转发音频。
 *
 * 与 remoteStreamUrl 只差一个 relay 前缀：房主在局域网里开房时，转发地址是
 * `http://192.168.x.x:port/stream/<令牌>`，而普通代理通道刻意不放行私网地址。
 * 这条通道就是为它开的——页面仍从自己的 origin 取流，CSP 不用为房间放宽。
 */
export function relayStreamUrl(upstream: string): string {
  return `${REMOTE_SCHEME}://stream/relay/${encodeURIComponent(upstream)}`
}

/**
 * 封面请求的尺寸梯级。
 *
 * 以前每个界面各要一个尺寸：列表 96、快捷卡 120、专辑行 240、卡片 300/360、
 * 详情 400。主进程的封面缓存按「尺寸 + 上游地址」分开存，于是同一张封面从首页
 * 点进详情**要再下一次 400 的那份**——明明上一页刚把它拉过。梯级把近似的尺寸
 * 并成一档：卡片 360 与详情 400 都要 400 那份，点进详情时缓存里直接有。
 *
 * 只并「眼睛看不出差别」的档：96 的列表行不会被抬到 400（几十行一起放大很亏），
 * 1000 的大图另有自己一档（舞台、播放页大封面）。
 */
const COVER_STEPS = [64, 96, 128, 240, 400, 1000]

/** 把任意请求尺寸抬到梯级上最近的一档（取上限，宁大勿糊）。 */
export function coverStep(px: number): number {
  if (!Number.isFinite(px) || px <= 0) return 0
  for (const step of COVER_STEPS) if (px <= step) return step
  return COVER_STEPS[COVER_STEPS.length - 1]
}

export function remoteImageUrl(upstream: string, px?: number): string {
  /*
   * 已经带 `param=` 的地址是网易云图床按尺寸给过的小图（见 sizedImage），
   * 主进程再缩一次只会多花一次解码和重编码，画质还掉一档。
   */
  const step = px && px > 0 ? coverStep(px) : 0
  const size = step > 0 && !/[?&]param=/.test(upstream) ? `n${step}/` : ''
  return `${REMOTE_SCHEME}://image/${size}${encodeURIComponent(upstream)}`
}

/**
 * 在线音频的本地缓存地址。
 *
 * 与 remoteStreamUrl 的区别只有 key：上游地址是带你签名和过期时间的临时
 * 地址，每次播放都不一样，拿它当缓存键等于永不命中。key 由「平台:歌曲 id」
 * 组成，主进程用它找磁盘上的文件；上游地址排在后面，只在第一次播放时被
 * 真正请求。命中之后，这个 URL 里那段 http 地址根本不会被用到。
 */
export const CACHE_SCHEME = 'aurora-cache'

export function cachedStreamUrl(key: string, upstream: string): string {
  return `${CACHE_SCHEME}://audio/${encodeURIComponent(key)}/${encodeURIComponent(upstream)}`
}

/**
 * 按显示尺寸向图片 CDN 要缩放版。
 *
 * 网易云的图床支持 `?param=WxY`：同一张封面原图 800KB，200×200 只有 39KB，
 * 解码成位图后的差距是 4MB 对 160KB。卡片和头像本来就只显示一两百像素，
 * 拿原图既不快也占内存。非网易云域名原样返回，免得给别人的 CDN 加怪参数。
 */
export function sizedImage(upstream: string, px: number): string {
  try {
    const url = new URL(upstream)
    if (!/(^|\.)music\.126\.net$/.test(url.hostname)) return upstream
    /*
     * 网易云有些歌单封面带着客户端内部的视图参数一起回来：
     * `?imageView=1&thumbnail=800y800&enlarge=1|imageView%3D1&watermark=…`
     * 那串嵌套编码里的竖线会让图床直接回 400（一张 175 字节的伪图），
     * 浏览器画出来就是碎图。图床只认路径 + param，其余参数一律丢掉——
     * 顺带把地址缩短了一大截。
     */
    url.search = ''
    /* 与 remoteImageUrl 共用梯级：同一张封面在卡片和详情页拿到同一个地址。 */
    const step = coverStep(px)
    url.searchParams.set('param', `${step}y${step}`)
    return url.toString()
  } catch {
    return upstream
  }
}
