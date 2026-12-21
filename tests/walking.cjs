// Run with node tests/walking.cjs from the repository root.
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const ctx = {byId: () => ({}),readLocal:()=> "on",document:{querySelectorAll:()=>[]}};
vm.runInNewContext(fs.readFileSync("journey.js","utf8"),ctx);
const step = (type, modifier, distance, before, after, coordinates, name="") => ({
  maneuver:{type,modifier,bearing_before:before,bearing_after:after},
  distance,geometry:{coordinates},name
});
// UMKC platform offset and the short curb jog on the Student Union walk.
const departure = step("depart",null,86.6,0,270,
  [[-94.58412,39.035832],[-94.584139,39.035832],[-94.584144,39.035296]]);
ctx.prepareWalk([departure]);
assert.equal(ctx.instruction(departure,"Union"),"Head south");
const jog = () => [
  step("turn","left",109.3,175,92,[[0,0],[1,0]]),
  step("turn","left",3,92,43,[[1,0],[2,1]]),
  step("turn","right",3,43,136,[[2,1],[3,0]]),
  step("turn","left",153.4,136,92,[[3,0],[4,0]])
];
const merged = ctx.prepareWalk(jog());
assert.equal(merged.length,1);
assert.equal(merged[0].geometry.coordinates.length,5);
assert.equal(merged[0].distance,268.7);
const named = jog();
named[2].name = "Oak Street";
assert.equal(ctx.prepareWalk(named).length,4);
