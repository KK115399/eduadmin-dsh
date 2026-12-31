/**
 * 批量导入：扫描目录 → 抽取 PDF 文本 → 生成待精读卡片 → 归档副本。
 *
 * 导入只做“确定性”的工作：题名/作者/年份来自排版启发式，方法、结论等留空，
 * 由后续 Subagent 精读补齐；这样导入速度可控，也不会编造学术判断。
 */
import { copyFile, mkdir } from 'node:fs/promises'
import { basename, extname, join } from 'node:path'
import { extractPdfText } from './pdf.mjs'
import { metadataCandidates } from './heuristics.mjs'
import { scanPdfs } from './scan.mjs'
import { ensureDir, loadLibrary, normalizeTitle, saveLibrary, upsertPaper } from './store.mjs'
import { formatGbt7714 } from './gbt7714.mjs'

/** 明显不是题名的行：日期、刊头、栏目名。 */
function isNoiseTitle(line) {
  const value = String(line ?? '').trim()
  if (value.length < 4) return true
  return /^\d{4}\s*年\s*(\d{1,2}\s*月)?$/.test(value)
    || /^第\s*\d+\s*[卷期]/.test(value)
    || /^\d{4}\s*年\s*第\s*\d+\s*期$/.test(value)
    || /^(中图分类号|文献标识码|文章编号|收稿日期)/.test(value)
}

/**
 * 题名选择：文件名（知网常见“标题_作者.pdf”）优先，其次才是正文首屏候选。
 * 两者都不可用时回退文件名去扩展名。
 */
function pickTitle(meta, filePath) {
  const fromName = String(meta.titleFromFilename ?? '').trim()
  const candidate = (meta.titleCandidates ?? []).find((line) => !isNoiseTitle(line))
  if (fromName.length >= 4 && !/^[\d\s._-]+$/.test(fromName)) return fromName
  return candidate ?? basename(filePath)
}

const PROTECTED = ['method', 'design', 'sample', 'dataSource', 'analysis', 'framework',
  'researchModel', 'findings', 'limitations', 'implications', 'reference',
  'evidence', 'status', 'confidence', 'authors', 'year', 'venue', 'doi', 'abstract', 'keywords']

/**
 * 重复导入时保护已精读的字段：已有非空值优先，导入只补空缺。
 * 题名始终采用本次的文件名候选（通常比首屏噪声更可靠）。
 */
function mergeImportCard(prev, card) {
  if (!prev) return card
  const merged = { ...card }
  for (const key of PROTECTED) {
    const before = prev[key]
    const hasBefore = Array.isArray(before) ? before.length > 0 : before !== undefined && before !== null && before !== ''
    if (!hasBefore) continue
    if (key === 'confidence') {
      merged.confidence = Math.max(Number(before) || 0, Number(card.confidence) || 0)
    } else {
      merged[key] = before
    }
  }
  merged.title = card.title
  return merged
}

/** 归档文件名：保留可读题名，去掉路径分隔符。 */
function archiveName(id, filePath) {
  const base = basename(filePath, extname(filePath)).replace(/[\\/:*?"<>|]/g, '_').slice(0, 80)
  return `${id}-${base}${extname(filePath)}`
}

/**
 * 批量导入目录中的 PDF。
 * @param {string} home 文献库根目录
 * @param {string} dir 待导入目录（绝对路径）
 * @param {{recursive?: boolean, archive?: boolean, limit?: number}} options
 * @returns {Promise<object>} 汇总结果
 */
export async function importFolder(home, dir, options = {}) {
  const scan = await scanPdfs(dir, { recursive: options.recursive !== false, limit: options.limit ?? 50 })
  if (scan.count === 0) {
    return {
      ok: false,
      reason: '目录中没有可导入的 PDF',
      dir: scan.root,
      imported: 0, updated: 0, failed: 0,
      files: [], skipped: scan.skipped,
    }
  }

  const library = await loadLibrary(home)
  const archiveDir = await ensureDir(join(home, 'archive'))
  const results = []
  let imported = 0
  let updated = 0

  for (const file of scan.files) {
    try {
      const extracted = await extractPdfText(file.path, { maxPages: 20 })
      const meta = metadataCandidates(extracted.pages, file.path)
      const title = pickTitle(meta, file.path).trim()
      const card = {
        title,
        authors: meta.authorCandidates.length > 0 ? meta.authorCandidates : (meta.authorFromFilename ?? []),
        year: meta.year,
        venue: (meta.venueCandidates[0] ?? '').trim() || undefined,
        doi: meta.doi ?? undefined,
        abstract: meta.abstract ?? undefined,
        keywords: meta.keywords ?? [],
        method: '未标注',
        status: extracted.chars < 50 ? 'needs-ocr' : 'imported',
        confidence: extracted.chars < 50 ? 0.1 : 0.35,
        path: file.path,
        contentId: file.contentId,
      }
      card.reference = formatGbt7714(card, 0).replace(/^佚名\. /, '')
      const prevEntry = Object.entries(library.papers).find(([, paper]) =>
        (file.contentId && paper.contentId === file.contentId)
        || normalizeTitle(paper.title) === normalizeTitle(title))
      const merged = mergeImportCard(prevEntry?.[1], card)
      const { id, created } = upsertPaper(library, merged, { id: prevEntry?.[0] })
      let archived = null
      if (options.archive !== false) {
        const target = join(archiveDir, archiveName(id, file.path))
        await copyFile(file.path, target)
        archived = target
      }
      if (created) imported += 1
      else updated += 1
      results.push({
        file: file.path, id, created, archived,
        title, pages: extracted.pageCount, chars: extracted.chars,
        hasTextLayer: extracted.chars >= 50,
        status: merged.status,
      })
    } catch (error) {
      results.push({ file: file.path, created: false, status: 'failed', reason: error?.message ?? String(error) })
    }
  }

  await saveLibrary(home, library)
  return {
    ok: true,
    dir: scan.root,
    total: scan.count,
    imported,
    updated,
    failed: results.filter((item) => item.status === 'failed').length,
    needsOcr: results.filter((item) => item.status === 'needs-ocr').length,
    files: results,
    skipped: scan.skipped,
    libraryPath: join(home, 'library.json'),
  }
}

/** 确保归档目录存在（供外部调用）。 */
export async function prepareArchive(home) {
  await mkdir(join(home, 'archive'), { recursive: true })
}
