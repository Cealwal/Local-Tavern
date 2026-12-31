<p align="center">
  <img src="public/assets/github-logo.jpg" alt="Logo Local Tavern" width="180" style="border-radius: 18px;" />
</p>

<h1 align="center">Local Tavern — Central AI Hub</h1>

<p align="center">
  <strong>Hub 100% Local, Privado e Sem Dependências para Roleplay com IA, Memória Episódica &amp; Ilustração SwarmUI</strong>
</p>

<p align="center">
  <a href="README.md">🇺🇸 English</a> &nbsp;|&nbsp; <a href="README.pt-BR.md">🇧🇷 Português (Brasil)</a>
</p>

<p align="center">
  <img src="public/assets/tavern-bg.jpg" alt="Banner Local Tavern" width="820" style="border-radius: 12px;" />
</p>

---

## O que é o Local Tavern?

O **Local Tavern** é uma aplicação web local em Node.js (zero dependências externas de `npm`) que une **Roleplay com LLMs locais** (LM Studio, Ollama, koboldcpp ou qualquer servidor compatível com OpenAI), **Geração de Imagens no SwarmUI**, **Memória de Mundo em 4 Camadas**, **Estúdios de Personagens/Personas V2/V3** e **Explorador BotBooru** em uma interface rápida, personalizável, bilíngue e acessível pelo PC, celular, tablet ou Chromebook na sua rede Wi-Fi (LAN).

> **Desenvolvido com:** Criado utilizando **Google Antigravity** + **Google Gemini**.

> [!NOTE]
> **História do Autor, Transparência & Status do Projeto (Sem Suporte — Forks são Bem-Vindos!)**
>
> - **Quem criou e por quê:** Sou **brasileiro e tenho 0 conhecimento de programação**. Já fui usuário de sites de bot como **Chub.ai**, **Character Tavern** e **JanitorAI** (que oferecem gratuidade até certo ponto e, naturalmente, vão adicionando mais limitações e paywalls conforme as contas não pagam assinatura). Eu sempre quis integrar outras ferramentas locais — principalmente o **SwarmUI** hoje em dia (e o **Automatic1111** antigamente) — para visualizar o personagem e o cenário durante a conversa, algo impossível em sites com APIs fechadas. Como as opções locais que encontrei não funcionavam totalmente do jeito certo nem com a velocidade necessária na minha máquina, reuni tudo o que anotei ao longo do tempo e criei o **Local Tavern** como um **conceito funcional** independente de assinaturas mensais/anuais ou paywalls.
> - **Limitações da IA e Dependência dos Modelos:** Deixo claro que **a IA pode cometer erros** nas gerações de imagem, nem sempre sendo 100% fiel à cena. A fidelidade da conversa e a qualidade das imagens dependem **totalmente dos modelos** que você rodar localmente no seu computador.
> - **Hardware e Testes:** **Não fiz testes em máquinas menos potentes**, pois não faria sentido — todo o trabalho pesado é feito inteiramente por programas de terceiros (servidor LLM + SwarmUI), dependendo somente da capacidade do computador do usuário.
> - **Possíveis Bugs Desconhecidos:** Pode haver problemas de interface ou código que não são de meu conhecimento, já que o projeto foi feito com a intenção de ser um conceito funcional até certo ponto.
> - **Código Limpo e Seguro:** O código-fonte **não contém nenhum arquivo ou linha maliciosa** para prejudicar o usuário final — tudo é código aberto legível em JavaScript, HTML e CSS.
> - **Responsabilidade do Usuário:** **Não me responsabilizo pela finalidade** com que o usuário final utilizar esta ferramenta. Tudo o que é necessário para rodar o Local Tavern (bots/cards, LLMs, modelos de imagem, tags e sua própria conta opcional do BotBooru) é fornecido inteiramente pelo próprio usuário.
> - **Sem Continuidade ou Suporte (Forks Livres!):** Caso surjam sugestões de modificação, implementação ou remoção de recursos, **eu não irei mais trabalhar neste projeto nem oferecer suporte**, pois ele já cumpriu todas as anotações que eu vinha guardando para tirá-lo do papel. Sob a **Licença MIT**, **qualquer pessoa fica totalmente à vontade para fazer forks, melhorar, corrigir bugs ou integrar outras ferramentas de LLM e geração de imagem!**

---

## Principais Capacidades

- **Suporte Multi-Backend LLM & Modos de RP Personalizáveis**: Compatível com **LM Studio**, **Ollama**, **koboldcpp** ou qualquer API OpenAI-compatible (com suporte a API Key opcional), com presets de instruções editáveis nas Configurações e no Painel do Chat: **Focado na História** (age apenas como o bot, NPCs e eventos do mundo sem controlar o usuário/persona), **Modo Livre** (narrador, persona e personagens livremente) ou **Personalizado**.
- **Memória de Mundo em 4 Camadas**: Feita para RPs longos (1.500+ mensagens) mantendo a VRAM constante:
  1. *Janela Deslizante Recente* (últimas 24 mensagens brutas)
  2. *Estado Atual do Mundo* (local, roupas, ferimentos, missões, relacionamentos)
  3. *Fatos Permanentes / Cânone* (marcos irreversíveis da história)
  4. *Capítulos Episódicos + Busca BM25* (resume automaticamente a cada 25 mensagens e resgata os capítulos passados mais relevantes)
- **Ilustração de Cena no SwarmUI &amp; Interpretador IMG**:
  - **Interpretador IMG** (*IMG Interpreter*) dedicado que converte o momento exato da cena em tags fiéis de Danbooru/Rule34.
  - **Proporção Inteligente**: Escolha **"IA Decide (Automático)"**, proporções prontas (`2:3`, `1:1`, `3:2`, `16:9`, `9:16`) ou **Personalizado**, combinando com **Tamanhos Base** (`512`, `768`, `1024`, `1280`, `1536` px).
  - **Até 5 LoRAs Dinâmicos**: 2 espaços sempre abertos + botão `+ ADD LoRA` para adicionar até 5 LoRAs simultâneos com controle individual de peso.
  - **⚡ Modo Rápido Opcional (Preset LCM LoRA)** *(desativado por padrão)*: Toggle em 1 clique no Painel do Chat, Configurações e Modal da Imagem que aplica o sweet spot calibrado para SDXL/Illustrious (`sampler: lcm`, `scheduler: beta`, `overridepredictiontype: lcm`, `CLIP -2`, `10 steps`, `CFG 2.0`, e injeta automaticamente seu LCM LoRA com peso `0.8` somando sem sobrescrever seus outros LoRAs) para gerar imagens ~3× mais rápido. **Não precisa criar nem importar preset no SwarmUI** — basta baixar um LCM LoRA para SDXL (ex.: [latent-consistency/lcm-lora-sdxl](https://huggingface.co/latent-consistency/lcm-lora-sdxl)) na sua pasta `SwarmUI/Models/Lora/` (com `lcm` no nome) e o Local Tavern detecta e aplica tudo automaticamente.
  - **Modal Interativo na Imagem**: A imagem aparece limpa no chat — clique em qualquer imagem gerada para ver e editar livremente o prompt, negativo, modelo, LoRAs, resolução, steps e CFG, e regerar na hora.
  - **Dicionário de Tags Starter (MIT)** incluso + detecção automática de `danbooru.csv` / `rule34.csv` do SwarmUI + importador de CSV personalizado.
- **Studio &amp; Galeria Unificados (Bots + Personas com Tags &amp; Ações em Massa)**:
  - Aba única **Studio** com alternância instantânea entre **Bot Studio (V2/V3)** e **Persona Studio**, e separação **Bots / Personas** na **Galeria** com filtro de tags e **Seleção em Massa** para ambos (exclusão em massa, **exportação em massa `.PNG` ou `.JSON`** e **Bot Updater em massa** — imagem apenas ou bot inteiro com fallback seguro).
  - Importa e exporta Character Cards `.PNG` (chunks V2 `chara` e V3 `ccv3`) e `.JSON` com Lorebooks, Saudações Alternativas, Depth Prompt e Regex Scripts da comunidade.
  - Gera personagens e personas **Originais** ou **Já Existentes** (com tags, pesquisa automática na Wikipedia/Fandom + imagens de referência + avatar no SwarmUI), além do botão **`✨ Auto-Tags`** em 1 clique no Bot e Persona Studio para autopreencher tags com base na descrição, personalidade e cenário.
  - **Bot Updater Seguro**: Atualiza imagem ou ficha inteira buscando no BotBooru / Chub.ai / Web — se a atualização completa falhar, atualiza *apenas a imagem* mantendo seu bot original 100% intacto.
- **BotBooru Explorer**:
  - Integração com a API oficial do BotBooru (login opcional libera tags **NSFW/NSFL** adicionais no seletor de tags mais usadas), **autopreenchimento ao vivo** das tags conforme você digita, **tags coloridas por categoria do BotBooru** separadas visualmente da busca por texto livre, tags clicáveis nos cards/detalhes, `12 / 24 / 48` ou **Sem limite / Scroll Infinito**, e botão **"👤 Usar como Persona"** (importa apenas os dados essenciais, tags e foto do bot como uma Persona).
- **Controles de Chat, Painel Arrastável, Avatares Customizáveis & Suporte Android**:
  - **Tradução Automática Bidirecional (PT-BR ↔ EN-US, desabilitada por padrão)**: opção ativável no Painel do Chat e nas Configurações que já traduz automaticamente os greetings iniciais do bot, traduz silenciosamente suas falas e ações para o idioma nativo do bot (melhorando a qualidade da resposta local) e traduz as respostas do bot de volta para o seu idioma (com botão **Ver Original / Ver Tradução** em 1 clique).
  - **Limpeza em Massa ("Meus Chats")**: selecione múltiplos chats para **Deletar Tudo** ou **Deletar Só Ramificações (Resetar Chat 1)** mantendo apenas o primeiro chat limpo com a saudação inicial do bot.
  - **Painel do Chat Modular**: todas as categorias do painel lateral podem ser **expandidas/retraídas** e **reordenadas livremente por arrastar e soltar (`⋮⋮`)** (ordem salva automaticamente).
  - **Controle Fino de Mensagens**: apague um reply específico ou apague uma mensagem + tudo após ela direto no chat; ramifique qualquer mensagem em uma nova linha do tempo.
  - **Lightbox de Foto Completa**: clique na foto de perfil do Bot ou da Persona no chat para abrir/baixar a imagem completa.
  - **Aspect Ratio & Slider de Tamanho dos Avatares no Chat**: escolha livremente como a foto do Bot e da Persona aparece no chat (`Padrão circular`, `1:1`, `3:4`, `2:3`, `6:9`, `9:16`, `16:9` ou `Original`), ajuste o tamanho em tempo real (`28px–140px`) com **slider vinculado ou separado** para Bot e Persona, e ative/desative a exibição da foto da Persona.
  - **Adaptado para Android / Mobile**: botões dos cards acessíveis sem corte, modais responsivos e barra inferior de 6 abas via LAN/QR Code.
- **6 Layouts de Migração &amp; Personalização Total**:
  - Layout padrão **Local Tavern** com barra lateral vertical e paleta neutra (preto, cinza escuro e cinza claro).
  - Alterne em 1 clique para layouts familiares: **Local Tavern Padrão**, **Character.AI**, **Chub.ai / Venus**, **SillyTavern Classic**, **JanitorAI / Agnai** e **Local Tavern Gold**.
  - Interface **100% Bilíngue (Português BR + Inglês)** com troca rápida.
  - **Acesso no Celular/Tablet (QR Code LAN)**: Converse direto do celular na mesma rede Wi-Fi.

---

## Modelos Testados

O Local Tavern foi testado e validado com os seguintes modelos locais:

| Categoria | Modelo | Observações |
|---|---|---|
| **LLM (Roleplay &amp; Agente)** | **Gemma 4 E4B Uncensored** | Modelo principal testado para RP sem censura, memória episódica e extração de prompts |
| **LLM (Roleplay &amp; Agente)** | **Gemma 4 E4B** (Padrão) | Testado para RP geral, geração no Bot/Persona Studio e JSON estruturado |
| **SwarmUI (Imagens)** | **BananaSplitzXXL 1.2.1** (`bananaSplitzXXL121`) | Testado com tags Illustrious/Danbooru/R34 e múltiplos LoRAs |
| **SwarmUI (Imagens)** | **BananaSplitzXXL v2.0** (`bananaSplitzXXL_v20`) | Testado com tags Illustrious/Danbooru/R34 e múltiplos LoRAs |

*(Qualquer outro modelo LLM compatível com OpenAI e checkpoints SDXL/Illustrious/Flux no SwarmUI também funcionam.)*

---

## Requisitos de Hardware &amp; Programas

### Estimativa de PC (Hardware)

| Nível | Placa de Vídeo (VRAM) | Memória RAM | Processador | Armazenamento | Experiência |
|---|---|---|---|---|---|
| **Mínimo** | 6–8 GB VRAM (ex: RTX 3060 8GB / 4060) | 16 GB | 4–6 núcleos | 15 GB SSD | LLMs 4B–8B quantizados + SDXL 768–1024px |
| **Recomendado** | **12 GB VRAM** (ex: **RTX 3060 12GB** / RTX 4070) | **32 GB** | **6+ núcleos** (ex: i5-10400F+) | 30+ GB SSD | Gemma 4 E4B fluido + BananaSplitzXXL 1024px + vários LoRAs |
| **Avançado** | 16–24 GB VRAM (RTX 3090 / 4080 / 4090) | 32–64 GB | 8+ núcleos | 50+ GB NVMe | LLMs grandes + 1280–1536px + troca instantânea |

### Programas Necessários

1. **Local Tavern** (via executável `.exe` no Windows **OU** **Node.js v20+**).
2. **Pelo menos um Servidor LLM Local**:
   - [LM Studio](https://lmstudio.ai/) *(porta padrão `1234`)* — Recomendado
   - [Ollama](https://ollama.com/) *(porta `11434`)*
   - [koboldcpp](https://github.com/LostRuins/koboldcpp) *(porta `5001`)*
3. **Opcional (para gerar imagens de cena e avatares)**:
   - [SwarmUI](https://github.com/mcmonkeyprojects/SwarmUI) *(porta padrão `7801`)*

---

## Passo a Passo de Instalação

### Opção 1 — Windows via Executável `.exe` (Mais Fácil — Não Precisa de Node.js)

1. Acesse a aba [**Releases**](../../releases) deste repositório e baixe o arquivo `LocalTavern.exe` (ou o pacote da release com `public/` e `data/`).
2. Extraia a pasta em qualquer local do seu PC (ex: `C:\Local-Tavern`).
3. Dê dois cliques em **`LocalTavern.exe`**.
4. Abra o navegador em **`http://127.0.0.1:3030`**.

### Opção 2 — Windows via `.bat` ou Prompt de Comando (CMD)

Certifique-se de ter o [Node.js 20+](https://nodejs.org/) e o [Git](https://git-scm.com/) instalados:

```cmd
git clone https://github.com/Cealwal/Local-Tavern.git
cd Local-Tavern
```

- Dê dois cliques em **`start-windows.bat`** (sobe o servidor e abre o navegador automaticamente), **OU** execute no CMD:
  ```cmd
  npm start
  ```
- Acesse **`http://127.0.0.1:3030`**.

*(Opcional: para gerar seu próprio `.exe` no Windows, rode `npm run build:exe`.)*

### Opção 3 — Linux

Certifique-se de ter o Node.js 20+ instalado (`node -v`):

```bash
git clone https://github.com/Cealwal/Local-Tavern.git
cd Local-Tavern
chmod +x start-linux.sh
./start-linux.sh
```

Ou execute diretamente com:
```bash
npm start
```

### Opção 4 — macOS

```bash
git clone https://github.com/Cealwal/Local-Tavern.git
cd Local-Tavern
chmod +x start-mac.command
./start-mac.command
```

---

## Aviso Legal, Licenças e Serviços de Terceiros

- **Licença**: O código-fonte do Local Tavern e o dicionário starter de tags são distribuídos sob a **Licença MIT** (veja [LICENSE](LICENSE)).
- **BotBooru e Sites Externos**: O Local Tavern é um **cliente independente e não oficial** que acessa APIs públicas (como `botbooru.com`, `chub.ai` e Wikipedia) apenas sob comando do usuário. Este projeto **não é afiliado, endossado ou patrocinado** por BotBooru, Character Tavern, Character.AI, Chub.ai, SillyTavern, JanitorAI, LM Studio ou SwarmUI. Todas as marcas pertencem aos seus respectivos proprietários.
- **Sem Conteúdo Protegido Incluso**: Este repositório **não inclui** character cards de terceiros, pesos de modelos de IA, cookies/chaves privadas ou dumps proprietários de CSV do Danbooru/Rule34. O usuário fornece seus próprios modelos, cards e arquivos CSV opcionais.
- **Responsabilidade do Usuário**: O usuário é integralmente responsável por respeitar os Termos de Uso dos serviços externos acessados e as leis locais aplicáveis ao conteúdo gerado localmente.

---

<p align="center">
  Feito com ❤️ usando <strong>Google Antigravity</strong> + <strong>Google Gemini</strong>
</p>
