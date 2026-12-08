'use strict';
importScripts('./team-attack.js?v=7');
self.onmessage=e=>{try{const {task,basis,master,targets,extras,options}=e.data;const api=self.NuvellTeamAttack;const result=task==='maximize'?api.maximize(basis,master,extras,options):task==='optimize'?api.optimize(basis,master,targets,extras,options):task==='rearrange'?api.rearrange(basis,master,targets,extras,Math.min(options.limit,300000),options):api.propose(basis,master,targets,extras,options);self.postMessage({result})}catch(e){self.postMessage({error:String(e.message||e)})}};
