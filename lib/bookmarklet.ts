/**
 * "1-click collector" bookmark. The user opens an Instagram profile in their OWN logged-in
 * browser and taps the bookmark. It collects that profile's reels:
 *   1) through Instagram's own web API (same page, same session, 1.2 s between pages), or
 *   2) if the API refuses, by auto-scrolling the page and reading the reel links on screen.
 * Then it opens the tool with the list (#ore-links=username:code1,code2,…).
 */
export function bookmarkletCode(toolOrigin: string): string {
  const src = `(async()=>{
const T=${JSON.stringify(toolOrigin)};
const box=document.createElement('div');
box.style.cssText='position:fixed;z-index:2147483647;top:14px;left:50%;transform:translateX(-50%);max-width:90vw;background:#111;color:#f2c14e;padding:12px 18px;border-radius:12px;font:600 14px system-ui,sans-serif;border:1px solid #f2c14e;box-shadow:0 8px 30px #0008';
const say=t=>{box.textContent='OSHO tool: '+t;if(!box.isConnected)document.body.appendChild(box)};
const wait=ms=>new Promise(s=>setTimeout(s,ms));
try{
if(!/(^|\\.)instagram\\.com$/.test(location.hostname)){alert('Pehle instagram.com par us page ki profile kholo (instagram.com/username), phir ye bookmark dabao.');return}
const u=(location.pathname.split('/').filter(Boolean)[0]||'').toLowerCase();
if(!u||['reel','reels','p','explore','direct','accounts','stories','tv'].includes(u)){alert('Kisi page ki PROFILE kholo (instagram.com/username), phir bookmark dabao.');return}
const codes=[];
const push=c=>{if(c&&c.length>=5&&!codes.includes(c))codes.push(c)};
say('@'+u+' ke reels dhoond rahe hain…');
/* 1) Instagram web API */
const H={'X-IG-App-ID':'936619743392459','X-Requested-With':'XMLHttpRequest'};
const ck=document.cookie.match(/csrftoken=([^;]+)/);if(ck)H['X-CSRFToken']=ck[1];
const get=async url=>{const r=await fetch(url,{headers:H,credentials:'include'});if(!r.ok)throw new Error('Instagram '+r.status);return r.json()};
let id='';
try{const p=await get('/api/v1/users/web_profile_info/?username='+encodeURIComponent(u));id=p&&p.data&&p.data.user&&p.data.user.id||''}catch(e){}
if(!id){const h=document.documentElement.innerHTML;const m=h.match(/"profilePage_(\\d+)"/)||h.match(/"profile_id":"(\\d+)"/)||h.match(/"target_id":"(\\d+)"/)||h.match(new RegExp('"pk":"?(\\\\d+)"?,"username":"'+u+'"'))||h.match(new RegExp('"id":"(\\\\d+)","username":"'+u+'"'));if(m)id=m[1]}
if(id){let next='',pages=0;
try{do{const j=await get('/api/v1/feed/user/'+id+'/?count=12'+(next?'&max_id='+next:''));
for(const it of (j.items||[]))if(it.media_type===2)push(it.code);
next=j.more_available&&j.next_max_id?String(j.next_max_id):'';pages++;say(codes.length+' reels mile…');await wait(1200);
}while(next&&pages<120)}catch(e){}}
/* 2) fallback: scroll the page and read reel links */
if(!codes.length){
say('Page scroll karke reels padh rahe hain… (tab pe hi raho)');
let same=0,last=-1,rounds=0;
while(same<6&&rounds<400){
document.querySelectorAll('a[href*="/reel/"]').forEach(a=>{const m=a.getAttribute('href').match(/\\/reel\\/([A-Za-z0-9_-]+)/);if(m)push(m[1])});
if(codes.length===last)same++;else{same=0;last=codes.length}
say(codes.length+' reels mile… (scroll ho raha hai)');
window.scrollTo(0,document.documentElement.scrollHeight);rounds++;await wait(1300);}
}
if(!codes.length)throw new Error('koi reel nahi mila. Profile ka Reels tab (instagram.com/'+u+'/reels/) khol kar dobara dabao.');
say(codes.length+' reels mile ✓ tool khul raha hai…');
await wait(600);
location.href=T+'/#ore-links='+encodeURIComponent(u)+':'+codes.join(',');
}catch(e){box.remove();alert('OSHO tool: '+(e&&e.message||e))}})();`;
  return "javascript:" + encodeURIComponent(src.replace(/\n/g, ""));
}
