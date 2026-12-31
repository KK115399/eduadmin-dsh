/**
 * 轻量工具描述器。
 *
 * 为什么不直接 `import { defineTool } from '@deepseek-ai/dsh-tools'`：
 * profile 里以「本地目录链接」方式安装的插件，其裸包导入不走 dsh 安装目录的解析层，
 * 在本机 0.2.2-rc.3 上会抛 ERR_MODULE_NOT_FOUND（已实测）。工具注册表本身接受
 * 「原始 JSON Schema 工具」，因此这里把参数 DSL 编译成 JSON Schema，并自行做
 * 与 defineTool 同口径的入参校验，插件即可在任何 0.2.x 上加载。
 */

/** 参数 DSL → JSON Schema（仅覆盖本插件用到的子集）。 */
function toJsonSchema(spec) {
  if (!spec || typeof spec !== 'object') throw new Error('非法的参数描述')
  const node = {}
  if (spec.description) node.description = spec.description
  if (spec.title) node.title = spec.title
  if (spec.default !== undefined) node.default = spec.default
  switch (spec.type) {
    case 'string':
      node.type = 'string'
      if (spec.enum) node.enum = [...spec.enum]
      if (spec.const !== undefined) node.const = spec.const
      break
    case 'number':
    case 'integer':
      node.type = spec.type
      if (spec.enum) node.enum = [...spec.enum]
      break
    case 'boolean':
      node.type = 'boolean'
      break
    case 'null':
      node.type = 'null'
      break
    case 'array':
      node.type = 'array'
      if (spec.items) node.items = toJsonSchema(spec.items)
      break
    case 'object':
      node.type = 'object'
      node.properties = Object.fromEntries(
        Object.entries(spec.properties ?? {}).map(([key, value]) => [key, toJsonSchema(value)]),
      )
      node.additionalProperties = spec.additionalProperties !== false
      break
    case 'json':
      // 任意 JSON 值：用空 schema 表示。DSH 的 JsonSchemaError 不接受 type 数组。
      delete node.type
      break
    default:
      throw new Error(`不支持的参数类型：${String(spec.type)}`)
  }
  return node
}

/** 参数根：隐式开放对象，required 通过每个属性的 `required: true` 表达。 */
function parametersToJsonSchema(spec) {
  const properties = {}
  const required = []
  for (const [key, value] of Object.entries(spec)) {
    const { required: isRequired, ...rest } = value
    properties[key] = toJsonSchema(rest)
    if (isRequired === true) required.push(key)
  }
  const schema = { type: 'object', properties, additionalProperties: true }
  if (required.length > 0) schema.required = required
  return schema
}

/** 输出值 schema：与 dsh-tools 的 ValueSchemaSpec 同形，直接转 JSON Schema。 */
function valueToJsonSchema(spec) {
  const node = toJsonSchema(spec)
  if (spec.type === 'object') node.required = []
  return node
}

/** 单个值校验，返回问题字符串数组。 */
function violationsOf(spec, value, path) {
  if (value === undefined) return []
  const type = spec.type
  const fail = (expected) => [`${path || 'args'} 应为 ${expected}，实际为 ${typeof value}`]
  if (type === 'string') {
    if (typeof value !== 'string') return fail('string')
    if (spec.enum && !spec.enum.includes(value)) return [`${path} 必须是 ${spec.enum.join(' / ')} 之一`]
    return []
  }
  if (type === 'number' || type === 'integer') {
    if (typeof value !== 'number' || !Number.isFinite(value)) return fail('number')
    if (type === 'integer' && !Number.isInteger(value)) return [`${path} 应为整数`]
    if (spec.enum && !spec.enum.includes(value)) return [`${path} 必须是 ${spec.enum.join(' / ')} 之一`]
    return []
  }
  if (type === 'boolean') return typeof value === 'boolean' ? [] : fail('boolean')
  if (type === 'array') {
    if (!Array.isArray(value)) return fail('array')
    const problems = []
    value.forEach((item, index) => {
      if (spec.items) problems.push(...violationsOf(spec.items, item, `${path}[${index}]`))
    })
    return problems
  }
  if (type === 'object') {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) return fail('object')
    return []
  }
  return []
}

/**
 * 构造注册表可直接接受的工具定义（与 dsh-tools `defineTool` 的返回同形）。
 * @param {{name: string, description: string, parameters: Record<string, object>, output: {schema: object, render: Function}, execute: Function}} options
 */
export function defineTool(options) {
  if (!options.name || typeof options.name !== 'string') throw new Error('工具必须有 name')
  if (typeof options.execute !== 'function') throw new Error(`工具 ${options.name} 缺少 execute`)
  if (!options.output || typeof options.output.render !== 'function') {
    throw new Error(`工具 ${options.name} 必须声明 output.render`)
  }
  const parameters = parametersToJsonSchema(options.parameters ?? {})
  const validate = (args) => {
    if (args === null || typeof args !== 'object' || Array.isArray(args)) return ['参数必须是对象']
    const problems = []
    for (const [key, spec] of Object.entries(options.parameters ?? {})) {
      if (spec.required === true && (args[key] === undefined || args[key] === null || args[key] === '')) {
        problems.push(`缺少必填参数：${key}`)
        continue
      }
      problems.push(...violationsOf(spec, args[key], key))
    }
    return problems
  }
  return {
    name: options.name,
    description: options.description ?? '',
    parameters,
    output: {
      schema: valueToJsonSchema(options.output.schema ?? { type: 'json' }),
      render: options.output.render,
    },
    async execute(args, exec) {
      const problems = validate(args)
      if (problems.length > 0) throw new Error(`参数校验失败：${problems.join('；')}`)
      return options.execute(args, exec)
    },
  }
}
