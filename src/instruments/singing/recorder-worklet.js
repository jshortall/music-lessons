// @ts-nocheck — runs in the AudioWorklet scope, which has its own globals.
// Passes raw microphone samples to the page with their exact position on the AudioContext clock,
// so the sound check can measure how long a sound takes from the speaker back to the mic.
class Recorder extends AudioWorkletProcessor {
  process(inputs) {
    const ch = inputs[0]?.[0];
    if (ch) this.port.postMessage({ frame: currentFrame, data: ch.slice(0) });
    return true;
  }
}
registerProcessor('ml-recorder', Recorder);
