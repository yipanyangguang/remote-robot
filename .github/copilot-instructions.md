<!-- Use this file to provide workspace-specific custom instructions to Copilot. -->

## 项目说明

TypeScript + Node.js 项目，通过 WebSocket 接收指令，调用 @jitsi/robotjs 控制本机鼠标和键盘。

## 关键文件

- `src/index.ts` — WebSocket 服务入口，监听连接和消息
- `src/robotHandler.ts` — 将 RobotMessage 分发到对应 robotjs API
- `src/types.ts` — 所有消息类型的 TypeScript 定义

## 开发规范

- 所有 robot 操作通过 `handleRobotMessage` 统一处理
- 新增 action 时需同步更新 `types.ts` 中的 `ActionType` 和 `RobotMessage` 联合类型
- 保持 `robotHandler.ts` 中 switch-case 的穷举完整性
