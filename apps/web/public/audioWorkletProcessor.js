class AudioProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this._buffer = new Float32Array(960);
    this._bufferIndex = 0;
  }

  process(inputs) {
    const input = inputs[0];
    if (!input || input.length === 0) return true;

    const channel0 = input[0];
    if (!channel0) return true;

    const channel1 = input[1];

    for (let i = 0; i < channel0.length; i += 1) {
      const sample = channel1 ? (channel0[i] + channel1[i]) / 2 : channel0[i];
      this._buffer[this._bufferIndex] = sample;
      this._bufferIndex += 1;

      if (this._bufferIndex === 960) {
        const int16 = new Int16Array(960);

        for (let j = 0; j < 960; j += 1) {
          const s = Math.max(-1, Math.min(1, this._buffer[j]));
          int16[j] = s < 0 ? s * 32768 : s * 32767;
        }

        this.port.postMessage({ type: 'chunk', int16Data: int16, timestamp: currentTime }, [int16.buffer]);
        this._bufferIndex = 0;
      }
    }

    return true;
  }
}

registerProcessor('audio-processor', AudioProcessor);
