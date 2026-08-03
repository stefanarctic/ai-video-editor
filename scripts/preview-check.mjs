import { spawn } from 'node:child_process';
import { mkdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const chromePath = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const userDataDir = join(tmpdir(), `ai-video-editor-preview-${Date.now()}`);
const remotePort = 9333;
const appUrl = process.argv[2] ?? 'http://localhost:5173/';

await mkdir(userDataDir, { recursive: true });

const chrome = spawn(chromePath, [
  '--headless=new',
  '--disable-gpu',
  '--autoplay-policy=no-user-gesture-required',
  `--remote-debugging-port=${remotePort}`,
  `--user-data-dir=${userDataDir}`,
  appUrl,
], { stdio: 'ignore' });

try {
  const wsUrl = await waitForWebSocketUrl(remotePort);
  const cdp = await connectCdp(wsUrl);
  await cdp.send('Runtime.enable');
  await cdp.send('Page.enable');
  await sleep(1000);

  await evalInPage(cdp, createAndImportSyntheticVideo);
  await waitFor(cdp, 'document.querySelectorAll(".asset-card").length > 0', 15000);
  await evalInPage(cdp, () => {
    document.querySelector('.asset-card')?.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
  });
  await waitFor(cdp, 'document.querySelectorAll(".clip-block").length > 0', 5000);
  await waitFor(cdp, 'document.querySelector(".preview-video.visible")?.readyState >= 2', 10000);
  await sleep(1200);
  await waitFor(cdp, 'document.querySelector(".preview-video.visible")?.readyState >= 2', 10000);

  const pausedStats = await evalInPage(cdp, canvasStats);
  await evalInPage(cdp, () => {
    [...document.querySelectorAll('button')].find((button) => button.textContent?.trim() === 'Play')?.click();
  });
  await sleep(1800);
  const playingStats = await evalInPage(cdp, canvasStats);

  const result = { pausedStats, playingStats };
  console.log(JSON.stringify(result, null, 2));

  if (pausedStats.nonBlackRatio < 0.02) {
    throw new Error(`Paused preview is black: ${pausedStats.nonBlackRatio}`);
  }
  if (playingStats.nonBlackRatio < 0.02) {
    throw new Error(`Playing preview is black: ${playingStats.nonBlackRatio}`);
  }
  if (Math.abs(pausedStats.avgR - playingStats.avgR) < 5 && Math.abs(pausedStats.avgG - playingStats.avgG) < 5) {
    throw new Error('Preview frame did not change while playing.');
  }
} finally {
  chrome.kill();
  await new Promise((resolve) => {
    chrome.once('exit', resolve);
    setTimeout(resolve, 1500);
  });
  await rm(userDataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 250 }).catch(() => undefined);
}

async function waitForWebSocketUrl(port) {
  const deadline = Date.now() + 10000;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`http://127.0.0.1:${port}/json/list`);
      if (response.ok) {
        const data = await response.json();
        const page = data.find((target) => target.type === 'page' && target.webSocketDebuggerUrl);
        if (page) return page.webSocketDebuggerUrl;
      }
    } catch {
      // Chrome is still starting.
    }
    await sleep(150);
  }
  throw new Error('Chrome DevTools endpoint did not start.');
}

function connectCdp(wsUrl) {
  const socket = new WebSocket(wsUrl);
  let id = 0;
  const pending = new Map();

  socket.addEventListener('message', (event) => {
    const message = JSON.parse(event.data);
    if (!message.id) return;
    const callbacks = pending.get(message.id);
    if (!callbacks) return;
    pending.delete(message.id);
    if (message.error) callbacks.reject(new Error(message.error.message));
    else callbacks.resolve(message.result);
  });

  return new Promise((resolve, reject) => {
    socket.addEventListener('open', () => {
      resolve({
        send(method, params = {}) {
          const messageId = ++id;
          socket.send(JSON.stringify({ id: messageId, method, params }));
          return new Promise((messageResolve, messageReject) => {
            pending.set(messageId, { resolve: messageResolve, reject: messageReject });
          });
        },
      });
    }, { once: true });
    socket.addEventListener('error', reject, { once: true });
  });
}

async function evalInPage(cdp, fnOrExpression) {
  const expression = typeof fnOrExpression === 'function'
    ? `(${fnOrExpression.toString()})()`
    : fnOrExpression;
  const result = await cdp.send('Runtime.evaluate', {
    expression,
    awaitPromise: true,
    returnByValue: true,
  });
  if (result.exceptionDetails) {
    const detail = result.exceptionDetails.exception?.description
      ?? result.exceptionDetails.exception?.value
      ?? result.exceptionDetails.text;
    throw new Error(String(detail));
  }
  return result.result.value;
}

async function waitFor(cdp, expression, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await evalInPage(cdp, expression)) return;
    await sleep(100);
  }
  throw new Error(`Timed out waiting for ${expression}`);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function createAndImportSyntheticVideo() {
  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = 360;
  const ctx = canvas.getContext('2d');
  const stream = canvas.captureStream(30);
  const recorder = new MediaRecorder(stream, { mimeType: 'video/webm;codecs=vp8' });
  const chunks = [];
  recorder.ondataavailable = (event) => {
    if (event.data.size) chunks.push(event.data);
  };
  recorder.start();
  const started = performance.now();

  await new Promise((resolve) => {
    const draw = () => {
      const elapsed = (performance.now() - started) / 1000;
      const phase = Math.min(1, elapsed / 2.4);
      ctx.fillStyle = `rgb(${Math.round(255 * phase)}, ${Math.round(255 * (1 - phase))}, 80)`;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = '#ffffff';
      ctx.font = '700 72px sans-serif';
      ctx.fillText(`t=${elapsed.toFixed(1)}`, 120, 200);
      if (elapsed < 2.6) requestAnimationFrame(draw);
      else resolve();
    };
    draw();
  });

  await new Promise((resolve) => {
    recorder.onstop = resolve;
    recorder.stop();
  });

  const file = new File([new Blob(chunks, { type: 'video/webm' })], 'synthetic-preview.webm', { type: 'video/webm' });
  const input = document.querySelector('input[type=file]');
  const transfer = new DataTransfer();
  transfer.items.add(file);
  input.files = transfer.files;
  input.dispatchEvent(new Event('change', { bubbles: true }));
}

function canvasStats() {
  const video = document.querySelector('.preview-video.visible');
  const canvas = video && video.readyState >= 2 ? video : document.querySelector('.preview-canvas');
  if (!canvas) {
    throw new Error(`No drawable preview source. video=${Boolean(video)} readyState=${video?.readyState ?? 'n/a'}`);
  }
  const sample = document.createElement('canvas');
  sample.width = 160;
  sample.height = 90;
  const ctx = sample.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(canvas, 0, 0, sample.width, sample.height);
  const data = ctx.getImageData(0, 0, sample.width, sample.height).data;
  let nonBlack = 0;
  let r = 0;
  let g = 0;
  let b = 0;
  for (let i = 0; i < data.length; i += 4) {
    r += data[i];
    g += data[i + 1];
    b += data[i + 2];
    if (data[i] + data[i + 1] + data[i + 2] > 30) nonBlack += 1;
  }
  const pixels = data.length / 4;
  return {
    nonBlackRatio: nonBlack / pixels,
    avgR: r / pixels,
    avgG: g / pixels,
    avgB: b / pixels,
  };
}
