"""Build a private, self-contained review file from audited Git snapshots."""
import json, io, tarfile, subprocess, sys, base64
from pathlib import Path

report = json.loads(Path('docs/film-frame-audit.json').read_text())
frames = []
for film in report:
    n = film['film']
    blobs = subprocess.check_output(['git','archive',film['commit'],f'docs/films/film-{n}/frames'])
    with tarfile.open(fileobj=io.BytesIO(blobs)) as ar:
        for e in ar:
            if not e.isfile() or not e.name.lower().endswith('.jpg'):
                continue
            name = Path(e.name).name
            if name in film['excludedFromReference']:
                continue
            frames.append([n,name,base64.b64encode(ar.extractfile(e).read()).decode()])
html = """<!doctype html><html lang=en><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1">
<title>Raj · Five-film reference review</title>
<style>
body{margin:0 auto;background:#111623;color:#e8ebf6;font:15px system-ui;max-width:1320px;padding:20px}
h1{font-size:clamp(22px,4vw,36px);margin:6px 0}b{color:#ffca70}nav{position:sticky;top:0;background:#111623;padding:12px 0;display:flex;gap:6px;flex-wrap:wrap;z-index:1}
input,button{font:inherit;color:inherit;padding:9px 13px;border:1px solid #435270;background:#222c41;border-radius:7px}
button{cursor:pointer}button[aria-pressed=true]{background:#ffc76b;color:#181a22}input{flex:1;min-width:140px}
main{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(290px,100%),1fr));gap:14px}
figure{margin:0;background:#1d273b;overflow:hidden;border-radius:8px;cursor:zoom-in}figcaption{padding:10px;font-size:13px}img{width:100%;display:block;aspect-ratio:16/9;object-fit:contain;background:#05070a}
dialog{background:#121a2e;color:white;width:min(80vw,960px);border:none}dialog::backdrop{background:#03060ee8}p{line-height:1.5;color:#bac6dd}footer{display:flex;gap:10px;align-items:center;padding:16px 0;justify-content:center}
</style>
<b>MY NAME IS RAJ &nbsp; / &nbsp; REFERENCE LIBRARY</b><h1>Five-film frame review</h1>
<p>Individual captures from the uploaded branches. Search by filename, character, or time such as 00-58. Five frames flagged for manual review in Film 3 are omitted. Use the arrow keys to compare shots in the enlarged view.</p>
<nav></nav><p id=summary></p><details><summary>Gaps longer than 10 seconds</summary><p id=gaps></p></details><br><main></main>
<footer><button id=prev>Previous</button><span id=count></span><button id=next>Next</button></footer>
<dialog><img alt=""><p></p><button>Close</button></dialog>
<script>
const data=FRAME_DATA, stats=AUDIT_DATA, el=q=>document.querySelector(q), modal=el('dialog');
let film=1,page=0,filtered=[],idx=0;
const search=document.createElement('input');search.placeholder='Search this film';search.oninput=()=>{page=0;render()};
function time(t){return Math.floor(t/60)+':'+String(t%60).padStart(2,'0')}
function caption(row){return row[1].slice(0,8).replaceAll('-',':')+'   ·   '+row[1].slice(9,-4).replaceAll('-',' ')}
function src(row){return 'data:image/jpeg;base64,'+row[2]}
function openShot(i){idx=i;el('dialog img').src=src(filtered[i]);el('dialog p').textContent=caption(filtered[i]);if(!modal.open)modal.showModal()}
function render(){
  let r=stats[film-1],rows=r.gapsOver10s_LengthStartEnd;
  filtered=data.filter(f=>f[0]===film && f[1].includes(search.value.toLowerCase().trim().replaceAll(':','-').replaceAll(' ','-')));
  document.querySelectorAll('nav button').forEach((b,i)=>b.setAttribute('aria-pressed',i===film-1));
  el('#summary').textContent=r.decodedFrames+' images decoded · '+r.decodedStoryboardTiles+' storyboard sheets checked · '+r.identicalPixels.length+' identical pairs · '+r.invalid.length+' unreadable · '+filtered.length+' shown';
  el('#gaps').textContent=rows.map(([len,a,b])=>time(a)+'–'+time(b)+' ('+len+'s)').join('  /  ')||'No gaps longer than 10 seconds';
  el('main').replaceChildren();
  filtered.slice(page*24,page*24+24).forEach((f,i)=>{
    let card=document.createElement('figure'),img=document.createElement('img'),cap=document.createElement('figcaption');
    img.src=src(f);cap.textContent=caption(f);card.append(img,cap);card.tabIndex=0;card.onclick=()=>openShot(page*24+i);card.onkeydown=e=>{if(e.key==='Enter')card.click()};el('main').append(card)
  });
  el('#prev').disabled=page===0;el('#next').disabled=page*24+24>=filtered.length;el('#count').textContent=(page+1)+' / '+Math.max(1,Math.ceil(filtered.length/24));
}
stats.forEach(r=>{let b=document.createElement('button');b.textContent='Film '+r.film;b.onclick=()=>{film=r.film;page=0;search.value='';render();scrollTo(0,0)};el('nav').append(b)});
el('nav').append(search);el('#prev').onclick=()=>{page--;render();scrollTo(0,0)};el('#next').onclick=()=>{page++;render();scrollTo(0,0)};
el('dialog button').onclick=()=>modal.close();modal.onkeydown=e=>{if(e.key==='ArrowRight'&&idx+1<filtered.length)openShot(idx+1);if(e.key==='ArrowLeft'&&idx>0)openShot(idx-1)};render();
</script></html>"""
Path(sys.argv[1]).write_text(html.replace('AUDIT_DATA',json.dumps(report).replace('<','\\u003c')).replace('FRAME_DATA',json.dumps(frames).replace('<','\\u003c')))
print(len(frames),'indexed frames')
