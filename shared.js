
const SUPABASE_URL = "https://uoddwpgyzvgvprucvkjv.supabase.co";
const SUPABASE_KEY = "sb_publishable_vCgHPyuVkRLNQ3b6h-sVkw_pKuuJnJs";

const db = supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true
  }
});

const DURATION = 30000;

// Nombre de choix des questions à choix multiples.
const CHOICES = 6;

// Points d'une bonne réponse selon le temps de réponse (en ms depuis
// le lancement de la question) :
//   0–5 s  → +3   ·   5–15 s → +2   ·   15–30 s → +1
const SPEED_POINTS = [
  { until: 5000, points: 3 },
  { until: 15000, points: 2 },
  { until: Infinity, points: 1 }
];

function speedPoints(elapsedMs) {
  const elapsed = Math.max(0, Number(elapsedMs) || 0);
  return SPEED_POINTS.find((step) => elapsed < step.until).points;
}

function isCorrect(choice, correct) {
  return choice != null && correct != null && Number(choice) === Number(correct);
}

// ==========================================
// HORLOGE SYNCHRONISÉE AVEC LE SERVEUR
// ==========================================
// Tous les appareils (admin, TV, téléphones) utilisent serverNow()
// au lieu de Date.now(), pour que la fin du chrono arrive au même
// moment partout, même si les horloges locales sont décalées.
// Nécessite la fonction SQL public.server_now() (voir supabase/fixes.sql).
// Si elle n'existe pas, on retombe sur l'horloge locale.

let clockOffset = 0;

function serverNow() {
  return Date.now() + clockOffset;
}

async function syncClock() {
  try {
    let best = null;

    for (let i = 0; i < 3; i++) {
      const sentAt = Date.now();
      const { data, error } = await db.rpc("server_now");
      const receivedAt = Date.now();

      if (error) throw error;

      const serverTime = Number(data);
      if (!Number.isFinite(serverTime)) throw new Error("Invalid server time");

      const roundTrip = receivedAt - sentAt;

      if (!best || roundTrip < best.roundTrip) {
        best = {
          roundTrip,
          offset: serverTime + roundTrip / 2 - receivedAt
        };
      }
    }

    clockOffset = best.offset;
    console.log("[BBC Clock] Offset:", Math.round(clockOffset), "ms");
  } catch (error) {
    console.warn("[BBC Clock] Sync unavailable, using local clock:", error?.message || error);
  }
}

const clockReady = syncClock();
setInterval(syncClock, 5 * 60 * 1000);

const MUSIC_DIR = "musics";
let currentMusic = null;

function playTrack(name, { loop = false, volume = 0.7 } = {}) {
  stopTrack();

  const audio = new Audio(`${MUSIC_DIR}/${name}.mp3`);
  audio.loop = loop;
  audio.volume = volume;
  currentMusic = audio;

  audio.play().catch(error =>
    console.warn("Audio unavailable:", name, error)
  );

  return audio;
}

function stopTrack() {
  if (!currentMusic) return;

  currentMusic.pause();
  currentMusic.currentTime = 0;
  currentMusic = null;
}

function playEffect(name, volume = 0.85) {
  const audio = new Audio(`${MUSIC_DIR}/${name}.mp3`);
  audio.volume = volume;

  audio.play().catch(error =>
    console.warn("Sound unavailable:", name, error)
  );

  return audio;
}

const L = ["A", "B", "C", "D", "E", "F"];

const $ = (id) => document.getElementById(id);

async function getState() {
  const { data, error } = await db
    .from("game")
    .select("*")
    .eq("id", 1)
    .single();

  if (error) throw error;
  return data;
}

async function getQuestion(i) {
  const { data, error } = await db
    .from("questions")
    .select("*")
    .eq("idx", i)
    .maybeSingle();

  if (error) throw error;
  return data;
}

async function getGroups() {
  const { data, error } = await db
    .from("groups")
    .select("*")
    .order("score", { ascending: false })
    .order("id");

  if (error) throw error;
  return data || [];
}

function isReveal(state) {
  if (!state || state.phase !== "question") return false;
  return serverNow() - Number(state.started_at) >= DURATION;
}

// Exécute loadFn sans jamais lancer deux chargements en parallèle.
// Si un appel arrive pendant un chargement, un nouveau chargement est
// relancé juste après (rien n'est perdu), et la promesse renvoyée ne se
// résout qu'une fois l'état le plus récent chargé.
function serializedLoader(loadFn) {
  let running = null;
  let again = false;

  return function load() {
    if (running) {
      again = true;
      return running;
    }

    running = (async () => {
      try {
        do {
          again = false;
          await loadFn();
        } while (again);
      } finally {
        running = null;
      }
    })();

    return running;
  };
}

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[char]);
}

function live(tables, callback) {
  const channel = db.channel(
    "bbc-" + Math.random().toString(36).slice(2)
  );

  tables.forEach((table) => {
    channel.on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table
      },
      callback
    );
  });

  channel.subscribe((status, err) => {
    console.log("[BBC Realtime]", status);

    if (status === "SUBSCRIBED") {
      console.log("Connexion Realtime réussie !");
    }

    if (status === "CHANNEL_ERROR") {
      console.error("Erreur Realtime :", err);
    }

    if (status === "TIMED_OUT") {
      console.error("Connexion Realtime expirée.");
    }

    if (status === "CLOSED") {
      console.warn("Connexion Realtime fermée.");
    }
  });

  return channel;
}

let audioContext;

function tone(frequency, delay, duration, type = "square", volume = 0.12) {
  try {
    audioContext = audioContext || new AudioContext();

    const oscillator = audioContext.createOscillator();
    const gain = audioContext.createGain();
    const startAt = audioContext.currentTime + delay;

    oscillator.type = type;
    oscillator.frequency.value = frequency;

    gain.gain.setValueAtTime(volume, startAt);
    gain.gain.exponentialRampToValueAtTime(0.001, startAt + duration);

    oscillator.connect(gain);
    gain.connect(audioContext.destination);

    oscillator.start(startAt);
    oscillator.stop(startAt + duration);
  } catch (error) {
    console.warn("Audio unavailable:", error);
  }
}

const sfx = {
  win() {
    [523, 659, 784, 1047].forEach((frequency, index) => {
      tone(frequency, index * 0.1, 0.25);
    });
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
  }
};


function drawPixel(canvas, image, progress) {
  if (!canvas || !image || !image.naturalWidth) return;

  const context = canvas.getContext("2d");
  const width = 800;
  const height = Math.round(
    (width * image.naturalHeight) / image.naturalWidth
  );

  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;

  // Révélation : on affiche l'image nette
  if (progress >= 1) {
    context.clearRect(0, 0, width, height);
    context.imageSmoothingEnabled = true;
    context.drawImage(image, 0, 0, width, height);
    return;
  }

  const p = Math.max(0, Math.min(1, progress * 0.6));

  // Début extrêmement pixelisé, puis amélioration progressive
  const factor = 0.003 + Math.pow(p, 2.2) * 0.997;

  // Seulement 1 à 3 gros pixels au tout début
  const smallWidth = Math.max(2, Math.round(1 + 799 * factor));
  const smallHeight = Math.max(1, Math.round(height * smallWidth / width));

  // Canvas temporaire pour éviter les artefacts
  const temp = document.createElement("canvas");
  temp.width = smallWidth;
  temp.height = smallHeight;

  const tempContext = temp.getContext("2d");
  tempContext.imageSmoothingEnabled = true;
  tempContext.drawImage(image, 0, 0, smallWidth, smallHeight);

  context.clearRect(0, 0, width, height);
  context.imageSmoothingEnabled = false;
  context.drawImage(temp, 0, 0, smallWidth, smallHeight, 0, 0, width, height);
}
