import type { QuickEntries } from '../constants/quickTasks'

export type ChatRole = 'user' | 'assistant' | 'system'
export type MessageStatus = 'done' | 'streaming' | 'error' | 'interrupted'
export type FontSizeMode = 'medium' | 'large' | 'x-large'
export type ThemeMode = 'light' | 'dark'
export type ProviderId = 'deepseek' | 'openai' | 'minimax' | 'kimi' | 'custom'
export type AddableProviderId = Exclude<ProviderId, 'deepseek'>
export type ProviderProtocol = 'chat_completions' | 'responses'
export type ThinkingLevel = 'off' | 'low' | 'medium' | 'high' | 'max'
export type UtoolsUploadMode = 'local-only' | 'settings-only' | 'all-data'

export interface MemorySettings {
  enabled: boolean
  observeEveryTurns: number
}

export type ToolTraceStatus = 'planned' | 'running' | 'succeeded' | 'failed' | 'stopped'
// Legacy timeout codes remain readable for persisted traces; runtime no longer emits them.
export type ToolTraceErrorCode =
  | 'tool_args_parse'
  | 'tool_config'
  | 'tool_duplicate_call'
  | 'tool_execute_timeout'
  | 'tool_execute_failure'
  | 'tool_unknown'
  | 'provider_round_timeout'
  | 'provider_round_failure'
  | 'tool_orchestrator_timeout'
  | 'tool_protocol'
export type ProcessTimelineItemType = 'reasoning' | 'tool'
export type ProcessTimelineItemStatus = 'running' | 'done' | 'error' | 'stopped'

export interface ProcessTimelineItem {
  id: string
  type: ProcessTimelineItemType
  text: string
  status: ProcessTimelineItemStatus
  round: number
  durationMs?: number
}

export interface ToolTraceRecord {
  id: string
  round: number
  toolName: string
  argsSummary: string
  status: ToolTraceStatus
  startedAtMs?: number
  finishedAtMs?: number
  durationMs?: number
  resultSummary?: string
  resultSize?: number
  errorCode?: ToolTraceErrorCode
  errorMessage?: string
}

export interface ImageAttachment {
  id: string
  type: 'image'
  name: string
  mimeType: string
  size: number
  width: number
  height: number
  dataUrl: string
}

export type MessageAttachment = ImageAttachment

export type ReplySource = Pick<ActiveProviderSettings, 'configId' | 'provider' | 'label' | 'model'> & {
  origin: string
  protocol: ProviderProtocol
}

export interface ChatMessage {
  source?: ReplySource
  id: string
  role: ChatRole
  content: string
  attachments?: MessageAttachment[]
  processTimeline?: ProcessTimelineItem[]
  reasoningContent?: string
  toolTraces?: ToolTraceRecord[]
  streamingStatus?: string
  createdAt: number
  status: MessageStatus
}

export interface BaseDoc {
  _id: string
  _rev?: string
}

export interface ProviderSettings {
  apiKey: string
  baseUrl: string
  capabilities: ProviderCapabilities
  model: string
  modelOptions: string[]
  reasoningLevel: ThinkingLevel
  temperature: number
}

export interface ProviderCapabilities {
  imageInput: boolean
  nativeWebSearch: boolean
  protocol: ProviderProtocol
  reasoning: boolean
  toolCalling: boolean
}

export interface AddedModelConfig extends ProviderSettings {
  id: string
  name: string
  provider: AddableProviderId
}

export interface ToolHeader {
  key: string
  value: string
}

export interface BuiltinCurrentTimeToolSettings {
  enabled: boolean
}

export interface BuiltinTavilySearchToolSettings {
  enabled: boolean
  apiKey: string
  baseUrl: string
}

export interface BuiltinQwenImageToolSettings {
  enabled: boolean
  apiKey: string
  baseUrl: string
  model: string
}

export interface BuiltinToolSettings {
  deepseekWeb?: { enabled: boolean }
  currentTime: BuiltinCurrentTimeToolSettings
  tavilySearch: BuiltinTavilySearchToolSettings
  qwenImage: BuiltinQwenImageToolSettings
}

export interface CustomToolSettings {
  id: string
  name: string
  description: string
  enabled: boolean
  url: string
  method: 'GET' | 'POST'
  headers: ToolHeader[]
}

export interface ToolSettings {
  enabled: boolean
  builtinTools: BuiltinToolSettings
  customTools: CustomToolSettings[]
}

export interface SettingsDoc extends BaseDoc {
  quickEntries?: QuickEntries
  type: 'settings'
  activeConfigId: string
  deepseek: ProviderSettings
  customModels: AddedModelConfig[]
  fontSize: FontSizeMode
  systemPrompt: string
  theme: ThemeMode
  toolSettings: ToolSettings
  memory: MemorySettings
  utoolsSessionIdleTimeoutMinutes: number
  utoolsUploadMode: UtoolsUploadMode
}

export interface SessionDoc extends BaseDoc {
  type: 'session'
  currentConversationId: string | null
  lastOutAt: number | null
  updatedAt?: number
}

export interface ConversationDoc extends BaseDoc {
  type: 'conversation'
  id: string
  configId?: string
  title: string
  createdAt: number
  updatedAt: number
  messages: ChatMessage[]
}

export interface SettingsForm {
  quickEntries: QuickEntries
  activeConfigId: string
  deepseek: ProviderSettings
  customModels: AddedModelConfig[]
  fontSize: FontSizeMode
  systemPrompt: string
  theme: ThemeMode
  toolSettings: ToolSettings
  memory: MemorySettings
  utoolsSessionIdleTimeoutMinutes: number
  utoolsUploadMode: UtoolsUploadMode
}

export interface ActiveProviderSettings extends ProviderSettings {
  configId: string
  label: string
  provider: ProviderId
}

export interface ModelConfigOption {
  badge: string
  detail: string
  label: string
  shortLabel: string
  value: string
}
