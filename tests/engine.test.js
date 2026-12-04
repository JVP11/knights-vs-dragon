const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../web/engine.js')();
test('initial state and legal move transition', () => {
 const s=E.startState(); assert.equal(s.toMove,E.DRAGON); assert.equal(s.knights.length,4); assert.equal(s.moves.length,2);
 const child=E.play(s,s.moves[0]); assert.equal(child.toMove,E.KNIGHTS); assert.notEqual(child.dragon,s.dragon);
});
test('search methods agree on scores across evaluators and depths', () => {
 let s=E.startState();
 for(let position=0;position<4;position++){
  for(const ev of Object.values(E.EVALS))for(const depth of [1,2,3,4]){
   const results=['minimax','alphabeta','ordered'].map(a=>E.runSearch(s,a,depth,ev));
   assert.equal(results[0].value,results[1].value);assert.equal(results[0].value,results[2].value);
   for(const r of results)assert.ok(s.moves.some(m=>JSON.stringify(m)===JSON.stringify(r.move)));
  }
  s=E.play(s,s.moves[0]); if(s.winner)break;
 }
});
