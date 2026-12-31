/**
 * 教育管理科研工作台的只读/写接口。
 *
 *  GET  /eduadmin/api/overview  → 面板数据（统计 + 卡片 + 待完善项）
 *  POST /eduadmin/api/matrix    → 生成文献矩阵（md/csv/xlsx）
 *  POST /eduadmin/api/import    → 批量导入 PDF（抽取 + 归档）
 *
 * 全部为同源本地接口；写操作仅 POST，标题与目录做清洗。
 */
import { join } from 'node:path'
import { auditLibrary, ensureDir, libraryStats, loadLibrary } from './store.mjs'
import { renderMatrix } from './matrix.mjs'
import { importFolder } from './import.mjs'

const MAX_BODY_BYTES = 64 * 1024

function sendJson(res, status, value, head = false) {
  res.statusCode = status
  res.setHeader('content-type', 'application/json; charset=utf-8')
  res.setHeader('cache-control', 'no-store')
  if (head) {
    res.end()
    return
  }
  res.end(JSON.stringify(value))
}

async function readBody(req) {
  let size = 0
  const chunks = []
  for await (const chunk of req) {
    size += chunk.length
    if (size > MAX_BODY_BYTES) return null
    chunks.push(Buffer.from(chunk))
  }
  return Buffer.concat(chunks).toString('utf8')
}

/** 输出文件基本名清洗，避免路径穿越。 */
export function sanitizeTitle(value, fallback = '教育管理文献矩阵') {
  const raw = String(value ?? '').trim() || fallback
  const cleaned = raw.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '').replace(/\.{2,}/g, '').trim().slice(0, 40)
  return cleaned || fallback
}

/** 面板用的卡片投影。 */
function projectPaper(id, paper) {
  return {
    id,
    title: paper.title ?? '(无题名)',
    authors: paper.authors ?? [],
    year: paper.year ?? null,
    venue: paper.venue ?? null,
    method: paper.method ?? '未标注',
    design: paper.design ?? null,
    sample: paper.sample ?? null,
    researchModel: paper.researchModel ?? null,
    findings: (paper.findings ?? []).slice(0, 2),
    limitations: (paper.limitations ?? []).slice(0, 2),
    reference: paper.reference ?? null,
    evidence: (paper.evidence ?? []).filter((item) => item && typeof item === 'object'),
    tags: paper.tags ?? [],
    confidence: paper.confidence ?? null,
    status: paper.status ?? 'coded',
  }
}

/** 组装面板数据。 */
export async function buildOverview(home) {
  const library = await loadLibrary(home)
  const stats = libraryStats(library)
  const issues = auditLibrary(library)
  const papers = Object.entries(library.papers)
    .map(([id, paper]) => projectPaper(id, paper))
    .sort((a, b) => (b.year ?? 0) - (a.year ?? 0))
  const years = papers.map((paper) => paper.year).filter(Boolean)
  const pending = papers.filter((paper) => paper.status === 'imported' || paper.status === 'needs-ocr').length
  const withModel = papers.filter((paper) => paper.researchModel).length
  return {
    ok: true,
    home,
    generatedAt: new Date().toISOString(),
    total: papers.length,
    yearRange: years.length > 0 ? [Math.min(...years), Math.max(...years)] : null,
    pending,
    withModel,
    stats,
    issueCount: issues.length,
    issues,
    papers,
  }
}

/** GET /eduadmin/api/overview */
export function handleOverviewRequest(home) {
  return async (req, res) => {
    try {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.setHeader('allow', 'GET, HEAD')
        sendJson(res, 405, { ok: false, error: '仅支持 GET/HEAD' })
        return
      }
      const payload = await buildOverview(home)
      const body = JSON.stringify(payload)
      res.statusCode = 200
      res.setHeader('content-type', 'application/json; charset=utf-8')
      res.setHeader('cache-control', 'no-store')
      if (req.method === 'HEAD') res.end()
      else res.end(body)
    } catch (error) {
      sendJson(res, 500, { ok: false, error: error?.message ?? String(error) })
    }
  }
}

/** POST /eduadmin/api/matrix */
export function handleMatrixRequest(home) {
  return async (req, res) => {
    try {
      if (req.method !== 'POST') {
        res.setHeader('allow', 'POST')
        sendJson(res, 405, { ok: false, error: '仅支持 POST' })
        return
      }
      const body = await readBody(req)
      if (body === null) {
        sendJson(res, 413, { ok: false, error: `请求体超过 ${MAX_BODY_BYTES} 字节` })
        return
      }
      let input = {}
      if (body.trim()) {
        try {
          input = JSON.parse(body)
        } catch {
          sendJson(res, 400, { ok: false, error: '请求体不是合法 JSON' })
          return
        }
      }
      const title = sanitizeTitle(input.title)
      const library = await loadLibrary(home)
      if (Object.keys(library.papers).length === 0) {
        sendJson(res, 400, { ok: false, error: '文献库为空，请先导入文献' })
        return
      }
      const outDir = await ensureDir(join(home, 'output'))
      const rendered = await renderMatrix(library, { outDir, title })
      sendJson(res, 200, {
        ok: true,
        title,
        files: rendered.files,
        rows: rendered.rows,
        columns: rendered.columns,
        issueCount: rendered.issues.length,
        generatedAt: new Date().toISOString(),
      })
    } catch (error) {
      sendJson(res, 500, { ok: false, error: error?.message ?? String(error) })
    }
  }
}

/** POST /eduadmin/api/import */
export function handleImportRequest(home) {
  return async (req, res) => {
    try {
      if (req.method !== 'POST') {
        res.setHeader('allow', 'POST')
        sendJson(res, 405, { ok: false, error: '仅支持 POST' })
        return
      }
      const body = await readBody(req)
      if (body === null) {
        sendJson(res, 413, { ok: false, error: `请求体超过 ${MAX_BODY_BYTES} 字节` })
        return
      }
      let input = {}
      try {
        input = body.trim() ? JSON.parse(body) : {}
      } catch {
        sendJson(res, 400, { ok: false, error: '请求体不是合法 JSON' })
        return
      }
      const dir = String(input.dir ?? '').trim()
      if (!dir.startsWith('/')) {
        sendJson(res, 400, { ok: false, error: 'dir 必须是绝对路径' })
        return
      }
      const result = await importFolder(home, dir, {
        recursive: input.recursive !== false,
        archive: input.archive !== false,
        limit: Number(input.limit) || 50,
      })
      sendJson(res, result.ok ? 200 : 400, result)
    } catch (error) {
      sendJson(res, 500, { ok: false, error: error?.message ?? String(error) })
    }
  }
}
