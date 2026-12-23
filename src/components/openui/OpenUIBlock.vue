<script setup lang="ts">
import { computed } from 'vue'
import DataChart from './DataChart.vue'
import CopyValue from './CopyValue.vue'
import TextRevision from './TextRevision.vue'
import { createDisplayParser } from './parseDisplay'
import { layoutItems } from './displayLayout'

const props = defineProps<{ source: string; preview: boolean }>()
const parseDisplay = createDisplayParser()
const display = computed(() => parseDisplay(props.source, props.preview))
const groups = computed(() => 'items' in display.value ? layoutItems(display.value.items) : [])
const maxChange = computed(() => groups.value.reduce((max, group) => group.kind === 'Quotes'
  ? group.items.reduce((n, q) => Math.max(n, Math.abs(q.change)), max) : max, 0))
</script>

<template>
  <details v-if="'error' in display" class="invalid">
    <summary>无法展示可视化：{{ display.error }}，查看原文</summary>
    <pre>{{ source }}</pre>
  </details>
  <section v-else-if="display.title || groups.length" class="visual" :aria-label="display.title || '可视化'" :aria-busy="preview">
    <strong v-if="display.title" class="headline">{{ display.title }}</strong>
    <div v-for="(group, i) in groups" :key="i" class="group" :class="group.kind">
      <dl v-if="group.kind === 'Metrics'" class="metrics">
        <div v-for="(metric, j) in group.items" :key="j">
          <dt>{{ metric.title }}</dt>
          <dd>{{ metric.value }}</dd>
        </div>
      </dl>
      <ul v-else-if="group.kind === 'Quotes'" class="quotes" aria-label="行情与涨跌幅">
        <li v-for="(q, j) in group.items" :key="j">
          <b>{{ q.title }}</b><span>{{ q.value }}</span>
          <div class="change" :class="{ up: q.change > 0, down: q.change < 0 }">
            <i aria-hidden="true" :style="{ width: `${maxChange ? 100 * Math.abs(q.change) / maxChange : 0}%` }" />
            <span>{{ q.change > 0 ? '+' : '' }}{{ q.change.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 8 }) }}%</span>
          </div>
        </li>
      </ul>
      <TextRevision v-else-if="group.kind === 'Diff'" :before="group.before" :after="group.after" :preview="preview" />
      <template v-else-if="group.kind === 'Result'">
        <header><strong>{{ group.title }}</strong><CopyValue v-if="!preview" label="复制结果" :text="group.body" /></header>
        <p class="result-text">{{ group.body }}</p>
      </template>
      <template v-else-if="group.kind === 'Fields'">
        <header v-if="group.title">
          <strong>{{ group.title }}</strong>
          <CopyValue v-if="!preview" label="复制全部" :text="group.items.map(pair => pair.join('：')).join('\n')" />
        </header>
        <dl class="pairs" :class="{ stacked: !group.title }">
          <div v-for="([label, value], j) in group.items" :key="j">
            <dt v-if="group.title || label !== value">{{ label }}</dt><dd>{{ value }}</dd>
            <CopyValue v-if="!preview" compact :label="`复制${label}`" :text="value" />
          </div>
        </dl>
        <CopyValue v-if="!group.title && !preview" label="仅复制内容" :text="group.items.map(pair => pair[1]).join('\n')" />
      </template>
      <details v-else-if="group.kind === 'Details'">
        <summary>{{ group.title }}</summary>
        <p>{{ group.body }}</p>
      </details>
      <template v-else>
        <strong v-if="group.title && group.title !== display.title" class="heading">{{ group.title }}</strong>
        <div v-if="group.kind === 'Matrix'" class="matrix" tabindex="0" role="region" :aria-label="group.title || display.title || '对比表'">
          <table :style="{ minWidth: `${(group.headers.length - 1) * 7 + 4}rem` }">
            <thead><tr><th v-for="(column, j) in group.headers" :key="j" scope="col">{{ column }}</th></tr></thead>
            <tbody>
              <tr v-for="(row, r) in group.rows" :key="r">
                <th scope="row">{{ row[0] }}</th>
                <td v-for="(value, c) in row.slice(1)" :key="c">{{ value }}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <dl v-else-if="'items' in group" class="pairs">
          <div v-for="([label, value], j) in group.items" :key="j">
            <dt>{{ label }}</dt><dd>{{ value }}</dd>
          </div>
        </dl>
        <DataChart v-else :kind="group.kind" :labels="group.labels" :values="group.values" :unit="group.unit" />
      </template>
    </div>
  </section>
</template>

<style scoped>
.visual, .invalid {
  min-width: 0;
  margin-block: var(--message-flow-space-compact);
  overflow-wrap: anywhere;
  font-size: 0.9rem;
  line-height: 1.55;
  font-variant-numeric: tabular-nums;
}
.visual { container-type: inline-size; --market-up: #b62f3c; --market-down: #087958; }
[data-theme='dark'] .visual { --market-up: #ff8891; --market-down: #62d7b1; }
.visual:first-child { margin-top: 0; }
.visual:last-child { margin-bottom: 0; }
.headline, .heading { display: block; font-weight: 600; margin-bottom: 8px; }
.headline { font-size: 1.02rem; }
.group + .group { margin-top: 16px; }
dl, dd, ul { margin: 0; padding: 0; }
dt, b, summary { font-weight: 550; }
.metrics { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 10rem), 1fr)); gap: 12px; }
.metrics > div { border-left: 2px solid var(--accent); padding-left: 10px; }
.metrics dt { font-size: 0.82rem; opacity: 0.75; }
.metrics dd { margin-top: 2px; font-size: 1.06rem; font-weight: 600; text-wrap: pretty; }
.quotes li { display: grid; grid-template-columns: 1fr 1fr 1.3fr; align-items: center; gap: 12px; padding-block: 7px; }
.quotes li + li, .Comparison .pairs > div + div { border-top: 1px solid var(--border); }
.quotes li > span { text-align: right; }
.change { text-align: right; position: relative; padding: 3px 7px; font-weight: 600; }
.change i { position: absolute; inset: 0 0 0 auto; background: currentColor; opacity: 0.12; border-radius: 3px; }
.up { color: var(--market-up); }
.down { color: var(--market-down); }
.matrix { overflow-x: auto; }
table { border-collapse: separate; border-spacing: 0; width: 100%; table-layout: fixed; text-align: left; }
th, td { padding: 7px 10px; vertical-align: top; border-bottom: 1px solid var(--border); }
th { font-weight: 600; }
thead th { background: var(--bg-sidebar); }
tr > th:first-child { width: max(22%, 7rem); position: sticky; left: 0; }
tbody th { background: var(--bg); }
tbody tr:hover > * { background: var(--bg-soft); }
header { display: flex; justify-content: space-between; align-items: center; gap: 6px; flex-wrap: wrap; }
.result-text { margin: 5px 0 0; padding-left: 12px; border-left: 2px solid var(--accent); white-space: pre-wrap; font-size: 0.96rem; }
.Fields .pairs > div, .Flow .pairs > div { display: grid; grid-template-columns: minmax(4rem, 22%) minmax(0, 1fr) auto; gap: 10px; align-items: baseline; padding: 6px 0; }
.Fields .pairs > div + div { border-top: 1px solid var(--border); }
.Fields dd, .Flow dd { white-space: pre-wrap; }
.Flow .pairs > div { position: relative; padding-left: 22px; grid-template-columns: min(7.5rem, 37%) minmax(0, 1fr); }
.Flow .pairs > div::before { content: '↓'; position: absolute; left: 0; top: 6px; color: var(--accent-strong); }
.Flow .pairs > div:first-child::before { content: '•'; }
.Fields .stacked > div { grid-template-columns: minmax(0, 1fr) auto; gap: 2px 8px; padding-block: 8px; }
.stacked dt { grid-column: 1; font-size: 0.82rem; font-weight: 400; opacity: .8; }
.stacked dd { grid-column: 1; font-weight: 550; }
.stacked button { grid-column: 2; grid-row: 1 / 3; align-self: center; }
.Comparison .pairs > div { display: grid; grid-template-columns: minmax(5rem, 23%) 1fr; gap: 12px; padding-block: 7px; }
.Timeline .pairs > div, .Steps .pairs > div { position: relative; padding-left: 23px; padding-bottom: 13px; }
.pairs > div:last-child { padding-bottom: 0; }
.Timeline dt::before { content: ''; position: absolute; left: 1px; top: 0.48em; width: 8px; height: 8px; border-radius: 50%; background: var(--accent); }
.Timeline .pairs > div:not(:last-child)::before { content: ''; position: absolute; inset: 0.8em auto -0.6em 4px; border-left: 2px solid var(--border); }
.Steps .pairs { counter-reset: step; }
.Steps .pairs > div { counter-increment: step; padding-left: 31px; }
.Steps dt::before { content: counter(step); position: absolute; left: 0; top: 0; width: 22px; text-align: center; background: var(--bg-sidebar); border-radius: 5px; }
summary { cursor: pointer; padding-block: 6px; }
summary:hover { color: var(--accent-strong); }
summary:focus-visible, .matrix:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
details p, .invalid pre { white-space: pre-wrap; margin: 4px 0; }
@container (max-width: 340px) {
  .quotes li { gap: 5px; font-size: 0.82rem; }
  .Comparison .pairs > div { display: block; }
  th, td { padding: 6px 5px; }
  tr > th:first-child { width: 6.5rem; }
  .metrics { grid-template-columns: repeat(auto-fit, minmax(min(100%, 8rem), 1fr)); }
  .metrics dd { font-size: 0.96rem; }
}
</style>
