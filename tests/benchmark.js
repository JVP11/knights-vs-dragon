const E=require('../web/engine.js')();
const rows=[];
for(const depth of [2,3,4,5])for(const algorithm of ['minimax','alphabeta','ordered']){
 const results=Array.from({length:5},()=>E.runSearch(E.startState(),algorithm,depth,E.EVALS.E2));
 const a=results[0],times=results.map(r=>r.ms).sort((x,y)=>x-y);
 rows.push({depth,algorithm,value:a.value,nodes:a.nodes,leaves:a.leaves,cutoffs:a.cutoffs,median_ms:times[2]});
}
console.log(JSON.stringify({node:process.version,platform:process.platform,position:'initial',evaluation:'E2',runs:5,results:rows},null,2));
