import { useState, useEffect, useCallback } from 'react';
import speechService from '../services/speechService';
import { useAccessibility } from '../context/AccessibilityContext';

/**
 * Reusable React hook wrapping IndExa's SpeechSynthesis service.
 * Syncs with AccessibilityContext speech preferences and cleans up on unmount.
 */
export function useSpeechSynthesis({ stopOnUnmount = true } = {}) {
  const { speechEnabled, speechRate, speechVolume, preferredVoice } = useAccessibility();

  const [status, setStatus] = useState(() => ({
    isSpeaking: speechService.isSpeakingState,
    isPaused: speechService.isPausedState,
    supported: speechService.isSupported(),
  }));

  useEffect(() => {
    const unsubscribe = speechService.subscribe((next) => {
      setStatus(next);
    });
    return () => {
      unsubscribe();
      if (stopOnUnmount) {
        speechService.stop();
      }
    };
  }, [stopOnUnmount]);

  const speak = useCallback(
    (text, options = {}) => {
      if (!speechEnabled) {
        if (options.onDisabled) options.onDisabled();
        return;
      }
      speechService.speak(text, {
        rate: speechRate,
        volume: speechVolume,
        voiceName: preferredVoice,
        ...options,
      });
    },
    [speechEnabled, speechRate, speechVolume, preferredVoice]
  );

  const pause = useCallback(() => speechService.pause(), []);
  const resume = useCallback(() => speechService.resume(), []);
  const stop = useCallback(() => speechService.stop(), []);
  const getVoices = useCallback(() => speechService.getVoices(), []);

  return {
    ...status,
    speechEnabled,
    speak,
    pause,
    resume,
    stop,
    getVoices,
  };
}

export default useSpeechSynthesis;
