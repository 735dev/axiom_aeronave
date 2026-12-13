import { Capacitor } from '@capacitor/core';
import { notify } from '@/shared/utils/notify';

const GESTURES = ['pointerdown', 'mousedown', 'click', 'touchend', 'keydown'] as const;

type Clip = {
  volume: number;
  currentTime: number;
  play: () => Promise<void> | void;
  pause: () => void;
};

let clip: Clip | null = null;
let unlocked = false;
let pending = false;
let priming = false;
let listening = false;
let askedPermission = false;

/**
 * El CSP del sitio es default-src 'self' y no deja cargar un audio en data:.
 * El wav vive en el propio origen, que sí está permitido.
 */
export function noticeSoundUrl(): string {
  const base = import.meta.env.BASE_URL || '/';
  return `${base.endsWith('/') ? base : `${base}/`}sounds/notice.wav`;
}

function element(): Clip | null {
  if (clip) return clip;
  if (typeof Audio === 'undefined') return null;
  const created = new Audio(noticeSoundUrl());
  created.preload = 'auto';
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
    // El archivo todavía no tiene duración. play() igual arranca desde el inicio.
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
  if (typeof window === 'undefined') return;
  element();
  if (listening) return;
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
