<script setup lang="ts">
import { computed } from 'vue'
import type { UsageStatistics } from '../services/usageStatistics'

const props = defineProps<{ statistics?: UsageStatistics | null; error?: string | null }>()
const totals = computed(() => props.statistics?.deepseek)
const tools = computed(() => Object.entries(props.statistics?.tools ?? {}).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])))
const toolCount = computed(() => tools.value.reduce((sum, [, count]) => sum + count, 0))
const toolLabels = new Map([
  ['get_current_time', '当前时间'],
  ['deepseek_search', 'DeepSeek 搜索'],
  ['deepseek_fetch', 'DeepSeek 网页读取'],
  ['tavily_search', 'Tavily 搜索'],
  ['qwen_image', '通义千问 · 图片识别'],
])
const format = (value: number) => value.toLocaleString('zh-CN')
const metrics = computed(() => totals.value ? [
  { label: 'API 请求', value: totals.value.requests, unit: '次' },
  { label: '输入', value: totals.value.inputTokens, unit: 'Token' },
  { label: '输出', value: totals.value.outputTokens, unit: 'Token' },
  { label: '缓存命中', value: totals.value.cacheHitTokens, unit: 'Token' },
  { label: '缓存未命中', value: totals.value.cacheMissTokens, unit: 'Token' },
] : [])
</script>

<template>
  <section class="settings-page" aria-label="统计">
    <p v-if="props.error" class="settings-save-error" role="alert">{{ props.error }}</p>
    <p v-if="!props.statistics" class="field-hint">{{ props.error ? '统计暂不可用' : '正在读取统计…' }}</p>
    <div v-else class="settings-grid">
      <article class="settings-group">
        <h4>DeepSeek 使用量</h4>
        <dl class="usage-metrics setting-card">
          <div v-for="metric in metrics" :key="metric.label">
            <dt>{{ metric.label }}</dt>
            <dd>{{ format(metric.value) }} <small>{{ metric.unit }}</small></dd>
          </div>
        </dl>
        <p v-if="totals && totals.requests > totals.usageReports" class="field-hint">
          {{ format(totals.requests - totals.usageReports) }} 次请求未返回用量，未计入 Token。
        </p>
        <p v-if="totals && totals.usageReports > totals.cacheReports" class="field-hint">
          {{ format(totals.usageReports - totals.cacheReports) }} 次用量缺少缓存明细。
        </p>
      </article>
      <article class="settings-group">
        <h4>工具调用 <small>共 {{ format(toolCount) }} 次</small></h4>
        <p v-if="!tools.length" class="setting-card field-hint">暂无工具调用</p>
        <table v-else class="usage-tools">
          <thead><tr><th scope="col">工具</th><th scope="col">调用占比</th><th scope="col">次数</th></tr></thead>
          <tbody>
            <tr v-for="[name, count] in tools" :key="name">
              <th scope="row" :title="name">{{ toolLabels.get(name) ?? name }}</th>
              <td><meter min="0" :max="toolCount || 1" :value="count" :aria-label="name + ' 调用占比'" /></td>
              <td>{{ format(count) }}</td>
            </tr>
          </tbody>
        </table>
      </article>
      <p class="field-hint wide-card usage-note">
        本机累计 · 自 {{ new Date(props.statistics.since).toLocaleDateString('zh-CN') }} 起。含标题和工具轮次；缓存是输入的一部分。工具按实际执行计次，含失败和停止，不等于计费次数。
      </p>
    </div>
  </section>
</template>

<style scoped>
.usage-metrics {
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  gap: 16px;
  margin: 0;
}
.usage-metrics > div { grid-column: span 2; }
.usage-metrics > div:nth-child(n+4) { grid-column: span 3; border-top: 1px solid var(--border); padding-top: 12px; }
.usage-metrics dt, .usage-tools thead { color: var(--text-muted); font-size: .78rem; }
.usage-metrics dd { margin: 5px 0 0; font-size: 1.2rem; font-weight: 600; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
.usage-metrics small { font-size: .72rem; font-weight: 400; color: var(--text-muted); }
.usage-tools { width: 100%; border-spacing: 0; font-size: .84rem; background: var(--bg); border: 1px solid var(--border); border-radius: 12px; }
.usage-tools th, .usage-tools td { text-align: left; padding: 11px 14px; overflow-wrap: anywhere; font-weight: 500; }
.usage-tools tbody :is(th, td) { border-top: 1px solid var(--border); }
.usage-tools td:nth-child(2) { width: 40%; }
.usage-tools meter { display: block; width: 100%; height: 12px; }
.usage-tools meter::-webkit-meter-bar { border: 0; background: var(--bg-soft); }
.usage-tools meter::-webkit-meter-optimum-value { background: var(--accent); border-radius: 6px; }
.usage-tools th:last-child, .usage-tools td:last-child { text-align: right; font-variant-numeric: tabular-nums; }
@media (max-width: 480px) {
  .usage-metrics > div { grid-column: span 3; }
  .usage-metrics > div:first-child { grid-column: 1 / -1; }
  .usage-tools :is(th, td) { padding: 10px 8px; }
}
.field-hint { color: var(--text-muted); font-size: 12px; line-height: 1.6; }
.usage-note { margin: 0; }
</style>
