import { createStreamingParser, type ElementNode, type ParseResult } from '@openuidev/lang-core'
import * as z from 'zod/mini'

const text = z.string().check(z.regex(/\S/))
const labels = z.array(text).check(z.minLength(1))
const chart = z.object({ title: text, labels, values: z.array(z.number()), unit: z.optional(z.string()) })
const pair = z.tuple([text, text])
const partialRows = z.object({ title: text, items: z.array(z.unknown()) })
const rows = z.object({ title: z.string(), items: z.array(pair).check(z.minLength(1)) })
const matrix = z.object({ title: z.string(), headers: z.array(text).check(z.minLength(2)), rows: z.array(z.array(z.union([text, z.number()]))) })
const quote = z.object({ title: text, value: z.union([text, z.number()]), change: z.number() })
const details = z.object({ title: text, body: text })
const revision = z.object({ before: text, after: text })
const metric = z.object({ title: text, value: z.union([text, z.number()]) })
const component = z.object({ typeName: text, props: z.unknown() })
const card = z.object({ title: text, children: z.array(component).check(z.minLength(1)) })

// OpenUI 按属性声明顺序映射位置参数，展示层只接收校验后的数据。
const definitions = Object.fromEntries(Object.entries({
  Card: card, Metric: metric, Timeline: rows, Comparison: rows, Steps: rows,
  Matrix: matrix, Quote: quote, Details: details, Balance: chart,
  Result: details, Diff: revision, Fields: rows, Flow: rows,
  BarChart: chart, LineChart: chart, PieChart: chart, Ranking: chart,
}).map(([name, schema]) => [name, {
  type: 'object',
  properties: Object.fromEntries(Object.keys(schema.shape).map(key => [key, {}])),
  required: Object.keys(schema.shape).filter(key => key !== 'unit'),
}]))
const catalog = { $defs: definitions, properties: definitions }

class DisplayError extends Error {}

function readItem({ typeName, props }: z.infer<typeof component>, preview: boolean) {
  switch (typeName) {
    case 'Matrix': {
      const data = matrix.parse(props)
      if (!preview && (!data.rows.length || data.rows.some(row => row.length !== data.headers.length))) {
        throw new DisplayError('对比表每行必须与表头一一对应')
      }
      return { kind: typeName, ...data } as const
    }
    case 'Quote':
      return { kind: typeName, ...quote.parse(props) } as const
    case 'Diff':
      return { kind: typeName, ...revision.parse(props) } as const
    case 'Result':
      return { kind: typeName, ...details.parse(props) } as const
    case 'Details':
      return { kind: typeName, ...details.parse(props) } as const
    case 'Metric':
      return { kind: typeName, ...metric.parse(props) } as const
    case 'Flow':
    case 'Fields':
    case 'Steps':
    case 'Timeline':
    case 'Comparison': {
      if (!preview) return { kind: typeName, ...rows.parse(props) } as const
      const data = partialRows.parse(props)
      return { kind: typeName, title: data.title, items: data.items.filter((row): row is [string, string] => pair.safeParse(row).success) } as const
    }
    case 'Ranking':
    case 'BarChart':
    case 'LineChart':
    case 'Balance':
    case 'PieChart': {
      const data = chart.parse(props)
      if (preview) data.labels = data.labels.slice(0, data.values.length)
      if (!data.labels.length || data.values.length !== data.labels.length) throw new DisplayError('图表标签和数值数量不一致')
      if ((typeName === 'PieChart' || typeName === 'Balance') && (data.values.some(v => v < 0) || !data.values.some(v => v > 0))) {
        throw new DisplayError('占比数据需要非负数值且总和大于零')
      }
      return { kind: typeName, ...data, unit: data.unit ?? '' } as const
    }
    default:
      throw new DisplayError('包含不支持的组件或嵌套卡片')
  }
}

export type DisplayItem = ReturnType<typeof readItem>

function previewTree(root: ElementNode | null) {
  const props = root?.props
  const children = root?.typeName === 'Card' && Array.isArray(props?.children) ? props.children : [root]
  const items = children.flatMap(child => {
    const node = component.safeParse(child)
    if (!node.success) return []
    try {
      return [readItem(node.data, true)]
    } catch (error) {
      // 未写完的子项不能遮住已到达的内容，闭合时整块重新严格校验。
      if (error instanceof DisplayError || error instanceof z.core.$ZodError) return []
      throw error
    }
  })
  const title = root?.typeName === 'Card' || !items.length ? text.safeParse(props?.title).data : ''
  return { title, items }
}

function completeTree({ root, meta, stateDeclarations, queryStatements, mutationStatements }: ParseResult) {
  if (!root || root.statementId !== 'root' || meta.incomplete || meta.errors.length ||
      meta.unresolved.length || meta.orphaned.length || Object.keys(stateDeclarations).length ||
      queryStatements.length || mutationStatements.length) {
    throw new DisplayError('请检查组件名称、参数和引用')
  }
  if (root.typeName === 'Card') {
    const { title, children } = card.parse(root.props)
    return { title, items: children.map(child => readItem(child, false)) }
  }
  return { title: '', items: [readItem(root, false)] }
}

export function createDisplayParser() {
  let parser = createStreamingParser(catalog)
  let previous: string | undefined = ''
  return (source: string, preview: boolean) => {
    try {
      // 重试、替换消息或收尾时不沿用前一次流的状态。
      if (previous === undefined || !source.startsWith(previous)) {
        parser = createStreamingParser(catalog)
        previous = ''
      }
      const result = parser.push(source.slice(previous.length), !preview)
      previous = preview ? source : undefined
      return preview ? previewTree(result.root) : completeTree(result)
    } catch (error) {
      previous = undefined
      return { error: error instanceof DisplayError ? error.message : '组件格式或数据无效' }
    }
  }
}
