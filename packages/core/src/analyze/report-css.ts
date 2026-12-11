// The style sheet, the icon sprite and the one small script of the HTML report.
//
// Colour: four data colours, used the same way in every chart.
//   --s1   the neutral series (slate): the default mark
//   --s2   the second series (blue): the subject of a pair (the RTP, hope, this version)
//   --warn a warning (amber): a threshold of the method is crossed
//   --err  an error (red): a rule that must hold fails. Red means nothing else.
// A status colour never comes alone: an icon and a word say the same. Text wears the ink colours.
// The values were checked with the dataviz palette validator against both surfaces: every pair
// keeps a colour-vision-deficiency distance of 9 or more, and every mark has 3:1 on its surface.

const LIGHT = '--bg:#f6f7f9;--sf:#fff;--ink:#16181d;--ink2:#5c6470;--gl:#e6e8ec;--ax:#c3c8d0;--tr:#eef0f3;--tr2:#cfd4db;--s1:#566170;--s2:#3d8ff0;--err:#d32f2f;--warn:#c88000;--errbg:#fdeeee;--warnbg:#fcf4e1;--onerr:#fff;--onwarn:#0b0b0b';
const DARK = '--bg:#0d0e10;--sf:#191b1f;--ink:#eef0f2;--ink2:#9aa1ab;--gl:#2a2d33;--ax:#474c55;--tr:#24272c;--tr2:#3d424b;--s1:#929dab;--s2:#3c8df0;--err:#f06262;--warn:#eba526;--errbg:#33201f;--warnbg:#332a14;--onerr:#0b0b0b;--onwarn:#0b0b0b';

export const CSS = `
:root{${LIGHT}}
@media (prefers-color-scheme:dark){:root{${DARK}}}
@media print{:root{${LIGHT};--bg:#fff}}
*{box-sizing:border-box}
html{color-scheme:light dark;scroll-behavior:smooth}
body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.45 system-ui,-apple-system,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif;-webkit-text-size-adjust:100%}
main{max-width:1160px;margin:0 auto;padding:20px 16px 56px}
h1{font-size:24px;line-height:1.2;margin:0 0 4px}
h2{font-size:21px;line-height:1.25;margin:48px 0 6px;padding-top:20px;border-top:1px solid var(--ax)}
h3{font-size:17px;margin:34px 0 8px}
h4{font-size:14.5px;line-height:1.3;margin:0}
p{margin:6px 0}
a{color:inherit}
code{font:12px/1.3 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}
[id]{scroll-margin-top:14px}
.sub{color:var(--ink2);font-size:13.5px}
.x{color:var(--ink2);font-size:12.5px}
nav{display:flex;flex-wrap:wrap;gap:4px 14px;margin:10px 0 0;font-size:14px}
nav.lv{font-size:13px;margin:6px 0 0}
.ic{width:13px;height:13px;flex:none;vertical-align:-2px}
.c-error{color:var(--err)}
.c-warn{color:var(--warn)}
.c-info,.c-ok{color:var(--ink2)}
.ig{fill:none;stroke:var(--ig,var(--onerr));stroke-width:1.9;stroke-linecap:round}
.ig.w{stroke:var(--onwarn)}
.ig.n{stroke:var(--sf)}
.banner{display:flex;flex-wrap:wrap;gap:8px;margin:12px 0 4px}
.cnt{display:inline-flex;align-items:center;gap:6px;border:1px solid var(--ax);border-radius:999px;padding:3px 11px 3px 8px;font-size:13.5px;font-weight:600;background:var(--sf)}
.cnt.error{background:var(--err);border-color:var(--err);color:var(--onerr)}
.cnt.error .ic{color:var(--onerr);--ig:var(--err)}
.cnt.warn{background:var(--warnbg);border-color:var(--warn)}
.cnt.zero{font-weight:400;color:var(--ink2)}
.vm{margin:22px 0 0}
.vm h3{margin:0 0 8px;display:flex;flex-wrap:wrap;align-items:center;gap:8px}
.vm h3 .cnt{font-size:12.5px;padding:1px 9px 1px 6px}
.cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,330px),1fr));gap:10px;margin:8px 0}
.fd{background:var(--sf);border:1px solid var(--gl);border-left:5px solid var(--ax);border-radius:8px;padding:9px 12px 8px;break-inside:avoid}
.fd.error{border-left-color:var(--err);background:var(--errbg)}
.fd.warn{border-left-color:var(--warn);background:var(--warnbg)}
.fd[data-go]{cursor:pointer}
.fd header{display:flex;flex-wrap:wrap;align-items:center;gap:4px 8px;margin-bottom:5px}
.sev{display:inline-flex;align-items:center;gap:5px;font-weight:700;font-size:12.5px;text-transform:uppercase;letter-spacing:.03em}
.wh{font-size:12px;border:1px solid var(--ax);border-radius:4px;padding:0 6px;background:var(--sf)}
.fd dl{display:grid;grid-template-columns:auto 1fr;gap:3px 10px;margin:0;font-size:13.5px}
.fd dt{color:var(--ink2);font-size:12px;padding-top:1.5px;white-space:nowrap}
.fd dd{margin:0;min-width:0;overflow-wrap:anywhere}
.fd dd.m{font-weight:600}
.fd footer{margin-top:6px;font-size:12.5px;color:var(--ink2);display:flex;flex-wrap:wrap;gap:2px 12px}
.fd .go{color:var(--ink);font-weight:600}
details{margin:8px 0}
summary{cursor:pointer;font-weight:500;font-size:13.5px}
.tiles{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:8px;margin:8px 0 12px}
.tile{background:var(--sf);border:1px solid var(--gl);border-radius:8px;padding:8px 11px;min-width:0}
.tile .l{font-size:12px;color:var(--ink2)}
.tile .v{font-size:20px;font-weight:650;line-height:1.3;display:flex;align-items:center;gap:6px}
.tile .r{font-size:12px;color:var(--ink2)}
.tile.error{border-color:var(--err);background:var(--errbg)}
.tile.warn{border-color:var(--warn);background:var(--warnbg)}
.figs{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,430px),1fr));gap:12px;margin:10px 0;align-items:stretch}
.fig{margin:0;background:var(--sf);border:1px solid var(--gl);border-radius:10px;padding:12px 14px 10px;min-width:0;break-inside:avoid}
.fig.wide{grid-column:1/-1}
.fig figcaption{margin-bottom:8px}
.fig figcaption p{margin:2px 0 0;color:var(--ink2);font-size:12.5px}
.fig figcaption p.key{display:flex;flex-wrap:wrap;gap:1px 14px;margin-top:4px}
.key b{color:var(--ink);font-weight:600}
.fig h4 .bd{margin-left:6px;vertical-align:1px}
.lg{display:flex;flex-wrap:wrap;gap:3px 14px;font-size:12px;color:var(--ink2);margin:0 0 6px}
.lg span{display:inline-flex;align-items:center;gap:5px}
.lg i{width:10px;height:10px;border-radius:2px;background:var(--s1);flex:none}
.lg i.s2{background:var(--s2)}
.lg i.tr2{background:var(--tr2)}
.lg i.warn{background:var(--warn)}
.lg i.error{background:var(--err)}
.lg i.zone{background:var(--warn);opacity:.3}
.lg i.rf{height:0;width:14px;border-top:2px dashed var(--ink2);border-radius:0;background:none}
.lg i.ring{background:none;border:2px solid var(--s1);border-radius:50%}
.lg i.dot{border-radius:50%}
.lg i.dm{width:3px;height:13px;border-radius:1px;background:var(--ink)}
.plot{position:relative}
svg.ch{display:block;overflow:visible}
svg.o{overflow:visible}
svg text{font:11px system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;fill:var(--ink2);font-variant-numeric:tabular-nums}
svg text.lb,svg text.vl{fill:var(--ink);font-size:11.5px}
svg text.tg{fill:var(--ink);font-weight:700;font-size:11px}
svg text.hd{fill:var(--ink);font-weight:600;font-size:11.5px}
svg text.in{fill:#fff;font-size:11px;font-weight:600}
svg text.in.d{fill:#0b0b0b}
svg text.ha{paint-order:stroke;stroke:var(--sf);stroke-width:3px;stroke-linejoin:round}
.gl{stroke:var(--gl);stroke-width:1}
.ax{stroke:var(--ax);stroke-width:1}
.rf{stroke:var(--ink2);stroke-width:1.5;stroke-dasharray:4 3}
.rf.warn{stroke:var(--warn)}
.rf.error{stroke:var(--err)}
.ln{fill:none!important;stroke:var(--s1);stroke-width:2;stroke-linejoin:round;stroke-linecap:round;vector-effect:non-scaling-stroke}
.ln.s2{stroke:var(--s2)}
.ln.rfl{stroke:var(--ink2);stroke-width:1.5;stroke-dasharray:4 3}
.ar{fill:var(--s2);opacity:.12}
.zone{fill:var(--warn);opacity:.1}
.s1{fill:var(--s1)}
.s2{fill:var(--s2)}
.tr{fill:var(--tr)}
.tr2{fill:var(--tr2)}
.s1.lo,.s2.lo{opacity:.55}
.dt{stroke:var(--sf);stroke-width:2}
.bb{fill:var(--s1);fill-opacity:.78;stroke:var(--sf);stroke-width:2}
.gap{stroke:var(--sf);stroke-width:2}
.pr{opacity:.55}
.mk-error>.s1,.mk-error>.s2,.mk-error>.bb,.fe{fill:var(--err)}
.mk-warn>.s1,.mk-warn>.s2,.mk-warn>.bb,.fw{fill:var(--warn)}
.dm{fill:var(--ink)}
.ld{stroke:var(--ink2);stroke-width:1}
.rg2{fill:none;stroke-width:2}
.mk-error>.rg2{stroke:var(--err)}
.mk-warn>.rg2{stroke:var(--warn)}
.lbn{display:none}
@media (max-width:719px){.lbw{display:none}.lbn{display:inline}}
.mb{fill:none}
.mk-error>.mb{fill:var(--err);opacity:.1}
.mk-warn>.mb{fill:var(--warn);opacity:.13}
.mk-info>.mb{fill:var(--s1);opacity:.1}
.hl{fill:none;stroke:none;pointer-events:none}
.part.hit>.hl,html:not(.js) .part:target>.hl{stroke:var(--ink);stroke-width:2.5;animation:fs 1.3s ease-out}
@keyframes fs{15%,45%,75%{stroke-opacity:0}30%,60%,90%{stroke-opacity:1}}
@keyframes fo{15%,45%,75%{outline-color:transparent}30%,60%,90%{outline-color:var(--ink)}}
.hit{animation:fo 1.3s ease-out}
@media (prefers-reduced-motion:reduce){.hit,.part.hit>.hl{animation:none}}
tr.part.hit,.fig.hit,.ac.hit,.fd.hit,td.part.hit,html:not(.js) tr.part:target,html:not(.js) .fig:target,html:not(.js) .ac:target,html:not(.js) .fd:target,html:not(.js) td.part:target{outline:2.5px solid var(--ink);outline-offset:-1px}
.fig.hit,html:not(.js) .fig:target{outline-offset:3px}
.scroll{overflow-x:auto;margin:6px 0}
table{border-collapse:collapse;width:100%;font-variant-numeric:tabular-nums;font-size:13px}
th,td{padding:5px 8px;text-align:left;border-bottom:1px solid var(--gl);vertical-align:middle}
tbody tr:last-child td{border-bottom:0}
th{font-weight:500;font-size:12px;color:var(--ink2);vertical-align:bottom}
th small{display:block;font-weight:400;font-size:11px}
.n{text-align:right;white-space:nowrap}
.nw{white-space:nowrap}
td.bc{min-width:96px}
td.wd{min-width:190px}
td.wd2{min-width:250px}
td.wd2 .x{font-size:12px}
td.wd2 .x b{color:var(--ink);font-weight:600}
tr.gh th{color:var(--ink);font-weight:650;font-size:12.5px;padding-top:12px}
tr.gh td{padding-top:12px}
.bv{display:flex;align-items:center;gap:6px}
.bv>span{flex:0 0 3.6em;text-align:right;white-space:nowrap}
.sc{flex:1;display:flex;justify-content:space-between}
.rg{fill:var(--sf);stroke:var(--s1);stroke-width:2}
.cw{border-radius:6px;padding:2px 0 0 8px;border-left:4px solid var(--ax)}
.cw.mk-warn{border-left-color:var(--warn)}
.cw.mk-error{border-left-color:var(--err)}
div.part.hit,html:not(.js) div.part:target{outline:2.5px solid var(--ink);outline-offset:4px}
.two{grid-template-columns:repeat(auto-fit,minmax(min(100%,440px),1fr));align-items:start}
.kv{display:flex;flex-wrap:wrap;gap:2px 14px;font-size:12.5px;color:var(--ink2);margin:2px 0 8px}
.kv b{color:var(--ink);font-weight:600}
.bv>svg{flex:1 1 auto;min-width:44px;display:block}
tr.mk-error>td{background:var(--errbg)}
tr.mk-warn>td{background:var(--warnbg)}
tr.mk-info>td{background:color-mix(in srgb,var(--s1) 7%,var(--sf))}
td.mk-error{background:var(--errbg);box-shadow:inset 0 0 0 2px var(--err)}
td.mk-warn{background:var(--warnbg);box-shadow:inset 0 0 0 2px var(--warn)}
td.mk-info{box-shadow:inset 0 0 0 2px var(--s1)}
.tag{display:inline-flex;align-items:center;gap:4px;font-size:11.5px;font-weight:700;white-space:nowrap;text-decoration:none;border-radius:4px;padding:0 5px;border:1px solid var(--ax);background:var(--sf);margin:1px 0}
.tag.error{border-color:var(--err)}
.tag.warn{border-color:var(--warn)}
.bd{display:inline-block;font-size:11.5px;font-weight:600;border-radius:999px;padding:0 8px;border:1px solid var(--ax);white-space:nowrap;background:var(--sf)}
.bd.s2{border-color:var(--s2)}
.bd.warn{border-color:var(--warn);background:var(--warnbg)}
.num{display:inline-flex;align-items:center;justify-content:center;min-width:18px;height:18px;border-radius:9px;background:var(--tr2);font-size:11px;font-weight:700;margin-right:6px;padding:0 4px}
.num.warn{background:var(--warn);color:var(--onwarn)}
.num.error{background:var(--err);color:var(--onerr)}
.sm{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr));gap:14px}
.sm h5{font-size:12.5px;margin:0 0 4px;font-weight:600}
.sm h5 span{font-weight:400;color:var(--ink2)}
.acs{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,250px),1fr));gap:10px;margin:8px 0}
.ac{background:var(--sf);border:1px solid var(--gl);border-radius:10px;padding:10px 12px;min-width:0;break-inside:avoid}
.ac.mk-error{border-color:var(--err);background:var(--errbg)}
.ac.mk-warn{border-color:var(--warn);background:var(--warnbg)}
.ac h4{display:flex;flex-wrap:wrap;gap:4px 8px;align-items:center}
.ac .big{font-size:24px;font-weight:650;line-height:1.2}
.ac table{font-size:11.5px}
.ac th,.ac td{padding:1.5px 3px;border-bottom:0}
.ac td.bc{min-width:70px;width:42%}
ul.plain{margin:6px 0;padding-left:20px}
ul.plain li{margin:3px 0}
footer.pg{margin-top:44px;padding-top:14px;border-top:1px solid var(--ax);font-size:12.5px;color:var(--ink2)}
.sticky th:first-child,.sticky td:first-child{position:sticky;left:0;background:var(--sf);z-index:1}
.op td,.op th{background:var(--sf)}
.op a{text-decoration:none;display:inline-flex;align-items:center;gap:4px;font-weight:700}
.op td small{display:block;color:var(--ink2);font-size:11px;font-weight:400}
.op{background:var(--sf);border:1px solid var(--gl);border-radius:10px}
.ok{color:var(--ink2);font-size:11px}
@media (max-width:560px){body{font-size:14px}main{padding:14px 10px 40px}.fig{padding:10px 10px 8px}th,td{padding:5px 6px}.tiles{grid-template-columns:repeat(auto-fill,minmax(132px,1fr))}.tile .v{font-size:18px}.op td:first-child{min-width:132px}.tt td:first-child{min-width:150px}.tt td:last-child{min-width:240px}.pr td:nth-child(3){min-width:170px}.rl td:last-child{min-width:240px}svg text.od{display:none}}
@media print{body{background:#fff}main{max-width:none;padding:0}.fig,.fd,.ac,.tile,tr{break-inside:avoid}h2,h3,h4{break-after:avoid}.scroll{overflow:visible}nav{display:none}.fd[data-go]{cursor:auto}a{text-decoration:none}.part.hit>.hl{stroke:none}.hit{outline:0!important}}
`;

/** The icons, once, as symbols: every use is a same-document reference. */
export const SPRITE =
  `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>` +
  `<symbol id="i-error" viewBox="0 0 16 16"><circle cx="8" cy="8" r="7.5" fill="currentColor"/><path class="ig" d="M5.2 5.2l5.6 5.6M10.8 5.2l-5.6 5.6"/></symbol>` +
  `<symbol id="i-warn" viewBox="0 0 16 16"><path d="M8 .8l7.6 13.9H.4z" fill="currentColor"/><path class="ig w" d="M8 6v4M8 12.3v.2"/></symbol>` +
  `<symbol id="i-info" viewBox="0 0 16 16"><circle cx="8" cy="8" r="7.5" fill="currentColor"/><path class="ig n" d="M8 7.2v4.3M8 4.4v.2"/></symbol>` +
  `<symbol id="i-ok" viewBox="0 0 16 16"><path d="M3 8.5l3.2 3.2L13 4.8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></symbol>` +
  `</defs></svg>`;

/**
 * The script. It only adds comfort: a click on a finding scrolls to its part and outlines it, a
 * folded table that holds the part opens first, and a print opens every fold. With scripts off
 * the links still work and the part is outlined by `:target`.
 */
export const SCRIPT =
  `(function(){var d=document,last=null,shut=[];d.documentElement.classList.add('js');` +
  `function show(id){var el=d.getElementById(id);if(!el||!el.matches('.part,.fig,.fd,.ac'))return false;var p=el.parentNode;while(p&&p.nodeType===1){if(p.tagName==='DETAILS')p.open=true;p=p.parentNode}` +
  `if(last)last.classList.remove('hit');el.classList.remove('hit');el.getBoundingClientRect();el.classList.add('hit');last=el;el.scrollIntoView({block:el.getBoundingClientRect().height>innerHeight*.8?'start':'center',behavior:'smooth'});return true}` +
  `d.addEventListener('click',function(e){var t=e.target;if(!t.closest)return;var a=t.closest('a[href^="#"]');var c=a?null:t.closest('[data-go]');` +
  `if(c&&String(getSelection()))return;var id=a?a.getAttribute('href').slice(1):c?c.getAttribute('data-go'):'';` +
  `if(id&&show(id)){e.preventDefault();history.replaceState(null,'','#'+id)}});` +
  `if(location.hash)show(location.hash.slice(1));` +
  `addEventListener('beforeprint',function(){shut=[].slice.call(d.querySelectorAll('details:not([open])'));shut.forEach(function(x){x.open=true})});` +
  `addEventListener('afterprint',function(){shut.forEach(function(x){x.open=false});shut=[]})})();`;
