/* Shared transient notification lifecycle. Presentation stays with each view. */
(function(root){
'use strict';
function create({schedule=setTimeout,cancel=clearTimeout}={}){
 let current=null,hold=null,exit=null;
 function clear(){if(hold!==null)cancel(hold);if(exit!==null)cancel(exit);hold=exit=null}
 function dismiss(){clear();const item=current;current=null;if(item)item.remove()}
 function show({remove,leave=()=>{},duration=3300,exitDuration=220}){
  dismiss();const item={remove};current=item;
  hold=schedule(()=>{if(current!==item)return;hold=null;leave();if(current!==item)return;exit=schedule(()=>{if(current===item)dismiss()},exitDuration)},duration);
  return Object.freeze({act(fn){if(current!==item)return false;dismiss();fn();return true},dismiss(){if(current===item)dismiss()}});
 }
 return Object.freeze({show,dismiss});
}
root.NuvellFeedback=Object.freeze({create});
})(globalThis);
