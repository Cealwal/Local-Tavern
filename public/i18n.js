/* Local Tavern — Bilingual i18n Engine (PT-BR & EN-US) */
(function () {
  const DICT = {
    "pt-BR": {
      "nav.gallery": "Galeria",
      "nav.chat": "Chat",
      "nav.studio": "Studio",
      "nav.img_interpreter": "Interpretador IMG",
      "nav.booru": "BotBooru",
      "nav.settings": "Configurações",
      "nav.panel": "Painel",
      "nav.lan": "Celular/LAN",
      "status.connecting": "Conectando...",
      "status.online": "Online",
      "status.offline": "Offline",
      "hero.subtitle": "Roleplay Local, Memória Episódica & Ilustração IA — 100% Privado",
      "hero.search_placeholder": "Pesquisar bots locais...",
      "hero.import_card": "Importar Card (.png/.json)",
      "hero.new_bot": "+ Novo Bot",
      "hero.bulk_mode": "Selecionar Vários",
      "hero.dropzone": "Arraste e solte Character Cards (.png V2/V3 ou .json) aqui para importar instantaneamente",
      "chat.conversations": "Conversas",
      "chat.new_branch": "+ Nova Ramificação",
      "chat.send": "Enviar",
      "chat.stop": "Parar",
      "chat.illustrate": "Ilustrar Cena",
      "chat.placeholder": "Escreva sua mensagem... (*ações*, \"diálogos\")",
      "chat.empty_title": "Selecione um personagem na Galeria para começar",
      "swarm.title": "Ilustração SwarmUI",
      "swarm.model": "Modelo (Checkpoint)",
      "swarm.base_size": "Tamanho Base",
      "swarm.aspect": "Proporção",
      "swarm.aspect_auto": "IA Decide (Automático)",
      "swarm.aspect_portrait": "Retrato (2:3)",
      "swarm.aspect_square": "Quadrado (1:1)",
      "swarm.aspect_landscape": "Paisagem (3:2)",
      "swarm.aspect_wide": "Widescreen (16:9)",
      "swarm.aspect_tall": "Vertical (9:16)",
      "swarm.aspect_custom": "Personalizado",
      "swarm.loras_title": "LoRAs (máx. 5)",
      "swarm.add_lora": "+ ADD LoRA",
      "swarm.save_default": "Salvar como Padrão",
      "booru.title": "BotBooru Explorer",
      "booru.search_placeholder": "Tags (ex: fantasy anime -gore)...",
      "booru.text_placeholder": "Buscar no texto / nome...",
      "booru.per_page": "Resultados:",
      "booru.unlimited": "Sem limite (Infinito)",
      "booru.prev": "◀ Anterior",
      "booru.next": "Próxima ▶",
      "booru.load_more": "Carregar mais bots",
      "booru.active_tags": "Filtrando por tags:",
      "booru.clear_tags": "Limpar filtros",
      "booru.click_tag_hint": "Clique em qualquer tag para filtrar",
      "settings.title": "Configurações do Local Tavern",
      "settings.tab_system": "Sistema, IA & Rede",
      "settings.tab_appearance": "Personalização & Layouts",
      "settings.language": "Idioma da Interface",
      "settings.layout_preset": "Layout de Interface (Presets de Migração)",
      "settings.llm_backend": "Backend LLM (Compatível OpenAI)",
      "settings.llm_url": "URL do Servidor LLM",
      "settings.llm_key": "API Key (Opcional — deixe vazio para local)",
      "settings.swarm_url": "URL do SwarmUI",
      "settings.swarm_dir": "Pasta do SwarmUI (auto-detectada)",
      "settings.import_csv": "Importar CSV de Tags (Danbooru/R34)",
      "settings.save_system": "Salvar Configurações de Sistema",
      "settings.save_ui": "Salvar Personalização",
      "settings.reset_ui": "Restaurar Padrão Neutro",
    },
    "en-US": {
      "nav.gallery": "Gallery",
      "nav.chat": "Chat",
      "nav.studio": "Studio",
      "nav.img_interpreter": "IMG Interpreter",
      "nav.booru": "BotBooru",
      "nav.settings": "Settings",
      "nav.panel": "Panel",
      "nav.lan": "Mobile/LAN",
      "status.connecting": "Connecting...",
      "status.online": "Online",
      "status.offline": "Offline",
      "hero.subtitle": "Local Roleplay, Episodic Memory & AI Illustration — 100% Private",
      "hero.search_placeholder": "Search local bots...",
      "hero.import_card": "Import Card (.png/.json)",
      "hero.new_bot": "+ New Bot",
      "hero.bulk_mode": "Bulk Select",
      "hero.dropzone": "Drag & drop Character Cards (.png V2/V3 or .json) here to import instantly",
      "chat.conversations": "Conversations",
      "chat.new_branch": "+ New Branch",
      "chat.send": "Send",
      "chat.stop": "Stop",
      "chat.illustrate": "Illustrate Scene",
      "chat.placeholder": "Type your message... (*actions*, \"dialogue\")",
      "chat.empty_title": "Select a character from the Gallery to begin",
      "swarm.title": "SwarmUI Illustration",
      "swarm.model": "Model (Checkpoint)",
      "swarm.base_size": "Base Size",
      "swarm.aspect": "Aspect Ratio",
      "swarm.aspect_auto": "AI Decides (Auto)",
      "swarm.aspect_portrait": "Portrait (2:3)",
      "swarm.aspect_square": "Square (1:1)",
      "swarm.aspect_landscape": "Landscape (3:2)",
      "swarm.aspect_wide": "Widescreen (16:9)",
      "swarm.aspect_tall": "Vertical (9:16)",
      "swarm.aspect_custom": "Custom",
      "swarm.loras_title": "LoRAs (max 5)",
      "swarm.add_lora": "+ ADD LoRA",
      "swarm.save_default": "Save as Default",
      "booru.title": "BotBooru Explorer",
      "booru.search_placeholder": "Tags (e.g. fantasy anime -gore)...",
      "booru.text_placeholder": "Search text / name...",
      "booru.per_page": "Results:",
      "booru.unlimited": "Unlimited (Infinite)",
      "booru.prev": "◀ Prev",
      "booru.next": "Next ▶",
      "booru.load_more": "Load more bots",
      "booru.active_tags": "Filtering by tags:",
      "booru.clear_tags": "Clear filters",
      "booru.click_tag_hint": "Click any tag to filter",
      "settings.title": "Local Tavern Settings",
      "settings.tab_system": "System, AI & Network",
      "settings.tab_appearance": "Personalization & Layouts",
      "settings.language": "Interface Language",
      "settings.layout_preset": "Interface Layout (Migration Presets)",
      "settings.llm_backend": "LLM Backend (OpenAI-Compatible)",
      "settings.llm_url": "LLM Server URL",
      "settings.llm_key": "API Key (Optional — leave empty for local)",
      "settings.swarm_url": "SwarmUI URL",
      "settings.swarm_dir": "SwarmUI Folder (auto-detected)",
      "settings.import_csv": "Import Tags CSV (Danbooru/R34)",
      "settings.save_system": "Save System Settings",
      "settings.save_ui": "Save Personalization",
      "settings.reset_ui": "Restore Neutral Default",
    },
  };

  function detectLang() {
    const saved = localStorage.getItem("lt_lang");
    if (saved && DICT[saved]) return saved;
    const nav = (navigator.language || "en-US").toLowerCase();
    return nav.startsWith("pt") ? "pt-BR" : "en-US";
  }

  let currentLang = detectLang();

  function t(key, fallback) {
    return (DICT[currentLang] && DICT[currentLang][key]) || (DICT["pt-BR"] && DICT["pt-BR"][key]) || fallback || key;
  }

  function applyI18n(lang) {
    if (lang && DICT[lang]) {
      currentLang = lang;
      localStorage.setItem("lt_lang", lang);
    }
    document.documentElement.lang = currentLang;
    document.querySelectorAll("[data-i18n]").forEach((el) => {
      const k = el.getAttribute("data-i18n");
      if (!k) return;
      if (el.children.length > 0) {
        // Never wipe child elements (e.g. <select>/<input> inside <label>)
        for (const node of el.childNodes) {
          if (node.nodeType === 3 && node.textContent.trim()) {
            node.textContent = t(k, node.textContent);
            break;
          }
        }
      } else {
        el.textContent = t(k, el.textContent);
      }
    });
    document.querySelectorAll("[data-i18n-placeholder]").forEach((el) => {
      const k = el.getAttribute("data-i18n-placeholder");
      if (k) el.setAttribute("placeholder", t(k, el.getAttribute("placeholder") || ""));
    });
    const langBtn = document.getElementById("langToggleBtn");
    if (langBtn) langBtn.textContent = currentLang === "pt-BR" ? "PT-BR" : "EN-US";
    const langSel = document.getElementById("cfgLanguage");
    if (langSel && langSel.value !== currentLang) langSel.value = currentLang;
  }

  window.LT_I18N = {
    t,
    applyI18n,
    getLang: () => currentLang,
    toggleLang: () => applyI18n(currentLang === "pt-BR" ? "en-US" : "pt-BR"),
  };
})();
