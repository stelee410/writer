# Writer — Codex 交接

## 目标
实现可在用户 Mac 安装和使用的纯粹全屏写作应用。继续直接完成开发、测试和安装，不停留于方案。

## 用户已确认的要求
- 全屏才允许写作，漂亮中文字体。
- 打字机敲击声、回车铃声、可点击换行拨杆、机械回车动画、纸张向上送出。
- 两个主题：复古书房；苹果式极简与蒸汽机械未来融合的“白瓷纪元”。设计参考在 dist/porcelain.png 和 dist/vintage.png。
- 稿件用本地 Git 管理；手动存档，最后一次输入后10分钟自动提交，无改动不产生空提交。
- 配置 AI 时根据 diff 自动生成 commit 信息。
- 用户允许读取 /Users/stelee/dev 中已有 AI 配置，已定位 /Users/stelee/dev/linkyun.co/linkyun-agent/.env。不要打印、提交或复制密钥到前端。
- 用户已多次明确授权安装并启动本应用，无需再次询问同一授权；仍遵守实际执行环境权限。

## 文件结构
- dist/index.html：编辑器、音效、动画、Git服务接口。
- server.mjs：本机 HTTP 服务，Git存档和AI总结。
- macos/Writer.swift：AppKit + WKWebView 外壳，启动内置Node服务。
- macos/build.sh：编译、打包和临时签名。
- build/Writer.app、build/Writer-Mac.zip：当前构建（被Git忽略）。
- manuscripts/：网页模式独立稿件仓库（被源码Git忽略）。
- Mac应用稿件位置：~/Library/Application Support/Writer/manuscripts。

## 当前状态与实际验证
- 源码在本地Git，初始提交 a14ebbb（以git log为准）。
- Swift编译、codesign验证和JS语法检查通过。
- 没有完成应用交互、AI请求或自动提交的端到端验证。
- 当前环境运行Node服务报 listen EPERM 127.0.0.1:4318。
- 复制到 /Applications 报 Operation not permitted，没有安装成功。
- open build/Writer.app 报 NSOSStatusErrorDomain -10827 kLSNoExecutableErr，但可执行文件存在、有执行位、是arm64，Info.plist和签名检查通过。根因未定，不要把它直接归咎于权限，也不要声称已安装或测试完成。

## 优先继续工作
1. 在Codex本地环境检查并修复应用启动和服务启动，保留完整诊断。
2. 安装到 /Applications/Writer.app 并实际打开验证。
3. 验证全屏、中文输入、保存恢复、手动commit、空提交跳过和10分钟idle提交；自动提交测试可通过可注入时钟/测试配置加速，不改变产品默认值。
4. 验证AI模型配置和失败退化行为，密钥不得输出。
5. 当前视觉以生成的整张效果图作背景，静态截图自带文字与机器，交互只有简单纸面位移和透明拨杆；未实现真正字锤/齿轮动画，不能视为最终高保真实现。后续拆分或重建独立机械组件并优化尺寸适配。
6. 修复保存失败后重试、退出应用前冲刷保存、自动提交失败提示、启动冲突、版本历史UI、原生导出等可靠性问题。
7. 每次完成一组可验证改动后提交源码Git版本。

## 本地命令
```sh
cd /Users/stelee/Documents/Codex/2026-11-28/new-chat/writer
bash macos/build.sh
node server.mjs
```

## 发布说明
曾创建一个未发布Site，.openai/hosting.json保留其ID；Git远端同步因DNS失败，未发布。用户现在要求Mac本地应用，继续本地开发，无需重新创建或发布网站。
