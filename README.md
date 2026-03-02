# remote-robot

通过 WebSocket 远程控制本机鼠标和键盘的 Node.js 服务，基于 TypeScript + [@jitsi/robotjs](https://github.com/jitsi/robotjs) + [ws](https://github.com/websockets/ws) 实现。

## 项目结构

```
remote-robot/
├── src/
│   ├── index.ts          # WebSocket 服务入口
│   ├── robotHandler.ts   # robot 指令分发处理
│   ├── combos.ts         # 操作组（宏）配置与执行引擎
│   └── types.ts          # 消息类型定义
├── dist/                 # 编译输出（tsc 生成）
├── package.json
└── tsconfig.json
```

## 快速开始

```bash
# 安装依赖
npm install

# 开发模式（ts-node 直接运行）
npm run dev

# 编译
npm run build

# 运行编译产物
npm start
```

默认监听 `0.0.0.0:8080`，可通过环境变量覆盖：

```bash
PORT=9000 HOST=127.0.0.1 npm run dev
```

---

## 消息协议

客户端通过 WebSocket 发送 **JSON 字符串**，服务端执行后返回结果。

### 统一响应格式

```json
{ "success": true,  "action": "mouseMove" }
{ "success": true,  "action": "getMousePos", "data": { "x": 100, "y": 200 } }
{ "success": false, "action": "keyTap", "error": "错误信息" }
```

---

## 所有 action 示例

### 鼠标移动

```js
// 瞬间移动到 (500, 300)
ws.send(JSON.stringify({ action: 'mouseMove', x: 500, y: 300 }));

// 平滑移动到 (800, 600)，模拟真实鼠标轨迹
ws.send(JSON.stringify({ action: 'mouseMoveSmooth', x: 800, y: 600 }));
```

### 鼠标点击

```js
// 左键单击（button 默认 "left"）
ws.send(JSON.stringify({ action: 'mouseClick' }));

// 右键单击
ws.send(JSON.stringify({ action: 'mouseClick', button: 'right' }));

// 左键双击
ws.send(JSON.stringify({ action: 'mouseDoubleClick' }));

// 按下鼠标左键（用于拖拽开始）
ws.send(JSON.stringify({ action: 'mouseToggle', direction: 'down', button: 'left' }));

// 释放鼠标左键（用于拖拽结束）
ws.send(JSON.stringify({ action: 'mouseToggle', direction: 'up', button: 'left' }));
```

### 鼠标滚轮

```js
// 向下滚动 3 格
ws.send(JSON.stringify({ action: 'scrollMouse', x: 0, y: 3 }));

// 向上滚动 3 格
ws.send(JSON.stringify({ action: 'scrollMouse', x: 0, y: -3 }));

// 向右水平滚动
ws.send(JSON.stringify({ action: 'scrollMouse', x: 5, y: 0 }));
```

### 键盘操作

```js
// 敲击单个按键
ws.send(JSON.stringify({ action: 'keyTap', key: 'enter' }));

// 敲击带单个修饰键（macOS 复制）
ws.send(JSON.stringify({ action: 'keyTap', key: 'c', modifier: 'command' }));

// 敲击带多个修饰键（Ctrl+Shift+Alt+T）
ws.send(JSON.stringify({ action: 'keyTap', key: 't', modifier: ['ctrl', 'shift', 'alt'] }));

// 按下 Shift 键（不释放，用于组合操作）
ws.send(JSON.stringify({ action: 'keyToggle', key: 'shift', direction: 'down' }));

// 释放 Shift 键
ws.send(JSON.stringify({ action: 'keyToggle', key: 'shift', direction: 'up' }));

// 输入一段文本
ws.send(JSON.stringify({ action: 'typeString', text: 'Hello, World!' }));
```

### 信息查询

```js
// 查询当前鼠标坐标 → data: { x, y }
ws.send(JSON.stringify({ action: 'getMousePos' }));

// 查询屏幕分辨率 → data: { width, height }
ws.send(JSON.stringify({ action: 'getScreenSize' }));
```

### 截图

截图响应为**二进制 WebSocket 帧**（Binary Frame），不是 JSON，格式如下：

```
[4字节 uint32BE: 头部JSON长度][头部JSON字节][JPEG/PNG 图像字节]
```

头部 JSON 示例：
```json
{ "success": true, "action": "screenCapture", "width": 800, "height": 500, "format": "image/jpeg", "time": 1234567890 }
```

**请求参数：**

| 参数 | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `x1`, `y1`, `x2`, `y2` | number | 必填 | 截图区域对角坐标，顺序不限 |
| `format` | `'jpeg'` \| `'png'` | `'jpeg'` | 图片格式，jpeg 体积约为 png 的 1/5 |
| `quality` | 1～100 | `75` | JPEG 压缩质量 |
| `scale` | 0.1～1 | `1` | 缩放比例，`0.5` 即宽高各缩半 |

**请求示例：**

```js
// 默认配置（JPEG q=75，不缩放）
ws.send(JSON.stringify({ action: 'screenCapture', x1: 0, y1: 0, x2: 1920, y2: 1080 }));

// 低带宽轮询：缩放 50% + 低质量，体积约为原始的 1/20
ws.send(JSON.stringify({ action: 'screenCapture', x1: 0, y1: 0, x2: 1920, y2: 1080, scale: 0.5, quality: 60 }));

// 指定区域截图，PNG 无损
ws.send(JSON.stringify({ action: 'screenCapture', x1: 100, y1: 100, x2: 800, y2: 600, format: 'png' }));
```

**客户端接收与渲染：**

```js
const img = document.createElement('img');

ws.onmessage = (e) => {
  if (e.data instanceof ArrayBuffer) {
    // 二进制帧 → 截图
    const buf = new Uint8Array(e.data);
    const headerLen = new DataView(e.data).getUint32(0);       // 读取头部长度
    const headerStr = new TextDecoder().decode(buf.slice(4, 4 + headerLen));
    const header = JSON.parse(headerStr);                       // { success, width, height, format, time }
    const imgBytes = buf.slice(4 + headerLen);                  // 纯图像字节

    const blob = new Blob([imgBytes], { type: header.format });
    const url = URL.createObjectURL(blob);
    const oldUrl = img.src;
    img.src = url;
    if (oldUrl) URL.revokeObjectURL(oldUrl);                    // 释放上一帧内存
  } else {
    // JSON 帧 → 其他 action 的响应
    const res = JSON.parse(e.data);
    console.log(res);
  }
};
```

**客户端轮询截图（实时屏幕）：**

```js
let streaming = false;

async function startStream(x1, y1, x2, y2, fps = 10) {
  streaming = true;
  const interval = 1000 / fps;

  while (streaming) {
    const t = Date.now();
    // 用 Promise 等待本帧响应，再发下一帧，天然防止请求堆积
    await new Promise(resolve => {
      ws.send(JSON.stringify({ action: 'screenCapture', x1, y1, x2, y2, scale: 0.75, quality: 70 }));
      ws.once('message', resolve);
    });
    // 用实际耗时修正间隔，稳定帧率
    const elapsed = Date.now() - t;
    await new Promise(r => setTimeout(r, Math.max(0, interval - elapsed)));
  }
}

function stopStream() { streaming = false; }
```

### 操作组（宏）

```js
// 执行已注册的操作组（通用入口）
ws.send(JSON.stringify({ action: 'runMacro', id: 'autoClick' }));

// 停止所有正在运行的操作组 → data: { stopped: ['autoClick', ...] }
ws.send(JSON.stringify({ action: 'stop' }));
```

---

## 操作组配置（combos.ts）

在 `src/combos.ts` 的 `MACROS` 对象中注册操作组，然后在 `robotHandler.ts` 中添加对应 case 即可调用。

### 步骤类型一览

| `type` | 说明 | 关键字段 |
|---|---|---|
| `mouseMove` | 移动鼠标 | `x`, `y`, `smooth?`（平滑） |
| `mouseClick` | 单击 / 双击 | `button?`, `double?` |
| `mouseHold` | 按住鼠标（自动释放或持续到 stop） | `button?`, `duration?`（毫秒） |
| `scroll` | 滚轮 | `x`, `y` |
| `keyTap` | 敲击按键 | `key`, `modifier?` |
| `keyHold` | 按住按键（自动释放或持续到 stop） | `key`, `modifier?`, `duration?`（毫秒） |
| `typeString` | 输入文本 | `text` |
| `delay` | 纯等待 | `ms`, `random?`（±偏移毫秒） |

每步可附加 `delay: { ms, random? }`，实际等待时间为 `ms ± random` 范围内的随机值。

### 示例 1：移动鼠标后点击

```ts
// src/combos.ts → MACROS
'moveAndClick': {
  id: 'moveAndClick',
  steps: [
    { step: { type: 'mouseMove', x: 500, y: 300 }, delay: { ms: 100 } },
    { step: { type: 'mouseClick' } },
  ],
},
```

```ts
// src/robotHandler.ts → switch-case 中手动添加
case ActionType.MoveAndClick: {
  return executeMacro('moveAndClick');
}
```

```ts
// src/types.ts → ActionType 枚举中注册（可选，也可直接用 runMacro 通用入口）
MoveAndClick = 'moveAndClick',
```

---

### 示例 2：按住空格 3 秒后自动释放

```ts
'holdSpace3s': {
  id: 'holdSpace3s',
  steps: [
    { step: { type: 'keyHold', key: 'space', duration: 3000 } },
  ],
},
```

---

### 示例 3：无限按住空格（直到发送 stop）

```ts
'holdSpaceForever': {
  id: 'holdSpaceForever',
  steps: [
    { step: { type: 'keyHold', key: 'space' } },
  ],
},
```

发送 stop 停止：
```js
ws.send(JSON.stringify({ action: 'stop' }));
```

---

### 示例 4：无限循环自动点击，间隔 500±100 ms

```ts
'autoClick': {
  id: 'autoClick',
  loop: true,                          // 无限循环
  loopDelay: { ms: 500, random: 100 }, // 每轮间隔 400~600 ms
  steps: [
    { step: { type: 'mouseClick' } },
  ],
},
```

---

### 示例 5：循环执行 5 次——移动、等待、点击

```ts
'moveAndClick5': {
  id: 'moveAndClick5',
  loop: 5,                           // 重复 5 次
  loopDelay: { ms: 300 },            // 每轮结束后等 300 ms
  steps: [
    { step: { type: 'mouseMove', x: 800, y: 400 }, delay: { ms: 150, random: 50 } },
    { step: { type: 'mouseClick' },                 delay: { ms: 100 } },
  ],
},
```

---

### 示例 6：组合键序列——先按住 Shift，再点击，再松开

```ts
'shiftClick': {
  id: 'shiftClick',
  steps: [
    { step: { type: 'keyHold', key: 'shift', duration: 500 },
      delay: { ms: 50 } },
    { step: { type: 'mouseClick' } },
  ],
},
```

---

## 注意事项

- macOS 需要在「系统设置 → 隐私与安全 → 辅助功能」中授权运行本程序的终端/IDE。
- robotjs 是原生模块，`npm install` 时会自动编译，需要 Xcode Command Line Tools。
- `keyHold` / `mouseHold` 不设置 `duration` 时会无限持续，务必通过 `stop` 指令或操作组自然结束来释放按键，避免系统卡死。
