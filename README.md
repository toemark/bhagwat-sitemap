# Bhagwat Prapti Sandesh Darshan Sitemap Page

Ye ek static GitHub Pages site hai. Page `data/links.json` se links read karta hai, aur GitHub Action har 30 minute me original sitemap se data refresh karta hai:

`https://bhagwatpraptisandeshdarshan.com/sitemap/`

## Deploy ka tarika

1. Is folder ke saare files ek GitHub repository me push/upload karein.
2. GitHub repository me `Settings` -> `Pages` open karein.
3. `Build and deployment` me source `Deploy from a branch` rakhein.
4. Branch `main` aur folder `/root` select karke save karein.
5. `Actions` tab me `Update sitemap data` workflow ko manually run kar dein, ya first scheduled run ka wait karein.

Workflow jab bhi new links detect karega, `data/links.json` update karke commit karega. GitHub Pages us updated JSON ko serve karega, aur page par links automatically dikh jayenge.

Backlink note: generated links normal `<a href="...">` anchors hain. Inme `rel="nofollow"`, `rel="sponsored"`, ya `rel="ugc"` nahi lagaya gaya hai, isliye ye default dofollow links hain. Automation `links.html` bhi generate karta hai jisme saare links plain static HTML me available hote hain.

Note: GitHub scheduled workflows exact real-time nahi hote; usually kuch minute delay ho sakta hai. Instant refresh chahiye ho to `Actions` tab se workflow manually run karein.

## Local update test

Node.js installed ho to ye command run kar sakte hain:

```bash
npm run update:sitemap
```

Sitemap URL change karna ho to:

```bash
SITEMAP_URL="https://example.com/sitemap/" npm run update:sitemap
```
