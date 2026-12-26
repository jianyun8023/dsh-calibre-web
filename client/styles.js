const CSS = `
:is(.dsh-calibre-panel,.dcw-card,.dcw-settings,.dcw-toolrow){--dcl-hover:var(--dsw-alias-interactive-bg-hover,var(--dsw-alias-bg-layer-2));--dcl-active:var(--dsw-alias-interactive-bg-active,var(--dsw-alias-bg-layer-3));--dcl-r-sm:var(--dsw-radius-sm,6px);--dcl-r-md:var(--dsw-radius-md,8px);--dcl-hair:0.5px;--dcl-focus:var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));--dcl-warn:var(--dsw-alias-state-warn-primary,#d99a1e);--dcl-mute:color-mix(in srgb,var(--dsw-alias-label-secondary) 75%,var(--dsw-alias-label-tertiary));--dcl-surface:var(--dsw-alias-bg-module-platform,var(--dsw-alias-bg-layer-2))}
.dsh-calibre-panel{display:flex;flex-direction:column;height:100%;min-width:0;container:dcp/inline-size;color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-base)}
.dsh-calibre-header{flex:none;box-sizing:border-box;min-height:var(--dsh-frame-top-clearance,40px);display:flex;align-items:center;gap:8px;padding:0 8px 0 max(16px,var(--dsh-frame-leading-clearance,0px));border-bottom:var(--dcl-hair) solid var(--dsw-alias-border-l2)}
.dsh-calibre-title{display:flex;align-items:center;gap:8px;font-size:14px;font-weight:600;flex:none}
.dsh-calibre-quality{min-width:0;overflow:hidden;text-overflow:ellipsis;font-size:12px;color:var(--dcl-mute);white-space:nowrap}
.dsh-calibre-icon-button,.dcl-icon{flex:none;display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;padding:0;border:0;border-radius:var(--dcl-r-sm);color:var(--dsw-alias-label-secondary);background:transparent;cursor:pointer}
.dsh-calibre-icon-button{margin-inline-start:auto}
.dsh-calibre-header .dcl-chat-toggle{gap:6px;width:auto;padding:0 10px;font:inherit;font-size:13px}
.dsh-calibre-body>[hidden]{display:none}
.dsh-calibre-icon-button:hover:not(:disabled),.dcl-icon:hover:not(:disabled){background:var(--dcl-hover);color:var(--dsw-alias-label-primary)}
.dcl-icon[aria-pressed=true]{background:var(--dcl-active);color:var(--dsw-alias-label-primary)}
.dsh-calibre-icon-button:disabled,.dcl-icon:disabled{opacity:.4;cursor:default}
.dsh-calibre-body{flex:1 1 auto;min-height:0;display:flex}
.dsh-calibre-chat{flex:none;width:clamp(340px,36%,520px);min-width:0;display:flex;flex-direction:column;overflow:hidden;border-inline-start:var(--dcl-hair) solid var(--dsw-alias-border-l2)}
.dsh-calibre-chat>*{flex:1 1 auto;min-height:0}
.dsh-calibre-chat>.dcl-chat-head{flex:none;display:flex;align-items:center;gap:2px;min-height:48px;padding:0 10px 0 16px;border-bottom:var(--dcl-hair) solid var(--dsw-alias-border-l1)}
.dcl-chat-title{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:13px;font-weight:500;color:var(--dsw-alias-label-secondary)}
.dcl-chat-body{display:flex;flex-direction:column;min-height:0}
.dcl-chat-body>*{flex:1 1 auto;min-height:0}
.dsh-calibre-empty{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;padding:24px;text-align:center;font-size:13px;color:var(--dsw-alias-label-secondary)}
@container dcp (max-width:760px){
  .dsh-calibre-chat{width:100%;border:0}
  .dsh-calibre-header .dcl-pagecounts{display:none}
}
@container dcp (max-width:400px){.dsh-calibre-header{gap:4px;padding-inline:10px}.dsh-calibre-title{gap:4px}}
.dcl-main{--dcl-inset:clamp(12px,2.6cqi,24px);position:relative;flex:1 1 auto;min-width:0;min-height:0;display:flex;flex-direction:column;container:dcl/inline-size;font-size:13px}
.dcl-main[data-loading] .dcl-scroll{opacity:.6;transition:opacity .15s .2s}
:is(.dsh-calibre-header,.dcl-chat-head,.dcl-main,.dcw-card,.dcw-settings) :is(button,a,input,textarea,select):focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dcl-focus);outline-offset:1px}
.dcl-scroll,.dcl-sidebar,.dcl-related,.dcl-suggest{scrollbar-width:thin;scrollbar-color:var(--dsw-alias-border-l3) transparent}
.dcl-toolbar{flex:none;display:flex;gap:6px;align-items:center;padding:12px var(--dcl-inset) 10px}
.dcl-tools{display:flex;gap:2px;align-items:center;min-width:0}
.dcl-tools:empty{display:none}
.dcl-sort{flex:none}
.dcl-tools .dcl-drop{max-width:clamp(84px,14cqi,160px);min-width:0}
.dcl-tools .dcl-drop>span{min-width:0}
.dcl-toolbar>.dcl-icon{margin-inline-start:-4px}
.dcl-toolbar[data-detail] :is(.dcl-sort,.dcl-segment){display:none}
.dcl-drop{display:inline-flex;align-items:center;gap:4px;box-sizing:border-box;height:32px;max-width:200px;padding:0 6px 0 8px;border:0;border-radius:var(--dcl-r-sm);background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:13px;white-space:nowrap;cursor:pointer}
.dcl-drop>span{overflow:hidden;text-overflow:ellipsis}
.dcl-drop svg{flex:none;color:var(--dcl-mute)}
.dcl-drop:hover:not(:disabled),.dcl-drop[aria-expanded=true]{background:var(--dcl-hover);color:var(--dsw-alias-label-primary)}
.dcl-drop:disabled{opacity:.4;cursor:default}
.dcl-drop-native{position:relative}
.dcl-drop-native select{position:absolute;inset:0;width:100%;height:100%;opacity:0;cursor:pointer}
.dcl-segment{flex:none;display:inline-flex;gap:2px;padding:2px;border-radius:var(--dcl-r-md);background:var(--dsw-alias-bg-module-platform,var(--dsw-alias-bg-layer-2))}
.dcl-segment button{display:inline-flex;align-items:center;justify-content:center;width:32px;height:28px;padding:0;border:0;border-radius:var(--dcl-r-sm);background:transparent;color:var(--dcl-mute);cursor:pointer}
.dcl-segment button:hover{color:var(--dsw-alias-label-primary)}
.dcl-segment button[aria-pressed=true]{background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);box-shadow:0 0.5px 2px rgba(0,0,0,.14)}
.dcl-search{position:relative;flex:1 1 160px;min-width:128px;display:flex;align-items:center;gap:6px;height:36px;box-sizing:border-box;padding:0 6px 0 12px;border:1px solid transparent;border-radius:12px;background:var(--dcl-surface);color:var(--dcl-mute)}
.dcl-search:focus-within{border-color:var(--dcl-focus);background:var(--dsw-alias-bg-base);box-shadow:0 0 0 3px color-mix(in srgb,var(--dcl-focus) 14%,transparent)}
.dcl-search input{flex:1 1 auto;min-width:0;border:0;outline:0;background:transparent;font:inherit;font-size:13px;color:var(--dsw-alias-label-primary)}
.dcl-search input::placeholder{color:var(--dcl-mute)}
.dcl-main .dcl-search input:focus-visible{outline:0}
.dcl-search input::-webkit-search-cancel-button{display:none}
.dcl-clear{flex:none;display:inline-flex;align-items:center;justify-content:center;width:20px;height:20px;padding:0;border:0;border-radius:50%;background:transparent;color:var(--dcl-mute);font-size:15px;line-height:1;cursor:pointer}
.dcl-clear:hover{background:var(--dcl-hover);color:var(--dsw-alias-label-primary)}
.dcl-suggest{position:absolute;z-index:20;top:calc(100% + 6px);inset-inline:0;max-height:min(320px,45vh);overflow:auto;padding:6px;border:var(--dcl-hair) solid var(--dsw-alias-border-l2);border-radius:var(--dcl-r-md);background:var(--dsw-alias-bg-layer-1);box-shadow:0 8px 24px rgba(0,0,0,.14)}
.dcl-suggest-group{padding:6px 8px 2px;font-size:11px;color:var(--dcl-mute)}
.dcl-suggest-item{display:block;width:100%;height:34px;padding:0 8px;border:0;border-radius:var(--dcl-r-sm);background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:13px;text-align:start;cursor:pointer;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dcl-suggest-item:hover,.dcl-suggest-item[aria-selected=true]{background:var(--dcl-hover)}
.dcl-filters{flex:none;display:flex;gap:6px;align-items:center;flex-wrap:wrap;padding:0 var(--dcl-inset) 12px;border-bottom:var(--dcl-hair) solid var(--dsw-alias-border-l2);font-size:13px}
.dcl-pills{display:inline-flex;gap:2px}
.dcl-pill{height:30px;padding:0 10px;border:0;border-radius:999px;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;white-space:nowrap;cursor:pointer}
.dcl-pill:hover:not(:disabled):not([aria-pressed=true]){background:var(--dcl-hover);color:var(--dsw-alias-label-primary)}
.dcl-pill[aria-pressed=true]{background:var(--dsw-alias-label-primary);color:var(--dsw-alias-bg-base);font-weight:500}
.dcl-pill:disabled{opacity:.5;cursor:default}
.dcl-pagecounts{display:inline-flex;gap:12px;align-items:center;padding-inline-start:14px;margin-inline-start:6px;border-inline-start:1px solid var(--dsw-alias-border-l3);font-size:12px;font-variant-numeric:tabular-nums;color:var(--dcl-mute);white-space:nowrap}
.dcl-dot{display:inline-block;flex:none;width:6px;height:6px;border-radius:50%;margin-inline-end:5px;vertical-align:1px;background:var(--dsw-alias-label-tertiary)}
.dcl-dot[data-v=delete]{background:var(--dsw-alias-state-error-primary)}
.dcl-dot[data-v=fix]{background:var(--dcl-warn)}
.dcl-dot[data-v=review]{background:var(--dsw-alias-state-business-primary)}
.dcl-dot[data-v=ok]{background:var(--dsw-alias-state-success-primary)}
.dcl-spacer{flex:1 1 auto}
.dcl-ask{display:inline-flex;align-items:center;gap:6px;height:32px;margin-inline-start:auto;padding:0 12px;border:1px solid var(--dsw-alias-border-l3);border-radius:999px;background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-weight:500;white-space:nowrap;cursor:pointer}
.dcl-ask:hover{background:var(--dcl-hover);color:var(--dsw-alias-label-primary)}
.dcl-filters>.dcw-hint{flex-basis:100%;order:1}
@container dcl (max-width:570px){
  .dcl-toolbar{display:grid;grid-template-columns:auto minmax(0,1fr) auto auto;padding-block:8px}
  .dcl-search{grid-column:2/4;grid-row:1;min-width:0}
  .dcl-segment{grid-column:4;grid-row:1}
  .dcl-locations{grid-column:1/3;grid-row:2}
  .dcl-sort{grid-column:3/-1;grid-row:2;justify-self:end}
  .dcl-tools .dcl-drop{max-width:130px}
  .dcl-filters .dcl-drop{background:var(--dcl-surface);font-weight:500;color:var(--dsw-alias-label-primary)}
}
@container dcl (max-width:459px){
  .dcl-toolbar:has(.dcl-locations:empty) .dcl-search{grid-column:2/-1}
  .dcl-toolbar:has(.dcl-locations:empty) .dcl-segment{grid-row:2}
  .dcl-toolbar:has(.dcl-locations:empty) .dcl-sort{grid-column:1/4;justify-self:start}
}
@container dcl (min-width:460px) and (max-width:570px){
  .dcl-toolbar:not([data-detail]):has(.dcl-locations:empty) .dcl-search{grid-column:2}
  .dcl-toolbar:has(.dcl-locations:empty) .dcl-sort{grid-area:1/3}
}
@container dcl (max-width:570px){
  .dcl-toolbar[data-detail] .dcl-search{grid-column:2/-1}
  .dcl-toolbar[data-detail] .dcl-locations{grid-column:1/-1}
}
.dcl-notice{flex:none;display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 12px;font-size:12px;color:var(--dsw-alias-state-error-primary);background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 6%,transparent);border-bottom:var(--dcl-hair) solid var(--dsw-alias-border-l1)}
.dcl-body{position:relative;flex:1 1 auto;min-height:0;display:flex}
.dcl-content{container:books/inline-size;flex:1 1 auto;min-width:0;min-height:0;display:flex;flex-direction:column}
.dcl-sidebar{flex:none;width:208px;box-sizing:border-box;overflow:auto;padding:12px 8px 16px;border-inline-end:var(--dcl-hair) solid var(--dsw-alias-border-l2);background:color-mix(in srgb,var(--dcl-surface) 58%,var(--dsw-alias-bg-base));font-size:13px}
.dcl-sidebar[data-overlay]{position:absolute;z-index:10;inset-block:0;inset-inline-start:0;width:min(280px,85%);box-shadow:4px 0 20px rgba(0,0,0,.16)}
.dcl-backdrop{position:absolute;z-index:9;inset:0;background:rgba(0,0,0,.18)}
.dcl-cat{margin-top:8px}
.dcl-cat-head{display:flex;align-items:center;gap:6px;width:100%;height:30px;padding:0 6px;border:0;border-radius:var(--dcl-r-sm);background:transparent;color:var(--dcl-mute);font:inherit;font-size:12px;font-weight:500;cursor:pointer}
.dcl-cat-head:hover{background:var(--dcl-hover);color:var(--dsw-alias-label-secondary)}
.dcl-cat-head svg{flex:none}
.dcl-cat-head>span:nth-child(2){flex:1 1 auto;text-align:start}
.dcl-cat-head>.dcw-muted{font-weight:400;font-variant-numeric:tabular-nums}
.dcl-cat-body{padding:2px 0 2px 14px}
.dcl-cat-tools{display:flex;gap:2px;align-items:center;margin:2px 0 4px}
.dcl-cat-tools input{flex:1 1 auto;min-width:0;height:24px;box-sizing:border-box;padding:0 8px;border:0;border-radius:var(--dcl-r-sm);background:var(--dsw-alias-bg-module-platform,var(--dsw-alias-bg-layer-2));color:inherit;font:inherit;font-size:12px}
.dcl-cat-tools input::placeholder{color:var(--dcl-mute)}
.dcl-cat-sort{flex:none;height:24px;padding:0 6px;border:0;border-radius:var(--dcl-r-sm);background:transparent;color:var(--dcl-mute);font:inherit;font-size:12px;white-space:nowrap;cursor:pointer}
.dcl-cat-sort:hover{background:var(--dcl-hover);color:var(--dsw-alias-label-primary)}
.dcl-cat-items{list-style:none;margin:0;padding:0}
.dcl-cat-item{display:flex;align-items:center;justify-content:space-between;gap:8px;width:100%;min-width:0;height:32px;box-sizing:border-box;padding:0 10px;border:0;border-radius:var(--dcl-r-sm);background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:13px;text-align:start;cursor:pointer}
.dcl-cat-all{justify-content:flex-start;gap:8px}
.dcl-cat-all+.dcl-cat-all{margin-bottom:12px}
.dcl-cat-item:hover{background:var(--dcl-hover)}
.dcl-cat-item[aria-current]{background:var(--dcl-active);font-weight:500}
.dcl-cat-item>.dcw-muted{flex:none;font-size:12px;font-variant-numeric:tabular-nums}
.dcl-cat-more{display:block;height:26px;padding:0 8px;border:0;border-radius:var(--dcl-r-sm);background:transparent;color:var(--dcl-mute);font:inherit;font-size:12px;cursor:pointer}
.dcl-cat-more:hover:not(:disabled){background:var(--dcl-hover);color:var(--dsw-alias-label-primary)}
.dcl-selection{flex:none;display:flex;gap:4px;align-items:center;flex-wrap:wrap;padding:6px 12px;font-size:13px;background:color-mix(in srgb,var(--dsw-alias-state-business-primary) 7%,var(--dsw-alias-bg-base));border-bottom:var(--dcl-hair) solid var(--dsw-alias-border-l1)}
.dcl-selection strong{margin-inline-end:8px;font-weight:500}
@container books (max-width:520px){
  .dcl-selection .dcw-btn:not([data-ghost]){order:1;flex:auto}
  .dcl-selection strong{margin-inline-end:auto}
  .dcl-selection .dcl-spacer{display:none}
}
.dcl-scroll{flex:1 1 auto;min-height:0;overflow:auto}
.dcl-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,120px),1fr));gap:26px 20px;padding:20px var(--dcl-inset) 32px}
.dcl-tile{position:relative;min-width:0}
.dcl-tile-open{display:flex;flex-direction:column;gap:10px;width:100%;min-width:0;padding:0;border:0;border-radius:var(--dcl-r-sm);background:transparent;color:inherit;font:inherit;text-align:start;cursor:pointer}
.dcl-tile-open .dcl-cover{transition:transform .16s ease,box-shadow .16s ease}
@media (hover:hover){.dcl-tile-open:hover .dcl-cover{transform:translateY(-2px);box-shadow:0 8px 18px rgba(0,0,0,.16),0 0 0 0.5px rgba(0,0,0,.08)}.dcl-tile-open:hover .dcl-tile-title{color:var(--dsw-alias-label-primary)}}
.dcl-tile[data-selected] .dcl-cover{box-shadow:0 0 0 2px var(--dsw-alias-state-business-primary),0 4px 12px rgba(0,0,0,.12)}
.dcl-tile-text{display:flex;flex-direction:column;gap:3px;box-sizing:border-box;width:100%;min-width:0;padding-inline:1px}
.dcl-check{position:absolute;top:0;inset-inline-start:0;display:flex;align-items:center;justify-content:center;width:36px;height:36px;opacity:0;transition:opacity .12s;cursor:pointer}
.dcl-check input{width:20px;height:20px;margin:0;appearance:none;border-radius:50%;border:2px solid white;background:rgba(0,0,0,.28);box-shadow:0 1px 3px rgba(0,0,0,.24);cursor:pointer}
.dcl-check input:checked{background:var(--dsw-alias-state-business-primary)}
.dcl-check input:checked::after{content:"";display:block;width:5px;height:9px;margin:1px auto;border:solid white;border-width:0 2px 2px 0;transform:rotate(45deg)}
@media (forced-colors:active){.dcl-check input{appearance:auto}.dcl-check input:checked::after{display:none}}
.dcl-tile:hover .dcl-check,.dcl-tile[data-selecting] .dcl-check,.dcl-check:focus-within{opacity:1}
@media (hover:none){.dcl-check{opacity:1}}
.dcl-cover{position:relative;display:block;width:100%;aspect-ratio:2/3;border-radius:3px 7px 7px 3px;overflow:hidden;background:var(--dcl-surface);box-shadow:0 2px 4px rgba(0,0,0,.1),0 5px 14px rgba(0,0,0,.06),0 0 0 .5px var(--dsw-alias-border-l2)}
.dcl-cover::after{content:"";position:absolute;inset:0;pointer-events:none;border-radius:inherit;box-shadow:inset 0 0 0 1px rgba(0,0,0,.08),inset 3px 0 rgba(0,0,0,.08),inset 4px 0 rgba(255,255,255,.18)}
.dcl-cover img{display:block;width:100%;height:100%;object-fit:cover}
.dcl-cover-fallback{position:absolute;inset:0;display:flex;flex-direction:column;gap:12px;align-items:center;justify-content:center;padding:12%;text-align:center;color:var(--dsw-alias-label-secondary);background:color-mix(in srgb,var(--dsw-alias-state-business-primary) 8%,var(--dcl-surface))}
.dcl-cover-fallback span{display:-webkit-box;-webkit-line-clamp:4;-webkit-box-orient:vertical;overflow:hidden;overflow-wrap:anywhere;font-size:14px;font-weight:600;line-height:1.45}
.dcl-cover-fallback svg{flex:none;opacity:.65}
.dcl-badge{position:absolute;bottom:6px;inset-inline-end:6px;display:flex;border-radius:999px;background:var(--dsw-alias-bg-base);box-shadow:0 1px 3px rgba(0,0,0,.22)}
.dcl-corner{position:absolute;inset-inline-start:6px;bottom:6px;height:18px;padding:0 6px;border-radius:999px;background:rgba(0,0,0,.58);color:#fff;font-size:11px;line-height:18px;font-variant-numeric:tabular-nums}
.dcl-tile-title{font-size:14px;line-height:20px;font-weight:500;overflow-wrap:anywhere;color:var(--dsw-alias-label-primary);display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.dcl-tile-sub{font-size:12px;line-height:18px;color:var(--dcl-mute);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dcl-skeleton .dcl-cover,.dcl-skel-line{background:linear-gradient(90deg,var(--dsw-alias-bg-module-platform,var(--dsw-alias-bg-layer-2)) 25%,var(--dsw-alias-button-ghost-active-fill,var(--dsw-alias-bg-layer-3)) 50%,var(--dsw-alias-bg-module-platform,var(--dsw-alias-bg-layer-2)) 75%);background-size:200% 100%;animation:dcl-shimmer 1.4s linear infinite;box-shadow:none}
.dcl-skeleton{display:flex;flex-direction:column;gap:8px}
.dcl-skel-line{display:block;height:12px;border-radius:4px}
.dcl-skel-short{width:60%}
@keyframes dcl-shimmer{from{background-position:200% 0}to{background-position:-200% 0}}
@media (prefers-reduced-motion:reduce){.dcl-skeleton .dcl-cover,.dcl-skel-line{animation:none}.dcl-tile-open .dcl-cover,.dcl-check,.dcl-main[data-loading] .dcl-scroll{transition:none}.dcl-tile-open:hover .dcl-cover{transform:none}}
.dcl-table{width:100%;border-collapse:separate;border-spacing:0;table-layout:fixed;font-size:13px}
.dcl-table th{position:sticky;top:0;z-index:2;height:38px;box-sizing:border-box;padding:0 8px;background:var(--dcl-surface);text-align:start;font-size:12px;font-weight:500;color:var(--dcl-mute);border-bottom:var(--dcl-hair) solid var(--dsw-alias-border-l2);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dcl-table td{height:58px;box-sizing:border-box;padding:0 8px;border-bottom:var(--dcl-hair) solid var(--dsw-alias-border-l1);vertical-align:middle;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dcl-table th:first-child,.dcl-table td:first-child{padding-inline-start:16px}
.dcl-table tbody tr:hover td{background:var(--dcl-hover)}
.dcl-table tr[data-selected] td{background:color-mix(in srgb,var(--dsw-alias-state-business-primary) 7%,transparent)}
.dcl-table input[type=checkbox]{margin:0;accent-color:var(--dsw-alias-state-business-primary);cursor:pointer}
.dcl-table col[data-col=check]{width:44px}.dcl-table col[data-col=cover]{width:44px}.dcl-table col[data-col=title]{width:auto}.dcl-table col[data-col=authors]{width:17%}.dcl-table col[data-col=series]{width:15%}.dcl-table col[data-col=publisher]{width:15%}.dcl-table col[data-col=year]{width:64px}.dcl-table col[data-col=rating]{width:84px}.dcl-table col[data-col=quality]{width:68px}
.dcl-table .dcl-cover{width:28px;border-radius:3px}
@container books (max-width:980px){.dcl-table [data-col=publisher]{display:none}}
@container books (max-width:820px){.dcl-table [data-col=year],.dcl-table [data-col=series]{display:none}}
@container books (max-width:500px){.dcl-table [data-col=rating],.dcl-table [data-col=authors]{display:none}}
.dcl-th-sort{display:inline-flex;align-items:center;gap:2px;max-width:100%;padding:0;border:0;background:transparent;color:inherit;font:inherit;cursor:pointer}
.dcl-th-sort:hover{color:var(--dsw-alias-label-primary)}
.dcl-table th[aria-sort]{color:var(--dsw-alias-label-primary)}
.dcl-link-strong{max-width:100%;padding:0;border:0;background:transparent;color:var(--dsw-alias-label-primary);font:inherit;text-align:start;cursor:pointer;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dcl-link-strong:hover{text-decoration:underline;text-underline-offset:3px}
.dcl-table .dcl-link-strong,.dcl-decision .dcl-link-strong{font-weight:500;font-size:14px}
.dcl-table .dcl-tile-sub{display:none}
@container books (max-width:500px){.dcl-table .dcl-tile-sub{display:block}}
.dcl-score{display:inline-flex;align-items:center;font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-secondary)}
.dcl-stars{color:var(--dcl-warn);letter-spacing:1px;white-space:nowrap;font-size:12px}
.dcl-pager{flex:none;display:flex;align-items:center;gap:4px;padding:8px var(--dcl-inset);border-top:var(--dcl-hair) solid var(--dsw-alias-border-l1);font-size:12px;color:var(--dcl-mute)}
.dcl-pager-info{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-variant-numeric:tabular-nums}
.dcl-pager .dcl-drop{font-size:12px;height:26px}
.dcl-pager .dcl-icon{width:26px;height:26px}
.dcl-page-jump{display:inline-flex;align-items:center;gap:4px;color:var(--dsw-alias-label-secondary);font-variant-numeric:tabular-nums}
.dcl-page-jump input{width:34px;height:24px;box-sizing:border-box;padding:0 4px;border:var(--dcl-hair) solid var(--dsw-alias-border-l3);border-radius:var(--dcl-r-sm);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;text-align:center;-moz-appearance:textfield}
.dcl-page-jump input::-webkit-inner-spin-button,.dcl-page-jump input::-webkit-outer-spin-button{-webkit-appearance:none;margin:0}
.dcl-state{height:100%;box-sizing:border-box;min-height:180px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;padding:24px;text-align:center;font-size:13px;color:var(--dsw-alias-label-secondary)}
.dcl-state>svg{color:var(--dcl-mute)}
.dcl-state strong{font-size:16px;font-weight:500;color:var(--dsw-alias-label-primary)}
.dcl-detail{--gutter:clamp(16px,4cqi,32px);box-sizing:border-box;max-width:880px;margin-inline:auto;padding:6px var(--gutter) 40px;display:flex;flex-direction:column;gap:24px;font-size:13px;line-height:1.6;overflow-wrap:anywhere}
.dcl-detail-nav{display:flex;align-items:center;justify-content:space-between;margin:0 -10px -8px}
.dcl-detail-head{display:flex;gap:clamp(16px,4cqi,32px);align-items:center}
.dcl-detail-cover{flex:none;width:clamp(88px,22cqi,154px)}
.dcl-detail-cover .dcl-cover{border-radius:6px;box-shadow:0 10px 28px rgba(0,0,0,.18),0 0 0 0.5px rgba(0,0,0,.08)}
.dcl-detail-main{flex:1 1 auto;min-width:0;display:flex;flex-direction:column;gap:6px}
.dcl-detail-heading{display:flex;flex-direction:column;gap:6px;min-width:0}
.dcl-detail h2{margin:0;font-size:clamp(20px,4cqi,26px);font-weight:600;line-height:1.35;letter-spacing:-.01em;overflow-wrap:anywhere;text-wrap:balance}
.dcl-detail-authors{font-size:15px;color:var(--dsw-alias-label-secondary)}
.dcl-detail-series{font-size:13px;color:var(--dcl-mute)}
.dcl-actions{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:10px}
.dcl-fields{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,245px),1fr));gap:12px 24px;margin:0;padding-block:20px;border-block:var(--dcl-hair) solid var(--dsw-alias-border-l2)}
.dcl-fields>div{display:grid;grid-template-columns:68px minmax(0,1fr);gap:10px;align-items:baseline}
.dcl-fields>[data-wide]{grid-column:1/-1}
.dcl-fields dt{color:var(--dcl-mute);overflow-wrap:anywhere}
.dcl-fields dd{margin:0;min-width:0;overflow-wrap:anywhere}
.dcl-inline-link{max-width:100%;padding:0;border:0;background:transparent;color:inherit;font:inherit;overflow-wrap:anywhere;text-align:start;text-decoration:none;cursor:pointer}
.dcl-inline-link:hover{color:var(--dsw-alias-label-primary);text-decoration:underline;text-underline-offset:3px}
.dcl-chip{display:inline-flex;align-items:center;gap:6px;min-height:26px;max-width:100%;padding:2px 10px;box-sizing:border-box;border:0;border-radius:999px;background:var(--dsw-alias-bg-module-platform,var(--dsw-alias-bg-layer-2));color:var(--dsw-alias-label-secondary);font:inherit;font-size:12px;text-decoration:none;cursor:pointer}
.dcl-chip:hover{background:var(--dcl-hover);color:var(--dsw-alias-label-primary)}
.dcl-chip>.dcl-chip-type{color:var(--dcl-mute)}
span.dcl-chip{cursor:default}
.dcl-section{display:flex;flex-direction:column;gap:10px}
.dcl-section h3{margin:0;font-size:16px;font-weight:600;color:var(--dsw-alias-label-primary)}
.dcl-comments{font-size:14px;line-height:1.8;color:var(--dsw-alias-label-secondary);overflow-wrap:anywhere}
.dcl-comments p{margin:0 0 10px}
.dcl-comments p:last-child{margin-bottom:0}
.dcl-quality{padding:18px;border-radius:16px;background:color-mix(in srgb,var(--dcl-surface) 75%,var(--dsw-alias-bg-base));gap:16px}
.dcl-quality-head{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.dcl-quality-score{margin-inline-start:auto;font-size:20px;font-weight:600;font-variant-numeric:tabular-nums;line-height:1}
.dcl-quality-score small{font-size:12px;font-weight:400;color:var(--dcl-mute)}
.dcl-points{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,230px),1fr));gap:10px 28px;font-size:12px}
.dcl-point{display:grid;grid-template-columns:64px minmax(0,1fr) 38px;gap:10px;align-items:center}
.dcl-points .dcw-score{text-align:end}
.dcl-meter{height:4px;border-radius:2px;overflow:hidden;background:var(--dsw-alias-button-ghost-active-fill,var(--dsw-alias-bg-layer-3))}
.dcl-meter>span{display:block;height:100%;border-radius:2px;background:var(--dcl-warn)}
.dcl-meter[data-full]>span{background:var(--dsw-alias-label-tertiary)}
.dcl-related{display:grid;grid-auto-flow:column;grid-auto-columns:96px;gap:16px;overflow-x:auto;padding:2px 2px 6px}
.dcl-related-item{display:flex;flex-direction:column;gap:6px;min-width:0;padding:0;border:0;background:transparent;color:inherit;font:inherit;text-align:start;cursor:pointer}
@media (hover:hover){.dcl-related-item:hover .dcl-cover{box-shadow:0 6px 14px rgba(0,0,0,.16),0 0 0 0.5px rgba(0,0,0,.08)}}
.dcl-notice[data-tone=info]{color:var(--dsw-alias-label-secondary);background:var(--dsw-alias-bg-module-platform,var(--dsw-alias-bg-layer-2))}
.dcl-confirm-book{display:flex;gap:12px;align-items:flex-start;margin:4px 0 12px}
.dcl-confirm-book .dcl-cover{flex:none;width:48px;border-radius:3px}
.dcl-confirm-book strong{display:block;font-size:14px;font-weight:500;overflow-wrap:anywhere}
.dcl-confirm-book .dcw-muted{font-size:12px}
.dcl-confirm-text{margin:0;font-size:13px;line-height:1.6;color:var(--dsw-alias-label-secondary)}
.dcl-confirm-warn{margin:8px 0 0;font-size:13px;color:var(--dsw-alias-state-error-primary)}
.dcl-confirm-footer{display:flex;justify-content:flex-end;gap:8px}
.dcl-overlay{position:fixed;inset:0;z-index:1000;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.32)}
.dcl-dialog{box-sizing:border-box;width:min(420px,calc(100vw - 48px));padding:20px;border-radius:14px;background:var(--dsw-alias-bg-base);box-shadow:0 18px 48px rgba(0,0,0,.24)}
.dcl-dialog h2{margin:0 0 12px;font-size:16px;font-weight:600}
.dcl-banner{display:flex;gap:8px;align-items:center;flex-wrap:wrap;padding:10px 12px;border-radius:10px;background:color-mix(in srgb,var(--dcl-warn) 10%,transparent)}
.dcl-edit{gap:20px;padding-bottom:0}
.dcl-edit-head{display:flex;align-items:baseline;gap:8px;flex-wrap:wrap}
.dcl-edit h2{font-size:18px}
.dcl-edit-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(220px,100%),1fr));gap:14px 16px}
.dcl-edit-footer{position:sticky;bottom:0;z-index:3;display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:0 calc(-1 * var(--gutter));padding:12px var(--gutter);background:var(--dsw-alias-bg-base);border-top:var(--dcl-hair) solid var(--dsw-alias-border-l2)}
.dcl-rating{display:inline-flex;align-items:center;gap:2px;height:32px}
.dcl-rating button{width:24px;height:24px;padding:0;border:0;border-radius:4px;background:transparent;color:var(--dsw-alias-border-l4);font-size:18px;line-height:1;cursor:pointer}
.dcl-rating button[data-on]{color:var(--dcl-warn)}
.dcl-rating button:hover{background:var(--dcl-hover)}
.dcl-rating .dcl-rating-clear{width:auto;padding:0 6px;margin-inline-start:6px;font-size:12px;color:var(--dcl-mute)}
@container books (max-width:560px){
  .dcl-grid{grid-template-columns:repeat(auto-fill,minmax(min(100%,104px),1fr));padding:16px 14px 24px;gap:20px 14px}
  .dcl-detail-head{display:grid;grid-template-columns:auto minmax(0,1fr)}
  .dcl-detail-main{display:contents}
  .dcl-actions{grid-column:1/-1;margin:0}
  .dcl-edit-footer{gap:6px}
  .dcl-pager-info{display:none}
  .dcl-pager{justify-content:space-between}
}
.dcw-card{container:card/inline-size;box-sizing:border-box;min-width:0;width:100%;max-width:640px;overflow-wrap:anywhere;margin:6px 0;padding:14px;display:flex;flex-direction:column;gap:12px;border:1px solid var(--dsw-alias-border-l2);border-radius:16px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font-size:13px;line-height:1.6}
.dcw-head{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.dcw-title{font-size:15px;font-weight:600}
.dcw-muted{color:var(--dcl-mute,var(--dsw-alias-label-secondary))}
.dcw-secondary{color:var(--dsw-alias-label-secondary)}
.dcw-chips{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
.dcw-list{display:flex;flex-direction:column;gap:2px;margin:0 -6px}
.dcw-row{display:flex;gap:10px;align-items:center;width:100%;box-sizing:border-box;padding:6px;border:0;border-radius:8px;background:transparent;color:inherit;font:inherit;text-align:start;cursor:pointer}
.dcw-row:hover{background:var(--dsw-alias-interactive-bg-hover,var(--dsw-alias-bg-layer-2))}
.dcw-cover{flex:none;width:30px;height:42px;border-radius:4px;object-fit:cover;background:var(--dsw-alias-button-ghost-active-fill,var(--dsw-alias-bg-layer-3))}
.dcw-cover-lg{width:76px;height:108px;border-radius:6px}
.dcw-main{flex:1 1 auto;min-width:0;display:flex;flex-direction:column;gap:2px}
.dcw-ellipsis{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dcw-score{flex:none;font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-secondary)}
.dcw-detail{display:flex;gap:12px;align-items:flex-start}
.dcw-fields{display:grid;grid-template-columns:auto minmax(0,1fr);gap:4px 10px;margin:4px 0 0}
.dcw-fields dt{color:var(--dcl-mute)}
.dcw-fields dd{margin:0;min-width:0;overflow-wrap:anywhere}
.dcw-issues{margin:0;padding:0;list-style:none;display:flex;flex-direction:column;gap:4px}
.dcw-issues li{display:flex;gap:6px;flex-wrap:wrap;align-items:baseline}.dcw-issues .dcw-ellipsis{white-space:normal}
.dcw-diff{display:flex;flex-direction:column;gap:2px;padding:8px 10px;border-radius:8px;background:var(--dsw-alias-bg-module-platform,var(--dsw-alias-bg-layer-2))}
.dcw-old{text-decoration:line-through;color:var(--dcl-mute)}
.dcw-link{padding:0;border:0;background:transparent;color:inherit;font:inherit;text-decoration:underline;text-underline-offset:2px;cursor:pointer}
.dcw-footer{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.dcw-btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;box-sizing:border-box;min-height:34px;max-width:100%;padding:6px 12px;border:0;border-radius:var(--dsw-radius-md,8px);background:transparent;box-shadow:inset 0 0 0 0.5px var(--dsw-alias-border-l4);color:var(--dsw-alias-label-primary);font:inherit;font-size:13px;line-height:1.4;text-decoration:none;cursor:pointer}
.dcw-btn:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover,var(--dsw-alias-bg-layer-2))}
.dcw-btn[data-primary]{box-shadow:none;background:var(--dsw-alias-button-primary-fill,var(--dsw-alias-label-primary));color:var(--dsw-alias-label-primary-foreground,var(--dsw-alias-bg-base))}
.dcw-btn[data-primary]:hover:not(:disabled){background:var(--dsw-alias-button-primary-hover,var(--dsw-alias-button-primary-fill,var(--dsw-alias-label-primary)))}
.dcw-btn[data-ghost]{box-shadow:none;color:var(--dsw-alias-label-secondary)}
.dcw-btn[data-ghost]:hover:not(:disabled){color:var(--dsw-alias-label-primary)}
.dcw-btn[data-danger]{color:var(--dsw-alias-state-error-primary)}
.dcw-btn[data-danger]:hover:not(:disabled){background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 8%,transparent)}
.dcw-btn[data-danger][data-primary]{background:var(--dsw-alias-state-error-primary);color:#fff;box-shadow:none}
.dcw-btn[data-danger][data-primary]:hover:not(:disabled){background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 88%,#000)}
.dcw-btn[data-size=sm]{min-height:30px;padding:4px 10px;gap:4px;border-radius:var(--dsw-radius-sm,6px);font-size:12px}
.dcw-btn svg{flex:none}
.dcw-btn:disabled{opacity:.4;cursor:not-allowed}
.dcw-toolrow{display:flex;align-items:center;gap:6px;min-height:24px;font-size:13px;color:var(--dcl-mute)}
.dcw-error{color:var(--dsw-alias-state-error-primary)}
.dcw-bar{display:flex;height:6px;border-radius:3px;overflow:hidden;background:var(--dsw-alias-button-ghost-active-fill,var(--dsw-alias-bg-layer-3))}
.dcw-bar>span[data-v=delete]{background:var(--dsw-alias-state-error-primary)}
.dcw-bar>span[data-v=fix]{background:var(--dcl-warn)}
.dcw-bar>span[data-v=review]{background:var(--dsw-alias-state-business-primary)}
.dcw-bar>span[data-v=ok]{background:var(--dsw-alias-state-success-primary)}
.dcw-settings{display:flex;flex-direction:column;gap:20px;max-width:640px}
.dcw-section{display:flex;flex-direction:column;gap:14px}
.dcw-section+.dcw-section{border-top:1px solid var(--dsw-alias-border-l2);padding-top:20px}
.dcw-settings>.dcw-footer{position:sticky;bottom:0;background:var(--dsw-alias-bg-base);padding:12px 0;border-top:1px solid var(--dsw-alias-border-l2)}
.dcw-section h3{margin:0;font-size:16px;font-weight:600}
.dcw-field{display:flex;min-width:0;flex-direction:column;gap:6px}
.dcw-field label,.dcw-field-label{font-size:13px;color:var(--dsw-alias-label-secondary)}
.dcw-field input,.dcw-field textarea,.dcw-field select,.dcw-select{box-sizing:border-box;min-width:0;height:36px;padding:0 10px;border:0.5px solid var(--dsw-alias-border-l4);border-radius:var(--dsw-radius-md,8px);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font:inherit;font-size:13px}
.dcw-field textarea{height:auto;min-height:64px;padding:8px 10px;line-height:1.6;resize:vertical}
.dcw-field :is(input,textarea,select):focus{outline:0;border-color:var(--dsw-alias-state-business-primary);box-shadow:0 0 0 3px color-mix(in srgb,var(--dsw-alias-state-business-primary) 16%,transparent)}
.dcw-field :is(input,textarea,select):disabled{opacity:.6}
.dcw-field input[type=checkbox],.dcw-field input[type=radio]{height:auto;box-shadow:none}
.dcw-hint{font-size:12px;line-height:1.6;color:var(--dcl-mute,var(--dsw-alias-label-secondary))}.dcw-hint.dcw-error{color:var(--dsw-alias-state-error-primary)}
.dcw-rules{display:grid;grid-template-columns:1fr auto;gap:6px 12px;align-items:center}
.dcl-decisions{display:flex;flex-direction:column;gap:8px}
.dcl-decision-group{margin-top:4px;font-size:12px;font-weight:500;color:var(--dsw-alias-label-secondary)}
.dcl-decision{display:grid;grid-template-columns:44px minmax(0,1fr) auto;gap:12px;align-items:start;padding:10px;border-radius:10px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1)}
.dcl-decision .dcl-cover{width:44px;border-radius:4px}
.dcl-decision[data-choice=delete]{border-color:var(--dsw-alias-state-error-primary);background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 6%,transparent)}
.dcl-decision-main{display:flex;flex-direction:column;gap:4px;min-width:0;font-size:13px}
.dcl-decision .dcl-link-strong{white-space:normal;overflow-wrap:anywhere;text-wrap:balance}
.dcl-decision-book{display:flex;flex-direction:column;gap:4px;min-width:0}
.dcl-decision-book>.dcw-muted{font-size:12px}
.dcl-choice{display:inline-flex;border:1px solid var(--dsw-alias-border-l2);border-radius:8px;overflow:hidden;flex:none}
.dcl-choice button{font:inherit;font-size:12px;padding:6px 10px;border:0;background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer}
.dcl-choice button+button{border-inline-start:1px solid var(--dsw-alias-border-l2)}
.dcl-choice button[aria-checked=true]{background:var(--dsw-alias-label-primary);color:var(--dsw-alias-bg-base)}
.dcl-choice button[aria-checked=true][data-d=delete]{background:var(--dsw-alias-state-error-primary);color:#fff}
.dcl-choice button:disabled{cursor:default}
.dcl-confirm{display:flex;gap:8px;align-items:flex-start;padding:8px 10px;border-radius:8px;background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 8%,transparent);font-size:13px;cursor:pointer}
.dcl-confirm input{margin-top:3px}
@container card (max-width:520px){
  .dcl-decision{grid-template-columns:44px minmax(0,1fr)}
  .dcl-decision-main{display:contents}
  .dcl-decision-main>:not(.dcl-decision-book),.dcl-decision .dcl-choice{grid-column:1/-1}
  .dcl-choice button{flex:1}
}
@container card (max-width:320px){
  .dcl-decision{gap:8px}
  .dcl-decisions~.dcw-footer .dcw-btn{width:100%}
  .dcw-cover-lg{width:50px;height:75px}
}
@media (pointer:coarse){
  .dsh-calibre-header,.dcl-icon,.dsh-calibre-icon-button,.dcl-segment button,.dcl-drop,.dcl-pill,.dcl-ask,.dcl-search,.dcl-cat-head,.dcl-cat-item,.dcw-btn,.dcl-choice button,.dcl-suggest-item,.dcw-field :is(input,select),.dcw-select{min-height:44px}
  .dcl-icon,.dsh-calibre-icon-button,.dcl-segment button,.dcl-choice button{min-width:44px}
  .dcl-check{width:44px;height:44px}
  .dcl-table input[type=checkbox]{width:20px;height:20px}
  .dcl-search input,.dcw-field :is(input,textarea,select){font-size:16px}
  .dcw-btn[data-size=sm],.dcl-pager .dcl-drop,.dcl-cat-tools input,.dcl-cat-sort,.dcl-rating button{min-height:44px}
  .dcl-rating{height:auto;flex-wrap:wrap}
  .dcl-rating button{min-width:44px}
}
.dcl-evidence{border-collapse:collapse;font-size:12px}
.dcl-evidence th,.dcl-evidence td{padding:3px 10px 3px 0;text-align:start;vertical-align:top;overflow-wrap:anywhere}
.dcl-evidence th{color:var(--dcl-mute);font-weight:400;white-space:nowrap}
.dcl-proposal{display:flex;flex-direction:column;gap:6px}
.dcl-proposal-row{display:flex;gap:10px;align-items:flex-start;padding:8px 10px;border-radius:8px;background:var(--dsw-alias-bg-module-platform,var(--dsw-alias-bg-layer-2));cursor:pointer}
.dcl-proposal-row[data-off]{opacity:.6}
.dcl-proposal-row input{margin-top:3px}
.dcl-proposal-main{display:flex;flex-direction:column;gap:2px;min-width:0;overflow-wrap:anywhere}
.dcl-proposal-head{display:flex;gap:6px;align-items:center;flex-wrap:wrap}
.dcw-switchrow{display:flex;gap:12px;align-items:flex-start;justify-content:space-between}
.dcw-switchrow .dcw-main>span:first-child{font-size:13px;line-height:20px;color:var(--dsw-alias-label-primary)}`;

export { CSS };
