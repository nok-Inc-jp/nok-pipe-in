// 触れるデモの入口のページの見た目（D0106）。色・文字・間隔は役の名前で呼び、明るい・暗いは light-dark() で切り替える。
// 白地に藍 1 色、太さと余白で強弱を付ける。状態は色だけで伝えず、形と言葉を添える。動きは段を進めたときの手がかりだけ。
export const DEMO_CSS = `
:root{color-scheme:light dark;
--bg:light-dark(#ffffff,#14161a);--panel:light-dark(#ffffff,#1d2026);--col:light-dark(#f3f5f7,#191c21);
--line:light-dark(#e3e7ec,#333842);--line-strong:light-dark(#7f8995,#7b8490);
--fg:light-dark(#1f2328,#eceff3);--muted:light-dark(#5b6470,#a3acb8);
--ai:light-dark(#1f3f6e,#8fb0e6);--ai-hover:light-dark(#18325a,#a8c2ee);--ai-soft:light-dark(#e8eef6,#1c2b45);--ai-text:light-dark(#1b3a66,#b3cdf5);--on-ai:light-dark(#ffffff,#0e1a2d);
--bad-soft:light-dark(#fbe2df,#4a1f1c);--bad-text:light-dark(#9a1f18,#ffb4ab);
--ok-soft:light-dark(#e3f1e3,#1e3a20);--ok-text:light-dark(#22652a,#a5d6a7);
--warn-soft:light-dark(#fbefd5,#3d2f10);--warn-text:light-dark(#734a00,#f1cf8a);
--quiet:light-dark(#f3f5f7,#262a31);--quiet-text:light-dark(#55606c,#c0c7d1);
--disabled-bg:light-dark(#eef0f3,#262a31);--disabled-fg:light-dark(#8b95a1,#7b8490);
--display:clamp(26px,3.4vw,32px);--title:22px;--heading:18px;--body:16px;--small:13px;
--mono:ui-monospace,"SF Mono",Menlo,Consolas,monospace}
:root[data-theme=light]{color-scheme:light}:root[data-theme=dark]{color-scheme:dark}
*{box-sizing:border-box;min-width:0}
body{margin:0;background:var(--bg);color:var(--fg);font:var(--body)/1.75 "Hiragino Sans","Hiragino Kaku Gothic ProN","BIZ UDPGothic","Yu Gothic UI",Meiryo,"Noto Sans JP",system-ui,sans-serif;line-break:strict;word-break:auto-phrase;overflow-wrap:anywhere}
h1,h2,h3,h4,p,ol,ul,dl,dd{margin:0}ol,ul{padding:0;list-style:none}
h1,h2,h3,h4{line-height:1.45;font-weight:700;text-wrap:balance}
h1{font-size:var(--display)}h2{font-size:var(--title)}h3{font-size:var(--heading)}h4{font-size:var(--body)}
.small{font-size:var(--small);color:var(--muted)}
code{font-family:var(--mono);font-size:.875em}
a{color:var(--ai);text-underline-offset:3px}
button{font:inherit;color:inherit;cursor:pointer}
:focus-visible{outline:2px solid var(--ai);outline-offset:2px}
.ic{width:16px;height:16px;flex:none;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
.wrap{max-width:1200px;margin-inline:auto;padding-inline:24px}
.top{display:flex;align-items:center;justify-content:space-between;padding-block:12px}
.logo img{display:block}.on-dark{display:none!important}
.ext{display:inline-flex;align-items:center;gap:4px;min-height:44px;white-space:nowrap}
.intro{padding-block:48px 32px}
.lead{max-width:38em;text-wrap:pretty;margin-top:16px;color:var(--muted)}

.run{padding-bottom:64px;scroll-margin-top:16px}
.ask{display:flex;flex-wrap:wrap;gap:4px 16px;align-items:baseline;margin-bottom:24px}
.steps{display:grid;grid-template-columns:repeat(6,1fr);isolation:isolate}
.steps li{position:relative}
.steps li+li::before{content:"";z-index:-1;position:absolute;top:27px;left:-50%;width:100%;height:2px;background:var(--line)}
.steps li.done+li::before{background:var(--ai)}
.steps button{display:grid;justify-items:center;align-content:start;gap:4px;width:100%;min-height:44px;height:100%;padding:16px 4px 12px;border:0;border-radius:8px;background:none;text-align:center;line-height:1.45}
.steps button:hover .dot{border-color:var(--ai)}.steps button:hover .name{color:var(--ai)}
.dot{display:grid;place-items:center;width:24px;height:24px;border-radius:999px;border:2px solid var(--line-strong);background:var(--bg);color:transparent}
.name{font-weight:700}.cap{font-size:var(--small);color:var(--muted)}
.steps .done .dot{border-color:var(--ai);background:var(--ai);color:var(--on-ai)}
.steps [aria-current] .dot{border-color:var(--ai);box-shadow:inset 0 0 0 4px var(--bg);background:var(--ai);color:transparent}
.steps [aria-current] .name{color:var(--ai);text-decoration:underline;text-decoration-thickness:2px;text-underline-offset:6px}

.bar{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px 24px;margin-top:16px;padding-block:16px;border-top:1px solid var(--line)}
.bar h3{font-size:var(--title)}
.acts{display:flex;flex-wrap:wrap;gap:12px}
.btn{min-height:44px;padding:8px 16px;border:1px solid var(--line-strong);border-radius:8px;background:var(--panel)}
.btn:hover{background:var(--col)}.btn:active{transform:translateY(1px)}
.btn.main{border-color:var(--ai);background:var(--ai);color:var(--on-ai);font-weight:700}
.btn.main:hover{background:var(--ai-hover)}
.btn:disabled{border-color:transparent;background:var(--disabled-bg);color:var(--disabled-fg);cursor:default;transform:none}

.bench{display:grid;grid-template-columns:minmax(0,1.35fr) minmax(0,1fr);gap:32px 48px;align-items:start}
.file{color:var(--muted);line-height:1.45}
.md{display:grid;gap:12px;margin-top:12px}
.md h3{font-size:var(--heading)}.md h4{margin-top:12px}
.md ul,.md ol{display:grid;gap:8px;padding-left:1.25em;list-style:disc}.md ol{list-style:decimal}
.md .md-table{overflow-x:auto}
.md table,.md .md-table table{width:100%;border-collapse:collapse;line-height:1.6}
.md th,.md td{padding:8px 12px 8px 0;border-bottom:1px solid var(--line);text-align:left;vertical-align:top}
.md th{font-size:var(--small);color:var(--muted);white-space:nowrap}
.md td{min-width:4em}.md td:first-child{white-space:nowrap}
.log{margin-top:32px;padding-top:16px;border-top:1px solid var(--line)}
.log ol{display:grid;gap:8px;margin-top:12px}
.log li{display:flex;flex-wrap:wrap;gap:4px 12px;align-items:baseline}
.tag{display:inline-flex;align-items:center;gap:4px;align-self:start;padding:2px 8px;border-radius:6px;font-size:var(--small);line-height:1.5;font-weight:700;white-space:nowrap}
.tag .ic{width:14px;height:14px}
.quiet{background:var(--quiet);color:var(--quiet-text)}.ok{background:var(--ok-soft);color:var(--ok-text)}
.bad{background:var(--bad-soft);color:var(--bad-text)}.warn{background:var(--warn-soft);color:var(--warn-text)}

.thread{padding:24px;border-radius:12px;background:var(--col)}
.thread>ol{display:grid;gap:24px;margin-top:16px}
.thread>ol>li+li{padding-top:24px;border-top:1px solid var(--line)}
.empty{margin-top:12px;color:var(--muted)}
.ac{line-height:1.6}.ac b{margin-right:8px;color:var(--ai-text)}
.thread dl{display:grid;gap:8px;margin-top:12px}
.thread dl>div{display:grid;grid-template-columns:6em minmax(0,1fr);gap:8px;line-height:1.6}
.thread dt{padding-top:2px;font-size:var(--small);color:var(--muted)}
.why{display:block;font-size:var(--small);color:var(--muted)}
.check{display:block}.check+.check{margin-top:8px}
.new{animation:in .25s cubic-bezier(0,0,.2,1)}
@keyframes in{from{opacity:0;transform:translateY(4px)}}

.screens,.start,footer{padding-bottom:64px}
.screens::before,.start::before,footer::before{content:"";display:block;height:1px;margin-bottom:64px;background:var(--line)}
.screens>p,.start>p{max-width:38em;margin-top:12px}
.tabs{display:flex;gap:24px;overflow-x:auto;margin-top:24px;border-bottom:1px solid var(--line)}
.tabs button{flex:none;min-height:44px;padding:8px 0;border:0;border-bottom:3px solid transparent;background:none;color:var(--muted)}
.tabs button:hover{color:var(--fg)}
.tabs [aria-selected=true]{border-color:var(--ai);color:var(--ai);font-weight:700}
.screen .cap{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:4px 24px;padding-block:12px;font-size:var(--body)}
iframe{display:block;width:100%;height:min(720px,80vh);border:1px solid var(--line);border-radius:12px;background:var(--col)}
.code{position:relative;margin-block:24px 12px;border-radius:12px;background:var(--col)}
.code .btn{position:absolute;top:12px;right:12px}
pre{margin:0;padding:24px;padding-top:68px;overflow-x:auto;border-radius:12px;line-height:1.75;word-break:normal;overflow-wrap:normal}
footer{padding-bottom:32px}footer::before{margin-bottom:32px}
[hidden]{display:none!important}

@media(max-width:860px){.bench{grid-template-columns:minmax(0,1fr)}.run,.screens,.start{padding-bottom:48px}.screens::before,.start::before{margin-bottom:48px}}
@media(max-width:640px){.wrap{padding-inline:16px}.intro{padding-block:32px 24px}
.steps{grid-template-columns:repeat(3,1fr);row-gap:8px}.steps li:nth-child(4)::before{display:none}
.acts{width:100%}.acts .btn{flex:1 1 auto}.thread{padding:16px}
.md td:first-child{white-space:normal}.md table{font-size:14px}}
@media(prefers-color-scheme:dark){:root:not([data-theme=light]) .on-dark{display:block!important}:root:not([data-theme=light]) .on-light{display:none}}
:root[data-theme=dark] .on-dark{display:block!important}:root[data-theme=dark] .on-light{display:none}
@media(prefers-reduced-motion:reduce){.new{animation:none}.btn:active{transform:none}}
`;
