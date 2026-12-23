<script setup lang="ts">
import { PhCpu, PhPlus, PhTrash } from '@phosphor-icons/vue'
import ApiKeyField from './ApiKeyField.vue'
import EditableModelPicker from './EditableModelPicker.vue'
import ProviderCapabilitiesEditor from './ProviderCapabilitiesEditor.vue'
import { ref } from 'vue'
import {
  getAddableProviderDefinitions,
  getProviderDefinition,
} from '../constants/providers'
import type { AddableProviderId, ProviderCapabilities, SettingsForm } from '../types/chat'
import type { SettingsEdit } from '../types/settingsPanel'

const props = defineProps<{
  saving: boolean
  settings: SettingsForm
}>()

const emit = defineEmits<{
  edit: [edit: SettingsEdit]
}>()

const addableProviders = getAddableProviderDefinitions()
const pendingDeleteProvider = ref<{ id: string; name: string } | null>(null)

function requestRemoveProvider(id: string, name: string): void {
  pendingDeleteProvider.value = { id, name: name || '未命名' }
}

function cancelRemoveProvider(): void {
  pendingDeleteProvider.value = null
}

function confirmRemoveProvider(): void {
  const target = pendingDeleteProvider.value
  if (!target) {
    return
  }

  emit('edit', { domain: 'provider', action: 'removeModel', id: target.id })
  pendingDeleteProvider.value = null
}

function updateCustomCapability(
  id: string,
  field: 'protocol',
  value: ProviderCapabilities['protocol'],
): void {
  emit('edit', { domain: 'provider', action: 'updateCustomModelCapability', id, field, value })
}
</script>

<template>
  <section class="settings-page" aria-label="模型服务商">
    <div class="settings-grid">
      <article class="provider-card">
        <div class="provider-head">
          <span class="preference-icon"><PhCpu :size="20" /></span>
          <h4>DeepSeek</h4>
        </div>
        <div class="field-grid">
          <label class="field-shell">
            <span>Base URL</span>
            <input
              :value="props.settings.deepseek.baseUrl"
              :placeholder="getProviderDefinition('deepseek').baseUrlPlaceholder || 'Base URL'"
              type="text"
              @input="emit('edit', { domain: 'provider', action: 'updateDeepseekField', field: 'baseUrl', value: ($event.target as HTMLInputElement).value })"
            />
          </label>
          <ApiKeyField
            :model-value="props.settings.deepseek.apiKey"
            :placeholder="getProviderDefinition('deepseek').apiKeyPlaceholder || 'API Key'"
            @update:model-value="emit('edit', { domain: 'provider', action: 'updateDeepseekField', field: 'apiKey', value: $event })"
          />
          <div class="field-shell model-field">
            <span>默认模型</span>
            <EditableModelPicker
              config-id="deepseek"
              :disabled="props.saving"
              :settings="props.settings.deepseek"
              @add-option="emit('edit', { domain: 'provider', action: 'addModelOption', id: 'deepseek', option: $event })"
              @remove-option="emit('edit', { domain: 'provider', action: 'removeModelOption', id: 'deepseek', option: $event })"
              @rename-option="emit('edit', { domain: 'provider', action: 'renameModelOption', id: 'deepseek', from: $event.from, to: $event.to })"
              @select="emit('edit', { domain: 'provider', action: 'updateDeepseekField', field: 'model', value: $event })"
            />
          </div>
        </div>
      </article>

      <article
        v-for="item in props.settings.customModels"
        :key="item.id"
        class="provider-card"
      >
        <div class="provider-head">
          <span class="preference-icon"><PhCpu :size="20" /></span>
          <label class="provider-title-field">
            <span>{{ getProviderDefinition(item.provider).label }}</span>
            <input
              class="provider-name-input"
              :value="item.name"
              placeholder="配置名称"
              type="text"
              @input="emit('edit', { domain: 'provider', action: 'updateCustomModelField', id: item.id, field: 'name', value: ($event.target as HTMLInputElement).value })"
            />
          </label>
          <button class="danger-text" :aria-label="`删除${item.name}`" title="删除服务商" type="button" @click="requestRemoveProvider(item.id, item.name)"><PhTrash :size="17" /></button>
        </div>
        <div class="field-grid">
          <label class="field-shell">
            <span>Base URL</span>
            <input
              :value="item.baseUrl"
              :placeholder="getProviderDefinition(item.provider).baseUrlPlaceholder || 'Base URL'"
              type="text"
              @input="emit('edit', { domain: 'provider', action: 'updateCustomModelField', id: item.id, field: 'baseUrl', value: ($event.target as HTMLInputElement).value })"
            />
          </label>
          <ApiKeyField
            :model-value="item.apiKey"
            :placeholder="getProviderDefinition(item.provider).apiKeyPlaceholder || 'API Key'"
            @update:model-value="emit('edit', { domain: 'provider', action: 'updateCustomModelField', id: item.id, field: 'apiKey', value: $event })"
          />
          <div class="field-shell model-field">
            <span>默认模型</span>
            <EditableModelPicker
              :config-id="item.id"
              :disabled="props.saving"
              :settings="item"
              @add-option="emit('edit', { domain: 'provider', action: 'addModelOption', id: item.id, option: $event })"
              @remove-option="emit('edit', { domain: 'provider', action: 'removeModelOption', id: item.id, option: $event })"
              @rename-option="emit('edit', { domain: 'provider', action: 'renameModelOption', id: item.id, from: $event.from, to: $event.to })"
              @select="emit('edit', { domain: 'provider', action: 'updateCustomModelField', id: item.id, field: 'model', value: $event })"
            />
          </div>
        </div>
        <ProviderCapabilitiesEditor
          :provider="item.provider"
          :settings="item"
          @update-capability="(field, value) => updateCustomCapability(item.id, field, value)"
        />
      </article>

      <article class="settings-group add-provider-card">
        <h4>添加服务商</h4>
        <div class="add-provider-grid">
          <button
            v-for="provider in addableProviders"
            :key="provider.id"
            class="add-button"
            type="button"
            @click="emit('edit', { domain: 'provider', action: 'addModel', provider: provider.id as AddableProviderId })"
          >
            <PhPlus :size="14" /> {{ provider.label }}
          </button>
        </div>
      </article>
    </div>

    <div
      v-if="pendingDeleteProvider"
      class="confirm-dialog-overlay"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="provider-delete-title"
      aria-describedby="provider-delete-description"
      @click.self="cancelRemoveProvider"
    >
      <article class="setting-card confirm-dialog">
        <div class="setting-card-head">
          <div>
            <h4 id="provider-delete-title">确认删除</h4>
            <p id="provider-delete-description">确认删除服务商「{{ pendingDeleteProvider.name }}」吗？</p>
          </div>
        </div>
        <div class="provider-head confirm-dialog-actions">
          <button class="ghost-action" type="button" @click="cancelRemoveProvider">取消</button>
          <button class="danger-text" type="button" @click="confirmRemoveProvider">确认删除</button>
        </div>
      </article>
    </div>
  </section>
</template>
