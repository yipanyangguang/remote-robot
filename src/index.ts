import { WebSocketServer, WebSocket } from 'ws';
import { handleRobotMessage } from './robotHandler';
import type { RobotMessage } from './types';

// 监听地址和端口，支持通过环境变量覆盖
// 示例：PORT=9000 HOST=127.0.0.1 npm run dev
const PORT = Number(process.env.PORT) || 8080;
const HOST = process.env.HOST || '0.0.0.0';

// 创建 WebSocket 服务器实例
const wss = new WebSocketServer({ host: HOST, port: PORT });

console.log(`[remote-robot] WebSocket server listening on ws://${HOST}:${PORT}`);

// 监听客户端连接事件
wss.on('connection', (ws: WebSocket, req) => {
  const clientIp = req.socket.remoteAddress ?? 'unknown';
  console.log(`[+] Client connected: ${clientIp}`);

  // 监听来自该客户端的消息
  ws.on('message', async (raw) => {
    let msg: RobotMessage;

    // 第一步：解析 JSON，格式非法时直接返回错误，不继续处理
    try {
      msg = JSON.parse(raw.toString()) as RobotMessage;
    } catch {
      ws.send(JSON.stringify({ success: false, error: 'Invalid JSON' }));
      return;
    }

    console.log(`[>] ${clientIp} => ${msg.action}`, msg);

    // 第二步：将消息交给 robotHandler 执行对应的 robotjs 操作
    const response = await handleRobotMessage(msg);

    // 第三步：根据返回类型决定发送方式
    // - Buffer 表示二进制帧（屏幕截图），直接以 binary 射出，节省 base64 的 33% 开销
    // - 屏幕截图二进制帧格式： [4字节 uint32BE 头部JSON长度][JSON 头部字节][JPEG/PNG 字节]
    if (Buffer.isBuffer(response)) {
      ws.send(response);
    } else {
      console.log(`[<] ${clientIp} <= ${JSON.stringify(response)}`);
      ws.send(JSON.stringify(response));
    }
  });

  // 客户端断开连接时记录日志
  ws.on('close', () => {
    console.log(`[-] Client disconnected: ${clientIp}`);
  });

  // 连接级别错误（如网络中断）
  ws.on('error', (err) => {
    console.error(`[!] Error from ${clientIp}:`, err.message);
  });
});

// 服务器级别错误（如端口被占用）
wss.on('error', (err) => {
  console.error('[!] WebSocket server error:', err);
});

// 捕获 Ctrl+C 信号，等待所有连接关闭后再退出，避免强行终止
process.on('SIGINT', () => {
  console.log('\n[remote-robot] Shutting down...');
  wss.close(() => process.exit(0));
});
