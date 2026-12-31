/**
 * 元数据候选与章节切分：只给出“候选”，最终判断由模型依据全文完成，
 * 避免用正则硬编码冒充准确著录。
 *
 * 注意：中国知网 PDF 的标题常以图形排版，文字层里可能完全没有标题，
 * 因此额外提供文件名候选（`标题_作者.pdf` 是国内文献管理的常见命名）。
 */
import { basename } from 'node:path'

const CJK = /[\u4e00-\u9fff]/
const HEADING_PATTERNS = [
  /^(摘\s*要|内容提要|Abstract)$/i,
  /^(关键词|关键字|Key\s*words?)$/i,
  /^(引\s*言|绪\s*论|前\s*言|问题的提出|研究背景)$/,
  /^(文献综述|文献回顾|相关研究|研究述评)$/,
  /^(研究设计|研究方法|研究过程|数据与方法|研究方法与设计)$/i,
  /^(研究结果|结果与分析|结果|数据分析|研\s*究\s*发\s*现)$/i,
  /^(讨\s*论|讨论与建议|研究讨论)$/,
  /^(结\s*论|结论与展望|结语|小结)$/,
  /^(参考文献|References)$/i,
  /^(Introduction|Background|Related\s+Work|Literature\s+Review|Method|Methods|Methodology|Research\s+Design|Results|Findings|Discussion|Conclusion|Conclusions|References)$/i,
]

/** 把文本切成非空行（去首尾空格）。 */
export function linesOf(text) {
  return text.split('\n').map((line) => line.replace(/\s+/g, ' ').trim()).filter(Boolean)
}

/** 抽取第一页的著录信息候选（题名、作者、年份、期刊、DOI、摘要、关键词）。 */
export function metadataCandidates(pages, filePath) {
  const firstPage = pages[0]?.text ?? ''
  const firstLines = linesOf(firstPage).slice(0, 40)
  const all = pages.map((page) => page.text).join('\n')
  const fromName = filenameCandidates(filePath)
  return {
    titleCandidates: titleCandidates(firstLines),
    titleFromFilename: fromName.title,
    authorCandidates: [...new Set([...authorCandidates(firstLines), ...fromName.authors])],
    authorFromFilename: fromName.authors,
    year: yearCandidate(firstPage),
    venueCandidates: venueCandidates(firstLines),
    doi: doiCandidate(all),
    abstract: abstractOf(all),
    keywords: keywordsOf(all),
  }
}

/** 文件名候选：`标题_作者.pdf` / `标题-作者.pdf` / `标题（作者）.pdf`。 */
export function filenameCandidates(filePath) {
  if (!filePath) return { title: null, authors: [] }
  const stem = basename(String(filePath)).replace(/\.pdf$/i, '')
  const parts = stem.split(/[_｜|]/).map((part) => part.trim()).filter(Boolean)
  let authors = []
  if (parts.length >= 2) {
    const last = parts[parts.length - 1]
    if (/^[\u4e00-\u9fff·]{2,4}$/.test(last) && !/(研究|综述|分析|实践|探索|思考|调查|设计)$/.test(last)) {
      authors = [last]
      parts.pop()
    }
  }
  let title = parts.join('_').replace(/[（(](?:已录用|网络首发|优先出版)[)）]/g, '').trim()
  if (!title) title = stem
  return { title: title || null, authors }
}

/** 题名候选：按“首屏较长、不含期刊/著录噪声”的启发式打分。 */
function titleCandidates(lines) {
  const noisy = /(中图分类号|文献标识码|文章编号|ISSN|CN\s*\d|收稿日期|基金项目|作者简介|第\s*\d+\s*卷|Vol\.|No\.)/i
  const scored = lines.slice(0, 25).map((line, index) => {
    let score = 0
    const length = [...line].length
    if (length >= 8 && length <= 60) score += 3
    if (length > 60 && length <= 90) score += 1
    if (CJK.test(line)) score += 1
    if (noisy.test(line)) score -= 6
    if (/^(摘\s*要|关键词|Abstract|Keywords)/i.test(line)) score -= 8
    if (/^[\d\s.、-]+$/.test(line)) score -= 5
    if (index < 6) score += 1
    if (/[：:？?]$/.test(line)) score -= 1
    return { line, score, index }
  })
  return scored
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .slice(0, 3)
    .map((item) => item.line)
}

/** 作者候选：只接受"整行都是姓名"的短行，避免把正文句子误判为作者。 */
function authorCandidates(lines) {
  const results = []
  for (const line of lines.slice(0, 20)) {
    if (/^(摘\s*要|关键词|Abstract|Keywords)/i.test(line)) break
    if ([...line].length > 40) continue
    if (/[。！？；：]/.test(line)) continue
    // 去掉脚注上标数字与空格
    const cleaned = line.replace(/[\d\s\[\]（）()]/g, '')
    const parts = cleaned.split(/[、，,]/).map((part) => part.trim()).filter(Boolean)
    if (parts.length >= 2 && parts.every((part) => /^[\u4e00-\u9fff·]{2,4}$/.test(part))) {
      results.push(...parts)
      continue
    }
    if (parts.length === 1 && /^[\u4e00-\u9fff·]{2,4}$/.test(parts[0]) && [...line].length <= 10) {
      results.push(parts[0])
      continue
    }
    const english = line.match(/(?:[A-Z][a-z]+(?:\s+[A-Z][a-z.]+){0,2}\s+[A-Z][a-z]+)(?:,\s*(?:[A-Z][a-z]+\s+)*[A-Z][a-z]+)*/g)
    if (english && english[0].length <= 100 && !/\b(the|and|with|from)\b/.test(english[0])) {
      results.push(...english[0].split(/,\s*/).map((name) => name.trim()))
    }
  }
  return [...new Set(results)].slice(0, 8)
}

/** 年份候选：优先取首页出现频次最高的四位年份。 */
function yearCandidate(text) {
  const counts = new Map()
  for (const match of text.matchAll(/(19|20)\d{2}/g)) {
    const year = Number(match[0])
    if (year < 1950 || year > new Date().getFullYear() + 1) continue
    counts.set(year, (counts.get(year) ?? 0) + 1)
  }
  const ranked = [...counts.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0])
  return ranked.length > 0 ? ranked[0][0] : null
}

/** 期刊/会议名候选：首页中带“学报/学刊/杂志/Journal/Review”等词的短行。 */
function venueCandidates(lines) {
  const venuePattern = /(学报|学刊|教育|研究|杂志|Journal|Review|Quarterly|Bulletin|Studies)/i
  return lines
    .slice(0, 20)
    .filter((line) => venuePattern.test(line) && [...line].length <= 60 && !/[。；]/.test(line))
    .slice(0, 3)
}

/** DOI 候选。 */
function doiCandidate(text) {
  const match = text.match(/10\.\d{4,9}\/[-._;()/:A-Za-z0-9]+/)
  return match ? match[0].replace(/[.,;]$/, '') : null
}

/** 摘要：取“摘要/Abstract”与“关键词/Keywords”之间的文字。 */
function abstractOf(text) {
  const start = text.search(/摘\s*要|Abstract/i)
  if (start < 0) return null
  const rest = text.slice(start).replace(/^摘\s*要|^Abstract/i, '')
  const end = rest.search(/关键词|关键字|Key\s*words?/i)
  const body = (end > 0 ? rest.slice(0, end) : rest.slice(0, 800)).replace(/\s+/g, ' ').trim()
  return body.length > 20 ? body.slice(0, 800) : null
}

/** 关键词：取“关键词/Keywords”后的第一段。 */
function keywordsOf(text) {
  const match = text.match(/(?:关键词|关键字|Key\s*words?)\s*[:：]?\s*([^\n]{2,120})/i)
  if (!match) return []
  return match[1]
    .split(/[;；,，、]/)
    .map((item) => item.trim())
    .filter(Boolean)
    .slice(0, 10)
}

/**
 * 章节定位：返回命中的标题、页码与起始偏移，供模型按需精读。
 * @param {{page: number, text: string}[]} pages
 */
const NUMBERED_HEADING = /^(?:[一二三四五六七八九十]+[、.．]|（[一二三四五六七八九十]+）|\([一二三四五六七八九十]+\)|\d+(?:\.\d+)*[、.．\s])\s*\S/

/** 去掉“一、”“（一）”“1.2”等编号，便于关键词匹配。 */
function stripNumbering(line) {
  return line.replace(/^(?:[一二三四五六七八九十]+[、.．]|（[一二三四五六七八九十]+）|\([一二三四五六七八九十]+\)|\d+(?:\.\d+)*[、.．]?)\s*/, '').trim()
}

/**
 * 章节定位：识别“摘要/引言/研究方法/结果/讨论/结论”等规范标题，
 * 以及“一、什么是教学自主？”这类编号小标题（kind = numbered），给出整体提纲。
 */
export function findSections(pages) {
  const sections = []
  for (const page of pages) {
    const lines = linesOf(page.text)
    for (const line of lines) {
      if ([...line].length > 40) continue
      const bare = stripNumbering(line)
      const hit = HEADING_PATTERNS.findIndex((pattern) => pattern.test(line) || pattern.test(bare))
      if (hit >= 0) {
        sections.push({ heading: bare, page: page.page, kind: 'canonical' })
        continue
      }
      if (NUMBERED_HEADING.test(line) && [...line].length <= 30 && !/[。；，,]$/.test(line)) {
        // 滤掉表格数字行与页眉（如 "258 821 387 623"、"2010 年 心理发展与教育 第 3 期"）
        const digits = (line.match(/\d/g) ?? []).length
        const noisy = digits / [...line].length > 0.25
          || /[%％]/.test(line)
          || /(第\s*\d+\s*期|年\s*第|Vol\.|No\.)/.test(line)
        if (!noisy) sections.push({ heading: line, page: page.page, kind: 'numbered' })
      }
    }
  }
  const seen = new Set()
  return sections.filter((section) => {
    const key = `${section.heading}@${section.page}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

/**
 * 在正文中截取某章节的片段（最多 maxChars 字），便于模型精读“研究方法/结果”等关键部分。
 */
export function excerptSection(pages, headingPattern, maxChars = 1200) {
  const full = pages.map((page) => page.text).join('\n')
  const match = full.match(headingPattern)
  if (!match) return null
  const start = match.index ?? 0
  return full.slice(start, start + maxChars).replace(/\s+/g, ' ').trim()
}
