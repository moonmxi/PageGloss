# 页译 1.0.0 划词实测

2026-12-16，Windows 上的 Zotero 10.0.10，独立配置，DeepSeek 官方 `deepseek-flash`，关闭思考，流式输出。使用默认 AI Infra 偏好和一篇合成 PDF，连续触发 8 个不同选区，各测一次。计时从设置 PDF 选区开始，到弹窗首次有译文、显示完成为止，每 10 毫秒检查一次。

**首字中位数 322 毫秒，完成中位数 440.5 毫秒。** 最慢一条首字 2,341 毫秒，完成 2,417 毫秒。8 条输入共 1,570 tokens，服务端报告命中 0 tokens。4 个整句省去了额外语境。结果反映这批样例和测试时的网络状况。

加粗部分为单独划选的词。其余各行翻译整句。语境列统计附加语境对象的 UTF-8 字节数，输入列取自服务端的 `usage.prompt_tokens`。

| # | 原文 | 实际译文 | 首字 ms | 完成 ms | 语境 B | 输入 tokens |
|---|---|---|---:|---:|---:|---:|
| 1 | The runtime schedules one **collective** per gradient bucket. | 集合通信操作 | 2341 | 2417 | 131 | 206 |
| 2 | Within a rack, the GPUs exchange gradients over the high-bandwidth **fabric**. | 互连网络 | 219 | 342 | 79 | 198 |
| 3 | Each switch performs an in-network **reduction** on partial sums. | 归约 | 293 | 390 | 74 | 196 |
| 4 | Each rank launches an asynchronous AllReduce to overlap communication with computation. | 每个 rank 启动异步 AllReduce，使通信与计算重叠。 | 198 | 308 | 0 | 189 |
| 5 | A ReduceScatter followed by an AllGather produces the same result as an AllReduce. | 一次 ReduceScatter 后接一次 AllGather，产生的结果与一次 AllReduce 相同。 | 1010 | 1166 | 0 | 195 |
| 6 | The 22% reduction in cross-rack traffic did not improve end-to-end throughput because the bottleneck shifted to the intra-node links. | 跨机架流量减少了22%，但并未提升端到端吞吐量，因为瓶颈转移到了节点内链路上。 | 358 | 620 | 0 | 203 |
| 7 | The rank of the matrix is bounded by the smaller of its two dimensions. | 矩阵的秩以其两个维度中较小的一个为界。 | 351 | 491 | 0 | 191 |
| 8 | We evaluate **CAR** on a 64-GPU cluster. | 竞争感知路由（CAR） | 123 | 325 | 41 | 192 |

第 3 和第 6 条中，模型按语义分别译出“归约”和“减少”。第 7 条里的 rank 属于矩阵语境，译为“秩”。第 8 条中，测试论文的摘要将 CAR 定义为 Contention-Aware Routing，插件在本地提取了这一释义。

另外通过了 16 项单元测试和 Zotero 本地模拟接口测试。后者覆盖设置、密钥加密、选区渲染、流式响应、换词取消、重复选区缓存、研究偏好编辑与恢复、手动翻译、术语表和语境开关。重复划选命中缓存后，模拟接口收到的请求数保持不变。
