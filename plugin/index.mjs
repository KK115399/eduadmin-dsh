/**
 * 教育管理科研工作台 —— DeepSeek Harness Host 插件。
 *
 * 组件：
 *  - Host 工具：edu_scan / edu_read / edu_matrix / edu_reference（确定性、本地）
 *  - Web 接口：/eduadmin/api/overview、/matrix、/import（右栏面板的数据与动作）
 *  - Skill：eduadmin-workbench（结构化解析、分类统计、矩阵、可视化口径）
 *  - Subagent：eduadmin-reader preset + edu_delegate（见 cordis.patch.yml）
 *  - MCP：edu_library（文献库、批量导入、GB/T 7714 导出）
 */
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineTool } from './lib/tool-kit.mjs'
import { extractPdfText } from './lib/pdf.mjs'
import { findSections, metadataCandidates } from './lib/heuristics.mjs'
import { scanPdfs } from './lib/scan.mjs'
import { renderMatrix, COLUMNS } from './lib/matrix.mjs'
import { ensureDir, loadLibrary, paperId } from './lib/store.mjs'
import { resolveHome } from './lib/runtime-config.mjs'
import { formatGbt7714, formatReferences } from './lib/gbt7714.mjs'
import {
  handleImportRequest, handleMatrixRequest, handleOverviewRequest,
} from './lib/api.mjs'

export const name = 'eduadmin-workbench'
export const inject = ['tools', 'skills', 'webServer']

const SKILL_NAME = 'eduadmin-workbench'
const SKILL_DIR_URL = new URL('./skills/', import.meta.url)
const SKILL_BODY_URL = new URL('./skills/eduadmin-workbench/SKILL.md', import.meta.url)
const SKILL_DESCRIPTION = '教育管理专业文献科研工作台：批量解析本地 PDF 文献、提炼研究模型/结论/不足、按方法分类统计、生成文献矩阵与 GB/T 7714 参考文献，并在右侧工作台面板内完成浏览、统计、矩阵与导入。当用户提出“教育管理文献梳理”“研究方法统计”“文献矩阵”“参考文献格式”等需求时使用。'

function text(value) {
  return [{ type: 'text', text: value }]
}

function clip(value, limit) {
  const body = String(value ?? '')
  if (body.length <= limit) return body
  return `${body.slice(0, limit)}\n…（已截断，共 ${body.length} 字）`
}

function registerTools(ctx) {
  ctx.tools.register(defineTool({
    name: 'edu_scan',
    description: '扫描教育管理文献目录，返回 PDF 清单、内容指纹与重复检测。只读。',
    parameters: {
      dir: { type: 'string', required: true, description: '目录绝对路径' },
      recursive: { type: 'boolean', description: '是否递归，默认 true' },
      limit: { type: 'number', description: '最多返回数量，默认 500' },
    },
    output: {
      schema: { type: 'object', additionalProperties: true, properties: { root: { type: 'string' }, count: { type: 'number' }, files: { type: 'array', items: { type: 'json' } } } },
      render: (_args, value) => text(`目录：${value.root}\nPDF 数量：${value.count}\n重复：${value.duplicates.length} 组\n${value.files.slice(0, 30).map((file, index) => `${index + 1}. ${file.name}\n   ${file.path}`).join('\n')}`),
    },
    async execute(args) {
      if (!String(args.dir ?? '').trim()) throw new Error('dir 不能为空')
      return scanPdfs(args.dir, { recursive: args.recursive, limit: args.limit })
    },
  }))

  ctx.tools.register(defineTool({
    name: 'edu_read',
    description: '抽取一篇文献的正文、题名/作者/年份候选与章节定位；中文 PDF 支持 CID 字体。用于结构化解析。',
    parameters: {
      path: { type: 'string', required: true, description: 'PDF 绝对路径' },
      maxPages: { type: 'number', description: '最多页数，默认 40' },
      maxChars: { type: 'number', description: '返回正文字符上限，默认 12000' },
      home: { type: 'string', description: '文献库目录' },
    },
    output: {
      schema: { type: 'object', additionalProperties: true, properties: { path: { type: 'string' }, pageCount: { type: 'number' }, chars: { type: 'number' }, hasTextLayer: { type: 'boolean' }, metadata: { type: 'json' }, sections: { type: 'array', items: { type: 'json' } }, excerpt: { type: 'string' }, fullTextPath: { type: 'string' } } },
      render: (_args, value) => text(`文件：${value.path}\n页数：${value.pageCount}　字符：${value.chars}${value.hasTextLayer ? '' : '（疑为扫描版）'}\n题名候选：${(value.metadata.titleCandidates ?? []).join(' | ') || '未识别'}\n题名（文件名）：${value.metadata.titleFromFilename ?? '-'}\n作者：${(value.metadata.authorCandidates ?? []).join('、') || '-'}\n年份：${value.metadata.year ?? '-'}\n章节：${(value.sections ?? []).slice(0, 8).map((s) => s.heading).join(' / ') || '-'}\n\n${value.excerpt}`),
    },
    async execute(args) {
      const path = String(args.path ?? '').trim()
      if (!path) throw new Error('path 不能为空')
      const home = resolveHome(args.home)
      const result = await extractPdfText(path, { maxPages: args.maxPages })
      const metadata = metadataCandidates(result.pages, path)
      const sections = findSections(result.pages)
      const textDir = await ensureDir(join(home, 'text'))
      const id = paperId(path)
      const fullTextPath = join(textDir, `${id}.txt`)
      await writeFile(fullTextPath, result.text, 'utf8')
      return {
        path, id,
        pageCount: result.pageCount,
        chars: result.chars,
        hasTextLayer: result.chars >= 50,
        metadata, sections,
        excerpt: clip(result.text, Math.max(1000, Number(args.maxChars) || 12000)),
        fullTextPath,
      }
    },
  }))

  ctx.tools.register(defineTool({
    name: 'edu_matrix',
    description: '读取教育管理文献库，生成文献矩阵（md/csv/xlsx）并返回统计与质量审计。',
    parameters: {
      outDir: { type: 'string', required: true, description: '输出目录绝对路径' },
      title: { type: 'string', description: '文件基本名，默认「教育管理文献矩阵」' },
      home: { type: 'string', description: '文献库目录' },
    },
    output: {
      schema: { type: 'object', additionalProperties: true, properties: { files: { type: 'array', items: { type: 'string' } }, rows: { type: 'number' }, columns: { type: 'number' }, stats: { type: 'json' }, issues: { type: 'array', items: { type: 'json' } } } },
      render: (_args, value) => text(`已生成 ${value.files.length} 个文件：\n${value.files.join('\n')}\n文献 ${value.rows} 篇 × ${value.columns} 列；方法分布：${value.stats.byMethod.map((item) => `${item.key} ${item.count}`).join('，')}\n审计：${value.issues.length} 条`),
    },
    async execute(args) {
      if (!String(args.outDir ?? '').trim()) throw new Error('outDir 不能为空')
      const library = await loadLibrary(resolveHome(args.home))
      if (Object.keys(library.papers).length === 0) throw new Error('文献库为空，请先导入文献')
      return renderMatrix(library, { outDir: args.outDir, title: args.title ?? '教育管理文献矩阵' })
    },
  }))

  ctx.tools.register(defineTool({
    name: 'edu_reference',
    description: '按 GB/T 7714-2015 生成参考文献。传 id 生成单条，不传则生成全部（按年份排序）。',
    parameters: {
      id: { type: 'string', description: '文献 id；省略则输出全部' },
      home: { type: 'string', description: '文献库目录' },
    },
    output: {
      schema: { type: 'object', additionalProperties: true, properties: { count: { type: 'number' }, references: { type: 'array', items: { type: 'string' } }, text: { type: 'string' } } },
      render: (_args, value) => text(value.text),
    },
    async execute(args) {
      const library = await loadLibrary(resolveHome(args.home))
      if (args.id) {
        const paper = library.papers[args.id]
        if (!paper) throw new Error(`未找到文献 id=${args.id}`)
        const line = formatGbt7714(paper, 1)
        return { count: 1, references: [line], text: line }
      }
      const references = formatReferences(library)
      return { count: references.length, references, text: references.join('\n') }
    },
  }))
}

function registerSkill(ctx) {
  ctx.skills.registerProvider(() => ({
    name: SKILL_NAME,
    list: () => Promise.resolve([{
      name: SKILL_NAME,
      description: SKILL_DESCRIPTION,
      whenToUse: '用户要梳理教育管理文献、统计研究方法、生成文献矩阵或 GB/T 7714 参考文献时。',
      invocation: { modelInvocable: true, userInvocable: true },
      provider: SKILL_NAME,
      source: 'bundled',
      resourceBase: { kind: 'directory', path: fileURLToPath(SKILL_DIR_URL) },
      rank: 300,
      locator: SKILL_BODY_URL,
    }]),
    async get(candidate) {
      return {
        name: candidate.name,
        description: candidate.description,
        whenToUse: candidate.whenToUse,
        invocation: candidate.invocation,
        provider: candidate.provider,
        source: candidate.source,
        resourceBase: candidate.resourceBase,
        content: await readFile(SKILL_BODY_URL, 'utf8'),
      }
    },
  }))
}

function registerRoutes(ctx) {
  const webServer = ctx.webServer
  if (!webServer || typeof webServer.register !== 'function') return
  const home = resolveHome()
  ctx.effect(() => webServer.register({
    kind: 'exact', path: '/eduadmin/api/overview', handler: handleOverviewRequest(home),
  }), 'eduadmin: overview route')
  ctx.effect(() => webServer.register({
    kind: 'exact', path: '/eduadmin/api/matrix', handler: handleMatrixRequest(home),
  }), 'eduadmin: matrix route')
  ctx.effect(() => webServer.register({
    kind: 'exact', path: '/eduadmin/api/import', handler: handleImportRequest(home),
  }), 'eduadmin: import route')
}

export function apply(ctx) {
  registerTools(ctx)
  registerSkill(ctx)
  registerRoutes(ctx)
}

export const MATRIX_COLUMNS = COLUMNS
