# OSHO REFRAMED ECOSYSTEM

Reel ki audio ko ek animated 9:16 (1080×1920) storytelling video mein badalta hai. Ek hi click mein 3 videos banti hain: Instagram Reel, YouTube Shorts aur Facebook Reel. Saara heavy kaam (transcription, animation, video encoding) aapke browser mein hota hai. Koi paid API nahi hai.

**Poori technical detail (future developer / AI ke liye): [docs/PROJECT_GUIDE.md](docs/PROJECT_GUIDE.md)**

## Use kaise karein (3 steps)

1. **Audio Upload**
   - Reel ki MP3 (ya M4A / WAV / MP4) drop karo.
   - MP3 chahiye to "Downloader site" dropdown se site chuno aur link paste karo. Tool link copy karke wo site khol dega.
   - Koi site band ho jaaye to red "Website band hai?" link se use list se hata do.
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

## Netlify deploy

1. GitHub repo ko Netlify par import karo ("Add new site" → "Import from Git").
2. Build settings `netlify.toml` se apne aap aa jaati hain (build `npm run build`, Node 22).
3. (Optional) Site configuration → Environment variables mein `GEMINI_API_KEY` daalo (aistudio.google.com se free key). Isse Auto AI Director Gemini use karega. Bina key ke bhi free Pollinations AI chalta hai.

## Limits

- Best: laptop/PC par latest Chrome ya Edge. Render ke dauran tab khula rakho.
- Pehli baar transcription mein AI model download hota hai (80–250 MB). Uske baad wo cache mein rehta hai.
- 1 min audio ka render aam laptop par ~1–3 min leta hai (har platform alag).
