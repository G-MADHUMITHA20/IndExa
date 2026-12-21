import { describe, it } from 'node:test';
import assert from 'node:assert';
import { formatAnswerForSpeech } from '../src/services/speechService.js';

describe('Answer Readback & Confirmation Formatting (Prompt 7)', () => {
  it('1. Reads complete multi-sentence answer draft without truncation', () => {
    const fullAnswer =
      'First sentence explains the concept. Second sentence gives an example. Third sentence concludes.';
    const spoken = formatAnswerForSpeech(fullAnswer, 'long_answer');
    assert.ok(spoken.includes('First sentence explains the concept.'));
    assert.ok(spoken.includes('Second sentence gives an example.'));
    assert.ok(spoken.includes('Third sentence concludes.'));
  });

  it('2. Reads MCQ selected option letter and full answer text', () => {
    const spoken = formatAnswerForSpeech('Hypertext Transfer Protocol', 'mcq', {
      optionLetter: 'B',
    });
    assert.strictEqual(
      spoken,
      'Your selected option is Option B: Hypertext Transfer Protocol.'
    );
  });

  it('3. Handles empty answer draft clearly without claiming confirmation', () => {
    const spoken = formatAnswerForSpeech('   ', 'short_answer');
    assert.strictEqual(
      spoken,
      'You have not entered an answer for this question yet.'
    );
  });
});
