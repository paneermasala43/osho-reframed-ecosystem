/**
 * "1-click collector" bookmark. The user opens an Instagram profile in their OWN logged-in
 * browser and taps the bookmark: it reads that profile's reels through Instagram's own web API
 * (same page, same session, a gentle 1.2 s between pages) and opens the tool with the list.
 */
export function bookmarkletCode(toolOrigin: string): string {
  const src = `(async()=>{
const T=${JSON.stringify(toolOrigin)};
const box=document.createElement('div');
box.style.cssText='position:fixed;z-index:2147483647;top:14px;left:50%;transform:translateX(-50%);background:#111;color:#f2c14e;padding:12px 18px;border-radius:12px;font:600 14px system-ui,sans-serif;border:1px solid #f2c14e;box-shadow:0 8px 30px #0008';
const say=t=>{box.textContent='OSHO tool: '+t;if(!box.isConnected)document.body.appendChild(box)};
try{
if(!/(^|\.)instagram\.com$/.test(location.hostname)){alert('Pehle instagram.com par us page ki profile kholo (instagram.com/username), phir ye bookmark dabao.');return}
const u=(location.pathname.split('/').filter(Boolean)[0]||'').toLowerCase();
if(!u||['reel','reels','p','explore','direct','accounts','stories'].includes(u)){alert('Kisi page ki PROFILE kholo (instagram.com/username), phir bookmark dabao.');return}
const H={'X-IG-App-ID':'936619743392459','X-Requested-With':'XMLHttpRequest'};
const get=async url=>{const r=await fetch(url,{headers:H,credentials:'include'});if(!r.ok)throw new Error('Instagram '+r.status+(r.status==401?' (pehle Instagram par login karo)':r.status==429?' (thodi der baad try karo)':''));return r.json()};
say('@'+u+' ke reels dhoond rahe hain…');
let id='';
try{const p=await get('/api/v1/users/web_profile_info/?username='+u);id=p&&p.data&&p.data.user&&p.data.user.id}catch(e){}
const codes=[];let next='',pages=0;
const add=j=>{for(const it of (j.items||[]))if(it.media_type===2&&it.code&&!codes.includes(it.code))codes.push(it.code);next=j.more_available&&j.next_max_id?String(j.next_max_id):'';};
if(!id){const j=await get('/api/v1/feed/user/'+u+'/username/?count=33');id=j.user&&(j.user.pk_id||j.user.pk);add(j);pages=1}
while(id&&pages<40&&(pages===0||next)){
try{add(await get('/api/v1/feed/user/'+id+'/?count=33'+(next?'&max_id='+next:'')))}catch(e){if(codes.length)break;throw e}
pages++;say(codes.length+' reels mile…');await new Promise(s=>setTimeout(s,1200));}
if(!codes.length)throw new Error('is page par koi reel nahi mila');
say(codes.length+' reels mile ✓ tool khul raha hai…');
location.href=T+'/#ore-links='+encodeURIComponent(u)+':'+codes.join(',');
}catch(e){box.remove();alert('OSHO tool: '+(e&&e.message||e))}})();`;
  return "javascript:" + encodeURIComponent(src.replace(/\n/g, ""));
}
