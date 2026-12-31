/**
 * GB/T 7714-2015 单条参考文献格式化（教育管理引文助手的内核）。
 *
 * 规则：
 *  - 作者超过 3 人时保留前 3 人并加「等」；
 *  - 期刊 [J]：作者. 题名[J]. 刊名, 年(期): 页码.
 *  - 只使用调用方给出的字段：缺少年、期、页码时直接省略，不虚构卷期页码。
 *
 * 本文件是纯函数模块，不依赖 DeepSeek Harness 的任何包，便于单独跑自检。
 */

const TYPES = new Set(['J', 'D', 'C', 'M'])

/** 文献类型的中文名，只用于结果展示。 */
export const TYPE_LABEL = {
  J: '期刊',
  D: '学位论文',
  C: '会议论文',
  M: '专著',
}

const YEAR_RE = /(19|20)\d{2}/
const ISSUE_PAREN_RE = /[（(]\s*(\d{1,3})\s*[）)]/
const ISSUE_CN_RE = /第\s*(\d{1,3})\s*期/
const PAGES_RANGE_RE = /[：:]\s*(\d{1,4})\s*[-–—~～至]\s*(\d{1,4})/
const PAGES_SINGLE_RE = /[：:]\s*(\d{1,4})\s*(?:页|p\.?)?\s*$/

function clean(value) {
  return String(value ?? '').replace(/\u3000/g, ' ').trim()
}

/** 归一化作者：数组或「、，,;；」分隔的字符串都接受，去掉空白与空项。 */
export function normalizeAuthors(input) {
  let list
  if (Array.isArray(input)) list = input
  else if (typeof input === 'string') list = input.split(/[、,;；，]/)
  else if (input === undefined || input === null) list = []
  else list = [input]

  return list
    .map((name) => clean(name).replace(/^[\s、,;；，]+|[\s、,;；，]+$/g, ''))
    .filter(Boolean)
}

/** 作者串：0 人写「佚名」，1–3 人原样，超过 3 人保留前 3 人并加「等」。 */
export function formatAuthorList(authors) {
  const list = normalizeAuthors(authors)
  if (list.length === 0) return '佚名'
  if (list.length <= 3) return list.join(', ')
  return `${list.slice(0, 3).join(', ')}, 等`
}

/**
 * 从来源字符串里解析刊名、年份、期号与页码；没有的项返回 null。
 * 接受的写法示例：「现代教育科学，2019（10）：48-53」「现代教育科学 2019(10):48-53」
 * 「现代教育科学，2019年第10期」「《现代教育科学》2019(10): 48-53」。
 */
export function parseVenue(raw) {
  const source = clean(raw).replace(/[《》]/g, '')
  if (!source) return { name: null, year: null, issue: null, pages: null }

  let pages = null
  const range = source.match(PAGES_RANGE_RE)
  if (range) {
    pages = `${range[1]}-${range[2]}`
  } else {
    const single = source.match(PAGES_SINGLE_RE)
    if (single) pages = single[1]
  }

  let issue = null
  const paren = source.match(ISSUE_PAREN_RE)
  if (paren) issue = paren[1]
  else {
    const cn = source.match(ISSUE_CN_RE)
    if (cn) issue = cn[1]
  }

  const yearMatch = source.match(YEAR_RE)
  const year = yearMatch ? yearMatch[0] : null

  // 去掉已解析出的期号、页码与年份片段，剩下的就是纯刊名。
  let name = source
    .replace(/[：:]\s*\d{1,4}\s*[-–—~～至]\s*\d{1,4}\s*(?:页|p\.?)?/g, '')
    .replace(/[：:]\s*\d{1,4}\s*(?:页|p\.?)?(?=\s*$)/g, '')
    .replace(/[（(]\s*\d{1,3}\s*[）)]/g, '')
    .replace(/第\s*\d{1,3}\s*期/g, '')
    .replace(/[,，]?\s*(?:19|20)\d{2}\s*年?/g, '')
    .replace(/^[\s、,;；，:：。.]+|[\s、,;；，:：。.]+$/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim()

  if (!name) name = null
  return { name, year, issue, pages }
}

function normalizeYear(year) {
  if (year === undefined || year === null || year === '') return { year: null, given: false }
  const digits = clean(year).match(/\d{4}/)
  if (!digits) throw new Error(`year 需要四位年份，收到：${String(year)}`)
  return { year: digits[0], given: true }
}

/**
 * 生成一条 GB/T 7714-2015 引文。
 * @param {{title: string, authors?: string[]|string, year?: number|string, venue?: string, type?: string}} input
 * @returns {{citation: string, citationWithoutIndex: string, fields: object, notes: string[]}}
 */
export function formatCitation(input = {}) {
  const title = clean(input.title)
  if (!title) throw new Error('title 不能为空')

  const rawType = clean(input.type).toUpperCase() || 'J'
  if (!TYPES.has(rawType)) throw new Error(`type 只能是 J / D / C / M，收到：${String(input.type)}`)

  const authors = normalizeAuthors(input.authors)
  const authorText = formatAuthorList(authors)
  const parsed = parseVenue(input.venue)
  const notes = []

  const given = normalizeYear(input.year)
  let year = parsed.year
  if (given.given) {
    if (parsed.year && parsed.year !== given.year) {
      notes.push(`venue 中的年份 ${parsed.year} 与 year 参数 ${given.year} 不一致，采用 year 参数。`)
    }
    year = given.year
  }

  const head = parsed.name ? parsed.name : ''
  let tail = head
  if (year) tail = tail ? `${tail}, ${year}` : year
  if (parsed.issue) tail += `(${parsed.issue})`
  if (parsed.pages) tail += `: ${parsed.pages}`

  const body = `${authorText}. ${title}[${rawType}]`
  const citationWithoutIndex = `${body}${tail ? `. ${tail}` : ''}.`

  if (!parsed.name && !year && !parsed.issue && !parsed.pages) {
    notes.push('未提供刊名等来源信息，只输出作者、题名与文献类型。')
  }

  return {
    citation: `[1] ${citationWithoutIndex}`,
    citationWithoutIndex,
    fields: {
      authors,
      title,
      type: rawType,
      typeLabel: TYPE_LABEL[rawType],
      // 缺失项统一为空字符串，保证输出 schema 是纯 string，不引入 null 分支。
      source: parsed.name ?? '',
      year: year ?? '',
      issue: parsed.issue ?? '',
      pages: parsed.pages ?? '',
    },
    notes,
  }
}
