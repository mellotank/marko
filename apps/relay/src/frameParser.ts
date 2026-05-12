const FRAME_LENGTH_BYTES = 1925;
const FRAME_TYPE_AUDIO = 0x01;
const PCM_SAMPLE_COUNT = 960;
const PCM_OFFSET_BYTES = 5;

let invalidFrameCount = 0;

export interface ParsedSpeakerFrame {
  timestamp: number;
  pcm: Int16Array;
}

export function parseSpeakerFrame(buffer: Buffer): ParsedSpeakerFrame | null {
  if (buffer.length !== FRAME_LENGTH_BYTES) {
    logParseError(`invalid length: ${buffer.length}`);
    return null;
  }

  if (buffer[0] !== FRAME_TYPE_AUDIO) {
    const typeHex = `0x${buffer[0]?.toString(16).padStart(2, '0') ?? '??'}`;
    logParseError(`unknown type: ${typeHex}`);
    return null;
  }

  const timestamp = buffer.readUInt32BE(1);
  const pcm = new Int16Array(PCM_SAMPLE_COUNT);

  for (let index = 0; index < PCM_SAMPLE_COUNT; index += 1) {
    pcm[index] = buffer.readInt16LE(PCM_OFFSET_BYTES + index * Int16Array.BYTES_PER_ELEMENT);
  }

  return { timestamp, pcm };
}

function logParseError(message: string): void {
  invalidFrameCount += 1;
  console.warn(`[frame-parser] ${message}; count=${invalidFrameCount}`);
}
