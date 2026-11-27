// Quran ayahs -> Facebook Page. Run by GitHub Actions every 30 minutes.
// Secrets: FB_PAGE_ID, FB_PAGE_TOKEN. Progress is saved in state.json.
import { readFile, writeFile } from "node:fs/promises";

const PAGE_ID = process.env.FB_PAGE_ID;
const TOKEN = process.env.FB_PAGE_TOKEN;
const PER_POST = 3;      // ayahs per post (never crosses into the next surah)
const START_AYAH = 1;    // used only on the very first run (1..6236)
const TOTAL = 6236;
const GRAPH = "https://graph.facebook.com/v26.0";
const HASHTAGS = "#صدقة_لروح_المرحوم_عبدالكريم_حسن\n#قرءان_يتلى_آناء_الليل_وأطراف_النهار";

const toAr = (x) => String(x).replace(/\d/g, (d) => "٠١٢٣٤٥٦٧٨٩"[d]);
const strip = (s) => s.replace(/[\u064B-\u065F\u0670\u06D6-\u06ED]/g, "");

async function getJson(url, init, tries = 3) {
  for (let i = 1; ; i++) {
    try {
      const r = await fetch(url, init);
      const body = await r.json();
      if (!r.ok) throw new Error(`${r.status} ${JSON.stringify(body)}`);
      return body;
    } catch (e) {
      if (i >= tries) throw e;
      await new Promise((res) => setTimeout(res, 5000 * i));
    }
  }
}

async function loadNext() {
  try {
    const n = JSON.parse(await readFile("state.json", "utf8")).nextAyah;
    return n >= 1 && n <= TOTAL ? n : 1;
  } catch {
    return START_AYAH;
  }
}

if (!PAGE_ID || !TOKEN) throw new Error("Add FB_PAGE_ID and FB_PAGE_TOKEN as repository secrets");

let n = await loadNext();
const ayahs = [];
while (ayahs.length < PER_POST && n <= TOTAL) {
  const a = (await getJson(`https://api.alquran.cloud/v1/ayah/${n}/quran-uthmani`)).data;
  ayahs.push(a);
  n++;
  if (a.numberInSurah === a.surah.numberOfAyahs) break;
}

const lines = [];
for (const a of ayahs) {
  let text = a.text.trim();
  // Ayah 1 of each surah (except 1 and 9) includes the Basmala: put it on its own line
  if (a.numberInSurah === 1 && a.surah.number !== 1 && a.surah.number !== 9) {
    const w = text.split(/\s+/);
    if (strip(w[0]).startsWith("بسم") && w.length > 4) {
      lines.push(w.slice(0, 4).join(" "));
      text = w.slice(4).join(" ");
    }
  }
  lines.push(`${text} ﴿${toAr(a.numberInSurah)}﴾`);
}

const f = ayahs[0], l = ayahs[ayahs.length - 1];
const range = f === l ? toAr(f.numberInSurah) : `${toAr(f.numberInSurah)}-${toAr(l.numberInSurah)}`;
const message = `${lines.join("\n")}\n\n[${f.surah.name} : ${range}]\n\n${HASHTAGS}`;

const post = await getJson(`${GRAPH}/${PAGE_ID}/feed`, {
  method: "POST",
  body: new URLSearchParams({ message, access_token: TOKEN }),
});

// Saved only after Facebook accepted the post, so a failed post is retried next run
const next = n > TOTAL ? 1 : n;
await writeFile("state.json", JSON.stringify({ nextAyah: next }) + "\n");
console.log(`Posted ${post.id}: ${f.surah.englishName} ${f.numberInSurah}-${l.numberInSurah}. Next ayah: ${next}`);
