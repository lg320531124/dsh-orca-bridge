# dsh-orca-bridge

**在正在运行的 DeepSeek Harness（DSH）内核上开一个仅本机可达的 ACP 接入点，让 Orca 等外部 ACP 客户端与它共用模型、工具、MCP、记忆和会话。**

> **来源声明 / Attribution.** `dsh-orca-bridge` 是 [dsh-acp-door](https://github.com/elk-9527/dsh-vscode/tree/main/packages/dsh-door) `0.7.2`（MIT，版权归 dsh-acp-door contributors）的维护版 fork，由 `lg320531124` 独立维护。协议核心与历史/权限/图片等能力来自上游；本 fork 新增 DSH 0.3 兼容、版本能力门修正、Orca 启动适配与测试。详见 [NOTICE](NOTICE)、[LICENSE](LICENSE) 和 [CHANGELOG.md](CHANGELOG.md)。上游的详细协议说明保留在 [docs/upstream-README.md](docs/upstream-README.md)。

## 它解决什么问题

DSH 原生只提供 stdio 方式的 ACP：每个 Orca 聊天都得另起一个隔离的 `dsh --profile acp` 子进程，看不到你在用的 `dsh web` 的实时内核。这个插件在**已经运行的**内核上多开一个本机回环 ACP 端口（默认 `127.0.0.1:47821`），让外部 ACP 客户端接管同一个内核：

- 同一套模型目录与推理配置、同一套工具 / MCP / memos 记忆；
- 同一套会话与工作区记录（历史、归档、权限预设、图片能力等由上游协议支持）；
- 不需要另起 DSH 进程，也不另外占一个 DSH 数据目录。

## 目录

| 路径 | 作用 |
|---|---|
| `lib/` | DSH 插件本体（Cordis 插件 `dsh-orca-bridge`，bundle 补丁 `cordis.patch.yml`） |
| `orca/dsh` | Orca 启动适配包装脚本：决定哪些调用进桥、哪些走真实 CLI |
| `orca/dsh-acp-shim` | stdio↔TCP 代理；把新会话的 `cwd` 固定到 `ORCA_DSH_WORKSPACE`，并在首轮注入 bot 身份上下文 |
| `test/` | `node --test` 单元/协议回归测试（无需构建） |
| `docs/upstream-README.md` | 上游 `dsh-acp-door` 的完整协议文档（历史会话、权限、图片、媒体、IDE Bridge 能力调用等） |

## 兼容性

- 已验证内核：**DSH `0.3.0-rc.2`**（`engines.dsh: ^0.3.0-rc.2`，peer `@deepseek-ai/dsh-acp ^0.3.0-rc.2`）。
- 运行过 **Node v26.14.0**；DSH 自身要求 Node `^24.22.3 || >=26.13.1`。
- 上游 `0.7.2` 只精确接受 `0.2.2-rc.1`，并且在 `lib/kernel/text-generation.js`、`lib/kernel/images.js` 里用**版本字符串相等**做能力开关。升级到 0.3 后那把开关会静默失败（文字生成/图片被当成不支持）。本 fork 改为 [`ACP_VERIFIED_VERSIONS`](lib/kernel/runtime.js) 列表：目前为 `0.2.2-rc.5` 和 `0.3.0-rc.2`；升级内核时要追加并实测，不能只放宽 peer 范围。
- 插件依赖 `agentPresets` 服务，因此应装在带 `dsh-base` / `dsh-web-app` 的 profile（如 `web`）里。
- 插件通过 `@deepseek-ai/dsh-acp`、`agentPresets.select()` 和 `agent/created` 等内核接缝工作；DSH 大版本升级后需要回归。

## 安装为 DSH 插件

GitHub Release 提供预构建 `.tgz`（不需要构建步骤）：

```sh
dsh plugin --profile web add https://github.com/lg320531124/dsh-orca-bridge/releases/download/v0.2.0/dsh-orca-bridge-0.2.0.tgz
```

装完需要**重启对应的 `dsh web` 内核**（新装插件不是热加载）。如果只是从本地源码验证：

```sh
git clone https://github.com/lg320531124/dsh-orca-bridge.git
dsh plugin --profile web add ./dsh-orca-bridge
```

插件会在 `~/.dsh/run/dsh-orca-bridge/<port>.json` 写入实例信息，并监听 `127.0.0.1:47821`。**该端口只应留在本机回环地址，不要做端口转发或暴露到其他设备**；普通 ACP 传输没有鉴权。

## Orca 适配层（可选但推荐）

Orca 仍按原样以为自己在启动 `dsh --profile acp`。把两个适配脚本放到 Orca 能找到的目录（例如 `~/.local/bin`，并确认它在 `PATH` 里排在真实 `dsh` 之前）：

```sh
cp orca/dsh orca/dsh-acp-shim ~/.local/bin/
chmod +x ~/.local/bin/dsh ~/.local/bin/dsh-acp-shim
```

写一个 `~/.config/orca-dsh-bridge.env`（找不到环境变量时由包装器读取；Finder 启动的 Orca 也能用）：

```sh
ORCA_DSH_REAL_BIN=/absolute/path/to/real/dsh   # 必填：真实 dsh CLI（不能是包装器自己）
ORCA_DSH_WORKSPACE=/Users/you/.orca            # 可选：固定工作区，默认 $HOME/.orca
# DSH_ACP_DOOR_PORT=47821                      # 可选：桥端口
```

之后：

1. **只有真实 bot 聊天**（`cwd` 在 `~/.orca/bots/<bot>` 下）且 47821 在监听时，才进正在运行的 DSH 内核。Orca 的 `acp-listing-sessions`、`acp-tool-free` 等后台探测，以及 Orca 的项目工作树聊天（`~/orca/workspaces/...`），都走真实 `dsh --profile acp`，落在 `--profile acp` 自己的隔离根里，不污染主内核。
2. **新会话统一 cwd = `ORCA_DSH_WORKSPACE`**：DSH 按 cwd 精确分组工作区，所以新聊天只会在 DSH 里增加一个固定工作区（默认 `~/.orca`），不再为每个 bot/探测生成一个「工作区」。已有会话保留原来的 cwd，`session/resume` 只在持久化会话头已经是固定工作区时改写，不会续不上旧会话。
3. **bot 身份不丢**：因为固定 cwd 不再是 bot 家目录，`dsh-acp-shim` 在新会话的第一条 `session/prompt` 前注入该 bot 的 `AGENTS.md`、`SOUL.md`、`MEMORY.md`（把 "current folder is your home" 改成真实 bot home 路径）和明确的 bot home 说明。已验证模型能正确回答 `pwd`（固定工作区）、bot home 与名字。
4. 若把 `ORCA_DSH_WORKSPACE` 指到不包含 `~/.orca/bots/*` 的目录，DSH 的 `workspace-write` 沙箱可能挡掉 bot 对自己文件的写入；默认 `~/.orca` 是 bot 家目录的父目录，没有这个问题。

### 已知限制

- **Orca 生成的 `orca-instructions.mjs` 不会在桥模式下加载**：shim 只把 Orca 的 `--patch` 参数传给了自己，运行中的内核不会读取它。适配层注入的是 bot 的 `AGENTS/SOUL/MEMORY`，覆盖基本身份与记忆，但不等同于 Orca 原生完整指令集（工具规则等）。
- 固定工作区会改变 DSH 工具看到的默认 `cwd` 和沙箱根目录（见上）；这是 DSH「工作区 = 会话 cwd」模型决定的取舍。
- 把 `ORCA_DSH_WORKSPACE` 改成其他目录后，只影响之后新开的会话；旧会话继续留在原工作区。

## 开发与测试

```sh
npm test
npm pack --dry-run   # 检查发布内容
```

测试不需要启动 DSH，也不需要联网。当前覆盖：内核版本验证与文字生成能力门、插件清单/归属字段、`orca/dsh-acp-shim` 的 `session/new` cwd 改写与首轮身份注入（带假 TCP 桥）。

## 许可

MIT。上游版权归 `dsh-acp-door contributors`；本 fork 的修改归 `lg320531124` 及贡献者。见 [LICENSE](LICENSE) 与 [NOTICE](NOTICE)。
