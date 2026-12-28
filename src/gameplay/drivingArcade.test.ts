import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeGearAndRpm,
  stepDriftCombo,
  stepNitroState,
  TURBO_TIERS,
} from './drivingArcade.ts';

test('computeGearAndRpm produces neutral, reverse, progressive upshifts, and boost RPM bump', () => {
  const idle = computeGearAndRpm(0, 50, false);
  assert.equal(idle.gear, 'N');
  assert.ok(idle.rpm01 >= 0.12 && idle.rpm01 <= 0.25);

  const rev = computeGearAndRpm(-10, 50, false);
  assert.equal(rev.gear, 'R');
  assert.ok(rev.rpm01 > 0.35);

  const g1 = computeGearAndRpm(6, 50, false);
  const g3 = computeGearAndRpm(20, 50, false);
  const g6 = computeGearAndRpm(46, 50, false);
  assert.equal(g1.gear, '1');
  assert.equal(g3.gear, '3');
  assert.equal(g6.gear, '6');

  const boosted = computeGearAndRpm(20, 50, true);
  assert.ok(boosted.rpm01 >= g3.rpm01, 'Nitro boost should bump tachometer RPM higher');
});

test('stepNitroState drains while boosting and recharges faster while drifting', () => {
  const start = { amount: 60, active: false };
  const burning = stepNitroState(start, true, 1, 18, false, 0.1);
  assert.equal(burning.active, true);
  assert.ok(burning.amount < start.amount);

  const passive = stepNitroState({ amount: 40, active: false }, false, 1, 18, false, 0.1);
  const drifting = stepNitroState({ amount: 40, active: false }, false, 1, 18, true, 0.1);
  assert.ok(drifting.amount > passive.amount, 'Drifting should refill Nitro faster than cruising');

  // Empty tank refuses restart until minimum threshold reached
  const low = stepNitroState({ amount: 5, active: false }, true, 1, 20, false, 0.1);
  assert.equal(low.active, false);
});

test('stepDriftCombo builds multiplier, banks cash payout, and clears on collision', () => {
  let state = {
    score: 0,
    multiplier: 1,
    comboTimer: 0,
    isDrifting: false,
    bestScore: 0,
  };
  for (let i = 0; i < 30; i++) {
    state = stepDriftCombo(state, 70, 0.46, 1.3, true, false, 0.1).next;
  }
  assert.ok(state.isDrifting);
  assert.ok(state.score > 260);
  assert.ok(state.multiplier >= 2);

  // Colliding mid-drift cancels unbanked score
  const crash = stepDriftCombo(state, 50, 0.4, 1.0, false, true, 0.05);
  assert.equal(crash.next.score, 0);
  assert.equal(crash.rewardInr, 0);

  // Straightening out after comboTimer banks cash & updates bestScore
  let banked = 0;
  let reward = 0;
  let newRec = false;
  let settled = state;
  for (let i = 0; i < 15; i++) {
    const res = stepDriftCombo(settled, 60, 0.02, 0.05, false, false, 0.1);
    settled = res.next;
    banked += res.bankedScore;
    reward += res.rewardInr;
    newRec = newRec || res.newRecord;
  }
  assert.ok(banked >= 500);
  assert.ok(reward > 0);
  assert.equal(newRec, true);
  assert.equal(settled.bestScore, banked);
});

test('TURBO_TIERS progress strictly upward in cost, acceleration, and top speed', () => {
  for (let i = 1; i < TURBO_TIERS.length; i++) {
    assert.ok(TURBO_TIERS[i].costInr > TURBO_TIERS[i - 1].costInr);
    assert.ok(TURBO_TIERS[i].accelMult > TURBO_TIERS[i - 1].accelMult);
    assert.ok(TURBO_TIERS[i].maxSpeedMult > TURBO_TIERS[i - 1].maxSpeedMult);
  }
});
