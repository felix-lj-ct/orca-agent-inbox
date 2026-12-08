# Agent Inbox

[English](README.md) | 简体中文

![Orca 右侧栏中的 Agent Inbox 面板，展示等你处理的事项、消息和接入点](images/cover.png)

Agent Inbox 是一个 [Orca](https://onorca.dev) 插件。你的 agent、Orca Bot 和脚本需要你处理的事项，以及需要你知道的消息，都会集中到同一个侧栏面板。

- **等你处理**：列出 agent 放到看板上等待你决定或批准的工作区（附原因），以及按 Bot 分组的 Orca Bot `Needs you` 待办。点 **去处理** 跳到提出请求的终端，点 **标记已处理** 把工作区移回 `in-progress` 列；Bot 待办点 **打开 Bot 对话** 可直接打开并聚焦对应对话。
- **消息**：接收长任务失败、凭证过期等需要你知道的消息。默认保留 7 天，最多 30 天。消息和处理原因都支持 Markdown：首行写结论，需要时再附上列表、`代码`、表格或链接。用 `notify --point <id>` 发送的消息会标明来源接入点，可以在列表上方按接入点 ID 搜索。
- **接入点**：记录工作流中哪些地方会向面板发送消息或请求，每个接入点都有自己的 ID。点 **新增**、**对齐**、**修改** 或 **移除** 后，agent 会在你确认后执行变更；点 **修改** 时，agent 会先问你要怎么改。建议每两周左右对齐一次，或在发现登记过期时对齐，让登记与实际调用一致，并为各处 `notify` 调用补上 `--point`。列表上方可以搜索接入点。
- **推荐接入点**：由 Agent Inbox 自行接入，点一下就能启用，例如接收 agent 通过 AskUserQuestion 提出的问题，以及 Orca Bot 的 `Needs you` 待办。详见[推荐接入点](#推荐接入点)。

Agent 和脚本都通过同一个 CLI `agent-inbox` 发送消息和请求。

## 快速开始

需要 Orca 1.4.248 或更高版本，支持 macOS、Linux 和 Windows 10 及更高版本。Windows 用户请先查看[暂不支持的用法](#windows-暂不支持的用法)。

1. **从 Orca 插件目录安装。** 打开 [Agent Inbox 插件页面](https://orca.dev/plugins/felix-lj-ct/orca-agent-inbox)，点 **Open in Orca**。
   也可以在 Orca 中打开 Settings → Plugins，搜索 **Agent Inbox**，选择 **Install**。如果还没有社区插件目录，先用 **Add marketplace** 添加：URL 填 `https://github.com/stablyai/orca-community-plugins.git`，ref 填 `main`。Orca 会将其标记为未经 Orca 审核的社区插件；安装后启用插件并批准访问权限，详见[权限](#权限)。

   不通过插件目录也能安装：打开 Settings → Plugins → **Add plugin** → **From a Git URL…**，粘贴 `https://github.com/felix-lj-ct/orca-agent-inbox`，点 **Continue**。Orca 会使用最新的版本标签。
2. **打开右侧栏面板。** 插件把 CLI 安装到 `~/.config/agent-inbox/bin/agent-inbox`，agent 指南和 CLI 参考分别位于 `~/.config/agent-inbox/agent-guide.md` 和同目录下的 `cli.md`（Windows 上也可从 [WSL](#wsl) 访问）。「等你处理」里会出现一项 **接入 Agent Inbox** 待办。
3. **试用。** 在任一 Orca 工作区的终端中运行以下命令（Windows 上可用 PowerShell、Git Bash 或 WSL）。执行第一条后，工作区会出现在「等你处理」；执行第二条后，该事项消失。

   ```sh
   ~/.config/agent-inbox/bin/agent-inbox test
   ~/.config/agent-inbox/bin/agent-inbox resolve TEST
   ```

4. **接入你的工作流。** 在「推荐接入点」中找到需要的项，点 **接入** 即可生效。如果还想添加其他接入点，可按设置待办的提示打开「接入点」，点 **新增**。你的默认 agent 会在 Orca 当前选中的工作区启动，问你什么情况下要发送消息或请求，然后接入工作流并登记。完成后给设置待办点 **标记已处理**。

   如果想一次梳理整个工作流，可以把下面这段提示词交给 agent（设置中的 **Log file** 说明也提供了英文提示词）：

   > 读 `~/.config/agent-inbox/agent-guide.md`，梳理我的工作流，告诉我哪些地方适合发 Agent Inbox 消息，以及每个地方该怎么接入。

   Agent 会查看 agent 设置、指令文件、脚本和 Orca 自动化配置，并逐项提出具体改动：

   - 在会话开始时用 hook 告知 agent 有这个收件箱，让它自行判断哪些事值得发送，详见[让 agent 知道收件箱](#让-agent-知道收件箱)。
   - 找出脚本和自动化中该发送消息的场景，例如任务失败、凭证过期或已用完重试次数。

   你确认前，它不会修改任何文件。

以后可以再点 **新增** 来添加一个接入点，或把提示词里的「我的工作流」替换为某个具体工作流的名字。

可选：如果你想让 Claude Code 把指南作为 skill 加载，可以运行：

```sh
mkdir -p ~/.claude/skills/agent-inbox
ln -sf ~/.config/agent-inbox/agent-guide.md ~/.claude/skills/agent-inbox/SKILL.md
```

Windows 上请在 PowerShell 中运行（创建符号链接需要启用开发人员模式或以管理员身份运行）：

```powershell
New-Item -ItemType Directory -Force "$HOME\.claude\skills\agent-inbox" | Out-Null
New-Item -ItemType SymbolicLink -Force -Path "$HOME\.claude\skills\agent-inbox\SKILL.md" -Target "$HOME\.config\agent-inbox\agent-guide.md"
```

## 让 agent 知道收件箱

Agent 知道收件箱的存在后，会自行判断哪些事需要你决定、哪些事值得通知你，不必逐条写规则。`agent-inbox hook` 会输出几行说明，告诉 agent 面板在哪、怎么发送，以及由它自己判断哪些事值得发送。可以在会话启动 hook 中调用；在 Orca 终端之外运行时，它不输出任何内容。

以 Claude Code 为例，把下面的命令加到 `~/.claude/settings.json` 的 `SessionStart` hooks 中，保留已有的 hooks：

```json
{
  "hooks": {
    "SessionStart": [
      { "hooks": [{ "type": "command", "command": "~/.config/agent-inbox/bin/agent-inbox hook" }] }
    ]
  }
}
```

如果 agent 不支持会话启动 hook，可以把相同的说明写到它的全局指令文件中。

## 推荐接入点

「推荐接入点」位于「接入点」下方，列出 Agent Inbox 能自行接入的项目。点 **接入** 后立即生效，并登记在「接入点」中；在那里点 **移除** 即可停用。整个过程不会启动 agent，也不会修改工作流文件。

- **agent 提问时等你处理**（`builtin.ask-question`）：agent 通过 AskUserQuestion（Claude Code 提供此工具）向你提问时，工作区和第一条问题会出现在「等你处理」。回答或关闭问题后，该事项会自动消失。工作标识优先使用分支名中的工单 ID，其次是目录名中的工单 ID；没有工单 ID 时使用目录名。Orca 暂不支持在 SSH 主机或 WSL 中挂接 agent 的工具调用。如果你原先为 AskUserQuestion 自行配置了 hook，启用这个接入点后请移除旧 hook，避免每个问题被发送两次。
- **Orca Bot 的 Needs you 待办**（`builtin.bot-needs-you`）：当 Orca Bot 有处于 `Needs you`（且未延后）状态的待办时，会按 Bot 分组并带着提问内容出现在「等你处理」，点 **打开 Bot 对话** 可打开并聚焦对应对话。在 Orca 中回复、延后或关闭后，该事项会自动消失。

点击面板中的链接可以进入 [GitHub 讨论区的 Recommended points 分类](https://github.com/felix-lj-ct/orca-agent-inbox/discussions/categories/recommended-points)。想分享你的接入方式，可以在那里发帖。每个版本会从中选一些接入点收录到 [`RECOMMENDED.md`](RECOMMENDED.md) 和面板；面板只显示随版本附带的内容，不会从网络读取。可以在设置中关闭 **Show recommended points** 来隐藏该区块。

## CLI 命令

```sh
agent-inbox notify [--point <id>] <key> "<message>" [<url>]
agent-inbox ask <key> "<message>" [<url>]
agent-inbox resolve <key>
agent-inbox hook
```

- `notify` 向「消息」发送一条消息。
- `ask` 把当前工作区放入「等你处理」。
- `resolve` 结束指定的待处理请求。
- `hook` 输出发送消息和请求所需的说明，供 agent 读取。

`<key>` 标识这项工作，例如工单 ID 或任务名。`<message>` 使用 Markdown，首行写结论；把消息参数写成 `-`，就能从标准输入读取多行内容。`--point <id>` 指定发送消息的已登记接入点，面板会在消息时间后显示该 ID；省略时不显示接入点。

```sh
agent-inbox notify nightly-e2e - "$REPORT_URL" <<'EOF'
**3 of 412 tests failed** in `checkout-flow`
- pays with saved card: timeout
- applies coupon: 500 from /cart
EOF
```

不带参数运行 `agent-inbox` 可以列出所有命令。把 `~/.config/agent-inbox/bin` 加入 `PATH` 后，可以直接用命令名。对于支持 `|| true` 的 shell 脚本，在调用后加上 `|| true`，避免发送失败导致任务失败。

CLI 参考见 [`guide/cli.md`](guide/cli.md)，安装路径为 `~/.config/agent-inbox/cli.md`。其中说明了每条命令的参数、显示效果、会打开哪些链接、退出码，以及 PowerShell、cmd 和 WSL 的用法。

CLI 默认使用 Orca 自带的运行时，无需另装 Node.js。如果 Orca 在上次启动后被移动了位置，或使用 AppImage 运行且已关闭，CLI 会改用 `PATH` 中的 `node`。

在 Windows 上，`bin` 中的 `agent-inbox.cmd` 供 PowerShell 和 cmd 使用，`agent-inbox` 供 Git Bash 使用。在 PowerShell 和 Git Bash 中可以按上文写法调用。在 cmd 或 `.bat`、`.cmd` 脚本中，请用 `"%USERPROFILE%\.config\agent-inbox\bin\agent-inbox.cmd"`；从脚本调用时，前面要加 `call`，否则脚本在这里就会结束。

### WSL

在 WSL 终端中，`~/.config/agent-inbox` 是指向 Windows 目录的链接，上述命令和 agent 指南可以直接使用。面板打开时，插件会给每个正在运行、且在 Orca 中有工作区的 WSL 发行版创建链接。如果这个路径已经是普通目录而不是链接，插件不会替换它。CLI 通过 WSL 互操作在 Windows 上使用 Orca 的运行时，因此 Orca 必须还在上次启动时的位置；CLI 不使用 WSL 发行版里的 `node`。

如果某个发行版里没有 `~/.config/agent-inbox`，可以在该发行版中手动创建链接：

```sh
mkdir -p ~/.config && ln -sfn "$(wslpath -u "$(cmd.exe /c 'echo %USERPROFILE%' 2>/dev/null | tr -d '\r')")/.config/agent-inbox" ~/.config/agent-inbox
```

### Windows 暂不支持的用法

- **直接从 PowerShell 和 cmd 传入 `&`、`|`、`<`、`>`、`^` 或换行。** 这些命令会通过 cmd 传递参数。cmd 会在不含空格的参数中遇到 `&`、`|`、`<`、`>` 或 `^` 时拆开参数，遇到换行时截断参数。在 PowerShell 中可以给这类参数加两层引号，例如 `'"https://ci.example.com/run?id=1&tab=log"'`。Git Bash 会按原样传递这些字符。
- **用户主目录之外的 AppData 目录**（例如重定向的文件夹或服务器上的漫游配置文件）。Orca 不向插件提供 `APPDATA`，所以插件使用 `%USERPROFILE%\AppData\Roaming`。如果实际目录不在那里，插件调用的 `orca` 和 `gh` 无法找到 Orca 或 `gh` 的登录状态。「等你处理」和 **去处理**、**标记已处理**、**新增**、**对齐**、**修改**、**移除**、**在 GitHub 点 Star** 无法正常使用；「消息」以及终端中的 CLI 仍然可用。

## 设置

在 Settings → Plugins → Agent Inbox 中，可以修改日志路径、消息保留天数（默认 7 天，最多 30 天）、按接入点设置自动已读，以及切换面板语言。**Mark messages read after (minutes)** 接受接入点 ID 和分钟数，每行一项，也可以用逗号分隔。例如：

```text
nightly-e2e: 5
qa-report: 30
deploy-watch: 120
```

也可以写成一行：`nightly-e2e: 5, qa-report: 30, deploy-watch: 120`。这些接入点发出的消息在指定分钟数后自动计为已读，无须点 **标为已读**。未列出的接入点不会自动变为已读。

`ask` 将工作区移到 Orca 看板的 `in-review` 列，`resolve` 将它移回 `in-progress`。超过保留期的日志记录会删除，待处理请求也不例外。如果工作区仍在 `in-review`，它会继续显示在「等你处理」，但不再显示原来的原因和时间。

以下两个开关默认关闭：

- **Keep asks until marked handled**：开启后，即使你点了 **去处理**、agent 运行了 `agent-inbox resolve`，或工作区卡片离开等待列，请求也会留在「等你处理」，直到你点 **标记已处理**。Agent 已结束的请求会显示「agent 已继续」。开启前就已结束的请求不会重新出现。
- **Keep messages unread until marked read**：开启后，打开消息链接不会将它标为已读。消息会保持未读，直到你点 **标为已读** 或 **全部标为已读**。

**Show recommended points** 默认开启，用于在「接入点」下方显示[推荐接入点](#推荐接入点)。关闭后会隐藏该区块，但已接入的项目仍然生效，并继续显示在「接入点」中。

**Show point search** 默认开启，用于在「消息」上方显示按接入点 ID 筛选消息的搜索框，并在「接入点」上方显示搜索框。关闭后，两个搜索框都会隐藏，并显示全部消息和接入点。

## 权限

插件以 `trusted-worker` 模式运行，即使用你的用户权限启动 Node.js 进程。它调用 `orca` CLI 读取看板、移动工作区、打开 Bot 对话和启动 agent，从 Orca 的配置状态中读取默认 agent，在启用 Bot `Needs you` 推荐接入点时只读读取 Orca 本地 `bot-items.sqlite`，并写入 `~/.config/agent-inbox/` 和日志文件。

Orca 会在其终端中的 agent 每次调用工具前后运行插件的 hook。插件会立即放行所有工具调用，且只在相应的[推荐接入点](#推荐接入点)已启用时处理 AskUserQuestion。在 Windows 上，它还会调用 `wsl.exe` 列出正在运行的 WSL 发行版，并在 Orca 中有工作区的发行版里创建 `~/.config/agent-inbox` 链接。插件只在你点 **在 GitHub 点 Star** 时，通过本机的 `gh` CLI 发起网络请求。

## 开发

```sh
orca plugin test .
orca plugin check .
orca plugin validate .
orca plugin dev load . --approve <fingerprint>
```

最后一条命令所需的指纹由 Orca 输出。

## 许可证

[MIT](LICENSE)
