/**
 * 文献库存储：`<home>/library.json` 的读写、字段规范化与检索。
 * Host 工具与 MCP 服务共用同一份文件格式，因此两边可以交替使用。
 */
import { createHash } from 'node:crypto'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'

/** 教育管理领域常用的研究方法代码（模型可扩展，但统计按这些归类）。 */
export const METHOD_CODES = [
  '量化研究',
  '质性研究',
  '混合方法',
  '设计研究',
  '文献综述',
  '元分析',
  '思辨研究',
  '案例研究',
  '未标注',
]

/** 卡片中必须出现的字段（为空时进入质量审计报告）。 */
export const REQUIRED_FIELDS = ['title', 'year', 'method', 'findings']

const ARRAY_FIELDS = ['authors', 'keywords', 'findings', 'limitations', 'implications', 'tags']

/** 稳定的文献 id：路径 + 文件名 + 大小 + 修改时间的短哈希。 */
export function paperId(filePath, stat) {
  const h = createHash('sha1')
  h.update(String(filePath))
  if (stat) h.update(`${stat.size}:${Math.floor(stat.mtimeMs)}`)
  return `p-${h.digest('hex').slice(0, 10)}`
}

/** 由正文内容计算内容指纹，用于跨目录识别同一篇 PDF。 */
export function contentId(buffer) {
  return `c-${createHash('sha256').update(buffer).digest('hex').slice(0, 12)}`
}

/** 空文献库。 */
export function emptyLibrary() {
  return { version: 1, updatedAt: new Date().toISOString(), papers: {} }
}

/** 文献库文件绝对路径。 */
export function libraryPath(home) {
  return join(home, 'library.json')
}

/** 读取文献库；文件不存在时返回空库。 */
export async function loadLibrary(home) {
  try {
    const raw = await readFile(libraryPath(home), 'utf8')
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || typeof parsed.papers !== 'object') {
      throw new Error('library.json 结构不正确（缺少 papers 对象）')
    }
    return { version: parsed.version ?? 1, updatedAt: parsed.updatedAt ?? null, papers: parsed.papers }
  } catch (error) {
    if (error && error.code === 'ENOENT') return emptyLibrary()
    throw error
  }
}

/** 原子写入文献库（先写临时文件再 rename）。 */
export async function saveLibrary(home, library) {
  await mkdir(home, { recursive: true })
  const target = libraryPath(home)
  const tmp = `${target}.tmp-${process.pid}`
  library.version = 1
  library.updatedAt = new Date().toISOString()
  await writeFile(tmp, JSON.stringify(library, null, 2), 'utf8')
  await rename(tmp, target)
  return target
}

/** 把字符串或数组规范成去重后的非空字符串数组。 */
export function toStringArray(value) {
  if (value === undefined || value === null || value === '') return []
  const list = Array.isArray(value) ? value : String(value).split(/[;；、,，\n]/)
  return [...new Set(list.map((item) => String(item).trim()).filter(Boolean))]
}

/** 把 "2021" / "2021年" / 2021 规范成整数年份。 */
export function toYear(value) {
  if (value === undefined || value === null || value === '') return null
  const match = String(value).match(/(19|20)\d{2}/)
  return match ? Number(match[0]) : null
}

/** 规范化一张文献卡片：补齐默认值、统一数组字段与年份。 */
export function normalizeCard(input) {
  const card = {}
  const source = input && typeof input === 'object' ? input : {}
  const mapping = {
    title: 'title', fileName: 'fileName', path: 'path', venue: 'venue', doi: 'doi',
    method: 'method', design: 'design', sample: 'sample', dataSource: 'dataSource',
    analysis: 'analysis', framework: 'framework', status: 'status', abstract: 'abstract',
    sourceId: 'contentId', researchModel: 'researchModel', reference: 'reference',
    note: 'note', type: 'type',
  }
  for (const [field, key] of Object.entries(mapping)) {
    const value = source[key] ?? source[field]
    if (value !== undefined && value !== null && value !== '') card[field] = String(value).trim()
  }
  const year = toYear(source.year)
  if (year) card.year = year
  for (const field of ARRAY_FIELDS) {
    const value = toStringArray(source[field])
    if (value.length > 0) card[field] = value
  }
  // evidence 是对象数组（页码 + 原文），不能走字符串数组的规范化。
  if (Array.isArray(source.evidence)) {
    const evidence = source.evidence
      .filter((item) => item && typeof item === 'object' && (item.page !== undefined || item.quote !== undefined))
      .map((item) => ({
        page: Number.isFinite(Number(item.page)) ? Number(item.page) : 0,
        quote: String(item.quote ?? '').slice(0, 200),
      }))
    if (evidence.length > 0) card.evidence = evidence
  }
  if (source.confidence !== undefined && source.confidence !== null && source.confidence !== '') {
    const confidence = Number(source.confidence)
    if (Number.isFinite(confidence)) card.confidence = Math.min(1, Math.max(0, confidence))
  }
  if (!card.status) card.status = 'coded'
  card.updatedAt = new Date().toISOString()
  return card
}

/** 合并新卡片到文献库：按 id、内容指纹或规范化题名识别同一篇文献。 */
export function upsertPaper(library, input, options = {}) {
  const card = normalizeCard(input)
  if (!card.title) throw new Error('缺少 title：一张文献卡片至少需要题名')
  const normalizedTitle = normalizeTitle(card.title)
  let id = options.id
  if (!id && card.contentId) {
    id = Object.keys(library.papers).find((key) => library.papers[key].contentId === card.contentId)
  }
  if (!id) {
    id = Object.keys(library.papers).find((key) => normalizeTitle(library.papers[key].title) === normalizedTitle)
  }
  const created = !id
  id = id ?? `p-${createHash('sha1').update(normalizedTitle).digest('hex').slice(0, 10)}`
  const previous = library.papers[id] ?? {}
  const merged = { ...previous, ...card, id, createdAt: previous.createdAt ?? new Date().toISOString() }
  library.papers[id] = merged
  return { id, created, record: merged }
}

/** 题名归一化：去掉空白、标点与大小写差异，用于去重。 */
export function normalizeTitle(title) {
  return String(title ?? '')
    .toLowerCase()
    .replace(/[\s\p{P}\p{S}]/gu, '')
}

/** 按条件检索文献库，返回按年份倒序的命中列表。 */
export function searchPapers(library, query = {}) {
  const { q, method, yearFrom, yearTo, tag, limit = 20 } = query
  const terms = String(q ?? '').trim().toLowerCase().split(/\s+/).filter(Boolean)
  const hits = []
  for (const [id, paper] of Object.entries(library.papers)) {
    if (method && paper.method !== method) continue
    if (tag && !(paper.tags ?? []).some((item) => item.includes(tag))) continue
    if (yearFrom && (paper.year ?? 0) < Number(yearFrom)) continue
    if (yearTo && (paper.year ?? 9999) > Number(yearTo)) continue
    let score = 0
    if (terms.length > 0) {
      const haystack = [
        paper.title, paper.abstract, paper.method, paper.design, paper.sample,
        paper.analysis, paper.framework, paper.venue,
        ...(paper.keywords ?? []), ...(paper.findings ?? []), ...(paper.tags ?? []),
      ].filter(Boolean).join(' ').toLowerCase()
      for (const term of terms) {
        let index = haystack.indexOf(term)
        while (index >= 0) {
          score += 1
          index = haystack.indexOf(term, index + term.length)
        }
      }
      if (score === 0) continue
    }
    hits.push({ id, score, ...compactPaper(paper) })
  }
  hits.sort((a, b) => (b.score - a.score) || ((b.year ?? 0) - (a.year ?? 0)))
  return hits.slice(0, Math.max(1, Math.min(Number(limit) || 20, 100)))
}

/** 精简卡片，用于检索结果与模型上下文。 */
export function compactPaper(paper) {
  return {
    title: paper.title,
    authors: paper.authors ?? [],
    year: paper.year ?? null,
    venue: paper.venue ?? null,
    method: paper.method ?? '未标注',
    design: paper.design ?? null,
    sample: paper.sample ?? null,
    findings: (paper.findings ?? []).slice(0, 2),
    tags: paper.tags ?? [],
    confidence: paper.confidence ?? null,
  }
}

/** 统计文献库：方法分布、年份分布、来源分布、字段覆盖率与重复题名。 */
export function libraryStats(library) {
  const papers = Object.values(library.papers)
  const countBy = (getter) => {
    const map = new Map()
    for (const paper of papers) {
      const key = getter(paper) || '未标注'
      map.set(key, (map.get(key) ?? 0) + 1)
    }
    return [...map.entries()].sort((a, b) => b[1] - a[1]).map(([key, count]) => ({ key, count }))
  }
  const coverage = {}
  for (const field of ['authors', 'year', 'venue', 'method', 'design', 'sample', 'dataSource', 'analysis', 'framework', 'findings', 'limitations', 'implications', 'evidence']) {
    const filled = papers.filter((paper) => {
      const value = paper[field]
      return Array.isArray(value) ? value.length > 0 : value !== undefined && value !== null && value !== ''
    }).length
    coverage[field] = { filled, missing: papers.length - filled }
  }
  const titleMap = new Map()
  for (const paper of papers) {
    const key = normalizeTitle(paper.title)
    titleMap.set(key, [...(titleMap.get(key) ?? []), paper.title])
  }
  const duplicates = [...titleMap.values()].filter((titles) => titles.length > 1)
  return {
    total: papers.length,
    withYear: papers.filter((paper) => paper.year).length,
    byMethod: countBy((paper) => paper.method),
    byYear: countBy((paper) => (paper.year ? String(paper.year) : '')).sort((a, b) => a.key.localeCompare(b.key)),
    byVenue: countBy((paper) => paper.venue).slice(0, 10),
    coverage,
    duplicates,
    lowConfidence: papers.filter((paper) => typeof paper.confidence === 'number' && paper.confidence < 0.5).length,
  }
}

/** 质量审计：列出缺字段、缺证据、低置信度与重复题名的文献。 */
export function auditLibrary(library) {
  const issues = []
  for (const [id, paper] of Object.entries(library.papers)) {
    const missing = REQUIRED_FIELDS.filter((field) => {
      const value = paper[field]
      return Array.isArray(value) ? value.length === 0 : value === undefined || value === null || value === ''
    })
    if (missing.length > 0) issues.push({ id, title: paper.title, kind: 'missing-fields', detail: `缺少字段：${missing.join('、')}` })
    if (!paper.evidence || paper.evidence.length === 0) {
      issues.push({ id, title: paper.title, kind: 'missing-evidence', detail: '没有页码证据，结论不可溯源' })
    }
    if (typeof paper.confidence === 'number' && paper.confidence < 0.5) {
      issues.push({ id, title: paper.title, kind: 'low-confidence', detail: `置信度 ${paper.confidence}，建议人工复核原文` })
    }
  }
  return issues
}

/** 生成 BibTeX 文本（缺失字段以空值写入并保留完整键）。 */
export function toBibtex(library) {
  const entries = []
  for (const [id, paper] of Object.entries(library.papers)) {
    const firstAuthor = (paper.authors ?? [])[0] ?? 'unknown'
    const surname = firstAuthor.replace(/\s+/g, '').slice(0, 12) || 'unknown'
    const key = `${surname}${paper.year ?? ''}${id.slice(2, 6)}`
    const lines = [
      `@article{${key},`,
      `  title = {${paper.title ?? ''}},`,
      `  author = {${(paper.authors ?? []).join(' and ')}},`,
      `  journal = {${paper.venue ?? ''}},`,
      `  year = {${paper.year ?? ''}},`,
    ]
    if (paper.doi) lines.push(`  doi = {${paper.doi}},`)
    if (paper.keywords?.length) lines.push(`  keywords = {${paper.keywords.join(', ')}},`)
    lines.push('}')
    entries.push(lines.join('\n'))
  }
  return entries.join('\n\n')
}

/** 生成 Markdown 版文献清单。 */
export function toMarkdownList(library) {
  const rows = Object.values(library.papers)
    .sort((a, b) => (b.year ?? 0) - (a.year ?? 0))
    .map((paper, index) => `${index + 1}. **${paper.title}**（${paper.year ?? 'n.d.'}，${paper.venue ?? '来源未标注'}）
   - 方法：${paper.method ?? '未标注'} / 设计：${paper.design ?? '未标注'} / 样本：${paper.sample ?? '未标注'}
   - 结论：${(paper.findings ?? []).join('；') || '未提取'}`)
  return `# 文献清单（${rows.length} 篇）\n\n${rows.join('\n\n')}\n`
}

/** 确保目录存在并返回该目录。 */
export async function ensureDir(dir) {
  await mkdir(dir, { recursive: true })
  return dir
}

/** 目录名工具（供上层写文件时复用）。 */
export function dirOf(path) {
  return dirname(path)
}
