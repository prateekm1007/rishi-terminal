import { chromium } from 'playwright';
import fs from 'fs'; import crypto from 'crypto';
const B='https://ri-2ee86e92ce714a90a2695afa519769ee.ecs.ap-southeast-2.on.aws';
fs.mkdirSync(OUT+'/shots',{recursive:true}); fs.mkdirSync(OUT+'/text',{recursive:true});
const SHARD=process.env.SHARD; const T0=Date.now(); const late=()=>Date.now()-T0>17*60e3;
const OUT='out2/'+SHARD;
const R={start:new Date().toISOString(),pages:{},flows:{},perf:{}};
const save=()=>fs.writeFileSync(OUT+'/report.json',JSON.stringify(R,null,1));
const slug=p=>(p.replace(/[^a-z0-9]+/gi,'_').replace(/^_|_$/g,'')||'home');
const br=await chromium.launch();
const SKIP=/sign ?(in|up|out)|log ?(in|out)|pay|subscribe|checkout|upgrade|delete|buy|google|razorpay|start free|get pro/i;
async function ctx(o={}){ const c=await br.newContext({viewport:{width:1440,height:900},locale:'en-IN',timezoneId:'Asia/Kolkata',...o});
  await c.route(/\/api\/(payment|auth|account|alerts)/, r=>r.request().method()==='GET'?r.continue():r.abort()); return c; }
function watch(p,rec){ p.on('console',m=>{if(m.type()==='error'&&rec.console.length<12)rec.console.push(m.text().slice(0,200))});
  p.on('pageerror',e=>rec.errors.push(String(e).slice(0,200)));
  p.on('response',r=>{if(r.status()>=400&&rec.bad.length<20)rec.bad.push(r.status()+' '+r.url().replace(B,'').slice(0,140))}); }
const go=async(p,u)=>{const r=await p.goto(B+u,{waitUntil:'domcontentloaded',timeout:45000});await p.waitForLoadState('networkidle',{timeout:12000}).catch(()=>{});await p.waitForTimeout(900);const ok=p.getByRole('button',{name:/I Understand/i}); if(await ok.count()){R.disclaimerSeen=true; await ok.first().click({timeout:3000}).catch(()=>{}); await p.waitForTimeout(400)} return r};
const sig=p=>p.evaluate(()=>location.href+'|'+document.documentElement.className+document.documentElement.getAttribute('data-theme')+'|'+window.scrollY+'|'+[...document.body.querySelectorAll('main, [role=dialog], nav')].map(e=>e.innerHTML).join('')).then(s=>crypto.createHash('md5').update(s).digest('hex'));
const SEL='button, [role=tab], [role=button], summary, select, main a[href^="#"], a[href*="?tab="]';
const list=p=>p.$$eval(SEL,els=>els.map((e,i)=>({i,t:(e.innerText||e.getAttribute('aria-label')||e.title||'').trim().replace(/\s+/g,' ').slice(0,50),tag:e.tagName,dis:e.disabled||e.getAttribute('aria-disabled')==='true',vis:!!(e.offsetWidth&&e.offsetHeight)})));
async function audit(path,{click=true,shot=true}={}){
  const rec={console:[],errors:[],bad:[],clicks:[]}; R.pages[path]=rec;
  const c=await ctx(); const p=await c.newPage(); watch(p,rec);
  try{ const t=Date.now(); const r=await go(p,path); rec.ms=Date.now()-t; rec.status=r?.status(); rec.final=p.url().replace(B,''); rec.title=await p.title();
    rec.h=await p.$$eval('h1,h2,h3',e=>e.map(x=>x.tagName+' '+x.innerText.trim().replace(/\s+/g,' ').slice(0,70)).slice(0,45));
    rec.links=await p.$$eval('a[href^="/"]',e=>[...new Set(e.map(a=>a.getAttribute('href')))].slice(0,150));
    fs.writeFileSync(`${OUT}/text/${slug(path)}.txt`,(await p.innerText('body')).slice(0,30000));
    if(shot) await p.screenshot({path:`${OUT}/shots/${slug(path)}.jpg`,type:'jpeg',quality:45,fullPage:true}).catch(()=>{});
    if(click){ const items=(await list(p)).filter(x=>x.vis); rec.controls=items.length; const seen={};
      for(const it of items.slice(0,60)){ const key=it.tag+it.t; seen[key]=(seen[key]||0)+1; if(seen[key]>2)continue;
        if(late()){rec.cut=true;break} if(it.dis){rec.clicks.push([it.t,'disabled']);continue} if(SKIP.test(it.t)){rec.clicks.push([it.t,'skipped']);continue} if(it.tag==='SELECT')continue;
        try{ const before=await sig(p); const u=p.url(); const h=(await p.$$(SEL))[it.i]; if(!h){rec.clicks.push([it.t,'gone']);continue}
          await h.click({timeout:2500}); await p.waitForTimeout(700); const after=await sig(p);
          const dlg=await p.$$eval('[role=dialog]',d=>d.filter(e=>e.offsetWidth).map(e=>e.innerText.replace(/\s+/g,' ').slice(0,160)));
          let res=p.url()!==u?'nav '+p.url().replace(B,''):dlg.length?'dialog: '+dlg[0]:after!==before?'changed':'NO-EFFECT';
          rec.clicks.push([it.t,res]);
          await p.waitForTimeout(900); if(dlg.length){await p.keyboard.press('Escape');await p.waitForTimeout(300); if(await p.$('[role=dialog]:visible'))await go(p,path);}
          if(p.url().split('#')[0]!==u.split('#')[0]) await go(p,path);
        }catch(e){rec.clicks.push([it.t,'ERR '+String(e.message).split('\n')[0].slice(0,100)]); await go(p,path).catch(()=>{})}
      } }
  }catch(e){rec.fatal=String(e).slice(0,200)}
  await c.close(); save(); }
async function looks(path){ const out={};
  for(const [n,o] of [['m390',{viewport:{width:390,height:844},isMobile:true,hasTouch:true}],['dark',{colorScheme:'dark'}],['m390dark',{viewport:{width:390,height:844},isMobile:true,hasTouch:true,colorScheme:'dark'}]]){
    const c=await ctx(o); const p=await c.newPage(); try{ await go(p,path);
      out[n]=await p.evaluate(()=>({overflow:document.documentElement.scrollWidth-innerWidth,small:[...document.querySelectorAll('button,a,[role=tab],summary,input,select')].filter(e=>{const r=e.getBoundingClientRect();return r.width&&r.height&&(r.height<44||r.width<44)}).length,total:document.querySelectorAll('button,a,[role=tab],summary,input,select').length,bg:getComputedStyle(document.body).backgroundColor}));
      await p.screenshot({path:`${OUT}/shots/${slug(path)}_${n}.jpg`,type:'jpeg',quality:45});}catch(e){out[n]=String(e).slice(0,100)} await c.close(); }
  (R.pages[path]||={}).looks=out; save(); }

const P={a:['/','/stocks','/news','/alerts','/pricing','/chat'],b:['/stock/RELIANCE','/stock/DIXON','/stock/TCS'],c:['/bonds','/forex','/crypto','/commodities','/commodities/GOLD','/crypto/BTC','/forex/USDINR'],d:['/rishis','/lab','/pulse','/index','/fno','/investors','/methodology']};
if(SHARD!=='e'){ for(const u of P[SHARD]){ if(late())break; await audit(u); await new Promise(r=>setTimeout(r,5000)); }
 if(SHARD==='c'){ const f=[...new Set(Object.values(R.pages).flatMap(x=>x.links||[]))]; const l=f.find(x=>/^\/bonds\/(?!screener|rishis)[^?#]+$/.test(x)); if(l&&!late()) await audit(l); R.bondDetailLink=l||null; }
} else {
for(const u of ['/stock/LUPIN','/stock/PATANJALI','/commodities/ZINC','/auth/signin','/evidence-fixtures']) await audit(u,{click:false});
// row entry points
for(const u of ['/stocks','/bonds','/forex','/crypto','/commodities','/index','/']){ const c=await ctx(); const p=await c.newPage(); try{ await go(p,u);
    const n=await p.locator('main tbody tr').count(); let res='no table rows';
    if(n){ const row=p.locator('main tbody tr').first(); await row.click({position:{x:20,y:10}}); await p.waitForTimeout(2500); res={rows:n,after:p.url().replace(B,''),rowText:''};
      res.dialog=await p.$$eval('[role=dialog]',d=>d.filter(e=>e.offsetWidth).map(e=>e.innerText.slice(0,200)));
      await go(p,u); res.focusableRows=await p.locator('main tbody tr[tabindex], main tbody tr a, main tbody tr button').count(); }
    R.flows['rows '+u]=res;}catch(e){R.flows['rows '+u]=String(e).slice(0,150)} await c.close(); save(); }
// screener back-state
{ const c=await ctx(); const p=await c.newPage(); try{ await go(p,'/stocks'); const inp=p.locator('main input').first(); await inp.fill('TATA'); await p.waitForTimeout(1500);
    const a=p.locator('main a[href^="/stock/"]').first(); const href=await a.getAttribute('href'); await a.click(); await p.waitForURL(/\/stock\//,{timeout:15000}); await p.waitForTimeout(2000);
    const back=p.getByText(/back to (screener|stocks)/i).first(); const had=await back.count(); if(had) await back.click(); else await p.goBack(); await p.waitForTimeout(3000);
    R.flows.backState={href,hadBackButton:had>0,url:p.url().replace(B,''),query:await p.locator('main input').first().inputValue()};
  }catch(e){R.flows.backState=String(e).slice(0,200)} await c.close(); save(); }
// chat + stock intervals
for(const s of ['RELIANCE','DIXON']){ const c=await ctx(); const p=await c.newPage(); const f={}; R.flows['stock '+s]=f; try{ await go(p,'/stock/'+s);
    f.timeframes={}; for(const tf of ['1D','1W','1M','3M','6M','1Y','3Y','5Y','MAX']){ const b=p.getByRole('button',{name:tf,exact:true}).first(); if(!await b.count()){f.timeframes[tf]='missing';continue}
      await b.click(); await p.waitForTimeout(2500); const t=await p.innerText('main'); f.timeframes[tf]={hud:(t.match(/(BAR|Bar)[^\n]*\n?[^\n]{0,80}/)||[''])[0].replace(/\s+/g,' ').slice(0,100),unavailable:(t.match(/[^\n]*(unavailable|no data|could not)[^\n]*/i)||[''])[0].slice(0,100)}; }
    const q=p.locator('main textarea, main input[type=text]').last(); if(await q.count()){ await q.scrollIntoViewIfNeeded(); if(await q.isEnabled()){ const before=(await p.innerText('main')).length; await q.fill('What does the chart show and what data is it based on?'); await q.press('Enter'); await p.waitForTimeout(20000); f.chat=(await p.innerText('main')).slice(before-600).slice(-1400); } else f.chat='input disabled'; } else f.chat='no chat input';
  }catch(e){f.err=String(e).slice(0,200)} await c.close(); save(); }
// cold loads
for(const u of ['/','/stock/RELIANCE']){ const t=[]; for(let i=0;i<10;i++){ const c=await ctx(); const p=await c.newPage(); const s=Date.now(); try{await p.goto(B+u,{waitUntil:'load',timeout:30000});t.push(Date.now()-s)}catch{t.push('timeout')} await c.close(); } R.perf[u]=t; save(); }
{ const c=await ctx(); const p=await c.newPage(); for(const u of ['/api/version','/api/health']){ const r=await p.request.get(B+u); R.flows[u]=r.status()+' '+(await r.text()).slice(0,600);} await c.close(); }
}
R.end=new Date().toISOString(); save(); await br.close();
