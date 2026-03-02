/**
 * 操作组（宏）配置与执行引擎
 *
 * 使用步骤：
 *   1. 在下方 MACROS 注册表中定义操作组，为其指定唯一 id。
 *   2. 在 types.ts 的 ActionType 枚举中添加对应值。
 *   3. 在 robotHandler.ts 的 switch-case 中手动添加对应 case：
 *
 *      case ActionType.YourMacroName: {
 *        return executeMacro('yourMacroId');
 *      }
 */

import robot from "@jitsi/robotjs";

// ── 延迟配置 ──────────────────────────────────────────────────────────────

/**
 * 延迟时间配置。
 * 实际延迟 = ms + random × [-1, 1]（毫秒），结果不低于 0。
 */
export interface DelayConfig {
  /** 基础延迟（毫秒） */
  ms: number;
  /** 随机偏移上限，实际偏移在 [-random, +random] 内均匀随机（毫秒） */
  random?: number;
}

/** keyHold 模拟 key-repeat 的间隔（毫秒），类似系统键盘重复速率 */
const KEY_REPEAT_INTERVAL = 30;

function resolveDelay(cfg: DelayConfig): number {
  const offset = cfg.random ? cfg.random * (Math.random() * 2 - 1) : 0;
  return Math.max(0, Math.round(cfg.ms + offset));
}

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new DOMException('Aborted', 'AbortError'));
      return;
    }
    const timer = setTimeout(resolve, ms);
    signal.addEventListener(
      'abort',
      () => {
        clearTimeout(timer);
        reject(new DOMException('Aborted', 'AbortError'));
      },
      { once: true },
    );
  });
}

// ── 单步类型定义 ──────────────────────────────────────────────────────────

/** 瞬间移动或平滑移动鼠标 */
export interface StepMouseMove {
  type: 'mouseMove';
  x: number;
  y: number;
  /** true = 平滑移动，默认 false（瞬间） */
  smooth?: boolean;
}

/** 鼠标单击或双击 */
export interface StepMouseClick {
  type: 'mouseClick';
  button?: 'left' | 'right' | 'middle';
  /** true = 双击，默认 false */
  double?: boolean;
}

/**
 * 按住鼠标键一段时间后自动释放（或持续到 stop 指令）。
 * duration 未指定时保持按下，直到收到 stop。
 */
export interface StepMouseHold {
  type: 'mouseHold';
  button?: 'left' | 'right' | 'middle';
  /** 持续时间（毫秒）；不填 = 无限持续直到 stop */
  duration?: number;
}

/** 鼠标滚轮滚动 */
export interface StepScroll {
  type: 'scroll';
  /** 水平滚动量（正数向右） */
  x: number;
  /** 垂直滚动量（正数向下） */
  y: number;
}

/** 瞬间敲击键盘按键 */
export interface StepKeyTap {
  type: 'keyTap';
  key: string;
  modifier?: string | string[];
}

/**
 * 按住键盘按键一段时间后自动释放（或持续到 stop 指令）。
 * duration 未指定时保持按下，直到收到 stop。
 */
export interface StepKeyHold {
  type: 'keyHold';
  key: string;
  modifier?: string | string[];
  /** 持续时间（毫秒）；不填 = 无限持续直到 stop */
  duration?: number;
}

/** 模拟键盘输入一段文本 */
export interface StepTypeString {
  type: 'typeString';
  text: string;
}

/** 纯等待步骤（支持随机偏移） */
export interface StepDelay {
  type: 'delay';
  ms: number;
  /** 随机偏移上限（毫秒） */
  random?: number;
}

/** 所有可配置的步骤类型 */
export type MacroStep =
  | StepMouseMove
  | StepMouseClick
  | StepMouseHold
  | StepScroll
  | StepKeyTap
  | StepKeyHold
  | StepTypeString
  | StepDelay;

/** 单个步骤配置：步骤本体 + 执行完后的等待时间 */
export interface MacroStepConfig {
  step: MacroStep;
  /**
   * 执行完本步骤后额外等待的时间。
   * 支持随机偏移，例如 { ms: 200, random: 50 } 表示等待 150~250 ms。
   */
  delay?: DelayConfig;
}

// ── 操作组配置 ────────────────────────────────────────────────────────────

export interface MacroConfig {
  /** 操作组唯一标识，需与 ActionType 中注册的值一致 */
  id: string;
  /** 备注说明，描述该操作组的用途，会在查询运行状态时一并返回 */
  comment?: string;
  /**
   * 循环次数：
   *   - 不填 / 1：执行一次
   *   - number > 1：重复执行 N 次
   *   - true：无限循环，直到收到 stop
   */
  loop?: boolean | number;
  /** 每次循环结束后的等待时间（最后一轮不等待） */
  loopDelay?: DelayConfig;
  steps: MacroStepConfig[];
}

// ── 操作组注册表 ──────────────────────────────────────────────────────────

/**
 * 在此处定义所有操作组。
 *
 * 示例（定义完后注释删除即可启用）：
 *
 * @example
 * 'clickAndEnter': {
 *   id: 'clickAndEnter',
 *   steps: [
 *     { step: { type: 'mouseClick' },               delay: { ms: 100 } },
 *     { step: { type: 'keyTap', key: 'enter' } },
 *   ],
 * },
 *
 * @example 持续按住空格 3 秒
 * 'holdSpace3s': {
 *   id: 'holdSpace3s',
 *   steps: [
 *     { step: { type: 'keyHold', key: 'space', duration: 3000 } },
 *   ],
 * },
 *
 * @example 无限按住空格（直到 stop）
 * 'holdSpaceForever': {
 *   id: 'holdSpaceForever',
 *   steps: [
 *     { step: { type: 'keyHold', key: 'space' } },
 *   ],
 * },
 *
 * @example 无限循环点击，每次间隔 500±100 ms
 * 'autoClick': {
 *   id: 'autoClick',
 *   loop: true,
 *   loopDelay: { ms: 500, random: 100 },
 *   steps: [
 *     { step: { type: 'mouseClick' } },
 *   ],
 * },
 */
export const MACROS: Record<string, MacroConfig> = {
  // ↓ 在此处添加你的操作组 ↓

  /** 鼠标移动到 runJs 输入 console.log('hello world') */
  group1: {
    id: 'group1',
    comment: '鼠标移到 runJs 输入 qwesd，无限循环',
    loop: true,
    steps: [
      {
        step: { type: 'mouseMove', x: 200, y: 200, smooth: false },
        delay: { ms: 10 * 1000 },
      },
      {
        step: { type: 'mouseClick' },
        delay: { ms: 500 },
      },
      {
        step: { type: 'typeString', text: "qwesd" },
      }
    ]
  },

  /** 鼠标移动到 runJs 持续按下空格 2秒 */
  group2: {
    id: 'group2',
    comment: '鼠标移到指定位置后持续按下 i 键 5 秒',
    steps: [
      {
        step: { type: 'mouseMove', x: 200, y: 200, smooth: false },
        delay: { ms: 1 * 1000 },
      },
      {
        step: { type: 'mouseClick' },
        delay: { ms: 500 },
      },
      { step: { type: 'keyHold', key: 'i', duration: 5 * 1000 } }
    ],
  },

  /** 鼠标移动到 runJs 进行滚动 */
  group3: {
    id: 'group3',
    steps: [
      {
        step: { type: 'mouseMove', x: 200, y: 200, smooth: false },
        delay: { ms: 1 * 1000 },
      },
      {
        step: { type: 'mouseClick' },
        delay: { ms: 500 },
      },
      {
        step: { type: 'scroll', x: 0, y: -400 },
      }
    ]
  }
};

// ── 运行时状态 ────────────────────────────────────────────────────────────

interface RunningEntry {
  controller: AbortController;
  comment?: string;
}

/** 当前正在运行的宏，key 为宏 id */
const runningMacros = new Map<string, RunningEntry>();

// ── 步骤执行器 ────────────────────────────────────────────────────────────

async function executeStep(step: MacroStep, signal: AbortSignal): Promise<void> {
  if (signal.aborted) throw new DOMException('Aborted', 'AbortError');

  switch (step.type) {
    case 'mouseMove':
      step.smooth
        ? robot.moveMouseSmooth(step.x, step.y)
        : robot.moveMouse(step.x, step.y);
      break;

    case 'mouseClick':
      robot.mouseClick(step.button ?? 'left', step.double ?? false);
      break;

    case 'mouseHold': {
      const btn = step.button ?? 'left';
      robot.mouseToggle('down', btn);
      try {
        if (step.duration !== undefined) {
          await sleep(step.duration, signal);
        } else {
          // 无限持续，等待 abort 信号
          await new Promise<void>((_, reject) => {
            signal.addEventListener(
              'abort',
              () => reject(new DOMException('Aborted', 'AbortError')),
              { once: true },
            );
          });
        }
      } finally {
        robot.mouseToggle('up', btn);
      }
      break;
    }

    case 'scroll':
      robot.scrollMouse(step.x, step.y);
      break;

    case 'keyTap': {
      const mods = step.modifier
        ? Array.isArray(step.modifier) ? step.modifier : [step.modifier]
        : undefined;
      mods ? robot.keyTap(step.key, mods) : robot.keyTap(step.key);
      break;
    }

    case 'keyHold': {
      // macOS 上 keyToggle('down') 只发一次 keydown 事件，系统不会自动触发 key-repeat。
      // 因此用循环 keyTap 来模拟"持续按住并重复输入"的效果。
      const mods = step.modifier
        ? Array.isArray(step.modifier) ? step.modifier : [step.modifier]
        : undefined;

      if (step.duration !== undefined) {
        // 有限时长：循环 keyTap 直到 duration 耗尽或被 abort
        const end = Date.now() + step.duration;
        while (Date.now() < end && !signal.aborted) {
          mods ? robot.keyTap(step.key, mods) : robot.keyTap(step.key);
          await sleep(KEY_REPEAT_INTERVAL, signal).catch(() => {});
        }
      } else {
        // 无限持续：循环 keyTap 直到 abort
        while (!signal.aborted) {
          mods ? robot.keyTap(step.key, mods) : robot.keyTap(step.key);
          await sleep(KEY_REPEAT_INTERVAL, signal).catch(() => {});
        }
      }
      break;
    }

    case 'typeString':
      robot.typeString(step.text);
      break;

    case 'delay':
      await sleep(resolveDelay({ ms: step.ms, random: step.random }), signal);
      break;
  }
}

// ── 公开 API ──────────────────────────────────────────────────────────────

/**
 * 执行指定 id 的操作组。
 * 若同 id 的操作组已在运行，先停止旧实例再启动新实例。
 *
 * 在 robotHandler.ts 中这样调用：
 * ```ts
 * case ActionType.YourMacroName: {
 *   return executeMacro('yourMacroId');
 * }
 * ```
 */
/** 内部异步执行体，独立运行不阻塞调用方 */
async function _runMacro(config: MacroConfig, signal: AbortSignal): Promise<void> {
  try {
    const loopCount: number =
      config.loop === true ? Infinity
        : typeof config.loop === 'number' ? config.loop
          : 1;

    for (let i = 0; i < loopCount; i++) {
      if (signal.aborted) break;

      for (const stepCfg of config.steps) {
        if (signal.aborted) break;
        await executeStep(stepCfg.step, signal);
        if (stepCfg.delay) {
          await sleep(resolveDelay(stepCfg.delay), signal);
        }
      }

      // 最后一轮或已中止时不等待 loopDelay
      if (config.loopDelay && i < loopCount - 1 && !signal.aborted) {
        await sleep(resolveDelay(config.loopDelay), signal);
      }
    }
  } catch (err) {
    if ((err as DOMException).name !== 'AbortError') {
      console.error(`[macro:${config.id}] 执行异常:`, err);
    }
  } finally {
    runningMacros.delete(config.id);
  }
}

/**
 * 启动指定 id 的操作组，**立即返回**，不等待执行完成。
 * 若同 id 的操作组已在运行，先停止旧实例再启动新实例。
 */
export function executeMacro(
  id: string,
): { success: boolean; action: string; error?: string } {
  const config = MACROS[id];
  if (!config) {
    return { success: false, action: id, error: `未找到操作组: ${id}` };
  }

  // 停止同 id 的旧实例（如有）
  runningMacros.get(id)?.controller.abort();

  const controller = new AbortController();
  runningMacros.set(id, { controller, comment: config.comment });

  // fire-and-forget：异步执行，不阻塞当前调用
  _runMacro(config, controller.signal);

  return { success: true, action: id };
}

/** 停止指定 id 的操作组 */
export function stopMacro(id: string): void {
  runningMacros.get(id)?.controller.abort();
  runningMacros.delete(id);
}

/** 停止所有正在运行的操作组 */
export function stopAllMacros(): void {
  for (const entry of runningMacros.values()) {
    entry.controller.abort();
  }
  runningMacros.clear();
}

/** 返回当前正在运行的操作组信息列表 */
export function getRunningMacrosInfo(): { id: string; comment?: string }[] {
  return [...runningMacros.entries()].map(([id, entry]) => ({
    id,
    comment: entry.comment,
  }));
}
