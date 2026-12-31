import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createFight, stepFight } from '../server/fight.js';

function duel() {
  const a = { id: 'a', input: { mx: 0, my: 0, gd: false } };
  const b = { id: 'b', input: { mx: 0, my: 0, gd: false } };
  const fight = createFight('f', a, b, 0);
  fight.f.a.x = fight.f.b.x - 0.8;
  let g = 0;
  const hits = [];
  const run = (ms, presses = {}) => {
    for (let t = 0; t < ms; t += 50) {
      g += 50;
      hits.push(
        ...stepFight(
          fight,
          new Map([
            ['a', a],
            ['b', b],
          ]),
          t === 0 ? presses : {},
          g,
          50,
          () => 0.5,
        ),
      );
    }
  };
  return { a, b, fight, run, hits };
}

test('down plus punch is an uppercut that launches the other bear', () => {
  const { a, fight, run, hits } = duel();
  a.input.my = 1;
  run(400, { a: { punch: true } });
  assert.equal(hits[0].move, 'uppercut');
  assert.equal(hits[0].combo, 'Апперкот');
  assert.ok(fight.f.b.y > 0);
});

test('a punch in mid-air is a belly flop', () => {
  const { a, run, hits } = duel();
  a.input.my = -1;
  run(100);
  a.input.my = 0;
  run(500, { a: { punch: true } });
  assert.equal(hits[0]?.move, 'flop');
});

test('a kick while running at the other bear is a charge', () => {
  const { a, fight, run, hits } = duel();
  fight.f.a.x = fight.f.b.x - 1.4;
  a.input.mx = 1;
  run(500, { a: { kick: true } });
  assert.equal(hits[0]?.move, 'tackle');
});

test('kicking while retreating dodges backward without hitting the opponent', () => {
  const { b, fight, run, hits } = duel();
  const startX = fight.f.b.x;
  b.input.mx = 1;
  run(250, { a: { punch: true }, b: { kick: true } });
  assert.equal(fight.f.b.act.kind, 'backstep');
  assert.ok(fight.f.b.x - startX > 0.6);
  assert.deepEqual(hits, []);
});

test('three punches landed in a row make a flurry, and two punches then a kick a spin', () => {
  const { fight, run, hits } = duel();
  const punch = () => {
    fight.f.a.x = fight.f.b.x - 0.8;
    run(450, { a: { punch: true } });
  };
  punch();
  punch();
  punch();
  assert.equal(hits[2].combo, 'Лапки-тарахтелки');
  assert.equal(hits[2].points, 2);

  punch();
  punch();
  fight.f.a.x = fight.f.b.x - 0.8;
  run(800, { a: { kick: true } });
  assert.equal(hits.at(-1).move, 'whirl');
  assert.equal(hits.at(-1).combo, 'Медвежий вихрь');
  assert.equal(hits.at(-1).points, 2);
});
