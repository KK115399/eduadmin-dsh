/**
 * 教育管理引文助手（@local/dsh-edu-cite）—— DeepSeek Harness Host 插件。
 *
 * 只做一件事：注册 cite_gbt7714 工具，把一条文献信息格式化为
 * GB/T 7714-2015 参考文献。格式化逻辑在 lib/gbt7714.mjs，纯函数、可单测。
 *
 * 不 import @deepseek-ai/* 包：以「本地目录链接」方式安装的插件无法解析
 * dsh 安装目录里的裸包名。工具注册表接受原始 JSON Schema 定义，因此这里
 * 自带一个最小 defineTool，避免任何外部依赖。
 */
import { formatCitation, TYPE_LABEL } from './lib/gbt7714.mjs'

export const name = 'edu-cite'

/** 只依赖 Host 的工具注册表。 */
export const inject = ['tools']

function text(value) {
  return [{ type: 'text', text: value }]
}

/** 最小工具描述器：把参数 DSL 编译成 JSON Schema，并保留入参校验。 */
function defineTool(options) {
  if (!options.name || typeof options.name !== 'string') throw new Error('工具必须有 name')
  if (typeof options.execute !== 'function') throw new Error(`工具 ${options.name} 缺少 execute`)
  if (!options.output || typeof options.output.render !== 'function') {
    throw new Error(`工具 ${options.name} 必须声明 output.render`)
  }

  const toSchema = (spec) => {
    const node = {}
    if (spec.description) node.description = spec.description
    if (spec.enum) node.enum = [...spec.enum]
    switch (spec.type) {
      case 'string':
        node.type = 'string'
        break
      case 'number':
        node.type = 'number'
        break
      case 'boolean':
        node.type = 'boolean'
        break
      case 'array':
        node.type = 'array'
        node.items = toSchema(spec.items ?? {})
        break
      case 'object':
        node.type = 'object'
        node.properties = Object.fromEntries(
          Object.entries(spec.properties ?? {}).map(([key, value]) => [key, toSchema(value)]),
        )
        node.additionalProperties = spec.additionalProperties !== false
        break
      case 'json':
        // 空 schema：接受任意 JSON 值。
        return {}
      default:
        throw new Error(`不支持的参数类型：${String(spec.type)}`)
    }
    return node
  }

  const properties = {}
  const required = []
  for (const [key, spec] of Object.entries(options.parameters ?? {})) {
    properties[key] = toSchema(spec)
    if (spec.required === true) required.push(key)
  }
  const parameters = { type: 'object', properties, additionalProperties: true }
  if (required.length > 0) parameters.required = required

  const validate = (args) => {
    if (args === null || typeof args !== 'object' || Array.isArray(args)) return ['参数必须是对象']
    const problems = []
    for (const [key, spec] of Object.entries(options.parameters ?? {})) {
      const value = args[key]
      if (spec.required === true && (value === undefined || value === null || value === '')) {
        problems.push(`缺少必填参数：${key}`)
        continue
      }
      if (value === undefined || value === null) continue
      if (spec.type === 'string' && typeof value !== 'string') problems.push(`${key} 应为 string`)
      if (spec.type === 'number' && (typeof value !== 'number' || !Number.isFinite(value))) {
        problems.push(`${key} 应为 number`)
      }
      if (spec.type === 'array' && !Array.isArray(value)) problems.push(`${key} 应为 array`)
      if (spec.enum && value !== undefined && value !== null && !spec.enum.includes(value)) {
        problems.push(`${key} 必须是 ${spec.enum.join(' / ')} 之一`)
      }
    }
    return problems
  }

  return {
    name: options.name,
    description: options.description ?? '',
    parameters,
    output: {
      schema: toSchema(options.output.schema ?? { type: 'json' }),
      render: options.output.render,
    },
    async execute(args, exec) {
      const problems = validate(args)
      if (problems.length > 0) throw new Error(`参数校验失败：${problems.join('；')}`)
      return options.execute(args, exec)
    },
  }
}

function renderCitation(value) {
  const f = value.fields
  const sourceBits = [
    f.source ? `来源：${f.source}` : '来源：未提供',
    f.year ? `年：${f.year}` : '年：未提供',
    f.issue ? `期：${f.issue}` : '期：未提供',
    f.pages ? `页：${f.pages}` : '页：未提供',
  ]
  const notes = value.notes.length > 0 ? `\n${value.notes.map((note) => `注：${note}`).join('\n')}` : ''
  return text(`${value.citation}\n${sourceBits.join('　')}　类型：${f.typeLabel}（${f.type}）${notes}`)
}

function citeTool() {
  return defineTool({
    name: 'cite_gbt7714',
    description: '把一条文献信息格式化为 GB/T 7714-2015 参考文献（单条，序号固定 [1]）。'
      + '作者超过 3 人保留前 3 人并加「等」；缺少年、期、页码时省略对应片段，不虚构。',
    parameters: {
      title: { type: 'string', required: true, description: '文献题名。' },
      authors: {
        type: 'array',
        items: { type: 'string' },
        description: '作者姓名，按署名顺序；超过 3 人只保留前 3 人并加「等」。',
      },
      year: { type: 'number', description: '出版年份，四位数字，如 2019。' },
      venue: {
        type: 'string',
        description: '刊名、学位授予单位或出版社；可带「刊名，年（期）：起止页」，其中年份、期号、页码会被解析，缺项省略。',
      },
      type: {
        type: 'string',
        enum: ['J', 'D', 'C', 'M'],
        description: '文献类型：J 期刊（默认）、D 学位论文、C 会议论文、M 专著。',
      },
    },
    output: {
      schema: {
        type: 'object',
        properties: {
          citation: { type: 'string', description: '带 [1] 序号的引文。' },
          citationWithoutIndex: { type: 'string', description: '不带序号的引文。' },
          fields: {
            type: 'object',
            properties: {
              authors: { type: 'array', items: { type: 'string' } },
              title: { type: 'string' },
              type: { type: 'string' },
              typeLabel: { type: 'string' },
              // 缺失项返回空字符串（不是 null），这几项因此都是普通 string。
              source: { type: 'string', description: '刊名；缺失为空字符串。' },
              year: { type: 'string', description: '四位年份字符串；缺失为空字符串。' },
              issue: { type: 'string', description: '期号；缺失为空字符串。' },
              pages: { type: 'string', description: '起止页；缺失为空字符串。' },
            },
            additionalProperties: true,
          },
          notes: { type: 'array', items: { type: 'string' } },
        },
        additionalProperties: true,
      },
      render: (_args, value) => renderCitation(value),
    },
    execute(args) {
      return formatCitation(args)
    },
  })
}

export function apply(ctx) {
  ctx.effect(() => ctx.tools.register(citeTool()), 'edu-cite: cite_gbt7714')
}

/** 供自检脚本直接检查参数与渲染。 */
export const citeGbt7714 = citeTool()
export { formatCitation, TYPE_LABEL }
