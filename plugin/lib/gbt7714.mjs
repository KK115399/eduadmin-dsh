/**
 * GB/T 7714-2015 参考文献格式化。
 *
 * 支持期刊论文 [J]、学位论文 [D]、会议论文 [C]、专著 [M]；作者超过 3 人按标准用“等”。
 * 只使用卡片里已有的字段，缺失的项直接省略，不虚构卷期页码。
 */

/** 依据来源与题名猜测文献类型。 */
export function detectType(paper) {
  const declared = String(paper.type ?? '').toUpperCase()
  if (['J', 'D', 'C', 'M'].includes(declared)) return declared
  const venue = String(paper.venue ?? '')
  if (/学位论文|硕士|博士|dissertation|thesis/i.test(venue) || /学位论文/.test(String(paper.note ?? ''))) return 'D'
  if (/会议|conference|proceedings|研讨会/i.test(venue)) return 'C'
  if (/出版社|press|book/i.test(venue)) return 'M'
  return 'J'
}

/** 从来源字符串里剥离出年份、期号与页码（有就保留，没有就省略）。 */
function parseVenue(raw, paper) {
  const source = String(raw ?? '').trim()
  const year = paper.year ?? null
  let issue = null
  let pages = null
  let name = source

  const issueMatch = source.match(/[（(]\s*(\d{1,3})\s*[）)]/)
  if (issueMatch) issue = issueMatch[1]
  const pagesMatch = source.match(/[：:]\s*([0-9]{1,4}\s*[-–—]\s*[0-9]{1,4})/)
  if (pagesMatch) pages = pagesMatch[1].replace(/\s+/g, '').replace(/[–—]/, '-')

  // 去掉来源里重复的年份/期号/页码片段，得到纯刊名
  name = source
    .replace(/[，,]\s*(19|20)\d{2}\s*年?/g, '')
    .replace(/[（(]\s*\d{1,3}\s*[）)]/g, '')
    .replace(/[：:]\s*[0-9]{1,4}\s*[-–—]\s*[0-9]{1,4}/g, '')
    .replace(/[，,]\s*$/g, '')
    .trim()

  return { name: name || source, year, issue, pages }
}

/** 作者：超过 3 人保留前 3 人并加“等”。 */
function formatAuthors(authors) {
  const list = (authors ?? []).map((name) => String(name).trim()).filter(Boolean)
  if (list.length === 0) return '佚名'
  if (list.length <= 3) return list.join(', ')
  return `${list.slice(0, 3).join(', ')}, 等`
}

/**
 * 生成一条 GB/T 7714-2015 参考文献。
 * @param {object} paper 文献卡片
 * @param {number} index 序号（从 1 开始；传 0 表示不加序号）
 */
export function formatGbt7714(paper, index = 0) {
  const prefix = index > 0 ? `[${index}] ` : ''
  const authors = formatAuthors(paper.authors)
  const title = String(paper.title ?? '').trim() || '（题名缺失）'
  const type = detectType(paper)
  const { name, year, issue, pages } = parseVenue(paper.venue, paper)

  const parts = []
  if (name) parts.push(name)
  if (year) parts.push(String(year))
  let tail = parts.join(', ')
  if (issue) tail += `(${issue})`
  if (pages) tail += `: ${pages}`
  return `${prefix}${authors}. ${title}[${type}].${tail ? ` ${tail}.` : ''}`
}

/** 批量生成带序号的参考文献表。 */
export function formatReferences(library) {
  const papers = Object.values(library.papers ?? {})
    .slice()
    .sort((a, b) => (a.year ?? 0) - (b.year ?? 0) || String(a.title ?? '').localeCompare(String(b.title ?? '')))
  return papers.map((paper, index) => formatGbt7714(paper, index + 1))
}
