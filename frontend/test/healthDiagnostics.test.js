import { describe, it } from 'node:test';
import assert from 'node:assert';
import {
  deriveDiagnosticsState,
  DIAGNOSTIC_TONES,
} from '../src/services/diagnosticsService.js';

describe('Platform Diagnostics & Health Check State Mapping', () => {
  it('1. Shows neutral checking states while initial check is in progress', () => {
    const state = deriveDiagnosticsState({ isChecking: true, healthResult: null });
    assert.strictEqual(state.backendApi.label, 'Checking Connection');
    assert.strictEqual(state.backendApi.tone, DIAGNOSTIC_TONES.CHECKING);
    assert.strictEqual(state.fastApiService.label, 'Checking');
    assert.strictEqual(state.mongoStorage.label, 'Checking');
    assert.strictEqual(state.frontendRuntime.label, 'Active');
    assert.strictEqual(state.noticeMessage, null);
  });

  it('2. Reports Connected / Running / Connected when backend and MongoDB are healthy', () => {
    const state = deriveDiagnosticsState({
      isChecking: false,
      healthResult: {
        success: true,
        reachable: true,
        data: {
          status: 'healthy',
          service: 'IndExa Backend',
          version: '0.1.0',
          database: { status: 'connected', database: 'indexa_db' },
        },
      },
    });

    assert.strictEqual(state.backendApi.label, 'Connected');
    assert.strictEqual(state.fastApiService.label, 'Running');
    assert.strictEqual(state.mongoStorage.label, 'Connected');
    assert.strictEqual(state.frontendRuntime.label, 'Active');
    assert.strictEqual(state.noticeMessage, null);
  });

  it('3. Distinguishes backend availability from MongoDB unavailability', () => {
    const state = deriveDiagnosticsState({
      isChecking: false,
      healthResult: {
        success: true,
        reachable: true,
        data: {
          status: 'degraded',
          service: 'IndExa Backend',
          version: '0.1.0',
          database: { status: 'disconnected', database: 'indexa_db' },
        },
      },
    });

    assert.strictEqual(state.backendApi.label, 'Connected');
    assert.strictEqual(state.fastApiService.label, 'Running');
    assert.strictEqual(state.mongoStorage.label, 'Connection Unavailable');
    assert.strictEqual(state.mongoStorage.tone, DIAGNOSTIC_TONES.UNAVAILABLE);
  });

  it('4. Does not claim MongoDB is disconnected or show technical errors when backend is unreachable', () => {
    const state = deriveDiagnosticsState({
      isChecking: false,
      healthResult: {
        success: false,
        reachable: false,
        message: 'Backend services are currently unavailable. Please try again shortly.',
      },
    });

    assert.strictEqual(state.backendApi.label, 'Temporarily Unavailable');
    assert.strictEqual(state.fastApiService.label, 'Unavailable');
    assert.strictEqual(state.mongoStorage.label, 'Unable to Verify');
    assert.strictEqual(state.mongoStorage.tone, DIAGNOSTIC_TONES.CHECKING);
    assert.strictEqual(
      state.noticeMessage,
      'Backend services are currently unavailable. Please try again shortly.'
    );
    assert.ok(!state.noticeMessage.includes('uvicorn'));
    assert.ok(!state.noticeMessage.includes('Network Error'));
  });
});
