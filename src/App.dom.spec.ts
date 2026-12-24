import { mount } from '@vue/test-utils'
import { computed, defineComponent, h, ref } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const pluginEnterCallbacks: Array<() => void> = []
const pluginEnterSignal = ref(0)
const lastError = ref<string | null>(null)
const clearLastError = vi.fn(() => {
  lastError.value = null
})
const initialize = vi.fn().mockResolvedValue(undefined)

vi.mock('./composables/chatAppSettings', () => ({
  canActiveConversationSearchWeb: vi.fn(() => false),
  getModelConfigOptions: vi.fn(() => []),
}))

vi.mock('./composables/useMessageListAutoScroll', () => ({
  useMessageListAutoScroll: vi.fn(() => ({
    handleMessageListScroll: vi.fn(),
    handleMessageListWheel: vi.fn(),
    messageListRef: ref(null),
    scrollToBottom: vi.fn(),
    showScrollToBottomButton: ref(false),
  })),
}))

vi.mock('./composables/useChatApp', () => ({
  useChatApp: vi.fn(() => ({
    activeChatConfig: computed(() => ({ label: 'DeepSeek', model: 'deepseek-flash' })),
    thinkingLevel: computed(() => 'high'),
    thinkingOptions: computed(() => []),
    webSearch: ref(false),
    canSearch: computed(() => false),
    activeConversationId: ref<string | null>(null),
    applySettingsEdit: vi.fn(),
    addCustomModel: vi.fn(),
    addCustomModelOption: vi.fn(),
    addCustomTool: vi.fn(),
    addPendingImages: vi.fn(),
    canSendMessage: computed(() => false),
    closeSettings: vi.fn(),
    composerFocusPosition: ref<'start' | 'end'>('end'),
    conversations: ref([]),
    deleteConversation: vi.fn(),
    draftMessage: ref(''),
    environmentNotice: ref<string | null>(null),
    temporary: ref(false),
    canStartTemporary: ref(false),
    initialize,
    isBrowserMode: computed(() => false),
    isSavingSettings: ref(false),
    isSending: ref(false),
    quick: { active: false },
    historyImageNotice: ref(false),
    isSettingsOpen: ref(false),
    isSidebarCollapsed: ref(true),
    lastError,
    clearLastError,
    messages: ref([]),
    openSettings: vi.fn(),
    pendingAttachments: ref([]),
    pluginEnterSignal,
    recoverHistory: vi.fn(),
    recoveryStatus: ref({
      availableConversations: 0,
      availableMessages: 0,
      error: null,
      recoveredConversations: 0,
      recoveredMessages: 0,
      scanning: false,
    }),
    removeCustomModel: vi.fn(),
    removeCustomModelOption: vi.fn(),
    removeCustomTool: vi.fn(),
    removePendingAttachment: vi.fn(),
    renameCustomModelOption: vi.fn(),
    retryLastAssistantMessage: vi.fn(),
    retryableAssistantMessageId: computed(() => null),
    saveSettings: vi.fn(),
    settingsSaveError: ref<string | null>(null),
    usageStatistics: ref(null),
    usageStatisticsError: ref(null),
    selectModel: vi.fn(),
    selectConversation: vi.fn(),
    sendMessage: vi.fn(),
    settings: ref({
      quickEntries: { home: ['quick-translate'], utools: [] },
      activeConfigId: 'deepseek',
      customModels: [],
      deepseek: {
        apiKey: '',
        baseUrl: 'https://api.deepseek.com/',
        capabilities: {
          imageInput: false,
          nativeWebSearch: false,
          protocol: 'chat_completions',
          reasoning: true,
          toolCalling: true,
        },
        model: 'deepseek-flash',
        modelOptions: ['deepseek-flash'],
        reasoningLevel: 'high',
        temperature: 1,
      },
      fontSize: 'medium',
      theme: 'light',
      toolSettings: {
        builtinTools: {
          currentTime: {
            enabled: true,
          },
          tavilySearch: {
            apiKey: '',
            baseUrl: '',
            enabled: false,
          },
        },
        customTools: [],
        enabled: false,
      },
      utoolsSessionIdleTimeoutMinutes: 1,
      utoolsUploadMode: 'local-only',
    }),
    stopGenerating: vi.fn(),
    toggleSidebar: vi.fn(),
    updateActiveThinkingLevel: vi.fn(),
    updateBuiltinToolEnabled: vi.fn(),
    updateBuiltinToolTavilyApiKey: vi.fn(),
    updateBuiltinToolTavilyBaseUrl: vi.fn(),
    updateCustomModelCapability: vi.fn(),
    updateCustomModelField: vi.fn(),
    updateCustomToolField: vi.fn(),
    updateDeepseekField: vi.fn(),
    updateFontSize: vi.fn(),
    updateTheme: vi.fn(),
    updateToolEnabled: vi.fn(),
    updateUtoolsSessionIdleTimeoutMinutes: vi.fn(),
    updateUtoolsUploadMode: vi.fn(),
    startFreshConversation: vi.fn(),
  })),
}))

vi.mock('./components/ChatComposer.vue', () => ({
  default: defineComponent({
    props: {
      focusSignal: {
        required: false,
        type: Number,
      },
    },
    setup(props) {
      return () => h('div', {
        class: 'chat-composer-stub',
        'data-focus-signal': String(props.focusSignal ?? 0),
      })
    },
  }),
}))

vi.mock('./components/MessageBubble.vue', () => ({
  default: defineComponent({
    setup() {
      return () => h('div')
    },
  }),
}))

vi.mock('./components/ModelPicker.vue', () => ({
  default: defineComponent({
    setup() {
      return () => h('div')
    },
  }),
}))

vi.mock('./components/SettingsPanel.vue', () => ({
  default: defineComponent({
    setup() {
      return () => h('div')
    },
  }),
}))

vi.mock('./components/SidebarPanel.vue', () => ({
  default: defineComponent({
    setup() {
      return () => h('div')
    },
  }),
}))

import App from './App.vue'

describe('App', () => {
  beforeEach(() => {
    initialize.mockClear()
    clearLastError.mockClear()
    lastError.value = null
    pluginEnterCallbacks.length = 0
    pluginEnterSignal.value = 0
    Object.defineProperty(window, 'utools', {
      configurable: true,
      value: {
        onPluginEnter: vi.fn((callback: () => void) => {
          pluginEnterCallbacks.push(callback)
        }),
      },
    })
  })

  afterEach(() => {
    delete window.utools
  })

  it('初始化遇到未预期错误仍保留设置和输入区，并展示真实错误', async () => {
    initialize.mockRejectedValueOnce(new Error('宿主异常'))
    const wrapper = mount(App)
    await vi.waitFor(() => expect(wrapper.get('[role="alert"]').text()).toContain('宿主异常'))
    expect(wrapper.get('[title="全局设置"]').isVisible()).toBe(true)
    expect(wrapper.get('.chat-composer-stub').isVisible()).toBe(true)
  })

  it('dismisses the visible error banner', async () => {
    lastError.value = '请求失败'
    const wrapper = mount(App)

    expect(wrapper.get('.error-banner').text()).toContain('请求失败')
    await wrapper.get('.error-banner-close').trigger('click')

    expect(clearLastError).toHaveBeenCalledTimes(1)
    expect(wrapper.find('.error-banner').exists()).toBe(false)
  })

  it('requests composer focus on mount and every plugin re-entry', async () => {
    const wrapper = mount(App)
    await vi.waitFor(() => {
      expect(initialize).toHaveBeenCalledTimes(1)
    })
    await vi.waitFor(() => {
      expect(wrapper.get('.chat-composer-stub').attributes('data-focus-signal')).toBe('1')
    })

    pluginEnterSignal.value += 1
    await vi.waitFor(() => {
      expect(wrapper.get('.chat-composer-stub').attributes('data-focus-signal')).toBe('2')
    })
  })

  it('does not overwrite the chat lifecycle plugin-enter handler', async () => {
    let latestPluginEnterCallback: (() => void) | undefined
    const restoreSessionOnEnter = vi.fn()

    initialize.mockImplementationOnce(async () => {
      window.utools?.onPluginEnter(() => {
        restoreSessionOnEnter()
      })
    })

    Object.defineProperty(window, 'utools', {
      configurable: true,
      value: {
        onPluginEnter: vi.fn((callback: () => void) => {
          latestPluginEnterCallback = callback
        }),
      },
    })

    const wrapper = mount(App)
    await vi.waitFor(() => {
      expect(initialize).toHaveBeenCalledTimes(1)
    })

    latestPluginEnterCallback?.()
    await wrapper.vm.$nextTick()

    expect(restoreSessionOnEnter).toHaveBeenCalledTimes(1)
  })
})
