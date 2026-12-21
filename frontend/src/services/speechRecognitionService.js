/**
 * IndExa Speech Recognition Service (Prompt 6)
 *
 * Provides a unified speech-to-text abstraction supporting:
 * 1. Local Vosk server recognition over WebSocket (when configured & available)
 * 2. Browser Web Speech API (SpeechRecognition / webkitSpeechRecognition) fallback
 *
 * Kept strictly separate from Text-to-Speech (speechService.js).
 * Never stores raw audio or auto-confirms/submits answers.
 */

export const VOICE_STATUS_MESSAGES = {
  PERMISSION_REQUIRED: 'Microphone permission required.',
  READY: 'Ready to record.',
  LISTENING: 'Listening.',
  PROCESSING: 'Processing speech.',
  RECOGNIZED: 'Speech recognized.',
  NO_SPEECH: 'No speech detected.',
  UNAVAILABLE: 'Recognition unavailable.',
  PERMISSION_DENIED: 'Microphone access denied.',
  STOPPED: 'Recording stopped.',
  ERROR: 'Recognition error.',
};

export const SUPPORTED_LANGUAGES = [
  { code: 'en-US', label: 'English (US)' },
  { code: 'en-GB', label: 'English (UK)' },
  { code: 'en-IN', label: 'English (India)' },
];

/**
 * Merge newly recognized speech into an existing draft without unexpected overwrites.
 */
export function mergeRecognizedText(existingDraft = '', recognizedText = '', mode = 'append') {
  const incoming = (recognizedText || '').trim();
  if (!incoming) return existingDraft || '';

  if (mode === 'replace') {
    return incoming;
  }

  const current = existingDraft || '';
  if (!current.trim()) {
    return incoming;
  }

  const needsSpace = !/[\s\n]$/.test(current);
  return `${current}${needsSpace ? ' ' : ''}${incoming}`;
}

/**
 * Downsample Float32 PCM audio from sourceSampleRate to targetSampleRate (16kHz)
 * and convert to Int16 little-endian bytes for Vosk.
 */
export function downsampleToInt16(float32Buffer, sourceSampleRate, targetSampleRate = 16000) {
  if (targetSampleRate === sourceSampleRate) {
    const int16 = new Int16Array(float32Buffer.length);
    for (let i = 0; i < float32Buffer.length; i += 1) {
      const s = Math.max(-1, Math.min(1, float32Buffer[i]));
      int16[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
    }
    return int16.buffer;
  }

  const ratio = sourceSampleRate / targetSampleRate;
  const newLength = Math.round(float32Buffer.length / ratio);
  const result = new Int16Array(newLength);
  let offsetResult = 0;
  let offsetBuffer = 0;

  while (offsetResult < result.length) {
    const nextOffsetBuffer = Math.round((offsetResult + 1) * ratio);
    let accum = 0;
    let count = 0;
    for (let i = offsetBuffer; i < nextOffsetBuffer && i < float32Buffer.length; i += 1) {
      accum += float32Buffer[i];
      count += 1;
    }
    const sample = count > 0 ? accum / count : 0;
    const clamped = Math.max(-1, Math.min(1, sample));
    result[offsetResult] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
    offsetResult += 1;
    offsetBuffer = nextOffsetBuffer;
  }

  return result.buffer;
}

class SpeechRecognitionService {
  constructor() {
    this.subscribers = new Set();
    this.isListening = false;
    this.isStarting = false;
    this.activeEngine = null; // 'vosk' | 'browser' | null
    this.permissionStatus = 'unknown'; // 'unknown' | 'prompt' | 'granted' | 'denied' | 'unavailable'
    this.statusMessage = VOICE_STATUS_MESSAGES.READY;
    this.errorDetail = '';
    this.capabilities = {
      browserSupported: this.isBrowserSupported(),
      microphoneSupported: this.isMicrophoneSupported(),
      voskStatus: null,
      availableEngines: [],
      defaultEngine: null,
    };

    // Active session handles (for cleanup & preventing simultaneous sessions)
    this._recognition = null;
    this._mediaStream = null;
    this._audioContext = null;
    this._processorNode = null;
    this._sourceNode = null;
    this._websocket = null;
    this._callbacks = {};
    this._lastFinalText = '';
    this._processedFinalIndices = new Set();
    this._receivedAnySpeech = false;
  }

  getBrowserSpeechRecognitionClass() {
    if (typeof window === 'undefined') return null;
    return window.SpeechRecognition || window.webkitSpeechRecognition || null;
  }

  isBrowserSupported() {
    return Boolean(this.getBrowserSpeechRecognitionClass());
  }

  isMicrophoneSupported() {
    return (
      typeof navigator !== 'undefined' &&
      Boolean(navigator.mediaDevices && typeof navigator.mediaDevices.getUserMedia === 'function')
    );
  }

  subscribe(callback) {
    this.subscribers.add(callback);
    return () => this.subscribers.delete(callback);
  }

  notifySubscribers() {
    const snapshot = {
      isListening: this.isListening,
      isStarting: this.isStarting,
      activeEngine: this.activeEngine,
      permissionStatus: this.permissionStatus,
      statusMessage: this.statusMessage,
      errorDetail: this.errorDetail,
      capabilities: this.capabilities,
    };
    this.subscribers.forEach((cb) => {
      try {
        cb(snapshot);
      } catch (err) {
        console.error('Speech recognition subscriber error:', err);
      }
    });
  }

  /**
   * Detect available speech recognition engines without requesting microphone access.
   */
  async detectCapabilities(fetchVoskStatusFn = null) {
    const browserSupported = this.isBrowserSupported();
    const microphoneSupported = this.isMicrophoneSupported();
    let voskStatus = {
      vosk_installed: false,
      model_configured: false,
      vosk_available: false,
      language: 'en-US',
      supported_languages: [],
      status_reason: 'Vosk status not checked.',
    };

    if (typeof fetchVoskStatusFn === 'function') {
      try {
        const res = await fetchVoskStatusFn();
        if (res) {
          voskStatus = res;
        }
      } catch {
        voskStatus = {
          ...voskStatus,
          status_reason: 'Unable to reach backend Vosk status endpoint.',
        };
      }
    }

    const availableEngines = [];
    if (voskStatus.vosk_available && microphoneSupported) {
      availableEngines.push({
        id: 'vosk',
        label: 'Vosk (Local Server)',
        processingNote: 'Audio is processed locally on the IndExa server. Raw audio is not stored.',
        languages: voskStatus.supported_languages?.length
          ? voskStatus.supported_languages
          : [voskStatus.language || 'en-US'],
      });
    }

    if (browserSupported) {
      availableEngines.push({
        id: 'browser',
        label: 'Browser Speech Recognition',
        processingNote:
          'Uses your browser/platform speech recognition service, which may process audio externally depending on your browser.',
        languages: SUPPORTED_LANGUAGES.map((l) => l.code),
      });
    }

    const defaultEngine = availableEngines.length > 0 ? availableEngines[0].id : null;

    this.capabilities = {
      browserSupported,
      microphoneSupported,
      voskStatus,
      availableEngines,
      defaultEngine,
    };

    if (!defaultEngine) {
      this.statusMessage = VOICE_STATUS_MESSAGES.UNAVAILABLE;
    } else if (!this.isListening) {
      this.statusMessage = VOICE_STATUS_MESSAGES.READY;
    }

    this.notifySubscribers();
    return this.capabilities;
  }

  /**
   * Request microphone permission explicitly only when starting voice input.
   */
  async _requestMicrophoneStream() {
    if (!this.isMicrophoneSupported()) {
      this.permissionStatus = 'unavailable';
      throw new Error('Microphone capture is not supported in this browser.');
    }

    this.statusMessage = VOICE_STATUS_MESSAGES.PERMISSION_REQUIRED;
    this.notifySubscribers();

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
        },
      });
      this.permissionStatus = 'granted';
      return stream;
    } catch (err) {
      const name = err?.name || '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError') {
        this.permissionStatus = 'denied';
        this.statusMessage = VOICE_STATUS_MESSAGES.PERMISSION_DENIED;
        this.errorDetail = 'Microphone permission was denied. Allow microphone access in your browser or use keyboard input.';
      } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
        this.permissionStatus = 'unavailable';
        this.statusMessage = VOICE_STATUS_MESSAGES.UNAVAILABLE;
        this.errorDetail = 'No microphone device was found. Connect a microphone or use keyboard input.';
      } else {
        this.statusMessage = VOICE_STATUS_MESSAGES.ERROR;
        this.errorDetail = err?.message || 'Unable to access microphone.';
      }
      this.notifySubscribers();
      throw err;
    }
  }

  /**
   * Start voice recognition using the chosen supported engine.
   * Prevents simultaneous sessions.
   */
  async start({
    engine = null,
    language = 'en-US',
    attemptId = null,
    getWsUrlFn = null,
    onPartial = null,
    onFinal = null,
    onError = null,
    onStop = null,
  } = {}) {
    if (this.isListening || this.isStarting) {
      return false;
    }

    const chosenEngine = engine || this.capabilities.defaultEngine;
    if (!chosenEngine) {
      this.statusMessage = VOICE_STATUS_MESSAGES.UNAVAILABLE;
      this.errorDetail = 'Speech recognition is unavailable in this environment. Use keyboard input.';
      this.notifySubscribers();
      if (onError) onError(this.errorDetail);
      return false;
    }

    const engineMeta = this.capabilities.availableEngines.find((e) => e.id === chosenEngine);
    if (!engineMeta) {
      this.statusMessage = VOICE_STATUS_MESSAGES.UNAVAILABLE;
      this.errorDetail = `Selected engine (${chosenEngine}) is not available.`;
      this.notifySubscribers();
      if (onError) onError(this.errorDetail);
      return false;
    }

    this.isStarting = true;
    this.errorDetail = '';
    this._lastFinalText = '';
    this._processedFinalIndices = new Set();
    this._receivedAnySpeech = false;
    this._callbacks = { onPartial, onFinal, onError, onStop };
    this.notifySubscribers();

    try {
      if (chosenEngine === 'vosk') {
        await this._startVoskSession({ language, attemptId, getWsUrlFn });
      } else {
        await this._startBrowserSession({ language });
      }
      return true;
    } catch (err) {
      this._releaseResources();
      this.isListening = false;
      this.isStarting = false;
      this.activeEngine = null;
      if (!this.errorDetail) {
        this.statusMessage = VOICE_STATUS_MESSAGES.ERROR;
        this.errorDetail = err?.message || 'Failed to start speech recognition.';
      }
      this.notifySubscribers();
      if (onError) onError(this.errorDetail);
      return false;
    }
  }

  async _startVoskSession({ language, attemptId, getWsUrlFn }) {
    if (!attemptId || typeof getWsUrlFn !== 'function') {
      throw new Error('Active attempt ID is required for Vosk recognition.');
    }

    const stream = await this._requestMicrophoneStream();
    this._mediaStream = stream;

    const wsUrl = getWsUrlFn(attemptId, language, 16000);
    const WebSocketImpl = typeof WebSocket !== 'undefined' ? WebSocket : null;
    if (!WebSocketImpl) {
      throw new Error('WebSocket is not supported in this browser.');
    }

    await new Promise((resolve, reject) => {
      const ws = new WebSocketImpl(wsUrl);
      this._websocket = ws;
      let settled = false;

      ws.onopen = () => {
        // Wait for server 'ready' or 'error' frame
      };

      ws.onmessage = (event) => {
        let data;
        try {
          data = JSON.parse(event.data);
        } catch {
          return;
        }

        if (data.type === 'ready') {
          settled = true;
          this._setupAudioPipeline(stream, ws);
          this.activeEngine = 'vosk';
          this.isStarting = false;
          this.isListening = true;
          this.statusMessage = VOICE_STATUS_MESSAGES.LISTENING;
          this.notifySubscribers();
          resolve();
          return;
        }

        if (data.type === 'partial') {
          if (data.text) {
            this._receivedAnySpeech = true;
            this.statusMessage = VOICE_STATUS_MESSAGES.PROCESSING;
            this.notifySubscribers();
            if (this._callbacks.onPartial) {
              this._callbacks.onPartial(data.text);
            }
          }
          return;
        }

        if (data.type === 'final') {
          const clean = (data.text || '').trim();
          if (clean && clean !== this._lastFinalText) {
            this._lastFinalText = clean;
            this._receivedAnySpeech = true;
            this.statusMessage = VOICE_STATUS_MESSAGES.RECOGNIZED;
            this.notifySubscribers();
            if (this._callbacks.onFinal) {
              this._callbacks.onFinal(clean);
            }
          }
          return;
        }

        if (data.type === 'stopped') {
          this._finalizeStop();
          return;
        }

        if (data.type === 'error') {
          const msg = data.message || 'Vosk recognition error.';
          this.statusMessage = VOICE_STATUS_MESSAGES.ERROR;
          this.errorDetail = msg;
          if (!settled) {
            settled = true;
            reject(new Error(msg));
          } else {
            this.stop();
            if (this._callbacks.onError) {
              this._callbacks.onError(msg);
            }
          }
        }
      };

      ws.onerror = () => {
        const msg = 'Connection error with local Vosk recognition service.';
        this.statusMessage = VOICE_STATUS_MESSAGES.ERROR;
        this.errorDetail = msg;
        if (!settled) {
          settled = true;
          reject(new Error(msg));
        } else {
          this.stop();
          if (this._callbacks.onError) {
            this._callbacks.onError(msg);
          }
        }
      };

      ws.onclose = () => {
        if (this.isListening) {
          this._finalizeStop();
        }
      };
    });
  }

  _setupAudioPipeline(stream, ws) {
    const AudioContextImpl =
      typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
    if (!AudioContextImpl) {
      throw new Error('Web Audio API is not supported in this browser.');
    }

    const audioCtx = new AudioContextImpl();
    this._audioContext = audioCtx;
    const source = audioCtx.createMediaStreamSource(stream);
    this._sourceNode = source;

    const processor = audioCtx.createScriptProcessor(4096, 1, 1);
    this._processorNode = processor;

    processor.onaudioprocess = (event) => {
      if (!this.isListening || !ws || ws.readyState !== 1) return;
      const inputData = event.inputBuffer.getChannelData(0);
      const pcmBuffer = downsampleToInt16(inputData, audioCtx.sampleRate, 16000);
      ws.send(pcmBuffer);
    };

    source.connect(processor);
    processor.connect(audioCtx.destination);
  }

  async _startBrowserSession({ language }) {
    const SpeechRecognitionClass = this.getBrowserSpeechRecognitionClass();
    if (!SpeechRecognitionClass) {
      this.statusMessage = VOICE_STATUS_MESSAGES.UNAVAILABLE;
      throw new Error('Browser speech recognition is not supported.');
    }

    // Request microphone permission explicitly if getUserMedia is available
    if (this.isMicrophoneSupported()) {
      const stream = await this._requestMicrophoneStream();
      // Release getUserMedia probe stream immediately so SpeechRecognition owns the mic cleanly
      stream.getTracks().forEach((track) => track.stop());
    }

    const recognition = new SpeechRecognitionClass();
    this._recognition = recognition;
    recognition.lang = language || 'en-US';
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;

    recognition.onstart = () => {
      this.activeEngine = 'browser';
      this.isStarting = false;
      this.isListening = true;
      this.statusMessage = VOICE_STATUS_MESSAGES.LISTENING;
      this.notifySubscribers();
    };

    recognition.onresult = (event) => {
      if (!event || !event.results) return;

      let interimText = '';
      const newFinalChunks = [];

      const startIdx = typeof event.resultIndex === 'number' ? event.resultIndex : 0;
      for (let i = startIdx; i < event.results.length; i += 1) {
        const result = event.results[i];
        const transcript = (result?.[0]?.transcript || '').trim();
        if (!transcript) continue;

        if (result.isFinal) {
          if (!this._processedFinalIndices.has(i)) {
            this._processedFinalIndices.add(i);
            if (transcript !== this._lastFinalText) {
              this._lastFinalText = transcript;
              newFinalChunks.push(transcript);
            }
          }
        } else {
          interimText = interimText ? `${interimText} ${transcript}` : transcript;
        }
      }

      if (interimText) {
        this._receivedAnySpeech = true;
        this.statusMessage = VOICE_STATUS_MESSAGES.PROCESSING;
        this.notifySubscribers();
        if (this._callbacks.onPartial) {
          this._callbacks.onPartial(interimText);
        }
      }

      if (newFinalChunks.length > 0) {
        const combinedFinal = newFinalChunks.join(' ').trim();
        this._receivedAnySpeech = true;
        this.statusMessage = VOICE_STATUS_MESSAGES.RECOGNIZED;
        this.notifySubscribers();
        if (this._callbacks.onFinal) {
          this._callbacks.onFinal(combinedFinal);
        }
      }
    };

    recognition.onerror = (event) => {
      const errCode = event?.error || 'unknown';
      if (errCode === 'aborted') {
        return;
      }

      let message = 'Speech recognition error occurred.';
      if (errCode === 'not-allowed' || errCode === 'service-not-allowed') {
        this.permissionStatus = 'denied';
        this.statusMessage = VOICE_STATUS_MESSAGES.PERMISSION_DENIED;
        message = 'Microphone permission was denied. Allow access or use keyboard input.';
      } else if (errCode === 'no-speech') {
        this.statusMessage = VOICE_STATUS_MESSAGES.NO_SPEECH;
        message = 'No speech detected. Speak clearly and try again.';
      } else if (errCode === 'audio-capture') {
        this.statusMessage = VOICE_STATUS_MESSAGES.ERROR;
        message = 'No microphone detected or audio capture failed.';
      } else if (errCode === 'network') {
        this.statusMessage = VOICE_STATUS_MESSAGES.ERROR;
        message = 'Network error during browser speech recognition. Check connection or switch to keyboard input.';
      } else {
        this.statusMessage = VOICE_STATUS_MESSAGES.ERROR;
      }

      this.errorDetail = message;
      this._releaseResources();
      this.isListening = false;
      this.isStarting = false;
      this.activeEngine = null;
      this.notifySubscribers();

      if (this._callbacks.onError) {
        this._callbacks.onError(message, errCode);
      }
    };

    recognition.onend = () => {
      if (this.isListening || this.isStarting) {
        this._finalizeStop();
      }
    };

    recognition.start();
  }

  _finalizeStop() {
    this._releaseResources();
    const wasListening = this.isListening || this.isStarting;
    this.isListening = false;
    this.isStarting = false;
    this.activeEngine = null;

    if (!this.errorDetail) {
      this.statusMessage = this._receivedAnySpeech
        ? VOICE_STATUS_MESSAGES.STOPPED
        : VOICE_STATUS_MESSAGES.NO_SPEECH;
    }

    this.notifySubscribers();
    if (wasListening && this._callbacks.onStop) {
      this._callbacks.onStop({
        receivedSpeech: this._receivedAnySpeech,
        statusMessage: this.statusMessage,
      });
    }
  }

  /**
   * Stop active voice recording immediately and release all microphone resources.
   */
  stop() {
    if (!this.isListening && !this.isStarting) {
      this._releaseResources();
      return;
    }

    if (this._websocket && this._websocket.readyState === 1) {
      try {
        this._websocket.send(JSON.stringify({ action: 'stop' }));
      } catch {
        // ignore send errors on close
      }
    }

    if (this._recognition) {
      try {
        this._recognition.stop();
      } catch {
        // ignore
      }
    }

    this._finalizeStop();
  }

  _releaseResources() {
    if (this._processorNode) {
      try {
        this._processorNode.onaudioprocess = null;
        this._processorNode.disconnect();
      } catch {
        // ignore
      }
      this._processorNode = null;
    }

    if (this._sourceNode) {
      try {
        this._sourceNode.disconnect();
      } catch {
        // ignore
      }
      this._sourceNode = null;
    }

    if (this._audioContext) {
      try {
        if (typeof this._audioContext.close === 'function' && this._audioContext.state !== 'closed') {
          this._audioContext.close();
        }
      } catch {
        // ignore
      }
      this._audioContext = null;
    }

    if (this._mediaStream) {
      try {
        this._mediaStream.getTracks().forEach((track) => track.stop());
      } catch {
        // ignore
      }
      this._mediaStream = null;
    }

    if (this._websocket) {
      try {
        this._websocket.onopen = null;
        this._websocket.onmessage = null;
        this._websocket.onerror = null;
        this._websocket.onclose = null;
        if (this._websocket.readyState === 0 || this._websocket.readyState === 1) {
          this._websocket.close();
        }
      } catch {
        // ignore
      }
      this._websocket = null;
    }

    if (this._recognition) {
      try {
        this._recognition.onstart = null;
        this._recognition.onresult = null;
        this._recognition.onerror = null;
        this._recognition.onend = null;
        if (typeof this._recognition.abort === 'function') {
          this._recognition.abort();
        }
      } catch {
        // ignore
      }
      this._recognition = null;
    }
  }

  cleanUp() {
    this.stop();
    this._callbacks = {};
  }
}

export const speechRecognitionService = new SpeechRecognitionService();
export { SpeechRecognitionService };
export default speechRecognitionService;
