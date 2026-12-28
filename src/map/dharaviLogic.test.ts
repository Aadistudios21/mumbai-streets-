import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DHARAVI_ANCHOR,
  DHARAVI_ESSENTIAL_SPOTS,
  evaluateGundaState,
  isDharaviLatLon,
} from './dharaviLogic';

test('isDharaviLatLon matches real Dharavi bounds and excludes South Mumbai', () => {
  assert.equal(isDharaviLatLon(DHARAVI_ANCHOR.lat, DHARAVI_ANCHOR.lon), true);
  assert.equal(isDharaviLatLon(18.9405, 72.8234), false); // Marine Drive
  assert.equal(isDharaviLatLon(18.9220, 72.8347), false); // Gateway of India
  assert.equal(DHARAVI_ESSENTIAL_SPOTS.length >= 5, true);
});

test('evaluateGundaState transitions idle -> taunt -> chase -> retreat cleanly', () => {
  const far = evaluateGundaState('idle', 30, 0, 0, 0);
  assert.equal(far.state, 'idle');
  assert.equal(far.alertMessage, null);

  const taunt = evaluateGundaState('idle', 14, 0, 0, 1.5);
  assert.equal(taunt.state, 'taunt');
  assert.ok(taunt.alertMessage);

  const chase = evaluateGundaState('taunt', 7, 2, 0, 2);
  assert.equal(chase.state, 'chase');
  assert.ok(chase.alertMessage);

  const hit = evaluateGundaState('chase', 1.5, 4, 0, 0);
  assert.equal(hit.state, 'chase');
  assert.equal(hit.shouldShake, true);

  const retreat = evaluateGundaState('chase', 8, 52, 0, 0);
  assert.equal(retreat.state, 'retreat');

  const knocked = evaluateGundaState('chase', 1, 2, 1.8, 0);
  assert.equal(knocked.state, 'knocked');
});
