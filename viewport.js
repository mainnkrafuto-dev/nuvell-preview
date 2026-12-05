/* Shared scroll capture and restoration. No persisted state. */
(function(root){
'use strict';
function capture(elements,identify,y){
 for(const element of elements){const rect=element.getBoundingClientRect();if(rect.bottom>0)return {y,...identify(element),top:rect.top}}
 return {y};
}
function target(position,element,y){return Math.max(0,element&&Number.isFinite(position?.top)?y+element.getBoundingClientRect().top-position.top:position?.y||0)}
function create({frame,scroll,getY}){
 let version=0;
 function cancel(){version++}
 function restore(position,{find=()=>null,valid=()=>true,before=()=>{},immediate=false}={}){
  const token=++version;
  function apply(){if(token!==version||!valid())return;before();scroll({top:target(position,find(position),getY()),behavior:'instant'})}
  if(immediate)apply();frame(apply);
 }
 return Object.freeze({restore,cancel});
}
// Search sessions remember the original view exactly once, until the query is cleared.
function searchSession(initial=null){
 let origin=initial;
 return Object.freeze({
  update(value,capture){const active=!!String(value??'').trim();if(active){if(!origin)origin=capture();return {active,restore:true,position:null}}const position=origin;origin=null;return {active,restore:position!==null,position}},
  reset(position=null){origin=position},
  snapshot(){return origin}
 });
}
root.NuvellViewport=Object.freeze({capture,target,create,searchSession});
})(globalThis);
