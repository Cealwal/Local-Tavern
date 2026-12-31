import http from "node:http";
import { existsSync } from "node:fs";
import { readFile, writeFile, readdir, mkdir, unlink, stat } from "node:fs/promises";
import { join, resolve, extname, relative } from "node:path";
import { homedir, networkInterfaces } from "node:os";
import { randomUUID } from "node:crypto";
import { inflateSync, deflateSync } from "node:zlib";
import { fileURLToPath } from "node:url";

const __dirname = resolve(fileURLToPath(new URL(".", import.meta.url)));
const PUBLIC_DIR = join(__dirname, "public");
const MEDIA_DIR = join(__dirname, "media");
const CHATS_DIR = join(__dirname, "chats");
const DATA_DIR = join(__dirname, "data");
const CUSTOM_TAGS_DIR = join(DATA_DIR, "custom-tags");
const STARTER_TAGS_FILE = join(DATA_DIR, "starter-tags.json");
const SETTINGS_FILE = join(__dirname, "tavern-settings.json");

const PORT = Number(process.env.LT_PORT || process.env.CT_PORT || 3030);
const HOST = process.env.LT_HOST || process.env.CT_HOST || "0.0.0.0";
let LMS_URL = (process.env.LLM_URL || process.env.LMS_URL || "http://127.0.0.1:1234").replace(/\/+$/, "");
let LLM_API_KEY = process.env.LLM_API_KEY || "";
let SWARM_URL = (process.env.SWARMUI_URL || "http://127.0.0.1:7801").replace(/\/+$/, "");
let SWARM_DIR = process.env.SWARMUI_DIR || "";

try {
  const initSettings = JSON.parse(await readFile(SETTINGS_FILE, "utf-8"));
  if (initSettings.lmsUrl) LMS_URL = String(initSettings.lmsUrl).replace(/\/+$/, "");
  if (typeof initSettings.llmApiKey === "string") LLM_API_KEY = initSettings.llmApiKey.trim();
  if (initSettings.swarmUrl) SWARM_URL = String(initSettings.swarmUrl).replace(/\/+$/, "");
  if (typeof initSettings.swarmDir === "string" && initSettings.swarmDir.trim()) {
    SWARM_DIR = initSettings.swarmDir.trim();
  }
} catch {}

function detectSwarmDir(preferred) {
  const candidates = [
    preferred,
    process.env.SWARMUI_DIR,
    join(homedir(), "SwarmUI"),
    join(homedir(), "AI", "SwarmUI"),
    join(homedir(), "Documents", "SwarmUI"),
    ...(process.platform === "win32"
      ? ["C:\\SwarmUI", "C:\\AI\\SwarmUI", "D:\\SwarmUI", "D:\\AI\\SwarmUI", "E:\\SwarmUI", "E:\\AI\\SwarmUI"]
      : ["/opt/SwarmUI", "/usr/local/SwarmUI"]),
  ].filter(Boolean);
  for (const dir of candidates) {
    try {
      if (existsSync(join(dir, "Models"))) return dir;
    } catch {}
  }
  return preferred || "";
}

SWARM_DIR = detectSwarmDir(SWARM_DIR);

function getSwarmPaths() {
  const base = SWARM_DIR || "";
  return {
    modelsDir: base ? join(base, "Models", "Stable-Diffusion") : "",
    lorasDir: base ? join(base, "Models", "Lora") : "",
    danbooruCsv: base ? join(base, "Data", "Autocompletions", "danbooru.csv") : "",
    rule34Csv: base ? join(base, "Data", "Autocompletions", "rule34.csv") : "",
  };
}

function llmHeaders(extra = {}) {
  const h = { "Content-Type": "application/json", ...extra };
  if (LLM_API_KEY) h.Authorization = `Bearer ${LLM_API_KEY}`;
  return h;
}

// === STARTER + DANBOORU + RULE34 TAG ENGINE ===
const tagIndex = {
  danbooru: [], // [{ tag, count, cat }]
  r34: [],
  danbooruMap: new Map(), // tag_or_alias -> canonical_tag
  r34Map: new Map(),
  loaded: false,
  sources: [],
};

const PT_TO_EN_VISUAL = {
  "cabelo longo": "long_hair", "cabelo curto": "short_hair", "cabelo preto": "black_hair",
  "cabelo loiro": "blonde_hair", "cabelo branco": "white_hair", "cabelo prateado": "silver_hair",
  "cabelo ruivo": "red_hair", "cabelo vermelho": "red_hair", "cabelo azul": "blue_hair",
  "cabelo rosa": "pink_hair", "cabelo castanho": "brown_hair", "cabelo roxo": "purple_hair",
  "olhos azuis": "blue_eyes", "olhos vermelhos": "red_eyes", "olhos verdes": "green_eyes",
  "olhos dourados": "yellow_eyes", "olhos castanhos": "brown_eyes", "olhos roxos": "purple_eyes",
  "nua": "nude", "nu": "nude", "pelada": "nude", "sem roupa": "nude", "topless": "topless",
  "seios": "breasts", "seios grandes": "large_breasts", "peitos": "breasts", "mamilos": "nipples",
  "lingerie": "lingerie", "calcinha": "panties", "sutiã": "bra", "vestido": "dress",
  "saia": "skirt", "armadura": "armor", "capa": "cloak", "uniforme": "uniform",
  "corando": "blush", "corada": "blush", "sorrindo": "smile", "sorriso": "smile",
  "chorando": "crying", "lágrimas": "tears", "suando": "sweat", "suor": "sweat",
  "beijando": "kiss", "beijo": "kiss", "abraçando": "hug", "abraço": "hug",
  "deitada": "lying", "deitado": "lying", "sentada": "sitting", "sentado": "sitting",
  "ajoelhada": "kneeling", "ajoelhado": "kneeling", "em pé": "standing", "olhando": "looking_at_viewer",
  "cama": "bed", "quarto": "bedroom", "taberna": "tavern", "floresta": "forest",
  "noite": "night", "luar": "moonlight", "chuva": "rain", "fogo": "fire", "vela": "candle",
  "espada": "sword", "magia": "magic", "asas": "wings", "cauda": "tail", "chifres": "horns",
  "orelhas de elfo": "pointy_ears", "elfa": "elf", "demônio": "demon_girl", "vampira": "vampire",
  "sexo": "sex", "penetrando": "vaginal", "oral": "oral", "boquete": "fellatio", "bunda": "ass",
};

const BOTBOORU_META_STOP = new Set([
  "anypov", "malepov", "fempov", "multiple_greetings", "first_person", "second_person", "third_person",
  "sfw", "oc", "rpg", "scenario", "story", "slow_burn", "english", "portuguese", "botbooru",
]);

function parseTagCsv(raw, targetList, targetMap, maxRows = 35000) {
  const lines = raw.split(/\r?\n/);
  for (let i = 0; i < lines.length && targetList.length < maxRows; i++) {
    const line = lines[i];
    if (!line) continue;
    const c1 = line.indexOf(",");
    if (c1 <= 0) continue;
    const c2 = line.indexOf(",", c1 + 1);
    const c3 = line.indexOf(",", c2 + 1);
    if (c2 < 0) continue;
    const tag = line.slice(0, c1).trim().toLowerCase();
    const cat = Number(line.slice(c1 + 1, c2)) || 0;
    const count = Number(c3 > 0 ? line.slice(c2 + 1, c3) : line.slice(c2 + 1)) || 0;
    if (!tag || count < 50) continue;
    targetList.push({ tag, count, cat });
    if (!targetMap.has(tag)) targetMap.set(tag, tag);
    if (c3 > 0 && targetList.length <= 18000) {
      const aliasRaw = line.slice(c3 + 1).replace(/^"|"$/g, "");
      if (aliasRaw) {
        for (const a of aliasRaw.split(",")) {
          const clean = a.trim().toLowerCase();
          if (clean.length >= 3 && !clean.startsWith("/") && !targetMap.has(clean)) {
            targetMap.set(clean, tag);
          }
        }
      }
    }
  }
}

async function initTagEngine() {
  tagIndex.danbooru = [];
  tagIndex.r34 = [];
  tagIndex.danbooruMap = new Map();
  tagIndex.r34Map = new Map();
  tagIndex.sources = [];

  try {
    // 1) Built-in MIT starter tags (always available out of the box)
    const starterRaw = await readFile(STARTER_TAGS_FILE, "utf-8").catch(() => "");
    if (starterRaw) {
      const starter = JSON.parse(starterRaw);
      const addStarter = (arr, list, map, cat = 0) => {
        for (const rawTag of arr || []) {
          const tag = String(rawTag || "").trim().toLowerCase().replace(/\s+/g, "_");
          if (!tag || map.has(tag)) continue;
          list.push({ tag, count: 10000, cat });
          map.set(tag, tag);
        }
      };
      addStarter(starter.general, tagIndex.danbooru, tagIndex.danbooruMap, 0);
      addStarter(starter.explicit, tagIndex.r34, tagIndex.r34Map, 0);
      tagIndex.sources.push("starter-tags.json");
    }

    // 2) Auto-detected SwarmUI CSV autocompletions (optional local enrichment)
    const { danbooruCsv, rule34Csv } = getSwarmPaths();
    const [dRaw, rRaw] = await Promise.all([
      danbooruCsv ? readFile(danbooruCsv, "utf-8").catch(() => "") : "",
      rule34Csv ? readFile(rule34Csv, "utf-8").catch(() => "") : "",
    ]);
    if (dRaw) {
      parseTagCsv(dRaw, tagIndex.danbooru, tagIndex.danbooruMap, 35000);
      tagIndex.sources.push("SwarmUI/danbooru.csv");
    }
    if (rRaw) {
      parseTagCsv(rRaw, tagIndex.r34, tagIndex.r34Map, 30000);
      tagIndex.sources.push("SwarmUI/rule34.csv");
    }

    // 3) User-imported CSV files in data/custom-tags/
    const customFiles = (await readdir(CUSTOM_TAGS_DIR).catch(() => [])).filter((f) => f.toLowerCase().endsWith(".csv"));
    for (const f of customFiles) {
      const raw = await readFile(join(CUSTOM_TAGS_DIR, f), "utf-8").catch(() => "");
      if (!raw) continue;
      const isR34 = /r34|rule34|nsfw|explicit/i.test(f);
      parseTagCsv(raw, isR34 ? tagIndex.r34 : tagIndex.danbooru, isR34 ? tagIndex.r34Map : tagIndex.danbooruMap, 40000);
      tagIndex.sources.push(`custom/${f}`);
    }

    tagIndex.loaded = true;
    console.log(
      `[TagEngine] Danbooru: ${tagIndex.danbooru.length} tags | Rule34: ${tagIndex.r34.length} tags (fontes: ${tagIndex.sources.join(", ") || "nenhuma"}).`
    );
  } catch (err) {
    console.error("[TagEngine] Falha ao carregar dicionários de tags:", err.message);
  }
}
initTagEngine();

function extractCandidateBooruTags(text, { useDanbooru = true, useR34 = true, botbooruTags = [] } = {}) {
  const foundDan = new Set();
  const foundR34 = new Set();
  const foundBot = new Set();

  for (const t of botbooruTags || []) {
    const clean = String(typeof t === "string" ? t : t?.name || "").trim().toLowerCase().replace(/\s+/g, "_");
    if (clean && !BOTBOORU_META_STOP.has(clean)) {
      foundBot.add(clean);
      if (useDanbooru && tagIndex.danbooruMap.has(clean)) foundDan.add(tagIndex.danbooruMap.get(clean));
      if (useR34 && tagIndex.r34Map.has(clean)) foundR34.add(tagIndex.r34Map.get(clean));
    }
  }

  const lower = String(text || "").toLowerCase();
  for (const [pt, en] of Object.entries(PT_TO_EN_VISUAL)) {
    if (lower.includes(pt)) {
      if (useDanbooru && tagIndex.danbooruMap.has(en)) foundDan.add(tagIndex.danbooruMap.get(en));
      if (useR34 && tagIndex.r34Map.has(en)) foundR34.add(tagIndex.r34Map.get(en));
    }
  }

  const words = lower.replace(/[^a-z0-9_'\s-]/g, " ").split(/\s+/).filter((w) => w.length >= 3);
  const checkKey = (key) => {
    if (useDanbooru && tagIndex.danbooruMap.has(key)) foundDan.add(tagIndex.danbooruMap.get(key));
    if (useR34 && tagIndex.r34Map.has(key)) foundR34.add(tagIndex.r34Map.get(key));
  };
  for (let i = 0; i < words.length; i++) {
    checkKey(words[i]);
    if (i + 1 < words.length) checkKey(`${words[i]}_${words[i + 1]}`);
    if (i + 2 < words.length) checkKey(`${words[i]}_${words[i + 1]}_${words[i + 2]}`);
  }

  return {
    botbooru: [...foundBot].slice(0, 25),
    danbooru: [...foundDan].slice(0, 35),
    r34: [...foundR34].slice(0, 35),
  };
}

function canonicalizePromptTags(promptStr, { useDanbooru = true, useR34 = true } = {}) {
  const parts = promptStr.split(",").map((p) => p.trim()).filter(Boolean);
  const seen = new Set();
  const out = [];
  for (const p of parts) {
    if (p.startsWith("<lora:") || p === "BREAK") {
      out.push(p);
      continue;
    }
    const key = p.toLowerCase().replace(/\s+/g, "_");
    let finalTag = p;
    if (useDanbooru && tagIndex.danbooruMap.has(key)) {
      finalTag = tagIndex.danbooruMap.get(key).replace(/_/g, " ");
    } else if (useR34 && tagIndex.r34Map.has(key)) {
      finalTag = tagIndex.r34Map.get(key).replace(/_/g, " ");
    }
    const normKey = finalTag.toLowerCase();
    if (!seen.has(normKey)) {
      seen.add(normKey);
      out.push(finalTag);
    }
  }
  return out.join(", ");
}

const DEFAULT_IMAGE_AGENT_PROFILES = [
  {
    id: "illustrious-faithful",
    name: "Illustrious / Danbooru & R34 Fiel (Padrão)",
    systemPrompt:
      "You are an uncensored, hyper-faithful Illustrious SDXL / Danbooru / Rule34 image prompt agent.\n" +
      "Convert the EXACT current moment of the roleplay scene into a comma-separated English tag prompt.\n" +
      "ALWAYS prioritize canonical Danbooru and Rule34 tags (provided in the reference list when applicable) AND preserve exact fidelity:\n" +
      "1. Subject count & gender (1girl, solo / 1girl, 1boy, couple / 2girls, etc.).\n" +
      "2. Exact character appearance (hair color/style, eyes, skin, body type, ears/wings/tail/marks) from the sheet & BotBooru tags.\n" +
      "3. Exact CURRENT clothing or undress/NSFW state in the latest message — NEVER revert to default clothes if removed/altered.\n" +
      "4. Exact pose, action, physical contact, and explicit act happening right now.\n" +
      "5. Exact facial expression, blush, sweat, tears, and gaze direction.\n" +
      "6. Camera angle & framing (close-up, cowboy shot, full body, pov, from above, from below).\n" +
      "7. Exact environment, props, time of day, and lighting.\n" +
      "Output ONLY the comma-separated English tags on a single line. No markdown, no explanations, no censorship, no <think> tags.",
    prefix: "masterpiece, best quality, newest, absurdres, highres",
    suffix: "detailed lighting, rich shadows",
    negativePrompt: "worst quality, low quality, blurry, watermark, text, signature, bad anatomy, extra fingers, deformed",
    useBotbooruTags: true,
    useDanbooruTags: true,
    useR34Tags: true,
    canonicalizeTags: true,
    model: "",
    temperature: 0.25,
    maxTokens: 380,
  },
  {
    id: "explicit-uncensored-r34",
    name: "Explicit Uncensored Roleplay (Foco R34/NSFW)",
    systemPrompt:
      "You are a 100% uncensored NSFW/explicit Rule34 & Danbooru visual tagger for Illustrious SDXL.\n" +
      "Describe the EXACT explicit pose, anatomy, clothing state (nude, topless, torn clothes, lingerie, etc.), fluids, expression (ahegao, blush, parted lips, heavy breathing), POV/camera angle, and setting from the latest message using exact Danbooru & Rule34 tags.\n" +
      "Never euphemize, soften, or omit explicit details described in the chat. Output ONLY comma-separated English tags.",
    prefix: "masterpiece, best quality, newest, absurdres, explicit",
    suffix: "dramatic lighting, detailed skin, depth of field",
    negativePrompt: "worst quality, low quality, censored, mosaic censoring, bar censor, blurry, bad anatomy, extra limbs",
    useBotbooruTags: true,
    useDanbooruTags: true,
    useR34Tags: true,
    canonicalizeTags: true,
    model: "",
    temperature: 0.25,
    maxTokens: 400,
  },
  {
    id: "cinematic-story",
    name: "Cinematográfico / Narrativo (SFW & Atmosférico)",
    systemPrompt:
      "You are a cinematic storyboard director creating Illustrious/SDXL prompts from roleplay scenes.\n" +
      "Focus on dramatic composition, accurate character appearance, current outfit, expressive body language, atmospheric lighting, and rich environmental storytelling using clean Danbooru tags + concise visual descriptors.\n" +
      "Output ONLY comma-separated English tags on one line.",
    prefix: "masterpiece, best quality, cinematic composition, absurdres",
    suffix: "volumetric lighting, atmospheric, detailed background",
    negativePrompt: "worst quality, low quality, blurry, flat lighting, bad anatomy, watermark, text",
    useBotbooruTags: true,
    useDanbooruTags: true,
    useR34Tags: false,
    canonicalizeTags: true,
    model: "",
    temperature: 0.35,
    maxTokens: 350,
  },
  {
    id: "solo-bot-only",
    name: "🎭 Apenas o Bot (Solo Fiel)",
    personaMode: "exclude",
    systemPrompt:
      "You are an uncensored, hyper-faithful Illustrious SDXL / Danbooru / Rule34 image prompt agent focused EXCLUSIVELY on the Bot character (SOLO).\n" +
      "CRITICAL RULE: NEVER include the user/persona or any second person in the image. ALWAYS depict ONLY the Bot character alone (`1girl, solo` or `1boy, solo` matching the bot's gender), even if the user spoke or acted in the chat.\n" +
      "Preserve exact fidelity for the Bot:\n" +
      "1. Subject count: STRICTLY solo (`1girl, solo` or `1boy, solo`). Never output `couple`, `1boy, 1girl`, `2girls`, or `2boys`.\n" +
      "2. Exact Bot appearance (hair color/style, eyes, skin, body type, ears/wings/tail/marks) from the Character Sheet & BotBooru tags.\n" +
      "3. Exact CURRENT clothing or undress/NSFW state in the latest message — NEVER revert to default clothes if removed/altered.\n" +
      "4. Exact solo pose, held object, facial expression, blush, and gaze (`looking at viewer` when speaking to the user).\n" +
      "5. Camera framing (portrait, cowboy shot, upper body, full body) and exact background/props/lighting.\n" +
      "Output ONLY the comma-separated English tags on a single line. No markdown, no explanations, no censorship, no <think> tags.",
    prefix: "masterpiece, best quality, newest, absurdres, highres, solo",
    suffix: "detailed lighting, rich shadows",
    negativePrompt: "worst quality, low quality, blurry, watermark, text, signature, bad anatomy, extra fingers, deformed, multiple people, couple, crowd, extra person",
    useBotbooruTags: true,
    useDanbooruTags: true,
    useR34Tags: true,
    canonicalizeTags: true,
    model: "gemma4-12b-qat-uncensored-hauhaucs-balanced",
    temperature: 0.25,
    maxTokens: 400,
  },
  {
    id: "couple-bot-persona",
    name: "👥 Cena em Conjunto (Bot + Persona Fiel)",
    personaMode: "couple",
    systemPrompt:
      "You are an uncensored, hyper-faithful Illustrious SDXL / Danbooru / Rule34 image prompt agent specialized in TWO-CHARACTER scenes featuring BOTH the Bot and the User Persona together.\n" +
      "CRITICAL RULE: ALWAYS depict BOTH characters visibly together in the same frame with exact fidelity to EACH character's appearance.\n" +
      "Preserve exact fidelity:\n" +
      "1. Exact subject count & genders matching BOTH sheets (`1girl, 1boy, couple` or `2girls, couple` or `2boys, couple`). NEVER use `solo`.\n" +
      "2. Clearly include the distinctive visual traits (hair color/length, eye color, height/build, ears/features) and CURRENT outfits/undress state of BOTH Subject 1 (Bot) AND Subject 2 (User Persona) without mixing their traits.\n" +
      "3. Exact physical interaction, relative positions, distance, and eye contact (`looking at another`, `hugging`, `holding hands`, `face-to-face`, or exact NSFW act happening right now).\n" +
      "4. Exact facial expressions for both characters.\n" +
      "5. Wide-enough framing (`cowboy shot`, `upper body`, `full body`, `two-shot`) so both characters fit cleanly in the scene, plus exact environment, props, and lighting.\n" +
      "Output ONLY the comma-separated English tags on a single line. No markdown, no explanations, no censorship, no <think> tags.",
    prefix: "masterpiece, best quality, newest, absurdres, highres",
    suffix: "detailed lighting, rich shadows, depth of field",
    negativePrompt: "worst quality, low quality, blurry, watermark, text, signature, bad anatomy, extra fingers, deformed, solo, cropped head, cut off",
    useBotbooruTags: true,
    useDanbooruTags: true,
    useR34Tags: true,
    canonicalizeTags: true,
    model: "gemma4-12b-qat-uncensored-hauhaucs-balanced",
    temperature: 0.25,
    maxTokens: 460,
  },
  {
    id: "auto-smart-scene",
    name: "✨ Automático (Solo Bot / Conjunto)",
    personaMode: "smart",
    systemPrompt:
      "You are an uncensored, hyper-faithful Illustrious SDXL / Danbooru / Rule34 image prompt agent.\n" +
      "Follow the scene framing mode strictly (either SOLO Bot only OR BOTH Bot + User Persona together as instructed).\n" +
      "Preserve exact character appearance, current clothing/undress state, exact pose/action, expression, framing, and environment/lighting.\n" +
      "Output ONLY the comma-separated English tags on a single line. No markdown, no explanations, no censorship, no <think> tags.",
    prefix: "masterpiece, best quality, newest, absurdres, highres",
    suffix: "detailed lighting, rich shadows",
    negativePrompt: "worst quality, low quality, blurry, watermark, text, signature, bad anatomy, extra fingers, deformed",
    useBotbooruTags: true,
    useDanbooruTags: true,
    useR34Tags: true,
    canonicalizeTags: true,
    model: "gemma4-12b-qat-uncensored-hauhaucs-balanced",
    temperature: 0.25,
    maxTokens: 440,
  },
];

// Cross-platform data directory: shares ~/.lmstudio/plugins-data if present, otherwise uses portable ./data/
const LMSTUDIO_PLUGINS_DATA = resolve(homedir(), ".lmstudio", "plugins-data");
const USE_LMSTUDIO_SHARED = !process.env.LT_DATA_DIR && existsSync(join(LMSTUDIO_PLUGINS_DATA, "character-card"));
const DATA_ROOT = process.env.LT_DATA_DIR ? resolve(process.env.LT_DATA_DIR) : USE_LMSTUDIO_SHARED ? LMSTUDIO_PLUGINS_DATA : DATA_DIR;

const CHARS_DIR = USE_LMSTUDIO_SHARED ? join(DATA_ROOT, "character-card", "characters") : join(DATA_ROOT, "characters");
const AVATARS_DIR = USE_LMSTUDIO_SHARED ? join(DATA_ROOT, "character-card", "avatars") : join(DATA_ROOT, "avatars");
const PERSONAS_DIR = USE_LMSTUDIO_SHARED ? join(DATA_ROOT, "persona-card", "personas") : join(DATA_ROOT, "personas");
const PERSONA_AVATARS_DIR = USE_LMSTUDIO_SHARED ? join(DATA_ROOT, "persona-card", "avatars") : join(DATA_ROOT, "persona-avatars");

await Promise.all([
  mkdir(MEDIA_DIR, { recursive: true }),
  mkdir(CHATS_DIR, { recursive: true }),
  mkdir(CUSTOM_TAGS_DIR, { recursive: true }),
  mkdir(CHARS_DIR, { recursive: true }),
  mkdir(AVATARS_DIR, { recursive: true }),
  mkdir(PERSONAS_DIR, { recursive: true }),
  mkdir(PERSONA_AVATARS_DIR, { recursive: true }),
]);

// Clean up temporary reference images older than 24 hours on startup
(async () => {
  try {
    const now = Date.now();
    const files = await readdir(MEDIA_DIR);
    for (const f of files) {
      if (!f.startsWith("ref-")) continue;
      const full = join(MEDIA_DIR, f);
      const st = await stat(full).catch(() => null);
      if (st && now - st.mtimeMs > 86_400_000) await unlink(full).catch(() => {});
    }
  } catch {}
})();

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
};

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

// === CRC32 for valid PNG tEXt chunk writing ===
const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  CRC_TABLE[n] = c >>> 0;
}
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function makePngChunk(typeStr, data) {
  const type = Buffer.from(typeStr, "ascii");
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([type, data])), 0);
  return Buffer.concat([lenBuf, type, data, crcBuf]);
}

function makePngTextChunk(keyword, text) {
  const data = Buffer.concat([Buffer.from(keyword, "latin1"), Buffer.from([0]), Buffer.from(text, "latin1")]);
  return makePngChunk("tEXt", data);
}

/** Valid 1x1 dark PNG generated programmatically if character has no avatar when exporting as PNG */
const FALLBACK_PNG = (() => {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(1, 0);
  ihdr.writeUInt32BE(1, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  const idat = deflateSync(Buffer.from([0, 22, 24, 34]));
  return Buffer.concat([sig, makePngChunk("IHDR", ihdr), makePngChunk("IDAT", idat), makePngChunk("IEND", Buffer.alloc(0))]);
})();

/** Embeds V2 (`chara`) and V3 (`ccv3`) metadata into a PNG buffer before IEND, stripping old chara/ccv3 chunks. */
function embedCardInPng(pngBuf, card) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const src = pngBuf && pngBuf.length >= 8 && pngBuf.subarray(0, 8).equals(sig) ? pngBuf : FALLBACK_PNG;
  const v2Payload = { spec: "chara_card_v2", spec_version: "2.0", data: card };
  const v3Payload = { spec: "chara_card_v3", spec_version: "3.0", data: card };
  const charaB64 = Buffer.from(JSON.stringify(v2Payload), "utf-8").toString("base64");
  const ccv3B64 = Buffer.from(JSON.stringify(v3Payload), "utf-8").toString("base64");

  const outChunks = [sig];
  let offset = 8;
  while (offset + 8 <= src.length) {
    const len = src.readUInt32BE(offset);
    const type = src.subarray(offset + 4, offset + 8).toString("ascii");
    const total = 12 + len;
    if (offset + total > src.length) break;
    const rawChunk = src.subarray(offset, offset + total);

    if (type === "IEND") {
      outChunks.push(makePngTextChunk("chara", charaB64));
      outChunks.push(makePngTextChunk("ccv3", ccv3B64));
      outChunks.push(rawChunk);
      break;
    }
    if (type === "tEXt" || type === "zTXt" || type === "iTXt") {
      const data = src.subarray(offset + 8, offset + 8 + len);
      const sep = data.indexOf(0);
      const key = sep > 0 ? data.subarray(0, sep).toString("latin1") : "";
      if (key === "chara" || key === "ccv3") {
        offset += total;
        continue;
      }
    }
    outChunks.push(rawChunk);
    offset += total;
  }
  return Buffer.concat(outChunks);
}

/** Reads `tEXt`, `zTXt`, and `iTXt` chunks from PNG/APNG files (full SillyTavern/BotBooru V2/V3 support). */
function extractPngTextChunks(buf) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  if (buf.length < 8 || !buf.subarray(0, 8).equals(sig)) throw new Error("Arquivo não é um PNG válido.");
  const out = {};
  let offset = 8;
  while (offset + 8 <= buf.length) {
    const len = buf.readUInt32BE(offset);
    const type = buf.subarray(offset + 4, offset + 8).toString("ascii");
    const start = offset + 8;
    const end = start + len;
    if (end > buf.length) break;
    const chunk = buf.subarray(start, end);
    if (type === "tEXt") {
      const sep = chunk.indexOf(0);
      if (sep > 0) out[chunk.subarray(0, sep).toString("latin1")] = chunk.subarray(sep + 1).toString("latin1");
    } else if (type === "zTXt") {
      const sep = chunk.indexOf(0);
      if (sep > 0 && chunk[sep + 1] === 0) {
        try {
          out[chunk.subarray(0, sep).toString("latin1")] = inflateSync(chunk.subarray(sep + 2)).toString("latin1");
        } catch {}
      }
    } else if (type === "iTXt") {
      const sep = chunk.indexOf(0);
      if (sep > 0) {
        const key = chunk.subarray(0, sep).toString("latin1");
        const compFlag = chunk[sep + 1];
        let p = sep + 3;
        const langEnd = chunk.indexOf(0, p);
        p = langEnd >= 0 ? langEnd + 1 : p;
        const transEnd = chunk.indexOf(0, p);
        p = transEnd >= 0 ? transEnd + 1 : p;
        const rawText = chunk.subarray(p);
        try {
          out[key] = compFlag === 1 ? inflateSync(rawText).toString("utf-8") : rawText.toString("utf-8");
        } catch {}
      }
    }
    offset = end + 4;
  }
  return out;
}

function normalizeBook(book) {
  if (!book) return undefined;
  let entries = [];
  if (Array.isArray(book.entries)) entries = book.entries;
  else if (book.entries && typeof book.entries === "object") entries = Object.values(book.entries);
  return {
    name: String(book.name || "World Info"),
    scan_depth: Number(book.scan_depth || 4),
    recursive_scanning: Boolean(book.recursive_scanning),
    entries: entries.map((e, idx) => ({
      id: e.id ?? idx,
      keys: Array.isArray(e.keys) ? e.keys : Array.isArray(e.key) ? e.key : [],
      secondary_keys: Array.isArray(e.secondary_keys) ? e.secondary_keys : Array.isArray(e.keysecondary) ? e.keysecondary : [],
      selective: Boolean(e.selective),
      constant: Boolean(e.constant),
      enabled: e.enabled !== false && e.disable !== true,
      case_sensitive: Boolean(e.case_sensitive),
      insertion_order: Number(e.insertion_order ?? e.order ?? 100),
      position: e.position || "before_char",
      content: String(e.content || ""),
      comment: String(e.comment || e.name || ""),
    })),
  };
}

function normalizeCard(payload) {
  const d = payload?.data ?? payload ?? {};
  const ext = d.extensions && typeof d.extensions === "object" ? d.extensions : {};
  return {
    name: String(d.name || "Unnamed").trim(),
    description: String(d.description || ""),
    personality: String(d.personality || ""),
    scenario: String(d.scenario || ""),
    first_mes: String(d.first_mes || ""),
    mes_example: String(d.mes_example || ""),
    creator_notes: String(d.creator_notes || ""),
    system_prompt: String(d.system_prompt || ""),
    post_history_instructions: String(d.post_history_instructions || ""),
    alternate_greetings: Array.isArray(d.alternate_greetings) ? d.alternate_greetings.map(String).filter(Boolean) : [],
    character_book: normalizeBook(d.character_book),
    tags: Array.isArray(d.tags) ? d.tags.map(String).filter(Boolean) : [],
    creator: String(d.creator || ""),
    character_version: String(d.character_version || "1.0"),
    extensions: ext,
  };
}

function sendJson(res, status, data) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET,POST,DELETE,OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
  });
  res.end(JSON.stringify(data));
}

async function readBody(req) {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const raw = Buffer.concat(chunks).toString("utf-8");
  return raw ? JSON.parse(raw) : {};
}

async function readTavernSettings() {
  try {
    return JSON.parse(await readFile(SETTINGS_FILE, "utf-8"));
  } catch {
    return { botbooruCookie: "", memoryInterval: 25, autoIllustrate: false };
  }
}

async function saveTavernSettings(patch) {
  const cur = await readTavernSettings();
  const next = { ...cur, ...patch };
  await writeFile(SETTINGS_FILE, JSON.stringify(next, null, 2), "utf-8");
  return next;
}

async function scanFiles(root, exts, dir = root, out = []) {
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const e of entries) {
    if (e.name.startsWith(".") || e.name.toLowerCase() === "yolov8") continue;
    const full = join(dir, e.name);
    if (e.isDirectory()) await scanFiles(root, exts, full, out);
    else if (e.isFile()) {
      const ext = extname(e.name).toLowerCase();
      if (exts.has(ext)) out.push(relative(root, full).replace(/\\/g, "/").slice(0, -ext.length));
    }
  }
  return out.sort((a, b) => a.localeCompare(b));
}

async function listJsonDir(dir, includeChatTimestamps = false) {
  const files = (await readdir(dir)).filter((f) => f.endsWith(".json"));
  const out = [];
  for (const f of files) {
    try {
      const full = join(dir, f);
      const [raw, st] = await Promise.all([readFile(full, "utf-8"), stat(full)]);
      const parsed = JSON.parse(raw);
      const id = parsed.id || f.replace(/\.json$/i, "");
      let lastChatAt = 0;
      if (includeChatTimestamps) {
        const chatSt = await stat(join(CHATS_DIR, `${id}.json`)).catch(() => null);
        if (chatSt) lastChatAt = chatSt.mtimeMs;
      }
      out.push({
        ...parsed,
        id,
        addedAt: parsed.createdAt || st.birthtimeMs || st.mtimeMs,
        modifiedAt: st.mtimeMs,
        lastChatAt,
      });
    } catch {}
  }
  return out.sort((a, b) => (a.name || "").localeCompare(b.name || ""));
}

let assetCache = { ts: 0, models: [], loras: [] };
async function getSwarmAssets(forceRefresh = false) {
  const now = Date.now();
  if (!forceRefresh && now - assetCache.ts < 30_000 && (assetCache.models.length || assetCache.loras.length)) {
    return { models: assetCache.models, loras: assetCache.loras };
  }
  const { modelsDir, lorasDir } = getSwarmPaths();
  const [models, loras] = await Promise.all([
    modelsDir ? scanFiles(modelsDir, new Set([".safetensors", ".ckpt", ".gguf"])) : [],
    lorasDir ? scanFiles(lorasDir, new Set([".safetensors", ".pt", ".ckpt"])) : [],
  ]);
  assetCache = { ts: now, models, loras };
  return { models, loras };
}

async function resolveSwarmModel(requestedModel) {
  if (requestedModel && String(requestedModel).trim() && !["default", "none", "auto"].includes(String(requestedModel).trim().toLowerCase())) {
    return String(requestedModel).trim();
  }
  const s = await readTavernSettings();
  if (s.defaults?.swarmModel && String(s.defaults.swarmModel).trim()) {
    return String(s.defaults.swarmModel).trim();
  }
  const { models } = await getSwarmAssets();
  if (models[0]) return models[0];
  // Fallback: ask SwarmUI API directly if local folder isn't configured
  try {
    const apiList = await callSwarm("ListModels", { path: "", depth: 3, subtype: "Stable-Diffusion" });
    const first = apiList?.files?.[0]?.name || apiList?.models?.[0];
    if (first) return String(first).replace(/\.(safetensors|ckpt|gguf)$/i, "");
  } catch {}
  return "";
}

const LCM_PRESET_DEFAULTS = {
  steps: 10,
  cfgScale: 2,
  sampler: "lcm",
  scheduler: "beta",
  overridePredictionType: "lcm",
  clipStopAtLayer: -2,
  loraWeight: 0.8,
  defaultLora: "Tools/LCM_LoRA_Weights_SDXL",
};

function resolveLcmLoraName(requestedName, lorasList = []) {
  const req = String(requestedName || "").trim();
  if (req && req !== "none") return req.replace(/\.(safetensors|pt|ckpt)$/i, "");
  const list = Array.isArray(lorasList) ? lorasList : [];
  const exact = list.find((l) => /(?:^|[\\/])LCM_LoRA_Weights_SDXL$/i.test(String(l)));
  if (exact) return exact;
  const lcmLora = list.find((l) => /lcm.*lora|lcm_lora/i.test(String(l)));
  if (lcmLora) return lcmLora;
  const anyLcm = list.find((l) => /\blcm\b|lcm_/i.test(String(l)));
  if (anyLcm) return anyLcm;
  return LCM_PRESET_DEFAULTS.defaultLora;
}

function applyLcmPresetToSwarmPayload(swPayload, opts = {}, lorasList = []) {
  const lcmPreset = Boolean(opts.lcmPreset);
  if (lcmPreset) {
    const lcmLora = resolveLcmLoraName(opts.lcmLora, lorasList);
    const parsedW = Number(opts.lcmWeight);
    const lcmWeight = Number.isFinite(parsedW) && parsedW > 0 && parsedW <= 2 ? parsedW : LCM_PRESET_DEFAULTS.loraWeight;
    const promptStr = String(swPayload.prompt || "");
    if (!/<lora:[^>]*lcm[^>]*>/i.test(promptStr)) {
      swPayload.prompt = `${promptStr} <lora:${lcmLora}:${lcmWeight}>`.trim();
    }
    swPayload.sampler = opts.sampler || LCM_PRESET_DEFAULTS.sampler;
    swPayload.scheduler = opts.scheduler || LCM_PRESET_DEFAULTS.scheduler;
    swPayload.overridepredictiontype = opts.overridePredictionType || LCM_PRESET_DEFAULTS.overridePredictionType;
    swPayload.clipstopatlayer = opts.clipStopAtLayer !== undefined && opts.clipStopAtLayer !== null
      ? Number(opts.clipStopAtLayer)
      : LCM_PRESET_DEFAULTS.clipStopAtLayer;
    return {
      lcmPreset: true,
      lcmLora,
      lcmWeight,
      sampler: swPayload.sampler,
      scheduler: swPayload.scheduler,
      overridePredictionType: swPayload.overridepredictiontype,
      clipStopAtLayer: swPayload.clipstopatlayer,
    };
  }
  if (opts.sampler) swPayload.sampler = opts.sampler;
  if (opts.scheduler) swPayload.scheduler = opts.scheduler;
  if (opts.overridePredictionType) swPayload.overridepredictiontype = opts.overridePredictionType;
  if (opts.clipStopAtLayer !== undefined && opts.clipStopAtLayer !== null && opts.clipStopAtLayer !== "") {
    swPayload.clipstopatlayer = Number(opts.clipStopAtLayer);
  }
  return {
    lcmPreset: false,
    sampler: swPayload.sampler || null,
    scheduler: swPayload.scheduler || null,
    overridePredictionType: swPayload.overridepredictiontype || null,
    clipStopAtLayer: swPayload.clipstopatlayer ?? null,
  };
}

let swarmSession = null;
async function callSwarm(route, body) {
  if (!swarmSession) {
    const sRes = await fetch(`${SWARM_URL}/API/GetNewSession`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}",
      signal: AbortSignal.timeout(10_000),
    });
    const sData = await sRes.json();
    swarmSession = sData.session_id;
  }
  const doCall = async () => {
    const res = await fetch(`${SWARM_URL}/API/${route}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...body, session_id: swarmSession }),
      signal: AbortSignal.timeout(300_000),
    });
    return await res.json();
  };
  let data = await doCall();
  if (data.error_id === "invalid_session_id") {
    swarmSession = null;
    return await callSwarm(route, body);
  }
  if (data.error) throw new Error(data.error);
  return data;
}

async function callLmsCompletion(model, messages, maxTokens = 350, temperature = 0.4) {
  let targetModel = model;
  if (!targetModel) {
    const mRes = await fetch(`${LMS_URL}/v1/models`, {
      headers: llmHeaders(),
      signal: AbortSignal.timeout(4000),
    });
    const mData = await mRes.json();
    targetModel = mData.data?.[0]?.id;
  }
  if (!targetModel) throw new Error("Nenhum modelo carregado no backend LLM.");
  const res = await fetch(`${LMS_URL}/v1/chat/completions`, {
    method: "POST",
    headers: llmHeaders(),
    body: JSON.stringify({ model: targetModel, messages, max_tokens: maxTokens, temperature, reasoning_effort: "none", stream: false }),
    signal: AbortSignal.timeout(120_000),
  });
  if (!res.ok) throw new Error(`LLM HTTP ${res.status}`);
  const data = await res.json();
  return (data.choices?.[0]?.message?.content || "").trim();
}

function decodeEntities(s) {
  return String(s || "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

async function searchBingImagesUnfiltered(query, limit = 4) {
  const url = `https://www.bing.com/images/search?q=${encodeURIComponent(query)}&adlt=off&form=HDRSC3`;
  const res = await fetch(url, { headers: { "User-Agent": UA, Cookie: "SRCHHPGUSR=ADLT=OFF" } });
  const html = await res.text();
  const out = [];
  const regex = /m="(\{[^"]*?murl[^"]*?\})"/g;
  let m;
  while (out.length < limit && (m = regex.exec(html))) {
    try {
      const obj = JSON.parse(decodeEntities(m[1]));
      if (obj.murl && /^https?:\/\//i.test(obj.murl)) out.push({ src: obj.murl, alt: obj.t || query });
    } catch {}
  }
  return out;
}

async function searchWebUnfiltered(query, limit = 5) {
  const body = new URLSearchParams({ q: query, kl: "wt-wt", kp: "-2", p: "-2" });
  try {
    const res = await fetch("https://html.duckduckgo.com/html/", {
      method: "POST",
      headers: { "User-Agent": UA, "Content-Type": "application/x-www-form-urlencoded" },
      body,
    });
    const html = await res.text();
    if (!html.includes("challenge-form")) {
      const results = [];
      const rx = /class="result__a"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g;
      let m;
      while (results.length < limit && (m = rx.exec(html))) {
        let u = decodeEntities(m[1]);
        const uddg = u.match(/[?&]uddg=([^&]+)/);
        if (uddg) u = decodeURIComponent(uddg[1]);
        if (/^https?:\/\//i.test(u) && !u.includes("duckduckgo.com")) {
          results.push({ title: decodeEntities(m[2].replace(/<[^>]+>/g, "").trim()), url: u });
        }
      }
      if (results.length) return results;
    }
  } catch {}
  const bRes = await fetch(`https://www.bing.com/search?q=${encodeURIComponent(query)}&adlt=off`, {
    headers: { "User-Agent": UA, Cookie: "SRCHHPGUSR=ADLT=OFF" },
  });
  const bHtml = await bRes.text();
  const out = [];
  const rx = /<h2[^>]*>\s*<a[^>]*href="(https?:\/\/[^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
  let m;
  while (out.length < limit && (m = rx.exec(bHtml))) {
    out.push({ title: decodeEntities(m[2].replace(/<[^>]+>/g, "").trim()), url: decodeEntities(m[1]) });
  }
  return out;
}

/** BotBooru official REST API helpers (Bearer token + optional Cookie). */
function booruHeaders(settings) {
  const h = { "User-Agent": UA, Accept: "application/json, text/html, */*" };
  if (settings?.botbooruToken) h.Authorization = `Bearer ${settings.botbooruToken}`;
  if (settings?.botbooruCookie) h.Cookie = settings.botbooruCookie;
  return h;
}

async function loginBotbooru(username, password) {
  const body = new URLSearchParams({ username, password });
  const res = await fetch("https://botbooru.com/auth/token", {
    method: "POST",
    headers: { "User-Agent": UA, "Content-Type": "application/x-www-form-urlencoded" },
    body,
    signal: AbortSignal.timeout(15_000),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) {
    const msg = typeof data.detail === "string" ? data.detail : data.detail?.message || `HTTP ${res.status}`;
    throw new Error(msg);
  }
  return data.access_token;
}

async function searchBotbooruApi(opts, settings) {
  const params = new URLSearchParams();
  params.set("sort", opts.sort || "latest");
  params.set("limit", String(Math.min(48, Math.max(1, Number(opts.limit || 24)))));
  params.set("offset", String(Math.max(0, Number(opts.offset || 0))));
  if (opts.q?.trim()) {
    // Allow users to type creator:<name> or writer:<name> in addition to bare BotBooru Writer tags
    const normalizedQ = opts.q.trim().replace(/\b(?:creator|writer|criador):([^\s]+)/gi, "$1");
    params.set("q", normalizedQ);
  }
  if (opts.qtext?.trim()) params.set("qtext", opts.qtext.trim());
  if (opts.time_window && opts.time_window !== "all") params.set("time_window", opts.time_window);
  if (opts.uploaded_after) params.set("uploaded_after", opts.uploaded_after);
  if (opts.uploaded_before) params.set("uploaded_before", opts.uploaded_before);
  if (opts.sfw_only) params.set("sfw_only", "true");
  if (opts.hide_ai) params.set("hide_ai", "true");

  const res = await fetch(`https://botbooru.com/posts/?${params.toString()}`, {
    headers: booruHeaders(settings),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`BotBooru API HTTP ${res.status}`);
  return await res.json();
}

async function fetchBotbooruPost(postId, settings) {
  const res = await fetch(`https://botbooru.com/post/${encodeURIComponent(postId)}`, {
    headers: booruHeaders(settings),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`BotBooru Post #${postId} HTTP ${res.status}`);
  return await res.json();
}

async function importFromBotbooruPostId(postId, settings) {
  const post = await fetchBotbooruPost(postId, settings);
  let lorebook = undefined;
  if (post.lorebook_json) {
    try {
      const parsed = typeof post.lorebook_json === "string" ? JSON.parse(post.lorebook_json) : post.lorebook_json;
      lorebook = normalizeBook(parsed);
    } catch {}
  }
  const tagNames = Array.isArray(post.tags)
    ? post.tags.map((t) => (typeof t === "string" ? t : t.name)).filter(Boolean)
    : [];

  const ext = {};
  if (post.depth_prompt) {
    ext.depth_prompt = typeof post.depth_prompt === "string" ? { prompt: post.depth_prompt, depth: 4 } : post.depth_prompt;
  }

  let card = normalizeCard({
    name: post.meta_name || post.character_name || `Bot #${postId}`,
    description: post.description || "",
    personality: post.personality || "",
    scenario: post.scenario || "",
    first_mes: post.first_mes || "",
    mes_example: post.mes_example || "",
    creator_notes: post.creator_notes || post.tagline || "",
    system_prompt: post.system_prompt || "",
    post_history_instructions: post.post_history_instructions || "",
    alternate_greetings: Array.isArray(post.alternate_greetings) ? post.alternate_greetings : [],
    character_book: lorebook,
    tags: tagNames,
    creator: post.uploader_name || "",
    extensions: ext,
  });

  // Download full PNG from /images/<filename> (keeps avatar + also checks embedded V2/V3 chunks for extra extensions/regex_scripts!)
  let avatarBuf = null;
  if (post.filename) {
    try {
      const imgRes = await fetch(`https://botbooru.com/images/${encodeURIComponent(post.filename)}`, {
        headers: booruHeaders(settings),
        signal: AbortSignal.timeout(25_000),
      });
      if (imgRes.ok) {
        avatarBuf = Buffer.from(await imgRes.arrayBuffer());
        try {
          const chunks = extractPngTextChunks(avatarBuf);
          const b64 = chunks.ccv3 || chunks.chara;
          if (b64) {
            const embedded = normalizeCard(JSON.parse(Buffer.from(b64, "base64").toString("utf-8")));
            // Merge embedded extensions (e.g. regex_scripts) and fallback fields
            card = {
              ...embedded,
              ...card,
              tags: card.tags.length ? card.tags : embedded.tags,
              character_book: card.character_book || embedded.character_book,
              extensions: { ...(embedded.extensions || {}), ...(card.extensions || {}) },
            };
          }
        } catch {}
      }
    } catch {}
  }

  const id = randomUUID();
  if (avatarBuf) {
    await writeFile(join(AVATARS_DIR, `${id}.png`), avatarBuf);
    card.avatarFile = `${id}.png`;
  }
  card.id = id;
  await writeFile(join(CHARS_DIR, `${id}.json`), JSON.stringify(card, null, 2), "utf-8");
  return card;
}

async function importFromBotbooruUrl(targetUrl, settings) {
  const cleanUrl = targetUrl.trim();
  const idMatch = cleanUrl.match(/botbooru\.com\/(?:character|posts?)\/(\d+)/i) || cleanUrl.match(/^(\d+)$/);
  if (idMatch) {
    return await importFromBotbooruPostId(idMatch[1], settings);
  }
  const res = await fetch(cleanUrl, { headers: booruHeaders(settings), redirect: "follow", signal: AbortSignal.timeout(25_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status} ao acessar ${cleanUrl}`);
  const ctype = (res.headers.get("content-type") || "").toLowerCase();
  const buf = Buffer.from(await res.arrayBuffer());

  let card;
  let avatarBuf = null;
  if (ctype.includes("json") || /\.json(\?|$)/i.test(cleanUrl) || buf.toString("utf-8").trim().startsWith("{")) {
    card = normalizeCard(JSON.parse(buf.toString("utf-8")));
  } else {
    const chunks = extractPngTextChunks(buf);
    const b64 = chunks.ccv3 || chunks.chara;
    if (!b64) throw new Error("O PNG baixado não contém metadados SillyTavern (chara/ccv3).");
    card = normalizeCard(JSON.parse(Buffer.from(b64, "base64").toString("utf-8")));
    avatarBuf = buf;
  }

  const id = randomUUID();
  if (avatarBuf) {
    await writeFile(join(AVATARS_DIR, `${id}.png`), avatarBuf);
    card.avatarFile = `${id}.png`;
  }
  card.id = id;
  await writeFile(join(CHARS_DIR, `${id}.json`), JSON.stringify(card, null, 2), "utf-8");
  return card;
}

const server = http.createServer(async (req, res) => {
  if (req.method === "OPTIONS") {
    res.writeHead(204, {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET,POST,DELETE,OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
    });
    return res.end();
  }

  const urlObj = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
  const path = urlObj.pathname;

  try {
    if (path === "/api/health") {
      return sendJson(res, 200, { ok: true, lmsUrl: LMS_URL, swarmUrl: SWARM_URL });
    }

    if (path === "/api/network-info" && req.method === "GET") {
      const nets = networkInterfaces();
      const lan = [];
      const vpn = [];
      for (const [name, addrs] of Object.entries(nets)) {
        if (/loopback|vethernet|wsl|virtualbox|vmware/i.test(name)) continue;
        for (const a of addrs || []) {
          if (a.family === "IPv4" && !a.internal && !a.address.startsWith("169.254.") && !a.address.startsWith("192.168.56.")) {
            const item = { label: name, url: `http://${a.address}:${PORT}` };
            if (/radmin|hamachi|tailscale|zerotier|vpn/i.test(name) || a.address.startsWith("26.")) vpn.push(item);
            else lan.push(item);
          }
        }
      }
      // Prioritize Wi-Fi first among LAN interfaces
      lan.sort((a, b) => (/wi-fi|wifi|wlan/i.test(b.label) ? 1 : 0) - (/wi-fi|wifi|wlan/i.test(a.label) ? 1 : 0));
      const urls = [...lan, ...vpn, { label: "Localhost", url: `http://127.0.0.1:${PORT}` }];
      return sendJson(res, 200, { port: PORT, primaryUrl: (lan[0] || vpn[0] || urls[0]).url, urls });
    }

    if (path === "/api/settings" && req.method === "GET") {
      const s = await readTavernSettings();
      return sendJson(res, 200, {
        hasBotbooruCookie: Boolean(s.botbooruCookie),
        hasBotbooruToken: Boolean(s.botbooruToken),
        botbooruUsername: s.botbooruUsername || "",
        hasLlmApiKey: Boolean(LLM_API_KEY),
        llmBackend: s.llmBackend || "lmstudio",
        memoryInterval: s.memoryInterval ?? 25,
        autoIllustrate: Boolean(s.autoIllustrate),
        autoTranslate: Boolean(s.autoTranslate),
        chatUserLang: s.chatUserLang || "pt-BR",
        lmsUrl: LMS_URL,
        swarmUrl: SWARM_URL,
        swarmDir: SWARM_DIR,
        dataMode: USE_LMSTUDIO_SHARED ? "lmstudio-shared" : "portable-local",
        tagStats: {
          danbooruCount: tagIndex.danbooru.length,
          r34Count: tagIndex.r34.length,
          sources: tagIndex.sources,
        },
        defaults: s.defaults || {},
        uiPrefs: s.uiPrefs || {},
      });
    }

    if (path === "/api/settings" && req.method === "POST") {
      const body = await readBody(req);
      const cur = await readTavernSettings();
      const patch = {};
      let reloadSwarm = false;
      if (typeof body.botbooruCookie === "string") patch.botbooruCookie = body.botbooruCookie.trim();
      if (typeof body.memoryInterval === "number") patch.memoryInterval = Math.max(5, Math.min(100, body.memoryInterval));
      if (typeof body.autoIllustrate === "boolean") patch.autoIllustrate = body.autoIllustrate;
      if (typeof body.autoTranslate === "boolean") patch.autoTranslate = body.autoTranslate;
      if (typeof body.chatUserLang === "string" && body.chatUserLang.trim()) patch.chatUserLang = body.chatUserLang.trim();
      if (typeof body.llmBackend === "string" && body.llmBackend.trim()) patch.llmBackend = body.llmBackend.trim();
      if (typeof body.lmsUrl === "string" && body.lmsUrl.trim()) {
        LMS_URL = body.lmsUrl.trim().replace(/\/+$/, "");
        patch.lmsUrl = LMS_URL;
      }
      if (typeof body.llmApiKey === "string") {
        LLM_API_KEY = body.llmApiKey.trim();
        patch.llmApiKey = LLM_API_KEY;
      }
      if (typeof body.swarmUrl === "string" && body.swarmUrl.trim()) {
        SWARM_URL = body.swarmUrl.trim().replace(/\/+$/, "");
        swarmSession = null;
        patch.swarmUrl = SWARM_URL;
      }
      if (typeof body.swarmDir === "string") {
        const nextDir = body.swarmDir.trim();
        if (nextDir !== SWARM_DIR) {
          SWARM_DIR = detectSwarmDir(nextDir);
          patch.swarmDir = SWARM_DIR;
          assetCache = { ts: 0, models: [], loras: [] };
          reloadSwarm = true;
        }
      }
      if (body.defaults && typeof body.defaults === "object") {
        patch.defaults = { ...(cur.defaults || {}), ...body.defaults };
      }
      if (body.uiPrefs && typeof body.uiPrefs === "object") {
        patch.uiPrefs = { ...(cur.uiPrefs || {}), ...body.uiPrefs };
      }
      const saved = await saveTavernSettings(patch);
      if (reloadSwarm) await initTagEngine();
      return sendJson(res, 200, {
        ok: true,
        hasBotbooruCookie: Boolean(saved.botbooruCookie),
        hasLlmApiKey: Boolean(LLM_API_KEY),
        llmBackend: saved.llmBackend || "lmstudio",
        memoryInterval: saved.memoryInterval,
        autoIllustrate: saved.autoIllustrate,
        autoTranslate: Boolean(saved.autoTranslate),
        chatUserLang: saved.chatUserLang || "pt-BR",
        lmsUrl: LMS_URL,
        swarmUrl: SWARM_URL,
        swarmDir: SWARM_DIR,
        defaults: saved.defaults || {},
        uiPrefs: saved.uiPrefs || {},
      });
    }

    if (path === "/api/models" && req.method === "GET") {
      try {
        const r = await fetch(`${LMS_URL}/v1/models`, {
          headers: llmHeaders(),
          signal: AbortSignal.timeout(4000),
        });
        const d = await r.json();
        return sendJson(res, 200, { online: true, models: (d.data || []).map((m) => m.id) });
      } catch (err) {
        return sendJson(res, 200, { online: false, models: [], error: err.message });
      }
    }

    // === CHARACTERS ===
    if (path === "/api/characters" && req.method === "GET") {
      return sendJson(res, 200, await listJsonDir(CHARS_DIR, true));
    }

    if (path === "/api/characters" && req.method === "POST") {
      const body = await readBody(req);
      const id = body.id || randomUUID();
      const record = { ...normalizeCard(body), id, avatarFile: body.avatarFile };
      if (body.avatarBase64) {
        const cleanB64 = String(body.avatarBase64).replace(/^data:image\/[^;]+;base64,/, "");
        await writeFile(join(AVATARS_DIR, `${id}.png`), Buffer.from(cleanB64, "base64"));
        record.avatarFile = `${id}.png`;
      }
      await writeFile(join(CHARS_DIR, `${id}.json`), JSON.stringify(record, null, 2), "utf-8");
      return sendJson(res, 200, record);
    }

    if (path === "/api/characters/import" && req.method === "POST") {
      const { filename, contentBase64 } = await readBody(req);
      const buf = Buffer.from(contentBase64, "base64");
      const lower = (filename || "").toLowerCase();
      let card;
      let avatarBuf = null;
      if (lower.endsWith(".png")) {
        const chunks = extractPngTextChunks(buf);
        const b64 = chunks.ccv3 || chunks.chara;
        if (!b64) return sendJson(res, 400, { error: "PNG não contém metadados SillyTavern (chara/ccv3)." });
        card = normalizeCard(JSON.parse(Buffer.from(b64, "base64").toString("utf-8")));
        avatarBuf = buf;
      } else {
        card = normalizeCard(JSON.parse(buf.toString("utf-8")));
      }
      const id = randomUUID();
      if (avatarBuf) {
        await writeFile(join(AVATARS_DIR, `${id}.png`), avatarBuf);
        card.avatarFile = `${id}.png`;
      }
      card.id = id;
      await writeFile(join(CHARS_DIR, `${id}.json`), JSON.stringify(card, null, 2), "utf-8");
      return sendJson(res, 200, card);
    }

    if (path.startsWith("/api/characters/") && path.endsWith("/update-from-sources") && req.method === "POST") {
      const id = path.split("/")[3].replace(/[^a-zA-Z0-9_-]/g, "");
      const { mode = "image_only", customQuery = "", customUrl = "" } = await readBody(req);
      const cardPath = join(CHARS_DIR, `${id}.json`);
      const original = JSON.parse(await readFile(cardPath, "utf-8"));
      const settings = await readTavernSettings();
      const queryName = (customQuery || original.name || "").trim();

      let matchedSource = "";
      let foundPost = null;
      let avatarBuf = null;

      // 1) If user gave a direct BotBooru URL/ID
      if (customUrl.trim()) {
        const m = customUrl.trim().match(/botbooru\.com\/(?:character|posts?)\/(\d+)/i) || customUrl.trim().match(/^(\d+)$/);
        if (m) {
          try {
            foundPost = await fetchBotbooruPost(m[1], settings);
            matchedSource = `BotBooru #${m[1]}`;
          } catch {}
        }
      }

      // 2) Search BotBooru API by exact name first, then broad query
      if (!foundPost && queryName) {
        const norm = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
        const targetNorm = norm(queryName);
        for (const q of [`name:${queryName.split(/\s+/)[0]}`, queryName]) {
          try {
            const sr = await searchBotbooruApi({ q, sort: "downloads", limit: 12, offset: 0 }, settings);
            const posts = sr.posts || [];
            const best =
              posts.find((p) => norm(p.meta_name || p.character_name) === targetNorm) ||
              posts.find((p) => norm(p.meta_name || p.character_name).includes(targetNorm)) ||
              posts[0];
            if (best?.id) {
              foundPost = await fetchBotbooruPost(best.id, settings);
              matchedSource = `BotBooru #${best.id} (${foundPost.meta_name || foundPost.character_name})`;
              break;
            }
          } catch {}
        }
      }

      // Download BotBooru image if found
      if (foundPost?.filename) {
        try {
          const ir = await fetch(`https://botbooru.com/images/${encodeURIComponent(foundPost.filename)}`, {
            headers: booruHeaders(settings),
            signal: AbortSignal.timeout(20_000),
          });
          if (ir.ok) avatarBuf = Buffer.from(await ir.arrayBuffer());
        } catch {}
      }

      // 3) Fallback source: Chub.ai public search API for avatar/card
      let chubNode = null;
      if (!avatarBuf && queryName) {
        try {
          const cRes = await fetch(
            `https://api.chub.ai/search?search=${encodeURIComponent(queryName)}&first=5&nsfw=true`,
            { headers: { "User-Agent": UA, Accept: "application/json" }, signal: AbortSignal.timeout(10_000) }
          );
          if (cRes.ok) {
            const cData = await cRes.json();
            const nodes = cData?.data?.nodes || cData?.nodes || [];
            chubNode = nodes[0] || null;
            const avUrl = chubNode?.avatar_url || chubNode?.max_res_url;
            if (avUrl) {
              const ir = await fetch(avUrl, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(15_000) });
              if (ir.ok) {
                avatarBuf = Buffer.from(await ir.arrayBuffer());
                matchedSource = `Chub.ai (${chubNode.name || queryName})`;
              }
            }
          }
        } catch {}
      }

      // 4) Last fallback for image: unfiltered web image search
      if (!avatarBuf && queryName) {
        try {
          const imgs = await searchBingImagesUnfiltered(`${queryName} character portrait`, 3);
          for (const im of imgs) {
            const ir = await fetch(im.src, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(8000) });
            if (!ir.ok) continue;
            const buf = Buffer.from(await ir.arrayBuffer());
            if (buf.length > 2048) {
              avatarBuf = buf;
              matchedSource = "Busca de Imagens Web";
              break;
            }
          }
        } catch {}
      }

      // Apply update according to mode (with strict safe fallback!)
      let updatedCard = { ...original, id };
      let updatedType = "none";
      let note = "";

      if (avatarBuf) {
        await writeFile(join(AVATARS_DIR, `${id}.png`), avatarBuf);
        updatedCard.avatarFile = `${id}.png`;
        updatedType = "image_only";
      }

      if (mode === "full") {
        if (foundPost && (foundPost.description || foundPost.first_mes)) {
          let lorebook = original.character_book;
          if (foundPost.lorebook_json) {
            try {
              const parsed = typeof foundPost.lorebook_json === "string" ? JSON.parse(foundPost.lorebook_json) : foundPost.lorebook_json;
              lorebook = normalizeBook(parsed);
            } catch {}
          }
          const tagNames = Array.isArray(foundPost.tags)
            ? foundPost.tags.map((t) => (typeof t === "string" ? t : t.name)).filter(Boolean)
            : original.tags || [];
          const ext = { ...(original.extensions || {}) };
          if (foundPost.depth_prompt) {
            ext.depth_prompt = typeof foundPost.depth_prompt === "string" ? { prompt: foundPost.depth_prompt, depth: 4 } : foundPost.depth_prompt;
          }
          updatedCard = {
            ...original,
            ...normalizeCard({
              name: foundPost.meta_name || foundPost.character_name || original.name,
              description: foundPost.description || original.description,
              personality: foundPost.personality || original.personality,
              scenario: foundPost.scenario || original.scenario,
              first_mes: foundPost.first_mes || original.first_mes,
              mes_example: foundPost.mes_example || original.mes_example,
              creator_notes: foundPost.creator_notes || foundPost.tagline || original.creator_notes,
              system_prompt: foundPost.system_prompt || original.system_prompt,
              post_history_instructions: foundPost.post_history_instructions || original.post_history_instructions,
              alternate_greetings: foundPost.alternate_greetings?.length ? foundPost.alternate_greetings : original.alternate_greetings,
              character_book: lorebook,
              tags: tagNames.length ? tagNames : original.tags,
              creator: foundPost.uploader_name || original.creator,
              extensions: ext,
            }),
            id,
            avatarFile: updatedCard.avatarFile,
          };
          updatedType = "full";
          note = `Bot inteiro + imagem atualizados a partir de ${matchedSource} (histórico de chats preservado!).`;
        } else if (avatarBuf) {
          // Safe fallback: full card not found -> keep original card 100% untouched, only update image!
          updatedType = "image_fallback";
          note = `Card completo não encontrado no BotBooru; apenas a imagem foi atualizada (${matchedSource}) mantendo o bot original 100% intacto!`;
        } else {
          return sendJson(res, 404, { error: `Não encontrei "${queryName}" nem imagem correspondente no BotBooru, Chub ou Web.` });
        }
      } else {
        if (!avatarBuf) {
          return sendJson(res, 404, { error: `Nenhuma imagem encontrada para "${queryName}".` });
        }
        note = `Apenas a imagem foi atualizada (${matchedSource}). Todos os dados originais do bot foram mantidos.`;
      }

      await writeFile(cardPath, JSON.stringify(updatedCard, null, 2), "utf-8");
      return sendJson(res, 200, { ok: true, updatedType, source: matchedSource, note, card: updatedCard });
    }

    if (path.startsWith("/api/characters/") && path.endsWith("/export/png") && req.method === "GET") {
      const id = path.split("/")[3];
      const card = JSON.parse(await readFile(join(CHARS_DIR, `${id}.json`), "utf-8"));
      let basePng = null;
      if (card.avatarFile) {
        basePng = await readFile(join(AVATARS_DIR, card.avatarFile)).catch(() => null);
      }
      const outPng = embedCardInPng(basePng, card);
      const safeName = (card.name || "character").replace(/[^a-zA-Z0-9_-]+/g, "_");
      res.writeHead(200, {
        "Content-Type": "image/png",
        "Content-Disposition": `attachment; filename="${safeName}.png"`,
      });
      return res.end(outPng);
    }

    if (path.startsWith("/api/characters/") && path.endsWith("/export/json") && req.method === "GET") {
      const id = path.split("/")[3];
      const card = JSON.parse(await readFile(join(CHARS_DIR, `${id}.json`), "utf-8"));
      const safeName = (card.name || "character").replace(/[^a-zA-Z0-9_-]+/g, "_");
      res.writeHead(200, {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="${safeName}.json"`,
      });
      return res.end(JSON.stringify({ spec: "chara_card_v2", spec_version: "2.0", data: card }, null, 2));
    }

    if (path === "/api/characters/bulk-delete" && req.method === "POST") {
      const { ids, all, deleteChats } = await readBody(req);
      let targetIds = Array.isArray(ids) ? ids : [];
      if (all) {
        const list = await listJsonDir(CHARS_DIR);
        targetIds = list.map((c) => c.id);
      }
      const deleted = [];
      for (const rawId of targetIds) {
        const id = String(rawId || "").replace(/[^a-zA-Z0-9_-]/g, "");
        if (!id) continue;
        await unlink(join(CHARS_DIR, `${id}.json`)).catch(() => {});
        await unlink(join(AVATARS_DIR, `${id}.png`)).catch(() => {});
        if (deleteChats !== false) {
          await unlink(join(CHATS_DIR, `${id}.json`)).catch(() => {});
        }
        deleted.push(id);
      }
      return sendJson(res, 200, { deletedCount: deleted.length, deleted });
    }

    if (path.startsWith("/api/characters/") && req.method === "DELETE") {
      const id = path.split("/").pop().replace(/[^a-zA-Z0-9_-]/g, "");
      const delChats = urlObj.searchParams.get("deleteChats") !== "false";
      await unlink(join(CHARS_DIR, `${id}.json`)).catch(() => {});
      await unlink(join(AVATARS_DIR, `${id}.png`)).catch(() => {});
      if (delChats) await unlink(join(CHATS_DIR, `${id}.json`)).catch(() => {});
      return sendJson(res, 200, { deleted: id });
    }

    // === PERSONAS ===
    if (path === "/api/personas" && req.method === "GET") {
      return sendJson(res, 200, await listJsonDir(PERSONAS_DIR));
    }

    if (path === "/api/personas" && req.method === "POST") {
      const body = await readBody(req);
      const id = body.id || randomUUID();
      let avatar = body.avatar || "";
      if (body.avatarBase64) {
        const cleanB64 = String(body.avatarBase64).replace(/^data:image\/[^;]+;base64,/, "");
        await writeFile(join(PERSONA_AVATARS_DIR, `${id}.png`), Buffer.from(cleanB64, "base64"));
        avatar = `${id}.png`;
      }
      const record = {
        id,
        name: String(body.name || "User").trim(),
        title: body.title ? String(body.title).trim() : "",
        description: String(body.description || ""),
        tags: Array.isArray(body.tags) ? body.tags.map((t) => String(t).trim()).filter(Boolean) : [],
        avatar,
        createdAt: body.createdAt || Date.now(),
      };
      await writeFile(join(PERSONAS_DIR, `${id}.json`), JSON.stringify(record, null, 2), "utf-8");
      return sendJson(res, 200, record);
    }

    if (path === "/api/personas/bulk-delete" && req.method === "POST") {
      const { ids, all } = await readBody(req);
      let targetIds = Array.isArray(ids) ? ids : [];
      if (all) {
        const list = await listJsonDir(PERSONAS_DIR);
        targetIds = list.map((p) => p.id);
      }
      const deleted = [];
      for (const rawId of targetIds) {
        const id = String(rawId || "").replace(/[^a-zA-Z0-9_-]/g, "");
        if (!id) continue;
        await unlink(join(PERSONAS_DIR, `${id}.json`)).catch(() => {});
        await unlink(join(PERSONA_AVATARS_DIR, `${id}.png`)).catch(() => {});
        deleted.push(id);
      }
      return sendJson(res, 200, { deletedCount: deleted.length, deleted });
    }

    if (path.startsWith("/api/personas/") && req.method === "DELETE") {
      const id = decodeURIComponent(path.split("/").pop() || "").replace(/[^a-zA-Z0-9_-]/g, "");
      if (!id) return sendJson(res, 400, { error: "ID inválido." });
      await unlink(join(PERSONAS_DIR, `${id}.json`)).catch(() => {});
      await unlink(join(PERSONA_AVATARS_DIR, `${id}.png`)).catch(() => {});
      return sendJson(res, 200, { deleted: id });
    }

    // === BOTBOORU INTEGRATION (OFFICIAL REST API) ===
    if (path === "/api/botbooru/login" && req.method === "POST") {
      const { username, password } = await readBody(req);
      if (!username || !password) return sendJson(res, 400, { error: "Informe usuário e senha do BotBooru." });
      const token = await loginBotbooru(username.trim(), password);
      await saveTavernSettings({ botbooruToken: token, botbooruUsername: username.trim() });
      return sendJson(res, 200, { ok: true, username: username.trim() });
    }

    if (path === "/api/botbooru/logout" && req.method === "POST") {
      await saveTavernSettings({ botbooruToken: "", botbooruUsername: "", botbooruCookie: "" });
      return sendJson(res, 200, { ok: true });
    }

    if (path === "/api/botbooru/tags" && req.method === "GET") {
      const settings = await readTavernSettings();
      const loggedIn = Boolean(settings.botbooruToken || settings.botbooruCookie);
      const r = await fetch("https://botbooru.com/tags/top/", {
        headers: booruHeaders(settings),
        signal: AbortSignal.timeout(12_000),
      });
      const data = await r.json().catch(() => []);
      const rawTags = (Array.isArray(data) ? data : data.tags || []).map((t) =>
        typeof t === "string"
          ? { name: t, category: "", count: 0 }
          : { name: t.name || "", category: t.category || "", count: t.count ?? t.post_count ?? 0 }
      ).filter((t) => t.name);

      const NSFW_RX = /^(nsfw|nsfl|smut|erotica|gore|noncon|dubcon|bdsm|hentai|fetish|futa|futanari|nude|sex|explicit|lemon|incest|yandere|mind_break|netorare|ntr|rape|tentacles|hypnosis|lactation|milf|breeding|harem_nsfw)$/i;
      const EXTRA_NSFW_TAGS = [
        { name: "nsfw", category: "NSFW", count: 0 },
        { name: "nsfl", category: "NSFL", count: 0 },
        { name: "smut", category: "NSFW", count: 0 },
        { name: "erotica", category: "NSFW", count: 0 },
        { name: "bdsm", category: "NSFW", count: 0 },
        { name: "fetish", category: "NSFW", count: 0 },
        { name: "dubcon", category: "NSFW", count: 0 },
        { name: "noncon", category: "NSFL", count: 0 },
        { name: "gore", category: "NSFL", count: 0 },
        { name: "futa", category: "NSFW", count: 0 },
        { name: "netorare", category: "NSFW", count: 0 },
        { name: "hypnosis", category: "NSFW", count: 0 },
      ];

      let finalTags;
      if (loggedIn) {
        const seen = new Set(rawTags.map((t) => t.name.toLowerCase()));
        finalTags = rawTags.map((t) => ({
          ...t,
          category: NSFW_RX.test(t.name) ? (/nsfl|gore|noncon/i.test(t.name) ? "NSFL" : "NSFW") : t.category,
        }));
        for (const extra of EXTRA_NSFW_TAGS) {
          if (!seen.has(extra.name)) finalTags.push(extra);
        }
      } else {
        finalTags = rawTags.filter((t) => !NSFW_RX.test(t.name) && !/^(nsfw|nsfl)$/i.test(t.category || ""));
      }

      return sendJson(res, 200, { tags: finalTags, loggedIn, nsfwUnlocked: loggedIn });
    }

    if (path === "/api/botbooru/tags/autocomplete" && req.method === "GET") {
      const q = (urlObj.searchParams.get("q") || "").trim().toLowerCase();
      const settings = await readTavernSettings();
      const loggedIn = Boolean(settings.botbooruToken || settings.botbooruCookie);
      const NSFW_RX = /^(nsfw|nsfl|smut|erotica|gore|noncon|dubcon|bdsm|hentai|fetish|futa|futanari|nude|sex|explicit|lemon|incest|netorare|ntr|rape|tentacles|hypnosis|lactation|breeding)$/i;
      const out = [];
      const seen = new Set();
      const pushTag = (name, category = "", count = 0) => {
        const clean = String(name || "").trim();
        const low = clean.toLowerCase();
        if (!clean || seen.has(low)) return;
        if (!loggedIn && (NSFW_RX.test(low) || /^(nsfw|nsfl)$/i.test(category))) return;
        seen.add(low);
        const cat = NSFW_RX.test(low) ? (/nsfl|gore|noncon/i.test(low) ? "NSFL" : "NSFW") : category;
        out.push({ name: clean, category: cat, count });
      };

      // 1) Try live BotBooru tags search endpoint if query provided
      if (q.length >= 1) {
        try {
          const r = await fetch(`https://botbooru.com/tags/?q=${encodeURIComponent(q)}&limit=15`, {
            headers: booruHeaders(settings),
            signal: AbortSignal.timeout(5000),
          });
          if (r.ok) {
            const d = await r.json().catch(() => null);
            const arr = Array.isArray(d) ? d : d?.tags || d?.results || [];
            for (const t of arr) {
              pushTag(typeof t === "string" ? t : t.name, t.category || "", t.count ?? t.post_count ?? 0);
            }
          }
        } catch {}
      }

      // 2) Supplement from BotBooru top tags
      try {
        const rTop = await fetch("https://botbooru.com/tags/top/", {
          headers: booruHeaders(settings),
          signal: AbortSignal.timeout(6000),
        });
        if (rTop.ok) {
          const dTop = await rTop.json().catch(() => []);
          const arrTop = Array.isArray(dTop) ? dTop : dTop?.tags || [];
          for (const t of arrTop) {
            const n = typeof t === "string" ? t : t.name || "";
            if (!q || n.toLowerCase().includes(q)) {
              pushTag(n, t.category || "", t.count ?? t.post_count ?? 0);
            }
          }
        }
      } catch {}

      out.sort((a, b) => {
        const aStarts = a.name.toLowerCase().startsWith(q) ? 1 : 0;
        const bStarts = b.name.toLowerCase().startsWith(q) ? 1 : 0;
        if (bStarts !== aStarts) return bStarts - aStarts;
        return (b.count || 0) - (a.count || 0);
      });
      return sendJson(res, 200, { tags: out.slice(0, 18), loggedIn });
    }

    if (path === "/api/botbooru/import-as-persona" && req.method === "POST") {
      const { postId } = await readBody(req);
      if (!postId) return sendJson(res, 400, { error: "Informe o postId do BotBooru." });
      const settings = await readTavernSettings();
      const post = await fetchBotbooruPost(postId, settings);

      const id = randomUUID();
      let avatar = "";
      if (post.filename) {
        try {
          const imgRes = await fetch(`https://botbooru.com/images/${encodeURIComponent(post.filename)}`, {
            headers: booruHeaders(settings),
            signal: AbortSignal.timeout(20_000),
          });
          if (imgRes.ok) {
            const buf = Buffer.from(await imgRes.arrayBuffer());
            await writeFile(join(PERSONA_AVATARS_DIR, `${id}.png`), buf);
            avatar = `${id}.png`;
          }
        } catch {}
      }

      const name = String(post.meta_name || post.character_name || `Persona #${postId}`).trim();
      const title = String(post.tagline || "").trim().slice(0, 100);
      const tagNames = Array.isArray(post.tags)
        ? post.tags.map((t) => (typeof t === "string" ? t : t.name)).filter(Boolean)
        : [];
      const descParts = [];
      if (post.description?.trim()) descParts.push(post.description.trim());
      if (post.personality?.trim()) descParts.push(`Personalidade:\n${post.personality.trim()}`);
      const description = descParts.join("\n\n").trim();

      const record = {
        id,
        name,
        title,
        description,
        tags: tagNames,
        avatar,
        createdAt: Date.now(),
      };
      await writeFile(join(PERSONAS_DIR, `${id}.json`), JSON.stringify(record, null, 2), "utf-8");
      return sendJson(res, 200, record);
    }

    if (path === "/api/botbooru/search" && req.method === "POST") {
      const body = await readBody(req);
      const settings = await readTavernSettings();
      const data = await searchBotbooruApi(body, settings);
      return sendJson(res, 200, data);
    }

    if (path.startsWith("/api/botbooru/post/") && req.method === "GET") {
      const postId = path.split("/").pop();
      const settings = await readTavernSettings();
      const post = await fetchBotbooruPost(postId, settings);
      return sendJson(res, 200, post);
    }

    if (path === "/api/botbooru/import" && req.method === "POST") {
      const { postId, url } = await readBody(req);
      const settings = await readTavernSettings();
      const card = postId
        ? await importFromBotbooruPostId(postId, settings)
        : await importFromBotbooruUrl(url || "", settings);
      return sendJson(res, 200, card);
    }

    if (path.startsWith("/api/botbooru/img/") && req.method === "GET") {
      const fname = decodeURIComponent(path.slice("/api/botbooru/img/".length)).replace(/[^a-zA-Z0-9._-]/g, "");
      const settings = await readTavernSettings();
      const r = await fetch(`https://botbooru.com/images/${encodeURIComponent(fname)}`, {
        headers: booruHeaders(settings),
        signal: AbortSignal.timeout(20_000),
      });
      if (!r.ok) {
        res.writeHead(r.status);
        return res.end();
      }
      const buf = Buffer.from(await r.arrayBuffer());
      res.writeHead(200, {
        "Content-Type": r.headers.get("content-type") || "image/png",
        "Cache-Control": "public, max-age=86400",
      });
      return res.end(buf);
    }

    // === IMAGE AGENT PROFILES & DANBOORU/R34 TAG SEARCH ===
    if (path === "/api/image-agent" && req.method === "GET") {
      const s = await readTavernSettings();
      const profiles = Array.isArray(s.imageAgentProfiles) && s.imageAgentProfiles.length
        ? s.imageAgentProfiles
        : DEFAULT_IMAGE_AGENT_PROFILES;
      const activeId = s.activeImageAgentId || profiles[0].id;
      return sendJson(res, 200, {
        activeId,
        profiles,
        stats: { danbooruCount: tagIndex.danbooru.length, r34Count: tagIndex.r34.length, loaded: tagIndex.loaded },
      });
    }

    if (path === "/api/image-agent" && req.method === "POST") {
      const body = await readBody(req);
      const s = await readTavernSettings();
      let profiles = Array.isArray(s.imageAgentProfiles) && s.imageAgentProfiles.length
        ? [...s.imageAgentProfiles]
        : JSON.parse(JSON.stringify(DEFAULT_IMAGE_AGENT_PROFILES));

      if (body.resetDefaults) {
        profiles = JSON.parse(JSON.stringify(DEFAULT_IMAGE_AGENT_PROFILES));
        const saved = await saveTavernSettings({ imageAgentProfiles: profiles, activeImageAgentId: profiles[0].id });
        return sendJson(res, 200, { activeId: saved.activeImageAgentId, profiles: saved.imageAgentProfiles });
      }

      if (body.deleteId) {
        profiles = profiles.filter((p) => p.id !== body.deleteId);
        if (profiles.length === 0) profiles = JSON.parse(JSON.stringify(DEFAULT_IMAGE_AGENT_PROFILES));
        const activeId = profiles[0].id;
        await saveTavernSettings({ imageAgentProfiles: profiles, activeImageAgentId: activeId });
        return sendJson(res, 200, { activeId, profiles });
      }

      if (body.profile) {
        const p = body.profile;
        const id = p.id || `custom-${Date.now()}`;
        const nextProfile = { ...p, id };
        const idx = profiles.findIndex((x) => x.id === id);
        if (idx >= 0) profiles[idx] = nextProfile;
        else profiles.push(nextProfile);
        const activeId = body.activeId || id;
        await saveTavernSettings({ imageAgentProfiles: profiles, activeImageAgentId: activeId });
        return sendJson(res, 200, { activeId, profiles });
      }

      if (body.activeId) {
        await saveTavernSettings({ activeImageAgentId: body.activeId });
        return sendJson(res, 200, { activeId: body.activeId, profiles });
      }
      return sendJson(res, 200, { activeId: s.activeImageAgentId || profiles[0].id, profiles });
    }

    if (path === "/api/tags/search" && req.method === "GET") {
      const q = (urlObj.searchParams.get("q") || "").trim().toLowerCase().replace(/\s+/g, "_");
      const source = urlObj.searchParams.get("source") || "both";
      const limit = Math.min(50, Number(urlObj.searchParams.get("limit") || 25));
      const out = [];
      const seen = new Set();
      const collect = (list, srcName) => {
        for (const item of list) {
          if (out.length >= limit) break;
          if (!q || item.tag.includes(q)) {
            if (!seen.has(item.tag)) {
              seen.add(item.tag);
              out.push({ tag: item.tag, count: item.count, source: srcName });
            }
          }
        }
      };
      if (source === "danbooru" || source === "both") collect(tagIndex.danbooru, "danbooru");
      if (source === "r34" || source === "both") collect(tagIndex.r34, "r34");
      return sendJson(res, 200, { tags: out.sort((a, b) => b.count - a.count).slice(0, limit) });
    }

    if (path === "/api/tags/import-csv" && req.method === "POST") {
      const { filename, content, target = "danbooru" } = await readBody(req);
      if (!content || typeof content !== "string") {
        return sendJson(res, 400, { error: "CSV vazio ou inválido." });
      }
      const base = String(filename || "custom-tags.csv").replace(/[^a-zA-Z0-9._-]/g, "_").replace(/\.csv$/i, "");
      const prefix = target === "r34" && !/r34|rule34/i.test(base) ? "r34_" : "";
      const safeName = `${prefix}${base}.csv`;
      await writeFile(join(CUSTOM_TAGS_DIR, safeName), content, "utf-8");
      await initTagEngine();
      return sendJson(res, 200, {
        ok: true,
        filename: safeName,
        danbooruCount: tagIndex.danbooru.length,
        r34Count: tagIndex.r34.length,
        sources: tagIndex.sources,
      });
    }

    // === FAITHFUL SCENE VISUAL PROMPT EXTRACTOR (IMAGE AGENT + BOTBOORU + DANBOORU + R34) ===
    if (path === "/api/scene/extract-prompt" && req.method === "POST") {
      const { model, character, persona, memorySummary, recentMessages, styleHint, agentOverride, aspectMode } = await readBody(req);
      const settings = await readTavernSettings();
      const profiles = Array.isArray(settings.imageAgentProfiles) && settings.imageAgentProfiles.length
        ? settings.imageAgentProfiles
        : DEFAULT_IMAGE_AGENT_PROFILES;
      const activeProfile =
        agentOverride ||
        profiles.find((p) => p.id === settings.activeImageAgentId) ||
        profiles[0];

      const charDesc = [
        character?.name && `Name: ${character.name}`,
        character?.description && `Appearance/Description: ${character.description}`,
        character?.personality && `Personality/Vibe: ${character.personality}`,
        character?.scenario && `Base Scenario: ${character.scenario}`,
      ]
        .filter(Boolean)
        .join("\n")
        .slice(0, 2200);

      const rawPersonaMode = activeProfile.personaMode || "auto";
      const memText = memorySummary ? String(memorySummary).slice(0, 1000) : "";

      const transcript = (recentMessages || [])
        .slice(-6)
        .map((m) => `${m.role === "user" ? persona?.name || "User" : character?.name || "Character"}: ${m.content}`)
        .join("\n")
        .slice(0, 3200);

      let personaMode = rawPersonaMode;
      if (rawPersonaMode === "smart") {
        if (!persona || !(persona.description || persona.name)) {
          personaMode = "exclude";
        } else {
          try {
            const latestSnippet = (recentMessages || [])
              .slice(-2)
              .map((m) => `${m.role === "user" ? `User(${persona?.name || "User"})` : `Bot(${character?.name || "Bot"})`}: ${m.content}`)
              .join("\n")
              .slice(-1400);
            const cls = await callLmsCompletion(
              activeProfile.model || model,
              [
                {
                  role: "system",
                  content:
                    "You are a fast scene classifier for roleplay illustrations.\n" +
                    "Decide whether the VERY LAST moment should be illustrated as:\n" +
                    "- SOLO: Focus is on the Bot alone (Bot's appearance, solo pose/action, expression, speech, holding an item, or POV looking at the Bot alone — even if the user just spoke to them).\n" +
                    "- COUPLE: Both the Bot AND the User Persona are visibly interacting together in the same frame (clear physical contact, holding hands, hugging, kissing, sitting/standing side-by-side in a shared action, fighting together, or explicit joint act).\n" +
                    "Reply with ONLY ONE WORD: SOLO or COUPLE.",
                },
                {
                  role: "user",
                  content: `Bot: ${character?.name || "Bot"}\nUser Persona: ${persona?.name || "User"}\n\nLatest moment:\n${latestSnippet}`,
                },
              ],
              16,
              0.0
            );
            personaMode = /\bCOUPLE\b/i.test(cls) ? "couple" : "exclude";
          } catch {
            personaMode = "exclude";
          }
        }
      }

      const includePersona = personaMode !== "exclude";

      const personaDesc =
        includePersona && persona
          ? `User (${persona.name}${persona.title ? `, ${persona.title}` : ""}): ${persona.description || ""}`.slice(0, 800)
          : "";

      // Extract candidate Danbooru/R34 tags ONLY from the Bot sheet + Bot's own messages (never from Persona!)
      // so Persona hair/eyes/clothes never leak into the Bot's visual tags.
      const botOnlyTranscript = (recentMessages || [])
        .slice(-6)
        .filter((m) => m.role !== "user")
        .map((m) => m.content)
        .join("\n")
        .slice(0, 2200);

      const matched = extractCandidateBooruTags(`${charDesc}\n${memText}\n${botOnlyTranscript}`, {
        useDanbooru: activeProfile.useDanbooruTags !== false,
        useR34: activeProfile.useR34Tags !== false,
        botbooruTags: activeProfile.useBotbooruTags !== false ? character?.tags || [] : [],
      });

      const tagHintBlocks = [];
      if (activeProfile.useBotbooruTags !== false && matched.botbooru.length) {
        tagHintBlocks.push(`[Character BotBooru Tags — BOT ONLY]\n${matched.botbooru.join(", ")}`);
      }
      if (activeProfile.useDanbooruTags !== false && matched.danbooru.length) {
        tagHintBlocks.push(`[Matched Danbooru Tags — BOT & SCENE]\n${matched.danbooru.join(", ")}`);
      }
      if (activeProfile.useR34Tags !== false && matched.r34.length) {
        tagHintBlocks.push(`[Matched Rule34 Tags — BOT & SCENE]\n${matched.r34.join(", ")}`);
      }

      const wantAutoAspect = aspectMode === "auto";
      const aspectPromptExtra = wantAutoAspect
        ? personaMode === "couple"
          ? "\nAfter the tags line, add a second line in the exact format: ASPECT: <one of landscape, wide, portrait, square> — strongly prefer `landscape` or `wide` so both characters fit cleanly side-by-side or interacting."
          : "\nAfter the tags line, add a second line in the exact format: ASPECT: <one of portrait, square, landscape, wide, tall> choosing the best framing for this scene (portrait for solo/standing/vertical focus, landscape or wide for scenery/couple/lying/cinematic action, square for close-up/portrait bust)."
        : "";

      const antiBleedRule =
        `\nSTRICT ANTI-BLEED RULE (CRITICAL): The Bot (${character?.name || "Bot"})'s physical appearance (hair color/length, eye color, skin, species traits like ears/horns/tail/wings, body build) MUST come EXCLUSIVELY from [Character Sheet (Bot)]. ` +
        `NEVER copy, merge, or transfer ANY physical trait, hair color, eye color, scar, species feature, or clothing from the User/Persona (${persona?.name || "User"}) onto the Bot! ` +
        `Read [Recent Scene] ONLY to update the Bot's CURRENT clothing/undress state, pose, action, facial expression, and environment.`;

      const smartSystemAddendum =
        rawPersonaMode === "smart"
          ? personaMode === "couple"
            ? "\nACTIVE MODE: JOINT SCENE (BOT + USER PERSONA). ALWAYS depict BOTH characters visibly together (`1girl, 1boy, couple` / `2girls` / `2boys` matching their genders). NEVER use `solo`. " +
              "To prevent SDXL attribute bleeding between the two characters, ALWAYS separate the prompt into 3 comma-separated blocks using `, BREAK, `: " +
              "Block 1 = subject count + Bot's EXACT appearance from [Character Sheet (Bot)] + Bot's current outfit/action/expression; " +
              "Block 2 = `, BREAK, ` + brief distinct appearance & outfit of the User Persona only (clearly attributed to the second character); " +
              "Block 3 = `, BREAK, ` + their physical interaction, two-shot framing, environment, and lighting."
            : "\nACTIVE MODE: SOLO BOT ONLY. NEVER include the user/persona or any second person in the image. ALWAYS depict ONLY the Bot character alone (`1girl, solo` or `1boy, solo` matching the bot's gender), using `looking at viewer` when speaking to the user. COMPLETELY IGNORE any appearance, hair, eyes, or clothing mentioned for the User/Persona."
          : personaMode === "couple"
          ? "\nTo prevent SDXL attribute bleeding between the two characters, separate the prompt into 3 blocks using `, BREAK, `: Block 1 = Bot's EXACT appearance & current outfit/action; Block 2 = User Persona's distinct appearance & outfit; Block 3 = joint interaction, two-shot framing, and setting."
          : "";

      const modeInstruction =
        personaMode === "exclude"
          ? `SOLO BOT ONLY: Generate 25 to 40 specific Danbooru/R34 visual tags depicting ONLY ${character?.name || "the Bot character"} (strictly solo). Use ONLY [Character Sheet (Bot)] for physical appearance + the Bot's CURRENT clothing/state, pose, action, and expression from the latest scene. Ignore any traits or clothes of ${persona?.name || "the User"}:`
          : personaMode === "couple"
          ? `JOINT SCENE (BOT + PERSONA — ZERO ATTRIBUTE BLEED): Generate 30 to 48 specific Danbooru/R34 visual tags separated into 3 chunks with \`, BREAK, \`: (1) Subject count & genders + ${character?.name || "Bot"}'s EXACT appearance from [Character Sheet (Bot)] + ${character?.name || "Bot"}'s CURRENT outfit/state/expression, \`, BREAK, \` (2) ${persona?.name || "User Persona"}'s separate distinct traits & outfit without bleeding into the Bot, \`, BREAK, \` (3) their exact physical interaction, two-shot framing, and background/lighting:`
          : `Generate a RICH, DETAILED, hyper-faithful comma-separated Illustrious/Danbooru/R34 tag prompt (25 to 45 specific visual tags) preserving ${character?.name || "the Bot"}'s EXACT appearance from [Character Sheet (Bot)] (never mixing User Persona traits into the Bot) plus the exact CURRENT clothing/undress state, pose/action, expression, framing, and background/lighting:`;

      const rawExtracted = await callLmsCompletion(
        activeProfile.model || model,
        [
          { role: "system", content: activeProfile.systemPrompt + antiBleedRule + smartSystemAddendum + aspectPromptExtra + "\nIMPORTANT: Do NOT output lengthy reasoning or thinking. Output the final comma-separated English tags directly." },
          {
            role: "user",
            content:
              `[Character Sheet (Bot)]\n${charDesc}\n\n` +
              (personaDesc
                ? `[${personaMode === "couple" ? "User Persona (Second Character — MUST appear in scene with Bot)" : "User Persona"}]\n${personaDesc}\n\n`
                : "") +
              (memText ? `[Current Story State / Memory]\n${memText}\n\n` : "") +
              (tagHintBlocks.length ? `${tagHintBlocks.join("\n\n")}\n\n` : "") +
              `[Recent Scene — Focus on the VERY LAST moment]\n${transcript}\n\n` +
              (styleHint ? `[Extra Style Tags]\n${styleHint}\n\n` : "") +
              modeInstruction,
          },
        ],
        Math.max(1536, Number(activeProfile.maxTokens || 480)),
        Number(activeProfile.temperature ?? 0.25)
      );

      let recommendedAspectRatio = null;
      let rawText = rawExtracted.replace(/<think>[\s\S]*?<\/think>/gi, "");
      const aspectMatch = rawText.match(/ASPECT\s*:\s*(portrait|square|landscape|wide|tall)/i);
      if (aspectMatch) {
        recommendedAspectRatio = aspectMatch[1].toLowerCase();
        rawText = rawText.replace(/ASPECT\s*:\s*[a-z0-9:_-]+/gi, "");
      }

      let cleaned = rawText
        .replace(/^```[a-z]*\s*/i, "")
        .replace(/```$/i, "")
        .replace(/^["'\s]+|["'\s]+$/g, "")
        .replace(/\r?\n+/g, ", ")
        .replace(/,\s*,+/g, ", ")
        .trim();

      // Safety retry if thinking model exhausted tokens or returned empty content
      if (cleaned.length < 15) {
        try {
          const retryRaw = await callLmsCompletion(
            activeProfile.model || model,
            [
              { role: "system", content: "Output ONLY 25 to 35 comma-separated English Danbooru/Rule34 visual tags on ONE line describing the exact character appearance, current clothes/state, pose, expression, and background. No thinking, no explanation." },
              { role: "user", content: `${charDesc.slice(0, 900)}\n\nLatest scene:\n${transcript.slice(-1400)}` },
            ],
            1200,
            0.3
          );
          cleaned = retryRaw
            .replace(/<think>[\s\S]*?<\/think>/gi, "")
            .replace(/^```[a-z]*\s*|```$/gim, "")
            .replace(/\r?\n+/g, ", ")
            .replace(/,\s*,+/g, ", ")
            .trim();
        } catch {}
      }

      // Final guaranteed fallback: never return only prefix+suffix!
      if (cleaned.length < 10) {
        const fbTags = [
          ...matched.botbooru.slice(0, 8),
          ...matched.danbooru.slice(0, 14),
          ...matched.r34.slice(0, 8),
        ].map((t) => t.replace(/_/g, " "));
        cleaned = fbTags.join(", ");
      }

      if (activeProfile.canonicalizeTags !== false) {
        cleaned = canonicalizePromptTags(cleaned, {
          useDanbooru: activeProfile.useDanbooruTags !== false,
          useR34: activeProfile.useR34Tags !== false,
        });
      }

      if (wantAutoAspect && !recommendedAspectRatio) {
        const lower = cleaned.toLowerCase();
        if (/\b(wide shot|panoramic|cinematic|landscape|scenery|two shot|battlefield|horizon)\b/.test(lower)) {
          recommendedAspectRatio = "wide";
        } else if (/\b(lying|bed|couple|1girl, 1boy|2girls|sofa|tavern|room|environment|multiple)\b/.test(lower)) {
          recommendedAspectRatio = "landscape";
        } else if (/\b(close-up|face|portrait|headshot|upper body)\b/.test(lower)) {
          recommendedAspectRatio = "square";
        } else {
          recommendedAspectRatio = "portrait";
        }
      }

      const effectivePrefix =
        rawPersonaMode === "smart" && personaMode === "exclude"
          ? [activeProfile.prefix, "solo"].filter(Boolean).join(", ")
          : activeProfile.prefix;

      const effectiveNegative =
        rawPersonaMode === "smart"
          ? personaMode === "couple"
            ? [activeProfile.negativePrompt, "solo, cropped head, cut off"].filter(Boolean).join(", ")
            : [activeProfile.negativePrompt, "multiple people, couple, crowd, extra person"].filter(Boolean).join(", ")
          : activeProfile.negativePrompt || "";

      const assembled = [effectivePrefix, cleaned, styleHint, activeProfile.suffix]
        .map((s) => (s || "").trim())
        .filter(Boolean)
        .join(", ");

      const finalPrompt = activeProfile.canonicalizeTags !== false
        ? canonicalizePromptTags(assembled, {
            useDanbooru: activeProfile.useDanbooruTags !== false,
            useR34: activeProfile.useR34Tags !== false,
          })
        : assembled;

      return sendJson(res, 200, {
        prompt: finalPrompt,
        negativePrompt: effectiveNegative,
        agentName: activeProfile.name,
        matchedTags: matched,
        recommendedAspectRatio,
        detectedSceneMode: personaMode === "couple" ? "couple" : personaMode === "exclude" ? "solo" : "auto",
      });
    }

    // === DISK CHAT PERSISTENCE + CHATS HUB LISTING ===
    if (path === "/api/chats" && req.method === "GET") {
      const files = (await readdir(CHATS_DIR).catch(() => [])).filter((f) => f.endsWith(".json"));
      const chars = await listJsonDir(CHARS_DIR);
      const charMap = new Map(chars.map((c) => [c.id, c]));
      const items = [];
      for (const f of files) {
        const charId = f.replace(/\.json$/i, "");
        const c = charMap.get(charId);
        if (!c) continue;
        try {
          const parsed = JSON.parse(await readFile(join(CHATS_DIR, f), "utf-8"));
          const branches = Array.isArray(parsed) ? parsed : parsed.branches || [];
          if (branches.length === 0) continue;
          const totalMsgs = branches.reduce((acc, b) => acc + (b.messages?.length || 0), 0);
          items.push({
            charId,
            name: c.name,
            avatarFile: c.avatarFile || "",
            totalMsgs,
            branches: branches.map((b) => {
              const lastMsg = b.messages?.[b.messages.length - 1];
              const lastText = lastMsg ? (lastMsg.swipes?.[lastMsg.idx] || "") : "";
              return {
                id: b.id,
                name: b.name || "Chat Principal",
                parentBranchId: b.parentBranchId || null,
                forkedAtMsg: b.forkedAtMsg || null,
                messageCount: b.messages?.length || 0,
                chaptersCount: b.chapters?.length || 0,
                preview: lastText.replace(/!\[[^\]]*\]\([^)]+\)/g, "[imagem]").slice(0, 90),
              };
            }),
          });
        } catch {}
      }
      return sendJson(res, 200, { chats: items.sort((a, b) => b.totalMsgs - a.totalMsgs) });
    }

    if (path.startsWith("/api/chats/") && req.method === "GET") {
      const charId = path.split("/").pop().replace(/[^a-zA-Z0-9_-]/g, "");
      try {
        const data = JSON.parse(await readFile(join(CHATS_DIR, `${charId}.json`), "utf-8"));
        return sendJson(res, 200, { branches: Array.isArray(data) ? data : data.branches || [] });
      } catch {
        return sendJson(res, 200, { branches: [] });
      }
    }

    if (path.startsWith("/api/chats/") && req.method === "POST") {
      const charId = path.split("/").pop().replace(/[^a-zA-Z0-9_-]/g, "");
      const body = await readBody(req);
      await writeFile(join(CHATS_DIR, `${charId}.json`), JSON.stringify({ branches: body.branches || [] }, null, 2), "utf-8");
      return sendJson(res, 200, { ok: true });
    }

    // === 4-LAYER WORLD RP MEMORY ENGINE (EPISODIC CHAPTERS + WORLD STATE + CORE FACTS + RETRIEVAL) ===
    if (path === "/api/memory/retrieve" && req.method === "POST") {
      const { queryText, chapters, topK } = await readBody(req);
      const list = Array.isArray(chapters) ? chapters : [];
      const k = Math.min(8, Math.max(1, Number(topK || 4)));
      if (list.length === 0) return sendJson(res, 200, { relevant: [] });

      const stop = new Set([
        "que", "com", "para", "uma", "por", "mais", "como", "mas", "foi", "ele", "ela", "eles", "elas",
        "the", "and", "for", "with", "that", "this", "from", "have", "were", "was", "are", "you", "your",
      ]);
      const tokenize = (s) =>
        String(s || "")
          .toLowerCase()
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "")
          .replace(/[^a-z0-9_-]+/g, " ")
          .split(/\s+/)
          .filter((w) => w.length >= 3 && !stop.has(w));

      const qTokens = [...new Set(tokenize(queryText))];
      const df = new Map();
      const docs = list.map((ch) => {
        const kwTokens = tokenize((ch.keywords || []).join(" "));
        const titleTokens = tokenize(ch.title || "");
        const bodyTokens = tokenize(ch.summary || "");
        const unique = new Set([...kwTokens, ...titleTokens, ...bodyTokens]);
        for (const t of unique) df.set(t, (df.get(t) || 0) + 1);
        return { ch, kwSet: new Set(kwTokens), titleSet: new Set(titleTokens), bodyTokens };
      });

      const N = docs.length;
      const scored = docs.map((d, idx) => {
        let score = 0;
        for (const qt of qTokens) {
          const idf = Math.log(1 + (N - (df.get(qt) || 0) + 0.5) / ((df.get(qt) || 0) + 0.5));
          if (d.kwSet.has(qt)) score += 3.5 * idf;
          if (d.titleSet.has(qt)) score += 2.5 * idf;
          const tf = d.bodyTokens.filter((w) => w === qt).length;
          if (tf > 0) score += (1 + Math.log(tf)) * idf;
        }
        // Slight recency boost for the most recent chapter
        if (idx === N - 1) score += 0.35;
        return { ch: d.ch, score };
      });

      const top = scored
        .filter((x) => x.score > 0.2)
        .sort((a, b) => b.score - a.score)
        .slice(0, k)
        .sort((a, b) => (a.ch.number || 0) - (b.ch.number || 0))
        .map((x) => x.ch);

      return sendJson(res, 200, { relevant: top });
    }

    if (path === "/api/memory/summarize" && req.method === "POST") {
      const { model, characterName, userName, messagesChunk, previousWorldState, existingCoreFacts, chapterNumber, rangeLabel } = await readBody(req);
      const transcript = (messagesChunk || [])
        .map((m) => `${m.role === "user" ? userName || "User" : characterName || "Character"}: ${m.content}`)
        .join("\n")
        .slice(0, 14000);

      const raw = await callLmsCompletion(
        model,
        [
          {
            role: "system",
            content:
              "Você é um motor de memória estruturada para RPs longos de mundo (ex: Evangelion, fantasia, sci-fi com 1500+ mensagens).\n" +
              "Analise o novo bloco de 25 mensagens e retorne APENAS um JSON válido com esta estrutura exata:\n" +
              "{\n" +
              '  "chapterTitle": "Título curto do arco/evento deste bloco",\n' +
              '  "keywords": ["personagens", "locais", "objetos", "eventos", "termos-chave para busca futura"],\n' +
              '  "chapterSummary": "Resumo factual denso deste bloco (máx 140 palavras) preservando ações, diálogos decisivos, nomes e consequências.",\n' +
              '  "worldState": "Estado ATUAL atualizado (localização atual, data/hora na história, roupas/ferimentos atuais, missões ativas, relacionamentos/confiança atual).",\n' +
              '  "newCoreFacts": ["Apenas fatos PERMANENTES e irreversíveis novos (mortes, segredos revelados, danos/perdas permanentes, promessas solenes). Lista vazia se não houver."]\n' +
              "}\n" +
              "Regras: Não censure nada. Retorne SOMENTE o JSON, sem markdown nem explicações.",
          },
          {
            role: "user",
            content:
              (previousWorldState ? `[Estado Anterior do Mundo]\n${previousWorldState}\n\n` : "") +
              (existingCoreFacts?.length ? `[Fatos Permanentes Já Registrados]\n${existingCoreFacts.slice(-20).join("\n")}\n\n` : "") +
              `[Bloco de Mensagens — Capítulo ${chapterNumber || 1} (${rangeLabel || "25 msgs"})]\n${transcript}`,
          },
        ],
        520,
        0.2
      );

      const cleaned = raw.replace(/<think>[\s\S]*?<\/think>/gi, "").replace(/^```json\s*|^```\s*|```$/gim, "").trim();
      let parsed = null;
      try {
        const jsonMatch = cleaned.match(/\{[\s\S]*\}/);
        parsed = JSON.parse(jsonMatch ? jsonMatch[0] : cleaned);
      } catch {
        parsed = {
          chapterTitle: `Capítulo ${chapterNumber || 1}`,
          keywords: [],
          chapterSummary: cleaned.slice(0, 800),
          worldState: previousWorldState || cleaned.slice(0, 400),
          newCoreFacts: [],
        };
      }

      const chapter = {
        number: Number(chapterNumber || 1),
        range: rangeLabel || "",
        title: String(parsed.chapterTitle || `Capítulo ${chapterNumber || 1}`).trim(),
        keywords: Array.isArray(parsed.keywords) ? parsed.keywords.map(String).filter(Boolean).slice(0, 16) : [],
        summary: String(parsed.chapterSummary || "").trim(),
      };

      return sendJson(res, 200, {
        chapter,
        worldState: String(parsed.worldState || previousWorldState || "").trim(),
        newCoreFacts: Array.isArray(parsed.newCoreFacts) ? parsed.newCoreFacts.map(String).filter(Boolean) : [],
        summary: String(parsed.worldState || parsed.chapterSummary || "").trim(),
      });
    }

    // === AI STUDIO: RESEARCH EXISTING CHARACTER (DANBOORU/R34 TAGS + WIKI/FANDOM + REFERENCE IMAGES) ===
    if (path === "/api/studio/research-character" && req.method === "POST") {
      const { name, work } = await readBody(req);
      const qName = String(name || "").trim();
      const qWork = String(work || "").trim();
      if (!qName) return sendJson(res, 400, { error: "Informe o nome do personagem." });

      // 1. Search Danbooru & Rule34 local CSVs for character & series tags
      const nameParts = qName.toLowerCase().replace(/[^a-z0-9\s]/g, "").split(/\s+/).filter((w) => w.length >= 3);
      const workParts = qWork.toLowerCase().replace(/[^a-z0-9\s]/g, "").split(/\s+/).filter((w) => w.length >= 3);
      const findBooruMatches = (list, parts, limit = 10) => {
        if (!parts.length) return [];
        const fullSlug = parts.join("_");
        const scored = [];
        for (const item of list) {
          if (item.tag === fullSlug) scored.push({ ...item, rank: 100 });
          else if (parts.every((p) => item.tag.includes(p))) scored.push({ ...item, rank: 50 });
          else if (parts.length > 1 && item.tag.includes(parts[0]) && item.tag.includes(parts[parts.length - 1])) scored.push({ ...item, rank: 30 });
        }
        return scored.sort((a, b) => b.rank - a.rank || b.count - a.count).slice(0, limit).map((x) => x.tag);
      };

      const matchedCharTags = [...new Set([
        ...findBooruMatches(tagIndex.danbooru, nameParts, 8),
        ...findBooruMatches(tagIndex.r34, nameParts, 6),
      ])].slice(0, 12);

      const matchedWorkTags = [...new Set([
        ...findBooruMatches(tagIndex.danbooru, workParts, 5),
        ...findBooruMatches(tagIndex.r34, workParts, 4),
      ])].slice(0, 8);

      // 2. Query Wikipedia API + Web/Fandom Wiki for canonical character info
      const wikiSources = [];
      const wikiChunks = [];

      const wikiHeaders = { "User-Agent": "LocalTavern/1.0 (https://github.com/Local-Tavern)", Accept: "application/json" };
      const tryWikipedia = async (lang, term) => {
        try {
          const sUrl = `https://${lang}.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(term)}&srlimit=3&format=json`;
          const sRes = await fetch(sUrl, { headers: wikiHeaders, signal: AbortSignal.timeout(8000) });
          if (!sRes.ok) return;
          const sData = await sRes.json();
          const candidates = sData?.query?.search || [];
          const pick = candidates.find((c) => !qWork || (c.title + " " + c.snippet).toLowerCase().includes(qWork.toLowerCase().split(" ")[0])) || candidates[0];
          const title = pick?.title;
          if (!title) return;
          const eUrl = `https://${lang}.wikipedia.org/w/api.php?action=query&prop=extracts&explaintext=true&exchars=2200&titles=${encodeURIComponent(title)}&format=json`;
          const eRes = await fetch(eUrl, { headers: wikiHeaders, signal: AbortSignal.timeout(8000) });
          if (!eRes.ok) return;
          const eData = await eRes.json();
          const page = Object.values(eData?.query?.pages || {})[0];
          if (page?.extract) {
            wikiSources.push({ title: `${title} (Wikipedia ${lang.toUpperCase()})`, url: `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, "_"))}` });
            wikiChunks.push(`[Wikipedia ${lang.toUpperCase()}: ${title}]\n${page.extract.slice(0, 1800)}`);
          }
        } catch {}
      };

      await Promise.all([
        tryWikipedia("en", `${qName} ${qWork}`),
        tryWikipedia("pt", `${qName} ${qWork}`),
      ]);

      // Also search Fandom/Wiki via web search for deeper appearance/personality info
      try {
        const webResults = await searchWebUnfiltered(`${qName} ${qWork} wiki fandom appearance personality`, 4);
        for (const r of webResults.slice(0, 2)) {
          wikiSources.push({ title: r.title, url: r.url });
          if (/fandom|wiki|myanimelist|anilist/i.test(r.url)) {
            try {
              const pRes = await fetch(r.url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(8000) });
              if (pRes.ok) {
                const html = await pRes.text();
                const text = decodeEntities(
                  html
                    .replace(/<script[\s\S]*?<\/script>/gi, " ")
                    .replace(/<style[\s\S]*?<\/style>/gi, " ")
                    .replace(/<[^>]+>/g, " ")
                    .replace(/\s+/g, " ")
                ).trim();
                if (text.length > 200) wikiChunks.push(`[Wiki: ${r.title}]\n${text.slice(0, 2200)}`);
              }
            } catch {}
          }
        }
      } catch {}

      // 3. Search reference images (using Danbooru tag or Name + Work)
      const imgQuery = matchedCharTags[0]
        ? `${matchedCharTags[0].replace(/_/g, " ")} ${qWork}`
        : `${qName} ${qWork} character`;
      const refImages = [];
      try {
        const found = await searchBingImagesUnfiltered(imgQuery, 4);
        for (const item of found) {
          try {
            const ir = await fetch(item.src, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(7000) });
            if (!ir.ok) continue;
            const buf = Buffer.from(await ir.arrayBuffer());
            if (buf.length < 1024) continue;
            const ct = ir.headers.get("content-type") || "";
            const ext = ct.includes("png") ? "png" : ct.includes("webp") ? "webp" : "jpg";
            const fname = `ref-${Date.now()}-${Math.floor(Math.random() * 9999)}.${ext}`;
            await writeFile(join(MEDIA_DIR, fname), buf);
            refImages.push({ url: `/media/${fname}`, alt: item.alt });
          } catch {}
        }
      } catch {}

      return sendJson(res, 200, {
        matchedCharTags,
        matchedWorkTags,
        wikiSummary: wikiChunks.join("\n\n").slice(0, 5000),
        wikiSources,
        referenceImages: refImages,
      });
    }

    // === AI STUDIO: AUTO-FILL TAGS FROM FILLED FIELDS (BOT OR PERSONA) ===
    if (path === "/api/studio/auto-tags" && req.method === "POST") {
      const { target = "bot", name = "", title = "", description = "", personality = "", scenario = "", first_mes = "", existingTags = [], model } = await readBody(req);
      const combined = [
        name && `Name: ${name}`,
        title && `Title/Role: ${title}`,
        description && `Description: ${description}`,
        personality && `Personality: ${personality}`,
        scenario && `Scenario: ${scenario}`,
        first_mes && `First Message: ${first_mes}`,
      ]
        .filter(Boolean)
        .join("\n")
        .slice(0, 4000);

      if (!combined.trim()) {
        return sendJson(res, 400, { error: "Preencha pelo menos o nome, descrição ou cenário antes de gerar tags." });
      }

      // 1) Instant local visual/booru tag matches
      const localMatch = extractCandidateBooruTags(combined, { useDanbooru: true, useR34: true });
      const localCandidates = [...localMatch.danbooru.slice(0, 8), ...localMatch.r34.slice(0, 4)]
        .map((t) => t.replace(/_/g, " "));

      // 2) Enrich with local LLM (falls back gracefully to local tags if LLM is offline)
      let llmTags = [];
      let source = "llm+local";
      try {
        const raw = await callLmsCompletion(
          model,
          [
            {
              role: "system",
              content:
                `You are an expert tagger for ${target === "persona" ? "Roleplay Personas" : "BotBooru / SillyTavern Character Cards"}.\n` +
                `Based ONLY on the provided fields, output 8 to 14 concise, lowercase, comma-separated English tags covering: gender/archetype, species/role, genre/setting, personality vibe, key visual traits, and rating (sfw or nsfw if explicit).\n` +
                `Output ONLY comma-separated tags on a single line. No markdown, no numbering, no explanations, no <think> tags.`,
            },
            {
              role: "user",
              content:
                `${combined}\n\n` +
                (localCandidates.length ? `[Detected Visual Tags Reference]\n${localCandidates.join(", ")}\n\n` : "") +
                `Generate 8 to 14 accurate comma-separated tags:`,
            },
          ],
          180,
          0.3
        );
        const cleaned = raw
          .replace(/<think>[\s\S]*?<\/think>/gi, "")
          .replace(/^```[a-z]*\s*|```$/gim, "")
          .replace(/\r?\n+/g, ", ");
        llmTags = cleaned
          .split(",")
          .map((t) => t.replace(/^[-*•\d.)\s#]+/, "").trim().toLowerCase())
          .filter((t) => t.length >= 2 && t.length <= 36 && !/[.:;!?]/.test(t));
      } catch {
        source = "local-fallback";
      }

      const seen = new Set();
      const merged = [];
      for (const t of [...(existingTags || []), ...llmTags, ...localCandidates]) {
        const clean = String(t || "").trim().toLowerCase();
        if (!clean || seen.has(clean)) continue;
        seen.add(clean);
        merged.push(clean);
        if (merged.length >= 16) break;
      }

      return sendJson(res, 200, { tags: merged, source });
    }

    // === AI STUDIO: GENERATE CHARACTER OR PERSONA + SWARMUI AVATAR ===
    if (path === "/api/studio/ai-generate" && req.method === "POST") {
      const { target, mode, name, work, traits, scenario, researchData, model, generateAvatar, swarmModel, swarmLoras, swarmLcmPreset } = await readBody(req);
      const isPersona = target === "persona";
      const isExisting = mode === "existing";

      const refTags = [
        ...(researchData?.matchedCharTags || []),
        ...(researchData?.matchedWorkTags || []),
      ].slice(0, 14);

      const sysPrompt = isPersona
        ? "Você é um criador especialista em Personas de Roleplay. Gere APENAS um JSON válido com:\n" +
          '{ "name": "Nome", "title": "Título/Papel curto", "tags": ["tag1", "tag2", "tag3"], "description": "Descrição detalhada de aparência física, roupas, personalidade e histórico (2-3 parágrafos)", "avatarPrompt": "Prompt em inglês estilo Danbooru/Illustrious retratando fielmente a aparência e roupas desta persona (1girl ou 1boy, cabelo, olhos, roupas, expressão, iluminação)" }\n' +
          "Sem markdown, sem <think>, sem censura. Responda no mesmo idioma do pedido do usuário (exceto avatarPrompt, sempre em inglês)."
        : "Você é um criador especialista em Character Cards SillyTavern V2/V3 & Character Tavern. Gere APENAS um JSON válido com:\n" +
          '{\n' +
          '  "name": "Nome do personagem",\n' +
          '  "tags": ["tag1", "tag2", "tag3", "tag4", "tag5"],\n' +
          '  "description": "Descrição completa: aparência física detalhada (cabelo, olhos, corpo, roupas do cenário), origem, história, habilidades e maneirismos.",\n' +
          '  "personality": "Traços psicológicos, temperamento, motivações, falhas e forma de falar.",\n' +
          '  "scenario": "Contexto detalhado do mundo e da cena inicial com {{user}}.",\n' +
          '  "first_mes": "Primeira mensagem imersiva e rica (usando *ações* e \\"diálogos\\") iniciando o RP no cenário pedido com {{user}}.",\n' +
          '  "alternate_greetings": ["Saudação alternativa 1 no mesmo cenário com abordagem diferente", "Saudação alternativa 2"],\n' +
          '  "mes_example": "{{user}}: ...\\n{{char}}: ...",\n' +
          '  "avatarPrompt": "Prompt em inglês estilo Danbooru/Illustrious retratando fielmente a aparência física, roupas e clima do cenário deste personagem (ex: 1girl, solo, ...)"\n' +
          '}\n' +
          "Sem markdown, sem <think>, sem censura. Mantenha o texto no idioma do usuário (exceto avatarPrompt, sempre em inglês com tags Danbooru/R34).";

      const userPrompt = isExisting
        ? `Crie ${isPersona ? "uma Persona" : "um Character Card"} FIEL ao cânone para o personagem existente:\n` +
          `- Nome: ${name}\n- Obra: ${work || "(não informada)"}\n` +
          `- Contexto/Cenário inicial desejado: ${scenario || "Início clássico da obra"}\n` +
          (traits ? `- Detalhes extras pedidos pelo usuário: ${traits}\n` : "") +
          (refTags.length ? `- Tags oficiais Danbooru/R34 encontradas (USE no avatarPrompt!): ${refTags.join(", ")}\n` : "") +
          (researchData?.wikiSummary ? `\n[Informações verificadas da Wiki/Database]\n${researchData.wikiSummary.slice(0, 3500)}\n` : "")
        : `Crie ${isPersona ? "uma Persona original" : "um Character Card original"}:\n` +
          (name ? `- Nome sugerido: ${name}\n` : "") +
          `- Características essenciais: ${traits || "Personagem marcante e detalhado"}\n` +
          `- Contexto/Cenário inicial: ${scenario || "Encontro inicial imersivo com {{user}}"}\n`;

      const raw = await callLmsCompletion(
        model,
        [
          { role: "system", content: sysPrompt },
          { role: "user", content: userPrompt },
        ],
        3072,
        0.65
      );

      function parseLlmJsonSafe(text) {
        let s = String(text || "")
          .replace(/<think>[\s\S]*?<\/think>/gi, "")
          .replace(/^```json\s*|^```\s*|```$/gim, "")
          .trim();
        const start = s.indexOf("{");
        if (start >= 0) s = s.slice(start);
        // 1) Direct parse
        try { return JSON.parse(s); } catch {}
        // 2) Escape raw newlines inside string literals + close truncated JSON
        let fixed = "";
        let inStr = false;
        let esc = false;
        const stack = [];
        for (let i = 0; i < s.length; i++) {
          const ch = s[i];
          if (esc) { fixed += ch; esc = false; continue; }
          if (ch === "\\" && inStr) { fixed += ch; esc = true; continue; }
          if (ch === '"') { inStr = !inStr; fixed += ch; continue; }
          if (inStr) {
            if (ch === "\n") { fixed += "\\n"; continue; }
            if (ch === "\r") continue;
            if (ch === "\t") { fixed += "\\t"; continue; }
            fixed += ch;
          } else {
            if (ch === "{" || ch === "[") stack.push(ch === "{" ? "}" : "]");
            else if (ch === "}" || ch === "]") stack.pop();
            fixed += ch;
          }
        }
        if (inStr) fixed += '"';
        fixed = fixed.replace(/,\s*$/, "");
        while (stack.length) fixed += stack.pop();
        try { return JSON.parse(fixed); } catch {}

        // 3) Regex field fallback — never fails even on severely broken JSON!
        const grabStr = (key) => {
          const m = s.match(new RegExp(`"${key}"\\s*:\\s*"((?:[^"\\\\]|\\\\.)*)`, "i"));
          return m ? m[1].replace(/\\n/g, "\n").replace(/\\"/g, '"').trim() : "";
        };
        const grabArr = (key) => {
          const m = s.match(new RegExp(`"${key}"\\s*:\\s*\\[([\\s\\S]*?)(?:\\]|$)`, "i"));
          if (!m) return [];
          const items = [];
          const rx = /"((?:[^"\\]|\\.)*)"/g;
          let x;
          while ((x = rx.exec(m[1]))) items.push(x[1].replace(/\\n/g, "\n").replace(/\\"/g, '"'));
          return items;
        };
        const fallback = {
          name: grabStr("name"),
          title: grabStr("title"),
          tags: grabArr("tags"),
          description: grabStr("description"),
          personality: grabStr("personality"),
          scenario: grabStr("scenario"),
          first_mes: grabStr("first_mes"),
          alternate_greetings: grabArr("alternate_greetings"),
          mes_example: grabStr("mes_example"),
          avatarPrompt: grabStr("avatarPrompt"),
        };
        if (fallback.name || fallback.description || fallback.first_mes) return fallback;
        throw new Error("O modelo não retornou campos de personagem reconhecíveis.");
      }

      const generated = parseLlmJsonSafe(raw);

      // Generate Avatar in SwarmUI if requested
      let avatarBase64 = null;
      let avatarPromptUsed = "";
      let avatarError = null;
      if (generateAvatar !== false) {
        try {
          const settings = await readTavernSettings();
          const profiles = Array.isArray(settings.imageAgentProfiles) && settings.imageAgentProfiles.length
            ? settings.imageAgentProfiles
            : DEFAULT_IMAGE_AGENT_PROFILES;
          const activeAgent = profiles.find((p) => p.id === settings.activeImageAgentId) || profiles[0];

          const baseTags = [
            activeAgent.prefix,
            ...refTags.slice(0, 4).map((t) => t.replace(/_/g, " ")),
            generated.avatarPrompt || `${generated.name || name}, portrait, detailed`,
            activeAgent.suffix,
          ]
            .filter(Boolean)
            .join(", ");

          avatarPromptUsed = canonicalizePromptTags(baseTags, { useDanbooru: true, useR34: true });
          const loraStr = Array.isArray(swarmLoras) && swarmLoras.length ? " " + swarmLoras.join(" ") : "";

          const resolvedModel = await resolveSwarmModel(swarmModel);
          const useLcm = swarmLcmPreset !== undefined ? Boolean(swarmLcmPreset) : Boolean(settings.defaults?.swarmLcmPreset);
          const swPayload = {
            images: 1,
            prompt: avatarPromptUsed + loraStr,
            negativeprompt: activeAgent.negativePrompt || "worst quality, low quality, blurry, watermark, text, bad anatomy",
            model: resolvedModel,
            width: 832,
            height: 1216,
            steps: useLcm ? LCM_PRESET_DEFAULTS.steps : 20,
            cfgscale: useLcm ? LCM_PRESET_DEFAULTS.cfgScale : 5.5,
            seed: -1,
            donotsave: false,
          };
          if (useLcm) {
            const { loras: availLoras } = await getSwarmAssets(false);
            applyLcmPresetToSwarmPayload(swPayload, { lcmPreset: true }, availLoras);
          }
          const swRes = await callSwarm("GenerateText2Image", swPayload);
          const rel = swRes.images?.[0];
          if (rel) {
            const imgUrl = `${SWARM_URL}/${String(rel).replace(/^\/+/, "").split("/").map(encodeURIComponent).join("/")}`;
            const imgRes = await fetch(imgUrl);
            const buf = Buffer.from(await imgRes.arrayBuffer());
            avatarBase64 = buf.toString("base64");
          }
        } catch (err) {
          avatarError = err.message || String(err);
        }
      }

      return sendJson(res, 200, { generated, avatarBase64, avatarPromptUsed, avatarError });
    }

    // === SWARMUI ===
    if (path === "/api/swarmui/assets" && req.method === "GET") {
      const refresh = urlObj.searchParams.get("refresh") === "1";
      const { models, loras } = await getSwarmAssets(refresh);
      return sendJson(res, 200, { models, loras, swarmDir: SWARM_DIR });
    }

    if (path === "/api/swarmui/generate" && req.method === "POST") {
      const body = await readBody(req);
      const lcmPreset = Boolean(body.lcmPreset);
      const width = Math.max(256, Math.min(2048, Number(body.width || 832)));
      const height = Math.max(256, Math.min(2048, Number(body.height || 1216)));
      const steps = Math.max(1, Math.min(100, Number(body.steps || (lcmPreset ? LCM_PRESET_DEFAULTS.steps : 20))));
      const cfgScale = Math.max(1, Math.min(30, Number(body.cfgScale || (lcmPreset ? LCM_PRESET_DEFAULTS.cfgScale : 5.5))));
      const negativePrompt = body.negativePrompt || "worst quality, low quality, blurry, watermark, text";
      const resolvedModel = await resolveSwarmModel(body.model);
      if (!resolvedModel) {
        return sendJson(res, 400, { error: "Nenhum modelo SwarmUI encontrado. Defina um modelo padrão em Configurações → SwarmUI." });
      }
      const swPayload = {
        images: 1,
        prompt: String(body.prompt || ""),
        negativeprompt: negativePrompt,
        model: resolvedModel,
        width,
        height,
        steps,
        cfgscale: cfgScale,
        seed: -1,
        donotsave: false,
      };
      const availLoras = lcmPreset ? (await getSwarmAssets(false)).loras : [];
      const lcmMeta = applyLcmPresetToSwarmPayload(swPayload, body, availLoras);
      const result = await callSwarm("GenerateText2Image", swPayload);
      const rel = result.images?.[0];
      if (!rel) throw new Error("SwarmUI não retornou imagem.");
      const imgUrl = `${SWARM_URL}/${String(rel).replace(/^\/+/, "").split("/").map(encodeURIComponent).join("/")}`;
      const imgRes = await fetch(imgUrl);
      const buf = Buffer.from(await imgRes.arrayBuffer());
      const fname = `swarm-${Date.now()}.png`;
      await writeFile(join(MEDIA_DIR, fname), buf);

      // Persist full generation metadata (up to 5 LoRAs + aspect + LCM preset settings) for click-to-inspect & edit modal
      const meta = {
        prompt: body.cleanPrompt || String(body.prompt || "").replace(/<lora:[^>]+>/gi, "").trim(),
        fullPrompt: swPayload.prompt,
        negativePrompt,
        model: resolvedModel,
        loras: Array.isArray(body.loras) ? body.loras.slice(0, 5) : [],
        width,
        height,
        baseSize: body.baseSize || null,
        aspectMode: body.aspectMode || null,
        steps,
        cfgScale,
        ...lcmMeta,
        createdAt: Date.now(),
      };
      await writeFile(join(MEDIA_DIR, `${fname}.json`), JSON.stringify(meta, null, 2), "utf-8");
      return sendJson(res, 200, { url: `/media/${fname}`, originalUrl: imgUrl, meta });
    }

    if (path.startsWith("/api/media-meta/") && req.method === "GET") {
      const fname = path.slice("/api/media-meta/".length).replace(/[^a-zA-Z0-9._-]/g, "");
      try {
        const meta = JSON.parse(await readFile(join(MEDIA_DIR, `${fname}.json`), "utf-8"));
        return sendJson(res, 200, { ok: true, meta });
      } catch {
        return sendJson(res, 200, { ok: false, meta: null });
      }
    }

    // === UNFILTERED SEARCH ===
    if (path === "/api/search/web" && req.method === "POST") {
      const { query, limit } = await readBody(req);
      return sendJson(res, 200, { results: await searchWebUnfiltered(query, limit || 5) });
    }

    if (path === "/api/search/images" && req.method === "POST") {
      const { query, limit } = await readBody(req);
      const found = await searchBingImagesUnfiltered(query, limit || 4);
      const saved = [];
      for (const item of found) {
        try {
          const r = await fetch(item.src, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(8000) });
          if (!r.ok) continue;
          const buf = Buffer.from(await r.arrayBuffer());
          if (buf.length < 512) continue;
          const ct = r.headers.get("content-type") || "";
          const ext = ct.includes("png") ? "png" : ct.includes("webp") ? "webp" : "jpg";
          const fname = `web-${Date.now()}-${Math.floor(Math.random() * 9999)}.${ext}`;
          await writeFile(join(MEDIA_DIR, fname), buf);
          saved.push({ url: `/media/${fname}`, alt: item.alt });
        } catch {}
      }
      return sendJson(res, 200, { images: saved });
    }

    // === LOCAL UNFILTERED BIDIRECTIONAL RP TRANSLATOR ===
    if (path === "/api/translate" && req.method === "POST") {
      const { text, targetLang = "Portuguese (Brazil)", sourceHint = "", model } = await readBody(req);
      const rawText = String(text || "").trim();
      if (!rawText) return sendJson(res, 200, { translated: "" });

      // Preserve markdown images untouched
      const imgs = [];
      const shielded = rawText.replace(/!\[[^\]]*\]\([^)]+\)/g, (m) => {
        const idx = imgs.length;
        imgs.push(m);
        return `[[IMG_${idx}]]`;
      });

      const translatedRaw = await callLmsCompletion(
        model,
        [
          {
            role: "system",
            content:
              `You are an uncensored, faithful literary roleplay translator.\n` +
              `Translate the text into ${targetLang}${sourceHint ? ` (from ${sourceHint})` : ""}.\n` +
              `STRICT RULES:\n` +
              `1. Preserve ALL roleplay formatting exactly: *actions/narration* in asterisks and "spoken dialogue" in quotes, paragraph breaks, and any [[IMG_N]] tokens untouched.\n` +
              `2. Preserve exact tone, emotion, slang, character voice, and explicit/NSFW content without censoring or softening.\n` +
              `3. Output ONLY the translated text. No explanations, no notes, no quotes wrapping the whole output, no <think> tags.`,
          },
          { role: "user", content: shielded },
        ],
        Math.min(4096, Math.max(512, Math.ceil(shielded.length * 0.9))),
        0.2
      );

      let out = translatedRaw
        .replace(/<think>[\s\S]*?<\/think>/gi, "")
        .trim();
      imgs.forEach((im, idx) => {
        out = out.replace(new RegExp(`\\[\\[IMG_${idx}\\]\\]`, "g"), im);
      });
      return sendJson(res, 200, { translated: out || rawText });
    }

    // === CHAT STREAM ===
    if (path === "/api/chat" && req.method === "POST") {
      const body = await readBody(req);
      const upstream = await fetch(`${LMS_URL}/v1/chat/completions`, {
        method: "POST",
        headers: llmHeaders(),
        body: JSON.stringify({ ...body, stream: true }),
      });
      res.writeHead(upstream.status, {
        "Content-Type": upstream.headers.get("content-type") || "text/event-stream",
        "Cache-Control": "no-cache",
        "Access-Control-Allow-Origin": "*",
      });
      if (upstream.body) {
        for await (const chunk of upstream.body) res.write(chunk);
      }
      return res.end();
    }

    if (path === "/api/proxy-media" && req.method === "GET") {
      const target = (urlObj.searchParams.get("url") || "").trim();
      if (!/^https?:\/\//i.test(target)) return sendJson(res, 400, { error: "URL inválida." });
      let parsed;
      try { parsed = new URL(target); } catch { return sendJson(res, 400, { error: "URL inválida." }); }
      if (/^(localhost|127\.|10\.|192\.168\.|169\.254\.|0\.|\[::1\])/i.test(parsed.hostname)) {
        return sendJson(res, 403, { error: "Host local bloqueado." });
      }
      const r = await fetch(target, {
        headers: { "User-Agent": UA, Accept: "image/*,video/*,*/*;q=0.8" },
        redirect: "follow",
        signal: AbortSignal.timeout(15_000),
      });
      const ct = (r.headers.get("content-type") || "").toLowerCase();
      if (!r.ok || (!ct.startsWith("image/") && !ct.startsWith("video/"))) {
        res.writeHead(404);
        return res.end("Media not found");
      }
      const buf = Buffer.from(await r.arrayBuffer());
      res.writeHead(200, {
        "Content-Type": ct,
        "Cache-Control": "public, max-age=3600",
      });
      return res.end(buf);
    }

    // === STATIC ASSETS ===
    if (path.startsWith("/avatars/")) {
      const fname = path.slice("/avatars/".length).replace(/[^a-zA-Z0-9._-]/g, "");
      const data = await readFile(join(AVATARS_DIR, fname));
      res.writeHead(200, { "Content-Type": MIME[extname(fname)] || "image/png" });
      return res.end(data);
    }

    if (path.startsWith("/persona-avatars/")) {
      const fname = path.slice("/persona-avatars/".length).replace(/[^a-zA-Z0-9._-]/g, "");
      const data = await readFile(join(PERSONA_AVATARS_DIR, fname));
      res.writeHead(200, { "Content-Type": MIME[extname(fname)] || "image/png" });
      return res.end(data);
    }

    if (path.startsWith("/media/")) {
      const fname = path.slice("/media/".length).replace(/[^a-zA-Z0-9._-]/g, "");
      const data = await readFile(join(MEDIA_DIR, fname));
      res.writeHead(200, { "Content-Type": MIME[extname(fname)] || "image/png" });
      return res.end(data);
    }

    const filePath = resolve(PUBLIC_DIR, path === "/" ? "index.html" : path.replace(/^\/+/, ""));
    if (!filePath.startsWith(PUBLIC_DIR)) {
      res.writeHead(403);
      return res.end("Forbidden");
    }
    const data = await readFile(filePath);
    const ext = extname(filePath).toLowerCase();
    const headers = { "Content-Type": MIME[ext] || "application/octet-stream" };
    if (ext === ".html" || ext === ".js" || ext === ".css") {
      headers["Cache-Control"] = "no-cache, no-store, must-revalidate";
    }
    res.writeHead(200, headers);
    return res.end(data);
  } catch (err) {
    if (err.code === "ENOENT") {
      res.writeHead(404);
      return res.end("Not found");
    }
    return sendJson(res, 500, { error: err.message || String(err) });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`Local Tavern v1.0 rodando em http://127.0.0.1:${PORT} (rede: http://${HOST}:${PORT})`);
});
