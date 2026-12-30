# 页译 · PageGloss

在 Zotero 阅读器中选中文字，译文会逐步显示在标注工具下方。支持复制、重译、术语表和按需引用论文语境。

**[下载最新版 PageGloss.xpi](https://github.com/moonmxi/PageGloss/releases/latest/download/PageGloss.xpi)** · [所有版本与校验文件](https://github.com/moonmxi/PageGloss/releases) · [自动测试](https://github.com/moonmxi/PageGloss/actions)

支持 Zotero 10 和 11，已在 Windows 上通过 Zotero 10.0.11 和 11.0 测试。使用云端翻译需要自己的 API Key，服务商可能按量计费。

![划词翻译示例](docs/popup.png)

## 安装与首次试译

1. 下载上面的 **PageGloss.xpi**。在 Zotero 中打开「工具 → 插件」，点击齿轮，选择「从文件安装插件 / Install Plugin From File」，选中下载的 XPI。
2. 打开「编辑 → 设置 → 页译」（macOS 在 Zotero 菜单中打开设置）。默认接口为 [DeepSeek](https://platform.deepseek.com/api_keys)，模型为 `deepseek-flash`，目标语言为简体中文。填写自己的 API Key，点击「保存并试译」。
3. 打开有文字层的 PDF，选中一个词或一段文字。悬停「已完成」可查看首字耗时、总耗时、语境大小和服务端返回的 token 统计。若出现两个翻译框，请关闭其他插件的划词弹窗和自动翻译。

![首次安装时的设置页](docs/settings.png)

## 按需设置

| 设置 | 用法 |
| --- | --- |
| API 地址与模型 | 支持兼容 Chat Completions 的服务。填写服务根地址、带版本号的路径或完整的 `/chat/completions` 地址，并填入该服务的模型名。远程服务使用 HTTPS，本机服务可以用 HTTP 并留空密钥。切换服务地址后重新填写对应密钥。 |
| 研究方向与翻译偏好 | **默认留空**，使用通用学术翻译。可填写自己的研究方向、术语习惯和行文风格。清空并保存即可恢复通用模式。 |
| 自定义术语表 | **默认留空**。每行写一条 `原文=译文`，区分大小写。选区完整匹配时直接显示本地译文。翻译句段时附带匹配的词对，最多 40 条。术语表优先于研究偏好。 |
| 选中后自动翻译 | 默认开启。关闭后点击弹窗中的「翻译」才发送请求。 |
| 结合文献语境判断词义 | 默认开启。关闭后省去原句片段、论文标题和缩写释义。 |

修改后点击「保存」。升级时从文件安装新版 XPI 即可，已有配置会保留。旧版已保存的研究方向可以手动清空。GitHub Releases 自动发布新包，客户端需手动升级。

## 密钥、隐私与费用

- **发布包不含 API Key 或个人配置。** 密钥默认由 Zotero 的系统密钥库加密后保存在本机。取消勾选后只在本次会话使用。可点击「清除密钥」移除已保存的密钥。分享时直接转发上方下载链接，勿分享个人配置目录或密钥。
- 请求直接发往设置中的服务。发送内容包括选区、翻译指令、研究偏好、匹配词对和启用的语境。研究偏好会随每次请求发送，请勿写入敏感信息。「保存并试译」会发送一条固定例句。
- 插件在本地从父条目标题和摘要中提取缩写定义并复用。短选区优先参考所在句，必要时补充标题。完整句通常省去邻文。附加的语境对象最多 192 个 UTF-8 字节，选区、偏好和术语表另计。提取语境无需额外 API 调用。
- 会话内保留最近 128 个完整结果。同一选区和语境命中缓存时无需请求。切换选区会取消旧请求。「重译」跳过本地缓存。保存设置会清空缓存。

## 开发与发布

使用 Node.js 24 和 Python 3，在仓库根目录运行以下命令。

```sh
node --test test/*.test.js
python build.py
```

本地安装包输出到 `dist/`。[测试说明](docs/results.md)列出了 Zotero 集成测试和可选的在线测试。

[GitHub Actions](.github/workflows/ci.yml) 在每次 push 后检查 JS 语法、运行离线测试并校验打包。CI 无需翻译服务密钥。发布时先更新 `addon/manifest.json` 中的三段版本号，提交并推送，再为该提交创建匹配的版本标签。例如版本号为 `1.2.0` 时运行以下命令。

```sh
git tag v1.2.0
git push origin v1.2.0
```

标签与版本号一致且测试通过后，工作流使用 GitHub 自动提供的令牌发布 Release，附带 `PageGloss.xpi` 和 `PageGloss.xpi.sha256`。
