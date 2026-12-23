import { marked, type Token, type Tokens } from 'marked'

// 只提取纯文本及简单强调，保留链接、代码、图片、任务和嵌套结构的 Markdown 行为。
function plainText(tokens: Token[]): string {
  let value = ''
  for (const t of tokens) {
    if (t.type === 'text' || t.type === 'escape') value += t.text
    else if ((t.type === 'strong' || t.type === 'em') && t.tokens?.every((child: Token) => child.type === 'text')) value += t.text
    else return ''
  }
  return value.trim()
}

// 仅在列的含义和单位都明确时转换行情，避免误读价格、成交量或普通百分比。
function marketQuotes(headers: string[], rows: string[][]) {
  if (headers.length !== 3 || !/^(?:指数|指数名称|股票|证券名称)$/.test(headers[0])
    || !/^(?:点位|收盘点位|收盘价|最新价)$/.test(headers[1]) || !/^(?:涨跌幅|涨幅)$/.test(headers[2])) return
  const quotes = []
  for (const [name, value, delta] of rows) {
    const match = delta.match(/^([+−-]?\d+(?:\.\d+)?)\s*[%％]$/)
    if (!match) return
    const change = Number(match[1].replace('−', '-'))
    if (!Number.isFinite(change)) return
    quotes.push(`Quote(${JSON.stringify(name)},${JSON.stringify(value)},${change})`)
  }
  return `Card(${JSON.stringify(headers.join(' · '))},[${quotes.join(',')}])`
}

function tableVisual(table: Tokens.Table, streaming: boolean) {
  if (table.header.length < 2 || !table.rows.length) return
  const headers = table.header.map(cell => plainText(cell.tokens))
  // 对比表常省略行名列的标题。只补真正的空白，不能覆盖无法转换的链接或代码。
  if (!table.header[0].text.trim()) headers[0] = '项目'
  if (headers.some(h => !h)) return
  const rows = table.rows.map(row => row.map(cell => plainText(cell.tokens)))
  // 流式表格末行尚未到齐时，只让缺失的尾部单元格留空，不移动已有列。
  if (streaming) {
    const last = rows.at(-1)!
    while (last.length && !last.at(-1)) last.pop()
    if (!last.length) rows.pop()
    else while (last.length < headers.length) last.push('…')
  }
  if (!rows.length || rows.some(row => row.some(v => !v))) return
  if (headers.length === 2 && /时间|阶段|日期|日程|时段|day|date/i.test(headers[0])) {
    return `Timeline(${JSON.stringify(headers.join(' · '))},${JSON.stringify(rows)})`
  }
  return marketQuotes(headers, rows) ?? `Matrix("",${JSON.stringify(headers)},${JSON.stringify(rows)})`
}

function listVisual(list: Tokens.List, streaming: boolean) {
  if (list.items.length < 2 || (list.ordered ? list.start !== 1 : streaming)) return
  const pairs: string[][] = []
  for (const item of list.items) {
    const [line] = item.tokens
    if (item.task || item.tokens.length !== 1 || line.type !== 'text' || !line.tokens) return
    const split = plainText(line.tokens).match(/^([^：:\n]+?)[：:]\s*(.+)$/)
    if (!split || /^\d+$/.test(split[1])) return
    const label = split[1].trim()
    // 无序列表只有明确加粗整个字段名才提供复制，避免普通论述被拆成卡片。
    if (!list.ordered) {
      const first = line.tokens[0]
      if (first?.type !== 'strong' || first.text.replace(/[：:]$/, '').trim() !== label) return
    }
    pairs.push([label, split[2]])
  }
  return `${list.ordered ? 'Steps' : 'Fields'}("",${JSON.stringify(pairs)})`
}

export function markdownVisuals(source: string, tablesOnly = false, streaming = false) {
  const blocks: { start: number; end: number; code: string }[] = []
  if (!/\||^ {0,3}(?:\d+[.)]\s|[-+*]\s+(?:\*\*|__))/m.test(source)) return blocks
  let offset = 0
  for (const token of marked.lexer(source)) {
    const start = source.indexOf(token.raw, offset)
    if (start < 0) break
    offset = start + token.raw.length
    const visual = token.type === 'table' ? tableVisual(token as Tokens.Table, streaming && offset === source.length)
      : token.type === 'list' && !tablesOnly ? listVisual(token as Tokens.List, streaming && offset === source.length) : undefined
    if (visual) blocks.push({ start, end: offset, code: `root = ${visual}` })
  }
  return blocks
}
