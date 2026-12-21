# 验证记录

页译 1.1.0 在 Windows 的 Zotero 10.0.10 中通过独立配置和合成 PDF 测试。使用本地模拟接口验证了空白研究偏好、空白术语表、密钥加密、流式输出、换词取消、重复选区缓存、手动翻译、术语和语境开关。截图来自这个临时环境。

## 复测

- 每次推送自动执行 `node --test test/*.test.js`、脚本语法检查和 XPI 打包校验。离线测试覆盖数据流拆分、超时、重试、术语优先级、语境预算、偏好和缓存。
- Windows 上可安装 Python 的 ReportLab 后运行 `./test/smoke.ps1 -Zotero "Zotero 程序的完整路径"`。脚本启动独立的后台 Zotero 和本地模拟服务，生成的配置、截图和日志保存在被 Git 忽略的 `.tests/` 中。
- 可选的 `python -B -X utf8 test/online.py "Zotero 程序的完整路径"` 使用自己的 DeepSeek 密钥和合成例句，会产生 API 费用。在线测试不在 CI 中运行。
