<script setup lang="ts">
import { computed } from 'vue'
import { getSupportedProviderProtocols } from '../constants/providerCapabilities'
import type { ProviderId, ProviderProtocol, ProviderSettings } from '../types/chat'

const props = defineProps<{ provider: ProviderId; settings: ProviderSettings }>()
const emit = defineEmits<{ updateCapability: [field: 'protocol', value: ProviderProtocol] }>()
const protocols = computed(() => getSupportedProviderProtocols(props.provider))
</script>

<template>
  <div v-if="protocols.length > 1" class="segmented-control" role="group" aria-label="接口协议">
    <button v-for="protocol in protocols" :key="protocol" type="button"
      :class="{ active: settings.capabilities.protocol === protocol }"
      :aria-pressed="settings.capabilities.protocol === protocol"
      @click="emit('updateCapability', 'protocol', protocol)">
      {{ protocol === 'responses' ? 'Responses API' : 'Chat Completions' }}
    </button>
  </div>
</template>
