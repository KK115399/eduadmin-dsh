#!/usr/bin/env node
/**
 * 教育管理科研工作台测试：
 *  1) GB/T 7714-2015 格式化边界
 *  2) 批量导入（抽取、归档、去重、扫描版标记）
 *  3) 面板接口（overview / matrix / import）状态码与数据
 *  4) Client 注册结构（标签类型、正文、标题、清理函数）
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { formatGbt7714 } from '../plugin/lib/gbt7714.mjs'
import { importFolder } from '../plugin/lib/import.mjs'
import {
  buildOverview, handleImportRequest, handleMatrixRequest, handleOverviewRequest, sanitizeTitle,
} from '../plugin/lib/api.mjs'
import { loadLibrary } from '../plugin/lib/store.mjs'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const results = []
function check(name, ok, detail = '') {
  results.push({ name, ok: Boolean(ok), detail })
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  — ${detail}` : ''}`)
}

// ---------- 1. GB/T 7714 ----------
check('期刊格式含卷期页码', formatGbt7714({ authors: ['姚计海'], title: '教学自主：教师专业发展的动力', year: 2009, venue: '中国教育学刊，2009（6）：83-86' }, 1)
  === '[1] 姚计海. 教学自主：教师专业发展的动力[J]. 中国教育学刊, 2009(6): 83-86.')
check('超过 3 位作者用“等”', formatGbt7714({ authors: ['甲', '乙', '丙', '丁'], title: '题名', year: 2020, venue: '管理世界' }, 2)
  .startsWith('[2] 甲, 乙, 丙, 等.'))
check('缺少来源不产出空标点', formatGbt7714({ authors: ['王'], title: '无来源', year: 2019 }, 3)
  === '[3] 王. 无来源[J]. 2019.')
check('学位论文类型可识别', formatGbt7714({ authors: ['李'], title: '学校治理研究', year: 2021, venue: '华东师范大学', type: 'D' }, 0)
  .includes('[D]. 华东师范大学, 2021.'))
check('标题清洗去掉路径分隔符', sanitizeTitle('../../etc/x') === 'etcx')

// ---------- 2. 批量导入 ----------
const home = join(root, 'tests', '.tmp-home')
rmSync(home, { recursive: true, force: true })
mkdirSync(home, { recursive: true })
const fixtures = join(root, 'tests', 'fixtures')
const first = await importFolder(home, fixtures, { limit: 10 })
check('导入扫描到 3 个文件', first.total === 3, `total=${first.total}`)
check('成功导入 2 篇', first.imported === 2, `imported=${first.imported}`)
check('损坏 PDF 记为失败', first.failed === 1, `failed=${first.failed}`)
check('扫描版标记 needs-ocr', first.needsOcr === 1, `needsOcr=${first.needsOcr}`)
check('归档目录生成原件', readdirSync(join(home, 'archive')).length === 2, readdirSync(join(home, 'archive')).join(','))
check('归档文件可读', readdirSync(join(home, 'archive')).every((name) => existsSync(join(home, 'archive', name))))

const lib = await loadLibrary(home)
check('文献库写入 2 篇', Object.keys(lib.papers).length === 2)
check('卡片带 GB/T 7714 字段', Object.values(lib.papers).every((paper) => typeof paper.reference === 'string' && paper.reference.length > 0))
check('卡片状态为 imported/needs-ocr', Object.values(lib.papers).every((paper) => ['imported', 'needs-ocr'].includes(paper.status)))

const second = await importFolder(home, fixtures, { limit: 10 })
check('重复导入不新增', second.imported === 0 && second.updated === 2, `imported=${second.imported}, updated=${second.updated}`)

// ---------- 3. 面板接口 ----------
const overview = await buildOverview(home)
check('overview 总数 2', overview.total === 2)
check('overview 方法为未标注', overview.stats.byMethod[0].key === '未标注', JSON.stringify(overview.stats.byMethod))
check('overview 待精读数 2', overview.pending === 2)
check('overview 年份范围可为空数组', overview.yearRange === null || Array.isArray(overview.yearRange), JSON.stringify(overview.yearRange))

function fakeRes() {
  return {
    statusCode: 0, headers: {}, body: '',
    setHeader(key, value) { this.headers[key.toLowerCase()] = value },
    end(chunk) { if (chunk !== undefined) this.body += chunk },
  }
}
function fakeReq(method, body) {
  return { method, async *[Symbol.asyncIterator]() { if (body) yield Buffer.from(body) } }
}

let res = fakeRes()
await handleOverviewRequest(home)(fakeReq('GET'), res)
check('GET overview 200 且 JSON 合法', res.statusCode === 200 && JSON.parse(res.body).ok === true)

res = fakeRes()
await handleMatrixRequest(home)(fakeReq('POST', JSON.stringify({ title: '测试矩阵' })), res)
const matrix = JSON.parse(res.body)
check('POST matrix 200 且 2 行', res.statusCode === 200 && matrix.rows === 2, `${matrix.rows} 行`)
check('矩阵文件真实落盘', matrix.files.every((file) => existsSync(file)))
check('xlsx 为 ZIP 容器', readFileSync(matrix.files.find((file) => file.endsWith('.xlsx'))).subarray(0, 2).toString('latin1') === 'PK')

res = fakeRes()
await handleMatrixRequest(home)(fakeReq('GET'), res)
check('GET matrix 返回 405', res.statusCode === 405)

res = fakeRes()
await handleImportRequest(home)(fakeReq('POST', JSON.stringify({ dir: 'relative/path' })), res)
check('相对路径导入返回 400', res.statusCode === 400)

res = fakeRes()
await handleImportRequest(home)(fakeReq('POST', JSON.stringify({ dir: fixtures, recursive: false })), res)
const imported = JSON.parse(res.body)
check('POST import 200 且不新增', res.statusCode === 200 && imported.imported === 0, `imported=${imported.imported}`)

res = fakeRes()
await handleImportRequest(home)(fakeReq('GET'), res)
check('GET import 返回 405', res.statusCode === 405)

// ---------- 4. Client 注册 ----------
const loaded = []
globalThis.window = { __ModuleLoader__: { load: (spec) => loaded.push(spec) } }
const ReactStub = {
  createElement: (...args) => ({ args }),
  useState: (initial) => [typeof initial === 'function' ? initial() : initial, () => {}],
  useEffect: () => {},
  useCallback: (fn) => fn,
}
await import('../plugin/client.js')
check('Client 模块 id 正确', loaded.length === 1 && loaded[0].id === '@local/dsh-eduadmin-workbench')
const plugin = loaded[0].factory((name) => {
  if (name === 'react') return ReactStub
  throw new Error(`unexpected require: ${name}`)
})
const tabTypes = []
const slots = []
const ctx = {
  effect(fn) { const dispose = fn(); check('effect 返回清理函数', typeof dispose === 'function'); return dispose },
  slots: { inject: (_slot, cb) => cb(), register: (options, component) => { slots.push({ slot: options.name, key: options.key, component }); return () => {} } },
  sidebarRightTabs: { register: (definition) => { tabTypes.push(definition); return () => {} } },
}
plugin.apply(ctx)
check('注册 1 个 tab 类型', tabTypes.length === 1)
check('tab kind 为 eduadmin-workbench', tabTypes[0].kind === 'eduadmin-workbench')
check('tab 标题为“科研工作台”', tabTypes[0].title() === '科研工作台')
check('guide 入口存在', tabTypes[0].guide.length === 1 && tabTypes[0].guide[0].id === 'eduadmin-workbench')
check('正文与标题 slot 均已注册', slots.length === 2 && slots.some((item) => item.slot === 'sidebar.right.pane.tab') && slots.some((item) => item.slot === 'sidebar.right.pane.tab.title'))
check('slot key 与 tab id 一致', slots.every((item) => item.key === '@local/dsh-eduadmin-workbench'))

// ---------- 5. 现有文献库数据契约 ----------
const projectOverview = await buildOverview(join(root, 'data'))
check('现有文献库可读取（≥13 篇）', projectOverview.total >= 13, `total=${projectOverview.total}`)
check('现有文献库有方法分布', projectOverview.stats.byMethod.length >= 3, JSON.stringify(projectOverview.stats.byMethod))

rmSync(home, { recursive: true, force: true })
const failed = results.filter((item) => !item.ok)
mkdirSync(join(root, 'logs'), { recursive: true })
writeFileSync(join(root, 'logs', 'test-workbench.json'), JSON.stringify({
  at: new Date().toISOString(), total: results.length, failed: failed.length, results,
}, null, 2))
console.log(`\n${results.length - failed.length}/${results.length} 通过`)
if (failed.length > 0) process.exitCode = 1
