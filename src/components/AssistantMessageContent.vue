<script setup lang="ts">
import { computed, defineAsyncComponent, getCurrentScope, nextTick, onScopeDispose, ref, watch } from 'vue'
import { highlightCodeBlocks } from '../services/markdown'
import { openExternalLink } from '../services/linkNavigation'
import {
  buildMarkdownRenderSegments,
  type MarkdownRenderSegment,
} from '../services/streamingMarkdownSegments'

const OpenUIBlock = defineAsyncComponent(() => import('./openui/OpenUIBlock.vue'))

const props = defineProps<{
  content: string
  revealActive?: boolean
  variant?: 'answer' | 'reasoning'
}>()

const FLOW_SPACE_COMPACT_PX = 8
const FLOW_SPACE_BLOCK_PX = 10
const FLOW_SPACE_DIVIDER_PX = 12
const FLOW_SPACE_SECTION_PX = 14
const MARKDOWN_RENDER_INTERVAL_MS = 48

const containerRef = ref<HTMLElement | null>(null)
const contentRhythmStyle: Record<string, string> = Object.freeze({
  gap: '0px',
  '--message-flow-space-compact': `${FLOW_SPACE_COMPACT_PX}px`,
  '--message-flow-space-block': `${FLOW_SPACE_BLOCK_PX}px`,
  '--message-flow-space-divider': `${FLOW_SPACE_DIVIDER_PX}px`,
  '--message-flow-space-section': `${FLOW_SPACE_SECTION_PX}px`,
})
const variantClass = computed(() => props.variant === 'reasoning' ? 'is-reasoning' : 'is-answer')
const renderedContent = ref(props.content)
const segments = ref<MarkdownRenderSegment[]>([])
let renderTimer: number | null = null
let pendingContent: string | null = null
watch(() => props.content, (content) => {
  if (!props.revealActive || renderedContent.value === content) {
    renderImmediately(content)
    return
  }

  pendingContent = content
  if (renderTimer === null) {
    renderTimer = window.setTimeout(flushPendingContent, MARKDOWN_RENDER_INTERVAL_MS)
  }
})
watch(() => props.revealActive, (revealActive) => {
  if (!revealActive) {
    renderImmediately(props.content)
  }
})
watch([renderedContent, () => props.variant, () => props.revealActive], ([content, variant, active]) => {
  segments.value = buildMarkdownRenderSegments(content, segments.value, variant !== 'reasoning', active)
}, { immediate: true })
watch(() => segments.value.map((segment) => `${segment.id}:${segment.kind}:${segment.source.length}`).join('|'), () => {
  void applyHighlight()
}, { immediate: true })

async function applyHighlight(): Promise<void> {
  await nextTick()
  if (!containerRef.value) {
    return
  }

  await highlightCodeBlocks(containerRef.value)
}

function handleContentClick(event: MouseEvent): void {
  const target = event.target
  if (!(target instanceof Element)) {
    return
  }

  const link = target.closest('a[href]') as HTMLAnchorElement | null
  if (!link || !containerRef.value?.contains(link)) {
    return
  }

  const href = link.getAttribute('href') ?? ''
  event.preventDefault()
  openExternalLink(href)
}

if (getCurrentScope()) {
  onScopeDispose(() => {
    if (renderTimer !== null) {
      window.clearTimeout(renderTimer)
    }
    containerRef.value = null
  })
}
function flushPendingContent(): void {
  renderTimer = null
  if (pendingContent === null) {
    return
  }

  const content = pendingContent
  pendingContent = null
  renderedContent.value = content
}

function renderImmediately(content: string): void {
  if (renderTimer !== null) {
    window.clearTimeout(renderTimer)
    renderTimer = null
  }
  pendingContent = null
  renderedContent.value = content
}
</script>

<template>
  <div ref="containerRef" class="message-rich-content" :class="variantClass" :style="contentRhythmStyle" @click="handleContentClick">
    <template v-for="segment in segments" :key="segment.id">
      <div
        v-if="segment.kind === 'prose'"
        class="markdown-segment prose-segment"
        v-html="segment.html"
      />
      <template v-else-if="segment.kind === 'openui' || segment.kind === 'pending-openui'">
        <OpenUIBlock :source="segment.source" :preview="segment.kind === 'pending-openui'" />
        <div v-if="segment.kind === 'pending-openui'" class="openui-pending" role="status">
          <template v-if="revealActive">正在生成可视化…</template>
          <details v-else>
            <summary>可视化未完成，查看原文</summary>
            <pre>{{ segment.source }}</pre>
          </details>
        </div>
      </template>
      <div
        v-else
        class="markdown-segment code-segment"
        v-html="segment.html"
      />
    </template>
  </div>
</template>

<style scoped>
.message-rich-content {
  display: flex;
  flex-direction: column;
}

.openui-pending {
  margin-block: 0.6rem;
  color: var(--text-muted);
  font-size: 0.88rem;
  overflow-wrap: anywhere;
}

.openui-pending pre {
  white-space: pre-wrap;
}

.markdown-segment {
  position: relative;
  font-size: 0.95rem;
  line-height: 1.65;
  overflow-wrap: anywhere;
}

.markdown-segment + .markdown-segment {
  margin-top: var(--message-flow-space-compact);
}

.prose-segment + .code-segment,
.code-segment + .prose-segment,
.code-segment + .code-segment {
  margin-top: var(--message-flow-space-block);
}

.is-reasoning .markdown-segment {
  line-height: 1.55;
  font-size: 0.85rem;
}

/* 重置默认间距时不覆盖相邻段落的间距。 */
.markdown-segment :deep(:where(h1,h2,h3,h4,h5,h6,p,ul,ol,blockquote,pre,table,hr)) {
  margin: 0;
}

.markdown-segment :deep(:is(h1,h2,h3,h4,h5,h6)) {
  font-size: 1.04em;
  line-height: 1.4;
  font-weight: 650;
}

.markdown-segment :deep(h1) { font-size: 1.23em; }
.markdown-segment :deep(h2) { font-size: 1.14em; }
.markdown-segment :deep(strong) { font-weight: 650; }
.markdown-segment :deep(li::marker) { color: var(--text-muted); }
.markdown-segment :deep(li > :is(ul,ol,p) + *),
.markdown-segment :deep(li > :is(ul,ol)) { margin-top: 0.35em; }

.markdown-segment > :deep(* + *) {
  margin-top: var(--message-flow-space-compact);
}

.markdown-segment > :deep(* + h1),
.markdown-segment > :deep(* + h2),
.markdown-segment > :deep(* + h3),
.markdown-segment > :deep(* + h4) {
  margin-top: var(--message-flow-space-section);
}

.markdown-segment > :deep(* + hr) {
  margin-top: var(--message-flow-space-divider);
}

.markdown-segment > :deep(h1 + *),
.markdown-segment > :deep(h2 + *),
.markdown-segment > :deep(h3 + *),
.markdown-segment > :deep(h4 + *) {
  margin-top: 6px;
}

.markdown-segment > :deep(* + pre),
.markdown-segment > :deep(* + blockquote),
.markdown-segment > :deep(* + table),
.markdown-segment > :deep(pre + *),
.markdown-segment > :deep(blockquote + *),
.markdown-segment > :deep(table + *) {
  margin-top: var(--message-flow-space-block);
}

.markdown-segment > :deep(hr + *) {
  margin-top: var(--message-flow-space-divider);
}

.markdown-segment :deep(pre) {
  position: relative;
  overflow: auto;
  padding: 14px 16px;
  border-radius: 12px;
  background: var(--code-bg);
  border: 1px solid var(--code-border);
  font-size: 0.85rem;
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.04);
}

.markdown-segment :deep(.code-block-shell) {
  position: relative;
}

.markdown-segment :deep(ul),
.markdown-segment :deep(ol) {
  padding-inline-start: 1.4rem;
}

.markdown-segment :deep(li + li) {
  margin-top: 0.25rem;
}

.markdown-segment :deep(blockquote > * + *) {
  margin-top: var(--message-flow-space-compact);
}

.markdown-segment :deep(.code-copy-button) {
  position: absolute;
  z-index: 2;
  top: 8px;
  right: 8px;
  height: 20px;
  min-width: 34px;
  padding: 0 6px;
  border: 1px solid var(--border);
  border-radius: 6px;
  background: var(--bg-soft);
  color: var(--text-muted);
  font-size: 0.68rem;
  font-weight: 500;
  line-height: 1;
  opacity: 0.82;
  pointer-events: auto;
  transform: translateY(0);
  transition: background 150ms ease, border-color 150ms ease, color 150ms ease, opacity 150ms ease, transform 150ms ease;
}

.markdown-segment :deep(.code-block-shell:hover .code-copy-button),
.markdown-segment :deep(.code-block-shell:focus-within .code-copy-button),
.markdown-segment :deep(.code-copy-button:focus-visible),
.markdown-segment :deep(.code-copy-button[data-copy-state='success']),
.markdown-segment :deep(.code-copy-button[data-copy-state='error']) {
  opacity: 1;
}

.markdown-segment :deep(.code-copy-button:hover) {
  color: var(--text);
  border-color: var(--accent);
  background: var(--accent-soft);
}

.markdown-segment :deep(.code-copy-button:focus-visible) {
  outline: none;
  border-color: var(--accent);
  box-shadow: 0 0 0 3px var(--accent-soft);
}

.markdown-segment :deep(.code-copy-button[data-copy-state='success']) {
  border-color: var(--accent);
  background: var(--accent-soft);
  color: var(--accent-strong);
}

.markdown-segment :deep(.code-copy-button[data-copy-state='error']) {
  border-color: var(--danger);
  background: rgba(239, 68, 68, 0.1);
  color: var(--danger);
}

.markdown-segment :deep(.code-copy-status) {
  position: absolute;
  width: 1px;
  height: 1px;
  margin: -1px;
  padding: 0;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}

.markdown-segment :deep(table) {
  width: 100%;
  border-collapse: collapse;
}

.markdown-segment :deep(th),
.markdown-segment :deep(td) {
  padding: 6px 10px;
  border: 1px solid var(--border);
}

.markdown-segment :deep(code:not(pre code)) {
  font-size: 0.91em;
  word-break: break-all;
  padding: 0.1em 0.28em;
  border-radius: 4px;
  background: var(--code-inline-bg);
  color: var(--code-text);
}

.markdown-segment :deep(a) {
  color: var(--accent);
  text-decoration: underline;
  text-underline-offset: 2px;
  text-decoration-thickness: 1.2px;
  transition: color 140ms ease, text-decoration-thickness 140ms ease;
}

.markdown-segment :deep(a:hover) {
  color: var(--accent-strong);
  text-decoration-thickness: 1.8px;
}

.markdown-segment :deep(a:focus-visible) {
  outline: 2px solid var(--accent-soft);
  outline-offset: 2px;
  border-radius: 4px;
}

.markdown-segment :deep(blockquote) {
  padding-left: 12px;
  border-left: 3px solid var(--accent);
  color: var(--text-muted);
}

.markdown-segment :deep(hr) {
  border: 0;
  border-top: 1px solid var(--border);
}

</style>
