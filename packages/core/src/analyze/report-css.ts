// The style sheet and the script of the HTML report.
//
// The look of the kit: a black page, off white text, lime as the one accent, hard edges (no
// rounded corner anywhere), no gradient. Amber and red appear only as the status of a line.
// Readable on a phone, printable (print turns the page light).

export const CSS = `
:root{--bg:#050603;--panel:#0b0e05;--panel2:#171d0c;--line:rgba(243,246,232,.16);--text:#f3f6e8;--muted:rgba(243,246,232,.64);--accent:#dcfa43;--on:#0e1203;--warn:#ffb84d;--fail:#ff6b6b;--mono:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}
*{box-sizing:border-box;border-radius:0}
html{background:var(--bg);color:var(--text);font:15px/1.5 ui-sans-serif,system-ui,-apple-system,"Segoe UI",Helvetica,Arial,sans-serif;-webkit-text-size-adjust:100%}
body{margin:0}
main{max-width:1120px;margin:0 auto;padding:28px 20px 72px}
a{color:inherit;text-decoration-color:var(--accent);text-underline-offset:3px}
a:hover{color:var(--accent)}
h1{font-size:clamp(26px,5vw,44px);line-height:1.05;letter-spacing:-.02em;margin:0 0 6px;text-transform:uppercase;font-weight:800}
h2{font-size:13px;letter-spacing:.14em;text-transform:uppercase;font-weight:700;margin:44px 0 12px;padding-top:12px;border-top:2px solid var(--text)}
h2 small{font-weight:400;letter-spacing:0;text-transform:none;color:var(--muted);font-size:13px;margin-left:10px}
h3{font-size:17px;margin:0;font-weight:700;line-height:1.25}
h4{font-size:15px;margin:0 0 2px;font-weight:700}
h5{font-size:12px;letter-spacing:.1em;text-transform:uppercase;margin:20px 0 6px;font-weight:700;color:var(--muted)}
p{margin:6px 0}
.sub,.x{color:var(--muted);font-size:13.5px}
code{font-family:var(--mono);font-size:.92em}
.mk{font-family:var(--mono);font-weight:700;margin-right:5px}
.mk.pass{color:var(--accent)}.mk.warn{color:var(--warn)}.mk.fail{color:var(--fail)}.mk.skip{color:var(--muted)}
.verdict{border:2px solid var(--text);padding:18px 20px;margin-top:22px;background:var(--panel)}
.verdict.pass{border-color:var(--accent)}.verdict.warn{border-color:var(--warn)}.verdict.fail{border-color:var(--fail)}
.verdict .k{font-size:12px;letter-spacing:.14em;text-transform:uppercase;color:var(--muted);margin:0}
.verdict .t{font-size:clamp(24px,4.4vw,38px);font-weight:800;line-height:1.1;margin:2px 0 6px;text-transform:uppercase;letter-spacing:-.01em}
.verdict.pass .t{color:var(--accent)}.verdict.warn .t{color:var(--warn)}.verdict.fail .t{color:var(--fail)}
.profile{margin:14px 0 0;padding:0;list-style:none;border-top:1px solid var(--line)}
.profile li{display:grid;grid-template-columns:210px 1fr;gap:4px 16px;padding:8px 0;border-bottom:1px solid var(--line)}
.profile b{font-family:var(--mono)}
.profile small{display:block;color:var(--muted);font-family:inherit;font-weight:400}
ol.fixes{list-style:none;margin:0;padding:0;counter-reset:f}
ol.fixes>li{counter-increment:f;display:grid;grid-template-columns:44px 1fr;border:1px solid var(--line);border-left:4px solid var(--warn);background:var(--panel);margin:0 0 8px}
ol.fixes>li.error{border-left-color:var(--fail)}
ol.fixes>li::before{content:counter(f);font:800 22px/1 var(--mono);padding:14px 0 0 12px;color:var(--muted)}
.fx{padding:12px 14px 12px 0;min-width:0}
.fx h3{font-size:15.5px;font-weight:600}
.fx dl,.why{display:grid;grid-template-columns:max-content 1fr;gap:3px 12px;margin:8px 0 0;font-size:13.5px}
.fx dt,.why dt{color:var(--muted);font-size:11.5px;letter-spacing:.08em;text-transform:uppercase;padding-top:2px}
.fx dd,.why dd{margin:0;min-width:0}
.chips{display:inline-flex;flex-wrap:wrap;gap:4px;margin-left:8px;vertical-align:middle}
.chip{font:600 11.5px/1.5 var(--mono);border:1px solid var(--line);padding:0 6px;color:var(--muted)}
.nums{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,330px),1fr));gap:8px}
.num{border:1px solid var(--line);background:var(--panel);padding:14px 14px 12px;min-width:0;display:flex;flex-direction:column}
.num.warn{border-top:3px solid var(--warn)}.num.fail{border-top:3px solid var(--fail)}.num.pass,.num.skip{border-top:3px solid var(--accent)}
.num .q{color:var(--muted);font-size:12.5px;margin:0 0 8px}
.vals{width:100%;border-collapse:collapse;margin:0 0 8px}
.vals td{padding:4px 0;border-top:1px solid var(--line);vertical-align:baseline}
.vals td.m{font-family:var(--mono);font-size:12.5px;color:var(--muted);width:1%;white-space:nowrap;padding-right:12px}
.vals td.v{font:700 17px/1.3 var(--mono);white-space:nowrap}
.vals td.v .mk{font-size:13px;margin:0 0 0 6px}
.vals tr.note td{border-top:0;padding:0 0 6px;font-size:12.5px;color:var(--muted)}
.vals tr.warn td.v{color:var(--warn)}.vals tr.fail td.v{color:var(--fail)}.vals tr.skip td.v{color:var(--muted);font-weight:400}
.why{border-top:1px solid var(--line);padding-top:8px;margin-top:auto}
.cov{list-style:none;margin:0;padding:0}
.cov li{display:grid;grid-template-columns:26px 1fr;padding:9px 0;border-bottom:1px solid var(--line)}
.cov li b{font-weight:700}
.cov li p{margin:1px 0 0;color:var(--muted);font-size:13.5px}
.tally{font-family:var(--mono);font-size:13px;color:var(--muted)}
details{margin:8px 0}
summary{cursor:pointer;font-weight:700;padding:9px 12px;border:1px solid var(--line);background:var(--panel);list-style-position:inside}
summary:hover{border-color:var(--accent)}
details[open]>summary{border-bottom-color:transparent}
details.mode>summary{font-size:16px;border-color:var(--text)}
details.mode>summary small{font-weight:400;color:var(--muted);margin-left:8px}
details.mode>div,details.sec,details.more>div{padding:4px 0 0 14px;border-left:1px solid var(--line);margin-left:6px}
details.sec{padding-left:0;border-left:0;margin-left:0}
details.sec>*:not(summary){margin-left:14px}
details.tb>summary,details.more>summary{font-weight:400;font-size:13px;color:var(--muted);border:0;background:none;padding:4px 0}
.fig{margin:14px 0;padding:14px;border:1px solid var(--line);background:var(--panel);min-width:0}
.fig figcaption p{color:var(--muted);font-size:13px;margin:2px 0 10px}
.lg{display:flex;flex-wrap:wrap;gap:4px 16px;font-size:12px;color:var(--muted);margin:0 0 6px}
.lg i{display:inline-block;width:10px;height:10px;margin-right:6px}
.plot{overflow:visible}
svg.ch{display:block;overflow:visible}
svg.o{overflow:visible}
svg text{font:11px var(--mono);fill:var(--muted)}
svg text.lb{fill:var(--text);font-size:11.5px}
svg text.vl{fill:var(--text);font-size:11.5px}
svg text.in{font-weight:700;fill:var(--on)}
svg text.in.s2,svg text.in.tr{fill:var(--text)}
svg text.ha{paint-order:stroke;stroke:var(--panel);stroke-width:4px;stroke-linejoin:miter}
.s1{fill:var(--accent);background:var(--accent)}
.s2{fill:rgba(243,246,232,.38);background:rgba(243,246,232,.38)}
.s3{fill:var(--text);background:var(--text)}
.s1a{fill:rgba(220,250,67,.16)}
.fw{fill:var(--warn);background:var(--warn)}.fe{fill:var(--fail);background:var(--fail)}
.tr{fill:var(--panel2)}
.gl{stroke:var(--line);stroke-width:1}.ax{stroke:var(--muted);stroke-width:1}
.rf{stroke:var(--text);stroke-width:1;stroke-dasharray:3 3}
.gap{stroke:var(--panel);stroke-width:2}
.ln{fill:none;stroke-width:2;vector-effect:non-scaling-stroke}
.ln.s1{stroke:var(--accent);fill:none}
.scroll{overflow-x:auto;margin:8px 0}
table{border-collapse:collapse;width:100%;font-size:13px}
th,td{text-align:left;padding:6px 10px 6px 0;border-bottom:1px solid var(--line);vertical-align:top}
th{font-size:11.5px;letter-spacing:.06em;text-transform:uppercase;color:var(--muted);font-weight:600;white-space:nowrap}
td.n,th.n{text-align:right;white-space:nowrap;font-family:var(--mono)}
table.wrap td.n,table.kv td.n{white-space:normal}
table.wrap td.n,table.wrap th.n{text-align:left}
table.wrap td:first-child{width:34%}
table.kv td:first-child{width:46%}
table.kv td.n{text-align:left}
td small{display:block;color:var(--muted);font-size:12px}
td.bc{min-width:120px}
table.bars td:first-child{white-space:nowrap}
table.bars th.n{text-align:left}
table.bars th.n:nth-last-child(-n+2){text-align:right}
.vals td.m{min-width:84px}
.bv{display:flex;align-items:center;gap:8px;font-family:var(--mono)}
.bv>span{flex:0 0 4.6em;text-align:right;white-space:nowrap}
.bv>svg{flex:1 1 auto;min-width:44px;display:block}
ul.plain{margin:6px 0;padding-left:18px}
ul.plain li{margin:4px 0}
ul.notes{list-style:none;margin:6px 0;padding:0}
ul.notes li{padding:7px 0;border-bottom:1px solid var(--line);font-size:13.5px}
ul.notes li small{display:block;color:var(--muted)}
footer.pg{margin-top:48px;padding-top:12px;border-top:2px solid var(--text);font-size:12.5px;color:var(--muted)}
:target{outline:2px solid var(--accent);outline-offset:3px}
@media (max-width:560px){html{font-size:14px}main{padding:16px 12px 48px}.fig{padding:10px}ol.fixes>li{grid-template-columns:34px 1fr}.fx dl,.why{grid-template-columns:1fr}.profile li{grid-template-columns:1fr}svg text.od{display:none}}
@media print{:root{--bg:#fff;--panel:#fff;--panel2:#e9ecdf;--line:rgba(0,0,0,.2);--text:#0e1203;--muted:rgba(14,18,3,.68);--accent:#5d7200;--on:#fff;--warn:#9a5b00;--fail:#b3261e}main{max-width:none;padding:0}.fig,.num,ol.fixes>li,tr{break-inside:avoid}h2,h3,h4,h5{break-after:avoid}.scroll{overflow:visible}summary{border:0;padding-left:0}}
`;

/**
 * The script. It only adds comfort: a link to a part that is inside a folded block opens the
 * block first, and a print opens every fold. With scripts off the page reads the same.
 */
export const SCRIPT =
  `(function(){var d=document,shut=[];` +
  `function show(id){var el=id&&d.getElementById(id);if(!el)return;var p=el;while(p&&p.nodeType===1){if(p.tagName==='DETAILS')p.open=true;p=p.parentNode}el.scrollIntoView({block:'start'})}` +
  `d.addEventListener('click',function(e){var a=e.target.closest&&e.target.closest('a[href^="#"]');if(a)setTimeout(function(){show(a.getAttribute('href').slice(1))},0)});` +
  `if(location.hash)show(location.hash.slice(1));` +
  `addEventListener('beforeprint',function(){shut=[].slice.call(d.querySelectorAll('details:not([open])'));shut.forEach(function(x){x.open=true})});` +
  `addEventListener('afterprint',function(){shut.forEach(function(x){x.open=false});shut=[]})})();`;
