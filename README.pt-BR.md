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
> **Nota do Autor & Status do Projeto (Sem Suporte — Forks são Bem-Vindos!)**
>
> Eu **não sou programador**. Procurei na comunidade alguma ferramenta local que fizesse tudo isso de uma maneira mais *user-friendly*, mas todas as opções existentes ou não funcionavam totalmente do jeito certo para mim, ou não entregavam a velocidade necessária na minha máquina — e é exatamente por isso que este projeto existe.
>
> Deixo claro que **não vou dar suporte nem manutenção contínua** ao projeto. Ele está disponível sob a **Licença MIT** no estado em que se encontra: **quem quiser fazer forks, corrigir bugs ou melhorar o projeto fica totalmente à vontade!**

---

## Principais Capacidades

- **Suporte Multi-Backend LLM**: Compatível com **LM Studio**, **Ollama**, **koboldcpp** ou qualquer API OpenAI-compatible (com suporte a API Key opcional).
- **Memória de Mundo em 4 Camadas**: Feita para RPs longos (1.500+ mensagens) mantendo a VRAM constante:
  1. *Janela Deslizante Recente* (últimas 24 mensagens brutas)
  2. *Estado Atual do Mundo* (local, roupas, ferimentos, missões, relacionamentos)
  3. *Fatos Permanentes / Cânone* (marcos irreversíveis da história)
  4. *Capítulos Episódicos + Busca BM25* (resume automaticamente a cada 25 mensagens e resgata os capítulos passados mais relevantes)
- **Ilustração de Cena no SwarmUI &amp; Agente de Imagem**:
  - Agente de Imagem dedicado que converte o momento exato da cena em tags fiéis de Danbooru/Rule34.
  - **Proporção Inteligente**: Escolha **"IA Decide (Automático)"**, proporções prontas (`2:3`, `1:1`, `3:2`, `16:9`, `9:16`) ou **Personalizado**, combinando com **Tamanhos Base** (`512`, `768`, `1024`, `1280`, `1536` px).
  - **Até 5 LoRAs Dinâmicos**: 2 espaços sempre abertos + botão `+ ADD LoRA` para adicionar até 5 LoRAs simultâneos com controle individual de peso.
  - **Modal Interativo na Imagem**: A imagem aparece limpa no chat — clique em qualquer imagem gerada para ver e editar livremente o prompt, negativo, modelo, LoRAs, resolução, steps e CFG, e regerar na hora.
  - **Dicionário de Tags Starter (MIT)** incluso + detecção automática de `danbooru.csv` / `rule34.csv` do SwarmUI + importador de CSV personalizado.
- **Bot Studio &amp; Persona Studio (V2/V3 + Gerador IA)**:
  - Importa e exporta Character Cards `.PNG` (chunks V2 `chara` e V3 `ccv3`) e `.JSON` com Lorebooks, Saudações Alternativas, Depth Prompt e Regex Scripts da comunidade.
  - Gera personagens e personas **Originais** ou **Já Existentes** (com pesquisa automática na Wikipedia/Fandom + imagens de referência + avatar no SwarmUI).
  - **Bot Updater Seguro**: Atualiza imagem ou ficha inteira buscando no BotBooru / Chub.ai / Web — se a atualização completa falhar, atualiza *apenas a imagem* mantendo seu bot original 100% intacto.
- **BotBooru Explorer**:
  - Integração com a API oficial do BotBooru (com login opcional), **tags clicáveis** nos cards e detalhes para filtrar só bots com aquela tag, seletor de resultados por página (`12`, `24`, `48` ou **Sem limite / Scroll Infinito**) e paginação no topo e no final da página.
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
