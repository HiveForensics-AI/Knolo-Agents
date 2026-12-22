// The built-in plugins' titles and descriptions in Simplified Chinese, by plugin name (their `plugin.json`s' English otherwise).

import type { PluginTextsEntry } from "@knolo/roam/v1/web";

/** Every built-in plugin's Simplified Chinese title and description. */
export const pluginTexts: PluginTextsEntry = {
	locale: "zh-Hans",
	plugins: {
		"knolo.agent-to-agent": {
			title: "Agent 间通信",
			description:
				"会话的主 Agent 向其网络中其他会话的 Agent 发送消息、提问或让其停止，并回复向它发来消息的 Agent。",
		},
		"knolo.auth": {
			title: "登录方式",
			description: "与外部服务的登录流程：登录尝试及其表单，以及在 Knolo 自己的回调网址上接收的浏览器跳转。",
		},
		"knolo.backup": {
			title: "备份",
			description: "备份目标、上传和恢复，以及恢复时在恢复后的 Knolo 上额外保留的内容。",
		},
		"knolo.canvas": {
			title: "画布",
			description: "用户和 Agent 一起实时绘制的共享白板，显示每个人的光标。",
		},
		"knolo.chrome": {
			title: "页面框架",
			description: "页面的框架：应用切换器和应用磁贴、插件页面、用户的设置、外观和语言。",
		},
		"knolo.coding": {
			title: "编程",
			description: "编程应用及其工作区类型：项目及其会话。",
		},
		"knolo.commands": {
			title: "命令和快捷键",
			description: "命令、命令面板和键盘快捷键，以及用于编辑用户快捷键的编辑器。",
		},
		"knolo.control": {
			title: "插件",
			description: "所有者的插件视图：插件状态、应用和重启，供用户和 Agent 使用。",
		},
		"knolo.context": {
			title: "上下文工具",
			description: "Agent 处理自身上下文的工具：搜索和读取其对话中较早的消息，以及交接到新的上下文。",
		},
		"knolo.debug": {
			title: "会话信息",
			description:
				"会话信息：用于调试会话的视图，包括会话的对话、解析后的提示词和工具、每次运行的跟踪记录、其 Durable 任务和文档，以及会话的存储位置。",
		},
		"knolo.docs": {
			title: "文档",
			description: "告诉每个 Agent Knolo 和 Knolo Roam 是什么，并让它阅读 Knolo Roam 的文档和每个插件的文档。",
		},
		"knolo.environments": {
			title: "机器",
			description: "机器接口、本设备和机器规则、机器连接，以及从机器发出的 HTTP 请求。",
		},
		"knolo.files": {
			title: "文件",
			description: "从会话访问机器上的文件：浏览、预览、下载和上传，以及输入框的附件。",
		},
		"knolo.harness": {
			title: "Agent 运行环境",
			description: "Agent 在会话工作进程中的运行时：各类型的工具和部件，以及 Agent 操作条目的工具。",
		},
		"knolo.home": {
			title: "主页",
			description:
				"主页应用：Knolo Roam 简介、新 Knolo 的首次运行（在全局的条目旁选择模型提供商），以及之后的主页（应用、全局的条目、模型）。",
		},
		"knolo.host-bridge": {
			title: "桌面应用桥接",
			description: "页面一侧与桌面应用和 Radius 外壳之间的通道。",
		},
		"knolo.html-widgets": {
			title: "HTML 小组件",
			description: "Agent 编写的 HTML 小组件，保留所有版本，每个小组件都显示在独立的沙盒框架中。",
		},
		"knolo.layout": {
			title: "窗格布局",
			description: "页面的窗格网格：拆分、标签和移动窗格。",
		},
		"knolo.markdown-documents": {
			title: "Markdown 文档",
			description: "Agent 和用户编写的 Markdown 文档，保留每个版本，评论会发送给会话的 Agent。",
		},
		"knolo.mcp": {
			title: "MCP 服务器",
			description: "Knolo 连接的 Model Context Protocol 服务器、它们的登录和工具，以及 mcp.json 文件中的服务器。",
		},
		"knolo.mentions": {
			title: "提及",
			description: "输入框中的提及：@ 用户、Agent 和其他提及类型，发送时为 Agent 展开。",
		},
		"knolo.model-tools": {
			title: "模型工具",
			description: "Agent 的图像生成和分类器工具，使用其模型提供商提供的模型。",
		},
		"knolo.onboarding": {
			title: "打造你的 Knolo",
			description:
				"面向所有者的真实 Knolo 导览：全局的条目、会话及其 Agent、它能创建的内容，以及手机上的 Knolo。“带我看看”可从主页或编程中的新会话打开导览。",
		},
		"knolo.ports": {
			title: "端口转发",
			description: "端口转发：通过专属网址访问机器某个端口上的程序，可设为私有或公开。",
		},
		"knolo.preferences": {
			title: "偏好设置",
			description: "带版本的个人设置值、其控件，以及插件添加到用户设置中的部分。",
		},
		"knolo.prompt": {
			title: "提示词",
			description: "进入 Agent 提示词的内容：指令、AGENTS.md 文件、技能和提示词模板。",
		},
		"knolo.providers": {
			title: "模型提供商",
			description: "模型提供商接口及其类型，以及登录凭据的来源。",
		},
		"knolo.public-address": {
			title: "公开网址",
			description: "除 localhost 外，此 Knolo 还会响应的主机名，例如反向代理或隧道转发到它的主机名。",
		},
		"knolo.radius": {
			title: "Radius",
			description: "Knolo 在 Radius 上的登录：它的模型、MCP 服务器、机器，以及通过 Radius 的远程访问。",
		},
		"knolo.runner": {
			title: "会话运行器",
			description: "将每个会话的工作进程作为独立进程运行。",
		},
		"knolo.search": {
			title: "会话搜索",
			description: "搜索会话的对话记录，使用保存在 Knolo 数据旁的索引。",
		},
		"knolo.secrets": {
			title: "机密",
			description: "加密的值、恢复密钥，以及在文件、macOS 钥匙串和插件保险库之间的迁移。",
		},
		"knolo.sessions": { title: "会话", description: "会话工作区类型及其 Agent。" },
		"knolo.shell-env": {
			title: "Shell 环境",
			description: "服务器所在机器上登录 Shell 的环境，随其启动文件的变化而更新。",
		},
		"knolo.sign-in": {
			title: "登录",
			description: "通过 Token 登录、所有者链接和邀请页面。",
		},
		"knolo.ssh": {
			title: "SSH 主机",
			description: "作为机器的 SSH 主机：它们的连接、密钥和所有者的 SSH 别名。",
		},
		"knolo.subagents": {
			title: "子 Agent",
			description: "会话的 Agent 启动的子 Agent、它们在对话记录中的卡片，以及切换到某个子 Agent。",
		},
		"knolo.git": {
			title: "Git",
			description: "用于版本控制评审的 Git 仓库：分支自离开默认分支以来的提交、未提交的更改，以及它们的差异。",
		},
		"knolo.terminals": {
			title: "终端",
			description: "会话的终端，由机器的守护进程保持运行，以及 Agent 的终端工具。",
		},
		"knolo.things": {
			title: "工作区",
			description: "条目层的页面：设置、共享、添加、邀请、管理和移动对话框，以及用户和群组。",
		},
		"knolo.tools": {
			title: "编程工具",
			description: "编程工具 read、write、edit 和 bash，以及它们在对话记录中的卡片。",
		},
		"knolo.transcript": {
			title: "对话记录",
			description: "对话记录视图和输入框，以及其按钮、补全和附件。",
		},
		"knolo.vcs": {
			title: "版本控制",
			description:
				"以评审形式呈现会话的更改：从基础分支到工作副本的提交栈、差异，以及用户与 Agent 之间的评审意见。后端（Git）由其他插件提供。",
		},
		"knolo.translations": {
			title: "翻译",
			description: "内置插件文本的非英语翻译。",
		},
	},
};
