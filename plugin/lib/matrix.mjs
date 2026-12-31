/**
 * 文献矩阵渲染：把文献库卡片转成 Markdown / CSV / XLSX 三种形态。
 * 输出是确定性的，同一份文献库多次渲染结果一致（时间戳除外）。
 */
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { auditLibrary, ensureDir, libraryStats, METHOD_CODES } from './store.mjs'
import { buildXlsx } from './xlsx.mjs'

/** 文献矩阵固定列定义。 */
export const COLUMNS = [
  { key: 'index', title: '序号' },
  { key: 'id', title: '文献ID' },
  { key: 'title', title: '题名' },
  { key: 'firstAuthor', title: '第一作者' },
  { key: 'year', title: '年份' },
  { key: 'venue', title: '期刊/来源' },
  { key: 'method', title: '研究方法' },
  { key: 'design', title: '研究设计' },
  { key: 'sample', title: '样本/对象' },
  { key: 'dataSource', title: '数据来源' },
  { key: 'analysis', title: '分析技术' },
  { key: 'framework', title: '理论基础' },
  { key: 'findings', title: '核心结论' },
  { key: 'limitations', title: '研究局限' },
  { key: 'implications', title: '对本研究的启示' },
  { key: 'evidence', title: '证据页' },
  { key: 'confidence', title: '置信度' },
]

/** 一张卡片 → 一行矩阵数据（对象形式）。 */
function rowOf(paper, index) {
  const list = (value, limit = 3) => (Array.isArray(value) ? value.slice(0, limit).join('；') : (value ?? ''))
  return {
    index: index + 1,
    id: paper.id ?? '',
    title: paper.title ?? '',
    firstAuthor: (paper.authors ?? [])[0] ?? '',
    year: paper.year ?? '',
    venue: paper.venue ?? '',
    method: paper.method ?? '未标注',
    design: paper.design ?? '',
    sample: paper.sample ?? '',
    dataSource: paper.dataSource ?? '',
    analysis: paper.analysis ?? '',
    framework: paper.framework ?? '',
    findings: list(paper.findings),
    limitations: list(paper.limitations, 2),
    implications: list(paper.implications, 2),
    evidence: (paper.evidence ?? [])
      .filter((item) => item && typeof item === 'object')
      .map((item) => (item.page ? `p.${item.page}` : '页未标注'))
      .join('、'),
    confidence: typeof paper.confidence === 'number' ? paper.confidence.toFixed(2) : '',
  }
}

/** 把 Markdown 表格单元格里的竖线与换行转义。 */
function cell(value) {
  return String(value ?? '').replace(/\|/g, '\\|').replace(/\n+/g, ' ').trim()
}

/** 生成统计段落。 */
function statsMarkdown(stats, issues) {
  const methodLines = stats.byMethod.map((item) => `- ${item.key}：${item.count} 篇`).join('\n')
  const yearLines = stats.byYear.map((item) => `${item.key}(${item.count})`).join('、')
  const uncovered = Object.entries(stats.coverage)
    .filter(([, value]) => value.missing > 0)
    .map(([field, value]) => `${field} 缺 ${value.missing} 篇`)
  const issueLines = issues.length > 0
    ? issues.map((issue) => `- [${issue.kind}] ${issue.title ?? issue.id}：${issue.detail}`).join('\n')
    : '- 无'
  const taxonomy = METHOD_CODES.join(' / ')
  return `## 统计概览

- 文献总数：${stats.total}
- 有年份：${stats.withYear}
- 方法分布：
${methodLines || '- 暂无'}
- 年份分布：${yearLines || '暂无'}
- 主要来源：${stats.byVenue.map((item) => `${item.key}(${item.count})`).join('、') || '暂无'}
- 字段覆盖待补：${uncovered.join('；') || '完整'}
- 低置信度卡片：${stats.lowConfidence}
- 方法编码口径：${taxonomy}

## 质量审计（${issues.length} 条）

${issueLines}
`
}

/** 生成 Markdown 版文献矩阵。 */
export function toMatrixMarkdown(rows, stats, issues, title = '文献矩阵') {
  const header = COLUMNS.map((column) => column.title).join(' | ')
  const separator = COLUMNS.map(() => '---').join(' | ')
  const body = rows.map((row) => `| ${COLUMNS.map((column) => cell(row[column.key])).join(' | ')} |`).join('\n')
  return `# ${title}

> 生成时间：${new Date().toISOString()}
> 行数：${rows.length}　列数：${COLUMNS.length}

| ${header} |
| ${separator} |
${body}

${statsMarkdown(stats, issues)}`
}

/** CSV 单元格转义（UTF-8 BOM 由调用方写入，便于 Excel 直接打开）。 */
function csvCell(value) {
  const text = String(value ?? '').replace(/"/g, '""')
  return /[",\n]/.test(text) ? `"${text}"` : text
}

/** 生成 CSV 文本。 */
export function toMatrixCsv(rows) {
  const header = COLUMNS.map((column) => csvCell(column.title)).join(',')
  const body = rows.map((row) => COLUMNS.map((column) => csvCell(row[column.key])).join(',')).join('\n')
  return `${header}\n${body}\n`
}

/** 生成 xlsx 的表格数据（矩阵 + 统计两张表）。 */
function toXlsxSheets(rows, stats, issues) {
  const matrix = [
    COLUMNS.map((column) => column.title),
    ...rows.map((row) => COLUMNS.map((column) => row[column.key])),
  ]
  const statsRows = [
    ['指标', '数值'],
    ['文献总数', stats.total],
    ['有年份', stats.withYear],
    ['低置信度卡片', stats.lowConfidence],
    [],
    ['研究方法', '篇数'],
    ...stats.byMethod.map((item) => [item.key, item.count]),
    [],
    ['年份', '篇数'],
    ...stats.byYear.map((item) => [Number(item.key) || item.key, item.count]),
    [],
    ['字段', '已填', '缺失'],
    ...Object.entries(stats.coverage).map(([field, value]) => [field, value.filled, value.missing]),
    [],
    ['质量审计', '说明'],
    ...(issues.length > 0 ? issues.map((issue) => [issue.kind, `${issue.title ?? issue.id}：${issue.detail}`]) : [['无', '']]),
  ]
  return [
    { name: '文献矩阵', rows: matrix },
    { name: '统计概览', rows: statsRows },
  ]
}

/**
 * 渲染全部格式并写入 outDir。
 * @param {object} library 文献库
 * @param {{outDir: string, formats?: string[], title?: string}} options
 */
export async function renderMatrix(library, options) {
  const outDir = await ensureDir(options.outDir)
  const formats = options.formats && options.formats.length > 0 ? options.formats : ['md', 'csv', 'xlsx']
  const title = options.title || '文献矩阵'
  const papers = Object.values(library.papers).sort((a, b) => (b.year ?? 0) - (a.year ?? 0))
  const rows = papers.map((paper, index) => rowOf(paper, index))
  const stats = libraryStats(library)
  const issues = auditLibrary(library)
  const files = []
  if (formats.includes('md')) {
    const path = join(outDir, `${title}.md`)
    await writeFile(path, toMatrixMarkdown(rows, stats, issues, title), 'utf8')
    files.push(path)
  }
  if (formats.includes('csv')) {
    const path = join(outDir, `${title}.csv`)
    await writeFile(path, `\uFEFF${toMatrixCsv(rows)}`, 'utf8')
    files.push(path)
  }
  if (formats.includes('xlsx')) {
    const path = join(outDir, `${title}.xlsx`)
    await writeFile(path, buildXlsx(toXlsxSheets(rows, stats, issues)))
    files.push(path)
  }
  return { files, rows: rows.length, columns: COLUMNS.length, stats, issues }
}
