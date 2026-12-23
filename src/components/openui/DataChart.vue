<script setup lang="ts">
import { computed } from 'vue'

const props = defineProps<{
  kind: 'BarChart' | 'LineChart' | 'PieChart' | 'Balance' | 'Ranking'
  labels: string[]
  values: number[]
  unit: string
}>()

const colors = ['var(--accent)', '#638bea', '#e4a348', '#ab80d8', '#e07972', '#55b5ca']
const chartName = computed(() => ({ BarChart: '柱状图', LineChart: '折线图', PieChart: '饼图', Balance: '占比条', Ranking: '横向排名' })[props.kind])
const marketRanking = computed(() => props.kind === 'Ranking' && props.unit.trim() === '%')
const signed = computed(() => props.values.some(v => v < 0) && props.values.some(v => v > 0))
const marketColors: Record<string, string> = { 上涨: 'var(--market-up)', 下跌: 'var(--market-down)', 平盘: 'var(--text-muted)' }
// 先归一化再求和或计算跨度，避免极大值相加溢出。
const scaled = computed(() => {
  const scale = props.values.reduce((max, v) => Math.max(max, Math.abs(v)), 0) || 1
  return props.values.map(v => v / scale)
})

const slices = computed(() => {
  const total = scaled.value.reduce((sum, v) => sum + v, 0)
  let offset = 0
  return scaled.value.map((v, i) => {
    const share = v / total * 100
    const label = props.labels[i]
    const color = Object.hasOwn(marketColors, label) ? marketColors[label] : colors[i % colors.length]
    const slice = { offset, share, color }
    offset += share
    return slice
  })
})

const plot = computed(() => {
  const values = scaled.value
  const low = values.reduce((a, b) => Math.min(a, b), 0)
  const high = values.reduce((a, b) => Math.max(a, b), 0)
  const y = (v: number) => high === low ? 138 : 22 + (high - v) / (high - low) * 116
  const points = values.map((v, i) => ({ x: `${100 * (i + 0.5) / values.length}%`, y: y(v) }))
  return { points, zero: y(0) }
})

function valueLabel(value: number) {
  return String(value).length > 10 ? value.toExponential(2) : String(value)
}
</script>

<template>
  <figure :aria-label="chartName">
    <ol v-if="kind === 'Ranking'" class="ranking">
      <li v-for="(v, i) in scaled" :key="i">
        <span>{{ labels[i] }}</span>
        <div class="track" aria-hidden="true">
          <i :style="{
            left: `${(signed ? 50 : v < 0 ? 100 : 0) + Math.min(v, 0) * (signed ? 50 : 100)}%`,
            width: `${Math.abs(v) * (signed ? 50 : 100)}%`,
            background: marketRanking ? (v < 0 ? 'var(--market-down)' : 'var(--market-up)')
              : v < 0 ? 'var(--text-muted)' : 'var(--accent)',
          }" />
        </div>
        <b>{{ marketRanking && v > 0 ? '+' : '' }}{{ values[i] }}{{ unit }}</b>
      </li>
    </ol>
    <div v-else-if="kind === 'PieChart' || kind === 'Balance'" :class="kind === 'PieChart' ? 'pie' : 'balance'">
      <div v-if="kind === 'Balance'" class="strip" aria-hidden="true">
        <i v-for="(slice, i) in slices" :key="i" :style="{ width: `${slice.share}%`, background: slice.color }" />
      </div>
      <svg v-else viewBox="0 0 100 100" aria-hidden="true">
        <circle v-for="(slice, i) in slices" :key="i" cx="50" cy="50" r="38" fill="none"
          stroke-width="20" pathLength="100" :stroke="slice.color" transform="rotate(-90 50 50)"
          :stroke-dasharray="`${slice.share} 100`" :stroke-dashoffset="-slice.offset" />
      </svg>
      <ul>
        <li v-for="(slice, i) in slices" :key="i">
          <i :style="{ background: slice.color }" />
          <span>{{ labels[i] }}</span>
          <b>{{ values[i] }}{{ unit }} · {{ Number(slice.share.toPrecision(3)) }}%</b>
        </li>
      </ul>
    </div>
    <template v-else>
      <figcaption v-if="unit">单位：{{ unit }}</figcaption>
      <div class="scroll">
        <div :style="{ minWidth: `${labels.length * 82}px` }">
          <svg width="100%" height="160" aria-hidden="true">
            <line v-for="y in [22, 80, 138]" :key="y" x2="100%" :y1="y" :y2="y" stroke="var(--border)" stroke-dasharray="3 4" />
            <line x2="100%" :y1="plot.zero" :y2="plot.zero" stroke="var(--text-muted)" />
            <g v-for="(point, i) in plot.points" :key="i">
              <title>{{ labels[i] }}：{{ values[i] }}{{ unit }}</title>
              <rect v-if="kind === 'BarChart'" :x="point.x" transform="translate(-13 0)" width="26" rx="3"
                :y="Math.min(point.y, plot.zero)" :height="Math.max(1, Math.abs(point.y - plot.zero))" fill="var(--accent)" />
              <template v-else>
                <line v-if="i" :x1="plot.points[i - 1].x" :y1="plot.points[i - 1].y" :x2="point.x" :y2="point.y"
                  stroke="var(--accent)" stroke-width="2" />
                <circle :cx="point.x" :cy="point.y" r="4" fill="var(--accent)" />
              </template>
              <text :x="point.x" :y="point.y + (values[i] < 0 ? 17 : -9)" text-anchor="middle" fill="currentColor">{{ valueLabel(values[i]) }}</text>
            </g>
          </svg>
          <div class="labels">
            <span v-for="(label, i) in labels" :key="i" :aria-label="`${label}：${values[i]}${unit}`">{{ label }}</span>
          </div>
        </div>
      </div>
    </template>
  </figure>
</template>

<style scoped>
figure { margin: 0; min-width: 0; font-size: 0.83rem; }
svg text { font-size: 12px; }
.ranking { margin: 0; padding: 0; display: grid; grid-template-columns: minmax(0, 30%) 1fr minmax(0, auto); align-items: center; gap: 8px 12px; }
.ranking li { display: contents; }
.track { position: relative; background: var(--bg-sidebar); height: 7px; }
.track i { position: absolute; height: 100%; border-radius: 2px; }
.strip { display: flex; border-radius: 4px; overflow: hidden; gap: 2px; }
.strip i { border-radius: 0; }
.balance ul { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 0 14px; margin-top: 5px; }
.balance li { grid-template-columns: 9px auto auto; }
svg { display: block; }
figcaption { color: var(--text-muted); text-align: right; }
.scroll { overflow-x: auto; }
.labels { display: flex; text-align: center; }
.labels span { flex: 1 1 0; min-width: 0; padding-inline: 4px; }
.pie { display: flex; flex-wrap: wrap; gap: 14px; align-items: center; justify-content: center; }
.pie svg { width: 132px; max-width: 100%; }
ul { flex: 1 1 180px; min-width: 0; margin: 0; padding: 0; }
li { display: grid; grid-template-columns: 9px 1fr minmax(0, auto); gap: 8px; align-items: center; padding-block: 4px; }
i { height: 9px; border-radius: 50%; }
b { font-weight: 500; text-align: right; }
</style>
