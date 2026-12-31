/**
 * PDF 文本抽取：基于 pdfjs-dist（本地随包安装，无需联网）。
 * 关键点：中国知网等中文 PDF 使用 CID 字体，必须提供 cMapUrl，否则只能抽出标点。
 */
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { readFile } from 'node:fs/promises'
import { contentId } from './store.mjs'

const require = createRequire(import.meta.url)
let pdfjsModule = null

function loadPdfjs() {
  if (!pdfjsModule) {
    // Node 环境缺少 canvas，pdfjs 会打印 polyfill 告警；文本抽取不受影响，这里静音以免污染日志。
    const originalWarn = console.warn
    const originalError = console.error
    console.warn = () => {}
    console.error = () => {}
    try {
      pdfjsModule = require('pdfjs-dist/legacy/build/pdf.js')
    } finally {
      console.warn = originalWarn
      console.error = originalError
    }
    pdfjsModule.GlobalWorkerOptions.workerSrc = ''
  }
  return pdfjsModule
}

/** pdfjs 的 CMap 目录（中文 CID 字体解析必需）。 */
function cmapDir() {
  const packageDir = dirname(require.resolve('pdfjs-dist/package.json'))
  return join(packageDir, 'cmaps') + '/'
}

/**
 * 抽取一篇 PDF 的文本。
 * @param {string} filePath PDF 绝对路径
 * @param {{startPage?: number, endPage?: number, maxPages?: number}} options 页码范围（1 起）
 * @returns {Promise<{pageCount: number, pages: {page: number, text: string}[], text: string, chars: number, sourceId: string}>}
 */
export async function extractPdfText(filePath, options = {}) {
  const buffer = await readFile(filePath)
  const pdfjs = loadPdfjs()
  // pdfjs 在解析阶段仍会打印字体 polyfill 告警；抽取期间静音，结束后恢复。
  const originalWarn = console.warn
  console.warn = () => {}
  try {
    return await extractWith(pdfjs, buffer, options)
  } finally {
    console.warn = originalWarn
  }
}

async function extractWith(pdfjs, buffer, options) {
  const doc = await pdfjs.getDocument({
    data: new Uint8Array(buffer),
    cMapUrl: cmapDir(),
    cMapPacked: true,
    useSystemFonts: true,
    isEvalSupported: false,
    disableFontFace: true,
    verbosity: 0,
  }).promise

  const start = Math.max(1, Number(options.startPage) || 1)
  const maxPages = Math.max(1, Number(options.maxPages) || 40)
  const end = Math.min(doc.numPages, Number(options.endPage) || doc.numPages, start + maxPages - 1)
  const pages = []
  for (let pageNumber = start; pageNumber <= end; pageNumber += 1) {
    const page = await doc.getPage(pageNumber)
    const content = await page.getTextContent()
    pages.push({ page: pageNumber, text: joinTextItems(content.items) })
    page.cleanup()
  }
  await doc.destroy()
  const text = pages.map((item) => item.text).join('\n\n')
  return {
    pageCount: doc.numPages,
    pages,
    text,
    chars: text.replace(/\s+/g, '').length,
    sourceId: contentId(buffer),
  }
}

/** 把 pdfjs 的文本片段拼成可读文本，保留换行线索。 */
function joinTextItems(items) {
  let output = ''
  let lastY = null
  for (const item of items) {
    if (typeof item.str !== 'string') continue
    const y = item.transform ? Math.round(item.transform[5]) : null
    if (lastY !== null && y !== null && Math.abs(y - lastY) > 2) output += '\n'
    output += item.str
    if (item.hasEOL) output += '\n'
    lastY = y
  }
  return output.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim()
}
