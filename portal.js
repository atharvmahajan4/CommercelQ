
const $=id=>document.getElementById(id),one=s=>document.querySelector(s),dialog=one('dialog')
const safe=x=>String(x??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const fmt=n=>n.toLocaleString('en-IN',{maximumFractionDigits:2}),money=n=>'₹'+fmt(n),pct=(x,y)=>y?(x*100/y).toFixed(1)+'%':'—'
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
 const res=await fetch('/'+path,data?{method:'POST',headers:{'Content-Type':'application/json','X-Commerce':'1'},body:JSON.stringify(data)}:{})
 if(!res.ok)throw Error((await res.json().catch(()=>({}))).detail||'Request failed. Retry or check your file size.')
 return res.json()
}
function modal(html){$('error').textContent='';$('modal').innerHTML=html;if(!dialog.open)dialog.showModal()}
function act(id,func){$(id).onclick=async e=>{e.preventDefault();let b=e.currentTarget;b.disabled=true;try{await func()}catch(err){if(dialog.open)$('error').textContent=err.message;else alert(err.message)}finally{b.disabled=false}}}
function auth(){
 modal('<h2>Your workspace</h2><p>Use the same sign-in method each time. Google and username accounts are separate.</p><form id="credentials"><input id="name" autocomplete="username" placeholder="Username" required><input id="password" type="password" autocomplete="current-password" placeholder="Password · at least 10 characters" required><button class="primary" id="enter">Sign in</button> <button id="register">Create account</button></form><div id="google"></div>')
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
function upload(){
 if(!me?.uid)return auth()
 if(demo)return load(false).then(upload)
 modal('<h2>Import CSV</h2><p>Replace one dataset in your private workspace. Up to 50,000 lines and 4 MB. Download a backup first.</p><select id="kind"><option>Sales</option><option>Inventory</option></select><button id="template">Blank template</button> <button id="backup">Backup current CSV</button><p>Sales use YYYY-MM-DD, Delivered / Pending / Cancelled and returned 0 or 1. Use net INR amounts. Returned, cancelled and pending lines need zero revenue and profit.</p><input type="file" id="file" accept=".csv"><button id="check" class="primary">Check file</button><div id="confirm"></div>')
 const k=()=>$('kind').selectedIndex
 act('template',()=>download([fields[k()].split(',')],'template'))
 act('backup',()=>download([fields[k()].split(','),...(k()?inventory:rows)],'backup'))
 $('kind').onchange=$('file').onchange=()=>$('confirm').replaceChildren()
 act('check',async()=>{
  const file=$('file').files[0],kind=$('kind').value.toLowerCase()
  if(!file||file.size>4000000)throw Error('Choose a CSV under 4 MB')
  const data={csv:await file.text(),kind,revision},result=await api('import',data)
  if(file!==$('file').files[0]||kind!==$('kind').value.toLowerCase())return
  $('error').textContent=''
  $('confirm').innerHTML=`<p>${result.count} valid rows</p><button id="save">Replace ${kind} and save</button>`
  act('save',async()=>{await api('import',{...data,save:true});dialog.close();page=kind==='inventory'?4:0;await load(false)})
 })
}
const options=a=>a.map(v=>'<option>'+safe(v)+'</option>').join('')
async function load(isSample){
 const n=++serial
 const data=await api(isSample?'sample':'data')
 if(n!==serial)return
 demo=isSample;revision=data.revision;[rows,inventory]=demo?data:data.records
 $('source').textContent=demo?'Sample · Synthetic retail orders':'My workspace · Saved in cloud'
 $('switch').hidden=!me.uid;$('switch').textContent=demo?'My workspace':'View sample'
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
 $('content').insertAdjacentHTML('beforeend',`<section><div class="tools"><b>${title}</b><input id="search" placeholder="Search rows"><button id="csv">Export CSV ↓</button><button id="print">Print / PDF</button></div><div class="wrap"><table><thead><tr>${headers.map((x,i)=>'<th><button data-col="'+i+'">'+safe(x)+' ↕</button></th>').join('')}</tr></thead><tbody></tbody></table></div><div class="tools"><b id="total"></b><button id="prev">←</button><button id="next">→</button></div></section>`)
 let pos=0,col=-1,dir=1,list=data
 function draw(){
  one('tbody').innerHTML=list.slice(pos,pos+50).map(r=>'<tr>'+r.map(x=>'<td>'+safe(typeof x==='number'?fmt(x):x)+'</td>').join('')+'</tr>').join('')
  $('total').textContent=list.length?`${pos+1}–${Math.min(pos+50,list.length)} of ${list.length}`:'No matching records'
  $('prev').disabled=!pos;$('next').disabled=pos+50>=list.length
 }
 $('search').oninput=()=>{list=data.filter(r=>r.join(' ').toLowerCase().includes($('search').value.toLowerCase()));pos=0;draw()}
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
 'Customer retention':"SELECT customer_id, COUNT(*) AS orders FROM orders WHERE status='Delivered' GROUP BY customer_id HAVING COUNT(*)>1 ORDER BY orders DESC"
}
function explorer(c){
 c.innerHTML=`<section><h2>Query your dataset</h2><small>Read-only SQLite · Full selected workspace · 500 rows maximum</small><p>sales (${fields[0]})<br>orders (order_id, customer_id, ordered, status)<br>inventory (${fields[1]})</p><select id="example">${options(Object.keys(queries))}</select><textarea id="sql" spellcheck="false"></textarea><button class="primary" id="run">Run SQL ▶</button> <span id="status"></span></section>`
 $('example').onchange=()=>$('sql').value=queries[$('example').value];$('example').onchange()
 act('run',async()=>{
  const b=$('run');$('status').textContent='Running…';c.children[1]?.remove()
  try{let q=await api('sql',{demo,sql:$('sql').value})
   if(!b.isConnected)return
   $('status').textContent=q.more?'First 500 rows':'Complete';table('Results',q.columns,q.rows)
  }catch(e){if(b.isConnected)$('status').textContent=e.message}
 })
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
  return table('Replenishment',['Product','Warehouse','Stock','Reorder','Shortfall'],inventory.map(r=>[...r,Math.max(0,r[3]-r[2])]).sort((a,b)=>b[4]-a[4]))
 }
 if(!rows.length){c.innerHTML='<section><h2>Start with your sales</h2><p>Choose Import CSV to download a template or view the sample workspace.</p></section>';return}
 const lo=$('from').value,hi=$('to').value
 if(!lo||!hi||hi<lo){c.textContent='Choose a valid date range.';return}
 const a=rows.filter(r=>r[2]>=lo&&r[2]<=hi&&(!$('cat').selectedIndex||r[5]===$('cat').value)&&(!$('region').selectedIndex||r[6]===$('region').value))
 const d=a.filter(r=>r[3]==='Delivered'),rev=sum(d,8),profit=sum(d,9),orders=count(d,0)
 if(!a.length||(!d.length&&page!==6)){c.innerHTML='<section>No matching delivered orders. <button id="clear">Reset filters</button></section>';$('clear').onclick=()=>load(demo);return}
 const headers=['Revenue ₹','Profit ₹','Orders','Units']
 c.innerHTML=cards([['Net revenue',money(rev),fmt(count(d,1))+' customers'],['Gross profit',money(profit),pct(profit,rev)+' margin'],['Delivered orders',fmt(orders),money(rev/(orders||1))+' per order'],['Returned lines',fmt(sum(d,10)),pct(sum(d,10),d.length)+' of lines']])
 if(page===6)return table('Returns · '+count(a.filter(r=>r[3]==='Cancelled'),0)+' cancelled orders',['Category','Delivered lines','Returned','Rate %'],groups(d,r=>r[5]).map(([k,g])=>[k,g.length,sum(g,10),100*sum(g,10)/g.length]))
 const dim=['Category','Category','Customer','Product','','State'][page]
 const rank=aggregate(d,r=>r[[5,5,1,4,0,6][page]]).sort((a,b)=>b[1]-a[1])
 c.insertAdjacentHTML('beforeend',`<div class="grid"><section id="chart"></section><section><h2>${dim} revenue</h2>${bars(rank)}</section></div>`)
 const points=trend(d,lo,hi)
 if(page===1)return table('Performance',['Period',...headers],points)
 if(page===2)c.insertAdjacentHTML('beforeend',`<section>${rank.filter(r=>r[3]>1).length} repeat customers · ${pct(rank.filter(r=>r[3]>1).length,rank.length)} repeat rate</section>`)
 if(!page)c.insertAdjacentHTML('beforeend',`<section><b>${safe(rank[0][0])}</b> leads with ${pct(rank[0][1],rev)} of revenue. ${rank.filter(r=>r[2]<0).length} categories have negative gross profit.</section>`)
 table(dim+' performance',[dim,...headers],rank)
}
api('me').then(info=>{me=info;if(!info.enabled){$('login').hidden=true;$('upload').hidden=true}return load(!me.uid)}).catch(()=>{$('content').textContent='Workspace unavailable. Refresh to retry.'})

