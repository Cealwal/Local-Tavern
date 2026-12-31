/* Local Tavern — Complete Bilingual i18n Engine (PT-BR <-> EN-US) */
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
      "swarm.title": "SwarmUI (Ilustração de Cena)",
      "swarm.model": "Checkpoint",
      "swarm.base_size": "Tamanho Base",
      "swarm.aspect": "Proporção",
      "swarm.aspect_auto": "🤖 IA Decide (Auto)",
      "swarm.aspect_portrait": "Retrato (2:3)",
      "swarm.aspect_square": "Quadrado (1:1)",
      "swarm.aspect_landscape": "Paisagem (3:2)",
      "swarm.aspect_wide": "Widescreen (16:9)",
      "swarm.aspect_tall": "Vertical (9:16)",
      "swarm.aspect_custom": "Personalizado",
      "swarm.loras_title": "LoRAs (máx. 5)",
      "swarm.add_lora": "+ ADD LoRA",
      "swarm.save_default": "⭐ Definir SwarmUI como Default",
      "booru.unlimited": "∞ Sem limite",
      "booru.prev": "◀ Anterior",
      "booru.next": "Próxima ▶",
      "booru.load_more": "Carregar mais bots",
      "settings.language": "Idioma da Interface",
      "settings.layout_preset": "Escolha um layout familiar para migrar de outras plataformas ou use o padrão Local Tavern:",
      "settings.llm_backend": "Backend LLM (OpenAI-Compatible)",
      "settings.llm_url": "URL do Servidor LLM",
      "settings.llm_key": "API Key (Opcional — vazio para local)",
      "settings.swarm_url": "URL do SwarmUI API",
      "settings.swarm_dir": "Pasta Local do SwarmUI (auto-detectada — opcional)",
      "settings.import_csv": "📂 Importar CSV de Tags",
      "settings.save_system": "💾 Salvar Configurações do Sistema",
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
      "swarm.title": "SwarmUI (Scene Illustration)",
      "swarm.model": "Checkpoint",
      "swarm.base_size": "Base Size",
      "swarm.aspect": "Aspect Ratio",
      "swarm.aspect_auto": "🤖 AI Decides (Auto)",
      "swarm.aspect_portrait": "Portrait (2:3)",
      "swarm.aspect_square": "Square (1:1)",
      "swarm.aspect_landscape": "Landscape (3:2)",
      "swarm.aspect_wide": "Widescreen (16:9)",
      "swarm.aspect_tall": "Vertical (9:16)",
      "swarm.aspect_custom": "Custom",
      "swarm.loras_title": "LoRAs (max 5)",
      "swarm.add_lora": "+ ADD LoRA",
      "swarm.save_default": "⭐ Set SwarmUI as Default",
      "booru.unlimited": "∞ Unlimited",
      "booru.prev": "◀ Prev",
      "booru.next": "Next ▶",
      "booru.load_more": "Load more bots",
      "settings.language": "Interface Language",
      "settings.layout_preset": "Choose a familiar layout to migrate from other platforms or use the Local Tavern default:",
      "settings.llm_backend": "LLM Backend (OpenAI-Compatible)",
      "settings.llm_url": "LLM Server URL",
      "settings.llm_key": "API Key (Optional — empty for local)",
      "settings.swarm_url": "SwarmUI API URL",
      "settings.swarm_dir": "Local SwarmUI Folder (auto-detected — optional)",
      "settings.import_csv": "📂 Import Tags CSV",
      "settings.save_system": "💾 Save System Settings",
    },
  };

  // Comprehensive exact phrase translations (PT-BR -> EN-US) for all static & dynamic UI elements
  const PT_TO_EN = {
    // Hero & Gallery
    "+ Criar Personagem": "+ Create Character",
    "🔎 Explorar BotBooru": "🔎 Explore BotBooru",
    "☑ Selecionar / Excluir": "☑ Select / Delete",
    "Importar .PNG/.JSON": "Import .PNG/.JSON",
    "Selecionar Visíveis": "Select Visible",
    "Limpar Seleção": "Clear Selection",
    "Apagar chats junto": "Delete chats too",
    "📦 Exportar PNGs": "📦 Export PNGs",
    "📦 Exportar JSONs": "📦 Export JSONs",
    "🖼 Atualizar Imagens": "🖼 Update Images",
    "🔄 Atualizar Bots": "🔄 Update Bots",
    "Excluir Selecionados": "Delete Selected",
    "Excluir Tudo": "Delete All",
    "Conversar": "Chat",
    "Usar no Chat": "Use in Chat",
    "✓ Ativa no Chat": "✓ Active in Chat",
    "Limpar filtros": "Clear filters",
    "🆕 Mais recente adicionado": "🆕 Most recently added",
    "📜 Mais antigo adicionado": "📜 Oldest added",
    "✏️ Modificado recentemente": "✏️ Recently modified",
    "💬 Interação mais recente": "💬 Most recent chat",
    "🔤 Nome (A–Z)": "🔤 Name (A–Z)",
    "⭐ Projeto Original no GitHub ↗": "⭐ Original Project on GitHub ↗",
    "⚡ Modo Rápido (LCM LoRA)": "⚡ Fast Mode (LCM LoRA)",
    "⚡ Ativar Modo Rápido (LCM LoRA) por padrão": "⚡ Enable Fast Mode (LCM LoRA) by default",
    "⚡ Modo Rápido (LCM LoRA — lcm + beta · pred=lcm · peso 0.8)": "⚡ Fast Mode (LCM LoRA — lcm + beta · pred=lcm · weight 0.8)",

    // Chat View & Left Hub
    "💬 Meus Chats": "💬 My Chats",
    "Todos": "All",
    "Limpar": "Clear",
    "✂ Só Ramificações (Resetar Chat 1)": "✂ Branches Only (Reset Chat 1)",
    "🗑 Deletar Tudo": "🗑 Delete All",
    "Clique em um bot para ver suas conversas e ramificações.": "Click a bot to view its conversations and branches.",
    "Selecione um chat ou bot": "Select a chat or bot",
    "Escolha na sidebar esquerda ou na aba Personagens": "Choose from the left sidebar or the Gallery tab",
    "+ Chat": "+ Chat",
    "🎨 Ilustrar": "🎨 Illustrate",
    "Enviar": "Send",
    "Editar": "Edit",
    "Regenerar": "Regenerate",
    "Continuar": "Continue",
    "Ilustrar": "Illustrate",
    "Ramificar": "Branch",
    "Voltar aqui": "Rewind here",
    "🗑 Deletar": "🗑 Delete",
    "✂ Deletar + Após": "✂ Delete + After",

    // Chat Right Drawer
    "⚙ Painel do Chat": "⚙ Chat Panel",
    "Modelo & Desempenho (LM Studio)": "Model & Performance (LLM)",
    "Modelo Ativo": "Active Model",
    "Modo do LLM (Preset de RP)": "LLM RP Mode (Instruction Preset)",
    "Modo do LLM (Preset de Instruções de RP)": "LLM RP Mode (Instruction Preset)",
    "🎭 Focado na História (Bot/NPCs/Mundo, sem controlar Persona)": "🎭 Story Focused (Bot/NPCs/World, never controls Persona)",
    "✨ Livre (Narrador, Persona & Personagens)": "✨ Free Mode (Narrator, Persona & Characters)",
    "⚙ Personalizado (Preset Livre)": "⚙ Custom (Free Preset)",
    "↺ Restaurar Texto do Preset": "↺ Restore Preset Text",
    "Instruções do Modo Selecionado (editável — suporta {{char}} e {{user}})": "Selected Mode Instructions (editable — supports {{char}} & {{user}})",
    "Preset de Max Tokens (1.024 – 16.384)": "Max Tokens Preset (1,024 – 16,384)",
    "Ajuste Fino (Max Tokens)": "Fine-Tune (Max Tokens)",
    "Tamanho da Resposta": "Response Length",
    "Livre": "Free",
    "Curta (1–2 parágrafos)": "Short (1–2 paragraphs)",
    "Média (3–5 parágrafos)": "Medium (3–5 paragraphs)",
    "Longa (detalhada)": "Long (detailed)",
    "⭐ Definir LLM + Parâmetros como Default": "⭐ Set LLM + Params as Default",
    "Memória de Mundo (4 Camadas — 25 msgs)": "World Memory (4 Layers — 25 msgs)",
    "Intervalo por capítulo (msgs)": "Chapter interval (msgs)",
    "Estado Atual do Mundo": "Current World State",
    "Cânone / Fatos Permanentes (1 por linha)": "Canon / Permanent Facts (1 per line)",
    "Fechar Capítulo": "Close Chapter",
    "Persona & Helpers": "Persona & Helpers",
    "Persona Ativa": "Active Persona",
    "Formatting Helper (*ações* / \"falas\")": "Formatting Helper (*actions* / \"dialogue\")",
    "Regex Scripts da Comunidade": "Community Regex Scripts",
    "Detecção Automática (/img, busca)": "Auto-Detection (/img, search)",
    "🌐 Tradução Automática do Chat": "🌐 Auto-Translate Chat",
    "Idioma do Usuário no Chat": "User Chat Language",
    "🌐 Tradução Automática do Chat (Bidirecional)": "🌐 Auto-Translate Chat (Bidirectional)",
    "Idioma Preferido no Chat": "Preferred Chat Language",
    "🌐 Traduzir": "🌐 Translate",
    "🌐 Ver Original": "🌐 View Original",
    "🌐 Ver Tradução": "🌐 View Translation",
    "Perfil do Agente de Imagem": "IMG Interpreter Profile",
    "Auto-Ilustrar cena após resposta": "Auto-Illustrate scene after reply",
    "Estilo Visual Extra": "Extra Visual Style",
    "Prompt Negativo": "Negative Prompt",
    "Largura (px)": "Width (px)",
    "Altura (px)": "Height (px)",
    "Aparência & Backup": "Appearance & Backup",
    "Fundo do Chat (URL)": "Chat Background (URL)",
    "Desfoque (Blur)": "Blur",
    "Opacidade do Fundo": "Background Opacity",
    "Exportar Chat": "Export Chat",
    "Importar Chat": "Import Chat",

    // Unified Studio (Bot + Persona)
    "✨ Studio (Criar & Editar)": "✨ Studio (Create & Edit)",
    "Bot Studio (V2/V3 & Gerador IA)": "Bot Studio (V2/V3 & AI Generator)",
    "Crie manualmente ou gere personagens completos + avatar no SwarmUI com a IA.": "Create manually or generate complete characters + SwarmUI avatar with AI.",
    "✨ Gerar com IA": "✨ Generate with AI",
    "Importar": "Import",
    "Novo": "New",
    "Salvar Bot": "Save Bot",
    "✨ Gerador de Personagem com IA + Avatar SwarmUI": "✨ AI Character Generator + SwarmUI Avatar",
    "Personagem Próprio": "Original Character",
    "Personagem Já Existente (Obra/Wiki)": "Existing Character (Work/Wiki)",
    "Nome do Personagem": "Character Name",
    "Nome da Obra / Universo *": "Work / Universe Name *",
    "Características Essenciais (aparência, roupas, personalidade, espécie)": "Key Traits (appearance, clothes, personality, species)",
    "Contexto do Cenário Inicial (onde a conversa começa com {{user}})": "Initial Scenario Context (where chat starts with {{user}})",
    "Gerar Avatar no SwarmUI automaticamente": "Auto-generate SwarmUI Avatar",
    "1. Pesquisar Wiki + Tags + Imagens": "1. Research Wiki + Tags + Images",
    "✨ Gerar Personagem Completo": "✨ Generate Full Character",
    "Exportar .PNG (V2/V3)": "Export .PNG (V2/V3)",
    "Exportar .JSON (V2)": "Export .JSON (V2)",
    "Apagar Bot": "Delete Bot",
    "Nome do Personagem *": "Character Name *",
    "Criador / Autor": "Creator / Author",
    "Tags (vírgula)": "Tags (comma-separated)",
    "Versão": "Version",
    "Descrição (aparência, roupas, história)": "Description (appearance, clothes, backstory)",
    "Personalidade": "Personality",
    "Cenário": "Scenario",
    "Primeira Mensagem (first_mes)": "First Message (first_mes)",
    "Saudações Alternativas": "Alternate Greetings",
    "+ Adicionar": "+ Add",
    "Exemplo de Diálogo (mes_example)": "Dialogue Example (mes_example)",
    "System Prompt Customizado": "Custom System Prompt",
    "Profundidade (Depth)": "Depth",
    "Notas do Criador": "Creator Notes",
    "+ Entrada": "+ Entry",

    // Persona Studio
    "Persona Studio & Gerador IA": "Persona Studio & AI Generator",
    "Crie manualmente ou gere personas (próprias ou existentes) com avatar no SwarmUI.": "Create manually or generate personas (original or existing) with a SwarmUI avatar.",
    "Nova": "New",
    "Salvar Persona": "Save Persona",
    "✨ Gerador de Persona com IA + Avatar SwarmUI": "✨ AI Persona Generator + SwarmUI Avatar",
    "Persona Própria": "Original Persona",
    "Nome da Persona": "Persona Name",
    "Características Essenciais (aparência, roupas, personalidade)": "Key Traits (appearance, clothes, personality)",
    "Contexto do Cenário (opcional)": "Scenario Context (optional)",
    "Gerar Avatar da Persona no SwarmUI": "Generate Persona Avatar in SwarmUI",
    "✨ Gerar Persona Completa": "✨ Generate Full Persona",
    "Exportar .JSON": "Export .JSON",
    "🗑 Apagar Persona": "🗑 Delete Persona",
    "Personas Salvas": "Saved Personas",
    "Nome da Persona *": "Persona Name *",
    "Título / Papel": "Title / Role",
    "Descrição da Persona": "Persona Description",

    // IMG Interpreter
    "Interpretador IMG (BotBooru + Danbooru + Rule34)": "IMG Interpreter (BotBooru + Danbooru + Rule34)",
    "+ Novo Perfil": "+ New Profile",
    "Salvar & Ativar": "Save & Activate",
    "Apagar": "Delete",
    "Padrões": "Defaults",
    "Explorador de Tags (SwarmUI)": "Tag Explorer (SwarmUI)",
    "Ambos": "Both",
    "Nome do Perfil *": "Profile Name *",
    "Modelo LLM do Agente": "Interpreter LLM Model",
    "Perfil / System Prompt do Agente": "Interpreter System Prompt",
    "Prefixo (Qualidade)": "Prefix (Quality)",
    "Sufixo / Estilo Fixo": "Suffix / Fixed Style",
    "Prompt Negativo do Agente": "Interpreter Negative Prompt",
    "Normalizar Aliases": "Canonicalize Aliases",
    "Playground ao Vivo": "Live Playground",
    "Testar Prompt": "Test Prompt",
    "Testar & Gerar no SwarmUI": "Test & Generate in SwarmUI",

    // BotBooru
    "Conta: Visitante": "Account: Guest",
    "Entrar na Conta": "Sign In",
    "Desconectar": "Sign Out",
    "Entrar": "Sign In",
    "Ir para o site oficial botbooru.com ↗": "Open official botbooru.com website ↗",
    "Tags Mais Usadas": "Most Used Tags",
    "🔒 Faça login no BotBooru para liberar tags NSFW/NSFL.": "🔒 Sign in to BotBooru to unlock NSFW/NSFL tags.",
    "🔒 Faça login no BotBooru para liberar tags NSFW/NSFL adicionais.": "🔒 Sign in to BotBooru to unlock additional NSFW/NSFL tags.",
    "🔓 Logado: todas as tags (incluindo NSFW/NSFL) liberadas!": "🔓 Signed in: all tags (including NSFW/NSFL) unlocked!",
    "Datas ▾": "Dates ▾",
    "Pesquisar": "Search",
    "Baixar Bot": "Download Bot",
    "Detalhes": "Details",
    "Salvo ✓": "Saved ✓",
    "Baixando...": "Downloading...",
    "Baixar & Conversar Agora": "Download & Chat Now",
    "Baixar para Biblioteca": "Save to Library",
    "👤 Usar como Persona": "👤 Use as Persona",
    "Abrir no botbooru.com": "Open on botbooru.com",

    // Settings
    "⚙ Configurações Gerais": "⚙ General Settings",
    "Gerencie LM Studio, LLM, SwarmUI, Rede/IP e personalize totalmente a aparência e layout do site.": "Manage LLM backends, SwarmUI, LAN/IP and fully customize the interface appearance & layout.",
    "🤖 Sistema, IA & Rede": "🤖 System, AI & Network",
    "🎨 Personalização do Site": "🎨 Site Personalization",
    "Conexões, Multi-Backend LLM & Rede / IP": "Connections, Multi-Backend LLM & Network / IP",
    "Outro / OpenAI-Compatible Custom": "Other / Custom OpenAI-Compatible",
    "🔍 Testar Conexões (LLM & SwarmUI)": "🔍 Test Connections (LLM & SwarmUI)",
    "📱 Ver IPs & QR Code da Rede": "📱 View LAN IPs & QR Code",
    "LM Studio / LLM Padrão (Default)": "Default LLM Settings",
    "Modelo LLM Padrão": "Default LLM Model",
    "Tamanho da Resposta Padrão": "Default Response Length",
    "Max Tokens Padrão (1024 – 16384)": "Default Max Tokens (1024 – 16384)",
    "Intervalo de Memória Automática (mensagens por capítulo)": "Auto Memory Interval (messages per chapter)",
    "SwarmUI Padrão (Default)": "Default SwarmUI Settings",
    "Checkpoint Principal Padrão": "Default Main Checkpoint",
    "Tamanho Base Padrão": "Default Base Size",
    "Proporção Padrão": "Default Aspect Ratio",
    "🤖 IA Decide (Automático)": "🤖 AI Decides (Auto)",
    "Largura Padrão (px)": "Default Width (px)",
    "Altura Padrão (px)": "Default Height (px)",
    "Steps Padrão": "Default Steps",
    "CFG Scale Padrão": "Default CFG Scale",
    "LoRAs Padrão (máx. 5)": "Default LoRAs (max 5)",
    "Estilo Visual Extra Padrão": "Default Extra Visual Style",
    "Prompt Negativo Padrão": "Default Negative Prompt",
    "Auto-Ilustrar cenas após cada resposta do bot": "Auto-Illustrate scenes after every bot reply",
    "Idioma & Layout de Migração": "Language & Migration Layout",
    "Paleta de Cores": "Color Palette",
    "Neutro (Padrão)": "Neutral (Default)",
    "Local Tavern (Ouro)": "Local Tavern (Gold)",
    "Violeta (CT)": "Violet (CT)",
    "Cyberpunk Ciano": "Cyberpunk Cyan",
    "Esmeralda Escuro": "Dark Emerald",
    "Cor de Fundo Principal": "Main Background Color",
    "Cor dos Cards / Painéis": "Cards / Panels Color",
    "Cor de Destaque (Botões / Links)": "Accent Color (Buttons / Links)",
    "Cor do Texto": "Text Color",
    "Tamanhos & Proporções": "Sizes & Proportions",
    "Tamanho dos Cards na Galeria": "Gallery Card Size",
    "Compacto": "Compact",
    "Médio (Padrão)": "Medium (Default)",
    "Grande": "Large",
    "Localização de Painéis & Elementos": "Panel & Element Positions",
    "Posição do Painel de Config no Chat": "Chat Settings Panel Side",
    "Direita (Padrão)": "Right (Default)",
    "Esquerda (Invertido)": "Left (Swapped)",
    "Posição da Barra Principal (Desktop)": "Main Navigation Bar Position (Desktop)",
    "Topo (Padrão)": "Top / Sidebar (Default)",
    "Base (Inferior)": "Bottom",
    "Exibir Banner Hero na Página Principal": "Show Hero Banner on Home Page",
    "Exibir Imagem de Fundo na Galeria": "Show Background Image on Gallery",
    "Exibir Splash Screen ao Abrir": "Show Splash Screen on Startup",
    "Avatares no Chat (Bot & Persona)": "Chat Avatars (Bot & Persona)",
    "Aspect Ratio da Foto do Bot no Chat": "Bot Avatar Aspect Ratio in Chat",
    "Aspect Ratio da Foto da Persona no Chat": "Persona Avatar Aspect Ratio in Chat",
    "Padrão (Círculo 38px)": "Default (Circle)",
    "Igual ao padrão do Bot (Padrão)": "Same as Bot (Default)",
    "Quadrado (1:1)": "Square (1:1)",
    "Retrato (3:4)": "Portrait (3:4)",
    "Vertical (2:3)": "Vertical (2:3)",
    "Alto (6:9)": "Tall (6:9)",
    "Original (Sem corte)": "Original (Uncropped)",
    "Mostrar foto da Persona nas mensagens do chat": "Show Persona avatar on chat messages",
    "Usar o mesmo tamanho para Bot e Persona": "Use the same size for Bot and Persona",
    "Dica: clique em qualquer foto de perfil do Bot ou Persona no chat para abrir a imagem completa.": "Tip: click any Bot or Persona profile picture in chat to view the full image.",
    "↺ Restaurar Neutro Padrão": "↺ Restore Neutral Default",
    "💾 Salvar Personalização": "💾 Save Personalization",

    // Modals
    "🎨 Parâmetros da Imagem (Editável)": "🎨 Image Parameters (Editable)",
    "💾 Baixar Imagem": "💾 Download Image",
    "💾 Baixar": "💾 Download",
    "Prompt Usado": "Prompt Used",
    "Modelo / Checkpoint": "Model / Checkpoint",
    "🔄 Regerar Imagem com Alterações": "🔄 Regenerate Image with Changes",
    "Nome para busca (opcional — padrão: nome do bot)": "Search name (optional — defaults to bot name)",
    "Link ou ID direto do BotBooru (opcional)": "Direct BotBooru URL or ID (optional)",
    "🖼 Atualizar Imagem Apenas": "🖼 Update Image Only",
    "🔄 Atualizar Bot Inteiro": "🔄 Update Full Bot",
    "📱 Conectar Celular, Tablet ou Chromebook": "📱 Connect Phone, Tablet or Chromebook",
    "💬 Novo Chat — Escolher Persona": "💬 New Chat — Choose Persona",
    "Escolha qual Persona deseja usar nesta nova conversa (ela ficará salva automaticamente para este chat):": "Choose which Persona to use for this new chat (it will be remembered automatically for this chat):",
    "Nome do Chat (opcional)": "Chat Name (optional)",
    "Sem Persona (Padrão)": "No Persona (Default)",
    "Usar": "Use",
    "Conecte outro dispositivo na mesma rede Wi-Fi (ou Radmin VPN) e abra o link abaixo ou escaneie o QR Code:": "Connect another device to the same Wi-Fi (or LAN VPN) and open the URL below or scan the QR Code:",
    "Dica: se o celular não carregar na rede local, libere a porta TCP 3030 no firewall do seu sistema operacional (Windows Defender / UFW).": "Tip: if your phone cannot load the page on LAN, allow TCP port 3030 in your OS firewall (Windows Defender / UFW).",

    // Mobile Bottom Nav
    "Galeria": "Gallery",
    "Config": "Settings",
  };

  const PLACEHOLDER_PT_TO_EN = {
    "Buscar personagem, persona, criador ou tag...": "Search character, persona, creator or tag...",
    "Escreva *ações*, \"falas\", ou peça imagens/busca...": "Write *actions*, \"dialogue\", or request images/search...",
    "Tags do BotBooru (digite p/ autopreencher, ex: fantasy -gore)...": "BotBooru tags (type to autocomplete, e.g. fantasy -gore)...",
    "📝 Texto livre (nome / ficha)...": "📝 Free text (name / card text)...",
    "Usuário": "Username",
    "Senha": "Password",
    "Link direto ou ID do BotBooru...": "Direct BotBooru link or ID...",
    "Buscar tag...": "Search tag...",
    "Cole uma cena para testar...": "Paste a scene to test...",
    "Vazio = avatar do bot": "Empty = bot avatar",
    "Local, roupas, status, relações...": "Location, outfits, status, relationships...",
    "Fatos irreversíveis nunca apagados...": "Irreversible facts never erased...",
    "Reforço injetado todo turno...": "Reinforcement injected every turn...",
    "Ex: C:\\SwarmUI ou ~/SwarmUI (deixe vazio para auto-detectar)": "e.g. C:\\SwarmUI or ~/SwarmUI (leave empty to auto-detect)",
    "sk-... (opcional)": "sk-... (optional)",
    "Nome exato no BotBooru...": "Exact name on BotBooru...",
  };

  const originalTextMap = new WeakMap();
  const originalPlaceholderMap = new WeakMap();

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

  function translateTextNode(node) {
    const raw = node.nodeValue;
    if (!raw || !raw.trim()) return;
    if (!originalTextMap.has(node)) originalTextMap.set(node, raw);
    const orig = originalTextMap.get(node);
    if (currentLang === "pt-BR") {
      if (node.nodeValue !== orig) node.nodeValue = orig;
      return;
    }
    const trimmed = orig.trim();
    const translated = PT_TO_EN[trimmed];
    if (translated) {
      const lead = orig.match(/^\s*/)[0];
      const trail = orig.match(/\s*$/)[0];
      const nextVal = lead + translated + trail;
      if (node.nodeValue !== nextVal) node.nodeValue = nextVal;
    }
  }

  function translateTree(rootNode) {
    if (!rootNode) return;
    const walker = document.createTreeWalker(rootNode, NodeFilter.SHOW_TEXT, {
      acceptNode(n) {
        const p = n.parentElement;
        if (!p) return NodeFilter.FILTER_REJECT;
        const tag = p.tagName;
        if (tag === "SCRIPT" || tag === "STYLE" || tag === "TEXTAREA" || p.hasAttribute("data-i18n")) {
          return NodeFilter.FILTER_REJECT;
        }
        return n.nodeValue && n.nodeValue.trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
      },
    });
    let cur;
    while ((cur = walker.nextNode())) translateTextNode(cur);

    rootNode.querySelectorAll?.("input[placeholder], textarea[placeholder]").forEach((el) => {
      if (el.hasAttribute("data-i18n-placeholder")) return;
      if (!originalPlaceholderMap.has(el)) originalPlaceholderMap.set(el, el.getAttribute("placeholder") || "");
      const orig = originalPlaceholderMap.get(el);
      if (currentLang === "pt-BR") {
        if (el.getAttribute("placeholder") !== orig) el.setAttribute("placeholder", orig);
      } else if (PLACEHOLDER_PT_TO_EN[orig]) {
        el.setAttribute("placeholder", PLACEHOLDER_PT_TO_EN[orig]);
      }
    });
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
    translateTree(document.body);
    const langBtn = document.getElementById("langToggleBtn");
    if (langBtn) langBtn.textContent = currentLang === "pt-BR" ? "PT-BR" : "EN-US";
    const langSel = document.getElementById("cfgLanguage");
    if (langSel && langSel.value !== currentLang) langSel.value = currentLang;
  }

  // Auto-translate newly rendered dynamic elements (cards, chat actions, BotBooru results) when EN-US is active
  let moTimer = null;
  const observer = new MutationObserver(() => {
    if (currentLang !== "en-US") return;
    clearTimeout(moTimer);
    moTimer = setTimeout(() => translateTree(document.body), 40);
  });
  if (document.body) {
    observer.observe(document.body, { childList: true, subtree: true });
  } else {
    document.addEventListener("DOMContentLoaded", () => {
      observer.observe(document.body, { childList: true, subtree: true });
      applyI18n();
    });
  }

  window.LT_I18N = {
    t,
    applyI18n,
    getLang: () => currentLang,
    toggleLang: () => applyI18n(currentLang === "pt-BR" ? "en-US" : "pt-BR"),
  };
})();
