/**
 * 实时鼠标位置追踪脚本
 *
 * 直接运行：
 *   npx ts-node src/trackMouse.ts
 *
 * 可通过环境变量调整采样间隔（毫秒），默认 100ms：
 *   INTERVAL=50 npx ts-node src/trackMouse.ts
 */

import robot from '@jitsi/robotjs';

const INTERVAL = Number(process.env.INTERVAL) || 100;

console.log(`[trackMouse] 开始追踪鼠标位置，采样间隔 ${INTERVAL}ms，按 Ctrl+C 退出\n`);

let lastX = -1;
let lastY = -1;

const timer = setInterval(() => {
  const { x, y } = robot.getMousePos();

  // 仅在坐标发生变化时输出，避免刷屏
  if (x !== lastX || y !== lastY) {
    const timestamp = new Date().toLocaleTimeString('zh-CN', { hour12: false });
    process.stdout.write(`\r[${timestamp}]  x: ${String(x).padStart(5)}  y: ${String(y).padStart(5)}   `);
    lastX = x;
    lastY = y;
  }
}, INTERVAL);

// 优雅退出：清理定时器，换行保留最后一条输出
process.on('SIGINT', () => {
  clearInterval(timer);
  console.log('\n[trackMouse] 已停止追踪');
  process.exit(0);
});
