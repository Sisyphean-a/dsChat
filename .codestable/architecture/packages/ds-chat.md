# ds-chat

scope: package:ds-chat

## 职责与公开边界

这是一个 Vue 3 + Vite 的 uTools 本地 AI 对话插件。它负责：展示和维护对话、维护本地模型配置、将统一消息转换为 Provider 请求、逐步展示回复，以及在已启用且受支持时编排内置工具。

对外入口只有两类：

- uTools：`plugin.json` 定义 `dist/index.html` 入口、插件指令和开发态地址；`src/services/utools.ts` 是对 uTools 数据库和生命周期的隔离层。
- 构建产物：`npm run build:offline` 重新构建 `dist/`，再由 `scripts/prepare-offline-package.mjs` 全量重建 `package/`，不保留旧 chunk。打包目录包含本次构建、根目录 `logo.png`、`preload/` 和脱离开发态配置的 `plugin.json`。uTools 7.8 要求 `.js` 入口并用 CommonJS 加载，开发和离线清单均指向 `preload/preload.js`，必须保留同目录声明 `commonjs` 的 `package.json`，避免继承仓库根的 ESM 类型。
- uTools 发布包不得在运行时从网络加载可执行脚本。`src/services/messageAttachments.ts` 从包内脚本生成图片压缩 Worker 所需的 Blob URL；`vite.config.ts` 移除压缩库在主线程入口和内联脚本里的远程默认地址。仅安装 npm 依赖并不能消除库的运行时 CDN 加载。

应用内部的组合根是 `src/App.vue` → `src/composables/useChatApp.ts`。组件不能直接调用 Provider 或存储服务；它们通过 `useChatApp` 暴露的状态和动作工作。

## 结构

```text
src/
├── App.vue                       组合界面、消息列表自动滚动和设置面板
├── components/                   纯展示与用户输入组件
├── composables/                  应用状态、回合计划、宿主生命周期、会话持久化与设置规范化
├── constants/                    默认配置、Provider/模型画像、能力和存储策略
├── services/
│   ├── ai/                       HTTP、协议适配、SSE、流式/非流式请求、工具编排
│   ├── tools/                    当前时间、Tavily、DeepSeek 网页工具、工具注册表与本回合工具解析
│   ├── utools.ts                 本地/远端文档的选择与同步策略
│   └── *.ts                      Markdown、主题、附件、链接等独立服务
├── types/                        聊天和 uTools 边界类型
└── utils/                        无副作用的数据构造、排序和小型状态判断
```

### UI 与应用状态

`App.vue` 组装 `SidebarPanel`、`MessageBubble`、`ChatComposer`、统一的 `ChatModelPicker`、`QuickTaskPanel` 和 `SettingsPanel`。`useChatApp.ts` 持有响应式状态，负责初始化、当前会话切换及设置动作的接线；uTools 进入/退出由 `utoolsHostLifecycle.ts` 接管。

- 主界面是嵌入 uTools 的小窗工作区；视觉调整以紧凑、专注和快速提问为准，不按独立全屏网页或营销页扩张内容与留白。
- uTools 的划词入口 `ask-ds` 使用 `over` 命令；进入参数中的选中文本只会填入草稿第二行起的三反引号代码块，首行留给用户补充问题，光标定位在首行，绝不自动发送。
- 正式对话与快捷面板复用 `modelSelection.ts` 和 Provider 流。正式回合由 `chatAppReplyLifecycle.ts` 记录来源，`chatAppTurnPlan.ts` 按目标模型筛选上下文；切换与确认规则见[会话与持久化](../../requirements/CONTEXT.md#会话与持久化)。
- `plugin.json` 仅声明静态主入口和“问问 ds”。`services/quickFeatures.ts` 在首次打开插件及保存设置后按 `quickEntries.utools` 增删动态功能；静态声明的入口无法通过 `removeFeature` 移除。
- `useQuickTask.ts` 处理 `quick-translate`、`quick-polish`、`quick-summary`、`quick-explain` 的临时输入、流式结果和中止。快捷翻译含汉字且不含假名或谚文时默认译成英语，否则译成简体中文；手选目标语言优先，清空输入或重新打开后恢复自动选择。只对独立的下划线、连字符或驼峰标识符拆词译意，保留选文和转入会话的原文；句中代码及占位符不拆。快捷任务不走自动标题或工具链路；显式转入时才复用会话持久化，不重复请求。
- 普通对话由首个用户消息创建会话；标题先使用默认值，随后由独立的非流式请求异步更新。
- `useMessageListAutoScroll.ts` 用显式状态机处理用户上滚后的自动滚动锁定；不要在组件中临时滚动到底部。
- 回答策略：`systemPrompt.ts` 以随手查询为主，默认直接给出答案或成品，普通对话用 Markdown，不随模型分级或常驻组件示例。图片和工具指引按本轮能力注入；明确要求绘图、可视化或纯展示重排时才补充精简 OpenUI 示例，不为判断意图追加请求。`useQuickTask.ts` 独立生成纯文本指令，便于整段复制，转入对话时不混入内部指引。
- 正式对话在 Markdown 正文中混排 `openui` 围栏。成品、修改稿和字段仅在整块闭合并通过校验后允许用户点击复制。`markdownVisuals.ts` 将简单表格和带标题的有序步骤映射为结构化组件。对比表左上角确为空白时，展示层用“项目”标注行名列；其他表头缺失或含链接、代码时保留原表。至少两项且每项均为「加粗字段名：纯文本值」的无序列表在内容完整后转为可复制字段，支持只复制值。普通补充列表、链接、代码和复杂嵌套保留 Markdown，不为提高触发率强行卡片化。`components/openui/displayLayout.ts` 按语义组织展示：仅合并同序同名的连续对比列，行情与普通指标分开，明确涨跌单位后才解释百分数。OpenUI 是文本格式而非工具；`chatAppTurnPlan.ts` 对有上一条回答、无附件且仅要求改为卡片等形式的明确追问不声明本地工具，避免把排版误发成函数调用，涉及新信息的请求仍按原规则处理。`streamingMarkdownSegments.ts` 分段后由 `components/openui/` 按需增量解析，预览已可用的静态内容，闭合时严格校验整块；未闭合或无效时原文可查。不执行模型动作、查询或脚本，仍保存原始文本。
- 推理只在消息的「过程」面板展示：推理条目保存完整推理文本，不得压缩成摘要或截断；展开态按内容自然展开（`process-panel` 用 `grid-template-rows` 动画），不加固定高度上限或内部滚动。工具条目仍只展示阶段状态、工具名和结果条数这类摘要文本（`toolTimelineNarration.ts`），不展示原始参数与工具结果原文。
- 设置面板的各领域子页面只发结构化 `SettingsEdit`；`SettingsPanel.vue` 统一转发一个 `edit` 事件，`useChatApp.ts` 只暴露 `applySettingsEdit`，设置动作模块负责按领域分发，避免字段级事件穿过组合根。

### 会话与持久化

`ChatMessage` 是展示和持久化的统一消息；它可带附件、推理内容、流式状态、工具轨迹和过程时间线。`ConversationDoc` 保存消息、标题、创建/更新时间和当时的 Provider 配置 ID。`chatAppConversationPersistence.ts` 对每个会话串行写入，避免回复结束、标题生成和删除之间的覆盖。

正常模式由 `services/utools.ts` 先保存本地副本。[临时模式](../../requirements/CONTEXT.md#会话与持久化)由 `useChatApp.ts` 隔离到当前实例的会话列表，跳过持久化、用量记录、自动标题、模型目录缓存和宿主快捷入口同步，不改变原上传策略。

- 浏览器预览只读写 `localStorage`。uTools 中 `services/localDocStorage.ts` 经 `preload/preload.js` 按 ID 原子替换文档；`dsChatDocuments` 未注入时明确报错，不改用页面存储。uTools 7.8 使用 `getPath('userData')/ds-chat-local/documents/`；支持 `getPluginLocalDataPath()` 时优先使用其已有的 `documents/`，尚未建立时沿用仍可定位的旧文档目录，否则新建插件专属目录。两套目录不合并，不因读写失败切库。
- 文件缺失时才迁移仍可读的 `dsChat/doc/` 旧记录，回读一致后移除旧键；文件读写错误不可当作空库。
- `useChatApp.ts` 分开处理设置、历史和上次会话恢复记录，错误在主界面内提示。设置未读时只展示可读的本地历史，阻止配置覆盖、正式对话写入和历史导入；快捷模型偏好未读时不自动执行划词任务，允许手动确认模型后运行。
- 只有历史展示可通过 `loadConversations` 的 `onIncomplete` 接收不完整结果，已读历史仅供查看，不据此恢复、同步或清理；设置正常时可另开新对话。上传模式切换仍须完整读取。正式消息须先保存在本机；其后云同步或恢复记录失败单独提示，不阻止请求。未读到恢复记录时不覆盖它。
- uTools 的 `local-only` 不上传任何内容；`settings-only` 只同步设置；`all-data` 同步设置、会话和恢复用 session。
- 设置本地缺失时才从远端恢复并回写本地；切出 `all-data` 时清理远端会话和 session。

`utoolsHostLifecycle.ts` 只在 uTools 环境注册宿主回调：初始化完成前收到的进入事件先缓存、就绪后补发；进入时恢复上次会话，并把 `ask-ds` 划词写成草稿代码块（`utils/askDsPayload.ts`）；离开时中断进行中的回复并记录离开时间。再次进入时仅在“对话”设置的会话恢复时长内恢复上次会话，超时后从新会话开始。

“对话”设置仅在有可补回会话或出错时显示恢复入口；扫描失败后的重试只重新检查，确认后才导入。恢复历史记录是只读导入：`services/conversationRecovery.ts` 把 uTools 数据库中的 `conversation/*` 与本地按会话 id、消息 id 取并集，只写本地副本，不改变上传模式、不写远端；已有消息以本地为准，仅当本地还是流式而远端是终态时采用远端，即便消息总数不变也要计入恢复并落盘。它不能找回已不可读且未同步的旧页面数据。

### 使用统计

`services/usageStatistics.ts` 解析 DeepSeek usage、校验累计文档并串行写入 `localDocStorage`，不经过云同步服务。`providerStream.ts` 与 `providerCompletion.ts` 每次请求结束通知用量，工具轮继续消费尾部 usage；`toolExecution.ts` 在实际执行前通知工具名。`useChatApp.ts` 接线到统计存储，将状态与错误传给设置统计页。统计口径见[本机使用统计](../../requirements/CONTEXT.md#本机使用统计)。

### 设置与 Provider

`SettingsForm` 由 `chatAppSettings.ts` 规范化，旧持久化形状通过 `settingsDocMigration.ts` 迁移。全局系统提示词属于设置，不从属于单一 Provider。DeepSeek 是内置默认配置；OpenAI、Kimi、MiniMax 与 custom 作为可添加配置。每份 Provider 设置都包含模型、地址、密钥、温度、思考等级和协议。多协议用分段按钮切换，单协议不显示选项；不再展示逐项能力开关。

模型目录与能力分离。打开“管理模型”时，`useModelCatalog.ts` 读取本机缓存，缺失或达到 24 小时才请求 `services/modelCatalog.ts` 的 OpenAI 兼容列表，也可手动刷新。目录请求未填密钥时匿名发送（不带认证头或 Cookie），有密钥时使用 Bearer；公开目录不代表账号调用权限。编辑地址或密钥立即取消旧请求并隔离结果，重新打开管理时按新配置加载，不能在输入过程中发送凭据。不可用的目录不阻止手动添加，刷新失败保留同一连接的上次成功结果。`modelSelection.ts` 只使用已启用模型与当前选择，不把整个目录同步到设置。

内置推荐与能力事实集中在 `constants/providerProfiles.ts`；仅新增模型 ID 无需改动档案，新增特殊能力或协议时同步适配器与测试：

- `constants/providerProfiles.ts`：Provider 可选协议、能力默认值、图片输入策略、温度范围、模型能力表（精确型号、前缀族）与模型别名、思考档案（可选等级、请求形状）。
- `constants/providers.ts`：Provider 展示信息（名称、文档、占位符、默认 Base URL）与设置草稿；仅 DeepSeek 从画像生成预置模型；其他服务商新增时不选中或启用任何模型，保存和重载不补预设。
- `constants/providerCapabilities.ts`：能力归一化、协议互斥校正（切换协议时关闭不可用能力）、图片/联网/工具支持判断。
- `constants/thinking.ts`：已知模型遵循画像，未收录模型按协议提供低、标准、高；自动不发送思考参数。
- `services/ai/providerAdapter.ts`：按 `chat_completions` 或 `responses` 选择适配器。

模型 ID 解析忽略大小写并先按别名归一到当前模型；别名只影响能力与参数解析，不改写已保存的模型 ID。

详见 [ADR-0001](../../requirements/adrs/0001-provider-protocol-and-tool-boundaries.md)。

### 回复、Provider 与工具

- `chatAppReplyLifecycle.ts` 是发送、重试、停止和中断的唯一回复生命周期；先持久化占位助手消息，再消费事件，最后写入终态。停止通过同一个 `AbortController` 传播到网络或工具调用；失败不会伪装为成功。
- `chatAppTurnPlan.ts` 在每次请求开始时消费已解析工具，形成本回合的附件去向、Provider 消息、系统提示词和编排判断；生命周期只消费计划。`AiTool` 通过元数据声明图片附件要求，不再用工具名称前缀承载路由规则。
- 时效性网页搜索依靠工具说明要求模型先调用 `get_current_time`，再用时间结果构造搜索条件；普通问题不调用时间工具，也不引入时间信息。

- `providerStream.ts`：负责 HTTP 状态、SSE 缓冲、协议错误和空结果判断，不理解会话 UI。
- `providerCompletion.ts`：只用于非流式标题生成。
- `providerAdapters/chatCompletionsAdapter.ts`：处理兼容 Chat Completions 的文本、推理、图片和函数工具调用；请求地址和图片附件在序列化边界再次校验。
- `providerAdapters/openAiResponsesAdapter.ts`：处理 Responses 事件和 OpenAI 原生 `web_search` 状态；它不参与本地工具轮次，且复用 HTTPS endpoint 与图片附件校验。
- `toolOrchestrator.ts`：只执行工具轮次——接收本回合工具与执行上下文，创建多轮上下文，追加 assistant tool-call 与 tool result 消息，把单次工具执行失败作为工具结果交回模型继续本轮，阻止重复调用，并让最终回答缺失显式失败；不再解析工具配置。
- `services/ai/systemPrompt.ts`：在每次回复启动时根据原生联网、直接图片输入、当前工具定义和当前附件动态组装默认系统提示词，再追加用户自定义规则。
- `services/conversationTitle.ts`：标题请求只使用首条用户文字和“是否带图片”提示，不把图片 Data URL 发给标题模型；模型返回请求补充内容等非标题文本时回退到用户问题或“图片分析”。
- `services/tools/toolRegistry.ts`：登记 `get_current_time`、`tavily_search`、`deepseek_search`、`deepseek_fetch` 以及三个受控阿里云 Qwen 图片工具，并用 `getTurnTools` 解析本回合可用工具（凭据校验加按附件元数据筛选图片工具）。Qwen 工具只接收模型给出的 `attachment_id` 和任务参数，由运行时从当前附件解析图片，不接受模型提供的 URL、路径或 Base64；它们仅在支持本地 Chat Completions 工具轮次的配置中启用。`customTools` 是预留数据形状，设置规范化会清空它；执行引擎仍会拒绝任何非空且启用的自定义工具，因为没有执行实现。

DeepSeek 网页工具的密钥复用、搜索优先级及官方接口边界见[回复与工具](../../requirements/CONTEXT.md#回复与工具)。`chatAppRequestPreparation.ts` 将所需密钥加入运行时工具快照，持久化设置只增加启用状态；`deepseekWebTools.ts` 集中负责参数、HTTP 和结果校验，继续复用现有停止、轨迹和失败回传机制。

## 关键不变量

- Provider 请求、流式事件和工具执行必须分别位于 `services/ai/` 与 `services/tools/`；UI 与 composable 不得拼接协议请求。
- 厂商特殊参数、可选协议和已知模型限制由 `constants/providerProfiles.ts` 声明；未知模型用协议通用能力，不按名称猜测。
- 本回合工具只由 `services/tools/toolRegistry.ts` 的 `getTurnTools` 解析；`toolOrchestrator` 只执行传入的工具与执行上下文。
- 回复请求的附件筛选和图片能力描述必须读取 `AiTool` 元数据；工具名称（包括 `qwen_` 名称）只作为模型协议标识，不得用于路由或执行策略判断。
- 标题生成不得把图片 Data URL 或图片附件直接交给文本标题模型；图片问题优先从用户文字生成标题，标题模型输出拒答或请求补充内容时必须回退为稳定的本地标题。
- 回复启动时快照 Provider 配置、思考等级、工具设置与全局系统提示词；后续编辑设置不能改变正在进行的回复。动态提示词不得暴露图片 Data URL 或其他内部附件内容。
- `useChatApp.ts` 按会话和模型维护临时联网选择，搜索可用时默认开启，切换会话或模型后按可用性重置。关闭时剔除 DeepSeek 搜索和 Tavily，保留已授权的非搜索工具。Responses 不运行本地工具；仅在开启联网后由 `chatAppRequestPreparation.ts` 将原生联网标记写入本次请求快照，不读取旧配置中的联网开关。
- 所有 Provider、Tavily 和阿里云 Qwen 外部服务地址必须使用 HTTPS，且不得在 URL 中携带用户名或密码；Qwen 图片工具基础地址可填写至 `/compatible-mode/v1`，运行时自动追加 `/chat/completions`，也兼容完整 endpoint；图片 Data URL 在 Qwen 工具和 Provider 序列化边界都要校验类型、Base64 格式和大小。
- 当前 Provider 不支持直接图片输入时，Provider 消息必须剥离图片附件；若当前回合提供了阿里云 Qwen 图片工具，则优先走 Qwen 工具轮次并始终剥离 Provider 图片附件，原始附件仅通过工具执行上下文保留。Qwen 请求使用 HTTPS、非流式 `qwen3-vl-flash` 视觉接口；工具执行遵循统一中止信号，用户可通过停止结束本轮，执行失败按统一工具失败规则作为工具结果回传模型。
- 本地工具调用按照单轮顺序执行；单次工具执行失败（外部服务、传输错误或工具自身参数校验失败）不终止本轮，失败原因作为工具结果回传模型并保留失败轨迹；模型给出的工具参数无法解析、同一签名重复出现、未知工具或空最终回答均应显式失败。
- 仅最终文本回答是成功回复；工具或推理阶段本身不是成功结果。

## 验证

- 快速逻辑：`npm test`
- 组件和 Markdown DOM：`npm run test:dom`
- 离线打包脚本：`npm run test:packaging`
- 类型、全部测试与构建：`npm run check`
