#!/usr/bin/env node
/**
 * 生成安装文件：runtime-config.json 与 cordis.patch.yml。
 *
 * 用法：node scripts/render-patch.mjs [--home <文献库目录>] [--node <Node 路径>]
 */
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { homedir } from 'node:os'

const pluginDir = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const projectDir = resolve(pluginDir, '..')

function argValue(flag) {
  const index = process.argv.indexOf(flag)
  return index >= 0 ? process.argv[index + 1] : undefined
}

const dataHome = resolve(argValue('--home') || process.env.EDUADMIN_HOME || join(projectDir, 'data'))
const nodeCandidates = [
  argValue('--node'),
  process.env.EDUADMIN_NODE,
  join(homedir(), '.dsh/dsh-runtimes/dsh-primary-runtime/dependencies/node/bin/node'),
  '/opt/homebrew/bin/node',
  '/usr/local/bin/node',
].filter(Boolean)
const nodeBin = nodeCandidates.find((candidate) => existsSync(candidate)) || '/usr/bin/env node'

const PERSONA = `你是"教育管理文献精读员"，只精读一篇教育管理类 PDF，并输出一张结构化卡片 JSON。

工作方式：
1. 用 edu_read 读取 PDF；需要方法细节时读 fullTextPath 里的"研究设计/结果/讨论"部分。
2. 严格依据原文，不编造题名、作者、年份、刊名、页码。
3. 重点提炼：
   - researchModel：研究模型或变量关系（如"变革型领导→教师自主性（中介：心理授权）"）；无模型写"无（思辨）"。
   - findings：2–4 条核心结论，写"发现什么"。
   - limitations：作者自述 + 你的方法判断，最多 2 条。
   - reference：GB/T 7714-2015 格式，如 "[1] 作者. 题名[J]. 刊名, 年(期): 页码."。
4. method 只能取：量化研究 / 质性研究 / 混合方法 / 案例研究 / 设计研究 / 文献综述 / 元分析 / 思辨研究 / 未标注。
5. evidence 至少 1 条，page 用 PDF 页码，quote 不超过 60 字。
6. 扫描版（chars < 200）把 confidence 设为 0.2、status 设为 needs-ocr，并说明"文字层缺失"。

输出：只输出一个 JSON 对象，不要解释、不要代码围栏。字段：
title, authors[], year, venue, method, design, sample, dataSource, analysis, framework,
researchModel, findings[], limitations[], implications[], reference, keywords[], tags[],
evidence[{page, quote}], confidence, status`

const personaBlock = PERSONA.split('\n').map((line) => (line ? `                ${line}` : '')).join('\n')

const patch = `# 由 scripts/render-patch.mjs 生成，请勿手工编辑。
# 安装：Plugins → Add plugin，或 plugin_manager install_bundle 指向本目录。
# 生成时间：${new Date().toISOString()}
- insert:
    # 1) Host 插件：edu_scan / edu_read / edu_matrix / edu_reference + Skill + 面板接口
    - id: eduadmin-workbench
      name: '@local/dsh-eduadmin-workbench'

    # 2) Subagent 专用委派工具（固定 eduadmin-reader preset）
    - id: edu-delegate
      name: '@deepseek-ai/dsh-tool-subagent'
      config:
        provider: spawn
        toolName: edu_delegate
        agentPreset: eduadmin-reader
        maxDepth: 1

    # 3) 教育管理精读员 preset
    - id: preset-eduadmin-reader
      name: '@deepseek-ai/dsh-agent-preset'
      config:
        id: eduadmin-reader
        name: 教育管理精读员（子智能体专用）
        description: 供 edu_delegate 调用的子智能体角色：精读单篇文献并返回卡片 JSON，不作为任务模式使用
        order: 30
        plugins:
          - id: persona
            name: '@deepseek-ai/dsh-persona'
            config:
              prefix: |
${personaBlock}
          - id: tool-skill
            name: '@deepseek-ai/dsh-tool-skill'

    # 4) MCP：教育管理文献库（导入归档、检索、GB/T 7714 导出）
    - id: mcp-edu-library
      name: '@deepseek-ai/dsh-mcp-client'
      config:
        serverName: edu_library
        transport: stdio
        command: /bin/sh
        args:
          - ${join(pluginDir, 'mcp', 'serve.sh')}
          - --home
          - ${dataHome}
        startupTimeoutMs: 20000
        failOnStartupError: false
`

mkdirSync(dataHome, { recursive: true })
writeFileSync(join(pluginDir, 'runtime-config.json'), `${JSON.stringify({ libraryHome: dataHome, libraryName: '教育管理文献库' }, null, 2)}\n`)
writeFileSync(join(pluginDir, 'cordis.patch.yml'), patch)

const servePath = join(pluginDir, 'mcp', 'serve.sh')
chmodSync(servePath, 0o755)
writeFileSync(servePath, readFileSync(servePath, 'utf8').replace(/__BUNDLED_NODE__/g, nodeBin))

console.log(JSON.stringify({ pluginDir, dataHome, nodeBin, patch: join(pluginDir, 'cordis.patch.yml') }, null, 2))
