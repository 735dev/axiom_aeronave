import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { armNoticeSound, noticeSoundUrl, playNoticeSound, resetNoticeSoundForTests } from './noticeSound';

type Play = { volume: number };

class FakeClip {
  volume = 1;
  currentTime = 0;
  paused = true;
  plays: Play[] = [];
  allow = false;

  play(): Promise<void> {
    this.plays.push({ volume: this.volume });
    this.paused = false;
    if (!this.allow) return Promise.reject(new Error('NotAllowedError'));
    return Promise.resolve();
  }

  pause(): void {
    this.paused = true;
  }
}

const listeners = new Map<string, Set<EventListener>>();

function installWindow(): void {
  listeners.clear();
  const windowLike = {
    addEventListener(type: string, fn: EventListener) {
      const set = listeners.get(type) ?? new Set<EventListener>();
      set.add(fn);
      listeners.set(type, set);
    },
    removeEventListener(type: string, fn: EventListener) {
      listeners.get(type)?.delete(fn);
    },
  };
  Object.assign(globalThis, { window: windowLike });
}

function click(): void {
  for (const fn of listeners.get('pointerdown') ?? []) fn(new Event('pointerdown'));
}

async function flush(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
}

describe('aviso sonoro', () => {
  let clip: FakeClip;

  afterEach(() => {
    resetNoticeSoundForTests();
    Reflect.deleteProperty(globalThis, 'Audio');
    Reflect.deleteProperty(globalThis, 'window');
  });

  it('usa un wav del propio sitio, con silencio al inicio y un tono audible', () => {
    expect(noticeSoundUrl()).toBe('/sounds/notice.wav');
    const bytes = readFileSync(new URL('../../../public/sounds/notice.wav', import.meta.url));
    expect(bytes.subarray(0, 4).toString('ascii')).toBe('RIFF');
    const pcm = new Int16Array(bytes.buffer, bytes.byteOffset + 44, (bytes.length - 44) / 2);
    const peak = (from: number, to: number) => {
      let max = 0;
      for (let i = from; i < to; i++) max = Math.max(max, Math.abs(pcm[i] ?? 0));
      return max;
    };
    expect(peak(0, Math.floor(22050 * 0.15))).toBe(0);
    expect(peak(Math.floor(22050 * 0.25), pcm.length)).toBeGreaterThan(10000);
  });

  it('no suena hasta el gesto y entonces reproduce el aviso pendiente', async () => {
    clip = new FakeClip();
    Object.assign(globalThis, {
      Audio: class {
        constructor() {
          return clip;
        }
      },
    });
    installWindow();

    playNoticeSound();
    await flush();
    expect(clip.plays).toEqual([]);

    clip.allow = true;
    armNoticeSound();
    click();
    await flush();
    expect(clip.plays.map((play) => play.volume)).toEqual([1]);
    expect(clip.paused).toBe(false);
  });

  it('tras un gesto, el aviso siguiente suena sin otro clic', async () => {
    clip = new FakeClip();
    clip.allow = true;
    Object.assign(globalThis, {
      Audio: class {
        constructor() {
          return clip;
        }
      },
    });
    installWindow();

    armNoticeSound();
    click();
    await flush();
    expect(clip.paused).toBe(true);
    expect(clip.volume).toBe(1);

    playNoticeSound();
    await flush();
    expect(clip.plays.map((play) => play.volume)).toEqual([0, 1]);
    expect(clip.paused).toBe(false);
  });
});
