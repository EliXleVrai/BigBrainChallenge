const SUPABASE_URL = "https://uoddwpgyzvgvprucvkjv.supabase.co",
  SUPABASE_KEY = "sb_publishable_vCgHPyuVkRLNQ3b6h-sVkw_pKuuJnJs",
  ADMIN_PIN = "2026";
const db = supabase.createClient(SUPABASE_URL, SUPABASE_KEY),
  DURATION = 30000,
  L = ["A", "B", "C", "D"];
const getState = async () =>
  (await db.from("game").select("*").eq("id", 1).single()).data;
const getQuestion = async (i) =>
  (await db.from("questions").select("*").eq("idx", i).maybeSingle()).data;
const getGroups = async () =>
  (
    await db
      .from("groups")
      .select("*")
      .order("score", { ascending: false })
      .order("id")
  ).data || [];
const isReveal = (s) =>
  s.phase == "question" && Date.now() - s.started_at >= DURATION;
const $ = (id) => document.getElementById(id);
function live(tables, cb) {
  const c = db.channel("bbc" + Math.random());
  tables.forEach((t) =>
    c.on("postgres_changes", { event: "*", schema: "public", table: t }, cb),
  );
  c.subscribe();
}
let ac;
function tone(f, t, d, ty = "square", v = 0.12) {
  try {
    ac = ac || new AudioContext();
    const o = ac.createOscillator(),
      g = ac.createGain(),
      n = ac.currentTime + t;
    o.type = ty;
    o.frequency.value = f;
    g.gain.setValueAtTime(v, n);
    g.gain.exponentialRampToValueAtTime(0.001, n + d);
    o.connect(g);
    g.connect(ac.destination);
    o.start(n);
    o.stop(n + d);
  } catch (e) {}
}
const sfx = {
  win() {
    [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.1, 0.25));
  },
  lose() {
    tone(160, 0, 0.5, "sawtooth", 0.25);
    tone(110, 0.3, 0.7, "sawtooth", 0.25);
  },
  reveal() {
    tone(440, 0, 0.15);
    tone(880, 0.15, 0.4);
  },
  start() {
    tone(330, 0, 0.1);
    tone(494, 0.12, 0.2);
  },
};
function drawPixel(cv, img, f) {
  if (!img.naturalWidth) return;
  const c = cv.getContext("2d");
  cv.width = 800;
  cv.height = Math.round((800 * img.naturalHeight) / img.naturalWidth);
  const s = f >= 1 ? 1 : Math.max(0.02, f * f),
    w = Math.max(4, Math.round(cv.width * s)),
    h = Math.max(3, Math.round(cv.height * s));
  c.imageSmoothingEnabled = false;
  c.drawImage(img, 0, 0, w, h);
  c.drawImage(cv, 0, 0, w, h, 0, 0, cv.width, cv.height);
}
