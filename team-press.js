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
root.NuvellTeamPress=Object.freeze({bind});
})(globalThis);
