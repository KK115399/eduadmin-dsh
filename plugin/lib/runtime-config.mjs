/**
 * 运行时配置：由 scripts/render-patch.mjs 生成，避免把绝对路径硬编码在代码里。
 */
import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

const CONFIG_URL = new URL('../runtime-config.json', import.meta.url)

const FALLBACK = {
  libraryHome: join(homedir(), 'eduadmin-data'),
  libraryName: '我的文献库',
}

let cached = null

/** 读取运行时配置（缺失时回退到 ~/eduadmin-data）。 */
export function runtimeConfig() {
  if (cached) return cached
  try {
    const parsed = JSON.parse(readFileSync(CONFIG_URL, 'utf8'))
    cached = { ...FALLBACK, ...parsed }
  } catch {
    cached = { ...FALLBACK }
  }
  return cached
}

/** 解析文献库根目录：显式参数 > 环境变量 > 运行时配置。 */
export function resolveHome(explicit) {
  if (explicit && String(explicit).trim()) return String(explicit).trim()
  if (process.env.LITMATRIX_HOME) return process.env.LITMATRIX_HOME
  return runtimeConfig().libraryHome
}
