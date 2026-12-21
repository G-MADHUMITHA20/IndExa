import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert';
import {
  SpeechRecognitionService,
  VOICE_STATUS_MESSAGES,
  mergeRecognizedText,
  downsampleToInt16,
} from '../src/services/speechRecognitionService.js';

class MockMediaStreamTrack {
  constructor() {
    this.stopped = false;
  }
  stop() {
    this.stopped = true;
  }
}

class MockMediaStream {
  constructor() {
    this.tracks = [new MockMediaStreamTrack()];
  }
  getTracks() {
    return this.tracks;
  }
}

class MockBrowserSpeechRecognition {
  constructor() {
    this.lang = 'en-US';
    this.continuous = false;
    this.interimResults = false;
    this.maxAlternatives = 1;
    this.started = false;
    this.stopped = false;
    this.aborted = false;
    this.onstart = null;
    this.onresult = null;
    this.onerror = null;
    this.onend = null;
  }

  start() {
    this.started = true;
    MockBrowserSpeechRecognition.instances.push(this);
    if (this.onstart) this.onstart();
  }

  stop() {
    this.stopped = true;
    if (this.onend) this.onend();
  }

  abort() {
    this.aborted = true;
  }

  emitResult(results, resultIndex = 0) {
    if (this.onresult) {
      this.onresult({ resultIndex, results });
    }
  }

  emitError(error) {
    if (this.onerror) {
      this.onerror({ error });
    }
  }
}
MockBrowserSpeechRecognition.instances = [];

describe('Voice Recognition Service (Mocked Speech APIs)', () => {
  let getUserMediaCalls;
  let mockStream;

  beforeEach(() => {
    getUserMediaCalls = 0;
    mockStream = new MockMediaStream();
    MockBrowserSpeechRecognition.instances = [];

    globalThis.window = {
      SpeechRecognition: MockBrowserSpeechRecognition,
    };
    Object.defineProperty(globalThis, 'navigator', {
      value: {
        mediaDevices: {
          getUserMedia: async () => {
            getUserMediaCalls += 1;
            return mockStream;
          },
        },
      },
      configurable: true,
    });
  });

  it('1. Does not request microphone permission during construction or capability detection', async () => {
    const service = new SpeechRecognitionService();
    const caps = await service.detectCapabilities(async () => ({
      vosk_installed: true,
      model_configured: false,
      vosk_available: false,
      status_reason: 'VOSK_MODEL_PATH is not configured.',
    }));

    assert.strictEqual(getUserMediaCalls, 0);
    assert.strictEqual(caps.browserSupported, true);
    assert.strictEqual(caps.defaultEngine, 'browser');
    assert.strictEqual(
      caps.availableEngines.some((e) => e.id === 'vosk'),
      false,
      'Unavailable Vosk engine must not appear as a working option'
    );
  });

  it('2. Detects both Vosk and Browser engines when Vosk is available', async () => {
    const service = new SpeechRecognitionService();
    const caps = await service.detectCapabilities(async () => ({
      vosk_installed: true,
      model_configured: true,
      vosk_available: true,
      language: 'en-US',
      supported_languages: ['en-US'],
      status_reason: 'Ready',
    }));

    assert.strictEqual(caps.defaultEngine, 'vosk');
    assert.deepStrictEqual(
      caps.availableEngines.map((e) => e.id),
      ['vosk', 'browser']
    );
  });

  it('3. Reports recognition unavailable when neither Vosk nor browser speech is supported', async () => {
    globalThis.window = {};
    const service = new SpeechRecognitionService();
    const caps = await service.detectCapabilities(async () => ({
      vosk_available: false,
      status_reason: 'No model',
    }));

    assert.strictEqual(caps.defaultEngine, null);
    assert.strictEqual(caps.availableEngines.length, 0);
    assert.strictEqual(service.statusMessage, VOICE_STATUS_MESSAGES.UNAVAILABLE);
  });

  it('4. Requests microphone permission only after explicit start and prevents simultaneous sessions', async () => {
    const service = new SpeechRecognitionService();
    await service.detectCapabilities(async () => ({ vosk_available: false }));

    const startedFirst = await service.start({ engine: 'browser', language: 'en-US' });
    assert.strictEqual(startedFirst, true);
    assert.strictEqual(getUserMediaCalls, 1);
    assert.strictEqual(service.isListening, true);
    assert.strictEqual(service.permissionStatus, 'granted');
    assert.strictEqual(service.statusMessage, VOICE_STATUS_MESSAGES.LISTENING);

    const startedSecond = await service.start({ engine: 'browser', language: 'en-US' });
    assert.strictEqual(startedSecond, false);
    assert.strictEqual(getUserMediaCalls, 1);

    service.stop();
  });

  it('5. Handles microphone permission denied cleanly', async () => {
    globalThis.navigator.mediaDevices.getUserMedia = async () => {
      const err = new Error('Permission denied');
      err.name = 'NotAllowedError';
      throw err;
    };

    const service = new SpeechRecognitionService();
    await service.detectCapabilities(async () => ({ vosk_available: false }));

    let receivedError = '';
    const started = await service.start({
      engine: 'browser',
      onError: (msg) => {
        receivedError = msg;
      },
    });

    assert.strictEqual(started, false);
    assert.strictEqual(service.permissionStatus, 'denied');
    assert.strictEqual(service.statusMessage, VOICE_STATUS_MESSAGES.PERMISSION_DENIED);
    assert.ok(receivedError.includes('denied'));
  });

  it('6. Emits partial and final results while preventing duplicate final text', async () => {
    const service = new SpeechRecognitionService();
    await service.detectCapabilities(async () => ({ vosk_available: false }));

    const partials = [];
    const finals = [];
    await service.start({
      engine: 'browser',
      onPartial: (t) => partials.push(t),
      onFinal: (t) => finals.push(t),
    });

    const instance = MockBrowserSpeechRecognition.instances[0];
    // Partial result
    instance.emitResult([
      Object.assign([{ transcript: 'Photosynthesis converts' }], { isFinal: false }),
    ], 0);
    assert.deepStrictEqual(partials, ['Photosynthesis converts']);

    // Final result
    instance.emitResult([
      Object.assign([{ transcript: 'Photosynthesis converts light' }], { isFinal: true }),
    ], 0);
    // Duplicate emission of same index/text must be ignored
    instance.emitResult([
      Object.assign([{ transcript: 'Photosynthesis converts light' }], { isFinal: true }),
    ], 0);

    assert.deepStrictEqual(finals, ['Photosynthesis converts light']);
    service.stop();
  });

  it('7. Preserves existing draft text when appending and only replaces on explicit replace mode', () => {
    const existing = 'First sentence.';
    const appended = mergeRecognizedText(existing, 'Second sentence.', 'append');
    assert.strictEqual(appended, 'First sentence. Second sentence.');

    const emptyAppended = mergeRecognizedText('', 'Initial speech.', 'append');
    assert.strictEqual(emptyAppended, 'Initial speech.');

    const replaced = mergeRecognizedText(existing, 'Replacement text.', 'replace');
    assert.strictEqual(replaced, 'Replacement text.');
  });

  it('8. Stops recording and cleans up microphone and recognition resources', async () => {
    const service = new SpeechRecognitionService();
    await service.detectCapabilities(async () => ({ vosk_available: false }));

    await service.start({ engine: 'browser' });
    const instance = MockBrowserSpeechRecognition.instances[0];

    service.stop();
    assert.strictEqual(service.isListening, false);
    assert.strictEqual(instance.stopped, true);
    assert.strictEqual(instance.aborted, true);
    assert.strictEqual(mockStream.tracks[0].stopped, true);
  });

  it('9. Downsamples Float32 PCM audio to 16kHz Int16 buffer for Vosk streaming', () => {
    const float32 = new Float32Array(4800).fill(0.5);
    const buffer = downsampleToInt16(float32, 48000, 16000);
    const int16 = new Int16Array(buffer);
    assert.strictEqual(int16.length, 1600);
    assert.ok(int16[0] > 16000 && int16[0] < 16500);
  });
});
