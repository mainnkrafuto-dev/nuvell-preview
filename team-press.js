(function(root){'use strict';
function bind(button,detail,{delay=450,tolerance=10}={}){
 let active=null,timer=null,suppressUntil=0;
 function cancel(){if(timer!==null)clearTimeout(timer);timer=null;active=null;}
 button.addEventListener('pointerdown',e=>{if(!e.isPrimary||e.button!==0)return;cancel();suppressUntil=0;active={id:e.pointerId,x:e.clientX,y:e.clientY};timer=setTimeout(()=>{if(!active||!button.isConnected)return;timer=null;suppressUntil=Date.now()+1000;active=null;detail();},delay);});
 button.addEventListener('pointermove',e=>{if(active?.id===e.pointerId&&Math.hypot(e.clientX-active.x,e.clientY-active.y)>tolerance)cancel();});
 for(const type of ['pointerup','pointercancel','pointerleave','lostpointercapture'])button.addEventListener(type,e=>{if(active?.id===e.pointerId)cancel();});
 button.addEventListener('click',e=>{if(suppressUntil>Date.now()){e.preventDefault();e.stopImmediatePropagation();suppressUntil=0;}},true);
 button.addEventListener('contextmenu',e=>{e.preventDefault();if(suppressUntil>Date.now())return;cancel();suppressUntil=Date.now()+1000;detail();});
 button.addEventListener('keydown',e=>{if(e.key==='ContextMenu'||(e.shiftKey&&e.key==='F10')){e.preventDefault();detail();}});
 return cancel;
}
function bindReorder(button,{detail,move,preview,finish,delay=450,tolerance=9}){
 let p=null,timer=null,suppress=0;
 const clear=()=>{clearTimeout(timer);timer=null;p=null;finish?.()};
 button.addEventListener('pointerdown',e=>{if(!e.isPrimary||e.button!==0)return;clear();p={id:e.pointerId,x:e.clientX,y:e.clientY,held:false,moved:false};timer=setTimeout(()=>{if(!p||!button.isConnected)return;p.held=true;button.setPointerCapture(p.id);preview?.(p.x,p.y)},delay)});
 button.addEventListener('pointermove',e=>{if(p?.id!==e.pointerId)return;const d=Math.hypot(e.clientX-p.x,e.clientY-p.y);if(!p.held){if(d>tolerance)clear();return}if(d>tolerance)p.moved=true;if(p.moved)preview?.(e.clientX,e.clientY)});
 button.addEventListener('pointerup',e=>{if(p?.id!==e.pointerId)return;const old=p;clear();if(!old.held)return;suppress=Date.now()+800;if(old.moved)move(e.clientX,e.clientY);else detail()});
 for(const t of ['pointercancel','lostpointercapture'])button.addEventListener(t,e=>{if(p?.id===e.pointerId)clear()});
 button.addEventListener('click',e=>{if(suppress>Date.now()){e.preventDefault();e.stopImmediatePropagation()}},true);
 button.addEventListener('contextmenu',e=>e.preventDefault());
 button.addEventListener('keydown',e=>{if(e.key==='ContextMenu'||(e.shiftKey&&e.key==='F10')){e.preventDefault();detail()}});
 return clear;
}
root.NuvellTeamPress=Object.freeze({bind,bindReorder});
})(globalThis);
