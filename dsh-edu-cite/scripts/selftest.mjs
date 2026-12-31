/**
 * 自检：不启动 Harness，直接验证格式化内核与工具定义。
 * 运行：node scripts/selftest.mjs
 */
import { formatCitation } from '../lib/gbt7714.mjs'
import { apply, citeGbt7714 as tool } from '../index.js'

let failed = 0
let passed = 0

function check(label, actual, expected) {
  if (actual === expected) {
    passed += 1
    console.log(`PASS  ${label}\n      ${actual}`)
    return
  }
  failed += 1
  console.log(`FAIL  ${label}\n      期望：${expected}\n      实际：${actual}`)
}

function expectThrows(label, run, fragment) {
  try {
    run()
  } catch (error) {
    if (String(error.message).includes(fragment)) {
      passed += 1
      console.log(`PASS  ${label}\n      ${error.message}`)
      return
    }
    failed += 1
    console.log(`FAIL  ${label}\n      错误信息不符：${error.message}`)
    return
  }
  failed += 1
  console.log(`FAIL  ${label}\n      期望抛错，实际未抛错`)
}

// 1) 课程要求的测试文献
const target = formatCitation({
  title: '学校管理中的规训与调适——基于全景敞视主义的视角',
  authors: ['马丽英', '田友谊'],
  year: 2019,
  venue: '现代教育科学，2019（10）：48-53',
})
check(
  '目标文献（2 位作者，刊名含年(期):页码）',
  target.citation,
  '[1] 马丽英, 田友谊. 学校管理中的规训与调适——基于全景敞视主义的视角[J]. 现代教育科学, 2019(10): 48-53.',
)

// 2) 超过 3 位作者
check(
  '4 位作者只保留前 3 人并加「等」',
  formatCitation({
    title: '学校治理的边界',
    authors: ['张三', '李四', '王五', '赵六'],
    year: 2020,
    venue: '教育管理研究，2020（3）：12-20',
  }).citation,
  '[1] 张三, 李四, 王五, 等. 学校治理的边界[J]. 教育管理研究, 2020(3): 12-20.',
)

// 3) 缺期号与页码：只省略，不虚构
check(
  '缺期号与页码时省略',
  formatCitation({
    title: '教师专业发展的制度逻辑',
    authors: ['陈某'],
    year: 2021,
    venue: '教育研究',
  }).citation,
  '[1] 陈某. 教师专业发展的制度逻辑[J]. 教育研究, 2021.',
)

// 4) 学位论文
check(
  '学位论文 [D]',
  formatCitation({
    title: '中小学校长变革领导力研究',
    authors: ['刘某'],
    year: 2018,
    venue: '北京师范大学',
    type: 'D',
  }).citation,
  '[1] 刘某. 中小学校长变革领导力研究[D]. 北京师范大学, 2018.',
)

// 5) 没给 year，只从刊名里解析出期号与页码
check(
  '未给 year 时不补年份',
  formatCitation({
    title: '学校改进的实践路径',
    authors: ['周某'],
    venue: '现代教育科学（10）：48-53',
  }).citation,
  '[1] 周某. 学校改进的实践路径[J]. 现代教育科学(10): 48-53.',
)

// 6) 书名号包裹的来源
check(
  '来源带书名号',
  formatCitation({
    title: '规训与调适',
    authors: ['马丽英', '田友谊'],
    year: 2019,
    venue: '《现代教育科学》2019(10)：48-53',
  }).citation,
  '[1] 马丽英, 田友谊. 规训与调适[J]. 现代教育科学, 2019(10): 48-53.',
)

// 7) 无作者
check(
  '无作者时用「佚名」',
  formatCitation({ title: '学校管理年度报告', year: 2022, venue: '教育管理' }).citation,
  '[1] 佚名. 学校管理年度报告[J]. 教育管理, 2022.',
)

// 8) 非法类型与缺题名
expectThrows('非法 type 报错', () => formatCitation({ title: 'x', type: 'Z' }), 'J / D / C / M')
expectThrows('缺 title 报错', () => formatCitation({ title: '  ' }), 'title 不能为空')

// 9) 工具定义：参数 schema、必填项、渲染
const schema = tool.parameters
if (schema.required?.length === 1 && schema.required[0] === 'title' && schema.properties.venue) {
  passed += 1
  console.log('PASS  工具参数 schema（title 必填，含 authors/year/venue/type）')
} else {
  failed += 1
  console.log(`FAIL  工具参数 schema：${JSON.stringify(schema)}`)
}

const executed = await tool.execute({
  title: '学校管理中的规训与调适——基于全景敞视主义的视角',
  authors: ['马丽英', '田友谊'],
  year: 2019,
  venue: '现代教育科学，2019（10）：48-53',
  type: 'J',
})
const rendered = tool.output.render({}, executed)[0].text
console.log(`\n工具 execute 返回：\n${executed.citation}\n`)
console.log(`工具 render 输出：\n${rendered}\n`)

if (/^\[1\] 马丽英, 田友谊\./.test(rendered) && rendered.includes('期：10') && rendered.includes('页：48-53')) {
  passed += 1
  console.log('PASS  工具 render 含引文与解析字段')
} else {
  failed += 1
  console.log('FAIL  工具 render 内容')
}

// 10) 插件入口 apply()：用最小 fake ctx 模拟 Loader 的加载路径
const registered = []
const fakeCtx = {
  tools: {
    register(definition) {
      registered.push(definition)
      return () => {}
    },
  },
  effect(run) {
    return run()
  },
}
apply(fakeCtx)

if (registered.length === 1 && registered[0].name === 'cite_gbt7714') {
  passed += 1
  console.log('PASS  apply() 通过 ctx.tools.register 注册了 cite_gbt7714')
} else {
  failed += 1
  console.log(`FAIL  apply() 注册结果：${JSON.stringify(registered.map((item) => item.name))}`)
}

const viaApply = await registered[0].execute({
  title: '学校管理中的规训与调适——基于全景敞视主义的视角',
  authors: ['马丽英', '田友谊'],
  year: 2019,
  venue: '现代教育科学，2019（10）：48-53',
})
check(
  'apply() 注册后的工具执行结果',
  viaApply.citation,
  '[1] 马丽英, 田友谊. 学校管理中的规训与调适——基于全景敞视主义的视角[J]. 现代教育科学, 2019(10): 48-53.',
)

// 11) 输出 schema 一致性：缺失项返回 null 时也必须被声明过的 schema 接受
function violationsOf(schema, value, path = 'value') {
  if (!schema || typeof schema !== 'object') return []
  const hasObjectShape = schema.type === 'object' || schema.properties
  if (hasObjectShape) {
    if (value === null || typeof value !== 'object' || Array.isArray(value)) {
      return [`${path} 应为 object，实际为 ${value === null ? 'null' : typeof value}`]
    }
    const problems = []
    for (const [key, sub] of Object.entries(schema.properties ?? {})) {
      if (value[key] === undefined) continue
      problems.push(...violationsOf(sub, value[key], `${path}.${key}`))
    }
    return problems
  }
  if (schema.type === 'array') {
    if (!Array.isArray(value)) return [`${path} 应为 array`]
    return value.flatMap((item, index) => violationsOf(schema.items ?? {}, item, `${path}[${index}]`))
  }
  const expected = schema.type
  if (!expected) return [] // 空 schema：接受任意值（用于可为 null 的字段）
  const actual = value === null ? 'null' : Array.isArray(value) ? 'array' : typeof value
  if (expected !== actual) return [`${path} 应为 ${expected}，实际为 ${actual}`]
  return []
}

const outSchema = tool.output.schema
const shapeCases = [
  ['完整期刊记录', formatCitation({
    title: '学校管理中的规训与调适——基于全景敞视主义的视角',
    authors: ['马丽英', '田友谊'],
    year: 2019,
    venue: '现代教育科学，2019（10）：48-53',
  })],
  ['学位论文（无期号页码）', formatCitation({ title: '校长领导力研究', authors: ['刘某'], year: 2018, venue: '北京师范大学', type: 'D' })],
  ['只有题名', formatCitation({ title: '未出版手稿' })],
]

for (const [label, value] of shapeCases) {
  const problems = violationsOf(outSchema, value)
  if (problems.length === 0) {
    passed += 1
    console.log(`PASS  输出 schema 接受「${label}」`)
  } else {
    failed += 1
    console.log(`FAIL  输出 schema 拒绝「${label}」：${problems.join('；')}`)
  }
}

// 12) fields 里不出现 null：缺失项统一为空字符串
const sparse = formatCitation({ title: '未出版手稿' }).fields
const nullish = Object.entries(sparse).filter(([, value]) => value === null || value === undefined)
if (nullish.length === 0) {
  passed += 1
  console.log('PASS  fields 无 null（缺失项为空字符串）')
} else {
  failed += 1
  console.log(`FAIL  fields 出现 null：${nullish.map(([key]) => key).join(', ')}`)
}

console.log(`\n结果：${passed} 通过，${failed} 失败`)
process.exit(failed === 0 ? 0 : 1)
