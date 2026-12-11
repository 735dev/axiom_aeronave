import { Capacitor } from '@capacitor/core';
import { notify } from '@/shared/utils/notify';

let audio: AudioContext | null = null;
let armed = false;

function context(): AudioContext | null {
  const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!audio) audio = new Ctx();
  return audio;
}

/** El navegador solo deja sonar después de un gesto. La app es la misma página. */
export function armNoticeSound(): void {
  if (armed || typeof window === 'undefined') return;
  const resume = () => {
    const current = context();
    if (current?.state === 'suspended') void current.resume();
    if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
      void Notification.requestPermission();
    }
    armed = true;
    window.removeEventListener('pointerdown', resume);
    window.removeEventListener('keydown', resume);
  };
  window.addEventListener('pointerdown', resume);
  window.addEventListener('keydown', resume);
}

/** Dos tonos cortos. No suena si la página todavía no recibió un gesto. */
export function playNoticeSound(): void {
  const current = context();
  if (!current || current.state !== 'running') return;
  const now = current.currentTime;
  const tone = (frequency: number, at: number) => {
    const osc = current.createOscillator();
    const gain = current.createGain();
    osc.type = 'sine';
    osc.frequency.value = frequency;
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(0.08, at + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.18);
    osc.connect(gain);
    gain.connect(current.destination);
    osc.start(at);
    osc.stop(at + 0.2);
  };
  tone(880, now);
  tone(1175, now + 0.12);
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
