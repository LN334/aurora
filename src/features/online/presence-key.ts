import { normalizeName } from './unify.ts'

/**
 * 「这张专辑 / 这位艺人」在缓存里的键。
 *
 * 单独成文件：`presence.ts` 里有 React，`node --test` 进不来，而键的归一规则
 * 值得单测（同一张专辑换个空格、换种括号写法不该各占一条缓存）。
 */
export function presenceKey(
  kind: 'album' | 'artist',
  target: { name: string; artistName?: string }
): string {
  const name = normalizeName(target.name)
  return kind === 'album' ? `alb:${name}|${normalizeName(target.artistName ?? '')}` : `art:${name}`
}
