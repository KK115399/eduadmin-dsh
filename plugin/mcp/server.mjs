#!/usr/bin/env node
/**
 * 教育管理文献库 MCP 服务（stdio，JSON-RPC 2.0，逐行分隔）。
 *
 * 职责：文献库持久化、检索、统计；本地 PDF 批量导入与归档；本地文献正文读取；
 * BibTeX / Markdown / JSON / GB/T 7714 导出。
 *
 * 启动参数：--home <文献库根目录>
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { createInterface } from 'node:readline'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import {
  auditLibrary, libraryStats, loadLibrary, normalizeCard, saveLibrary, searchPapers,
  toBibtex, toMarkdownList, upsertPaper,
} from '../lib/store.mjs'
import { formatGbt7714, formatReferences } from '../lib/gbt7714.mjs'
import { importFolder } from '../lib/import.mjs'
import { extractPdfText } from '../lib/pdf.mjs'
import { metadataCandidates } from '../lib/heuristics.mjs'

const VERSION = '1.0.0'
const SERVER_INFO = { name: 'edu-library', version: VERSION }

function parseArgs(argv) {
  const index = argv.indexOf('--home')
  if (index >= 0 && argv[index + 1]) return resolve(argv[index + 1])
  return process.env.EDUADMIN_HOME || process.env.LITMATRIX_HOME || join(homedir(), 'eduadmin')
}

const HOME = parseArgs(process.argv.slice(2))

function textResult(value, isError = false) {
  return {
    content: [{ type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value, null, 2) }],
    isError,
  }
}

const CARD_FIELDS = {
  title: { type: 'string', description: '题名（必填）' },
  authors: { type: 'array', items: { type: 'string' } },
  year: { type: ['integer', 'string'] },
  venue: { type: 'string' },
  doi: { type: 'string' },
  method: { type: 'string', description: '量化研究/质性研究/混合方法/设计研究/案例研究/文献综述/元分析/思辨研究' },
  design: { type: 'string' },
  sample: { type: 'string' },
  dataSource: { type: 'string' },
  analysis: { type: 'string' },
  framework: { type: 'string' },
  researchModel: { type: 'string', description: '研究模型：变量关系或理论框架' },
  findings: { type: 'array', items: { type: 'string' } },
  limitations: { type: 'array', items: { type: 'string' } },
  implications: { type: 'array', items: { type: 'string' } },
  reference: { type: 'string', description: 'GB/T 7714-2015 参考文献' },
  keywords: { type: 'array', items: { type: 'string' } },
  tags: { type: 'array', items: { type: 'string' } },
  evidence: {
    type: 'array',
    items: { type: 'object', properties: { page: { type: 'integer' }, quote: { type: 'string' } }, required: ['page'] },
  },
  confidence: { type: 'number' },
  status: { type: 'string' },
  path: { type: 'string' },
  contentId: { type: 'string' },
}

const TOOLS = [
  {
    name: 'import_folder',
    description: '批量导入一个目录中的 PDF：抽取题名/作者/年份候选，生成待精读卡片，并把原件归档到文献库 archive/。导入后可用 edu_delegate 精读补齐。',
    inputSchema: {
      type: 'object',
      properties: {
        dir: { type: 'string', description: '目录绝对路径' },
        recursive: { type: 'boolean' },
        archive: { type: 'boolean', description: '是否复制原件到 archive/，默认 true' },
        limit: { type: 'integer', description: '最多导入多少篇，默认 50' },
      },
      required: ['dir'],
      additionalProperties: false,
    },
  },
  {
    name: 'read_local',
    description: '读取本地一篇 PDF 的正文与题名/作者/年份候选（不写库），用于快速核对原文。',
    inputSchema: {
      type: 'object',
      properties: {
        path: { type: 'string' },
        maxPages: { type: 'integer' },
        maxChars: { type: 'integer' },
      },
      required: ['path'],
      additionalProperties: false,
    },
  },
  {
    name: 'save_paper',
    description: '保存或更新一张文献卡片（按题名/内容指纹去重）。',
    inputSchema: {
      type: 'object',
      properties: { ...CARD_FIELDS, id: { type: 'string' } },
      required: ['title'],
      additionalProperties: false,
    },
  },
  {
    name: 'get_paper',
    description: '按 id 读取完整卡片。',
    inputSchema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'], additionalProperties: false },
  },
  {
    name: 'search_papers',
    description: '按关键词、方法、年份、标签检索文献库。',
    inputSchema: {
      type: 'object',
      properties: {
        q: { type: 'string' }, method: { type: 'string' },
        yearFrom: { type: 'integer' }, yearTo: { type: 'integer' },
        tag: { type: 'string' }, limit: { type: 'integer' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'library_stats',
    description: '文献库统计与方法/年份分布、字段覆盖率、质量审计。',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'export_library',
    description: '导出文献库：bibtex / markdown / json / gbt7714（GB/T 7714-2015 参考文献表）。',
    inputSchema: {
      type: 'object',
      properties: {
        format: { type: 'string', enum: ['bibtex', 'markdown', 'json', 'gbt7714'] },
        outPath: { type: 'string' },
      },
      required: ['format'],
      additionalProperties: false,
    },
  },
  {
    name: 'references_gbt7714',
    description: '生成 GB/T 7714-2015 参考文献：传 id 生成单条，否则生成全部。',
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'string' } },
      additionalProperties: false,
    },
  },
  {
    name: 'delete_paper',
    description: '按 id 删除文献卡片。',
    inputSchema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'], additionalProperties: false },
  },
]

function warningsOf(record) {
  const warnings = []
  if (!record.method || record.method === '未标注') warnings.push('缺少研究方法编码')
  if (!record.year) warnings.push('缺少年份')
  if (!record.findings || record.findings.length === 0) warnings.push('缺少核心结论')
  if (!record.evidence || record.evidence.length === 0) warnings.push('缺少页码证据')
  return warnings
}

async function callTool(name, args) {
  const input = args && typeof args === 'object' ? args : {}
  const library = await loadLibrary(HOME)
  switch (name) {
    case 'import_folder': {
      const dir = String(input.dir ?? '').trim()
      if (!dir.startsWith('/')) return textResult('dir 必须是绝对路径', true)
      const result = await importFolder(HOME, dir, {
        recursive: input.recursive !== false,
        archive: input.archive !== false,
        limit: Number(input.limit) || 50,
      })
      return textResult(result, !result.ok)
    }
    case 'read_local': {
      const path = String(input.path ?? '').trim()
      if (!path) return textResult('path 不能为空', true)
      const extracted = await extractPdfText(path, { maxPages: input.maxPages })
      const meta = metadataCandidates(extracted.pages, path)
      return textResult({
        path,
        pageCount: extracted.pageCount,
        chars: extracted.chars,
        hasTextLayer: extracted.chars >= 200,
        metadata: meta,
        excerpt: extracted.text.slice(0, Number(input.maxChars) || 4000),
      })
    }
    case 'save_paper': {
      const card = normalizeCard(input)
      const { id, created, record } = upsertPaper(library, input, { id: input.id })
      await saveLibrary(HOME, library)
      return textResult({
        id, created, total: Object.keys(library.papers).length,
        warnings: warningsOf(record), saved: card.title,
        libraryPath: join(HOME, 'library.json'),
      })
    }
    case 'get_paper': {
      const record = library.papers[input.id]
      if (!record) return textResult({ error: `未找到文献 id=${input.id}`, available: Object.keys(library.papers) }, true)
      return textResult({ id: input.id, ...record })
    }
    case 'search_papers':
      return textResult({ total: Object.keys(library.papers).length, ...searchPapersWrapper(library, input) })
    case 'library_stats':
      return textResult({ ...libraryStats(library), audit: auditLibrary(library) })
    case 'export_library': {
      const format = String(input.format ?? '').toLowerCase()
      const allowed = ['bibtex', 'markdown', 'json', 'gbt7714']
      if (!allowed.includes(format)) return textResult(`不支持的格式：${format}（可用 ${allowed.join(' / ')}）`, true)
      const extension = format === 'bibtex' ? 'bib' : format === 'markdown' ? 'md' : format === 'gbt7714' ? 'txt' : 'json'
      const outPath = input.outPath ? resolve(input.outPath) : join(HOME, 'exports', `edu-library-${Date.now()}.${extension}`)
      await mkdir(dirname(outPath), { recursive: true })
      const body = format === 'bibtex' ? toBibtex(library)
        : format === 'markdown' ? toMarkdownList(library)
          : format === 'gbt7714' ? formatReferences(library).join('\n')
            : JSON.stringify(library, null, 2)
      await writeFile(outPath, body, 'utf8')
      return textResult({ path: outPath, count: Object.keys(library.papers).length, bytes: Buffer.byteLength(body) })
    }
    case 'references_gbt7714': {
      if (input.id) {
        const paper = library.papers[input.id]
        if (!paper) return textResult(`未找到文献 id=${input.id}`, true)
        return textResult({ count: 1, references: [formatGbt7714(paper, 1)] })
      }
      const references = formatReferences(library)
      return textResult({ count: references.length, references, text: references.join('\n') })
    }
    case 'delete_paper': {
      if (!library.papers[input.id]) return textResult(`未找到文献 id=${input.id}`, true)
      delete library.papers[input.id]
      await saveLibrary(HOME, library)
      return textResult({ deleted: input.id, total: Object.keys(library.papers).length })
    }
    default:
      return textResult(`未知工具：${name}`, true)
  }
}

/** 把 searchPapers 的数组包装成带 hits 的对象。 */
function searchPapersWrapper(library, input) {
  const hits = searchPapers(library, input)
  return { hits: hits.length, results: hits }
}

async function handle(request) {
  const { id, method, params } = request
  if (method === 'initialize') {
    return {
      jsonrpc: '2.0', id,
      result: {
        protocolVersion: params?.protocolVersion ?? '2024-11-05',
        capabilities: { tools: { listChanged: false }, resources: {} },
        serverInfo: SERVER_INFO,
        instructions: `教育管理文献库服务，数据目录：${HOME}。批量导入用 import_folder；精读用 edu_delegate；参考文献用 references_gbt7714。`,
      },
    }
  }
  if (method === 'tools/list') return { jsonrpc: '2.0', id, result: { tools: TOOLS } }
  if (method === 'tools/call') {
    try {
      return { jsonrpc: '2.0', id, result: await callTool(params?.name, params?.arguments) }
    } catch (error) {
      return { jsonrpc: '2.0', id, result: textResult(`执行失败：${error.message}`, true) }
    }
  }
  if (method === 'resources/list') return { jsonrpc: '2.0', id, result: { resources: [] } }
  if (method === 'prompts/list') return { jsonrpc: '2.0', id, result: { prompts: [] } }
  if (method === 'ping') return { jsonrpc: '2.0', id, result: {} }
  if (method === 'logging/setLevel') return { jsonrpc: '2.0', id, result: {} }
  if (typeof method === 'string' && method.startsWith('notifications/')) return null
  return { jsonrpc: '2.0', id, error: { code: -32601, message: `方法不支持：${method}` } }
}

function send(payload) {
  process.stdout.write(`${JSON.stringify(payload)}\n`)
}

const reader = createInterface({ input: process.stdin, crlfDelay: Infinity })
reader.on('line', (line) => {
  const trimmed = line.trim()
  if (!trimmed) return
  let message
  try {
    message = JSON.parse(trimmed)
  } catch {
    send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'JSON 解析失败' } })
    return
  }
  for (const request of Array.isArray(message) ? message : [message]) {
    const isNotification = request.id === undefined || request.id === null
    handle(request).then((response) => {
      if (response && !isNotification) send(response)
    }).catch((error) => {
      if (!isNotification) send({ jsonrpc: '2.0', id: request.id, error: { code: -32603, message: error.message } })
    })
  }
})

process.on('SIGTERM', () => process.exit(0))
process.on('SIGINT', () => process.exit(0))
await mkdir(HOME, { recursive: true })
