# DSH × Calibre-Web Agent

Calibre-Web **全站 Agent 集成插件**。保留 Calibre-Web 原生界面、现有书库、账户和权限。阅读器是后续场景，不是插件入口或 V1 依赖。

当前是仓库起点：包含 [V1 设计与验收](docs/v1.md)、可执行的上下文契约和单元测试，**还不是可安装的 DSH 插件**，没有接入真实书库。

## 首个可用闭环

原生书籍列表／搜索 → 附带当前页和明确选择的书籍 ID → Agent 按权限查询书籍和书架 → 用户确认书架变更 → Calibre-Web 执行 → 界面同步刷新。详情查看也纳入第一阶段。元数据先分析、后写入；删除不进入 V1。

```sh
npm test
```

需要 Node.js 22+，无需安装依赖。没有凭证、真实书库或上游源码。对外分发前再决定许可证，并核对 [Calibre-Web](https://github.com/janeczku/calibre-web) 与 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) 的许可和所选接入方式。
