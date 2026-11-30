import { coefficients } from './lib/biquad.js';

const audioContext = new AudioContext();
const chainsByTabId = new Map();

function connectChain(chain, eq) {
  chain.source.disconnect();
  chain.nodes.forEach((node) => node.disconnect());

  const preamp = new GainNode(audioContext, { gain: 10 ** (eq.preamp / 20) });
  const filters = eq.filters
    .filter((filter) => filter.enabled)
    .map((filter) => new IIRFilterNode(audioContext, coefficients(filter, audioContext.sampleRate)));

  chain.nodes = [preamp, ...filters];
  [chain.source, ...chain.nodes].reduce((from, to) => from.connect(to)).connect(audioContext.destination);
}

async function startCapture(tabId, streamId, eq) {
  stopCapture(tabId);
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { mandatory: { chromeMediaSource: 'tab', chromeMediaSourceId: streamId } },
  });
  const chain = { stream, source: audioContext.createMediaStreamSource(stream), nodes: [] };
  stream.getAudioTracks().forEach((track) => track.addEventListener('ended', () => stopCapture(tabId)));
  chainsByTabId.set(tabId, chain);
  connectChain(chain, eq);
  await audioContext.resume();
}

function stopCapture(tabId) {
  const chain = chainsByTabId.get(tabId);
  if (!chain) return;
  chain.stream.getTracks().forEach((track) => track.stop());
  chain.source.disconnect();
  chain.nodes.forEach((node) => node.disconnect());
  chainsByTabId.delete(tabId);
}

async function handle(message) {
  switch (message.type) {
    case 'start':
      await startCapture(message.tabId, message.streamId, message.eq);
      return { ok: true };
    case 'stop':
      stopCapture(message.tabId);
      return { ok: true };
    case 'update':
      chainsByTabId.forEach((chain) => connectChain(chain, message.eq));
      return { ok: true };
    case 'status':
      return { ok: true, activeTabIds: [...chainsByTabId.keys()] };
    default:
      return { ok: false, error: `Unknown message type: ${message.type}` };
  }
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message.target !== 'offscreen') return false;
  handle(message).then(sendResponse, (error) => sendResponse({ ok: false, error: error.message }));
  return true;
});
