# 创建记录：教育管理引文助手（@local/dsh-edu-cite）

- 记录时间：2026-11-18 22:10 创建，22:26 完成运行时验证（Asia/Shanghai）
- 环境：DeepSeek Harness 0.2.2-rc.3（Desktop，profile = `desktop`）
- 工作目录：本地工作区
- 目标：做一个独立小插件，注册工具 `cite_gbt7714`，把文献信息格式化为 GB/T 7714-2015 引文

## 1. 创造模式（动态插件）可用性核验

本会话本身是**创造模式**（会话头部记录 `agentPreset: cordis`）。按课程要求优先使用创造模式提供的动态插件能力（运行时可挂载的 Cordis 动态包）；核验结果：**该构建未挂载 `cordis_define` 动态工具**，因此按官方“持久化变更编写为组合包，再通过 `plugin_manager` 安装”的路径完成。

| 检查 | 结果 |
|---|---|
| `cordis_inspect_list` | 只有 `Service` / `Event` / `Config` / `Tool` / `Slots` / `Theme` / `Builtin` 七个 Provider，没有动态插件定义类工具 |
| `cordis_inspect_query`（host / `Tool` / `listTools`） | 71 个可调用工具里没有 `cordis_define`，也没有动态插件挂载入口 |
| `cordis_inspect_query`（host / `Config` / `listConfigs`，共 216 条） | `include:cordis-host-runner` = schema，`include:cordis-client-runner` = absent，`include:ui-cordis` = absent；`include:preset-cordis` = active（创造模式预设存在） |

结论：本会话是创造模式，但该构建没有挂载 `cordis_define` 动态工具；因此按创造模式官方文档的持久化路径执行 ——
**创建 Cordis 插件包，并用 `plugin_manager` 安装**。本文件即该路径的创建记录（含上面动态路径的核验记录）。

## 2. 产物

包目录：本仓库 `dsh-edu-cite/`

| 文件 | 字节 | sha256（前 16 位） | 作用 |
|---|---|---|---|
| `package.json` | 598 | `cc0588945e5bde16` | 清单：`dsh.bundle.patch`、`exports`（`./locale/*.json`、`./icon`）、`files` |
| `cordis.patch.yml` | 63 | `8ce170a875e22316` | bundle patch：插入 Loader 行 `edu-cite` → `@local/dsh-edu-cite` |
| `index.js` | 7268 | `dce345db467afc2d` | Host 入口：`apply(ctx)` 用 `ctx.effect` 注册 `cite_gbt7714`；自带最小 `defineTool`，不依赖任何包 |
| `lib/gbt7714.mjs` | 5587 | `6ae58dc243900915` | 纯函数格式化内核：作者截断、刊名/年/期/页解析、拼接 |
| `scripts/selftest.mjs` | 8340 | `61fc0e09e706a1c2` | 自检：17 项断言，含 `apply()` 模拟注册与输出 schema 一致性 |
| `locale/zh.json` | 590 | `4a75f44a9713f9cd` | 中文显示元数据（标题、说明、详情文档） |
| `locale/en.json` | 659 | `2e65fb844ea5df6d` | 英文显示元数据 |
| `icon.svg` | 767 | `4032605a826bf76b` | 原创图标（括号 + 引文行，36×36） |
| `docs/DETAIL.md` | 142 | `03f9bb5548ff4746` | 英文详情文档（单图） |
| `docs/DETAIL.zh.md` | 120 | `e72a9c286cd25304` | 中文详情文档（单图） |
| `docs/preview.svg` | 1706 | `29dddb9cf3f30b2a` | 详情页配图（640×300，无文字，两版共用） |
| `README.md` | 2886 | `bcea959e7df4cf08` | 安装、参数、规则、限制、自检说明 |

沿用参考实现：`../plugin/lib/gbt7714.mjs`（本仓库工作台插件） 的作者截断与
`parseVenue`（年份/期号/页码剥离）思路；本插件把它收敛为工具入参口径，并补了
「year 参数优先 + 冲突提示」「书名号剥离」「第 N 期」等情形。

## 3. 安装与激活记录

1. `install_bundle target=<插件目录>`
   → `application: restart-required`（`restartReason: package-moved`），pnpm 日志 `operation-FWA4hY`
2. 重复安装 → `already-installed`（幂等）；`remove_bundle` → `restart-required`；再次安装 → `restart-required`（日志 `operation-5WQCli`）
3. 重启 DeepSeek Harness 后：`include:edu-cite` = `enabled: true, fiberPhase: active`，`cite_gbt7714` 出现在可调用工具表首位
4. 修复输出 schema 时做过一次行级重载：`set_plugin include:edu-cite enabled=false` → `applied`；
   第一次 `enabled=true` 因 schema 非法而 `failed`（`JsonSchemaError`，见第 5 节）；修好后再 `enabled=true` → `applied`，工具恢复可用

profile 侧最终状态（`<DSH 用户目录>/profiles/desktop/package.json`）：

```json
"bundles": ["@deepseek-ai/dsh-base", "…", "@local/dsh-eduadmin-workbench", "@local/dsh-edu-cite"],
"dependencies": { "@local/dsh-edu-cite": "link:<插件目录>" }
```

`node_modules/@local/dsh-edu-cite -> <插件目录>`（本机相对软链，路径已省略）已确认。

## 4. 测试记录

### 4.1 离线自检（17 通过 / 0 失败）

```
node scripts/selftest.mjs
```

覆盖：目标文献、作者 > 3 人、缺少期号页码、学位论文、书名号来源、无作者、非法 `type`、空 `title`、
参数 schema（`title` 必填）、`apply()` 注册与渲染、输出 schema 一致性（3 种记录形态 + 无 null 断言）。

### 4.2 运行时工具调用（重启后，真实调用 `cite_gbt7714`）

课程指定文献：

```
cite_gbt7714(title="学校管理中的规训与调适——基于全景敞视主义的视角",
             authors=["马丽英","田友谊"], year=2019,
             venue="现代教育科学，2019（10）：48-53", type="J")
→ [1] 马丽英, 田友谊. 学校管理中的规训与调适——基于全景敞视主义的视角[J]. 现代教育科学, 2019(10): 48-53.
  来源：现代教育科学　年：2019　期：10　页：48-53　类型：期刊（J）
```

作者超过 3 人：

```
cite_gbt7714(authors=["张三","李四","王五","赵六"], title="学校治理的边界与教师能动性",
             year=2020, venue="教育管理研究，2020（3）：12-20")
→ [1] 张三, 李四, 王五, 等. 学校治理的边界与教师能动性[J]. 教育管理研究, 2020(3): 12-20.
```

学位论文（无期号页码，验证「缺失即省略」）：

```
cite_gbt7714(authors=["刘某"], title="中小学校长变革领导力研究", year=2018,
             venue="北京师范大学", type="D")
→ [1] 刘某. 中小学校长变革领导力研究[D]. 北京师范大学, 2018.
  来源：北京师范大学　年：2018　期：未提供　页：未提供　类型：学位论文（D）
```

## 5. 发现并修复的问题

首次运行时 `[D]` 用例报错：

```
Error: tool "cite_gbt7714" returned invalid output: "value.fields.issue" must be a string; "value.fields.pages" must be a string
```

原因：`fields.issue` / `fields.pages` 在缺失时返回 `null`，但输出 schema 声明为 `string`，宿主按 schema 校验值类型后拒绝。
第一版修复尝试用空 schema（`{ type: 'json' }` 编译成 `{ additionalProperties: true }`）让这几项接受任意值，结果行重载时被
更严格的校验挡住：`JsonSchemaError: unsupported JSON schema: … .additionalProperties requires type or oneOf`。

最终修复：缺失项统一用空字符串 `""`（不再出现 `null`），输出 schema 保持纯 `string`；
`scripts/selftest.mjs` 增加「输出 schema 一致性」与「fields 无 null」两组断言，防止回归。修复后重载成功，D 用例通过。

## 6. 验证边界（未做到的部分）

- 没有浏览器控制能力：Plugins 列表里插件行的**图标、标题、详情页配图**未肉眼确认，只确认了 locale 与
  `docs/` 资源存在、SVG 为合法 XML、`icon`/`locale` 导出路径正确。
- 序号固定为 `[1]`；批量编号请用 `citationWithoutIndex` 自行编号（工具参数里没有 index）。
- 卷号（`vol`）不在参数里，来源字符串中的卷号会被当作刊名一部分。

## 7. 复现命令

```
# 语法与逻辑
node scripts/selftest.mjs

# 安装（需重启 Harness 生效；本机已安装）
plugin_manager install_bundle target=<插件目录>

# 运行时调用
cite_gbt7714(title=…, authors=[…], year=…, venue=…, type="J")
```

## 8. 独立复核（2026-11-18 22:33）

在 desktop profile 新开的子智能体中直接调用 `cite_gbt7714` 三次，均成功，输出与第 4 节一致：

- 马丽英、田友谊（2019）→ `[1] 马丽英, 田友谊. 学校管理中的规训与调适——基于全景敞视主义的视角[J]. 现代教育科学, 2019(10): 48-53.`
- 四位作者 → `[1] 张三, 李四, 王五, 等. 学校治理的边界与教师能动性[J]. 教育管理研究, 2020(3): 12-20.`
- 学位论文 → `[1] 刘某. 中小学校长变革领导力研究[D]. 北京师范大学, 2018.`

结论：工具在安装后的 profile 中可直接调用，缺失项省略与作者截断规则均生效。
