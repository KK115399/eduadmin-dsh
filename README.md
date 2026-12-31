# 教育管理科研工作台（DSH 插件源码）

这是研究生课程作业《打造并介绍属于你的 DeepSeek Harness》的个人插件作品源码。仓库包含两个插件：

- `plugin/`：主插件 `@local/dsh-eduadmin-workbench`。在 DeepSeek Harness 右栏提供一个「科研工作台」标签页，内含总览、文献、统计、矩阵、导入五个页签；同时提供 Host 工具、Skill 与子智能体委派。
- `dsh-edu-cite/`：在创造模式中制作的小插件 `@local/dsh-edu-cite`。注册工具 `cite_gbt7714`，把一条文献信息格式化为 GB/T 7714-2015 引文。

![工作台面板](docs/workbench.png)

![创造模式](docs/creation-mode.png)

## 它能做什么

- 批量导入本地 PDF，抽取题名/作者/年份候选，计算内容指纹去重，原件归档；
- 由子智能体单篇精读，提炼研究模型、结论、不足与页码证据；
- 按研究方法编码统计，导出 17 列文献矩阵（Markdown / CSV / XLSX）；
- 按 GB/T 7714-2015 生成单条或整表参考文献；
- 所有操作在右栏一个面板内完成，数据保存在本机，跨会话复用。

## 目录

```text
plugin/            主工作台插件（Cordis bundle）
  index.mjs        Host 入口：工具、接口、Skill
  client.js        右侧面板（五个页签）
  lib/             PDF 解析、存储、矩阵、XLSX、GB/T 7714 等模块
  mcp/             教育管理文献库 MCP（stdio）
  skills/          工作台 Skill
dsh-edu-cite/      创造模式引文插件
tests/             主工作台测试（39 项）
docs/              README 截图
```

## 安装

需要 DeepSeek Harness 0.2.2-rc.3 或兼容版本，以及 Node 运行时。

### 1. 主工作台

```sh
cd plugin
node scripts/render-patch.mjs --home ../data
```

该命令会根据本机路径生成 `runtime-config.json` 与 `cordis.patch.yml`（两者含本机路径，已在 `.gitignore` 中忽略）。随后在 DSH 中通过 **Plugins → Add plugin** 选择 `plugin/`，或让 Agent 执行：

```sh
plugin_manager install_bundle target=<绝对路径>/plugin
```

安装后刷新页面，右栏 `+` → **教育管理科研工作台**。

数据目录默认是 `../data`，结构如下（随使用自动创建）：

```text
data/
├── library.json     卡片库
├── archive/         导入时归档的 PDF
├── text/            精读时落盘的全文
├── output/          矩阵产物
└── exports/         GB/T 7714 导出
```

仓库包含 14 篇公开文献的卡片元数据示例（`data/library.json`），**不包含任何论文 PDF**；实际使用时请通过面板导入自己的 PDF。`data/` 下的 `archive/`、`text/`、`output/`、`exports/` 为运行时产物，不入库。

### 2. 引文助手

```sh
plugin_manager install_bundle target=<绝对路径>/dsh-edu-cite
```

安装后重启 DeepSeek Harness。工具 `cite_gbt7714` 接受 `title`、`authors`、`year`、`venue`、`type`，返回带 `[1]` 序号的 GB/T 7714-2015 引文。

## 测试

主工作台测试依赖 `pdfjs-dist`，先安装依赖：

```sh
cd plugin
npm install
cd ..
node tests/test-workbench.mjs          # 主工作台：39 项
node dsh-edu-cite/scripts/selftest.mjs # 引文助手：17 项
```

## 关于创造模式

引文助手是在 DeepSeek Harness 的**创造模式**会话中制作的（会话头部记录 `agentPreset: cordis`）。该构建没有挂载 `cordis_define` 动态插件工具，因此按官方文档的持久化路径，把能力编写为 Cordis 插件包，再用 `plugin_manager` 安装。创建记录见 `dsh-edu-cite/CREATION-LOG.md`，包括运行时核验、产物、安装与测试。

## 已知限制

- 扫描版 PDF 只归档并标记 `needs-ocr`，不生成方法与结论；
- 导入只做确定性抽取（题名/作者/年份候选），方法与结论需精读补齐；
- 面板需要浏览器渲染；本仓库的测试覆盖接口、解析与注册结构；
- 引文序号固定为 `[1]`，批量编号可使用返回的 `citationWithoutIndex` 自行处理。

## 数据与隐私

- 仓库不包含学号、成绩、联系方式、私人对话、密钥或本机绝对路径；
- 截图只展示插件界面，不含聊天正文；
- 只提供文献卡片元数据示例，PDF 由使用者在本机导入，不上传。
