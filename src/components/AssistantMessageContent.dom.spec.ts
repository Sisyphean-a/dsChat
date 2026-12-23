import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import AssistantMessageContent from './AssistantMessageContent.vue'
import { openExternalLink } from '../services/linkNavigation'
import { buildSystemPrompt } from '../services/ai/systemPrompt'

vi.mock('../services/linkNavigation', () => ({
  openExternalLink: vi.fn(() => true),
}))

describe('AssistantMessageContent', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('applies syntax highlight and copy button for static code content on initial render', async () => {
    const wrapper = mount(AssistantMessageContent, {
      props: {
        content: [
          '```ts',
          'const value = 42',
          '```',
        ].join('\n'),
      },
    })

    await waitForHighlight(wrapper)

    const code = wrapper.find('pre code')
    const copyButton = wrapper.find('.code-block-shell > .code-copy-button')

    expect(code.exists()).toBe(true)
    expect(code.classes()).toContain('hljs')
    expect(copyButton.exists()).toBe(true)
  })

  it('历史多维对比仅合并同序同名列，正文补充不重复卡片化', async () => {
    const content = [
      '```openui',
      'root = Card("协议",[Comparison("连接",[["TCP","有"],["UDP","无"]]),Comparison("顺序",[["TCP","保证"],["UDP","不保证"]]),Comparison("用途",[["UDP","通话"],["TCP","文件"]])])',
      '```', '补充：', '- 共同点：传输层', '- 建议：根据需要选择',
    ].join('\n')
    const wrapper = mount(AssistantMessageContent, { props: { content } })
    await vi.waitFor(() => expect(wrapper.findAll('tbody tr')).toHaveLength(2))
    expect(wrapper.findAll('thead th').map(n => n.text())).toEqual(['维度', 'TCP', 'UDP'])
    expect(wrapper.findAll('dd').map(n => n.text())).toEqual(['通话', '文件'])
    expect(wrapper.findAll('li')).toHaveLength(2)
  })

  it('行情保留涨跌方向、点位、比例和原文补充，不误拆普通指标', async () => {
    const content = '```openui\nroot = Card("收盘",[Metric("指数甲","3603.06 点 −0.58%"),Quote("指数乙","1234 点",1.8),Metric("涨跌家数","1081涨 / 4404跌"),Metric("说明","预计下降 5%"),Details("数据口径","不含平盘")])\n```'
    const wrapper = mount(AssistantMessageContent, { props: { content } })
    await vi.waitFor(() => expect(wrapper.text()).toContain('-0.58%'))
    expect(wrapper.text()).toContain('+1.80%')
    expect(wrapper.text()).toContain('3603.06 点')
    expect(wrapper.text()).toContain('19.7%')
    expect(wrapper.text()).toContain('预计下降 5%')
    expect(wrapper.get('details').text()).toContain('不含平盘')
  })

  it('只有行情列与百分比单位明确时才按涨跌展示，不能把小数猜成百分比', async () => {
    const content = '| 指数 | 点位 | 涨跌幅 |\n|---|---|---|\n| 甲 | 100 | −0.52'
    const wrapper = mount(AssistantMessageContent, { props: { content } })
    await vi.waitFor(() => expect(wrapper.get('table').text()).toContain('−0.52'))
    await wrapper.setProps({ content: content + '%' })
    expect(wrapper.get('li').text()).toContain('-0.52%')
  })

  it('流式 Markdown 对比矩阵保留前后文和带链接的普通表格', async () => {
    const start = '**协议**\n\n| 对比项 | **TCP** | UDP |\n| --- | --- | --- |\n| 连接 | 面向连接 | 无连接 |'
    const wrapper = mount(AssistantMessageContent, { props: { content: start, revealActive: true } })
    await vi.waitFor(() => expect(wrapper.findAll('td').map(d => d.text())).toEqual(['面向连接', '无连接']))
    await wrapper.setProps({ content: start + '\n| 顺序 | 有序 |' })
    await vi.waitFor(() => expect(wrapper.text()).toContain('顺序'))
    expect(wrapper.get('td').text()).toBe('面向连接')
    await wrapper.setProps({ content: start + '\n| 顺序 | 有序 | 不保证 |\n\n*说明*\n\n| 名称 | 地址 |\n|---|---|\n|文档|[官网](https://example.org)|', revealActive: false })
    await vi.waitFor(() => expect(wrapper.findAll('section td').map(d => d.text())).toEqual(['面向连接', '无连接', '有序', '不保证']))
    expect(wrapper.get('section').text()).toContain('TCP')
    expect(wrapper.get('strong').text()).toBe('协议')
    expect(wrapper.get('em').text()).toBe('说明')
    expect(wrapper.get('table a').text()).toBe('官网')
  })

  it('对比表仅补空白的左上角，保留行名和各列对应关系', async () => {
    const content = '| | **布（米）** | 酒（桶） |\n|---|---|---|\n|甲国|100|50|\n|乙国|60|40|'
    const wrapper = mount(AssistantMessageContent, { props: { content } })
    await vi.waitFor(() => expect(wrapper.findAll('section thead th').map(el => el.text())).toEqual(['项目', '布（米）', '酒（桶）']))
    expect(wrapper.findAll('tbody tr').map(row => row.findAll('th,td').map(cell => cell.text()))).toEqual([
      ['甲国', '100', '50'], ['乙国', '60', '40'],
    ])
  })

  it('首列表头含链接或代码、其他表头为空时保留原生表格', () => {
    const content = ['[来源](https://example.org) | 数值', '`id` | 数值', '地区 | ']
      .map(header => `| ${header} |\n|---|---|\n|甲|10|`).join('\n\n')
    const wrapper = mount(AssistantMessageContent, { props: { content } })
    expect(wrapper.findAll('table')).toHaveLength(3)
    expect(wrapper.get('th a').text()).toBe('来源')
    expect(wrapper.get('th code').text()).toBe('id')
    expect(wrapper.findAll('th').at(-1)?.text()).toBe('')
  })

  it('双语字段在输出完成后支持只复制译文，不把原文或字段名带入剪贴板', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('navigator', { clipboard: { writeText } })
    const content = '西班牙语：\n- **Total máximo disponible**：最高可用总额\n- **$ 200：** $ 200\n- **El monto final**：最终金额'
    const wrapper = mount(AssistantMessageContent, { props: { content, revealActive: true } })
    expect(wrapper.findAll('li')).toHaveLength(3)
    expect(wrapper.find('button').exists()).toBe(false)
    await wrapper.setProps({ revealActive: false })
    await vi.waitFor(() => expect(wrapper.findAll('dd')).toHaveLength(3))
    expect(wrapper.text().split('$ 200')).toHaveLength(2)
    await wrapper.get('button[aria-label="仅复制内容"]').trigger('click')
    expect(writeText).toHaveBeenCalledWith('最高可用总额\n$ 200\n最终金额')
    wrapper.unmount()
  })

  it('一般论述、行内代码和链接不转换为字段', () => {
    const content = '- **优点**：简单\n- 缺点：较慢\n\n说明：\n\n- **变量**：`changedIdentity`\n- **资料**：[文档](https://example.org)'
    const wrapper = mount(AssistantMessageContent, { props: { content } })
    expect(wrapper.findAll('li')).toHaveLength(4)
    expect(wrapper.get('code').text()).toBe('changedIdentity')
    expect(wrapper.get('a').text()).toBe('文档')
  })

  it('自动展示分步指导，代码块里的步骤保持原样', async () => {
    const steps = '1. **准备**：安装依赖\n2. 启动：运行应用'
    const wrapper = mount(AssistantMessageContent, { props: { content: `${steps}\n\n\`\`\`md\n${steps}\n\`\`\`` } })
    await vi.waitFor(() => expect(wrapper.findAll('dd').map(d => d.text())).toEqual(['安装依赖', '运行应用']))
    expect(wrapper.get('pre code').text()).toContain('**准备**')
  })

  it('未闭合时逐步展示对比文字和图表，完成后执行严格校验', async () => {
    const start = '```openui\nroot = Card("模型", [Comparison("对比",[["甲","速度快"],["乙","价格'
    const wrapper = mount(AssistantMessageContent, { props: { content: start, revealActive: true } })
    await vi.waitFor(() => expect(wrapper.findAll('dd').map(el => el.text())).toEqual(['速度快', '价格']))
    const more = start + '低"]]),BarChart("得分",["甲","乙"],[80,'
    await wrapper.setProps({ content: more })
    await vi.waitFor(() => expect(wrapper.find('svg').exists()).toBe(true))
    expect(wrapper.text()).toContain('价格低')
    expect(wrapper.get('svg').text()).toContain('80')
    await wrapper.setProps({ content: more + '90],"分")])\n```', revealActive: false })
    expect(wrapper.get('svg').text()).toContain('90')
    expect(wrapper.find('[role="status"]').exists()).toBe(false)
    await wrapper.setProps({ content: more + '],"分")])\n```' })
    expect(wrapper.find('details').exists()).toBe(true)
  })

  it('在流式回复中渲染提示词示例，保留前后 Markdown', async () => {
    const prompt = buildSystemPrompt({
      attachments: [], customPrompt: '', tools: [], directImageInput: false,
      imageToolAvailable: false, nativeWebSearch: false, visualRequested: true,
    })
    const example = prompt.match(/```openui\n[\s\S]*?\n```/)![0]
    const wrapper = mount(AssistantMessageContent, {
      props: { content: `**分析**\n${example.slice(0, -3)}`, revealActive: true },
    })
    expect(wrapper.find('[role="status"]').exists()).toBe(true)
    expect(wrapper.text()).not.toContain('root =')
    await wrapper.setProps({ content: `**分析**\n${example}\n*结论*` })
    await vi.waitFor(() => expect(wrapper.find('section svg').exists()).toBe(true))
    expect(wrapper.get('strong').text()).toBe('分析')
    expect(wrapper.get('em').text()).toBe('结论')
    expect(wrapper.text()).not.toContain('root =')
  })

  it('结果流式可读但不允许复制半截文本，闭合后仅复制成品并保留换行', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('navigator', { clipboard: { writeText } })
    const start = '```openui\nroot = Result("译文","第一行\\n第二'
    const wrapper = mount(AssistantMessageContent, { props: { content: start, revealActive: true } })
    await vi.waitFor(() => expect(wrapper.text()).toContain('第一行'))
    expect(wrapper.find('button').exists()).toBe(false)
    await wrapper.setProps({ content: start + '行")\n```\n解释', revealActive: false })
    await wrapper.get('button').trigger('click')
    expect(writeText).toHaveBeenCalledWith('第一行\n第二行')
    wrapper.unmount()
  })

  it('修订高亮变化区间，复制完整建议而非原文或说明', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('navigator', { clipboard: { writeText } })
    const content = '```openui\nroot = Diff("I very like it.","I really like it.")\n```'
    const wrapper = mount(AssistantMessageContent, { props: { content } })
    await vi.waitFor(() => expect(wrapper.get('ins').text()).toBe('really'))
    expect(wrapper.get('del').text()).toBe('very')
    await wrapper.get('button').trigger('click')
    expect(writeText).toHaveBeenCalledWith('I really like it.')
    wrapper.unmount()
  })

  it('字段复制保留前导零、剪贴板拒绝时反馈失败，流程中的代码不执行', async () => {
    const writeText = vi.fn().mockRejectedValueOnce(new Error('denied')).mockResolvedValue(undefined)
    vi.stubGlobal('navigator', { clipboard: { writeText } })
    const content = '```openui\nroot = Card("示例",[Fields("快递",[["编号","003971"],["取件码","0062"]]),Flow("处理过程",[["输入","  <img src=x>  "],["trim","<img src=x>"]])])\n```'
    const wrapper = mount(AssistantMessageContent, { props: { content } })
    await vi.waitFor(() => expect(wrapper.findAll('dd')).toHaveLength(4))
    expect(wrapper.find('img').exists()).toBe(false)
    expect(wrapper.findAll('dd')[2].element.textContent).toBe('  <img src=x>  ')
    await wrapper.get('button[aria-label="复制取件码"]').trigger('click')
    expect(writeText).toHaveBeenCalledWith('0062')
    await vi.waitFor(() => expect(wrapper.text()).toContain('复制失败'))
    await wrapper.get('button[aria-label="复制全部"]').trigger('click')
    expect(writeText).toHaveBeenLastCalledWith('编号：003971\n取件码：0062')
    wrapper.unmount()
  })

  it('中断时保留未闭合原文，代码示例内的围栏不触发渲染', async () => {
    const content = '```openui\nroot = Metric("温度", "20°C")'
    const wrapper = mount(AssistantMessageContent, { props: { content } })
    expect(wrapper.get('details pre').text()).toContain('Metric')
    await wrapper.setProps({ content: `\`\`\`\`md\n${content}\n\`\`\`\n\`\`\`\`` })
    expect(wrapper.get('pre code').text()).toContain('```openui')
  })

  it('恢复历史图表时保留零值和负数，极大数值的占比不溢出', async () => {
    const content = [
      'LineChart("趋势",["甲","乙"],[-2,0],"件")',
      'BarChart("库存",["甲"],[0],"件")',
      'PieChart("占比",["甲","乙"],[1e308,1e308],"件")',
    ].map(body => `\`\`\`openui\nroot = ${body}\n\`\`\``).join('\n')
    const wrapper = mount(AssistantMessageContent, { props: { content } })
    await vi.waitFor(() => expect(wrapper.findAll('figure')).toHaveLength(3))
    expect(wrapper.text()).toContain('-2')
    expect(wrapper.text().match(/50%/g)).toHaveLength(2)
    expect(wrapper.html()).not.toMatch(/NaN|Infinity/)
  })

  it('拒绝错误数据及动作组件，不把模型文本作为 HTML 注入', async () => {
    const block = (body: string) => `\`\`\`openui\nroot = ${body}\n\`\`\``
    const wrapper = mount(AssistantMessageContent, { props: { content: [
      block('LineChart("趋势",["甲","乙"],[2])'),
      block('PieChart("占比",["甲","乙"],[2,-1])'),
      block('Button("运行", Action("run"))'),
      block('Card("计划", [Timeline("行程", [["上午","<img src=x>"]]), Comparison("方案", [["乙","步行"]])])'),
    ].join('\n') } })
    await vi.waitFor(() => expect(wrapper.findAll('details')).toHaveLength(3))
    expect(wrapper.findAll('dd').map(node => node.text())).toEqual(['<img src=x>', '步行'])
    expect(wrapper.find('img,button').exists()).toBe(false)
  })

  it('limits Markdown re-rendering during streamed text while flushing the final content', async () => {
    vi.useFakeTimers()
    const wrapper = mount(AssistantMessageContent, {
      props: {
        content: '第一段',
        revealActive: true,
      },
    })

    await wrapper.setProps({ content: '第一段继续生成' })
    expect(wrapper.text()).toContain('第一段')
    expect(wrapper.text()).not.toContain('继续生成')

    vi.advanceTimersByTime(48)
    await wrapper.vm.$nextTick()
    expect(wrapper.text()).toContain('第一段继续生成')

    await wrapper.setProps({ revealActive: false, content: '最终内容' })
    await wrapper.vm.$nextTick()
    expect(wrapper.text()).toContain('最终内容')
  })

  it('delegates markdown link click to external link opener', async () => {
    const wrapper = mount(AssistantMessageContent, {
      props: {
        content: '[文档链接](https://example.com/docs)',
      },
    })

    await wrapper.find('a').trigger('click')

    expect(openExternalLink).toHaveBeenCalledWith('https://example.com/docs')
  })

})

async function waitForHighlight(
  wrapper: { find: (selector: string) => { classes: () => string[]; exists: () => boolean } },
): Promise<void> {
  const maxAttempts = 20
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    const code = wrapper.find('pre code')
    const copyButton = wrapper.find('.code-block-shell > .code-copy-button')
    if (code.classes().includes('hljs') && copyButton.exists()) {
      return
    }

    await new Promise((resolve) => window.setTimeout(resolve, 20))
  }
}
