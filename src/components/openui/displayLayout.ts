import type { DisplayItem } from './parseDisplay'

type Comparison = Extract<DisplayItem, { items: [string, string][] }>
type Metric = Extract<DisplayItem, { kind: 'Metric' }>
type Quote = Extract<DisplayItem, { kind: 'Quote' }>
type Group = Exclude<DisplayItem, Metric | Quote> | { kind: 'Metrics'; items: Metric[] } | { kind: 'Quotes'; items: Quote[] }

// 历史回复常把点位与涨跌幅写在同一字段。只拆解完整的行情格式，不猜测普通指标的含义。
function normalize(item: DisplayItem): DisplayItem {
  if (item.kind !== 'Metric' || typeof item.value !== 'string') return item
  const quote = item.value.match(/^([\d,.]+\s*点)\s*([+−-]\d+(?:\.\d+)?)\s*%$/)
  if (quote) {
    const change = Number(quote[2].replace('−', '-'))
    if (Number.isFinite(change)) return { kind: 'Quote', title: item.title, value: quote[1], change }
  }
  const breadth = item.value.match(/^([\d,]+)\s*涨\s*[/／]\s*([\d,]+)\s*跌$/)
  if (breadth) {
    const values = breadth.slice(1).map(v => Number(v.replaceAll(',', '')))
    if (values.every(Number.isFinite) && values.some(v => v > 0)) {
      return { kind: 'Balance', title: item.title, labels: ['上涨', '下跌'], values, unit: '家' }
    }
  }
  return item
}

function sameColumns(first: Comparison, next: DisplayItem): next is Comparison {
  return next?.kind === 'Comparison' && first.items.length > 0 && next.items.length === first.items.length
    && first.items.every(([name], i) => name === next.items[i][0])
}

export function layoutItems(items: DisplayItem[]) {
  const groups: Group[] = []
  for (let i = 0; i < items.length; i++) {
    const item = normalize(items[i])
    const last = groups.at(-1)
    if (item.kind === 'Metric') {
      if (last?.kind === 'Metrics') last.items.push(item)
      else groups.push({ kind: 'Metrics', items: [item] })
    } else if (item.kind === 'Quote') {
      if (last?.kind === 'Quotes') last.items.push(item)
      else groups.push({ kind: 'Quotes', items: [item] })
    } else if (item.kind === 'Comparison' && sameColumns(item, items[i + 1])) {
      // 旧版每个维度一个 Comparison；只有列名、顺序完全相同才允许合并。
      const rows = []
      while (i < items.length && sameColumns(item, items[i])) {
        const row = items[i++] as Comparison
        rows.push([row.title, ...row.items.map(([, value]) => value)])
      }
      i--
      groups.push({ kind: 'Matrix', title: '', headers: ['维度', ...item.items.map(([name]) => name)], rows })
    } else groups.push(item)
  }
  return groups
}
