import type { ActiveProviderSettings, ChatMessage, MessageAttachment } from '../types/chat'
import type { ToolSettings } from '../services/ai/toolTypes'
import {
  providerSupportsImageInput,
  providerSupportsNativeWebSearch,
  providerSupportsToolCalling,
} from '../constants/providerCapabilities'
import type { MessageMapping } from '../services/ai/messageMapping'
import type { ProviderConversationMessage } from '../services/ai/providerAdapter'
import { buildSystemPrompt } from '../services/ai/systemPrompt'
import { markdownVisuals } from '../services/markdownVisuals'
import type { AiTool } from '../services/ai/toolTypes'
import { replySource, sameDestination } from './modelSelection'
import { buildRequestMessages } from './chatAppRetry'

export interface TurnPlanRequest {
  settings: ActiveProviderSettings
  systemPrompt: string
  memorySection?: string
  thinkingLevel: ActiveProviderSettings['reasoningLevel']
  toolSettings: ToolSettings
}

export interface TurnPlan {
  localPresentation?: string
  attachments: MessageAttachment[]
  directImageInput: boolean
  messages: ProviderConversationMessage[]
  tools: AiTool[]
  useToolOrchestrator: boolean
}

export type TurnToolResolver = (toolSettings: ToolSettings, attachments: MessageAttachment[]) => AiTool[]

/**
 * Flow: 由本回合消息取出附件 → 解析可用工具 → 决定图片直达还是交给图片工具 → 组装 Provider 消息与系统提示词。
 * Rule: 工具只在本回合附件确定后解析；Provider 不支持本地工具调用时不解析任何工具。
 * Guarantee: 图片去向与工具列表来自同一份判断，系统提示词与请求内容不会互相矛盾。
 */
export function createTurnPlan(options: {
  messageMapping: MessageMapping
  messages: ChatMessage[]
  request: TurnPlanRequest
  resolveTools: TurnToolResolver
}): TurnPlan {
  const requestMessages = buildRequestMessages(options.messages.slice(0, -1))
  const target = replySource(options.request.settings)
  for (const message of requestMessages) {
    const source = message.source
    if (!source || !sameDestination(source, target) || source.model !== target.model
      || source.protocol !== target.protocol) {
      delete message.reasoningContent
    }
  }
  const current = requestMessages.at(-1)
  const attachments = current?.attachments ?? []
  // 仅重排上一条回答时不声明本地函数，避免模型把展示语法误发为工具调用。
  const previous = requestMessages.at(-2)
  const input = current?.content.trim() ?? ''
  const format = input.match(/^(?:请)?(?:把(?:以上|上面|上一条)(?:内容|回答)?)?(?:使用|用|改成|换成|改用|做成)(可视化?卡片|可视化|对比卡片|卡片|图表|柱状图|折线图|饼图|时间线|OpenUI)(?:展示|呈现|对比|比较|梳理)?(?:一下)?[。！!]?$/i)?.[1]
  const presentationOnly = !attachments.length && previous?.role === 'assistant' && Boolean(format)
  const localPresentation = presentationOnly && /卡片|可视化/.test(format ?? '')
    ? markdownVisuals(previous.content.replace(/\r\n?/g, '\n'), true).map(block => `\`\`\`openui\n${block.code}\n\`\`\``).join('\n\n')
    : undefined
  const localToolsAvailable = options.request.toolSettings.enabled && !presentationOnly
    && providerSupportsToolCalling(options.request.settings)
  const tools = localToolsAvailable
    ? options.resolveTools(options.request.toolSettings, attachments)
    : []
  const directImageInput = providerSupportsImageInput(options.request.settings)
    && !tools.some((tool) => tool.requiresImageAttachment)
  const providerMessages = options.messageMapping.toProviderConversationMessages(requestMessages)
  const messages = prependSystemPrompt(
    stripUnsupportedImageAttachments(providerMessages, directImageInput),
    buildSystemPrompt({
      attachments,
      customPrompt: options.request.systemPrompt,
      presentationOnly,
      visualRequested: /(?:用|做成|画|绘制|生成)(?:一[张个幅])?\s*(?:可视化卡片|对比卡片|图表|柱状图|折线图|饼图|时间线|OpenUI)/i.test(input),
      directImageInput,
      imageToolAvailable: tools.some((tool) => tool.requiresImageAttachment),
      memorySection: options.request.memorySection,
      nativeWebSearch: providerSupportsNativeWebSearch(options.request.settings),
      tools: tools.map((tool) => tool.definition),
    }),
  )

  if (options.request.toolSettings.enabled
    && !providerSupportsToolCalling(options.request.settings)
    && !providerSupportsNativeWebSearch(options.request.settings)) {
    throw new Error(`${options.request.settings.label} 当前配置暂不支持工具调用。`)
  }

  return {
    localPresentation,
    attachments,
    directImageInput,
    messages,
    tools,
    useToolOrchestrator: localToolsAvailable && tools.length > 0,
  }
}

function stripUnsupportedImageAttachments(
  messages: ProviderConversationMessage[],
  supportsImageInput: boolean,
): ProviderConversationMessage[] {
  if (supportsImageInput) {
    return messages
  }

  return messages.map((message) => ({
    ...message,
    attachments: undefined,
  }))
}

function prependSystemPrompt(
  messages: ProviderConversationMessage[],
  systemPrompt: string,
): ProviderConversationMessage[] {
  if (!systemPrompt.trim()) {
    return messages
  }

  return [{ content: systemPrompt, role: 'system' }, ...messages]
}
