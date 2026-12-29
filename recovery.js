if(typeof window!=='undefined'){
 if('serviceWorker' in navigator)navigator.serviceWorker.register('/recovery.js').catch(()=>{})
}else{
 self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()))
 self.addEventListener('fetch',e=>{
  const r=e.request
  if(r.method!=='GET'||r.mode!=='navigate'||new URL(r.url).pathname!=='/')return
  const retry=()=>Response.redirect('https://commerceiq-launch.onrender.com/',302)
  e.respondWith(fetch(r).then(res=>[502,503,504].includes(res.status)?retry():res))
 })
}