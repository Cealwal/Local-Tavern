const state = {
  characters: [],
  personas: [],
  models: [],
  swarmModels: [],
  swarmLoras: [],
  activeChar: null,
  branches: [], // [{ id, name, messages: [{role, swipes, idx}], memorySummary: "", lastSummarizedCount: 0 }]
  activeBranchId: null,
  streaming: false,
  studioBotId: null,
  studioAvatarBase64: null,
  studioGreetings: [],
  studioLore: [],
  studioExtensions: {},
  personaStudioId: null,
  personaAvatarBase64: null,
  imageAgentProfiles: [],
  activeImageAgentId: null,
  selectedTagFilters: new Set(),
  bulkMode: false,
  selectedCharIds: new Set(),
  selectedPersonaIds: new Set(),
  bsAiMode: "original",
  bsAiResearch: null,
  psAiMode: "original",
  psAiResearch: null,
  expandedHubBotId: null,
  galleryMode: "bots",
  studioTab: "bot",
  chatsBulkMode: false,
  selectedChatBotIds: new Set(),
  lastHubCharIds: [],
  rpModePrompts: null,
};

const DEFAULT_RP_MODE_PROMPTS = {
  story:
    "Modo Focado na História: Aja estritamente como {{char}}, os demais personagens/NPCs presentes na cena (principais, secundários, aliados e oponentes) e o mundo/eventos ao redor. NUNCA fale, aja, pense, decida ou narre pelo usuário/persona ({{user}}). Deixe todas as falas, ações e reações de {{user}} exclusivamente para o usuário.",
  free:
    "Modo Livre: Você tem total liberdade criativa para atuar como narrador, {{char}}, NPCs, eventos do mundo e — quando fluir naturalmente para a narrativa — narrar ações, reações ou falas envolvendo {{user}} livremente.",
  custom: "",
};

function getRpModePrompt(mode) {
  const m = mode || $("llmRpModeSelect")?.value || "story";
  const map = state.rpModePrompts || DEFAULT_RP_MODE_PROMPTS;
  if (typeof map[m] === "string" && map[m].trim()) return map[m].trim();
  return DEFAULT_RP_MODE_PROMPTS[m] || "";
}

const $ = (id) => document.getElementById(id);
const approxTokens = (text) => Math.ceil(String(text || "").length / 3.8);

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function activeBranch() {
  return state.branches.find((b) => b.id === state.activeBranchId) || state.branches[0] || null;
}

function applyMacros(text, charObj = state.activeChar) {
  const charName = charObj?.name || "Character";
  const p = state.personas.find((x) => x.id === $("personaSelect").value);
  const userName = p?.name || "User";
  const now = new Date();
  let out = String(text || "")
    .replace(/\{\{char\}\}/gi, charName)
    .replace(/\{\{user\}\}/gi, userName)
    .replace(/\{\{time\}\}/gi, now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }))
    .replace(/\{\{date\}\}/gi, now.toLocaleDateString())
    .replace(/\{\{weekday\}\}/gi, now.toLocaleDateString(undefined, { weekday: "long" }));

  out = out.replace(/\{\{random:([^}]+)\}\}/gi, (_, list) => {
    const opts = list.split(",").map((s) => s.trim()).filter(Boolean);
    return opts.length ? opts[Math.floor(Math.random() * opts.length)] : "";
  });
  out = out.replace(/\{\{roll:(\d*)d(\d+)\}\}/gi, (_, cnt, sides) => {
    const n = Math.max(1, Math.min(20, Number(cnt || 1)));
    const s = Math.max(2, Number(sides || 20));
    let sum = 0;
    for (let i = 0; i < n; i++) sum += 1 + Math.floor(Math.random() * s);
    return String(sum);
  });
  return out;
}

function applyRegexScripts(text, charObj = state.activeChar) {
  if (!$("optRegex")?.checked) return text;
  const scripts = charObj?.extensions?.regex_scripts;
  if (!Array.isArray(scripts) || scripts.length === 0) return text;
  let out = text;
  for (const s of scripts) {
    if (s.disabled || !s.findRegex) continue;
    try {
      const m = String(s.findRegex).match(/^\/([\s\S]+)\/([gimsuy]*)$/);
      const rx = m ? new RegExp(m[1], m[2] || "g") : new RegExp(s.findRegex, "g");
      out = out.replace(rx, s.replaceString ?? "");
    } catch {}
  }
  return out;
}

function isSafeMediaUrl(url) {
  const u = String(url || "").trim();
  return /^https?:\/\/[^\s"'<>]+$/i.test(u) || /^\/(?:media|avatars|persona-avatars|assets)\/[^\s"'<>]+$/i.test(u);
}

function buildSafeVideoHtml(src, attrsStr = "") {
  const wMatch = String(attrsStr || "").match(/\bwidth\s*=\s*["']?(\d{2,4}(?:px|%)?)["']?/i);
  const wStyle = wMatch ? ` style="width:${/^\d+$/.test(wMatch[1]) ? `${wMatch[1]}px` : wMatch[1]};"` : "";
  return `<video src="${escapeHtml(src)}" referrerpolicy="no-referrer" autoplay loop muted playsinline controls preload="metadata"${wStyle}></video>`;
}

function buildSafeImgHtml(src, alt = "", attrsStr = "") {
  const wMatch = String(attrsStr || "").match(/\bwidth\s*=\s*["']?(\d{2,4}(?:px|%)?)["']?/i);
  const wStyle = wMatch ? ` style="width:${/^\d+$/.test(wMatch[1]) ? `${wMatch[1]}px` : wMatch[1]};"` : "";
  return `<img src="${escapeHtml(src)}" data-orig-src="${escapeHtml(src)}" alt="${escapeHtml(alt)}" referrerpolicy="no-referrer" loading="lazy"${wStyle} />`;
}

function renderMarkdown(raw) {
  let processed = applyRegexScripts(raw || "");
  const mediaPlaceholders = [];
  const stashMedia = (htmlSnippet) => {
    const token = `@@LT_MEDIA_${mediaPlaceholders.length}@@`;
    mediaPlaceholders.push(htmlSnippet);
    return token;
  };

  // 1) Safe <video ...>...</video> (supports src on <video> or inner <source src="...">)
  processed = processed.replace(/<video\b([^>]*)>([\s\S]*?)<\/video>/gi, (full, attrs, inner) => {
    const srcMatch =
      attrs.match(/\bsrc\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s>]+))/i) ||
      inner.match(/<source\b[^>]*\bsrc\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s>]+))/i);
    const src = srcMatch ? (srcMatch[1] || srcMatch[2] || srcMatch[3] || "").trim() : "";
    if (!isSafeMediaUrl(src)) return full;
    return stashMedia(buildSafeVideoHtml(src, attrs));
  });

  // 2) Self-closing <video src="..." />
  processed = processed.replace(/<video\b([^>]*?)\/?>/gi, (full, attrs) => {
    const srcMatch = attrs.match(/\bsrc\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s>]+))/i);
    const src = srcMatch ? (srcMatch[1] || srcMatch[2] || srcMatch[3] || "").trim() : "";
    if (!isSafeMediaUrl(src)) return full;
    return stashMedia(buildSafeVideoHtml(src, attrs));
  });

  // 3) Safe <img src="..." ...>
  processed = processed.replace(/<img\b([^>]*?)\/?>/gi, (full, attrs) => {
    const srcMatch = attrs.match(/\bsrc\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s>]+))/i);
    const src = srcMatch ? (srcMatch[1] || srcMatch[2] || srcMatch[3] || "").trim() : "";
    if (!isSafeMediaUrl(src)) return full;
    const altMatch = attrs.match(/\balt\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
    const alt = altMatch ? (altMatch[1] || altMatch[2] || "") : "";
    return stashMedia(buildSafeImgHtml(src, alt, attrs));
  });

  // 4) Markdown ![alt](url) or ![alt](url "title") — stashed BEFORE escapeHtml so &/*/" never break URLs
  processed = processed.replace(/!\[([^\]]*)\]\(\s*<?([^)\s>]+)>?(?:\s+["'][^"']*["'])?\s*\)/g, (full, alt, url) => {
    const cleanUrl = url.trim();
    if (!isSafeMediaUrl(cleanUrl)) return full;
    if (/\.(?:mp4|webm|ogg|mov)(?:\?|$)/i.test(cleanUrl)) {
      return stashMedia(buildSafeVideoHtml(cleanUrl));
    }
    return stashMedia(buildSafeImgHtml(cleanUrl, alt));
  });

  let html = escapeHtml(processed);
  html = html.replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
  html = html.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  html = html.replace(/\*([^*\n]+)\*/g, "<em>$1</em>");
  html = html.replace(/&quot;([^&\n]+?)&quot;/g, '<span class="dialogue">"$1"</span>');
  html = html.replace(/\n/g, "<br>");

  mediaPlaceholders.forEach((snippet, idx) => {
    html = html.replace(`@@LT_MEDIA_${idx}@@`, snippet);
  });
  return html;
}

function switchStudioTab(tab = "bot") {
  state.studioTab = tab === "persona" ? "persona" : "bot";
  $("studioModeTabs")?.querySelectorAll("[data-studio-tab]").forEach((b) => {
    b.classList.toggle("active", b.dataset.studioTab === state.studioTab);
  });
  $("studio-pane-bot")?.classList.toggle("active", state.studioTab === "bot");
  $("studio-pane-persona")?.classList.toggle("active", state.studioTab === "persona");
}

function switchView(name) {
  let target = name;
  if (name === "bot-studio") {
    target = "studio";
    switchStudioTab("bot");
  } else if (name === "persona-studio") {
    target = "studio";
    switchStudioTab("persona");
  }
  document.querySelectorAll(".view").forEach((v) => v.classList.remove("active"));
  document.querySelectorAll(".nav-btn, .mob-nav-btn").forEach((b) => b.classList.remove("active"));
  $(`view-${target}`)?.classList.add("active");
  document.querySelectorAll(`.nav-btn[data-view="${target}"], .mob-nav-btn[data-view="${target}"]`).forEach((b) => b.classList.add("active"));
  if ($("toggleDrawerBtn")) $("toggleDrawerBtn").style.display = target === "chat" ? "inline-flex" : "none";
  if (target === "chat") refreshChatsHub();
}

// === BRANCHES & PERSISTENCE ===
function makeInitialMessages(char) {
  const greetings = [];
  if (char.first_mes?.trim()) greetings.push(applyMacros(char.first_mes, char));
  if (Array.isArray(char.alternate_greetings)) {
    for (const g of char.alternate_greetings) {
      if (g?.trim()) greetings.push(applyMacros(g, char));
    }
  }
  return greetings.length ? [{ role: "assistant", swipes: greetings, idx: 0 }] : [];
}

function saveBranches() {
  if (!state.activeChar) return;
  const charId = state.activeChar.id;
  const now = Date.now();
  state.activeChar.lastChatAt = now;
  const cInList = state.characters.find((x) => x.id === charId);
  if (cInList) cInList.lastChatAt = now;
  // Save to disk (no 5MB localStorage limit — supports 1,500+ messages!)
  fetch(`/api/chats/${charId}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ branches: state.branches }),
  }).catch(() => {});
  // Keep lightweight localStorage mirror only when under ~2MB
  try {
    const raw = JSON.stringify(state.branches);
    if (raw.length < 2_000_000) localStorage.setItem(`ct_branches_${charId}`, raw);
  } catch {}
}

async function loadBranches(char) {
  try {
    const res = await fetch(`/api/chats/${char.id}`);
    if (res.ok) {
      const d = await res.json();
      if (Array.isArray(d.branches) && d.branches.length > 0) return d.branches;
    }
  } catch {}
  try {
    const raw = localStorage.getItem(`ct_branches_${char.id}`);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
    const legacy = localStorage.getItem(`ct_chat_${char.id}`);
    if (legacy) {
      const msgs = JSON.parse(legacy);
      if (Array.isArray(msgs) && msgs.length > 0) {
        return [{ id: "main", name: "Chat Principal", messages: msgs, memorySummary: "", coreFacts: [], chapters: [], lastSummarizedCount: 0 }];
      }
    }
  } catch {}
  return [
    {
      id: "main",
      name: "Chat Principal",
      messages: makeInitialMessages(char),
      memorySummary: "",
      coreFacts: [],
      chapters: [],
      lastSummarizedCount: 0,
    },
  ];
}

function renderBranchSelector() {
  const sel = $("branchSelect");
  sel.innerHTML = state.branches
    .map((b) => `<option value="${b.id}" ${b.id === state.activeBranchId ? "selected" : ""}>${escapeHtml(b.name)} (${b.messages.length})</option>`)
    .join("");
}

function updateMemoryUI() {
  const b = activeBranch();
  const interval = Math.max(5, Number($("memoryIntervalInput").value || 25));
  if (!b) return;
  b.chapters = Array.isArray(b.chapters) ? b.chapters : [];
  b.coreFacts = Array.isArray(b.coreFacts) ? b.coreFacts : [];
  const sinceLast = Math.max(0, b.messages.length - (b.lastSummarizedCount || 0));
  $("memoryPill").textContent = `Cap ${b.chapters.length} • ${sinceLast}/${interval}`;
  $("memorySummaryBox").value = b.memorySummary || "";
  if ($("coreFactsBox")) $("coreFactsBox").value = b.coreFacts.join("\n");
  if ($("chaptersCountSummary")) $("chaptersCountSummary").textContent = `Capítulos Episódicos (${b.chapters.length})`;
  if ($("chaptersListBox")) {
    $("chaptersListBox").innerHTML = b.chapters.length
      ? b.chapters
          .slice()
          .reverse()
          .map(
            (ch) => `<div class="lore-item" style="padding:7px;">
              <strong style="color:var(--accent);font-size:11.5px;">Cap ${ch.number} (${escapeHtml(ch.range || "")}): ${escapeHtml(ch.title)}</strong>
              <div style="font-size:11px;color:var(--text-muted);">${escapeHtml(ch.summary)}</div>
              ${ch.keywords?.length ? `<div style="font-size:10px;color:#7f8ab8;">Tags: ${escapeHtml(ch.keywords.join(", "))}</div>` : ""}
            </div>`
          )
          .join("")
      : `<div style="font-size:11px;">Nenhum capítulo fechado ainda.</div>`;
  }
  const remaining = Math.max(0, interval - sinceLast);
  $("memoryInfoText").textContent = `${b.chapters.length} cap(s) + ${b.coreFacts.length} fato(s) permanente(s). Próximo capítulo em ${remaining} msg(s).`;
}

function updateBackground() {
  const bg = $("chatBg");
  const custom = $("bgUrlInput").value.trim();
  const url = custom || (state.activeChar?.avatarFile ? `/avatars/${state.activeChar.avatarFile}` : "");
  bg.style.backgroundImage = url ? `url("${url}")` : "none";
  bg.style.filter = `blur(${$("bgBlurRange").value}px)`;
  bg.style.opacity = $("bgOpacityRange").value;
}

function sortGalleryItems(list) {
  const mode = $("gallerySortSelect")?.value || "newest";
  const arr = [...list];
  if (mode === "newest") return arr.sort((a, b) => (b.addedAt || 0) - (a.addedAt || 0));
  if (mode === "oldest") return arr.sort((a, b) => (a.addedAt || 0) - (b.addedAt || 0));
  if (mode === "modified") return arr.sort((a, b) => (b.modifiedAt || 0) - (a.modifiedAt || 0));
  if (mode === "recent_chat") {
    return arr.sort((a, b) => (b.lastChatAt || 0) - (a.lastChatAt || 0) || (b.addedAt || 0) - (a.addedAt || 0));
  }
  return arr.sort((a, b) => (a.name || "").localeCompare(b.name || ""));
}

// === GALLERY + TAG FILTERS + 1-BY-1 / MULTI / ALL DELETE ===
function getFilteredCharacters() {
  const q = $("gallerySearch").value.trim().toLowerCase();
  const matched = state.characters.filter((c) => {
    const matchText =
      !q ||
      c.name.toLowerCase().includes(q) ||
      (c.description || "").toLowerCase().includes(q) ||
      (c.creator || "").toLowerCase().includes(q) ||
      (c.tags || []).some((t) => t.toLowerCase().includes(q));
    if (!matchText) return false;
    if (state.selectedTagFilters.size > 0) {
      const cTags = new Set((c.tags || []).map((t) => t.toLowerCase()));
      for (const reqTag of state.selectedTagFilters) {
        if (!cTags.has(reqTag)) return false;
      }
    }
    return true;
  });
  return sortGalleryItems(matched);
}

function getFilteredPersonas() {
  const q = $("gallerySearch").value.trim().toLowerCase();
  const matched = state.personas.filter((p) => {
    const matchText =
      !q ||
      (p.name || "").toLowerCase().includes(q) ||
      (p.title || "").toLowerCase().includes(q) ||
      (p.description || "").toLowerCase().includes(q) ||
      (p.tags || []).some((t) => t.toLowerCase().includes(q));
    if (!matchText) return false;
    if (state.selectedTagFilters.size > 0) {
      const pTags = new Set((p.tags || []).map((t) => t.toLowerCase()));
      for (const reqTag of state.selectedTagFilters) {
        if (!pTags.has(reqTag)) return false;
      }
    }
    return true;
  });
  return sortGalleryItems(matched);
}

function renderTagFilters() {
  const bar = $("tagFilterBar");
  if (!bar) return;
  const sourceList = state.galleryMode === "personas" ? state.personas : state.characters;
  const counts = new Map();
  for (const item of sourceList) {
    for (const t of item.tags || []) {
      const key = String(t).trim().toLowerCase();
      if (key) counts.set(key, (counts.get(key) || 0) + 1);
    }
  }
  const sorted = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 28);
  if (sorted.length === 0) {
    bar.style.display = "none";
    return;
  }
  bar.style.display = "flex";
  bar.innerHTML =
    `<span style="font-size:11.5px;color:var(--text-muted);font-weight:600;">Tags (${state.galleryMode === "personas" ? "Personas" : "Bots"}):</span>` +
    sorted
      .map(
        ([tag, cnt]) =>
          `<button type="button" class="filter-chip ${state.selectedTagFilters.has(tag) ? "active" : ""}" data-filter-tag="${escapeHtml(tag)}">${escapeHtml(tag)} (${cnt})</button>`
      )
      .join("") +
    (state.selectedTagFilters.size > 0
      ? `<button type="button" class="btn btn-sm" id="clearTagFiltersBtn">Limpar filtros</button>`
      : "");

  bar.querySelectorAll("[data-filter-tag]").forEach((btn) =>
    btn.addEventListener("click", () => {
      const t = btn.dataset.filterTag;
      if (state.selectedTagFilters.has(t)) state.selectedTagFilters.delete(t);
      else state.selectedTagFilters.add(t);
      renderTagFilters();
      renderGallery();
    })
  );
  $("clearTagFiltersBtn")?.addEventListener("click", () => {
    state.selectedTagFilters.clear();
    renderTagFilters();
    renderGallery();
  });
}

function updateBulkBarUI() {
  const isPersonas = state.galleryMode === "personas";
  const count = isPersonas ? state.selectedPersonaIds.size : state.selectedCharIds.size;
  if ($("bulkCountLabel")) $("bulkCountLabel").textContent = `${count} selecionado(s)`;
  if ($("bulkDelChatsWrap")) $("bulkDelChatsWrap").style.display = isPersonas ? "none" : "inline-flex";
  if ($("bulkBotActionsWrap")) $("bulkBotActionsWrap").style.display = isPersonas ? "none" : "inline-flex";
  if ($("bulkExportPersonasBtn")) $("bulkExportPersonasBtn").style.display = isPersonas ? "inline-flex" : "none";
}

function renderGallery() {
  if ($("galTabBotsBtn")) $("galTabBotsBtn").textContent = `🤖 Bots (${state.characters.length})`;
  if ($("galTabPersonasBtn")) $("galTabPersonasBtn").textContent = `👤 Personas (${state.personas.length})`;
  const isPersonas = state.galleryMode === "personas";
  if ($("toggleBulkBtn")) $("toggleBulkBtn").style.display = "inline-flex";
  if ($("bulkBar")) $("bulkBar").classList.toggle("open", state.bulkMode);

  renderTagFilters();
  const grid = $("cardsGrid");
  updateBulkBarUI();

  if (isPersonas) {
    const filteredP = getFilteredPersonas();
    if (filteredP.length === 0) {
      grid.innerHTML = `<div style="color:var(--text-muted);grid-column:1/-1;text-align:center;padding:40px;">Nenhuma persona encontrada com esses filtros. Crie no Studio (Persona) ou importe um bot como Persona no BotBooru!</div>`;
      return;
    }
    const activePersonaId = $("personaSelect")?.value || "";
    grid.innerHTML = filteredP
      .map((p) => {
        const isActive = activePersonaId === p.id;
        const isSel = state.selectedPersonaIds.has(p.id);
        return `
        <div class="char-card ${isSel || (!state.bulkMode && isActive) ? "selected" : ""}">
          ${state.bulkMode ? `<input type="checkbox" class="card-select-cb" data-sel-pid="${p.id}" ${isSel ? "checked" : ""} />` : ""}
          <button type="button" class="card-del-icon" title="Excluir persona" data-del-persona="${p.id}" data-del-pname="${escapeHtml(p.name)}">🗑</button>
          <div class="char-thumb" data-persona-card-click="${p.id}">
            ${p.avatar ? `<img src="/persona-avatars/${p.avatar}" alt="${escapeHtml(p.name)}" />` : `<div class="char-initial">${escapeHtml((p.name || "?")[0].toUpperCase())}</div>`}
          </div>
          <div class="char-body">
            <div class="char-name" data-persona-card-click="${p.id}">${escapeHtml(p.name)} ${isActive ? '<span style="font-size:10px;color:var(--ok);">● Ativa</span>' : ""}</div>
            ${p.title ? `<div style="font-size:11px;color:var(--accent-light);font-weight:600;">${escapeHtml(p.title)}</div>` : ""}
            <div class="char-desc">${escapeHtml(p.description || "Sem descrição.")}</div>
            <div class="char-tags">
              ${(p.tags || []).slice(0, 5).map((t) => `<span class="tag">${escapeHtml(t)}</span>`).join("")}
            </div>
            <div class="card-footer">
              <button class="btn btn-sm btn-primary" data-use-persona="${p.id}">${isActive ? "✓ Ativa no Chat" : "Usar no Chat"}</button>
              <button class="btn btn-sm" data-edit-persona="${p.id}">Studio</button>
              <button class="btn btn-sm" data-exp-persona="${p.id}">JSON</button>
            </div>
          </div>
        </div>`;
      })
      .join("");

    grid.querySelectorAll("[data-persona-card-click]").forEach((el) =>
      el.addEventListener("click", () => {
        const pid = el.dataset.personaCardClick;
        if (state.bulkMode) {
          if (state.selectedPersonaIds.has(pid)) state.selectedPersonaIds.delete(pid);
          else state.selectedPersonaIds.add(pid);
          renderGallery();
        } else {
          loadPersonaIntoStudio(pid);
          switchView("persona-studio");
        }
      })
    );
    grid.querySelectorAll("[data-sel-pid]").forEach((cb) =>
      cb.addEventListener("change", () => {
        if (cb.checked) state.selectedPersonaIds.add(cb.dataset.selPid);
        else state.selectedPersonaIds.delete(cb.dataset.selPid);
        updateBulkBarUI();
        cb.closest(".char-card")?.classList.toggle("selected", cb.checked);
      })
    );

    grid.querySelectorAll("[data-use-persona]").forEach((btn) =>
      btn.addEventListener("click", () => {
        const pid = btn.dataset.usePersona;
        if ($("personaSelect")) $("personaSelect").value = pid;
        const b = activeBranch();
        if (b && state.activeChar) {
          b.personaId = pid;
          saveBranches();
        }
        renderGallery();
        if (state.activeChar) {
          renderMessages();
          switchView("chat");
        } else {
          const p = state.personas.find((x) => x.id === pid);
          alert(`Persona "${p?.name || ""}" ativada! Agora escolha um bot para conversar.`);
        }
      })
    );
    grid.querySelectorAll("[data-edit-persona]").forEach((el) =>
      el.addEventListener("click", () => {
        loadPersonaIntoStudio(el.dataset.editPersona);
        switchView("persona-studio");
      })
    );
    grid.querySelectorAll("[data-exp-persona]").forEach((btn) =>
      btn.addEventListener("click", () => {
        const p = state.personas.find((x) => x.id === btn.dataset.expPersona);
        if (!p) return;
        const blob = new Blob([JSON.stringify(p, null, 2)], { type: "application/json" });
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = `${p.name}.json`;
        a.click();
      })
    );
    grid.querySelectorAll("[data-del-persona]").forEach((btn) =>
      btn.addEventListener("click", async (e) => {
        e.stopPropagation();
        const id = btn.dataset.delPersona;
        const name = btn.dataset.delPname;
        if (!confirm(`Excluir a persona "${name}" permanentemente?`)) return;
        await fetch(`/api/personas/${encodeURIComponent(id)}`, { method: "DELETE" });
        if (state.personaStudioId === id) clearPersonaStudio();
        await refreshData();
      })
    );
    return;
  }

  const filtered = getFilteredCharacters();
  updateBulkBarUI();

  if (filtered.length === 0) {
    grid.innerHTML = `<div style="color:var(--text-muted);grid-column:1/-1;text-align:center;padding:40px;">Nenhum personagem encontrado com esses filtros. Importe .PNG/.JSON, crie no Bot Studio ou baixe no BotBooru!</div>`;
    return;
  }
  grid.innerHTML = filtered
    .map((c) => {
      const isSel = state.selectedCharIds.has(c.id);
      return `
      <div class="char-card ${isSel ? "selected" : ""}">
        ${state.bulkMode ? `<input type="checkbox" class="card-select-cb" data-sel-id="${c.id}" ${isSel ? "checked" : ""} />` : ""}
        <button type="button" class="card-del-icon" title="Excluir personagem" data-del-one="${c.id}" data-del-name="${escapeHtml(c.name)}">🗑</button>
        <div class="char-thumb" data-open="${c.id}">
          ${c.avatarFile ? `<img src="/avatars/${c.avatarFile}" alt="${escapeHtml(c.name)}" />` : `<div class="char-initial">${escapeHtml((c.name || "?")[0].toUpperCase())}</div>`}
        </div>
        <div class="char-body">
          <div class="char-name" data-open="${c.id}">${escapeHtml(c.name)}</div>
          <div class="char-desc">${escapeHtml(c.description || c.scenario || "Sem descrição.")}</div>
          <div class="char-tags">
            ${(c.tags || []).slice(0, 4).map((t) => `<span class="tag">${escapeHtml(t)}</span>`).join("")}
          </div>
          <div class="card-footer">
            <button class="btn btn-sm btn-primary" style="flex:1;" data-open="${c.id}">Conversar</button>
            <button class="btn btn-sm" data-edit="${c.id}">Studio</button>
            <button class="btn btn-sm" title="Bot Updater (atualizar imagem ou bot inteiro)" data-update-bot="${c.id}">🔄</button>
            <a class="btn btn-sm" href="/api/characters/${c.id}/export/png" download style="text-decoration:none;">PNG</a>
          </div>
        </div>
      </div>`;
    })
    .join("");

    grid.querySelectorAll("[data-open]").forEach((el) =>
      el.addEventListener("click", () => {
        if (state.bulkMode) {
          const id = el.dataset.open;
          if (state.selectedCharIds.has(id)) state.selectedCharIds.delete(id);
          else state.selectedCharIds.add(id);
          renderGallery();
        } else {
          openBotWithPersonaPicker(el.dataset.open);
        }
      })
    );
  grid.querySelectorAll("[data-sel-id]").forEach((cb) =>
    cb.addEventListener("change", () => {
      if (cb.checked) state.selectedCharIds.add(cb.dataset.selId);
      else state.selectedCharIds.delete(cb.dataset.selId);
      updateBulkBarUI();
      cb.closest(".char-card")?.classList.toggle("selected", cb.checked);
    })
  );
  grid.querySelectorAll("[data-del-one]").forEach((btn) =>
    btn.addEventListener("click", async (e) => {
      e.stopPropagation();
      const id = btn.dataset.delOne;
      const name = btn.dataset.delName;
      if (!confirm(`Excluir "${name}" permanentemente?`)) return;
      const delChats = $("bulkDelChatsCb") ? $("bulkDelChatsCb").checked : true;
      await fetch(`/api/characters/${id}?deleteChats=${delChats}`, { method: "DELETE" });
      state.selectedCharIds.delete(id);
      if (state.activeChar?.id === id) state.activeChar = null;
      await refreshData();
      refreshChatsHub();
    })
  );
  grid.querySelectorAll("[data-edit]").forEach((el) =>
    el.addEventListener("click", () => {
      loadBotIntoStudio(el.dataset.edit);
      switchView("bot-studio");
    })
  );
  grid.querySelectorAll("[data-update-bot]").forEach((el) =>
    el.addEventListener("click", (e) => {
      e.stopPropagation();
      openBotUpdaterModal(el.dataset.updateBot);
    })
  );
}

// === CONVERSATIONS HUB (3-LEVEL ACCORDION: BOT -> CONVERSAS -> RAMIFICAÇÕES) ===
async function refreshChatsHub() {
  const listEl = $("chatsHubList");
  if (!listEl) return;
  try {
    const res = await fetch("/api/chats").then((r) => r.json());
    const byChar = new Map();
    for (const item of res.chats || []) byChar.set(item.charId, item);

    // Also merge any chats still only in localStorage and auto-sync to disk!
    for (const c of state.characters) {
      if (byChar.has(c.id)) continue;
      let branches = null;
      try {
        const raw = localStorage.getItem(`ct_branches_${c.id}`);
        if (raw) branches = JSON.parse(raw);
        else {
          const leg = localStorage.getItem(`ct_chat_${c.id}`);
          if (leg) {
            const msgs = JSON.parse(leg);
            if (Array.isArray(msgs) && msgs.length > 0) {
              branches = [{ id: "main", name: "Chat Principal", messages: msgs, memorySummary: "", coreFacts: [], chapters: [], lastSummarizedCount: 0 }];
            }
          }
        }
      } catch {}
      if (Array.isArray(branches) && branches.length > 0) {
        fetch(`/api/chats/${c.id}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ branches }),
        }).catch(() => {});
        const totalMsgs = branches.reduce((acc, b) => acc + (b.messages?.length || 0), 0);
        byChar.set(c.id, {
          charId: c.id,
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
      }
    }

    const chats = [...byChar.values()].sort((a, b) => b.totalMsgs - a.totalMsgs);
    state.lastHubCharIds = chats.map((c) => c.charId);
    if ($("chatsBulkCount")) $("chatsBulkCount").textContent = `${state.selectedChatBotIds.size} selecionado(s)`;
    if (chats.length === 0) {
      listEl.innerHTML = `<div style="font-size:12px;color:var(--text-muted);padding:10px;">Nenhuma conversa salva ainda. Escolha um personagem na aba Galeria para começar!</div>`;
      return;
    }

    if (!state.expandedHubBotId && state.activeChar && byChar.has(state.activeChar.id)) {
      state.expandedHubBotId = state.activeChar.id;
    }

    const renderBranchItem = (c, b, isSub = false) => `
      <div class="chat-branch-row ${isSub ? "chat-subbranch-row" : ""} ${state.activeChar?.id === c.charId && state.activeBranchId === b.id ? "active" : ""}" data-hub-char="${c.charId}" data-hub-branch="${b.id}">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:4px;">
          <strong style="font-size:11.5px;color:var(--text);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${isSub ? "↳ " : ""}${escapeHtml(b.name)}${b.forkedAtMsg ? ` (msg #${b.forkedAtMsg})` : ""}</strong>
          <div style="display:flex;gap:3px;align-items:center;flex-shrink:0;">
            <span style="font-size:10px;color:var(--accent-light);">${b.messageCount}m</span>
            <button type="button" class="msg-act-btn" style="padding:1px 5px;font-size:10px;" title="Renomear conversa" data-ren-char="${c.charId}" data-ren-branch="${b.id}" data-ren-name="${escapeHtml(b.name)}">✎</button>
            <button type="button" class="msg-act-btn" style="padding:1px 5px;font-size:10px;color:#fca5a5;" title="Apagar conversa" data-del-char="${c.charId}" data-del-branch="${b.id}">🗑</button>
          </div>
        </div>
        <div style="font-size:10.5px;color:var(--text-muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(b.preview || "(sem mensagens)")}</div>
      </div>`;

    listEl.innerHTML = chats
      .map((c) => {
        const isExpanded = state.expandedHubBotId === c.charId;
        const branchIds = new Set(c.branches.map((b) => b.id));
        const roots = c.branches.filter((b) => !b.parentBranchId || !branchIds.has(b.parentBranchId));
        const childrenByParent = new Map();
        for (const b of c.branches) {
          if (b.parentBranchId && branchIds.has(b.parentBranchId)) {
            if (!childrenByParent.has(b.parentBranchId)) childrenByParent.set(b.parentBranchId, []);
            childrenByParent.get(b.parentBranchId).push(b);
          }
        }
        let branchHtml = "";
        for (const r of roots) {
          branchHtml += renderBranchItem(c, r, false);
          for (const sub of childrenByParent.get(r.id) || []) {
            branchHtml += renderBranchItem(c, sub, true);
          }
        }
        const isSelBot = state.selectedChatBotIds.has(c.charId);
        return `
        <div class="chat-bot-group">
          <div class="chat-bot-header ${isExpanded ? "active" : ""}" data-toggle-bot="${c.charId}">
            ${state.chatsBulkMode ? `<input type="checkbox" data-sel-chat-bot="${c.charId}" ${isSelBot ? "checked" : ""} style="width:16px;height:16px;accent-color:var(--accent);flex-shrink:0;" />` : ""}
            <div class="avatar" style="width:30px;height:30px;font-size:12px;">
              ${c.avatarFile ? `<img src="/avatars/${c.avatarFile}" />` : escapeHtml((c.name || "?")[0].toUpperCase())}
            </div>
            <div style="min-width:0;flex:1;">
              <div style="font-size:12.5px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(c.name)}</div>
              <div style="font-size:10.5px;color:var(--text-muted);">${c.branches.length} conversa(s) • ${c.totalMsgs} msgs</div>
            </div>
            <span style="font-size:11px;color:var(--accent-light);">${isExpanded ? "▾" : "▸"}</span>
          </div>
          ${isExpanded ? `<div class="chat-branch-list">${branchHtml}</div>` : ""}
        </div>`;
      })
      .join("");

    // Bulk chat selection checkboxes
    listEl.querySelectorAll("[data-sel-chat-bot]").forEach((cb) => {
      cb.addEventListener("click", (e) => e.stopPropagation());
      cb.addEventListener("change", () => {
        if (cb.checked) state.selectedChatBotIds.add(cb.dataset.selChatBot);
        else state.selectedChatBotIds.delete(cb.dataset.selChatBot);
        if ($("chatsBulkCount")) $("chatsBulkCount").textContent = `${state.selectedChatBotIds.size} selecionado(s)`;
      });
    });

    // Clicking Bot header expands/collapses its conversations list!
    listEl.querySelectorAll("[data-toggle-bot]").forEach((hdr) =>
      hdr.addEventListener("click", () => {
        const cid = hdr.dataset.toggleBot;
        state.expandedHubBotId = state.expandedHubBotId === cid ? null : cid;
        refreshChatsHub();
      })
    );

    // Clicking a conversation or sub-branch opens it directly
    listEl.querySelectorAll("[data-hub-branch]").forEach((row) =>
      row.addEventListener("click", async () => {
        await openCharacter(row.dataset.hubChar, row.dataset.hubBranch);
        if (window.innerWidth <= 1024) closeMobileDrawers();
      })
    );

    // Rename conversation/branch
    listEl.querySelectorAll("[data-ren-branch]").forEach((btn) =>
      btn.addEventListener("click", async (e) => {
        e.stopPropagation();
        const newName = prompt("Novo nome da conversa:", btn.dataset.renName);
        if (!newName?.trim()) return;
        const cid = btn.dataset.renChar;
        const bid = btn.dataset.renBranch;
        const char = state.characters.find((x) => x.id === cid);
        if (!char) return;
        const branches = state.activeChar?.id === cid ? state.branches : await loadBranches(char);
        const target = branches.find((b) => b.id === bid);
        if (target) {
          target.name = newName.trim();
          await fetch(`/api/chats/${cid}`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ branches }),
          });
          if (state.activeChar?.id === cid) renderBranchSelector();
          refreshChatsHub();
        }
      })
    );

    // Delete conversation/branch
    listEl.querySelectorAll("[data-del-branch]").forEach((btn) =>
      btn.addEventListener("click", async (e) => {
        e.stopPropagation();
        if (!confirm("Apagar esta conversa/ramificação?")) return;
        const cid = btn.dataset.delChar;
        const bid = btn.dataset.delBranch;
        const char = state.characters.find((x) => x.id === cid) || { id: cid };
        let branches = state.activeChar?.id === cid ? state.branches : await loadBranches(char);
        branches = branches.filter((b) => b.id !== bid);
        await fetch(`/api/chats/${cid}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ branches }),
        });
        try {
          if (branches.length === 0) {
            localStorage.removeItem(`ct_branches_${cid}`);
            localStorage.removeItem(`ct_chat_${cid}`);
          } else {
            localStorage.setItem(`ct_branches_${cid}`, JSON.stringify(branches));
          }
        } catch {}
        if (state.activeChar?.id === cid) {
          state.branches = branches.length ? branches : [{ id: "main", name: "Chat Principal", messages: makeInitialMessages(char), memorySummary: "", coreFacts: [], chapters: [], lastSummarizedCount: 0 }];
          state.activeBranchId = state.branches[0].id;
          renderBranchSelector();
          updateMemoryUI();
          renderMessages();
        }
        refreshChatsHub();
      })
    );
  } catch {}
}

function syncPersonaForBranch(branch) {
  if (!branch || !$("personaSelect")) return;
  if (typeof branch.personaId === "string") {
    const exists = branch.personaId === "" || state.personas.some((p) => p.id === branch.personaId);
    if (exists) $("personaSelect").value = branch.personaId;
  } else {
    // Remember currently active persona on legacy branches without personaId yet
    branch.personaId = $("personaSelect").value || "";
  }
}

async function openCharacter(id, targetBranchId = null) {
  const char = state.characters.find((c) => c.id === id);
  if (!char) return;
  state.activeChar = char;
  state.branches = await loadBranches(char);
  state.activeBranchId =
    targetBranchId && state.branches.some((b) => b.id === targetBranchId)
      ? targetBranchId
      : state.branches[0].id;
  syncPersonaForBranch(activeBranch());
  $("chatCharName").textContent = char.name;
  const subParts = [];
  if (char.creator) subParts.push(`por ${char.creator}`);
  if (char.alternate_greetings?.length) subParts.push(`${char.alternate_greetings.length + 1} saudações`);
  if (char.character_book?.entries?.length) subParts.push(`${char.character_book.entries.length} lorebook`);
  $("chatSub").textContent = subParts.join(" • ") || (char.tags || []).slice(0, 4).join(" • ") || "Roleplay ativo";
  $("chatAvatar").classList.toggle("avatar-clickable", Boolean(char.avatarFile));
  $("chatAvatar").title = char.avatarFile ? "Clique para ver a foto completa" : "";
  $("chatAvatar").innerHTML = char.avatarFile
    ? `<img src="/avatars/${char.avatarFile}" alt="${escapeHtml(char.name)}" />`
    : escapeHtml(char.name[0].toUpperCase());
  renderBranchSelector();
  updateBackground();
  updateMemoryUI();
  renderMessages();
  switchView("chat");
  autoTranslateGreetingIfEnabled(activeBranch(), char);
}

function openAvatarLightbox(src, title = "Avatar") {
  if (!src) return;
  $("avatarLightboxImg").src = src;
  $("avatarLightboxTitle").textContent = title;
  $("avatarLightboxDownload").href = src;
  $("avatarLightboxBackdrop").classList.add("open");
}

$("closeAvatarLightboxBtn")?.addEventListener("click", () => $("avatarLightboxBackdrop")?.classList.remove("open"));
$("avatarLightboxBackdrop")?.addEventListener("click", (e) => {
  if (e.target === $("avatarLightboxBackdrop")) $("avatarLightboxBackdrop").classList.remove("open");
});

$("chatAvatar")?.addEventListener("click", () => {
  if (state.activeChar?.avatarFile) {
    openAvatarLightbox(`/avatars/${state.activeChar.avatarFile}`, state.activeChar.name || "Bot");
  }
});

// === CHAT RENDERING ===
function renderMessages() {
  const b = activeBranch();
  const container = $("chatMessages");
  if (!b) {
    container.innerHTML = "";
    return;
  }
  const persona = state.personas.find((p) => p.id === $("personaSelect").value);
  const userName = persona?.name || "Você";
  const charName = state.activeChar?.name || "Assistente";

  let totalChars = buildSystemPrompt().length;
  container.innerHTML = b.messages
    .map((m, i) => {
      const text = m.swipes[m.idx] || "";
      totalChars += text.length;
      const isUser = m.role === "user";
      const avatarHtml = isUser
        ? `<div class="avatar ${persona?.avatar ? "avatar-clickable" : ""}" ${persona?.avatar ? `data-lightbox-src="/persona-avatars/${persona.avatar}" data-lightbox-title="${escapeHtml(userName)}" title="Clique para ver a foto completa"` : ""}>${persona?.avatar ? `<img src="/persona-avatars/${persona.avatar}" />` : escapeHtml(userName[0].toUpperCase())}</div>`
        : `<div class="avatar ${state.activeChar?.avatarFile ? "avatar-clickable" : ""}" ${state.activeChar?.avatarFile ? `data-lightbox-src="/avatars/${state.activeChar.avatarFile}" data-lightbox-title="${escapeHtml(charName)}" title="Clique para ver a foto completa"` : ""}>${state.activeChar?.avatarFile ? `<img src="/avatars/${state.activeChar.avatarFile}" />` : escapeHtml(charName[0].toUpperCase())}</div>`;
      const swipeNav =
        !isUser && m.swipes.length > 1
          ? `<button class="msg-act-btn" data-act="prev" data-i="${i}">◀</button><span style="font-size:11px;color:var(--text-muted);">${m.idx + 1}/${m.swipes.length}</span><button class="msg-act-btn" data-act="next" data-i="${i}">▶</button>`
          : "";
      return `
      <div class="msg ${isUser ? "user" : "assistant"}">
        ${avatarHtml}
        <div class="msg-bubble">
          <div class="msg-sender"><span>${escapeHtml(isUser ? userName : charName)}</span></div>
          <div class="msg-content">${renderMarkdown(text)}</div>
          <div class="msg-actions">
            ${swipeNav}
            <button class="msg-act-btn" data-act="edit" data-i="${i}">Editar</button>
            ${!isUser ? `<button class="msg-act-btn" data-act="regen" data-i="${i}">Regenerar</button>` : ""}
            ${!isUser && i === b.messages.length - 1 ? `<button class="msg-act-btn" data-act="continue" data-i="${i}">Continuar</button>` : ""}
            ${!isUser ? `<button class="msg-act-btn" data-act="illustrate" data-i="${i}">Ilustrar</button>` : ""}
            ${!isUser ? `<button class="msg-act-btn" data-act="${m.originalText ? "toggle_orig" : "translate_one"}" data-i="${i}" title="Traduzir ou alternar com texto original">${m.originalText ? (m.showingOriginal ? "🌐 Ver Tradução" : "🌐 Ver Original") : "🌐 Traduzir"}</button>` : ""}
            <button class="msg-act-btn" data-act="fork" data-i="${i}">Ramificar</button>
            <button class="msg-act-btn" data-act="rewind" data-i="${i}" title="Manter esta mensagem e apagar tudo depois dela">Voltar aqui</button>
            <button class="msg-act-btn" data-act="del_one" data-i="${i}" style="color:#fca5a5;" title="Apagar somente esta mensagem">🗑 Deletar</button>
            <button class="msg-act-btn" data-act="del_after" data-i="${i}" style="color:#fca5a5;" title="Apagar esta mensagem e todas as seguintes">✂ Deletar + Após</button>
          </div>
        </div>
      </div>`;
    })
    .join("");

  $("chatTokenEstimate").textContent = `~${Math.ceil(totalChars / 3.8)} tokens`;
  container.querySelectorAll(".msg-act-btn").forEach((btn) => {
    btn.addEventListener("click", () => handleMsgAction(btn.dataset.act, Number(btn.dataset.i)));
  });
  container.querySelectorAll(".msg").forEach((msgEl, idx) => {
    msgEl.querySelectorAll(".msg-content img").forEach((imgEl) => {
      imgEl.addEventListener("click", () => openImageInspector(imgEl.getAttribute("src"), idx));
      imgEl.addEventListener("error", () => {
        const orig = imgEl.dataset.origSrc || imgEl.getAttribute("src") || "";
        if (!imgEl.dataset.proxyTried && /^https?:\/\//i.test(orig)) {
          imgEl.dataset.proxyTried = "1";
          imgEl.src = `/api/proxy-media?url=${encodeURIComponent(orig)}`;
          return;
        }
        const badge = document.createElement("div");
        badge.style.cssText = "font-size:11.5px;color:var(--text-muted);background:var(--bg);border:1px dashed var(--border);padding:6px 10px;border-radius:8px;margin:6px 0;";
        badge.innerHTML = `⚠ Imagem externa indisponível (404 / expirada): <a href="${escapeHtml(orig)}" target="_blank" rel="noopener" style="color:var(--accent-light);">${escapeHtml(orig)}</a>`;
        imgEl.replaceWith(badge);
      });
    });
  });
  container.querySelectorAll("[data-lightbox-src]").forEach((avEl) => {
    avEl.addEventListener("click", () => openAvatarLightbox(avEl.dataset.lightboxSrc, avEl.dataset.lightboxTitle));
  });
  container.scrollTop = container.scrollHeight;
}

async function handleMsgAction(act, i) {
  if (state.streaming) return;
  const b = activeBranch();
  if (!b) return;
  const m = b.messages[i];
  if (!m) return;

  if (act === "prev" && m.idx > 0) {
    m.idx--;
    saveBranches();
    renderMessages();
  } else if (act === "next" && m.idx < m.swipes.length - 1) {
    m.idx++;
    saveBranches();
    renderMessages();
  } else if (act === "edit") {
    const edited = prompt("Editar mensagem:", m.swipes[m.idx]);
    if (edited !== null) {
      m.swipes[m.idx] = edited;
      saveBranches();
      renderMessages();
    }
  } else if (act === "rewind") {
    const afterCount = b.messages.length - (i + 1);
    if (afterCount > 0 && !confirm(`Apagar ${afterCount} mensagem(ns) após esta e voltar para este ponto?`)) return;
    b.messages = b.messages.slice(0, i + 1);
    b.lastSummarizedCount = Math.min(b.lastSummarizedCount || 0, b.messages.length);
    saveBranches();
    renderBranchSelector();
    updateMemoryUI();
    renderMessages();
    refreshChatsHub();
  } else if (act === "del_one") {
    if (!confirm("Apagar somente esta mensagem específica?")) return;
    b.messages.splice(i, 1);
    b.lastSummarizedCount = Math.min(b.lastSummarizedCount || 0, b.messages.length);
    saveBranches();
    renderBranchSelector();
    updateMemoryUI();
    renderMessages();
    refreshChatsHub();
  } else if (act === "del_after") {
    const count = b.messages.length - i;
    if (!confirm(`Apagar esta mensagem e tudo após ela (${count} mensagem(ns) no total)?`)) return;
    b.messages = b.messages.slice(0, i);
    b.lastSummarizedCount = Math.min(b.lastSummarizedCount || 0, b.messages.length);
    saveBranches();
    renderBranchSelector();
    updateMemoryUI();
    renderMessages();
    refreshChatsHub();
  } else if (act === "fork") {
    const newId = `branch-${Date.now()}`;
    const parentId = b.parentBranchId || b.id;
    const copy = {
      id: newId,
      name: `Ramificação ${state.branches.length + 1}`,
      parentBranchId: parentId,
      forkedAtMsg: i + 1,
      personaId: typeof b.personaId === "string" ? b.personaId : ($("personaSelect")?.value || ""),
      messages: JSON.parse(JSON.stringify(b.messages.slice(0, i + 1))),
      memorySummary: b.memorySummary || "",
      coreFacts: JSON.parse(JSON.stringify(b.coreFacts || [])),
      chapters: JSON.parse(JSON.stringify(b.chapters || [])),
      lastSummarizedCount: Math.min(b.lastSummarizedCount || 0, i + 1),
    };
    state.branches.push(copy);
    state.activeBranchId = newId;
    saveBranches();
    renderBranchSelector();
    updateMemoryUI();
    renderMessages();
    refreshChatsHub();
  } else if (act === "illustrate") {
    await illustrateSceneFaithfully(b.messages.slice(Math.max(0, i - 3), i + 1));
  } else if (act === "toggle_orig" && m.originalText) {
    const cur = m.swipes[m.idx];
    m.swipes[m.idx] = m.originalText;
    m.originalText = cur;
    m.showingOriginal = !m.showingOriginal;
    saveBranches();
    renderMessages();
  } else if (act === "translate_one") {
    const userLang = $("chatUserLang")?.value || "pt-BR";
    const orig = m.swipes[m.idx] || "";
    if (!orig.trim()) return;
    m.swipes[m.idx] = "*Traduzindo mensagem...*";
    renderMessages();
    try {
      const translated = await translateViaLocalLlm(orig, userLang, "");
      m.originalText = orig;
      m.llmContent = orig;
      m.showingOriginal = false;
      m.swipes[m.idx] = translated || orig;
    } catch (err) {
      m.swipes[m.idx] = orig;
      alert("Erro ao traduzir: " + err.message);
    }
    saveBranches();
    renderMessages();
  } else if (act === "regen") {
    await streamAssistantReply({ regenIndex: i });
  } else if (act === "continue") {
    await streamAssistantReply({ continueIndex: i });
  }
}

// === SYSTEM PROMPT WITH FULL LOREBOOK + 25-MSG MEMORY + DEPTH PROMPT ===
function activateLorebook(book, messages) {
  if (!book || !Array.isArray(book.entries) || book.entries.length === 0) return [];
  const depth = book.scan_depth || 4;
  const scanText = messages.slice(-depth).map((m) => m.swipes[m.idx] || "").join("\n");
  const lower = scanText.toLowerCase();

  const matched = [];
  for (const e of book.entries) {
    if (e.enabled === false || !e.content) continue;
    if (e.constant) {
      matched.push(e);
      continue;
    }
    const keys = e.keys || [];
    const primaryHit = keys.some((k) => k && (e.case_sensitive ? scanText.includes(k) : lower.includes(k.toLowerCase())));
    if (!primaryHit) continue;
    if (e.selective && Array.isArray(e.secondary_keys) && e.secondary_keys.length > 0) {
      const secHit = e.secondary_keys.some((k) => k && (e.case_sensitive ? scanText.includes(k) : lower.includes(k.toLowerCase())));
      if (!secHit) continue;
    }
    matched.push(e);
  }
  return matched
    .sort((a, b) => (a.insertion_order ?? 100) - (b.insertion_order ?? 100))
    .map((e) => applyMacros(e.content));
}

function buildSystemPrompt(retrievedChapters = []) {
  const c = state.activeChar;
  const b = activeBranch();
  const p = state.personas.find((x) => x.id === $("personaSelect").value);
  const parts = [];

  if (c) {
    if (c.system_prompt) parts.push(applyMacros(c.system_prompt));
    parts.push(
      [
        `[Character: ${c.name}]`,
        c.description && `Description: ${applyMacros(c.description)}`,
        c.personality && `Personality: ${applyMacros(c.personality)}`,
        c.scenario && `Scenario: ${applyMacros(c.scenario)}`,
        c.mes_example && `Example Dialogue:\n${applyMacros(c.mes_example)}`,
      ]
        .filter(Boolean)
        .join("\n")
    );
    if ($("optLorebook").checked && c.character_book && b) {
      const hits = activateLorebook(c.character_book, b.messages);
      if (hits.length) parts.push(`[World Info / Lorebook]\n${hits.join("\n")}`);
    }
  }

  if (b?.memorySummary?.trim()) {
    parts.push(`[Estado Atual do Mundo]\n${applyMacros(b.memorySummary.trim())}`);
  }
  if (b?.coreFacts?.length) {
    parts.push(`[Cânone / Fatos Permanentes — Nunca contradiga]\n${b.coreFacts.map((f) => `- ${applyMacros(f)}`).join("\n")}`);
  }
  if (retrievedChapters.length > 0) {
    parts.push(
      `[Memórias Episódicas Relevantes de Capítulos Anteriores]\n` +
        retrievedChapters.map((ch) => `• Cap ${ch.number} (${ch.title}): ${applyMacros(ch.summary)}`).join("\n")
    );
  }

  if (p) parts.push(`[User Persona: ${p.name}${p.title ? ` — ${p.title}` : ""}]\n${applyMacros(p.description)}`);

  const rpMode = $("llmRpModeSelect")?.value || "story";
  const rpModeText = getRpModePrompt(rpMode);
  if (rpModeText) parts.push(`[Instruções do Modo de RP]\n${applyMacros(rpModeText)}`);

  const rules = [];
  if ($("optFormat").checked) rules.push('Formate ações entre *asteriscos* e falas entre "aspas".');
  if ($("optAgency").checked && rpMode !== "free") rules.push("NUNCA fale, pense ou decida ações pelo usuário ({{user}}).");
  if ($("optAntiSlop").checked) rules.push("Evite clichês repetitivos e nomes genéricos de NPC.");
  const lenMap = {
    short: "Responda em 1-2 parágrafos curtos.",
    medium: "Responda em 3-5 parágrafos equilibrados.",
    long: "Responda em múltiplos parágrafos ricos em detalhes sensoriais.",
  };
  if (lenMap[$("respLengthSelect").value]) rules.push(lenMap[$("respLengthSelect").value]);
  if (rules.length) parts.push(`[Roleplay Guidelines]\n${applyMacros(rules.join("\n"))}`);

  if (c?.post_history_instructions) parts.push(applyMacros(c.post_history_instructions));
  const mem = $("memoryInput").value.trim();
  if (mem) parts.push(`[Author's Note / OOC]\n${applyMacros(mem)}`);
  return parts.join("\n\n");
}

// === 4-LAYER 25-MESSAGE WORLD MEMORY SUMMARIZER ===
async function summarizeMemory(force = false) {
  const b = activeBranch();
  if (!b || !state.activeChar) return;
  b.chapters = Array.isArray(b.chapters) ? b.chapters : [];
  b.coreFacts = Array.isArray(b.coreFacts) ? b.coreFacts : [];

  const interval = Math.max(5, Number($("memoryIntervalInput").value || 25));
  const startIdx = b.lastSummarizedCount || 0;
  const unsummarized = b.messages.length - startIdx;
  if (!force && unsummarized < interval) return;
  if (unsummarized <= 0) return;

  const chunk = b.messages.slice(startIdx).map((m) => ({
    role: m.role,
    content: (m.swipes[m.idx] || "").replace(/!\[[^\]]*\]\([^)]+\)/g, "[imagem]"),
  }));
  const persona = state.personas.find((x) => x.id === $("personaSelect").value);
  const chapterNumber = b.chapters.length + 1;
  const rangeLabel = `msgs ${startIdx + 1}-${b.messages.length}`;

  $("memoryPill").textContent = `Fechando Cap ${chapterNumber}...`;
  try {
    const res = await fetch("/api/memory/summarize", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: $("modelSelect").value || undefined,
        characterName: state.activeChar.name,
        userName: persona?.name || "User",
        messagesChunk: chunk,
        previousWorldState: b.memorySummary || "",
        existingCoreFacts: b.coreFacts,
        chapterNumber,
        rangeLabel,
      }),
    });
    const data = await res.json();
    if (res.ok) {
      if (data.chapter?.summary) b.chapters.push(data.chapter);
      if (data.worldState) b.memorySummary = data.worldState;
      if (Array.isArray(data.newCoreFacts)) {
        const existingLower = new Set(b.coreFacts.map((f) => f.toLowerCase()));
        for (const fact of data.newCoreFacts) {
          if (fact && !existingLower.has(fact.toLowerCase())) {
            b.coreFacts.push(fact);
            existingLower.add(fact.toLowerCase());
          }
        }
      }
      b.lastSummarizedCount = b.messages.length;
      saveBranches();
    }
  } catch (err) {
    console.error("Memory summarize error:", err);
  } finally {
    updateMemoryUI();
  }
}

// === DYNAMIC 5-LORA SLOTS & SMART ASPECT RATIO ENGINE ===
const MAX_LORAS = 5;

function round64(n) {
  return Math.max(256, Math.min(2048, Math.round(n / 64) * 64));
}

function computeAspectDimensions(baseSize, aspectMode, customW = 832, customH = 1216) {
  const B = Math.max(512, Math.min(1536, Number(baseSize || 1024)));
  const mode = String(aspectMode || "portrait").toLowerCase();
  if (mode === "custom") {
    return { width: round64(Number(customW || 832)), height: round64(Number(customH || 1216)) };
  }
  if (mode === "square") return { width: round64(B), height: round64(B) };
  if (mode === "landscape") return { width: round64(B * 1.1875), height: round64(B * 0.8125) };
  if (mode === "wide") return { width: round64(B * 1.3125), height: round64(B * 0.75) };
  if (mode === "tall") return { width: round64(B * 0.75), height: round64(B * 1.3125) };
  // portrait (2:3) default
  return { width: round64(B * 0.8125), height: round64(B * 1.1875) };
}

function updateSwarmResPreview() {
  const mode = $("swarmAspectMode")?.value || "portrait";
  const base = Number($("swarmBaseSize")?.value || 1024);
  if ($("swarmCustomResWrap")) $("swarmCustomResWrap").style.display = mode === "custom" ? "grid" : "none";
  if (!$("swarmResPreview")) return;
  if (mode === "auto") {
    $("swarmResPreview").textContent = `IA escolhe a melhor proporção (base ${base}px)`;
  } else {
    const { width, height } = computeAspectDimensions(base, mode, $("swarmCustomW")?.value, $("swarmCustomH")?.value);
    $("swarmResPreview").textContent = `Resolução: ${width} × ${height} px`;
  }
}

function buildLoraOptionsHtml(selectedName = "none") {
  return (
    `<option value="none">(nenhuma)</option>` +
    state.swarmLoras
      .map((l) => `<option value="${escapeHtml(l)}" ${l === selectedName ? "selected" : ""}>${escapeHtml(l)}</option>`)
      .join("")
  );
}

function renderLoraSlots(containerId, addBtnId, initialSlots = null) {
  const container = $(containerId);
  if (!container) return;
  const slots = Array.isArray(initialSlots) && initialSlots.length
    ? initialSlots.slice(0, MAX_LORAS)
    : [{ name: "none", weight: 0.85 }, { name: "none", weight: 0.85 }];
  while (slots.length < 2) slots.push({ name: "none", weight: 0.85 });

  container.innerHTML = "";
  slots.forEach((slot, idx) => appendLoraSlotRow(container, addBtnId, idx, slot.name, slot.weight));
  syncAddLoraBtn(container, addBtnId);
}

function appendLoraSlotRow(container, addBtnId, idx, selectedName = "none", weight = 0.85) {
  const canRemove = idx >= 2;
  const row = document.createElement("div");
  row.className = `lora-slot-row ${canRemove ? "" : "no-remove"}`;
  row.innerHTML = `
    <select class="lora-sel" title="LoRA ${idx + 1}">${buildLoraOptionsHtml(selectedName)}</select>
    <input type="number" class="lora-w" value="${Number(weight ?? 0.85)}" min="0" max="2" step="0.05" title="Peso LoRA ${idx + 1}" />
    ${canRemove ? `<button type="button" class="lora-remove-btn" title="Remover LoRA">✕</button>` : ""}
  `;
  row.querySelector(".lora-remove-btn")?.addEventListener("click", () => {
    row.remove();
    syncAddLoraBtn(container, addBtnId);
  });
  container.appendChild(row);
  syncAddLoraBtn(container, addBtnId);
}

function syncAddLoraBtn(container, addBtnId) {
  const btn = $(addBtnId);
  if (!btn || !container) return;
  const count = container.querySelectorAll(".lora-slot-row").length;
  btn.disabled = count >= MAX_LORAS;
  btn.textContent = count >= MAX_LORAS ? `Máx (${MAX_LORAS})` : "+ ADD LoRA";
}

function readLoraSlots(containerId) {
  const container = $(containerId);
  if (!container) return [];
  const out = [];
  container.querySelectorAll(".lora-slot-row").forEach((row) => {
    const name = row.querySelector(".lora-sel")?.value || "none";
    const weight = Number(row.querySelector(".lora-w")?.value || 0.85);
    if (name && name !== "none") out.push({ name, weight });
  });
  return out.slice(0, MAX_LORAS);
}

function readAllLoraSlotsRaw(containerId) {
  const container = $(containerId);
  if (!container) return [];
  const out = [];
  container.querySelectorAll(".lora-slot-row").forEach((row) => {
    out.push({
      name: row.querySelector(".lora-sel")?.value || "none",
      weight: Number(row.querySelector(".lora-w")?.value || 0.85),
    });
  });
  return out.slice(0, MAX_LORAS);
}

const LCM_PRESET = {
  steps: 10,
  cfgScale: 2,
  sampler: "lcm",
  scheduler: "beta",
  overridePredictionType: "lcm",
  clipStopAtLayer: -2,
  lcmWeight: 0.8,
  defaultLora: "Tools/LCM_LoRA_Weights_SDXL",
};

function detectLocalLcmLora() {
  const list = Array.isArray(state.swarmLoras) ? state.swarmLoras : [];
  return (
    list.find((l) => /(?:^|[\\/])LCM_LoRA_Weights_SDXL$/i.test(String(l))) ||
    list.find((l) => /lcm.*lora|lcm_lora/i.test(String(l))) ||
    list.find((l) => /\blcm\b|lcm_/i.test(String(l))) ||
    ""
  );
}

function updateSwarmLcmInfo() {
  const el = $("swarmLcmInfo");
  if (!el) return;
  const found = detectLocalLcmLora();
  const base = `lcm + beta · ${LCM_PRESET.steps} steps · CFG ${LCM_PRESET.cfgScale.toFixed(1)} · pred=lcm · peso ${LCM_PRESET.lcmWeight}`;
  if (found) {
    el.textContent = `${base} · LoRA: ${found}`;
    el.style.color = $("optSwarmLcmPreset")?.checked ? "var(--accent-light)" : "var(--text-muted)";
  } else {
    el.textContent = `${base} (adicione um LCM LoRA na pasta Lora do SwarmUI)`;
    el.style.color = "var(--text-muted)";
  }
}

// === FAITHFUL SCENE ILLUSTRATION (LLM PROMPT EXTRACTOR + SWARMUI — CLEAN IMAGE ONLY) ===
async function runSwarmGenerate(promptText, negativeOverride = "", customOpts = null) {
  const lcmPreset = customOpts?.lcmPreset !== undefined
    ? Boolean(customOpts.lcmPreset)
    : Boolean($("optSwarmLcmPreset")?.checked);
  const baseSize = customOpts?.baseSize ?? Number($("swarmBaseSize")?.value || 1024);
  const aspectMode = customOpts?.aspectMode ?? ($("swarmAspectMode")?.value || "portrait");
  const computed = computeAspectDimensions(
    baseSize,
    aspectMode === "auto" ? (customOpts?.recommendedAspect || "portrait") : aspectMode,
    $("swarmCustomW")?.value,
    $("swarmCustomH")?.value
  );
  const width = customOpts?.width ?? computed.width;
  const height = customOpts?.height ?? computed.height;
  const steps = customOpts?.steps ?? Number($("swarmStepsInput")?.value || (lcmPreset ? LCM_PRESET.steps : 20));
  const cfgScale = customOpts?.cfgScale ?? Number($("swarmCfgInput")?.value || (lcmPreset ? LCM_PRESET.cfgScale : 5.5));
  const model = customOpts?.model !== undefined ? customOpts.model : ($("swarmModelSelect").value || undefined);
  const negativePrompt = customOpts?.negativePrompt !== undefined
    ? customOpts.negativePrompt
    : (negativeOverride || $("swarmNegInput")?.value.trim() || undefined);

  const lorasMeta = Array.isArray(customOpts?.loras)
    ? customOpts.loras.filter((l) => l.name && l.name !== "none").slice(0, MAX_LORAS)
    : readLoraSlots("swarmLorasContainer");

  const loraTags = lorasMeta.map((l) => `<lora:${l.name}:${l.weight}>`);
  const cleanPrompt = String(promptText || "").replace(/<lora:[^>]+>/gi, "").trim();
  const fullPrompt = loraTags.length ? `${cleanPrompt} ${loraTags.join(" ")}` : cleanPrompt;
  const lcmLora = lcmPreset ? (customOpts?.lcmLora || detectLocalLcmLora() || LCM_PRESET.defaultLora) : undefined;

  const res = await fetch("/api/swarmui/generate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      prompt: fullPrompt,
      cleanPrompt,
      negativePrompt,
      model,
      loras: lorasMeta,
      width,
      height,
      baseSize,
      aspectMode,
      steps,
      cfgScale,
      lcmPreset,
      ...(lcmPreset
        ? {
            lcmLora,
            lcmWeight: customOpts?.lcmWeight ?? LCM_PRESET.lcmWeight,
            sampler: customOpts?.sampler || LCM_PRESET.sampler,
            scheduler: customOpts?.scheduler || LCM_PRESET.scheduler,
            overridePredictionType: customOpts?.overridePredictionType || LCM_PRESET.overridePredictionType,
            clipStopAtLayer: customOpts?.clipStopAtLayer ?? LCM_PRESET.clipStopAtLayer,
          }
        : {}),
    }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Erro SwarmUI");
  return `![Clique na imagem para ver e editar os parâmetros](${data.url})`;
}

async function illustrateSceneFaithfully(recentSlice = null) {
  const b = activeBranch();
  if (!b || !state.activeChar) return;
  const persona = state.personas.find((x) => x.id === $("personaSelect").value) || null;
  // Always feed the UNTRANSLATED original/native text (filtering out image-only bubbles) so Danbooru/R34 tag extraction stays 100% faithful!
  const sourceList = recentSlice || b.messages;
  const msgs = sourceList
    .map((m) => {
      const nativeText = m.llmContent || (m.showingOriginal ? m.swipes[m.idx] : m.originalText) || m.swipes[m.idx] || "";
      const clean = nativeText.replace(/!\[[^\]]*\]\([^)]+\)/g, "").trim();
      return { role: m.role, content: clean };
    })
    .filter((m) => m.content.length > 0)
    .slice(-6);

  const bot = { role: "assistant", swipes: ["*Gerando imagem da cena no SwarmUI...*"], idx: 0 };
  b.messages.push(bot);
  renderMessages();

  try {
    let visualPrompt = "";
    let agentNeg = "";
    let recommendedAspect = null;
    const aspectMode = $("swarmAspectMode")?.value || "portrait";
    const extRes = await fetch("/api/scene/extract-prompt", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: $("modelSelect").value || undefined,
        character: state.activeChar,
        persona,
        memorySummary: b.memorySummary || "",
        recentMessages: msgs,
        styleHint: $("swarmStyleInput").value.trim(),
        aspectMode,
      }),
    });
    if (extRes.ok) {
      const extData = await extRes.json();
      visualPrompt = extData.prompt || "";
      agentNeg = extData.negativePrompt || "";
      recommendedAspect = extData.recommendedAspectRatio || null;
    }
    if (!visualPrompt) {
      visualPrompt = `${state.activeChar.name}, ${msgs.map((m) => m.content).join(" ").slice(0, 260)}`;
    }
    const md = await runSwarmGenerate(visualPrompt, agentNeg, recommendedAspect ? { recommendedAspect } : null);
    // Clean image ONLY — click the image to inspect/edit prompt, LoRAs, model, resolution, steps & CFG!
    bot.swipes[0] = md;
  } catch (err) {
    bot.swipes[0] = `Erro ao ilustrar cena: ${err.message}`;
  }
  saveBranches();
  renderMessages();
}

// === BIDIRECTIONAL LOCAL RP AUTO-TRANSLATOR (PT-BR <-> EN-US, DISABLED BY DEFAULT) ===
function detectBotLanguage(char) {
  const sample = `${char?.first_mes || ""} ${char?.description || ""} ${char?.scenario || ""}`.slice(0, 2000);
  if (!sample.trim()) return "en-US";
  const ptHits = (sample.match(/\b(você|voce|está|esta|não|nao|com|para|uma|olhos|cabelo|sorri|disse|então|entao|aqui|agora|como|seu|sua|ele|ela|meu|minha|por|mas)\b/gi) || []).length;
  const enHits = (sample.match(/\b(the|and|with|you|your|her|his|she|he|that|this|from|smiles|looks|into|eyes|hair|says|around|through|was|were|are|have)\b/gi) || []).length;
  return ptHits >= enHits && ptHits >= 3 ? "pt-BR" : "en-US";
}

function langCodeToName(code) {
  return code === "pt-BR" ? "Portuguese (Brazil)" : "English";
}

async function autoTranslateGreetingIfEnabled(branch, char) {
  if (!$("optAutoTranslate")?.checked || !branch || !char) return;
  const botLang = detectBotLanguage(char);
  const userLang = $("chatUserLang")?.value || "pt-BR";
  if (botLang === userLang) return;
  const first = branch.messages?.[0];
  if (!first || first.role !== "assistant" || first.originalText) return;
  const nativeGreeting = first.swipes?.[first.idx] || "";
  if (!nativeGreeting.trim()) return;
  try {
    const translated = await translateViaLocalLlm(nativeGreeting, userLang, botLang);
    if (translated && translated.trim()) {
      first.originalText = nativeGreeting;
      first.llmContent = nativeGreeting;
      first.showingOriginal = false;
      first.swipes[first.idx] = translated;
      saveBranches();
      renderMessages();
    }
  } catch {}
}

async function translateViaLocalLlm(text, targetLangCode, sourceLangCode = "") {
  const res = await fetch("/api/translate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      text,
      targetLang: langCodeToName(targetLangCode),
      sourceHint: sourceLangCode ? langCodeToName(sourceLangCode) : "",
      model: $("modelSelect")?.value || undefined,
    }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Falha na tradução local");
  return data.translated || text;
}

// === CHAT STREAMING ===
async function streamAssistantReply({ regenIndex = null, continueIndex = null } = {}) {
  const b = activeBranch();
  const model = $("modelSelect").value;
  if (!b) return;
  if (!model) return alert("Nenhum modelo carregado no LM Studio. Carregue um modelo no LM Studio primeiro.");

  state.streaming = true;
  let targetMsg;
  let historyForApi;

  if (regenIndex !== null) {
    targetMsg = b.messages[regenIndex];
    targetMsg.swipes.push("");
    targetMsg.idx = targetMsg.swipes.length - 1;
    historyForApi = b.messages.slice(0, regenIndex);
  } else if (continueIndex !== null) {
    targetMsg = b.messages[continueIndex];
    historyForApi = b.messages.slice(0, continueIndex + 1);
  } else {
    targetMsg = { role: "assistant", swipes: [""], idx: 0 };
    b.messages.push(targetMsg);
    historyForApi = b.messages.slice(0, -1);
  }
  renderMessages();

  // Retrieve top 4 relevant past episodic chapters (works across 1,500+ messages!)
  let retrievedChapters = [];
  if (Array.isArray(b.chapters) && b.chapters.length > 0) {
    try {
      const recentQuery = historyForApi.slice(-3).map((m) => m.swipes[m.idx] || "").join("\n");
      const retRes = await fetch("/api/memory/retrieve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ queryText: recentQuery, chapters: b.chapters, topK: 4 }),
      });
      if (retRes.ok) {
        const retData = await retRes.json();
        retrievedChapters = retData.relevant || [];
      }
    } catch {}
  }

  // Keep last 24 raw messages when episodic memory is active (fixed VRAM footprint even at 1,500+ msgs!)
  const trimmedHistory = (b.memorySummary || b.chapters?.length) ? historyForApi.slice(-24) : historyForApi;
  const apiMessages = [
    { role: "system", content: buildSystemPrompt(retrievedChapters) },
    ...trimmedHistory.map((m) => ({
      role: m.role,
      content: (m.llmContent || (m.showingOriginal ? m.swipes[m.idx] : m.originalText) || m.swipes[m.idx] || "").replace(/!\[[^\]]*\]\([^)]+\)/g, "[imagem exibida]"),
    })),
  ];

  // Community Depth Prompt injection (extensions.depth_prompt)
  const dp = state.activeChar?.extensions?.depth_prompt;
  if (dp?.prompt?.trim()) {
    const depth = Math.max(0, Number(dp.depth ?? 4));
    const pos = Math.max(1, apiMessages.length - depth);
    apiMessages.splice(pos, 0, { role: "system", content: applyMacros(dp.prompt) });
  }
  if (continueIndex !== null) {
    apiMessages.push({ role: "user", content: "Continue exatamente de onde parou, sem repetir." });
  }

  try {
    const chatPayload = {
      model,
      messages: apiMessages,
      temperature: Number($("tempRange").value),
      max_tokens: Number($("maxTokensInput").value || 512),
      stream: true,
    };
    if (!$("optLlmThinking")?.checked) {
      chatPayload.reasoning_effort = "none";
    }
    const res = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(chatPayload),
    });
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() || "";
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed.startsWith("data:")) continue;
        const payload = trimmed.slice(5).trim();
        if (payload === "[DONE]") continue;
        try {
          const json = JSON.parse(payload);
          const delta = json.choices?.[0]?.delta?.content || "";
          if (delta) {
            targetMsg.swipes[targetMsg.idx] += delta;
            renderMessages();
          }
        } catch {}
      }
    }
  } catch (err) {
    targetMsg.swipes[targetMsg.idx] += `\n[Erro: ${err.message}]`;
    renderMessages();
  } finally {
    state.streaming = false;
    saveBranches();
    updateMemoryUI();
    renderBranchSelector();
  }

  // Auto-translate bot reply from bot's native language into user's preferred chat language
  if ($("optAutoTranslate")?.checked && targetMsg.swipes[targetMsg.idx]?.trim()) {
    const botLang = detectBotLanguage(state.activeChar);
    const userLang = $("chatUserLang")?.value || "pt-BR";
    if (botLang !== userLang) {
      const nativeReply = targetMsg.swipes[targetMsg.idx];
      try {
        const translatedReply = await translateViaLocalLlm(nativeReply, userLang, botLang);
        if (translatedReply && translatedReply.trim()) {
          targetMsg.originalText = nativeReply;
          targetMsg.llmContent = nativeReply;
          targetMsg.showingOriginal = false;
          targetMsg.swipes[targetMsg.idx] = translatedReply;
          saveBranches();
          renderMessages();
        }
      } catch {}
    }
  }

  // Auto-summarize every 25 messages
  await summarizeMemory(false);

  // Auto-illustrate faithfully if enabled
  if ($("optAutoIllustrate").checked && regenIndex === null && continueIndex === null) {
    await illustrateSceneFaithfully();
  }
}

// === AUTO-DETECTION IN CHAT ===
function detectChatIntent(text) {
  if (/^\/img\s+/i.test(text)) return { type: "swarm", query: text.replace(/^\/img\s+/i, "").trim() };
  if (/^\/imgsearch\s+/i.test(text)) return { type: "imgsearch", query: text.replace(/^\/imgsearch\s+/i, "").trim() };
  if (/^\/search\s+/i.test(text)) return { type: "websearch", query: text.replace(/^\/search\s+/i, "").trim() };

  if (!$("optAutoDetect").checked) return null;

  if (/^(ilustre|ilustra|desenhe|desenha)\s+(a\s+cena|essa\s+cena|isso)/i.test(text)) {
    return { type: "illustrate_scene" };
  }
  const genMatch = text.match(/^(?:gere|gera|crie|cria|desenhe|desenha)\s+(?:uma\s+)?imagem\s+(?:de|da|do|com)?\s*(.+)/i);
  if (genMatch) return { type: "swarm", query: genMatch[1].trim() };

  const imgSearchMatch = text.match(/^(?:pesquise|busque|procure|mostre)\s+imagens?\s+(?:de|da|do|sobre)?\s*(.+)/i);
  if (imgSearchMatch) return { type: "imgsearch", query: imgSearchMatch[1].trim() };

  const webMatch = text.match(/^(?:pesquise|busque|procure)\s+na\s+internet\s+(?:sobre|por)?\s*(.+)/i);
  if (webMatch) return { type: "websearch", query: webMatch[1].trim() };

  return null;
}

async function sendMessage() {
  if (state.streaming) return;
  const b = activeBranch();
  if (!b) return alert("Selecione um personagem primeiro na aba Personagens.");
  const input = $("msgInput");
  const text = input.value.trim();
  if (!text) return;
  input.value = "";

  const intent = detectChatIntent(text);
  if (intent?.type === "illustrate_scene") {
    b.messages.push({ role: "user", swipes: [text], idx: 0 });
    saveBranches();
    renderMessages();
    await illustrateSceneFaithfully();
    return;
  }
  if (intent?.type === "swarm") {
    b.messages.push({ role: "user", swipes: [text], idx: 0 });
    const bot = { role: "assistant", swipes: ["*Gerando imagem no SwarmUI...*"], idx: 0 };
    b.messages.push(bot);
    renderMessages();
    try {
      bot.swipes[0] = await runSwarmGenerate(intent.query);
    } catch (err) {
      bot.swipes[0] = `Erro no SwarmUI: ${err.message}`;
    }
    saveBranches();
    renderMessages();
    return;
  }
  if (intent?.type === "imgsearch") {
    b.messages.push({ role: "user", swipes: [text], idx: 0 });
    const bot = { role: "assistant", swipes: ["*Buscando imagens sem filtro...*"], idx: 0 };
    b.messages.push(bot);
    renderMessages();
    try {
      const r = await fetch("/api/search/images", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: intent.query, limit: 4 }),
      });
      const d = await r.json();
      bot.swipes[0] = d.images?.length ? d.images.map((im) => `![${im.alt}](${im.url})`).join("\n\n") : "Nenhuma imagem encontrada.";
    } catch (err) {
      bot.swipes[0] = `Erro na busca de imagens: ${err.message}`;
    }
    saveBranches();
    renderMessages();
    return;
  }
  if (intent?.type === "websearch") {
    b.messages.push({ role: "user", swipes: [text], idx: 0 });
    const bot = { role: "assistant", swipes: ["*Pesquisando na internet sem filtro...*"], idx: 0 };
    b.messages.push(bot);
    renderMessages();
    try {
      const r = await fetch("/api/search/web", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: intent.query, limit: 5 }),
      });
      const d = await r.json();
      bot.swipes[0] = d.results?.length ? d.results.map((x, i) => `${i + 1}. [${x.title}](${x.url})`).join("\n") : "Nenhum resultado.";
    } catch (err) {
      bot.swipes[0] = `Erro na busca: ${err.message}`;
    }
    saveBranches();
    renderMessages();
    return;
  }

  const userMsg = { role: "user", swipes: [text], idx: 0 };
  b.messages.push(userMsg);
  saveBranches();
  renderMessages();

  // Background input translation: translate user's actions/dialogue into bot's native language for much higher RP quality
  if ($("optAutoTranslate")?.checked && state.activeChar) {
    const botLang = detectBotLanguage(state.activeChar);
    const userLang = $("chatUserLang")?.value || "pt-BR";
    if (botLang !== userLang) {
      try {
        const translatedForBot = await translateViaLocalLlm(text, botLang, userLang);
        if (translatedForBot && translatedForBot.trim()) {
          userMsg.llmContent = translatedForBot;
          saveBranches();
        }
      } catch {}
    }
  }

  await streamAssistantReply();
}

// === BOT STUDIO ===
function updateStudioTokens() {
  const combined =
    $("bsName").value +
    $("bsDesc").value +
    $("bsPers").value +
    $("bsScen").value +
    $("bsFirst").value +
    $("bsExample").value +
    $("bsSysPrompt").value +
    $("bsPostHist").value +
    state.studioLore.map((e) => e.content).join("");
  $("studioTokenCount").textContent = `~${approxTokens(combined)} tokens`;
}

function renderStudioGreetings() {
  const el = $("bsGreetingsList");
  el.innerHTML = state.studioGreetings
    .map(
      (g, idx) => `
    <div class="greeting-item">
      <div style="display:flex;justify-content:space-between;align-items:center;">
        <span style="font-size:12px;color:var(--text-muted);">Saudação Alternativa #${idx + 1}</span>
        <button class="btn btn-sm btn-danger" data-del-g="${idx}">Remover</button>
      </div>
      <textarea class="small" rows="2" data-g="${idx}">${escapeHtml(g)}</textarea>
    </div>`
    )
    .join("");
  el.querySelectorAll("[data-g]").forEach((t) =>
    t.addEventListener("input", () => (state.studioGreetings[Number(t.dataset.g)] = t.value))
  );
  el.querySelectorAll("[data-del-g]").forEach((b) =>
    b.addEventListener("click", () => {
      state.studioGreetings.splice(Number(b.dataset.delG), 1);
      renderStudioGreetings();
    })
  );
}

function renderStudioLore() {
  const el = $("bsLoreList");
  el.innerHTML = state.studioLore
    .map(
      (entry, idx) => `
    <div class="lore-item">
      <div class="row-2">
        <label class="field">Chaves Primárias (vírgula)<input type="text" data-lk="${idx}" value="${escapeHtml((entry.keys || []).join(", "))}" /></label>
        <label class="field">Chaves Secundárias (opcional)<input type="text" data-lsk="${idx}" value="${escapeHtml((entry.secondary_keys || []).join(", "))}" /></label>
      </div>
      <div style="display:flex;gap:14px;align-items:center;flex-wrap:wrap;">
        <label class="check"><input type="checkbox" data-lc="${idx}" ${entry.constant ? "checked" : ""} /> Constante (sempre ativa)</label>
        <label class="check"><input type="checkbox" data-le="${idx}" ${entry.enabled !== false ? "checked" : ""} /> Ativada</label>
        <button class="btn btn-sm btn-danger" style="margin-left:auto;" data-del-l="${idx}">Remover</button>
      </div>
      <textarea class="small" rows="2" data-lcnt="${idx}" placeholder="Conteúdo do Lorebook...">${escapeHtml(entry.content || "")}</textarea>
    </div>`
    )
    .join("");

  el.querySelectorAll("[data-lk]").forEach((i) =>
    i.addEventListener("input", () => (state.studioLore[Number(i.dataset.lk)].keys = i.value.split(",").map((s) => s.trim()).filter(Boolean)))
  );
  el.querySelectorAll("[data-lsk]").forEach((i) =>
    i.addEventListener("input", () => {
      const e = state.studioLore[Number(i.dataset.lsk)];
      e.secondary_keys = i.value.split(",").map((s) => s.trim()).filter(Boolean);
      e.selective = e.secondary_keys.length > 0;
    })
  );
  el.querySelectorAll("[data-lc]").forEach((i) =>
    i.addEventListener("change", () => (state.studioLore[Number(i.dataset.lc)].constant = i.checked))
  );
  el.querySelectorAll("[data-le]").forEach((i) =>
    i.addEventListener("change", () => (state.studioLore[Number(i.dataset.le)].enabled = i.checked))
  );
  el.querySelectorAll("[data-lcnt]").forEach((i) =>
    i.addEventListener("input", () => {
      state.studioLore[Number(i.dataset.lcnt)].content = i.value;
      updateStudioTokens();
    })
  );
  el.querySelectorAll("[data-del-l]").forEach((b) =>
    b.addEventListener("click", () => {
      state.studioLore.splice(Number(b.dataset.delL), 1);
      renderStudioLore();
      updateStudioTokens();
    })
  );
}

function clearBotStudio() {
  state.studioBotId = null;
  state.studioAvatarBase64 = null;
  state.studioGreetings = [];
  state.studioLore = [];
  state.studioExtensions = {};
  $("bsName").value = "";
  $("bsCreator").value = "";
  $("bsTags").value = "";
  $("bsVersion").value = "1.0";
  $("bsDesc").value = "";
  $("bsPers").value = "";
  $("bsScen").value = "";
  $("bsFirst").value = "";
  $("bsExample").value = "";
  $("bsSysPrompt").value = "";
  $("bsPostHist").value = "";
  $("bsDepthPrompt").value = "";
  $("bsDepthNum").value = "4";
  $("bsNotes").value = "";
  $("studioAvatarBox").innerHTML = `<span style="color:var(--text-muted);font-size:13px;text-align:center;padding:12px;">Clique para escolher<br/>Avatar PNG/JPG</span>`;
  $("studioLoadBotSelect").value = "";
  renderStudioGreetings();
  renderStudioLore();
  updateStudioTokens();
}

function loadBotIntoStudio(id) {
  const c = state.characters.find((x) => x.id === id);
  if (!c) return clearBotStudio();
  state.studioBotId = c.id;
  state.studioAvatarBase64 = null;
  state.studioGreetings = [...(c.alternate_greetings || [])];
  state.studioLore = JSON.parse(JSON.stringify(c.character_book?.entries || []));
  state.studioExtensions = JSON.parse(JSON.stringify(c.extensions || {}));

  $("studioLoadBotSelect").value = c.id;
  $("bsName").value = c.name || "";
  $("bsCreator").value = c.creator || "";
  $("bsTags").value = (c.tags || []).join(", ");
  $("bsVersion").value = c.character_version || "1.0";
  $("bsDesc").value = c.description || "";
  $("bsPers").value = c.personality || "";
  $("bsScen").value = c.scenario || "";
  $("bsFirst").value = c.first_mes || "";
  $("bsExample").value = c.mes_example || "";
  $("bsSysPrompt").value = c.system_prompt || "";
  $("bsPostHist").value = c.post_history_instructions || "";
  $("bsDepthPrompt").value = c.extensions?.depth_prompt?.prompt || "";
  $("bsDepthNum").value = String(c.extensions?.depth_prompt?.depth ?? 4);
  $("bsNotes").value = c.creator_notes || "";
  $("studioAvatarBox").innerHTML = c.avatarFile
    ? `<img src="/avatars/${c.avatarFile}" />`
    : `<span style="color:var(--text-muted);font-size:13px;">Clique para escolher Avatar</span>`;
  renderStudioGreetings();
  renderStudioLore();
  updateStudioTokens();
}

async function saveBotFromStudio() {
  const name = $("bsName").value.trim();
  if (!name) return alert("Informe o nome do personagem.");
  const ext = { ...state.studioExtensions };
  if ($("bsDepthPrompt").value.trim()) {
    ext.depth_prompt = { prompt: $("bsDepthPrompt").value.trim(), depth: Number($("bsDepthNum").value || 4) };
  } else {
    delete ext.depth_prompt;
  }
  const existing = state.characters.find((c) => c.id === state.studioBotId);
  const payload = {
    id: state.studioBotId || undefined,
    avatarFile: existing?.avatarFile,
    avatarBase64: state.studioAvatarBase64 || undefined,
    name,
    creator: $("bsCreator").value.trim(),
    tags: $("bsTags").value.split(",").map((s) => s.trim()).filter(Boolean),
    character_version: $("bsVersion").value.trim() || "1.0",
    description: $("bsDesc").value,
    personality: $("bsPers").value,
    scenario: $("bsScen").value,
    first_mes: $("bsFirst").value,
    alternate_greetings: state.studioGreetings.filter((g) => g.trim()),
    mes_example: $("bsExample").value,
    system_prompt: $("bsSysPrompt").value,
    post_history_instructions: $("bsPostHist").value,
    creator_notes: $("bsNotes").value,
    character_book: state.studioLore.length ? { name: `${name} Lorebook`, entries: state.studioLore } : undefined,
    extensions: ext,
  };
  const res = await fetch("/api/characters", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const saved = await res.json();
  await refreshData();
  loadBotIntoStudio(saved.id);
  alert(`Bot "${saved.name}" salvo! Já disponível na Galeria e no LM Studio.`);
}

// === PERSONA STUDIO ===
function clearPersonaStudio() {
  state.personaStudioId = null;
  state.personaAvatarBase64 = null;
  $("psLoadSelect").value = "";
  $("psName").value = "";
  $("psTitle").value = "";
  if ($("psTags")) $("psTags").value = "";
  $("psDesc").value = "";
  $("psAvatarBox").innerHTML = `<span style="color:var(--text-muted);font-size:13px;text-align:center;padding:12px;">Avatar da Persona<br/>(opcional)</span>`;
  $("personaTokenCount").textContent = "~0 tokens";
}

function loadPersonaIntoStudio(id) {
  const p = state.personas.find((x) => x.id === id);
  if (!p) return clearPersonaStudio();
  state.personaStudioId = p.id;
  state.personaAvatarBase64 = null;
  $("psLoadSelect").value = p.id;
  $("psName").value = p.name || "";
  $("psTitle").value = p.title || "";
  if ($("psTags")) $("psTags").value = (p.tags || []).join(", ");
  $("psDesc").value = p.description || "";
  $("psAvatarBox").innerHTML = p.avatar
    ? `<img src="/persona-avatars/${p.avatar}" />`
    : `<span style="color:var(--text-muted);font-size:13px;">Clique para escolher Avatar</span>`;
  $("personaTokenCount").textContent = `~${approxTokens(p.name + p.title + p.description)} tokens`;
}

// === FILE HELPERS ===
function fileToBase64(file) {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] || "");
    reader.readAsDataURL(file);
  });
}

async function importCharacterFiles(files, openInStudio = false) {
  let last = null;
  for (const file of files) {
    const contentBase64 = await fileToBase64(file);
    const res = await fetch("/api/characters/import", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ filename: file.name, contentBase64 }),
    });
    const data = await res.json();
    if (!res.ok) alert(`Falha ao importar ${file.name}: ${data.error}`);
    else last = data;
  }
  await refreshData();
  if (openInStudio && last) loadBotIntoStudio(last.id);
}

// === REFRESH DATA ===
async function refreshData() {
  const [chars, personas, modelsRes, swarm, settings, iaData] = await Promise.all([
    fetch("/api/characters").then((r) => r.json()),
    fetch("/api/personas").then((r) => r.json()),
    fetch("/api/models").then((r) => r.json()),
    fetch("/api/swarmui/assets").then((r) => r.json()),
    fetch("/api/settings").then((r) => r.json()),
    fetch("/api/image-agent").then((r) => r.json()),
  ]);

  state.characters = chars;
  state.personas = personas;
  state.models = modelsRes.models || [];
  state.swarmModels = swarm.models || [];
  state.swarmLoras = swarm.loras || [];
  state.imageAgentProfiles = iaData.profiles || [];
  state.activeImageAgentId = iaData.activeId || state.imageAgentProfiles[0]?.id || null;

  if ($("iaTagStats") && iaData.stats) {
    $("iaTagStats").textContent = `SwarmUI Tags carregadas: ${iaData.stats.danbooruCount.toLocaleString()} Danbooru + ${iaData.stats.r34Count.toLocaleString()} Rule34 + Tags BotBooru do Card.`;
  }
  const iaOpts = state.imageAgentProfiles
    .map((p) => `<option value="${escapeHtml(p.id)}" ${p.id === state.activeImageAgentId ? "selected" : ""}>${escapeHtml(p.name)}</option>`)
    .join("");
  if ($("iaProfileSelect")) $("iaProfileSelect").innerHTML = iaOpts;
  if ($("chatImageAgentSelect")) $("chatImageAgentSelect").innerHTML = iaOpts;
  if ($("iaModelSelect")) {
    $("iaModelSelect").innerHTML =
      `<option value="">(usar o mesmo modelo do chat)</option>` +
      state.models.map((m) => `<option value="${escapeHtml(m)}">${escapeHtml(m)}</option>`).join("");
  }
  loadImageAgentIntoEditor(state.activeImageAgentId);

  $("lmsDot").className = `dot ${modelsRes.online ? "online" : ""}`;
  $("lmsStatusText").textContent = modelsRes.online
    ? `LM Studio (${state.models.length} modelo${state.models.length === 1 ? "" : "s"})`
    : "LM Studio Offline";

  $("booruAuthStatus").textContent = settings.hasBotbooruToken
    ? `Conta: @${settings.botbooruUsername || "logado"} ✓`
    : settings.hasBotbooruCookie
    ? "Conta: Cookie ativo ✓"
    : "Conta: Visitante";
  $("memoryIntervalInput").value = String(settings.memoryInterval ?? 25);
  $("optAutoIllustrate").checked = Boolean(settings.autoIllustrate);
  if ($("optAutoTranslate")) $("optAutoTranslate").checked = Boolean(settings.autoTranslate);
  if ($("chatUserLang")) $("chatUserLang").value = settings.chatUserLang || "pt-BR";

  const curModel = $("modelSelect").value;
  $("modelSelect").innerHTML = state.models.length
    ? state.models.map((m) => `<option value="${escapeHtml(m)}">${escapeHtml(m)}</option>`).join("")
    : `<option value="">(nenhum modelo carregado)</option>`;
  if (curModel && state.models.includes(curModel)) $("modelSelect").value = curModel;

  const curPersona = $("personaSelect").value;
  $("personaSelect").innerHTML =
    `<option value="">(sem persona)</option>` +
    personas.map((p) => `<option value="${p.id}">${escapeHtml(p.name)}</option>`).join("");
  if (curPersona) $("personaSelect").value = curPersona;
  else if (personas.length) $("personaSelect").value = personas[0].id;

  $("studioLoadBotSelect").innerHTML =
    `<option value="">(Novo Bot)</option>` +
    chars.map((c) => `<option value="${c.id}">${escapeHtml(c.name)}</option>`).join("");
  if (state.studioBotId) $("studioLoadBotSelect").value = state.studioBotId;

  $("psLoadSelect").innerHTML =
    `<option value="">(Nova Persona)</option>` +
    personas.map((p) => `<option value="${p.id}">${escapeHtml(p.name)}</option>`).join("");
  if (state.personaStudioId) $("psLoadSelect").value = state.personaStudioId;
  renderSavedPersonasList();

  $("swarmModelSelect").innerHTML =
    `<option value="">(padrão do SwarmUI)</option>` +
    state.swarmModels.map((m) => `<option value="${escapeHtml(m)}">${escapeHtml(m)}</option>`).join("");

  // Apply persisted Default LLM & Default SwarmUI settings on initial load
  const def = settings.defaults || {};
  state.rpModePrompts = { ...DEFAULT_RP_MODE_PROMPTS, ...(def.rpModePrompts || {}) };
  const activeRpMode = def.rpMode || $("llmRpModeSelect")?.value || "story";
  const savedLoras = Array.isArray(def.swarmLoras) && def.swarmLoras.length
    ? def.swarmLoras
    : [
        { name: def.swarmLora1 || "none", weight: def.swarmLora1W ?? 0.85 },
        { name: def.swarmLora2 || "none", weight: def.swarmLora2W ?? 0.85 },
      ];

  if (!state.defaultsApplied) {
    state.defaultsApplied = true;
    if (def.llmModel && state.models.includes(def.llmModel)) $("modelSelect").value = def.llmModel;
    if ($("llmRpModeSelect")) $("llmRpModeSelect").value = activeRpMode;
    if (def.temperature != null) { $("tempRange").value = String(def.temperature); $("tempVal").textContent = String(def.temperature); }
    if (def.maxTokens != null) { $("maxTokensInput").value = String(def.maxTokens); syncMaxTokenPills(def.maxTokens); }
    if (def.respLength) $("respLengthSelect").value = def.respLength;
    if ($("optLlmThinking")) $("optLlmThinking").checked = Boolean(def.llmThinking);
    if (def.swarmModel && state.swarmModels.includes(def.swarmModel)) $("swarmModelSelect").value = def.swarmModel;
    if (def.swarmBaseSize && $("swarmBaseSize")) $("swarmBaseSize").value = String(def.swarmBaseSize);
    if (def.swarmAspectMode && $("swarmAspectMode")) $("swarmAspectMode").value = def.swarmAspectMode;
    if (def.swarmCustomW && $("swarmCustomW")) $("swarmCustomW").value = String(def.swarmCustomW);
    if (def.swarmCustomH && $("swarmCustomH")) $("swarmCustomH").value = String(def.swarmCustomH);
    if (def.swarmSteps != null) $("swarmStepsInput").value = String(def.swarmSteps);
    if (def.swarmCfg != null) $("swarmCfgInput").value = String(def.swarmCfg);
    if ($("optSwarmLcmPreset")) $("optSwarmLcmPreset").checked = Boolean(def.swarmLcmPreset);
    if (def.swarmNeg != null) $("swarmNegInput").value = def.swarmNeg;
    if (def.swarmStyle != null) $("swarmStyleInput").value = def.swarmStyle;
    renderLoraSlots("swarmLorasContainer", "addSwarmLoraBtn", savedLoras);
    updateSwarmResPreview();
    updateSwarmLcmInfo();
  } else if ($("swarmLorasContainer") && $("swarmLorasContainer").children.length === 0) {
    renderLoraSlots("swarmLorasContainer", "addSwarmLoraBtn", savedLoras);
    updateSwarmResPreview();
    updateSwarmLcmInfo();
  } else {
    updateSwarmLcmInfo();
  }

  // Sync settings view fields
  if ($("cfgLlmBackend")) $("cfgLlmBackend").value = settings.llmBackend || "lmstudio";
  if ($("cfgLmsUrl")) $("cfgLmsUrl").value = settings.lmsUrl || "http://127.0.0.1:1234";
  if ($("cfgLlmApiKey")) $("cfgLlmApiKey").placeholder = settings.hasLlmApiKey ? "•••••••• (salva — digite para alterar)" : "sk-... (opcional)";
  if ($("cfgSwarmUrl")) $("cfgSwarmUrl").value = settings.swarmUrl || "http://127.0.0.1:7801";
  if ($("cfgSwarmDir")) $("cfgSwarmDir").value = settings.swarmDir || "";
  if ($("cfgTagStatsText") && settings.tagStats) {
    $("cfgTagStatsText").textContent = `${settings.tagStats.danbooruCount.toLocaleString()} Danbooru + ${settings.tagStats.r34Count.toLocaleString()} R34 (${(settings.tagStats.sources || []).join(", ")})`;
  }
  if ($("cfgMemInterval")) $("cfgMemInterval").value = String(settings.memoryInterval ?? 25);
  if ($("cfgAutoIllustrate")) $("cfgAutoIllustrate").checked = Boolean(settings.autoIllustrate);
  if ($("cfgAutoTranslate")) $("cfgAutoTranslate").checked = Boolean(settings.autoTranslate);
  if ($("cfgChatUserLang")) $("cfgChatUserLang").value = settings.chatUserLang || "pt-BR";
  if ($("cfgLlmRpMode")) $("cfgLlmRpMode").value = activeRpMode;
  if ($("cfgLlmRpModePrompt")) $("cfgLlmRpModePrompt").value = state.rpModePrompts[activeRpMode] ?? DEFAULT_RP_MODE_PROMPTS[activeRpMode] ?? "";
  if ($("cfgDefLlmModel")) {
    $("cfgDefLlmModel").innerHTML = $("modelSelect").innerHTML;
    $("cfgDefLlmModel").value = def.llmModel || $("modelSelect").value || "";
  }
  if ($("cfgDefTemp")) {
    const t = def.temperature ?? Number($("tempRange").value || 0.85);
    $("cfgDefTemp").value = String(t);
    $("cfgDefTempVal").textContent = String(t);
  }
  if ($("cfgDefMaxTok")) $("cfgDefMaxTok").value = String(def.maxTokens ?? Number($("maxTokensInput").value || 4096));
  if ($("cfgDefRespLen")) $("cfgDefRespLen").value = def.respLength || $("respLengthSelect").value || "none";
  if ($("cfgDefSwarmModel")) {
    $("cfgDefSwarmModel").innerHTML = $("swarmModelSelect").innerHTML;
    $("cfgDefSwarmModel").value = def.swarmModel || $("swarmModelSelect").value || "";
  }
  if ($("cfgDefSwarmBaseSize")) $("cfgDefSwarmBaseSize").value = String(def.swarmBaseSize || $("swarmBaseSize")?.value || 1024);
  if ($("cfgDefSwarmAspect")) {
    $("cfgDefSwarmAspect").value = def.swarmAspectMode || $("swarmAspectMode")?.value || "portrait";
    if ($("cfgDefCustomResWrap")) $("cfgDefCustomResWrap").style.display = $("cfgDefSwarmAspect").value === "custom" ? "grid" : "none";
  }
  if ($("cfgDefSwarmCustomW")) $("cfgDefSwarmCustomW").value = String(def.swarmCustomW || 832);
  if ($("cfgDefSwarmCustomH")) $("cfgDefSwarmCustomH").value = String(def.swarmCustomH || 1216);
  if ($("cfgDefSwarmSteps")) $("cfgDefSwarmSteps").value = String(def.swarmSteps ?? 20);
  if ($("cfgDefSwarmCfg")) $("cfgDefSwarmCfg").value = String(def.swarmCfg ?? 5.5);
  if ($("cfgDefSwarmLcmPreset")) $("cfgDefSwarmLcmPreset").checked = Boolean(def.swarmLcmPreset);
  renderLoraSlots("cfgDefLorasContainer", "cfgAddDefLoraBtn", savedLoras);
  if ($("cfgDefSwarmStyle")) $("cfgDefSwarmStyle").value = def.swarmStyle ?? $("swarmStyleInput").value;
  if ($("cfgDefSwarmNeg")) $("cfgDefSwarmNeg").value = def.swarmNeg ?? $("swarmNegInput").value;

  if (settings.uiPrefs && Object.keys(settings.uiPrefs).length > 0) {
    applyUiPrefs(settings.uiPrefs);
  }
  window.LT_I18N?.applyI18n();

  renderGallery();
}

// === EVENT BINDINGS ===
document.querySelectorAll(".nav-btn").forEach((b) => b.addEventListener("click", () => switchView(b.dataset.view)));
$("studioModeTabs")?.querySelectorAll("[data-studio-tab]").forEach((b) =>
  b.addEventListener("click", () => switchStudioTab(b.dataset.studioTab))
);
$("galleryModeTabs")?.querySelectorAll("[data-gallery-tab]").forEach((b) =>
  b.addEventListener("click", () => {
    state.galleryMode = b.dataset.galleryTab;
    state.selectedTagFilters.clear();
    $("galleryModeTabs").querySelectorAll("[data-gallery-tab]").forEach((x) =>
      x.classList.toggle("active", x.dataset.galleryTab === state.galleryMode)
    );
    renderGallery();
  })
);
$("goNewBotBtn").addEventListener("click", () => {
  if (state.galleryMode === "personas") {
    clearPersonaStudio();
    switchView("persona-studio");
  } else {
    clearBotStudio();
    switchView("bot-studio");
  }
});
$("gallerySearch").addEventListener("input", renderGallery);
if ($("gallerySortSelect")) {
  const savedSort = localStorage.getItem("lt_gallery_sort");
  if (savedSort) $("gallerySortSelect").value = savedSort;
  $("gallerySortSelect").addEventListener("change", () => {
    try { localStorage.setItem("lt_gallery_sort", $("gallerySortSelect").value); } catch {}
    renderGallery();
  });
}

// Chat events
$("sendBtn").addEventListener("click", sendMessage);
$("msgInput").addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); sendMessage(); }
});
document.querySelectorAll(".quick-bar .msg-act-btn").forEach((b) =>
  b.addEventListener("click", () => { $("msgInput").value = b.dataset.prefix; $("msgInput").focus(); })
);
$("tempRange").addEventListener("input", () => ($("tempVal").textContent = $("tempRange").value));
$("bgUrlInput").addEventListener("input", updateBackground);
$("bgBlurRange").addEventListener("input", updateBackground);
$("bgOpacityRange").addEventListener("input", updateBackground);
$("illustrateBtn").addEventListener("click", () => illustrateSceneFaithfully());

$("branchSelect").addEventListener("change", () => {
  state.activeBranchId = $("branchSelect").value;
  syncPersonaForBranch(activeBranch());
  updateMemoryUI();
  renderMessages();
});

$("personaSelect")?.addEventListener("change", () => {
  const b = activeBranch();
  if (b && state.activeChar) {
    b.personaId = $("personaSelect").value || "";
    saveBranches();
    renderMessages();
  }
});

function createNewBranchWithPersona(personaId, customName = "") {
  if (!state.activeChar) return;
  const id = `branch-${Date.now()}`;
  if ($("personaSelect")) $("personaSelect").value = personaId || "";
  const chosenName = customName.trim() || `Chat ${state.branches.length + 1}`;
  state.branches.push({
    id,
    name: chosenName,
    personaId: personaId || "",
    messages: makeInitialMessages(state.activeChar),
    memorySummary: "",
    coreFacts: [],
    chapters: [],
    lastSummarizedCount: 0,
  });
  state.activeBranchId = id;
  saveBranches();
  renderBranchSelector();
  updateMemoryUI();
  renderMessages();
  refreshChatsHub();
  autoTranslateGreetingIfEnabled(activeBranch(), state.activeChar);
}

async function openBotWithPersonaPicker(charId) {
  const char = state.characters.find((c) => c.id === charId);
  if (!char) return;
  const branches = await loadBranches(char);
  const rememberedPid = typeof branches[0]?.personaId === "string"
    ? branches[0].personaId
    : ($("personaSelect")?.value || "");

  const modalTitle = $("newChatPersonaBackdrop")?.querySelector("h3");
  if (modalTitle) modalTitle.textContent = `💬 ${char.name} — Escolher Persona`;
  const nameField = $("newChatNameInput")?.closest("label");
  if (nameField) nameField.style.display = "none";

  const listEl = $("newChatPersonaList");
  const items = [
    { id: "", name: "Sem Persona (Padrão)", title: "Usar nome padrão 'Você / User'", avatar: "" },
    ...state.personas,
  ];
  listEl.innerHTML = items
    .map(
      (p) => `
    <div data-pick-open-persona="${escapeHtml(p.id)}" style="display:flex;align-items:center;gap:10px;padding:9px 11px;border-radius:9px;background:var(--bg-card);border:1.5px solid ${rememberedPid === p.id ? "var(--accent)" : "var(--border)"};cursor:pointer;transition:0.15s;">
      <div class="avatar" style="width:36px;height:36px;font-size:13px;">
        ${p.avatar ? `<img src="/persona-avatars/${p.avatar}" />` : escapeHtml((p.name || "?")[0].toUpperCase())}
      </div>
      <div style="min-width:0;flex:1;">
        <div style="font-size:13px;font-weight:700;color:var(--text);">${escapeHtml(p.name)} ${rememberedPid === p.id ? '<span style="font-size:10.5px;color:var(--ok);">● Usada neste bot</span>' : ""}</div>
        ${p.title ? `<div style="font-size:11px;color:var(--text-muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(p.title)}</div>` : ""}
      </div>
      <span class="btn btn-sm btn-primary">Conversar</span>
    </div>`
    )
    .join("");

  listEl.querySelectorAll("[data-pick-open-persona]").forEach((row) =>
    row.addEventListener("click", async () => {
      const pid = row.dataset.pickOpenPersona;
      $("newChatPersonaBackdrop").classList.remove("open");
      if ($("personaSelect")) $("personaSelect").value = pid;
      await openCharacter(charId);
      const b = activeBranch();
      if (b) {
        const changed = b.personaId !== pid;
        b.personaId = pid;
        // If this is a fresh chat (only greeting message, no user reply yet), refresh greeting macros with the chosen persona
        if (changed && b.messages.length === 1 && b.messages[0].role === "assistant") {
          b.messages = makeInitialMessages(char);
        }
        saveBranches();
        renderMessages();
        autoTranslateGreetingIfEnabled(b, char);
      }
    })
  );
  $("newChatPersonaBackdrop").classList.add("open");
}

function openNewChatPersonaModal() {
  if (!state.activeChar) return alert("Selecione um personagem primeiro na aba Galeria.");
  const modalTitle = $("newChatPersonaBackdrop")?.querySelector("h3");
  if (modalTitle) modalTitle.textContent = "💬 Novo Chat — Escolher Persona";
  const nameField = $("newChatNameInput")?.closest("label");
  if (nameField) nameField.style.display = "flex";
  const listEl = $("newChatPersonaList");
  const curPid = $("personaSelect")?.value || "";
  if ($("newChatNameInput")) $("newChatNameInput").value = `Chat ${state.branches.length + 1}`;

  const items = [
    { id: "", name: "Sem Persona (Padrão)", title: "Usar nome padrão 'Você / User'", avatar: "" },
    ...state.personas,
  ];
  listEl.innerHTML = items
    .map(
      (p) => `
    <div data-pick-new-persona="${escapeHtml(p.id)}" style="display:flex;align-items:center;gap:10px;padding:9px 11px;border-radius:9px;background:var(--bg-card);border:1.5px solid ${curPid === p.id ? "var(--accent)" : "var(--border)"};cursor:pointer;transition:0.15s;">
      <div class="avatar" style="width:36px;height:36px;font-size:13px;">
        ${p.avatar ? `<img src="/persona-avatars/${p.avatar}" />` : escapeHtml((p.name || "?")[0].toUpperCase())}
      </div>
      <div style="min-width:0;flex:1;">
        <div style="font-size:13px;font-weight:700;color:var(--text);">${escapeHtml(p.name)} ${curPid === p.id ? '<span style="font-size:10.5px;color:var(--ok);">● Atual</span>' : ""}</div>
        ${p.title ? `<div style="font-size:11px;color:var(--text-muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(p.title)}</div>` : ""}
      </div>
      <span class="btn btn-sm btn-primary">Usar</span>
    </div>`
    )
    .join("");

  listEl.querySelectorAll("[data-pick-new-persona]").forEach((row) =>
    row.addEventListener("click", () => {
      const pid = row.dataset.pickNewPersona;
      const customName = $("newChatNameInput")?.value || "";
      $("newChatPersonaBackdrop").classList.remove("open");
      createNewBranchWithPersona(pid, customName);
    })
  );
  $("newChatPersonaBackdrop").classList.add("open");
}

$("newBranchBtn").addEventListener("click", openNewChatPersonaModal);
$("closeNewChatModalBtn")?.addEventListener("click", () => $("newChatPersonaBackdrop")?.classList.remove("open"));
$("newChatPersonaBackdrop")?.addEventListener("click", (e) => {
  if (e.target === $("newChatPersonaBackdrop")) $("newChatPersonaBackdrop").classList.remove("open");
});

// Memory controls
$("memoryIntervalInput").addEventListener("change", () => {
  fetch("/api/settings", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ memoryInterval: Number($("memoryIntervalInput").value || 25) }),
  });
  updateMemoryUI();
});
$("optAutoIllustrate").addEventListener("change", () => {
  fetch("/api/settings", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ autoIllustrate: $("optAutoIllustrate").checked }),
  });
});
$("optAutoTranslate")?.addEventListener("change", () => {
  const val = $("optAutoTranslate").checked;
  if ($("cfgAutoTranslate")) $("cfgAutoTranslate").checked = val;
  fetch("/api/settings", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ autoTranslate: val }),
  });
});
$("chatUserLang")?.addEventListener("change", () => {
  const val = $("chatUserLang").value;
  if ($("cfgChatUserLang")) $("cfgChatUserLang").value = val;
  fetch("/api/settings", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chatUserLang: val }),
  });
});
$("memorySummaryBox").addEventListener("input", () => {
  const b = activeBranch();
  if (b) { b.memorySummary = $("memorySummaryBox").value; saveBranches(); }
});
$("coreFactsBox")?.addEventListener("input", () => {
  const b = activeBranch();
  if (b) {
    b.coreFacts = $("coreFactsBox").value.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
    saveBranches();
  }
});
$("summarizeNowBtn").addEventListener("click", () => summarizeMemory(true));
$("clearMemoryBtn").addEventListener("click", () => {
  const b = activeBranch();
  if (!b || !confirm("Limpar Estado do Mundo, Cânone e Capítulos deste chat?")) return;
  b.memorySummary = "";
  b.coreFacts = [];
  b.chapters = [];
  b.lastSummarizedCount = b.messages.length;
  saveBranches();
  updateMemoryUI();
});

// Chat Export / Import
$("exportChatBtn").addEventListener("click", () => {
  const b = activeBranch();
  if (!b || !state.activeChar) return;
  const blob = new Blob([JSON.stringify(b, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `${state.activeChar.name}-${b.name}.json`;
  a.click();
});
$("importChatBtn").addEventListener("click", () => $("importChatInput").click());
$("importChatInput").addEventListener("change", async (e) => {
  const file = e.target.files[0];
  if (!file || !state.activeChar) return;
  try {
    const parsed = JSON.parse(await file.text());
    const id = `import-${Date.now()}`;
    state.branches.push({
      id,
      name: parsed.name || file.name.replace(/\.json$/i, ""),
      messages: parsed.messages || [],
      memorySummary: parsed.memorySummary || "",
      lastSummarizedCount: parsed.lastSummarizedCount || 0,
    });
    state.activeBranchId = id;
    saveBranches();
    renderBranchSelector();
    updateMemoryUI();
    renderMessages();
  } catch (err) {
    alert("JSON de chat inválido: " + err.message);
  }
});

// Gallery Drag & Drop
const dz = $("dropzone");
$("importBtn").addEventListener("click", () => $("importFileInput").click());
dz.addEventListener("click", () => $("importFileInput").click());
$("importFileInput").addEventListener("change", (e) => importCharacterFiles(e.target.files));
dz.addEventListener("dragover", (e) => { e.preventDefault(); dz.classList.add("dragover"); });
dz.addEventListener("dragleave", () => dz.classList.remove("dragover"));
dz.addEventListener("drop", (e) => { e.preventDefault(); dz.classList.remove("dragover"); importCharacterFiles(e.dataTransfer.files); });

// Bot Studio events
$("studioLoadBotSelect").addEventListener("change", () => loadBotIntoStudio($("studioLoadBotSelect").value));
$("studioNewBotBtn").addEventListener("click", clearBotStudio);
$("studioSaveBotBtn").addEventListener("click", saveBotFromStudio);
$("studioImportBtn").addEventListener("click", () => $("studioImportFile").click());
$("studioImportFile").addEventListener("change", (e) => importCharacterFiles(e.target.files, true));
$("studioAvatarBox").addEventListener("click", () => $("studioAvatarFile").click());
$("studioAvatarFile").addEventListener("change", async (e) => {
  const f = e.target.files[0];
  if (!f) return;
  const b64 = await fileToBase64(f);
  state.studioAvatarBase64 = b64;
  $("studioAvatarBox").innerHTML = `<img src="data:${f.type};base64,${b64}" />`;
});
$("studioExportPngBtn").addEventListener("click", () => {
  if (!state.studioBotId) return alert("Salve o bot primeiro para exportar em .PNG.");
  window.location.href = `/api/characters/${state.studioBotId}/export/png`;
});
$("studioExportJsonBtn").addEventListener("click", () => {
  if (!state.studioBotId) return alert("Salve o bot primeiro para exportar em .JSON.");
  window.location.href = `/api/characters/${state.studioBotId}/export/json`;
});
$("studioDeleteBotBtn").addEventListener("click", async () => {
  if (!state.studioBotId || !confirm("Apagar este bot permanentemente?")) return;
  await fetch(`/api/characters/${state.studioBotId}`, { method: "DELETE" });
  clearBotStudio();
  await refreshData();
});
$("addGreetingBtn").addEventListener("click", () => { state.studioGreetings.push(""); renderStudioGreetings(); });
$("addLoreBtn").addEventListener("click", () => {
  state.studioLore.push({ keys: [], secondary_keys: [], selective: false, constant: false, enabled: true, insertion_order: 100, content: "" });
  renderStudioLore();
});
["bsName", "bsDesc", "bsPers", "bsScen", "bsFirst", "bsExample", "bsSysPrompt", "bsPostHist"].forEach((id) =>
  $(id).addEventListener("input", updateStudioTokens)
);

async function runStudioAutoTags(target) {
  const isPersona = target === "persona";
  const btn = $(isPersona ? "psAutoTagsBtn" : "bsAutoTagsBtn");
  const tagsInput = $(isPersona ? "psTags" : "bsTags");
  if (!btn || !tagsInput) return;

  const payload = isPersona
    ? {
        target: "persona",
        name: $("psName")?.value.trim() || "",
        title: $("psTitle")?.value.trim() || "",
        description: $("psDesc")?.value.trim() || "",
        existingTags: tagsInput.value.split(",").map((s) => s.trim()).filter(Boolean),
        model: $("modelSelect")?.value || undefined,
      }
    : {
        target: "bot",
        name: $("bsName")?.value.trim() || "",
        description: $("bsDesc")?.value.trim() || "",
        personality: $("bsPers")?.value.trim() || "",
        scenario: $("bsScen")?.value.trim() || "",
        first_mes: $("bsFirst")?.value.trim() || "",
        existingTags: tagsInput.value.split(",").map((s) => s.trim()).filter(Boolean),
        model: $("modelSelect")?.value || undefined,
      };

  const origLabel = btn.textContent;
  btn.disabled = true;
  btn.textContent = "Gerando...";
  try {
    const res = await fetch("/api/studio/auto-tags", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Falha ao gerar tags");
    if (Array.isArray(data.tags) && data.tags.length) {
      tagsInput.value = data.tags.join(", ");
    } else {
      alert("Nenhuma tag sugerida — adicione mais detalhes na descrição ou cenário.");
    }
  } catch (err) {
    alert(`Erro no Auto-Tags: ${err.message}`);
  } finally {
    btn.disabled = false;
    btn.textContent = origLabel;
  }
}

$("bsAutoTagsBtn")?.addEventListener("click", () => runStudioAutoTags("bot"));
$("psAutoTagsBtn")?.addEventListener("click", () => runStudioAutoTags("persona"));

// Persona Studio events
$("psLoadSelect").addEventListener("change", () => loadPersonaIntoStudio($("psLoadSelect").value));
$("psNewBtn").addEventListener("click", clearPersonaStudio);
$("psAvatarBox").addEventListener("click", () => $("psAvatarFile").click());
$("psAvatarFile").addEventListener("change", async (e) => {
  const f = e.target.files[0];
  if (!f) return;
  const b64 = await fileToBase64(f);
  state.personaAvatarBase64 = b64;
  $("psAvatarBox").innerHTML = `<img src="data:${f.type};base64,${b64}" />`;
});
["psName", "psTitle", "psDesc"].forEach((id) =>
  $(id).addEventListener("input", () => {
    $("personaTokenCount").textContent = `~${approxTokens($("psName").value + $("psTitle").value + $("psDesc").value)} tokens`;
  })
);
$("psSaveBtn").addEventListener("click", async () => {
  const name = $("psName").value.trim();
  if (!name) return alert("Informe o nome da persona.");
  const existing = state.personas.find((p) => p.id === state.personaStudioId);
  const res = await fetch("/api/personas", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      id: state.personaStudioId || undefined,
      name,
      title: $("psTitle").value.trim(),
      tags: ($("psTags")?.value || "").split(",").map((s) => s.trim()).filter(Boolean),
      description: $("psDesc").value,
      avatar: existing?.avatar,
      avatarBase64: state.personaAvatarBase64 || undefined,
    }),
  });
  const saved = await res.json();
  await refreshData();
  loadPersonaIntoStudio(saved.id);
  alert(`Persona "${saved.name}" salva!`);
});
function renderSavedPersonasList() {
  const box = $("psSavedList");
  if (!box) return;
  if (!state.personas.length) {
    box.innerHTML = `<div style="font-size:11.5px;color:var(--text-muted);">Nenhuma persona salva ainda.</div>`;
    return;
  }
  box.innerHTML = state.personas
    .map(
      (p) => `
    <div style="display:flex;align-items:center;gap:8px;padding:6px 8px;border-radius:7px;background:var(--bg);border:1px solid ${state.personaStudioId === p.id ? "var(--accent)" : "var(--border)"};">
      <div class="avatar" style="width:28px;height:28px;font-size:11px;cursor:pointer;" data-ps-edit="${p.id}">
        ${p.avatar ? `<img src="/persona-avatars/${p.avatar}" />` : escapeHtml((p.name || "?")[0].toUpperCase())}
      </div>
      <div style="min-width:0;flex:1;cursor:pointer;" data-ps-edit="${p.id}">
        <div style="font-size:12px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(p.name)}</div>
        ${p.title ? `<div style="font-size:10.5px;color:var(--text-muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(p.title)}</div>` : ""}
      </div>
      <button type="button" class="msg-act-btn" style="color:#fca5a5;padding:3px 6px;" title="Apagar persona" data-ps-del="${p.id}" data-ps-name="${escapeHtml(p.name)}">🗑</button>
    </div>`
    )
    .join("");
  box.querySelectorAll("[data-ps-edit]").forEach((el) =>
    el.addEventListener("click", () => {
      loadPersonaIntoStudio(el.dataset.psEdit);
      renderSavedPersonasList();
    })
  );
  box.querySelectorAll("[data-ps-del]").forEach((btn) =>
    btn.addEventListener("click", async (e) => {
      e.stopPropagation();
      const id = btn.dataset.psDel;
      const name = btn.dataset.psName;
      if (!confirm(`Apagar a persona "${name}" permanentemente?`)) return;
      await fetch(`/api/personas/${encodeURIComponent(id)}`, { method: "DELETE" });
      if (state.personaStudioId === id) clearPersonaStudio();
      await refreshData();
    })
  );
}

$("psDeleteBtn").addEventListener("click", async () => {
  const id = state.personaStudioId || $("psLoadSelect")?.value;
  if (!id) return alert("Selecione uma persona para apagar.");
  const p = state.personas.find((x) => x.id === id);
  if (!confirm(`Apagar a persona "${p?.name || "selecionada"}" permanentemente?`)) return;
  await fetch(`/api/personas/${encodeURIComponent(id)}`, { method: "DELETE" });
  clearPersonaStudio();
  await refreshData();
});
$("psExportBtn").addEventListener("click", () => {
  const p = state.personas.find((x) => x.id === state.personaStudioId);
  if (!p) return alert("Salve ou selecione uma persona primeiro.");
  const blob = new Blob([JSON.stringify(p, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `${p.name}.json`;
  a.click();
});
$("psImportBtn").addEventListener("click", () => $("psImportFile").click());
$("psImportFile").addEventListener("change", async (e) => {
  const f = e.target.files[0];
  if (!f) return;
  const text = await f.text();
  let name = f.name.replace(/\.[^.]+$/, "");
  let title = "";
  let description = text;
  if (f.name.toLowerCase().endsWith(".json")) {
    const parsed = JSON.parse(text);
    const d = parsed.data ?? parsed;
    name = d.name || name;
    title = d.title || "";
    description = d.description || d.persona || "";
  }
  const res = await fetch("/api/personas", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name, title, description }),
  });
  const saved = await res.json();
  await refreshData();
  loadPersonaIntoStudio(saved.id);
});

// === BOTBOORU AUTHENTIC GALLERY (CLICKABLE TAG FILTERS + AUTOCOMPLETE + COLOR CATEGORIES + PERSONA IMPORT) ===
const booruState = {
  sort: "latest",
  page: 1,
  limit: 24,
  unlimited: false,
  offset: 0,
  total: 0,
  loading: false,
  hasMore: true,
  loadedOnce: false,
  tagCatMap: new Map(),
};

function getBooruTagColorClass(rawToken, explicitCat = "") {
  const tk = String(rawToken || "").trim();
  if (!tk) return "btag-cat-General";
  if (tk.startsWith("-")) return "btag-cat-Exclude";
  if (/^(creator|writer|criador):/i.test(tk)) return "btag-cat-Writer";
  if (/^(artist|name):/i.test(tk)) return "btag-cat-Artist";
  const clean = tk.replace(/^[~-]/, "").toLowerCase();
  const cat = explicitCat || booruState.tagCatMap.get(clean) || "";
  if (cat === "Writer") return "btag-cat-Writer";
  if (/^(nsfl|gore|noncon)$/i.test(clean) || cat === "NSFL") return "btag-cat-NSFL";
  if (/^(nsfw|smut|erotica|bdsm|fetish|dubcon|futa|hentai|netorare|ntr|hypnosis)$/i.test(clean) || cat === "NSFW") return "btag-cat-NSFW";
  if (cat === "Scenarios") return "btag-cat-Scenarios";
  if (cat === "Meta") return "btag-cat-Meta";
  if (cat === "Auto") return "btag-cat-Auto";
  if (cat === "Artist") return "btag-cat-Artist";
  if (cat === "Character") return "btag-cat-Character";
  return "btag-cat-General";
}

function addBooruTagFilter(rawTag) {
  const tag = String(rawTag || "").trim().replace(/\s+/g, "_");
  if (!tag) return;
  const inp = $("booruSearchInput");
  const tokens = inp.value.trim().split(/\s+/).filter(Boolean);
  if (!tokens.some((t) => t.toLowerCase() === tag.toLowerCase())) {
    tokens.push(tag);
    inp.value = tokens.join(" ");
  }
  booruState.page = 1;
  booruState.offset = 0;
  doBooruSearch(false);
}

function removeBooruTagFilter(rawTag) {
  const inp = $("booruSearchInput");
  const tokens = inp.value.trim().split(/\s+/).filter((t) => t.toLowerCase() !== String(rawTag || "").toLowerCase());
  inp.value = tokens.join(" ");
  booruState.page = 1;
  booruState.offset = 0;
  doBooruSearch(false);
}

function renderBooruActiveTags() {
  const bar = $("booruActiveTagsBar");
  if (!bar) return;
  const tokens = ($("booruSearchInput")?.value || "").trim().split(/\s+/).filter(Boolean);
  const freeText = ($("booruWritingInput")?.value || "").trim();
  if (!tokens.length && !freeText) {
    bar.classList.remove("has-tags");
    bar.innerHTML = "";
    return;
  }
  bar.classList.add("has-tags");
  const parts = [];
  if (tokens.length) {
    parts.push(`<span style="color:var(--text-muted);font-weight:600;">🏷 Tags:</span>`);
    for (const tk of tokens) {
      const cls = getBooruTagColorClass(tk);
      parts.push(`<button type="button" class="booru-active-chip ${cls}" data-remove-booru-tag="${escapeHtml(tk)}">${escapeHtml(tk)} ✕</button>`);
    }
  }
  if (freeText) {
    parts.push(`<span style="color:var(--text-muted);font-weight:600;margin-left:4px;">📝 Texto:</span>`);
    parts.push(`<button type="button" class="booru-active-chip btag-cat-Text" id="booruClearFreeTextBtn">"${escapeHtml(freeText)}" ✕</button>`);
  }
  parts.push(`<button type="button" class="btn btn-sm" id="booruClearChipsBtn">Limpar todos</button>`);
  bar.innerHTML = parts.join("");

  bar.querySelectorAll("[data-remove-booru-tag]").forEach((btn) =>
    btn.addEventListener("click", () => removeBooruTagFilter(btn.dataset.removeBooruTag))
  );
  $("booruClearFreeTextBtn")?.addEventListener("click", () => {
    $("booruWritingInput").value = "";
    booruState.page = 1;
    booruState.offset = 0;
    doBooruSearch(false);
  });
  $("booruClearChipsBtn")?.addEventListener("click", () => {
    $("booruSearchInput").value = "";
    $("booruWritingInput").value = "";
    booruState.page = 1;
    booruState.offset = 0;
    doBooruSearch(false);
  });
}

// Live Tag Autocomplete for BotBooru search input
let booruAcTimer = null;
let booruAcIndex = -1;
let booruAcItems = [];

function hideBooruAutocomplete() {
  const box = $("booruAutoComplete");
  if (box) box.classList.remove("open");
  booruAcIndex = -1;
  booruAcItems = [];
}

function applyBooruAutocompletePick(tagName) {
  const inp = $("booruSearchInput");
  const raw = inp.value;
  const parts = raw.split(/\s+/);
  const last = parts[parts.length - 1] || "";
  const prefix = last.startsWith("-") ? "-" : last.startsWith("~") ? "~" : "";
  parts[parts.length - 1] = prefix + tagName;
  inp.value = parts.filter(Boolean).join(" ") + " ";
  hideBooruAutocomplete();
  inp.focus();
  renderBooruActiveTags();
}

$("booruSearchInput")?.addEventListener("input", () => {
  renderBooruActiveTags();
  clearTimeout(booruAcTimer);
  const raw = $("booruSearchInput").value;
  const lastToken = raw.split(/\s+/).pop() || "";
  const cleanQuery = lastToken.replace(/^[~-]/, "").trim();
  if (!cleanQuery || /^(artist|name):/i.test(cleanQuery)) {
    hideBooruAutocomplete();
    return;
  }
  booruAcTimer = setTimeout(async () => {
    try {
      const res = await fetch(`/api/botbooru/tags/autocomplete?q=${encodeURIComponent(cleanQuery)}`).then((r) => r.json());
      const items = res.tags || [];
      booruAcItems = items;
      booruAcIndex = -1;
      const box = $("booruAutoComplete");
      if (!box || !items.length) return hideBooruAutocomplete();
      for (const it of items) {
        if (it.category) booruState.tagCatMap.set(it.name.toLowerCase(), it.category);
      }
      box.innerHTML = items
        .map((it, idx) => {
          const cls = getBooruTagColorClass(it.name, it.category);
          return `<div class="booru-ac-item" data-ac-idx="${idx}" data-ac-name="${escapeHtml(it.name)}">
            <span style="font-weight:600;">${escapeHtml(it.name)}</span>
            <span style="display:flex;align-items:center;gap:6px;">
              ${it.category ? `<span class="booru-ac-cat ${cls}">${escapeHtml(it.category)}</span>` : ""}
              ${it.count ? `<span style="font-size:11px;color:var(--text-muted);">${it.count}</span>` : ""}
            </span>
          </div>`;
        })
        .join("");
      box.classList.add("open");
      box.querySelectorAll("[data-ac-name]").forEach((el) =>
        el.addEventListener("mousedown", (e) => {
          e.preventDefault();
          applyBooruAutocompletePick(el.dataset.acName);
        })
      );
    } catch {
      hideBooruAutocomplete();
    }
  }, 180);
});

$("booruSearchInput")?.addEventListener("keydown", (e) => {
  const box = $("booruAutoComplete");
  if (box?.classList.contains("open") && booruAcItems.length) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      booruAcIndex = (booruAcIndex + 1) % booruAcItems.length;
      box.querySelectorAll(".booru-ac-item").forEach((el, idx) => el.classList.toggle("active", idx === booruAcIndex));
      return;
    }
    if (e.key === "ArrowUp") {
      e.preventDefault();
      booruAcIndex = (booruAcIndex - 1 + booruAcItems.length) % booruAcItems.length;
      box.querySelectorAll(".booru-ac-item").forEach((el, idx) => el.classList.toggle("active", idx === booruAcIndex));
      return;
    }
    if (e.key === "Tab" || (e.key === "Enter" && booruAcIndex >= 0)) {
      e.preventDefault();
      const pick = booruAcItems[booruAcIndex >= 0 ? booruAcIndex : 0];
      if (pick) applyBooruAutocompletePick(pick.name);
      return;
    }
    if (e.key === "Escape") {
      hideBooruAutocomplete();
      return;
    }
  }
});
document.addEventListener("click", (e) => {
  if (!e.target.closest?.(".booru-search-wrap")) hideBooruAutocomplete();
});

function scrollBooruToTop() {
  const wrap = document.querySelector("#view-botbooru .page-wrap");
  if (wrap) wrap.scrollTo({ top: 0, behavior: "smooth" });
}

$("booruToggleLoginBtn").addEventListener("click", () => $("booruLoginPanel").classList.toggle("open"));
$("booruAdvToggleBtn").addEventListener("click", () => $("booruAdvPanel").classList.toggle("open"));
$("booruClearSearchBtn").addEventListener("click", () => {
  $("booruSearchInput").value = "";
  $("booruWritingInput").value = "";
  $("booruDateFrom").value = "";
  $("booruDateTo").value = "";
  booruState.page = 1;
  booruState.offset = 0;
  doBooruSearch(false);
});

document.querySelectorAll("[data-booru-op]").forEach((btn) =>
  btn.addEventListener("click", () => {
    const inp = $("booruSearchInput");
    inp.value = (inp.value ? inp.value + " " : "") + btn.dataset.booruOp;
    inp.focus();
  })
);

$("booruSortGroup").querySelectorAll(".sort-pill").forEach((pill) =>
  pill.addEventListener("click", () => {
    $("booruSortGroup").querySelectorAll(".sort-pill").forEach((p) => p.classList.remove("active"));
    pill.classList.add("active");
    booruState.sort = pill.dataset.sort;
    booruState.page = 1;
    booruState.offset = 0;
    doBooruSearch(false);
  })
);

$("booruPerPage")?.addEventListener("change", () => {
  const val = $("booruPerPage").value;
  if (val === "unlimited") {
    booruState.unlimited = true;
    booruState.limit = 24;
  } else {
    booruState.unlimited = false;
    booruState.limit = Math.max(12, Math.min(48, Number(val) || 24));
  }
  booruState.page = 1;
  booruState.offset = 0;
  doBooruSearch(false);
});

$("booruTimeWindow").addEventListener("change", () => { booruState.page = 1; booruState.offset = 0; doBooruSearch(false); });
$("booruSfwOnly").addEventListener("change", () => { booruState.page = 1; booruState.offset = 0; doBooruSearch(false); });
$("booruHideAi").addEventListener("change", () => { booruState.page = 1; booruState.offset = 0; doBooruSearch(false); });

const goPrevBooruPage = () => {
  if (booruState.unlimited || booruState.page <= 1) return;
  booruState.page--;
  doBooruSearch(false);
  scrollBooruToTop();
};
const goNextBooruPage = () => {
  if (booruState.unlimited) return;
  booruState.page++;
  doBooruSearch(false);
  scrollBooruToTop();
};
$("booruPrevPage").addEventListener("click", goPrevBooruPage);
$("booruNextPage").addEventListener("click", goNextBooruPage);
$("booruPrevPageBottom")?.addEventListener("click", goPrevBooruPage);
$("booruNextPageBottom")?.addEventListener("click", goNextBooruPage);
$("booruLoadMoreBtn")?.addEventListener("click", () => doBooruSearch(true));

// Infinite scroll listener when "Sem limite (Infinito)" is active
document.querySelector("#view-botbooru .page-wrap")?.addEventListener("scroll", (e) => {
  if (!booruState.unlimited || booruState.loading || !booruState.hasMore) return;
  const el = e.currentTarget;
  if (el.scrollTop + el.clientHeight >= el.scrollHeight - 380) {
    doBooruSearch(true);
  }
});

$("booruLoginSubmitBtn").addEventListener("click", async () => {
  const username = $("booruUser").value.trim();
  const password = $("booruPass").value;
  if (!username || !password) return alert("Informe usuário e senha do BotBooru.");
  $("booruLoginSubmitBtn").disabled = true;
  try {
    const res = await fetch("/api/botbooru/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username, password }),
    });
    const d = await res.json();
    if (!res.ok) throw new Error(d.error || "Falha no login");
    $("booruPass").value = "";
    $("booruLoginPanel").classList.remove("open");
    await refreshData();
    loadBooruTopTags();
    doBooruSearch(false);
    alert(`Logado no BotBooru como @${d.username}! Tags NSFW/NSFL liberadas.`);
  } catch (err) {
    alert(`Erro no login BotBooru: ${err.message}`);
  } finally {
    $("booruLoginSubmitBtn").disabled = false;
  }
});

$("booruLogoutBtn").addEventListener("click", async () => {
  await fetch("/api/botbooru/logout", { method: "POST" });
  await refreshData();
  loadBooruTopTags();
  alert("Desconectado da conta BotBooru.");
});

$("booruImportUrlBtn").addEventListener("click", async () => {
  const url = $("booruDirectUrl").value.trim();
  if (!url) return alert("Cole a URL ou ID do BotBooru.");
  $("booruStatus").textContent = `Baixando e importando ${url}...`;
  try {
    const res = await fetch("/api/botbooru/import", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Falha ao importar");
    $("booruDirectUrl").value = "";
    $("booruStatus").textContent = `Bot "${data.name}" importado com sucesso!`;
    await refreshData();
    openCharacter(data.id);
  } catch (err) {
    $("booruStatus").textContent = `Erro: ${err.message}`;
  }
});

async function loadBooruTopTags() {
  try {
    const res = await fetch("/api/botbooru/tags");
    const d = await res.json();
    const banner = $("booruNsfwBanner");
    if (banner) {
      if (d.nsfwUnlocked) {
        banner.classList.add("unlocked");
        banner.textContent = "🔓 Logado: todas as tags (incluindo NSFW/NSFL) liberadas!";
      } else {
        banner.classList.remove("unlocked");
        banner.textContent = "🔒 Faça login no BotBooru para liberar tags NSFW/NSFL adicionais.";
      }
    }
    const tags = (d.tags || []).slice(0, 65);
    for (const t of tags) {
      const n = typeof t === "string" ? t : t.name;
      if (n && t.category) booruState.tagCatMap.set(n.toLowerCase(), t.category);
    }
    $("booruTopTags").innerHTML = tags
      .map((t) => {
        const name = typeof t === "string" ? t : t.name;
        const count = t.count ?? t.post_count ?? "";
        const cls = getBooruTagColorClass(name, t.category || "");
        return `<div class="booru-tag-row">
          <span class="tag booru-tag-clickable ${cls}" style="font-size:11px;max-width:145px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" data-add-tag="${escapeHtml(name)}">${escapeHtml(name)}</span>
          ${count ? `<span style="font-size:10px;color:var(--text-muted);margin-left:auto;">${count}</span>` : ""}
          <span class="booru-tag-excl" title="Excluir tag (-${escapeHtml(name)})" data-excl-tag="${escapeHtml(name)}">−</span>
        </div>`;
      })
      .join("");
    $("booruTopTags").querySelectorAll("[data-add-tag]").forEach((el) =>
      el.addEventListener("click", () => addBooruTagFilter(el.dataset.addTag))
    );
    $("booruTopTags").querySelectorAll("[data-excl-tag]").forEach((el) =>
      el.addEventListener("click", (e) => {
        e.stopPropagation();
        addBooruTagFilter("-" + el.dataset.exclTag);
      })
    );
  } catch {}
}

async function importBooruAsPersona(postId, btn = null) {
  if (btn) { btn.disabled = true; btn.textContent = "Importando..."; }
  try {
    const r = await fetch("/api/botbooru/import-as-persona", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ postId }),
    });
    const persona = await r.json();
    if (!r.ok) throw new Error(persona.error || "Falha ao importar persona");
    await refreshData();
    if ($("personaSelect")) $("personaSelect").value = persona.id;
    if (btn) btn.textContent = "Persona ✓";
    alert(`"${persona.name}" importado como Persona (apenas aparência/descrição + foto) e selecionado!`);
    return persona;
  } catch (err) {
    if (btn) { btn.disabled = false; btn.textContent = "👤 Persona"; }
    alert(`Erro ao importar como Persona: ${err.message}`);
    return null;
  }
}

async function openBooruDetailModal(postId) {
  const bd = $("booruModalBackdrop");
  const mc = $("booruModalContent");
  mc.innerHTML = `<div style="grid-column:1/-1;padding:30px;text-align:center;color:var(--text-muted);">Carregando detalhes do Bot #${postId}...</div>`;
  bd.classList.add("open");
  try {
    const p = await fetch(`/api/botbooru/post/${postId}`).then((r) => r.json());
    const name = p.meta_name || p.character_name || `Bot #${postId}`;
    const imgUrl = p.filename ? `/api/botbooru/img/${encodeURIComponent(p.filename)}` : "";
    const writerTags = (p.tags || []).filter((t) => (t.category || "") === "Writer").map((t) => t.name || t).filter(Boolean);
    const creatorTagName = writerTags[0] || p.uploader_name || "";
    if (creatorTagName) booruState.tagCatMap.set(creatorTagName.toLowerCase(), "Writer");
    const tags = (p.tags || [])
      .map((t) => {
        const tn = t.name || t;
        if (t.category) booruState.tagCatMap.set(tn.toLowerCase(), t.category);
        const cls = getBooruTagColorClass(tn, t.category || "");
        const label = (t.category || "") === "Writer" ? `✍ ${tn}` : tn;
        return `<span class="tag booru-tag-clickable ${cls}" data-booru-modal-tag="${escapeHtml(tn)}" title="Clique para filtrar só por bots com esta tag">${escapeHtml(label)}</span>`;
      })
      .join("");
    mc.innerHTML = `
      <div style="display:flex;flex-direction:column;gap:10px;">
        ${imgUrl ? `<img src="${imgUrl}" style="width:100%;border-radius:10px;border:1px solid var(--border);" />` : ""}
        <div style="font-size:12px;color:var(--text-muted);display:flex;flex-direction:column;gap:4px;">
          <div>Criador: ${creatorTagName ? `<span class="tag booru-tag-clickable btag-cat-Writer" data-booru-modal-tag="${escapeHtml(creatorTagName)}" title="Clique para ver todos os bots de ${escapeHtml(creatorTagName)}">✍ ${escapeHtml(creatorTagName)}</span>` : "<strong>Desconhecido</strong>"}</div>
          <div>Views: ${p.views ?? 0} • Downloads: ${p.downloads ?? 0}</div>
          ${p.has_lorebook ? "<div>📚 Contém Lorebook</div>" : ""}
          ${p.alternate_greetings?.length ? `<div>💬 ${p.alternate_greetings.length + 1} Saudações</div>` : ""}
        </div>
        <button class="btn btn-primary" id="bmDownloadChatBtn">Baixar &amp; Conversar Agora</button>
        <button class="btn" id="bmDownloadOnlyBtn">Baixar para Biblioteca</button>
        <button class="btn" id="bmImportPersonaBtn">👤 Usar como Persona</button>
        <a class="btn btn-sm" href="https://botbooru.com/character/${postId}" target="_blank" rel="noopener" style="text-align:center;text-decoration:none;">Abrir no botbooru.com</a>
      </div>
      <div style="display:flex;flex-direction:column;gap:10px;min-width:0;">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px;">
          <div>
            <h2 style="font-size:19px;">${escapeHtml(name)}</h2>
            ${p.tagline ? `<div style="font-size:13px;color:var(--accent);margin-top:2px;">${escapeHtml(p.tagline)}</div>` : ""}
          </div>
          <button class="btn btn-sm" id="bmCloseBtn">✕</button>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:4px;">${tags}</div>
        ${p.creator_notes ? `<div class="lore-item"><strong style="font-size:11.5px;color:var(--accent);">Notas do Criador</strong><div style="font-size:12.5px;white-space:pre-wrap;">${escapeHtml(p.creator_notes).slice(0, 800)}</div></div>` : ""}
        <div class="lore-item"><strong style="font-size:11.5px;color:var(--accent);">Descrição</strong><div style="font-size:12.5px;white-space:pre-wrap;max-height:200px;overflow-y:auto;">${escapeHtml(p.description || "Sem descrição.")}</div></div>
        <div class="lore-item"><strong style="font-size:11.5px;color:var(--accent);">Primeira Mensagem</strong><div style="font-size:12.5px;white-space:pre-wrap;max-height:180px;overflow-y:auto;">${escapeHtml(p.first_mes || "")}</div></div>
      </div>`;
    $("bmCloseBtn").addEventListener("click", () => bd.classList.remove("open"));
    mc.querySelectorAll("[data-booru-modal-tag]").forEach((el) =>
      el.addEventListener("click", () => {
        bd.classList.remove("open");
        addBooruTagFilter(el.dataset.booruModalTag);
      })
    );
    const doImport = async (openNow) => {
      const btn = openNow ? $("bmDownloadChatBtn") : $("bmDownloadOnlyBtn");
      btn.disabled = true;
      btn.textContent = "Baixando...";
      const r = await fetch("/api/botbooru/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ postId }),
      });
      const card = await r.json();
      if (!r.ok) { alert("Erro: " + card.error); btn.disabled = false; return; }
      await refreshData();
      bd.classList.remove("open");
      if (openNow) openCharacter(card.id);
      else alert(`"${card.name}" salvo na sua biblioteca!`);
    };
    $("bmDownloadChatBtn").addEventListener("click", () => doImport(true));
    $("bmDownloadOnlyBtn").addEventListener("click", () => doImport(false));
    $("bmImportPersonaBtn")?.addEventListener("click", async () => {
      const persona = await importBooruAsPersona(postId, $("bmImportPersonaBtn"));
      if (persona) bd.classList.remove("open");
    });
  } catch (err) {
    mc.innerHTML = `<div style="grid-column:1/-1;padding:24px;color:var(--danger);">Erro ao carregar post: ${escapeHtml(err.message)}</div>`;
  }
}
$("booruModalBackdrop").addEventListener("click", (e) => {
  if (e.target === $("booruModalBackdrop")) $("booruModalBackdrop").classList.remove("open");
});

function buildBooruCardHtml(p) {
  const name = p.meta_name || p.character_name || `Bot #${p.id}`;
  const imgUrl = p.filename ? `/api/botbooru/img/${encodeURIComponent(p.filename)}` : "";
  const tagList = p.tags || [];
  const isNsfw = tagList.some((t) => ["nsfw", "nsfl"].includes((t.name || t).toLowerCase()));
  const badge = isNsfw ? `<span class="booru-badge-nsfw">NSFW</span>` : `<span class="booru-badge-sfw">SFW</span>`;
  const writerTags = tagList.filter((t) => (t.category || "") === "Writer");
  const otherTags = tagList.filter((t) => (t.category || "") !== "Writer");
  const creatorHtml = writerTags.length
    ? writerTags
        .slice(0, 2)
        .map((t) => {
          const tn = t.name || t;
          booruState.tagCatMap.set(tn.toLowerCase(), "Writer");
          return `<span class="tag booru-tag-clickable btag-cat-Writer" data-booru-card-tag="${escapeHtml(tn)}" title="Filtrar só bots criados por ${escapeHtml(tn)}">✍ ${escapeHtml(tn)}</span>`;
        })
        .join("")
    : "";
  return `
  <div class="booru-card">
    <div class="booru-card-img-wrap" data-booru-open="${p.id}">
      ${badge}
      ${imgUrl ? `<img src="${imgUrl}" alt="${escapeHtml(name)}" loading="lazy" />` : ""}
    </div>
    <div class="booru-card-body">
      <div class="char-name" style="font-size:14px;" data-booru-open="${p.id}">${escapeHtml(name)}</div>
      <div class="char-tags">
        ${creatorHtml}
        ${otherTags
          .slice(0, 5)
          .map((t) => {
            const tn = t.name || t;
            if (t.category) booruState.tagCatMap.set(tn.toLowerCase(), t.category);
            const cls = getBooruTagColorClass(tn, t.category || "");
            return `<span class="tag booru-tag-clickable ${cls}" data-booru-card-tag="${escapeHtml(tn)}" title="Filtrar por tag: ${escapeHtml(tn)}">${escapeHtml(tn)}</span>`;
          })
          .join("")}
      </div>
      <div class="card-footer">
        <button class="btn btn-sm btn-primary" data-booru-dl="${p.id}">Baixar Bot</button>
        <button class="btn btn-sm" data-booru-persona="${p.id}" title="Usar dados essenciais deste bot como Persona">👤 Persona</button>
        <button class="btn btn-sm" data-booru-open="${p.id}">Detalhes</button>
      </div>
    </div>
  </div>`;
}

function bindBooruCardEvents(scopeEl) {
  scopeEl.querySelectorAll("[data-booru-open]").forEach((el) =>
    el.addEventListener("click", () => openBooruDetailModal(el.dataset.booruOpen))
  );
  scopeEl.querySelectorAll("[data-booru-card-tag]").forEach((el) =>
    el.addEventListener("click", (e) => {
      e.stopPropagation();
      addBooruTagFilter(el.dataset.booruCardTag);
    })
  );
  scopeEl.querySelectorAll("[data-booru-persona]").forEach((btn) =>
    btn.addEventListener("click", () => importBooruAsPersona(btn.dataset.booruPersona, btn))
  );
  scopeEl.querySelectorAll("[data-booru-dl]").forEach((btn) =>
    btn.addEventListener("click", async () => {
      btn.disabled = true;
      btn.textContent = "Baixando...";
      try {
        const r = await fetch("/api/botbooru/import", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ postId: btn.dataset.booruDl }),
        });
        const d = await r.json();
        if (!r.ok) throw new Error(d.error || "Falha");
        btn.textContent = "Salvo ✓";
        await refreshData();
      } catch (err) {
        btn.disabled = false;
        btn.textContent = "Baixar Bot";
        alert(`Erro ao baixar: ${err.message}`);
      }
    })
  );
}

async function doBooruSearch(append = false) {
  if (booruState.loading) return;
  booruState.loading = true;

  const q = $("booruSearchInput").value.trim();
  const qtext = $("booruWritingInput").value.trim();
  renderBooruActiveTags();

  const offset = append ? booruState.offset : (booruState.page - 1) * booruState.limit;
  if (!append) {
    booruState.offset = 0;
    booruState.hasMore = true;
    $("booruGrid").innerHTML = "";
    $("booruStatus").textContent = `Carregando galeria do BotBooru (${booruState.sort})...`;
  } else {
    $("booruStatus").textContent = `Carregando mais bots...`;
  }

  const pageText = booruState.unlimited ? `Infinito` : `Pág ${booruState.page}`;
  $("booruPageLabel").textContent = pageText;
  if ($("booruPageLabelBottom")) $("booruPageLabelBottom").textContent = pageText;

  try {
    const res = await fetch("/api/botbooru/search", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        q,
        qtext,
        sort: booruState.sort,
        time_window: $("booruTimeWindow").value,
        uploaded_after: $("booruDateFrom").value || undefined,
        uploaded_before: $("booruDateTo").value || undefined,
        sfw_only: $("booruSfwOnly").checked,
        hide_ai: $("booruHideAi").checked,
        limit: booruState.limit,
        offset,
      }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Erro na API BotBooru");
    const posts = data.posts || [];
    booruState.offset = offset + posts.length;
    booruState.total = data.total ?? booruState.offset;
    booruState.hasMore = posts.length >= booruState.limit;

    const totalLoaded = append ? $("booruGrid").children.length + posts.length : posts.length;
    $("booruStatus").textContent = `Mostrando ${totalLoaded} de ${data.total ?? totalLoaded}${data.total_is_capped ? "+" : ""} bots. (Clique em qualquer tag para filtrar)`;

    const wrapper = document.createElement("div");
    wrapper.innerHTML = posts.map(buildBooruCardHtml).join("");
    bindBooruCardEvents(wrapper);
    while (wrapper.firstElementChild) {
      $("booruGrid").appendChild(wrapper.firstElementChild);
    }

    // Update top & bottom pagination bars
    const pager = $("booruBottomPager");
    if (pager) {
      pager.style.display = totalLoaded > 0 ? "flex" : "none";
      const showPaged = !booruState.unlimited;
      if ($("booruPrevPage")) $("booruPrevPage").style.display = showPaged ? "inline-flex" : "none";
      if ($("booruNextPage")) $("booruNextPage").style.display = showPaged ? "inline-flex" : "none";
      if ($("booruPrevPageBottom")) {
        $("booruPrevPageBottom").style.display = showPaged ? "inline-flex" : "none";
        $("booruPrevPageBottom").disabled = booruState.page <= 1;
      }
      if ($("booruNextPageBottom")) {
        $("booruNextPageBottom").style.display = showPaged ? "inline-flex" : "none";
        $("booruNextPageBottom").disabled = !booruState.hasMore;
      }
      if ($("booruPageLabelBottom")) $("booruPageLabelBottom").style.display = showPaged ? "inline" : "none";
      if ($("booruLoadMoreBtn")) {
        $("booruLoadMoreBtn").style.display = booruState.unlimited && booruState.hasMore ? "inline-flex" : "none";
      }
    }
  } catch (err) {
    $("booruStatus").textContent = `Erro ao consultar BotBooru: ${err.message}`;
  } finally {
    booruState.loading = false;
  }
}

$("booruSearchBtn").addEventListener("click", () => { booruState.page = 1; booruState.offset = 0; doBooruSearch(false); });
$("booruSearchInput").addEventListener("keydown", (e) => { if (e.key === "Enter") { booruState.page = 1; booruState.offset = 0; doBooruSearch(false); } });
$("booruWritingInput").addEventListener("keydown", (e) => { if (e.key === "Enter") { booruState.page = 1; booruState.offset = 0; doBooruSearch(false); } });

// Auto-load BotBooru gallery & top tags when user switches to BotBooru tab
document.querySelector('.nav-btn[data-view="botbooru"]').addEventListener("click", () => {
  if (!booruState.loadedOnce) {
    booruState.loadedOnce = true;
    loadBooruTopTags();
    doBooruSearch();
  }
});

// === IMAGE GENERATOR AGENT TAB ===
function loadImageAgentIntoEditor(id) {
  const p = state.imageAgentProfiles.find((x) => x.id === id) || state.imageAgentProfiles[0];
  if (!p) return;
  $("iaProfileSelect").value = p.id;
  $("iaName").value = p.name || "";
  $("iaModelSelect").value = p.model || "";
  $("iaSystemPrompt").value = p.systemPrompt || "";
  $("iaPrefix").value = p.prefix || "";
  $("iaSuffix").value = p.suffix || "";
  $("iaNegPrompt").value = p.negativePrompt || "";
  $("iaTempRange").value = String(p.temperature ?? 0.25);
  $("iaTempVal").textContent = String(p.temperature ?? 0.25);
  $("iaMaxTokens").value = String(p.maxTokens ?? 380);
  $("iaUseBotbooru").checked = p.useBotbooruTags !== false;
  $("iaUseDanbooru").checked = p.useDanbooruTags !== false;
  $("iaUseR34").checked = p.useR34Tags !== false;
  $("iaCanonicalize").checked = p.canonicalizeTags !== false;
}

function readImageAgentFromEditor() {
  return {
    id: $("iaProfileSelect").value || `custom-${Date.now()}`,
    name: $("iaName").value.trim() || "Perfil Personalizado",
    model: $("iaModelSelect").value || "",
    systemPrompt: $("iaSystemPrompt").value,
    prefix: $("iaPrefix").value.trim(),
    suffix: $("iaSuffix").value.trim(),
    negativePrompt: $("iaNegPrompt").value.trim(),
    temperature: Number($("iaTempRange").value || 0.25),
    maxTokens: Number($("iaMaxTokens").value || 380),
    useBotbooruTags: $("iaUseBotbooru").checked,
    useDanbooruTags: $("iaUseDanbooru").checked,
    useR34Tags: $("iaUseR34").checked,
    canonicalizeTags: $("iaCanonicalize").checked,
  };
}

$("iaTempRange").addEventListener("input", () => ($("iaTempVal").textContent = $("iaTempRange").value));
$("iaProfileSelect").addEventListener("change", async () => {
  const id = $("iaProfileSelect").value;
  loadImageAgentIntoEditor(id);
  await fetch("/api/image-agent", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ activeId: id }),
  });
  state.activeImageAgentId = id;
  if ($("chatImageAgentSelect")) $("chatImageAgentSelect").value = id;
});

$("chatImageAgentSelect").addEventListener("change", async () => {
  const id = $("chatImageAgentSelect").value;
  await fetch("/api/image-agent", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ activeId: id }),
  });
  state.activeImageAgentId = id;
  loadImageAgentIntoEditor(id);
});

$("iaNewProfileBtn").addEventListener("click", () => {
  const newId = `custom-${Date.now()}`;
  const opt = document.createElement("option");
  opt.value = newId;
  opt.textContent = "Novo Perfil Personalizado";
  $("iaProfileSelect").appendChild(opt);
  $("iaProfileSelect").value = newId;
  $("iaName").value = "Meu Perfil de Imagem";
  $("iaName").focus();
});

$("iaSaveProfileBtn").addEventListener("click", async () => {
  const profile = readImageAgentFromEditor();
  const res = await fetch("/api/image-agent", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ profile, activeId: profile.id }),
  });
  if (res.ok) {
    await refreshData();
    alert(`Perfil de Agente "${profile.name}" salvo e ativado!`);
  }
});

$("iaDeleteProfileBtn").addEventListener("click", async () => {
  const id = $("iaProfileSelect").value;
  if (!id || !confirm("Apagar este perfil de agente de imagem?")) return;
  await fetch("/api/image-agent", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ deleteId: id }),
  });
  await refreshData();
});

$("iaResetDefaultsBtn").addEventListener("click", async () => {
  if (!confirm("Restaurar os 3 perfis padrão do Agente de Imagem?")) return;
  await fetch("/api/image-agent", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ resetDefaults: true }),
  });
  await refreshData();
});

async function searchSwarmTags() {
  const q = $("iaTagSearchInput").value.trim();
  const source = $("iaTagSourceSelect").value;
  const res = await fetch(`/api/tags/search?q=${encodeURIComponent(q)}&source=${source}&limit=30`).then((r) => r.json());
  $("iaTagResults").innerHTML = (res.tags || [])
    .map(
      (t) => `<div class="booru-tag-row" data-pick-tag="${escapeHtml(t.tag)}">
        <span class="booru-tag-name">${escapeHtml(t.tag)}</span>
        <span class="tag" style="font-size:10px;">${t.source === "r34" ? "R34" : "DB"} ${(t.count / 1000).toFixed(0)}k</span>
      </div>`
    )
    .join("");
  $("iaTagResults").querySelectorAll("[data-pick-tag]").forEach((el) =>
    el.addEventListener("click", () => {
      const tag = el.dataset.pickTag.replace(/_/g, " ");
      const suf = $("iaSuffix");
      if (!suf.value.includes(tag)) suf.value = suf.value ? `${suf.value}, ${tag}` : tag;
    })
  );
}
$("iaTagSearchInput").addEventListener("input", searchSwarmTags);
$("iaTagSourceSelect").addEventListener("change", searchSwarmTags);
document.querySelector('.nav-btn[data-view="image-agent"]').addEventListener("click", () => {
  if (!$("iaTagResults").children.length) searchSwarmTags();
});

async function runImageAgentPlayground(alsoGenerate) {
  const scene = $("iaTestScene").value.trim();
  if (!scene) return alert("Digite ou cole um trecho de cena para testar o Agente.");
  const out = $("iaTestOutput");
  out.textContent = "Executando Agente de Imagem + Matching Danbooru/Rule34/BotBooru...";
  try {
    const profile = readImageAgentFromEditor();
    const res = await fetch("/api/scene/extract-prompt", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: profile.model || $("modelSelect").value || undefined,
        character: state.activeChar || { name: "Character", description: "", tags: [] },
        recentMessages: [{ role: "assistant", content: scene }],
        agentOverride: profile,
      }),
    });
    const d = await res.json();
    if (!res.ok) throw new Error(d.error || "Falha no agente");
    const m = d.matchedTags || {};
    out.innerHTML =
      `<div><strong>Tags BotBooru:</strong> ${escapeHtml((m.botbooru || []).join(", ") || "(nenhuma)")}</div>` +
      `<div><strong>Tags Danbooru (SwarmUI):</strong> ${escapeHtml((m.danbooru || []).join(", ") || "(nenhuma)")}</div>` +
      `<div><strong>Tags Rule34 (SwarmUI):</strong> ${escapeHtml((m.r34 || []).join(", ") || "(nenhuma)")}</div>` +
      `<div style="margin-top:8px;color:var(--accent);"><strong>Prompt Final Gerado:</strong><br/>${escapeHtml(d.prompt)}</div>`;
    if (alsoGenerate) {
      out.innerHTML += `<div style="margin-top:8px;"><em>Gerando imagem no SwarmUI...</em></div>`;
      const md = await runSwarmGenerate(d.prompt, d.negativePrompt);
      const urlMatch = md.match(/\(([^)]+)\)/);
      if (urlMatch) {
        out.innerHTML += `<img src="${urlMatch[1]}" style="max-width:340px;border-radius:10px;margin-top:10px;border:1px solid var(--border);" />`;
      }
    }
  } catch (err) {
    out.textContent = `Erro: ${err.message}`;
  }
}
$("iaRunTestBtn").addEventListener("click", () => runImageAgentPlayground(false));
$("iaRunSwarmTestBtn").addEventListener("click", () => runImageAgentPlayground(true));

// === V3: MOBILE NAV, RESPONSIVE DRAWERS, BULK DELETE, MAX TOKENS PRESETS, AI STUDIO & NETWORK QR ===
document.querySelectorAll(".mob-nav-btn").forEach((b) =>
  b.addEventListener("click", () => switchView(b.dataset.view))
);

function closeMobileDrawers() {
  if (window.innerWidth <= 1024) {
    $("chatsSidebar")?.classList.add("collapsed");
    $("rightDrawer")?.classList.add("collapsed");
    $("drawerBackdrop")?.classList.remove("open");
  }
}

function syncDrawerBackdrop() {
  if (window.innerWidth <= 1024) {
    const anyOpen =
      !$("chatsSidebar")?.classList.contains("collapsed") ||
      !$("rightDrawer")?.classList.contains("collapsed");
    $("drawerBackdrop")?.classList.toggle("open", anyOpen);
  } else {
    $("drawerBackdrop")?.classList.remove("open");
  }
}

if (window.innerWidth <= 1024) {
  $("chatsSidebar")?.classList.add("collapsed");
  $("rightDrawer")?.classList.add("collapsed");
}

$("toggleChatsSidebarBtn")?.addEventListener("click", () => {
  $("chatsSidebar")?.classList.toggle("collapsed");
  if (window.innerWidth <= 1024 && !$("chatsSidebar")?.classList.contains("collapsed")) {
    $("rightDrawer")?.classList.add("collapsed");
  }
  syncDrawerBackdrop();
});
$("toggleDrawerBtn")?.addEventListener("click", () => {
  const chatActive = $("view-chat")?.classList.contains("active");
  if (!chatActive) {
    switchView("chat");
    $("rightDrawer")?.classList.remove("collapsed");
  } else {
    $("rightDrawer")?.classList.toggle("collapsed");
  }
  if (window.innerWidth <= 1024 && !$("rightDrawer")?.classList.contains("collapsed")) {
    $("chatsSidebar")?.classList.add("collapsed");
  }
  syncDrawerBackdrop();
});
$("closeChatsSidebarBtn")?.addEventListener("click", () => {
  $("chatsSidebar")?.classList.add("collapsed");
  syncDrawerBackdrop();
});
$("closeRightDrawerBtn")?.addEventListener("click", () => {
  $("rightDrawer")?.classList.add("collapsed");
  syncDrawerBackdrop();
});
$("drawerBackdrop")?.addEventListener("click", closeMobileDrawers);
$("refreshChatsHubBtn")?.addEventListener("click", refreshChatsHub);

// === CHATS HUB BULK SELECT & DELETE / RESET BRANCHES ===
$("toggleChatsBulkBtn")?.addEventListener("click", () => {
  state.chatsBulkMode = !state.chatsBulkMode;
  $("chatsBulkBar")?.classList.toggle("open", state.chatsBulkMode);
  if (!state.chatsBulkMode) state.selectedChatBotIds.clear();
  refreshChatsHub();
});

$("chatsBulkSelectAllBtn")?.addEventListener("click", () => {
  for (const cid of state.lastHubCharIds) state.selectedChatBotIds.add(cid);
  refreshChatsHub();
});

$("chatsBulkClearBtn")?.addEventListener("click", () => {
  state.selectedChatBotIds.clear();
  refreshChatsHub();
});

async function runBulkChatCleanup(mode) {
  const ids = [...state.selectedChatBotIds];
  if (!ids.length) return alert("Selecione pelo menos 1 bot na lista de Meus Chats.");
  const msg =
    mode === "all"
      ? `DELETAR TUDO: apagar permanentemente TODOS os chats e ramificações de ${ids.length} bot(s) selecionado(s)?`
      : `SÓ RAMIFICAÇÕES: apagar todas as ramificações de ${ids.length} bot(s) selecionado(s) e deixar apenas o 1º chat limpo com a primeira mensagem do bot?`;
  if (!confirm(msg)) return;

  for (const cid of ids) {
    const char = state.characters.find((x) => x.id === cid);
    const nextBranches =
      mode === "branches_only" && char
        ? [
            {
              id: "main",
              name: "Chat Principal",
              messages: makeInitialMessages(char),
              memorySummary: "",
              coreFacts: [],
              chapters: [],
              lastSummarizedCount: 0,
            },
          ]
        : [];
    await fetch(`/api/chats/${encodeURIComponent(cid)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ branches: nextBranches }),
    });
    try {
      if (nextBranches.length === 0) {
        localStorage.removeItem(`ct_branches_${cid}`);
        localStorage.removeItem(`ct_chat_${cid}`);
      } else {
        localStorage.setItem(`ct_branches_${cid}`, JSON.stringify(nextBranches));
      }
    } catch {}
    if (state.activeChar?.id === cid) {
      state.branches = nextBranches.length
        ? nextBranches
        : [
            {
              id: "main",
              name: "Chat Principal",
              messages: char ? makeInitialMessages(char) : [],
              memorySummary: "",
              coreFacts: [],
              chapters: [],
              lastSummarizedCount: 0,
            },
          ];
      state.activeBranchId = state.branches[0].id;
      renderBranchSelector();
      updateMemoryUI();
      renderMessages();
    }
  }
  state.selectedChatBotIds.clear();
  refreshChatsHub();
}

$("chatsBulkDeleteAllBtn")?.addEventListener("click", () => runBulkChatCleanup("all"));
$("chatsBulkDeleteBranchesBtn")?.addEventListener("click", () => runBulkChatCleanup("branches_only"));

// === COLLAPSIBLE & DRAG-AND-DROP REORDERABLE CHAT DRAWER SECTIONS ===
const DEFAULT_DRAWER_ORDER = ["llm", "memory", "persona", "swarmui", "appearance"];

function initDraggableDrawerSections() {
  const list = $("drawerSectionsList");
  if (!list) return;

  let collapsedSet = new Set();
  try {
    collapsedSet = new Set(JSON.parse(localStorage.getItem("lt_drawer_collapsed") || "[]"));
  } catch {}

  const saveCollapsed = () => {
    try { localStorage.setItem("lt_drawer_collapsed", JSON.stringify([...collapsedSet])); } catch {}
  };
  const saveOrder = () => {
    const order = [...list.querySelectorAll(".drawer-section[data-drawer-sec]")].map((s) => s.dataset.drawerSec);
    try { localStorage.setItem("lt_drawer_order", JSON.stringify(order)); } catch {}
  };

  // Restore saved order
  try {
    const savedOrder = JSON.parse(localStorage.getItem("lt_drawer_order") || "null");
    if (Array.isArray(savedOrder)) {
      for (const secId of savedOrder) {
        const el = list.querySelector(`.drawer-section[data-drawer-sec="${secId}"]`);
        if (el) list.appendChild(el);
      }
    }
  } catch {}

  let draggedSec = null;

  list.querySelectorAll(".drawer-section[data-drawer-sec]").forEach((sec) => {
    const secId = sec.dataset.drawerSec;
    const h3 = sec.querySelector(":scope > h3");
    if (!h3 || sec.querySelector(":scope > .drawer-sec-head")) return;

    const head = document.createElement("div");
    head.className = "drawer-sec-head";
    const left = document.createElement("div");
    left.className = "drawer-sec-head-left";
    const handle = document.createElement("span");
    handle.className = "drawer-drag-handle";
    handle.textContent = "⋮⋮";
    handle.title = "Arraste para reordenar";
    left.appendChild(handle);
    left.appendChild(h3);

    const chev = document.createElement("span");
    chev.className = "drawer-sec-chevron";
    chev.textContent = "▾";

    head.appendChild(left);
    head.appendChild(chev);

    const body = document.createElement("div");
    body.className = "drawer-sec-body";
    while (sec.firstChild) body.appendChild(sec.firstChild);

    sec.appendChild(head);
    sec.appendChild(body);
    sec.setAttribute("draggable", "false");

    if (collapsedSet.has(secId)) sec.classList.add("sec-collapsed");

    head.addEventListener("click", (e) => {
      if (e.target === handle) return;
      sec.classList.toggle("sec-collapsed");
      if (sec.classList.contains("sec-collapsed")) collapsedSet.add(secId);
      else collapsedSet.delete(secId);
      saveCollapsed();
    });

    // Enable drag ONLY while gripping the ⋮⋮ handle so sliders, inputs & text selection work 100% natively!
    handle.addEventListener("pointerdown", () => sec.setAttribute("draggable", "true"));
    window.addEventListener("pointerup", () => {
      if (sec.getAttribute("draggable") === "true") sec.setAttribute("draggable", "false");
    });

    sec.addEventListener("dragstart", (e) => {
      if (sec.getAttribute("draggable") !== "true") {
        e.preventDefault();
        return;
      }
      draggedSec = sec;
      sec.classList.add("dragging");
      e.dataTransfer.effectAllowed = "move";
    });
    sec.addEventListener("dragend", () => {
      sec.setAttribute("draggable", "false");
      sec.classList.remove("dragging");
      list.querySelectorAll(".drawer-section").forEach((s) => s.classList.remove("drag-over"));
      draggedSec = null;
    });
    sec.addEventListener("dragover", (e) => {
      if (!draggedSec || draggedSec === sec) return;
      e.preventDefault();
      sec.classList.add("drag-over");
    });
    sec.addEventListener("dragleave", () => sec.classList.remove("drag-over"));
    sec.addEventListener("drop", (e) => {
      if (!draggedSec || draggedSec === sec) return;
      e.preventDefault();
      sec.classList.remove("drag-over");
      const rect = sec.getBoundingClientRect();
      const after = e.clientY > rect.top + rect.height / 2;
      if (after) sec.after(draggedSec);
      else sec.before(draggedSec);
      saveOrder();
    });
  });

  $("resetDrawerOrderBtn")?.addEventListener("click", () => {
    for (const secId of DEFAULT_DRAWER_ORDER) {
      const el = list.querySelector(`.drawer-section[data-drawer-sec="${secId}"]`);
      if (el) {
        el.classList.remove("sec-collapsed");
        list.appendChild(el);
      }
    }
    collapsedSet.clear();
    saveCollapsed();
    saveOrder();
  });
}
initDraggableDrawerSections();

// Bulk Selection, Export, Update & Delete in Gallery (Bots & Personas)
$("toggleBulkBtn")?.addEventListener("click", () => {
  state.bulkMode = !state.bulkMode;
  $("bulkBar")?.classList.toggle("open", state.bulkMode);
  if (!state.bulkMode) {
    state.selectedCharIds.clear();
    state.selectedPersonaIds.clear();
  }
  renderGallery();
});

$("bulkSelectAllBtn")?.addEventListener("click", () => {
  if (state.galleryMode === "personas") {
    for (const p of getFilteredPersonas()) state.selectedPersonaIds.add(p.id);
  } else {
    for (const c of getFilteredCharacters()) state.selectedCharIds.add(c.id);
  }
  renderGallery();
});

$("bulkClearSelBtn")?.addEventListener("click", () => {
  if (state.galleryMode === "personas") state.selectedPersonaIds.clear();
  else state.selectedCharIds.clear();
  renderGallery();
});

async function runBulkExportBots(format) {
  const ids = [...state.selectedCharIds];
  if (!ids.length) return alert("Selecione pelo menos 1 bot para exportar.");
  const statusEl = $("bulkActionStatus");
  if (statusEl) {
    statusEl.style.display = "block";
    statusEl.textContent = `Exportando ${ids.length} bot(s) em .${format.toUpperCase()}...`;
  }
  for (let i = 0; i < ids.length; i++) {
    const id = ids[i];
    const c = state.characters.find((x) => x.id === id);
    const a = document.createElement("a");
    a.href = `/api/characters/${encodeURIComponent(id)}/export/${format}`;
    a.download = `${(c?.name || id).replace(/[^a-zA-Z0-9_-]+/g, "_")}.${format}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    await new Promise((r) => setTimeout(r, 260));
  }
  if (statusEl) {
    statusEl.textContent = `Exportação concluída (${ids.length} arquivo(s) .${format.toUpperCase()}).`;
    setTimeout(() => (statusEl.style.display = "none"), 4000);
  }
}

$("bulkExportPngBtn")?.addEventListener("click", () => runBulkExportBots("png"));
$("bulkExportJsonBtn")?.addEventListener("click", () => runBulkExportBots("json"));

$("bulkExportPersonasBtn")?.addEventListener("click", async () => {
  const ids = [...state.selectedPersonaIds];
  if (!ids.length) return alert("Selecione pelo menos 1 persona para exportar.");
  for (const id of ids) {
    const p = state.personas.find((x) => x.id === id);
    if (!p) continue;
    const blob = new Blob([JSON.stringify(p, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${(p.name || id).replace(/[^a-zA-Z0-9_-]+/g, "_")}.json`;
    a.click();
    await new Promise((r) => setTimeout(r, 220));
  }
});

async function runBulkUpdateBots(mode) {
  const ids = [...state.selectedCharIds];
  if (!ids.length) return alert("Selecione pelo menos 1 bot para atualizar.");
  const label = mode === "full" ? "bot inteiro (com fallback seguro p/ imagem)" : "imagem apenas";
  if (!confirm(`Atualizar ${ids.length} bot(s) selecionado(s) no modo "${label}"?`)) return;

  const btnImg = $("bulkUpdateImgBtn");
  const btnFull = $("bulkUpdateFullBtn");
  const statusEl = $("bulkActionStatus");
  if (btnImg) btnImg.disabled = true;
  if (btnFull) btnFull.disabled = true;
  if (statusEl) statusEl.style.display = "block";

  let okCount = 0;
  let failCount = 0;
  for (let i = 0; i < ids.length; i++) {
    const id = ids[i];
    const c = state.characters.find((x) => x.id === id);
    if (statusEl) statusEl.textContent = `Atualizando ${i + 1}/${ids.length}: ${c?.name || id}...`;
    try {
      const r = await fetch(`/api/characters/${encodeURIComponent(id)}/update-from-sources`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode }),
      });
      if (r.ok) okCount++;
      else failCount++;
    } catch {
      failCount++;
    }
  }
  await refreshData();
  if (btnImg) btnImg.disabled = false;
  if (btnFull) btnFull.disabled = false;
  if (statusEl) {
    statusEl.textContent = `Atualização em massa concluída: ${okCount} atualizado(s), ${failCount} sem correspondência.`;
    setTimeout(() => (statusEl.style.display = "none"), 6000);
  }
}

$("bulkUpdateImgBtn")?.addEventListener("click", () => runBulkUpdateBots("image_only"));
$("bulkUpdateFullBtn")?.addEventListener("click", () => runBulkUpdateBots("full"));

$("bulkDeleteSelBtn")?.addEventListener("click", async () => {
  if (state.galleryMode === "personas") {
    const ids = [...state.selectedPersonaIds];
    if (!ids.length) return alert("Selecione pelo menos 1 persona.");
    if (!confirm(`Excluir ${ids.length} persona(s) selecionada(s) permanentemente?`)) return;
    await fetch("/api/personas/bulk-delete", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ids }),
    });
    state.selectedPersonaIds.clear();
    if (ids.includes(state.personaStudioId)) clearPersonaStudio();
    await refreshData();
    return;
  }
  const ids = [...state.selectedCharIds];
  if (!ids.length) return alert("Selecione pelo menos 1 personagem.");
  if (!confirm(`Excluir ${ids.length} personagem(ns) selecionado(s) permanentemente?`)) return;
  const deleteChats = $("bulkDelChatsCb") ? $("bulkDelChatsCb").checked : true;
  await fetch("/api/characters/bulk-delete", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ids, deleteChats }),
  });
  state.selectedCharIds.clear();
  await refreshData();
  refreshChatsHub();
});

$("bulkDeleteAllBtn")?.addEventListener("click", async () => {
  if (state.galleryMode === "personas") {
    if (!state.personas.length) return;
    if (!confirm(`ATENÇÃO: Deseja excluir TODAS as ${state.personas.length} personas da sua biblioteca?`)) return;
    if (!confirm("Confirmação final: esta ação não pode ser desfeita. Excluir TODAS as personas agora?")) return;
    await fetch("/api/personas/bulk-delete", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ all: true }),
    });
    state.selectedPersonaIds.clear();
    clearPersonaStudio();
    await refreshData();
    return;
  }
  if (!state.characters.length) return;
  if (!confirm(`ATENÇÃO: Deseja excluir TODOS os ${state.characters.length} personagens da sua biblioteca?`)) return;
  if (!confirm("Confirmação final: esta ação não pode ser desfeita. Excluir TUDO agora?")) return;
  const deleteChats = $("bulkDelChatsCb") ? $("bulkDelChatsCb").checked : true;
  await fetch("/api/characters/bulk-delete", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ all: true, deleteChats }),
  });
  state.selectedCharIds.clear();
  state.activeChar = null;
  await refreshData();
  refreshChatsHub();
});

// Max Tokens Performance Presets (1024 / 4096 / 8192 / 16384)
function syncMaxTokenPills(val) {
  $("maxTokensPresets")?.querySelectorAll(".preset-pill").forEach((p) => {
    p.classList.toggle("active", Number(p.dataset.tokens) === Number(val));
  });
}
$("maxTokensPresets")?.querySelectorAll(".preset-pill").forEach((pill) =>
  pill.addEventListener("click", () => {
    const v = Number(pill.dataset.tokens);
    $("maxTokensInput").value = String(v);
    syncMaxTokenPills(v);
  })
);
$("maxTokensInput")?.addEventListener("input", () => syncMaxTokenPills($("maxTokensInput").value));

// Helper to load a /media/ reference image URL as base64 avatar
async function pickRefImageAsAvatar(imgUrl, target) {
  const blob = await fetch(imgUrl).then((r) => r.blob());
  const b64 = await new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] || "");
    reader.readAsDataURL(blob);
  });
  if (target === "character") {
    state.studioAvatarBase64 = b64;
    $("studioAvatarBox").innerHTML = `<img src="${imgUrl}" />`;
  } else {
    state.personaAvatarBase64 = b64;
    $("psAvatarBox").innerHTML = `<img src="${imgUrl}" />`;
  }
}

// === BOT STUDIO AI GENERATOR ===
$("bsToggleAiBtn")?.addEventListener("click", () => $("bsAiPanel")?.classList.toggle("open"));
$("bsAiModeGroup")?.querySelectorAll(".sort-pill").forEach((pill) =>
  pill.addEventListener("click", () => {
    $("bsAiModeGroup").querySelectorAll(".sort-pill").forEach((p) => p.classList.remove("active"));
    pill.classList.add("active");
    state.bsAiMode = pill.dataset.mode;
    const isExisting = state.bsAiMode === "existing";
    $("bsAiWorkWrap").style.display = isExisting ? "flex" : "none";
    $("bsAiResearchBtn").style.display = isExisting ? "inline-flex" : "none";
    if (!isExisting) $("bsAiResearchBox").style.display = "none";
  })
);

async function runBotResearch() {
  const name = $("bsAiName").value.trim();
  const work = $("bsAiWork").value.trim();
  if (!name) { alert("Informe o nome do personagem."); return null; }
  $("bsAiStatus").textContent = `Pesquisando "${name}" (${work || "geral"}) em Danbooru/R34, Wikipedia, Fandom Wiki e imagens...`;
  const res = await fetch("/api/studio/research-character", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name, work }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Falha na pesquisa");
  state.bsAiResearch = data;

  $("bsAiResearchBox").style.display = "flex";
  const allTags = [...(data.matchedCharTags || []), ...(data.matchedWorkTags || [])];
  $("bsAiTagsFound").textContent = allTags.length
    ? `Tags Danbooru/R34 encontradas: ${allTags.join(", ")}`
    : "Nenhuma tag exata encontrada nos CSVs locais (usando busca Wiki + web).";
  $("bsAiWikiSources").innerHTML = (data.wikiSources || []).length
    ? "Fontes Wiki: " + data.wikiSources.map((s) => `<a href="${escapeHtml(s.url)}" target="_blank" style="color:var(--accent-light);">${escapeHtml(s.title)}</a>`).join(" • ")
    : "Nenhuma fonte Wiki direta encontrada.";
  $("bsAiRefImages").innerHTML = (data.referenceImages || [])
    .map((im) => `<div class="ref-img-item" title="Clique para usar como avatar" data-ref-img="${escapeHtml(im.url)}"><img src="${escapeHtml(im.url)}" /></div>`)
    .join("");
  $("bsAiRefImages").querySelectorAll("[data-ref-img]").forEach((el) =>
    el.addEventListener("click", () => {
      pickRefImageAsAvatar(el.dataset.refImg, "character");
      $("bsAiStatus").textContent = "Imagem de referência aplicada como avatar! Clique em 'Salvar Bot' para guardar.";
    })
  );
  $("bsAiStatus").textContent = "Pesquisa concluída! Pronto para gerar a ficha + avatar no SwarmUI.";
  return data;
}

$("bsAiResearchBtn")?.addEventListener("click", () => runBotResearch().catch((e) => ($("bsAiStatus").textContent = "Erro: " + e.message)));

$("bsAiGenerateBtn")?.addEventListener("click", async () => {
  const btn = $("bsAiGenerateBtn");
  btn.disabled = true;
  try {
    let researchData = state.bsAiResearch;
    if (state.bsAiMode === "existing" && !researchData) {
      researchData = await runBotResearch();
      if (!researchData) return;
    }
    $("bsAiStatus").textContent = "Gerando ficha completa com LLM + Avatar no SwarmUI (aguarde)...";
    const loras = readLoraSlots("swarmLorasContainer").map((l) => `<lora:${l.name}:${l.weight}>`);

    const res = await fetch("/api/studio/ai-generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        target: "character",
        mode: state.bsAiMode,
        name: $("bsAiName").value.trim(),
        work: $("bsAiWork").value.trim(),
        traits: $("bsAiTraits").value.trim(),
        scenario: $("bsAiScenario").value.trim(),
        researchData,
        model: $("modelSelect").value || undefined,
        generateAvatar: $("bsAiGenAvatar").checked,
        swarmModel: $("swarmModelSelect")?.value || undefined,
        swarmLoras: loras,
        swarmLcmPreset: Boolean($("optSwarmLcmPreset")?.checked),
      }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Falha ao gerar bot");

    const g = data.generated || {};
    clearBotStudio();
    $("bsName").value = g.name || $("bsAiName").value.trim() || "Novo Personagem";
    $("bsCreator").value = "AI Studio";
    $("bsTags").value = Array.isArray(g.tags) ? g.tags.join(", ") : "";
    $("bsDesc").value = g.description || "";
    $("bsPers").value = g.personality || "";
    $("bsScen").value = g.scenario || $("bsAiScenario").value.trim();
    $("bsFirst").value = g.first_mes || "";
    $("bsExample").value = g.mes_example || "";
    state.studioGreetings = Array.isArray(g.alternate_greetings) ? g.alternate_greetings : [];
    renderStudioGreetings();
    updateStudioTokens();

    if (data.avatarBase64) {
      state.studioAvatarBase64 = data.avatarBase64;
      $("studioAvatarBox").innerHTML = `<img src="data:image/png;base64,${data.avatarBase64}" />`;
    }
    $("bsAiStatus").textContent = data.avatarError
      ? `Ficha gerada! (SwarmUI indisponível para avatar: ${data.avatarError} — você pode clicar numa imagem de referência ou enviar avatar manualmente). Revise e clique em 'Salvar Bot'.`
      : `Ficha e Avatar gerados com sucesso! Revise os campos abaixo e clique em 'Salvar Bot'.`;
  } catch (err) {
    $("bsAiStatus").textContent = `Erro: ${err.message}`;
  } finally {
    btn.disabled = false;
  }
});

// === PERSONA STUDIO AI GENERATOR ===
$("psToggleAiBtn")?.addEventListener("click", () => $("psAiPanel")?.classList.toggle("open"));
$("psAiModeGroup")?.querySelectorAll(".sort-pill").forEach((pill) =>
  pill.addEventListener("click", () => {
    $("psAiModeGroup").querySelectorAll(".sort-pill").forEach((p) => p.classList.remove("active"));
    pill.classList.add("active");
    state.psAiMode = pill.dataset.mode;
    $("psAiWorkWrap").style.display = state.psAiMode === "existing" ? "flex" : "none";
  })
);

$("psAiGenerateBtn")?.addEventListener("click", async () => {
  const btn = $("psAiGenerateBtn");
  btn.disabled = true;
  try {
    let researchData = null;
    if (state.psAiMode === "existing") {
      const name = $("psAiName").value.trim();
      const work = $("psAiWork").value.trim();
      if (!name) { alert("Informe o nome do personagem."); return; }
      $("psAiStatus").textContent = `Pesquisando "${name}" (${work || "geral"}) em Danbooru/R34, Wiki e imagens...`;
      const rRes = await fetch("/api/studio/research-character", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, work }),
      });
      if (rRes.ok) {
        researchData = await rRes.json();
        $("psAiRefImages").innerHTML = (researchData.referenceImages || [])
          .map((im) => `<div class="ref-img-item" title="Clique para usar como avatar" data-pref-img="${escapeHtml(im.url)}"><img src="${escapeHtml(im.url)}" /></div>`)
          .join("");
        $("psAiRefImages").querySelectorAll("[data-pref-img]").forEach((el) =>
          el.addEventListener("click", () => {
            pickRefImageAsAvatar(el.dataset.prefImg, "persona");
            $("psAiStatus").textContent = "Imagem de referência aplicada como avatar da Persona!";
          })
        );
      }
    }

    $("psAiStatus").textContent = "Gerando Persona com LM Studio + Avatar no SwarmUI...";
    const res = await fetch("/api/studio/ai-generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        target: "persona",
        mode: state.psAiMode,
        name: $("psAiName").value.trim(),
        work: $("psAiWork").value.trim(),
        traits: $("psAiTraits").value.trim(),
        scenario: $("psAiScenario").value.trim(),
        researchData,
        model: $("modelSelect").value || undefined,
        generateAvatar: $("psAiGenAvatar").checked,
        swarmModel: $("swarmModelSelect")?.value || undefined,
        swarmLcmPreset: Boolean($("optSwarmLcmPreset")?.checked),
      }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Falha ao gerar persona");

    const g = data.generated || {};
    clearPersonaStudio();
    $("psName").value = g.name || $("psAiName").value.trim() || "Nova Persona";
    $("psTitle").value = g.title || "";
    if ($("psTags")) $("psTags").value = Array.isArray(g.tags) ? g.tags.join(", ") : "";
    $("psDesc").value = g.description || "";
    $("personaTokenCount").textContent = `~${approxTokens($("psName").value + $("psTitle").value + $("psDesc").value)} tokens`;
    if (data.avatarBase64) {
      state.personaAvatarBase64 = data.avatarBase64;
      $("psAvatarBox").innerHTML = `<img src="data:image/png;base64,${data.avatarBase64}" />`;
    }
    $("psAiStatus").textContent = data.avatarError
      ? `Persona gerada! (SwarmUI offline: ${data.avatarError}). Clique em 'Salvar Persona'.`
      : "Persona e Avatar gerados com sucesso! Clique em 'Salvar Persona'.";
  } catch (err) {
    $("psAiStatus").textContent = `Erro: ${err.message}`;
  } finally {
    btn.disabled = false;
  }
});

// === BOT UPDATER MODAL ===
let updaterTargetId = null;

function openBotUpdaterModal(charId) {
  const c = state.characters.find((x) => x.id === charId);
  if (!c) return alert("Salve ou selecione um bot primeiro.");
  updaterTargetId = c.id;
  $("updBotName").textContent = c.name;
  $("updQueryInput").value = c.name;
  $("updUrlInput").value = "";
  $("updStatusText").textContent = "";
  $("updaterModalBackdrop").classList.add("open");
}

async function runBotUpdater(mode) {
  if (!updaterTargetId) return;
  $("updImageOnlyBtn").disabled = true;
  $("updFullBotBtn").disabled = true;
  $("updStatusText").textContent =
    mode === "full"
      ? "Procurando card completo no BotBooru / Chub.ai / Web (com fallback seguro para imagem)..."
      : "Procurando imagem no BotBooru / Chub.ai / Web...";
  try {
    const res = await fetch(`/api/characters/${updaterTargetId}/update-from-sources`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        mode,
        customQuery: $("updQueryInput").value.trim(),
        customUrl: $("updUrlInput").value.trim(),
      }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Falha ao atualizar bot");
    $("updStatusText").textContent = data.note || "Atualizado com sucesso!";
    await refreshData();
    if (state.studioBotId === updaterTargetId) loadBotIntoStudio(updaterTargetId);
    if (state.activeChar?.id === updaterTargetId) {
      state.activeChar = state.characters.find((x) => x.id === updaterTargetId) || state.activeChar;
      updateBackground();
    }
  } catch (err) {
    $("updStatusText").textContent = `Erro: ${err.message}`;
  } finally {
    $("updImageOnlyBtn").disabled = false;
    $("updFullBotBtn").disabled = false;
  }
}

$("studioUpdaterBtn")?.addEventListener("click", () => openBotUpdaterModal(state.studioBotId));
$("updImageOnlyBtn")?.addEventListener("click", () => runBotUpdater("image_only"));
$("updFullBotBtn")?.addEventListener("click", () => runBotUpdater("full"));
$("closeUpdaterModalBtn")?.addEventListener("click", () => $("updaterModalBackdrop").classList.remove("open"));
$("updaterModalBackdrop")?.addEventListener("click", (e) => {
  if (e.target === $("updaterModalBackdrop")) $("updaterModalBackdrop").classList.remove("open");
});

// === NETWORK / QR CODE MODAL ===
function renderQrForUrl(url) {
  $("netQrBox").innerHTML =
    `<img src="https://api.qrserver.com/v1/create-qr-code/?size=190x190&data=${encodeURIComponent(url)}" alt="QR Code ${escapeHtml(url)}" style="width:190px;height:190px;" />` +
    `<div style="margin-top:8px;font-size:12.5px;font-family:monospace;color:#111;font-weight:700;">${escapeHtml(url)}</div>`;
}

$("openNetModalBtn")?.addEventListener("click", async () => {
  $("netModalBackdrop").classList.add("open");
  $("netUrlsList").innerHTML = `<div style="font-size:12px;color:var(--text-muted);">Detectando IPs da rede local...</div>`;
  try {
    const info = await fetch("/api/network-info").then((r) => r.json());
    const urls = info.urls || [];
    const primaryLan = info.primaryUrl || urls[0]?.url;
    if (primaryLan) renderQrForUrl(primaryLan);

    $("netUrlsList").innerHTML = urls
      .map(
        (u) => `<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;background:var(--bg-card);border:1px solid var(--border);padding:8px 10px;border-radius:8px;cursor:pointer;" data-qr-url="${escapeHtml(u.url)}">
          <div>
            <div style="font-size:11px;color:var(--accent-light);font-weight:700;">${escapeHtml(u.label)}</div>
            <div style="font-size:13px;font-family:monospace;">${escapeHtml(u.url)}</div>
          </div>
          <div style="display:flex;gap:5px;">
            <button class="btn btn-sm" data-qr-pick="${escapeHtml(u.url)}">QR</button>
            <button class="btn btn-sm" data-copy-url="${escapeHtml(u.url)}">Copiar</button>
          </div>
        </div>`
      )
      .join("");
    $("netUrlsList").querySelectorAll("[data-qr-pick]").forEach((btn) =>
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        renderQrForUrl(btn.dataset.qrPick);
      })
    );
    $("netUrlsList").querySelectorAll("[data-copy-url]").forEach((btn) =>
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        navigator.clipboard?.writeText(btn.dataset.copyUrl);
        btn.textContent = "Copiado ✓";
        setTimeout(() => (btn.textContent = "Copiar"), 1500);
      })
    );
  } catch (err) {
    $("netUrlsList").textContent = "Erro ao detectar rede: " + err.message;
  }
});
$("closeNetModalBtn")?.addEventListener("click", () => $("netModalBackdrop").classList.remove("open"));
$("netModalBackdrop")?.addEventListener("click", (e) => {
  if (e.target === $("netModalBackdrop")) $("netModalBackdrop").classList.remove("open");
});

// === IMAGE INSPECTOR & EDITOR MODAL + DEFAULT LLM/SWARMUI + HERO BUTTONS ===
let inspectedImgState = { url: "", msgIndex: -1 };

async function openImageInspector(imgUrl, msgIndex) {
  if (!imgUrl) return;
  inspectedImgState = { url: imgUrl, msgIndex };
  $("imgInspPreview").src = imgUrl;
  $("imgInspDownload").href = imgUrl;
  $("imgInspStatus").textContent = "Carregando parâmetros...";

  // Populate dropdowns
  $("imgInspModel").innerHTML =
    `<option value="">(padrão do SwarmUI)</option>` +
    state.swarmModels.map((m) => `<option value="${escapeHtml(m)}">${escapeHtml(m)}</option>`).join("");

  $("imgInspectorBackdrop").classList.add("open");

  const fname = imgUrl.split("/").pop().split("?")[0];
  let meta = null;
  if (imgUrl.startsWith("/media/")) {
    try {
      const r = await fetch(`/api/media-meta/${encodeURIComponent(fname)}`).then((x) => x.json());
      if (r.ok && r.meta) meta = r.meta;
    } catch {}
  }

  const defDim = computeAspectDimensions(
    Number($("swarmBaseSize")?.value || 1024),
    $("swarmAspectMode")?.value === "auto" ? "portrait" : ($("swarmAspectMode")?.value || "portrait"),
    $("swarmCustomW")?.value,
    $("swarmCustomH")?.value
  );
  $("imgInspPrompt").value = meta?.prompt || "";
  $("imgInspNeg").value = meta?.negativePrompt ?? ($("swarmNegInput")?.value || "");
  $("imgInspModel").value = meta?.model || $("swarmModelSelect").value || "";
  $("imgInspW").value = String(meta?.width || defDim.width);
  $("imgInspH").value = String(meta?.height || defDim.height);
  $("imgInspSteps").value = String(meta?.steps || $("swarmStepsInput")?.value || 20);
  $("imgInspCfg").value = String(meta?.cfgScale || $("swarmCfgInput")?.value || 5.5);
  if ($("imgInspLcmPreset")) {
    $("imgInspLcmPreset").checked = meta ? Boolean(meta.lcmPreset) : Boolean($("optSwarmLcmPreset")?.checked);
  }

  renderLoraSlots("imgInspLorasContainer", "imgInspAddLoraBtn", meta?.loras?.length ? meta.loras : null);

  $("imgInspStatus").textContent = meta
    ? "Edite qualquer parâmetro e clique em 'Regerar Imagem' para atualizar direto no chat!"
    : "Imagem sem metadados salvos (ex: busca web) — você pode escrever um prompt e gerar no SwarmUI.";
}

$("closeImgInspBtn")?.addEventListener("click", () => $("imgInspectorBackdrop").classList.remove("open"));
$("imgInspectorBackdrop")?.addEventListener("click", (e) => {
  if (e.target === $("imgInspectorBackdrop")) $("imgInspectorBackdrop").classList.remove("open");
});

$("imgInspRegenBtn")?.addEventListener("click", async () => {
  const btn = $("imgInspRegenBtn");
  const promptText = $("imgInspPrompt").value.trim();
  if (!promptText) return alert("Informe um prompt para gerar.");
  btn.disabled = true;
  $("imgInspStatus").textContent = "Regerando imagem no SwarmUI...";
  try {
    const loras = readLoraSlots("imgInspLorasContainer");
    const newMd = await runSwarmGenerate(promptText, "", {
      negativePrompt: $("imgInspNeg").value.trim(),
      model: $("imgInspModel").value || undefined,
      loras,
      width: Number($("imgInspW").value || 832),
      height: Number($("imgInspH").value || 1216),
      steps: Number($("imgInspSteps").value || 20),
      cfgScale: Number($("imgInspCfg").value || 5.5),
      lcmPreset: Boolean($("imgInspLcmPreset")?.checked),
    });
    const newUrl = newMd.match(/\(([^)]+)\)/)?.[1];
    if (newUrl) {
      $("imgInspPreview").src = newUrl;
      $("imgInspDownload").href = newUrl;
      const b = activeBranch();
      if (b && inspectedImgState.msgIndex >= 0 && b.messages[inspectedImgState.msgIndex]) {
        const m = b.messages[inspectedImgState.msgIndex];
        m.swipes[m.idx] = m.swipes[m.idx].replace(inspectedImgState.url, newUrl);
        inspectedImgState.url = newUrl;
        saveBranches();
        renderMessages();
      }
      $("imgInspStatus").textContent = "Nova imagem gerada e atualizada no chat!";
    }
  } catch (err) {
    $("imgInspStatus").textContent = `Erro: ${err.message}`;
  } finally {
    btn.disabled = false;
  }
});

// + ADD LoRA buttons (up to 5 slots) across Chat Drawer, Settings & Image Inspector
function bindAddLoraBtn(containerId, addBtnId) {
  $(addBtnId)?.addEventListener("click", () => {
    const container = $(containerId);
    if (!container) return;
    const count = container.querySelectorAll(".lora-slot-row").length;
    if (count >= MAX_LORAS) return;
    appendLoraSlotRow(container, addBtnId, count, "none", 0.85);
  });
}
bindAddLoraBtn("swarmLorasContainer", "addSwarmLoraBtn");
bindAddLoraBtn("cfgDefLorasContainer", "cfgAddDefLoraBtn");
bindAddLoraBtn("imgInspLorasContainer", "imgInspAddLoraBtn");

// LCM LoRA Fast Preset smart toggles (auto-apply sweet spot 10 steps / CFG 2.0 & restore previous values when unchecked)
function bindLcmPresetToggle(checkId, stepsId, cfgId, onToggle) {
  let prev = { steps: 20, cfg: 5.5 };
  $(checkId)?.addEventListener("change", () => {
    const checked = $(checkId).checked;
    const sEl = $(stepsId);
    const cEl = $(cfgId);
    if (checked) {
      if (sEl && Number(sEl.value) !== LCM_PRESET.steps) prev.steps = Number(sEl.value) || 20;
      if (cEl && Number(cEl.value) !== LCM_PRESET.cfgScale) prev.cfg = Number(cEl.value) || 5.5;
      if (sEl) sEl.value = String(LCM_PRESET.steps);
      if (cEl) cEl.value = String(LCM_PRESET.cfgScale);
    } else {
      if (sEl && Number(sEl.value) === LCM_PRESET.steps) sEl.value = String(prev.steps || 20);
      if (cEl && Number(cEl.value) === LCM_PRESET.cfgScale) cEl.value = String(prev.cfg || 5.5);
    }
    if (onToggle) onToggle(checked);
  });
}
bindLcmPresetToggle("optSwarmLcmPreset", "swarmStepsInput", "swarmCfgInput", () => updateSwarmLcmInfo());
bindLcmPresetToggle("cfgDefSwarmLcmPreset", "cfgDefSwarmSteps", "cfgDefSwarmCfg");
bindLcmPresetToggle("imgInspLcmPreset", "imgInspSteps", "imgInspCfg");

// Live resolution preview & custom width/height toggle
["swarmBaseSize", "swarmAspectMode", "swarmCustomW", "swarmCustomH"].forEach((id) => {
  $(id)?.addEventListener("change", updateSwarmResPreview);
  $(id)?.addEventListener("input", updateSwarmResPreview);
});
$("cfgDefSwarmAspect")?.addEventListener("change", () => {
  if ($("cfgDefCustomResWrap")) {
    $("cfgDefCustomResWrap").style.display = $("cfgDefSwarmAspect").value === "custom" ? "grid" : "none";
  }
});

// Save Default LLM + Params
$("llmRpModeSelect")?.addEventListener("change", () => {
  const m = $("llmRpModeSelect").value;
  if ($("cfgLlmRpMode")) $("cfgLlmRpMode").value = m;
  if ($("cfgLlmRpModePrompt")) $("cfgLlmRpModePrompt").value = (state.rpModePrompts || DEFAULT_RP_MODE_PROMPTS)[m] ?? "";
  fetch("/api/settings", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ defaults: { rpMode: m } }),
  }).catch(() => {});
});
$("cfgLlmRpMode")?.addEventListener("change", () => {
  const m = $("cfgLlmRpMode").value;
  if ($("llmRpModeSelect")) $("llmRpModeSelect").value = m;
  if ($("cfgLlmRpModePrompt")) $("cfgLlmRpModePrompt").value = (state.rpModePrompts || DEFAULT_RP_MODE_PROMPTS)[m] ?? "";
});
$("cfgLlmRpModePrompt")?.addEventListener("input", () => {
  const m = $("cfgLlmRpMode")?.value || "story";
  if (!state.rpModePrompts) state.rpModePrompts = { ...DEFAULT_RP_MODE_PROMPTS };
  state.rpModePrompts[m] = $("cfgLlmRpModePrompt").value;
});
$("cfgResetRpModePromptBtn")?.addEventListener("click", () => {
  const m = $("cfgLlmRpMode")?.value || "story";
  if (!state.rpModePrompts) state.rpModePrompts = { ...DEFAULT_RP_MODE_PROMPTS };
  state.rpModePrompts[m] = DEFAULT_RP_MODE_PROMPTS[m] || "";
  if ($("cfgLlmRpModePrompt")) $("cfgLlmRpModePrompt").value = state.rpModePrompts[m];
});

$("saveDefaultLlmBtn")?.addEventListener("click", async () => {
  const defaults = {
    llmModel: $("modelSelect").value || "",
    rpMode: $("llmRpModeSelect")?.value || "story",
    rpModePrompts: state.rpModePrompts || DEFAULT_RP_MODE_PROMPTS,
    temperature: Number($("tempRange").value || 0.85),
    maxTokens: Number($("maxTokensInput").value || 4096),
    respLength: $("respLengthSelect").value || "none",
    llmThinking: Boolean($("optLlmThinking")?.checked),
  };
  await fetch("/api/settings", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ defaults }),
  });
  alert(`Default LLM salvo! (${defaults.llmModel || "modelo atual"} | temp ${defaults.temperature} | ${defaults.maxTokens} tokens)`);
});

// Save Default SwarmUI Model + Params (up to 5 LoRAs + Base Size + Aspect Mode)
$("saveDefaultSwarmBtn")?.addEventListener("click", async () => {
  const swarmLoras = readAllLoraSlotsRaw("swarmLorasContainer");
  const defaults = {
    swarmModel: $("swarmModelSelect").value || "",
    swarmBaseSize: Number($("swarmBaseSize")?.value || 1024),
    swarmAspectMode: $("swarmAspectMode")?.value || "portrait",
    swarmCustomW: Number($("swarmCustomW")?.value || 832),
    swarmCustomH: Number($("swarmCustomH")?.value || 1216),
    swarmSteps: Number($("swarmStepsInput").value || 20),
    swarmCfg: Number($("swarmCfgInput").value || 5.5),
    swarmLcmPreset: Boolean($("optSwarmLcmPreset")?.checked),
    swarmNeg: $("swarmNegInput").value || "",
    swarmStyle: $("swarmStyleInput").value || "",
    swarmLoras,
  };
  await fetch("/api/settings", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ defaults }),
  });
  alert(`Default SwarmUI salvo! (${defaults.swarmModel || "padrão"} | base ${defaults.swarmBaseSize}px / ${defaults.swarmAspectMode} | ${defaults.swarmSteps} steps | CFG ${defaults.swarmCfg}${defaults.swarmLcmPreset ? " | ⚡ LCM LoRA" : ""})`);
});

$("heroNewBotBtn")?.addEventListener("click", () => { clearBotStudio(); switchView("bot-studio"); });
$("heroBooruBtn")?.addEventListener("click", () => {
  switchView("botbooru");
  if (!booruState.loadedOnce) { booruState.loadedOnce = true; loadBooruTopTags(); doBooruSearch(); }
});

// === SPLASH SCREEN & CORNER LOGO ===
const splash = $("splashScreen");
if (splash) {
  const hideSplash = () => splash.classList.add("hidden");
  splash.addEventListener("click", hideSplash);
  setTimeout(hideSplash, 1100);
}
$("cornerLogoBtn")?.addEventListener("click", (e) => {
  e.preventDefault();
  switchView("gallery");
});


// === SETTINGS PANEL: SYSTEM/AI/NETWORK + SITE PERSONALIZATION ===
const THEME_PRESETS = {
  neutral: { bg: "#0a0a0c", card: "#19191f", accent: "#d4d4d8", text: "#f3f4f6" },
  tavern:  { bg: "#0b0f1a", card: "#161f33", accent: "#f59e0b", text: "#f8fafc" },
  violet:  { bg: "#030712", card: "#0f1629", accent: "#7c3aed", text: "#f9fafb" },
  cyber:   { bg: "#060b14", card: "#0e1726", accent: "#38bdf8", text: "#f1f5f9" },
  emerald: { bg: "#07100c", card: "#101f19", accent: "#10b981", text: "#ecfdf5" },
};

const DEFAULT_UI_PREFS = {
  layout: "local-tavern",
  bg: "#0a0a0c",
  card: "#19191f",
  accent: "#d4d4d8",
  text: "#f3f4f6",
  fontSize: 14,
  radius: 8,
  chatW: 920,
  cardSize: "220px",
  panelSide: "right",
  navPos: "top",
  showHero: true,
  showGalleryBg: true,
  showSplash: true,
  botAvatarRatio: "default",
  personaAvatarRatio: "same",
  showPersonaAvatar: true,
  botAvatarSize: 44,
  personaAvatarSize: 44,
  linkAvatarSize: true,
};

const ALL_LAYOUT_CLASSES = [
  "layout-local-tavern",
  "layout-cai",
  "layout-chub",
  "layout-sillytavern",
  "layout-janitor",
  "layout-tavern-gold",
];

const AVATAR_RATIO_SLUGS = ["1-1", "3-4", "2-3", "6-9", "9-16", "16-9", "auto"];

let currentLayoutPreset = "local-tavern";

function isLightHex(hex) {
  const c = String(hex || "").replace("#", "");
  if (c.length !== 6) return false;
  const r = parseInt(c.slice(0, 2), 16), g = parseInt(c.slice(2, 4), 16), b = parseInt(c.slice(4, 6), 16);
  return (r * 299 + g * 587 + b * 114) / 1000 > 155;
}

function ratioToSlug(r) {
  return String(r || "default").replace(":", "-");
}

function applyUiPrefs(raw) {
  const p = { ...DEFAULT_UI_PREFS, ...(raw || {}) };
  currentLayoutPreset = p.layout || "local-tavern";
  const root = document.documentElement.style;
  root.setProperty("--bg", p.bg);
  root.setProperty("--bg-elev", p.bg);
  root.setProperty("--bg-card", p.card);
  root.setProperty("--accent", p.accent);
  root.setProperty("--accent-light", p.accent);
  root.setProperty("--accent-hover", p.accent);
  root.setProperty("--btn-primary-text", isLightHex(p.accent) ? "#0a0a0c" : "#ffffff");
  root.setProperty("--text", p.text);
  root.setProperty("--base-font-size", `${p.fontSize}px`);
  root.setProperty("--radius", `${p.radius}px`);
  root.setProperty("--chat-max-w", `${p.chatW}px`);
  root.setProperty("--card-min-w", p.cardSize);

  ALL_LAYOUT_CLASSES.forEach((cls) => document.body.classList.remove(cls));
  document.body.classList.add(`layout-${currentLayoutPreset}`);
  $("layoutPresetsGrid")?.querySelectorAll("[data-layout]").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.layout === currentLayoutPreset);
  });

  // Bot & Persona chat avatar aspect ratios + persona visibility
  AVATAR_RATIO_SLUGS.forEach((s) => {
    document.body.classList.remove(`bot-av-${s}`, `persona-av-${s}`);
  });
  const botSlug = ratioToSlug(p.botAvatarRatio);
  if (botSlug !== "default") document.body.classList.add(`bot-av-${botSlug}`);
  const effectivePersonaRatio = p.personaAvatarRatio === "same" ? p.botAvatarRatio : p.personaAvatarRatio;
  const personaSlug = ratioToSlug(effectivePersonaRatio);
  if (personaSlug !== "default") document.body.classList.add(`persona-av-${personaSlug}`);
  document.body.classList.toggle("hide-persona-avatar", p.showPersonaAvatar === false);

  const botSize = Math.max(28, Math.min(140, Number(p.botAvatarSize || 44)));
  const linked = p.linkAvatarSize !== false;
  const personaSize = linked ? botSize : Math.max(28, Math.min(140, Number(p.personaAvatarSize || 44)));
  root.setProperty("--bot-av-size", `${botSize}px`);
  root.setProperty("--persona-av-size", `${personaSize}px`);

  document.body.classList.toggle("chat-panels-swapped", p.panelSide === "left");
  document.body.classList.toggle("nav-bottom-desktop", p.navPos === "bottom");
  document.body.classList.toggle("hide-gallery-hero", !p.showHero);
  document.body.classList.toggle("hide-gallery-bg", !p.showGalleryBg);

  if ($("uiBgColor")) $("uiBgColor").value = p.bg;
  if ($("uiCardColor")) $("uiCardColor").value = p.card;
  if ($("uiAccentColor")) $("uiAccentColor").value = p.accent;
  if ($("uiTextColor")) $("uiTextColor").value = p.text;
  if ($("uiFontSize")) { $("uiFontSize").value = String(p.fontSize); $("uiFontSizeVal").textContent = `${p.fontSize}px`; }
  if ($("uiRadius")) { $("uiRadius").value = String(p.radius); $("uiRadiusVal").textContent = `${p.radius}px`; }
  if ($("uiChatW")) { $("uiChatW").value = String(p.chatW); $("uiChatWVal").textContent = `${p.chatW}px`; }
  if ($("uiCardSize")) $("uiCardSize").value = p.cardSize;
  if ($("uiPanelSide")) $("uiPanelSide").value = p.panelSide;
  if ($("uiNavPos")) $("uiNavPos").value = p.navPos;
  if ($("uiShowHero")) $("uiShowHero").checked = p.showHero;
  if ($("uiShowGalleryBg")) $("uiShowGalleryBg").checked = p.showGalleryBg;
  if ($("uiShowSplash")) $("uiShowSplash").checked = p.showSplash;
  if ($("uiBotAvatarRatio")) $("uiBotAvatarRatio").value = p.botAvatarRatio || "default";
  if ($("uiPersonaAvatarRatio")) $("uiPersonaAvatarRatio").value = p.personaAvatarRatio || "same";
  if ($("uiShowPersonaAvatar")) $("uiShowPersonaAvatar").checked = p.showPersonaAvatar !== false;
  if ($("uiLinkAvatarSize")) $("uiLinkAvatarSize").checked = linked;
  if ($("uiBotAvatarSize")) { $("uiBotAvatarSize").value = String(botSize); $("uiBotAvatarSizeVal").textContent = `${botSize}px`; }
  if ($("uiPersonaAvatarSize")) { $("uiPersonaAvatarSize").value = String(personaSize); $("uiPersonaAvatarSizeVal").textContent = `${personaSize}px`; }
  if ($("uiPersonaAvatarSizeWrap")) $("uiPersonaAvatarSizeWrap").style.display = linked ? "none" : "flex";

  try { localStorage.setItem("lt_ui_prefs", JSON.stringify(p)); } catch {}
}

function readUiPrefsFromForm() {
  const linked = $("uiLinkAvatarSize") ? $("uiLinkAvatarSize").checked : true;
  const botSize = Number($("uiBotAvatarSize")?.value || 44);
  return {
    layout: currentLayoutPreset,
    bg: $("uiBgColor").value,
    card: $("uiCardColor").value,
    accent: $("uiAccentColor").value,
    text: $("uiTextColor").value,
    fontSize: Number($("uiFontSize").value || 14),
    radius: Number($("uiRadius").value || 8),
    chatW: Number($("uiChatW").value || 920),
    cardSize: $("uiCardSize").value || "220px",
    panelSide: $("uiPanelSide").value || "right",
    navPos: $("uiNavPos").value || "top",
    showHero: $("uiShowHero").checked,
    showGalleryBg: $("uiShowGalleryBg").checked,
    showSplash: $("uiShowSplash").checked,
    botAvatarRatio: $("uiBotAvatarRatio")?.value || "default",
    personaAvatarRatio: $("uiPersonaAvatarRatio")?.value || "same",
    showPersonaAvatar: $("uiShowPersonaAvatar") ? $("uiShowPersonaAvatar").checked : true,
    botAvatarSize: botSize,
    personaAvatarSize: linked ? botSize : Number($("uiPersonaAvatarSize")?.value || botSize),
    linkAvatarSize: linked,
  };
}

// Instant apply cached UI prefs before network load (zero flash!)
try {
  const cached = JSON.parse(localStorage.getItem("lt_ui_prefs") || "null");
  if (cached) {
    applyUiPrefs(cached);
    if (cached.showSplash === false) $("splashScreen")?.classList.add("hidden");
  }
} catch {}

// Language Switcher (Sidebar + Settings)
$("langToggleBtn")?.addEventListener("click", () => window.LT_I18N?.toggleLang());
$("cfgLanguage")?.addEventListener("change", () => window.LT_I18N?.applyI18n($("cfgLanguage").value));
window.LT_I18N?.applyI18n();

// 6 Migration Layout Presets
const LAYOUT_DEFAULTS = {
  "local-tavern": { ...THEME_PRESETS.neutral, chatW: 920, cardSize: "220px", radius: 8 },
  "cai":          { ...THEME_PRESETS.neutral, chatW: 760, cardSize: "210px", radius: 14 },
  "chub":         { bg: "#0c0c10", card: "#181820", accent: "#c4b5fd", text: "#f3f4f6", chatW: 960, cardSize: "195px", radius: 6 },
  "sillytavern":  { bg: "#0e0f14", card: "#1b1d26", accent: "#d4d4d8", text: "#f3f4f6", chatW: 980, cardSize: "220px", radius: 6 },
  "janitor":      { bg: "#0d0b14", card: "#191526", accent: "#a78bfa", text: "#f8fafc", chatW: 940, cardSize: "255px", radius: 12 },
  "tavern-gold":  { ...THEME_PRESETS.tavern, chatW: 920, cardSize: "220px", radius: 8 },
};

$("layoutPresetsGrid")?.querySelectorAll("[data-layout]").forEach((btn) =>
  btn.addEventListener("click", () => {
    const layout = btn.dataset.layout;
    const preset = LAYOUT_DEFAULTS[layout] || {};
    applyUiPrefs({ ...readUiPrefsFromForm(), ...preset, layout });
  })
);

// LLM Backend Quick Presets (LM Studio, Ollama, koboldcpp)
const LLM_BACKEND_URLS = {
  lmstudio: "http://127.0.0.1:1234",
  ollama: "http://127.0.0.1:11434",
  koboldcpp: "http://127.0.0.1:5001",
};
$("cfgLlmBackend")?.addEventListener("change", () => {
  const url = LLM_BACKEND_URLS[$("cfgLlmBackend").value];
  if (url && $("cfgLmsUrl")) $("cfgLmsUrl").value = url;
});

// CSV Tag Dictionary Importer
$("cfgImportCsvBtn")?.addEventListener("click", () => $("cfgTagCsvFile")?.click());
$("cfgTagCsvFile")?.addEventListener("change", async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  if ($("cfgTagStatsText")) $("cfgTagStatsText").textContent = `Importando ${file.name}...`;
  try {
    const content = await file.text();
    const res = await fetch("/api/tags/import-csv", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        filename: file.name,
        content,
        target: $("cfgTagCsvTarget")?.value || "danbooru",
      }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Falha ao importar CSV");
    if ($("cfgTagStatsText")) {
      $("cfgTagStatsText").textContent = `Importado! ${data.danbooruCount.toLocaleString()} Danbooru + ${data.r34Count.toLocaleString()} R34.`;
    }
    alert(`CSV "${data.filename}" importado com sucesso!`);
  } catch (err) {
    alert(`Erro ao importar CSV: ${err.message}`);
  } finally {
    e.target.value = "";
  }
});

// Category tab switcher inside Settings
$("settingsCatTabs")?.querySelectorAll("[data-scat]").forEach((btn) =>
  btn.addEventListener("click", () => {
    $("settingsCatTabs").querySelectorAll("[data-scat]").forEach((b) => {
      b.classList.remove("btn-primary");
    });
    btn.classList.add("btn-primary");
    document.querySelectorAll(".settings-cat-pane").forEach((p) => p.classList.remove("active"));
    $(`scat-${btn.dataset.scat}`)?.classList.add("active");
  })
);

// Theme Presets
$("themePresetsBar")?.querySelectorAll("[data-theme]").forEach((btn) =>
  btn.addEventListener("click", () => {
    const t = THEME_PRESETS[btn.dataset.theme];
    if (!t) return;
    applyUiPrefs({ ...readUiPrefsFromForm(), ...t });
  })
);

// Live preview on any appearance control change
["uiBgColor", "uiCardColor", "uiAccentColor", "uiTextColor", "uiFontSize", "uiRadius", "uiChatW", "uiCardSize", "uiPanelSide", "uiNavPos", "uiShowHero", "uiShowGalleryBg", "uiShowSplash", "uiBotAvatarRatio", "uiPersonaAvatarRatio", "uiShowPersonaAvatar", "uiLinkAvatarSize", "uiBotAvatarSize", "uiPersonaAvatarSize"].forEach((id) => {
  $(id)?.addEventListener("input", () => applyUiPrefs(readUiPrefsFromForm()));
  $(id)?.addEventListener("change", () => applyUiPrefs(readUiPrefsFromForm()));
});

$("uiSaveAppearanceBtn")?.addEventListener("click", async () => {
  const uiPrefs = readUiPrefsFromForm();
  applyUiPrefs(uiPrefs);
  await fetch("/api/settings", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ uiPrefs }),
  });
  alert("Personalização salva com sucesso!");
});

$("uiResetNeutralBtn")?.addEventListener("click", async () => {
  applyUiPrefs(DEFAULT_UI_PREFS);
  await fetch("/api/settings", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ uiPrefs: DEFAULT_UI_PREFS }),
  });
  alert("Tema Neutro (Preto / Cinza / Cinza Claro) restaurado!");
});

// System, AI, SwarmUI & Network Settings Save & Test
$("cfgDefTemp")?.addEventListener("input", () => ($("cfgDefTempVal").textContent = $("cfgDefTemp").value));
$("cfgOpenNetBtn")?.addEventListener("click", () => $("openNetModalBtn")?.click());

$("cfgTestConnBtn")?.addEventListener("click", async () => {
  $("cfgConnStatus").textContent = "Testando LM Studio e SwarmUI...";
  const [mRes, swRes] = await Promise.all([
    fetch("/api/models").then((r) => r.json()).catch(() => ({ online: false })),
    fetch("/api/swarmui/assets").then((r) => r.json()).catch(() => ({ models: [] })),
  ]);
  $("cfgConnStatus").textContent = `LM Studio: ${mRes.online ? "ONLINE ✓ (" + (mRes.models?.length || 0) + " modelos)" : "OFFLINE"} | SwarmUI Assets: ${swRes.models?.length || 0} checkpoints, ${swRes.loras?.length || 0} LoRAs`;
});

$("cfgSaveSystemBtn")?.addEventListener("click", async () => {
  const payload = {
    llmBackend: $("cfgLlmBackend")?.value || "lmstudio",
    lmsUrl: $("cfgLmsUrl").value.trim(),
    swarmUrl: $("cfgSwarmUrl").value.trim(),
    swarmDir: $("cfgSwarmDir")?.value.trim() ?? "",
    memoryInterval: Number($("cfgMemInterval").value || 25),
    autoIllustrate: $("cfgAutoIllustrate").checked,
    autoTranslate: $("cfgAutoTranslate") ? $("cfgAutoTranslate").checked : false,
    chatUserLang: $("cfgChatUserLang")?.value || "pt-BR",
    defaults: {
      llmModel: $("cfgDefLlmModel").value || "",
      rpMode: $("cfgLlmRpMode")?.value || "story",
      rpModePrompts: state.rpModePrompts || DEFAULT_RP_MODE_PROMPTS,
      temperature: Number($("cfgDefTemp").value || 0.85),
      maxTokens: Number($("cfgDefMaxTok").value || 4096),
      respLength: $("cfgDefRespLen").value || "none",
      swarmModel: $("cfgDefSwarmModel").value || "",
      swarmBaseSize: Number($("cfgDefSwarmBaseSize")?.value || 1024),
      swarmAspectMode: $("cfgDefSwarmAspect")?.value || "portrait",
      swarmCustomW: Number($("cfgDefSwarmCustomW")?.value || 832),
      swarmCustomH: Number($("cfgDefSwarmCustomH")?.value || 1216),
      swarmSteps: Number($("cfgDefSwarmSteps").value || 20),
      swarmCfg: Number($("cfgDefSwarmCfg").value || 5.5),
      swarmLcmPreset: Boolean($("cfgDefSwarmLcmPreset")?.checked),
      swarmLoras: readAllLoraSlotsRaw("cfgDefLorasContainer"),
      swarmStyle: $("cfgDefSwarmStyle").value || "",
      swarmNeg: $("cfgDefSwarmNeg").value || "",
    },
  };
  const apiKey = $("cfgLlmApiKey")?.value.trim();
  if (apiKey) payload.llmApiKey = apiKey;

  await fetch("/api/settings", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if ($("cfgLlmApiKey")) $("cfgLlmApiKey").value = "";
  state.defaultsApplied = false;
  await refreshData();
  alert("Configurações do Sistema, LLM, SwarmUI e Conexões salvas e aplicadas!");
});

refreshData();
setInterval(() => {
  fetch("/api/models")
    .then((r) => r.json())
    .then((d) => {
      $("lmsDot").className = `dot ${d.online ? "online" : ""}`;
      $("lmsStatusText").textContent = d.online
        ? `LM Studio (${(d.models || []).length} modelo${(d.models || []).length === 1 ? "" : "s"})`
        : "LM Studio Offline";
    })
    .catch(() => {});
}, 10000);
