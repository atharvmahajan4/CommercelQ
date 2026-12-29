
const $=id=>document.getElementById(id),one=s=>document.querySelector(s),dialog=one('dialog')
const safe=x=>String(x??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const fmt=n=>n.toLocaleString('en-IN',{maximumFractionDigits:2}),money=n=>'₹'+n.toLocaleString('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2}),pct=(x,y)=>y?(x*100/y).toFixed(1)+'%':'—'
const pages=['Overview','Sales','Customers','Products','Inventory','Regions','Returns','SQL explorer','Methodology']
let me,revision,rows=[],inventory=[],page=0,demo=true,serial=0,metric=1,groupBy='Auto',start,end
const fields=['order_id,customer_id,ordered,status,product,category,state,qty,revenue,profit,returned','product,warehouse,stock,reorder']
const sum=(a,i)=>a.reduce((s,r)=>s+r[i],0),count=(a,i)=>new Set(a.map(r=>r[i])).size
function groups(a,key){
 const m=new Map()
 for(const r of a){let k=key(r);if(!m.has(k))m.set(k,[]);m.get(k).push(r)}
 return [...m]
}
function aggregate(a,key){return groups(a,key).map(([k,g])=>[k,sum(g,8),sum(g,9),count(g,0),g.reduce((s,r)=>s+r[7]*(1-r[10]),0)])}
async function api(path,data){
 const preview=path==='import'&&!data?.save
 const opts=data?{method:'POST',headers:{'Content-Type':'application/json','X-Commerce':'1'},body:JSON.stringify(data)}:{}
 for(let attempt=0;;attempt++){
  let res
  try{res=await fetch('/'+path,opts)}catch{
   if(!preview||attempt)throw Error(data?.save?'Connection lost. Reload and check your data before saving again.':'Connection lost. Check your network and retry.')
  }
  if(preview&&!attempt&&(!res||[502,503,504].includes(res.status))){
   await new Promise(resolve=>setTimeout(resolve,2500))
   continue
  }
  if(res.ok)return res.json()
  const detail=(await res.json().catch(()=>null))?.detail
  const hint={401:'Sign in again to continue.',413:'Upload rejected for size. Use a smaller file under 4 MB.',429:'Wait a minute before trying again.',502:'Server unavailable. Retry shortly.',503:'Service busy. Retry shortly.',504:'Server timed out. Retry shortly.'}
  throw Error(typeof detail==='string'?detail:'HTTP '+res.status+' · '+(data?.save&&res.status>=500?'Reload and check your data before saving again.':hint[res.status]||'Could not complete request. Please retry.'))
 }
}
dialog.addEventListener?.('close',()=>{$('modal').replaceChildren()})
function modal(html){$('error').textContent='';$('modal').innerHTML=html;if(!dialog.open)dialog.showModal()}
function act(id,func){$(id).onclick=async e=>{e.preventDefault();let b=e.currentTarget;b.disabled=true;try{await func()}catch(err){if(dialog.open)$('error').textContent=err.message;else alert(err.message)}finally{b.disabled=false}}}
function auth(){
 modal('<h2>Your workspace</h2><p>Use the same sign-in method each time. Google and username accounts are separate.</p><form id="credentials"><input id="name" autocomplete="username" placeholder="Username" required><input id="password" type="password" autocomplete="current-password" placeholder="Password · at least 10 characters" required><button class="primary" id="enter">Sign in</button> <button id="register">Create account</button></form><div id="google"></div><button id="recover">Forgot password?</button>')
 act("recover",recoverPassword)
 for(const mode of ['enter','register'])act(mode,async()=>{await api('login',{mode,name:$('name').value,password:$('password').value});location.reload()})
 if(me.google){
  function show(){
   if(!$('google'))return
   google.accounts.id.initialize({client_id:me.google,callback:async({credential})=>{try{await api('login',{mode:'google',credential});location.reload()}catch(e){$('error').textContent=e.message}}})
   google.accounts.id.renderButton($('google'),{size:'large'})
  }
  if(window.google?.accounts)show()
  else{const s=document.createElement('script');s.src='https://accounts.google.com/gsi/client';s.onload=show;s.onerror=()=>$('error').textContent='Google unavailable';document.head.append(s)}
 }
}
function download(data,name){
 const csv=data.map(row=>row.map(x=>'"'+(typeof x==='string'&&/^\s*[=+@-]/.test(x)?"'":"")+String(x??'').replaceAll('"','""')+'"').join(',')).join('\r\n')
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['\ufeff',csv],{type:'text/csv'}));a.download=name+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)
}

async function historyView(){
 const versions=await api('history')
 modal('<h2>Restore a snapshot</h2><p>Restore both sales and stock. Your current version will be kept. The latest five snapshots are retained.</p>'+ (versions.map(([v,t,a])=>`<p>Before ${safe(a)} · ${new Date(t*1000).toLocaleString()}</p><button id="restore${v}">Restore v${v}</button>`).join('')||'No previous versions yet.'))
 for(const [v] of versions)act('restore'+v,async()=>{
  if(!confirm('Replace sales and inventory with version '+v+'?'))return
  await api('restore',{target:v,revision});dialog.close();await load(false)
 })
}
function upload(){
 if(!me?.uid)return auth()
 if(demo)return load(false).then(upload)
 modal(`<h2>Bring in your data</h2><p>Excel or CSV · 4 MB per upload · 50,000 lines per dataset</p>
 <label>Dataset<select id="kind"><option>Sales</option><option>Inventory</option></select></label>
 <div class="tools"><button id="template">Blank CSV</button><button id="backup">Download current data</button></div>
 <label>Import mode<select id="mode"><option value="append">Append · only new records</option><option value="merge">Merge · replace matching records</option><option value="replace">Replace entire dataset</option></select></label>
 <small id="explain"></small><input type="file" id="file" accept=".csv,.xlsx"><label id="sheetLabel" hidden>Worksheet number<input id="sheet" type="number" min="1" value="1"></label>
 <details><summary>Paste rows or check the format</summary><p id="rules"></p><textarea id="paste" placeholder="Include the header row"></textarea><button id="headerRow">Insert headers</button></details>
 <p><button id="check" class="primary">Preview changes →</button></p><div id="confirm"></div>`)
 const k=()=>$('kind').selectedIndex
 act('template',()=>download([fields[k()].split(',')],'template'))
 act('backup',()=>download([fields[k()].split(','),...(k()?inventory:rows)],'backup'))
 act('headerRow',()=>{if(!$('paste').value)$('paste').value=fields[k()]+'\n';reset()})
 let version=0
 function reset(){
  version++;$('confirm').replaceChildren();$('error').textContent=''
  $('sheetLabel').hidden=!/\.xlsx$/i.test($('file').files[0]?.name||'')
  $('explain').textContent=['Matching records will stop the import.',k()?'Matching product and warehouse pairs are replaced.':'Include every line for each order ID. Matching orders are replaced in full.','All current '+$('kind').value.toLowerCase()+' lines will be replaced.'][$('mode').selectedIndex]
  $('rules').textContent=fields[k()]+' · '+(k()?'Stock and reorder must be whole numbers.':'Use YYYY-MM-DD, Delivered / Pending / Cancelled, net INR and returned 0 or 1. Returns, cancelled and pending lines require zero revenue and profit.')
 }
 for(const id of ['kind','mode','file','paste','sheet'])$(id).oninput=reset
 reset()
 act('check',async()=>{
  reset()
  const seq=version,file=$('file').files[0],kind=$('kind').value.toLowerCase(),mode=$('mode').value
  const data={kind,revision,mode,sheet:+$('sheet').value}
  if(file&&$('paste').value.trim())throw Error('Choose a file or pasted CSV, one at a time.')
  if(file?.size>4000000)throw Error('Choose a file under 4 MB.')
  if(file?.name.toLowerCase().endsWith('.xlsx')){
   data.excel=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onerror=()=>reject(Error('Cannot read workbook'));reader.onload=()=>resolve(reader.result.split(',')[1]);reader.readAsDataURL(file)})
  }else data.csv=file?await file.text():$('paste').value
  const button=$('check'), label=button.textContent
  button.textContent='Checking rows…'
  let result
  try{result=await api('import',data)}finally{button.textContent=label}
  if(seq!==version||!$('confirm'))return
  $('confirm').innerHTML=`<p>${result.count} incoming · ${result.removed} removed · <b>${result.total} after import</b></p><div class="wrap"><table>${[fields[k()].split(','),...result.preview].map(row=>'<tr>'+row.map(v=>'<td>'+safe(v)+'</td>').join('')+'</tr>').join('')}</table></div><button id="save" class="primary">Confirm ${mode} · ${kind}</button>`
  act('save',async()=>{if(seq!==version)return;await api('import',{...data,save:true});dialog.close();page=kind==='inventory'?4:0;await load(false)})
 })
}

const options=a=>a.map(v=>'<option>'+safe(v)+'</option>').join('')
async function load(isSample){
 const n=++serial
 const data=await api(isSample?'sample':'data')
 if(n!==serial)return;document.body.classList.remove('welcome')
 demo=isSample;revision=data.revision;[rows,inventory]=demo?data:data.records
 $('source').textContent=demo?'Sample · Synthetic retail orders':'My workspace · Saved in cloud'
 $("security").hidden=demo||!me.uid||me.uid.startsWith("google:")
 $('versions').hidden=demo||!me.uid;$('versions').onclick=()=>historyView().catch(e=>alert(e.message));$('switch').hidden=!me.uid;$('switch').textContent=demo?'My workspace':'View sample'
 $('account').textContent=me.uid?.startsWith('google:')?'Google account':me.uid||'Guest preview'
 $('login').textContent=me.uid?'Sign out':'Sign in / Register'
 const dates=rows.map(r=>r[2]).sort()
 start=dates[0]||'';end=dates.at(-1)||''
 $('from').value=start;$('to').value=end;$('range').selectedIndex=0
 for(const [id,i,title] of [['cat',5,'All categories'],['region',6,'All states']])$(id).innerHTML=options([title,...new Set(rows.map(r=>r[i]).sort())])
 render()
}
function day(s,n){let d=new Date(s+'T00:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10)}
$('range').onchange=()=>{let v=$('range').value;if(end&&v!='Custom'){$('from').value=+v?day(end,1-v):start;$('to').value=end}render()}
for(const id of ['from','to','cat','region'])$(id).onchange=()=>{if(['from','to'].includes(id))$('range').value='Custom';render()}
act('switch',()=>load(!demo));act('login',async()=>{if(!me?.uid)return auth();await api('logout',{});location.reload()});act('upload',upload)
document.body.classList.toggle('dark',localStorage.theme==='dark')
$('theme').onclick=()=>localStorage.theme=document.body.classList.toggle('dark')?'dark':'light'
one('nav').innerHTML=pages.map(p=>'<button>'+p+'</button>').join('')
one('nav').childNodes.forEach((b,i)=>b.onclick=()=>{page=i;render();scrollTo(0,0)})
function cards(items){return '<div class="cards">'+items.map(([title,num,note])=>`<article>${title}<strong>${num}</strong><small>${note}</small></article>`).join('')+'</div>'}
function bars(a,fn=money){
 let max=Math.max(1,...a.slice(0,8).map(r=>Math.abs(r[1])))
 return a.slice(0,8).map(([label,v])=>`<div class="line"><span>${safe(label)}</span><b>${fn(v)}</b></div><div class="bar"><i class="${v<0?'neg':''}" style="width:${Math.abs(v)*100/max}%"></i></div>`).join('')
}
function table(title,headers,data){
 $('content').insertAdjacentHTML('beforeend',`<section><div class="tools"><b>${title}</b><input id="search" placeholder="Search rows"><button id="csv">Export CSV ↓</button><button id="print">Print page / PDF</button></div><div class="wrap"><table><thead><tr>${headers.map((x,i)=>'<th><button data-col="'+i+'">'+safe(x)+' ↕</button></th>').join('')}</tr></thead><tbody></tbody></table></div><div class="tools"><b id="total"></b><button id="prev">←</button><button id="next">→</button></div></section>`)
 let pos=0,col=-1,dir=1,list=data
 function draw(){
  one('tbody').innerHTML=list.slice(pos,pos+50).map(r=>'<tr>'+r.map((x,i)=>'<td>'+safe(typeof x==='number'&&!/^(customer|customer_id|order_id)$/i.test(headers[i])?fmt(x):x)+'</td>').join('')+'</tr>').join('')
  $('total').textContent=list.length?`${pos+1}–${Math.min(pos+50,list.length)} of ${list.length}`:'No matching records'
  $('prev').disabled=!pos;$('next').disabled=pos+50>=list.length
 }
 $('search').oninput=()=>{list=data.filter(r=>{const q=$('search').value.trim().toLowerCase();if(!q)return true;if(headers[0]==='Customer')return String(r[0]).toLowerCase()===q||String(r[0])===q.replaceAll(',','');return r.some(x=>String(x).toLowerCase().includes(q)||typeof x==='number'&&fmt(x).includes(q))});pos=0;draw()}
 document.querySelectorAll('[data-col]').forEach(b=>b.onclick=()=>{let i=+b.dataset.col;dir=i===col?-dir:1;col=i;list=[...list].sort((a,b)=>dir*(typeof a[i]==='number'&&typeof b[i]==='number'?a[i]-b[i]:String(a[i]).localeCompare(String(b[i]),'en',{numeric:true})));pos=0;draw()})
 $('prev').onclick=()=>{pos-=50;draw()};$('next').onclick=()=>{pos+=50;draw()}
 $('csv').onclick=()=>download([headers,...list],'CommerceIQ-'+pages[page]);$('print').onclick=()=>print();draw()
}

function trend(a,lo,hi){
 const type=groupBy==='Auto'?(new Date(hi)-new Date(lo)>86400000*65?'Monthly':'Daily'):groupBy
 const key=s=>type==='Monthly'?s.slice(0,7):type==='Weekly'?day(s,-((new Date(s).getUTCDay()+6)%7)):s
 let points=aggregate(a,r=>key(r[2])).sort((a,b)=>a[0].localeCompare(b[0]))
 if(new Date(hi)-new Date(lo)<86400000*3700){
  const m=new Map(points.map(r=>[r[0],r]))
  for(let s=lo;s<=hi;s=day(s,1)){let k=key(s);if(!m.has(k))m.set(k,[k,0,0,0,0]);if(s===hi)break}
  points=[...m.values()].sort((a,b)=>a[0].localeCompare(b[0]))
 }
 const vals=points.map(r=>r[metric]),min=Math.min(0,...vals),max=Math.max(0,...vals),span=max-min||1
 const x=i=>points.length===1?329:65+530*i/(points.length-1),y=v=>225-200*(v-min)/span
 const coords=vals.map((v,i)=>[x(i),y(v)].join(',')).join(' ')
 const label=i=>points[i][0]+' · '+(metric<=2?money:fmt)(vals[i])
 $('chart').innerHTML=`<div class="tools"><b>Trading trend</b><select id="metric">${options(['Revenue','Profit','Orders','Units'])}</select><select id="grain">${options(['Auto','Daily','Weekly','Monthly'])}</select></div><small id="tip"></small><svg viewBox="0 0 640 268" role="img" aria-label="Trading trend">${[0,1,2,3,4].map(i=>`<path d="M65 ${25+i*50}H595" stroke="var(--line)"/><text x="0" y="${30+i*50}" fill="var(--muted)" font-size="13">${Intl.NumberFormat('en-IN',{notation:'compact'}).format(max-(max-min)*i/4)}</text>`).join('')}<polygon fill="var(--pop)" opacity=".1" points="${x(0)},${y(0)} ${coords} ${x(vals.length-1)},${y(0)}"/><polyline fill="none" stroke="var(--pop)" stroke-width="3" points="${coords}"/><circle id="dot" r="6" fill="var(--pop)"/>${points.map((r,i)=>i%Math.max(1,Math.ceil(points.length/5))?'':`<text x="${x(i)}" y="253" text-anchor="middle" font-size="13" fill="var(--muted)">${r[0]}</text>`).join('')}</svg><small>${type} · Hover or tap to inspect · Range ends at latest order by default</small>`
 function inspect(i){$('tip').textContent=label(i);$('dot').setAttribute('cx',x(i));$('dot').setAttribute('cy',y(vals[i]))}
 inspect(vals.length-1)
 one('svg').onpointermove=one('svg').onpointerdown=e=>{let box=one('svg').getBoundingClientRect();inspect(Math.max(0,Math.min(vals.length-1,Math.round(((e.clientX-box.left)*640/box.width-65)/530*(vals.length-1)))))}
 $('metric').selectedIndex=metric-1;$('grain').value=groupBy
 $('metric').onchange=()=>{metric=$('metric').selectedIndex+1;render()}
 $('grain').onchange=()=>{groupBy=$('grain').value;render()}
 return points
}
const queries={
 'Revenue by category':'SELECT category, ROUND(SUM(revenue),2) AS revenue, ROUND(SUM(profit),2) AS profit FROM sales GROUP BY category ORDER BY revenue DESC',
 'Order count':'SELECT COUNT(*) AS orders FROM orders',
 'Monthly performance':"SELECT substr(ordered,1,7) AS month, SUM(revenue) AS revenue, COUNT(DISTINCT order_id) AS orders FROM sales WHERE status='Delivered' GROUP BY month ORDER BY month",
 'Product leaders':'WITH totals AS (SELECT product, SUM(revenue) AS value FROM sales GROUP BY product) SELECT product, value, RANK() OVER (ORDER BY value DESC) AS position FROM totals LIMIT 20',
 'Restock':'SELECT *, reorder-stock AS shortage FROM inventory WHERE stock<reorder ORDER BY shortage DESC',
 'Customer retention':"SELECT customer_id, COUNT(*) AS orders FROM orders WHERE status='Delivered' GROUP BY customer_id HAVING COUNT(*)>1 ORDER BY orders DESC, customer_id"
}

function explorer(c){
 let offset=0,last='',history=[],saved=[]
 const shelf='cq:'+JSON.stringify([me?.uid,demo])
 try{saved=JSON.parse(localStorage.getItem(shelf)||'[]')}catch{}
 c.innerHTML=`<section><h2>SQL workspace</h2><small>Read-only SQLite · Full dataset · 500 rows per batch. Use ORDER BY for consistent batches.</small><details><summary>Tables & columns</summary><p>sales (${fields[0]})<br>orders (order_id, customer_id, ordered, status)<br>inventory (${fields[1]})</p></details><div class="tools"><select id="example" aria-label="Query template">${options(Object.keys(queries))}</select><select id="library" aria-label="Query library"></select></div><textarea id="sql" aria-label="SQL statement" spellcheck="false"></textarea><div class="tools"><button class="primary" id="run">Run SQL ▶</button><button id="bookmark">Save on device</button><button id="forget">Clear saved</button><button id="backBatch">Previous 500</button><button id="moreBatch">Next 500</button><span id="status" role="status"></span></div><div id="plot"></div></section>`
 const editor=$('sql')
 function refresh(){
  $('library').innerHTML=options(['Saved & recent',...saved.map(s=>'Saved · '+s.slice(0,38)),...history.map(s=>'Recent · '+s.slice(0,38))])
 }
 refresh()
 act('bookmark',()=>{if(editor.value.trim()){saved=[editor.value,...saved.filter(x=>x!==editor.value)].slice(0,15);localStorage.setItem(shelf,JSON.stringify(saved));refresh()}})
 act('forget',()=>{if(confirm('Clear saved queries for this workspace on this browser?')){saved=[];localStorage.removeItem(shelf);refresh()}})
 function clear(){c.children[1]?.remove();$('plot').replaceChildren();$('backBatch').hidden=$('moreBatch').hidden=true;$('status').textContent=''}
 editor.oninput=clear
 $('library').onchange=()=>{if($('library').selectedIndex){editor.value=[...saved,...history][$('library').selectedIndex-1];clear()}}
 $('example').onchange=()=>{editor.value=queries[$('example').value];clear()};$('example').onchange()
 async function run(start){
  const b=$('run'),sql=editor.value,t=performance.now()
  clear();$('status').textContent='Running…';b.disabled=true
  try{
   const q=await api('sql',{demo,sql,offset:start})
   if(!b.isConnected||editor.value!==sql)return
   last=sql;offset=start;history=[sql,...history.filter(x=>x!==sql)].slice(0,12);refresh()
   $('status').textContent=`${q.rows.length} rows · offset ${offset} · ${Math.round(performance.now()-t)} ms`
   $('backBatch').hidden=!offset;$('moreBatch').hidden=!q.more
   if(q.columns.length===2&&q.rows.length>1&&q.rows.every(r=>typeof r[1]==='number'))$('plot').innerHTML='<h2>'+safe(q.columns[1])+' · first results</h2>'+bars(q.rows,fmt)
   table('Results · current batch',q.columns,q.rows)
  }catch(e){if(b.isConnected)$('status').textContent=e.message}
  finally{b.disabled=false}
 }
 $('run').onclick=()=>run(0)
 $('backBatch').onclick=()=>run(Math.max(0,offset-500))
 $('moreBatch').onclick=()=>run(offset+500)
 editor.onkeydown=e=>{if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)&&!$('run').disabled){e.preventDefault();run(0)}}
}


function comparison(a,d,lo,hi){
 const days=Math.round((new Date(hi)-new Date(lo))/86400000)+1
 const before=day(lo,-days),prev=rows.filter(r=>r[2]>=before&&r[2]<lo&&r[3]==='Delivered'&&(!$('cat').selectedIndex||r[5]===$('cat').value)&&(!$('region').selectedIndex||r[6]===$('region').value))
 const note=(v,p)=>before<start||!prev.length||p<=0?'No comparable period':(v>p?'+':'')+pct(v-p,p)+' vs prior '+days+' days'
 const revenue=sum(d,8),profit=sum(d,9),orders=count(d,0)
 const cancelled=count(a.filter(r=>r[3]==='Cancelled'),0),pending=count(a.filter(r=>r[3]==='Pending'),0)
 return cards([['Net revenue',money(revenue),note(revenue,sum(prev,8))],['Gross profit',money(profit),pct(profit,revenue)+' margin · '+note(profit,sum(prev,9))],['Delivered orders',fmt(orders),note(orders,count(prev,0))],['Returned lines',fmt(sum(d,10)),pct(sum(d,10),d.length)+' of delivered lines']])+`<div class="strip"><span>Customers <b>${fmt(count(d,1))}</b></span><span>Average order <b>${money(revenue/(orders||1))}</b></span><span>Pending <b>${fmt(pending)}</b></span><span>Cancelled <b>${fmt(cancelled)}</b></span></div>`
}
function plan(d){
 const monthly=aggregate(d,r=>r[2].slice(0,7)).sort((a,b)=>a[0].localeCompare(b[0]))
 const finished=monthly.filter(r=>r[0]+'-01'>=$('from').value&&day(r[0]+'-01',32).slice(0,7)+'-01'<=day($('to').value,1)).slice(-6)
 const dates=finished.map(r=>new Date(r[0]+'-01'))
 let forecast='Select at least three consecutive full months with delivered sales.'
 if(finished.length>=3&&dates.every((dt,i)=>!i||dt-dates[i-1]<=31*86400000)){
  const n=finished.length,mid=(n-1)/2,mean=sum(finished,1)/n
  const slope=finished.reduce((s,r,i)=>s+(i-mid)*(r[1]-mean),0)/finished.reduce((s,r,i)=>s+(i-mid)**2,0)
  const next=day(finished.at(-1)[0]+'-01',32).slice(0,7)
  forecast=`<strong>${money(Math.max(0,mean+slope*(n-mid)))}</strong> projected for ${next} · linear trend over ${n} full months. Assumes complete data and excludes seasonality.`
 }
 $('content').insertAdjacentHTML('beforeend',`<section class="plan"><div><h2>Revenue outlook</h2>${forecast}</div><div><h2>Period target</h2><input type="number" min="1" aria-label="Revenue target" id="goal" placeholder="Target in ₹"><p id="gap"></p></div></section>`)
 const rev=sum(d,8)
 $('goal').oninput=()=>{let x=+$('goal').value;$('gap').textContent=x>0?pct(rev,x)+' reached · '+money(Math.abs(x-rev))+(rev>=x?' above target':' to go'):'Enter a target to compare with filtered revenue.'}
 $('goal').oninput()
}

function render(){
 const c=$('content');c.innerHTML=''
 one('h1').textContent=pages[page]
 one('nav').childNodes.forEach((b,i)=>b.classList.toggle('active',i===page))
 $('filters').hidden=[4,7,8].includes(page)||!rows.length
 if(page===7)return explorer(c)
 if(page===8){c.innerHTML='<section><h2>How to read your reports</h2><p>Revenue and gross profit are net amounts from delivered lines. Profit excludes overhead. Orders count unique delivered order IDs, including fully returned orders. Return rate counts returned lines among delivered lines.</p><p>Quick ranges end on the latest order date. Weekly buckets start on Monday. Inventory is a separate snapshot. Print shows the current table page. CSV exports every matching row in the table.</p><p>Guest data is synthetic. Private imports persist in PostgreSQL. SQL runs on a separate in-memory SQLite copy. The original local MySQL project is available on GitHub.</p></section>';return}
 if(page===4){
  const low=inventory.filter(r=>r[2]<r[3])
  c.innerHTML=cards([['Products',count(inventory,0),'Distinct names'],['Units',fmt(sum(inventory,2)),'Across warehouses'],['Below reorder',low.length,'Stock lines'],['Stockouts',inventory.filter(r=>!r[2]).length,'Zero units']])+'<section><h2>Stock by warehouse</h2>'+ (bars(groups(inventory,r=>r[1]).map(([k,g])=>[k,sum(g,2)]),fmt)||'Import an inventory CSV to see stock levels.')+'</section>'
  if(rows.length&&inventory.length){
   const cutoff=day(end,-29)
   const units=new Map(aggregate(rows.filter(r=>r[3]==='Delivered'&&r[2]>=cutoff),r=>r[4]).map(r=>[r[0],r[4]]))
   const risks=groups(inventory,r=>r[0]).map(([k,g])=>[k,sum(g,2),units.get(k)||0]).filter(r=>r[2]&&r[1]*30/r[2]<7).sort((a,b)=>a[1]/a[2]-b[1]/b[2])
   c.insertAdjacentHTML('beforeend','<section><h2>Under seven days of stock · '+risks.length+' products</h2><p>All warehouses combined. Based on net units sold in the 30 days ending '+safe(end)+'. Assumes complete sales data and steady demand.</p>'+risks.slice(0,8).map(([k,q,u])=>'<div class="line"><span>'+safe(k)+'</span><b>'+fmt(30*q/u)+' days left</b></div>').join('')+'</section>')
  }
  return table('Replenishment',['Product','Warehouse','Stock','Reorder','Shortfall'],inventory.map(r=>[...r,Math.max(0,r[3]-r[2])]).sort((a,b)=>b[4]-a[4]))
 }
 if(!rows.length){c.innerHTML='<section><h2>Start with your sales</h2><p>Choose Import Excel / CSV to download a template or paste sales rows. Your personal workspace is separate from the demo.</p></section>';return}
 const lo=$('from').value,hi=$('to').value
 if(!lo||!hi||hi<lo){c.textContent='Choose a valid date range.';return}
 const a=rows.filter(r=>r[2]>=lo&&r[2]<=hi&&(!$('cat').selectedIndex||r[5]===$('cat').value)&&(!$('region').selectedIndex||r[6]===$('region').value))
 const d=a.filter(r=>r[3]==='Delivered'),rev=sum(d,8),profit=sum(d,9),orders=count(d,0)
 if(!a.length||(!d.length&&page!==6)){c.innerHTML='<section>No matching delivered orders. <button id="clear">Reset filters</button></section>';$('clear').onclick=()=>load(demo);return}
 const headers=['Revenue ₹','Profit ₹','Orders','Units']
 c.innerHTML=comparison(a,d,lo,hi)
 if(page===6)return table('Returns · '+count(a.filter(r=>r[3]==='Cancelled'),0)+' cancelled orders',['Category','Delivered lines','Returned','Rate %'],groups(d,r=>r[5]).map(([k,g])=>[k,g.length,sum(g,10),100*sum(g,10)/g.length]))
 const dim=['Category','Category','Customer','Product','','State'][page]
 const rank=aggregate(d,r=>r[[5,5,1,4,0,6][page]]).sort((a,b)=>b[1]-a[1])
 c.insertAdjacentHTML('beforeend',`<div class="grid"><section id="chart"></section><section><h2>${dim} revenue</h2>${bars(rank)}</section></div>`)
 const points=trend(d,lo,hi)
 if(page===1)plan(d);if(page===1)return table('Performance',['Period',...headers],points)
 if(page===2)c.insertAdjacentHTML('beforeend',`<section>${rank.filter(r=>r[3]>1).length} repeat customers · ${pct(rank.filter(r=>r[3]>1).length,rank.length)} repeat rate</section>`)
 if(!page){plan(d);insights(c,d)};if(!page)c.insertAdjacentHTML('beforeend',`<section><b>${safe(rank[0][0])}</b> leads with ${pct(rank[0][1],rev)} of revenue. ${rank.filter(r=>r[2]<0).length} categories have negative gross profit.</section>`)
 table(dim+' performance',[dim,...headers,'Margin %',...(page===2?['Segment']:[])],rank.map(r=>[...r,r[1]?100*r[2]/r[1]:'—',...(page===2?[r[3]>=5?'Frequent':r[3]>1?'Returning':'Single order']:[])]))
}
api('me').then(info=>{
 me=info; $("login").hidden=$("upload").hidden=!info.enabled
 if(info.uid)return load(false)
 document.body.classList.add('welcome')
 document.querySelector('main').insertAdjacentHTML('afterbegin','<div class="intro"><div class="brand"><i>◒</i> CommerceIQ</div><h1>Understand your sales.<br>Protect your margin.</h1><p>Import your orders and inventory from Excel or CSV. Find loss-making products, compare regions and decide what to restock.</p><div class="tools">'+(info.enabled?'<button class="primary" id="start">Sign in or create account →</button>':'<p>Private workspaces temporarily unavailable.</p>')+'<button id="preview">Explore demo</button></div><small>Demo uses synthetic data. Your workspace starts empty.</small></div>')
 if(info.enabled)act('start',auth)
 else{$('login').hidden=true;$('upload').hidden=true}
 act('preview',async()=>{await load(true);one('.intro').remove()})
}).catch(()=>{document.body.classList.remove('welcome');$('content').textContent='Workspace unavailable. Refresh to retry.'})
function insights(c,d){
 const products=aggregate(d,r=>r[4]).sort((a,b)=>a[2]-b[2])
 const notes=[]
 const worst=products[0]
 if(worst[2]<0)notes.push('Review pricing and unit costs for '+safe(worst[0])+'. Its gross loss is '+money(-worst[2])+'.')
 const returns=groups(d,r=>r[4]).map(([name,g])=>[name,sum(g,10),g.length]).sort((a,b)=>b[1]-a[1])[0]
 if(returns[1])notes.push('Check return reasons for '+safe(returns[0])+'. '+returns[1]+' of '+returns[2]+' delivered lines came back.')
 const restock=inventory.filter(r=>r[2]<r[3]).sort((a,b)=>(b[3]-b[2])-(a[3]-a[2]))[0]
 if(restock)notes.push('Full inventory snapshot · '+safe(restock[0])+' in '+safe(restock[1])+' needs '+(restock[3]-restock[2])+' units to reach its reorder level.')
 const points=products.filter(r=>r[1]>0&&r[3]>=3).map(r=>[Math.log1p(r[1]),Math.max(-1,r[2]/r[1]),r])
 if(points.length>=6){
  for(let j=0;j<2;j++){
   const avg=sum(points,j)/points.length,sd=Math.sqrt(points.reduce((s,p)=>s+(p[j]-avg)**2,0)/points.length)||1
   points.forEach(p=>p[j]=(p[j]-avg)/sd)
  }
  const sorted=points.sort((a,b)=>(a[0]-a[1])-(b[0]-b[1]))
  let centers=[sorted[0],sorted[Math.floor(sorted.length/2)],sorted.at(-1)],buckets
  for(let step=0;step<15;step++){
   buckets=[[],[],[]]
   for(const p of points){
    const distances=centers.map(q=>(p[0]-q[0])**2+(p[1]-q[1])**2)
    buckets[distances.indexOf(Math.min(...distances))].push(p)
   }
   centers=buckets.map((g,i)=>g.length?[sum(g,0)/g.length,sum(g,1)/g.length]:centers[i])
  }
  const i=centers.findIndex((p,j)=>p[0]>0&&p[1]<0&&buckets[j].length)
  if(i>=0){
   const g=buckets[i].map(p=>p[2]).sort((a,b)=>b[1]-a[1])
   notes.push('Product clustering · '+g.length+' products group around higher revenue and lower margins. Start with '+safe(g[0][0])+' ('+pct(g[0][2],g[0][1])+' margin). Check discounts before expanding promotions.')
  }
 }
 if(!notes.length)notes.push('Track '+safe(products.at(-1)[0])+' as your top gross profit contributor.')
 c.insertAdjacentHTML('beforeend','<section><h2>What to review</h2>'+notes.map(n=>'<p>'+n+'</p>').join('')+'<small>Computed locally. K-means compares products by log revenue and margin when six or more products each have at least three delivered orders and positive sales.</small></section>')
}

act('security',()=>{
 modal('<h2>Account recovery</h2><p>Generate a one-time key before you lose your password. A new key replaces any old one. Keep it private.</p><input type="password" id="current" autocomplete="current-password" placeholder="Current password"><button id="issue">Generate key</button>')
 act('issue',async()=>{
  const result=await api('recovery-key',{password:$('current').value})
  modal('<h2>Save this key privately</h2><p>You will only see it once. Store it in your password manager.</p><code style="overflow-wrap:anywhere">'+safe(result.key)+'</code>')
 })
})
function recoverPassword(){
 modal('<h2>Reset password</h2><p>Use the key generated in your workspace. This signs you out everywhere. For Google accounts, use Google recovery.</p><input id="resetName" autocomplete="username" placeholder="Username"><input id="code" type="password" placeholder="One-time recovery key"><input id="newPass" type="password" autocomplete="new-password" placeholder="New password · 10–128 characters"><button id="resetNow">Reset and sign out</button>')
 act('resetNow',async()=>{await api('recover',{name:$('resetName').value,key:$('code').value,password:$('newPass').value});auth();$('error').textContent='Password updated. Sign in again.'})
}
