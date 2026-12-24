// 触れるデモの入口のページの動き（D0106）。ページの中に文字として埋めるので、ブラウザでそのまま動く JavaScript で書く。
// 段の文書は全部 HTML にあり、ここでは見せる段を替えるだけ。どの段かは #design のように場所に残す。何も送らず、何も保存しない。
export const DEMO_SCRIPT = `{
const $=(s)=>document.querySelector(s),$$=(s)=>[...document.querySelectorAll(s)];
const buttons=$$('.steps button'),panels=$$('[data-panel]'),keys=buttons.map((b)=>b.id.slice(5));
let now=-1;
function show(i){
  const before=now;now=i;
  buttons.forEach((b,n)=>{b.parentElement.classList.toggle('done',n<i);if(n===i)b.setAttribute('aria-current','step');else b.removeAttribute('aria-current')});
  panels.forEach((p,n)=>{p.hidden=n!==i});
  $$('.thread [data-from]').forEach((e)=>{const from=Number(e.dataset.from);e.hidden=from>i;e.classList.toggle('new',before>=0&&from>before&&from<=i)});
  $('#thread-empty').hidden=i>0;
  $('#now').textContent=buttons[i].querySelector('.name').textContent;
  $('#next').textContent=panels[i].dataset.next;
  $('#next').classList.toggle('main',i<panels.length-1);
  $('#prev').disabled=i===0;
}
function go(i){
  show(i);
  history.replaceState(null,'',i===0?'#run':'#'+keys[i]);
  const run=$('.steps');
  if(run.getBoundingClientRect().top<0)run.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'auto':'smooth'});
}
buttons.forEach((b,i)=>b.addEventListener('click',()=>go(i)));
$('#next').addEventListener('click',()=>go(now===panels.length-1?0:now+1));
$('#prev').addEventListener('click',()=>go(Math.max(0,now-1)));
const fromHash=()=>Math.max(0,keys.indexOf(location.hash.slice(1)));
addEventListener('hashchange',()=>show(fromHash()));
show(fromHash());

const tabs=$$('[role=tab]'),frame=$('#screen-frame'),osDark=matchMedia('(prefers-color-scheme:dark)');
const dark=()=>{const t=document.documentElement.dataset.theme;return t?t==='dark':osDark.matches};
let shown='';
function screen(){
  const tab=tabs.find((t)=>t.getAttribute('aria-selected')==='true'),src=dark()?tab.dataset.dark:tab.dataset.light;
  $('#screen-note').textContent=tab.dataset.note;$('#screen-open').href=src;
  $('#screen').setAttribute('aria-labelledby',tab.id);frame.title='拡張の画面：'+tab.textContent;
  if(src!==shown)frame.src=shown=src;
}
function pick(tab){tabs.forEach((t)=>{const on=t===tab;t.setAttribute('aria-selected',String(on));t.tabIndex=on?0:-1});screen()}
tabs.forEach((t,i)=>{
  t.addEventListener('click',()=>pick(t));
  t.addEventListener('keydown',(e)=>{
    const to={ArrowRight:(i+1)%tabs.length,ArrowLeft:(i+tabs.length-1)%tabs.length,Home:0,End:tabs.length-1}[e.key];
    if(to===undefined)return;
    e.preventDefault();pick(tabs[to]);tabs[to].focus();
  });
});
osDark.addEventListener('change',screen);
new MutationObserver(screen).observe(document.documentElement,{attributeFilter:['data-theme']});
screen();

$('#copy').addEventListener('click',async(e)=>{
  const b=e.currentTarget;
  try{await navigator.clipboard.writeText($('#install').textContent);b.textContent='コピーしました'}
  catch{getSelection().selectAllChildren($('#install'));b.textContent='選びました。コピーしてください'}
  setTimeout(()=>{b.textContent='コピー'},2500);
});
}`;
