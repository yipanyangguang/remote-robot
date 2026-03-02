import robot from '@jitsi/robotjs';
import { Jimp } from 'jimp';
import type {
  RobotMessage,
  ResponseMessage,
  MouseMoveMessage,
  MouseClickMessage,
  MouseToggleMessage,
  ScrollMouseMessage,
  KeyTapMessage,
  KeyToggleMessage,
  TypeStringMessage,
  ScreenCaptureMessage,
  RunMacroMessage,
} from './types';
import { ActionType } from './types';
import { executeMacro, stopAllMacros, getRunningMacrosInfo } from './combos';

/**
 * 处理来自 WebSocket 的 robot 指令，返回执行结果。
 *
 * 所有 robotjs 调用统一收口在此函数，方便统一错误处理和日志记录。
 * 新增 action 时：
 *   1. 在 types.ts 中添加对应的 interface 和 ActionType
 *   2. 在此处补充对应的 case 分支
 */
/** 单次执行结果：属于普通 JSON 响应或二进制帧（ScreenCapture） */
export type HandlerResult = ResponseMessage | Buffer;

/** 纯查询类 action，不触发 stopAllMacros */
const QUERY_ACTIONS = new Set<ActionType>([
  ActionType.GetMousePos,
  ActionType.GetScreenSize,
  ActionType.ScreenCapture,
  ActionType.GetRunningMacros,
]);

export async function handleRobotMessage(msg: RobotMessage): Promise<HandlerResult> {
  // 任何非查询 action 到来时，先停止所有正在运行的操作组
  if (!QUERY_ACTIONS.has(msg.action)) {
    stopAllMacros();
  }

  try {
    switch (msg.action) {
      // ── 鼠标移动 ─────────────────────────────────────────────

      case ActionType.MouseMove: {
        // 瞬间将鼠标移动到目标坐标
        const { x, y } = msg as MouseMoveMessage;
        robot.moveMouse(x, y);
        return { success: true, action: msg.action };
      }

      case ActionType.MouseMoveSmooth: {
        // 平滑移动鼠标，模拟真实用户操作轨迹
        const { x, y } = msg as MouseMoveMessage;
        robot.moveMouseSmooth(x, y);
        return { success: true, action: msg.action };
      }

      // ── 鼠标点击 ─────────────────────────────────────────────

      case ActionType.MouseClick: {
        // 单击：robotjs 第二个参数 false 表示非双击
        const { button = 'left' } = msg as MouseClickMessage;
        robot.mouseClick(button, false);
        return { success: true, action: msg.action };
      }

      case ActionType.MouseDoubleClick: {
        // 双击：robotjs 第二个参数 true 表示双击
        const { button = 'left' } = msg as MouseClickMessage;
        robot.mouseClick(button, true);
        return { success: true, action: msg.action };
      }

      case ActionType.MouseToggle: {
        // 按下（down）或释放（up）鼠标键，常用于拖拽操作
        const { direction, button = 'left' } = msg as MouseToggleMessage;
        robot.mouseToggle(direction, button);
        return { success: true, action: msg.action };
      }

      case ActionType.ScrollMouse: {
        // x：水平滚动量；y：垂直滚动量（正数向下）
        const { x, y } = msg as ScrollMouseMessage;
        robot.scrollMouse(x, y);
        return { success: true, action: msg.action };
      }

      // ── 键盘操作 ─────────────────────────────────────────────

      case ActionType.KeyTap: {
        // 敲击按键，支持修饰键（modifier 统一转为数组传入）
        const { key, modifier } = msg as KeyTapMessage;
        if (modifier) {
          const mods = Array.isArray(modifier) ? modifier : [modifier];
          robot.keyTap(key, mods);
        } else {
          robot.keyTap(key);
        }
        return { success: true, action: msg.action };
      }

      case ActionType.KeyToggle: {
        // 按下或释放键盘按键，可精确控制组合键的时序
        const { key, direction, modifier } = msg as KeyToggleMessage;
        if (modifier) {
          const mods = Array.isArray(modifier) ? modifier : [modifier];
          robot.keyToggle(key, direction, mods);
        } else {
          robot.keyToggle(key, direction);
        }
        return { success: true, action: msg.action };
      }

      case ActionType.TypeString: {
        // 逐字符模拟键盘输入，适合输入大段文本
        const { text } = msg as TypeStringMessage;
        robot.typeString(text);
        return { success: true, action: msg.action };
      }

      // ── 信息查询 ─────────────────────────────────────────────

      case ActionType.GetMousePos: {
        // 返回当前鼠标坐标 { x, y }
        const pos = robot.getMousePos();
        return { success: true, action: msg.action, data: pos };
      }

      case ActionType.GetScreenSize: {
        // 返回屏幕分辨率 { width, height }
        const size = robot.getScreenSize();
        return { success: true, action: msg.action, data: size };
      }

      // ── 截图 ─────────────────────────────────────────────────

      case ActionType.ScreenCapture: {
        const { x1, y1, x2, y2, format = 'jpeg', quality = 75, scale = 1 } = msg as ScreenCaptureMessage;
        const left   = Math.min(x1, x2);
        const top    = Math.min(y1, y2);
        const width  = Math.abs(x2 - x1);
        const height = Math.abs(y2 - y1);

        // robotjs 返回 BGRA Buffer
        const capture = robot.screen.capture(left, top, width, height);

        // BGRA 转 RGBA，注意用 byteWidth 做行对齐
        const rgba = Buffer.alloc(width * height * 4);
        for (let row = 0; row < height; row++) {
          for (let col = 0; col < width; col++) {
            const src = row * capture.byteWidth + col * capture.bytesPerPixel;
            const dst = (row * width + col) * 4;
            rgba[dst + 0] = capture.image[src + 2]; // R ← B
            rgba[dst + 1] = capture.image[src + 1]; // G
            rgba[dst + 2] = capture.image[src + 0]; // B ← R
            rgba[dst + 3] = 255;                     // A
          }
        }

        // 构造 Jimp 图像，按需缩放
        const rawImage = new Jimp({ width, height, data: rgba });
        const clampedScale = Math.min(1, Math.max(0.1, scale));
        const image: InstanceType<typeof Jimp> = clampedScale < 1
          ? (rawImage.resize({ w: Math.round(width * clampedScale), h: Math.round(height * clampedScale) }) as unknown as InstanceType<typeof Jimp>)
          : rawImage;

        const outWidth  = image.width;
        const outHeight = image.height;

        // 编码为 JPEG 或 PNG 的原始字节（跳过 base64）
        const mime = format === 'png' ? 'image/png' : 'image/jpeg';
        const imgBuffer = format === 'png'
          ? await image.getBuffer('image/png')
          : await image.getBuffer('image/jpeg', { quality: Math.min(100, Math.max(1, quality)) });

        // 二进制帧格式：[4字节 uint32BE 头部长度][JSON 头部字节][图像字节]
        // 客户端可用： headerLen = buf.readUInt32BE(0); header = JSON.parse(buf.slice(4, 4+headerLen)); img = buf.slice(4+headerLen)
        const header = JSON.stringify({
          success: true,
          action: msg.action,
          width: outWidth,
          height: outHeight,
          format: mime,
          time: Date.now(),
        });
        const headerBuf = Buffer.from(header, 'utf8');
        const lenBuf    = Buffer.allocUnsafe(4);
        lenBuf.writeUInt32BE(headerBuf.length, 0);

        return Buffer.concat([lenBuf, headerBuf, imgBuffer]);
      }

      // ── 操作组 ─────────────────────────────────────────────────────

      case ActionType.RunMacro: {
        //「通用入口」：按 id 执行 combos.ts 中注册的操作组。
        // 如果希望每个操作组有独立的 action，请在 ActionType 中添加和删除此处的
        // 吹界并具体调用 executeMacro('具体id')。
        // 立即返回，操作组在后台异步执行。
        const { id } = msg as RunMacroMessage;
        const result = executeMacro(id);
        return { ...result, action: msg.action } as ResponseMessage;
      }

      case ActionType.Stop: {
        // 停止所有正在运行的操作组
        const running = getRunningMacrosInfo();
        stopAllMacros();
        return {
          success: true,
          action: msg.action,
          data: { stopped: running },
        };
      }

      case ActionType.GetRunningMacros: {
        // 返回当前异步执行中的操作组列表，含 id 和 comment
        return {
          success: true,
          action: msg.action,
          data: { running: getRunningMacrosInfo() },
        };
      }

      default: {
        // 理论上 TypeScript 已穷举所有 case，此处作为运行时保底
        return {
          success: false,
          action: (msg as RobotMessage).action,
          error: `未知 action: ${(msg as RobotMessage).action}`,
        };
      }
    }
  } catch (err) {
    // 捕获 robotjs 执行异常（如权限不足、坐标越界等），统一返回错误信息
    return {
      success: false,
      action: msg.action,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}
