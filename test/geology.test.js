import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { BIOMES, HEIGHT, OLD_HEIGHT, OLD_WIDTH, X_OFFSET, HUB_X, LEGACY_BOTTOM, ORES, WIDTH, tileAt, tileIndex } from '../src/core/world.js';

const originalLayout = new Map([
  [1, '3e115e2e8b34b4cdbaa82e8e556348b26950c5c13f87d3669babca95e9c0c6c3'],
  [42, '6c0d62398dd34507a31fc6cd88645b8116a1e924bd5eb173332c6769b05f7862'],
  [101, 'baeef733a82600c9ace4497bd9f61c524864e38623eb21abf826a1137028898c'],
  [1234567, 'a61778beb6c7f2e6e188824fc79eca59827a0db0251f678285fbcb20b33a2d35'],
]);

test('enriched pockets are rare, seed-specific and preserve the exact pre-update rock and ore layout', () => {
  const pocketLayouts = new Set();
  for (const [seed, originalHash] of originalLayout) {
    const state = { seed, removed: {} };
    const layout = [];
    const enriched = [];
    const oreTypes = new Set();
    for (let y=0;y<OLD_HEIGHT;y++) for (let x=X_OFFSET;x<X_OFFSET+OLD_WIDTH;x++) {
      const tile = tileAt(state,x,y);
      layout.push([tile.rock,tile.ore]);
      if (tile.richness < 3 || x === HUB_X && (y === LEGACY_BOTTOM || y === OLD_HEIGHT-1)) continue;
      assert.ok(y > LEGACY_BOTTOM && Math.abs(x-HUB_X) >= 4, 'main shaft and original strata must be unchanged');
      assert.ok(!BIOMES.some(biome=>biome.from===y), 'progression gates must not change');
      assert.ok(tile.ore && ORES[tile.ore] && tile.richness <= 4);
      enriched.push([x,y,tile.richness]);
      oreTypes.add(tile.ore);
    }
    assert.equal(createHash('sha256').update(JSON.stringify(layout)).digest('hex'),originalHash);
    assert.ok(enriched.length >= 40 && enriched.length < 160, 'enriched pockets are scarce and reachable');
    assert.ok(enriched.some(([, , richness])=>richness===4));
    assert.ok(oreTypes.size >= 4, 'enriched deposits span several mineral families');
    const coordinates = new Set(enriched.map(([x,y])=>tileIndex(x,y)));
    assert.ok(enriched.some(([x,y])=>coordinates.has(tileIndex(x+1,y)) || coordinates.has(tileIndex(x,y+1))), 'some high-grade deposits must form connected pockets');
    pocketLayouts.add(JSON.stringify(enriched));
    const [x,y,richness] = enriched[0];
    assert.equal(tileAt(state,x,y).richness,richness);
    state.removed[tileIndex(x,y)] = true;
    assert.deepEqual(tileAt(state,x,y),{rock:'air',ore:null,richness:0});
  }
  assert.equal(pocketLayouts.size,originalLayout.size);
});
