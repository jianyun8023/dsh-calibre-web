// Generated from client/index.js by npm run build:client. Do not edit.
window.__ModuleLoader__.load({
  id: 'dsh-calibre-web',
  factory(require) {
var plugin = (function () {
  'use strict';

  const API_PREFIX = '/plugins/dsh-calibre-web/api';
  // Cover widths the client may ask for; heights keep the 2:3 cover shape. A
  // short list bounds how many resized copies Calibre keeps per cover.
  const THUMB_WIDTHS = [160, 320, 480, 640];

  const APPLY_ACTION = 'calibre.apply-fixes';
  const UPDATE_ACTION = 'calibre.update-metadata';
  const DECISIONS_ACTION = 'calibre.book-decisions';
  const FIELD_LABELS = { title: '书名', authors: '作者', isbn: 'ISBN', publisher: '出版社', pubdate: '出版日期', tags: '标签',
    series: '丛书', seriesIndex: '丛书序号', languages: '语言', comments: '简介' };

  // DSH supplies require inside the generated module factory.
  const { createElement: h, Fragment, useEffect, useMemo, useRef, useState, useSyncExternalStore } = require('react');
  let P = {};
  try { P = require('@deepseek-ai/dsh-client-ui-primitives/client'); } catch { /* fall back to plain controls */ }

  const RULES = [
    ['spamEmail', 'delete', '作者/出版社含邮箱'],
    ['spamPromo', 'delete', '垃圾推广信息'],
    ['spamName', 'delete', '垃圾作者/出版社名'],
    ['badPublisher', 'delete', '低质出版源'],
    ['japanese', 'delete', '日系内容'],
    ['adult', 'delete', '色情/成人内容'],
    ['nonChinese', 'delete', '非中文书籍'],
    ['tagSpam', 'fix', '标签含推广水印'],
    ['urlPublisher', 'fix', '出版社为网址'],
    ['sourceSiteTag', 'fix', '标签含来源站水印'],
    ['titleCleanup', 'fix', '标题含无用描述（建议清理）'],
    ['metadataGap', 'review', '元数据缺失'],
    ['invalidISBN', 'review', 'ISBN 无效'],
    ['invalidYear', 'review', '出版年份异常'],
    ['duplicate', 'review', '疑似重复'],
    // Plugin extensions, built on CalibreMate's SeriesVolumeParser and BoxsetKeywords.
    ['seriesFromTitle', 'fix', '书名含卷次但未设丛书'],
    ['boxsetTitle', 'review', '疑似套装书'],
    ['periodical', 'review', '期刊/杂志'],
  ].map(([id, level, label]) => ({ id, level, label }));

  const BOXSET_TAG = 'cm_boxset';

  const DIMENSIONS = [
    ['identity', '书名与作者', 20], ['isbn', 'ISBN', 15], ['cover', '封面', 10],
    ['description', '简介', 15], ['tags', '标签', 10], ['publication', '出版信息', 10],
    ['duplicate', '重复风险', 10], ['language', '语言', 5], ['formats', '书籍格式', 5],
  ].map(([id, label, maximum]) => ({ id, label, maximum }));

  const PANEL = 'dsh-calibre-web.library';
  const CHAT = 'calibre.library.conversation';
  const LABEL = 'Calibre 书库';

  const VERDICTS = {
    delete: { label: '待删除', tone: 'danger' },
    fix: { label: '待修正', tone: 'warning' },
    review: { label: '待复核', tone: 'info' },
    ok: { label: '合格', tone: 'success' },
  };
  const shortLabels = { nonChinese: '语言不在允许范围', titleCleanup: '标题含无用描述' };
  const RULE_LABEL = Object.fromEntries(RULES.map(({ id, label }) => [id, shortLabels[id] ?? label]));
  const FILTER_LABELS = { '': '全部', problem: '有问题', delete: '待删除', fix: '待修正', review: '待复核', ok: '合格' };

  const CSS = `
:is(.dsh-calibre-panel,.dcw-card,.dcw-settings,.dcw-toolrow,.dcl-confirm-book,.dcl-confirm-footer){
  --dcl-hover:var(--dsw-alias-interactive-bg-hover,var(--dsw-alias-bg-layer-2));
  --dcl-active:var(--dsw-alias-interactive-bg-active,var(--dsw-alias-bg-layer-3));
  --dcl-surface:var(--dsw-alias-bg-module-platform,var(--dsw-alias-bg-layer-2));
  --dcl-mute:color-mix(in srgb,var(--dsw-alias-label-secondary) 76%,var(--dsw-alias-label-primary));
  --dcl-ink:color-mix(in srgb,#138f82 56%,var(--dsw-alias-label-primary));
  --dcl-tint:color-mix(in srgb,var(--dcl-ink) 9%,var(--dsw-alias-bg-base));
  --dcl-focus:var(--dcl-ink);
  --dcl-warn:var(--dsw-alias-state-warn-primary,#d99a1e);
  --dcl-danger:color-mix(in srgb,var(--dsw-alias-state-error-primary) 72%,var(--dsw-alias-label-primary));
  --dcl-r-xs:4px;
  --dcl-r-sm:6px;
  --dcl-r-md:8px;
  --dcl-r-lg:12px;
  --dcl-hair:1px;
}
.dsh-calibre-panel{display:flex;flex-direction:column;height:100%;min-width:0;container:dcp/inline-size;color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-base)}
.dsh-calibre-header{flex:none;box-sizing:border-box;min-height:var(--dsh-frame-top-clearance,40px);display:flex;align-items:center;gap:8px;padding:0 8px 0 max(16px,var(--dsh-frame-leading-clearance,0px));border-bottom:var(--dcl-hair) solid var(--dsw-alias-border-l2)}
.dsh-calibre-title{display:flex;align-items:center;gap:8px;font-size:14px;font-weight:600;flex:none}
.dsh-calibre-title svg{color:var(--dcl-ink)}
.dcl-total{flex:none}
.dsh-calibre-quality strong{font-weight:600;font-size:14px;color:var(--dsw-alias-label-primary)}
.dsh-calibre-quality{display:flex;overflow:hidden;align-items:baseline;gap:4px;font-variant-numeric:tabular-nums;min-width:0;font-size:12px;color:var(--dcl-mute);white-space:nowrap}
.dsh-calibre-icon-button,.dcl-icon{flex:none;display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;padding:0;border:0;border-radius:var(--dcl-r-sm);color:var(--dsw-alias-label-secondary);background:transparent;cursor:pointer}
.dsh-calibre-icon-button{margin-inline-start:auto}
.dsh-calibre-header .dcl-chat-toggle{gap:8px;width:auto;padding:0 8px;font:inherit;font-size:13px}
.dsh-calibre-body>[hidden]{display:none}
.dsh-calibre-icon-button:hover:not(:disabled),.dcl-icon:hover:not(:disabled){background:var(--dcl-hover);color:var(--dsw-alias-label-primary)}
.dcl-icon[aria-pressed=true]{background:var(--dcl-active);color:var(--dsw-alias-label-primary)}
.dsh-calibre-icon-button:disabled,.dcl-icon:disabled{opacity:.4;cursor:default}
.dsh-calibre-body{flex:1 1 auto;min-height:0;display:flex}
.dsh-calibre-chat{flex:none;width:clamp(340px,36%,520px);min-width:0;display:flex;flex-direction:column;overflow:hidden;border-inline-start:var(--dcl-hair) solid var(--dsw-alias-border-l2)}
.dsh-calibre-chat>*{flex:1 1 auto;min-height:0}
.dsh-calibre-chat>.dcl-chat-head{flex:none;display:flex;align-items:center;gap:4px;min-height:48px;padding:0 8px 0 16px;border-bottom:var(--dcl-hair) solid var(--dsw-alias-border-l1)}
.dcl-chat-title{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:13px;font-weight:500;color:var(--dsw-alias-label-secondary)}
.dcl-chat-body{display:flex;flex-direction:column;min-height:0}
.dcl-chat-body>*{flex:1 1 auto;min-height:0}
.dsh-calibre-empty{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;padding:24px;text-align:center;font-size:13px;color:var(--dsw-alias-label-secondary)}
@container dcp (max-width:760px){
  .dsh-calibre-chat{width:100%;border:0}
  .dsh-calibre-header .dcl-pagecounts{display:none}
}
@container dcp (max-width:400px){
  .dsh-calibre-header{gap:4px;padding-inline:12px}
  .dsh-calibre-title{gap:4px}
  .dsh-calibre-quality{flex-direction:column;gap:0;line-height:16px;margin-inline-start:4px}
  .dsh-calibre-quality .dcw-ellipsis{max-width:100%}
}
@container dcp (max-width:360px){
  .dsh-calibre-header .dcl-chat-toggle:has(.dcl-chat-label){width:36px;padding:0}
  .dcl-chat-label{position:absolute;clip-path:inset(50%);width:1px;height:1px;overflow:hidden;white-space:nowrap}
}
.dcl-main{--dcl-inset:20px;position:relative;flex:1 1 auto;min-width:0;min-height:0;display:flex;flex-direction:column;container:dcl/inline-size;font-size:13px}
.dcl-main[data-loading] .dcl-scroll{opacity:.6;transition:opacity .15s .2s}
:is(.dsh-calibre-header,.dcl-chat-head,.dcl-main,.dcw-card,.dcw-settings,.dcl-confirm-footer) :is(button,a,input,textarea,select,summary):focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dcl-focus);outline-offset:1px}
.dcl-scroll,.dcl-sidebar,.dcl-related,.dcl-suggest{scrollbar-width:thin;scrollbar-color:var(--dsw-alias-border-l3) transparent}
.dcl-toolbar{flex:none;display:flex;gap:8px;align-items:center;padding:12px var(--dcl-inset) 8px}
.dcl-tools{display:flex;gap:4px;align-items:center;min-width:0}
.dcl-tools:empty{display:none}
.dcl-sort{flex:none}
.dcl-tools .dcl-drop{max-width:clamp(84px,14cqi,160px);min-width:0}
.dcl-tools .dcl-drop>span{min-width:0}
.dcl-toolbar>.dcl-icon{width:32px;height:32px}
.dcl-toolbar[data-detail]{border-bottom:var(--dcl-hair) solid var(--dsw-alias-border-l2);padding-bottom:12px}
.dcl-toolbar[data-detail] :is(.dcl-sort,.dcl-segment){display:none}
.dcl-drop{display:inline-flex;align-items:center;gap:4px;box-sizing:border-box;height:32px;max-width:200px;padding:0 8px;border:0;border-radius:var(--dcl-r-sm);background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:13px;white-space:nowrap;cursor:pointer}
.dcl-drop>span{overflow:hidden;text-overflow:ellipsis}
.dcl-drop svg{flex:none;color:var(--dcl-mute)}
.dcl-drop:hover:not(:disabled),.dcl-drop[aria-expanded=true]{background:var(--dcl-hover);color:var(--dsw-alias-label-primary)}
.dcl-drop:disabled{opacity:.4;cursor:default}
.dcl-drop-native{position:relative}
.dcl-drop-native:focus-within{outline:2px solid var(--dcl-focus);outline-offset:1px}
.dcl-drop-native select{position:absolute;inset:0;width:100%;height:100%;opacity:0;cursor:pointer}
.dcl-segment{flex:none;display:inline-flex;gap:4px;padding:2px;border-radius:var(--dcl-r-md);background:var(--dsw-alias-bg-module-platform,var(--dsw-alias-bg-layer-2))}
.dcl-segment button{display:inline-flex;align-items:center;justify-content:center;width:32px;height:28px;padding:0;border:0;border-radius:var(--dcl-r-sm);background:transparent;color:var(--dcl-mute);cursor:pointer}
.dcl-segment button:hover{color:var(--dsw-alias-label-primary)}
.dcl-segment button[aria-pressed=true]{background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);border:1px solid var(--dsw-alias-border-l2)}
.dcl-search{position:relative;flex:1 1 160px;min-width:128px;display:flex;align-items:center;gap:8px;height:36px;box-sizing:border-box;padding:0 8px 0 12px;border:1px solid var(--dsw-alias-border-l2);border-radius:var(--dcl-r-md);background:var(--dcl-surface);color:var(--dcl-mute)}
.dcl-search:focus-within{border-color:var(--dcl-focus);background:var(--dsw-alias-bg-base);box-shadow:0 0 0 2px color-mix(in srgb,var(--dcl-focus) 14%,transparent)}
.dcl-search>svg,.dcw-toolrow>svg{flex:none}
.dcl-search input{flex:1 1 0;width:0;min-width:0;border:0;outline:0;background:transparent;font:inherit;font-size:13px;color:var(--dsw-alias-label-primary)}
.dcl-search input::placeholder{color:var(--dcl-mute)}
.dcl-main .dcl-search input:focus-visible{outline:0}
.dcl-search input::-webkit-search-cancel-button{display:none}
.dcl-clear{flex:none;display:inline-flex;align-items:center;justify-content:center;width:24px;height:24px;padding:0;border:0;border-radius:var(--dcl-r-xs);background:transparent;color:var(--dcl-mute);font-size:15px;line-height:1;cursor:pointer}
.dcl-clear:hover{background:var(--dcl-hover);color:var(--dsw-alias-label-primary)}
.dcl-suggest{position:absolute;z-index:20;top:calc(100% + 4px);inset-inline:0;max-height:min(320px,45vh);overflow:auto;padding:4px;border:var(--dcl-hair) solid var(--dsw-alias-border-l2);border-radius:var(--dcl-r-md);background:var(--dsw-alias-bg-layer-1);box-shadow:0 8px 24px rgba(0,0,0,.14)}
.dcl-suggest-group{padding:8px 8px 4px;font-size:12px;color:var(--dcl-mute)}
.dcl-suggest-item{display:block;width:100%;height:32px;padding:0 8px;border:0;border-radius:var(--dcl-r-sm);background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:13px;text-align:start;cursor:pointer;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dcl-suggest-item:hover,.dcl-suggest-item[aria-selected=true]{background:var(--dcl-hover)}
.dcl-filters{flex:none;display:flex;gap:8px;align-items:center;flex-wrap:wrap;padding:0 var(--dcl-inset);border-bottom:var(--dcl-hair) solid var(--dsw-alias-border-l2);font-size:13px}
.dcl-filter-options{display:flex;gap:16px}
.dcl-filter{position:relative;height:44px;padding:0;border:0;background:transparent;color:var(--dcl-mute);font:inherit;white-space:nowrap;cursor:pointer}
.dcl-filter:hover:not(:disabled){color:var(--dsw-alias-label-primary)}
.dcl-filter[aria-pressed=true]{color:var(--dcl-ink);font-weight:600}
.dcl-filter[aria-pressed=true]::after{content:"";position:absolute;inset:auto 0 -1px;height:2px;background:currentColor}
.dcl-filter:disabled{cursor:default}
.dcl-pagecounts{display:inline-flex;gap:12px;align-items:center;padding-inline-start:16px;margin-inline-start:8px;border-inline-start:1px solid var(--dsw-alias-border-l3);font-size:12px;font-variant-numeric:tabular-nums;color:var(--dcl-mute);white-space:nowrap}
.dcl-spacer{flex:1 1 auto}
.dcl-ask{display:inline-flex;align-items:center;gap:8px;min-height:32px;margin:4px 0 4px auto;padding:0 12px;border:0;border-radius:var(--dcl-r-sm);background:var(--dcl-tint);color:var(--dcl-ink);font:inherit;font-weight:500;white-space:nowrap;cursor:pointer}
.dcl-ask:hover{background:color-mix(in srgb,var(--dcl-ink) 16%,var(--dsw-alias-bg-base))}
.dcl-filters>.dcw-hint{flex-basis:100%;order:1;padding-bottom:8px}
@container dcl (max-width:600px){
  .dcl-toolbar{display:grid;grid-template-columns:auto minmax(0,1fr) auto auto;padding:8px 12px}
  .dcl-search{grid-column:2/4;grid-row:1;min-width:0}
  .dcl-segment{grid-column:4;grid-row:1}
  .dcl-locations{grid-column:1/3;grid-row:2}
  .dcl-sort{grid-column:3/-1;grid-row:2;justify-self:end}
  .dcl-tools .dcl-drop{max-width:130px}
  .dcl-filters{padding-inline:12px}
  .dcl-filters:has(.dcl-drop){padding-bottom:4px}
  .dcl-filters .dcl-drop{background:var(--dcl-surface);font-weight:500;color:var(--dsw-alias-label-primary)}
}
@container dcl (max-width:459px){
  .dcl-toolbar .dcl-tools .dcl-drop{padding-inline:4px}
  .dcl-toolbar:not([data-detail]) .dcl-locations .dcl-drop:not(:only-child){max-width:calc(50% - 2px)}
  .dcl-toolbar:has(.dcl-locations:empty) .dcl-search{grid-column:2/-1}
  .dcl-toolbar:has(.dcl-locations:empty) .dcl-segment{grid-row:2}
  .dcl-toolbar:has(.dcl-locations:empty) .dcl-sort{grid-column:1/4;justify-self:start}
}
@container dcl (min-width:460px) and (max-width:600px){
  .dcl-toolbar:not([data-detail]):has(.dcl-locations:empty) .dcl-search{grid-column:2}
  .dcl-toolbar:has(.dcl-locations:empty) .dcl-sort{grid-area:1/3}
}
@container dcl (max-width:600px){
  .dcl-toolbar[data-detail] .dcl-search{grid-column:2/-1}
  .dcl-toolbar[data-detail] .dcl-locations{grid-column:1/-1}
}
.dcl-notice{flex:none;display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 12px;font-size:12px;color:var(--dcl-danger);background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 6%,transparent);border-bottom:var(--dcl-hair) solid var(--dsw-alias-border-l1)}
.dcl-body{position:relative;flex:1 1 auto;min-height:0;display:flex}
.dcl-content{container:books/inline-size;flex:1 1 auto;min-width:0;min-height:0;display:flex;flex-direction:column}
.dcl-sidebar{flex:none;width:208px;box-sizing:border-box;overflow:auto;padding:12px 8px 16px;border-inline-end:var(--dcl-hair) solid var(--dsw-alias-border-l2);background:color-mix(in srgb,var(--dcl-surface) 58%,var(--dsw-alias-bg-base));font-size:13px}
.dcl-sidebar[data-overlay]{position:absolute;z-index:10;inset-block:0;inset-inline-start:0;width:min(280px,85%);box-shadow:4px 0 20px rgba(0,0,0,.16)}
.dcl-backdrop{position:absolute;z-index:9;inset:0;background:rgba(0,0,0,.18)}
.dcl-cat{margin-top:4px}
.dcl-cat-all+.dcl-cat-all+.dcl-cat{border-top:1px solid var(--dsw-alias-border-l2);padding-top:8px}
.dcl-cat-head{display:flex;align-items:center;gap:8px;width:100%;height:32px;padding:0 8px;border:0;border-radius:var(--dcl-r-sm);background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-weight:500;cursor:pointer}
.dcl-cat-head:hover{background:var(--dcl-hover);color:var(--dsw-alias-label-secondary)}
.dcl-cat-head svg{flex:none}
.dcl-cat-head>span:nth-child(2){flex:1 1 auto;text-align:start}
.dcl-cat-head>.dcw-muted{font-weight:400;font-variant-numeric:tabular-nums}
.dcl-cat-body{margin:4px 0 12px 14px;padding-inline-start:8px;border-inline-start:1px solid var(--dsw-alias-border-l3)}
.dcl-cat-tools{display:flex;gap:4px;align-items:center;margin-bottom:4px}
.dcl-cat-tools input{flex:1 1 auto;min-width:0;height:28px;box-sizing:border-box;padding:0 8px;border:1px solid var(--dsw-alias-border-l2);border-radius:var(--dcl-r-sm);background:var(--dsw-alias-bg-base);color:inherit;font:inherit;font-size:12px}
.dcl-cat-tools input::placeholder{color:var(--dcl-mute)}
.dcl-cat-sort{flex:none;height:24px;padding:0 8px;border:0;border-radius:var(--dcl-r-sm);background:transparent;color:var(--dcl-mute);font:inherit;font-size:12px;white-space:nowrap;cursor:pointer}
.dcl-cat-sort:hover{background:var(--dcl-hover);color:var(--dsw-alias-label-primary)}
.dcl-cat-items{list-style:none;margin:0;padding:0}
.dcl-cat-item{display:flex;align-items:center;justify-content:space-between;gap:8px;width:100%;min-width:0;height:32px;box-sizing:border-box;padding:0 8px;border:0;border-radius:var(--dcl-r-sm);background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:13px;text-align:start;cursor:pointer}
.dcl-cat-all{justify-content:flex-start;gap:8px}
.dcl-cat-all+.dcl-cat-all{margin-bottom:12px}
.dcl-cat-item:hover{background:var(--dcl-hover)}
.dcl-cat-item[aria-current]{background:var(--dcl-tint);color:var(--dcl-ink);font-weight:600}
.dcl-cat-item>.dcw-muted{flex:none;font-size:12px;font-variant-numeric:tabular-nums}
.dcl-cat-more{display:block;height:28px;padding:0 8px;border:0;border-radius:var(--dcl-r-sm);background:transparent;color:var(--dcl-mute);font:inherit;font-size:12px;cursor:pointer}
.dcl-cat-more:hover:not(:disabled){background:var(--dcl-hover);color:var(--dsw-alias-label-primary)}
.dcl-selection{flex:none;display:flex;gap:4px;align-items:center;flex-wrap:wrap;padding:8px var(--dcl-inset);font-size:13px;background:var(--dcl-tint);border-bottom:var(--dcl-hair) solid var(--dsw-alias-border-l1)}
.dcl-selection strong{margin-inline-end:8px;font-weight:500}
@container books (max-width:520px){
  .dcl-selection{display:grid;grid-template-columns:1fr auto auto;padding-inline:12px}
  .dcl-selection .dcw-btn:not([data-ghost]){grid-row:2}
  .dcl-selection .dcw-btn:not([data-ghost])+.dcw-btn{grid-column:2/-1}
  .dcl-selection strong{margin:0}
  .dcl-selection .dcl-spacer{display:none}
}
.dcl-scroll{flex:1 1 auto;min-height:0;overflow:auto}
.dcl-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,120px),1fr));gap:24px 20px;padding:20px var(--dcl-inset) 32px}
.dcl-tile{position:relative;min-width:0}
.dcl-tile-open{display:flex;flex-direction:column;gap:8px;width:100%;min-width:0;padding:0;border:0;border-radius:var(--dcl-r-sm);background:transparent;color:inherit;font:inherit;text-align:start;cursor:pointer}
.dcl-tile-open .dcl-cover{transition:transform .16s ease}
@media (hover:hover){.dcl-tile-open:hover .dcl-cover{transform:translateY(-2px)}.dcl-tile-open:hover .dcl-tile-title{color:var(--dcl-ink)}}
.dcl-tile[data-selected] .dcl-cover{outline:2px solid var(--dcl-ink);outline-offset:2px}
.dcl-tile-text{display:flex;flex-direction:column;gap:4px;box-sizing:border-box;width:100%;min-width:0}
.dcl-check{position:absolute;top:0;inset-inline-start:0;display:flex;align-items:center;justify-content:center;width:36px;height:36px;opacity:0;transition:opacity .12s;cursor:pointer}
.dcl-check input{width:20px;height:20px;margin:0;appearance:none;border-radius:var(--dcl-r-xs);border:2px solid white;background:rgba(0,0,0,.28);box-shadow:0 1px 3px rgba(0,0,0,.24);cursor:pointer}
.dcl-check input:checked{background:#11695f}
.dcl-check input:checked::after{content:"";display:block;width:5px;height:9px;margin:1px auto;border:solid white;border-width:0 2px 2px 0;transform:rotate(45deg)}
@media (forced-colors:active){.dcl-check input{appearance:auto}.dcl-check input:checked::after{display:none}}
.dcl-tile:hover .dcl-check,.dcl-tile[data-selecting] .dcl-check,.dcl-check:focus-within{opacity:1}
@media (hover:none){.dcl-check{opacity:1}}
.dcl-cover{position:relative;display:block;width:100%;aspect-ratio:2/3;border-radius:2px var(--dcl-r-sm) var(--dcl-r-sm) 2px;overflow:hidden;background:var(--dcl-surface);box-shadow:0 2px 4px rgba(0,0,0,.08)}
.dcl-cover::after{content:"";position:absolute;inset:0;pointer-events:none;border-radius:inherit;box-shadow:inset 0 0 0 1px rgba(0,0,0,.08),inset 3px 0 rgba(0,0,0,.08),inset 4px 0 rgba(255,255,255,.18)}
.dcl-cover img{display:block;width:100%;height:100%;object-fit:cover}
.dcl-cover-fallback{position:absolute;inset:0;display:flex;flex-direction:column;gap:12px;align-items:center;justify-content:center;padding:12%;text-align:center;color:var(--dcl-ink);background:var(--dcl-tint)}
.dcl-cover-fallback span{font-family:ui-serif,"Songti SC",serif;display:-webkit-box;-webkit-line-clamp:4;-webkit-box-orient:vertical;overflow:hidden;overflow-wrap:anywhere;font-size:14px;font-weight:600;line-height:1.45}
.dcl-cover-fallback svg{flex:none;opacity:.65}
.dcl-cover-fallback:has(span){border-inline-start:6px solid color-mix(in srgb,var(--dcl-ink) 20%,transparent)}
.dcl-cover-fallback:has(span)::after{content:"";width:24px;height:1px;background:currentColor;opacity:.4;flex:none}
.dcl-badge{position:absolute;bottom:4px;inset-inline-end:4px;display:flex;padding:0 4px;border-radius:var(--dcl-r-xs);background:var(--dsw-alias-bg-base);border:1px solid var(--dsw-alias-border-l2)}
.dcl-corner{position:absolute;inset-inline-start:4px;bottom:4px;max-width:calc(100% - 8px);padding:0 4px;box-sizing:border-box;border-radius:var(--dcl-r-xs);background:rgba(0,0,0,.72);color:#fff;font-size:12px;line-height:20px;font-variant-numeric:tabular-nums;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dcl-badge+.dcl-corner{max-width:calc(100% - 68px)}
.dcl-tile-title{font-size:14px;line-height:20px;font-weight:600;overflow-wrap:anywhere;color:var(--dsw-alias-label-primary);display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.dcl-tile-sub{font-size:12px;line-height:20px;color:var(--dcl-mute);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dcl-skeleton .dcl-cover,.dcl-skel-line{background:linear-gradient(90deg,var(--dsw-alias-bg-module-platform,var(--dsw-alias-bg-layer-2)) 25%,var(--dsw-alias-button-ghost-active-fill,var(--dsw-alias-bg-layer-3)) 50%,var(--dsw-alias-bg-module-platform,var(--dsw-alias-bg-layer-2)) 75%);background-size:200% 100%;animation:dcl-shimmer 1.4s linear infinite;box-shadow:none}
.dcl-skeleton{display:flex;flex-direction:column;gap:8px}
.dcl-skel-line{display:block;height:12px;border-radius:4px}
.dcl-skel-short{width:60%}
@keyframes dcl-shimmer{from{background-position:200% 0}to{background-position:-200% 0}}
@media (prefers-reduced-motion:reduce){.dcl-skeleton .dcl-cover,.dcl-skel-line{animation:none}.dcl-tile-open .dcl-cover,.dcl-check,.dcl-main[data-loading] .dcl-scroll{transition:none}.dcl-tile-open:hover .dcl-cover{transform:none}}
.dcl-table{width:100%;border-collapse:separate;border-spacing:0;table-layout:fixed;font-size:13px}
.dcl-table th{position:sticky;top:0;z-index:2;height:36px;box-sizing:border-box;padding:0 8px;background:var(--dcl-surface);text-align:start;font-size:12px;font-weight:500;color:var(--dcl-mute);border-bottom:var(--dcl-hair) solid var(--dsw-alias-border-l2);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dcl-table td{height:60px;box-sizing:border-box;padding:0 8px;border-bottom:var(--dcl-hair) solid var(--dsw-alias-border-l1);vertical-align:middle;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dcl-table th:first-child,.dcl-table td:first-child{padding-inline-start:16px}
.dcl-table tbody input{scroll-margin-top:44px}
.dcl-table tbody tr:not([data-selected]):hover td{background:var(--dcl-hover)}
.dcl-table tr[data-selected] td{background:var(--dcl-tint)}
.dcl-table tr[data-selected] td:first-child{box-shadow:inset 3px 0 var(--dcl-ink)}
.dcl-table input[type=checkbox]{margin:0;accent-color:var(--dcl-ink);cursor:pointer}
.dcl-table col[data-col=check]{width:44px}.dcl-table col[data-col=cover]{width:44px}.dcl-table col[data-col=title]{width:auto}.dcl-table col[data-col=authors]{width:17%}.dcl-table col[data-col=series]{width:15%}.dcl-table col[data-col=publisher]{width:15%}.dcl-table col[data-col=year]{width:64px}.dcl-table col[data-col=rating]{width:84px}.dcl-table col[data-col=quality]{width:104px}
.dcl-table .dcl-cover{width:28px;border-radius:var(--dcl-r-xs);box-shadow:none}
@container books (max-width:980px){.dcl-table [data-col=publisher]{display:none}}
@container books (max-width:820px){.dcl-table [data-col=year],.dcl-table [data-col=series]{display:none}}
@container books (max-width:500px){.dcl-table [data-col=rating],.dcl-table [data-col=authors]{display:none}}
.dcl-th-sort{display:inline-flex;align-items:center;gap:4px;max-width:100%;padding:0;border:0;background:transparent;color:inherit;font:inherit;cursor:pointer}
.dcl-th-sort:hover{color:var(--dsw-alias-label-primary)}
.dcl-table th[aria-sort]{color:var(--dsw-alias-label-primary)}
.dcl-link-strong{max-width:100%;padding:0;border:0;background:transparent;color:var(--dsw-alias-label-primary);font:inherit;text-align:start;cursor:pointer;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dcl-link-strong:hover{text-decoration:underline;text-underline-offset:3px}
.dcl-table .dcl-link-strong,.dcl-decision .dcl-link-strong{font-weight:500;font-size:14px}
.dcl-table .dcl-link-strong{display:-webkit-box;text-wrap:pretty;-webkit-box-orient:vertical;-webkit-line-clamp:2;line-height:20px;white-space:normal;overflow-wrap:anywhere;scroll-margin-top:44px}
.dcl-table td[data-col=title]{padding-block:8px}
.dcl-table .dcl-tile-sub{display:none}
@container books (max-width:500px){.dcl-table .dcl-tile-sub{display:block}}
.dcl-score{display:flex;justify-content:space-between;align-items:center;gap:4px;margin-inline-end:8px;font-variant-numeric:tabular-nums}
.dcl-score strong{font-weight:600;margin-inline-start:auto}
.dcl-stars{color:color-mix(in srgb,var(--dcl-warn) 48%,var(--dsw-alias-label-primary));letter-spacing:0;white-space:nowrap;font-size:12px}
.dcl-pager{flex:none;display:flex;align-items:center;gap:4px;padding:8px var(--dcl-inset);border-top:var(--dcl-hair) solid var(--dsw-alias-border-l1);font-size:12px;color:var(--dcl-mute)}
.dcl-pager-info{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-variant-numeric:tabular-nums}
.dcl-pager .dcl-drop{font-size:12px;height:28px}
.dcl-pager .dcl-icon{width:28px;height:28px}
.dcl-page-jump{display:inline-flex;flex:none;white-space:nowrap;align-items:center;gap:4px;color:var(--dsw-alias-label-secondary);font-variant-numeric:tabular-nums}
.dcl-page-jump input{min-width:40px;height:28px;box-sizing:border-box;padding:0 4px;border:var(--dcl-hair) solid var(--dsw-alias-border-l3);border-radius:var(--dcl-r-sm);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;font-variant-numeric:tabular-nums;text-align:center;-moz-appearance:textfield}
.dcl-page-jump input::-webkit-inner-spin-button,.dcl-page-jump input::-webkit-outer-spin-button{-webkit-appearance:none;margin:0}
.dcl-state{height:100%;box-sizing:border-box;min-height:180px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;padding:24px;text-align:center;font-size:13px;color:var(--dsw-alias-label-secondary)}
.dcl-state>svg{color:var(--dcl-mute)}
.dcl-state strong{font-size:16px;font-weight:500;color:var(--dsw-alias-label-primary)}
.dcl-detail{--gutter:24px;box-sizing:border-box;max-width:880px;margin-inline:auto;padding:12px var(--gutter) 40px;display:flex;flex-direction:column;gap:24px;font-size:13px;line-height:1.6;overflow-wrap:anywhere}
.dcl-detail-nav{display:flex;align-items:center;justify-content:space-between;margin:0 -8px -8px}
.dcl-detail-head{display:flex;gap:var(--gutter);align-items:center}
.dcl-detail-cover{flex:none;width:clamp(88px,22cqi,154px)}
.dcl-detail-cover .dcl-cover{box-shadow:0 4px 12px rgba(0,0,0,.12)}
.dcl-detail-main{flex:1 1 auto;min-width:0;display:flex;flex-direction:column;gap:8px}
.dcl-detail-heading{display:flex;flex-direction:column;gap:8px;min-width:0}
.dcl-detail h2{margin:0;font-size:clamp(20px,4cqi,26px);font-weight:600;line-height:1.35;letter-spacing:-.01em;overflow-wrap:anywhere;text-wrap:balance}
.dcl-detail-authors{font-size:15px;color:var(--dsw-alias-label-secondary)}
.dcl-detail-series{font-size:13px;color:var(--dcl-mute)}
.dcl-actions{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:8px}
.dcl-fields{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px 24px;margin:0;padding-block:20px;border-block:var(--dcl-hair) solid var(--dsw-alias-border-l2)}
.dcl-fields>div{display:grid;grid-template-columns:68px minmax(0,1fr);gap:8px;align-items:baseline}
.dcl-fields>[data-wide]{grid-column:1/-1}
.dcl-fields dt{color:var(--dcl-mute);overflow-wrap:anywhere}
.dcl-fields dd{margin:0;min-width:0;overflow-wrap:anywhere}
.dcl-inline-link{max-width:100%;padding:0;border:0;background:transparent;color:inherit;font:inherit;overflow-wrap:anywhere;text-align:start;text-decoration:none;cursor:pointer}
.dcl-inline-link:hover{color:var(--dsw-alias-label-primary);text-decoration:underline;text-underline-offset:3px}
.dcl-chip{display:inline-flex;align-items:center;gap:8px;min-height:28px;max-width:100%;padding:4px 8px;box-sizing:border-box;border:0;border-radius:var(--dcl-r-xs);background:var(--dcl-surface);color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;text-decoration:none;cursor:pointer}
.dcl-chip:is(a,button):hover{background:var(--dcl-hover);color:var(--dsw-alias-label-primary)}
.dcl-chip>.dcl-chip-type{color:var(--dcl-mute)}
span.dcl-chip{cursor:default}
a.dcl-chip,.dcl-inline-link{color:var(--dcl-ink)}
.dcl-section>.dcw-head{justify-content:space-between}
.dcl-section>.dcw-head .dcw-link{color:var(--dcl-ink);font-size:12px}
.dcl-section{display:flex;flex-direction:column;gap:8px}
.dcl-section h3,.dcl-edit-grid h3{margin:0;font-size:15px;font-weight:600;color:var(--dsw-alias-label-primary)}
.dcl-comments{font-size:14px;line-height:1.8;color:var(--dsw-alias-label-primary);overflow-wrap:anywhere}
.dcl-comments p{margin:0 0 12px}
.dcl-comments p:last-child{margin-bottom:0}
.dcl-quality{padding-block:20px;border-block:1px solid var(--dsw-alias-border-l2);gap:16px}
.dcl-quality-head{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.dcl-quality-score{margin-inline-start:auto;font-size:24px;font-weight:600;font-variant-numeric:tabular-nums;line-height:1}
.dcl-quality-score small{font-size:12px;font-weight:400;color:var(--dcl-mute)}
.dcl-points{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px 24px;font-size:12px}
.dcl-point{display:grid;grid-template-columns:64px minmax(0,1fr) 38px;gap:8px;align-items:center}
.dcl-points .dcw-score{text-align:end}
.dcl-meter{height:4px;border-radius:2px;overflow:hidden;background:var(--dsw-alias-button-ghost-active-fill,var(--dsw-alias-bg-layer-3))}
.dcl-point:has(.dcl-meter:not([data-full])) :is(.dcw-score,.dcw-muted){color:var(--dsw-alias-label-primary);font-weight:600}
.dcl-meter:not([data-full]){background:color-mix(in srgb,var(--dcl-warn) 20%,var(--dsw-alias-bg-base))}
.dcl-meter>span{display:block;height:100%;border-radius:2px;background:var(--dcl-warn)}
.dcl-meter[data-full]>span{background:var(--dsw-alias-label-tertiary)}
.dcl-related{display:grid;grid-auto-flow:column;grid-auto-columns:96px;gap:16px;overflow-x:auto;padding:4px 4px 8px;margin-inline:-4px}
.dcl-related-item{display:flex;flex-direction:column;gap:8px;min-width:0;padding:0;border:0;background:transparent;color:inherit;font:inherit;text-align:start;cursor:pointer}
.dcl-related-item:hover .dcl-tile-title{color:var(--dcl-ink)}
.dcl-notice[data-tone=info]{color:var(--dsw-alias-label-secondary);background:var(--dsw-alias-bg-module-platform,var(--dsw-alias-bg-layer-2))}
.dcl-confirm-book{display:flex;gap:12px;align-items:flex-start;margin:4px 0 12px}
.dcl-confirm-book .dcl-cover{flex:none;width:48px;border-radius:3px}
.dcl-confirm-book strong{display:block;font-size:14px;font-weight:500;overflow-wrap:anywhere}
.dcl-confirm-book .dcw-muted{font-size:12px}
.dcl-confirm-text{margin:0;font-size:13px;line-height:1.6;color:var(--dsw-alias-label-secondary)}
.dcl-confirm-warn{margin:8px 0 0;font-size:13px;color:var(--dcl-danger,var(--dsw-alias-state-error-primary))}
.dcl-confirm-footer{display:flex;flex-wrap:wrap;justify-content:flex-end;gap:8px}
.dcl-overlay{position:fixed;inset:0;z-index:1000;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.32)}
.dcl-dialog{box-sizing:border-box;width:min(420px,calc(100vw - 48px));padding:20px;border-radius:var(--dcl-r-lg);background:var(--dsw-alias-bg-base);max-height:90vh;overflow:auto;overflow-wrap:anywhere}
.dcl-dialog .dcl-confirm-footer{margin-top:20px}
.dcl-dialog h2{margin:0 0 12px;font-size:16px;font-weight:600}
.dcl-banner{display:flex;gap:8px;align-items:center;flex-wrap:wrap;padding:12px;border-radius:var(--dcl-r-md);background:color-mix(in srgb,var(--dcl-warn) 10%,transparent)}
.dcl-edit{gap:20px;padding-bottom:0}
.dcl-edit .dcl-detail-nav{justify-content:flex-start;gap:8px;font-size:12px}
.dcl-edit h2{font-size:18px;text-wrap:pretty}
.dcl-edit-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px 20px}
.dcl-edit-grid+.dcl-edit-grid{padding-top:20px;border-top:1px solid var(--dsw-alias-border-l2)}
.dcl-edit-grid h3{grid-column:1/-1}
.dcl-edit-grid .dcw-field{align-self:start}
.dcl-edit :is(input,textarea,select,button){scroll-margin-block:12px 88px}
.dcl-edit-footer{position:sticky;bottom:0;z-index:3;display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:0 calc(-1 * var(--gutter));padding:12px var(--gutter);background:var(--dsw-alias-bg-base);border-top:var(--dcl-hair) solid var(--dsw-alias-border-l2)}
.dcl-rating{display:inline-flex;align-items:center;gap:4px;min-height:36px;flex-wrap:wrap}
.dcl-rating button{width:24px;height:24px;padding:0;border:0;border-radius:var(--dcl-r-xs);background:transparent;color:var(--dcl-mute);font-size:18px;line-height:1;cursor:pointer}
.dcl-rating button[data-on]{color:color-mix(in srgb,var(--dcl-warn) 60%,var(--dsw-alias-label-primary))}
.dcl-rating button:hover{background:var(--dcl-hover)}
.dcl-rating .dcl-rating-clear{width:auto;padding:0 8px;margin-inline-start:8px;font-size:12px;color:var(--dcl-mute)}
@container books (max-width:560px){
  .dcl-grid{grid-template-columns:repeat(auto-fill,minmax(min(100%,104px),1fr));padding:16px 12px 24px;gap:20px 12px}
  .dcl-detail{--gutter:16px;gap:16px}
  .dcl-fields,.dcl-edit-grid,.dcl-points{grid-template-columns:minmax(0,1fr)}
  .dcl-detail-head{display:grid;grid-template-columns:auto minmax(0,1fr)}
  .dcl-detail-main{display:contents}
  .dcl-actions{grid-column:1/-1;margin:0;display:grid;grid-template-columns:repeat(2,minmax(0,1fr))}
  .dcl-edit-footer{padding-block:8px}
}
@container books (max-width:420px){
  .dcl-pager:has(.dcl-page-jump) .dcl-pager-info{display:none}
  .dcl-pager{justify-content:space-between;padding-inline:12px}
}
@container books (max-width:360px){
  .dcl-pager{padding-inline:8px;gap:0}
  .dcl-pager .dcl-drop{padding-inline:4px}
  .dcl-table col[data-col=check]{width:40px}
  .dcl-table th:first-child,.dcl-table td:first-child{padding-inline-start:12px}
}
.dcw-card{container:card/inline-size;box-sizing:border-box;min-width:0;width:100%;max-width:640px;overflow-wrap:anywhere;margin:8px 0;padding:16px;display:flex;flex-direction:column;gap:12px;border:1px solid var(--dsw-alias-border-l2);border-radius:var(--dcl-r-lg);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font-size:13px;line-height:1.6}
.dcw-head{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.dcw-title{font-size:14px;font-weight:600}
.dcw-muted{color:var(--dcl-mute,var(--dsw-alias-label-secondary))}
.dcw-secondary{color:var(--dsw-alias-label-secondary)}
.dcw-tag{display:inline-flex;flex:none;align-items:center;gap:4px;color:var(--dcl-mute);font-size:12px;line-height:20px;font-weight:500;vertical-align:baseline}
.dcw-tag[data-tone=danger]{--dot:var(--dsw-alias-state-error-primary)}
.dcw-tag[data-tone=warning]{--dot:var(--dcl-warn)}
.dcw-tag[data-tone=info]{--dot:var(--dsw-alias-state-business-primary)}
.dcw-tag[data-tone=success]{--dot:var(--dsw-alias-state-success-primary)}
.dcw-tag:is([data-tone=danger],[data-tone=warning],[data-tone=info],[data-tone=success])::before{content:"";width:6px;height:6px;border-radius:50%;flex:none;background:var(--dot)}
.dcw-tag b{font-size:13px;font-weight:600;color:var(--dsw-alias-label-primary)}
.dcw-counts{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;font-variant-numeric:tabular-nums}
.dcw-summary{display:grid;gap:8px}
.dcw-counts .dcw-tag{display:grid;grid-template-columns:6px minmax(0,1fr);gap:4px}
.dcw-counts .dcw-tag b{grid-column:1/-1;font-size:clamp(16px,6.5cqi,20px);line-height:24px}
@container card (max-width:247px){.dcw-counts{grid-template-columns:repeat(2,minmax(0,1fr))}}
.dcw-card>.dcw-head>.dcw-muted{font-size:12px}
.dcw-chips{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
.dcw-list{display:flex;flex-direction:column;margin:0 -8px}
.dcw-row{display:flex;gap:8px;align-items:center;width:100%;box-sizing:border-box;padding:8px;border:0;border-radius:var(--dcl-r-sm);background:transparent;color:inherit;font:inherit;text-align:start;cursor:pointer}
.dcw-row:hover{background:var(--dsw-alias-interactive-bg-hover,var(--dsw-alias-bg-layer-2))}
.dcw-row .dcw-main>:first-child{font-weight:500;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;white-space:normal}
.dcw-row .dcw-muted{font-size:12px;text-wrap:pretty;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;white-space:normal}
.dcw-row .dcw-score{min-width:3ch;text-align:end;font-weight:600;color:var(--dsw-alias-label-primary)}
@container card (max-width:300px){
  .dcw-row{display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:0 8px}
  .dcw-row :is(.dcw-cover,.dcw-main){grid-row:1/3}
  .dcw-row .dcw-tag{align-self:end;justify-self:end}
  .dcw-row .dcw-tag:last-child,.dcw-row .dcw-score:nth-child(3){grid-row:1/3;align-self:center}
  .dcw-row .dcw-score{align-self:start}
}
.dcw-cover{display:grid;place-items:center;color:var(--dcl-ink);flex:none;width:32px;height:48px;border-radius:var(--dcl-r-xs);object-fit:cover;background:var(--dsw-alias-button-ghost-active-fill,var(--dsw-alias-bg-layer-3))}
.dcw-cover-lg{width:72px;height:108px;border-radius:var(--dcl-r-sm)}
.dcw-main{flex:1 1 auto;min-width:0;display:flex;flex-direction:column;gap:4px}
.dcw-ellipsis{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dcw-score{flex:none;font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-secondary)}
.dcw-detail{display:flex;gap:12px;align-items:flex-start}
.dcw-fields{display:grid;grid-template-columns:auto minmax(0,1fr);gap:4px 8px;margin:4px 0 0}
.dcw-fields dt{color:var(--dcl-mute)}
.dcw-fields dd{margin:0;min-width:0;overflow-wrap:anywhere}
.dcw-rule-counts{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,184px),1fr));gap:0 24px;margin:0}
.dcw-rule-counts div{display:flex;justify-content:space-between;gap:8px;align-items:baseline;padding-block:8px;border-top:1px solid var(--dsw-alias-border-l1)}
.dcw-rule-counts dd{margin:0;font-variant-numeric:tabular-nums;font-weight:600}
.dcw-issues{margin:0;padding:0;list-style:none;display:flex;flex-direction:column;gap:4px}
.dcw-issues li{display:flex;gap:8px;flex-wrap:wrap;align-items:baseline}.dcw-issues .dcw-ellipsis{white-space:normal}
.dcw-diff{display:flex;flex-direction:column;gap:4px;padding:8px 12px;border-radius:var(--dcl-r-md);background:var(--dsw-alias-bg-module-platform,var(--dsw-alias-bg-layer-2))}
.dcw-old{text-decoration:line-through;color:var(--dcl-mute)}
.dcw-link{padding:0;border:0;background:transparent;color:inherit;font:inherit;text-decoration:underline;text-underline-offset:2px;cursor:pointer}
.dcw-footer{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.dcw-btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;box-sizing:border-box;min-height:36px;max-width:100%;padding:4px 12px;border:1px solid var(--dsw-alias-border-l3);border-radius:var(--dcl-r-sm);background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:13px;line-height:1.4;text-decoration:none;cursor:pointer}
.dcw-btn:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover,var(--dsw-alias-bg-layer-2))}
.dcw-btn[data-primary]{border-color:transparent;background:var(--dsw-alias-button-primary-fill,var(--dsw-alias-label-primary));color:var(--dsw-alias-label-primary-foreground,var(--dsw-alias-bg-base))}
.dcw-btn[data-primary]:hover:not(:disabled){background:var(--dsw-alias-button-primary-hover,var(--dsw-alias-button-primary-fill,var(--dsw-alias-label-primary)))}
.dcw-btn[data-ghost]{border-color:transparent;color:var(--dcl-mute)}
.dcw-btn[data-ghost]:hover:not(:disabled){color:var(--dsw-alias-label-primary)}
.dcw-btn[data-danger]{color:var(--dcl-danger,var(--dsw-alias-state-error-primary))}
.dcw-btn[data-danger]:hover:not(:disabled){background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 8%,transparent)}
.dcw-btn[data-danger][data-primary]{background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 76%,#000);color:#fff;box-shadow:none}
.dcw-btn[data-danger][data-primary]:hover:not(:disabled){background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 88%,#000)}
.dcw-btn[data-size=sm]{min-height:32px;padding:4px 8px;gap:4px;border-radius:var(--dcl-r-xs);font-size:12px}
.dcw-btn svg{flex:none}
.dcw-btn:disabled{opacity:.4;cursor:not-allowed}
.dcw-toolrow{display:flex;align-items:center;gap:8px;min-height:24px;overflow-wrap:anywhere;font-size:13px;color:var(--dcl-mute)}
.dcw-error{color:var(--dcl-danger,var(--dsw-alias-state-error-primary))}
.dcw-bar{display:flex;height:4px;border-radius:2px;overflow:hidden;background:var(--dsw-alias-button-ghost-active-fill,var(--dsw-alias-bg-layer-3))}
.dcw-bar>span[data-v=delete]{background:var(--dsw-alias-state-error-primary)}
.dcw-bar>span[data-v=fix]{background:var(--dcl-warn)}
.dcw-bar>span[data-v=review]{background:var(--dsw-alias-state-business-primary)}
.dcw-bar>span[data-v=ok]{background:var(--dsw-alias-state-success-primary)}
.dcw-settings{display:flex;flex-direction:column;gap:24px;max-width:640px;overflow-wrap:anywhere;font-size:13px;line-height:1.6}
.dcw-section{display:flex;flex-direction:column;gap:16px}
.dcw-section+.dcw-section{border-top:1px solid var(--dsw-alias-border-l2);padding-top:20px}
.dcw-settings>.dcw-footer{position:sticky;bottom:0;z-index:1;background:var(--dsw-alias-settings-card-fill,var(--dsw-alias-bg-base));padding:12px 0;border-top:1px solid var(--dsw-alias-border-l2)}
.dcw-section h3{margin:0;font-size:15px;font-weight:600}
.dcw-section h3+.dcw-hint{margin-top:-12px}
.dcw-wordlists{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,240px),1fr));gap:16px}
.dcw-switchrow+.dcw-switchrow{border-top:1px solid var(--dsw-alias-border-l1);padding-top:16px}
.dcw-settings :is(input,textarea,select,button){scroll-margin-block:12px 80px}
.dcw-field{display:flex;min-width:0;flex-direction:column;gap:4px}
.dcw-field label,.dcw-field-label{font-size:13px;font-weight:500;color:var(--dsw-alias-label-primary)}
.dcw-field input,.dcw-field textarea,.dcw-field select,.dcw-select{box-sizing:border-box;min-width:0;height:36px;padding:0 8px;border:1px solid var(--dsw-alias-border-l4);border-radius:var(--dcl-r-sm);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font:inherit;font-size:13px}
.dcw-field textarea{height:auto;min-height:64px;padding:8px 12px;line-height:1.6;resize:vertical}
.dcw-field :is(input,textarea,select):focus{border-color:var(--dcl-focus);box-shadow:0 0 0 2px color-mix(in srgb,var(--dcl-focus) 14%,transparent)}
.dcw-field :is(input,textarea,select)[aria-invalid=true]{border-color:var(--dcl-danger);outline-color:var(--dcl-danger);box-shadow:none}
.dcw-field :is(input,textarea,select):disabled,.dcw-select:disabled{opacity:.6}
.dcw-field input[type=checkbox],.dcw-field input[type=radio]{height:auto;box-shadow:none}
.dcw-hint{font-size:12px;line-height:1.6;color:var(--dcl-mute,var(--dsw-alias-label-secondary))}.dcw-hint.dcw-error{color:var(--dcl-danger,var(--dsw-alias-state-error-primary))}
.dcw-rules{display:flex;flex-direction:column}
.dcw-rule{display:grid;grid-template-columns:minmax(0,1fr) 124px;align-items:center;gap:12px;padding-block:8px;border-top:1px solid var(--dsw-alias-border-l1)}
.dcw-rule label{display:flex;align-items:baseline;flex-wrap:wrap;gap:0 8px}
.dcw-rule:is(:hover,:focus-within){background:var(--dcl-surface)}
.dcw-rule[data-custom] select{color:var(--dcl-ink);font-weight:500}
.dcl-decisions{display:flex;flex-direction:column}
.dcl-decision-group{margin-top:4px;padding-bottom:8px;font-size:12px;font-weight:500;color:var(--dsw-alias-label-secondary)}
.dcl-decision{display:grid;grid-template-columns:44px minmax(0,1fr) auto;gap:12px;align-items:start;padding-block:16px;border-top:1px solid var(--dsw-alias-border-l2)}
.dcl-decision .dcl-cover{width:44px;border-radius:4px}
.dcl-decision:last-child{padding-bottom:0}
.dcl-decision-main{display:flex;flex-direction:column;gap:4px;min-width:0;font-size:13px}
.dcl-decision .dcl-link-strong{white-space:normal;overflow-wrap:anywhere;text-wrap:balance}
.dcl-decision-book{display:flex;flex-direction:column;gap:4px;min-width:0}
.dcl-decision-book>.dcw-muted{font-size:12px}
.dcl-choice{display:inline-flex;border:1px solid var(--dsw-alias-border-l2);border-radius:var(--dcl-r-md);overflow:hidden;flex:none}
.dcl-choice button{font:inherit;font-size:12px;padding:4px 12px;min-height:32px;border:0;background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer}
.dcl-choice button[aria-checked=false]:hover:not(:disabled){background:var(--dcl-hover)}
.dcl-choice button+button{border-inline-start:1px solid var(--dsw-alias-border-l2)}
.dcl-choice button[aria-checked=true]{background:var(--dsw-alias-label-primary);color:var(--dsw-alias-bg-base)}
.dcl-choice button[aria-checked=true][data-d=delete]{background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 76%,#000);color:#fff}
.dcw-card .dcl-choice button:focus-visible{outline-offset:-3px;outline-color:currentColor}
.dcl-choice button:disabled{cursor:default}
.dcl-confirm{display:flex;gap:8px;align-items:flex-start;padding:8px 12px;border-radius:var(--dcl-r-md);background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 8%,transparent);font-size:13px;cursor:pointer}
@container card (max-width:520px){
  .dcl-decision{grid-template-columns:44px minmax(0,1fr)}
  .dcl-decision-main{display:contents}
  .dcl-decision-main>:not(.dcl-decision-book),.dcl-decision .dcl-choice{grid-column:1/-1}
  .dcl-choice button{flex:1}
}
@container card (max-width:320px){
  .dcl-decision{gap:8px}
  .dcl-decisions~.dcw-footer .dcw-btn{width:100%}
  .dcw-cover-lg{width:48px;height:72px}
}
@media (pointer:coarse){
  .dsh-calibre-header,.dcl-icon,.dsh-calibre-icon-button,.dcl-segment button,.dcl-drop,.dcl-filter,.dcl-ask,.dcl-search,.dcl-cat-head,.dcl-cat-item,.dcw-btn,.dcl-choice button,.dcl-suggest-item,.dcw-field :is(input,select),.dcw-select{min-height:44px}
  .dcl-icon,.dsh-calibre-icon-button,.dcl-segment button,.dcl-choice button{min-width:44px}
  .dcl-check{width:44px;height:44px}
  .dcl-page-jump input{height:40px;font-size:16px}
  .dcl-table input[type=checkbox]{width:20px;height:20px}
  .dcl-search input,.dcw-field :is(input,textarea,select){font-size:16px}
  .dcw-btn[data-size=sm],.dcl-pager .dcl-drop,.dcl-cat-tools input,.dcl-cat-sort,.dcl-rating button{min-height:44px}
  .dcl-rating button{min-width:44px}
  .dcl-filters:has(.dcl-filter-options) .dcl-ask{margin-block:0}
}
.dcl-evidence{border-collapse:collapse;font-size:12px}
.dcl-evidence th,.dcl-evidence td{padding:8px 8px 8px 0;border-bottom:1px solid var(--dsw-alias-border-l1);text-align:start;vertical-align:top;overflow-wrap:anywhere}
.dcl-evidence th{color:var(--dcl-mute);font-weight:400}
.dcl-proposal{display:flex;flex-direction:column;border-block:1px solid var(--dsw-alias-border-l2)}
.dcl-proposal-row{padding-block:12px}
.dcl-proposal-row label{display:flex;gap:12px;align-items:flex-start;cursor:pointer}
.dcl-change{display:grid;grid-template-columns:auto minmax(0,1fr);align-items:baseline;gap:8px;white-space:pre-wrap}
.dcl-change>span:first-child{font-size:12px;color:var(--dcl-mute)}
.dcl-proposal-row:not([data-off]) .dcl-change:not(.dcw-muted)>span:first-child{color:var(--dcl-ink);font-weight:600}
.dcl-proposal-row .dcw-link{margin:4px 0 0 28px;min-height:24px;font-size:12px;color:var(--dcl-ink)}
.dcl-proposal-row+.dcl-proposal-row{border-top:1px solid var(--dsw-alias-border-l1)}
.dcl-proposal-row[data-off]{color:var(--dcl-mute)}
.dcl-proposal-row label:has(input:disabled){cursor:default}
.dcl-proposal-row:hover:not(:has(input:disabled)) .dcl-proposal-head strong{color:var(--dcl-ink)}
.dcw-card input[type=checkbox],.dcw-switchrow input[type=checkbox]{flex:none;width:16px;height:16px;margin:2px 0 0;accent-color:var(--dcl-ink)}
.dcl-proposal-main{flex:1;display:flex;flex-direction:column;gap:4px;min-width:0;overflow-wrap:anywhere}
.dcl-proposal-main .dcl-proposal-head{justify-content:space-between}
.dcl-proposal-head{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.dcw-switchrow{display:flex;gap:12px;align-items:flex-start;justify-content:space-between}
.dcw-switchrow .dcw-main>span:first-child{font-size:13px;line-height:20px;color:var(--dsw-alias-label-primary)}`;

  const LIBRARY = /^[\w.-]{1,80}$/;

  const API = API_PREFIX.slice(1) + '/';
  const STATUS_TEXT = {
    not_configured: 'Calibre 尚未配置', invalid_query: '搜索语法有误', no_next_page: '已经是最后一页',
    no_previous_page: '已经是第一页', no_such_page: '没有这一页', no_history: '没有可以返回的页面',
    book_not_found: '书库里没有这本书', invalid_book: '书籍编号无效', library_not_found: '没有这个书库',
    unsupported_sort: '不支持这种排序', unsupported_action: '不支持这个操作', http_401: '登录已失效，请刷新页面',
    invalid_base_url: 'Calibre 地址无效', unauthorized: 'Calibre 账号或密码不正确', missing_password: '没有保存 Calibre 密码',
    book_not_on_page: '这本书不在当前页', book_unreadable: '读不到这本书', invalid_ids: '书籍编号无效',
    unreachable: '连不上 Calibre',
    insecure_basic: 'Calibre 要求在明文 HTTP 上用 Basic 登录。可改用 HTTPS 或 --auth-mode digest，或在设置里允许明文 Basic 登录',
  };

  const apiUrl = (path) => new URL(API + path, document.baseURI).href;
  async function request(path, init) {
    const response = await fetch(apiUrl(path), { credentials: 'same-origin', ...init });
    const body = await response.json().catch(() => ({}));
    return { ok: response.ok, status: response.status, body };
  }

  function unwrap({ ok, status, body }) {
    if (!ok) throw Object.assign(new Error(body.error || 'HTTP ' + status), { code: body.error || 'http_' + status });
    return body;
  }

  const api = (path, signal) => request(path, { signal }).then(unwrap);
  // The editor also needs the book returned with a 409 conflict.
  const submit = (path, body) => request(path, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  const post = (path, body) => submit(path, body).then(unwrap);

  // The browser picks a width from the cover's display size and the screen's pixel density.
  const thumbUrl = (libraryId, id, width = 160) => apiUrl(`thumb/${encodeURIComponent(libraryId)}/${id}?w=${width}`);
  const thumbProps = (libraryId, id, display) => ({
    src: thumbUrl(libraryId, id),
    srcSet: THUMB_WIDTHS.map(w => `${thumbUrl(libraryId, id, w)} ${w}w`).join(', '),
    // "auto" lets the browser use the lazy image's laid-out width; others fall back to the estimate.
    sizes: `auto, ${display}px`,
  });

  const statusText = (code) => STATUS_TEXT[code] || code || '';

  const svg = (size, ...children) => h('svg', {
    width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
    strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true,
  }, ...children);
  const LibraryIcon = ({ size = 16 }) => svg(size,
    h('path', { d: 'M12 6Q7 3 2 4v14q5-1 10 2 5-3 10-2V4q-5-1-10 2v14' }),
    h('path', { d: 'M15 4h4v8l-2-1.5-2 1.5z', fill: 'currentColor', stroke: 'none' }));
  const ReloadIcon = () => svg(16, h('path', { d: 'M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7' }));

  const Tag = ({ tone, children }) => h('span', { className: 'dcw-tag', 'data-tone': tone }, children);
  const Verdict = ({ verdict, count }) => VERDICTS[verdict] ? h(Tag, { tone: VERDICTS[verdict].tone },
    VERDICTS[verdict].label, count != null ? h('b', null, count) : null) : null;
  const Button = ({ primary, ghost, danger, size, icon, children, ...props }) => h('button', { type: 'button', className: 'dcw-btn',
    ...(primary ? { 'data-primary': '' } : {}), ...(ghost ? { 'data-ghost': '' } : {}), ...(danger ? { 'data-danger': '' } : {}), ...(size ? { 'data-size': size } : {}), ...props }, icon ?? null, children);
  /** A DSH product icon by name, or `fallback` when the primitives are unavailable. */
  const Icon = ({ name, size = 16, fallback = null }) => {
    const C = P[`Icon${name}OutlineRegular`] ?? P[`Icon${name}Regular`];
    return C ? h(C, { size }) : fallback;
  };
  const Chevron = ({ dir = 'Down', size = 12 }) => h(Icon, { name: 'Chevron' + dir, size,
    fallback: svg(size, h('path', { d: { Down: 'M6 9l6 6 6-6', Left: 'M15 6l-6 6 6 6', Right: 'M9 6l6 6-6 6' }[dir] })) });
  const SparkleIcon = ({ size = 14 }) => h(Icon, { name: 'Sparkle', size, fallback: svg(size, h('path', { d: 'M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z' })) });

  /**
   * A compact dropdown: DSH's Menu when available, otherwise a native select
   * under the same trigger. `options` are `{ value, label }`.
   */
  function Dropdown({ value, options, onChange, disabled, label, align = 'start', format = (o) => o?.label ?? '' }) {
    const [open, setOpen] = useState(false);
    const index = Math.max(0, options.findIndex(o => o.value === value));
    const current = options[index];
    const face = h(Fragment, null, h('span', null, format(current)), h(Chevron, { size: 12 }));
    if (!P.Menu) {
      return h('label', { className: 'dcl-drop dcl-drop-native', title: label }, face,
        h('select', { 'aria-label': label, value, disabled, onChange: e => onChange(e.target.value) },
          ...options.map(o => h('option', { key: o.value, value: o.value }, o.label))));
    }
    return h(P.Menu, {
      open, onClose: () => setOpen(false), align, portal: true, autoFocus: true, selection: 'check',
      items: options.map((o, i) => ({ id: 'o' + i, label: o.label })), selectedId: 'o' + index,
      onSelect: (id) => { setOpen(false); const o = options[Number(id.slice(1))]; if (o && o.value !== value) onChange(o.value); },
      anchor: h('button', { type: 'button', className: 'dcl-drop', disabled, title: label, 'aria-label': `${label}：${current?.label ?? ''}`,
        'aria-haspopup': 'menu', 'aria-expanded': open, onClick: () => setOpen(o => !o),
        onKeyDown: (e) => { if (e.key === 'ArrowDown' && !open) { e.preventDefault(); setOpen(true); } } }, face),
    });
  }

  function Cover({ libraryId, id, large, hasCover = true }) {
    const [failed, setFailed] = useState(false);
    const className = 'dcw-cover' + (large ? ' dcw-cover-lg' : '');
    if (!hasCover || failed || !LIBRARY.test(libraryId || '')) return h('span', { className, 'aria-hidden': true }, h(LibraryIcon, { size: large ? 24 : 16 }));
    return h('img', { className, ...thumbProps(libraryId, id, large ? 76 : 30), alt: '', loading: 'lazy', onError: () => setFailed(true) });
  }

  function AuditSummary({ counts }) {
    const verdicts = ['delete', 'fix', 'review', 'ok'].filter(v => Number.isFinite(counts?.[v]));
    const total = verdicts.reduce((sum, v) => sum + counts[v], 0);
    if (!total) return null;
    return h('div', { className: 'dcw-summary' },
      h('div', { className: 'dcw-counts' }, ...verdicts.map(v =>
        h(Verdict, { key: v, verdict: v, count: counts[v] }))),
      h('div', { className: 'dcw-bar', 'aria-hidden': true }, ...verdicts.map(v =>
        h('span', { key: v, 'data-v': v, style: { flex: counts[v] } }))));
  }

  function FixDiff({ book, changes }) {
    const rows = [];
    if ('title' in changes) rows.push(h('div', { key: 't' }, '书名：', h('span', { className: 'dcw-old' }, book.title || ''), ' → ', changes.title));
    if ('tags' in changes) {
      const removed = (book.tags ?? []).filter(tag => !changes.tags.includes(tag));
      rows.push(h('div', { key: 'g' }, removed.length ? ['删除标签：', ...removed.map((tag, i) => h('span', { key: i, className: 'dcw-old' }, (i ? '、' : '') + tag))]
        : '标签：' + (changes.tags.join('、') || '（清空）')));
    }
    if ('publisher' in changes) rows.push(h('div', { key: 'p' }, '出版社：', h('span', { className: 'dcw-old' }, book.publisher || '（网址）'), ' → ', changes.publisher || '（清空）'));
    if ('series' in changes) rows.push(h('div', { key: 's' }, '丛书：', changes.series, 'seriesIndex' in changes ? ` 第 ${changes.seriesIndex} 册` : ''));
    return h('div', { className: 'dcw-diff' }, ...rows);
  }

  function IssueList({ issues }) {
    if (!issues?.length) return h('div', { className: 'dcw-muted' }, '没有发现问题');
    return h('ul', { className: 'dcw-issues' }, ...issues.map((issue, i) => h('li', { key: i },
      h(Verdict, { verdict: issue.level }), h('span', null, RULE_LABEL[issue.rule] || issue.rule),
      issue.detail ? h('span', { className: 'dcw-muted dcw-ellipsis' }, issue.detail) : null)));
  }
  /** `display` is the cover's usual width in CSS pixels. */
  function BookCover({ libraryId, book, display = 160, badge, corner }) {
    const [failed, setFailed] = useState(false);
    const show = book.hasCover !== false && !failed && LIBRARY.test(libraryId || '');
    return h('span', { className: 'dcl-cover' },
      show ? h('img', { ...thumbProps(libraryId, book.id, display), alt: '', loading: 'lazy', decoding: 'async', onError: () => setFailed(true) })
        : h('span', { className: 'dcl-cover-fallback', 'aria-hidden': true }, h(LibraryIcon, { size: display < 80 ? 14 : 22 }),
          display >= 80 ? h('span', null, book.title || `#${book.id}`) : null),
      badge ? h('span', { className: 'dcl-badge' }, badge) : null,
      corner ? h('span', { className: 'dcl-corner' }, corner) : null);
  }

  const useStore = (store) => useSyncExternalStore(store.subscribe, store.getSnapshot);

  /** Fetch an API path; `path` null skips the request. */
  function useApi(path, { interval } = {}) {
    const [state, setState] = useState({ data: undefined, error: undefined, loading: path !== null });
    const [tick, setTick] = useState(0);
    useEffect(() => {
      if (path === null) { setState({ data: undefined, error: undefined, loading: false }); return undefined; }
      const abort = new AbortController();
      setState(s => ({ ...s, loading: true }));
      api(path, abort.signal).then(data => setState({ data, error: undefined, loading: false }),
        error => { if (!abort.signal.aborted) setState(s => ({ data: s.data, error, loading: false })); });
      let timer;
      // Poll slower while the page is hidden.
      if (interval) timer = setTimeout(() => setTick(t => t + 1), document.visibilityState === 'visible' ? interval : interval * 5);
      return () => { abort.abort(); clearTimeout(timer); };
    }, [path, tick, interval]);
    return { ...state, reload: () => setTick(t => t + 1) };
  }

  /** Width of an element, followed with a ResizeObserver. */
  function useWidth(ref) {
    const [width, setWidth] = useState(0);
    useEffect(() => {
      const el = ref.current;
      if (!el || typeof ResizeObserver === 'undefined') return undefined;
      const observer = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)));
      observer.observe(el);
      return () => observer.disconnect();
    }, []);
    return width;
  }

  const splitList = (text) => [...new Set(text.split(/[,，\n]/).map(s => s.trim()).filter(Boolean))];

  const LANGUAGE_CODES = { zho: 'zh', chi: 'zh', eng: 'en', jpn: 'ja', kor: 'ko', fra: 'fr', fre: 'fr', deu: 'de', ger: 'de',
    rus: 'ru', spa: 'es', ita: 'it', por: 'pt', ara: 'ar', nld: 'nl', dut: 'nl', swe: 'sv', pol: 'pl', tur: 'tr', vie: 'vi', tha: 'th' };
  let languageNames = null;
  try { languageNames = new Intl.DisplayNames(['zh-CN'], { type: 'language' }); } catch { /* old engines */ }
  const languageName = (code) => {
    const short = LANGUAGE_CODES[code] ?? (code.length === 2 ? code : null);
    try { return short && languageNames ? languageNames.of(short) : code; } catch { return code; }
  };
  const quoteSearch = (value) => '"=' + String(value).replace(/["\\]/g, '\\$&') + '"';
  const realDate = (iso) => { const d = iso ? new Date(iso) : null; return d && !Number.isNaN(d.getTime()) && d.getFullYear() >= 1000 ? d : null; };
  const formatDate = (iso) => realDate(iso)?.toLocaleDateString('zh-CN') ?? '';
  // Calibre stores publication dates mid-month and shows them as month and year.
  const formatMonth = (iso) => { const d = realDate(iso); return d ? `${d.getFullYear()}年${d.getMonth() + 1}月` : ''; };
  const formatSize = (bytes) => !bytes ? '' : bytes >= 1048576 ? `${(bytes / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
  const stars = (rating) => { const n = Math.round(Number(rating) || 0); return n > 0 ? '★'.repeat(Math.min(5, n)) + '☆'.repeat(Math.max(0, 5 - n)) : ''; };

  /** Category item to the Calibre search that lists its books. */
  function categoryQuery(field, name) {
    if (field === 'rating') {
      const n = (name.match(/★/g) ?? []).length + (name.includes('½') ? 0.5 : 0);
      return n ? `rating:${n}` : null;
    }
    if (field === 'search') return `search:${quoteSearch(name)}`;
    return `${field}:${quoteSearch(name)}`;
  }

  function BookRow({ book, libraryId, openBook }) {
    const sub = [book.authors?.join('、'), book.issues?.length ? book.issues.map(i => RULE_LABEL[i.rule] || i.rule).join('、') : null].filter(Boolean).join(' · ');
    return h('button', { type: 'button', className: 'dcw-row', title: [book.title, sub, '在书库中打开'].filter(Boolean).join(' · '), onClick: () => openBook(libraryId, book.id) },
      h(Cover, { libraryId, id: book.id, hasCover: book.hasCover !== false }),
      h('span', { className: 'dcw-main' },
        h('span', { className: 'dcw-ellipsis' }, book.title || `#${book.id}`),
        sub ? h('span', { className: 'dcw-muted dcw-ellipsis' }, sub) : null),
      book.verdict ? h(Verdict, { verdict: book.verdict }) : null,
      Number.isFinite(book.score) ? h('span', { className: 'dcw-score', title: '质量分' }, book.score) : null);
  }

  function BookList({ books, libraryId, openBook, useDisclosure, initial = 5 }) {
    const disclosure = useDisclosure ? useDisclosure() : null;
    const [localOpen, setLocalOpen] = useState(false);
    const open = disclosure ? disclosure.expanded : localOpen;
    const toggle = disclosure ? disclosure.toggle : () => setLocalOpen(v => !v);
    const shown = open ? books : books.slice(0, initial);
    return h(Fragment, null,
      h('div', { className: 'dcw-list' }, ...shown.map(book => h(BookRow, { key: book.id, book, libraryId, openBook }))),
      books.length > initial ? h('div', null, h('button', { type: 'button', className: 'dcw-link dcw-muted', 'aria-expanded': open, onClick: toggle },
        open ? '收起' : `展开全部 ${books.length} 本`)) : null);
  }

  function BookDetail({ book, libraryId, openBook }) {
    const fields = [
      ['作者', book.authors?.join('、')], ['出版社', book.publisher], ['出版年', book.year], ['丛书', book.series],
      ['ISBN', book.isbn], ['标签', book.tags?.join('、')], ['语言', book.languages?.join('、')], ['格式', book.formats?.join('、')],
    ].filter(([, value]) => value !== undefined && value !== null && value !== '');
    return h('div', { className: 'dcw-card' },
      h('div', { className: 'dcw-detail' },
        h(Cover, { libraryId, id: book.id, large: true, hasCover: book.hasCover !== false }),
        h('div', { className: 'dcw-main' },
          h('div', { className: 'dcw-head' }, h('span', { className: 'dcw-title' }, book.title || `#${book.id}`),
            book.verdict ? h(Verdict, { verdict: book.verdict }) : null,
            Number.isFinite(book.score) ? h('span', { className: 'dcw-score' }, `${book.score} 分`) : null),
          h('dl', { className: 'dcw-fields' }, ...fields.flatMap(([k, v]) => [h('dt', { key: k + 't' }, k), h('dd', { key: k + 'd' }, String(v))])))),
      book.comments ? h(FoldedComments, { text: book.comments }) : null,
      book.issues ? h(IssueList, { issues: book.issues }) : null,
      book.proposedFix ? h(Fragment, null, h('div', { className: 'dcw-secondary' }, '建议修正'), h(FixDiff, { book, changes: book.proposedFix })) : null,
      h('div', { className: 'dcw-footer' }, h(Button, { onClick: () => openBook(libraryId, book.id) }, '在书库中打开')));
  }

  function FoldedComments({ text }) {
    const [open, setOpen] = useState(false);
    const long = text.length > 160;
    return h('div', { className: 'dcw-secondary', style: { whiteSpace: 'pre-wrap' } }, open || !long ? text : text.slice(0, 160) + '…',
      long ? h('button', { type: 'button', className: 'dcw-link dcw-muted', 'aria-expanded': open, style: { marginInlineStart: '8px' }, onClick: () => setOpen(v => !v) }, open ? '收起' : '展开') : null);
  }

  /** Books by id from the Host, for cards whose data holds only ids. */
  function useBooks(libraryId, ids) {
    const key = ids.slice(0, 60).join(',');
    const path = key ? `books?ids=${key}${libraryId ? '&library=' + encodeURIComponent(libraryId) : ''}` : null;
    return useApi(path);
  }

  // MARK: tool result cards

  function parseResult(block) {
    if (block?.meta && typeof block.meta === 'object') return block.meta;
    const text = (block?.content ?? []).find(part => part?.type === 'text')?.text;
    try { return text ? JSON.parse(text) : null; } catch { return null; }
  }

  const TOOL_TITLES = {
    calibre_current_page: '读取书库当前页', calibre_get_book: '读取书籍', calibre_audit_page: '审查当前页',
    calibre_audit_library: '审查书库', calibre_quality_rules: '读取审查规则', calibre_navigate: '操作书库',
    calibre_book_evidence: '读取版权页', calibre_catalog_lookup: '查询豆瓣', calibre_propose_changes: '提出修改', calibre_propose_decisions: '给出处置建议',
    calibre_search: '搜索书库',
  };

  function ToolRowText({ toolName, text, error }) {
    return h('div', { className: 'dcw-toolrow' }, h(LibraryIcon, { size: 14 }),
      h('span', null, TOOL_TITLES[toolName] || toolName), text ? h('span', { className: error ? 'dcw-error' : '' }, '· ' + text) : null);
  }

  function PageCard({ data, openBook, useDisclosure, title }) {
    const ids = data.visibleBookIds ?? [];
    const books = useBooks(data.libraryId, ids);
    const where = [data.virtualLibrary ? `虚拟书库“${data.virtualLibrary}”` : null, data.query ? `搜索“${data.query}”` : '全部图书',
      data.verdictFilter ? `筛选：${FILTER_LABELS[data.verdictFilter] ?? data.verdictFilter}` : null,
      data.pageNumber ? `第 ${data.pageNumber}${data.pageCount ? ` / ${data.pageCount}` : ''} 页` : null,
      Number.isFinite(data.total) ? `共 ${data.total} 本` : null,
      data.selectedBookIds?.length ? `已选 ${data.selectedBookIds.length} 本` : null].filter(Boolean).join(' · ');
    const list = books.data?.books?.filter(b => !b.missing) ?? ids.map(id => ({ id }));
    return h('div', { className: 'dcw-card' },
      h('div', { className: 'dcw-head' }, h(LibraryIcon), h('span', { className: 'dcw-title' }, title), h('span', { className: 'dcw-muted' }, where)),
      data.openBookId ? h('div', { className: 'dcw-secondary' }, '已打开书籍 ', h('button', { type: 'button', className: 'dcw-link', onClick: () => openBook(data.libraryId, data.openBookId) },
        data.openBook?.title ? `《${data.openBook.title}》` : `#${data.openBookId}`)) : null,
      ids.length ? h(BookList, { books: list, libraryId: data.libraryId, openBook, useDisclosure }) : h('div', { className: 'dcw-muted' }, '这一页没有书'));
  }

  function SearchCard({ data, openBook, useDisclosure }) {
    const list = (data.books ?? []).filter(b => !b.missing);
    const where = [data.virtualLibrary ? `虚拟书库“${data.virtualLibrary}”` : null, `共 ${data.total ?? 0} 本`,
      list.length && data.total > list.length ? `第 ${data.offset + 1}–${data.offset + list.length} 本` : null].filter(Boolean).join(' · ');
    return h('div', { className: 'dcw-card' },
      h('div', { className: 'dcw-head' }, h(LibraryIcon), h('span', { className: 'dcw-title' }, data.query ? `搜索“${data.query}”` : '全部图书'), h('span', { className: 'dcw-muted' }, where)),
      list.length ? h(BookList, { books: list, libraryId: data.libraryId, openBook, useDisclosure }) : h('div', { className: 'dcw-muted' }, '没有找到书'));
  }

  function AuditCard({ data, openBook, useDisclosure }) {
    const where = data.page?.query ? `搜索“${data.page.query}”` : null;
    return h('div', { className: 'dcw-card' },
      h('div', { className: 'dcw-head' }, h('span', { className: 'dcw-title' }, '本页质量审查'),
        h('span', { className: 'dcw-muted' }, [where, data.page?.pageNumber ? `第 ${data.page.pageNumber} 页` : null, `规则 v${data.ruleVersion}`].filter(Boolean).join(' · '))),
      h(AuditSummary, { counts: data.counts }),
      data.books?.length ? h(BookList, { books: data.books, libraryId: data.libraryId, openBook, useDisclosure }) : h('div', { className: 'dcw-muted' }, '这一页的书都合格'),
      h(WriteNote, { data }));
  }

  function WriteNote({ data }) {
    if (data.applyCard) return h('div', { className: 'dcw-hint' }, `${data.applyCard.books} 本书有建议修正，回答末尾会出现确认卡片，点击后才写入。`);
    if (data.writes === 'disabled') return h('div', { className: 'dcw-hint' }, '有建议修正，但写回未开启（设置 → Calibre 书库）。');
    return null;
  }

  function LibraryCard({ data, openBook, useDisclosure }) {
    const scope = data.scope ?? {};
    const rules = Object.entries(data.byRule ?? {}).sort((a, b) => b[1] - a[1]);
    return h('div', { className: 'dcw-card' },
      h('div', { className: 'dcw-head' }, h('span', { className: 'dcw-title' }, scope.query ? `审查搜索“${scope.query}”` : '全库质量审查'),
        h('span', { className: 'dcw-muted' }, [`读取 ${scope.scanned ?? 0}/${scope.total ?? 0} 本`, data.averageScore !== null && data.averageScore !== undefined ? `平均 ${data.averageScore} 分` : null,
          `规则 v${data.ruleVersion}`].filter(Boolean).join(' · '))),
      scope.truncated ? h('div', { className: 'dcw-hint' }, '只读取了一部分书；需要时让 AI 调大 limit 再审查。') : null,
      h(AuditSummary, { counts: data.counts }),
      rules.length ? h('dl', { className: 'dcw-rule-counts' }, ...rules.map(([rule, n]) => h('div', { key: rule },
        h('dt', null, RULE_LABEL[rule] || rule), h('dd', null, n)))) : null,
      data.duplicateGroups ? h('div', { className: 'dcw-secondary' }, `疑似重复 ${data.duplicateGroups} 组`) : null,
      data.worst?.length ? h(Fragment, null, h('div', { className: 'dcw-secondary' }, '问题最多的书'),
        h(BookList, { books: data.worst, libraryId: scope.libraryId, openBook, useDisclosure })) : null,
      h(WriteNote, { data }));
  }

  function RulesCard({ data }) {
    const changed = (data.rules ?? []).filter(rule => rule.defaultLevel);
    return h('div', { className: 'dcw-card' },
      h('div', { className: 'dcw-head' }, h('span', { className: 'dcw-title' }, '书籍审查规则'),
        h('span', { className: 'dcw-muted' }, `v${data.ruleVersion}${data.customized ? ' · 已自定义' : ' · CalibreMate 默认'}`)),
      h('div', { className: 'dcw-rules' }, ...(data.rules ?? []).flatMap(rule => [
        h('span', { key: rule.id + 'l' }, RULE_LABEL[rule.id] || rule.label),
        rule.level === 'off' ? h(Tag, { key: rule.id + 'v', tone: 'quiet' }, '已关闭') : h(Verdict, { key: rule.id + 'v', verdict: rule.level }),
      ])),
      h('div', { className: 'dcw-hint' }, `允许的语言：${(data.allowedLanguages ?? []).join('、')}${changed.length ? ` · ${changed.length} 条规则改过等级` : ''}`));
  }

  function EvidenceCard({ data }) {
    const c = data.copyrightPage ?? {}, o = data.opf ?? {};
    const rows = [['书名', c.title, o.title], ['作者', c.author, (o.creators ?? []).join('、')], ['译者', c.translator, null],
      ['出版社', c.publisher, o.publisher], ['出版时间', c.date, o.date], ['ISBN', c.isbn, o.isbn], ['版次', c.edition, null], ['印次', c.printing, null],
      ['定价', c.price, null], ['丛书', null, o.series ? `${o.series}${o.seriesIndex ? ' #' + o.seriesIndex : ''}` : null]].filter(([, a, b]) => a || b);
    return h('div', { className: 'dcw-card' },
      h('div', { className: 'dcw-head' }, h('span', { className: 'dcw-title' }, '书籍文件证据'),
        h('span', { className: 'dcw-muted' }, [`#${data.id}`, data.format, formatSize(data.bytes), c.found ? '找到版权页' : '没有找到版权页'].filter(Boolean).join(' · '))),
      rows.length ? h('table', { className: 'dcl-evidence' }, h('thead', null, h('tr', null, h('th', null, ''), h('th', null, '版权页'), h('th', null, 'EPUB 元数据'))),
        h('tbody', null, ...rows.map(([k, a, b]) => h('tr', { key: k }, h('th', null, k), h('td', null, a ?? ''), h('td', null, b ?? ''))))) : h('div', { className: 'dcw-muted' }, '文件里没有可用的元数据'));
  }

  function CatalogCard({ data }) {
    const MATCH = { same: '一致', partial: '部分一致', different: '不一致', unknown: '未知' };
    return h('div', { className: 'dcw-card' },
      h('div', { className: 'dcw-head' }, h('span', { className: 'dcw-title' }, '豆瓣查询'),
        h('span', { className: 'dcw-muted' }, `${data.by === 'isbn' ? '按 ISBN' : '按书名'}：${data.query ?? ''}`)),
      data.candidates?.length ? h('div', { className: 'dcw-list', style: { margin: 0, gap: '8px' } }, ...data.candidates.map(c => h('div', { key: c.id, className: 'dcw-main' },
        h('span', { className: 'dcw-chips' }, c.url ? h('a', { className: 'dcl-inline-link', href: c.url, target: '_blank', rel: 'noopener noreferrer' }, c.title) : h('strong', null, c.title),
          c.match ? h(Tag, { tone: c.match.likely ? 'success' : 'warning' }, c.match.likely ? '可能是同一本' : '可能不是同一本') : null),
        h('span', { className: 'dcw-muted' }, [(c.authors ?? []).join('、'), c.translators?.length ? `译：${c.translators.join('、')}` : null, c.publisher, c.pubdate, c.isbn ? `ISBN ${c.isbn}` : null].filter(Boolean).join(' · ')),
        c.match ? h('span', { className: 'dcw-hint' }, `书名${MATCH[c.match.title]} · 作者${MATCH[c.match.author]} · ISBN${MATCH[c.match.isbn]}`) : null)))
        : h('div', { className: 'dcw-muted' }, '没有找到候选'));
  }

  function makeToolView(openBook) {
    return function CalibreToolView({ toolName, phase, block, useDisclosure }) {
      if (phase !== 'result') return h(ToolRowText, { toolName, text: phase === 'start' ? '进行中…' : '' });
      const data = parseResult(block);
      if (block.isError || !data) return h(ToolRowText, { toolName, text: '失败', error: true });
      if (data.status && !['ok', 'audited', 'staged'].includes(data.status) && !data.page && !data.rules) {
        return h(ToolRowText, { toolName, text: statusText(data.status), error: data.status !== 'no_verified_page' });
      }
      const props = { data, openBook, useDisclosure };
      if (toolName === 'calibre_get_book' && data.book) return h(BookDetail, { book: data.book, libraryId: data.libraryId, openBook });
      if (toolName === 'calibre_current_page') return h(PageCard, { ...props, title: '书库当前页' });
      if (toolName === 'calibre_navigate') return h(PageCard, { ...props, title: '书库已切换' });
      if (toolName === 'calibre_search') return h(SearchCard, props);
      if (toolName === 'calibre_audit_page') return h(AuditCard, props);
      if (toolName === 'calibre_audit_library') return h(LibraryCard, props);
      if (toolName === 'calibre_quality_rules') return h(RulesCard, props);
      if (toolName === 'calibre_book_evidence') return h(EvidenceCard, props);
      if (toolName === 'calibre_catalog_lookup') return h(CatalogCard, props);
      if (toolName === 'calibre_propose_decisions') {
        const c = data.counts ?? {};
        return h(ToolRowText, { toolName, text: [c.delete ? `删除 ${c.delete}` : null, c.update ? `修改 ${c.update}` : null, c.keep ? `保留 ${c.keep}` : null].filter(Boolean).join('，') + '，见回答末尾的处置卡片' + (data.settingsHint?.length ? '（部分操作未开启）' : '') });
      }
      if (toolName === 'calibre_propose_changes') return h(ToolRowText, { toolName, text: `${data.changes?.length ?? 0} 项修改，见回答末尾的确认卡片${data.writes === 'disabled' ? '（写回未开启）' : ''}` });
      return h(ToolRowText, { toolName, text: '完成' });
    };
  }

  // MARK: inline book cards in answers

  function parseFence(code) {
    let value;
    try { value = JSON.parse(code); } catch { return null; }
    const ids = Array.isArray(value) ? value : value?.ids ?? (value?.id !== undefined ? [value.id] : null);
    if (!Array.isArray(ids) || ids.length === 0 || ids.length > 60 || !ids.every(id => Number.isSafeInteger(id) && id > 0)) return null;
    const libraryId = typeof value?.libraryId === 'string' && LIBRARY.test(value.libraryId) ? value.libraryId : undefined;
    return { ids: [...new Set(ids)], libraryId, title: typeof value?.title === 'string' ? value.title.slice(0, 80) : '' };
  }

  function makeFenceCard(openBook) {
    return function CalibreBooksFence({ code, streaming, children }) {
      const parsed = useMemo(() => streaming ? null : parseFence(code ?? ''), [code, streaming]);
      const books = useBooks(parsed?.libraryId, parsed?.ids ?? []);
      if (!parsed) return children ?? null;
      if (books.error) return h('div', { className: 'dcw-card' }, h('div', { className: 'dcw-error' }, '读不到书籍：' + statusText(books.error.code)), children);
      const list = books.data?.books ?? [];
      const libraryId = books.data?.libraryId ?? parsed.libraryId;
      const found = list.filter(book => !book.missing);
      if (!books.data) return h('div', { className: 'dcw-card' }, h('div', { className: 'dcw-muted' }, '正在读取书籍…'));
      if (parsed.ids.length === 1 && found[0]) return h(BookDetail, { book: found[0], libraryId, openBook });
      return h('div', { className: 'dcw-card' },
        h('div', { className: 'dcw-head' }, h(LibraryIcon), h('span', { className: 'dcw-title' }, parsed.title || `${found.length} 本书`)),
        h(BookList, { books: found, libraryId, openBook, initial: 8 }),
        found.length < list.length ? h('div', { className: 'dcw-hint' }, `${list.length - found.length} 本书已不存在或无权读取`) : null);
    };
  }

  function createStore(initial) {
    let value = initial;
    const listeners = new Set();
    return {
      getSnapshot: () => value,
      subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
      set(update) { value = { ...value, ...(typeof update === 'function' ? update(value) : update) }; for (const l of [...listeners]) l(); },
    };
  }
  const stored = (key, fallback) => { try { const v = localStorage.getItem('dsh-calibre-web.' + key); return v === null ? fallback : JSON.parse(v); } catch { return fallback; } };
  const store = (key, value) => { try { localStorage.setItem('dsh-calibre-web.' + key, JSON.stringify(value)); } catch { /* private mode */ } };

  /** Library view shared by every mounted panel: polls the Host view and loads the page it names. */
  function createLibrary() {
    const s = createStore({ view: null, page: null, error: null, loading: false, busy: false, notice: '' });
    let loadedVersion = -1, timer, mounted = 0, inflight = null;
    async function load() {
      if (inflight) await inflight.catch(() => {});
      s.set({ loading: true });
      inflight = api('page').then(page => {
        loadedVersion = page.view.version;
        s.set({ page, view: page.view, error: null, loading: false });
      }, error => { s.set({ error, loading: false }); throw error; }).finally(() => { inflight = null; });
      return inflight.catch(() => {});
    }
    async function poll() {
      try {
        const r = await api('view');
        if (!r.configured) { s.set({ view: r.view, error: { code: 'not_configured' } }); loadedVersion = -1; return; }
        if (r.view.version !== loadedVersion || s.getSnapshot().error) await load();
      } catch (error) { s.set({ error }); }
    }
    function tick() {
      clearTimeout(timer);
      void poll().finally(() => {
        if (mounted) timer = setTimeout(tick, document.visibilityState === 'visible' ? 2000 : 10000);
      });
    }
    return {
      store: s,
      mount() {
        mounted++;
        if (mounted === 1) tick();
        return () => { mounted--; if (!mounted) clearTimeout(timer); };
      },
      reload: () => { loadedVersion = -1; return load(); },
      notice(text, tone = 'error') {
        s.set({ notice: text, noticeTone: tone });
        if (text && tone === 'info') setTimeout(() => { if (s.getSnapshot().notice === text) s.set({ notice: "" }); }, 6000);
      },
      async navigate(action, value, libraryId) {
        const quiet = action === 'select';
        if (!quiet) s.set({ busy: true, notice: '' });
        try {
          const r = await post('navigate', { action, ...(value !== undefined ? { value: String(value) } : {}), ...(libraryId ? { libraryId } : {}) });
          if (r.status !== 'ok') s.set({ notice: statusText(r.status) });
          else if (quiet) {
            // A selection change keeps the page; only the view moves on.
            loadedVersion = r.view.version;
            const page = s.getSnapshot().page;
            s.set({ view: r.view, ...(page ? { page: { ...page, view: r.view } } : {}) });
          } else { s.set({ view: r.view }); await load(); }
          return r;
        } catch (error) {
          s.set({ notice: statusText(error.code) || error.message });
          return { status: error.code };
        } finally { if (!quiet) s.set({ busy: false }); }
      },
    };
  }
  const library = createLibrary();
  // `sidebar` is the remembered wide-layout choice; `drawer` is the narrow overlay, which always starts closed.
  const ui = createStore({ mode: stored('mode', 'grid'), sidebar: stored('sidebar', null), drawer: false });
  const setUi = (patch) => { ui.set(patch); for (const [k, v] of Object.entries(patch)) store(k, v); };

  const SKIP_REASONS = {
    missing: '书已不存在或无权读取', changed: '书在确认前已变化，未写入', failed: '写入失败',
    forbidden: 'Calibre 拒绝写入：账号没有写权限；匿名访问时需要用 --trusted-ips 放行 DSH 所在机器的 IP',
    unauthorized: 'Calibre 账号或密码不正确', missing_password: '没有保存 Calibre 密码',
  };
  const REFUSALS = {
    writes_disabled: '写回未开启。到 设置 → Calibre 书库 打开“允许写回 Calibre”后再试。',
    not_configured: 'Calibre 尚未配置。', 'read-only': '当前会话是只读模式，不能写入。',
    'access-denied': '只有书库所有者可以应用修正。', unavailable: '暂时无法执行，请稍后再试。',
    closing: 'DSH 正在关闭，请稍后再试。', 'not-live-root': '会话已不在运行，请重新打开会话后再试。',
  };

  const EVIDENCE_LABELS = { copyrightPage: '版权页', opf: 'EPUB 元数据', rules: '审查规则', current: '规范现有值' };
  const evidenceLabel = (e) => EVIDENCE_LABELS[e] ?? (String(e).startsWith('catalog:') ? '豆瓣' : e);
  const showValue = (v) => {
    if (v === null || v === undefined || v === '' || (Array.isArray(v) && !v.length)) return '';
    if (Array.isArray(v)) return v.join('、');
    return String(v);
  };
  const FIELD_SKIPS = { changed: '确认前已被修改，未写入', missing: '书已不存在', forbidden: 'Calibre 拒绝写入', unauthorized: 'Calibre 账号或密码不正确', failed: '写入失败' };

  function ProposalRow({ change, checked, disabled, onChange, status }) {
    const { field, evidence, reason } = change;
    const from = showValue(change.from);
    const to = showValue(change.to);
    const long = Math.max(from.length, to.length) > 80;
    const [expanded, setExpanded] = useState(false);
    const label = FIELD_LABELS[field] ?? field;
    const preview = value => !expanded && value.length > 80 ? value.slice(0, 80) + '…' : value;
    return h('div', { className: 'dcl-proposal-row', 'data-off': !checked || undefined },
      h('label', null,
        h('input', { type: 'checkbox', checked, disabled, onChange }),
        h('span', { className: 'dcl-proposal-main' },
          h('span', { className: 'dcl-proposal-head' }, h('strong', null, label),
            evidence ? h('span', { className: 'dcw-hint' }, evidenceLabel(evidence)) : null),
          status ? h('span', { className: 'dcw-muted' }, status) : null,
          from ? h('span', { className: 'dcl-change dcw-muted' }, h('span', null, '原值'), h('span', null, preview(from))) : null,
          h('span', { className: 'dcl-change' }, h('span', null, from ? '改为' : '新增'), h('span', null, preview(to) || '（清空）')),
          reason ? h('span', { className: 'dcw-hint' }, reason) : null)),
      long ? h('button', { type: 'button', className: 'dcw-link', 'aria-expanded': expanded,
        onClick: () => setExpanded(v => !v) }, expanded ? '收起' : '展开完整修改') : null);
  }

  function UpdateMetadataBody({ proposal, decision, summary, fallback, act }) {
    const raw = proposal.details;
    const shaped = raw && LIBRARY.test(raw.libraryId ?? '') && Number.isSafeInteger(raw.bookId) && Array.isArray(raw.changes) && raw.changes.length > 0
      && raw.changes.every(c => c && typeof c.field === 'string');
    const unique = shaped ? uniqueBy(raw.changes, c => c.field, c => canonicalJson(c.to)) : null;
    const problem = !shaped ? '缺少要修改的字段' : unique.conflict ? `字段“${FIELD_LABELS[unique.conflict] ?? unique.conflict}”出现了两次，值不一致` : '';
    const details = problem ? raw : { ...raw, changes: unique.list };
    const valid = !problem;
    const [picked, setPicked] = useState(() => new Set(valid ? details.changes.filter(c => c.selected !== false).map(c => c.field) : []));
    const [pending, setPending] = useState(false);
    const [message, setMessage] = useState('');
    const [local, setLocal] = useState(undefined);
    if (!valid) return h(CardProblem, { problem, fallback });
    const current = decision ?? local;
    const data = current?.data ?? {};
    const open = !current || current.phase === 'failed';
    async function run(verb) {
      setPending(true); setMessage('');
      try {
        const result = await act(verb, verb === 'apply' ? { fields: [...picked] } : undefined);
        if (!result) setMessage('暂时无法确认结果，请重新连接后查看卡片状态。');
        else if (result.status === 'refused') setMessage(REFUSALS[result.reason] || (result.reason === 'nothing_selected' ? '至少勾选一项。' : result.reason));
        else if (result.status === 'settled') { setLocal(result.decision); if (verb === 'apply') void library.reload(); }
      } finally { setPending(false); }
    }
    const fieldState = (field) => data.applied?.includes(field) ? '已写入' : data.unverified?.includes(field) ? '已写入，读回不一致'
      : FIELD_SKIPS[data.skipped?.find(s => s.field === field)?.reason] ?? null;
    return h('div', { className: 'dcw-card', style: { margin: 0 } },
      summary,
      h('div', { className: 'dcw-secondary' }, `《${details.bookTitle || details.bookId}》 · #${details.bookId}`),
      h('div', { className: 'dcl-proposal' }, ...details.changes.map(c => h(ProposalRow, {
        key: c.field, change: c, checked: picked.has(c.field), disabled: !open || pending,
        status: current && current.phase !== 'dismissed' ? fieldState(c.field) : null,
        onChange: () => setPicked(prev => { const next = new Set(prev); next.has(c.field) ? next.delete(c.field) : next.add(c.field); return next; }),
      }))),
      current?.phase === 'dismissed' ? h('div', { className: 'dcw-muted', role: 'status' }, '已忽略') : null,
      current && current.phase !== 'dismissed' ? h('div', { role: 'status', className: current.phase === 'failed' ? 'dcw-error' : 'dcw-secondary' },
        current.phase === 'applied' ? `已写入 ${(data.applied?.length ?? 0) + (data.unverified?.length ?? 0)} 项` :
          current.phase === 'partial' ? `已写入 ${(data.applied?.length ?? 0) + (data.unverified?.length ?? 0)} 项，${data.skipped?.length ?? 0} 项未写入` : '没有写入任何字段') : null,
      message ? h('div', { className: 'dcw-error', role: 'alert' }, message) : null,
      open ? h('div', { className: 'dcw-footer' },
        h(Button, { primary: true, disabled: pending || picked.size === 0, onClick: () => run('apply') }, pending ? '正在写入…' : current ? '重试' : `应用所选（${picked.size}）`),
        h(Button, { disabled: pending, onClick: () => run('dismiss') }, '暂不需要')) : null);
  }

  const DECISION_LABELS = { delete: '删除', update: '修改', keep: '保留' };
  const DECISION_SKIPS = { changed: '确认前已被修改，未处理', missing: '书已不存在', last_in_group: '是这一组最后一本，已保留', still_present: '删除后仍在书库里',
    forbidden: 'Calibre 拒绝操作：账号没有权限；匿名访问时需要用 --trusted-ips 放行', unauthorized: 'Calibre 账号或密码不正确', failed: '操作失败' };
  const DECISION_REFUSALS = { ...REFUSALS, deletes_disabled: '删除未开启。到 设置 → Calibre 书库 打开“允许删除书籍”后再试。',
    delete_not_confirmed: '请先勾选删除确认。', group_without_keeper: '同一组至少要保留一本。', no_fields_selected: '选了“修改”的书至少要勾选一项修改。',
    choices_required: '请先选择处置方式。', invalid_choice: '有书的处置方式无效。' };

  function DecisionsBody({ proposal, decision, summary, fallback, act }) {
    const raw = proposal.details;
    const shaped = raw && LIBRARY.test(raw.libraryId ?? '') && Array.isArray(raw.items) && raw.items.length > 0
      && raw.items.every(i => Number.isSafeInteger(i?.id) && i.id > 0 && ['delete', 'update', 'keep'].includes(i.decision));
    const unique = shaped ? uniqueBy(raw.items, i => i.id, i => JSON.stringify([i.decision, i.group ?? null, i.changes ?? null])) : null;
    const problem = !shaped ? '有条目格式不对' : unique.conflict ? `同一本书（#${unique.conflict}）出现了两次，处置不一致` : unique.list.length > 50 ? '一张卡片最多 50 本书' : '';
    const details = problem ? raw : { ...raw, items: unique.list };
    const valid = !problem;
    const [choices, setChoices] = useState(() => valid ? Object.fromEntries(details.items.map(i => [i.id, i.decision])) : {});
    const [fields, setFields] = useState(() => valid ? Object.fromEntries(details.items.filter(i => i.changes).map(i => [i.id, i.changes.filter(c => c.selected !== false).map(c => c.field)])) : {});
    const [confirmed, setConfirmed] = useState(false);
    const [pending, setPending] = useState(false);
    const [message, setMessage] = useState('');
    const [local, setLocal] = useState(undefined);
    if (!valid) return h(CardProblem, { problem, fallback });
    const current = decision ?? local;
    const data = current?.data ?? {};
    const open = !current || current.phase === 'failed';
    // An update with no field ticked keeps the book instead of blocking the whole card.
    const effectiveOf = (i) => choices[i.id] === 'update' && !(fields[i.id]?.length) ? 'keep' : choices[i.id];
    const count = (d) => details.items.filter(i => effectiveOf(i) === d).length;
    const deletes = count('delete');
    const boxsetDeletes = details.items.filter(i => choices[i.id] === 'delete' && i.boxset).length;
    const groups = new Map();
    for (const i of details.items) if (i.group) groups.set(i.group, [...(groups.get(i.group) ?? []), i.id]);
    const emptied = [...groups.entries()].filter(([, ids]) => ids.every(id => choices[id] === 'delete')).map(([g]) => g);
    const setChoice = (id, value) => { setChoices(c => ({ ...c, [id]: value })); setConfirmed(false); };
    const toggleField = (id, field) => setFields(f => { const list = f[id] ?? []; return { ...f, [id]: list.includes(field) ? list.filter(x => x !== field) : [...list, field] }; });
    async function run(verb) {
      setPending(true); setMessage('');
      try {
        const payload = verb === 'apply' ? { choices: effective, fields, confirmDelete: confirmed } : undefined;
        const result = await act(verb, payload);
        if (!result) setMessage('暂时无法确认结果，请重新连接后查看卡片状态。');
        else if (result.status === 'refused') setMessage(DECISION_REFUSALS[result.reason] || result.reason);
        else if (result.status === 'settled') { setLocal(result.decision); if (verb === 'apply') void library.reload(); }
      } finally { setPending(false); }
    }
    const outcomeOf = (id) => {
      if (!current || current.phase === 'dismissed') return null;
      if (data.deleted?.includes(id)) return '已移到回收站';
      const up = data.updated?.find(u => u.id === id);
      if (up) return `已修改 ${up.fields.map(f => FIELD_LABELS[f] ?? f).join('、')}`;
      if (data.kept?.includes(id)) return '已保留';
      const skip = data.skipped?.find(x => x.id === id);
      return skip ? DECISION_SKIPS[skip.reason] ?? skip.reason : null;
    };
    const untickedUpdates = details.items.filter(i => choices[i.id] === 'update' && !(fields[i.id]?.length));
    const effective = Object.fromEntries(details.items.map(i => [i.id, effectiveOf(i)]));
    const blocked = pending || emptied.length > 0 || (deletes > 0 && !confirmed);
    const acting = details.items.filter(i => effective[i.id] !== 'keep').length;
    let lastGroup = null;
    return h('div', { className: 'dcw-card', style: { margin: 0 } },
      summary,
      h('div', { className: 'dcl-decisions' }, ...details.items.map(item => {
        const groupHead = item.group && item.group !== lastGroup ? h('div', { key: 'g' + item.group, className: 'dcl-decision-group' }, `重复组 ${item.group}`) : null;
        lastGroup = item.group ?? null;
        const choice = choices[item.id];
        const outcome = outcomeOf(item.id);
        return h(Fragment, { key: item.id }, groupHead,
          h('div', { className: 'dcl-decision' },
            h(BookCover, { libraryId: details.libraryId, book: { id: item.id, title: item.title }, display: 44 }),
            h('div', { className: 'dcl-decision-main' },
              h('div', { className: 'dcl-decision-book' },
                h('button', { type: 'button', className: 'dcl-link-strong', onClick: () => library.navigate('detail', item.id) }, item.title || `#${item.id}`),
                h('span', { className: 'dcl-proposal-head dcw-muted' },
                  [`#${item.id}`, item.formats?.join(' ')].filter(Boolean).join(' · '),
                  item.boxset ? h(Tag, { tone: 'warning' }, '套装') : null),
                item.authors?.length ? h('span', { className: 'dcw-muted' }, item.authors.join('、')) : null),
              h('span', null, h(Tag, { tone: item.decision === 'delete' ? 'danger' : item.decision === 'update' ? 'warning' : 'success' }, `AI 建议：${DECISION_LABELS[item.decision]}`), ' ', item.reason),
              choice === 'update' && item.changes ? h('div', { className: 'dcl-proposal' }, ...item.changes.map(c => h(ProposalRow, {
                key: c.field, change: c, checked: (fields[item.id] ?? []).includes(c.field), disabled: !open || pending,
                onChange: () => toggleField(item.id, c.field),
              }))) : null,
              outcome ? h('span', { className: 'dcw-secondary', role: 'status' }, outcome) : null),
            h('div', { className: 'dcl-choice', role: 'radiogroup', 'aria-label': `《${item.title}》的处置` }, ...DECISIONS_ORDER.filter(d => d !== 'update' || item.changes?.length).map(d =>
              h('button', { key: d, type: 'button', role: 'radio', 'aria-checked': choice === d, 'data-d': d, disabled: !open || pending, onClick: () => setChoice(item.id, d) }, DECISION_LABELS[d])))));
      })),
      emptied.length ? h('div', { className: 'dcw-error' }, `重复组 ${emptied.join('、')} 至少要保留一本。`) : null,
      open && untickedUpdates.length ? h('div', { className: 'dcw-hint' },
        `${untickedUpdates.map(i => `《${i.title || '#' + i.id}》`).join('、')}选了“修改”但没有勾选任何字段，执行时按“保留”处理。`) : null,
      open && deletes > 0 ? h('label', { className: 'dcl-confirm' },
        h('input', { type: 'checkbox', checked: confirmed, disabled: pending, onChange: e => setConfirmed(e.target.checked) }),
        h('span', null, `我确认把这 ${deletes} 本书移到 Calibre 回收站`, boxsetDeletes ? `（其中 ${boxsetDeletes} 本是套装书）` : '',
          h('span', { className: 'dcw-hint', style: { display: 'block' } }, '可在 Calibre 桌面版的回收站里恢复；Calibre 默认保留 14 天。'))) : null,
      current?.phase === 'dismissed' ? h('div', { className: 'dcw-muted', role: 'status' }, '已忽略') : null,
      current && current.phase !== 'dismissed' ? h('div', { role: 'status', className: current.phase === 'failed' ? 'dcw-error' : 'dcw-secondary' },
        [data.deleted?.length ? `已删除 ${data.deleted.length} 本` : null, data.updated?.length ? `已修改 ${data.updated.length} 本` : null,
          data.kept?.length ? `保留 ${data.kept.length} 本` : null, data.skipped?.length ? `${data.skipped.length} 本未处理` : null].filter(Boolean).join('，') || '没有执行任何操作') : null,
      message ? h('div', { className: 'dcw-error', role: 'alert' }, message) : null,
      open ? h('div', { className: 'dcw-footer' },
        h(Button, { primary: true, disabled: blocked, onClick: () => run('apply') }, pending ? '正在执行…'
          : acting === 0 ? '全部保留' : `执行（${[['delete', '删除'], ['update', '修改'], ['keep', '保留']].filter(([d]) => count(d)).map(([d, l]) => `${l} ${count(d)}`).join('，')}）`),
        h(Button, { disabled: pending, onClick: () => run('dismiss') }, '暂不处理')) : null);
  }
  const DECISIONS_ORDER = ['delete', 'update', 'keep'];

  // The Host refuses every action on a card whose details fail its checks, so the
  // bodies run the same structural checks first and say what is wrong.
  const canonicalJson = (v) => JSON.stringify(v && typeof v === 'object' && !Array.isArray(v) ? Object.keys(v).sort().map(k => [k, v[k]]) : v ?? null);
  /** Drop repeats that say the same thing; `{ conflict: id }` when a repeat disagrees. */
  function uniqueBy(list, idOf, keyOf) {
    const seen = new Map();
    const out = [];
    for (const item of list) {
      const id = idOf(item), key = keyOf(item);
      if (seen.has(id)) { if (seen.get(id) !== key) return { conflict: id }; continue; }
      seen.set(id, key);
      out.push(item);
    }
    return { list: out };
  }
  function CardProblem({ problem, fallback }) {
    return h(Fragment, null, fallback,
      h('div', { className: 'dcw-error', role: 'alert', style: { marginTop: '8px', fontSize: '13px' } }, `这张卡片的内容有误：${problem}，无法执行。请让 AI 重新生成卡片。`));
  }

  function parseCardDetails(details) {
    if (!details || !LIBRARY.test(details.libraryId ?? '') || !Array.isArray(details.books) || !details.books.length) return { problem: '缺少书目' };
    if (!details.books.every(b => Number.isSafeInteger(b?.id) && b.id > 0 && b.changes && typeof b.changes === 'object' && !Array.isArray(b.changes) && Object.keys(b.changes).length)) {
      return { problem: '有条目格式不对' };
    }
    const r = uniqueBy(details.books, b => b.id, b => canonicalJson(b.changes));
    if (r.conflict) return { problem: `同一本书（#${r.conflict}）出现了两次，修改内容不一致` };
    if (r.list.length > 30) return { problem: '一张卡片最多 30 本书' };
    return { libraryId: details.libraryId, books: r.list };
  }

  function ApplyFixesBody({ proposal, decision, summary, fallback, act }) {
    const details = useMemo(() => parseCardDetails(proposal.details), [proposal.details]);
    const [pending, setPending] = useState(false);
    const [message, setMessage] = useState('');
    const [local, setLocal] = useState(undefined);
    const current = decision ?? local;
    if (details.problem) return h(CardProblem, { problem: details.problem, fallback });
    async function run(verb) {
      setPending(true); setMessage('');
      try {
        const result = await act(verb);
        if (!result) setMessage('暂时无法确认结果，请重新连接后查看卡片状态。');
        else if (result.status === 'refused') setMessage(REFUSALS[result.reason] || result.reason);
        else if (result.status === 'settled') {
          setLocal(result.decision);
          if (verb === 'apply') void library.reload();
        }
      } finally { setPending(false); }
    }
    const data = current?.data ?? {};
    const skipped = data.skipped ?? [];
    const byId = new Map(details.books.map(book => [book.id, book]));
    const done = current && current.phase !== 'dismissed';
    return h('div', { className: 'dcw-card', style: { margin: 0 } },
      summary,
      h('div', { className: 'dcw-list', style: { margin: 0 } }, ...details.books.map(book => h('div', { key: book.id, className: 'dcw-main', style: { padding: '4px 0' } },
        h('strong', null, `#${book.id} ${book.title || ''}`), h(FixDiff, { book: { title: book.title }, changes: book.changes })))),
      current?.phase === 'dismissed' ? h('div', { className: 'dcw-muted', role: 'status' }, '已忽略') : null,
      done ? h('div', { role: 'status', className: current.phase === 'failed' ? 'dcw-error' : 'dcw-secondary' },
        current.phase === 'applied' ? `已写入 ${(data.applied?.length ?? 0) + (data.unverified?.length ?? 0)} 本书` :
          current.phase === 'partial' ? `已写入 ${(data.applied?.length ?? 0) + (data.unverified?.length ?? 0)} 本，${skipped.length} 本未写入` : '没有写入任何书') : null,
      done && data.unverified?.length ? h('div', { className: 'dcw-hint' }, `${data.unverified.length} 本写入后读回的值与卡片不一致，请在书库里核对。`) : null,
      done && skipped.length ? h('ul', { className: 'dcw-issues' }, ...skipped.slice(0, 10).map(s => h('li', { key: s.id },
        h('span', null, `#${s.id} ${byId.get(s.id)?.title ?? ''}`), h('span', { className: 'dcw-muted' }, SKIP_REASONS[s.reason] || s.reason)))) : null,
      message ? h('div', { className: 'dcw-error', role: 'alert' }, message) : null,
      !current || current.phase === 'failed' ? h('div', { className: 'dcw-footer' },
        h(Button, { primary: true, disabled: pending, onClick: () => run('apply') }, pending ? '正在写入…' : current ? '重试' : `应用 ${details.books.length} 项修正`),
        h(Button, { disabled: pending, onClick: () => run('dismiss') }, '暂不需要')) : null);
  }

  const ENTRY = 'calibre-content-server';
  const LISTS = [
    ['languages', '允许的语言', '语言代码，如 zho、chi、eng、jpn；书的语言命中任一项即视为允许'],
    ['spamKeywords', '推广关键词', '作者、出版社或标签含这些词时判为推广信息'],
    ['spamNames', '垃圾作者/出版社名', '不区分大小写'],
    ['badPublishers', '低质出版社', '出版社完全等于这些名称时判为低质'],
    ['sourceSiteTags', '来源站标签', '这些标签会被建议删除'],
    ['adultTags', '成人内容标签', '不区分大小写'],
    ['japanesePublishers', '日系出版社关键词', ''],
    ['japaneseAuthors', '日系作者', ''],
  ];

  const RESET = Symbol('reset');
  const DEFAULT_LEVEL = Object.fromEntries(RULES.map(({ id, level }) => [id, level]));

  function validate(values) {
    const errors = {};
    if (values.baseUrl) {
      try {
        const url = new URL(values.baseUrl);
        if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) errors.baseUrl = '只接受不带账号和查询参数的 http(s) 地址';
      } catch { errors.baseUrl = '地址格式不正确'; }
    }
    if (!LIBRARY.test(values.libraryId || '')) errors.libraryId = '书库编号只能包含字母、数字、下划线、点和短横线';
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(values.passwordRef || '')) errors.passwordRef = '凭据名只能包含字母、数字和下划线';
    return errors;
  }


  function SettingsPage({ configForms, credentials }) {
    const form = useMemo(() => configForms?.get(ENTRY), [configForms]);
    if (!form || !credentials) return h('div', { className: 'dcw-hint' }, '当前 DSH 没有提供插件设置服务。');
    return h(SettingsForm, { form, credentials });
  }

  function SettingsForm({ form, credentials }) {
    // Form methods read `this`; call them on the form.
    const snapshot = useSyncExternalStore(useMemo(() => (listener) => form.subscribe(listener), [form]), () => form.getSnapshot());
    const saved = snapshot.value ?? {};
    const [draft, setDraft] = useState({});
    const [password, setPassword] = useState('');
    const [state, setState] = useState({ saving: false, failed: false, message: '' });
    const [credential, setCredential] = useState(null);
    const [test, setTest] = useState(null);
    const savedRules = saved.rules ?? {};

    const get = (path) => path in draft ? (draft[path] === RESET ? undefined : draft[path]) : path.split('.').reduce((v, k) => v?.[k], saved);
    const stage = (path, value) => setDraft(d => ({ ...d, [path]: value }));
    const values = {
      baseUrl: get('baseUrl') ?? '', libraryId: get('libraryId') ?? 'library', username: get('username') ?? '',
      passwordRef: get('passwordRef') ?? 'CALIBRE_PASSWORD', allowWrites: get('allowWrites') === true,
      catalogLookup: get('catalogLookup') !== false, allowDeletes: get('allowDeletes') === true,
      allowPlainBasic: get('allowPlainBasic') === true,
    };
    const errors = validate(values);
    const invalid = Object.keys(errors).length > 0;
    const dirty = Object.keys(draft).length > 0 || password !== '';
    const writable = snapshot.writable !== false;

    useEffect(() => {
      let live = true;
      credentials.describe([values.passwordRef]).then(r => { if (live && r?.ok) setCredential(r.value?.[values.passwordRef] ?? null); }, () => {});
      return () => { live = false; };
    }, [values.passwordRef, state.saving]);

    async function save() {
      setState({ saving: true, failed: false, message: '' });
      try {
        const ops = [];
        // A rules reset clears the whole section before any later rule edit.
        const entries = Object.entries(draft).sort(([a], [b]) => (a === 'rules' ? -1 : b === 'rules' ? 1 : 0));
        for (const [path, value] of entries) {
          const segments = path.split('.');
          if (value === RESET) ops.push({ op: 'unset', path: segments });
          else if (path.startsWith('rules.') && path !== 'rules.levels' && typeof value === 'string') ops.push({ op: 'set', path: segments, value: splitList(value) });
          else ops.push({ op: 'set', path: segments, value });
        }
        if (ops.length && !await form.mutate(ops, snapshot.revision)) throw new Error('设置没有保存，可能已在别处修改，请重新打开本页');
        if (password) {
          const written = await credentials.set(values.passwordRef, password);
          if (written && written.ok === false) throw new Error('密码没有保存');
          setPassword('');
        }
        setDraft({});
        setState({ saving: false, failed: false, message: '已保存' });
      } catch (error) {
        setState({ saving: false, failed: true, message: error.message || '保存失败' });
      }
    }

    async function runTest() {
      setTest({ pending: true });
      try { setTest({ result: await api('libraries') }); } catch (error) { setTest({ error: statusText(error.code) || error.message }); }
    }

    const text = (path, label, { hint, placeholder, type = 'text', error } = {}) => h('div', { className: 'dcw-field' },
      h('label', { htmlFor: 'dcw-' + path }, label),
      h('input', { id: 'dcw-' + path, type, value: values[path] ?? '', placeholder, disabled: !writable, 'aria-invalid': !!error,
        'aria-describedby': error || hint ? 'dcw-hint-' + path : undefined,
        onChange: e => stage(path, e.target.value) }),
      (error || hint) ? h('span', { id: 'dcw-hint-' + path, className: error ? 'dcw-hint dcw-error' : 'dcw-hint', role: error ? 'alert' : undefined }, error || hint) : null);

    const toggle = (path, label, hint) => h('div', { className: 'dcw-switchrow' },
      h('div', { className: 'dcw-main' }, h('span', null, label), h('span', { className: 'dcw-hint', id: 'dcw-hint-' + path }, hint)),
      P.Switch ? h(P.Switch, { checked: values[path], label, disabled: !writable, onChange: next => stage(path, next) })
        : h('input', { type: 'checkbox', checked: values[path], disabled: !writable, 'aria-label': label,
          'aria-describedby': 'dcw-hint-' + path, onChange: e => stage(path, e.target.checked) }));

    const libraries = test?.result?.libraries ? Object.entries(test.result.libraries) : [];
    const libraryField = {
      id: 'dcw-libraryId', value: values.libraryId, disabled: !writable, onChange: e => stage('libraryId', e.target.value),
      'aria-invalid': !!errors.libraryId, 'aria-describedby': errors.libraryId ? 'dcw-library-error' : undefined,
    };
    const rulesReset = draft.rules === RESET;
    const currentLevels = 'rules.levels' in draft ? draft['rules.levels'] : rulesReset ? {} : (savedRules.levels ?? {});
    const setLevel = (id, value) => {
      const next = { ...currentLevels };
      if (value === DEFAULT_LEVEL[id]) delete next[id]; else next[id] = value;
      stage('rules.levels', next);
    };
    const listText = (key) => {
      const path = 'rules.' + key;
      if (path in draft) return draft[path];
      return rulesReset ? '' : (savedRules[key] ?? []).join('\n');
    };

    return h('div', { className: 'dcw-settings' },
      !writable ? h('div', { className: 'dcw-hint' }, '当前配置为只读，不能在这里修改。') : null,
      snapshot.status === 'unavailable' ? h('div', { className: 'dcw-hint' }, 'Host 没有提供 calibre-content-server 的配置，请确认插件已启用。') : null,
      h('section', { className: 'dcw-section' }, h('h3', null, '连接'),
        text('baseUrl', 'Calibre 地址', { placeholder: 'http://192.168.1.10:8080/', error: errors.baseUrl }),
        text('username', '用户名', { hint: '匿名访问的服务器留空' }),
        P.SettingsSecretField
          ? h(P.SettingsSecretField, { id: 'dcw-password', label: '密码', hint: `保存在 DSH 凭据里（${values.passwordRef}），不写入配置文件。留空保持不变。`,
            text: password, disabled: !writable, onEdit: setPassword, configured: credential?.configured === true, stateLabel: credential?.configured ? '已设置' : '未设置' })
          : h('div', { className: 'dcw-field' }, h('label', { htmlFor: 'dcw-password' }, '密码'),
            h('input', { id: 'dcw-password', type: 'password', disabled: !writable, autoComplete: 'new-password', value: password, onChange: e => setPassword(e.target.value) }),
            h('span', { className: 'dcw-hint' }, `${credential?.configured ? '已设置' : '未设置'} · 保存在 DSH 凭据里（${values.passwordRef}）。留空保持不变。`)),
        toggle('allowPlainBasic', '允许明文 HTTP 上的 Basic 登录',
          '仅用于要求 Basic 登录的远程 HTTP 服务器。密码可能被同一网络中的人截获。使用 Tailscale、WireGuard 等加密通道可降低风险。Calibre 默认使用 Digest，通常无需开启。'),
        h('div', { className: 'dcw-field' }, h('label', { htmlFor: 'dcw-libraryId' }, '书库'),
          libraries.length
            ? h('select', libraryField,
              ...libraries.map(([id, name]) => h('option', { key: id, value: id }, `${name}（${id}）`)))
            : h('input', libraryField),
          errors.libraryId ? h('span', { id: 'dcw-library-error', className: 'dcw-hint dcw-error', role: 'alert' }, errors.libraryId)
            : libraries.length ? null : h('span', { className: 'dcw-hint' }, '测试连接后可以从列表里选'),
        ),
        h('div', { className: 'dcw-footer' },
          h(Button, { onClick: runTest, disabled: test?.pending }, test?.pending ? '正在测试…' : '测试已保存的连接'),
          test?.result ? h('span', { className: 'dcw-secondary', role: 'status' }, `已连接 · ${libraries.length} 个书库 · ${test.result.status?.account === 'password' ? '账号登录' : '匿名访问'}`) : null,
          test?.error ? h('span', { className: 'dcw-error', role: 'alert' }, test.error) : null)),
      h('section', { className: 'dcw-section' }, h('h3', null, '书库权限与外部查询'),
        toggle('allowWrites', '允许写回 Calibre',
          '审查后可在确认卡片中应用修正。写入前会逐本核对，需要有写权限的账号。匿名访问需用 --trusted-ips 放行 DSH 主机的 IP，同机也可用 --enable-local-write。'),
        toggle('allowDeletes', '允许删除书籍',
          '仅在详情页或 AI 处置卡片中确认后，书籍才会移到 Calibre 回收站。可在桌面版恢复，默认保留 14 天。关闭后两处均无法删除。'),
        toggle('catalogLookup', '允许查询豆瓣',
          '补全元数据时，AI 会将 ISBN 或书名、作者发送到 douban.com 查找候选。关闭后只使用书籍文件和书库信息。')),
      h('section', { className: 'dcw-section' }, h('h3', null, '检查规则'),
        h('span', { className: 'dcw-hint' }, '默认与 CalibreMate 一致；最后三条（丛书、套装、期刊）是插件补充的规则。可以调整每条规则的处置等级或关闭它。'),
        h('div', { className: 'dcw-rules' }, ...RULES.map(({ id, level: defaultLevel }) => {
          const level = currentLevels[id] ?? defaultLevel;
          return h('div', { key: id, className: 'dcw-rule', 'data-custom': level !== defaultLevel || undefined },
            h('label', { htmlFor: 'dcw-rule-' + id }, RULE_LABEL[id],
              level !== defaultLevel ? h('span', { className: 'dcw-hint' }, `默认${VERDICTS[defaultLevel]?.label ?? '关闭'}`) : null),
            h('select', { id: 'dcw-rule-' + id, className: 'dcw-select', disabled: !writable, value: level, onChange: e => setLevel(id, e.target.value) },
              ...['delete', 'fix', 'review', 'off'].map(v => h('option', { key: v, value: v }, (v === 'off' ? '关闭' : VERDICTS[v].label) + (v === defaultLevel && v !== level ? '（默认）' : '')))));
        })),
        h('h3', null, '规则词表'),
        h('span', { className: 'dcw-hint' }, '每行一项，也可以用逗号分隔。'),
        h('div', { className: 'dcw-wordlists' }, ...LISTS.map(([key, label, hint]) => h('div', { key, className: 'dcw-field' },
          h('label', { htmlFor: 'dcw-list-' + key }, label),
          h('textarea', { id: 'dcw-list-' + key, value: listText(key), disabled: !writable, onChange: e => stage('rules.' + key, e.target.value) }),
          hint ? h('span', { className: 'dcw-hint' }, hint) : null))),
        h('div', { className: 'dcw-footer' },
          h(Button, { disabled: !writable, onClick: () => setDraft(d => ({ ...Object.fromEntries(Object.entries(d).filter(([k]) => !k.startsWith('rules.'))), rules: RESET })) }, '恢复默认规则'),
          rulesReset ? h('span', { className: 'dcw-hint' }, '保存后所有规则和词表恢复为 CalibreMate 默认值') : null)),
      h('div', { className: 'dcw-footer' },
        h(Button, { primary: true, disabled: !dirty || invalid || state.saving || !writable, onClick: save }, state.saving ? '正在保存…' : '保存'),
        dirty ? h(Button, { disabled: state.saving, onClick: () => { setDraft({}); setPassword(''); } }, '放弃修改') : null,
        state.message ? h('span', { className: state.failed ? 'dcw-error' : 'dcw-secondary', role: 'status' }, state.message) : null));
  }

  const SORT_LABELS = { timestamp: '添加日期', sort: '书名', author_sort: '作者', pubdate: '出版日期', rating: '评分', series: '丛书',
    publisher: '出版方', last_modified: '修改日期', tags: '标签', languages: '语言', size: '文件大小', id: '编号', title: '书名', authors: '作者' };
  const SORT_ORDER = Object.keys(SORT_LABELS);

  function useSelection(page) {
    const selected = page?.view.selected ?? [];
    const set = useMemo(() => new Set(selected), [selected.join(',')]);
    const last = useRef(null);
    function toggle(book, event) {
      const ids = page.books.filter(b => !b.missing).map(b => b.id);
      const index = ids.indexOf(book.id);
      if (event?.shiftKey && last.current !== null && ids.includes(last.current)) {
        const from = ids.indexOf(last.current);
        const range = ids.slice(Math.min(from, index), Math.max(from, index) + 1);
        void library.navigate('select', 'add:' + range.join(','));
      } else {
        void library.navigate('select', (set.has(book.id) ? 'remove:' : 'add:') + book.id);
      }
      last.current = book.id;
    }
    return { set, count: selected.length, toggle };
  }

  function CheckBox({ checked, label, onChange }) {
    return h('label', { className: 'dcl-check', title: label, onClick: e => e.stopPropagation() },
      h('input', { type: 'checkbox', checked, 'aria-label': label, onChange: () => {}, onClick: e => onChange(e) }));
  }

  function BookTile({ book, libraryId, selection }) {
    const problem = book.verdict && book.verdict !== 'ok';
    const checked = selection.set.has(book.id);
    return h('div', { className: 'dcl-tile', 'data-selected': checked || undefined, 'data-selecting': selection.count > 0 || undefined },
      h('button', {
        type: 'button', className: 'dcl-tile-open', onClick: () => library.navigate('detail', book.id),
        title: [book.title, book.authors?.join('、')].filter(Boolean).join(' · '),
      },
        h(BookCover, { libraryId, book, badge: problem ? h(Verdict, { verdict: book.verdict }) : null,
          corner: book.series && book.seriesIndex ? `#${book.seriesIndex}` : null }),
        h('span', { className: 'dcl-tile-text' },
          h('span', { className: 'dcl-tile-title' }, book.title || `#${book.id}`),
          h('span', { className: 'dcl-tile-sub' }, book.authors?.join('、') || '\u00a0'))),
      h(CheckBox, { checked, label: `选择《${book.title || book.id}》`, onChange: e => selection.toggle(book, e) }));
  }

  function SkeletonGrid() {
    return h('div', { className: 'dcl-grid', 'aria-hidden': true }, ...Array.from({ length: 12 }, (_, i) =>
      h('div', { key: i, className: 'dcl-tile dcl-skeleton' }, h('span', { className: 'dcl-cover' }), h('span', { className: 'dcl-skel-line' }), h('span', { className: 'dcl-skel-line dcl-skel-short' }))));
  }

  const LIST_COLUMNS = [['title', '书名', 'sort'], ['authors', '作者', 'author_sort'], ['series', '丛书', 'series'],
    ['publisher', '出版方', 'publisher'], ['year', '出版年', 'pubdate'], ['rating', '评分', 'rating'], ['quality', '结论', null]];

  function BookTable({ page, selection, busy }) {
    const sortable = new Set(page.sorts.map(s => s.field));
    const [field, order] = page.view.sort.split('.');
    const ids = page.books.filter(b => !b.missing).map(b => b.id);
    const all = ids.length > 0 && ids.every(id => selection.set.has(id));
    const headerSort = (sortField) => () => library.navigate('sort', `${sortField}.${field === sortField && order === 'asc' ? 'desc' : 'asc'}`);
    const cell = (key, props, ...children) => h('td', { 'data-col': key, ...props }, ...children);
    return h('table', { className: 'dcl-table' },
      h('colgroup', null, h('col', { 'data-col': 'check' }), h('col', { 'data-col': 'cover' }), ...LIST_COLUMNS.map(([key]) => h('col', { key, 'data-col': key }))),
      h('thead', null, h('tr', null,
        h('th', { 'data-col': 'check' }, h('input', { type: 'checkbox', checked: all, 'aria-label': '选择本页全部',
          onChange: () => library.navigate('select', (all ? 'remove:' : 'add:') + ids.join(',')) })),
        h('th', { 'data-col': 'cover' }),
        ...LIST_COLUMNS.map(([key, label, sortField]) => h('th', { key, scope: 'col', 'data-col': key,
          'aria-sort': field === sortField ? (order === 'asc' ? 'ascending' : 'descending') : undefined },
          sortField && sortable.has(sortField)
            ? h('button', { type: 'button', className: 'dcl-th-sort', disabled: busy, onClick: headerSort(sortField) },
              label, field === sortField ? (order === 'asc' ? ' ↑' : ' ↓') : '')
            : key === 'quality' ? h('span', { className: 'dcl-score' }, label, h('span', null, '质量分')) : label)))),
      h('tbody', null, ...page.books.filter(b => !b.missing).map(book => h('tr', { key: book.id, 'data-selected': selection.set.has(book.id) || undefined },
        cell('check', null, h('input', { type: 'checkbox', checked: selection.set.has(book.id), 'aria-label': `选择《${book.title}》`,
          onChange: () => {}, onClick: e => selection.toggle(book, e) })),
        cell('cover', null, h(BookCover, { libraryId: page.view.libraryId, book, display: 26 })),
        cell('title', { title: book.title }, h('button', { type: 'button', className: 'dcl-link-strong', onClick: () => library.navigate('detail', book.id) }, book.title || `#${book.id}`),
          h('span', { className: 'dcl-tile-sub' }, book.authors?.join('、'))),
        cell('authors', { className: 'dcw-secondary', title: book.authors?.join('、') }, book.authors?.join('、')),
        cell('series', { className: 'dcw-secondary' }, book.series ? `${book.series}${book.seriesIndex ? ` #${book.seriesIndex}` : ''}` : ''),
        cell('publisher', { className: 'dcw-secondary', title: book.publisher }, book.publisher),
        cell('year', { className: 'dcw-secondary' }, book.year && book.year >= 1000 ? book.year : ''),
        cell('rating', null, book.rating ? h('span', { className: 'dcl-stars', role: 'img', 'aria-label': `${book.rating} 星` }, stars(book.rating)) : null),
        cell('quality', null, h('span', { className: 'dcl-score' },
          h(Verdict, { verdict: book.verdict }), h('strong', null, book.score ?? '–')))))));
  }

  function Pager({ view, total, shown, sizes, busy }) {
    const pages = Math.max(1, Math.ceil(total / view.num));
    const [text, setText] = useState(String(view.pageNumber));
    useEffect(() => setText(String(view.pageNumber)), [view.pageNumber]);
    const go = (event) => { event.preventDefault(); const n = Number(text); if (n >= 1 && n <= pages && n !== view.pageNumber) void library.navigate('page', n); else setText(String(view.pageNumber)); };
    const first = total ? view.offset + 1 : 0;
    const last = Math.min(total, view.offset + shown);
    return h('nav', { className: 'dcl-pager', 'aria-label': '翻页' },
      h('span', { className: 'dcl-pager-info' }, total ? `${first}–${last} / ${total} 本` : ''),
      h(Dropdown, { label: '每页数量', value: String(view.num), disabled: busy, align: 'end', format: o => `每页 ${o?.label ?? ''}`,
        options: (sizes ?? [24, 48, 96]).map(n => ({ value: String(n), label: String(n) })), onChange: v => library.navigate('size', v) }),
      pages > 1 ? h(Fragment, null,
        h('button', { type: 'button', className: 'dcl-icon', disabled: busy || view.pageNumber <= 1, 'aria-label': '上一页', title: '上一页', onClick: () => library.navigate('previous') }, h(Chevron, { dir: 'Left', size: 14 })),
        h('form', { className: 'dcl-page-jump', onSubmit: go },
          h('input', { type: 'number', min: 1, max: pages, value: text, style: { width: `calc(${String(pages).length}ch + 16px)` }, 'aria-label': `页码，共 ${pages} 页`, onChange: e => setText(e.target.value), onBlur: go }),
          h('span', null, `/ ${pages}`)),
        h('button', { type: 'button', className: 'dcl-icon', disabled: busy || view.pageNumber >= pages, 'aria-label': '下一页', title: '下一页', onClick: () => library.navigate('next') }, h(Chevron, { dir: 'Right', size: 14 }))) : null);
  }

  function SearchBox({ view, busy }) {
    const [text, setText] = useState(view?.query ?? '');
    const [groups, setGroups] = useState([]);
    const [open, setOpen] = useState(false);
    const [active, setActive] = useState(-1);
    const last = useRef(view?.query ?? '');
    useEffect(() => { if (view && view.query !== last.current) { last.current = view.query; setText(view.query); } }, [view?.query]);
    useEffect(() => {
      const q = text.trim();
      if (!q || q.includes(':') || q === view?.query) { setGroups([]); return undefined; }
      const abort = new AbortController();
      const timer = setTimeout(() => api('suggest?q=' + encodeURIComponent(q), abort.signal).then(r => { setGroups(r.groups); setActive(-1); }, () => {}), 220);
      return () => { clearTimeout(timer); abort.abort(); };
    }, [text]);
    const flat = groups.flatMap(g => g.items.map(name => ({ field: g.field, label: g.label, name })));
    const run = (query) => { setOpen(false); setActive(-1); setGroups([]); void library.navigate('search', query); };
    const choose = (item) => { const q = `${item.field}:${quoteSearch(item.name)}`; setText(q); run(q); };
    function onKeyDown(event) {
      if (!open || !flat.length || event.nativeEvent.isComposing) return;
      if (event.key === 'ArrowDown') { event.preventDefault(); setActive(i => (i + 1) % flat.length); }
      else if (event.key === 'ArrowUp') { event.preventDefault(); setActive(i => (i <= 0 ? flat.length : i) - 1); }
      else if (event.key === 'Escape') setOpen(false);
      else if (event.key === 'Enter' && flat[active]) { event.preventDefault(); choose(flat[active]); }
    }
    useEffect(() => {
      if (open && active >= 0) document.getElementById('dcl-option-' + active)?.scrollIntoView({ block: 'nearest' });
    }, [open, active]);
    let index = -1;
    return h('form', { className: 'dcl-search', role: 'search', onSubmit: e => { e.preventDefault(); run(text); } },
      svg(16, h('circle', { cx: 11, cy: 11, r: 7 }), h('path', { d: 'M20 20l-3.5-3.5' })),
      h('input', { type: 'search', value: text, disabled: busy, 'aria-label': '搜索书库', autoComplete: 'off',
        role: 'combobox', 'aria-autocomplete': 'list', 'aria-expanded': open && flat.length > 0,
        'aria-controls': open && flat.length ? 'dcl-suggest' : undefined,
        'aria-activedescendant': open && flat[active] ? 'dcl-option-' + active : undefined,
        placeholder: '搜索书库', title: '搜索书名、作者或标签，支持 Calibre 语法，如 tags:科幻',
        onChange: e => { setText(e.target.value); setOpen(true); }, onFocus: () => setOpen(true), onBlur: () => setTimeout(() => setOpen(false), 150), onKeyDown }),
      text ? h('button', { type: 'button', className: 'dcl-clear', 'aria-label': '清除搜索', onClick: () => { setText(''); run(''); } }, '×') : null,
      open && flat.length ? h('div', { id: 'dcl-suggest', className: 'dcl-suggest', role: 'listbox' }, ...groups.map(g => h(Fragment, { key: g.field },
        h('div', { className: 'dcl-suggest-group' }, g.label),
        ...g.items.map(name => {
          index++;
          const i = index;
          return h('button', { key: g.field + name, id: 'dcl-option-' + i, tabIndex: -1, type: 'button', role: 'option', 'aria-selected': i === active, className: 'dcl-suggest-item',
            onMouseDown: e => e.preventDefault(), onClick: () => choose({ field: g.field, name }) }, name);
        })))) : null);
  }

  function Toolbar({ s, libraries, overlay, shown }) {
    const { view, page, busy } = s;
    const { mode, drawer } = useStore(ui);
    const options = Object.entries(libraries ?? {});
    const [field, order] = (view?.sort ?? 'timestamp.desc').split('.');
    const sorts = page?.sorts ?? [];
    const rank = (f) => { const i = SORT_ORDER.indexOf(f); return i < 0 ? SORT_ORDER.length : i; };
    const sortOptions = (sorts.some(o => o.field === field) ? sorts : [{ field, label: field }, ...sorts])
      .map(o => ({ value: o.field, label: SORT_LABELS[o.field] ?? o.label })).sort((x, y) => rank(x.value) - rank(y.value));
    return h('div', { className: 'dcl-toolbar', 'data-detail': page?.detail ? '' : undefined },
      h('button', { type: 'button', className: 'dcl-icon', 'aria-pressed': shown, title: shown ? '收起分类' : '展开分类', 'aria-label': '分类',
        onClick: () => overlay ? ui.set({ drawer: !drawer }) : setUi({ sidebar: !shown }) },
        h(Icon, { name: 'PanelLeft', size: 16, fallback: svg(16, h('rect', { x: 4, y: 5, width: 16, height: 14, rx: 2 }), h('path', { d: 'M10 5v14' })) })),
      h('div', { className: 'dcl-tools dcl-locations' },
        options.length > 1 ? h(Dropdown, { label: '书库', value: view?.libraryId ?? '', disabled: busy,
          options: options.map(([id, name]) => ({ value: id, label: name })), onChange: v => library.navigate('library', v) }) : null,
        page?.virtualLibraries?.length ? h(Dropdown, { label: '虚拟书库', value: view?.vl ?? '', disabled: busy,
          options: [{ value: '', label: '整个书库' }, ...page.virtualLibraries.map(name => ({ value: name, label: name }))], onChange: v => library.navigate('vl', v) }) : null),
      h(SearchBox, { view, busy }),
      h('div', { className: 'dcl-tools dcl-sort' },
        h(Dropdown, { label: '排序', value: field, disabled: busy || !sorts.length, align: 'end', options: sortOptions,
          onChange: v => library.navigate('sort', `${v}.${order}`) }),
        h('button', { type: 'button', className: 'dcl-icon', disabled: busy, title: order === 'asc' ? '升序' : '降序', 'aria-label': order === 'asc' ? '升序，点击改为降序' : '降序，点击改为升序',
          onClick: () => library.navigate('sort', `${field}.${order === 'asc' ? 'desc' : 'asc'}`) },
          svg(16, h('path', { d: order === 'asc' ? 'M12 19V5M7 10l5-5 5 5' : 'M12 5v14M7 14l5 5 5-5' })))),
      h('span', { className: 'dcl-segment', role: 'group', 'aria-label': '视图' },
        h('button', { type: 'button', 'aria-pressed': mode === 'grid', title: '网格', 'aria-label': '网格视图', onClick: () => setUi({ mode: 'grid' }) },
          svg(16, h('rect', { x: 4, y: 4, width: 7, height: 7, rx: 1.5 }), h('rect', { x: 13, y: 4, width: 7, height: 7, rx: 1.5 }), h('rect', { x: 4, y: 13, width: 7, height: 7, rx: 1.5 }), h('rect', { x: 13, y: 13, width: 7, height: 7, rx: 1.5 }))),
        h('button', { type: 'button', 'aria-pressed': mode === 'list', title: '列表', 'aria-label': '列表视图', onClick: () => setUi({ mode: 'list' }) },
          h(Icon, { name: 'FlatList', size: 16, fallback: svg(16, h('path', { d: 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01' })) }))));
  }

  function FilterBar({ s, onAsk, compact }) {
    const { view, page, busy } = s;
    if (!page) return null;
    return h('div', { className: 'dcl-filters' },
      compact ? h(Dropdown, { label: '按审查结论筛选', value: view.filter, disabled: busy,
        options: page.filters.map(value => ({ value, label: value ? FILTER_LABELS[value] : '全部结论' })),
        onChange: value => library.navigate('filter', value) })
      : h('span', { className: 'dcl-filter-options', role: 'group', 'aria-label': '按审查结论筛选' }, ...page.filters.map(f =>
        h('button', { key: f || 'all', type: 'button', className: 'dcl-filter', 'aria-pressed': view.filter === f, disabled: busy,
          'data-verdict': f || undefined, onClick: () => library.navigate('filter', f) }, FILTER_LABELS[f] ?? f))),
      view.filter && page.filterInfo?.limited ? h('span', { className: 'dcw-hint' }, `只检查了前 ${page.filterInfo.scanned} 本（共 ${page.filterInfo.total} 本）`) : null,
      h('button', { type: 'button', className: 'dcl-ask', onClick: () => onAsk(view.filter
        ? `审查书库面板当前页的书（筛选：${FILTER_LABELS[view.filter]}），按待删除、待修正、待复核分组说明原因，并给出修正建议。`
        : '审查书库面板当前页的书，按待删除、待修正、待复核分组说明原因，并给出修正建议。') }, h(SparkleIcon, { size: 15 }), '让 AI 审查本页'));
  }

  function SelectionBar({ page, selection, onAsk }) {
    if (!selection.count) return null;
    const ids = page.books.filter(b => !b.missing).map(b => b.id);
    const allOnPage = ids.every(id => selection.set.has(id));
    return h('div', { className: 'dcl-selection', role: 'region', 'aria-label': '已选书籍' },
      h('strong', null, `已选 ${selection.count} 本`),
      h(Button, { size: 'sm', icon: h(SparkleIcon, { size: 13 }), onClick: () => onAsk(`审查我在书库里选中的 ${selection.count} 本书，按待删除、待修正、待复核分组说明原因，并给出修正建议。`) }, '让 AI 审查'),
      h(Button, { size: 'sm', onClick: () => onAsk(`为我在书库里选中的 ${selection.count} 本书给出处置建议：每本建议删除、修改或保留并说明理由，用处置卡片让我决定。拿不准的先问我。`) }, '让 AI 给出处置建议'),
      h('span', { className: 'dcl-spacer' }),
      !allOnPage ? h(Button, { size: 'sm', ghost: true, onClick: () => library.navigate('select', 'add:' + ids.join(',')) }, '全选本页') : null,
      h(Button, { size: 'sm', ghost: true, onClick: () => library.navigate('select', 'clear') }, '清除选择'));
  }

  const CATEGORY_HIDDEN = new Set(['news', 'identifiers', 'formats']);
  const CATEGORY_LABELS = { authors: '作者', tags: '标签', series: '丛书', publisher: '出版方', languages: '语言', rating: '评分', search: '已存搜索' };
  const categoryLabel = (c) => CATEGORY_LABELS[c.field] ?? c.name;
  const SUGGESTABLE = new Set(['authors', 'tags', 'series', 'publisher']);

  function CategorySection({ category, query, open, onToggle, onPick }) {
    const [state, setState] = useState({ items: [], total: 0, loading: false, error: null });
    const [sort, setSort] = useState('popularity');
    const [filter, setFilter] = useState('');
    const [matches, setMatches] = useState(null);
    const load = (offset, replace) => {
      setState(st => ({ ...st, loading: true, error: null }));
      api(`category?key=${category.key}&offset=${offset}&num=${offset ? 100 : 30}&sort=${sort}`).then(
        r => setState(st => ({ items: replace ? r.items : [...st.items, ...r.items], total: r.total, loading: false, error: null })),
        error => setState(st => ({ ...st, loading: false, error })));
    };
    useEffect(() => { if (open) load(0, true); }, [open, sort]);
    useEffect(() => {
      const q = filter.trim();
      if (!q) { setMatches(null); return undefined; }
      const abort = new AbortController();
      const timer = setTimeout(() => api('suggest?q=' + encodeURIComponent(q), abort.signal).then(
        r => setMatches(r.groups.find(g => g.field === category.field)?.items ?? []), () => setMatches([])), 220);
      return () => { clearTimeout(timer); abort.abort(); };
    }, [filter]);
    const items = matches ? matches.map(name => ({ name })) : state.items;
    return h('section', { className: 'dcl-cat' },
      h('button', { type: 'button', className: 'dcl-cat-head', 'aria-expanded': open, onClick: onToggle },
        svg(12, h('path', { d: open ? 'M6 9l6 6 6-6' : 'M9 6l6 6-6 6' })), h('span', null, categoryLabel(category)),
        open && state.total ? h('span', { className: 'dcw-muted' }, state.total) : null),
      open ? h('div', { className: 'dcl-cat-body' },
        SUGGESTABLE.has(category.field) || state.total > 30 ? h('div', { className: 'dcl-cat-tools' },
          SUGGESTABLE.has(category.field) ? h('input', { type: 'search', value: filter, placeholder: '筛选', 'aria-label': `筛选${categoryLabel(category)}`, onChange: e => setFilter(e.target.value) }) : null,
          !matches ? h('button', { type: 'button', className: 'dcl-cat-sort', title: sort === 'popularity' ? '按数量排序，点击改为按名称' : '按名称排序，点击改为按数量',
            onClick: () => setSort(sort === 'popularity' ? 'name' : 'popularity') }, sort === 'popularity' ? '按数量' : '按名称') : null) : null,
        state.error ? h('div', { className: 'dcw-hint dcw-error' }, statusText(state.error.code)) : null,
        h('ul', { className: 'dcl-cat-items' }, ...items.map(item => {
          const q = categoryQuery(category.field, item.name);
          const shown = category.field === 'languages' ? languageName(item.name) : item.name;
          return q ? h('li', { key: item.name }, h('button', { type: 'button', className: 'dcl-cat-item', 'aria-current': query === q || undefined,
            onClick: () => { onPick?.(); void library.navigate('search', query === q ? '' : q); }, title: item.name },
            h('span', { className: 'dcw-ellipsis' }, shown), item.count ? h('span', { className: 'dcw-muted' }, item.count) : null)) : null;
        })),
        !matches && state.items.length < state.total ? h('button', { type: 'button', className: 'dcl-cat-more', disabled: state.loading,
          onClick: () => load(state.items.length, false) }, state.loading ? '加载中…' : `更多（还有 ${state.total - state.items.length}）`) : null,
        matches && matches.length === 0 ? h('div', { className: 'dcw-hint' }, '没有匹配') : null) : null);
  }

  function CategorySidebar({ page, overlay }) {
    const [open, setOpen] = useState(() => stored('categories', ['tags']));
    const toggle = ({ key, field }) => setOpen(list => {
      const next = list.includes(key) || list.includes(field) ? list.filter(k => k !== key && k !== field) : [...list, key];
      store('categories', next);
      return next;
    });
    const query = page.view.query;
    // As an overlay over the books, picking a category closes it.
    const onPick = overlay ? () => ui.set({ drawer: false }) : undefined;
    return h(Fragment, null,
      overlay ? h('div', { className: 'dcl-backdrop', 'aria-hidden': true, onClick: () => ui.set({ drawer: false }) }) : null,
      h('aside', { className: 'dcl-sidebar', 'data-overlay': overlay || undefined, 'aria-label': '分类',
        onKeyDown: overlay ? (e) => { if (e.key === 'Escape') ui.set({ drawer: false }); } : undefined },
        h('button', { type: 'button', className: 'dcl-cat-item dcl-cat-all', 'aria-current': !query || undefined, onClick: () => { onPick?.(); void library.navigate('search', ''); } },
          h(LibraryIcon), h('span', null, '全部书籍')),
        h('button', { type: 'button', className: 'dcl-cat-item dcl-cat-all', onClick: async () => { onPick?.(); await library.navigate('search', ''); await library.navigate('sort', 'timestamp.desc'); } },
          svg(16, h('circle', { cx: 12, cy: 12, r: 9 }), h('path', { d: 'M12 7v5l3 2' })), h('span', null, '最近添加')),
        ...page.categories.filter(c => !CATEGORY_HIDDEN.has(c.field)).map(c => h(CategorySection, {
          key: c.key, category: c, query, open: open.includes(c.key) || open.includes(c.field), onToggle: () => toggle(c), onPick,
        }))));
  }

  const splitAuthors = (text) => text.split('&').map(s => s.trim()).filter(Boolean);

  function formValues(book) {
    return {
      title: book.title ?? '', authors: (book.authors ?? []).join(' & '), tags: (book.tags ?? []).join(', '),
      series: book.series ?? '', series_index: book.seriesIndex ? String(book.seriesIndex) : '',
      publisher: book.publisher ?? '', pubdate: realDate(book.pubdate) ? book.pubdate : '',
      rating: String(Math.round(Number(book.rating) || 0)), languages: (book.languages ?? []).join(', '),
      identifiers: Object.entries(book.identifiers ?? {}).map(([k, v]) => `${k}:${v}`).join('\n'),
      comments: book.comments ?? '',
      ...Object.fromEntries((book.custom ?? []).filter(c => c.editable).map(c => [c.key,
        c.value === null ? '' : Array.isArray(c.value) ? c.value.join(', ') : c.datatype === 'rating' ? String(Math.round(c.value / 2))
          : c.datatype === 'datetime' ? String(c.value).slice(0, 10) : c.datatype === 'bool' ? String(c.value) : String(c.value)])),
    };
  }

  /** Fields whose form value changed, converted to the edit API's values; or `{ key, error }`. */
  function changedFields(book, initial, values) {
    const changes = {};
    for (const [key, value] of Object.entries(values)) {
      if (value === initial[key]) continue;
      switch (key) {
        case 'title': changes.title = value.trim(); if (!changes.title) return { key, error: '书名不能为空' }; break;
        case 'authors': changes.authors = splitAuthors(value); if (!changes.authors.length) return { key, error: '至少要有一位作者' }; break;
        case 'tags': changes.tags = splitList(value); break;
        case 'series': changes.series = value.trim(); break;
        case 'series_index': { const n = value.trim() === '' ? 1 : Number(value); if (!Number.isFinite(n) || n < 0) return { key, error: '丛书序号要是数字' }; changes.series_index = n; break; }
        case 'publisher': changes.publisher = value.trim(); break;
        case 'pubdate': changes.pubdate = value || null; break;
        case 'rating': changes.rating = Number(value) || 0; break;
        case 'languages': { const codes = splitList(value).map(c => c.toLowerCase()); if (!codes.every(c => /^[a-z]{2,3}$/.test(c))) return { key, error: '语言请填语言代码，如 zho、eng' }; changes.languages = codes; break; }
        case 'identifiers': {
          const entries = value.split('\n').map(l => l.trim()).filter(Boolean).map(line => { const i = line.indexOf(':'); return i > 0 ? [line.slice(0, i).trim(), line.slice(i + 1).trim()] : null; });
          if (entries.some(e => !e || !/^[a-z0-9_.-]{1,40}$/i.test(e[0]) || !e[1])) return { key, error: '标识符每行写成 类型:值，如 isbn:9787536692930' };
          changes.identifiers = Object.fromEntries(entries);
          break;
        }
        case 'comments': changes.comments = value; break;
        default: {
          const column = book.custom?.find(c => c.key === key);
          if (!column) break;
          if (value.trim() === '') { changes[key] = null; break; }
          if (column.multiple) changes[key] = splitList(value);
          else if (column.datatype === 'int') { const n = Number(value); if (!Number.isSafeInteger(n)) return { key, error: `${column.name}要是整数` }; changes[key] = n; }
          else if (column.datatype === 'float') { const n = Number(value); if (!Number.isFinite(n)) return { key, error: `${column.name}要是数字` }; changes[key] = n; }
          else if (column.datatype === 'bool') changes[key] = value === 'true';
          else if (column.datatype === 'rating') changes[key] = Number(value) || 0;
          else changes[key] = value;
        }
      }
    }
    return { changes };
  }

  const EDIT_ERRORS = {
    writes_disabled: '写回未开启，到 设置 → Calibre 书库 打开“允许写回 Calibre”。', forbidden: 'Calibre 拒绝写入：账号没有写权限；匿名访问时需要用 --trusted-ips 放行 DSH 所在机器的 IP。',
    book_not_found: '这本书已不存在。', field_not_editable: '有字段不能编辑。', invalid_value: '有字段的值不合法。', no_changes: '没有修改。',
  };

  function EditField({ id, label, hint, error, children }) {
    return h('div', { className: 'dcw-field' }, h('label', { htmlFor: id }, label),
      children, error || hint ? h('span', { id: id + '-hint', className: error ? 'dcw-hint dcw-error' : 'dcw-hint' }, error || hint) : null);
  }

  function EditBook({ book, page, onDone }) {
    const [base, setBase] = useState(book);
    const initial = useMemo(() => formValues(base), [base]);
    const [values, setValues] = useState(initial);
    const [state, setState] = useState({ saving: false, error: '', conflict: null });
    const form = useRef(null);
    useEffect(() => { form.current?.closest('.dcl-scroll')?.scrollTo(0, 0); }, []);
    const set = (key) => (event) => { const v = event.target.value; setValues(vs => ({ ...vs, [key]: v })); };
    const diff = changedFields(base, initial, values);
    const dirty = !diff.error && Object.keys(diff.changes).length > 0;
    async function save(lastModified = base.lastModified) {
      if (diff.error) { setState(s => ({ ...s, error: diff.error })); return; }
      setState({ saving: true, error: '', conflict: null });
      try {
        const { ok, body } = await submit('edit', { libraryId: page.view.libraryId, bookId: base.id, lastModified, changes: diff.changes });
        if (ok) { await library.reload(); onDone(); return; }
        if (body.status === 'conflict') { setState({ saving: false, error: '', conflict: body.book }); return; }
        const field = body.field ? `（${body.field}）` : '';
        setState({ saving: false, error: (EDIT_ERRORS[body.error] || statusText(body.error) || '保存失败') + field, conflict: null });
      } catch { setState({ saving: false, error: '保存失败，请检查连接后重试', conflict: null }); }
    }
    const text = (key, label, opts = {}) => {
      const id = 'dce-' + key;
      const error = diff.key === key ? diff.error : null;
      return h(EditField, { id, label, hint: opts.hint, error },
        h(opts.multiline ? 'textarea' : 'input', { id, 'aria-invalid': !!error, 'aria-describedby': error || opts.hint ? id + '-hint' : undefined,
          value: values[key] ?? '', onChange: set(key), disabled: state.saving,
          ...(opts.type ? { type: opts.type } : {}), ...(opts.rows ? { rows: opts.rows } : {}), ...(opts.placeholder ? { placeholder: opts.placeholder } : {}) }));
    };
    const ratingSelect = (key, label) => {
      const current = Number(values[key]) || 0;
      const pick = (n) => setValues(vs => ({ ...vs, [key]: String(n) }));
      return h('div', { className: 'dcw-field' }, h('span', { className: 'dcw-field-label', id: 'dce-' + key }, label),
        h('div', { className: 'dcl-rating', role: 'radiogroup', 'aria-labelledby': 'dce-' + key },
          ...[1, 2, 3, 4, 5].map(n => h('button', { key: n, type: 'button', role: 'radio', 'aria-checked': current === n, 'aria-label': `${n} 星`,
            'data-on': n <= current || undefined, disabled: state.saving, onClick: () => pick(current === n ? 0 : n) }, n <= current ? '★' : '☆')),
          current ? h('button', { type: 'button', className: 'dcl-rating-clear', disabled: state.saving, onClick: () => pick(0) }, '清除') : h('span', { className: 'dcw-hint', style: { marginInlineStart: '8px' } }, '无评分')));
    };
    const custom = (base.custom ?? []).filter(c => c.editable);
    return h('form', { ref: form, className: 'dcl-detail dcl-edit', onSubmit: e => { e.preventDefault(); void save(); } },
      h('div', { className: 'dcl-detail-nav' },
        h(Button, { ghost: true, size: 'sm', disabled: state.saving, icon: h(Chevron, { dir: 'Left', size: 14 }), onClick: onDone }, '返回'),
        h('span', { className: 'dcw-muted' }, `编辑元数据 · #${base.id}`)),
      h('h2', null, base.title || '未命名书籍'),
      state.conflict ? h('div', { className: 'dcl-banner', role: 'alert' },
        h('span', null, '这本书在你编辑时被修改过。'),
        h(Button, { onClick: () => { setBase(state.conflict); setValues(formValues(state.conflict)); setState({ saving: false, error: '', conflict: null }); } }, '载入最新内容（放弃我的修改）'),
        h(Button, { onClick: () => { const latest = state.conflict; setBase(latest); void save(latest.lastModified); } }, '用我的修改覆盖')) : null,
      h('section', { className: 'dcl-edit-grid', 'aria-label': '书目信息' },
        text('title', '书名'),
        text('authors', '作者', { hint: '多位作者用 & 分隔' }),
        text('series', '丛书'),
        text('series_index', '丛书序号', { type: 'number' }),
        text('publisher', '出版方'),
        text('pubdate', '出版日期', { type: 'date' }),
        ratingSelect('rating', '评分'),
        text('languages', '语言', { hint: '语言代码用逗号分隔，如 zho, eng' })),
      h('section', { className: 'dcl-edit-grid' },
        h('h3', null, '分类与标识'),
        text('tags', '标签', { hint: '用逗号分隔' }),
        text('identifiers', '标识符', { multiline: true, rows: 3, hint: '每行一个，如 isbn:9787536692930 或 douban:2567698' })),
      custom.length ? h('section', { className: 'dcl-edit-grid' },
        h('h3', null, '自定义字段'),
        ...custom.map(c => c.datatype === 'bool'
          ? h(EditField, { key: c.key, id: 'dce-' + c.key, label: c.name }, h('select', { id: 'dce-' + c.key, value: values[c.key], onChange: set(c.key), disabled: state.saving },
            h('option', { value: '' }, '未设置'), h('option', { value: 'true' }, '是'), h('option', { value: 'false' }, '否')))
          : c.datatype === 'enumeration'
            ? h(EditField, { key: c.key, id: 'dce-' + c.key, label: c.name }, h('select', { id: 'dce-' + c.key, value: values[c.key], onChange: set(c.key), disabled: state.saving },
              h('option', { value: '' }, '未设置'), ...(c.enumValues ?? []).map(v => h('option', { key: v, value: v }, v))))
            : c.datatype === 'rating' ? h(Fragment, { key: c.key }, ratingSelect(c.key, c.name))
              : h(Fragment, { key: c.key }, text(c.key, c.name, {
                type: c.datatype === 'int' || c.datatype === 'float' ? 'number' : c.datatype === 'datetime' ? 'date' : undefined,
                multiline: c.datatype === 'comments', hint: c.multiple ? '多个值用逗号分隔' : undefined })))) : null,
      text('comments', '简介', { multiline: true, rows: 8, hint: base.commentsHtml ? '原简介含格式，保存后只保留段落和换行。' : '空行分段。' }),
      state.error ? h('div', { className: 'dcw-error', role: 'alert' }, state.error) : null,
      h('div', { className: 'dcl-edit-footer' },
        h(Button, { primary: true, type: 'submit', disabled: !dirty || state.saving }, state.saving ? '正在保存…' : '保存'),
        h(Button, { disabled: state.saving, onClick: onDone }, '取消'),
        h('span', { className: diff.error ? 'dcw-hint dcw-error' : 'dcw-hint', role: 'status' },
          diff.error
            ? h('button', { type: 'button', className: 'dcw-link', onClick: () => form.current.elements.namedItem('dce-' + diff.key)?.focus() }, diff.error)
            : dirty ? `将修改 ${Object.keys(diff.changes).length} 个字段` : '')));
  }

  const READABLE = ['EPUB', 'KEPUB', 'AZW3', 'MOBI', 'AZW', 'FB2', 'HTMLZ', 'TXT', 'TXTZ', 'DOCX', 'RTF', 'ODT', 'CBZ', 'CBR'];
  const IDENTIFIER_LINKS = {
    isbn: v => `https://www.worldcat.org/isbn/${v}`, douban: v => `https://book.douban.com/subject/${v}/`,
    amazon: v => `https://www.amazon.com/dp/${v}`, amazon_cn: v => `https://www.amazon.cn/dp/${v}`,
    goodreads: v => `https://www.goodreads.com/book/show/${v}`, google: v => `https://books.google.com/books?id=${v}`,
  };

  function FieldLink({ field, value, children }) {
    return h('button', { type: 'button', className: 'dcl-inline-link', title: `查看${children ?? value}的书`,
      onClick: () => library.navigate('search', `${field}:${quoteSearch(value)}`) }, children ?? value);
  }

  const IDENTIFIER_LABELS = { isbn: 'ISBN', douban: '豆瓣', amazon: 'Amazon', amazon_cn: '亚马逊中国', goodreads: 'Goodreads', google: 'Google Books', mobi_asin: 'ASIN', asin: 'ASIN' };
  const paragraphs = (text) => String(text).split(/\n\s*\n/).map(p => p.trim()).filter(Boolean);

  function identifierLink(type, value) {
    const make = IDENTIFIER_LINKS[type];
    return make && /^[\w.-]{1,100}$/.test(value) ? make(encodeURIComponent(value)) : null;
  }

  function readerUrl(calibreUrl, libraryId, book) {
    const format = READABLE.find(f => book.formats?.includes(f));
    return format && calibreUrl ? `${calibreUrl}#${new URLSearchParams({ book_id: String(book.id), fmt: format, library_id: libraryId, mode: 'read_book' })}` : null;
  }

  function RelatedRow({ title, books, libraryId, more }) {
    if (!books?.length) return null;
    return h('section', { className: 'dcl-section' },
      h('div', { className: 'dcw-head' }, h('h3', null, title), more ? h('button', { type: 'button', className: 'dcw-link dcw-muted', onClick: more }, '查看全部') : null),
      h('div', { className: 'dcl-related' }, ...books.map(book => h('button', { key: book.id, type: 'button', className: 'dcl-related-item',
        onClick: () => library.navigate('detail', book.id), title: book.title },
        h(BookCover, { libraryId, book, display: 96 }), h('span', { className: 'dcl-tile-title' }, book.title),
        book.seriesIndex && title === '同丛书' ? h('span', { className: 'dcl-tile-sub' }, `#${book.seriesIndex}`) : null))));
  }

  const DELETE_ERRORS = {
    deletes_disabled: '删除未开启。到 设置 → Calibre 书库 打开“允许删除书籍”后再试。', book_not_found: '这本书已经不在书库里了。',
    forbidden: 'Calibre 拒绝删除：账号没有写权限；匿名访问时需要用 --trusted-ips 放行 DSH 所在机器的 IP。', still_present: 'Calibre 没有删掉这本书，请在 Calibre 里检查。',
    unauthorized: 'Calibre 账号或密码不正确。',
  };

  /** Confirms moving one book to Calibre's trash, then deletes it through the Host. */
  function DeleteBookDialog({ book, libraryId, onClose }) {
    const [state, setState] = useState({ pending: false, error: '' });
    const boxset = book.issues?.some(i => i.rule === 'boxsetTitle') || book.tags?.includes(BOXSET_TAG);
    async function confirm() {
      setState({ pending: true, error: '' });
      try {
        const { ok, body } = await submit('delete', { libraryId, bookId: book.id });
        if (!ok) { setState({ pending: false, error: DELETE_ERRORS[body.error] || statusText(body.error) || '删除失败，请稍后重试。' }); return; }
        onClose();
        library.notice(`已把《${body.title || book.title}》移到 Calibre 回收站，可在 Calibre 桌面版的回收站里恢复。`, 'info');
        await library.reload();
      } catch { setState({ pending: false, error: '删除失败，请检查连接后重试。' }); }
    }
    const close = () => { if (!state.pending) onClose(); };
    const content = h(Fragment, null,
      h('div', { className: 'dcl-confirm-book' },
        h(BookCover, { libraryId, book, display: 48 }),
        h('div', null, h('strong', null, book.title || `#${book.id}`),
          h('span', { className: 'dcw-muted' }, [book.authors?.join('、'), book.formats?.length ? book.formats.join(' ') : '没有书籍文件', `#${book.id}`].filter(Boolean).join(' · ')))),
      h('p', { className: 'dcl-confirm-text' }, '书和它的文件会移到 Calibre 回收站，可以在 Calibre 桌面版的回收站里恢复，Calibre 默认保留 14 天。'),
      boxset ? h('p', { className: 'dcl-confirm-warn' }, '这像是一套书（套装），删除会移走整套的文件。') : null,
      state.error ? h('p', { className: 'dcl-confirm-warn', role: 'alert' }, state.error) : null);
    const footer = h('div', { className: 'dcl-confirm-footer' },
      h(Button, { disabled: state.pending, onClick: close, autoFocus: !P.Modal }, '取消'),
      h(Button, { primary: true, danger: true, disabled: state.pending, onClick: confirm }, state.pending ? '正在删除…' : '移到回收站'));
    if (P.Modal) return h(P.Modal, { open: true, onClose: close, title: '删除这本书？', closeLabel: '关闭', footer }, content);
    return h('div', { className: 'dcl-overlay', role: 'presentation', onClick: close, onKeyDown: e => { if (e.key === 'Escape') close(); } },
      h('div', { className: 'dcl-dialog', role: 'dialog', 'aria-modal': true, 'aria-label': '删除这本书？', onClick: e => e.stopPropagation() },
        h('h2', null, '删除这本书？'), content, footer));
  }

  function LibraryBookDetail({ page, busy, onAsk }) {
    const book = page.detail;
    const libraryId = page.view.libraryId;
    const [editing, setEditing] = useState(false);
    const [deleting, setDeleting] = useState(false);
    useEffect(() => { setEditing(false); setDeleting(false); }, [book.id]);
    if (book.missing) return h('div', { className: 'dcl-state' }, '书库里没有这本书，可能已被删除。', h(Button, { onClick: () => library.navigate('list') }, '返回列表'));
    if (editing) return h(EditBook, { book, page, onDone: () => setEditing(false) });
    const reader = readerUrl(page.calibreUrl, libraryId, book);
    const calibreHref = page.calibreUrl ? `${page.calibreUrl}#${new URLSearchParams({ book_id: String(book.id), library_id: libraryId, panel: 'book_details' })}` : null;
    const ids = Object.entries(book.identifiers ?? {});
    const fields = [
      book.publisher ? ['出版方', h(FieldLink, { field: 'publisher', value: book.publisher })] : null,
      realDate(book.pubdate) ? ['出版日期', formatMonth(book.pubdate)] : null,
      book.rating ? ['评分', h('span', { className: 'dcl-stars', role: 'img', 'aria-label': `${book.rating} 星` }, stars(book.rating))] : null,
      book.languages?.length ? ['语言', h('span', { className: 'dcw-chips' }, ...book.languages.map(code => h(FieldLink, { key: code, field: 'languages', value: code }, languageName(code))))] : null,
      book.pages ? ['页数', String(book.pages)] : null,
      book.formats?.length ? ['格式', book.formats.map(f => [f, formatSize(book.formatSizes?.[f])].filter(Boolean).join(' ')).join('、')] : null,
      ...(book.custom ?? []).filter(c => c.value !== null && !(c.name === 'ID' && String(c.value) === String(book.id))).map(c => [c.name, Array.isArray(c.value) ? c.value.join('、')
        : c.datatype === 'bool' ? (c.value ? '是' : '否') : c.datatype === 'rating' ? stars(c.value / 2) : c.datatype === 'datetime' ? formatDate(c.value) : String(c.value)]),
      formatDate(book.timestamp) ? ['添加日期', formatDate(book.timestamp)] : null,
      formatDate(book.lastModified) ? ['修改日期', formatDate(book.lastModified)] : null,
      ['编号', `#${book.id}`],
      ids.length ? ['标识符', h('span', { className: 'dcw-chips' }, ...ids.map(([type, value]) => {
        const href = identifierLink(type, value);
        const label = [h('span', { key: 't', className: 'dcl-chip-type' }, IDENTIFIER_LABELS[type] ?? type), h('span', { key: 'v' }, value)];
        return href ? h('a', { key: type, className: 'dcl-chip', href, target: '_blank', rel: 'noopener noreferrer', title: '在新标签页打开' }, ...label)
          : h('span', { key: type, className: 'dcl-chip' }, ...label);
      }))] : null,
    ].filter(Boolean);
    return h('article', { className: 'dcl-detail' },
      deleting ? h(DeleteBookDialog, { book, libraryId, onClose: () => setDeleting(false) }) : null,
      h('div', { className: 'dcl-detail-nav' },
        h(Button, { ghost: true, size: 'sm', disabled: busy, icon: h(Chevron, { dir: 'Left', size: 14 }), onClick: () => library.navigate('list') }, '返回书库'),
        h(Button, { ghost: true, size: 'sm', danger: true, icon: h(Icon, { name: 'Trash', size: 14 }), disabled: busy || !page.allowDeletes,
          title: page.allowDeletes ? '把这本书移到 Calibre 回收站' : '在 设置 → Calibre 书库 打开“允许删除书籍”后可删除', onClick: () => setDeleting(true) }, '删除')),
      h('div', { className: 'dcl-detail-head' },
        h('div', { className: 'dcl-detail-cover' }, h(BookCover, { libraryId, book, display: 180 })),
        h('div', { className: 'dcl-detail-main' },
          h('div', { className: 'dcl-detail-heading' },
            h('h2', null, book.title || `#${book.id}`),
            book.authors?.length ? h('div', { className: 'dcl-detail-authors' }, ...book.authors.map((a, i) => h(Fragment, { key: a },
              i ? h('span', { className: 'dcw-muted' }, ' · ') : null, h(FieldLink, { field: 'authors', value: a })))) : null,
            book.series ? h('div', { className: 'dcl-detail-series' }, h(FieldLink, { field: 'series', value: book.series }), book.seriesIndex ? ` · 第 ${book.seriesIndex} 册` : '') : null),
          h('div', { className: 'dcl-actions' },
            reader ? h('a', { className: 'dcw-btn', 'data-primary': '', href: reader, target: '_blank', rel: 'noopener noreferrer', title: '在 Calibre 自带的阅读器中打开（需要能直接访问 Calibre 服务器）' }, h(LibraryIcon), '阅读') : null,
            h(Button, { icon: h(Icon, { name: 'Edit', size: 14 }), disabled: !page.allowWrites, title: page.allowWrites ? '' : '在 设置 → Calibre 书库 打开“允许写回 Calibre”后可编辑', onClick: () => setEditing(true) }, '编辑'),
            h(Button, { primary: !reader, icon: h(SparkleIcon, { size: 14 }), onClick: () => onAsk(`审查书库里《${book.title}》（编号 ${book.id}）这本书，说明它的问题并给出修正建议。`) }, '让 AI 审查'),
            calibreHref ? h('a', { className: 'dcw-btn', 'data-ghost': '', href: calibreHref, target: '_blank', rel: 'noopener noreferrer', title: '在 Calibre 网页版中打开这本书' },
              h(Icon, { name: 'RightUp', size: 14 }), 'Calibre') : null))),
      h('dl', { className: 'dcl-fields' }, ...fields.map(([k, v]) =>
        h('div', { key: k, 'data-wide': k === '标识符' || undefined }, h('dt', null, k), h('dd', null, v))),
        book.tags?.length ? h('div', { 'data-wide': true }, h('dt', null, '标签'), h('dd', null, h('span', { className: 'dcw-chips' }, ...book.tags.map(t => h('button', { key: t, type: 'button', className: 'dcl-chip', title: '查看这个标签的书',
              onClick: () => library.navigate('search', `tags:${quoteSearch(t)}`) }, t))))) : null),
      book.comments ? h('section', { className: 'dcl-section' }, h('h3', null, '简介'), h('div', { className: 'dcl-comments' }, ...paragraphs(book.comments).map((t, i) => h('p', { key: i }, t)))) : null,
      h('section', { className: 'dcl-section dcl-quality' },
        h('div', { className: 'dcl-quality-head' }, h('h3', null, '书籍质量'),
          h('span', { className: 'dcl-quality-score' }, book.score ?? '–', h('small', null, ' / 100')),
          h(Verdict, { verdict: book.verdict })),
        book.points ? h('div', { className: 'dcl-points' }, ...DIMENSIONS.map(({ id, label, maximum: max }) => h('div', { key: id, className: 'dcl-point' },
          h('span', { className: 'dcw-muted' }, label),
          h('span', { className: 'dcl-meter', 'data-full': (book.points[id] ?? 0) >= max || undefined },
            h('span', { style: { width: `${Math.round((book.points[id] ?? 0) / max * 100)}%` } })),
          h('span', { className: 'dcw-score' }, `${book.points[id] ?? 0}/${max}`)))) : null,
        h(IssueList, { issues: book.issues }),
        book.proposedFix ? h(Fragment, null, h('div', { className: 'dcw-secondary' }, '建议修正'), h(FixDiff, { book, changes: book.proposedFix }),
          h('div', { className: 'dcw-hint' }, '让 AI 审查后会附确认卡片，点击后才写入；也可以直接编辑元数据。')) : null),
      h(RelatedRow, { title: '同丛书', books: book.related?.series, libraryId, more: book.series ? () => library.navigate('search', `series:${quoteSearch(book.series)}`) : null }),
      h(RelatedRow, { title: `${book.authors?.[0] ?? '作者'}的其他书`, books: book.related?.author, libraryId,
        more: book.authors?.[0] ? () => library.navigate('search', `authors:${quoteSearch(book.authors[0])}`) : null }));
  }

  function LibraryMain({ hidden, onAsk }) {
    const s = useStore(library.store);
    const { mode, sidebar, drawer } = useStore(ui);
    useEffect(() => library.mount(), []);
    const libraries = useApi(s.error?.code === 'not_configured' ? null : 'libraries');
    const { page, error, busy } = s;
    const selection = useSelection(page);
    const scroll = useRef(null);
    const root = useRef(null);
    const width = useWidth(root);
    const overlay = width > 0 && width <= 720;
    // Until the user toggles it, the category list shows only when the books keep room for a few columns.
    const sidebarShown = overlay ? drawer : (sidebar ?? width >= 960);
    useEffect(() => { if (scroll.current) scroll.current.scrollTop = 0; }, [page?.view.version && `${page.view.offset}:${page.view.query}:${page.view.bookId}:${page.view.filter}:${page.view.vl}:${page.view.sort}`]);
    if (error?.code === 'not_configured') {
      return h('div', { className: 'dcl-main', ref: root, hidden }, h('div', { className: 'dcl-state' }, h(LibraryIcon, { size: 36 }), h('strong', null, '尚未连接书库'), h('span', null, '请在「设置 → Calibre 书库」中填写 Calibre 地址。')));
    }
    let body;
    if (error && !page) {
      body = h('div', { className: 'dcl-state' }, h('span', { className: 'dcw-error' }, statusText(error.code) || '读不到书库'),
        h(Button, { onClick: () => library.reload() }, '重试'));
    } else if (!page) {
      body = h(SkeletonGrid);
    } else if (page.detail) {
      body = h(LibraryBookDetail, { page, busy, onAsk });
    } else if (!page.books.length) {
      body = h('div', { className: 'dcl-state', role: 'status' }, h(LibraryIcon, { size: 36 }),
        h('strong', null, page.view.query || page.view.filter ? '没有找到符合条件的书' : '书库里还没有书'),
        page.view.query ? h(Button, { onClick: () => library.navigate('search', '') }, '清除搜索') : null,
        page.view.filter ? h(Button, { onClick: () => library.navigate('filter', '') }, '取消筛选') : null);
    } else if (mode === 'list') {
      body = h(BookTable, { page, selection, busy });
    } else {
      body = h('div', { className: 'dcl-grid', 'aria-busy': s.loading || busy }, ...page.books.filter(b => !b.missing).map(book =>
        h(BookTile, { key: book.id, book, libraryId: page.view.libraryId, selection })));
    }
    return h('div', { className: 'dcl-main', ref: root, hidden, 'data-loading': (s.loading || busy) && page ? '' : undefined },
      h(Toolbar, { s, libraries: libraries.data?.libraries, overlay, shown: sidebarShown }),
      s.notice ? h('div', { className: 'dcl-notice', role: 'status', 'data-tone': s.noticeTone === 'info' ? 'info' : undefined }, s.notice, h('button', { type: 'button', className: 'dcl-clear', 'aria-label': '关闭', onClick: () => library.notice('') }, '×')) : null,
      page && !page.detail ? h(FilterBar, { s, onAsk, compact: width < 560 }) : null,
      h('div', { className: 'dcl-body' },
        sidebarShown && page ? h(CategorySidebar, { page, overlay }) : null,
        h('div', { className: 'dcl-content' },
          page && !page.detail ? h(SelectionBar, { page, selection, onAsk }) : null,
          h('div', { className: 'dcl-scroll', ref: scroll }, body),
          page && !page.detail && page.books.length ? h(Pager, { view: page.view, total: page.total, shown: page.books.length, sizes: page.pageSizes, busy }) : null)));
  }

  function QualitySummary() {
    const { page } = useStore(library.store);
    if (!page || page.detail) return null;
    const scope = [page.view.vl, page.view.query ? '搜索结果' : '', page.view.filter ? FILTER_LABELS[page.view.filter] : ''].filter(Boolean).join(' · ');
    const counts = ['delete', 'fix', 'review'].filter(v => page.counts?.[v]);
    return h(Fragment, null,
      h('span', { className: 'dsh-calibre-quality' },
        scope ? h('span', { className: 'dcw-ellipsis', title: scope }, scope) : null,
        h('span', { className: 'dcl-total' }, h('strong', null, page.total), ' 本')),
      counts.length ? h('span', { className: 'dcl-pagecounts', title: `规则 v${page.ruleVersion}，只统计本页` }, '本页',
        ...counts.map(v => h(Verdict, { key: v, verdict: v, count: page.counts[v] }))) : null);
  }

  // The embedded conversation registers its input here so the library can draft prompts.
  const composer = { actions: null };
  function askAI(text) {
    const actions = composer.actions;
    if (!actions) return '书库对话还没准备好，请先选择或新建一个会话';
    try {
      const span = actions.captureInsertion();
      if (actions.insertText(text, span) === false) return '书库对话正在发送或不可编辑，请稍后再试';
      requestAnimationFrame(() => document.querySelector('.dsh-calibre-chat [contenteditable="true"]')?.focus());
      return '';
    } catch { return '无法写入书库对话'; }
  }

  function registerPanel(ctx) {
    // The panel's own Session, in the plugin's "Calibre 书库" Workspace, so audits never
    // run inside an unrelated project Session or write into its directory.
    const subscribeSessions = (listener) => ctx.sessions.list.subscribe(listener);
    const sessionList = () => ctx.sessions.list.getSnapshot();
    const archived = () => ctx.get('workspaces')?.list?.getSnapshot?.()?.archivedSessionIds ?? [];
    const usable = (info, id) => {
      const row = id ? sessionList().byId?.[id] : undefined;
      return Boolean(row) && (!row.cwd || row.cwd === info.path) && !archived().includes(id);
    };
    async function createLibrarySession(info, reuse) {
      // Naming the saved Session lets DSH reuse it while it is still blank.
      const id = await ctx.sessions.create({ ...(info.workspaceId ? { workspaceId: info.workspaceId } : { cwd: info.path }), ...(reuse ? { sessionId: reuse } : {}) });
      await post('session', { sessionId: id });
      return id;
    }
    const libSession = createStore({ sessionId: null, info: null, status: 'idle', error: '' });
    let resolving = null;
    function resolveLibrarySession({ fresh = false } = {}) {
      if (resolving && !fresh) return resolving;
      libSession.set({ status: 'loading', error: '' });
      resolving = (async () => {
        const info = await api('session');
        let id = fresh ? null : info.sessionId;
        if (id && !usable(info, id)) {
          // The list may still be loading; give it a moment before giving the Session up.
          for (let i = 0; i < 10 && !sessionList().byId?.[id]; i++) await new Promise(r => setTimeout(r, 300));
          if (!usable(info, id)) id = null;
        }
        if (!id) id = await createLibrarySession(info, fresh ? null : info.sessionId);
        libSession.set({ sessionId: id, info, status: 'ready' });
        return id;
      })().catch((error) => {
        libSession.set({ status: 'error', error: statusText(error.code) || error.message || '无法创建书库会话' });
        resolving = null;
        return null;
      });
      return resolving;
    }

    function useRetainedSession(sessionId) {
      const [reference, setReference] = useState();
      useEffect(() => {
        if (sessionId === undefined) return undefined;
        const retained = ctx.sessions.retain(sessionId, { source: 'calibreLibrary', facets: { conversation: true } });
        setReference(retained);
        return () => retained.release();
      }, [sessionId]);
      return reference?.sessionId === sessionId ? reference : undefined;
    }

    // A Workspace picked in an embedded blank Session opens it as the main
    // Session, which returns to the Conversation; come back to the library.
    const chatInjected = {
      openWorkspace: (workspaceId, adopt) => ctx.uiWorkspace.openWorkspace(workspaceId, adopt).then(() => {
        if (ctx.layout.panelInfo.getSnapshot().activePanelId === null) ctx.layout.selectPanel(PANEL);
      }),
    };

    function ChatView(props) {
      return props.renderSlot('conversation.session', { view: 'chat' });
    }

    function LibraryConversation({ sessionId, useSession, useConversation, useSessions, renderFactorySlot, openWorkspace, inputActions }) {
      const session = useSession(value => value);
      // The library drafts prompts ("审查所选") into this conversation's composer.
      useEffect(() => {
        composer.actions = inputActions ?? null;
        return () => { if (composer.actions === inputActions) composer.actions = null; };
      }, [inputActions]);
      const active = useConversation(value => value).activeTargets.size > 0 ||
        (!session.blank && !session.awaitingFirstTurn) || session.running;
      const phase = active ? 'active' : session.promptAttempted ? 'engaging' : 'blank';
      const summaryBlank = useSessions(state => state.byId[sessionId]?.blank);
      const settling = phase === 'blank' && session.openState === 'loading' && summaryBlank !== true;
      const hero = phase === 'blank' && (session.openState === 'open' || summaryBlank === true);
      return renderFactorySlot('conversation.content', {
        variant: 'embedded', phase: settling ? 'settling' : hero ? 'hero' : 'active', hero,
        onWorkspaceSelected: openWorkspace,
      }, { slots: { views: ChatView } });
    }

    function LibraryChatHeader({ sessionId }) {
      const [pending, setPending] = useState(false);
      const title = useSyncExternalStore(subscribeSessions, () => sessionList().byId?.[sessionId]?.displayTitle ?? '');
      return h('div', { className: 'dcl-chat-head' },
        h('span', { className: 'dcl-chat-title', title: '书库专用会话，在“Calibre 书库”工作区里' }, title || '书库对话'),
        h('button', { type: 'button', className: 'dcl-icon', disabled: pending, title: '新对话', 'aria-label': '在书库工作区开始新的对话',
          onClick: async () => { setPending(true); await resolveLibrarySession({ fresh: true }); setPending(false); } },
          h(Icon, { name: 'NewChat', size: 16, fallback: svg(16, h('path', { d: 'M12 5v14M5 12h14' })) })),
        h('button', { type: 'button', className: 'dcl-icon', title: '在主界面打开', 'aria-label': '在主界面打开这个会话',
          onClick: () => { try { ctx.uiWorkspace.openSession(sessionId); } catch { /* not available */ } } },
          h(Icon, { name: 'RightUp', size: 16, fallback: svg(16, h('path', { d: 'M8 16L16 8M9 8h7v7' })) })));
    }

    function LibraryPanel({ SessionProvider, renderSlot }) {
      const { sessionId, status, error } = useStore(libSession);
      useEffect(() => { if (!sessionId && status === 'idle') void resolveLibrarySession(); }, [sessionId, status]);
      const reference = useRetainedSession(sessionId ?? undefined);
      const { busy, loading } = useStore(library.store);
      const panel = useRef(null);
      const compact = useWidth(panel) <= 760;
      const [showChat, setShowChat] = useState(false);
      const [collapsed, setCollapsed] = useState(false);
      const chatVisible = compact ? showChat : !collapsed;
      const toggleChat = () => compact ? setShowChat(!showChat) : setCollapsed(!collapsed);
      const onAsk = (text) => {
        const problem = askAI(text);
        library.notice(problem);
        if (!problem && !chatVisible) toggleChat();
      };
      return h('section', { ref: panel, className: 'dsh-calibre-panel', 'data-calibre-panel': '' },
        h('header', { className: 'dsh-calibre-header', 'data-window-drag': '' },
          h('span', { className: 'dsh-calibre-title' }, h(LibraryIcon), LABEL),
          compact && showChat ? null : h(QualitySummary),
          h('button', {
            type: 'button', className: 'dsh-calibre-icon-button', title: '刷新书库', 'aria-label': '刷新书库',
            disabled: busy || loading, onClick: () => library.navigate('refresh'),
          }, h(Icon, { name: 'Refresh', size: 16, fallback: h(ReloadIcon) })),
          h('button', { type: 'button', className: 'dcl-icon dcl-chat-toggle', 'aria-pressed': chatVisible,
            title: chatVisible ? '收起书库对话' : '打开书库对话', onClick: toggleChat },
            compact && showChat ? h(Chevron, { dir: 'Left', size: 16 }) : svg(16, h('path', { d: 'M20 11.5a8 8 0 0 1-8 8 9 9 0 0 1-4-.9L3 20l1.5-4.5A8 8 0 1 1 20 11.5Z' })),
            compact && showChat ? '返回书库' : h('span', { className: 'dcl-chat-label' }, 'AI 对话'))),
        h('div', { className: 'dsh-calibre-body' },
          h(LibraryMain, { hidden: compact && showChat, onAsk }),
          h('aside', { className: 'dsh-calibre-chat', hidden: !chatVisible, 'aria-label': 'AI 对话' },
            reference
              ? h(Fragment, null, h(LibraryChatHeader, { sessionId }), h('div', { className: 'dcl-chat-body' }, h(SessionProvider, { session: reference }, renderSlot(CHAT, {}))))
              : h('div', { className: 'dsh-calibre-empty' },
                status === 'error'
                  ? h(Fragment, null, h('span', { className: 'dcw-error' }, error), h('button', { type: 'button', onClick: () => resolveLibrarySession() }, '重试'))
                  : h('span', null, '正在准备书库对话…')))));
    }

    ctx.slots.inject('main', () => ctx.slots.register({
      name: 'main', key: PANEL,
      children: { [CHAT]: { kind: 'single', scope: 'session', inject: chatInjected } },
    }, LibraryPanel));
    ctx.slots.inject(CHAT, () => ctx.slots.register({ name: CHAT }, LibraryConversation));
    ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
      name: 'sidebar.panellist', id: PANEL, order: 30, label: LABEL,
    }, LibraryIcon));
  }

  const SETTINGS_ID = 'calibre-library';
  const FENCE = 'calibre-books';

  var index = {
    inject: ['slots', 'layout', 'shortcuts', 'sessions', 'uiWorkspace'],
    // `workspaces` is read optionally (archived Sessions).
    apply(ctx, config) {
      const style = document.createElement('style');
      style.dataset.plugin = 'dsh-calibre-web';
      style.textContent = CSS;
      document.head.append(style);
      ctx.effect(() => () => style.remove(), 'calibre: styles');

      function openBook(libraryId, bookId) {
        try { ctx.layout.selectPanel(PANEL); } catch { /* the panel is not registered */ }
        void library.navigate('detail', bookId, libraryId || undefined);
      }

      registerPanel(ctx);

      // Tool result cards.
      const ToolView = makeToolView(openBook);
      ctx.slots.inject('tool.call.toolview', function* () {
        for (const key of Object.keys(TOOL_TITLES)) yield ctx.slots.register({ name: 'tool.call.toolview', key }, ToolView);
      });

      // Inline book cards: ```calibre-books {"ids":[...]}.
      ctx.slots.inject('conversation.chat.markdown.fence', () => ctx.slots.register({
        name: 'conversation.chat.markdown.fence', key: FENCE, id: 'dsh-calibre-web/books',
      }, makeFenceCard(openBook)));

      // The fix confirmation card's body, while the card frame is composed.
      ctx.inject(['actionCards', 'locale'], (cards) => {
        cards.effect(() => cards.locale.register('calibreCards', { zh: { title: LABEL }, en: { title: 'Calibre library' } }), 'calibre: card locale');
        cards.effect(() => cards.actionCards.register({ action: APPLY_ACTION, locale: 'calibreCards', Body: ApplyFixesBody }), 'calibre: fix card');
        cards.effect(() => cards.actionCards.register({ action: UPDATE_ACTION, locale: 'calibreCards', Body: UpdateMetadataBody }), 'calibre: metadata card');
        cards.effect(() => cards.actionCards.register({ action: DECISIONS_ACTION, locale: 'calibreCards', Body: DecisionsBody }), 'calibre: decision card');
      });

      // Settings page. The settings domain and credential Remote are optional
      // services, read when the page renders.
      ctx.slots.inject('settings.section', () => ctx.slots.register({
        name: 'settings.section', id: SETTINGS_ID, order: 60, label: () => LABEL,
      }, function CalibreSettingsSection() {
        return h(SettingsPage, { configForms: ctx.get('configForms'), credentials: ctx.get('remote.credentials') });
      }));
      ctx.slots.inject('settings.section.icon', () => ctx.slots.register({
        name: 'settings.section.icon', id: SETTINGS_ID, label: LABEL,
      }, ({ size = 16 }) => h(LibraryIcon, { size })));

      ctx.effect(() => ctx.shortcuts.register({
        id: 'calibre.preview.open',
        label: () => '打开 ' + LABEL,
        aliases: ['calibre', 'book library'],
        defaults: {
          'desktop:macos': { code: 'KeyL', modifiers: ['primary', 'alt', 'shift'] },
          'web:macos': { code: 'KeyL', modifiers: ['primary', 'alt', 'shift'] },
        },
        regions: ['page', 'editable', 'terminal'],
        modals: [],
        resolve: () => ({ status: 'handled', run: () => ctx.layout.selectPanel(PANEL) }),
      }), 'calibre: open library panel');
    },
  };

  return index;

})();
    return plugin;
  },
});
