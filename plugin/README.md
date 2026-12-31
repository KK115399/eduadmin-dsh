# 教育管理科研工作台（Education Administration Research Workbench）

DeepSeek Harness 插件：把教育管理方向的文献梳理、方法统计、文献矩阵和参考文献格式，收进**同一个右侧工作台面板**，用标签页切换，不弹独立窗口。

- 包名：`@local/dsh-eduadmin-workbench`
- 数据目录：`data/`（可用 `scripts/render-patch.mjs --home` 改）
- 依赖：`pdfjs-dist@3.11.174`（随包安装，离线可用）

## 面板结构（全部在右栏一个标签页内）

| 标签页 | 内容 |
|---|---|
| 总览 | 文献总数、年份跨度、方法类数、待精读数；年度分布、方法分布、来源 Top 5 |
| 文献 | 搜索（题名/作者/研究模型/结论）、方法筛选、卡片（含研究模型、结论、不足、GB/T 7714） |
| 统计 | 方法占比表、字段覆盖率、质量审计清单 |
| 矩阵 | 一键生成 17 列文献矩阵（md/csv/xlsx），显示文件名与行数 |
| 导入 | 输入目录、是否递归、批量导入并归档原件，逐文件显示结果 |

## 架构

```
右栏工作台（client.js，一个面板五个标签页）
        │ fetch
        ▼
Host 插件（index.mjs）
  ├── /eduadmin/api/overview   统计 + 卡片
  ├── /eduadmin/api/matrix     生成矩阵
  └── /eduadmin/api/import     批量导入（抽取 + 归档）
  ├── 工具 edu_scan / edu_read / edu_matrix / edu_reference
  └── Skill: eduadmin-workbench
        ▲
        │ MCP stdio
  edu_library（server.mjs）：import_folder / read_local / save_paper /
  search_papers / library_stats / export_library / references_gbt7714 / delete_paper
        ▲
        │ edu_delegate（spawn + eduadmin-reader preset）
  Subagent：教育管理精读员（研究模型 / 结论 / 不足 / GB/T 7714）
```

## 安装

```sh
cd plugin
node scripts/render-patch.mjs --home ../data
```

然后 Plugins → Add plugin 选择 `plugin/`，或让 Agent 执行 `plugin_manager install_bundle`。
安装后**刷新页面**，右栏 → `+` → **教育管理科研工作台**。

## 数据

```
data/
├── library.json     卡片库（唯一写入口：MCP 或面板导入接口）
├── archive/         导入时归档的 PDF 原件
├── text/            精读时落盘的全文
├── output/          矩阵产物
└── exports/         GB/T 7714 / BibTeX 导出
```

## Skill 与 Subagent

- Skill `eduadmin-workbench`：教育管理研究方法编码、字段规范、统计口径、GB/T 7714 规则、质量红线。
- Subagent `eduadmin-reader`（工具 `edu_delegate`）：只读单篇，返回 JSON 卡片，重点产出 `researchModel`、`findings`、`limitations`、`reference`。

## 已知限制

- 扫描版 PDF 只归档并标 `needs-ocr`，不生成方法与结论。
- 导入只做确定性抽取（题名/作者/年份候选），方法与结论需精读补齐。
- 面板渲染需真实浏览器确认；本仓库提供接口与注册结构测试。
