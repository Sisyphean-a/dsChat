import { renderMarkdown } from './markdown'
import { markdownVisuals } from './markdownVisuals'

const FENCE = /^(`{3,}|~{3,})([^\r\n]*)/gm

export interface MarkdownRenderSegment {
  html: string
  id: string
  kind: 'code' | 'prose' | 'openui' | 'pending-openui'
  source: string
}

export function buildMarkdownRenderSegments(
  content: string,
  previousSegments: readonly MarkdownRenderSegment[] = [],
  allowOpenUI = false,
  streaming = false,
): MarkdownRenderSegment[] {
  if (!content.trim()) {
    return []
  }

  const reusableSegments = new Map(previousSegments.map((segment) => [createSegmentKey(segment), segment]))
  const segments: MarkdownRenderSegment[] = []
  let cursor = 0

  function appendText(raw: string, active = false) {
    const source = raw.replace(/\r\n?/g, '\n')
    let start = 0
    if (allowOpenUI) {
      for (const block of markdownVisuals(source, false, active)) {
        appendSegment(segments, 'prose', source.slice(start, block.start), reusableSegments)
        appendSegment(segments, 'openui', block.code, reusableSegments)
        start = block.end
      }
    }
    appendSegment(segments, 'prose', source.slice(start), reusableSegments)
  }

  let opening: { start: number; body: number; marker: string; ui: boolean } | undefined
  for (const match of content.matchAll(FENCE)) {
    const [line, marker, info] = match
    if (!opening) {
      opening = {
        start: match.index,
        body: match.index + line.length,
        marker,
        ui: allowOpenUI && info.trim().toLowerCase() === 'openui',
      }
      continue
    }
    // 外层代码示例中的短围栏不是独立的可视化块。
    if (!marker.startsWith(opening.marker) || info.trim()) continue
    const end = match.index + line.length
    appendText(content.slice(cursor, opening.start))
    if (opening.ui) {
      appendSegment(segments, 'openui', content.slice(opening.body, match.index).trim(), reusableSegments)
    } else {
      appendSegment(segments, 'code', content.slice(opening.start, end), reusableSegments)
    }
    cursor = end
    opening = undefined
  }

  if (opening?.ui) {
    appendText(content.slice(cursor, opening.start))
    appendSegment(segments, 'pending-openui', content.slice(opening.body).trim(), reusableSegments)
  } else {
    appendText(content.slice(cursor), streaming && !opening)
  }
  return segments
}

function appendSegment(
  segments: MarkdownRenderSegment[],
  kind: MarkdownRenderSegment['kind'],
  source: string,
  reusableSegments: ReadonlyMap<string, MarkdownRenderSegment>,
): void {
  if (kind === 'prose' && !source.trim()) {
    return
  }

  const candidate: MarkdownRenderSegment = {
    html: '',
    id: `${kind === 'pending-openui' ? 'openui' : kind}-${segments.length}`,
    kind,
    source,
  }
  const reusable = reusableSegments.get(createSegmentKey(candidate))
  segments.push(reusable ?? {
    ...candidate,
    html: kind === 'prose' || kind === 'code' ? renderMarkdown(source) : '',
  })
}

function createSegmentKey(segment: Pick<MarkdownRenderSegment, 'id' | 'kind' | 'source'>): string {
  return `${segment.id}\u0000${segment.kind}\u0000${segment.source}`
}
