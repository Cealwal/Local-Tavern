<p align="center">
  <img src="public/assets/github-logo.jpg" alt="Local Tavern Logo" width="180" style="border-radius: 18px;" />
</p>

<h1 align="center">Local Tavern — Central AI Hub</h1>

<p align="center">
  <strong>100% Local, Private &amp; Zero-Dependency AI Roleplay, Episodic Memory &amp; SwarmUI Illustration Hub</strong>
</p>

<p align="center">
  <a href="README.md">🇺🇸 English</a> &nbsp;|&nbsp; <a href="README.pt-BR.md">🇧🇷 Português (Brasil)</a>
</p>

<p align="center">
  <img src="public/assets/tavern-bg.jpg" alt="Local Tavern Banner" width="820" style="border-radius: 12px;" />
</p>

---

## What is Local Tavern?

**Local Tavern** is a self-hosted, zero-dependency Node.js web application that unites local **LLM Roleplay** (LM Studio, Ollama, koboldcpp, or any OpenAI-compatible server) with **SwarmUI Image Generation**, **4-Layer Episodic World Memory**, **Character Card V2/V3 Studios**, and **BotBooru Discovery** inside a fast, customizable, bilingual interface accessible from your PC, smartphone, tablet, or Chromebook over your local network (LAN).

> **Built with:** Developed using **Google Antigravity** + **Google Gemini**.

> [!NOTE]
> **Author's Story, Transparency & Project Status (No Further Development — Forks Welcome!)**
>
> - **Who built this & why:** I am a **Brazilian user with zero programming background**. I previously used bot platforms like **Chub.ai**, **Character Tavern**, and **JanitorAI** (which start out generous with free tiers, and understandably introduce more limits and paywalls over time for non-paying accounts). I always wanted a more user-friendly way to integrate local tools—especially **SwarmUI** today (and **Automatic1111** back in the day)—to visualize the character and scenery live during roleplay, which closed-API web platforms simply do not allow. Existing local options didn't work quite right or fast enough on my machine, so I poured all my accumulated notes, ideas, and frustrations into creating **Local Tavern** as a **functional concept** that runs independently of monthly/annual subscriptions and paywalls.
> - **AI Limitations & Model Dependence:** Please keep in mind that **the AI can make mistakes** when generating scene images and will not always be 100% faithful to the scene. Both roleplay quality and image fidelity depend **entirely on the local models** you choose to run on your own computer.
> - **Hardware & Testing:** I **did not test this on lower-end machines**, because the heavy lifting is performed entirely by third-party local programs (LLM servers + SwarmUI) and therefore depends solely on your PC's hardware capacity.
> - **Possible Unknown Issues:** Because this was built as a functional concept by a non-programmer, there may be unknown UI or code issues I haven't encountered.
> - **Clean & Safe Code:** This repository contains **zero malicious files or code** designed to harm the end user—everything is plain, inspectable open-source JavaScript, HTML, and CSS.
> - **User Responsibility:** I take **no responsibility for how the end user uses this tool**. Everything required to run Local Tavern—character cards/bots, LLMs, image generation models, tag lists, and any optional personal BotBooru account—is supplied entirely by the user.
> - **No Ongoing Support (Forks Encouraged!):** I **will not be working on this project anymore**, nor providing support or implementing new feature requests/suggestions, as it has already fulfilled all the notes and goals I set out to build. However, under the **MIT License**, **anyone is 100% free to fork, modify, fix bugs, remove features, or integrate other LLM and image-generation backends!**

---

## Key Capabilities

- **Multi-Backend Local LLM Support & Customizable RP Modes**: Connect seamlessly to **LM Studio**, **Ollama**, **koboldcpp**, or any OpenAI-compatible API (with optional Bearer API Key), and switch between editable LLM instruction presets (**Story Focused** — controls only the bot/NPCs/world without speaking for your persona, **Free Mode** — full narrator/character freedom, or **Custom**).
- **4-Layer Episodic World Memory**: Designed for long-form roleplays (1,500+ messages) without exploding VRAM:
  1. *Recent Sliding Window* (last 24 raw messages)
  2. *Live World State* (location, outfits, injuries, active quests, relationships)
  3. *Permanent Core Facts / Canon* (irreversible milestones)
  4. *Episodic Chapters + BM25 Retrieval* (automatically summarizes every 25 messages and retrieves the most relevant past chapters)
- **SwarmUI Scene Illustration & IMG Interpreter**:
  - Dedicated **IMG Interpreter** (*Interpretador IMG*) extracts faithful Danbooru/Rule34 visual prompts from the exact current RP moment.
  - **Smart Aspect Ratio**: Choose **"AI Decides (Auto)"**, standard ratios (`2:3`, `1:1`, `3:2`, `16:9`, `9:16`), or **Custom**, paired with **Base Sizes** (`512`, `768`, `1024`, `1280`, `1536` px).
  - **Up to 5 Dynamic LoRAs**: 2 slots always open + `+ ADD LoRA` button up to 5 concurrent LoRAs with individual weights.
  - **⚡ Optional LCM LoRA Fast Mode Preset** *(disabled by default)*: One-click toggle in the Chat Panel, Settings, and Image Inspector that applies the tuned SDXL/Illustrious sweet spot (`lcm` sampler, `beta` scheduler, `overridepredictiontype = lcm`, `CLIP -2`, `10 steps`, `CFG 2.0`, auto-detected LCM LoRA injected at weight `0.8` without overwriting your other LoRAs) for ~3× faster image generation. **No SwarmUI preset import needed** — just download an SDXL LCM LoRA (e.g. [latent-consistency/lcm-lora-sdxl](https://huggingface.co/latent-consistency/lcm-lora-sdxl)) into your `SwarmUI/Models/Lora/` folder (with `lcm` in the filename) and Local Tavern detects and applies it automatically.
  - **Click-to-Inspect & Edit Modal**: Clean images in chat — click any generated image to view/edit its prompt, negative prompt, model, LoRAs, resolution, steps, and CFG, and regenerate directly in place.
  - **Built-in MIT Starter Tag Dictionary** + auto-detection of local SwarmUI `danbooru.csv` / `rule34.csv` + one-click custom CSV tag importer.
- **Unified Studio & Gallery (Bots + Personas with Tags & Bulk Actions)**:
  - Single **Studio** tab with instant toggle between **Bot Studio (V2/V3)** and **Persona Studio**, and matching **Bots / Personas** switcher in the **Gallery** with tag filtering and **Bulk Select** for both (bulk delete, **bulk export `.PNG` or `.JSON`**, and **bulk Bot Updater** — image-only or full card with safe fallback).
  - Import/export standard SillyTavern `.PNG` (V2 `chara` & V3 `ccv3` chunks) and `.JSON` cards with Lorebooks, Alternate Greetings, Depth Prompts, and Community Regex Scripts.
  - Generate **Original** or **Existing** (Wiki/Fandom + Reference Images) characters & personas (with tags) and automatic SwarmUI avatars, plus **1-click `✨ Auto-Tags`** in both Bot & Persona Studios to auto-fill tags from your description, personality, and scenario.
  - **Safe Bot Updater**: Update missing avatars or full cards from BotBooru / Chub.ai / Web — if full card fetch fails, it safely updates *only the image* while keeping your original bot 100% untouched.
- **BotBooru Explorer**:
  - Browse via the public BotBooru REST API (optional user login unlocks additional **NSFW/NSFL** tags in the popular tag picker), **live tag autocomplete** as you type, **color-coded tags by BotBooru category** clearly separated from free-text search, clickable tags on cards & modals, `12 / 24 / 48` or **Unlimited (Infinite Scroll)** pagination, and **1-click "Use as Persona"** (extracts only the character's essential description/personality, tags & photo into a clean Persona).
- **Chat Controls, Modular Drag-and-Drop Panel, Avatars & Android Support**:
  - **Bidirectional Local Auto-Translate (PT-BR ↔ EN-US, off by default)**: optional toggle (in Chat Panel & Settings) that translates initial bot greetings automatically, silently translates your messages (*actions* & *"dialogue"*) into the bot's native language in the background for higher RP quality, and translates bot replies back into your language (with 1-click **View Original / View Translation** toggle).
  - **Bulk Chat Cleanup ("My Chats")**: select multiple bots' conversations to either **Delete All** or **Delete Branches Only (Reset Chat 1)** leaving only a fresh initial greeting.
  - **Modular Chat Panel**: every settings category in the chat drawer can be **collapsed/expanded** and **freely reordered via drag-and-drop** (saved automatically).
  - **Fine-Grained Message Controls**: delete a single reply or delete a message + everything after it directly in chat; branch/fork any message into a new timeline.
  - **Clickable Full-Size Avatar Lightbox**: click any Bot or Persona profile picture in chat to view/download the full image.
  - **Custom Chat Avatar Aspect Ratios & Size Sliders**: configure Bot and Persona avatar framing in chat (`Default circle`, `1:1`, `3:4`, `2:3`, `6:9`, `9:16`, `16:9`, or `Original`), resize avatars smoothly (`28px–140px`) with a **linked or independent Bot/Persona size slider**, and toggle Persona avatar visibility.
  - **Android & Mobile Friendly**: responsive touch-friendly card buttons, stacked mobile modals, and 6-tab bottom navigation bar over LAN/QR Code.
- **6 Migration Layout Presets & Full Personalization**:
  - Default sleek **Local Tavern** left-sidebar layout with neutral monochrome palette (Black / Dark Gray / Light Gray).
  - Switch in 1 click to familiar migration layouts: **Local Tavern Default**, **Character.AI Style**, **Chub.ai / Venus**, **SillyTavern Classic**, **JanitorAI / Agnai**, and **Local Tavern Gold**.
  - Full **Bilingual UI (English + Portuguese BR)** with instant toggle.
  - **LAN / Mobile QR Code**: Chat from your phone or tablet on the same Wi-Fi network.

---

## Tested Models

Local Tavern has been actively developed and verified with the following local models:

| Category | Model | Notes |
|---|---|---|
| **LLM (Roleplay & Agent)** | **Gemma 4 E4B Uncensored** | Primary tested model for uncensored RP, memory summarization & prompt extraction |
| **LLM (Roleplay & Agent)** | **Gemma 4 E4B** (Standard) | Tested for general RP, Bot/Persona Studio generation & structured JSON output |
| **SwarmUI (Images)** | **BananaSplitzXXL 1.2.1** (`bananaSplitzXXL121`) | Tested with Illustrious/Danbooru/R34 tags & multi-LoRA scene generation |
| **SwarmUI (Images)** | **BananaSplitzXXL v2.0** (`bananaSplitzXXL_v20`) | Tested with Illustrious/Danbooru/R34 tags & multi-LoRA scene generation |

*(Any other OpenAI-compatible LLM and SDXL/Illustrious/Flux checkpoint in SwarmUI will also work.)*

---

## Hardware & Software Requirements

### Estimated PC Hardware

| Tier | GPU (VRAM) | System RAM | CPU | Storage | Experience |
|---|---|---|---|---|---|
| **Minimum** | 6–8 GB VRAM (e.g. RTX 3060 8GB / 4060) | 16 GB | 4–6 cores | 15 GB SSD | Smooth 4B–8B quantized LLMs + SDXL 768–1024px |
| **Recommended** | **12 GB VRAM** (e.g. **RTX 3060 12GB** / RTX 4070) | **32 GB** | **6+ cores** (e.g. i5-10400F+) | 30+ GB SSD | Fast Gemma 4 E4B + BananaSplitzXXL 1024px + multi-LoRA |
| **Enthusiast** | 16–24 GB VRAM (RTX 3090 / 4080 / 4090) | 32–64 GB | 8+ cores | 50+ GB NVMe | Large LLMs + high-res 1280–1536px + instant switching |

### Required Software

1. **Local Tavern** (either the standalone Windows `.exe` OR **Node.js v20+**).
2. **At least one Local LLM Server**:
   - [LM Studio](https://lmstudio.ai/) *(default port `1234`)* — Recommended
   - [Ollama](https://ollama.com/) *(port `11434`)*
   - [koboldcpp](https://github.com/LostRuins/koboldcpp) *(port `5001`)*
3. **Optional (for AI Image Generation)**:
   - [SwarmUI](https://github.com/mcmonkeyprojects/SwarmUI) *(default port `7801`)*

---

## Installation Guide

### Option 1 — Windows Standalone `.exe` (Easiest — No Node.js Required)

1. Go to the [**Releases**](../../releases) page of this repository and download `LocalTavern.exe` (or the release `.zip` containing `LocalTavern.exe`, `public/`, and `data/`).
2. Extract the folder anywhere on your PC (e.g. `C:\Local-Tavern`).
3. Double-click **`LocalTavern.exe`**.
4. Open your browser at **`http://127.0.0.1:3030`**.

### Option 2 — Windows (`.bat` or Command Prompt / CMD)

Make sure you have [Node.js 20+](https://nodejs.org/) and [Git](https://git-scm.com/) installed:

```cmd
git clone https://github.com/Cealwal/Local-Tavern.git
cd Local-Tavern
```

- **Double-click** `start-windows.bat` (auto-starts the server and opens your browser), **OR** run via CMD:
  ```cmd
  npm start
  ```
- Open **`http://127.0.0.1:3030`** in your browser.

*(Optional: build your own `.exe` on Windows with `npm run build:exe`.)*

### Option 3 — Linux

Make sure you have Node.js 20+ installed (`node -v`):

```bash
git clone https://github.com/Cealwal/Local-Tavern.git
cd Local-Tavern
chmod +x start-linux.sh
./start-linux.sh
```

Or run directly with:
```bash
npm start
```

### Option 4 — macOS

```bash
git clone https://github.com/Cealwal/Local-Tavern.git
cd Local-Tavern
chmod +x start-mac.command
./start-mac.command
```

### Environment Variables (Optional)

| Variable | Default | Description |
|---|---|---|
| `LT_PORT` | `3030` | HTTP server port |
| `LT_HOST` | `0.0.0.0` | Bind host (`0.0.0.0` enables LAN/mobile access) |
| `LLM_URL` | `http://127.0.0.1:1234` | OpenAI-compatible LLM endpoint |
| `LLM_API_KEY` | *(empty)* | Optional Bearer token for protected endpoints |
| `SWARMUI_URL` | `http://127.0.0.1:7801` | SwarmUI WebAPI URL |
| `SWARMUI_DIR` | *(auto-detected)* | Local SwarmUI folder for checkpoints, LoRAs & CSV tags |
| `LT_DATA_DIR` | *(auto)* | Custom folder for characters, avatars & personas |

---

## Legal Notice & Third-Party Disclaimer

- **License**: Local Tavern's source code and starter tag dictionary are released under the **MIT License** (see [LICENSE](LICENSE)).
- **BotBooru & External Services**: Local Tavern is an **independent, unofficial client** that interacts with public APIs (such as `botbooru.com`, `chub.ai`, Wikipedia) strictly on behalf of the end user. Local Tavern is **not affiliated with, endorsed by, or sponsored by** BotBooru, Character Tavern, Character.AI, Chub.ai, SillyTavern, JanitorAI, LM Studio, or SwarmUI. All trademarks belong to their respective owners.
- **No Copyrighted Content Bundled**: This repository contains **zero** copyrighted character cards, third-party model weights, private API keys, cookies, or proprietary Danbooru/Rule34 CSV dumps. Users supply their own local models, cards, and optional CSV tag files.
- **User Responsibility**: Users are solely responsible for complying with the Terms of Service of any external site they access and with applicable local laws regarding AI-generated content.

---

<p align="center">
  Made with ❤️ using <strong>Google Antigravity</strong> + <strong>Google Gemini</strong>
</p>
