import { describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import { buildDefaultSettings } from '../constants/providers'
import type { ChatMessage, MessageAttachment } from '../types/chat'
import { messageMapping } from '../services/ai/messageMapping'
import { getTurnTools } from '../services/tools/toolRegistry'
import { createReplyLifecycle } from './chatAppReplyLifecycle'

describe('ReplyLifecycle', () => {
  it('updates the reply from an ordered fake stream and persists only initial and final states', async () => {
    const state = createState()
    const lifecycle = createReplyLifecycle({
      ...state,
      getAbortController: () => state.controller.value,
      messageMapping,
      notifyNewConversation: vi.fn(),
      openSettings: vi.fn(),
      providerStream: {
        async *stream() {
          yield { type: 'status' as const, status: '正在生成回答...' }
          yield { type: 'reasoning' as const, content: '先思考' }
          yield { type: 'content' as const, content: '再回答' }
        },
      },
      setAbortController: (controller) => { state.controller.value = controller },
      toolOrchestrator: { async *stream() { throw new Error('unexpected tool stream') } },
    })
    state.draftMessage.value = '你好'

    await lifecycle.send()

    expect(state.messages.value[1]).toMatchObject({
      content: '再回答', reasoningContent: '先思考', status: 'done',
    })
    expect(state.persistConversation).toHaveBeenCalledTimes(2)
  })

  it('使用可视卡片对比时直接复用上轮表格，不再请求模型生成 HTML', async () => {
    const state = createState()
    const stream = vi.fn(async function* () { throw new Error('不应重新请求') })
    const lifecycle = createReplyLifecycle({
      ...state,
      getAbortController: () => state.controller.value,
      messageMapping,
      notifyNewConversation: vi.fn(),
      openSettings: vi.fn(),
      providerStream: { stream },
      toolOrchestrator: { stream },
      setAbortController: controller => { state.controller.value = controller },
    })
    state.activeConversationId.value = 'tcp-udp'
    state.messages.value = [
      { id: 'q', role: 'user', createdAt: 1, status: 'done', content: '给我讲讲什么是udp什么是tcp，两者的差异' },
      { id: 'a', role: 'assistant', createdAt: 2, status: 'done', content: '两者都是传输层协议。\n\n|对比项|TCP|UDP|\n|---|---|---|\n|连接|面向连接|无连接|\n|可靠性|保证送达|不保证送达|' },
    ]
    state.draftMessage.value = '使用可视卡片对比'
    await lifecycle.send()
    expect(stream).not.toHaveBeenCalled()
    expect(state.messages.value.at(-1)).toMatchObject({ status: 'done', content: expect.stringContaining('```openui') })
    expect(state.messages.value.at(-1)?.content).toContain('不保证送达')
  })

  it('prepends the configured system prompt to provider messages', async () => {
    const state = createState()
    state.settings.value.systemPrompt = '言简意赅，避免大段回复'
    const providerStream = {
      stream: vi.fn(async function* () {
        yield { type: 'content' as const, content: '好的' }
      }),
    }
    const lifecycle = createReplyLifecycle({
      ...state,
      getAbortController: () => state.controller.value,
      messageMapping,
      notifyNewConversation: vi.fn(),
      openSettings: vi.fn(),
      providerStream,
      setAbortController: (controller) => { state.controller.value = controller },
      toolOrchestrator: { async *stream() { throw new Error('unexpected tool stream') } },
    })
    state.draftMessage.value = '你好'

    await lifecycle.send()

    expect(providerStream.stream).toHaveBeenCalledWith(expect.objectContaining({
      messages: [
        { content: expect.stringContaining('言简意赅，避免大段回复'), role: 'system' },
        { content: '你好', role: 'user' },
      ],
      thinkingLevel: 'high',
    }))
  })

  it('snapshots the system prompt when a reply starts', async () => {
    const state = createState()
    state.settings.value.systemPrompt = '第一次规则'
    let releaseStream: () => void = () => undefined
    let streamStarted = false
    const providerStream = {
      stream: vi.fn(async function* () {
        await new Promise<void>((resolve) => {
          streamStarted = true
          releaseStream = resolve
        })
        yield { type: 'content' as const, content: '好的' }
      }),
    }
    const lifecycle = createReplyLifecycle({
      ...state,
      getAbortController: () => state.controller.value,
      messageMapping,
      notifyNewConversation: vi.fn(),
      openSettings: vi.fn(),
      providerStream,
      setAbortController: (controller) => { state.controller.value = controller },
      toolOrchestrator: { async *stream() { throw new Error('unexpected tool stream') } },
    })
    state.draftMessage.value = '你好'

    const sending = lifecycle.send()
    await vi.waitFor(() => expect(streamStarted).toBe(true))
    state.settings.value.systemPrompt = '第二次规则'
    state.settings.value.deepseek.reasoningLevel = 'max'
    releaseStream()
    await sending

    expect(providerStream.stream).toHaveBeenCalledWith(expect.objectContaining({
      messages: [
        { content: expect.stringContaining('第一次规则'), role: 'system' },
        { content: '你好', role: 'user' },
      ],
      thinkingLevel: 'high',
    }))
  })

  it('uses the configured system prompt for retries', async () => {
    const state = createState()
    state.activeConversationId.value = 'conversation-1'
    state.messages.value = [
      { content: '你好', createdAt: 1, id: 'user-1', role: 'user', status: 'done' },
      { content: '旧回复', createdAt: 2, id: 'assistant-1', role: 'assistant', status: 'done' },
    ]
    state.settings.value.systemPrompt = '言简意赅，避免大段回复'
    const providerStream = {
      stream: vi.fn(async function* () {
        yield { type: 'content' as const, content: '新的回复' }
      }),
    }
    const lifecycle = createReplyLifecycle({
      ...state,
      getAbortController: () => state.controller.value,
      messageMapping,
      notifyNewConversation: vi.fn(),
      openSettings: vi.fn(),
      providerStream,
      setAbortController: (controller) => { state.controller.value = controller },
      toolOrchestrator: { async *stream() { throw new Error('unexpected tool stream') } },
    })

    await lifecycle.retry()

    expect(providerStream.stream).toHaveBeenCalledWith(expect.objectContaining({
      messages: [
        { content: expect.stringContaining('言简意赅，避免大段回复'), role: 'system' },
        { content: '你好', role: 'user' },
      ],
    }))
  })

  it('passes the system prompt into tool orchestration', async () => {
    const state = createState()
    state.settings.value.systemPrompt = '言简意赅，避免大段回复'
    state.settings.value.toolSettings.enabled = true
    const toolOrchestrator = {
      stream: vi.fn(async function* () {
        yield { type: 'content' as const, content: '已完成' }
      }),
    }
    const lifecycle = createReplyLifecycle({
      ...state,
      getAbortController: () => state.controller.value,
      messageMapping,
      notifyNewConversation: vi.fn(),
      openSettings: vi.fn(),
      providerStream: { async *stream() { throw new Error('unexpected provider stream') } },
      resolveTools: () => [stubTool('get_current_time')],
      setAbortController: (controller) => { state.controller.value = controller },
      toolOrchestrator,
    })
    state.draftMessage.value = '你好'

    await lifecycle.send()

    expect(toolOrchestrator.stream).toHaveBeenCalledWith(expect.objectContaining({
      messages: [
        { content: expect.stringContaining('言简意赅，避免大段回复'), role: 'system' },
        { content: '你好', role: 'user' },
      ],
    }))
  })

  it('passes attachments to the DeepSeek Flash vision model', async () => {
    const state = createState()
    state.settings.value.deepseek.model = 'deepseek-flash'
    const attachment: MessageAttachment = {
      dataUrl: 'data:image/png;base64,aW1hZ2U=',
      height: 10,
      id: 'image-vision-1',
      mimeType: 'image/png',
      name: 'screen.png',
      size: 10,
      type: 'image',
      width: 10,
    }
    state.pendingAttachments.value = [attachment]
    const providerStream = {
      stream: vi.fn(async function* () {
        yield { type: 'content' as const, content: '图片内容' }
      }),
    }
    const lifecycle = createReplyLifecycle({
      ...state,
      getAbortController: () => state.controller.value,
      messageMapping,
      notifyNewConversation: vi.fn(),
      openSettings: vi.fn(),
      providerStream,
      setAbortController: (controller) => { state.controller.value = controller },
      toolOrchestrator: { async *stream() { throw new Error('unexpected tool stream') } },
    })
    state.draftMessage.value = '请描述这张图'

    await lifecycle.send()

    expect(providerStream.stream).toHaveBeenCalledWith(expect.objectContaining({
      messages: [
        expect.objectContaining({ role: 'system' }),
        expect.objectContaining({ attachments: [attachment], content: '请描述这张图', role: 'user' }),
      ],
    }))
  })

  it('keeps non-visual attachments for local image tools but strips them from Provider messages', async () => {
    const state = createState()
    const attachment: MessageAttachment = {
      dataUrl: 'data:image/png;base64,aW1hZ2U=',
      height: 10,
      id: 'image-1',
      mimeType: 'image/png',
      name: 'screen.png',
      size: 10,
      type: 'image',
      width: 10,
    }
    state.pendingAttachments.value = [attachment]
    state.settings.value.deepseek.capabilities.imageInput = true
    state.settings.value.toolSettings.enabled = true
    state.settings.value.toolSettings.builtinTools.currentTime.enabled = false
    state.settings.value.toolSettings.builtinTools.tavilySearch.enabled = false
    state.settings.value.toolSettings.builtinTools.qwenImage.enabled = true
    state.settings.value.toolSettings.builtinTools.qwenImage.apiKey = 'qwen-key'
    const toolOrchestrator = {
      stream: vi.fn(async function* (_request: unknown) {
        yield { type: 'content' as const, content: '已完成' }
      }),
    }
    const lifecycle = createReplyLifecycle({
      ...state,
      getAbortController: () => state.controller.value,
      messageMapping,
      notifyNewConversation: vi.fn(),
      openSettings: vi.fn(),
      providerStream: { async *stream() { throw new Error('unexpected provider stream') } },
      resolveTools: getTurnTools,
      setAbortController: (controller) => { state.controller.value = controller },
      toolOrchestrator,
    })
    state.draftMessage.value = '请分析这张图'

    await lifecycle.send()

    const request = toolOrchestrator.stream.mock.calls[0]?.[0] as {
      messages: Array<{ attachments?: MessageAttachment[]; content: string }>
      toolContext?: { attachments?: MessageAttachment[] }
    } | undefined
    expect(request?.toolContext?.attachments).toEqual([attachment])
    expect(request?.messages.at(-1)?.attachments).toBeUndefined()
    expect(request?.messages.at(-1)?.content).toBe('请分析这张图')
  })

  it('does not expose Qwen tools when the current request has no image', async () => {
    const state = createState()
    state.settings.value.toolSettings.builtinTools.deepseekWeb = { enabled: false }
    state.settings.value.toolSettings.enabled = true
    state.settings.value.toolSettings.builtinTools.currentTime.enabled = false
    state.settings.value.toolSettings.builtinTools.tavilySearch.enabled = false
    state.settings.value.toolSettings.builtinTools.qwenImage.enabled = true
    state.settings.value.toolSettings.builtinTools.qwenImage.apiKey = 'qwen-key'
    const providerStream = {
      stream: vi.fn(async function* () {
        yield { type: 'content' as const, content: '普通回答' }
      }),
    }
    const toolOrchestrator = {
      stream: vi.fn(async function* () {
        yield { type: 'content' as const, content: '不应进入工具轮次' }
      }),
    }
    const lifecycle = createReplyLifecycle({
      ...state,
      getAbortController: () => state.controller.value,
      messageMapping,
      notifyNewConversation: vi.fn(),
      openSettings: vi.fn(),
      providerStream,
      resolveTools: getTurnTools,
      setAbortController: (controller) => { state.controller.value = controller },
      toolOrchestrator,
    })
    state.draftMessage.value = '你好'

    await lifecycle.send()

    expect(toolOrchestrator.stream).not.toHaveBeenCalled()
    expect(providerStream.stream).toHaveBeenCalledWith(expect.objectContaining({
      messages: [
        { content: expect.not.stringContaining('qwen_analyze_image'), role: 'system' },
        { content: '你好', role: 'user' },
      ],
    }))
  })

  it('does not request Provider data when initial persistence fails', async () => {
    const state = createState()
    state.persistConversation.mockRejectedValueOnce(new Error('存储失败'))
    const providerStream = { stream: vi.fn() }
    const lifecycle = createReplyLifecycle({
      ...state,
      getAbortController: () => state.controller.value,
      messageMapping,
      notifyNewConversation: vi.fn(),
      openSettings: vi.fn(),
      providerStream,
      setAbortController: (controller) => { state.controller.value = controller },
      toolOrchestrator: { async *stream() { throw new Error('unexpected tool stream') } },
    })
    state.draftMessage.value = '你好'

    await lifecycle.send()

    expect(providerStream.stream).not.toHaveBeenCalled()
    expect(state.messages.value[1]).toMatchObject({ content: '请求失败：存储失败', status: 'error' })
  })

  it('does not request Provider data after stop during initial persistence', async () => {
    const state = createState()
    let releasePersistence: () => void = () => undefined
    state.persistConversation.mockImplementationOnce(() => new Promise<undefined>((resolve) => {
      releasePersistence = () => resolve(undefined)
    }))
    const providerStream = { stream: vi.fn() }
    const lifecycle = createReplyLifecycle({
      ...state,
      getAbortController: () => state.controller.value,
      messageMapping,
      notifyNewConversation: vi.fn(),
      openSettings: vi.fn(),
      providerStream,
      setAbortController: (controller) => { state.controller.value = controller },
      toolOrchestrator: { async *stream() { throw new Error('unexpected tool stream') } },
    })
    state.draftMessage.value = '你好'

    const sending = lifecycle.send()
    await vi.waitFor(() => expect(state.controller.value).not.toBeNull())
    const stopping = lifecycle.stop()
    releasePersistence()
    await Promise.all([sending, stopping])

    expect(providerStream.stream).not.toHaveBeenCalled()
    expect(state.messages.value[1]).toMatchObject({ status: 'interrupted' })
  })
})

function createState() {
  const settings = buildDefaultSettings()
  return {
    activeConversationId: ref<string | null>(null),
    controller: ref<AbortController | null>(null),
    draftMessage: ref(''),
    interruptedResponseMessage: '本次响应已中断，请重新发送。',
    isSending: ref(false),
    lastError: ref<string | null>(null),
    messages: ref<ChatMessage[]>([]),
    pendingAttachments: ref<MessageAttachment[]>([]),
    persistConversation: vi.fn(async () => undefined),
    resolveTools: vi.fn(() => []),
    settings: ref({ ...settings, deepseek: { ...settings.deepseek, apiKey: 'sk-test' } }),
    stoppedResponseMessage: '已停止生成。',
  }
}

function stubTool(name: string) {
  return {
    definition: {
      function: { description: name, name, parameters: {} },
      type: 'function' as const,
    },
    execute: async () => ({ content: '' }),
  }
}
