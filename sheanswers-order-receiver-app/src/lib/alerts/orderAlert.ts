import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import { stopNativeOrderAlarm } from '../native/sunmiAlarm';

const ORDER_ALERT_SOURCE = require('../../../assets/order_alert.mp3');

let audioModeReady: Promise<void> | null = null;
let loopPlayer: AudioPlayer | null = null;
let loopPlayerInit: Promise<AudioPlayer> | null = null;
const activeAlertIds = new Set<string>();

async function ensureAudioMode() {
  if (!audioModeReady) {
    audioModeReady = setAudioModeAsync({
      playsInSilentMode: true,
      shouldPlayInBackground: false,
      shouldRouteThroughEarpiece: false,
    });
  }
  await audioModeReady;
}

export async function playOrderAlertSound() {
  await ensureAudioMode();

  const player = createAudioPlayer(ORDER_ALERT_SOURCE);
  player.volume = 1;

  const sub = player.addListener('playbackStatusUpdate', (status) => {
    if (!status.isLoaded || !status.didJustFinish) return;
    sub.remove();
    try {
      player.remove();
    } catch {
      // best-effort
    }
  });

  player.play();
}

async function ensureLoopPlayer(): Promise<AudioPlayer> {
  if (loopPlayer) return loopPlayer;
  if (loopPlayerInit) return loopPlayerInit;

  loopPlayerInit = (async () => {
    await ensureAudioMode();
    const player = createAudioPlayer(ORDER_ALERT_SOURCE);
    player.loop = true;
    player.volume = 1;
    loopPlayer = player;
    return player;
  })();

  try {
    return await loopPlayerInit;
  } finally {
    loopPlayerInit = null;
  }
}

function unloadLoopPlayer() {
  if (!loopPlayer) return;
  const player = loopPlayer;
  loopPlayer = null;
  try {
    if (player.playing) player.pause();
    player.remove();
  } catch {
    // best-effort cleanup
  }
}

export async function startLoopingOrderAlert(documentId: string) {
  activeAlertIds.add(documentId);
  const player = await ensureLoopPlayer();
  player.loop = true;
  if (!player.playing) {
    try {
      await player.seekTo(0);
    } catch {
      // ignore — player may not be ready yet, play() will still work
    }
    player.play();
  }
}

export async function stopLoopingOrderAlert(documentId?: string) {
  stopNativeOrderAlarm(documentId ?? null);

  if (documentId) {
    activeAlertIds.delete(documentId);
  } else {
    activeAlertIds.clear();
  }

  if (activeAlertIds.size > 0 || !loopPlayer) return;

  if (loopPlayer.playing) {
    loopPlayer.pause();
  }
  try {
    await loopPlayer.seekTo(0);
  } catch {
    // ignore
  }
  unloadLoopPlayer();
}

export async function reconcileLoopingOrderAlert(
  bookings: Array<{ documentId: string; status: string }> | undefined,
) {
  if (!bookings || activeAlertIds.size === 0) return;

  const statusById = new Map(bookings.map((booking) => [booking.documentId, booking.status]));
  for (const documentId of Array.from(activeAlertIds)) {
    const status = statusById.get(documentId);
    if (status && status !== 'request') {
      activeAlertIds.delete(documentId);
    }
  }

  if (activeAlertIds.size === 0) {
    await stopLoopingOrderAlert();
  }
}

export async function resolveLoopingOrderAlert(documentId: string, nextStatus: string) {
  if (nextStatus === 'request') return;
  await stopLoopingOrderAlert(documentId);
}
