/**
 * WebSocket 消息类型定义
 * 客户端发送 JSON 格式的指令，服务端解析后交由 robotHandler 执行。
 */

/** 所有支持的操作类型枚举（枚举值与 JSON 中的 action 字符串一致，方便客户端直接传值） */
export enum ActionType {
  /** 平滑移动鼠标（有动画过渡） */
  MouseMoveSmooth = 'mouseMoveSmooth',
  /** 瞬间移动鼠标到指定坐标 */
  MouseMove = 'mouseMove',
  /** 鼠标单击 */
  MouseClick = 'mouseClick',
  /** 鼠标双击 */
  MouseDoubleClick = 'mouseDoubleClick',
  /** 按下或释放鼠标键 */
  MouseToggle = 'mouseToggle',
  /** 滚轮滚动 */
  ScrollMouse = 'scrollMouse',
  /** 瞬间敲击键盘按键 */
  KeyTap = 'keyTap',
  /** 按下或释放键盘按键 */
  KeyToggle = 'keyToggle',
  /** 输入一段字符串 */
  TypeString = 'typeString',
  /** 查询当前鼠标坐标 */
  GetMousePos = 'getMousePos',
  /** 查询屏幕分辨率 */
  GetScreenSize = 'getScreenSize',
  /** 截取指定区域屏幕，返回 base64 PNG */
  ScreenCapture = 'screenCapture',
  /**
   * 执行一个操作组（宏）。
   * 操作组须先在 combos.ts 的 MACROS 注册表中定义，
   * 并在 robotHandler.ts 中手动添加对应 case 才可调用。
   */
  RunMacro = 'runMacro',
  /** 停止所有正在运行的操作组 */
  Stop = 'stop',
  /** 查询当前正在运行的操作组，返回 id 和 comment 列表 */
  GetRunningMacros = 'getRunningMacros',
}

/** 所有消息的基础结构，包含必填的 action 字段 */
export interface BaseMessage {
  action: ActionType;
}

/** 移动鼠标：瞬间移动（MouseMove）或平滑移动（MouseMoveSmooth） */
export interface MouseMoveMessage extends BaseMessage {
  action: ActionType.MouseMove | ActionType.MouseMoveSmooth;
  /** 目标 X 坐标（像素，相对屏幕左上角） */
  x: number;
  /** 目标 Y 坐标（像素，相对屏幕左上角） */
  y: number;
}

/** 鼠标点击：单击（MouseClick）或双击（MouseDoubleClick） */
export interface MouseClickMessage extends BaseMessage {
  action: ActionType.MouseClick | ActionType.MouseDoubleClick;
  /** 鼠标按钮，默认 "left" */
  button?: 'left' | 'right' | 'middle';
}

/** 按下或释放鼠标键，可用于实现拖拽等操作 */
export interface MouseToggleMessage extends BaseMessage {
  action: ActionType.MouseToggle;
  /** "down" 按下 / "up" 释放 */
  direction: 'down' | 'up';
  /** 鼠标按钮，默认 "left" */
  button?: 'left' | 'right' | 'middle';
}

/** 鼠标滚轮滚动 */
export interface ScrollMouseMessage extends BaseMessage {
  action: ActionType.ScrollMouse;
  /** 水平滚动量（正数向右） */
  x: number;
  /** 垂直滚动量（正数向下） */
  y: number;
}

/** 瞬间敲击键盘按键，可同时按下修饰键 */
export interface KeyTapMessage extends BaseMessage {
  action: ActionType.KeyTap;
  /** 按键名称，例如 "a"、"enter"、"f5" */
  key: string;
  /** 修饰键，例如 "command"、"ctrl"、["shift", "alt"] */
  modifier?: string | string[];
}

/** 按下或释放键盘按键，可用于组合键的精细控制 */
export interface KeyToggleMessage extends BaseMessage {
  action: ActionType.KeyToggle;
  /** 按键名称 */
  key: string;
  /** "down" 按下 / "up" 释放 */
  direction: 'down' | 'up';
  /** 修饰键 */
  modifier?: string | string[];
}

/** 直接输入一段文本（逐字符模拟键盘输入） */
export interface TypeStringMessage extends BaseMessage {
  action: ActionType.TypeString;
  /** 要输入的文本内容 */
  text: string;
}

/** 查询当前鼠标光标的屏幕坐标 */
export interface GetMousePosMessage extends BaseMessage {
  action: ActionType.GetMousePos;
}

/** 查询屏幕分辨率（宽 × 高） */
export interface GetScreenSizeMessage extends BaseMessage {
  action: ActionType.GetScreenSize;
}

/**
 * 截取指定矩形区域的屏幕内容。
 * 坐标以屏幕左上角为原点，传入对角两点即可，顺序不限。
 *
 * 响应为 **二进制 WebSocket 帧**，格式：
 *   [4字节 uint32BE = 头部JSON长度][头部JSON字节][JPEG/PNG 图像字节]
 * 头部JSON：{ success, action, width, height, format, time }
 */
export interface ScreenCaptureMessage extends BaseMessage {
  action: ActionType.ScreenCapture;
  /** 矩形左上角 X 坐标 */
  x1: number;
  /** 矩形左上角 Y 坐标 */
  y1: number;
  /** 矩形右下角 X 坐标 */
  x2: number;
  /** 矩形右下角 Y 坐标 */
  y2: number;
  /** 图片格式，默认 jpeg（体积远小于 png） */
  format?: 'jpeg' | 'png';
  /** JPEG 序之 1～100，默认 75（仅 format=jpeg 时生效） */
  quality?: number;
  /**
   * 缩放比例 0.1～1，默认 1（不缩放）。
   * 例如 0.5 则宽高各缩半，像素数变为 1/4，体积成比例下降。
   */
  scale?: number;
}

/**
 * 执行一个已在 MACROS 注册并在 robotHandler.ts 手动添加 case 的操作组。
 *
 * 在 robotHandler.ts 中每个操作组需要独立的 case：
 * ```ts
 * case ActionType.YourMacroName: {
 *   return executeMacro('yourMacroId');
 * }
 * ```
 */
export interface RunMacroMessage extends BaseMessage {
  action: ActionType.RunMacro;
  /** 操作组 id，须与 combos.ts 中 MACROS 的 key 一致 */
  id: string;
}

/** 停止所有正在运行的操作组 */
export interface StopMessage extends BaseMessage {
  action: ActionType.Stop;
}

/** 查询当前正在运行的操作组列表 */
export interface GetRunningMacrosMessage extends BaseMessage {
  action: ActionType.GetRunningMacros;
}

/**
 * 所有合法的客户端请求消息联合类型。
 * 新增 action 时需在此处补充对应的 interface。
 */
export type RobotMessage =
  | MouseMoveMessage
  | MouseClickMessage
  | MouseToggleMessage
  | ScrollMouseMessage
  | KeyTapMessage
  | KeyToggleMessage
  | TypeStringMessage
  | GetMousePosMessage
  | GetScreenSizeMessage
  | ScreenCaptureMessage
  | RunMacroMessage
  | StopMessage
  | GetRunningMacrosMessage;

/** 服务端返回给客户端的统一响应结构 */
export interface ResponseMessage {
  /** 操作是否成功 */
  success: boolean;
  /** 对应的请求 action，便于客户端匹配回调 */
  action: ActionType;
  /** 查询类操作的返回数据（如鼠标坐标、屏幕尺寸） */
  data?: unknown;
  /** 失败时的错误信息 */
  error?: string;
}
