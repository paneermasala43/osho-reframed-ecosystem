# OSHO REFRAMED ECOSYSTEM

Reel ki audio ko ek animated 9:16 (1080×1920) storytelling video mein badalta hai. Ek hi click mein 3 videos banti hain: Instagram Reel, YouTube Shorts aur Facebook Reel. Saara heavy kaam (transcription, animation, video encoding) aapke browser mein hota hai. Koi paid API nahi hai.

**Live: https://osho-reframed-ecosystem.vercel.app**

**Poori project detail ek hi file mein (kisi bhi developer / AI ko do): [docs/PROJECT_GUIDE.md](docs/PROJECT_GUIDE.md)**

## Use kaise karein (3 steps)

1. **Reel Link → MP3**
   - Engine chuno, reel ka link paste karo aur "MP3 banao" dabao. Tool khud audio nikaal kar MP3 Media Tray mein daal deta hai. Na koi bahar ki site khulti hai, na MP4 save hota hai. (Iske liye Vercel mein `IG_SESSIONID` chahiye, neeche dekho.)
   - Koi engine kaam na kare to red "Website band hai?" link se use list se hata do.
   - Link na chale to neeche file upload karo (MP3 / M4A / WAV / MP4).
2. **Scenes + AI Director**
   - Transcribe karo. Subtitles theek kar sakte ho.
   - AI Director: **"AI khud karega"** (ek click) ya **"Apne AI se"** (prompt copy, apne ChatGPT/Claude mein paste, jawab wapas paste).
   - Hook line likho. Har scene ka visual, haath ka pose aur camera badal sakte ho. Project save kar lo.
3. **Render 3 Platforms**
   - Watermark (DP + @username) saved rehta hai. Edit, phir Save.
   - Music, subtitles aur progress bar ke options hain. YT/FB ki max length chuno.
   - **Render karo** dabao. Har video ka alag Download, Cover PNG aur Caption + hashtags milega.

Saari files **Media Tray** (browser storage) mein save hoti hain, isliye Downloads folder saaf rehta hai.

## Local run

```bash
npm install
npm run dev     # http://localhost:3000
npm run build   # production check
```

## Vercel deploy

1. GitHub repo `main` par push karo. Vercel apne aap build karke live kar deta hai (~1 min).
2. Vercel → Project → Settings → Environment Variables. Har change ke baad Deployments → ⋯ → Redeploy:

| Variable | Kya karta hai | Kahan se milega |
|---|---|---|
| `IG_SESSIONID` | Reel link → MP3 chalu karta hai | Ek **spare** Instagram account se instagram.com par login karo → F12 → Application → Cookies → `sessionid` ki value |
| `GROQ_API_KEY` | Transcription ~5 sec mein, best quality | console.groq.com par free key |
| `GEMINI_API_KEY` | Auto AI Director Gemini se chalta hai | aistudio.google.com par free key |

Teeno optional hain. Bina keys ke transcription aapke GPU/CPU par hota hai aur AI Director free Pollinations se chalta hai. Keys sirf dashboard mein daalo — kabhi code, chat ya docs mein nahi.

## Limits

- Best: laptop/PC par latest Chrome ya Edge. Render ke dauran tab khula rakho.
- Pehli baar transcription mein AI model download hota hai (80–250 MB). Uske baad wo cache mein rehta hai.
- 1 min audio ka render aam laptop par ~1–3 min leta hai (har platform alag).
