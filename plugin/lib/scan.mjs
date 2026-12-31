/**
 * 扫描目录中的 PDF 文献，计算内容指纹用于去重。
 */
import { createHash } from 'node:crypto'
import { readdir, readFile, stat } from 'node:fs/promises'
import { basename, extname, join, resolve } from 'node:path'

const PDF_EXTENSIONS = new Set(['.pdf'])

/**
 * @param {string} dir 目录绝对路径
 * @param {{recursive?: boolean, limit?: number, hash?: boolean}} options
 * @returns {Promise<{root: string, count: number, files: object[], duplicates: object[], skipped: object[]}>}
 */
export async function scanPdfs(dir, options = {}) {
  const root = resolve(dir)
  const limit = Math.max(1, Math.min(Number(options.limit) || 500, 2000))
  const recursive = options.recursive !== false
  const hash = options.hash !== false
  const files = []
  const skipped = []

  async function walk(current) {
    let entries
    try {
      entries = await readdir(current, { withFileTypes: true })
    } catch (error) {
      skipped.push({ path: current, reason: `无法读取目录：${error.code ?? error.message}` })
      return
    }
    entries.sort((a, b) => a.name.localeCompare(b.name))
    for (const entry of entries) {
      if (files.length >= limit) return
      if (entry.name.startsWith('.')) continue
      const fullPath = join(current, entry.name)
      if (entry.isDirectory()) {
        if (recursive) await walk(fullPath)
        continue
      }
      const extension = extname(entry.name).toLowerCase()
      if (!PDF_EXTENSIONS.has(extension)) {
        skipped.push({ path: fullPath, reason: '非 PDF 文件' })
        continue
      }
      const info = await stat(fullPath)
      if (info.size === 0) {
        skipped.push({ path: fullPath, reason: '空文件（0 字节）' })
        continue
      }
      let contentId = null
      if (hash) {
        const buffer = await readFile(fullPath)
        contentId = `c-${createHash('sha256').update(buffer).digest('hex').slice(0, 12)}`
      }
      files.push({
        id: `f-${createHash('sha1').update(`${fullPath}:${info.size}`).digest('hex').slice(0, 10)}`,
        contentId,
        path: fullPath,
        name: basename(fullPath),
        sizeBytes: info.size,
        modifiedAt: info.mtime.toISOString(),
      })
    }
  }

  await walk(root)
  const seen = new Map()
  const duplicates = []
  for (const file of files) {
    if (!file.contentId) continue
    if (seen.has(file.contentId)) {
      duplicates.push({ contentId: file.contentId, kept: seen.get(file.contentId), duplicate: file.path })
    } else {
      seen.set(file.contentId, file.path)
    }
  }
  return {
    root,
    count: files.length,
    truncated: files.length >= limit,
    files,
    duplicates,
    skipped: skipped.slice(0, 20),
    skippedCount: skipped.length,
  }
}
