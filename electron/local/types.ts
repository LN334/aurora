/** 本机曲目：库里的最小形状，跨到渲染层的那一份。 */
export interface LocalTrack {
  /** 绝对路径，同时是播放身份（会被编码成 aurora-media 的 id）。 */
  path: string
  title: string
  artist: string
  album: string
  /** 秒；解析不出来是 0。 */
  duration: number
  /** 属于哪个扫描目录（用户加的根）。 */
  dir: string
  /** 从文件里抽出来的封面地址（aurora-media://），没有就缺省。 */
  cover?: string
}

export interface LocalLibrary {
  dirs: string[]
  tracks: LocalTrack[]
}
