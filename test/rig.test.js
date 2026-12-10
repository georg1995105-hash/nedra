import test from 'node:test';
import assert from 'node:assert/strict';
import { rigVisualProfile } from '../src/rig.js';

test('legacy or starting rig is unchanged',()=>{
  assert.deepEqual(rigVisualProfile(),{
    drill:0,motor:0,battery:0,cargo:0,scanner:0,deepChassis:false,horizonChassis:false,
    flightRate:3.8,suspension:1,beamReach:1,lampReach:1,
  });
});

test('every equipment category has three deterministic visible stages',()=>{
  for (const type of ['drill','motor','battery','cargo','scanner']) {
    assert.deepEqual([1,2,5,6,12,13,20].map(rank=>rigVisualProfile({[type]:rank})[type]),[0,1,1,2,2,3,3]);
    const ranks={drill:5,motor:7,battery:11,cargo:14,scanner:17};
    const frozen=Object.freeze(ranks);
    assert.deepEqual(rigVisualProfile(frozen),rigVisualProfile({...ranks}));
  }
});

test('lighting, auger and suspension change independently and within bounded ranges',()=>{
  const initial=rigVisualProfile();
  const scanner=rigVisualProfile({scanner:20});
  assert.ok(scanner.beamReach>1.35&&scanner.beamReach<1.45);
  assert.equal(scanner.flightRate,initial.flightRate);
  assert.ok(scanner.lampReach>1.2&&scanner.lampReach<1.3);
  const drill=rigVisualProfile({drill:20});
  assert.ok(drill.flightRate>6&&drill.flightRate<7);
  assert.equal(drill.beamReach,initial.beamReach);
  const motor=rigVisualProfile({motor:20});
  assert.ok(motor.suspension>.6&&motor.suspension<.7);
  assert.deepEqual(rigVisualProfile({drill:999,motor:20}),rigVisualProfile({drill:32,motor:20}));
  assert.deepEqual(rigVisualProfile({drill:NaN,motor:-2,scanner:Infinity}),initial);
});
