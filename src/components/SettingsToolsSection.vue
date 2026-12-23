<script setup lang="ts">
import { computed, ref } from 'vue'
import { PhArrowUpRight, PhCaretDown, PhClock, PhGlobe, PhImage, PhMagnifyingGlass } from '@phosphor-icons/vue'
import ApiKeyField from './ApiKeyField.vue'
import { openExternalLink } from '../services/linkNavigation'
import type { SettingsForm } from '../types/chat'
import type { SettingsEdit } from '../types/settingsPanel'

const props = defineProps<{ settings: SettingsForm }>()
const emit = defineEmits<{ edit: [edit: SettingsEdit] }>()
const tools = computed(() => props.settings.toolSettings.builtinTools)
const expanded = ref<string | null>(null)
const groups = [
  {
    title: '联网搜索',
    hint: '一次只能启用一个搜索服务',
    items: [
      { id: 'deepseekWeb', name: 'DeepSeek', icon: PhGlobe, description: '复用 DeepSeek 密钥，搜索并读取网页', url: '' },
      { id: 'tavilySearch', name: 'Tavily', icon: PhMagnifyingGlass, description: '使用独立的 Tavily 密钥搜索网页', url: 'https://www.tavily.com' },
    ],
  },
  {
    title: '实用工具',
    hint: '',
    items: [
      { id: 'currentTime', name: '当前时间', icon: PhClock, description: '获取本机的日期和时间', url: '' },
      { id: 'qwenImage', name: '通义千问 · 图片识别', icon: PhImage, description: '识别图片内容、提取文字并分析图像', url: 'https://help.aliyun.com/zh/model-studio/get-api-key' },
    ],
  },
] as const
</script>

<template>
  <section class="settings-page" aria-label="工具">
    <label class="tool-master">
      允许调用工具
      <input
        class="tool-toggle" type="checkbox" :checked="settings.toolSettings.enabled"
        @change="emit('edit', { domain: 'tools', action: 'toggle', enabled: ($event.target as HTMLInputElement).checked })"
      />
    </label>

    <div v-for="group in groups" :key="group.title" class="tool-group">
      <h4>{{ group.title }} <small v-if="group.hint">{{ group.hint }}</small></h4>
      <div class="builtin-tool-list">
        <section v-for="item in group.items" :key="item.id" class="builtin-tool-item">
          <div class="builtin-tool-row">
            <span class="tool-icon" :class="{ active: tools[item.id]?.enabled && settings.toolSettings.enabled }">
              <component :is="item.icon" :size="20" aria-hidden="true" />
            </span>
            <div class="builtin-tool-meta">
              <strong>{{ item.name }}</strong>
              <span>{{ item.description }}</span>
            </div>
            <button
              v-if="item.url" class="tool-config" type="button" :aria-expanded="expanded === item.id"
              :aria-label="`配置${item.name}`" @click="expanded = expanded === item.id ? null : item.id"
            >
              {{ expanded === item.id ? '收起' : '配置' }} <PhCaretDown :size="12" />
            </button>
            <input
              class="tool-toggle" type="checkbox" :checked="tools[item.id]?.enabled ?? false"
              :aria-label="item.id === 'deepseekWeb' ? 'DeepSeek 网页搜索与抓取' : item.name"
              @change="emit('edit', { domain: 'tools', action: 'toggleBuiltin', tool: item.id, enabled: ($event.target as HTMLInputElement).checked })"
            />
          </div>
          <div v-if="expanded === item.id" class="builtin-tool-fields">
            <div class="tool-help">
              <span v-if="item.id === 'qwenImage'">基础地址填写到 compatible-mode/v1 即可</span>
              <a :href="item.url" rel="noreferrer noopener" @click.prevent="openExternalLink(item.url)">
                获取 API Key <PhArrowUpRight :size="13" />
              </a>
            </div>
            <template v-if="item.id === 'tavilySearch'">
              <label class="field-shell">
                <span>服务地址</span>
                <input
                  :value="tools.tavilySearch.baseUrl"
                  placeholder="Tavily 后端地址"
                  type="text"
                  @input="emit('edit', { domain: 'tools', action: 'updateTavilyBaseUrl', value: ($event.target as HTMLInputElement).value })"
                />
              </label>
              <ApiKeyField
                :model-value="tools.tavilySearch.apiKey"
                placeholder="tvly-..."
                @update:model-value="emit('edit', { domain: 'tools', action: 'updateTavilyApiKey', value: $event })"
              />
            </template>
            <template v-else-if="item.id === 'qwenImage'">
              <label class="field-shell qwen-image-base-url">
                <span>基础地址</span>
                <input
                  :value="tools.qwenImage.baseUrl"
                  placeholder="https://{WorkspaceId}.cn-beijing.maas.aliyuncs.com/compatible-mode/v1"
                  type="text"
                  @input="emit('edit', { domain: 'tools', action: 'updateQwenImageBaseUrl', value: ($event.target as HTMLInputElement).value })"
                />
              </label>
              <label class="field-shell">
                <span>模型</span>
                <input
                  :value="tools.qwenImage.model"
                  placeholder="qwen3-vl-flash"
                  type="text"
                  @input="emit('edit', { domain: 'tools', action: 'updateQwenImageModel', value: ($event.target as HTMLInputElement).value })"
                />
              </label>
              <ApiKeyField
                :model-value="tools.qwenImage.apiKey"
                placeholder="DashScope API Key"
                @update:model-value="emit('edit', { domain: 'tools', action: 'updateQwenImageApiKey', value: $event })"
              />
            </template>
          </div>
        </section>
      </div>
    </div>
  </section>
</template>
