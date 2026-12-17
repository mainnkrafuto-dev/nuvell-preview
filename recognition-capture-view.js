/* Product capture surface. A scoped shadow tree avoids changing existing nuvell tabs. */
(function(root){'use strict';
function create(host,options){
 const surface=host.attachShadow({mode:'open'});
 surface.innerHTML=`<style>
 :host{display:block;flex:1;min-height:0;min-width:0;color:#f1eff5;font:14px system-ui;color-scheme:dark}
 
:host{color-scheme:dark;font-family:system-ui,sans-serif;background:#16141b;color:#f1eff5}*{box-sizing:border-box} .capture-body{margin:auto;padding:18px;max-width:720px}h1{font-size:22px;margin:0 0 8px}h2{font-size:17px}h3{font-size:15px;margin:18px 0 8px}p,small{line-height:1.5;color:#c8c3d2}button,input{font:inherit;color:inherit;background:#282530;border:1px solid #50465f;border-radius:9px;padding:10px;max-width:100%}button:disabled{opacity:.45}button[aria-pressed=true]{border-color:#c5a5ff;background:#44355e}section{border-bottom:1px solid #393340;padding:12px 0}.row{display:flex;gap:10px;align-items:center;flex-wrap:wrap}.grow{flex:1;min-width:120px;overflow-wrap:anywhere}.grow small{display:block;margin-top:4px}.source-thumb{width:56px;height:56px;flex:none;border-radius:7px}.result-card{padding:10px 0}.choices{display:flex;flex-wrap:wrap;gap:6px;margin:8px 0}.quiet{font-size:12px;padding:6px 12px;margin-top:6px}#error{color:#ffb2b2}#progress,#stats,#count-status{color:#cbb1f4;font-weight:600}label{display:inline-flex;align-items:center;gap:6px}#files{display:block;width:100%}input[type=number]{width:110px}button.primary{background:#7558ad;border-color:#a48bd2;flex:1;font-weight:600}  #frames{display:flex;overflow-x:auto;overflow-y:hidden;gap:6px;margin-top:12px;scroll-snap-type:x mandatory;padding-bottom:6px;overscroll-behavior-x:contain}.frame{flex:0 0 calc((100% - 40px)/3);min-width:0;position:relative;scroll-snap-align:center}.frame-pick{position:relative;width:100%;padding:3px;display:block;overflow:hidden;touch-action:manipulation}.frame-pick img{width:100%;height:auto;aspect-ratio:707/1536;object-fit:contain;display:block;border-radius:5px}.frame-pick span{position:absolute;top:6px;left:6px;background:#16141bdd;border-radius:12px;padding:2px 8px;font-size:12px}.frame .zoom{width:100%;padding:5px;font-size:12px;margin-top:4px}#count-image{width:100%;max-width:317px;height:auto;display:block;border-radius:4px;margin:8px 0}#count-wrap[hidden],#review[hidden],#output[hidden]{display:none}#zoom-dialog{max-width:95vw;max-height:95dvh;padding:8px;border:1px solid #50465f;border-radius:12px;background:#16141b}#zoom-image{display:block;max-width:85vw;max-height:80dvh;object-fit:contain}#zoom-close{width:100%;margin-top:6px}#zoom-image{cursor:zoom-out}.frame-remove{position:absolute;top:6px;right:6px;z-index:2;border-radius:50%;width:27px;height:27px;padding:0;display:grid;place-items:center;background:#16141be8;font-size:17px}#foreground-note{font-size:12px;margin:6px 0}pre{white-space:pre-wrap;overflow-wrap:anywhere}#frame-hint{font-size:12px}
 
.frame.selected .frame-pick{outline:2px solid #c5a5ff;outline-offset:-2px}
#progress-panel{margin:12px 0;padding:12px;background:#211d2b;border-radius:12px}#progress-panel[hidden]{display:none}
.progress-meta{display:flex;justify-content:space-between;gap:8px;align-items:center;font-size:12px;color:#c8c3d2}
#progress-track{height:7px;background:#3b324b;border-radius:9px;overflow:hidden;margin:9px 0;position:relative}
#progress-fill{height:100%;background:#b79be9;border-radius:9px;width:0;transition:width .45s ease}
.running #progress-fill{background:linear-gradient(90deg,#8d6cc9,#c9a9fa,#8d6cc9);background-size:200% 100%;animation:flow 1.5s linear infinite}
.running #progress-track.indeterminate #progress-fill{animation:slide 1.5s ease-in-out infinite}
@keyframes flow{to{background-position:-200% 0}}@keyframes slide{0%{transform:translateX(-100%)}100%{transform:translateX(360%)}}
@media(prefers-reduced-motion:reduce){.running #progress-fill,.running #progress-track.indeterminate #progress-fill{animation:none}#progress-fill{transition:none}}
.comparison{display:grid;grid-template-columns:86px minmax(0,1fr);gap:12px;align-items:start}.compare-side{min-width:0;display:flex;flex-direction:column;align-items:flex-start;gap:5px}.compare-side>small,.target-row>small{font-size:11px}.compare-side.candidate{display:grid;grid-template-columns:64px minmax(0,1fr);align-items:center}.candidate>small{grid-column:1/-1}.source-thumb,.reference-thumb{width:64px;height:64px;flex:none;display:block;border-radius:7px}.identity{min-width:0;flex:1;line-height:1.35}.identity strong{font-size:14px;display:block;max-width:100%;word-break:normal;line-break:strict;overflow-wrap:anywhere}.identity .dex{display:block;white-space:nowrap;color:#a39ab3;font-size:11px;font-weight:400;margin-top:3px}.missing-thumb{width:64px;height:64px;background:#2d2737;border-radius:7px;display:grid;place-items:center;font-size:11px;color:#a39ab3}.review-reason{font-size:12px;margin:0 0 8px;color:#dbc5ff}.review-hint{font-size:11px;display:block;margin-top:5px}.result-card{border:1px solid #393340;border-radius:10px;padding:10px;margin:0 0 8px;background:#1f1b26}.target-row{display:flex;align-items:center;gap:8px;margin-top:8px}.target-row .reference-thumb{width:40px;height:40px}.choices{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px}.choice{display:flex;align-items:center;gap:7px;text-align:left;padding:7px;min-width:0}.choice .reference-thumb,.choice .missing-thumb{width:42px;height:42px}.choice strong{font-size:12px}.confirm-candidate{width:100%;margin-top:8px;background:#44355e;border-color:#997fc6;font-size:13px;padding:9px}.confirmed summary{padding:12px 0;cursor:pointer;color:#cbb1f4;font-weight:600}.confirmed-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:7px}.confirmed-card{min-width:0;display:flex;flex-direction:column;align-items:center;text-align:center;padding:7px;background:#221d2b;border-radius:8px}.confirmed-card .identity{width:100%;flex:none}.confirmed-card strong{font-size:11px}.confirmed-card .source-thumb{width:48px;height:48px;margin-bottom:4px}
 .capture-body{-webkit-user-select:none;user-select:none;-webkit-touch-callout:none}input,textarea{-webkit-user-select:text;user-select:text;-webkit-touch-callout:default}
#frames{position:relative;overflow-anchor:none}#frames.dragging,#frames.processing{scroll-snap-type:none}#frames.processing::before,#frames.processing::after{content:'';flex:0 0 calc((100% - (100% - 40px)/3)/2 - 6px)}
.frame .drag-handle{touch-action:none;cursor:grab;-webkit-tap-highlight-color:transparent;font-size:11px}.frame.held{z-index:5;opacity:.98;pointer-events:none}.frame.held .frame-pick{border-color:#c5a5ff}.frame-pick:disabled{opacity:1}.frame-pick img{transition:opacity .2s ease}.frame.waiting .frame-pick img,.frame.active .frame-pick img{opacity:.35}.frame.done .frame-pick img{opacity:1;filter:none}
.frame-ring{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;opacity:0;overflow:visible}.frame.active .frame-ring,.frame.waiting .frame-ring,.frame.done .frame-ring{opacity:1}.frame-ring path{fill:none;stroke-width:2.5;vector-effect:non-scaling-stroke}.ring-track{stroke:#514261}.ring-value{stroke:#c5a5ff;stroke-linecap:butt}.ring-segment{stroke-linecap:butt}.frame.done .ring-value{stroke:#c5a5ff}
.running #progress-fill,.running #progress-track.indeterminate #progress-fill{animation:none;background:#b79be9}.confirmed-card .registration-name{font-size:10px;color:#a39ab3;font-weight:400;line-height:1.35;margin-top:3px;overflow-wrap:anywhere;max-width:100%}
@media(prefers-reduced-motion:reduce){.frame-pick img,.ring-value{transition:none}}
.manual-correct{font-size:11px;margin-top:6px;padding:6px 8px;width:100%;min-height:32px}.manual-picker{color:inherit;background:#221d2b;border:1px solid #50465f;border-radius:12px;padding:12px;width:min(620px,94vw);max-height:88dvh;overflow:auto}.manual-picker::backdrop{background:#000a}.manual-picker input{width:100%;font-size:16px}.manual-list{display:flex;flex-direction:column;gap:6px;max-height:48dvh;overflow:auto}.manual-choice{display:flex;align-items:center;text-align:left;gap:8px;min-height:54px}.manual-choice img{width:44px;height:44px;border-radius:5px;object-fit:contain}.manual-choice span{min-width:0;flex:1;overflow-wrap:anywhere}.manual-choice small{display:block;font-size:11px}

 [hidden]{display:none!important}
 .capture-body{height:100%;min-height:0;overflow:auto;padding:12px 16px;overscroll-behavior:contain;scroll-padding:12px}
 .capture-scroll{min-width:0}
 #files{position:absolute;width:1px;height:1px;padding:0;opacity:0;overflow:hidden;clip-path:inset(50%)}
 .file-actions,.actions{display:flex;gap:8px;margin:8px 0}.file-actions #add-files,.actions .primary{flex:1}.file-actions button,.actions button{min-height:44px}
 .frame .drag-handle{width:100%;margin-top:4px;padding:6px 2px}.frame-pick img{pointer-events:none}
 #count-status{font-size:17px;font-weight:700}#count-status:empty,#error:empty,#review-message:empty{display:none}#review-message:not(:empty){color:#ffb2b2;border:1px solid #94545d;background:#38252e;padding:10px;border-radius:8px;font-size:13px;overflow-wrap:anywhere}
 .capture-footer{padding:4px 0 8px}.capture-footer #error{overflow-wrap:anywhere}.capture-footer .actions #cancel{flex:0 0 76px}
 .choice{display:grid;grid-template-columns:42px minmax(0,1fr);gap:6px;min-width:0;padding:8px}.choice .identity{width:100%;min-width:0}.choice .branch-count{grid-column:1/-1;display:flex;flex-wrap:wrap;gap:2px 8px;font-size:11px;border-top:1px solid #50465f;padding-top:6px}.branch-count span{white-space:nowrap}
 .confirmed-card{width:100%;border:1px solid #50465f;gap:3px}.confirmed-card .character-name{width:100%;font-size:11px;line-height:1.35;overflow-wrap:anywhere}.confirmed-card .dex{font-size:10px;white-space:nowrap}.confirmed-card .source-thumb,.confirmed-card .missing-thumb{max-width:100%;width:48px;height:48px}
 .confirmed-search{width:100%;margin:6px 0 8px}.manual-mark{font-size:10px;color:#c5a5ff}.manual-picker button.primary{width:100%;margin-top:8px}
 .manual-choice[aria-pressed=true]{border-color:#c5a5ff;background:#44355e}
 #stats{font-weight:650;font-size:14px}#review .stats-grid{display:none}
 @media(max-width:360px){.capture-body{padding-inline:10px}.choice{grid-template-columns:minmax(0,1fr)}.choice .identity{grid-column:1/-1}}
 .capture-body button{transition:background-color .15s,border-color .15s,opacity .15s,transform .12s}
 .capture-body button:active:not(:disabled):not(.frame-pick):not(.drag-handle){transform:scale(.98)}
 .capture-body .manual-picker[open],.capture-body #zoom-dialog[open]{animation:nvCaptureEnter .16s ease-out both}
 @keyframes nvCaptureEnter{from{opacity:0;transform:translateY(5px)}to{opacity:1;transform:none}}
 @media(prefers-reduced-motion:reduce){.capture-body button{transition:none;transform:none}.capture-body .manual-picker[open],.capture-body #zoom-dialog[open]{animation:none}}
 #frames{margin-inline:-14px;padding-inline:2px;gap:6px}
 .frame{flex-basis:calc((100% - 40px)/3)}
 #add-files{background:#44355e;border-color:#b79be9;color:#f1e7ff;font-weight:700}
 #clear-files,.frame .frame-remove{background:#60303d;border-color:#cf8495;color:#ffe5eb}
 .frame .frame-remove{border-radius:50%;padding:0}
 .frame .drag-handle{background:#34475a;border-color:#7896b3;color:#e0edff}
 #run{background:#7558ad;border-color:#c5a5ff}
 .capture-body:has(#review:not([hidden])) #run:not(:disabled){background:#514166;border-color:#8d78ae;color:#e5daef}
 #preview{background:#39759a;border-color:#8bc9ed;color:#f4f6fa}
 .target-label{font-size:10px;color:#cbb1f4}
 .confirmed-card .target-thumb{width:36px;height:36px;border-radius:5px}
 .capture-body{overscroll-behavior-y:contain}
 #frames{touch-action:pan-x}.frame .drag-handle{touch-action:none}
 @media(max-width:360px){#frames{margin-inline:-8px}}
</style><div class="capture-body">
 <div class="capture-scroll" id="capture-scroll">
 <section id="capture-input">
 <input id="files" type="file" accept="image/png,image/jpeg,image/webp" multiple aria-label="スクリーンショット" tabindex="-1"><div class="file-actions"><button id="add-files" type="button" disabled>＋ スクショを追加</button><button id="clear-files" type="button" hidden>すべて削除</button></div><div id="frames"></div><p id="frame-hint" hidden></p><p id="count-status" aria-live="polite"></p><div id="count-wrap" hidden><canvas id="count-image" width="317" height="37" aria-label="スクショの個体数表示"></canvas><label>総個体数 <input id="count" type="number" min="1" max="2000" step="1" inputmode="numeric" aria-label="総個体数" placeholder="例：65"></label></div>
 <p id="progress" role="status" aria-live="polite"></p><div id="progress-panel" hidden><div class="progress-meta"><span id="progress-percent">計測中</span><span id="elapsed"></span></div><div id="progress-track" class="indeterminate"><div id="progress-fill"></div></div><div id="eta" class="progress-meta">残り時間を計算中</div></div><p id="foreground-note">認識中は画面を開いたままにしてください。</p><div id="input-actions" class="actions"><button id="run" class="primary" disabled>認識開始</button><button id="cancel" disabled>中止</button><button id="return-results" hidden>認識結果へ</button></div></section>
 <section id="review" hidden><h2>認識結果</h2><p id="review-message" aria-live="polite"></p><div class="stats-grid"><div><small>読み取り</small><strong id="stat-total">0</strong></div><div><small>確定</small><strong id="stat-ready">0</strong></div><div><small>要確認</small><strong id="stat-pending">0</strong></div></div><p id="stats" aria-live="polite"></p><div id="review-actions" class="actions" hidden><button id="back-to-images" hidden>画像選択へ</button><button id="preview" class="primary" disabled>登録内容を確認</button></div><div id="rows"></div><pre id="output" hidden></pre></section></div>
 <div class="capture-footer"><p id="error" role="alert"></p><button id="layout-log" type="button" hidden>診断情報を保存</button></div>
 <dialog id="zoom-dialog"><img id="zoom-image" alt="スクリーンショット拡大"><button id="zoom-close">閉じる</button></dialog><div hidden><button id="export"></button><small id="ncc-experiment"></small><small id="final-experiment"></small><small id="initial-experiment"></small><small id="coarse-experiment"></small><small id="bounded-experiment"></small></div>
 </div>`;
 return root.NuvellRecognitionCapture.mount(surface,{...options,product:true});
}
root.NuvellRecognitionCaptureView=Object.freeze({create});
})(globalThis);
