import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { compassLayout } from '../public/js/mapvis.js';

describe('compassLayout', () => {
  it('keeps the plate, ticks, and cardinal labels inside the canvas', () => {
    for (const size of [240, 300, 340, 480, 640]) {
      const m = compassLayout(size, size);
      assert.ok(m.radius > 40, `radius ${m.radius} at ${size}`);
      assert.ok(m.north > 8, `north ${m.north} at ${size}`);
      assert.ok(m.south < m.height - 8, `south ${m.south} vs ${m.height} at ${size}`);
      assert.ok(m.west > 8, `west ${m.west} at ${size}`);
      assert.ok(m.east < m.width - 8, `east ${m.east} vs ${m.width} at ${size}`);
      assert.ok(m.cy + m.plate < m.height - 8, `plate bottom ${m.cy + m.plate} at ${size}`);
      assert.ok(m.cy - m.plate > 8, `plate top ${m.cy - m.plate} at ${size}`);
      assert.equal(m.cx, size / 2);
      assert.equal(m.cy, size / 2);
    }
  });
});
