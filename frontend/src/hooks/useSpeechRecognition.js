import { useState, useEffect, useCallback } from 'react';
import speechRecognitionService from '../services/speechRecognitionService';
import { getVoiceStatus, getVoiceWebSocketUrl } from '../services/api';

/**
 * Reusable React hook wrapping IndExa's SpeechRecognition service.
 * Detects available engines without prompting for microphone permission,
 * and cleans up active microphone streams on unmount.
 */
export function useSpeechRecognition({ autoDetect = true } = {}) {
  const [state, setState] = useState(() => ({
    isListening: speechRecognitionService.isListening,
    isStarting: speechRecognitionService.isStarting,
    activeEngine: speechRecognitionService.activeEngine,
    permissionStatus: speechRecognitionService.permissionStatus,
    statusMessage: speechRecognitionService.statusMessage,
    errorDetail: speechRecognitionService.errorDetail,
    capabilities: speechRecognitionService.capabilities,
  }));

  useEffect(() => {
    const unsubscribe = speechRecognitionService.subscribe((next) => {
      setState(next);
    });

    if (autoDetect) {
      speechRecognitionService.detectCapabilities(getVoiceStatus);
    }

    return () => {
      unsubscribe();
      speechRecognitionService.cleanUp();
    };
  }, [autoDetect]);

  const start = useCallback((options = {}) => {
    return speechRecognitionService.start({
      getWsUrlFn: getVoiceWebSocketUrl,
      ...options,
    });
  }, []);

  const stop = useCallback(() => {
    speechRecognitionService.stop();
  }, []);

  const detectCapabilities = useCallback(() => {
    return speechRecognitionService.detectCapabilities(getVoiceStatus);
  }, []);

  return {
    ...state,
    start,
    stop,
    detectCapabilities,
  };
}

export default useSpeechRecognition;
