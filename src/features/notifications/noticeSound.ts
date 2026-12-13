import { Capacitor } from '@capacitor/core';
import { notify } from '@/shared/utils/notify';

const RATE = 22050;
const GESTURES = ['pointerdown', 'mousedown', 'click', 'touchend', 'keydown'] as const;

type Clip = {
  volume: number;
  currentTime: number;
  play: () => Promise<void> | void;
  pause: () => void;
};

let clip: Clip | null = null;
let clipUrl: string | null = null;
let unlocked = false;
let pending = false;
let priming = false;
let listening = false;
let askedPermission = false;

/** Muestras del aviso: silencio inicial (el equipo tarda en abrir el audio) y dos tonos. */
export function noticeSamples(): Int16Array {
  const seconds = 1.15;
  const total = Math.floor(RATE * seconds);
  const data = new Int16Array(total);
  const tone = (start: number, end: number, frequency: number) => {
    const from = Math.floor(start * RATE);
    const to = Math.min(total, Math.floor(end * RATE));
    for (let i = from; i < to; i++) {
      const t = i / RATE;
      const u = (t - start) / (end - start);
      const edge = Math.min(u / 0.08, (1 - u) / 0.12, 1);
      data[i] = Math.round(Math.sin(2 * Math.PI * frequency * t) * edge * 0.72 * 32767);
    }
  };
  tone(0.22, 0.42, 880);
  tone(0.48, 0.72, 1175);
  tone(0.8, 1.05, 880);
  return data;
}

function noticeWavUrl(): string {
  if (clipUrl) return clipUrl;
  const pcm = noticeSamples();
  const bytes = pcm.length * 2;
  const buffer = new ArrayBuffer(44 + bytes);
  const view = new DataView(buffer);
  const text = (offset: number, value: string) => {
    for (let i = 0; i < value.length; i++) view.setUint8(offset + i, value.charCodeAt(i));
  };
  text(0, 'RIFF');
  view.setUint32(4, 36 + bytes, true);
  text(8, 'WAVE');
  text(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, RATE, true);
  view.setUint32(28, RATE * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  text(36, 'data');
  view.setUint32(40, bytes, true);
  let offset = 44;
  for (let i = 0; i < pcm.length; i++) {
    view.setInt16(offset, pcm[i] ?? 0, true);
    offset += 2;
  }
  const raw = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < raw.length; i += 8192) {
    binary += String.fromCharCode(...raw.subarray(i, i + 8192));
  }
  clipUrl = `data:audio/wav;base64,${btoa(binary)}`;
  return clipUrl;
}

function element(): Clip | null {
  if (clip) return clip;
  if (typeof Audio === 'undefined') return null;
  const created = new Audio(noticeWavUrl());
  created.volume = 1;
  clip = created;
  return clip;
}

function askNotificationPermission(): void {
  if (askedPermission || typeof Notification === 'undefined' || Notification.permission !== 'default') return;
  askedPermission = true;
  void Notification.requestPermission();
}

function startClip(volume: number): void {
  const current = element();
  if (!current) return;
  current.volume = volume;
  try {
    current.currentTime = 0;
  } catch {
    // El elemento todavía no tiene duración. play() igual arranca desde el inicio.
  }
  const started = current.play();
  priming = true;
  const done = (ok: boolean) => {
    priming = false;
    if (!ok) {
      unlocked = false;
      pending = true;
      current.pause();
      return;
    }
    unlocked = true;
    if (volume === 0 && pending) {
      pending = false;
      startClip(1);
      return;
    }
    if (volume === 0) {
      current.pause();
      try {
        current.currentTime = 0;
      } catch {
        // Sin duración todavía: el siguiente play vuelve a empezar en cero.
      }
      current.volume = 1;
    }
    pending = false;
  };
  if (started && typeof started.then === 'function') {
    void started.then(() => done(true)).catch(() => done(false));
    return;
  }
  done(true);
}

function unlockFromGesture(): void {
  if (priming) return;
  // play() tiene que ir antes del permiso: el aviso del navegador se queda con el gesto.
  if (!unlocked || pending) startClip(pending ? 1 : 0);
  askNotificationPermission();
}

/**
 * El navegador solo deja sonar después de un gesto, y puede volver a bloquear
 * el audio si la pestaña estuvo oculta. Los gestos se escuchan toda la sesión.
 */
export function armNoticeSound(): void {
  if (listening || typeof window === 'undefined') return;
  listening = true;
  for (const type of GESTURES) window.addEventListener(type, unlockFromGesture, true);
}

/** Suena ya si el navegador lo permite. Si no, queda pendiente al próximo gesto. */
export function playNoticeSound(): void {
  if (
    typeof document !== 'undefined' &&
    document.hidden &&
    typeof Notification !== 'undefined' &&
    Notification.permission === 'granted'
  ) {
    return;
  }
  pending = true;
  if (priming) return;
  if (!unlocked) {
    armNoticeSound();
    return;
  }
  startClip(1);
}

export function noticeGrew(previous: number | null, next: number): boolean {
  return previous !== null && next > previous;
}

/** En el teléfono el aviso del navegador no llega a la bandeja. Esta es la notificación del sistema. */
async function showOnPhone(title: string, body: string): Promise<void> {
  if (!Capacitor.isNativePlatform() || !Capacitor.isPluginAvailable('LocalNotifications')) return;
  const { LocalNotifications } = await import('@capacitor/local-notifications');
  let perm = await LocalNotifications.checkPermissions();
  if (perm.display !== 'granted') {
    perm = await LocalNotifications.requestPermissions();
  }
  if (perm.display !== 'granted') return;
  await LocalNotifications.schedule({
    notifications: [
      {
        id: Math.floor(Date.now() % 2147483647),
        title,
        body,
        schedule: { at: new Date(Date.now() + 250), allowWhileIdle: true },
      },
    ],
  });
}

export function onUnreadChanged(previous: number | null, next: number, title: string, body: string): number {
  if (noticeGrew(previous, next)) {
    playNoticeSound();
    notify.toast.info(title, body);
    void showOnPhone(title, body);
    if (
      typeof Notification !== 'undefined' &&
      Notification.permission === 'granted' &&
      document.hidden &&
      !Capacitor.isNativePlatform()
    ) {
      const shown = new Notification(title, { body });
      window.setTimeout(() => shown.close(), 6000);
    }
  }
  return next;
}

/** Solo tests: olvida el reproductor para no arrastrar estado entre casos. */
export function resetNoticeSoundForTests(): void {
  if (typeof window !== 'undefined') {
    for (const type of GESTURES) window.removeEventListener(type, unlockFromGesture, true);
  }
  clip = null;
  unlocked = false;
  pending = false;
  priming = false;
  listening = false;
  askedPermission = false;
}
