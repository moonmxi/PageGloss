# 页译 · PageGloss

在 Zotero 10.0.x 阅读器中划词，译文随响应显示在标注工具下。默认使用 [DeepSeek Flash](https://api-docs.deepseek.com/zh-cn/quick_start/pricing/) 翻译为简体中文。

## 安装与试译

1. 在 Zotero 的「工具 → 插件」中点击齿轮，选择从文件安装，打开 [PageGloss-1.0.0.xpi](dist/PageGloss-1.0.0.xpi)。
2. 如果保留 Translate for Zotero 2.4.8，在其设置中取消「自动翻译选择内容」和「启用阅读器选择弹窗」，避免同时请求和显示两份译文。
3. 在「设置 → 页译」中填入 [DeepSeek API Key](https://platform.deepseek.com/api_keys)，点击「保存并试译」。试译发送一条固定英文例句，显示译文、首字和总耗时，按服务商规则计费。
4. 打开 PDF 划词。点击「重译」可跳过本地缓存。悬停「已完成」可查看首字和总耗时、语境大小，以及服务返回的输入和缓存命中 token 数。

![页译设置](docs/settings.png)

## 按研究方向翻译

「设置 → 页译 → 研究方向与翻译偏好」默认侧重 AI Infra、集合通信、系统与网络，兼顾软件工程。可直接改写，点击「保存」生效。清空后使用通用学术翻译。「恢复默认偏好」可找回预设。研究方向用于消歧，原文明示的语义和自定义术语表优先。

例如，集合通信里的 reduction 通常译作“归约”，流量降低 22% 里的 reduction 则译作“减少”。算子名称沿用 [NCCL 文档](https://docs.nvidia.com/deeplearning/nccl/user-guide/docs/usage/collectives.html)常见写法。可查看[真实 API 测试记录](docs/results.md)。

## 速度与准确性

- 默认模型为 `deepseek-flash`，通过 [Chat Completions](https://api-docs.deepseek.com/zh-cn/api/create-chat-completion/) 关闭思考并流式接收。首个文本片段立即显示，后续刷新间隔约 32 毫秒。切换选区或关闭弹窗时，插件取消旧请求。
- 会话内缓存最近 128 个完整结果，区分模型、地址、语言、偏好、选区、语境和命中的术语。命中后直接显示，无 API 请求。保存设置会清空缓存。中断、超时和截断结果会提示重试。
- 输入保留公式上下标、数字、单位和段落。提示词要求保留否定、条件、因果方向、统计限定和引文。
- 展开「自定义术语表」，每行填一对词，如 `collective communication=集合通信`。区分大小写。整段匹配直接返回指定译文，其余选区会附带最多 40 条匹配词对。

![使用本地模拟响应的阅读器弹窗](docs/popup.png)

## 接口与数据

支持兼容 Chat Completions 的 HTTPS 服务和本机 HTTP 服务。地址可以填服务根路径、带版本号的路径或完整的 `/chat/completions` 地址。更换地址时须为新服务重新填写密钥。本机服务允许留空。密钥默认通过 Zotero 的系统密钥库加密，取消勾选后只保留在本次会话。卸载前可点击「清除密钥」。

默认自动翻译会将选区、固定翻译指令、研究偏好、命中词对和按需选取的语境发给所选服务。关闭「结合文献语境判断词义」后省去语境。关闭「选中后自动翻译」后需点击翻译。

### 论文语境如何复用

1. 从 [Zotero 父条目](https://www.zotero.org/support/dev/client_coding/javascript_api)读取标题和摘要前 6,000 个字符，在本地匹配英文全称与括号内的缩写。索引按文献对象复用，条目修改后重建。无需另调模型生成摘要。
2. 划选短词时从已加载的 PDF 字符中核对位置，优先取所在句片段。线索不足时补充标题，同页同位置复用片段。跨页或阅读器内部字段不可用时跳过邻文。
3. 完整句和长段通常省去邻文。命中论文缩写时，最多附两条对应定义。单独划选已识别的缩写时只附该定义。整份摘要和 PDF 都留在本地。
4. 单次语境对象上限为 192 个 UTF-8 字节。选区、研究偏好、协议字段和术语表另计。固定指令置于请求开头，便于复用 [DeepSeek 前缀缓存](https://api-docs.deepseek.com/zh-cn/guides/kv_cache/)。实际命中量以接口返回值为准。

## 源码与验证

已阅读 Translate for Zotero 2.4.8 的[阅读器事件](https://github.com/windingwind/zotero-pdf-translate/blob/v2.4.8/src/modules/reader.ts)、[划词调度](https://github.com/windingwind/zotero-pdf-translate/blob/v2.4.8/src/hooks.ts)、[任务处理](https://github.com/windingwind/zotero-pdf-translate/blob/v2.4.8/src/utils/task.ts)和 [Google 翻译实现](https://github.com/windingwind/zotero-pdf-translate/blob/v2.4.8/src/modules/services/google.ts)。该 Google 路径等 JSON 返回后再生成译文。页译独立实现，按 [Zotero 插件规范](https://www.zotero.org/support/dev/zotero_7_for_developers)和 [Zotero 10 兼容说明](https://www.zotero.org/support/dev/zotero_10_for_developers)注册 `renderTextSelectionPopup` 和设置页。此本地版本使用保留域名占位，更新需手动安装新包。

在项目根目录运行 `python build.py` 打包，运行 `node --test test/core.test.js test/context.test.js` 执行单元测试。Windows 上的 `./test/smoke.ps1` 使用独立的临时配置、合成 PDF 和回环接口，需 Python、ReportLab 和 Zotero。可用 `-Zotero` 指定程序路径，日志和截图位于 `.tests`。

在 Windows 上运行 `python -B -X utf8 test/online.py --infra` 可复测 8 条合成选区。脚本从终端读取临时 Key，使用独立的 Zotero 配置和文献库，向 DeepSeek 发起 8 次计费请求。
