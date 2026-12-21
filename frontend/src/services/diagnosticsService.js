/**
 * IndExa Platform Diagnostics View-Model Mapper
 *
 * Maps /health responses and unreachable states into calm, accurate UI states
 * without exposing raw network errors or misreporting MongoDB when the backend is down.
 */

export const DIAGNOSTIC_TONES = {
  CONNECTED: 'connected',     // subtle green
  CHECKING: 'checking',       // neutral grey
  UNAVAILABLE: 'unavailable', // muted amber warning
};

export function deriveDiagnosticsState({ isChecking, healthResult }) {
  if (isChecking && !healthResult) {
    return {
      overallTone: DIAGNOSTIC_TONES.CHECKING,
      overallLabel: 'Checking Status',
      noticeMessage: null,
      backendApi: {
        label: 'Checking Connection',
        tone: DIAGNOSTIC_TONES.CHECKING,
        detail: 'Verifying service availability',
      },
      fastApiService: {
        label: 'Checking',
        tone: DIAGNOSTIC_TONES.CHECKING,
        detail: 'Examination application service',
      },
      mongoStorage: {
        label: 'Checking',
        tone: DIAGNOSTIC_TONES.CHECKING,
        detail: 'Verifying data storage',
      },
      frontendRuntime: {
        label: 'Active',
        tone: DIAGNOSTIC_TONES.CONNECTED,
        detail: 'Examination portal ready',
      },
    };
  }

  if (!healthResult || !healthResult.success || !healthResult.data) {
    return {
      overallTone: DIAGNOSTIC_TONES.UNAVAILABLE,
      overallLabel: 'Services Unavailable',
      noticeMessage:
        healthResult?.message ||
        'Backend services are currently unavailable. Please try again shortly.',
      backendApi: {
        label: 'Temporarily Unavailable',
        tone: DIAGNOSTIC_TONES.UNAVAILABLE,
        detail: 'Examination service not responding',
      },
      fastApiService: {
        label: 'Unavailable',
        tone: DIAGNOSTIC_TONES.UNAVAILABLE,
        detail: 'Examination application service',
      },
      mongoStorage: {
        label: 'Unable to Verify',
        tone: DIAGNOSTIC_TONES.CHECKING,
        detail: 'Requires active service connection',
      },
      frontendRuntime: {
        label: 'Active',
        tone: DIAGNOSTIC_TONES.CONNECTED,
        detail: 'Examination portal ready',
      },
    };
  }

  const data = healthResult.data;
  const dbStatus = data?.database?.status;
  const isDbConnected = dbStatus === 'connected';

  return {
    overallTone: isDbConnected ? DIAGNOSTIC_TONES.CONNECTED : DIAGNOSTIC_TONES.UNAVAILABLE,
    overallLabel: isDbConnected ? 'All Systems Operational' : 'Partial Availability',
    noticeMessage: isDbConnected
      ? null
      : 'Data storage connectivity is currently unavailable. Please try again shortly.',
    backendApi: {
      label: 'Connected',
      tone: DIAGNOSTIC_TONES.CONNECTED,
      detail: 'Examination service online',
    },
    fastApiService: {
      label: 'Running',
      tone: DIAGNOSTIC_TONES.CONNECTED,
      detail: 'Examination application service',
    },
    mongoStorage: {
      label: isDbConnected ? 'Connected' : 'Connection Unavailable',
      tone: isDbConnected ? DIAGNOSTIC_TONES.CONNECTED : DIAGNOSTIC_TONES.UNAVAILABLE,
      detail: isDbConnected ? 'Assessment storage connected' : 'Assessment storage not responding',
    },
    frontendRuntime: {
      label: 'Active',
      tone: DIAGNOSTIC_TONES.CONNECTED,
      detail: 'Examination portal ready',
    },
  };
}
