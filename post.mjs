// Quran ayahs + daily adhkar -> Facebook Page. Triggered every 15/30 min.
// Secrets: FB_PAGE_ID, FB_PAGE_TOKEN. Progress is saved in state.json.
import { readFile, writeFile } from "node:fs/promises";

// ===== Settings =====
const PER_POST = 3;            // ayahs per post (never crosses into the next surah)
const START_AYAH = 1;          // used only on the very first run (1..6236)
const CITY = "Khartoum";          // city for prayer times
const COUNTRY = "Sudan";
const TIME_ZONE = "Africa/Khartoum";
const PRAYER_METHOD = 5;       // 5 = Egyptian General Authority of Survey
const MINUTES_AFTER_PRAYER = 20;
// ====================

const PAGE_ID = process.env.FB_PAGE_ID;
const TOKEN = process.env.FB_PAGE_TOKEN;
const TOTAL = 6236;
const GRAPH = "https://graph.facebook.com/v26.0";
const HASHTAGS = "#صدقة_لروح_المرحوم_عبدالكريم_حسن\n#قرءان_يتلى_آناء_الليل_وأطراف_النهار";

// ---------- Adhkar ----------
const MORNING = `🌅 أذكار الصباح

أصبحنا وأصبح الملك لله، والحمد لله، لا إله إلا الله وحده لا شريك له، له الملك وله الحمد وهو على كل شيء قدير

اللهم بك أصبحنا، وبك أمسينا، وبك نحيا، وبك نموت، وإليك النشور

بسم الله الذي لا يضر مع اسمه شيء في الأرض ولا في السماء وهو السميع العليم (٣ مرات)

رضيت بالله ربا، وبالإسلام دينا، وبمحمد ﷺ نبيا (٣ مرات)

سبحان الله وبحمده (١٠٠ مرة)`;

const EVENING = `🌇 أذكار المساء

أمسينا وأمسى الملك لله، والحمد لله، لا إله إلا الله وحده لا شريك له، له الملك وله الحمد وهو على كل شيء قدير

اللهم بك أمسينا، وبك أصبحنا، وبك نحيا، وبك نموت، وإليك المصير

بسم الله الذي لا يضر مع اسمه شيء في الأرض ولا في السماء وهو السميع العليم (٣ مرات)

أعوذ بكلمات الله التامات من شر ما خلق (٣ مرات)

رضيت بالله ربا، وبالإسلام دينا، وبمحمد ﷺ نبيا (٣ مرات)`;

const TASBEEH = [
  "سبحان الله وبحمده، سبحان الله العظيم",
  "سبحان الله، والحمد لله، ولا إله إلا الله، والله أكبر",
  "لا إله إلا الله وحده لا شريك له، له الملك وله الحمد وهو على كل شيء قدير",
  "سبحان الله وبحمده، عدد خلقه، ورضا نفسه، وزنة عرشه، ومداد كلماته",
  "لا حول ولا قوة إلا بالله",
  "اللهم صل وسلم وبارك على نبينا محمد",
];

const ISTIGHFAR = [
  "أستغفر الله العظيم الذي لا إله إلا هو الحي القيوم وأتوب إليه",
  "اللهم أنت ربي لا إله إلا أنت، خلقتني وأنا عبدك، وأنا على عهدك ووعدك ما استطعت، أعوذ بك من شر ما صنعت، أبوء لك بنعمتك علي، وأبوء بذنبي فاغفر لي، فإنه لا يغفر الذنوب إلا أنت",
  "رب اغفر لي وتب علي إنك أنت التواب الرحيم",
  "أستغفر الله وأتوب إليه",
];

const DECEASED = [
  "اللهم اغفر له وارحمه، وعافه واعف عنه، وأكرم نزله، ووسع مدخله، واغسله بالماء والثلج والبرد، ونقه من الخطايا كما ينقى الثوب الأبيض من الدنس",
  "اللهم أبدله دارا خيرا من داره، وأهلا خيرا من أهله، وأدخله الجنة، وأعذه من عذاب القبر ومن عذاب النار",
  "اللهم إنه في ذمتك وحبل جوارك، فقه فتنة القبر وعذاب النار، وأنت أهل الوفاء والحق، فاغفر له وارحمه، إنك أنت الغفور الرحيم",
  "اللهم اجعل قبره روضة من رياض الجنة، ولا تجعله حفرة من حفر النار",
  "اللهم ارفع درجته في المهديين، واخلفه في عقبه في الغابرين، واغفر لنا وله يا رب العالمين، وافسح له في قبره ونور له فيه",
];

// Quranic duaa: fetched from the Quran API so the text matches the Mushaf exactly
const QURAN_DUAA = ["2:201", "3:8", "7:23", "14:41", "17:24", "18:10", "21:87", "23:118", "25:74", "59:10", "71:28", "3:193"];

// prayer -> post builder
const SLOTS = [
  { key: "Fajr", build: async () => MORNING },
  { key: "Dhuhr", build: async (s) => `📿 تسبيح واستغفار\n\n${pick(TASBEEH, s, "tasbeeh")}\n\n${pick(ISTIGHFAR, s, "istighfar")}` },
  { key: "Asr", build: async () => EVENING },
  { key: "Maghrib", build: async (s) => `🤲 دعاء للمرحوم عبدالكريم حسن\n\n${pick(DECEASED, s, "deceased")}\n\nآمين يا رب العالمين` },
  { key: "Isha", build: quranDuaa },
];

// ---------- helpers ----------
const toAr = (x) => String(x).replace(/\d/g, (d) => "٠١٢٣٤٥٦٧٨٩"[d]);
const strip = (s) => s.replace(/[ً-ٰٟۖ-ۭ]/g, "");

function pick(list, state, name) {
  state.rotation ??= {};
  const i = state.rotation[name] ?? 0;
  state.rotation[name] = (i + 1) % list.length;
  return list[i % list.length];
}

async function quranDuaa(state) {
  const ref = pick(QURAN_DUAA, state, "quranDuaa");
  const a = (await getJson(`https://api.alquran.cloud/v1/ayah/${ref}/quran-uthmani`)).data;
  return `🤲 دعاء من القرآن الكريم\n\n${a.text.trim()} ﴿${toAr(a.numberInSurah)}﴾\n\n[${a.surah.name} : ${toAr(a.numberInSurah)}]`;
}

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

async function postToFacebook(message) {
  const post = await getJson(`${GRAPH}/${PAGE_ID}/feed`, {
    method: "POST",
    body: new URLSearchParams({ message, access_token: TOKEN }),
  });
  return post.id;
}

async function loadState() {
  try {
    return JSON.parse(await readFile("state.json", "utf8"));
  } catch {
    return {};
  }
}
const saveState = (s) => writeFile("state.json", JSON.stringify(s) + "\n");

// Local date/time in TIME_ZONE (NOW env var can override for testing)
function localNow() {
  const d = process.env.NOW ? new Date(process.env.NOW) : new Date();
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", hourCycle: "h23",
    }).formatToParts(d).map((x) => [x.type, x.value])
  );
  return { date: `${p.year}-${p.month}-${p.day}`, ddmmyyyy: `${p.day}-${p.month}-${p.year}`, minutes: +p.hour * 60 + +p.minute };
}

// ---------- 1) Ayahs ----------
async function postAyahs(state) {
  let n = state.nextAyah >= 1 && state.nextAyah <= TOTAL ? state.nextAyah : START_AYAH;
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
  const id = await postToFacebook(`${lines.join("\n")}\n\n[${f.surah.name} : ${range}]\n\n${HASHTAGS}`);

  // Saved only after Facebook accepted the post, so a failed post is retried next run
  state.nextAyah = n > TOTAL ? 1 : n;
  await saveState(state);
  console.log(`Ayahs posted ${id}: ${f.surah.englishName} ${f.numberInSurah}-${l.numberInSurah}. Next ayah: ${state.nextAyah}`);
}

// ---------- 2) Adhkar at prayer times ----------
async function postAdhkar(state) {
  const now = localNow();
  const t = (await getJson(
    `https://api.aladhan.com/v1/timingsByCity/${now.ddmmyyyy}?city=${encodeURIComponent(CITY)}&country=${encodeURIComponent(COUNTRY)}&method=${PRAYER_METHOD}`
  )).data.timings;
  const mins = (hhmm) => { const [h, m] = hhmm.slice(0, 5).split(":").map(Number); return h * 60 + m; };

  if (state.adhkar?.date !== now.date) state.adhkar = { date: now.date, done: [] };

  // Find the latest slot whose time has come today; earlier missed ones are skipped
  let due = -1;
  SLOTS.forEach((s, i) => { if (now.minutes >= mins(t[s.key]) + MINUTES_AFTER_PRAYER) due = i; });
  if (due < 0 || state.adhkar.done.includes(SLOTS[due].key)) return;

  const slot = SLOTS[due];
  const text = await slot.build(state);
  const id = await postToFacebook(`${text}\n\n${HASHTAGS}`);
  for (let i = 0; i <= due; i++) if (!state.adhkar.done.includes(SLOTS[i].key)) state.adhkar.done.push(SLOTS[i].key);
  await saveState(state);
  console.log(`Adhkar posted ${id}: ${slot.key}`);
}

// ---------- run ----------
if (!PAGE_ID || !TOKEN) throw new Error("Add FB_PAGE_ID and FB_PAGE_TOKEN as repository secrets");

const state = await loadState();
await postAyahs(state);
try {
  await postAdhkar(state); // an adhkar problem never stops the ayah posts
} catch (e) {
  console.error("Adhkar skipped:", e.message);
}
