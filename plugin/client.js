/**
 * 教育管理科研工作台 —— Client 半（右侧唯一面板，内部标签页切换）。
 *
 * 五个标签页：总览 / 文献 / 统计 / 矩阵 / 导入。全部在同一面板内完成，
 * 不新开窗口；数据来自 /eduadmin/api/*，样式内联并继承宿主主题。
 */
window.__ModuleLoader__.load({
  id: '@local/dsh-eduadmin-workbench',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const TAB_ID = '@local/dsh-eduadmin-workbench'
    const TAB_KIND = 'eduadmin-workbench'
    const API = {
      overview: '/eduadmin/api/overview',
      matrix: '/eduadmin/api/matrix',
      import: '/eduadmin/api/import',
    }
    const TABS = [
      { id: 'overview', label: '总览' },
      { id: 'library', label: '文献' },
      { id: 'stats', label: '统计' },
      { id: 'matrix', label: '矩阵' },
      { id: 'import', label: '导入' },
    ]

    const c = {
      text: 'inherit',
      dim: 'rgba(127,127,127,0.95)',
      faint: 'rgba(127,127,127,0.55)',
      line: 'rgba(127,127,127,0.2)',
      soft: 'rgba(127,127,127,0.07)',
      accent: '#3f7ad6',
      accentSoft: 'rgba(63,122,214,0.13)',
      warn: '#b8731a',
      ok: '#2e7d52',
    }

    const s = {
      root: { display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0, overflow: 'hidden', color: c.text, fontSize: '13px', lineHeight: 1.5, boxSizing: 'border-box' },
      header: { flex: 'none', position: 'sticky', top: 0, zIndex: 2, background: 'Canvas', display: 'flex', alignItems: 'center', gap: '8px', padding: '12px 14px 8px' },
      title: { margin: 0, fontSize: '15px', fontWeight: 650, flex: 1 },
      button: { border: `1px solid ${c.line}`, background: 'transparent', color: 'inherit', borderRadius: '6px', padding: '3px 9px', fontSize: '12px', cursor: 'pointer' },
      primary: { border: `1px solid ${c.accent}`, background: c.accent, color: '#fff', borderRadius: '6px', padding: '4px 12px', fontSize: '12px', cursor: 'pointer' },
      tabbar: { flex: 'none', position: 'sticky', top: '48px', zIndex: 2, background: 'Canvas', display: 'flex', gap: '2px', padding: '0 10px', borderBottom: `1px solid ${c.line}`, overflowX: 'auto' },
      tab: { border: 'none', background: 'transparent', color: c.dim, padding: '7px 10px', fontSize: '12.5px', cursor: 'pointer', borderBottom: '2px solid transparent', whiteSpace: 'nowrap' },
      tabActive: { color: c.accent, borderBottom: `2px solid ${c.accent}`, fontWeight: 600 },
      body: { flex: '1 1 auto', minHeight: 0, padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: '12px', overflowY: 'auto', overscrollBehavior: 'contain' },
      chips: { display: 'flex', gap: '8px', flexWrap: 'wrap' },
      chip: { flex: '1 1 42%', minWidth: '92px', border: `1px solid ${c.line}`, borderRadius: '8px', padding: '8px 10px', background: c.soft },
      chipValue: { display: 'block', fontSize: '18px', fontWeight: 650 },
      chipLabel: { fontSize: '11px', color: c.dim },
      section: { fontSize: '12px', fontWeight: 600, color: c.dim, margin: '2px 0 0' },
      bars: { display: 'flex', flexDirection: 'column', gap: '6px' },
      barRow: { display: 'flex', alignItems: 'center', gap: '8px' },
      barLabel: { width: '62px', flex: 'none', fontSize: '12px', color: c.dim },
      barTrack: { flex: 1, height: '8px', borderRadius: '4px', background: c.soft, overflow: 'hidden' },
      barFill: { height: '100%', borderRadius: '4px', background: c.accent },
      barCount: { width: '38px', flex: 'none', textAlign: 'right', fontSize: '12px', color: c.dim },
      controls: { display: 'flex', gap: '8px' },
      input: { flex: 1, minWidth: 0, border: `1px solid ${c.line}`, borderRadius: '6px', padding: '6px 8px', background: 'transparent', color: 'inherit', fontSize: '12px' },
      select: { border: `1px solid ${c.line}`, borderRadius: '6px', padding: '6px', background: 'transparent', color: 'inherit', fontSize: '12px', maxWidth: '118px' },
      list: { display: 'flex', flexDirection: 'column', gap: '8px' },
      card: { border: `1px solid ${c.line}`, borderRadius: '8px', padding: '9px 10px', display: 'flex', flexDirection: 'column', gap: '4px' },
      cardTitle: { fontWeight: 600, fontSize: '13px' },
      meta: { fontSize: '11.5px', color: c.dim, display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' },
      badge: { fontSize: '11px', padding: '0 6px', borderRadius: '999px', background: c.accentSoft, color: c.accent },
      line: { fontSize: '12px', color: c.dim },
      ref: { fontSize: '11.5px', color: c.dim, borderLeft: `2px solid ${c.line}`, paddingLeft: '8px', wordBreak: 'break-all' },
      note: { fontSize: '11.5px', color: c.dim },
      error: { color: c.warn, fontSize: '12px', border: `1px solid ${c.line}`, borderRadius: '8px', padding: '8px 10px' },
      ok: { color: c.ok, fontSize: '12px' },
      table: { width: '100%', borderCollapse: 'collapse', fontSize: '12px' },
      th: { textAlign: 'left', padding: '5px 6px', borderBottom: `1px solid ${c.line}`, color: c.dim, fontWeight: 600 },
      td: { padding: '5px 6px', borderBottom: `1px solid ${c.line}` },
      footer: { marginTop: 'auto', padding: '8px 14px', borderTop: `1px solid ${c.line}`, color: c.faint, fontSize: '11px', wordBreak: 'break-all' },
      empty: { color: c.faint, fontSize: '12px', padding: '16px 4px', textAlign: 'center' },
      row: { display: 'flex', gap: '8px', alignItems: 'center' },
      checkbox: { width: '13px', height: '13px' },
    }

    async function getJson(url) {
      const response = await fetch(url, { headers: { accept: 'application/json' }, cache: 'no-store' })
      const data = await response.json().catch(() => ({}))
      if (!response.ok || data.ok === false) throw new Error(data.error ?? `HTTP ${response.status}`)
      return data
    }

    function useOverview() {
      const [state, setState] = React.useState({ status: 'loading', data: null, error: null, refreshing: false })
      const load = React.useCallback(() => {
        // 刷新时保留已有数据：避免整棵树卸载，导入结果与输入内容才不会丢。
        setState((prev) => ({
          status: prev.data ? 'ready' : 'loading',
          data: prev.data,
          error: null,
          refreshing: true,
        }))
        getJson(API.overview)
          .then((data) => setState({ status: 'ready', data, error: null, refreshing: false }))
          .catch((error) => setState((prev) => ({
            status: prev.data ? 'ready' : 'error',
            data: prev.data,
            error: String(error?.message ?? error),
            refreshing: false,
          })))
      }, [])
      React.useEffect(load, [load])
      return { ...state, reload: load }
    }

    function Bars(props) {
      const items = props.items ?? []
      const max = Math.max(1, ...items.map((item) => item.count))
      if (items.length === 0) return h('div', { style: s.empty }, '暂无数据')
      return h('div', { style: s.bars }, items.map((item) =>
        h('div', { key: item.key, style: s.barRow },
          h('span', { style: s.barLabel }, item.key),
          h('div', { style: s.barTrack },
            h('div', { style: { ...s.barFill, width: `${Math.round((item.count / max) * 100)}%`, background: props.color ?? c.accent } })),
          h('span', { style: s.barCount }, String(item.count)))))
    }

    function Stat(props) {
      return h('div', { style: s.chip },
        h('span', { style: s.chipValue }, String(props.value)),
        h('span', { style: s.chipLabel }, props.label))
    }

    function OverviewTab(props) {
      const data = props.data
      const years = data.stats?.byYear ?? []
      const methods = data.stats?.byMethod ?? []
      const venues = (data.stats?.byVenue ?? []).slice(0, 5)
      return h('div', { style: s.body },
        h('div', { style: s.chips },
          h(Stat, { value: data.total, label: '文献总数' }),
          h(Stat, { value: data.yearRange ? `${data.yearRange[0]}–${data.yearRange[1]}` : '—', label: '年份跨度' }),
          h(Stat, { value: methods.length, label: '研究方法类' }),
          h(Stat, { value: data.pending, label: '待精读' })),
        h('p', { style: s.section }, '年度分布'),
        h(Bars, { items: years, color: '#7aa7e6' }),
        h('p', { style: s.section }, '研究方法分布'),
        h(Bars, { items: methods }),
        h('p', { style: s.section }, '来源 Top 5'),
        venues.length === 0 ? h('div', { style: s.empty }, '暂无来源信息')
          : h('table', { style: s.table },
            h('tbody', null, venues.map((item) =>
              h('tr', { key: item.key },
                h('td', { style: s.td }, item.key),
                h('td', { style: { ...s.td, textAlign: 'right', color: c.dim } }, String(item.count)))))),
        h('p', { style: s.note }, `已提取研究模型 ${data.withModel} 篇；质量审计 ${data.issueCount} 条。`))
    }

    function PaperCard(props) {
      const paper = props.paper
      const pages = [...new Set((paper.evidence ?? []).filter((item) => item && item.page).map((item) => item.page))]
        .map((page) => `p.${page}`).join('、')
      return h('div', { style: s.card },
        h('div', { style: s.cardTitle }, paper.title),
        h('div', { style: s.meta },
          h('span', null, paper.year ?? 'n.d.'),
          paper.venue ? h('span', null, paper.venue) : null,
          h('span', { style: s.badge }, paper.method ?? '未标注'),
          paper.status === 'imported' ? h('span', { style: s.badge }, '待精读') : null,
          pages ? h('span', { style: s.badge }, pages) : null),
        paper.researchModel ? h('div', { style: s.line }, `研究模型：${paper.researchModel}`) : null,
        paper.findings && paper.findings.length > 0 ? h('div', { style: s.line }, paper.findings[0]) : null,
        paper.limitations && paper.limitations.length > 0
          ? h('div', { style: { ...s.line, color: c.faint } }, `不足：${paper.limitations[0]}`) : null,
        paper.reference ? h('div', { style: s.ref }, paper.reference) : null)
    }

    function LibraryTab(props) {
      const data = props.data
      const [query, setQuery] = React.useState('')
      const [method, setMethod] = React.useState('全部')
      const methods = ['全部', ...(data.stats?.byMethod ?? []).map((item) => item.key)]
      const keyword = query.trim().toLowerCase()
      const papers = (data.papers ?? []).filter((paper) => {
        if (method !== '全部' && paper.method !== method) return false
        if (!keyword) return true
        return [paper.title, paper.venue, paper.method, paper.researchModel,
          ...(paper.authors ?? []), ...(paper.findings ?? []), ...(paper.tags ?? [])]
          .filter(Boolean).join(' ').toLowerCase().includes(keyword)
      })
      return h('div', { style: s.body },
        h('div', { style: s.controls },
          h('input', {
            style: s.input, value: query, placeholder: '搜索题名 / 作者 / 研究模型 / 结论',
            onChange: (event) => setQuery(event.target.value),
          }),
          h('select', { style: s.select, value: method, onChange: (event) => setMethod(event.target.value) },
            methods.map((name) => h('option', { key: name, value: name }, name)))),
        h('p', { style: s.section }, `文献（${papers.length}）`),
        papers.length === 0 ? h('div', { style: s.empty }, '没有匹配的文献')
          : h('div', { style: s.list }, papers.map((paper) => h(PaperCard, { key: paper.id, paper }))))
    }

    function StatsTab(props) {
      const data = props.data
      return h('div', { style: s.body },
        h('p', { style: s.section }, '方法占比'),
        h('table', { style: s.table },
          h('thead', null, h('tr', null,
            h('th', { style: s.th }, '方法'), h('th', { style: s.th }, '篇数'), h('th', { style: s.th }, '占比'))),
          h('tbody', null, (data.stats?.byMethod ?? []).map((item) =>
            h('tr', { key: item.key },
              h('td', { style: s.td }, item.key),
              h('td', { style: s.td }, String(item.count)),
              h('td', { style: s.td }, `${Math.round((item.count / Math.max(1, data.total)) * 100)}%`))))),
        h('p', { style: s.section }, '字段覆盖率'),
        h('div', { style: s.line }, Object.entries(data.stats?.coverage ?? {})
          .map(([field, value]) => `${field} ${value.filled}/${value.filled + value.missing}`)
          .join('　')),
        h('p', { style: s.section }, '质量审计'),
        data.issueCount === 0 ? h('div', { style: s.ok }, '全部卡片字段完整')
          : h('div', { style: s.list }, data.issues.slice(0, 12).map((issue, index) =>
            h('div', { key: index, style: s.line }, `[${issue.kind}] ${issue.title ?? issue.id}：${issue.detail}`))))
    }

    function MatrixTab(props) {
      const [title, setTitle] = React.useState('教育管理文献矩阵')
      const [busy, setBusy] = React.useState(false)
      const [result, setResult] = React.useState(null)
      const [error, setError] = React.useState(null)
      const generate = () => {
        setBusy(true); setResult(null); setError(null)
        fetch(API.matrix, {
          method: 'POST',
          headers: { 'content-type': 'application/json', accept: 'application/json' },
          body: JSON.stringify({ title }),
        })
          .then(async (response) => {
            const data = await response.json().catch(() => ({}))
            if (!response.ok || data.ok === false) throw new Error(data.error ?? `HTTP ${response.status}`)
            return data
          })
          .then(setResult)
          .catch((err) => setError(String(err?.message ?? err)))
          .finally(() => setBusy(false))
      }
      return h('div', { style: s.body },
        h('p', { style: s.section }, '生成文献矩阵'),
        h('div', { style: s.row },
          h('input', { style: s.input, value: title, onChange: (event) => setTitle(event.target.value), placeholder: '文件基本名' }),
          h('button', { style: s.primary, onClick: generate, disabled: busy }, busy ? '生成中…' : '生成')),
        h('p', { style: s.note }, '输出到文献库 output/ 下：Markdown、CSV、Excel（17 列）三种格式。'),
        result ? h('div', null,
          h('div', { style: s.ok }, `已生成 ${result.files.length} 个文件（${result.rows} 行 × ${result.columns} 列），审计 ${result.issueCount} 条`),
          h('div', { style: s.ref }, result.files.map((file) => file.split('/').pop()).join('、')))
          : null,
        error ? h('div', { style: s.error }, `生成失败：${error}`) : null,
        h('p', { style: s.section }, '最近文件'),
        h('div', { style: s.line }, props.data?.home ? `${props.data.home}/output/` : ''))
    }

    function ImportTab(props) {
      const [dir, setDir] = React.useState('')
      const [recursive, setRecursive] = React.useState(true)
      const [busy, setBusy] = React.useState(false)
      const [result, setResult] = React.useState(null)
      const [error, setError] = React.useState(null)
      const run = () => {
        if (dir.trim() === '') {
          setError('请先填写文献目录的绝对路径')
          setResult(null)
          return
        }
        setBusy(true); setResult(null); setError(null)
        fetch(API.import, {
          method: 'POST',
          headers: { 'content-type': 'application/json', accept: 'application/json' },
          body: JSON.stringify({ dir: dir.trim(), recursive }),
        })
          .then(async (response) => {
            const data = await response.json().catch(() => ({}))
            if (!response.ok || data.ok === false) throw new Error(data.error ?? `HTTP ${response.status}`)
            return data
          })
          .then((data) => {
            setResult(data)
            props.onImported?.()
          })
          .catch((err) => setError(String(err?.message ?? err)))
          .finally(() => setBusy(false))
      }
      return h('div', { style: s.body },
        h('p', { style: s.section }, '批量导入本地文献'),
        h('div', { style: s.controls },
          h('input', { style: s.input, value: dir, placeholder: '/绝对路径/文献目录', onChange: (event) => setDir(event.target.value) })),
        h('div', { style: s.row },
          h('label', { style: { ...s.meta, cursor: 'pointer' } },
            h('input', { type: 'checkbox', style: s.checkbox, checked: recursive, onChange: (event) => setRecursive(event.target.checked) }),
            '包含子目录'),
          h('div', { style: { flex: 1 } }),
          h('button', { style: s.primary, onClick: run, disabled: busy }, busy ? '导入中…' : '开始导入')),
        h('p', { style: s.note }, '示例：~/Documents/课程论文'),
        h('p', { style: s.note }, '导入会抽取题名/作者/年份候选并归档原件，卡片标为“待精读”；方法与结论需用 edu_delegate 精读补齐。'),
        error ? h('div', { style: s.error }, `导入失败：${error}`) : null,
        result ? h('div', { style: s.list },
          h('div', { style: s.ok }, `共 ${result.total} 篇：新增 ${result.imported}、更新 ${result.updated}、失败 ${result.failed}、需 OCR ${result.needsOcr}`),
          ...(result.files ?? []).map((file, index) =>
            h('div', { key: index, style: s.card },
              h('div', { style: s.cardTitle }, file.title ?? file.file),
              h('div', { style: s.meta },
                h('span', { style: s.badge }, file.status === 'failed' ? '失败' : file.status === 'needs-ocr' ? '需 OCR' : '已归档'),
                h('span', null, `${file.pages ?? '?'} 页`),
                file.created ? h('span', null, '新增') : h('span', null, '更新')),
              file.reason ? h('div', { style: s.line }, file.reason) : null)))
          : null)
    }

    function Workbench() {
      const overview = useOverview()
      const [tab, setTab] = React.useState('overview')

      if (overview.status === 'loading' && !overview.data) {
        return h('div', { style: s.root }, h('div', { style: s.empty }, '正在读取文献库…'))
      }
      if (overview.status === 'error') {
        return h('div', { style: s.root },
          h('div', { style: s.body },
            h('div', { style: s.error }, `读取失败：${overview.error}`),
            h('button', { style: s.button, onClick: overview.reload }, '重试')))
      }
      const data = overview.data
      return h('div', { style: s.root },
        h('div', { style: s.header },
          h('h1', { style: s.title }, '教育管理科研工作台'),
          h('button', { style: s.button, onClick: overview.reload, title: '重新读取文献库' }, overview.refreshing ? '刷新中…' : '刷新')),
        h('div', { style: s.tabbar }, TABS.map((item) =>
          h('button', {
            key: item.id,
            style: { ...s.tab, ...(tab === item.id ? s.tabActive : {}) },
            onClick: () => setTab(item.id),
          }, item.label))),
        h('div', { key: tab, style: { display: 'flex', flexDirection: 'column', flex: '1 1 auto', minHeight: 0 } },
          tab === 'overview' ? h(OverviewTab, { data })
            : tab === 'library' ? h(LibraryTab, { data })
              : tab === 'stats' ? h(StatsTab, { data })
                : tab === 'matrix' ? h(MatrixTab, { data })
                  : h(ImportTab, { data, onImported: overview.reload })),
        h('div', { style: s.footer }, `${data.home ?? ''}　更新于 ${data.generatedAt ? new Date(data.generatedAt).toLocaleString() : '—'}`))
    }

    function TabTitle() {
      return h('span', null, '科研工作台')
    }

    const definition = {
      id: TAB_ID,
      kind: TAB_KIND,
      title: () => '科研工作台',
      guide: [{
        id: 'eduadmin-workbench',
        title: () => '教育管理科研工作台',
        description: () => '文献库、方法统计、矩阵生成与批量导入',
      }],
    }

    return {
      inject: ['slots', 'sidebarRightTabs'],
      apply(ctx) {
        ctx.effect(() => ctx.sidebarRightTabs.register(definition), 'eduadmin: tab type')
        ctx.effect(() => ctx.slots.inject('sidebar.right.pane.tab', () => ctx.slots.register(
          { name: 'sidebar.right.pane.tab', key: TAB_ID }, Workbench)), 'eduadmin: tab body')
        ctx.effect(() => ctx.slots.inject('sidebar.right.pane.tab.title', () => ctx.slots.register(
          { name: 'sidebar.right.pane.tab.title', key: TAB_ID }, TabTitle)), 'eduadmin: tab title')
      },
    }
  },
})
