/* Product capture surface. A scoped shadow tree avoids changing existing nuvell tabs. */
(function(root){'use strict';
function create(host,options){
 const surface=host.attachShadow({mode:'open'});
 surface.innerHTML=`<style>
 :host{display:block;flex:1;min-height:0;min-width:0;color:#f4f6fa;font:14px system-ui;color-scheme:dark}
 *{box-sizing:border-box} [hidden]{display:none!important}
 .capture-body{display:flex;flex-direction:column;height:100%;min-height:0;gap:0}
 .capture-scroll{flex:1;min-height:0;overflow:auto;overscroll-behavior:contain;padding:8px 14px 16px;scroll-padding:12px}
 h2{font-size:18px;margin:4px 0 8px} h3{font-size:14px;margin:12px 0 8px}p{margin:6px 0;line-height:1.5}small,.muted{font-size:12px;color:#aebdce;line-height:1.45}
 button,input{font:inherit;color:inherit;border:1px solid #46566b;background:#263344;border-radius:10px;padding:9px;max-width:100%;touch-action:manipulation}
 button:disabled{opacity:.45} button.primary{background:#39759a;border-color:#8bc9ed;font-weight:650}button[aria-pressed=true]{background:#39759a;border-color:#8bc9ed}input{font-size:16px}
 .row{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
 .instruction{padding:12px;background:#202b39;border-radius:12px;border:1px solid #354253;margin:8px 0 14px}
 .instruction p{font-size:12px;color:#c1cddb}.instruction strong{display:block;margin-bottom:5px;font-size:13px}
 #files{position:absolute;width:1px;height:1px;padding:0;opacity:0;overflow:hidden;clip-path:inset(50%)}
 .file-actions{display:flex;gap:8px;margin:8px 0}.file-actions #add-files{flex:1;min-height:44px;text-align:left;padding-left:14px}.file-actions #clear-files{font-size:12px}
 #frames{display:flex;position:relative;overflow-x:auto;overflow-y:hidden;gap:6px;margin:12px -4px 0;padding:4px 4px 7px;scroll-snap-type:x mandatory;overscroll-behavior-x:contain;overflow-anchor:none;scrollbar-width:thin}
 #frames:empty{display:none}#frames.dragging,#frames.processing{scroll-snap-type:none}#frames.processing::before,#frames.processing::after{content:'';flex:0 0 calc((100% - (100% - 40px)/3)/2 - 6px)}
 .frame{flex:0 0 calc((100% - 40px)/3);min-width:0;position:relative;scroll-snap-align:center}
 .frame-pick{width:100%;display:block;position:relative;padding:3px;border-radius:9px;overflow:hidden}
 .frame-pick img{display:block;width:100%;height:auto;aspect-ratio:707/1536;object-fit:contain;border-radius:5px;transition:opacity .2s ease;pointer-events:none;-webkit-touch-callout:none;user-select:none}
 .frame-pick span{position:absolute;top:7px;left:7px;padding:2px 7px;border-radius:10px;background:#151c26e8;font-size:12px}
 .frame-remove{position:absolute;top:6px;right:6px;width:28px;height:28px;padding:0;background:#151c26e8;border-radius:50%;font-size:18px;z-index:2}
 .frame .drag-handle{width:100%;padding:6px 2px;margin-top:4px;font-size:11px;touch-action:none;cursor:grab}
 .frame.held{z-index:5;opacity:.98;pointer-events:none}.frame-pick:disabled{opacity:1}.frame.waiting .frame-pick img,.frame.active .frame-pick img{opacity:.35}.frame.done .frame-pick img{opacity:1;filter:none}
 .frame-ring{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;opacity:0;overflow:visible}.frame.active .frame-ring,.frame.waiting .frame-ring,.frame.done .frame-ring{opacity:1}.frame-ring path{fill:none;stroke-width:2.5;vector-effect:non-scaling-stroke}.ring-track{stroke:#46566b}.ring-value{stroke:#8bc9ed;stroke-linecap:butt}.frame.done .ring-value{stroke:#a5d83d}
 #count-status{font-weight:650;color:#dce8f3;font-size:13px}#count-image{display:block;max-width:100%;height:auto;border-radius:5px;margin:8px 0}#count-wrap{padding:10px;border:1px solid #46566b;border-radius:10px}#count{width:110px}
 #progress-panel{margin:12px 0;padding:12px;background:#202b39;border-radius:12px;border:1px solid #354253}.progress-meta{display:flex;justify-content:space-between;font-size:12px;color:#aebdce;gap:6px}
 #progress-track{height:6px;background:#354253;border-radius:8px;overflow:hidden;margin:9px 0}#progress-fill{height:100%;background:#8bc9ed;border-radius:8px;transition:width .35s ease;width:0}
 #progress{font-size:13px;color:#dce8f3;font-weight:600}#foreground-note{font-size:12px;color:#aebdce}#error{font-size:13px;color:#ffb2b2;margin:4px 0;overflow-wrap:anywhere}#error:empty{display:none}#layout-log{font-size:12px;padding:6px 10px;margin-bottom:8px}
 .capture-footer{flex:none;border-top:1px solid #354253;background:#202b39;padding:10px 14px max(10px,env(safe-area-inset-bottom))}
 .actions{display:flex;gap:8px}.actions button{min-height:44px;flex:1}.actions #cancel{flex:0 0 76px}.actions #return-results{flex:1}.actions #back-to-images{flex:0 1 auto}
 .stats-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px;margin:12px 0}.stats-grid>div{display:flex;flex-direction:column;align-items:center;gap:4px;padding:11px 4px;border:1px solid #354253;background:#202b39;border-radius:10px}.stats-grid strong{font-size:23px;font-variant-numeric:tabular-nums}.stats-grid #stat-pending{color:#f4cd89}
 #stats{position:absolute;clip-path:inset(50%);width:1px;height:1px;overflow:hidden}
 .result-card{background:#202b39;border:1px solid #354253;border-radius:12px;padding:12px;margin:0 0 8px}.review-reason{font-size:12px;color:#f4cd89;margin:0 0 10px}.comparison{display:grid;grid-template-columns:76px minmax(0,1fr);gap:12px;align-items:start}.compare-side{min-width:0;display:flex;flex-direction:column;gap:4px}.compare-side.candidate{display:grid;grid-template-columns:56px minmax(0,1fr);align-items:center}.candidate>small{grid-column:1/-1}
 .source-thumb,.reference-thumb,.missing-thumb{width:56px;height:56px;border-radius:6px;flex:none;display:block}.missing-thumb{background:#354253;display:grid;place-items:center;font-size:11px}
 .identity{min-width:0;line-height:1.35;flex:1}.character-name{display:block;min-width:0;max-width:100%;overflow-wrap:anywhere;font-size:13px;line-height:1.35}.dex{display:block;white-space:nowrap;font-size:11px;color:#aebdce}
 .target-row{display:flex;align-items:center;gap:8px;margin-top:10px}.target-row .reference-thumb{width:40px;height:40px}.choices{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px;margin-top:8px}.choice{display:flex;align-items:center;text-align:left;gap:6px;min-width:0;padding:7px}.choice .reference-thumb,.choice .missing-thumb{width:40px;height:40px}.choice .character-name{font-size:12px}
 .confirm-candidate{width:100%;margin-top:10px;min-height:44px;background:#39759a;border-color:#8bc9ed}.manual-correct{width:100%;margin-top:6px;min-height:40px;background:transparent}.review-hint{display:block;margin:6px 0}
 .confirmed{border:1px solid #354253;border-radius:12px;background:#202b39;margin-top:12px;padding:0 10px 10px}.confirmed summary{padding:12px 2px 4px;font-weight:650;cursor:pointer;min-height:40px}.confirmed:not([open]){padding-bottom:0}.confirmed-search{width:100%;margin:8px 0 10px}.confirmed-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px}.confirmed-card{display:flex;min-width:0;flex-direction:column;align-items:center;gap:3px;padding:6px 3px;text-align:center;background:#263344;border:1px solid #46566b;border-radius:8px}.confirmed-card .source-thumb,.confirmed-card .missing-thumb{width:min(100%,50px);height:auto;aspect-ratio:1}.confirmed-card .character-name{font-size:11px}.confirmed-card .dex{font-size:10px}.manual-mark{font-size:10px;color:#8bc9ed}.confirmed-more{width:100%;margin-top:10px;min-height:44px}
 dialog{color:inherit;background:#202b39;border:1px solid #46566b;border-radius:14px;padding:12px;max-width:94vw;max-height:88dvh}dialog::backdrop{background:#0009}#zoom-image{display:block;max-width:85vw;max-height:76dvh;object-fit:contain;cursor:zoom-out}#zoom-close{width:100%;min-height:44px;margin-top:8px}
 .manual-picker{width:min(540px,94vw);overflow:auto}.manual-picker .row strong{flex:1}.manual-picker input,.manual-picker button.primary{width:100%;min-height:44px}.manual-picker .current-target{color:#dce8f3}.manual-list{display:flex;flex-direction:column;gap:6px;max-height:40dvh;overflow:auto;margin:10px 0}.manual-choice{display:flex;align-items:center;text-align:left;gap:8px;min-height:54px}.manual-choice img{width:44px;height:44px;object-fit:contain;border-radius:6px}.manual-choice span{flex:1;min-width:0;overflow-wrap:anywhere}.manual-choice small{display:block}
 @media(max-width:350px){.confirmed-grid{grid-template-columns:repeat(3,minmax(0,1fr))}.capture-scroll{padding-inline:10px}}
 @media(prefers-reduced-motion:reduce){.frame-pick img,#progress-fill{transition:none}}
 .branch-count{display:block;font-size:11px;color:#dce8f3;white-space:normal}#count-status{font-size:17px;font-weight:700;color:#f4f6fa}#review-message:empty{display:none}</style><div class="capture-body">
 <div class="capture-scroll" id="capture-scroll">
 <section id="capture-input"><h2>BOXのスクショ</h2><p class="muted">ガチャ限・属性順・No.降順 / 横一列以上重ねて撮影</p>
 <input id="files" type="file" accept="image/png,image/jpeg,image/webp" multiple aria-label="スクリーンショット" tabindex="-1"><div class="file-actions"><button id="add-files" type="button">＋ スクショを追加</button><button id="clear-files" type="button" hidden>すべて削除</button></div><div id="frames"></div><p id="frame-hint" hidden></p><p id="count-status" aria-live="polite"></p><div id="count-wrap" hidden><canvas id="count-image" width="317" height="37" aria-label="スクショの個体数表示"></canvas><label>総個体数 <input id="count" type="number" min="1" max="2000" step="1" inputmode="numeric" aria-label="総個体数" placeholder="例：65"></label></div>
 <p id="progress" role="status" aria-live="polite"></p><div id="progress-panel" hidden><div class="progress-meta"><span id="progress-percent">計測中</span><span id="elapsed"></span></div><div id="progress-track" class="indeterminate"><div id="progress-fill"></div></div><div id="eta" class="progress-meta">残り時間を計算中</div></div><p id="foreground-note">認識中は画面を開いたままにしてください。</p></section>
 <section id="review" hidden><h2>認識結果</h2><p id="review-message" aria-live="polite"></p><div class="stats-grid"><div><small>読み取り</small><strong id="stat-total">0</strong></div><div><small>確定</small><strong id="stat-ready">0</strong></div><div><small>要確認</small><strong id="stat-pending">0</strong></div></div><p id="stats" aria-live="polite"></p><div id="rows"></div><pre id="output" hidden></pre></section></div>
 <div class="capture-footer"><p id="error" role="alert"></p><button id="layout-log" type="button" hidden>診断情報を保存</button><div id="input-actions" class="actions"><button id="run" class="primary" disabled>認識開始</button><button id="cancel" disabled>中止</button><button id="return-results" hidden>認識結果へ</button></div><div id="review-actions" class="actions" hidden><button id="back-to-images">画像選択へ</button><button id="preview" class="primary" disabled>登録内容を確認</button></div></div>
 <dialog id="zoom-dialog"><img id="zoom-image" alt="スクリーンショット拡大"><button id="zoom-close">閉じる</button></dialog><div hidden><button id="export"></button><small id="ncc-experiment"></small><small id="final-experiment"></small><small id="initial-experiment"></small><small id="coarse-experiment"></small><small id="bounded-experiment"></small></div>
 </div>`;
 return root.NuvellRecognitionCapture.mount(surface,{...options,product:true});
}
root.NuvellRecognitionCaptureView=Object.freeze({create});
})(globalThis);
