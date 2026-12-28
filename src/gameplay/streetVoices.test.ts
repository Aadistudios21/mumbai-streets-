import assert from 'node:assert/strict';
import test from 'node:test';
import {
  canSpeakCategory,
  computeCrowdMurmurGain,
  computeVoiceVolume,
  pickStreetVoiceLine,
  selectPreferredIndianVoice,
  STREET_VOICE_LINES,
} from './streetVoices';

test('STREET_VOICE_LINES provides clean Mumbai street dialogue across every category', () => {
  const forbidden = /\b(mader|madar|behen|bhen|lawd|laud|chut|bhosd|gandu|mc\b|bc\b)/i;
  for (const [cat, lines] of Object.entries(STREET_VOICE_LINES)) {
    assert.ok(lines.length >= 3, `${cat} should have at least 3 varied lines`);
    for (const line of lines) {
      assert.equal(line.category, cat);
      assert.ok(line.text.trim().length >= 8);
      assert.equal(forbidden.test(line.text), false, `unexpected profanity in ${line.id}`);
    }
  }
});

test('pickStreetVoiceLine avoids repeating the immediately previous line', () => {
  const first = pickStreetVoiceLine('fight', 0.0);
  const second = pickStreetVoiceLine('fight', 0.0, first.id);
  assert.notEqual(first.id, second.id);
});

test('selectPreferredIndianVoice prefers hi-IN, then hi, then en-IN', () => {
  assert.equal(
    selectPreferredIndianVoice([
      { lang: 'en-US', name: 'US' },
      { lang: 'en-IN', name: 'India English' },
      { lang: 'hi-IN', name: 'Hindi India' },
    ])?.name,
    'Hindi India',
  );
  assert.equal(
    selectPreferredIndianVoice([
      { lang: 'en-US', name: 'US' },
      { lang: 'en-IN', name: 'India English' },
    ])?.name,
    'India English',
  );
  assert.equal(selectPreferredIndianVoice([]), null);
});

test('computeVoiceVolume attenuates smoothly and returns zero out of range', () => {
  assert.equal(computeVoiceVolume(35, 34), 0);
  assert.equal(computeVoiceVolume(40, 34), 0);
  const near = computeVoiceVolume(4, 34);
  const far = computeVoiceVolume(26, 34);
  assert.ok(near > far && far > 0 && near <= 0.92);
});

test('canSpeakCategory enforces global gap and category cooldowns while letting honks respond faster', () => {
  assert.equal(canSpeakCategory('chat', 10000, 9000, 0), false);
  assert.equal(canSpeakCategory('chat', 15000, 12000, 10000), false);
  assert.equal(canSpeakCategory('chat', 21000, 12000, 10000), true);
  assert.equal(canSpeakCategory('honk', 11200, 10000, 5000), true);
});

test('computeCrowdMurmurGain stays silent for isolated people and caps gently for crowds', () => {
  assert.equal(computeCrowdMurmurGain(0), 0);
  assert.equal(computeCrowdMurmurGain(1), 0);
  assert.ok(computeCrowdMurmurGain(6) > computeCrowdMurmurGain(3));
  assert.ok(computeCrowdMurmurGain(100) <= 0.055);
});
