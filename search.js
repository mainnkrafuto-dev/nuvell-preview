/* Shared character search. */
(function(root){'use strict';
function searchNorm(v){return String(v??'').normalize('NFKC').toLowerCase().replace(/[ァ-ヶ]/g,c=>String.fromCharCode(c.charCodeAt(0)-96)).replace(/α/g,'あるふぁ').replace(/\s+/g,'')}const searchReadings={'伊能忠敬':'いのうただたか','碇シンジ':'いかりしんじ','カヲル＆シンジ':'かをるしんじ'};const searchCache=new WeakMap();function searchName(c,q){let keys=searchCache.get(c);if(!keys){keys=[c.name,c.originalName,c.reading,c.kana,searchReadings[c.name]].filter(Boolean).map(searchNorm);searchCache.set(c,keys)}return keys.some(k=>k.includes(q))||String(c.dexNo).includes(q)}
root.NuvellSearch=Object.freeze({normalize:searchNorm,matches:searchName});
})(globalThis);
