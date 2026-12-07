# Writer

使用 Node.js 22.13 或更新版本运行 `node server.mjs`，打开 http://127.0.0.1:4318 ，点击进入全屏。

稿件保存在 manuscripts/manuscript.md；manuscripts 是独立 Git 仓库。
点击“存档”手动提交；最后一次修改后十分钟自动提交。没有改动不提交。自动提交需要本地服务持续运行，重启服务后未提交的稿件重新计时。

AI 默认读取 /Users/stelee/dev/linkyun.co/linkyun-agent/.env 中的 OPENAI_API_KEY、OPENAI_BASE_URL、OPENAI_MODEL。可用 WRITER_AI_ENV 指定其他环境文件，也可直接设置这些环境变量。密钥仅在服务端读取，不进入仓库。配置AI意味着提交时会将稿件diff（最多24000字符）发给配置的模型；失败时仍以时间信息提交，并在手动存档结果中提示。

版本按钮显示最近20次提交；当前版本不提供界面恢复，可用标准Git查看历史。草稿使用浏览器及本机双重保存，本机稿件在打开时优先恢复。单人单窗口使用。

## macOS 应用

双击 build/Writer.app。原生 Swift/AppKit 窗口内嵌 WebKit，自动启动随包附带的 Node 服务。稿件仓库位于 ~/Library/Application Support/Writer/manuscripts。需要系统 Git（Apple Command Line Tools）。退出应用将停止服务，未提交内容会在下次启动后重新计时。Apple Silicon 本地开发版本采用临时签名，未做 Apple 公证。

重新构建：bash macos/build.sh。

## 心流工作模式

在顶部「工作记录」开启。首次默认关闭。停笔约 12 秒后，Writer 整理本次改动，并将明确的任务或进展写入 PMR。随想留在稿纸上，有歧义的事项可在工作记录中确认。新建事项默认由人处理，归入个人组。原句或稿纸标题有明确且唯一的现有项目组名称，并且 AI 判断属于该组时，才归入该组。

Writer 使用当前 PMR CLI 的账号和权限。可用 `WRITER_PMR_BIN` 指定可执行文件。整理请求会将改动片段、上下文、项目组名称、未完成事项的标题及本稿近期处理记录发给已配置的 AI。缺少密钥或云端认证失败时使用本机 Ollama，默认模型是 `qwen3.5:4b`，可用 `WRITER_OLLAMA_MODEL` 指定已安装的模型。

工作模式开启且 Writer 运行时，会同步已关联事项的 PMR 跟进和状态变化。右下角气泡显示 5 秒。点气泡或「工作记录」可以查看回执、编号和原句，并翻看更早的记录。工作记录和待处理改动保存在本机默认稿件目录旁的 `writer-work.sqlite`。重启后继续处理，写入结果不明确时先核对 PMR 回执。
