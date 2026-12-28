(() => {
  var __create = Object.create;
  var __defProp = Object.defineProperty;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __getProtoOf = Object.getPrototypeOf;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __defNormalProp = (obj, key, value) => key in obj ? __defProp(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
  var __commonJS = (cb, mod) => function __require() {
    try {
      return mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod), mod.exports;
    } catch (e) {
      throw mod = 0, e;
    }
  };
  var __copyProps = (to, from, except, desc) => {
    if (from && typeof from === "object" || typeof from === "function") {
      for (let key of __getOwnPropNames(from))
        if (!__hasOwnProp.call(to, key) && key !== except)
          __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
    }
    return to;
  };
  var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
    // If the importer is in node compatibility mode or this is not an ESM
    // file that has been converted to a CommonJS file using a Babel-
    // compatible transform (i.e. "__esModule" has not been set), then set
    // "default" to the CommonJS "module.exports" for node compatibility.
    isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
    mod
  ));
  var __publicField = (obj, key, value) => __defNormalProp(obj, typeof key !== "symbol" ? key + "" : key, value);

  // src/phaser-shim.cjs
  var require_phaser_shim = __commonJS({
    "src/phaser-shim.cjs"(exports, module) {
      module.exports = globalThis.Phaser;
    }
  });

  // src/main.ts
  var import_phaser2 = __toESM(require_phaser_shim());

  // src/audio.ts
  var MUTE_STORAGE_KEY = "barrinha_saneamento_muted";
  var VOLUME_STORAGE_KEY = "barrinha_saneamento_volume";
  var SFX_FILES = {
    step: "assets/audio/sfx_step.wav",
    dialog: "assets/audio/sfx_dialog.wav",
    blip: "assets/audio/sfx_blip.wav",
    correct: "assets/audio/sfx_correct.wav",
    wrong: "assets/audio/sfx_wrong.wav",
    fanfare: "assets/audio/sfx_fanfare.wav"
  };
  var GameAudio = class {
    constructor() {
      __publicField(this, "loaded", false);
      __publicField(this, "bgmStarted", false);
      __publicField(this, "muted", false);
      __publicField(this, "masterVolume", 0.7);
      // Unified Web Audio API graph for BGM + ALL SFX (eliminates mobile audio-ducking oscillation!)
      __publicField(this, "audioCtx", null);
      __publicField(this, "masterGain", null);
      __publicField(this, "bgmGain", null);
      __publicField(this, "sfxGain", null);
      __publicField(this, "bgmBuffer", null);
      __publicField(this, "bgmLoopStart", 0);
      __publicField(this, "bgmLoopEnd", 0);
      __publicField(this, "bgmSource", null);
      __publicField(this, "bgmLoadingPromise", null);
      __publicField(this, "sfxBuffers", /* @__PURE__ */ new Map());
      // Fallback HTMLAudioElement only if Web Audio fetch fails (e.g. file://)
      __publicField(this, "fallbackBgmEl", null);
      __publicField(this, "useFallbackSfx", false);
      __publicField(this, "lastPlayedAt", /* @__PURE__ */ new Map());
      try {
        this.muted = localStorage.getItem(MUTE_STORAGE_KEY) === "1";
        const savedVol = localStorage.getItem(VOLUME_STORAGE_KEY);
        if (savedVol !== null) {
          const parsed = Number(savedVol);
          if (!Number.isNaN(parsed)) {
            this.masterVolume = Math.max(0, Math.min(1, parsed));
          }
        }
      } catch {
        this.muted = false;
        this.masterVolume = 0.7;
      }
    }
    getEffectiveMaster() {
      if (this.muted || this.masterVolume <= 1e-3) return 0;
      return Math.max(0, Math.min(1, this.masterVolume));
    }
    ensureAudioContext() {
      if (this.audioCtx) return this.audioCtx;
      const AudioCtxCtor = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtxCtor) return null;
      try {
        this.audioCtx = new AudioCtxCtor();
        this.masterGain = this.audioCtx.createGain();
        this.masterGain.gain.value = this.getEffectiveMaster();
        this.masterGain.connect(this.audioCtx.destination);
        this.bgmGain = this.audioCtx.createGain();
        this.bgmGain.gain.value = 0.4;
        this.bgmGain.connect(this.masterGain);
        this.sfxGain = this.audioCtx.createGain();
        this.sfxGain.gain.value = 0.85;
        this.sfxGain.connect(this.masterGain);
        return this.audioCtx;
      } catch {
        return null;
      }
    }
    computeTrimmedLoopPoints(buffer) {
      const threshold = 4e-3;
      const len = buffer.length;
      const chCount = buffer.numberOfChannels;
      let firstNonSilent = 0;
      let lastNonSilent = len - 1;
      outerStart: for (let i = 0; i < len; i++) {
        for (let c = 0; c < chCount; c++) {
          if (Math.abs(buffer.getChannelData(c)[i]) > threshold) {
            firstNonSilent = i;
            break outerStart;
          }
        }
      }
      outerEnd: for (let i = len - 1; i > firstNonSilent; i--) {
        for (let c = 0; c < chCount; c++) {
          if (Math.abs(buffer.getChannelData(c)[i]) > threshold) {
            lastNonSilent = i;
            break outerEnd;
          }
        }
      }
      const start = firstNonSilent / buffer.sampleRate;
      const end = Math.max(start + 0.5, (lastNonSilent + 1) / buffer.sampleRate);
      return { start, end };
    }
    async preload() {
      if (this.loaded) return;
      this.loaded = true;
      const ctx = this.ensureAudioContext();
      if (!ctx) {
        this.useFallbackSfx = true;
        this.initFallbackBgm();
        return;
      }
      this.bgmLoadingPromise = fetch("assets/audio/bgm_barrinha.mp3").then((res) => {
        if (!res.ok) throw new Error("BGM fetch failed");
        return res.arrayBuffer();
      }).then((arr) => ctx.decodeAudioData(arr)).then((decoded) => {
        this.bgmBuffer = decoded;
        const pts = this.computeTrimmedLoopPoints(decoded);
        this.bgmLoopStart = pts.start;
        this.bgmLoopEnd = pts.end;
        if (this.bgmStarted && !this.bgmSource) {
          this.startWebAudioBgm();
        }
      }).catch(() => {
        this.useFallbackSfx = true;
        this.initFallbackBgm();
      });
      for (const [key, url] of Object.entries(SFX_FILES)) {
        fetch(url).then((res) => {
          if (!res.ok) throw new Error(`SFX ${key} fetch failed`);
          return res.arrayBuffer();
        }).then((arr) => ctx.decodeAudioData(arr)).then((decoded) => {
          this.sfxBuffers.set(key, decoded);
        }).catch(() => {
        });
      }
    }
    initFallbackBgm() {
      if (this.fallbackBgmEl) return;
      const bgm = new Audio("assets/audio/bgm_barrinha.mp3");
      bgm.loop = true;
      bgm.volume = 0.4 * this.getEffectiveMaster();
      bgm.muted = this.getEffectiveMaster() <= 1e-3;
      bgm.preload = "auto";
      this.fallbackBgmEl = bgm;
      if (this.bgmStarted) {
        void bgm.play().catch(() => {
        });
      }
    }
    startWebAudioBgm() {
      if (!this.audioCtx || !this.bgmGain || !this.bgmBuffer || this.bgmSource) return;
      try {
        const src = this.audioCtx.createBufferSource();
        src.buffer = this.bgmBuffer;
        src.loop = true;
        src.loopStart = this.bgmLoopStart;
        src.loopEnd = this.bgmLoopEnd;
        src.connect(this.bgmGain);
        src.start(0, this.bgmLoopStart);
        this.bgmSource = src;
      } catch {
        this.initFallbackBgm();
      }
    }
    unlockAndStartBgm() {
      if (!this.loaded) {
        void this.preload();
      }
      this.bgmStarted = true;
      const ctx = this.ensureAudioContext();
      if (ctx) {
        if (ctx.state === "suspended") {
          void ctx.resume().then(() => {
            if (this.bgmBuffer && !this.bgmSource) {
              this.startWebAudioBgm();
            }
          });
        }
        if (this.bgmBuffer && !this.bgmSource) {
          this.startWebAudioBgm();
          return;
        }
        if (this.bgmLoadingPromise) return;
      }
      if (!this.fallbackBgmEl) {
        this.initFallbackBgm();
      }
      if (this.fallbackBgmEl && this.fallbackBgmEl.paused) {
        const m = this.getEffectiveMaster();
        this.fallbackBgmEl.muted = m <= 1e-3;
        this.fallbackBgmEl.volume = 0.4 * m;
        void this.fallbackBgmEl.play().catch(() => {
          this.bgmStarted = false;
        });
      }
    }
    applyMasterVolume() {
      const m = this.getEffectiveMaster();
      if (this.masterGain && this.audioCtx) {
        this.masterGain.gain.setTargetAtTime(m, this.audioCtx.currentTime, 0.02);
      }
      if (this.fallbackBgmEl) {
        this.fallbackBgmEl.volume = 0.4 * m;
        this.fallbackBgmEl.muted = m <= 1e-3;
        if (m > 1e-3 && this.fallbackBgmEl.paused && this.bgmStarted) {
          void this.fallbackBgmEl.play().catch(() => {
          });
        }
      }
    }
    playSfx(key, opts = {}) {
      const m = this.getEffectiveMaster();
      if (m <= 1e-3) return;
      const minGapMs = opts.minGapMs ?? 70;
      const now = performance.now();
      const prev = this.lastPlayedAt.get(key) ?? 0;
      if (now - prev < minGapMs) return;
      this.lastPlayedAt.set(key, now);
      const vol = Math.max(0, Math.min(1, opts.volume ?? 0.6));
      const buf = this.sfxBuffers.get(key);
      if (buf && this.audioCtx && this.sfxGain) {
        if (this.audioCtx.state === "suspended") {
          void this.audioCtx.resume();
        }
        try {
          const src = this.audioCtx.createBufferSource();
          src.buffer = buf;
          const g = this.audioCtx.createGain();
          g.gain.value = vol;
          src.connect(g);
          g.connect(this.sfxGain);
          src.start(0);
          return;
        } catch {
        }
      }
      if (this.useFallbackSfx) {
        const url = SFX_FILES[key];
        if (!url) return;
        try {
          const el = new Audio(url);
          el.volume = Math.max(0, Math.min(1, vol * m));
          void el.play().catch(() => {
          });
        } catch {
        }
      }
    }
    playStep() {
      this.playSfx("step", { volume: 0.16, minGapMs: 280 });
    }
    playDialog() {
      this.playSfx("dialog", { volume: 0.48, minGapMs: 120 });
    }
    playBlip() {
      this.playSfx("blip", { volume: 0.4, minGapMs: 60 });
    }
    playCorrect() {
      this.playSfx("correct", { volume: 0.65, minGapMs: 120 });
    }
    playWrong() {
      this.playSfx("wrong", { volume: 0.48, minGapMs: 120 });
    }
    playFanfare() {
      this.playSfx("fanfare", { volume: 0.72, minGapMs: 200 });
    }
    setVolume(volume) {
      this.masterVolume = Math.max(0, Math.min(1, volume));
      if (this.masterVolume > 0 && this.muted) {
        this.muted = false;
      }
      try {
        localStorage.setItem(VOLUME_STORAGE_KEY, String(this.masterVolume));
        localStorage.setItem(MUTE_STORAGE_KEY, this.muted ? "1" : "0");
      } catch {
      }
      this.applyMasterVolume();
      return this.masterVolume;
    }
    getVolume() {
      return this.masterVolume;
    }
    toggleMute() {
      this.muted = !this.muted;
      if (!this.muted && this.masterVolume <= 0.01) {
        this.masterVolume = 0.5;
        try {
          localStorage.setItem(VOLUME_STORAGE_KEY, String(this.masterVolume));
        } catch {
        }
      }
      try {
        localStorage.setItem(MUTE_STORAGE_KEY, this.muted ? "1" : "0");
      } catch {
      }
      this.applyMasterVolume();
      return this.muted;
    }
    isMuted() {
      return this.muted || this.masterVolume <= 1e-3;
    }
  };

  // src/scenes/TownScene.ts
  var import_phaser = __toESM(require_phaser_shim());

  // src/data/questions/comercial.ts
  var COMERCIAL_QUESTIONS = [
    // Bloco A: Atendimento, Direitos e Regras Gerais (Resolução ARES-PCJ nº 50)
    {
      prompt: "Qual \xE9 a principal norma da ag\xEAncia reguladora que estabelece as Condi\xE7\xF5es Gerais de Presta\xE7\xE3o dos Servi\xE7os de \xC1gua e Esgoto em Barrinha?",
      options: [
        "Portaria GM/MS n\xBA 888",
        "Resolu\xE7\xE3o ARES-PCJ n\xBA 50",
        "Resolu\xE7\xE3o CONAMA n\xBA 357",
        "Portaria INMETRO n\xBA 246"
      ],
      correctIndex: 1,
      hint: "Dica: Pense na norma editada pela pr\xF3pria ag\xEAncia reguladora regional para definir direitos, deveres e regras comerciais do saneamento.",
      successNote: "A Resolu\xE7\xE3o ARES-PCJ n\xBA 50 estabelece as Condi\xE7\xF5es Gerais de Presta\xE7\xE3o dos Servi\xE7os de \xC1gua e Esgoto, servindo como base regulat\xF3ria para todo o atendimento comercial."
    },
    {
      prompt: "Segundo a Resolu\xE7\xE3o ARES-PCJ n\xBA 50, qual deve ser a disponibilidade do sistema de atendimento telef\xF4nico gratuito da concession\xE1ria para os usu\xE1rios?",
      options: [
        "Apenas em hor\xE1rio comercial, de segunda a sexta",
        "De segunda a s\xE1bado, entre 8h e 18h cont\xEDnuas",
        "24 horas por dia, durante os 7 dias da semana",
        "Em dias \xFAteis e em plant\xF5es de feriados locais"
      ],
      correctIndex: 2,
      hint: "Dica: Considere que o abastecimento de \xE1gua e o esgotamento sanit\xE1rio s\xE3o servi\xE7os p\xFAblicos essenciais que nunca param, mesmo de madrugada.",
      successNote: "Por ser um servi\xE7o essencial e ininterrupto, o atendimento telef\xF4nico gratuito deve operar 24 horas por dia, 7 dias por semana, garantindo suporte imediato a emerg\xEAncias."
    },
    {
      prompt: "O que \xE9 obrigat\xF3rio fazer sempre que um usu\xE1rio registra uma reclama\xE7\xE3o ou solicita\xE7\xE3o de servi\xE7o nos canais da Barrinha Saneamento?",
      options: [
        "Orientar o cliente a retornar no pr\xF3ximo dia \xFAtil",
        "Registrar a demanda e fornecer n\xFAmero de protocolo",
        "Cobrar previamente uma taxa fixa de atendimento",
        "Encaminhar o pedido diretamente para a Prefeitura"
      ],
      correctIndex: 1,
      hint: "Dica: Todo atendimento precisa deixar um comprovante rastre\xE1vel que permita ao cliente e \xE0 concession\xE1ria acompanhar prazos e hist\xF3rico.",
      successNote: "Todo atendimento deve ser registrado e receber um n\xFAmero de protocolo, garantindo rastreabilidade, transpar\xEAncia e controle rigoroso dos prazos regulat\xF3rios."
    },
    {
      prompt: "Qual documento oficial da Barrinha Saneamento re\xFAne todos os servi\xE7os dispon\xEDveis, requisitos, formas de atendimento, prazos de execu\xE7\xE3o e valores?",
      options: [
        "Manual de Obras do Empreendedor",
        "Carta de Servi\xE7os ao Cliente",
        "Relat\xF3rio Anual de Opera\xE7\xF5es",
        "Estatuto Social da Concession\xE1ria"
      ],
      correctIndex: 1,
      hint: "Dica: Trata-se do guia p\xFAblico de transpar\xEAncia feito sob medida para orientar o consumidor sobre o que pedir, como pedir e quanto custa.",
      successNote: "A Carta de Servi\xE7os ao Cliente centraliza requisitos, canais, prazos e valores, fortalecendo a transpar\xEAncia e agilizando a orienta\xE7\xE3o no atendimento."
    },
    {
      prompt: "Por quanto tempo m\xEDnimo a concession\xE1ria deve manter arquivados os registros de valores cobrados, data e hor\xE1rio das solicita\xE7\xF5es e execu\xE7\xE3o dos servi\xE7os?",
      options: ["6 meses", "12 meses", "24 meses", "60 meses"],
      correctIndex: 3,
      hint: "Dica: O prazo regulat\xF3rio de guarda documental acompanha o per\xEDodo tradicional de cinco anos usado para comprova\xE7\xE3o hist\xF3rica e auditorias.",
      successNote: "A Resolu\xE7\xE3o ARES-PCJ n\xBA 50 exige a guarda desses registros por no m\xEDnimo 60 meses (5 anos), assegurando hist\xF3rico confi\xE1vel para auditorias e consultas do usu\xE1rio."
    },
    {
      prompt: "At\xE9 qual m\xEAs do ano seguinte a concession\xE1ria deve emitir e encaminhar ao consumidor a Declara\xE7\xE3o de Quita\xE7\xE3o Anual de D\xE9bitos?",
      options: ["Janeiro", "Mar\xE7o", "Maio", "Julho"],
      correctIndex: 2,
      hint: "Dica: Esse prazo segue a lei federal de quita\xE7\xE3o anual de d\xE9bitos e cai no final do quinto m\xEAs do calend\xE1rio.",
      successNote: "A Declara\xE7\xE3o de Quita\xE7\xE3o Anual de D\xE9bitos deve ser enviada na fatura a vencer at\xE9 maio do ano seguinte, substituindo a guarda de comprovantes mensais antigos."
    },
    {
      prompt: "Al\xE9m do Regulamento e das normas da ARES-PCJ, qual lei federal protege diretamente a rela\xE7\xE3o entre o usu\xE1rio e a Barrinha Saneamento?",
      options: [
        "C\xF3digo de Defesa do Consumidor (CDC)",
        "C\xF3digo Florestal Brasileiro (CFB)",
        "Lei de Diretrizes da Educa\xE7\xE3o (LDB)",
        "Estatuto Nacional da Cidade (ENC)"
      ],
      correctIndex: 0,
      hint: "Dica: Servi\xE7os p\xFAblicos remunerados por tarifa tamb\xE9m se enquadram na legisla\xE7\xE3o que garante informa\xE7\xE3o clara, boa-f\xE9 e respeito ao cidad\xE3o que consome.",
      successNote: "O C\xF3digo de Defesa do Consumidor (CDC) complementa as normas regulat\xF3rias e exige transpar\xEAncia, clareza nas faturas e tratamento respeitoso ao usu\xE1rio."
    },
    {
      prompt: 'A Lei n\xBA 8.987/95 determina que a concess\xE3o deve oferecer um "servi\xE7o adequado". Quais s\xE3o alguns dos pilares desse conceito?',
      options: [
        "Exclusividade comercial, sigilo e lucro m\xE1ximo",
        "Efici\xEAncia, continuidade, seguran\xE7a e cortesia",
        "Atendimento presencial e tarifa fixa imut\xE1vel",
        "Autonomia absoluta sem fiscaliza\xE7\xE3o externa"
      ],
      correctIndex: 1,
      hint: "Dica: Pense nos atributos de qualidade que o cidad\xE3o espera no dia a dia: \xE1gua sem falhas, opera\xE7\xE3o segura, bom desempenho e atendimento educado.",
      successNote: "Efici\xEAncia, continuidade, seguran\xE7a e cortesia s\xE3o pilares legais do servi\xE7o adequado previstos na Lei de Concess\xF5es, orientando toda a rotina da equipe."
    },
    // Bloco B: Tarifa Social (Resolução ARES-PCJ nº 592/2024)
    {
      prompt: "Qual \xE9 o objetivo principal da Tarifa Social na Barrinha Saneamento?",
      options: [
        "Reduzir a fatura de grandes ind\xFAstrias instaladas na cidade",
        "Conceder descontos residenciais a fam\xEDlias em vulnerabilidade",
        "Isentar im\xF3veis comerciais abertos nos \xFAltimos doze meses",
        "Oferecer desconto progressivo para im\xF3veis com \xE1rea de lazer"
      ],
      correctIndex: 1,
      hint: "Dica: Pense na fun\xE7\xE3o de inclus\xE3o desse benef\xEDcio, criado exclusivamente para aliviar o or\xE7amento de moradias de baixa renda.",
      successNote: "A Tarifa Social promove inclus\xE3o e acesso digno ao saneamento, reduzindo o peso da fatura residencial para fam\xEDlias em situa\xE7\xE3o de vulnerabilidade socioecon\xF4mica."
    },
    {
      prompt: "Qual \xE9 o crit\xE9rio de renda familiar para se enquadrar na Tarifa Social em Barrinha?",
      options: [
        "Renda familiar total de at\xE9 cinco sal\xE1rios-m\xEDnimos",
        "Renda per capita de at\xE9 meio sal\xE1rio-m\xEDnimo mensal",
        "Renda per capita de at\xE9 dois sal\xE1rios-m\xEDnimos ao m\xEAs",
        "Qualquer fam\xEDlia com filhos, sem limite de renda"
      ],
      correctIndex: 1,
      hint: "Dica: O enquadramento avalia o valor m\xE9dio ganho por cada morador da casa, usando o mesmo teto cl\xE1ssico de programas sociais federais.",
      successNote: "O enquadramento exige renda per capita de at\xE9 meio sal\xE1rio-m\xEDnimo, contemplando tamb\xE9m desempregados e habita\xE7\xF5es coletivas sociais dentro das regras da ARES-PCJ."
    },
    {
      prompt: "Qual \xE9 o percentual de desconto da Tarifa Residencial Social em Barrinha para quem consome at\xE9 10 m\xB3 de \xE1gua por m\xEAs?",
      options: ["10%", "25%", "50%", "75%"],
      correctIndex: 2,
      hint: "Dica: Na faixa b\xE1sica de consumo essencial, o benef\xEDcio reduz o valor da tarifa residencial normal exatamente pela metade.",
      successNote: "Na faixa de 0 a 10 m\xB3, a Tarifa Social garante 50% de desconto sobre a tarifa residencial normal, assegurando acesso acess\xEDvel ao consumo essencial."
    },
    {
      prompt: "E se a fam\xEDlia benefici\xE1ria da Tarifa Social consumir entre 11 m\xB3 e 20 m\xB3 no m\xEAs, qual ser\xE1 o desconto aplicado nessa faixa?",
      options: [
        "Perda imediata de todo o benef\xEDcio social",
        "Desconto reduzido para 25% nessa faixa",
        "Desconto mantido integralmente em 50%",
        "Desconto ampliado para 75% nessa faixa"
      ],
      correctIndex: 1,
      hint: "Dica: Acima do consumo b\xE1sico, o benef\xEDcio continua existindo, mas cai para a metade do percentual inicial para estimular o uso consciente.",
      successNote: "Entre 11 m\xB3 e 20 m\xB3, o desconto passa a ser de 25%, mantendo o apoio \xE0s fam\xEDlias enquanto incentiva o controle do consumo de \xE1gua."
    },
    {
      prompt: "Para ativar a Tarifa Social usando o Cad\xDAnico, o que precisa estar correto no cadastro da Barrinha Saneamento?",
      options: [
        "O im\xF3vel precisa possuir mais de vinte anos de constru\xE7\xE3o",
        "A fatura deve estar no nome do benefici\xE1rio ou familiar",
        "O titular precisa manter d\xE9bito autom\xE1tico ativo no banco",
        "A resid\xEAncia precisa dispensar o uso de reservat\xF3rio"
      ],
      correctIndex: 1,
      hint: "Dica: Para cruzar os dados com a base social do governo, o v\xEDnculo entre o respons\xE1vel pela conta de \xE1gua e o n\xFAcleo familiar cadastrado precisa bater.",
      successNote: "A conta precisa estar na titularidade do benefici\xE1rio ou de familiar inscrito no Cad\xDAnico, permitindo validar o NIS e conceder o benef\xEDcio sem pend\xEAncias."
    },
    {
      prompt: "Se um morador se enquadra na Tarifa Social, mas ainda n\xE3o tem cadastro no Cad\xDAnico, onde o atendente deve orient\xE1-lo a ir em Barrinha?",
      options: [
        "Na delegacia de pol\xEDcia civil do munic\xEDpio",
        "No CRAS (Assist\xEAncia Social) de Barrinha",
        "Na ag\xEAncia central dos Correios da cidade",
        "No cart\xF3rio de registro de im\xF3veis local"
      ],
      correctIndex: 1,
      hint: "Dica: O cadastramento em programas sociais \xE9 feito pelo \xF3rg\xE3o municipal de assist\xEAncia social que atende fam\xEDlias em vulnerabilidade.",
      successNote: "A inscri\xE7\xE3o no Cad\xDAnico \xE9 feita no CRAS de Barrinha (Rua Dom Pedro II, 573), passo essencial para o morador acessar a Tarifa Social com agilidade."
    },
    {
      prompt: "E se o morador atender aos crit\xE9rios de vulnerabilidade, mas o caso dele n\xE3o estiver incluso no Cad\xDAnico, como ele deve solicitar o benef\xEDcio?",
      options: [
        "N\xE3o poder\xE1 obter o desconto em nenhuma hip\xF3tese prevista",
        "Deve enviar uma peti\xE7\xE3o formal diretamente \xE0 ARES-PCJ",
        "Deve pedir no atendimento presencial com a documenta\xE7\xE3o",
        "Receber\xE1 o benef\xEDcio autom\xE1tico sem fazer solicita\xE7\xE3o"
      ],
      correctIndex: 2,
      hint: "Dica: A pr\xF3pria concession\xE1ria disp\xF5e de an\xE1lise direta em loja para comprovar a condi\xE7\xE3o socioecon\xF4mica quando o caso foge da base federal.",
      successNote: "Casos n\xE3o inclusos no Cad\xDAnico podem ser solicitados no atendimento presencial da Barrinha Saneamento com os documentos comprobat\xF3rios para an\xE1lise t\xE9cnica."
    },
    // Bloco C: Estrutura Tarifária e Faturamento
    {
      prompt: "Como funciona o modelo de faixas de consumo na estrutura tarif\xE1ria de Barrinha?",
      options: [
        "Todos pagam um valor fixo \xFAnico, sem medir o volume usado",
        "Quanto maior o consumo mensal, menor fica o pre\xE7o por m\xB3",
        "\xC9 progressivo: quem consome menos paga menos por cada m\xB3",
        "A cobran\xE7a s\xF3 come\xE7a a ser feita acima de 50 m\xB3 ao m\xEAs"
      ],
      correctIndex: 2,
      hint: "Dica: O sistema tarif\xE1rio foi desenhado para premiar quem economiza \xE1gua e desestimular desperd\xEDcios com valores crescentes por faixa.",
      successNote: "A tarifa progressiva cobra menos por m\xB3 nas faixas iniciais e aumenta nas faixas maiores, incentivando o uso racional e garantindo a sustentabilidade do sistema."
    },
    {
      prompt: "Qual \xE9 a primeira faixa de consumo (faixa m\xEDnima) na tabela tarif\xE1ria residencial de Barrinha?",
      options: ["De 0 a 5 m\xB3", "De 0 a 10 m\xB3", "De 0 a 15 m\xB3", "De 0 a 20 m\xB3"],
      correctIndex: 1,
      hint: "Dica: Essa faixa inicial corresponde ao equivalente a dez mil litros de \xE1gua mensais para o atendimento b\xE1sico da resid\xEAncia.",
      successNote: "A primeira faixa residencial vai de 0 a 10 m\xB3 (10 mil litros/m\xEAs), servindo como refer\xEAncia para o consumo m\xEDnimo e para o desconto m\xE1ximo da Tarifa Social."
    },
    {
      prompt: "Por que os im\xF3veis s\xE3o classificados em categorias (Residencial, Residencial Social, Comercial, Industrial, P\xFAblica)?",
      options: [
        "Apenas para compor levantamentos estat\xEDsticos do IBGE",
        "Para definir a ordem dos bairros que recebem \xE1gua primeiro",
        "Para separar quem paga por boleto de quem usa pagamento Pix",
        "Para aplicar tarifas justas conforme uso e perfil econ\xF4mico"
      ],
      correctIndex: 3,
      hint: "Dica: Pense na justi\xE7a tarif\xE1ria e nos subs\xEDdios cruzados que permitem cobrar valores proporcionais \xE0 atividade exercida em cada im\xF3vel.",
      successNote: "A categoriza\xE7\xE3o aplica regras e tarifas adequadas \xE0 atividade e \xE0 capacidade contributiva de cada im\xF3vel, viabilizando subs\xEDdios cruzados como a Tarifa Social."
    },
    {
      prompt: 'Em uma conta de \xE1gua e esgoto, o que significa a "cobran\xE7a pela disponibilidade do servi\xE7o" de esgoto (prevista nas normas regulat\xF3rias)?',
      options: [
        "Taxa aplicada a im\xF3veis que ainda n\xE3o se ligaram \xE0 rede",
        "Cobran\xE7a extra aplicada a quem consome volumes muito altos",
        "Tarifa adicional para quem solicita segunda via da fatura",
        "Multa autom\xE1tica aplicada ap\xF3s tr\xEAs dias de atraso no boleto"
      ],
      correctIndex: 0,
      hint: "Dica: Quando a infraestrutura p\xFAblica j\xE1 passa na porta da casa e a liga\xE7\xE3o \xE9 fact\xEDvel, a lei prev\xEA que o im\xF3vel n\xE3o fique alheio ao sistema.",
      successNote: "A cobran\xE7a por disponibilidade alcan\xE7a im\xF3veis urbanos com rede de esgoto fact\xEDvel na rua ainda sem conex\xE3o, incentivando a liga\xE7\xE3o obrigat\xF3ria e protegendo o meio ambiente."
    },
    {
      prompt: "O que o atendente deve orientar quando um im\xF3vel muda de uso (por exemplo, uma casa vira um restaurante ou sal\xE3o de beleza)?",
      options: [
        "Manter o cadastro residencial sem necessidade de altera\xE7\xE3o",
        "Pedir atualiza\xE7\xE3o cadastral para a categoria Comercial",
        "Solicitar o cancelamento definitivo da liga\xE7\xE3o de \xE1gua",
        "Substituir o hidr\xF4metro atual por um modelo particular"
      ],
      correctIndex: 1,
      hint: "Dica: O cadastro precisa refletir a atividade real exercida no endere\xE7o para evitar faturamento incorreto e notifica\xE7\xF5es de irregularidade.",
      successNote: "Sempre que muda o uso do im\xF3vel, o usu\xE1rio deve solicitar atualiza\xE7\xE3o cadastral para a categoria correta, evitando cobran\xE7as indevidas e autua\xE7\xF5es futuras."
    },
    // Bloco D: Corte, Inadimplência e Religação
    {
      prompt: "Segundo as regras da ARES-PCJ, a \xE1gua de um im\xF3vel pode ser cortada por causa de d\xE9bitos antigos (vencidos h\xE1 mais de 3 meses)?",
      options: [
        "Sim, o corte pode ocorrer a qualquer momento sem limite",
        "Sim, desde que o valor acumulado ultrapasse R$ 500,00",
        "N\xE3o, d\xE9bitos vencidos h\xE1 mais de 3 meses n\xE3o geram corte",
        "Sim, por\xE9m a suspens\xE3o s\xF3 vale para im\xF3veis residenciais"
      ],
      correctIndex: 2,
      hint: "Dica: D\xEDvidas antigas continuam podendo ser cobradas por meios administrativos ou judiciais, mas n\xE3o servem de motivo para interromper o abastecimento atual.",
      successNote: "D\xE9bitos vencidos h\xE1 mais de 3 meses n\xE3o justificam o corte do fornecimento atual, devendo ser cobrados por vias administrativas, negativa\xE7\xE3o ou a\xE7\xE3o judicial."
    },
    {
      prompt: "Se um im\xF3vel est\xE1 com o fornecimento de \xE1gua cortado (seja a pedido do cliente ou por inadimpl\xEAncia), a concession\xE1ria pode continuar cobrando tarifas mensais enquanto durar o corte?",
      options: [
        "Sim, mant\xE9m a cobran\xE7a integral da tarifa m\xEDnima mensal",
        "N\xE3o, n\xE3o h\xE1 cobran\xE7a de tarifas enquanto durar o corte",
        "Sim, cobra metade da tarifa m\xEDnima para manter o cadastro",
        "Sim, suspende a \xE1gua e cobra apenas a parcela de esgoto"
      ],
      correctIndex: 1,
      hint: "Dica: Se o servi\xE7o est\xE1 formalmente interrompido e n\xE3o h\xE1 entrega de \xE1gua ao im\xF3vel, pense no que a norma regulat\xF3ria determina sobre faturar o per\xEDodo.",
      successNote: "Pelas regras da ARES-PCJ, enquanto o fornecimento permanecer cortado n\xE3o h\xE1 cobran\xE7a de tarifas mensais, evitando o ac\xFAmulo indevido de faturas sem servi\xE7o."
    },
    {
      prompt: "Para dar baixa nos d\xE9bitos em atraso e liberar a religa\xE7\xE3o de um cliente que acabou de pagar a conta, o que a concession\xE1ria deve considerar?",
      options: [
        "Aguardar quinze dias \xFAteis ap\xF3s o pagamento ser efetuado",
        "Aceitar apenas pagamentos realizados em dinheiro na loja",
        "Esperar o fechamento e vencimento da fatura do m\xEAs seguinte",
        "Considerar a compensa\xE7\xE3o banc\xE1ria ou comprovante apresentado"
      ],
      correctIndex: 3,
      hint: "Dica: Para agilizar o retorno da \xE1gua, o cliente n\xE3o precisa ficar ref\xE9m apenas do prazo banc\xE1rio se puder provar a quita\xE7\xE3o nos canais oficiais.",
      successNote: "A apresenta\xE7\xE3o do comprovante de pagamento nos canais oficiais permite dar andamento imediato \xE0 baixa e \xE0 religa\xE7\xE3o, sem obrigar o cliente a esperar a compensa\xE7\xE3o banc\xE1ria."
    },
    {
      prompt: "Antes de realizar o corte de \xE1gua por inadimpl\xEAncia, qual \xE9 o procedimento obrigat\xF3rio da concession\xE1ria?",
      options: [
        "Executar o corte imediato no dia seguinte ao vencimento",
        "Emitir aviso pr\xE9vio formal dentro do prazo regulat\xF3rio",
        "Comunicar verbalmente o vizinho mais pr\xF3ximo do im\xF3vel",
        "Fazer uma liga\xE7\xE3o r\xE1pida sem gerar registro ou protocolo"
      ],
      correctIndex: 1,
      hint: "Dica: A suspens\xE3o do abastecimento nunca pode pegar o morador de surpresa; ele tem direito a ser comunicado antes para poder regularizar a pend\xEAncia.",
      successNote: "O aviso pr\xE9vio formal respeitando a anteced\xEAncia regulat\xF3ria \xE9 obrigat\xF3rio antes de qualquer corte por inadimpl\xEAncia, garantindo ao usu\xE1rio chance real de regulariza\xE7\xE3o."
    },
    {
      prompt: "Se um cliente teve a \xE1gua cortada por falta de pagamento e faz uma religa\xE7\xE3o por conta pr\xF3pria (sem autoriza\xE7\xE3o da concession\xE1ria), o que isso caracteriza?",
      options: [
        "Um direito garantido pelo C\xF3digo de Defesa do Consumidor",
        "Um procedimento tolerado se houver pagamento no dia seguinte",
        "Infra\xE7\xE3o grave sujeita a multa, san\xE7\xF5es e retirada do ramal",
        "Uma simples diverg\xEAncia cadastral sem aplica\xE7\xE3o de penalidade"
      ],
      correctIndex: 2,
      hint: "Dica: Romper lacres ou reativar a liga\xE7\xE3o \xE0 revelia viola o regulamento e a integridade da rede; apenas a equipe autorizada pode religar o servi\xE7o.",
      successNote: "A religa\xE7\xE3o \xE0 revelia \xE9 infra\xE7\xE3o grave pass\xEDvel de multa, retirada do ramal e san\xE7\xF5es. Oriente sempre o cliente a quitar o d\xE9bito e aguardar a equipe oficial."
    },
    // Bloco E: Hidrometração e Leitura
    {
      prompt: "De quem \xE9 a propriedade do hidr\xF4metro instalado no im\xF3vel e de quem \xE9 a responsabilidade por zelar por ele?",
      options: [
        "Pertence ao morador, que pode remov\xEA-lo livremente",
        "Pertence \xE0 concession\xE1ria, com guarda pelo usu\xE1rio",
        "Pertence \xE0 Prefeitura, sem dever de guarda ao cliente",
        "N\xE3o possui propriet\xE1rio definido ap\xF3s a instala\xE7\xE3o"
      ],
      correctIndex: 1,
      hint: "Dica: O medidor integra o patrim\xF4nio do servi\xE7o p\xFAblico, mas, por ficar instalado no endere\xE7o do cliente, cabe a ele proteg\xEA-lo como fiel deposit\xE1rio.",
      successNote: "O hidr\xF4metro \xE9 propriedade da concession\xE1ria e o usu\xE1rio atua como fiel deposit\xE1rio, respons\xE1vel por zelar contra danos, furtos e viola\xE7\xF5es."
    },
    {
      prompt: "O que acontece quando o leiturista vai ao im\xF3vel e n\xE3o consegue fazer a leitura (por exemplo, port\xE3o trancado ou c\xE3o solto impedindo o acesso)?",
      options: [
        "A fatura daquele m\xEAs \xE9 cancelada e emitida com valor zerado",
        "O abastecimento \xE9 cortado imediatamente no mesmo dia",
        "Fatura-se pela m\xE9dia recente e orienta-se o livre acesso",
        "O im\xF3vel fica sem conta e paga o dobro no m\xEAs seguinte"
      ],
      correctIndex: 2,
      hint: "Dica: Sem conseguir visualizar o visor, o sistema estima o consumo pelo hist\xF3rico recente at\xE9 que a pr\xF3xima medi\xE7\xE3o real ajuste eventuais diferen\xE7as.",
      successNote: "Sem acesso ao hidr\xF4metro, o faturamento ocorre pela m\xE9dia recente e eventuais diferen\xE7as s\xE3o compensadas na leitura real seguinte. Garantir livre acesso \xE9 dever do usu\xE1rio."
    },
    {
      prompt: "Um cliente reclama que a conta veio muito alta e desconfia que o hidr\xF4metro est\xE1 marcando errado. Como o Comercial deve orient\xE1-lo?",
      options: [
        "Informar que medidores n\xE3o falham e encerrar o chamado",
        "Orientar o morador a abrir a tampa para limpar o visor",
        "Sugerir a compra de outro medidor em loja de materiais",
        "Oferecer aferi\xE7\xE3o t\xE9cnica, sem custo se houver defeito"
      ],
      correctIndex: 3,
      hint: "Dica: O usu\xE1rio tem direito a pedir um teste oficial do equipamento; se o laudo apontar erro fora dos limites do INMETRO, ele n\xE3o paga pelo servi\xE7o.",
      successNote: "A aferi\xE7\xE3o do hidr\xF4metro \xE9 direito do cliente: se o laudo constatar defeito fora da margem do INMETRO, o teste \xE9 gratuito e a fatura \xE9 revisada."
    },
    {
      prompt: "A Barrinha Saneamento pode realizar a troca preventiva de hidr\xF4metros antigos (com mais de 5 anos de uso, por exemplo)?",
      options: [
        "N\xE3o, a substitui\xE7\xE3o s\xF3 pode ocorrer a pedido do cliente",
        "Sim, a troca por desgaste \xE9 prevista e n\xE3o tem custo",
        "Sim, por\xE9m o morador deve pagar pelo aparelho novo",
        "N\xE3o, a substitui\xE7\xE3o exige autoriza\xE7\xE3o judicial pr\xE9via"
      ],
      correctIndex: 1,
      hint: "Dica: Com o tempo, o desgaste natural compromete a precis\xE3o da medi\xE7\xE3o; por isso a concession\xE1ria faz substitui\xE7\xF5es rotineiras para manter a leitura justa.",
      successNote: "A troca preventiva por desgaste natural \xE9 prevista em regulamento e n\xE3o gera custo ao usu\xE1rio, assegurando medi\xE7\xE3o justa e redu\xE7\xE3o de perdas aparentes."
    },
    {
      prompt: "Para ensinar o cliente a acompanhar o pr\xF3prio consumo no visor do hidr\xF4metro, quais n\xFAmeros representam os metros c\xFAbicos (m\xB3) inteiros que s\xE3o cobrados na fatura?",
      options: [
        "Apenas os d\xEDgitos vermelhos exibidos \xE0 direita",
        "Os d\xEDgitos pretos localizados \xE0 esquerda",
        "O c\xF3digo de s\xE9rie gravado na carca\xE7a externa",
        "A soma de todos os ponteiros menores do visor"
      ],
      correctIndex: 1,
      hint: "Dica: No mostrador, os algarismos em cor escura marcam os blocos inteiros de mil litros, enquanto os coloridos indicam apenas fra\xE7\xF5es em litros.",
      successNote: "Os n\xFAmeros pretos \xE0 esquerda representam os metros c\xFAbicos (1 m\xB3 = 1.000 litros) cobrados na fatura; os vermelhos indicam litros e ajudam a detectar vazamentos."
    },
    {
      prompt: "Qual \xE9 a grande vantagem do padr\xE3o de liga\xE7\xE3o (caixa de prote\xE7\xE3o/UMA) instalado no muro voltado para a cal\xE7ada?",
      options: [
        "Atender apenas a crit\xE9rios est\xE9ticos da fachada predial",
        "Aumentar automaticamente a press\xE3o interna da tubula\xE7\xE3o",
        "Dispensar a instala\xE7\xE3o de reservat\xF3rio na resid\xEAncia",
        "Permitir leitura e manuten\xE7\xE3o sem entrar no im\xF3vel"
      ],
      correctIndex: 3,
      hint: "Dica: Pense na praticidade e na seguran\xE7a tanto para o morador quanto para o leiturista e as equipes de campo durante o expediente.",
      successNote: "O padr\xE3o voltado para a via p\xFAblica garante seguran\xE7a e agilidade, permitindo leitura, manuten\xE7\xE3o e fiscaliza\xE7\xE3o sem a necessidade de entrar no im\xF3vel."
    },
    // Bloco F: Vazamentos Ocultos e Revisão de Fatura
    {
      prompt: 'Para fins de revis\xE3o de conta no Comercial, o que caracteriza um "vazamento oculto"?',
      options: [
        "Torneira externa do quintal deixada aberta por descuido",
        "Vazamento embutido ou subterr\xE2neo, invis\xEDvel a olho nu",
        "V\xE1lvula de descarga vazando de forma vis\xEDvel no vaso",
        "Mangueira perfurada utilizada para lavar a garagem"
      ],
      correctIndex: 1,
      hint: "Dica: Diferencie problemas aparentes do uso cotidiano daqueles que acontecem fora do campo de vis\xE3o, sob pisos ou dentro de paredes.",
      successNote: "Vazamento oculto \xE9 aquele subterr\xE2neo ou embutido em pisos e paredes, de dif\xEDcil percep\xE7\xE3o a olho nu \u2014 requisito essencial para an\xE1lise de revis\xE3o de fatura."
    },
    {
      prompt: "O que o cliente precisa fazer para solicitar a an\xE1lise de revis\xE3o/desconto na fatura por causa de um vazamento oculto?",
      options: [
        "Apenas registrar reclama\xE7\xE3o antes de iniciar o conserto",
        "Aguardar seis meses para verificar se o consumo normaliza",
        "Consertar o problema e comprovar o reparo realizado",
        "Solicitar isen\xE7\xE3o total do d\xE9bito junto \xE0 Prefeitura"
      ],
      correctIndex: 2,
      hint: "Dica: N\xE3o faz sentido revisar a conta enquanto a \xE1gua continua vazando; a concession\xE1ria precisa de evid\xEAncias de que o desperd\xEDcio foi estancado.",
      successNote: "A revis\xE3o por vazamento oculto exige o reparo pr\xE9vio e sua comprova\xE7\xE3o (fotos, notas fiscais ou vistoria), garantindo que o desperd\xEDcio tenha sido encerrado."
    },
    {
      prompt: "Quando um vazamento oculto ocorre no quintal e a \xE1gua se infiltra no solo (sem ir para a rede de esgoto), como costuma ser tratada a cobran\xE7a de esgoto na revis\xE3o?",
      options: [
        "\xC9 cobrada em dobro como penalidade pelo desperd\xEDcio",
        "Pode ser recalculada pela m\xE9dia hist\xF3rica do im\xF3vel",
        "N\xE3o permite qualquer ajuste em nenhuma situa\xE7\xE3o",
        "O servi\xE7o de esgoto \xE9 cancelado definitivamente"
      ],
      correctIndex: 1,
      hint: "Dica: Avalie se faz sentido cobrar tratamento de esgoto sobre um volume extra de \xE1gua que infiltrou na terra e nunca chegou \xE0 rede coletora.",
      successNote: "Quando a \xE1gua vazada infiltra no solo sem retornar \xE0 rede coletora, a parcela de esgoto pode ser recalculada pela m\xE9dia hist\xF3rica, conforme o regulamento."
    },
    {
      prompt: "Qual \xE9 o teste caseiro mais simples que o atendente pode ensinar ao cliente para descobrir se h\xE1 um vazamento interno ap\xF3s o hidr\xF4metro?",
      options: [
        "Desligar o disjuntor geral de energia el\xE9trica da casa",
        "Abrir todas as torneiras simultaneamente por dez minutos",
        "Bater levemente no visor com um objeto met\xE1lico r\xEDgido",
        "Fechar tudo na casa e observar se o hidr\xF4metro gira"
      ],
      correctIndex: 3,
      hint: "Dica: Sem nenhum ponto de consumo aberto (inclusive a boia do reservat\xF3rio), o ponteiro ou a estrelinha do medidor deveria ficar completamente parado.",
      successNote: "Com todas as torneiras fechadas e a boia do reservat\xF3rio travada, se o hidr\xF4metro continuar girando h\xE1 forte indicativo de vazamento nas instala\xE7\xF5es internas."
    },
    {
      prompt: "A partir de qual ponto a manuten\xE7\xE3o da tubula\xE7\xE3o de \xE1gua passa a ser responsabilidade exclusiva do morador/propriet\xE1rio?",
      options: [
        "A partir da sa\xEDda da esta\xE7\xE3o de tratamento de \xE1gua",
        "A partir do ponto de entrega, ap\xF3s o hidr\xF4metro",
        "A partir do eixo central da tubula\xE7\xE3o na rua",
        "Apenas ap\xF3s a chegada da \xE1gua nas torneiras internas"
      ],
      correctIndex: 1,
      hint: "Dica: A concession\xE1ria cuida da rede p\xFAblica e do ramal at\xE9 o equipamento de medi\xE7\xE3o; dali para dentro do terreno, a conserva\xE7\xE3o \xE9 predial.",
      successNote: "A responsabilidade do usu\xE1rio inicia-se no ponto de entrega, logo ap\xF3s o cavalete/hidr\xF4metro, cabendo a ele manter as tubula\xE7\xF5es internas em bom estado."
    },
    // Bloco G: Ligações Novas, Desligamento e Padrão
    {
      prompt: "Segundo a Lei do Saneamento (Lei n\xBA 11.445/2007) e a Resolu\xE7\xE3o ARES-PCJ n\xBA 50, a conex\xE3o de im\xF3veis urbanos \xE0s redes p\xFAblicas de \xE1gua e esgoto dispon\xEDveis na rua \xE9:",
      options: [
        "Opcional, ficando a crit\xE9rio de cada propriet\xE1rio",
        "Obrigat\xF3ria para toda edifica\xE7\xE3o urbana permanente",
        "Exigida apenas para estabelecimentos comerciais",
        "Dispensada em im\xF3veis que utilizam fossa antiga"
      ],
      correctIndex: 1,
      hint: "Dica: Pense na prote\xE7\xE3o da sa\xFAde coletiva e na preven\xE7\xE3o contra a contamina\xE7\xE3o do solo e dos len\xE7\xF3is fre\xE1ticos em \xE1reas urbanizadas.",
      successNote: "A conex\xE3o \xE0s redes p\xFAblicas dispon\xEDveis \xE9 obrigat\xF3ria para edifica\xE7\xF5es permanentes urbanas, protegendo a sa\xFAde p\xFAblica e evitando contamina\xE7\xE3o por fossas."
    },
    {
      prompt: "O que \xE9 estritamente PROIBIDO conectar na rede p\xFAblica de coleta de esgoto?",
      options: [
        "\xC1gua proveniente do ralo do chuveiro residencial",
        "\xC1gua descartada pela m\xE1quina de lavar roupas",
        "\xC1gua de chuva vinda de calhas, telhados e quintais",
        "\xC1gua utilizada na pia do banheiro da resid\xEAncia"
      ],
      correctIndex: 2,
      hint: "Dica: A tubula\xE7\xE3o coletora de esgoto tem di\xE2metro projetado apenas para efluentes dom\xE9sticos e n\xE3o suporta o grande volume repentino de tempestades.",
      successNote: "\xC1guas pluviais nunca devem ser ligadas \xE0 rede de esgoto, pois causam sobrecarga na ETE, extravasamentos nas ruas e retorno de esgoto para dentro das casas."
    },
    {
      prompt: "Por que o regulamento exige a instala\xE7\xE3o de uma caixa de gordura na sa\xEDda da pia da cozinha (e em restaurantes/lanchonetes) antes da liga\xE7\xE3o com a rede de esgoto?",
      options: [
        "Para conservar a temperatura da \xE1gua na tubula\xE7\xE3o",
        "Para reter \xF3leos e gorduras que entopem a rede",
        "Para aumentar a velocidade de escoamento do esgoto",
        "Apenas para atender ao acabamento est\xE9tico da obra"
      ],
      correctIndex: 1,
      hint: "Dica: Pense no que acontece quando \xF3leo de cozinha esfria dentro dos canos: ele endurece e forma crostas que bloqueiam a passagem do esgoto.",
      successNote: "A caixa de gordura ret\xE9m \xF3leos e gorduras antes que se solidifiquem nos canos, prevenindo entupimentos graves tanto no im\xF3vel quanto na rede p\xFAblica."
    },
    {
      prompt: "Antes de a equipe da Barrinha Saneamento ir ao local executar uma liga\xE7\xE3o nova de \xE1gua, o que o cliente precisa providenciar?",
      options: [
        "Abrir uma vala no asfalto da rua por conta pr\xF3pria",
        "Comprar um hidr\xF4metro em loja de material local",
        "Quitar antecipadamente doze faturas de consumo",
        "Instalar o padr\xE3o de liga\xE7\xE3o conforme norma t\xE9cnica"
      ],
      correctIndex: 3,
      hint: "Dica: Para a equipe conectar o ramal sem retrabalho, o abrigo protetor j\xE1 precisa estar pronto no alinhamento do im\xF3vel seguindo as especifica\xE7\xF5es.",
      successNote: "O cliente deve instalar previamente o padr\xE3o de liga\xE7\xE3o (caixa de prote\xE7\xE3o) no alinhamento do im\xF3vel conforme as normas t\xE9cnicas, evitando reprova\xE7\xE3o na vistoria."
    },
    {
      prompt: "Por que o regulamento recomenda e exige que todo im\xF3vel possua reservat\xF3rio domiciliar com capacidade m\xEDnima para 24 horas de consumo?",
      options: [
        "Para elevar o valor venal do im\xF3vel junto ao IPTU",
        "Para substituir a fun\xE7\xE3o do hidr\xF4metro na medi\xE7\xE3o",
        "Para manter \xE1gua durante manuten\xE7\xF5es ou reparos",
        "Porque o abastecimento s\xF3 funciona de madrugada"
      ],
      correctIndex: 2,
      hint: "Dica: Pense na autonomia da fam\xEDlia caso a concession\xE1ria precise fechar um registro por algumas horas para consertar uma adutora ou po\xE7o.",
      successNote: "O reservat\xF3rio domiciliar com autonomia m\xEDnima de 24 horas protege a fam\xEDlia contra falta d\u2019\xE1gua durante manuten\xE7\xF5es programadas ou reparos emergenciais na rede."
    },
    // Bloco H: Cadastro e Troca de Titularidade
    {
      prompt: "Quando um im\xF3vel \xE9 alugado ou vendido, o que o novo morador (ou o propriet\xE1rio) deve fazer junto ao Comercial da Barrinha Saneamento?",
      options: [
        "Continuar pagando as faturas no nome do morador antigo",
        "Solicitar uma liga\xE7\xE3o nova de \xE1gua totalmente do zero",
        "Avisar verbalmente apenas o leiturista durante a rota",
        "Pedir troca de titularidade com documento do im\xF3vel"
      ],
      correctIndex: 3,
      hint: "Dica: Atualizar o respons\xE1vel legal pela conta protege quem sai contra d\xEDvidas futuras e garante a quem entra pleno acesso a servi\xE7os e benef\xEDcios.",
      successNote: "A troca de titularidade com documentos pessoais e comprovante de v\xEDnculo (loca\xE7\xE3o ou escritura) protege tanto o antigo quanto o novo respons\xE1vel pelo im\xF3vel."
    },
    {
      prompt: "Um novo inquilino vai alugar uma casa em Barrinha, mas o inquilino anterior deixou contas de \xE1gua atrasadas no nome dele. A concession\xE1ria pode impedir a religa\xE7\xE3o ou exigir que o novo inquilino pague a d\xEDvida antiga?",
      options: [
        "Sim, pois o d\xE9bito fica vinculado ao endere\xE7o do im\xF3vel",
        "Sim, desde que o valor da d\xEDvida ultrapasse R$ 1.000,00",
        "N\xE3o, pois o d\xE9bito \xE9 pessoal de quem consumiu o servi\xE7o",
        "Sim, caso o propriet\xE1rio autorize a cobran\xE7a ao novo morador"
      ],
      correctIndex: 2,
      hint: "Dica: No direito do consumidor e nas normas de saneamento, a d\xEDvida acompanha o CPF/CNPJ de quem utilizou a \xE1gua, e n\xE3o as paredes da casa.",
      successNote: "O d\xE9bito de \xE1gua e esgoto tem natureza pessoal (CPF/CNPJ de quem consumiu), n\xE3o podendo impedir a religa\xE7\xE3o nem ser cobrado do novo morador que comprova posse regular."
    },
    {
      prompt: "Qual \xE9 o principal benef\xEDcio de incentivar o cliente a manter telefone (WhatsApp) e e-mail atualizados no cadastro da Barrinha Saneamento?",
      options: [
        "Enviar an\xFAncios promocionais de lojas parceiras locais",
        "Substituir a obriga\xE7\xE3o legal de manter hidr\xF4metro ativo",
        "Receber faturas digitais, alertas e avisos com agilidade",
        "Garantir isen\xE7\xE3o permanente sobre a tarifa de esgoto"
      ],
      correctIndex: 2,
      hint: "Dica: Pense na rapidez da comunica\xE7\xE3o preventiva sobre contas, consumo fora do normal e obras programadas no bairro.",
      successNote: "Contatos atualizados viabilizam faturas digitais, alertas de consumo at\xEDpico e avisos r\xE1pidos de manuten\xE7\xE3o programada, reduzindo atrasos e ru\xEDdos no atendimento."
    },
    {
      prompt: "Se um im\xF3vel vai ficar totalmente desocupado por um longo per\xEDodo, qual alternativa o Comercial pode orientar ao propriet\xE1rio para evitar a cobran\xE7a mensal da tarifa m\xEDnima?",
      options: [
        "Danificar o hidr\xF4metro para impedir o registro mensal",
        "Pedir o desligamento tempor\xE1rio do servi\xE7o a pedido",
        "Deixar de pagar as faturas at\xE9 ocorrer o corte for\xE7ado",
        "Fechar o registro interno e exigir isen\xE7\xE3o sem corte"
      ],
      correctIndex: 1,
      hint: "Dica: Enquanto a liga\xE7\xE3o estiver ativa e dispon\xEDvel na porta, a tarifa m\xEDnima continua sendo faturada; existe um pedido formal para suspender isso regularmente.",
      successNote: "Para im\xF3veis desocupados por longo per\xEDodo, o caminho regular \xE9 solicitar o desligamento/supress\xE3o a pedido, suspendendo legalmente a cobran\xE7a da tarifa m\xEDnima."
    },
    // Bloco I: Irregularidades, Fraudes e Sanções
    {
      prompt: 'O que caracteriza a irregularidade popularmente chamada de "gato" ou by-pass?',
      options: [
        "Possuir dois banheiros conectados na mesma resid\xEAncia",
        "Utilizar \xE1gua de chuva armazenada para lavar a cal\xE7ada",
        "Desviar o cano antes do hidr\xF4metro sem medir o consumo",
        "Instalar um reservat\xF3rio com volume acima da m\xE9dia"
      ],
      correctIndex: 2,
      hint: "Dica: Essa fraude busca consumir \xE1gua da rede p\xFAblica fazendo o fluxo contornar o aparelho respons\xE1vel por registrar o volume gasto.",
      successNote: "O by-pass desvia a tubula\xE7\xE3o antes do hidr\xF4metro para consumir \xE1gua sem medi\xE7\xE3o, configurando fraude grave que amplia perdas comerciais e prejudica todos os usu\xE1rios."
    },
    {
      prompt: "Inverter a posi\xE7\xE3o do hidr\xF4metro, violar o lacre ou colocar objetos (como \xEDm\xE3s ou arames) para travar o rel\xF3gio sujeita o infrator a quais consequ\xEAncias?",
      options: [
        "Apenas uma advert\xEAncia verbal sem qualquer cobran\xE7a",
        "Desconto autom\xE1tico aplicado na fatura do m\xEAs seguinte",
        "Enquadramento imediato na categoria Tarifa Social",
        "Multa, cobran\xE7a retroativa e responsabilidade criminal"
      ],
      correctIndex: 3,
      hint: "Dica: Manipular o equipamento de medi\xE7\xE3o n\xE3o \xE9 um erro simples \u2014 envolve san\xE7\xF5es administrativas, ressarcimento do consumo fraudado e implica\xE7\xF5es penais.",
      successNote: "Adulterar o hidr\xF4metro sujeita o infrator a multa, recupera\xE7\xE3o do consumo n\xE3o medido, custos de substitui\xE7\xE3o e poss\xEDvel responsabiliza\xE7\xE3o criminal por furto ou estelionato."
    },
    {
      prompt: "Um cliente tem um po\xE7o artesiano particular no quintal e quer interligar o cano do po\xE7o na mesma tubula\xE7\xE3o que recebe \xE1gua da Barrinha Saneamento. Isso \xE9 permitido?",
      options: [
        "Sim, desde que o morador comunique os vizinhos do lado",
        "Sim, contanto que o po\xE7o possua filtro simples na sa\xEDda",
        "N\xE3o, pois h\xE1 grave risco de contaminar a rede p\xFAblica",
        "Sim, por\xE9m apenas nos meses de estiagem no ver\xE3o"
      ],
      correctIndex: 2,
      hint: "Dica: Pense no risco de refluxo: \xE1gua sem controle sanit\xE1rio oficial pode retornar para a tubula\xE7\xE3o da rua e atingir todas as casas do bairro.",
      successNote: "\xC9 estritamente proibido interligar fontes alternativas \xE0 rede p\xFAblica devido ao risco de refluxo e contamina\xE7\xE3o da \xE1gua tratada distribu\xEDda \xE0 popula\xE7\xE3o."
    },
    {
      prompt: 'Por que \xE9 proibido instalar uma bomba de suc\xE7\xE3o ("chupeta") ligada diretamente no ramal predial da rua ou no cavalete?',
      options: [
        "Porque eleva excessivamente o consumo de energia el\xE9trica",
        "Porque gera ru\xEDdo elevado durante o per\xEDodo noturno",
        "Porque suga a rede, tira press\xE3o e puxa impurezas",
        "Porque seu uso \xE9 restrito a edif\xEDcios muito altos"
      ],
      correctIndex: 2,
      hint: "Dica: For\xE7ar a suc\xE7\xE3o direto na tubula\xE7\xE3o da rua cria press\xE3o negativa nos canos, afetando o abastecimento dos vizinhos e a seguran\xE7a sanit\xE1ria da \xE1gua.",
      successNote: "A bomba ligada direto na rede cria press\xE3o negativa, deixa vizinhos sem \xE1gua e pode sugar ar ou impurezas para dentro dos canos, comprometendo a potabilidade."
    },
    {
      prompt: "Quando uma equipe de fiscaliza\xE7\xE3o constata uma irregularidade no im\xF3vel, qual \xE9 o documento formal que deve ser lavrado para garantir transpar\xEAncia e o direito de defesa do usu\xE1rio?",
      options: [
        "Bilhete manuscrito deixado na caixa de correspond\xEAncia",
        "Termo de Ocorr\xEAncia de Irregularidade com prazo de defesa",
        "Mensagem de \xE1udio enviada pelo aplicativo WhatsApp",
        "Notifica\xE7\xE3o verbal sem registro de fotos ou protocolo"
      ],
      correctIndex: 1,
      hint: "Dica: Toda autua\xE7\xE3o t\xE9cnica precisa ser registrada em um termo oficial com descri\xE7\xE3o do fato, provas e prazo para o usu\xE1rio apresentar recurso.",
      successNote: "O Termo de Ocorr\xEAncia de Irregularidade (TOI) formaliza a constata\xE7\xE3o t\xE9cnica com registro fotogr\xE1fico e assegura transpar\xEAncia e prazo legal para defesa ou recurso."
    }
  ];

  // src/data/questions/eletromecanica.ts
  var ELETROMECANICA_QUESTIONS = [
    // Bloco A: Curiosidades Regulatórias e o Impacto na Concessão
    {
      prompt: "No setor de saneamento, qual costuma ser um dos maiores custos operacionais (OPEX) de uma concession\xE1ria, diretamente ligado ao trabalho da Eletromec\xE2nica?",
      options: [
        "A manuten\xE7\xE3o da frota leve usada pelas equipes de atendimento comercial",
        "O consumo de energia el\xE9trica nos motores de po\xE7os, elevat\xF3rias e esta\xE7\xF5es",
        "A aquisi\xE7\xE3o cont\xEDnua de reagentes laboratoriais para an\xE1lises de rotina",
        "A substitui\xE7\xE3o peri\xF3dica de hidr\xF4metros residenciais por desgaste natural"
      ],
      correctIndex: 1,
      hint: "Dica: Pense no insumo que mant\xE9m grandes motores girando sem parar 24 horas por dia para movimentar milh\xF5es de litros.",
      successNote: "A energia el\xE9trica das bombas e esta\xE7\xF5es representa uma das maiores fatias do OPEX; manter equipamentos eficientes gera economia direta e constante."
    },
    {
      prompt: "Qual \xE9 a rela\xE7\xE3o entre a Eletromec\xE2nica e a ag\xEAncia reguladora de energia el\xE9trica (ANEEL) no dia a dia da Barrinha Saneamento?",
      options: [
        "Seguir regras tarif\xE1rias, evitando ligar grandes bombas no hor\xE1rio de ponta",
        "Solicitar vistoria da ag\xEAncia antes de instalar qualquer bomba submersa nova",
        "Repassar \xE0 ag\xEAncia o c\xE1lculo mensal da tarifa de \xE1gua cobrada dos moradores",
        "Contratar equipes da pr\xF3pria ag\xEAncia para reparar pain\xE9is das elevat\xF3rias"
      ],
      correctIndex: 0,
      hint: "Dica: O valor do quilowatt-hora varia ao longo do dia; planejar o bombeamento usando a reserva dos tanques reduz drasticamente a fatura.",
      successNote: "Evitar o bombeamento no hor\xE1rio de ponta (18h \xE0s 21h), quando a tarifa regulada pela ANEEL \xE9 muito mais alta, protege a sa\xFAde financeira da concess\xE3o."
    },
    {
      prompt: "Pela regula\xE7\xE3o da ARES-PCJ, o que a concession\xE1ria deve fazer quando uma falha eletromec\xE2nica emergencial interrompe o abastecimento de um bairro?",
      options: [
        "Aguardar a conclus\xE3o total do reparo para divulgar o ocorrido no balan\xE7o mensal",
        "Acionar apenas a equipe de campo e restringir a informa\xE7\xE3o ao controle interno",
        "Comunicar de imediato a popula\xE7\xE3o e a ag\xEAncia, informando bairros e previs\xE3o",
        "Desligar preventivamente todos os demais po\xE7os at\xE9 concluir o diagn\xF3stico"
      ],
      correctIndex: 2,
      hint: "Dica: A transpar\xEAncia \xE1gil com moradores e fiscaliza\xE7\xE3o \xE9 dever contratual e ajuda o Comercial a lidar melhor com o impacto.",
      successNote: "Notificar rapidamente a popula\xE7\xE3o e a ARES-PCJ sobre bairros afetados e prazo de retorno cumpre a regula\xE7\xE3o e reduz a inseguran\xE7a dos usu\xE1rios."
    },
    {
      prompt: "Por que as normas t\xE9cnicas e regulat\xF3rias recomendam que Esta\xE7\xF5es Elevat\xF3rias tenham sempre pelo menos uma bomba reserva instalada ou de prontid\xE3o?",
      options: [
        "Para operar todos os conjuntos simultaneamente nos dias de maior calor",
        "Para garantir a continuidade do servi\xE7o em caso de falha ou manuten\xE7\xE3o",
        "Para atender exig\xEAncias est\xE9ticas e padronizar o layout das edifica\xE7\xF5es",
        "Para dobrar a press\xE3o nominal da rede acima do limite de projeto atual"
      ],
      correctIndex: 1,
      hint: "Dica: Lembre-se de um dos princ\xEDpios fundamentais da Lei das Concess\xF5es: a popula\xE7\xE3o n\xE3o pode ficar desassistida se um equipamento parar.",
      successNote: "A redund\xE2ncia com conjunto reserva assegura a continuidade do servi\xE7o essencial, evitando desabastecimento ou extravasamentos durante reparos."
    },
    {
      prompt: "Em \xE1reas urbanas pr\xF3ximas a resid\xEAncias, qual cuidado regulat\xF3rio e ambiental a Eletromec\xE2nica precisa ter ao operar motores, sopradores e geradores?",
      options: [
        "Operar os equipamentos apenas em dias \xFAteis durante o hor\xE1rio comercial",
        "Manter as portas da casa de bombas abertas para dispersar o calor interno",
        "Instalar equipamentos exclusivamente em \xE1reas rurais distantes da rede",
        "Controlar n\xEDveis de ru\xEDdo e prevenir vazamentos de \xF3leo ou combust\xEDvel"
      ],
      correctIndex: 3,
      hint: "Dica: Pense nos inc\xF4modos diretos \xE0 vizinhan\xE7a e nos riscos ao solo e \xE0 drenagem quando m\xE1quinas funcionam perto de casas.",
      successNote: "Conter ru\xEDdos excessivos e evitar vazamentos de \xF3leo ou diesel assegura conformidade ambiental, protege o entorno e indica boa sa\xFAde mec\xE2nica."
    },
    {
      prompt: 'O que \xE9 o "Fator de Pot\xEAncia" acompanhado na fatura de energia el\xE9trica e por que a Eletromec\xE2nica o monitora constantemente?',
      options: [
        "Mede a efici\xEAncia el\xE9trica do sistema e evita multas por energia reativa",
        "\xC9 a tarifa extra cobrada pela distribuidora durante os meses mais quentes",
        "\xC9 o c\xE1lculo da press\xE3o hidr\xE1ulica entregue pela bomba na sa\xEDda do po\xE7o",
        "\xC9 o limite m\xE1ximo de tomadas e circuitos auxiliares permitidos no painel"
      ],
      correctIndex: 0,
      hint: "Dica: Motores consomem parte da eletricidade para gerar campo magn\xE9tico sem produzir trabalho \xFAtil; bancos de capacitores ajudam a corrigir isso.",
      successNote: "Manter o fator de pot\xEAncia acima de 0,92 com bancos de capacitores evita pesadas cobran\xE7as extras por energia reativa excedente na conta de luz."
    },
    {
      prompt: "Por que a Eletromec\xE2nica precisa trabalhar totalmente alinhada com o setor de Compras e Suprimentos da concession\xE1ria?",
      options: [
        "Para aprovar a compra de mobili\xE1rio e suprimentos das lojas comerciais",
        "Para definir junto aos fornecedores o reajuste anual da tarifa de \xE1gua",
        "Para manter estoque estrat\xE9gico de pe\xE7as cr\xEDticas e evitar paradas longas",
        "Para centralizar o pagamento de contas de energia no departamento t\xE9cnico"
      ],
      correctIndex: 2,
      hint: "Dica: Componentes espec\xEDficos como selos, rolamentos e bombas t\xEAm prazos longos de entrega; antever essa necessidade muda o tempo de resposta.",
      successNote: "Um estoque estrat\xE9gico de itens cr\xEDticos reduz paradas de dias para horas, protegendo o abastecimento de Barrinha em falhas emergenciais."
    },
    // Bloco B: Bombas, Poços e Elevatórias — O Coração do Sistema
    {
      prompt: "Qual tipo de equipamento \xE9 utilizado dentro de po\xE7os tubulares profundos, como os po\xE7os de abastecimento de Barrinha?",
      options: [
        "Bomba centr\xEDfuga de superf\xEDcie acoplada a reservat\xF3rio de escorva",
        "Conjunto motobomba submerso instalado no fundo da coluna de \xE1gua",
        "Compressor pneum\xE1tico de alta vaz\xE3o posicionado na boca do po\xE7o",
        "Bomba de deslocamento manual utilizada apenas em capta\xE7\xF5es rasas"
      ],
      correctIndex: 1,
      hint: "Dica: Para captar \xE1gua a dezenas ou centenas de metros abaixo do solo, o conjunto precisa trabalhar totalmente mergulhado na coluna d\u2019\xE1gua.",
      successNote: "Po\xE7os profundos usam conjuntos motobomba submersos; por ficarem no fundo, sua manuten\xE7\xE3o exige caminh\xE3o munck para i\xE7ar toda a coluna."
    },
    {
      prompt: "Qual \xE9 a diferen\xE7a pr\xE1tica entre uma bomba projetada para \xE1gua limpa e uma bomba destinada a esgoto bruto?",
      options: [
        "A bomba de \xE1gua limpa utiliza motor trif\xE1sico e a de esgoto usa motor a g\xE1s",
        "A bomba de esgoto opera sem painel el\xE9trico por trabalhar em po\xE7o \xFAmido",
        "A bomba de esgoto tem rotores especiais para passagem de s\xF3lidos sem entupir",
        "N\xE3o h\xE1 diferen\xE7a construtiva, mudando apenas a pintura externa da carca\xE7a"
      ],
      correctIndex: 2,
      hint: "Dica: Pense no tipo de material que chega junto com o l\xEDquido nas elevat\xF3rias sanit\xE1rias e no que acontece dentro da voluta.",
      successNote: "Bombas de esgoto usam rotores abertos, vortex ou trituradores para lidar com s\xF3lidos, embora panos e pl\xE1sticos ainda possam travar o eixo."
    },
    {
      prompt: 'O que \xE9 um "Booster" (ou esta\xE7\xE3o pressurizadora) no sistema de abastecimento de \xE1gua?',
      options: [
        "Um conjunto de bombas na rede para elevar a press\xE3o em bairros altos",
        "Um filtro especial de carv\xE3o ativado instalado na sa\xEDda dos reservat\xF3rios",
        "Um medidor eletr\xF4nico de vaz\xE3o usado para faturar grandes consumidores",
        "Um tanque pulm\xE3o destinado ao preparo e dilui\xE7\xE3o de produtos qu\xEDmicos"
      ],
      correctIndex: 0,
      hint: "Dica: Em \xE1reas mais elevadas ou distantes do reservat\xF3rio p\xFAblico, a gravidade sozinha muitas vezes n\xE3o d\xE1 for\xE7a suficiente para encher os reservat\xF3rios dos im\xF3veis.",
      successNote: "O booster pressuriza diretamente a rede de distribui\xE7\xE3o, garantindo vaz\xE3o e press\xE3o adequadas em pontos altos ou extremos da cidade."
    },
    {
      prompt: 'O que \xE9 o fen\xF4meno conhecido como "Golpe de Ar\xEDete" nas tubula\xE7\xF5es de recalque?',
      options: [
        "O ru\xEDdo leve gerado pelo enchimento gradual de um reservat\xF3rio elevado",
        "O desgaste externo causado por umidade e acidez do solo sobre os tubos",
        "Um vazamento lento nas conex\xF5es roscadas pr\xF3ximas aos hidr\xF4metros",
        "Onda de choque de press\xE3o por parada brusca de bomba ou v\xE1lvula"
      ],
      correctIndex: 3,
      hint: "Dica: Quando uma coluna de \xE1gua em movimento \xE9 interrompida de repente, toda sua energia cin\xE9tica vira um impacto violento contra os canos.",
      successNote: "O golpe de ar\xEDete pode romper adutoras e danificar bombas; por isso se utilizam v\xE1lvulas de reten\xE7\xE3o, ventosas, tanques e paradas suaves."
    },
    {
      prompt: 'O que significa "Cavita\xE7\xE3o" durante a opera\xE7\xE3o de uma bomba d\u2019\xE1gua?',
      options: [
        "O ac\xFAmulo progressivo de folhas e areia na grade de entrada da suc\xE7\xE3o",
        "A forma\xE7\xE3o e implos\xE3o de bolhas de vapor que corroem o metal do rotor",
        "O aquecimento gradual dos cabos de alimenta\xE7\xE3o dentro do painel el\xE9trico",
        "A abertura de valas na via p\xFAblica para localizar vazamentos ocultos"
      ],
      correctIndex: 1,
      hint: "Dica: Quando falta press\xE3o na entrada do equipamento, o l\xEDquido vaporiza em microbolhas que estouram l\xE1 dentro com som de pedrinhas batendo.",
      successNote: "A cavita\xE7\xE3o destr\xF3i rapidamente o rotor por eros\xE3o met\xE1lica; ao ouvir ru\xEDdo semelhante a cascalho dentro da bomba, a equipe deve agir logo."
    },
    {
      prompt: 'Para que serve realizar o "rod\xEDzio autom\xE1tico" entre a Bomba 1 e a Bomba 2 em uma esta\xE7\xE3o elevat\xF3ria?',
      options: [
        "Para dobrar o consumo energ\xE9tico e testar o limite do transformador",
        "Para aumentar a velocidade de filtra\xE7\xE3o da \xE1gua nos tanques seguintes",
        "Para equilibrar o desgaste entre as bombas e evitar que a reserva trave",
        "Para reduzir a necessidade de inspe\xE7\xF5es visuais na casa de bombas"
      ],
      correctIndex: 2,
      hint: "Dica: M\xE1quinas paradas por muitos meses oxidam e ressecam veda\xE7\xF5es; alternar o uso mant\xE9m ambas confi\xE1veis e com horas equilibradas.",
      successNote: "O rod\xEDzio distribui as horas de opera\xE7\xE3o igualmente e garante que o conjunto reserva esteja sempre desengripado e pronto para assumir a carga."
    },
    {
      prompt: 'O que \xE9 o "Selo Mec\xE2nico" de uma bomba e qual \xE9 sua fun\xE7\xE3o principal?',
      options: [
        "Um lacre pl\xE1stico de seguran\xE7a instalado na tampa do painel de comando",
        "Um componente de precis\xE3o que veda o eixo e impede vazamentos ao motor",
        "Uma placa met\xE1lica fixada na carca\xE7a com os dados de f\xE1brica da bomba",
        "Um travamento externo usado para impedir o acesso n\xE3o autorizado ao po\xE7o"
      ],
      correctIndex: 1,
      hint: "Dica: O eixo precisa girar livremente entre a parte molhada e a parte el\xE9trica, sem deixar o l\xEDquido escapar para fora ou invadir o enrolamento.",
      successNote: "O selo mec\xE2nico garante veda\xE7\xE3o confi\xE1vel no eixo girat\xF3rio; se a bomba rodar a seco, ele superaquece, falha e pode permitir \xE1gua no motor."
    },
    // Bloco C: Energia, Automação e Eficiência
    {
      prompt: 'O que faz um "Inversor de Frequ\xEAncia" instalado no painel el\xE9trico de uma bomba?',
      options: [
        "Ajusta a rota\xE7\xE3o do motor conforme a demanda, poupando energia e rede",
        "Converte a press\xE3o hidr\xE1ulica excedente em eletricidade para a esta\xE7\xE3o",
        "Substitui o disjuntor geral e dispensa rel\xE9s t\xE9rmicos no circuito",
        "Alterna a ilumina\xE7\xE3o interna da casa de bombas entre dia e noite"
      ],
      correctIndex: 0,
      hint: "Dica: De madrugada o consumo de \xE1gua cai muito; poder reduzir a velocidade do conjunto em vez de rodar sempre a 100% traz dupla vantagem.",
      successNote: "O inversor adapta a rota\xE7\xE3o do motor \xE0 demanda real, reduzindo drasticamente o gasto de energia e evitando sobrepress\xF5es que rompem tubula\xE7\xF5es."
    },
    {
      prompt: 'Qual \xE9 a fun\xE7\xE3o de um equipamento chamado "Soft-Starter" (Partida Suave) nos motores das bombas?',
      options: [
        "Testar a resist\xEAncia mec\xE2nica dos tubos ligando o motor de forma brusca",
        "Controlar automaticamente a dosagem de cloro na sa\xEDda da elevat\xF3ria",
        "Resfriar a carca\xE7a do motor el\xE9trico com ventila\xE7\xE3o for\xE7ada constante",
        "Acelerar e parar o motor gradualmente, reduzindo picos e golpes na rede"
      ],
      correctIndex: 3,
      hint: 'Dica: Ligar um motor grande "no tranco" puxa corrente alt\xEDssima da rede el\xE9trica e d\xE1 um soco hidr\xE1ulico na tubula\xE7\xE3o.',
      successNote: "O Soft-Starter suaviza a rampa de partida e parada, limitando o pico de corrente el\xE9trica e protegendo adutoras contra o golpe de ar\xEDete."
    },
    {
      prompt: 'O que \xE9 a "Telemetria" (ou Sistema SCADA) utilizada nas esta\xE7\xF5es de saneamento modernas?',
      options: [
        "Um ramal telef\xF4nico dedicado para comunica\xE7\xE3o direta entre guaritas",
        "Um sistema de automa\xE7\xE3o que envia dados em tempo real ao CCO \xE0 dist\xE2ncia",
        "Um equipamento port\xE1til usado para medir dist\xE2ncias entre po\xE7os na rua",
        "Um painel luminoso simples que apenas acende quando a bomba est\xE1 ligada"
      ],
      correctIndex: 1,
      hint: "Dica: Permite enxergar n\xEDveis, press\xF5es e falhas de v\xE1rias unidades espalhadas pela cidade sem precisar enviar algu\xE9m at\xE9 o local primeiro.",
      successNote: "A telemetria conecta esta\xE7\xF5es ao Centro de Controle Operacional em tempo real, permitindo diagnosticar falhas e acionar comandos remotamente."
    },
    {
      prompt: 'Para que serve a "Chave Boia" (ou sensor de n\xEDvel) instalada dentro de reservat\xF3rios e po\xE7os de suc\xE7\xE3o?',
      options: [
        "Para medir o pH e a turbidez da \xE1gua armazenada no reservat\xF3rio",
        "Para amortecer a queda da \xE1gua e reduzir a forma\xE7\xE3o de espuma interna",
        "Para indicar o n\xEDvel ao painel e acionar bombas sem transbordar",
        "Para manter a tampa de inspe\xE7\xE3o vedada durante tempestades intensas"
      ],
      correctIndex: 2,
      hint: "Dica: Pense nos dois extremos perigosos de um tanque: encher demais e desperdi\xE7ar l\xEDquido, ou esvaziar demais e fazer o motor girar sem \xE1gua.",
      successNote: "Sensores de n\xEDvel automatizam o acionamento das bombas, evitando tanto transbordamentos quanto o funcionamento a seco que queima o equipamento."
    },
    {
      prompt: 'Por que oscila\xE7\xF5es r\xE1pidas de energia ou "falta de fase" na rede el\xE9trica da rua s\xE3o t\xE3o perigosas para as bombas?',
      options: [
        "Porque fazem o motor superaquecer e queimar sem rel\xE9s de prote\xE7\xE3o",
        "Porque reduzem a temperatura da \xE1gua e obstruem as v\xE1lvulas de sa\xEDda",
        "Porque aumentam o n\xEDvel de cloro livre acima do padr\xE3o na tubula\xE7\xE3o",
        "Porque invertem a gravidade do escoamento dentro dos reservat\xF3rios"
      ],
      correctIndex: 0,
      hint: "Dica: Motores trif\xE1sicos dependem de alimenta\xE7\xE3o equilibrada; quando um dos condutores falha, a corrente dispara e os dispositivos de desarme precisam agir.",
      successNote: "Rel\xE9s de falta de fase e sobrecarga bem ajustados desarmam o circuito a tempo de salvar o motor, exigindo vistoria e rearme ap\xF3s tempestades."
    },
    {
      prompt: 'Qual \xE9 o papel de um "Grupo Gerador a Diesel" em unidades cr\xEDticas, como grandes ETAs ou elevat\xF3rias principais?',
      options: [
        "Substituir definitivamente a distribuidora de energia em todos os turnos",
        "Aquecer o ar interno da esta\xE7\xE3o para evitar condensa\xE7\xE3o nos pain\xE9is",
        "Fornecer press\xE3o extra de ar comprimido para limpeza das tubula\xE7\xF5es",
        "Assumir a carga na falta de energia para manter a esta\xE7\xE3o operando"
      ],
      correctIndex: 3,
      hint: "Dica: Quando ocorre um apag\xE3o na cidade, sistemas essenciais de \xE1gua e esgoto n\xE3o podem simplesmente parar; testes semanais garantem sua prontid\xE3o.",
      successNote: "O gerador de emerg\xEAncia entra automaticamente durante apag\xF5es, assegurando a continuidade do abastecimento e do bombeamento de esgoto."
    },
    // Bloco D: Tipos de Manutenção (Entendendo o Vocabulário)
    {
      prompt: 'O que caracteriza a "Manuten\xE7\xE3o Corretiva", popularmente associada a "apagar inc\xEAndio"?',
      options: [
        "Trocar componentes de desgaste antes que apresentem qualquer defeito",
        "Intervir e consertar o equipamento somente ap\xF3s ele quebrar ou parar",
        "Executar limpeza geral e organiza\xE7\xE3o semanal da casa de bombas",
        "Realizar reuni\xF5es peri\xF3dicas para revisar indicadores operacionais"
      ],
      correctIndex: 1,
      hint: "Dica: Esse tipo de a\xE7\xE3o sempre acontece em imprevistos, mas depender exclusivamente dela gera custos maiores e paradas n\xE3o planejadas.",
      successNote: "A corretiva atua depois que a falha j\xE1 ocorreu, resultando em reparos mais caros, maior desgaste da equipe e maior risco de falta d\u2019\xE1gua."
    },
    {
      prompt: 'O que define a "Manuten\xE7\xE3o Preventiva" na rotina da Eletromec\xE2nica?',
      options: [
        "Aguardar o fim total da vida \xFAtil do motor para substituir o conjunto",
        "Desligar bombas nos finais de semana para reduzir as horas trabalhadas",
        "Fazer inspe\xE7\xF5es, lubrifica\xE7\xF5es e trocas programadas para evitar quebras",
        "Renovar periodicamente a pintura externa dos motores e tubula\xE7\xF5es"
      ],
      correctIndex: 2,
      hint: "Dica: Funciona como a revis\xE3o programada de um ve\xEDculo por quilometragem: voc\xEA para por pouco tempo de forma planejada para n\xE3o ficar na m\xE3o.",
      successNote: "A manuten\xE7\xE3o preventiva segue intervalos de tempo ou horas de uso para evitar falhas inesperadas e manter a estabilidade da opera\xE7\xE3o."
    },
    {
      prompt: 'O que diferencia a "Manuten\xE7\xE3o Preditiva" da Manuten\xE7\xE3o Preventiva tradicional?',
      options: [
        "Usa medi\xE7\xF5es e sensores em opera\xE7\xE3o para agir logo antes de a falha ocorrer",
        "Dispensa instrumentos de medi\xE7\xE3o e se baseia apenas em troca por calend\xE1rio",
        "Aplica-se exclusivamente depois que a bomba trava ou sofre curto-circuito",
        "Restringe-se a equipamentos administrativos e n\xE3o atende bombas de campo"
      ],
      correctIndex: 0,
      hint: "Dica: T\xE9cnicas como an\xE1lise de vibra\xE7\xE3o e c\xE2mera t\xE9rmica revelam o in\xEDcio de um problema enquanto a m\xE1quina ainda est\xE1 rodando normalmente.",
      successNote: "A preditiva acompanha temperatura, vibra\xE7\xE3o e \xF3leo em tempo real, permitindo intervir no momento exato antes que um defeito vire quebra grave."
    },
    {
      prompt: 'O que \xE9 um "Plano de Lubrifica\xE7\xE3o" na manuten\xE7\xE3o eletromec\xE2nica?',
      options: [
        "Aplicar \xF3leo protetivo nas paredes e pisos para evitar infiltra\xE7\xF5es",
        "Lavar periodicamente os motores el\xE9tricos com \xE1gua e detergente neutro",
        "Adicionar aditivos oleosos na tubula\xE7\xE3o para reduzir o atrito da \xE1gua",
        "Aplicar graxa ou \xF3leo certo, na dose e prazo exatos, nos mancais"
      ],
      correctIndex: 3,
      hint: "Dica: Tanto a falta quanto o excesso de lubrificante prejudicam rolamentos; precis\xE3o no produto e no intervalo multiplica a vida \xFAtil.",
      successNote: "Seguir o plano de lubrifica\xE7\xE3o com produto, quantidade e frequ\xEAncia corretos reduz atrito, controla temperatura e evita quebra precoce."
    },
    {
      prompt: "Por que registrar todo conserto e troca de pe\xE7a em uma Ordem de Servi\xE7o (OS) \xE9 essencial para a concession\xE1ria?",
      options: [
        "Para cumprir uma exig\xEAncia burocr\xE1tica sem impacto nas decis\xF5es t\xE9cnicas",
        "Para criar hist\xF3rico do ativo, avaliar custo-benef\xEDcio e planejar or\xE7amento",
        "Para prolongar o tempo de parada do equipamento durante a manuten\xE7\xE3o",
        "Para enviar mensalmente \xE0 Prefeitura a lista nominal de cada parafuso"
      ],
      correctIndex: 1,
      hint: "Dica: Sem mem\xF3ria t\xE9cnica registrada, a empresa acaba gastando fortunas consertando repetidamente uma m\xE1quina que j\xE1 deveria ter sido trocada.",
      successNote: "O hist\xF3rico nas Ordens de Servi\xE7o mostra quais ativos falham mais, embasando decis\xF5es de substitui\xE7\xE3o e o planejamento financeiro anual."
    },
    // Bloco E: Segurança Elétrica e Mecânica (NRs e LOTO)
    {
      prompt: "Segundo a Norma Regulamentadora NR-10 (Eletricidade), quem est\xE1 autorizado a abrir e intervir em pain\xE9is el\xE9tricos das esta\xE7\xF5es?",
      options: [
        "Qualquer colaborador de campo que precise religar uma bomba com urg\xEAncia",
        "Qualquer pessoa equipada com cal\xE7ado de borracha e \xF3culos de prote\xE7\xE3o",
        "Profissionais qualificados, com treinamento vigente e autoriza\xE7\xE3o formal",
        "Apenas supervisores administrativos acompanhados pelo operador local"
      ],
      correctIndex: 2,
      hint: "Dica: Pain\xE9is trif\xE1sicos operam com alta energia, onde choques e arcos podem ser fatais; a norma exige capacita\xE7\xE3o espec\xEDfica e libera\xE7\xE3o da empresa.",
      successNote: "A NR-10 restringe interven\xE7\xF5es el\xE9tricas a profissionais legalmente capacitados, com reciclagem em dia e autoriza\xE7\xE3o formal da concession\xE1ria."
    },
    {
      prompt: 'O que significa o procedimento de seguran\xE7a "LOTO" (Bloqueio e Etiquetagem) antes de intervir em uma bomba ou motor?',
      options: [
        "Desligar, travar o disjuntor com cadeado pessoal e colocar etiqueta",
        "Avisar verbalmente o colega do turno seguinte para n\xE3o ligar o painel",
        "Pintar o entorno da bomba com tinta amarela para sinalizar manuten\xE7\xE3o",
        "Realizar sorteio peri\xF3dico de novos EPIs entre os t\xE9cnicos da oficina"
      ],
      correctIndex: 0,
      hint: 'Dica: Nunca basta pedir "n\xE3o liga que estou mexendo"; o controle f\xEDsico individual impede que outra pessoa energize o circuito por engano.',
      successNote: "O procedimento LOTO garante que o equipamento s\xF3 volte a ser energizado quando o pr\xF3prio t\xE9cnico concluir o servi\xE7o e retirar sua trava."
    },
    {
      prompt: "Por que a Norma Regulamentadora NR-12 exige prote\xE7\xF5es f\xEDsicas (carenagens ou grades) em acoplamentos, polias e eixos girat\xF3rios?",
      options: [
        "Para melhorar a apar\xEAncia visual e padronizar os conjuntos na casa de bombas",
        "Para reduzir o ru\xEDdo aerodin\xE2mico gerado pela rota\xE7\xE3o dos ventiladores",
        "Para impedir o contato acidental com partes m\xF3veis e evitar esmagamentos",
        "Para conservar a temperatura externa do motor durante madrugadas frias"
      ],
      correctIndex: 2,
      hint: "Dica: Partes girando em alta velocidade puxam m\xE3os, luvas e roupas em fra\xE7\xF5es de segundo; se retirada para reparo, a barreira deve sempre voltar.",
      successNote: "As prote\xE7\xF5es da NR-12 previnem amputa\xE7\xF5es e esmagamentos graves e devem obrigatoriamente ser recolocadas antes de religar o equipamento."
    },
    {
      prompt: "Quando um t\xE9cnico precisa subir no topo de um reservat\xF3rio elevado ou estrutura acima de 2 metros com risco de queda, qual norma rege essa atividade?",
      options: [
        "NR-10 (Seguran\xE7a em Instala\xE7\xF5es El\xE9tricas)",
        "NR-12 (Seguran\xE7a em M\xE1quinas e Equipamentos)",
        "NR-33 (Seguran\xE7a em Espa\xE7os Confinados)",
        "NR-35 (Seguran\xE7a no Trabalho em Altura)"
      ],
      correctIndex: 3,
      hint: "Dica: Lembre-se da norma espec\xEDfica que exige cinto tipo paraquedista, talabarte duplo, ponto de ancoragem seguro e an\xE1lise de risco para quedas.",
      successNote: "Qualquer atividade acima de 2 metros com risco de queda segue a NR-35, exigindo treinamento espec\xEDfico, ancoragem certificada e EPI adequado."
    },
    {
      prompt: 'Qual \xE9 a fun\xE7\xE3o do "Aterramento El\xE9trico" e do SPDA (para-raios) nas esta\xE7\xF5es e reservat\xF3rios de Barrinha?',
      options: [
        "Escoar correntes de fuga e raios ao solo, protegendo vidas e pain\xE9is",
        "Aumentar a pot\xEAncia nominal das bombas durante picos de abastecimento",
        "Reduzir a perda de \xE1gua por evapora\xE7\xE3o nos reservat\xF3rios elevados",
        "Estabilizar o sinal de r\xE1dio e telefonia celular usado pela telemetria"
      ],
      correctIndex: 0,
      hint: "Dica: Estruturas altas e \xE1reas abertas atraem descargas atmosf\xE9ricas; dar um caminho seguro at\xE9 a terra evita choques e queima de automa\xE7\xE3o.",
      successNote: "Aterramento e SPDA bem mantidos direcionam descargas el\xE9tricas com seguran\xE7a para o solo, protegendo operadores e equipamentos sens\xEDveis."
    },
    {
      prompt: "Por que eletricistas em pain\xE9is energizados usam vestimentas antichama espec\xEDficas e luvas isolantes de borracha?",
      options: [
        "Para padronizar o visual das equipes de campo em vistorias regulat\xF3rias",
        "Para proteger contra choques el\xE9tricos e queimaduras por arco el\xE9trico",
        "Para garantir conforto t\xE9rmico apenas em dias de chuva ou vento forte",
        "Porque esses tecidos s\xE3o mais leves e dur\xE1veis que uniformes comuns"
      ],
      correctIndex: 1,
      hint: "Dica: Em um curto-circuito intenso, roupas comuns ou sint\xE9ticas podem derreter na pele; EPIs certificados barram tanto a corrente quanto o calor extremo.",
      successNote: "Vestimentas com prote\xE7\xE3o contra arco el\xE9trico e luvas isolantes testadas s\xE3o barreiras essenciais contra choques e queimaduras grav\xEDssimas."
    },
    {
      prompt: "Qual \xE9 o risco adicional ao lidar com equipamentos el\xE9tricos dentro de casas de bombas, ETAs e ETEs?",
      options: [
        "O desgaste acelerado da identifica\xE7\xE3o colorida dos cabos de comando",
        "A redu\xE7\xE3o na velocidade de desarme dos disjuntores em dias \xFAmidos",
        "\xC1gua e umidade constantes, elevando o risco de choque el\xE9trico fatal",
        "Apenas o desconforto de trabalhar com cal\xE7ados pesados e imperme\xE1veis"
      ],
      correctIndex: 2,
      hint: "Dica: Pense no que acontece com a resist\xEAncia el\xE9trica do corpo humano quando pele, piso ou ferramentas est\xE3o molhados.",
      successNote: "\xC1gua e umidade reduzem drasticamente a resist\xEAncia do corpo \xE0 corrente, tornando indispens\xE1veis pisos secos, pain\xE9is vedados e botas isolantes."
    },
    // Bloco F: Sinais de Alerta que Todo Funcionário Pode Notar
    {
      prompt: "Se qualquer colaborador passar perto de um painel el\xE9trico ou motor e sentir cheiro de pl\xE1stico queimado ou verniz superaquecido, o que deve fazer?",
      options: [
        "Jogar \xE1gua imediatamente sobre o painel para conter o aquecimento inicial",
        "Ignorar o odor, pois motores grandes aquecem e liberam cheiro normalmente",
        "Fechar o registro geral de \xE1gua da rua antes de comunicar a ocorr\xEAncia",
        "Manter dist\xE2ncia, n\xE3o abrir o painel e acionar a Eletromec\xE2nica ou o CCO"
      ],
      correctIndex: 3,
      hint: "Dica: Jamais use \xE1gua em ocorr\xEAncia el\xE9trica; afaste-se com seguran\xE7a e chame quem tem habilita\xE7\xE3o e extintor adequado (CO\u2082 ou p\xF3 qu\xEDmico).",
      successNote: "Ao notar cheiro de queimado el\xE9trico, nunca use \xE1gua nem abra o painel sem habilita\xE7\xE3o; isole o local e acione imediatamente a Eletromec\xE2nica."
    },
    {
      prompt: "Uma bomba normalmente silenciosa passa a emitir ru\xEDdo met\xE1lico agudo ou vibrar fortemente. O que isso geralmente indica?",
      options: [
        "Desgaste de rolamentos, desalinhamento, folga na base ou cavita\xE7\xE3o",
        "Aumento natural de desempenho por bombeamento em vaz\xE3o mais elevada",
        "Sinal de que o reservat\xF3rio de destino atingiu sua capacidade m\xE1xima",
        "Varia\xE7\xE3o normal causada pela queda da temperatura da \xE1gua \xE0 noite"
      ],
      correctIndex: 0,
      hint: "Dica: Barulhos estranhos e trepida\xE7\xE3o s\xE3o os primeiros pedidos de socorro de uma m\xE1quina; avisar cedo evita uma quebra catastr\xF3fica.",
      successNote: "Vibra\xE7\xE3o e ru\xEDdo anormal indicam falhas mec\xE2nicas ou hidr\xE1ulicas em andamento; comunicar rapidamente evita a queima completa do conjunto."
    },
    {
      prompt: "O que costuma indicar uma po\xE7a constante de \xE1gua ou esgoto se formando exatamente embaixo do eixo de uma bomba?",
      options: [
        "Condensa\xE7\xE3o natural de umidade externa sobre a carca\xE7a fria do metal",
        "Desgaste no selo mec\xE2nico ou nas gaxetas de veda\xE7\xE3o do equipamento",
        "Dosagem ligeiramente acima do normal de cloro residual na tubula\xE7\xE3o",
        "Oscila\xE7\xE3o tempor\xE1ria na tens\xE3o el\xE9trica fornecida pela concession\xE1ria"
      ],
      correctIndex: 1,
      hint: "Dica: Existe uma pe\xE7a dedicada a vedar exatamente o ponto onde o eixo girat\xF3rio sai da carca\xE7a; quando ela gasta, o vazamento s\xF3 piora.",
      successNote: "Gotejamento constante sob o eixo aponta falha na veda\xE7\xE3o (selo mec\xE2nico ou gaxetas), que pode atingir rolamentos e paralisar a bomba."
    },
    {
      prompt: 'Por que \xE9 um erro grave deixar a porta de um painel el\xE9trico aberta (ou com borracha rasgada) para "refrescar" os componentes?',
      options: [
        "Porque a ventila\xE7\xE3o natural resfria demais os disjuntores e altera o ajuste",
        "Porque a exposi\xE7\xE3o \xE0 claridade do ambiente desbota as etiquetas internas",
        "Porque permite entrada de poeira, umidade e bichos, al\xE9m de expor pessoas",
        "N\xE3o \xE9 erro, sendo pr\xE1tica recomendada em dias de temperatura muito alta"
      ],
      correctIndex: 2,
      hint: "Dica: Se o interior esquenta demais, a solu\xE7\xE3o t\xE9cnica \xE9 manter filtros e exaustores pr\xF3prios limpos \u2014 nunca eliminar a barreira f\xEDsica de prote\xE7\xE3o.",
      successNote: "Pain\xE9is devem ficar fechados e vedados para barrar umidade, poeira e pequenos animais que causam curtos, al\xE9m de evitar contato acidental."
    },
    {
      prompt: "Se um disjuntor ou rel\xE9 de prote\xE7\xE3o de uma bomba desarma repetidamente logo ap\xF3s ser ligado, qual \xE9 a atitude correta?",
      options: [
        "N\xE3o insistir no religamento e acionar a Eletromec\xE2nica para investigar",
        "Cal\xE7ar a alavanca do disjuntor temporariamente at\xE9 o fim do expediente",
        "Substituir por um disjuntor de capacidade maior sem revisar os cabos",
        "Tentar religar o equipamento a cada dois minutos at\xE9 o motor estabilizar"
      ],
      correctIndex: 0,
      hint: "Dica: O dispositivo desarma justamente para impedir que o motor queime ou o painel pegue fogo; for\xE7ar o retorno pode causar perda total.",
      successNote: "Desarmes repetidos sinalizam curto-circuito, sobrecarga ou bomba travada; insistir no religamento agrava o dano e coloca a equipe em risco."
    },
    {
      prompt: "Al\xE9m do risco mec\xE2nico para a m\xE1quina, qual outro problema grave \xE9 causado por vazamentos de \xF3leo lubrificante ou diesel no piso das esta\xE7\xF5es?",
      options: [
        "Aumento imediato no consumo de \xE1gua pot\xE1vel durante a opera\xE7\xE3o di\xE1ria",
        "Redu\xE7\xE3o da ventila\xE7\xE3o natural e eleva\xE7\xE3o do ru\xEDdo na casa de bombas",
        "Desgaste prematuro das v\xE1lvulas de reten\xE7\xE3o instaladas na tubula\xE7\xE3o",
        "Risco de quedas no piso e contamina\xE7\xE3o ambiental do solo ou drenagem"
      ],
      correctIndex: 3,
      hint: "Dica: Pense na seguran\xE7a de quem caminha pelo local e no destino desse l\xEDquido se escorrer para bueiros ou terra; kits absorventes devem agir logo.",
      successNote: "\xD3leo e diesel no piso causam acidentes por escorregamento e contamina\xE7\xE3o ambiental, exigindo conten\xE7\xE3o imediata e corre\xE7\xE3o da origem."
    },
    // Bloco G: Equipamentos Específicos de ETA e ETE
    {
      prompt: 'Qual \xE9 a fun\xE7\xE3o das "Bombas Dosadoras" (de diafragma ou perist\xE1lticas) nos po\xE7os, ETAs e ETEs?',
      options: [
        "Recalcar grandes volumes de \xE1gua tratada para os reservat\xF3rios da cidade",
        "Injetar volumes pequenos e precisos de produtos qu\xEDmicos no tratamento",
        "Fazer a lavagem de alta press\xE3o dos pisos e decantadores das esta\xE7\xF5es",
        "Remover continuamente a areia acumulada no fundo dos desarenadores"
      ],
      correctIndex: 1,
      hint: "Dica: Diferente das grandes bombas de recalque, esses equipamentos trabalham com alt\xEDssima exatid\xE3o para manter a qualidade da \xE1gua e do efluente.",
      successNote: "Bombas dosadoras injetam cloro, fl\xFAor, coagulantes e pol\xEDmeros na medida exata; qualquer desregulagem compromete imediatamente o tratamento."
    },
    {
      prompt: 'Nas Esta\xE7\xF5es de Tratamento de Esgoto (ETEs) aer\xF3bias, qual equipamento eletromec\xE2nico funciona como o "pulm\xE3o" do sistema, fornecendo ar \xE0s bact\xE9rias?',
      options: [
        "Hidr\xF4metro de grande porte",
        "Caixa de gordura prim\xE1ria",
        "Sopradores ou aeradores",
        "Calha Parshall de medi\xE7\xE3o"
      ],
      correctIndex: 2,
      hint: "Dica: Os microrganismos precisam de oxig\xEAnio dissolvido 24 horas por dia no tanque; filtros, correias e lubrifica\xE7\xE3o mant\xEAm esse fornecimento ativo.",
      successNote: "Sopradores de ar e aeradores mec\xE2nicos mant\xEAm o oxig\xEAnio dissolvido essencial para que as bact\xE9rias degradem a mat\xE9ria org\xE2nica do esgoto."
    },
    {
      prompt: 'O que s\xE3o "Atuadores El\xE9tricos ou Pneum\xE1ticos" instalados em v\xE1lvulas e registros de grandes esta\xE7\xF5es?',
      options: [
        "Mecanismos acoplados \xE0s v\xE1lvulas para abrir e fechar de forma autom\xE1tica",
        "Sensores clim\xE1ticos instalados no telhado para detectar chuvas fortes",
        "Filtros met\xE1licos auxiliares usados para reter areia antes das bombas",
        "Ferramentas manuais de alavanca usadas por operadores em registros duros"
      ],
      correctIndex: 0,
      hint: "Dica: Girar na m\xE3o um registro de grande di\xE2metro demora e exige muito esfor\xE7o; motorizar esse movimento traz agilidade e comando remoto.",
      successNote: "Atuadores permitem manobrar grandes v\xE1lvulas com precis\xE3o, rapidez e comando \xE0 dist\xE2ncia pelo sistema de automa\xE7\xE3o da esta\xE7\xE3o."
    },
    {
      prompt: 'Por que as "Grades Mecanizadas" (peneiras autom\xE1ticas) na entrada de uma ETE exigem inspe\xE7\xE3o eletromec\xE2nica constante?',
      options: [
        "Porque ficam fora da \xE1gua e sofrem ressecamento excessivo pelo sol",
        "Porque operam apenas nos meses frios e precisam de recalibra\xE7\xE3o mensal",
        "Porque exigem pintura anticorrosiva semanal em todas as suas l\xE2minas",
        "Porque enfrentam gases corrosivos e objetos pesados que podem trav\xE1-las"
      ],
      correctIndex: 3,
      hint: "Dica: O esgoto bruto traz g\xE1s sulf\xEDdrico e lixo s\xF3lido (madeiras, panos, pedras); se o equipamento travar, o fluxo represa na entrada.",
      successNote: "O ambiente corrosivo (H\u2082S) e os s\xF3lidos pesados exigem limpeza, lubrifica\xE7\xE3o e checagem de sobrecarga frequentes para evitar travamentos."
    },
    {
      prompt: 'Qual \xE9 a fun\xE7\xE3o dos "Man\xF4metros" e "Macromedidores" instalados nas sa\xEDdas de po\xE7os e elevat\xF3rias?',
      options: [
        "Controlar automaticamente o fator de pot\xEAncia da conta de energia",
        "Acompanhar press\xE3o e vaz\xE3o reais para detectar anomalias ou vazamentos",
        "Medir de forma cont\xEDnua a concentra\xE7\xE3o de cloro residual na \xE1gua",
        "Proteger mecanicamente a tubula\xE7\xE3o contra impactos de ve\xEDculos na via"
      ],
      correctIndex: 1,
      hint: 'Dica: Eles s\xE3o os "olhos" hidr\xE1ulicos da opera\xE7\xE3o \u2014 se a press\xE3o despenca e o volume disparou, pode haver um tubo rompido logo \xE0 frente.',
      successNote: "Man\xF4metros (press\xE3o) e macromedidores (vaz\xE3o) permitem validar o desempenho da bomba e identificar rapidamente vazamentos ou obstru\xE7\xF5es."
    },
    {
      prompt: "Para retirar uma bomba submersa pesada de um po\xE7o profundo ou elevat\xF3ria de esgoto, qual cuidado de seguran\xE7a \xE9 obrigat\xF3rio?",
      options: [
        "Usar equipamentos de i\xE7amento certificados, cintas e isolar a \xE1rea",
        "Puxar o equipamento manualmente com quatro pessoas para sentir o peso",
        "Utilizar o pr\xF3prio cabo de energia el\xE9trica como apoio principal de tra\xE7\xE3o",
        "Empregar cordas comuns de n\xE1ilon para agilizar a retirada em emerg\xEAncias"
      ],
      correctIndex: 0,
      hint: "Dica: Jamais fique sob carga suspensa nem puxe o conjunto pelo cabo el\xE9trico, pois isso rompe a veda\xE7\xE3o e pode causar acidentes graves.",
      successNote: "O i\xE7amento exige talhas, trip\xE9s ou caminh\xE3o munck inspecionados, cintas certificadas, \xE1rea isolada e proibi\xE7\xE3o absoluta de puxar pelo cabo."
    },
    // Bloco H: Gestão de Ativos, Eficiência e Sustentabilidade
    {
      prompt: 'O que \xE9 o "Tagueamento" de equipamentos na Gest\xE3o de Ativos da concession\xE1ria?',
      options: [
        "Aplicar adesivos institucionais padronizados na fachada das esta\xE7\xF5es",
        "Etiquetar os uniformes da equipe t\xE9cnica conforme o setor de atua\xE7\xE3o",
        "Identificar cada ativo com c\xF3digo \xFAnico para gerir hist\xF3rico e custos",
        "Registrar no cadastro comercial o endere\xE7o exato de cada consumidor"
      ],
      correctIndex: 2,
      hint: "Dica: Um c\xF3digo padronizado (como EEAB-01-BM-02) garante que compras, opera\xE7\xE3o e manuten\xE7\xE3o falem exatamente da mesma m\xE1quina.",
      successNote: "O tagueamento d\xE1 identidade \xFAnica a cada bomba, motor e painel, eliminando erros em compras, ordens de servi\xE7o e controle de vida \xFAtil."
    },
    {
      prompt: 'Por que vale a pena substituir motores el\xE9tricos muito antigos por motores modernos de "Alto Rendimento" (padr\xE3o IR3 ou superior)?',
      options: [
        "Porque dispensam totalmente planos de lubrifica\xE7\xE3o e inspe\xE7\xE3o peri\xF3dica",
        "Porque consomem menos energia para o mesmo trabalho e se pagam r\xE1pido",
        "Porque funcionam diretamente com energia solar sem inversor auxiliar",
        "Porque possuem carca\xE7a mais leve que dispensa fixa\xE7\xE3o r\xEDgida na base"
      ],
      correctIndex: 1,
      hint: "Dica: Como equipamentos de saneamento operam quase 24 horas por dia, poucos pontos percentuais a mais de efici\xEAncia geram grande economia anual.",
      successNote: "Motores IR3 ou superiores reduzem perdas el\xE9tricas no uso cont\xEDnuo, trazendo retorno r\xE1pido do investimento pela queda na conta de luz."
    },
    {
      prompt: "Qual deve ser o destino correto de res\xEDduos da Manuten\xE7\xE3o Eletromec\xE2nica, como \xF3leo usado, estopas com graxa, baterias e placas queimadas?",
      options: [
        "Descarte no lixo comum da esta\xE7\xE3o junto aos res\xEDduos administrativos",
        "Lan\xE7amento controlado no tanque de entrada da Esta\xE7\xE3o de Esgoto",
        "Acondicionamento em vala selada no pr\xF3prio terreno da casa de bombas",
        "Separa\xE7\xE3o como res\xEDduo perigoso Classe I via empresa licenciada e MTR"
      ],
      correctIndex: 3,
      hint: "Dica: \xD3leos e eletr\xF4nicos contaminam solo e \xE1gua; a legisla\xE7\xE3o ambiental exige rastreabilidade do transporte at\xE9 o destino licenciado.",
      successNote: "Res\xEDduos perigosos Classe I precisam de segrega\xE7\xE3o, destina\xE7\xE3o por empresa licenciada e emiss\xE3o de Manifesto de Transporte de Res\xEDduos (MTR)."
    },
    {
      prompt: 'O que \xE9 o "Alinhamento" entre o eixo de um motor el\xE9trico e o eixo de uma bomba acoplada?',
      options: [
        "Garantir que ambos os eixos estejam em linha reta para evitar vibra\xE7\xE3o",
        "Instalar o motor em um n\xEDvel mais alto que a bomba para facilitar dreno",
        "Pintar motor e bomba na mesma cor para identificar conjuntos g\xEAmeos",
        "Fixar a base do motor com apenas um parafuso para permitir folga livre"
      ],
      correctIndex: 0,
      hint: "Dica: Mesmo um desvio menor que um mil\xEDmetro, invis\xEDvel a olho nu, gera esfor\xE7o enorme em alta rota\xE7\xE3o e destr\xF3i rolamentos e selos cedo.",
      successNote: "O alinhamento preciso (muitas vezes a laser) elimina esfor\xE7os desnecess\xE1rios no acoplamento, reduz vibra\xE7\xE3o e prolonga a vida do conjunto."
    },
    {
      prompt: "Por que a limpeza desenergizada e o reaperto peri\xF3dico de conex\xF5es dentro dos pain\xE9is el\xE9tricos s\xE3o t\xE3o importantes na preventiva?",
      options: [
        "Porque a poeira acumulada eleva a tens\xE3o fornecida pela concession\xE1ria",
        "Porque conex\xF5es frouxas geram mau contato, pontos quentes e inc\xEAndios",
        "Porque os disjuntores precisam de lavagem \xFAmida peri\xF3dica para desarmar",
        "Apenas para atender crit\xE9rios visuais durante auditorias administrativas"
      ],
      correctIndex: 1,
      hint: "Dica: Com vibra\xE7\xE3o e ciclos di\xE1rios de aquecimento e resfriamento, parafusos de cabos afrouxam aos poucos, elevando a resist\xEAncia el\xE9trica.",
      successNote: "Limpeza segura e reaperto preventivo eliminam mau contato e pontos quentes, prevenindo queima de componentes e inc\xEAndios em pain\xE9is."
    },
    {
      prompt: "Em resumo, qual \xE9 a grande miss\xE3o da equipe de Manuten\xE7\xE3o Eletromec\xE2nica dentro da Barrinha Saneamento?",
      options: [
        "Atuar apenas em reparos emergenciais depois que bairros ficam sem \xE1gua",
        "Executar leituras mensais de hidr\xF4metros e emitir faturas aos im\xF3veis",
        "Garantir confiabilidade, seguran\xE7a e efici\xEAncia das m\xE1quinas 24h por dia",
        "Realizar exclusivamente obras civis de amplia\xE7\xE3o de redes de esgoto"
      ],
      correctIndex: 2,
      hint: "Dica: Ela \xE9 o motor silencioso da concess\xE3o \u2014 quando atua com preven\xE7\xE3o e seguran\xE7a, \xE1gua e esgoto fluem sem sustos e com menor custo.",
      successNote: "A Eletromec\xE2nica garante confiabilidade, seguran\xE7a e efici\xEAncia energ\xE9tica para que \xE1gua e esgoto operem continuamente com menor custo."
    }
  ];

  // src/data/questions/eta.ts
  var ETA_QUESTIONS = [
    // Bloco A: Captação, Mananciais e Legislação de Potabilidade
    {
      prompt: "Qual \xE9 a principal norma federal do Minist\xE9rio da Sa\xFAde que define os padr\xF5es de potabilidade da \xE1gua para consumo humano no Brasil?",
      options: [
        "Resolu\xE7\xE3o ARES-PCJ n\xBA 50/2014",
        "Portaria GM/MS n\xBA 888/2021",
        "Lei das \xC1guas n\xBA 9.433/1997",
        "Resolu\xE7\xE3o CONAMA n\xBA 357/2005"
      ],
      correctIndex: 1,
      hint: "Dica: Busque o ato normativo atualizado pelo \xF3rg\xE3o federal de sa\xFAde na d\xE9cada de 2020 que estabelece limites f\xEDsico-qu\xEDmicos e microbiol\xF3gicos para \xE1gua de consumo.",
      successNote: "A Portaria GM/MS n\xBA 888/2021 define os padr\xF5es de potabilidade e vigil\xE2ncia no Brasil, orientando todo o controle operacional e laboratorial da concession\xE1ria."
    },
    {
      prompt: "Como \xE9 chamada a \xE1gua retirada do subsolo atrav\xE9s de po\xE7os tubulares profundos (muito comuns em Barrinha e regi\xE3o)?",
      options: [
        "\xC1gua superficial de manancial",
        "\xC1gua subterr\xE2nea de aqu\xEDferos",
        "\xC1gua de re\xFAso n\xE3o pot\xE1vel",
        "\xC1gua pluvial de drenagem"
      ],
      correctIndex: 1,
      hint: "Dica: Diferente da \xE1gua captada em rios e represas, esse recurso permanece armazenado em forma\xE7\xF5es geol\xF3gicas profundas, filtradas naturalmente por solo e rocha.",
      successNote: "Po\xE7os profundos captam \xE1gua subterr\xE2nea de aqu\xEDferos, que passa por filtra\xE7\xE3o natural no subsolo e oferece prote\xE7\xE3o extra contra poluentes de superf\xEDcie."
    },
    {
      prompt: "Mesmo quando a \xE1gua vem de um po\xE7o artesiano profundo e parece cristalina, ela pode ser distribu\xEDda \xE0 popula\xE7\xE3o sem nenhum tipo de tratamento?",
      options: [
        "Sim, pois a filtra\xE7\xE3o natural nas rochas j\xE1 elimina totalmente qualquer risco microbiol\xF3gico",
        "N\xE3o, pois a norma exige no m\xEDnimo desinfec\xE7\xE3o e fluoreta\xE7\xE3o, al\xE9m de monitoramento cont\xEDnuo",
        "Sim, desde que o po\xE7o tenha mais de cem metros de profundidade e opere com bomba submersa",
        "N\xE3o, pois toda \xE1gua de po\xE7o exige coagula\xE7\xE3o, flocula\xE7\xE3o e decanta\xE7\xE3o antes da distribui\xE7\xE3o"
      ],
      correctIndex: 1,
      hint: "Dica: Apar\xEAncia l\xEDmpida n\xE3o garante prote\xE7\xE3o ao longo das tubula\xE7\xF5es; pense no tratamento m\xEDnimo obrigat\xF3rio que mant\xE9m a \xE1gua segura at\xE9 a torneira.",
      successNote: "Mesmo l\xEDmpida, a \xE1gua subterr\xE2nea exige desinfec\xE7\xE3o, fluoreta\xE7\xE3o e monitoramento cont\xEDnuo para prevenir contamina\xE7\xF5es na rede e cumprir a legisla\xE7\xE3o sanit\xE1ria."
    },
    {
      prompt: 'O que significa dizer que uma \xE1gua \xE9 "pot\xE1vel"?',
      options: [
        "Que possui odor acentuado de cloro e foi armazenada em reservat\xF3rio fechado",
        "Que \xE9 totalmente isenta de sais minerais dissolvidos, como a \xE1gua destilada",
        "Que atende aos padr\xF5es sanit\xE1rios vigentes e n\xE3o oferece riscos \xE0 sa\xFAde humana",
        "Que apresenta transpar\xEAncia visual elevada ap\xF3s filtra\xE7\xE3o simples em areia"
      ],
      correctIndex: 2,
      hint: "Dica: O conceito envolve conformidade com par\xE2metros f\xEDsicos, qu\xEDmicos e biol\xF3gicos seguros para beber e cozinhar, e n\xE3o aus\xEAncia total de minerais.",
      successNote: "\xC1gua pot\xE1vel cumpre integralmente os par\xE2metros da Portaria GM/MS n\xBA 888/2021, garantindo seguran\xE7a sanit\xE1ria para consumo, preparo de alimentos e higiene."
    },
    {
      prompt: 'Qual \xF3rg\xE3o p\xFAblico tem o papel de fazer a "Vigil\xE2ncia" externa da qualidade da \xE1gua distribu\xEDda pela concession\xE1ria?',
      options: [
        "A Vigil\xE2ncia Sanit\xE1ria das Secretarias de Sa\xFAde, al\xE9m da regula\xE7\xE3o da ARES-PCJ",
        "O Departamento de \xC1guas e Energia El\xE9trica, junto \xE0 Secretaria de Obras local",
        "A Pol\xEDcia Ambiental estadual, em parceria com os comit\xEAs de bacias hidrogr\xE1ficas",
        "O Conselho Regional de Qu\xEDmica, mediante auditoria anual dos laborat\xF3rios locais"
      ],
      correctIndex: 0,
      hint: 'Dica: Enquanto a concession\xE1ria executa o "controle" interno di\xE1rio, o poder p\xFAblico na \xE1rea de sa\xFAde realiza a verifica\xE7\xE3o independente para proteger a popula\xE7\xE3o.',
      successNote: "A Vigil\xE2ncia Sanit\xE1ria realiza monitoramento independente da qualidade da \xE1gua, complementando o controle di\xE1rio da concession\xE1ria e a fiscaliza\xE7\xE3o da ARES-PCJ."
    },
    {
      prompt: "Qual \xE9 o sistema oficial do Minist\xE9rio da Sa\xFAde onde a concession\xE1ria deve reportar periodicamente os dados de qualidade da \xE1gua de Barrinha?",
      options: [
        "SNIS \u2014 Sistema Nacional de Informa\xE7\xF5es sobre Saneamento",
        "SISAGUA \u2014 Sistema de Informa\xE7\xE3o de Vigil\xE2ncia da \xC1gua",
        "SINAN \u2014 Sistema de Informa\xE7\xE3o de Agravos de Notifica\xE7\xE3o",
        "SIAGAS \u2014 Sistema de Informa\xE7\xF5es de \xC1guas Subterr\xE2neas"
      ],
      correctIndex: 1,
      hint: "Dica: Procure a sigla vinculada especificamente \xE0 vigil\xE2ncia da qualidade da \xE1gua para consumo humano, mantida pelo \xF3rg\xE3o federal de sa\xFAde.",
      successNote: "O SISAGUA re\xFAne os dados peri\xF3dicos de qualidade da \xE1gua enviados pelas concession\xE1rias, assegurando transpar\xEAncia e acompanhamento pelos \xF3rg\xE3os de sa\xFAde."
    },
    {
      prompt: "Al\xE9m dos relat\xF3rios enviados aos \xF3rg\xE3os p\xFAblicos, onde o morador de Barrinha encontra mensalmente o resumo da qualidade da \xE1gua que chega \xE0 sua casa?",
      options: [
        "Publicado exclusivamente no Di\xE1rio Oficial do Estado no in\xEDcio de cada trimestre",
        "Impresso na pr\xF3pria fatura mensal de \xE1gua e no Relat\xF3rio Anual de Qualidade",
        "Disponibilizado apenas mediante protocolo presencial na sede da ag\xEAncia reguladora",
        "Anexado anualmente ao carn\xEA de IPTU distribu\xEDdo pela administra\xE7\xE3o municipal"
      ],
      correctIndex: 1,
      hint: "Dica: O Decreto Federal n\xBA 5.440/2005 determina que essas informa\xE7\xF5es cheguem de forma pr\xE1tica e recorrente no principal documento recebido todo m\xEAs pelo cliente.",
      successNote: "Por determina\xE7\xE3o do Decreto n\xBA 5.440/2005, os resultados mensais aparecem na fatura de \xE1gua e s\xE3o consolidados no Relat\xF3rio Anual de Qualidade para o consumidor."
    },
    // Bloco B: Etapas do Tratamento Convencional
    {
      prompt: 'Em uma Esta\xE7\xE3o de Tratamento de \xC1gua (ETA) convencional, qual \xE9 a fun\xE7\xE3o da etapa de "Coagula\xE7\xE3o"?',
      options: [
        "Adicionar compostos de fl\xFAor para auxiliar na preven\xE7\xE3o de c\xE1ries na popula\xE7\xE3o",
        "Aplicar produto qu\xEDmico para desestabilizar part\xEDculas finas e permitir que se unam",
        "Elevar a temperatura da \xE1gua bruta para inativar microrganismos termotolerantes",
        "Injetar ar comprimido nos tanques para remover gases dissolvidos e odores fortes"
      ],
      correctIndex: 1,
      hint: "Dica: Part\xEDculas muito pequenas de argila se repelem eletricamente na \xE1gua; essa etapa inicial neutraliza essas cargas para viabilizar o agrupamento da sujeira.",
      successNote: "Na coagula\xE7\xE3o, produtos como sulfato de alum\xEDnio ou PAC desestabilizam part\xEDculas finas em suspens\xE3o, preparando a \xE1gua para formar flocos nas etapas seguintes."
    },
    {
      prompt: "Qual \xE9 o ensaio de laborat\xF3rio usado pelos operadores para descobrir a dosagem exata e mais econ\xF4mica de coagulante para a \xE1gua bruta?",
      options: [
        "Ensaio de Demanda Bioqu\xEDmica",
        "Jar-Test (Teste de Jarros)",
        "Teste de Estanqueidade Local",
        "An\xE1lise de Condutividade"
      ],
      correctIndex: 1,
      hint: "Dica: O procedimento reproduz em pequena escala, na bancada do laborat\xF3rio, a mistura r\xE1pida, a agita\xE7\xE3o lenta e a sedimenta\xE7\xE3o observadas na esta\xE7\xE3o.",
      successNote: "O Jar-Test simula o tratamento em bancada com diferentes concentra\xE7\xF5es de produto, definindo a dosagem ideal para clarificar a \xE1gua sem desperd\xEDcio qu\xEDmico."
    },
    {
      prompt: 'Logo ap\xF3s a coagula\xE7\xE3o (mistura r\xE1pida), a \xE1gua passa por uma agita\xE7\xE3o lenta para que as part\xEDculas se choquem e formem "flocos" maiores e mais pesados. Qual \xE9 o nome dessa etapa?',
      options: ["Destila\xE7\xE3o", "Flocula\xE7\xE3o", "Evapora\xE7\xE3o", "Ozoniza\xE7\xE3o"],
      correctIndex: 1,
      hint: "Dica: O nome da etapa deriva diretamente das estruturas maiores e mais densas que as impurezas formam ao se chocarem sob agita\xE7\xE3o suave.",
      successNote: "A flocula\xE7\xE3o usa agita\xE7\xE3o controlada para unir part\xEDculas desestabilizadas em flocos maiores e mais pesados, facilitando sua remo\xE7\xE3o por gravidade na etapa seguinte."
    },
    {
      prompt: 'O que acontece com os flocos de sujeira formados na flocula\xE7\xE3o quando a \xE1gua entra nos tanques de "Decanta\xE7\xE3o"?',
      options: [
        "Eles evaporam gradualmente pela exposi\xE7\xE3o direta da l\xE2mina d\u2019\xE1gua ao sol",
        "Por serem mais densos, afundam pela gravidade e formam lodo no fundo do tanque",
        "Eles se dissolvem novamente na \xE1gua devido \xE0 redu\xE7\xE3o da velocidade de escoamento",
        "Eles flutuam at\xE9 a superf\xEDcie para serem removidos por jatos de ar comprimido"
      ],
      correctIndex: 1,
      hint: "Dica: Com o fluxo bem lento no tanque, o pr\xF3prio peso dos flocos faz com que se separem da \xE1gua clarificada que segue pela parte superior.",
      successNote: "Na decanta\xE7\xE3o, a baixa velocidade permite que os flocos sedimentem no fundo por gravidade, removendo a maior parte da turbidez antes da filtra\xE7\xE3o."
    },
    {
      prompt: 'Qual \xE9 o objetivo da etapa de "Filtra\xE7\xE3o" ap\xF3s a decanta\xE7\xE3o?',
      options: [
        "Ajustar a concentra\xE7\xE3o de cloro residual livre antes do envio aos reservat\xF3rios",
        "Reter part\xEDculas finas remanescentes ao passar a \xE1gua por areia, cascalho e antracito",
        "Adicionar sais alcalinizantes para corrigir a acidez e proteger as adutoras",
        "Reduzir a temperatura da \xE1gua clarificada antes do bombeamento para a rede"
      ],
      correctIndex: 1,
      hint: "Dica: Mesmo ap\xF3s a decanta\xE7\xE3o, impurezas muito leves permanecem suspensas; essa barreira f\xEDsica d\xE1 o polimento final na transpar\xEAncia da \xE1gua.",
      successNote: "A filtra\xE7\xE3o ret\xE9m part\xEDculas finas que n\xE3o sedimentaram no decantador, garantindo \xE1gua cristalina e aumentando a efic\xE1cia da desinfec\xE7\xE3o posterior."
    },
    {
      prompt: 'Por que os filtros de uma ETA precisam passar periodicamente pelo processo de "retrolavagem"?',
      options: [
        "Para substituir toda a camada de areia e antracito ao final de cada turno",
        "Para inverter o fluxo de \xE1gua e expulsar a sujeira acumulada no meio filtrante",
        "Para secar completamente o leito filtrante e evitar corros\xE3o das tubula\xE7\xF5es",
        "Para aumentar a velocidade de passagem da \xE1gua e reduzir o tempo de contato"
      ],
      correctIndex: 1,
      hint: "Dica: Com o tempo, as impurezas retidas entopem os poros do filtro e aumentam a perda de carga; \xE9 preciso lavar o leito no sentido contr\xE1rio ao da opera\xE7\xE3o.",
      successNote: "A retrolavagem inverte o fluxo de \xE1gua (e ar, quando dispon\xEDvel) para expulsar impurezas retidas, restaurando a capacidade e a efici\xEAncia dos filtros."
    },
    {
      prompt: "O que deve ser feito com o lodo gerado nos decantadores e a \xE1gua suja da lavagem dos filtros?",
      options: [
        "Lan\xE7ar diretamente no c\xF3rrego mais pr\xF3ximo aproveitando a vaz\xE3o natural do rio",
        "Tratar, desidratar ou destinar conforme normas ambientais, evitando polui\xE7\xE3o h\xEDdrica",
        "Retornar integralmente \xE0 sa\xEDda de \xE1gua tratada para reduzir perdas operacionais",
        "Direcionar para as galerias de drenagem pluvial das ruas vizinhas \xE0 esta\xE7\xE3o"
      ],
      correctIndex: 1,
      hint: "Dica: Todo processo de tratamento gera res\xEDduos s\xF3lidos e l\xEDquidos que precisam seguir o licenciamento ambiental para n\xE3o degradar mananciais.",
      successNote: "O lodo e a \xE1gua de lavagem devem ser tratados, reaproveitados quando vi\xE1vel ou destinados corretamente, prevenindo impactos ambientais nos corpos d\u2019\xE1gua."
    },
    // Bloco C: Desinfecção (Cloração) e Fluoretação
    {
      prompt: 'Qual \xE9 a principal fun\xE7\xE3o da "Desinfec\xE7\xE3o" (normalmente feita com cloro) no tratamento da \xE1gua?',
      options: [
        "Melhorar o sabor natural da \xE1gua retirando sais minerais em excesso",
        "Inativar e eliminar microrganismos patog\xEAnicos que causam doen\xE7as h\xEDdricas",
        "Reter s\xF3lidos grosseiros como folhas, galhos e areia vindos da capta\xE7\xE3o",
        "Elevar a dureza da \xE1gua para reduzir o desgaste das bombas de recalque"
      ],
      correctIndex: 1,
      hint: "Dica: Essa etapa \xE9 a barreira sanit\xE1ria mais cr\xEDtica contra enfermidades transmitidas pela \xE1gua, como diarreias agudas, c\xF3lera e hepatite A.",
      successNote: "A desinfec\xE7\xE3o elimina bact\xE9rias, v\xEDrus e protozo\xE1rios patog\xEAnicos, constituindo a principal barreira sanit\xE1ria contra doen\xE7as de veicula\xE7\xE3o h\xEDdrica."
    },
    {
      prompt: 'Por que a Portaria GM/MS n\xBA 888/2021 exige a manuten\xE7\xE3o de "Cloro Residual Livre" em toda a extens\xE3o da rede de distribui\xE7\xE3o?',
      options: [
        "Para facilitar a percep\xE7\xE3o de odor caracter\xEDstico pelo consumidor na torneira",
        "Para manter prote\xE7\xE3o cont\xEDnua contra contamina\xE7\xF5es no trajeto at\xE9 os im\xF3veis",
        "Para lubrificar os componentes internos dos hidr\xF4metros e v\xE1lvulas redutoras",
        "Para impedir a forma\xE7\xE3o de bolhas de ar ap\xF3s manuten\xE7\xF5es nas redes antigas"
      ],
      correctIndex: 1,
      hint: "Dica: Pense na \xE1gua percorrendo quil\xF4metros de tubula\xE7\xE3o ap\xF3s sair da esta\xE7\xE3o; esse agente permanece ativo como uma prote\xE7\xE3o cont\xEDnua no caminho.",
      successNote: "O cloro residual livre atua como barreira ativa ao longo de toda a rede, protegendo a \xE1gua contra eventuais infiltra\xE7\xF5es ou contamina\xE7\xF5es at\xE9 a torneira."
    },
    {
      prompt: "Qual \xE9 a faixa recomendada de Cloro Residual Livre na rede de distribui\xE7\xE3o segundo a Portaria GM/MS n\xBA 888/2021?",
      options: [
        "M\xEDnimo de 0,05 mg/L, faixa usual de 0,05 a 0,5 mg/L e teto de 1,5 mg/L",
        "M\xEDnimo de 0,2 mg/L, faixa usual de 0,2 a 2,0 mg/L e teto de 5,0 mg/L",
        "M\xEDnimo de 1,0 mg/L, faixa usual de 1,0 a 4,0 mg/L e teto de 8,0 mg/L",
        "M\xEDnimo de 2,0 mg/L, faixa usual de 2,0 a 5,0 mg/L e teto de 10,0 mg/L"
      ],
      correctIndex: 1,
      hint: "Dica: O limite inferior precisa garantir prote\xE7\xE3o sem gerar gosto excessivo, nunca pr\xF3ximo de zero, enquanto o teto legal permanece em poucos miligramas por litro.",
      successNote: "A norma exige m\xEDnimo de 0,2 mg/L de cloro residual livre na rede, com faixa operacional recomendada at\xE9 2,0 mg/L e limite m\xE1ximo permitido de 5,0 mg/L."
    },
    {
      prompt: 'Qual \xE9 o objetivo da "Fluoreta\xE7\xE3o" da \xE1gua de abastecimento p\xFAblico?',
      options: [
        "Reduzir a cor aparente e eliminar a turbidez em \xE1guas subterr\xE2neas",
        "Auxiliar na preven\xE7\xE3o de c\xE1ries dent\xE1rias como a\xE7\xE3o de sa\xFAde p\xFAblica",
        "Substituir o cloro na elimina\xE7\xE3o de bact\xE9rias dentro dos reservat\xF3rios",
        "Evitar a forma\xE7\xE3o de incrusta\xE7\xF5es minerais nas tubula\xE7\xF5es de ferro"
      ],
      correctIndex: 1,
      hint: "Dica: Trata-se de uma pol\xEDtica coletiva prevista em lei no Brasil voltada diretamente \xE0 sa\xFAde bucal da popula\xE7\xE3o atendida pela rede p\xFAblica.",
      successNote: "A fluoreta\xE7\xE3o da \xE1gua \xE9 uma medida obrigat\xF3ria de sa\xFAde coletiva que reduz significativamente a incid\xEAncia de c\xE1ries quando mantida na faixa ideal."
    },
    {
      prompt: "Por que o controle rigoroso da dosagem de fl\xFAor na \xE1gua \xE9 t\xE3o importante?",
      options: [
        "Porque a falta de fl\xFAor eleva rapidamente a turbidez e escurece a \xE1gua",
        "Porque falta reduz a preven\xE7\xE3o de c\xE1ries e excesso pode causar fluorose",
        "Porque varia\xE7\xF5es na dosagem alteram a press\xE3o hidr\xE1ulica nas adutoras",
        "Porque o excesso de fl\xFAor provoca entupimento imediato dos hidr\xF4metros"
      ],
      correctIndex: 1,
      hint: "Dica: O equil\xEDbrio \xE9 fundamental: doses insuficientes perdem o efeito protetor nos dentes, enquanto concentra\xE7\xF5es acima do limite podem gerar manchas no esmalte.",
      successNote: "Manter o fl\xFAor na faixa controlada (em SP, tipicamente 0,6 a 0,8 mg/L; teto legal de 1,5 mg/L) garante prote\xE7\xE3o contra c\xE1ries sem risco de fluorose dent\xE1ria."
    },
    {
      prompt: 'O que \xE9 o "tempo de contato" na desinfec\xE7\xE3o com cloro?',
      options: [
        "O intervalo m\xE9dio entre o fechamento de um registro e a retomada do fluxo",
        "O per\xEDodo m\xEDnimo de perman\xEAncia da \xE1gua com cloro para inativar pat\xF3genos",
        "O prazo m\xE1ximo de validade do hipoclorito armazenado na casa de qu\xEDmica",
        "O tempo gasto pelo operador para coletar e registrar a an\xE1lise em campo"
      ],
      correctIndex: 1,
      hint: "Dica: O desinfetante n\xE3o elimina todos os microrganismos no instante exato em que \xE9 dosado; a \xE1gua precisa permanecer reagindo antes de chegar \xE0s casas.",
      successNote: "O tempo de contato assegura que o cloro reaja por per\xEDodo suficiente (ajustado a pH e temperatura) para inativar pat\xF3genos antes da \xE1gua entrar na rede."
    },
    // Bloco D: Controle de Qualidade e Parâmetros Básicos
    {
      prompt: 'O que mede o par\xE2metro "Turbidez" da \xE1gua?',
      options: [
        "A concentra\xE7\xE3o total de sais de c\xE1lcio e magn\xE9sio dissolvidos na amostra",
        "A dificuldade de a luz atravessar a \xE1gua devido a part\xEDculas em suspens\xE3o",
        "A varia\xE7\xE3o de temperatura entre o ponto de capta\xE7\xE3o e a ponta da rede",
        "O n\xEDvel de acidez ou alcalinidade que influencia a corros\xE3o das tubula\xE7\xF5es"
      ],
      correctIndex: 1,
      hint: "Dica: Pense na transpar\xEAncia visual da \xE1gua medida por um feixe luminoso; argila, silte e mat\xE9ria org\xE2nica dispersos elevam esse indicador.",
      successNote: "A turbidez (em uT) mede part\xEDculas em suspens\xE3o que dispersam a luz; valores baixos garantem \xE1gua l\xEDmpida e evitam que microrganismos se protejam do cloro."
    },
    {
      prompt: 'O que o par\xE2metro "pH" indica na an\xE1lise da \xE1gua tratada?',
      options: [
        "A presen\xE7a de bact\xE9rias indicadoras de contamina\xE7\xE3o biol\xF3gica recente",
        "O grau de acidez ou alcalinidade da \xE1gua em uma escala de 0 a 14",
        "A press\xE3o est\xE1tica medida nos pontos cr\xEDticos da rede de distribui\xE7\xE3o",
        "A concentra\xE7\xE3o de compostos halogenados formados ap\xF3s a clora\xE7\xE3o"
      ],
      correctIndex: 1,
      hint: "Dica: Esse indicador qu\xEDmico mostra se a \xE1gua est\xE1 neutra, \xE1cida ou b\xE1sica, influenciando tanto a conserva\xE7\xE3o das tubula\xE7\xF5es quanto a a\xE7\xE3o do cloro.",
      successNote: "O pH mede acidez ou alcalinidade (faixa recomendada de 6,0 a 9,5 na distribui\xE7\xE3o), protegendo redes contra corros\xE3o e otimizando a efici\xEAncia do cloro."
    },
    {
      prompt: 'Na an\xE1lise microbiol\xF3gica de rotina, por que o laborat\xF3rio pesquisa a presen\xE7a de "Coliformes Totais" e "Escherichia coli (E. coli)"?',
      options: [
        "Porque essas bact\xE9rias alteram a colora\xE7\xE3o natural da \xE1gua para tons azulados",
        "Porque atuam como indicadores de contamina\xE7\xE3o biol\xF3gica e fecal na \xE1gua",
        "Porque s\xE3o microrganismos adicionados na esta\xE7\xE3o para degradar mat\xE9ria org\xE2nica",
        "Porque sua detec\xE7\xE3o indica dosagem excessiva de fl\xFAor na sa\xEDda do po\xE7o"
      ],
      correctIndex: 1,
      hint: "Dica: Em vez de testar centenas de pat\xF3genos isoladamente, os laborat\xF3rios buscam microrganismos sentinelas que sinalizam falha sanit\xE1ria ou contato com dejetos.",
      successNote: "Coliformes e E. coli s\xE3o indicadores microbiol\xF3gicos de seguran\xE7a; a legisla\xE7\xE3o exige aus\xEAncia de E. coli em 100 mL, com a\xE7\xE3o corretiva imediata em qualquer detec\xE7\xE3o."
    },
    {
      prompt: 'Quando um morador liga reclamando de "\xE1gua branca ou leitosa" saindo da torneira, mas que fica transparente de baixo para cima ap\xF3s alguns segundos no copo, qual \xE9 a causa mais comum?',
      options: [
        "Excesso de cal virgem ou coagulante residual liberado pela esta\xE7\xE3o",
        "Microbolhas de ar dissolvidas sob press\xE3o na rede ap\xF3s manuten\xE7\xF5es",
        "Contamina\xE7\xE3o cruzada com detergentes vindos da rede coletora de esgoto",
        "Dosagem elevada de \xE1cido fluossil\xEDcico durante o pico de consumo di\xE1rio"
      ],
      correctIndex: 1,
      hint: "Dica: Observe o sentido em que o copo clareia: algo muito mais leve que a \xE1gua sobe rapidamente at\xE9 a superf\xEDcie e se dissipa sem deixar res\xEDduo no fundo.",
      successNote: "\xC1gua esbranqui\xE7ada que clareia de baixo para cima em segundos indica apenas microbolhas de ar sob press\xE3o na tubula\xE7\xE3o, sem oferecer risco \xE0 sa\xFAde."
    },
    {
      prompt: 'O que pode causar o aparecimento tempor\xE1rio de "\xE1gua amarelada ou avermelhada" na rede de distribui\xE7\xE3o ap\xF3s um reparo de vazamento ou retomada de abastecimento?',
      options: [
        "Interrup\xE7\xE3o tempor\xE1ria da fluoreta\xE7\xE3o nos po\xE7os durante a madrugada",
        "Desprendimento de sedimentos de ferro e mangan\xEAs nas redes pela mudan\xE7a de fluxo",
        "Aumento repentino da temperatura da \xE1gua armazenada nos reservat\xF3rios altos",
        "Entrada de \xE1gua pluvial atrav\xE9s do visor selado do hidr\xF4metro residencial"
      ],
      correctIndex: 1,
      hint: "Dica: Quando o abastecimento retorna com velocidade elevada ap\xF3s uma parada, o fluxo arrasta dep\xF3sitos minerais acumulados internamente nas paredes dos canos.",
      successNote: "Varia\xE7\xF5es bruscas de press\xE3o e velocidade soltam sedimentos de ferro e mangan\xEAs em redes antigas; a equipe normaliza a \xE1gua executando descargas (expurgos)."
    },
    // Bloco E: Água Subterrânea (Poços), Ferro, Manganês e Dureza
    {
      prompt: "Em po\xE7os tubulares profundos, qual \xE9 um dos problemas mais comuns ligados \xE0 qualidade est\xE9tica (cor e sabor) da \xE1gua bruta?",
      options: [
        "Ac\xFAmulo de folhas, algas e detritos vegetais arrastados pelas chuvas",
        "Presen\xE7a natural de ferro e mangan\xEAs dissolvidos nas rochas do aqu\xEDfero",
        "Presen\xE7a elevada de micropl\xE1sticos e res\xEDduos s\xF3lidos de origem urbana",
        "Alta concentra\xE7\xE3o de \xF3leos e graxas provenientes de oficinas mec\xE2nicas"
      ],
      correctIndex: 1,
      hint: "Dica: Ao percorrer forma\xE7\xF5es geol\xF3gicas profundas, a \xE1gua dissolve minerais met\xE1licos que, ao reagirem com ar ou cloro, escurecem a \xE1gua e mancham roupas.",
      successNote: "Ferro e mangan\xEAs naturais das rochas s\xE3o frequentes em \xE1guas subterr\xE2neas e, quando oxidados, geram cor escura, sabor met\xE1lico e manchas em tecidos e lou\xE7as."
    },
    {
      prompt: "Qual \xE9 o limite m\xE1ximo permitido (VMP) pela Portaria GM/MS n\xBA 888/2021 para Ferro na \xE1gua pot\xE1vel, visando evitar gosto met\xE1lico e manchas em roupas e lou\xE7as?",
      options: ["5,0 mg/L", "0,3 mg/L", "1,5 mg/L", "2,5 mg/L"],
      correctIndex: 1,
      hint: "Dica: Por se tratar de um padr\xE3o organol\xE9ptico rigoroso para evitar manchas em roupas claras, o limite legal fica bem abaixo de 1 mg/L.",
      successNote: "A Portaria GM/MS n\xBA 888/2021 fixa o VMP de ferro em 0,3 mg/L (e mangan\xEAs em 0,1 mg/L), preservando a transpar\xEAncia, o sabor agrad\xE1vel e a aceita\xE7\xE3o da \xE1gua."
    },
    {
      prompt: 'O que significa dizer que uma \xE1gua tem "Dureza" elevada?',
      options: [
        "Que ela apresenta temperatura muito baixa na sa\xEDda do po\xE7o profundo",
        "Que possui alta concentra\xE7\xE3o de sais de c\xE1lcio e magn\xE9sio dissolvidos",
        "Que cont\xE9m grande volume de gr\xE3os de areia fina em suspens\xE3o constante",
        "Que est\xE1 com excesso de cloro livre acima do limite m\xE1ximo da norma"
      ],
      correctIndex: 1,
      hint: "Dica: Esse fen\xF4meno qu\xEDmico dificulta a forma\xE7\xE3o de espuma com sab\xE3o e provoca incrusta\xE7\xF5es esbranqui\xE7adas em chuveiros, resist\xEAncias e tubula\xE7\xF5es.",
      successNote: "A dureza elevada resulta da alta concentra\xE7\xE3o de c\xE1lcio e magn\xE9sio dissolvidos, podendo reduzir a espuma do sab\xE3o e formar incrusta\xE7\xF5es em equipamentos hidr\xE1ulicos."
    },
    {
      prompt: "Qual \xE9 a principal medida de prote\xE7\xE3o sanit\xE1ria ao redor de um po\xE7o tubular profundo de abastecimento p\xFAblico?",
      options: [
        "Plantar \xE1rvores de grande porte junto \xE0 boca do po\xE7o para fazer sombra",
        "Manter per\xEDmetro cercado, laje sanit\xE1ria vedada e drenagem superficial",
        "Deixar a tampa superior parcialmente aberta para ventila\xE7\xE3o do revestimento",
        "Instalar o dep\xF3sito de combust\xEDveis junto \xE0 casa de qu\xEDmica para agilidade"
      ],
      correctIndex: 1,
      hint: "Dica: A \xE1rea imediata ao redor da capta\xE7\xE3o precisa impedir o acesso de pessoas n\xE3o autorizadas e barrar a infiltra\xE7\xE3o de \xE1gua de chuva ou esgoto pelo subsolo.",
      successNote: "Cercamento, laje sanit\xE1ria bem vedada e drenagem adequada evitam infiltra\xE7\xF5es superficiais e protegem o po\xE7o e o aqu\xEDfero contra contamina\xE7\xF5es."
    },
    {
      prompt: "Como \xE9 feita a remo\xE7\xE3o de ferro e mangan\xEAs quando eles aparecem acima do limite em \xE1guas de po\xE7os?",
      options: [
        "Apenas mantendo a \xE1gua exposta ao sol em tanques rasos por algumas horas",
        "Por oxida\xE7\xE3o qu\xEDmica ou aera\xE7\xE3o seguida de filtra\xE7\xE3o em meios espec\xEDficos",
        "Por adi\xE7\xE3o de coagulantes org\xE2nicos sem necessidade de filtra\xE7\xE3o posterior",
        "Pelo aumento da rota\xE7\xE3o da bomba submersa para decantar os minerais"
      ],
      correctIndex: 1,
      hint: "Dica: Primeiro \xE9 preciso transformar os metais dissolvidos em part\xEDculas s\xF3lidas insol\xFAveis para, em seguida, ret\xEA-los em leitos como areia ou ze\xF3lita.",
      successNote: "A oxida\xE7\xE3o (com ar, cloro ou outros oxidantes) precipita o ferro e o mangan\xEAs dissolvidos em part\xEDculas s\xF3lidas, permitindo sua remo\xE7\xE3o eficiente na filtra\xE7\xE3o."
    },
    // Bloco F: Coleta de Amostras e Monitoramento
    {
      prompt: "Antes de coletar uma amostra de \xE1gua em uma torneira da rede para an\xE1lise microbiol\xF3gica, o que o coletor deve fazer?",
      options: [
        "Coletar o primeiro jato imediatamente para avaliar a \xE1gua parada no cano",
        "Higienizar a torneira e deixar a \xE1gua escorrer por 2 a 3 minutos antes",
        "Enxaguar o frasco est\xE9ril tr\xEAs vezes com \xE1gua da pr\xF3pria torneira aberta",
        "Apoiar o bocal do frasco diretamente na ponta da torneira para evitar respingos"
      ],
      correctIndex: 1,
      hint: "Dica: Para evitar resultados falsos positivos causados por sujeira externa ou \xE1gua estagnada no ramal, \xE9 essencial desinfetar o ponto e renovar o fluxo.",
      successNote: "Higienizar a torneira (\xE1lcool 70% ou flambagem) e escoar por 2 a 3 minutos renova a \xE1gua do ramal e assegura uma amostra microbiol\xF3gica fiel \xE0 rede."
    },
    {
      prompt: "Por que os frascos usados para coleta de an\xE1lise microbiol\xF3gica cont\xEAm um pequeno cristal ou solu\xE7\xE3o de Tiossulfato de S\xF3dio dentro?",
      options: [
        "Para estabilizar o pH e impedir a precipita\xE7\xE3o de ferro durante a viagem",
        "Para neutralizar o cloro residual e preservar a condi\xE7\xE3o real da amostra",
        "Para eliminar bact\xE9rias ambientais que entrem no frasco durante a coleta",
        "Para evitar o congelamento da amostra dentro da caixa t\xE9rmica refrigerada"
      ],
      correctIndex: 1,
      hint: "Dica: Se o desinfetante continuasse agindo durante o transporte at\xE9 o laborat\xF3rio, ele poderia mascarar uma contamina\xE7\xE3o que existia no momento da coleta.",
      successNote: "O tiossulfato de s\xF3dio neutraliza o cloro residual no instante da coleta, garantindo que o laudo reflita exatamente a condi\xE7\xE3o microbiol\xF3gica da \xE1gua na rede."
    },
    {
      prompt: "Em quais pontos da cidade a concession\xE1ria deve coletar amostras para o controle de qualidade da \xE1gua?",
      options: [
        "Apenas na sa\xEDda dos po\xE7os e das esta\xE7\xF5es antes do envio aos bairros",
        "Na capta\xE7\xE3o, sa\xEDda do tratamento, reservat\xF3rios e pontos estrat\xE9gicos da rede",
        "Somente nos reservat\xF3rios centrais e nas unidades operacionais da empresa",
        "Exclusivamente nos im\xF3veis onde houver registro pr\xE9vio de reclama\xE7\xE3o"
      ],
      correctIndex: 1,
      hint: "Dica: Um plano de amostragem eficaz acompanha toda a jornada da \xE1gua, desde o manancial bruto at\xE9 as extremidades mais distantes do abastecimento.",
      successNote: "Monitorar da capta\xE7\xE3o \xE0s pontas de rede permite verificar a efici\xEAncia do tratamento e garantir qualidade uniforme em todos os bairros de Barrinha."
    },
    {
      prompt: "Qual \xE9 o tempo m\xE1ximo recomendado entre a coleta de uma amostra microbiol\xF3gica e o in\xEDcio da an\xE1lise no laborat\xF3rio (mantida sob refrigera\xE7\xE3o)?",
      options: ["At\xE9 72 horas", "At\xE9 24 horas", "At\xE9 48 horas", "At\xE9 7 dias"],
      correctIndex: 1,
      hint: "Dica: Microrganismos s\xE3o organismos vivos que se multiplicam ou morrem rapidamente; por isso, o ensaio precisa come\xE7ar dentro de um \xFAnico dia ap\xF3s a coleta.",
      successNote: "Amostras microbiol\xF3gicas mantidas sob refrigera\xE7\xE3o devem iniciar an\xE1lise em at\xE9 24 horas, preservando a viabilidade celular e a confiabilidade do laudo."
    },
    {
      prompt: "O que o operador deve fazer imediatamente se uma an\xE1lise de rotina detectar Cloro Residual Livre abaixo de 0,2 mg/L em um ponto da rede?",
      options: [
        "Registrar o dado e aguardar o pr\xF3ximo ciclo mensal para verificar tend\xEAncia",
        "Investigar a causa, corrigir dosagem ou fazer descarga e recoletar amostra",
        "Interromper o abastecimento de toda a cidade at\xE9 concluir novo laudo anual",
        "Ajustar o resultado no sistema com base na m\xE9dia hist\xF3rica do mesmo bairro"
      ],
      correctIndex: 1,
      hint: "Dica: Cloro abaixo do m\xEDnimo \xE9 um alerta de falha na dosagem ou consumo an\xF4malo na tubula\xE7\xE3o; exige diagn\xF3stico r\xE1pido, a\xE7\xE3o corretiva e comprova\xE7\xE3o.",
      successNote: "Cloro residual baixo exige investiga\xE7\xE3o imediata (dosadoras, vazamentos ou pontas de rede), corre\xE7\xE3o operacional e recoleta para confirmar o retorno \xE0 faixa segura."
    },
    // Bloco G: Reservatórios e Conservação da Água Tratada
    {
      prompt: "Qual \xE9 a frequ\xEAncia m\xEDnima recomendada para a limpeza e desinfec\xE7\xE3o dos reservat\xF3rios p\xFAblicos de \xE1gua tratada (e tamb\xE9m dos reservat\xF3rios residenciais)?",
      options: [
        "A cada 24 meses (bienalmente)",
        "A cada 6 meses (semestralmente)",
        "A cada 12 meses (anualmente)",
        "A cada 36 meses (trienalmente)"
      ],
      correctIndex: 1,
      hint: "Dica: A recomenda\xE7\xE3o sanit\xE1ria padr\xE3o prev\xEA realizar esse procedimento duas vezes por ano para evitar ac\xFAmulo de sedimentos e forma\xE7\xE3o de biofilmes.",
      successNote: "Limpar e desinfetar reservat\xF3rios p\xFAblicos e domiciliares a cada 6 meses remove sedimentos do fundo e impede a prolifera\xE7\xE3o de biofilmes e microrganismos."
    },
    {
      prompt: "Quais cuidados estruturais s\xE3o essenciais em um reservat\xF3rio p\xFAblico de \xE1gua tratada para evitar contamina\xE7\xE3o externa?",
      options: [
        "Manter a tampa entreaberta para renovar o ar e evitar condensa\xE7\xE3o interna",
        "Tampas vedadas e trancadas, telas finas nos respiros e estrutura sem fissuras",
        "Aplicar tinta l\xE1tex comum nas paredes internas para facilitar a lavagem",
        "Remover as telas dos extravasores para evitar entupimentos durante cheias"
      ],
      correctIndex: 1,
      hint: "Dica: A prote\xE7\xE3o f\xEDsica do reservat\xF3rio precisa barrar insetos, p\xE1ssaros, \xE1gua de chuva, infiltra\xE7\xF5es e qualquer acesso indevido ao interior da estrutura.",
      successNote: "Tampas vedadas e trancadas, telas nos respiros/extravasores e impermeabiliza\xE7\xE3o \xEDntegra formam a barreira f\xEDsica que protege a \xE1gua tratada armazenada."
    },
    {
      prompt: "Por que a entrada de luz solar direta dentro de um reservat\xF3rio de \xE1gua tratada \xE9 indesejada?",
      options: [
        "Porque dilata o concreto armado e provoca vazamentos nas juntas de dilata\xE7\xE3o",
        "Porque acelera a degrada\xE7\xE3o do cloro residual e estimula o crescimento de algas",
        "Porque reduz a press\xE3o hidrost\xE1tica enviada para os bairros mais distantes",
        "Porque provoca a evapora\xE7\xE3o imediata do fl\xFAor adicionado no tratamento"
      ],
      correctIndex: 1,
      hint: "Dica: A radia\xE7\xE3o solar fornece energia para organismos fotossintetizantes e enfraquece rapidamente o principal agente qu\xEDmico de prote\xE7\xE3o da \xE1gua.",
      successNote: "A luz solar degrada o cloro residual e favorece algas que geram gosto e odor; por isso, reservat\xF3rios de \xE1gua tratada devem permanecer totalmente escuros e fechados."
    },
    {
      prompt: 'O que \xE9 o "tempo de deten\xE7\xE3o" excessivo (\xE1gua parada por muito tempo) em um reservat\xF3rio ou ponta de rede?',
      options: [
        "Uma vantagem operacional que melhora o sabor ao assentar sais minerais",
        "Um risco operacional, pois o cloro se dissipa e a \xE1gua perde prote\xE7\xE3o",
        "Uma pr\xE1tica recomendada para economizar energia no bombeamento noturno",
        "Um fen\xF4meno hidr\xE1ulico que eleva a press\xE3o dispon\xEDvel nas pontas de rede"
      ],
      correctIndex: 1,
      hint: "Dica: A \xE1gua tratada precisa circular continuamente; quando fica estagnada por longos per\xEDodos, o agente desinfetante se consome e a qualidade se degrada.",
      successNote: "\xC1gua parada por muito tempo perde cloro residual e fica vulner\xE1vel a contamina\xE7\xF5es; por isso, a opera\xE7\xE3o realiza circula\xE7\xE3o e descargas peri\xF3dicas em pontas de rede."
    },
    {
      prompt: "Na lavagem e desinfec\xE7\xE3o de um reservat\xF3rio p\xFAblico, por que \xE9 importante fazer o descarte controlado da \xE1gua hiperclorada usada na limpeza?",
      options: [
        "Para aproveit\xE1-la diretamente na rede e refor\xE7ar o cloro das resid\xEAncias",
        "Para evitar gosto forte aos clientes e danos \xE0 vida aqu\xE1tica em c\xF3rregos",
        "Para impedir que a solu\xE7\xE3o concentrada corroa o pavimento asf\xE1ltico local",
        "Para reduzir a press\xE3o interna do reservat\xF3rio antes do religamento geral"
      ],
      correctIndex: 1,
      hint: "Dica: Essa \xE1gua cont\xE9m concentra\xE7\xE3o de desinfetante muito acima do padr\xE3o pot\xE1vel e \xE9 t\xF3xica para peixes e organismos aqu\xE1ticos se lan\xE7ada sem neutraliza\xE7\xE3o.",
      successNote: "A \xE1gua hiperclorada de limpeza nunca deve ir ao consumo nem a c\xF3rregos sem neutraliza\xE7\xE3o, protegendo tanto a sa\xFAde dos moradores quanto o ecossistema aqu\xE1tico."
    },
    // Bloco H: Segurança com Produtos Químicos e Operação
    {
      prompt: "Qual produto qu\xEDmico \xE9 amplamente utilizado na desinfec\xE7\xE3o de po\xE7os e pequenas/m\xE9dias esta\xE7\xF5es por ser l\xEDquido e mais seguro de manusear do que o g\xE1s cloro?",
      options: [
        "Per\xF3xido de Hidrog\xEAnio industrial",
        "Hipoclorito de S\xF3dio (cloro l\xEDquido)",
        "Hidr\xF3xido de S\xF3dio (soda c\xE1ustica)",
        "Sulfato de Alum\xEDnio l\xEDquido comercial"
      ],
      correctIndex: 1,
      hint: "Dica: \xC9 uma solu\xE7\xE3o aquosa amplamente usada em dosagem autom\xE1tica por bombas, dispensando cilindros pressurizados de g\xE1s t\xF3xico.",
      successNote: "O Hipoclorito de S\xF3dio oferece praticidade e maior seguran\xE7a operacional que o g\xE1s cloro, exigindo apenas prote\xE7\xE3o contra luz e calor para manter sua concentra\xE7\xE3o."
    },
    {
      prompt: "Qual documento t\xE9cnico deve estar sempre dispon\xEDvel na Casa de Qu\xEDmica para orientar os operadores sobre riscos, EPIs e primeiros socorros de cada produto qu\xEDmico?",
      options: [
        "ART (Anota\xE7\xE3o de Responsabilidade T\xE9cnica)",
        "FDS (Ficha com Dados de Seguran\xE7a)",
        "PGR (Programa de Gerenciamento de Riscos)",
        "POP (Procedimento Operacional Padr\xE3o)"
      ],
      correctIndex: 1,
      hint: "Dica: Atualizada recentemente pela NBR 14725 para substituir a antiga FISPQ, essa ficha individual acompanha cada insumo qu\xEDmico com dados de emerg\xEAncia.",
      successNote: "A FDS (antiga FISPQ) re\xFAne informa\xE7\xF5es essenciais sobre perigos, manuseio seguro, EPIs, armazenagem e primeiros socorros de cada produto qu\xEDmico da esta\xE7\xE3o."
    },
    {
      prompt: "Por que \xE9 estritamente proibido armazenar produtos qu\xEDmicos incompat\xEDveis (como Hipoclorito de S\xF3dio e \xC1cido Fluossil\xEDcico) juntos na mesma bacia de conten\xE7\xE3o?",
      options: [
        "Porque a proximidade reduz o prazo de validade dos dois produtos l\xEDquidos",
        "Porque o contato acidental reage e libera g\xE1s cloro altamente t\xF3xico",
        "Porque os tanques de polietileno sofrem deforma\xE7\xE3o por diferen\xE7a t\xE9rmica",
        "Porque a mistura solidifica instantaneamente e entope o ralo da bacia"
      ],
      correctIndex: 1,
      hint: "Dica: Pense na rea\xE7\xE3o qu\xEDmica perigosa entre um composto clorado e um \xE1cido forte em caso de vazamento simult\xE2neo \u2014 o risco imediato \xE9 respirat\xF3rio e letal.",
      successNote: "Misturar hipoclorito com \xE1cidos libera g\xE1s cloro altamente t\xF3xico; manter produtos incompat\xEDveis em bacias separadas e bem identificadas \xE9 regra vital de seguran\xE7a."
    },
    {
      prompt: "Quais Equipamentos de Prote\xE7\xE3o Individual (EPIs) s\xE3o indispens\xE1veis ao manusear ou reabastecer tanques de Hipoclorito de S\xF3dio ou \xC1cido Fluossil\xEDcico?",
      options: [
        "Capacete simples, uniforme de algod\xE3o, luvas de pano e cal\xE7ado comum",
        "\xD3culos ou protetor facial, luvas qu\xEDmicas, avental, botas e respirador",
        "Protetor auricular, cinto paraquedista, luvas de vaqueta e \xF3culos escuro",
        "M\xE1scara cir\xFArgica simples, avental de tecido, luvas de l\xE1tex e botina"
      ],
      correctIndex: 1,
      hint: "Dica: Esses produtos s\xE3o corrosivos e emitem vapores irritantes; a prote\xE7\xE3o precisa cobrir olhos, face, m\xE3os, corpo, p\xE9s e vias respirat\xF3rias contra respingos.",
      successNote: "EPIs resistentes a produtos qu\xEDmicos (olhos, face, m\xE3os, corpo e respira\xE7\xE3o), aliados a lava-olhos e chuveiro de emerg\xEAncia, previnem queimaduras e intoxica\xE7\xF5es."
    },
    {
      prompt: 'Qual \xE9 a fun\xE7\xE3o da "Bacia de Conten\xE7\xE3o" instalada embaixo dos tanques de produtos qu\xEDmicos nas esta\xE7\xF5es e po\xE7os?',
      options: [
        "Armazenar \xE1gua fria ao redor do tanque para manter a temperatura est\xE1vel",
        "Reter vazamentos do tanque, protegendo solo, drenagem e operadores",
        "Elevar a altura dos reservat\xF3rios para facilitar o escoamento por gravidade",
        "Servir de \xE1rea seca para guardar bombas reserva e ferramentas de campo"
      ],
      correctIndex: 1,
      hint: "Dica: Em caso de trinca ou rompimento do reservat\xF3rio qu\xEDmico, essa estrutura imperme\xE1vel impede que o l\xEDquido se espalhe e cause acidentes ambientais ou humanos.",
      successNote: "A bacia de conten\xE7\xE3o ret\xE9m o volume de eventuais vazamentos qu\xEDmicos, evitando contamina\xE7\xE3o do solo e da rede pluvial e garantindo seguran\xE7a aos operadores."
    },
    // Bloco I: Gestão de Riscos, Automação e Plano de Segurança da Água
    {
      prompt: 'O que \xE9 o "Plano de Seguran\xE7a da \xC1gua (PSA)" recomendado pela OMS e pela Portaria GM/MS n\xBA 888/2021?',
      options: [
        "Um contrato de seguro patrimonial contra furto de bombas e hidr\xF4metros",
        "Uma gest\xE3o preventiva que mapeia riscos da capta\xE7\xE3o at\xE9 a torneira",
        "Um protocolo exclusivo para racionamento de \xE1gua em per\xEDodos de seca",
        "Uma planilha financeira para controle de compras de insumos qu\xEDmicos"
      ],
      correctIndex: 1,
      hint: "Dica: Em vez de apenas reagir depois que um laudo apresenta problema, essa metodologia antecipa pontos cr\xEDticos e cria barreiras em toda a cadeia de abastecimento.",
      successNote: "O Plano de Seguran\xE7a da \xC1gua (PSA) adota abordagem preventiva da capta\xE7\xE3o \xE0 torneira, identificando perigos e estabelecendo controles antes que ocorram falhas."
    },
    {
      prompt: "Qual \xE9 a grande vantagem de usar bombas dosadoras autom\xE1ticas integradas ao medidor de vaz\xE3o (automa\xE7\xE3o) nos po\xE7os de Barrinha?",
      options: [
        "Dispensa totalmente as inspe\xE7\xF5es presenciais e manuten\xE7\xF5es preventivas",
        "Ajusta a dosagem de cloro e fl\xFAor \xE0 vaz\xE3o real, evitando falta ou excesso",
        "Reduz o volume de \xE1gua captado no po\xE7o sem alterar o abastecimento local",
        "Elimina a obrigatoriedade de realizar coletas e an\xE1lises laboratoriais"
      ],
      correctIndex: 1,
      hint: "Dica: Quando o volume bombeado varia ao longo do dia, a dosagem proporcional acompanha essa mudan\xE7a automaticamente para manter a qualidade est\xE1vel.",
      successNote: "A dosagem proporcional autom\xE1tica mant\xE9m cloro e fl\xFAor na faixa ideal mesmo com varia\xE7\xF5es de vaz\xE3o, evitando subdosagem sanit\xE1ria e desperd\xEDcio de insumos."
    },
    {
      prompt: 'O que \xE9 o "controle de estoque m\xEDnimo" de produtos qu\xEDmicos no tratamento de \xE1gua?',
      options: [
        "Realizar pedidos de compra apenas quando o tanque atinge o n\xEDvel zero",
        "Manter reserva de seguran\xE7a de insumos para evitar parada no tratamento",
        "Descartar mensalmente todo o saldo restante para renovar os recipientes",
        "Reduzir a dosagem operacional \xE0 metade sempre que o pre\xE7o do insumo sobe"
      ],
      correctIndex: 1,
      hint: "Dica: Atrasos log\xEDsticos de fornecedores n\xE3o podem interromper a clora\xE7\xE3o nem a fluoreta\xE7\xE3o; \xE9 preciso definir um n\xEDvel de reposi\xE7\xE3o antecipada.",
      successNote: "O estoque m\xEDnimo garante continuidade do tratamento diante de atrasos na entrega, sempre respeitando a validade dos produtos como o hipoclorito."
    },
    {
      prompt: "Por que o operador deve calibrar periodicamente equipamentos de campo como o turbid\xEDmetro, o pHmetro e o color\xEDmetro de cloro?",
      options: [
        "Para prolongar a dura\xE7\xE3o das baterias internas dos aparelhos port\xE1teis",
        "Para garantir leituras precisas e evitar erros na dosagem de produtos",
        "Para desbloquear o software interno que trava ap\xF3s vinte e quatro horas",
        "Para cumprir uma exig\xEAncia administrativa sem impacto real no processo"
      ],
      correctIndex: 1,
      hint: "Dica: Um instrumento desajustado pode indicar presen\xE7a segura de desinfetante quando na realidade a \xE1gua est\xE1 desprotegida, levando a decis\xF5es operacionais erradas.",
      successNote: "A calibra\xE7\xE3o peri\xF3dica assegura confiabilidade nas medi\xE7\xF5es de campo, embasando ajustes corretos de dosagem e protegendo a sa\xFAde p\xFAblica."
    },
    {
      prompt: "Qual \xE9 o papel educativo do setor de Tratamento de \xC1gua junto \xE0 popula\xE7\xE3o de Barrinha?",
      options: [
        "Restringir a divulga\xE7\xE3o de laudos t\xE9cnicos para evitar interpreta\xE7\xF5es erradas",
        "Dar transpar\xEAncia aos laudos e orientar sobre a limpeza de reservat\xF3rios",
        "Desestimular o uso de filtros dom\xE9sticos por serem dispens\xE1veis na cidade",
        "Assumir o atendimento comercial de faturas, religa\xE7\xF5es e parcelamentos"
      ],
      correctIndex: 1,
      hint: "Dica: A concession\xE1ria garante qualidade at\xE9 o hidr\xF4metro, mas manter a \xE1gua segura dentro do im\xF3vel depende tamb\xE9m de informa\xE7\xE3o clara e cuidado do morador.",
      successNote: "Transpar\xEAncia nos laudos e orienta\xE7\xE3o sobre a limpeza semestral dos reservat\xF3rios domiciliares unem concession\xE1ria e moradores na prote\xE7\xE3o da sa\xFAde p\xFAblica."
    }
  ];

  // src/data/questions/ete.ts
  var ETE_QUESTIONS = [
    // Bloco A: Histórico de Barrinha, Contrato e Legislação
    {
      prompt: "Qual era o grande paradoxo do esgotamento sanit\xE1rio em Barrinha antes da concess\xE3o (segundo o SINISA)?",
      options: [
        "A rede cobria menos de metade dos im\xF3veis, mas todo o esgoto era tratado na ETE",
        "Quase toda a cidade tinha coleta (99,4%), mas 0% do esgoto coletado era tratado",
        "Mais de 80% do esgoto recebia tratamento, por\xE9m sem controle ambiental estadual",
        "Todo o esgoto coletado era bombeado por emiss\xE1rio at\xE9 a esta\xE7\xE3o de outra cidade"
      ],
      correctIndex: 1,
      hint: "Dica: Afastar o esgoto das casas resolve apenas a primeira etapa; sem uma esta\xE7\xE3o operando, o destino final continua sendo a natureza.",
      successNote: "Antes da concess\xE3o, Barrinha j\xE1 coletava 99,4% do esgoto, mas n\xE3o tratava nada. Isso mostra que coletar sem tratar apenas transfere a polui\xE7\xE3o para os c\xF3rregos e rios."
    },
    {
      prompt: "Qual \xE9 o volume aproximado de esgoto que era despejado anualmente na natureza sem tratamento em Barrinha antes do novo ciclo de concess\xE3o?",
      options: [
        "Aproximadamente 250 mil m\xB3 por ano",
        "Aproximadamente 850 mil m\xB3 por ano",
        "Cerca de 2,65 milh\xF5es de m\xB3 por ano",
        "Cerca de 15,8 milh\xF5es de m\xB3 por ano"
      ],
      correctIndex: 2,
      hint: "Dica: Pense no volume di\xE1rio gerado por dezenas de milhares de moradores acumulado ao longo de um ano inteiro, na casa de poucos milh\xF5es de metros c\xFAbicos.",
      successNote: "Segundo o SINISA, cerca de 2,65 milh\xF5es de m\xB3 de esgoto bruto chegavam \xE0 natureza por ano em Barrinha. A nova ETE reverte esse passivo ambiental hist\xF3rico."
    },
    {
      prompt: "Qual \xE9 a principal bacia hidrogr\xE1fica beneficiada diretamente pela implanta\xE7\xE3o do tratamento de esgoto em Barrinha?",
      options: [
        "Bacia Hidrogr\xE1fica do Rio M\xE9dio Tiet\xEA",
        "Bacia Hidrogr\xE1fica do Rio Mogi-Gua\xE7u",
        "Bacia Hidrogr\xE1fica do Rio Para\xEDba do Sul",
        "Bacia Hidrogr\xE1fica do Rio Paranapanema"
      ],
      correctIndex: 1,
      hint: "Dica: Relacione a localiza\xE7\xE3o de Barrinha ao grande rio paulista que corta a regi\xE3o e inspira o conhecido apelido hist\xF3rico do munic\xEDpio.",
      successNote: "Barrinha integra a Bacia Hidrogr\xE1fica do Rio Mogi-Gua\xE7u (CBH-Mogi). Tratar o esgoto local despolui os c\xF3rregos urbanos e protege a qualidade das \xE1guas desse rio."
    },
    {
      prompt: "Qual \xE9 a meta contratual da Barrinha Saneamento para alcan\xE7ar a universaliza\xE7\xE3o dos servi\xE7os (incluindo o tratamento do esgoto coletado)?",
      options: [
        "At\xE9 o final de 2030, no 4\xBA ano de concess\xE3o",
        "At\xE9 o final de 2033, no 7\xBA ano de concess\xE3o",
        "At\xE9 o final de 2040, no 14\xBA ano de concess\xE3o",
        "At\xE9 o final de 2045, no 19\xBA ano de concess\xE3o"
      ],
      correctIndex: 0,
      hint: "Dica: O contrato de Barrinha foi estruturado para entregar a universaliza\xE7\xE3o antes mesmo do prazo limite definido pela legisla\xE7\xE3o federal.",
      successNote: "A meta contratual prev\xEA a universaliza\xE7\xE3o at\xE9 o final de 2030, antecipando em tr\xEAs anos o prazo nacional do Novo Marco Legal do Saneamento."
    },
    {
      prompt: "Al\xE9m da constru\xE7\xE3o da Esta\xE7\xE3o de Tratamento de Esgoto (ETE), quais outras obras estruturais de esgoto fazem parte do pacote de investimentos da concess\xE3o em Barrinha?",
      options: [
        "Substitui\xE7\xE3o de hidr\xF4metros residenciais e pintura de reservat\xF3rios altos",
        "Instala\xE7\xE3o de fossas s\xE9pticas individuais em pra\xE7as e pr\xE9dios municipais",
        "Redes coletoras, interceptores, elevat\xF3rias e emiss\xE1rios at\xE9 a nova ETE",
        "Canaliza\xE7\xE3o fechada de todos os c\xF3rregos urbanos e galerias de drenagem"
      ],
      correctIndex: 2,
      hint: "Dica: A esta\xE7\xE3o sozinha n\xE3o resolve o problema; \xE9 necess\xE1rio implantar toda a engenharia de transporte que conduz o esgoto dos bairros at\xE9 ela.",
      successNote: "Al\xE9m da ETE, redes coletoras, interceptores, elevat\xF3rias e emiss\xE1rios formam o sistema de transporte que garante que todo o esgoto da cidade chegue ao tratamento."
    },
    {
      prompt: "No Estado de S\xE3o Paulo, qual \xF3rg\xE3o ambiental fiscaliza o licenciamento das ETEs e o padr\xE3o de lan\xE7amento do esgoto tratado nos rios?",
      options: [
        "IBAMA (Instituto Brasileiro do Meio Ambiente)",
        "CETESB (Companhia Ambiental do Estado de S\xE3o Paulo)",
        "ANVISA (Ag\xEAncia Nacional de Vigil\xE2ncia Sanit\xE1ria)",
        "DAEE (Departamento de \xC1guas e Energia El\xE9trica)"
      ],
      correctIndex: 1,
      hint: "Dica: Considere o \xF3rg\xE3o vinculado ao governo paulista respons\xE1vel pelo licenciamento ambiental e pelo controle da polui\xE7\xE3o industrial e sanit\xE1ria.",
      successNote: "Em S\xE3o Paulo, a CETESB licencia as ETEs e fiscaliza os padr\xF5es de lan\xE7amento previstos no Decreto Estadual n\xBA 8.468/76 e na Resolu\xE7\xE3o CONAMA n\xBA 430/2011."
    },
    {
      prompt: "Qual \xE9 a principal resolu\xE7\xE3o federal que define as condi\xE7\xF5es e padr\xF5es de lan\xE7amento de efluentes (esgoto tratado) em corpos d\u2019\xE1gua?",
      options: [
        "Portaria GM/MS n\xBA 888/2021",
        "Resolu\xE7\xE3o ARES-PCJ n\xBA 50/2014",
        "Resolu\xE7\xE3o CONAMA n\xBA 430/2011",
        "Resolu\xE7\xE3o ANA n\xBA 177/2023"
      ],
      correctIndex: 2,
      hint: "Dica: Diferencie a portaria voltada \xE0 \xE1gua pot\xE1vel da norma federal editada pelo conselho nacional de meio ambiente para despejo de efluentes.",
      successNote: "A Resolu\xE7\xE3o CONAMA n\xBA 430/2011 define as condi\xE7\xF5es e os padr\xF5es federais de qualidade que o esgoto tratado deve atender antes de retornar aos corpos d\u2019\xE1gua."
    },
    {
      prompt: "O que estabelece o Novo Marco Legal do Saneamento (Lei n\xBA 14.026/2020) como meta nacional m\xEDnima para esgotamento sanit\xE1rio at\xE9 31 de dezembro de 2033?",
      options: [
        "70% da popula\xE7\xE3o com coleta e 50% com tratamento de esgoto local",
        "80% da popula\xE7\xE3o com coleta e tratamento em cidades de m\xE9dio porte",
        "90% da popula\xE7\xE3o com coleta e tratamento de esgoto (99% \xE1gua)",
        "100% da popula\xE7\xE3o com esgoto tratado apenas nas grandes capitais"
      ],
      correctIndex: 2,
      hint: "Dica: A lei estabeleceu patamares elevados pr\xF3ximos \xE0 cobertura total, exigindo quase toda a popula\xE7\xE3o atendida em \xE1gua e a grande maioria em esgoto.",
      successNote: "O Novo Marco Legal fixa at\xE9 2033 a meta m\xEDnima de 90% da popula\xE7\xE3o com coleta e tratamento de esgoto e 99% com \xE1gua pot\xE1vel, par\xE2metro que Barrinha busca antecipar."
    },
    // Bloco B: Do Imóvel até a ETE e Tratamento Preliminar
    {
      prompt: "Qual \xE9 a fun\xE7\xE3o de uma Esta\xE7\xE3o Elevat\xF3ria de Esgoto (EEE) no caminho at\xE9 a ETE?",
      options: [
        "Aplicar dosagem inicial de cloro para eliminar odores antes do tratamento",
        "Bombear o esgoto de pontos baixos para trechos altos, vencendo o relevo",
        "Armazenar o esgoto em tanques fechados durante per\xEDodos de chuva intensa",
        "Separar a \xE1gua pluvial das ruas antes que ela entre na rede coletora local"
      ],
      correctIndex: 1,
      hint: "Dica: Nas ruas, o esgoto escoa naturalmente por gravidade; quando o terreno chega a um fundo de vale, \xE9 preciso energia mec\xE2nica para superar o desn\xEDvel.",
      successNote: "A Esta\xE7\xE3o Elevat\xF3ria usa bombas para recalcar o esgoto dos pontos mais baixos at\xE9 trechos mais altos, garantindo que o fluxo ven\xE7a o relevo e chegue \xE0 ETE."
    },
    {
      prompt: 'O que \xE9 o "Tratamento Preliminar" logo na entrada de uma Esta\xE7\xE3o de Tratamento de Esgoto (ETE)?',
      options: [
        "Inje\xE7\xE3o de bact\xE9rias selecionadas para acelerar a digest\xE3o da carga org\xE2nica",
        "Desinfec\xE7\xE3o qu\xEDmica do efluente para eliminar microrganismos patog\xEAnicos",
        "Remo\xE7\xE3o f\xEDsica de s\xF3lidos grosseiros e areia para proteger bombas e reatores",
        "Desidrata\xE7\xE3o mec\xE2nica do lodo acumulado para reduzir seu volume de descarte"
      ],
      correctIndex: 2,
      hint: "Dica: Pense na primeira barreira f\xEDsica da esta\xE7\xE3o, que protege os equipamentos mec\xE2nicos contra materiais que nunca deveriam entrar na rede.",
      successNote: "O tratamento preliminar atua como escudo f\xEDsico da ETE, barrando lixo grosseiro e areia logo na entrada para evitar entupimentos e danos \xE0s bombas e reatores."
    },
    {
      prompt: "Qual equipamento do tratamento preliminar tem a fun\xE7\xE3o de reter objetos grandes (como sacolas pl\xE1sticas, cotonetes, fraldas e galhos) que chegam com o esgoto bruto?",
      options: [
        "Decantador secund\xE1rio de fluxo laminar cont\xEDnuo",
        "Gradeamento com grades ou peneiras mec\xE2nicas",
        "Soprador de ar de alta press\xE3o para tanques",
        "Filtro r\xE1pido de carv\xE3o ativado granular fino"
      ],
      correctIndex: 1,
      hint: "Dica: Imagine uma barreira f\xEDsica com espa\xE7amento calculado logo na chegada do canal para interceptar res\xEDduos descartados indevidamente no vaso sanit\xE1rio.",
      successNote: "O gradeamento ret\xE9m s\xF3lidos grosseiros como pl\xE1sticos, panos e galhos. Reduzir esse descarte irregular nas casas facilita a opera\xE7\xE3o e evita falhas mec\xE2nicas."
    },
    {
      prompt: 'Logo ap\xF3s o gradeamento, o esgoto passa pelo "Desarenador" (Caixa de Areia). Por que \xE9 essencial remover a areia logo no in\xEDcio?',
      options: [
        "Para reaproveitar o material imediatamente em obras de pavimenta\xE7\xE3o urbana",
        "Porque a areia reage com o esgoto dom\xE9stico e libera gases de odor intenso",
        "Porque a areia \xE9 t\xF3xica e elimina rapidamente as bact\xE9rias do tratamento",
        "Porque a areia desgasta bombas por abras\xE3o e se acumula no fundo dos tanques"
      ],
      correctIndex: 3,
      hint: "Dica: Pense no efeito mec\xE2nico de part\xEDculas minerais pesadas e \xE1speras circulando em alta rota\xE7\xE3o dentro de bombas ou depositando-se em reatores.",
      successNote: "A areia \xE9 altamente abrasiva, acelera o desgaste de rotores e tubula\xE7\xF5es e provoca assoreamento nos reatores, reduzindo o volume \xFAtil dispon\xEDvel para o tratamento."
    },
    {
      prompt: 'Para que serve a "Calha Parshall" instalada na entrada (e/ou sa\xEDda) de uma ETE?',
      options: [
        "Para aquecer o esgoto bruto antes da entrada na etapa biol\xF3gica",
        "Para medir continuamente a vaz\xE3o que entra ou sai da esta\xE7\xE3o",
        "Para separar \xF3leos e gorduras flutuantes por a\xE7\xE3o da gravidade",
        "Para misturar cal virgem ao lodo antes da desidrata\xE7\xE3o mec\xE2nica"
      ],
      correctIndex: 1,
      hint: "Dica: Trata-se de um canal com estreitamento padronizado cuja altura da l\xE2mina d\u2019\xE1gua permite calcular o volume que passa por segundo.",
      successNote: "A Calha Parshall mede continuamente a vaz\xE3o da ETE, permitindo monitorar picos de chuva na rede, ajustar dosagens e calcular a efici\xEAncia real do tratamento."
    },
    {
      prompt: "O que acontece na ETE quando muitas casas ligam a \xE1gua da chuva (calhas e quintais) na rede de esgoto?",
      options: [
        "Ajuda a lavar as tubula\xE7\xF5es e reduz os custos de energia el\xE9trica da esta\xE7\xE3o",
        "Aumenta imediatamente a produ\xE7\xE3o de biog\xE1s nos reatores anaer\xF3bios da planta",
        "Gera sobrecarga hidr\xE1ulica, podendo arrastar a biomassa e reduzir a efici\xEAncia",
        "Mant\xE9m a opera\xE7\xE3o est\xE1vel, pois os tanques suportam qualquer volume de chuva"
      ],
      correctIndex: 2,
      hint: "Dica: Um salto brusco no volume de \xE1gua dilu\xEDda altera a velocidade do fluxo nos tanques e coloca em risco os microrganismos que realizam o tratamento.",
      successNote: "Liga\xE7\xF5es irregulares de \xE1gua pluvial causam sobrecarga hidr\xE1ulica na ETE, diluem o esgoto e podem arrastar as bact\xE9rias \xFAteis dos reatores, comprometendo o efluente."
    },
    {
      prompt: "Qual \xE9 o destino correto do material retido nas grades (lixo) e na caixa de areia da ETE?",
      options: [
        "Devolu\xE7\xE3o controlada ao c\xF3rrego receptor ap\xF3s lavagem com \xE1gua limpa",
        "Acondicionamento em ca\xE7ambas e envio a aterro sanit\xE1rio licenciado",
        "Incinera\xE7\xE3o a c\xE9u aberto em \xE1rea isolada no p\xE1tio da pr\xF3pria esta\xE7\xE3o",
        "Distribui\xE7\xE3o direta como adubo agr\xEDcola sem necessidade de tratamento"
      ],
      correctIndex: 1,
      hint: "Dica: Esse res\xEDduo esteve em contato direto com esgoto bruto contaminado e n\xE3o pode ser queimado, reaproveitado sem controle ou devolvido ao ambiente.",
      successNote: "Por estarem contaminados com esgoto bruto, o lixo das grades e a areia devem ser drenados, acondicionados em ca\xE7ambas e enviados a aterro sanit\xE1rio licenciado."
    },
    // Bloco C: Tratamento Primário e Secundário (Biológico)
    {
      prompt: 'Qual \xE9 o principal objetivo do "Tratamento Prim\xE1rio" em uma ETE?',
      options: [
        "Eliminar v\xEDrus e bact\xE9rias patog\xEAnicas por meio de l\xE2mpadas ultravioleta",
        "Remover s\xF3lidos sediment\xE1veis e materiais flutuantes por decanta\xE7\xE3o f\xEDsica",
        "Injetar oxig\xEAnio puro para acelerar a respira\xE7\xE3o da biomassa nos tanques",
        "Reter sais minerais dissolvidos utilizando membranas de osmose reversa"
      ],
      correctIndex: 1,
      hint: "Dica: Nessa etapa o fluxo fica mais calmo para que a gravidade atue: o que \xE9 mais pesado afunda e o que \xE9 mais leve, como gorduras, sobe \xE0 superf\xEDcie.",
      successNote: "No tratamento prim\xE1rio, a decanta\xE7\xE3o f\xEDsica separa s\xF3lidos sediment\xE1veis (lodo prim\xE1rio) e \xF3leos ou gorduras flutuantes (escuma), aliviando a etapa biol\xF3gica."
    },
    {
      prompt: 'Qual \xE9 a grande estrela do "Tratamento Secund\xE1rio" (Biol\xF3gico) de esgoto?',
      options: [
        "Produtos qu\xEDmicos oxidantes fortes adicionados em alta concentra\xE7\xE3o",
        "Filtros descart\xE1veis de papel prensado trocados a cada turno di\xE1rio",
        "Peneiras rotativas de a\xE7o inoxid\xE1vel com malha de abertura milim\xE9trica",
        "Microrganismos, sobretudo bact\xE9rias, que consomem a mat\xE9ria org\xE2nica"
      ],
      correctIndex: 3,
      hint: "Dica: Essa etapa reproduz de forma acelerada e controlada o mesmo processo vivo de autodepura\xE7\xE3o que ocorre naturalmente nos rios.",
      successNote: "No tratamento secund\xE1rio, col\xF4nias de microrganismos consomem a mat\xE9ria org\xE2nica dissolvida e em suspens\xE3o, removendo a maior parte da carga poluidora."
    },
    {
      prompt: 'Qual \xE9 a diferen\xE7a b\xE1sica entre um processo biol\xF3gico "Aer\xF3bio" e um processo "Anaer\xF3bio"?',
      options: [
        "O aer\xF3bio opera apenas durante o dia e o anaer\xF3bio apenas no per\xEDodo noturno",
        "O aer\xF3bio depende de oxig\xEAnio dissolvido e o anaer\xF3bio ocorre sem oxig\xEAnio",
        "O aer\xF3bio utiliza leitos de areia fina e o anaer\xF3bio usa brita e cascalho",
        "Ambos funcionam do mesmo modo, mudando apenas o formato geom\xE9trico do tanque"
      ],
      correctIndex: 1,
      hint: "Dica: Observe os prefixos das duas palavras para identificar qual processo exige fornecimento de ar e qual dispensa a presen\xE7a desse g\xE1s.",
      successNote: "Processos aer\xF3bios (como Lodos Ativados) precisam de oxig\xEAnio para as bact\xE9rias respirarem, enquanto os anaer\xF3bios (como o UASB) atuam na aus\xEAncia de oxig\xEAnio."
    },
    {
      prompt: "Como funciona o famoso Reator UASB (Reator Anaer\xF3bio de Fluxo Ascendente), muito utilizado em ETEs no Brasil?",
      options: [
        "O esgoto entra pelo topo e cai em cascata sob ventiladores para ganhar oxig\xEAnio",
        "O esgoto entra pelo fundo, sobe pela manta de lodo anaer\xF3bio e separa biog\xE1s",
        "O esgoto passa por resfriamento intenso para congelar e separar os poluentes",
        "O esgoto atravessa camadas descendentes de areia fina e carv\xE3o sem biologia"
      ],
      correctIndex: 1,
      hint: "Dica: O pr\xF3prio nome do reator indica o sentido do escoamento (de baixo para cima) atrav\xE9s de uma camada viva que dispensa aeradores el\xE9tricos.",
      successNote: "No UASB, o fluxo ascendente atravessa a manta de lodo anaer\xF3bio, digerindo a mat\xE9ria org\xE2nica com baixo consumo de energia e separando l\xEDquido, s\xF3lido e biog\xE1s."
    },
    {
      prompt: 'No sistema de "Lodos Ativados" (processo aer\xF3bio), qual \xE9 a fun\xE7\xE3o dos sopradores ou aeradores no tanque de aera\xE7\xE3o?',
      options: [
        "Gerar ru\xEDdo cont\xEDnuo na superf\xEDcie para afastar aves e pequenos animais",
        "Resfriar a massa l\xEDquida nos meses quentes para evitar evapora\xE7\xE3o excessiva",
        "Fornecer oxig\xEAnio \xE0s bact\xE9rias aer\xF3bias e manter o lodo em suspens\xE3o ativa",
        "Secar o lodo acumulado no fundo do tanque antes do envio ao aterro sanit\xE1rio"
      ],
      correctIndex: 2,
      hint: "Dica: Al\xE9m de permitir a respira\xE7\xE3o dos microrganismos, a agita\xE7\xE3o impede que os flocos biol\xF3gicos afundem antes da hora e percam contato com o esgoto.",
      successNote: "Aeradores e sopradores garantem oxig\xEAnio dissolvido para as bact\xE9rias aer\xF3bias e mant\xEAm os flocos misturados ao esgoto, assegurando alta efici\xEAncia biol\xF3gica."
    },
    {
      prompt: 'Em um sistema de Lodos Ativados, para que serve o "Decantador Secund\xE1rio" logo ap\xF3s o tanque de aera\xE7\xE3o?',
      options: [
        "Misturar cloro concentrado ao esgoto bruto antes da chegada aos reatores",
        "Reter pl\xE1sticos, panos e outros res\xEDduos s\xF3lidos de grande dimens\xE3o f\xEDsica",
        "Medir a temperatura e a vaz\xE3o do esgoto que entra na esta\xE7\xE3o elevat\xF3ria",
        "Separar os flocos de lodo biol\xF3gico da \xE1gua tratada para clarificar a sa\xEDda"
      ],
      correctIndex: 3,
      hint: "Dica: Depois que as bact\xE9rias consomem a sujeira, \xE9 preciso deix\xE1-las afundar em um tanque calmo para que a \xE1gua limpa transborde e parte da biomassa retorne.",
      successNote: "O decantador secund\xE1rio separa o lodo biol\xF3gico do efluente clarificado e permite recircular parte dessa biomassa viva de volta ao tanque de aera\xE7\xE3o."
    },
    {
      prompt: 'O que \xE9 o par\xE2metro "DBO" (Demanda Bioqu\xEDmica de Oxig\xEAnio), o indicador mais famoso para medir a efici\xEAncia de uma ETE?',
      options: [
        "A dose de cloro residual necess\xE1ria para desinfetar o efluente na sa\xEDda",
        "O oxig\xEAnio consumido por bact\xE9rias para decompor a mat\xE9ria org\xE2nica presente",
        "A velocidade m\xE9dia de escoamento da \xE1gua no corpo receptor ap\xF3s a esta\xE7\xE3o",
        "O peso total de lodo desidratado recolhido nas ca\xE7ambas durante uma semana"
      ],
      correctIndex: 1,
      hint: "Dica: Quanto maior a carga de polui\xE7\xE3o org\xE2nica despejada em um rio, mais oxig\xEAnio ser\xE1 retirado da \xE1gua pelos microrganismos, amea\xE7ando os peixes.",
      successNote: "A DBO mede a carga org\xE2nica biodegrad\xE1vel pelo consumo de oxig\xEAnio; quanto menor seu valor na sa\xEDda da ETE, mais seguro e limpo est\xE1 o efluente lan\xE7ado."
    },
    {
      prompt: "De acordo com a legisla\xE7\xE3o ambiental (como o Decreto Estadual n\xBA 8.468/76 em SP e a CONAMA 430), qual \xE9 o n\xEDvel t\xEDpico de remo\xE7\xE3o de DBO exigido para o lan\xE7amento de esgoto tratado?",
      options: [
        "M\xEDnimo de 15% pela norma federal e 25% na legisla\xE7\xE3o ambiental de S\xE3o Paulo",
        "M\xEDnimo de 35% pela norma federal, sem exig\xEAncia adicional no estado paulista",
        "M\xEDnimo de 60% pela norma federal e 80% (ou at\xE9 60 mg/L) como regra em SP",
        "N\xE3o h\xE1 percentual m\xEDnimo obrigat\xF3rio, apenas controle visual da cor da \xE1gua"
      ],
      correctIndex: 2,
      hint: "Dica: A norma federal exige retirar bem mais da metade da carga org\xE2nica, e o regulamento paulista costuma impor um patamar ainda mais rigoroso.",
      successNote: "A CONAMA 430 exige no m\xEDnimo 60% de remo\xE7\xE3o de DBO, enquanto em S\xE3o Paulo (Decreto 8.468/76) a regra geral da CETESB exige ao menos 80% ou DBO final at\xE9 60 mg/L."
    },
    {
      prompt: 'O que \xE9 o "Biog\xE1s" gerado nos reatores anaer\xF3bios (como o UASB) de uma ETE?',
      options: [
        "Vapor d\u2019\xE1gua aquecido que se desprende dos tanques nos dias de sol forte",
        "Mistura gasosa rica em metano e CO\u2082 que deve ser queimada ou aproveitada",
        "G\xE1s cloro liberado naturalmente durante a etapa de gradeamento preliminar",
        "Oxig\xEAnio puro produzido pela fotoss\xEDntese de algas no fundo dos reatores"
      ],
      correctIndex: 1,
      hint: "Dica: A digest\xE3o sem oxig\xEAnio gera um g\xE1s inflam\xE1vel e potente para o efeito estufa, que n\xE3o deve ser liberado livremente na atmosfera.",
      successNote: "O biog\xE1s \xE9 composto principalmente por metano e g\xE1s carb\xF4nico. Queim\xE1-lo em flare ou aproveit\xE1-lo como energia garante seguran\xE7a operacional e reduz emiss\xF5es clim\xE1ticas."
    },
    {
      prompt: 'Por que o controle de "odores" (como o g\xE1s sulf\xEDdrico \u2014 H\u2082S, com cheiro de ovo podre) \xE9 uma prioridade operacional e social em uma ETE?',
      options: [
        "Apenas para melhorar a experi\xEAncia de grupos escolares em visitas guiadas",
        "Porque o g\xE1s sulf\xEDdrico solidifica rapidamente e entope as redes coletoras",
        "Porque o g\xE1s sulf\xEDdrico reage com o esgoto e impede a forma\xE7\xE3o de biog\xE1s",
        "Porque o H\u2082S \xE9 t\xF3xico, corr\xF3i equipamentos e gera desconforto \xE0 vizinhan\xE7a"
      ],
      correctIndex: 3,
      hint: "Dica: Al\xE9m de incomodar quem mora perto da esta\xE7\xE3o, esse g\xE1s afeta a sa\xFAde dos operadores e ataca estruturas met\xE1licas e de concreto.",
      successNote: "Controlar o H\u2082S por meio de boa opera\xE7\xE3o, limpeza do preliminar e lavadores ou biofiltros protege a sa\xFAde da equipe, evita corros\xE3o e preserva a boa vizinhan\xE7a."
    },
    // Bloco D: Tratamento Terciário, Desinfecção e Água de Reúso
    {
      prompt: 'Qual \xE9 o objetivo do "Tratamento Terci\xE1rio" (ou Polimento) em uma Esta\xE7\xE3o de Tratamento de Esgoto?',
      options: [
        "Reter pedras, galhos e pl\xE1sticos grandes logo na chegada do esgoto bruto",
        "Remover poluentes residuais como nutrientes, pat\xF3genos e s\xF3lidos finos",
        "Bombear o esgoto bruto de bairros baixos at\xE9 o coletor tronco principal",
        "Secar o lodo adensado ao sol em leitos abertos antes do transporte final"
      ],
      correctIndex: 1,
      hint: "Dica: Pense no acabamento avan\xE7ado aplicado ap\xF3s a etapa biol\xF3gica, especialmente \xFAtil para rios sens\xEDveis ou produ\xE7\xE3o de \xE1gua reaproveitada.",
      successNote: "O tratamento terci\xE1rio realiza o polimento final, removendo nitrog\xEAnio, f\xF3sforo, s\xF3lidos muito finos e pat\xF3genos que passam pelo tratamento secund\xE1rio."
    },
    {
      prompt: 'Por que o excesso de nutrientes (como Nitrog\xEAnio e F\xF3sforo) no esgoto lan\xE7ado em rios e represas pode causar o fen\xF4meno da "Eutrofiza\xE7\xE3o"?',
      options: [
        "Porque resfria bruscamente a superf\xEDcie da \xE1gua e impede a migra\xE7\xE3o de peixes",
        "Porque dissolve rochas e sedimentos do leito, alterando o curso natural do rio",
        "Porque aduba algas em excesso, bloqueando a luz e esgotando o oxig\xEAnio da \xE1gua",
        "Porque eleva a salinidade da \xE1gua doce at\xE9 torn\xE1-la impr\xF3pria para irriga\xE7\xE3o"
      ],
      correctIndex: 2,
      hint: "Dica: Na agricultura esses elementos fazem plantas crescerem; na \xE1gua, o crescimento descontrolado de organismos verdes desencadeia falta de oxig\xEAnio.",
      successNote: "O excesso de nitrog\xEAnio e f\xF3sforo provoca flora\xE7\xE3o exagerada de algas, deixando a \xE1gua esverdeada, bloqueando a luz e reduzindo o oxig\xEAnio vital para os peixes."
    },
    {
      prompt: 'Quais s\xE3o os m\xE9todos mais comuns utilizados na etapa de "Desinfec\xE7\xE3o Final" do esgoto tratado antes do lan\xE7amento ou re\xFAso?',
      options: [
        "Repouso simples em tanque aberto por apenas cinco minutos",
        "Adi\xE7\xE3o controlada de fl\xFAor para neutralizar sais minerais",
        "Clora\xE7\xE3o, radia\xE7\xE3o ultravioleta (UV) ou ozoniza\xE7\xE3o t\xE9cnica",
        "Filtra\xE7\xE3o r\xE1pida em tela de arame para reter coliformes"
      ],
      correctIndex: 2,
      hint: "Dica: Pense em processos qu\xEDmicos oxidantes ou f\xEDsicos por radia\xE7\xE3o capazes de inativar microrganismos patog\xEAnicos antes do retorno ao rio.",
      successNote: "Clora\xE7\xE3o (com controle residual), radia\xE7\xE3o UV e ozoniza\xE7\xE3o reduzem drasticamente coliformes e pat\xF3genos; a UV ainda se destaca por n\xE3o deixar res\xEDduos qu\xEDmicos."
    },
    {
      prompt: 'O que \xE9 a "\xC1gua de Re\xFAso" produzida a partir do esgoto tratado com polimento adequado?',
      options: [
        "\xC1gua pot\xE1vel distribu\xEDda diretamente nas torneiras para consumo humano di\xE1rio",
        "\xC1gua n\xE3o pot\xE1vel recuperada para lavagem de ruas, jardins, ind\xFAstria e ETE",
        "Esgoto bruto apenas peneirado na entrada e desviado para irriga\xE7\xE3o agr\xEDcola",
        "\xC1gua da chuva captada em telhados residenciais sem qualquer etapa de filtro"
      ],
      correctIndex: 1,
      hint: "Dica: Ela n\xE3o substitui a \xE1gua de beber, mas permite poupar \xE1gua tratada em atividades urbanas e industriais menos exigentes.",
      successNote: "A \xE1gua de re\xFAso atende usos n\xE3o pot\xE1veis, como irriga\xE7\xE3o, lavagem de pisos, resfriamento industrial e uso interno na ETE, preservando os mananciais de \xE1gua pot\xE1vel."
    },
    {
      prompt: "O que deve ser feito na sa\xEDda da ETE se o efluente final for desinfetado com cloro antes de ser lan\xE7ado em um c\xF3rrego ou rio?",
      options: [
        "Elevar ainda mais a dosagem para manter efeito sanitizante ao longo do rio",
        "Misturar \xF3leo biodegrad\xE1vel na calha final para neutralizar o odor qu\xEDmico",
        "Restringir o lan\xE7amento do efluente tratado apenas ao per\xEDodo da madrugada",
        "Controlar o cloro residual e desclorar se preciso para proteger a vida no rio"
      ],
      correctIndex: 3,
      hint: "Dica: O mesmo produto que elimina microrganismos indesejados na esta\xE7\xE3o pode se tornar prejudicial aos peixes se chegar em excesso ao corpo d\u2019\xE1gua.",
      successNote: "O excesso de cloro residual \xE9 t\xF3xico para peixes e microrganismos ben\xE9ficos do rio; por isso o monitoramento e a desclora\xE7\xE3o na sa\xEDda s\xE3o essenciais."
    },
    // Bloco E: Gestão de Lodo e Biossólidos
    {
      prompt: 'O que \xE9 o "Lodo" gerado durante o tratamento de esgoto em uma ETE?',
      options: [
        "A \xE1gua j\xE1 clarificada que transborda pela sa\xEDda do decantador final",
        "O res\xEDduo semiss\xF3lido rico em mat\xE9ria org\xE2nica e biomassa dos tanques",
        "O conjunto de pl\xE1sticos e panos retidos nas grades da entrada da ETE",
        "O g\xE1s combust\xEDvel liberado no topo dos reatores anaer\xF3bios fechados"
      ],
      correctIndex: 1,
      hint: "Dica: Limpar a \xE1gua significa transferir e concentrar a polui\xE7\xE3o removida em uma fase pastosa que se acumula no fundo dos decantadores e reatores.",
      successNote: "O lodo re\xFAne a mat\xE9ria org\xE2nica e os microrganismos separados do esgoto durante o tratamento. Por concentrar essa carga, ele tamb\xE9m exige tratamento e destino adequados."
    },
    {
      prompt: 'Qual \xE9 o objetivo da etapa de "Adensamento e Desidrata\xE7\xE3o" do lodo (usando centr\xEDfugas, prensas desaguadoras ou leitos de secagem)?',
      options: [
        "Adicionar \xE1gua limpa ao lodo para facilitar seu bombeamento por longas redes",
        "Aumentar a umidade do material para acelerar sua decomposi\xE7\xE3o no transporte",
        "Retirar \xE1gua do lodo para reduzir volume e peso no transporte e destina\xE7\xE3o",
        "Converter o res\xEDduo org\xE2nico em resina pl\xE1stica para fabricar tubula\xE7\xF5es"
      ],
      correctIndex: 2,
      hint: "Dica: Rec\xE9m-retirado dos tanques, esse material \xE9 composto por mais de 95% de \xE1gua; transportar l\xEDquido em caminh\xF5es encarece muito a opera\xE7\xE3o.",
      successNote: "Adensar e desidratar o lodo com centr\xEDfugas, prensas ou leitos de secagem reduz drasticamente seu volume e peso, diminuindo viagens de caminh\xE3o e custos de destina\xE7\xE3o."
    },
    {
      prompt: "Para que serve o pol\xEDmero (polieletr\xF3lito) dosado no lodo antes de ele entrar na centr\xEDfuga ou na prensa desaguadora?",
      options: [
        "Dar colora\xE7\xE3o azulada ao lodo para facilitar o controle visual di\xE1rio",
        "Aglomerar as part\xEDculas s\xF3lidas do lodo para facilitar a sa\xEDda da \xE1gua",
        "Elevar a temperatura do lodo para esterilizar o interior do equipamento",
        "Reduzir a rota\xE7\xE3o das m\xE1quinas para diminuir o desgaste dos rolamentos"
      ],
      correctIndex: 1,
      hint: "Dica: Sem um agente que una as part\xEDculas muito finas em flocos maiores, a \xE1gua fica presa no meio do lodo e a separa\xE7\xE3o mec\xE2nica perde efici\xEAncia.",
      successNote: "O pol\xEDmero promove a flocula\xE7\xE3o das part\xEDculas s\xF3lidas do lodo, permitindo que a centr\xEDfuga ou prensa remova muito mais \xE1gua e produza uma torta mais seca."
    },
    {
      prompt: 'O que \xE9 um "Bioss\xF3lido" no contexto da sustentabilidade em saneamento?',
      options: [
        "Qualquer res\xEDduo dom\xE9stico org\xE2nico encaminhado diretamente a aterro comum",
        "Uma tubula\xE7\xE3o reciclada usada para conduzir efluentes em redes secund\xE1rias",
        "A areia lavada no desarenador e aproveitada na fabrica\xE7\xE3o de blocos urbanos",
        "Lodo estabilizado e higienizado conforme norma para uso seguro na agricultura"
      ],
      correctIndex: 3,
      hint: "Dica: Pense na economia circular: ap\xF3s tratamento rigoroso que elimina pat\xF3genos e odores, o que era res\xEDduo vira insumo rico em nutrientes para o solo.",
      successNote: "O bioss\xF3lido \xE9 o lodo tratado segundo a Resolu\xE7\xE3o CONAMA n\xBA 498/2020, seguro para atuar como condicionador de solo agr\xEDcola, fechando o ciclo sustent\xE1vel."
    },
    {
      prompt: 'Para onde deve ser enviada a \xE1gua drenada ("sobrenadante" ou "centrado") que sai do processo de desidrata\xE7\xE3o do lodo na ETE?',
      options: [
        "Diretamente para o rio receptor, pois j\xE1 passou pelos decantadores",
        "De volta ao in\xEDcio da ETE para passar novamente pelo tratamento todo",
        "Para a rede de \xE1gua pot\xE1vel ap\xF3s uma filtra\xE7\xE3o simples em peneira",
        "Para a galeria p\xFAblica de \xE1gua pluvial da rua mais pr\xF3xima da ETE"
      ],
      correctIndex: 1,
      hint: "Dica: O l\xEDquido espremido do lodo ainda carrega alta concentra\xE7\xE3o de mat\xE9ria org\xE2nica e s\xF3lidos, n\xE3o podendo sair da esta\xE7\xE3o sem novo tratamento.",
      successNote: "O sobrenadante ou centrado possui elevada carga poluidora; por isso \xE9 sempre recirculado para a cabe\xE7a da ETE, passando por todas as etapas de tratamento."
    },
    // Bloco F: Monitoramento Laboratorial e Controle Operacional
    {
      prompt: 'Qual \xE9 a diferen\xE7a pr\xE1tica entre a an\xE1lise de "DBO" e a an\xE1lise de "DQO" (Demanda Qu\xEDmica de Oxig\xEAnio) no laborat\xF3rio da ETE?',
      options: [
        "Ambas usam o mesmo m\xE9todo anal\xEDtico e entregam o resultado no mesmo instante",
        "A DBO leva 5 dias (biol\xF3gica), enquanto a DQO sai em horas (oxida\xE7\xE3o qu\xEDmica)",
        "A DQO aplica-se somente \xE0 \xE1gua pot\xE1vel, enquanto a DBO mede apenas efluentes",
        "A DBO quantifica apenas areia e \xF3leos, enquanto a DQO mede o pH do esgoto"
      ],
      correctIndex: 1,
      hint: "Dica: Compare o tempo que bact\xE9rias levam para degradar a polui\xE7\xE3o em incubadora com a rapidez de uma rea\xE7\xE3o qu\xEDmica controlada em laborat\xF3rio.",
      successNote: "Enquanto a DBO leva 5 dias para simular o processo biol\xF3gico, a DQO fornece resultado em poucas horas, permitindo ao operador agir r\xE1pido diante de sobrecargas."
    },
    {
      prompt: 'Para que serve o teste de "Cone de Imhoff" (S\xF3lidos Sediment\xE1veis) feito rotineiramente na ETE?',
      options: [
        "Medir a acidez e a alcalinidade do esgoto bruto que chega \xE0 elevat\xF3ria",
        "Calcular a velocidade do vento sobre os tanques abertos da esta\xE7\xE3o",
        "Avaliar em 1 hora o volume de s\xF3lidos que afundam por a\xE7\xE3o da gravidade",
        "Detectar a concentra\xE7\xE3o de g\xE1s metano na sa\xEDda dos reatores anaer\xF3bios"
      ],
      correctIndex: 2,
      hint: "Dica: Trata-se de um recipiente c\xF4nico e graduado onde a amostra fica em repouso para observar visualmente o material que se deposita no fundo.",
      successNote: "O Cone de Imhoff mede os s\xF3lidos sediment\xE1veis em 1 hora de repouso, verificando o desempenho dos decantadores e o atendimento ao limite legal de 1 mL/L."
    },
    {
      prompt: 'Por que monitorar o "pH" do esgoto que entra na ETE \xE9 t\xE3o importante para os reatores biol\xF3gicos?',
      options: [
        "Porque o pH altera a cor das paredes de concreto e dificulta inspe\xE7\xF5es visuais",
        "Porque o pH define diretamente a velocidade de rota\xE7\xE3o das bombas de recalque",
        "Porque as bact\xE9rias da ETE s\xE3o sens\xEDveis e pH extremo pode matar a biomassa",
        "Porque os microrganismos do tratamento biol\xF3gico exigem pH pr\xF3ximo de 1,0"
      ],
      correctIndex: 2,
      hint: "Dica: Os reatores abrigam seres vivos adaptados a um meio pr\xF3ximo da neutralidade; despejos muito \xE1cidos ou alcalinos comprometem sua sobreviv\xEAncia.",
      successNote: "As bact\xE9rias da ETE operam melhor entre pH 6,5 e 8,0. Desvios bruscos, comuns em despejos irregulares, podem intoxicar a biomassa e derrubar a efici\xEAncia."
    },
    {
      prompt: 'O que \xE9 o "Oxig\xEAnio Dissolvido (OD)" monitorado nos tanques de aera\xE7\xE3o (processos aer\xF3bios) e no rio receptor?',
      options: [
        "A camada de espuma superficial formada pela agita\xE7\xE3o cont\xEDnua dos aeradores",
        "A concentra\xE7\xE3o de oxig\xEAnio na \xE1gua para bact\xE9rias aer\xF3bias e vida aqu\xE1tica",
        "O percentual de g\xE1s metano misturado ao biog\xE1s na c\xFApula dos reatores UASB",
        "A press\xE3o atmosf\xE9rica medida diariamente na \xE1rea externa da esta\xE7\xE3o local"
      ],
      correctIndex: 1,
      hint: "Dica: Trata-se do g\xE1s essencial presente no meio l\xEDquido que sustenta tanto a respira\xE7\xE3o dos microrganismos nos tanques aer\xF3bios quanto a dos peixes.",
      successNote: "Manter o OD na faixa ideal (cerca de 1,5 a 2,5 mg/L na aera\xE7\xE3o) garante respira\xE7\xE3o adequada \xE0s bact\xE9rias sem desperdi\xE7ar energia, al\xE9m de indicar sa\xFAde no rio."
    },
    {
      prompt: 'O que significa "efluente n\xE3o dom\xE9stico" (como o de ind\xFAstrias, oficinas mec\xE2nicas ou abatedouros) e qual cuidado a concession\xE1ria deve ter com ele?',
      options: [
        "\xC9 id\xEAntico ao esgoto residencial, dispensando qualquer controle diferenciado",
        "\xC9 apenas a \xE1gua de chuva coletada nos telhados de com\xE9rcios e galp\xF5es locais",
        "\xC9 esgoto produtivo com \xF3leos, t\xF3xicos ou alta carga, exigindo pr\xE9-tratamento",
        "\xC9 um tipo de despejo proibido por lei em qualquer munic\xEDpio do territ\xF3rio"
      ],
      correctIndex: 2,
      hint: "Dica: Atividades produtivas geram subst\xE2ncias que n\xE3o existem em casas comuns e que podem danificar a rede ou envenenar a biologia da esta\xE7\xE3o.",
      successNote: "Efluentes industriais e comerciais podem conter \xF3leos, metais pesados ou t\xF3xicos; por isso exigem pr\xE9-tratamento na origem antes do lan\xE7amento na rede p\xFAblica."
    },
    // Bloco G: Segurança do Trabalho (NR-33, Riscos Biológicos e Operação)
    {
      prompt: 'Por que os po\xE7os de visita (PVs), po\xE7os de suc\xE7\xE3o de elevat\xF3rias e interiores de reatores da ETE s\xE3o classificados como "Espa\xE7os Confinados" (regidos pela NR-33)?',
      options: [
        "Porque ficam afastados da \xE1rea urbana e exigem deslocamento de longa dura\xE7\xE3o",
        "Porque t\xEAm acesso restrito, n\xE3o s\xE3o para ocupa\xE7\xE3o cont\xEDnua e acumulam gases",
        "Apenas porque apresentam pouca ilumina\xE7\xE3o natural durante o trabalho noturno",
        "Porque possuem umidade elevada e exigem uso obrigat\xF3rio de botas de borracha"
      ],
      correctIndex: 1,
      hint: "Dica: Avalie o conjunto de fatores de risco desses locais: entrada e sa\xEDda limitadas, ventila\xE7\xE3o deficiente e poss\xEDvel atmosfera t\xF3xica, inflam\xE1vel ou sem oxig\xEAnio.",
      successNote: "Espa\xE7os confinados exigem cumprimento rigoroso da NR-33: equipe treinada, Permiss\xE3o de Entrada e Trabalho (PET), detector multig\xE1s, ventila\xE7\xE3o e vigia externo."
    },
    {
      prompt: "Qual \xE9 o grande perigo do g\xE1s sulf\xEDdrico (H\u2082S) presente em elevat\xF3rias e redes de esgoto em altas concentra\xE7\xF5es?",
      options: [
        "Provoca apenas irrita\xE7\xE3o leve nos olhos e espirros passageiros sem gravidade",
        "Altera a colora\xE7\xE3o da pele ao contato, mas n\xE3o oferece risco respirat\xF3rio",
        "\xC9 altamente t\xF3xico e paralisa o olfato, fazendo o cheiro sumir no pior risco",
        "S\xF3 representa perigo real em \xE1reas abertas sob forte incid\xEAncia de luz solar"
      ],
      correctIndex: 2,
      hint: "Dica: Al\xE9m de letal, esse g\xE1s engana os sentidos humanos justamente quando atinge n\xEDveis cr\xEDticos, tornando perigoso confiar apenas no pr\xF3prio nariz.",
      successNote: "Em altas concentra\xE7\xF5es, o H\u2082S paralisa o olfato e pode ser fatal em segundos. Por isso o uso cont\xEDnuo de detector de gases calibrado \xE9 regra inegoci\xE1vel."
    },
    {
      prompt: "Quais s\xE3o os principais cuidados de higiene e sa\xFAde ocupacional (riscos biol\xF3gicos) para quem trabalha diariamente em uma ETE?",
      options: [
        "Usar cal\xE7ados abertos e dispensar luvas imperme\xE1veis para ganhar mais agilidade",
        "Manter o mesmo uniforme de campo no refeit\xF3rio para economizar tempo no turno",
        "Higienizar as m\xE3os apenas ao final da semana, ap\xF3s a limpeza geral dos tanques",
        "Usar EPIs completos, manter vacinas em dia e higienizar-se antes das refei\xE7\xF5es"
      ],
      correctIndex: 3,
      hint: "Dica: O contato com esgoto bruto exp\xF5e a equipe a bact\xE9rias, v\xEDrus e parasitas, exigindo barreiras f\xEDsicas, imuniza\xE7\xE3o preventiva e rotina r\xEDgida de limpeza.",
      successNote: "EPIs imperme\xE1veis, vacina\xE7\xE3o atualizada (como Hepatite B e T\xE9tano) e higieniza\xE7\xE3o antes de comer ou ir para casa protegem o operador e sua fam\xEDlia."
    },
    {
      prompt: "Qual \xE9 o risco de fumar ou usar equipamentos que geram fa\xEDscas pr\xF3ximo a reatores anaer\xF3bios (UASB), tubula\xE7\xF5es de biog\xE1s ou elevat\xF3rias fechadas?",
      options: [
        "Nenhum risco relevante, pois a umidade do esgoto impede qualquer igni\xE7\xE3o",
        "Risco grave de inc\xEAndio e explos\xE3o devido ao metano (CH\u2084) e ao g\xE1s H\u2082S",
        "Apenas risco de contaminar o ch\xE3o do p\xE1tio com cinzas e restos de cigarro",
        "Benef\xEDcio operacional, pois o calor das fa\xEDscas acelera a digest\xE3o no reator"
      ],
      correctIndex: 1,
      hint: "Dica: Ambientes que geram ou acumulam gases da decomposi\xE7\xE3o anaer\xF3bia podem formar atmosferas inflam\xE1veis em contato com o ar.",
      successNote: "O metano e o H\u2082S formam atmosferas explosivas em \xE1reas classificadas da ETE; por isso chamas, cigarros e ferramentas com risco de fa\xEDsca s\xE3o estritamente proibidos."
    },
    {
      prompt: "Ao redor de tanques abertos (como decantadores, lagoas e tanques de aera\xE7\xE3o) em uma ETE, qual equipamento de prote\xE7\xE3o coletiva (EPC) \xE9 indispens\xE1vel?",
      options: [
        "Apenas uma fita zebrada amarrada em estacas m\xF3veis nas bordas dos tanques",
        "Somente avisos verbais no in\xEDcio do turno, dispensando barreiras f\xEDsicas",
        "Guarda-corpos firmes, pisos antiderrapantes, sinaliza\xE7\xE3o e boias salva-vidas",
        "Escadas met\xE1licas soltas apoiadas nas muretas para facilitar o acesso r\xE1pido"
      ],
      correctIndex: 2,
      hint: "Dica: Em tanques aerados, as bolhas de ar reduzem a densidade da \xE1gua e dificultam muito boiar; por isso a preven\xE7\xE3o de quedas e o resgate r\xE1pido s\xE3o vitais.",
      successNote: "Guarda-corpos, pisos antiderrapantes, sinaliza\xE7\xE3o clara e boias salva-vidas acess\xEDveis s\xE3o EPCs essenciais para prevenir quedas e permitir resgate imediato."
    },
    // Bloco H: Educação Ambiental, Sustentabilidade e Impacto em Barrinha
    {
      prompt: "Qual \xE9 o impacto direto na sa\xFAde p\xFAblica de Barrinha quando a cidade passa de 0% para a universaliza\xE7\xE3o do tratamento de esgoto?",
      options: [
        "Nenhum reflexo direto na sa\xFAde, trazendo apenas melhora est\xE9tica nas vias",
        "Aumento na procura por medicamentos devido ao uso de cloro nas esta\xE7\xF5es",
        "Queda dr\xE1stica de doen\xE7as de veicula\xE7\xE3o h\xEDdrica e de interna\xE7\xF5es hospitalares",
        "Redu\xE7\xE3o restrita a alergias respirat\xF3rias, sem efeito sobre infec\xE7\xF5es locais"
      ],
      correctIndex: 2,
      hint: "Dica: Tratar o esgoto impede que microrganismos causadores de diarreias, verminoses e hepatite contaminem a \xE1gua e o ambiente urbano.",
      successNote: "Universalizar o tratamento reduz drasticamente doen\xE7as de veicula\xE7\xE3o h\xEDdrica (diarreias, verminoses, hepatite A e leptospirose), gerando economia direta na sa\xFAde p\xFAblica."
    },
    {
      prompt: "Qual \xE9 a orienta\xE7\xE3o correta que a equipe da Barrinha Saneamento deve passar \xE0 popula\xE7\xE3o sobre o descarte de \xF3leo de cozinha usado?",
      options: [
        "Despejar no ralo da pia misturado com bastante detergente neutro e \xE1gua",
        "Guardar em garrafas PET e levar a pontos de coleta ou reciclagem adequados",
        "Jogar diretamente no bueiro da rua para escoar junto com a \xE1gua da chuva",
        "Descartar no vaso sanit\xE1rio seguido de \xE1gua fervente para dissolver o \xF3leo"
      ],
      correctIndex: 1,
      hint: "Dica: Mesmo com sab\xE3o ou \xE1gua quente, o \xF3leo volta a se solidificar nas tubula\xE7\xF5es, causando entupimentos graves e contaminando milhares de litros de \xE1gua.",
      successNote: "Armazenar o \xF3leo usado em garrafas PET e destin\xE1-lo \xE0 reciclagem evita entupimentos na rede coletora, protege a ETE e impede a contamina\xE7\xE3o dos mananciais."
    },
    {
      prompt: "Por que medicamentos vencidos, tintas, solventes e produtos qu\xEDmicos dom\xE9sticos n\xE3o devem ser descartados no vaso sanit\xE1rio?",
      options: [
        "Porque sobem pela tubula\xE7\xE3o de retorno e entopem o reservat\xF3rio dos im\xF3veis",
        "Porque alteram apenas o cheiro do banheiro sem afetar a rede p\xFAblica externa",
        "Porque elevam automaticamente a tarifa mensal cobrada na fatura de esgoto",
        "Porque n\xE3o s\xE3o bem removidos na ETE, afetam bact\xE9rias e contaminam os rios"
      ],
      correctIndex: 3,
      hint: "Dica: Subst\xE2ncias qu\xEDmicas sint\xE9ticas e f\xE1rmacos escapam do processo biol\xF3gico convencional e exigem descarte em pontos de log\xEDstica reversa.",
      successNote: "Medicamentos e produtos qu\xEDmicos podem intoxicar a biomassa da ETE e atravessar o tratamento at\xE9 os rios; descarte-os em farm\xE1cias e pontos de coleta."
    },
    {
      prompt: "Como a implanta\xE7\xE3o e opera\xE7\xE3o da ETE de Barrinha se conecta aos Objetivos de Desenvolvimento Sustent\xE1vel (ODS) da ONU?",
      options: [
        "N\xE3o possui v\xEDnculo com a agenda da ONU, pois se trata de uma obra municipal",
        "Atende apenas metas voltadas a grandes ind\xFAstrias e corpora\xE7\xF5es globais",
        "Impulsiona o ODS 6 (saneamento) e apoia sa\xFAde (3), cidades (11) e rios (14)",
        "Relaciona-se exclusivamente a metas de inova\xE7\xE3o espacial e telecomunica\xE7\xF5es"
      ],
      correctIndex: 2,
      hint: "Dica: O saneamento b\xE1sico \xE9 um objetivo central da agenda global da ONU e gera benef\xEDcios diretos para a sa\xFAde humana, o bem-estar urbano e os ecossistemas aqu\xE1ticos.",
      successNote: "A ETE de Barrinha atende diretamente ao ODS 6 (\xC1gua Pot\xE1vel e Saneamento) e contribui para os ODS 3 (Sa\xFAde), 11 (Cidades Sustent\xE1veis) e 14 (Vida na \xC1gua)."
    },
    {
      prompt: "Qual \xE9 o papel fundamental do operador de ETE no dia a dia da Barrinha Saneamento?",
      options: [
        "Apenas controlar o acesso de ve\xEDculos e abrir o port\xE3o principal da unidade",
        "Monitorar processos com seguran\xE7a e garantir efluente dentro dos padr\xF5es",
        "Realizar cobran\xE7as domiciliares e negociar faturas atrasadas dos moradores",
        "Executar obras de pavimenta\xE7\xE3o e constru\xE7\xE3o civil nos bairros do munic\xEDpio"
      ],
      correctIndex: 1,
      hint: "Dica: Pense na responsabilidade t\xE9cnica di\xE1ria de quem acompanha os tanques, os equipamentos e a qualidade da \xE1gua devolvida ao meio ambiente.",
      successNote: "O operador de ETE \xE9 o guardi\xE3o ambiental da opera\xE7\xE3o: monitora processos, opera equipamentos com seguran\xE7a e assegura que o efluente retorne limpo ao Rio Mogi-Gua\xE7u."
    }
  ];

  // src/data/questions/redes.ts
  var REDES_QUESTIONS = [
    // Bloco A: Combate às Perdas de Água e Vazamentos (Realidade de Barrinha)
    {
      prompt: 'No diagn\xF3stico hist\xF3rico de Barrinha (SINISA), o \xEDndice de perdas de \xE1gua na distribui\xE7\xE3o chegou a 69,1%. Na pr\xE1tica, o que s\xE3o "Perdas Reais" (ou F\xEDsicas)?',
      options: [
        "Faturas emitidas que deixaram de ser pagas pelos clientes dentro do prazo",
        "\xC1gua tratada que escapa por trincas em redes, ramais ou reservat\xF3rios",
        "Diferen\xE7as de medi\xE7\xE3o geradas por hidr\xF4metros antigos ou subdimensionados",
        "Volume consumido por im\xF3veis conectados sem autoriza\xE7\xE3o \xE0 rede p\xFAblica"
      ],
      correctIndex: 1,
      hint: "Dica: Diferencie o desperd\xEDcio que escoa no subsolo antes de chegar ao im\xF3vel das falhas comerciais, fraudes ou erros de leitura.",
      successNote: "Perdas Reais correspondem \xE0 \xE1gua tratada perdida fisicamente em vazamentos de redes, ramais e reservat\xF3rios, antes de alcan\xE7ar o consumidor."
    },
    {
      prompt: 'Por que os "vazamentos n\xE3o vis\xEDveis" (subterr\xE2neos) s\xE3o considerados os maiores vil\xF5es do alto \xEDndice de perdas em cidades com redes antigas?',
      options: [
        "Porque s\xF3 ocorrem em trechos rec\xE9m-instalados onde a press\xE3o \xE9 muito baixa",
        "Porque produzem ru\xEDdos intensos durante o dia e interrompem o fornecimento",
        "Porque a \xE1gua infiltra no solo ou galerias sem aflorar, vazando por meses",
        "Porque desaparecem sozinhos no per\xEDodo chuvoso e impedem o registro na OS"
      ],
      correctIndex: 2,
      hint: "Dica: Pense na diferen\xE7a entre um rompimento que jorra no meio da rua e outro que permanece escondido sob o pavimento sem ningu\xE9m notar.",
      successNote: "Sem aflorar na superf\xEDcie, vazamentos subterr\xE2neos drenam grandes volumes continuamente por meses e exigem busca ativa t\xE9cnica para serem encontrados."
    },
    {
      prompt: "Qual \xE9 a t\xE9cnica mais famosa usada pelas equipes de ca\xE7a-vazamentos para localizar vazamentos subterr\xE2neos invis\xEDveis sob o asfalto?",
      options: [
        "Escava\xE7\xE3o explorat\xF3ria ao longo de toda a quadra para inspe\xE7\xE3o visual direta",
        "Aplica\xE7\xE3o de corante aliment\xEDcio nos reservat\xF3rios para marcar o pavimento",
        "Varredura com detector met\xE1lico comum para identificar conex\xF5es desgastadas",
        "Pesquisa ac\xFAstica com aparelho que capta o som da \xE1gua escapando sob press\xE3o"
      ],
      correctIndex: 3,
      hint: "Dica: O m\xE9todo funciona como um estetosc\xF3pio voltado ao solo, sendo mais eficaz na madrugada, quando o ru\xEDdo urbano diminui.",
      successNote: "O geofonamento (pesquisa ac\xFAstica) amplifica a vibra\xE7\xE3o da \xE1gua sob press\xE3o no subsolo, permitindo localizar o ponto exato sem quebrar a rua inteira."
    },
    {
      prompt: "Qual \xE9 o impacto direto de reduzir o tempo de resposta entre o aviso de um vazamento na rua e o conserto pela equipe de Manuten\xE7\xE3o de Redes?",
      options: [
        "Economiza \xE1gua tratada, preserva o asfalto e evita desabastecimento local",
        "Aumenta a demanda de energia el\xE9trica nas bombas dos po\xE7os do munic\xEDpio",
        "Dispensa a necessidade de atualizar o cadastro t\xE9cnico ap\xF3s o fechamento",
        "Reduz o volume perdido apenas em adutoras, sem efeito nos ramais prediais"
      ],
      correctIndex: 0,
      hint: "Dica: Considere o que se ganha em volume preservado, integridade do pavimento e continuidade do servi\xE7o quando o reparo \xE9 \xE1gil.",
      successNote: "Cada hora a menos de vazamento poupa milhares de litros j\xE1 tratados, evita buracos no asfalto e mant\xE9m o abastecimento est\xE1vel na vizinhan\xE7a."
    },
    {
      prompt: 'Em redes de distribui\xE7\xE3o muito antigas, por que muitas vezes a substitui\xE7\xE3o completa de um trecho de rede ou de ramais \xE9 mais inteligente do que apenas colocar "luvas" (remendos) repetidas vezes?',
      options: [
        "Porque a legisla\xE7\xE3o municipal pro\xEDbe mais de dois reparos na mesma quadra",
        "Porque tubos degradados rompem ao lado do reparo, gerando retrabalho",
        "Porque as luvas met\xE1licas impedem a passagem de \xE1gua ap\xF3s alguns meses de uso",
        "Porque a troca total dispensa o fechamento de registros durante a interven\xE7\xE3o"
      ],
      correctIndex: 1,
      hint: "Dica: Pense na resist\xEAncia de uma tubula\xE7\xE3o ressecada ou corro\xEDda quando recebe press\xE3o novamente logo depois de um conserto pontual.",
      successNote: "Trocar trechos cr\xEDticos elimina rompimentos recorrentes em tubos fatigados, reduz custos operacionais e direciona melhor o investimento da concess\xE3o."
    },
    {
      prompt: 'Qual \xE9 a diferen\xE7a entre a "Rede de Distribui\xE7\xE3o" e o "Ramal Predial" de \xE1gua?',
      options: [
        "A rede abastece apenas ind\xFAstrias; o ramal atende somente im\xF3veis comerciais",
        "A rede passa dentro do lote do im\xF3vel; o ramal percorre o eixo central da rua",
        "A rede leva \xE1gua pela via p\xFAblica; o ramal liga essa rede ao hidr\xF4metro",
        "A rede conduz esgoto sanit\xE1rio; o ramal conduz \xE1gua pot\xE1vel at\xE9 as casas"
      ],
      correctIndex: 2,
      hint: "Dica: Observe o trajeto da \xE1gua desde a tubula\xE7\xE3o principal sob a rua at\xE9 o ponto de medi\xE7\xE3o na entrada de cada resid\xEAncia.",
      successNote: "A rede de distribui\xE7\xE3o percorre a via p\xFAblica atendendo o bairro, enquanto o ramal predial faz a deriva\xE7\xE3o individual at\xE9 o hidr\xF4metro do im\xF3vel."
    },
    {
      prompt: "Quando ocorre um rompimento grande em uma rua, por que a equipe precisa fechar os registros de manobra daquele setor antes de escavar e reparar?",
      options: [
        "Para testar a rosca das v\xE1lvulas e verificar se h\xE1 oxida\xE7\xE3o no volante",
        "Para elevar a press\xE3o no ponto rompido e expulsar a lama acumulada na vala",
        "Para desligar automaticamente os po\xE7os profundos e economizar energia",
        "Para isolar s\xF3 o trecho afetado, estancar a perda e poupar outros bairros"
      ],
      correctIndex: 3,
      hint: "Dica: Pense em como uma manobra cir\xFArgica protege a equipe durante o reparo e limita o n\xFAmero de moradores sem \xE1gua.",
      successNote: "Fechar os registros corretos isola apenas o setor afetado, interrompe o desperd\xEDcio na vala e evita desabastecer bairros inteiros sem necessidade."
    },
    // Bloco B: Controle de Pressão, Setorização e Acessórios de Rede
    {
      prompt: "Qual \xE9 a fun\xE7\xE3o de uma V\xE1lvula Redutora de Press\xE3o (VRP) instalada em bairros mais baixos da cidade?",
      options: [
        "Controlar o excesso de press\xE3o na rede, evitando rompimentos e vazamentos",
        "Interromper totalmente o fornecimento de \xE1gua nas madrugadas de baixo uso",
        "Reter areia e s\xF3lidos finos antes de a \xE1gua entrar nos ramais dos im\xF3veis",
        "Acelerar o escoamento da \xE1gua para encher reservat\xF3rios em bairros altos"
      ],
      correctIndex: 0,
      hint: "Dica: Nas partes mais baixas da cidade, o desn\xEDvel aumenta muito a for\xE7a da \xE1gua sobre os canos e boias residenciais.",
      successNote: "A VRP limita a press\xE3o excessiva nas regi\xF5es mais baixas, reduzindo drasticamente arrebentamentos em redes, vazamentos em ramais e danos a boias."
    },
    {
      prompt: "Segundo a norma t\xE9cnica brasileira (ABNT NBR 12218), qual \xE9 a faixa ideal de press\xE3o din\xE2mica e est\xE1tica recomendada para uma rede p\xFAblica de distribui\xE7\xE3o de \xE1gua?",
      options: [
        "M\xEDnima din\xE2mica de 2 mca e m\xE1xima est\xE1tica de 15 mca em qualquer bairro",
        "M\xEDnima din\xE2mica de 10 mca e m\xE1xima est\xE1tica de 50 mca na rede p\xFAblica",
        "M\xEDnima din\xE2mica de 25 mca e m\xE1xima est\xE1tica de 90 mca nas vias locais",
        "M\xEDnima din\xE2mica de 40 mca e m\xE1xima est\xE1tica de 120 mca nos ramais"
      ],
      correctIndex: 1,
      hint: "Dica: Abaixo do limite inferior a \xE1gua n\xE3o sobe com for\xE7a at\xE9 o reservat\xF3rio; acima do limite superior os tubos sofrem rompimentos frequentes.",
      successNote: "A ABNT NBR 12218 estabelece m\xEDnimo de 10 mca din\xE2micos (garantindo abastecimento adequado) e m\xE1ximo de 50 mca est\xE1ticos (protegendo a tubula\xE7\xE3o)."
    },
    {
      prompt: 'O que \xE9 um "DMC" (Distrito de Medi\xE7\xE3o e Controle) na gest\xE3o moderna de redes de \xE1gua?',
      options: [
        "Um ve\xEDculo equipado com sensores para limpeza preventiva de reservat\xF3rios",
        "Um registro pl\xE1stico instalado na cal\xE7ada para limitar a vaz\xE3o das casas",
        "Um setor isolado com entrada medida para acompanhar consumo e perdas",
        "Um posto de atendimento comercial voltado \xE0 negocia\xE7\xE3o de d\xE9bitos locais"
      ],
      correctIndex: 2,
      hint: "Dica: Dividir a cidade em \xE1reas menores e monitoradas permite descobrir com muito mais rapidez exatamente onde a \xE1gua est\xE1 sumindo.",
      successNote: "Os DMCs setorizam a rede com macromedidores e sensores de press\xE3o, permitindo comparar volume entregue e consumido para localizar perdas rapidamente."
    },
    {
      prompt: 'Para que serve uma "Ventosa" instalada nos pontos mais altos das adutoras e redes de \xE1gua?',
      options: [
        "Para injetar cloro residual extra nos trechos distantes da esta\xE7\xE3o",
        "Para medir a vaz\xE3o di\xE1ria consumida pelos im\xF3veis de todo o setor",
        "Para resfriar a tubula\xE7\xE3o met\xE1lica durante os dias mais quentes do ano",
        "Para expulsar bolsas de ar e admitir ar quando a tubula\xE7\xE3o esvazia"
      ],
      correctIndex: 3,
      hint: "Dica: Nos trechos elevados, gases presos podem formar um tamp\xE3o que trava o fluxo ou criar v\xE1cuo perigoso no esvaziamento.",
      successNote: "A ventosa elimina automaticamente bolsas de ar que bloqueiam o abastecimento e admite ar no esvaziamento, evitando colapso da tubula\xE7\xE3o por v\xE1cuo."
    },
    {
      prompt: 'Qual \xE9 a fun\xE7\xE3o das "Descargas de Rede" (ou registros de expurgo) instaladas nos pontos mais baixos e pontas de rede?',
      options: [
        "Escoar \xE1gua de forma controlada para limpar sedimentos e renovar a rede",
        "Elevar a press\xE3o est\xE1tica nos bairros vizinhos durante hor\xE1rios de pico",
        "Permitir o abastecimento emergencial de caminh\xF5es-pipa sem macromedi\xE7\xE3o",
        "Drenar \xE1gua de chuva acumulada nas sarjetas pr\xF3ximas aos cruzamentos"
      ],
      correctIndex: 0,
      hint: "Dica: Em finais de linha ou ap\xF3s reparos, pode haver ac\xFAmulo de part\xEDculas ou \xE1gua parada com baixo cloro que precisa ser renovada.",
      successNote: "As descargas de rede n\xE3o s\xE3o desperd\xEDcio: removem sedimentos, renovam \xE1gua estagnada em pontas de rede e garantem qualidade pot\xE1vel nas torneiras."
    },
    {
      prompt: "Por que os Hidrantes Urbanos (usados pelo Corpo de Bombeiros no combate a inc\xEAndios) precisam ser mantidos desobstru\xEDdos, sinalizados e testados periodicamente?",
      options: [
        "Para facilitar a lavagem de cal\xE7adas e pra\xE7as p\xFAblicas pela equipe local",
        "Para assegurar acesso r\xE1pido com vaz\xE3o e press\xE3o adequadas em inc\xEAndios",
        "Para servir de ponto fixo de coleta de amostras de esgoto nas avenidas",
        "Para compensar perdas de press\xE3o nos ramais residenciais da vizinhan\xE7a"
      ],
      correctIndex: 1,
      hint: "Dica: Pense na urg\xEAncia de uma ocorr\xEAncia com fogo, quando segundos definem a preserva\xE7\xE3o de vidas e patrim\xF4nios.",
      successNote: "Hidrantes sinalizados, livres e testados garantem resposta imediata do Corpo de Bombeiros com vaz\xE3o e press\xE3o confi\xE1veis em emerg\xEAncias."
    },
    {
      prompt: 'O que \xE9 o "Cadastro T\xE9cnico Georreferenciado" (GIS) das redes de \xE1gua e esgoto?',
      options: [
        "A lista telef\xF4nica interna usada para acionar equipes de plant\xE3o noturno",
        "O controle financeiro de faturas vencidas e parcelamentos por bairro",
        "O mapa digital preciso da infraestrutura enterrada e suas coordenadas",
        "O invent\xE1rio mensal de uniformes, ferramentas manuais e pe\xE7as do estoque"
      ],
      correctIndex: 2,
      hint: "Dica: Imagine saber exatamente o di\xE2metro, o material e a posi\xE7\xE3o de cada tubula\xE7\xE3o, registro e v\xE1lvula antes mesmo de escavar a rua.",
      successNote: "O GIS registra em mapa digital a posi\xE7\xE3o exata, material e di\xE2metro de redes, registros e PVs, agilizando manobras, projetos e reparos."
    },
    // Bloco C: Manutenção de Redes de Esgoto e Desobstrução
    {
      prompt: "Qual \xE9 o equipamento mais utilizado pelas equipes de manuten\xE7\xE3o para desentupir e limpar redes p\xFAblicas de esgoto?",
      options: [
        "Bomba centr\xEDfuga de \xE1gua pot\xE1vel acoplada a mangueira flex\xEDvel simples",
        "Compressor de ar port\xE1til usado para empurrar detritos at\xE9 a esta\xE7\xE3o",
        "Escavadeira hidr\xE1ulica para remover e substituir toda a tubula\xE7\xE3o entupida",
        "Caminh\xE3o combinado com hidrojateamento em alta press\xE3o e suc\xE7\xE3o a v\xE1cuo"
      ],
      correctIndex: 3,
      hint: "Dica: A limpeza eficiente exige duas a\xE7\xF5es em conjunto: romper placas de gordura dentro do cano e retirar os detritos soltos do po\xE7o.",
      successNote: "O caminh\xE3o combinado desobstrui e lava o interior do tubo com jatos de alta press\xE3o enquanto suga o lodo e os res\xEDduos a v\xE1cuo."
    },
    {
      prompt: 'Qual \xE9 a fun\xE7\xE3o dos "Po\xE7os de Visita" (PVs \u2014 aqueles tamp\xF5es redondos de ferro no meio das ruas) na rede de esgoto?',
      options: [
        "Permitir acesso de equipes e equipamentos para inspe\xE7\xE3o e desobstru\xE7\xE3o",
        "Captar \xE1gua de chuva das sarjetas para al\xEDvio das galerias pluviais",
        "Armazenar \xE1gua pot\xE1vel de reserva para manobras r\xE1pidas no quarteir\xE3o",
        "Receber sobras de concreto e terra provenientes de pequenas obras locais"
      ],
      correctIndex: 0,
      hint: "Dica: Eles ficam posicionados em esquinas, mudan\xE7as de dire\xE7\xE3o e trechos regulares justamente para dar entrada t\xE9cnica \xE0 tubula\xE7\xE3o.",
      successNote: "Os Po\xE7os de Visita d\xE3o acesso indispens\xE1vel para inspe\xE7\xE3o, limpeza e desobstru\xE7\xE3o da rede coletora e jamais devem ser soterrados pelo asfalto."
    },
    {
      prompt: "Um morador liga reclamando que o esgoto est\xE1 voltando pelo ralo de casa. Qual \xE9 o ponto exato na cal\xE7ada que ajuda a equipe a descobrir rapidamente se o entupimento \xE9 na rede p\xFAblica ou dentro do im\xF3vel?",
      options: [
        "O registro de gaveta instalado junto ao cavalete do hidr\xF4metro de \xE1gua",
        "A caixa de inspe\xE7\xE3o na cal\xE7ada, verificando se est\xE1 seca ou cheia",
        "O reservat\xF3rio superior do im\xF3vel, medindo o n\xEDvel de boia e a vaz\xE3o",
        "A boca de lobo da esquina, observando se h\xE1 retorno de \xE1gua da chuva"
      ],
      correctIndex: 1,
      hint: "Dica: Existe um ponto de transi\xE7\xE3o no ramal de esgoto fora do lote: se estiver vazio, o bloqueio est\xE1 antes dele; se cheio, est\xE1 adiante.",
      successNote: "Conferir a Caixa de Inspe\xE7\xE3o na cal\xE7ada define na hora a responsabilidade: seca indica obstru\xE7\xE3o interna; cheia aponta problema no ramal ou rede p\xFAblica."
    },
    {
      prompt: "Al\xE9m de gordura solidificada e lixo dom\xE9stico (fraldas, panos, pl\xE1sticos), qual elemento natural causa entupimentos severos e quebras em redes de esgoto antigas?",
      options: [
        "Ventos fortes que deslocam os tamp\xF5es e ressecam o interior das tubula\xE7\xF5es",
        "Incid\xEAncia direta de luz solar que dilata as manilhas enterradas no solo",
        "Ra\xEDzes de \xE1rvores que entram pelas juntas em busca de \xE1gua e nutrientes",
        "Poeira mineral do asfalto que atravessa as paredes \xEDntegras das tubula\xE7\xF5es"
      ],
      correctIndex: 2,
      hint: "Dica: Em redes antigas de manilha ou concreto, organismos vegetais pr\xF3ximos \xE0s cal\xE7adas procuram umidade atrav\xE9s de pequenas frestas.",
      successNote: "Ra\xEDzes infiltradas pelas juntas formam verdadeiras barreiras dentro dos tubos antigos, exigindo corte especializado ou troca do trecho por PVC."
    },
    {
      prompt: 'Para que serve a "V\xEDdeo-Inspe\xE7\xE3o Robotizada" na manuten\xE7\xE3o de redes de esgoto?',
      options: [
        "Para lavar as paredes internas dos tubos usando jatos qu\xEDmicos abrasivos",
        "Para medir a temperatura e o pH do esgoto ao longo de toda a bacia",
        "Para compactar o solo ao redor da tubula\xE7\xE3o sem necessidade de escava\xE7\xE3o",
        "Para filmar o interior do cano e localizar quebras, ra\xEDzes ou fraudes"
      ],
      correctIndex: 3,
      hint: "Dica: Pense em um diagn\xF3stico por imagem dentro da tubula\xE7\xE3o enterrada, evitando abrir valas na tentativa e erro.",
      successNote: "Um rob\xF4 com c\xE2mera percorre o interior da rede e localiza com precis\xE3o trincas, afundamentos, ra\xEDzes e irregularidades, poupando asfalto e tempo."
    },
    {
      prompt: "Quando ocorre um extravasamento de esgoto na rua ou na cal\xE7ada, qual procedimento \xE9 obrigat\xF3rio logo ap\xF3s a desobstru\xE7\xE3o da rede?",
      options: [
        "Lavar e desinfetar a \xE1rea atingida para eliminar riscos \xE0 sa\xFAde e odores",
        "Espalhar areia seca sobre o local e aguardar a chuva completar a limpeza",
        "Apenas sinalizar o ponto com cones at\xE9 que o sol seque toda a superf\xEDcie",
        "Orientar o morador a higienizar a cal\xE7ada utilizando sua pr\xF3pria mangueira"
      ],
      correctIndex: 0,
      hint: "Dica: Desentupir o tubo n\xE3o encerra o risco sanit\xE1rio se res\xEDduos biol\xF3gicos permanecerem expostos onde passam pedestres.",
      successNote: "A lavagem e a desinfec\xE7\xE3o sanit\xE1ria (como hipoclorito ou cal) eliminam pat\xF3genos e mau cheiro, protegendo a sa\xFAde p\xFAblica e a imagem do servi\xE7o."
    },
    // Bloco D: Qualidade Sanitária nos Reparos e Boas Práticas
    {
      prompt: "Durante o reparo de uma tubula\xE7\xE3o de \xE1gua pot\xE1vel dentro de uma vala (buraco na rua) com barro e \xE1gua parada, qual cuidado sanit\xE1rio \xE9 indispens\xE1vel?",
      options: [
        "Fechar o tubo com lama dentro, confiando que a press\xE3o far\xE1 a limpeza",
        "Drenar a vala, limpar as pontas do tubo e desinfetar as pe\xE7as com cloro",
        "Aplicar \xF3leo lubrificante mineral nas juntas para agilizar o encaixe",
        "Manter a tubula\xE7\xE3o aberta durante a noite para secar naturalmente o barro"
      ],
      correctIndex: 1,
      hint: "Dica: Qualquer sujeira da escava\xE7\xE3o que entre no tubo pode contaminar toda a quadra; higiene rigorosa antes de fechar \xE9 vital.",
      successNote: "Esgotar a vala com bomba, higienizar as pontas e desinfetar conex\xF5es com solu\xE7\xE3o clorada impede a contamina\xE7\xE3o da \xE1gua pot\xE1vel distribu\xEDda."
    },
    {
      prompt: "Logo ap\xF3s concluir um conserto na rede de \xE1gua e reabrir o registro, qual procedimento a equipe deve fazer antes de considerar o servi\xE7o totalmente finalizado?",
      options: [
        "Fechar novamente o registro principal por duas horas para testar vaz\xF5es",
        "Retirar temporariamente os hidr\xF4metros da quadra para evitar entupimento",
        "Abrir uma descarga pr\xF3xima para expulsar ar e eventual \xE1gua turva da rede",
        "Solicitar ao comercial a revis\xE3o imediata da tarifa dos im\xF3veis vizinhos"
      ],
      correctIndex: 2,
      hint: "Dica: Depois de um reparo, ar e pequenas part\xEDculas podem ficar retidos no tubo e precisam sair antes de chegarem \xE0s torneiras.",
      successNote: "Fazer o expurgo p\xF3s-reparo elimina bolsas de ar e res\xEDduos acumulados na tubula\xE7\xE3o, garantindo que a \xE1gua chegue l\xEDmpida \xE0s resid\xEAncias."
    },
    {
      prompt: "Em uma rua onde passam tanto a rede de \xE1gua pot\xE1vel quanto a rede de esgoto, qual \xE9 a regra t\xE9cnica b\xE1sica de posicionamento entre elas?",
      options: [
        "As duas redes devem ser assentadas juntas na mesma vala e na mesma altura",
        "A rede de esgoto deve ficar sempre por cima para facilitar desobstru\xE7\xF5es",
        "N\xE3o h\xE1 exig\xEAncia normativa, definindo-se a posi\xE7\xE3o apenas pelo custo local",
        "A rede de \xE1gua deve ficar em cota mais alta e afastada da rede de esgoto"
      ],
      correctIndex: 3,
      hint: "Dica: Pense na a\xE7\xE3o da gravidade caso ocorra um vazamento na tubula\xE7\xE3o de esgoto pr\xF3ximo \xE0 tubula\xE7\xE3o de \xE1gua pot\xE1vel.",
      successNote: "Manter a \xE1gua pot\xE1vel acima e lateralmente afastada do esgoto impede que vazamentos sanit\xE1rios infiltrem e contaminem o abastecimento."
    },
    {
      prompt: 'Por que \xE9 importante que a equipe de Manuten\xE7\xE3o de Redes tire fotos ("antes, durante e depois") e registre os materiais usados na Ordem de Servi\xE7o?',
      options: [
        "Para comprovar a execu\xE7\xE3o, atualizar o GIS, gerir estoque e prestar contas",
        "Para produzir material promocional di\xE1rio para divulga\xE7\xE3o nas redes sociais",
        "Apenas para cumprir exig\xEAncia quando o morador solicita c\xF3pia do processo",
        "Para prolongar o tempo m\xE9dio de atendimento e justificar horas extras"
      ],
      correctIndex: 0,
      hint: "Dica: Pense em rastreabilidade t\xE9cnica, controle de insumos, defesa contra reclama\xE7\xF5es indevidas e transpar\xEAncia regulat\xF3ria.",
      successNote: "Fotos e apontamentos na OS comprovam a qualidade do servi\xE7o, alimentam o cadastro digital, controlam o estoque e embasam auditorias da ARES-PCJ."
    },
    {
      prompt: "Qual \xE9 a postura ideal da equipe de campo ao ser abordada por um morador irritado durante uma obra ou conserto na rua?",
      options: [
        "Responder no mesmo tom e orientar que procure a Prefeitura para reclamar",
        "Agir com calma, explicar o reparo e indicar os canais oficiais da empresa",
        "Ignorar a abordagem e prosseguir o trabalho sem oferecer esclarecimentos",
        "Prometer desconto imediato na fatura do m\xEAs para encerrar a conversa"
      ],
      correctIndex: 1,
      hint: "Dica: A equipe nas ruas representa a concession\xE1ria; serenidade, transpar\xEAncia e respeito costumam desarmar conflitos.",
      successNote: "Atendimento cordial, explica\xE7\xE3o objetiva do servi\xE7o e encaminhamento aos canais oficiais constroem confian\xE7a e evitam promessas indevidas."
    },
    // Bloco E: Segurança em Valas e Sinalização Viária (NR-18)
    {
      prompt: "Segundo a Norma Regulamentadora NR-18, a partir de qual profundidade de escava\xE7\xE3o (vala) \xE9 obrigat\xF3rio instalar escoramento lateral para evitar desmoronamentos sobre os trabalhadores?",
      options: [
        "A partir de 0,50 metro em qualquer tipo de pavimento",
        "A partir de 2,50 metros apenas em solos encharcados",
        "A partir de 1,25 metro de profundidade da escava\xE7\xE3o",
        "A partir de 4,00 metros quando houver tr\xE1fego pesado"
      ],
      correctIndex: 2,
      hint: "Dica: A profundidade exigida pela norma \xE9 menor do que a altura m\xE9dia de uma pessoa adulta, pois mesmo valas aparentemente rasas podem soterrar.",
      successNote: "Pela NR-18, escava\xE7\xF5es com mais de 1,25 m exigem escoramento obrigat\xF3rio (como pranchas ou blindagens) para prevenir soterramentos fatais."
    },
    {
      prompt: "Al\xE9m do escoramento, qual item de seguran\xE7a \xE9 obrigat\xF3rio em valas com profundidade superior a 1,25 metro para garantir a sa\xEDda r\xE1pida da equipe em caso de emerg\xEAncia?",
      options: [
        "Uma corda simples amarrada ao para-choque do caminh\xE3o mais pr\xF3ximo",
        "Apoio manual de dois colegas posicionados na borda superior da vala",
        "Degraus cavados diretamente na pr\xF3pria parede lateral de terra solta",
        "Escadas ou rampas firmes posicionadas pr\xF3ximas aos postos de trabalho"
      ],
      correctIndex: 3,
      hint: "Dica: Em uma emerg\xEAncia dentro da vala, o trabalhador precisa de uma rota de fuga est\xE1vel, imediata e independente de improvisos.",
      successNote: "Escadas ou rampas seguras pr\xF3ximas ao posto de trabalho (ultrapassando a borda) garantem acesso firme e evacua\xE7\xE3o imediata em emerg\xEAncias."
    },
    {
      prompt: "Onde deve ser depositada a terra retirada durante a escava\xE7\xE3o de uma vala na rua?",
      options: [
        "Afastada da borda em dist\xE2ncia segura, evitando sobrecarga nas paredes",
        "Encostada junto \xE0 borda da vala para agilizar o fechamento posterior",
        "Sobre a cal\xE7ada vizinha, apoiada diretamente em cima do hidr\xF4metro",
        "Canalizada para dentro da boca de lobo da esquina durante o reparo"
      ],
      correctIndex: 0,
      hint: "Dica: O peso do material acumulado muito perto da beirada pressiona o talude e pode provocar deslizamentos ou queda de pedras.",
      successNote: "A terra escavada deve ficar a uma dist\xE2ncia m\xEDnima igual \xE0 metade da profundidade da vala, evitando desmoronamentos e queda de material."
    },
    {
      prompt: "Antes de come\xE7ar qualquer reparo ou escava\xE7\xE3o em uma rua movimentada de Barrinha, qual \xE9 a primeira provid\xEAncia obrigat\xF3ria da equipe?",
      options: [
        "Acionar a retroescavadeira para abrir logo o pavimento e agilizar a obra",
        "Isolar e sinalizar a \xE1rea com cones, cavaletes, placas e coletes",
        "Solicitar a um morador local que controle o fluxo de carros manualmente",
        "Posicionar o caminh\xE3o na contram\xE3o sem sinaliza\xE7\xE3o para bloquear a faixa"
      ],
      correctIndex: 1,
      hint: "Dica: Proteger trabalhadores, motoristas, ciclistas e pedestres come\xE7a antes da primeira p\xE1 atingir o solo.",
      successNote: "Isolamento completo, sinaliza\xE7\xE3o vi\xE1ria vis\xEDvel e uso de coletes refletivos s\xE3o obrigat\xF3rios antes de iniciar qualquer interven\xE7\xE3o em via p\xFAblica."
    },
    {
      prompt: "Qual grande perigo oculto a equipe precisa considerar antes de cravar a p\xE1 ou a concha da retroescavadeira no subsolo de uma rua?",
      options: [
        "Compactar excessivamente o solo da cal\xE7ada oposta \xE0 \xE1rea sinalizada",
        "Reduzir a press\xE3o dos reservat\xF3rios elevados em bairros distantes",
        "Atingir cabos de energia, redes de fibra \xF3ptica, telefonia ou g\xE1s",
        "Deslocar os hidrantes instalados no quarteir\xE3o seguinte ao reparo"
      ],
      correctIndex: 2,
      hint: "Dica: O subsolo urbano abriga diversas outras redes essenciais al\xE9m de \xE1gua e esgoto, algumas com risco grave de choque ou explos\xE3o.",
      successNote: "Mapear interfer\xEAncias subterr\xE2neas e escavar com cautela previne choques el\xE9tricos graves, vazamentos de g\xE1s e apag\xF5es de energia ou internet."
    },
    {
      prompt: "Quais Equipamentos de Prote\xE7\xE3o Individual (EPIs) formam o kit b\xE1sico indispens\xE1vel para quem atua na manuten\xE7\xE3o de redes nas ruas?",
      options: [
        "Apenas cal\xE7ado fechado de couro e bon\xE9 simples para prote\xE7\xE3o solar",
        "Somente luvas de l\xE1tex descart\xE1veis e uniforme padr\xE3o de algod\xE3o",
        "Botina sem biqueira, \xF3culos escuros comuns e camiseta de manga curta",
        "Capacete, \xF3culos, luvas, bota de seguran\xE7a, colete e protetores"
      ],
      correctIndex: 3,
      hint: "Dica: Lembre-se de todos os riscos simult\xE2neos na rua: impacto na cabe\xE7a, respingos, ru\xEDdo de m\xE1quinas, tr\xE2nsito e exposi\xE7\xE3o ao sol.",
      successNote: "O kit completo (capacete com jugular, \xF3culos, luvas, bota com biqueira, colete refletivo, protetor auricular e solar) protege contra m\xFAltiplos riscos."
    },
    {
      prompt: "Ao trabalhar pr\xF3ximo a uma retroescavadeira ou caminh\xE3o em manobra na obra, qual \xE9 a regra de ouro de seguran\xE7a?",
      options: [
        "Ficar fora do raio de a\xE7\xE3o da m\xE1quina e em contato visual com o operador",
        "Permanecer atr\xE1s do equipamento na sombra enquanto aguarda a escava\xE7\xE3o",
        "Apoiar ferramentas manuais sobre os pneus para facilitar o alcance na vala",
        "Atravessar rapidamente sob a lan\xE7a elevada para encurtar o deslocamento"
      ],
      correctIndex: 0,
      hint: "Dica: M\xE1quinas pesadas possuem v\xE1rios pontos cegos; se voc\xEA n\xE3o enxerga o operador, ele tamb\xE9m n\xE3o consegue enxergar voc\xEA.",
      successNote: "Respeitar o raio de giro da lan\xE7a e confirmar contato visual com o operador antes de se aproximar previne atropelamentos e prensamentos."
    },
    // Bloco F: Recomposição de Asfalto, Calçadas e Relação com a Cidade
    {
      prompt: "Muitos moradores perguntam por que a equipe que consertou o vazamento n\xE3o coloca o asfalto definitivo na mesma hora. Qual \xE9 a explica\xE7\xE3o t\xE9cnica correta?",
      options: [
        "Porque a responsabilidade pelo asfalto pertence sempre ao dono do im\xF3vel",
        "Porque s\xE3o etapas e equipes distintas, exigindo solo seco e bem compactado",
        "Porque a norma municipal permite pavimenta\xE7\xE3o apenas uma vez por semestre",
        "Porque o asfalto novo s\xF3 adere depois de trinta dias de tr\xE1fego sobre terra"
      ],
      correctIndex: 1,
      hint: "Dica: Pense na diferen\xE7a entre o conserto hidr\xE1ulico e a pavimenta\xE7\xE3o, e no que acontece se o pavimento for aplicado sobre terreno \xFAmido e mole.",
      successNote: "Reparo hidr\xE1ulico e pavimenta\xE7\xE3o usam equipes e materiais distintos; o solo precisa estar compactado e seco para o asfalto n\xE3o afundar depois."
    },
    {
      prompt: "Durante o fechamento (reaterro) de uma vala na rua, por que a terra deve ser compactada em camadas finas usando um compactador (sapo mec\xE2nico)?",
      options: [
        "Para facilitar a retirada futura caso outro vazamento ocorra no local",
        "Para aumentar a infiltra\xE7\xE3o de \xE1gua da chuva abaixo da capa asf\xE1ltica",
        "Para eliminar vazios no solo e evitar que o asfalto afunde ou rache",
        "Para reduzir a profundidade \xFAtil da vala antes de assentar o novo tubo"
      ],
      correctIndex: 2,
      hint: "Dica: Imagine o peso de caminh\xF5es passando diariamente sobre uma vala preenchida apenas com terra fofa jogada de uma s\xF3 vez.",
      successNote: "Compactar o reaterro em camadas finas garante sustenta\xE7\xE3o estrutural ao pavimento, evitando degraus, buracos e retrabalhos dispendiosos."
    },
    {
      prompt: "Quando um reparo de ramal exige quebrar parte da cal\xE7ada de um im\xF3vel, qual \xE9 o compromisso de qualidade da concession\xE1ria?",
      options: [
        "Entregar o trecho apenas com terra batida nivelada junto ao meio-fio",
        "Cobrar na pr\xF3xima fatura o valor do cimento e da m\xE3o de obra aplicados",
        "Interditar o acesso \xE0 garagem do im\xF3vel por trinta dias at\xE9 a cura total",
        "Recompor a cal\xE7ada nivelada, segura e fiel ao padr\xE3o existente no local"
      ],
      correctIndex: 3,
      hint: "Dica: Considere acessibilidade para pedestres, acabamento cuidadoso e respeito ao patrim\xF4nio do morador.",
      successNote: "Recompor a cal\xE7ada com nivelamento seguro e acabamento fiel ao original preserva a acessibilidade e fortalece a confian\xE7a da comunidade."
    },
    {
      prompt: "O que deve ser feito com o entulho (peda\xE7os de asfalto velho, concreto e terra saturada de lama) que sobra ap\xF3s um conserto na rua?",
      options: [
        "Recolher tudo, limpar a via e destinar a \xE1rea licenciada de reciclagem",
        "Espalhar na sarjeta para que as pr\xF3ximas chuvas conduzam os fragmentos",
        "Descartar no terreno baldio mais pr\xF3ximo para reduzir o frete do caminh\xE3o",
        "Empurrar o excesso de lama e brita para dentro da boca de lobo da esquina"
      ],
      correctIndex: 0,
      hint: "Dica: Res\xEDduos abandonados na rua entopem a drenagem pluvial e geram impacto ambiental; a obra s\xF3 termina quando o local fica limpo.",
      successNote: "Recolher o entulho e destin\xE1-lo a local licenciado evita entupimento de galerias pluviais, previne alagamentos e entrega a rua limpa."
    },
    {
      prompt: "Se uma vala de grande porte precisar ficar aberta durante a noite (por exemplo, aguardando pe\xE7a especial ou cura de concreto), qual cuidado \xE9 indispens\xE1vel?",
      options: [
        "Recolher os cones no fim da tarde para evitar furtos durante a madrugada",
        "Refor\xE7ar o isolamento com tapumes, telas e sinaliza\xE7\xE3o luminosa vis\xEDvel",
        "Sinalizar o buraco apenas com galhos de \xE1rvore vis\xEDveis na cal\xE7ada vizinha",
        "Dispensar barreiras f\xEDsicas se a rua tiver ilumina\xE7\xE3o p\xFAblica funcionando"
      ],
      correctIndex: 1,
      hint: "Dica: No escuro, motoristas e pedestres precisam enxergar o obst\xE1culo a grande dist\xE2ncia e encontrar uma barreira f\xEDsica resistente.",
      successNote: "Valas abertas \xE0 noite exigem isolamento refor\xE7ado e sinaliza\xE7\xE3o refletiva ou luminosa bem vis\xEDvel, prevenindo acidentes graves e passivos legais."
    },
    {
      prompt: "Por que a recomposi\xE7\xE3o de pavimento dentro dos prazos estabelecidos \xE9 tamb\xE9m uma quest\xE3o regulat\xF3ria e contratual?",
      options: [
        "Porque a concession\xE1ria comercializa massa asf\xE1ltica para munic\xEDpios vizinhos",
        "Porque a exig\xEAncia de prazo se aplica exclusivamente \xE0s avenidas do centro",
        "Porque a ag\xEAncia reguladora fiscaliza os prazos e pode aplicar penalidades",
        "Porque o contrato prev\xEA dispensa de recomposi\xE7\xE3o em ruas de baixo fluxo"
      ],
      correctIndex: 2,
      hint: "Dica: Al\xE9m do impacto na imagem junto aos moradores, existe um \xF3rg\xE3o fiscalizador que acompanha o cumprimento do Regulamento de Servi\xE7os.",
      successNote: "Cumprir os prazos de recomposi\xE7\xE3o atende \xE0 fiscaliza\xE7\xE3o da ARES-PCJ, evita advert\xEAncias e multas e preserva o bom relacionamento com a cidade."
    },
    // Bloco G: Materiais de Tubulação e Tecnologias
    {
      prompt: "Quais s\xE3o as principais vantagens das tubula\xE7\xF5es de PVC (como o PVC PBA e o PVC Defofo) amplamente usadas nas redes de \xE1gua e esgoto?",
      options: [
        "S\xE3o met\xE1licas, suportam solda el\xE9trica e exigem pintura anual externa",
        "Possuem parede interna \xE1spera que ret\xE9m sedimentos ao longo do percurso",
        "Dispensam qualquer preparo do fundo da vala mesmo em terrenos rochosos",
        "S\xE3o leves, imunes \xE0 corros\xE3o e t\xEAm parede lisa que facilita o escoamento"
      ],
      correctIndex: 3,
      hint: "Dica: Pense na facilidade de manuseio na obra, na aus\xEAncia de ferrugem e no baixo atrito interno para a passagem do fluido.",
      successNote: "Tubos de PVC combinam leveza, resist\xEAncia \xE0 corros\xE3o e superf\xEDcie interna lisa, reduzindo perda de carga na \xE1gua e ac\xFAmulo de gordura no esgoto."
    },
    {
      prompt: "O que \xE9 o tubo de PEAD (Polietileno de Alta Densidade) e por que ele tem sido cada vez mais usado em ramais e novas redes de \xE1gua?",
      options: [
        "Um termopl\xE1stico flex\xEDvel e sold\xE1vel que reduz riscos de vazamentos",
        "Uma tubula\xE7\xE3o cer\xE2mica r\xEDgida fabricada para drenagem de \xE1guas pluviais",
        "Um duto de papel\xE3o resinado empregado apenas em liga\xE7\xF5es provis\xF3rias",
        "Uma chapa met\xE1lica dobrada utilizada exclusivamente em coberturas prediais"
      ],
      correctIndex: 0,
      hint: "Dica: Sua flexibilidade acompanha acomoda\xE7\xF5es do terreno e suas emendas fundidas quase eliminam pontos fracos de escape.",
      successNote: "O PEAD \xE9 resistente, flex\xEDvel e unido por termofus\xE3o ou eletrofus\xE3o, suportando movimenta\xE7\xF5es do solo e reduzindo drasticamente perdas em juntas."
    },
    {
      prompt: "Em grandes adutoras (tubula\xE7\xF5es principais que levam grandes volumes de \xE1gua sob alta press\xE3o) ou travessias com tr\xE1fego muito pesado, qual material met\xE1lico \xE9 muito utilizado?",
      options: [
        "Alum\xEDnio laminado fino de uso dom\xE9stico",
        "Ferro fundido d\xFActil ou a\xE7o carbono",
        "Manilha cer\xE2mica com junta de argamassa",
        "Mangueira flex\xEDvel tran\xE7ada de jardim"
      ],
      correctIndex: 1,
      hint: "Dica: Grandes press\xF5es e cargas pesadas exigem metais estruturais de alta resist\xEAncia mec\xE2nica, geralmente com revestimento interno protetor.",
      successNote: "Ferro Fundido D\xFActil (FoFo) e A\xE7o Carbono oferecem alt\xEDssima resist\xEAncia mec\xE2nica para adutoras de grande porte e altas press\xF5es de trabalho."
    },
    {
      prompt: 'O que \xE9 o "M\xE9todo N\xE3o Destrutivo (MND)" usado em obras modernas de saneamento?',
      options: [
        "A decis\xE3o de adiar substitui\xE7\xF5es de rede at\xE9 o fim do contrato vigente",
        "O reparo externo do tubo aplicando resina diretamente sobre o asfalto",
        "A troca ou instala\xE7\xE3o de redes por pequenos po\xE7os, sem rasgar toda a rua",
        "A abertura acelerada de valas cont\xEDnuas com uso controlado de explosivos"
      ],
      correctIndex: 2,
      hint: "Dica: A t\xE9cnica permite renovar tubula\xE7\xF5es sob avenidas movimentadas com impacto m\xEDnimo no pavimento, no tr\xE2nsito e no com\xE9rcio.",
      successNote: "O MND instala ou substitui redes por perfura\xE7\xE3o direcional ou arrebentamento usando pequenos po\xE7os de acesso, reduzindo entulho, ru\xEDdo e custos de asfalto."
    },
    {
      prompt: 'Para que serve o "ber\xE7o" (cama de areia ou p\xF3 de pedra) colocado no fundo da vala antes de assentar um tubo novo de \xE1gua ou esgoto?',
      options: [
        "Para filtrar a \xE1gua pot\xE1vel que circula dentro da tubula\xE7\xE3o instalada",
        "Para impedir que a temperatura do solo aque\xE7a o fluido durante o ver\xE3o",
        "Para absorver vazamentos futuros sem permitir que aflorem no pavimento",
        "Para apoiar o tubo por igual e proteg\xEA-lo contra pedras na compacta\xE7\xE3o"
      ],
      correctIndex: 3,
      hint: "Dica: Imagine o que ocorre se um tubo pl\xE1stico ficar encostado sobre uma pedra pontiaguda quando caminh\xF5es passarem por cima da vala.",
      successNote: "O ber\xE7o de areia ou p\xF3 de pedra distribui uniformemente as cargas sobre a tubula\xE7\xE3o e evita perfura\xE7\xF5es ou trincas causadas por pedras."
    },
    {
      prompt: "Qual pe\xE7a \xE9 muito usada pela manuten\xE7\xE3o para fazer um reparo r\xE1pido e seguro em um vazamento pontual (furo ou trinca) na rede de \xE1gua?",
      options: [
        "Abra\xE7adeira de reparo em a\xE7o inox ou luva de correr com an\xE9is",
        "Fita isolante pl\xE1stica aplicada em v\xE1rias camadas sobre o furo",
        "Cola adesiva comum refor\xE7ada com amarras de arame galvanizado",
        "Massa asf\xE1ltica fria moldada diretamente ao redor da trinca"
      ],
      correctIndex: 0,
      hint: "Dica: O reparo precisa suportar a press\xE3o cont\xEDnua da rede com veda\xE7\xE3o elastom\xE9rica e fixa\xE7\xE3o mec\xE2nica normatizada.",
      successNote: "Abra\xE7adeiras em a\xE7o inox e luvas de correr com an\xE9is de veda\xE7\xE3o oferecem reparo r\xE1pido, estanque e duradouro sob press\xE3o de opera\xE7\xE3o."
    },
    // Bloco H: Atendimento a Emergências e Gestão de Redes
    {
      prompt: "Quando a central recebe v\xE1rios chamados ao mesmo tempo, qual crit\xE9rio de prioriza\xE7\xE3o a Manuten\xE7\xE3o de Redes deve seguir?",
      options: [
        "Atender primeiro os im\xF3veis mais pr\xF3ximos da base operacional da equipe",
        "Priorizar alto impacto: hospitais, escolas, adutoras, esgoto e risco vi\xE1rio",
        "Definir a sequ\xEAncia por sorteio entre as ordens abertas no mesmo turno",
        "Deixar grandes rompimentos para o fim do expediente por exigirem mais tempo"
      ],
      correctIndex: 1,
      hint: "Dica: Avalie onde a demora causa maior dano \xE0 vida, \xE0 sa\xFAde p\xFAblica, aos servi\xE7os essenciais e \xE0 seguran\xE7a no tr\xE2nsito.",
      successNote: "Emerg\xEAncias de alto impacto \u2014 como hospitais, escolas, grandes adutoras, extravasamentos de esgoto e riscos de acidente \u2014 t\xEAm prioridade absoluta."
    },
    {
      prompt: "Em caso de uma manuten\xE7\xE3o emergencial prolongada que afete o abastecimento de um hospital, posto de sa\xFAde ou escola em Barrinha, qual recurso alternativo a concession\xE1ria pode acionar?",
      options: [
        "Solicitar o fechamento tempor\xE1rio da unidade at\xE9 a conclus\xE3o do reparo",
        "Distribuir baldes vazios para capta\xE7\xE3o manual de \xE1gua em ruas vizinhas",
        "Enviar caminh\xE3o-pipa com \xE1gua pot\xE1vel para abastecer os reservat\xF3rios",
        "Bombear \xE1gua bruta diretamente do rio mais pr\xF3ximo para as torneiras"
      ],
      correctIndex: 2,
      hint: "Dica: Servi\xE7os essenciais n\xE3o podem parar; \xE9 preciso levar \xE1gua segura por transporte m\xF3vel diretamente para as caixas dessas unidades.",
      successNote: "Caminh\xF5es-pipa com \xE1gua pot\xE1vel certificada mant\xEAm o abastecimento ininterrupto de unidades cr\xEDticas durante reparos complexos na rede."
    },
    {
      prompt: "Por que um tamp\xE3o de Po\xE7o de Visita (PV) quebrado, solto ou furtado no meio da rua deve ser tratado como emerg\xEAncia absoluta pela Manuten\xE7\xE3o de Redes?",
      options: [
        "Apenas porque exp\xF5e visualmente o interior da galeria aos moradores",
        "Porque o esgoto pode evaporar r\xE1pido e reduzir a vaz\xE3o at\xE9 a esta\xE7\xE3o",
        "Somente para evitar reclama\xE7\xF5es de odor nas resid\xEAncias da esquina",
        "Pelo risco imediato de acidentes graves com ve\xEDculos, motos e pedestres"
      ],
      correctIndex: 3,
      hint: "Dica: Pense no perigo f\xEDsico de um buraco fundo e aberto bem na pista de rolamento onde passam motociclistas, ciclistas e carros.",
      successNote: "Um PV sem tampa oferece risco grav\xEDssimo de quedas e colis\xF5es; qualquer colaborador que o aviste deve acionar sinaliza\xE7\xE3o e reposi\xE7\xE3o imediatas."
    },
    {
      prompt: "Como as chuvas fortes de ver\xE3o afetam diretamente a rotina da equipe de Manuten\xE7\xE3o de Redes?",
      options: [
        "Elevam extravasamentos por liga\xE7\xF5es pluviais e dificultam obras e asfalto",
        "Estabilizam o solo das valas e aceleram a cura da recomposi\xE7\xE3o asf\xE1ltica",
        "Eliminam automaticamente os vazamentos ocultos nas redes de \xE1gua pot\xE1vel",
        "Reduzem a necessidade de limpeza preventiva nos coletores de esgoto locais"
      ],
      correctIndex: 0,
      hint: "Dica: Quando im\xF3veis ligam calhas na rede de esgoto, o volume de \xE1gua pluvial sobrecarrega os coletores e o solo encharcado atrapalha reparos.",
      successNote: "Chuvas intensas sobrecarregam o esgoto por liga\xE7\xF5es pluviais irregulares e dificultam escava\xE7\xF5es, refor\xE7ando o valor da preven\xE7\xE3o no per\xEDodo seco."
    },
    {
      prompt: "Como o trabalho di\xE1rio da Manuten\xE7\xE3o de Redes ajuda diretamente o setor Comercial e a \xE1rea de Controle de Perdas?",
      options: [
        "Substituindo a central telef\xF4nica no atendimento de d\xFAvidas sobre tarifas",
        "Reparando vazamentos, detectando fraudes e indicando redes prec\xE1rias",
        "Realizando a entrega mensal das faturas impressas nas caixas de correio",
        "Atuando de forma independente, sem impacto sobre volume ou faturamento"
      ],
      correctIndex: 1,
      hint: "Dica: Quem abre valas e percorre a cidade todos os dias enxerga desperd\xEDcios, liga\xE7\xF5es irregulares e trechos degradados de perto.",
      successNote: "Reparos \xE1geis, identifica\xE7\xE3o de liga\xE7\xF5es clandestinas em campo e relato de redes prec\xE1rias recuperam \xE1gua, reduzem custos e fortalecem o faturamento."
    },
    {
      prompt: "Em resumo, qual \xE9 o grande papel da equipe de Manuten\xE7\xE3o de Redes na transforma\xE7\xE3o do saneamento de Barrinha?",
      options: [
        "Executar apenas a abertura e o fechamento mec\xE2nico de valas nas avenidas",
        "Atuar exclusivamente dentro das esta\xE7\xF5es de tratamento de \xE1gua e esgoto",
        "Cuidar das redes da cidade, reduzindo perdas e garantindo servi\xE7o seguro",
        "Elaborar a legisla\xE7\xE3o tarif\xE1ria e definir os regulamentos municipais"
      ],
      correctIndex: 2,
      hint: "Dica: Pense nas tubula\xE7\xF5es como as veias que conectam as esta\xE7\xF5es de tratamento at\xE9 a casa de cada morador da cidade.",
      successNote: 'A Manuten\xE7\xE3o de Redes zela pelas "veias" de Barrinha, combatendo perdas hist\xF3ricas, mantendo o esgoto seguro e atendendo a popula\xE7\xE3o com respeito.'
    }
  ];

  // src/data/npcs.ts
  var QUESTIONS_PER_AREA = 10;
  var BARRINHA_NPCS = [
    {
      id: "camila_eta",
      name: "Camila",
      role: "Qu\xEDmica",
      landmark: "Tratamento de \xC1gua (ETA)",
      spriteKey: "npc_camila",
      portraitUrl: "assets/sprites/npc_camila.png",
      x: 396,
      y: 416,
      badge: {
        id: "agua_potavel",
        name: "\xC1gua Pot\xE1vel",
        icon: "\u{1F4A7}",
        color: "#38bdf8"
      },
      greeting: "Boas-vindas \xE0 Barrinha Saneamento! Aqui na ETA e no Reservat\xF3rio cuidamos da qualidade de cada gota distribu\xEDda.",
      completionNote: "Excelente! Voc\xEA concluiu o desafio de Tratamento de \xC1gua (ETA) e conquistou o distintivo \xC1gua Pot\xE1vel.",
      questions: ETA_QUESTIONS
    },
    {
      id: "patricia_comercial",
      name: "Patr\xEDcia",
      role: "Analista de Atendimento",
      landmark: "Gest\xE3o Comercial",
      spriteKey: "npc_patricia",
      portraitUrl: "assets/sprites/npc_patricia.png",
      x: 792,
      y: 356,
      badge: {
        id: "atendimento_10",
        name: "Atendimento 10",
        icon: "\u{1F91D}",
        color: "#f59e0b"
      },
      greeting: "Ol\xE1, novo(a) colega! Aqui na Gest\xE3o Comercial somos a porta de entrada da Barrinha Saneamento para atender a popula\xE7\xE3o.",
      completionNote: "Parab\xE9ns! Voc\xEA dominou as regras, direitos e procedimentos da Gest\xE3o Comercial e conquistou o distintivo Atendimento 10.",
      questions: COMERCIAL_QUESTIONS
    },
    {
      id: "renata_redes",
      name: "Renata",
      role: "T\xE9cnica de Campo",
      landmark: "Manuten\xE7\xE3o de Redes",
      spriteKey: "npc_renata",
      portraitUrl: "assets/sprites/npc_renata.png",
      x: 375,
      y: 755,
      badge: {
        id: "rede_segura",
        name: "Rede Segura",
        icon: "\u{1F527}",
        color: "#fb923c"
      },
      greeting: "E a\xED! Bem-vindo(a) ao time! Na Manuten\xE7\xE3o de Redes mantemos as tubula\xE7\xF5es de \xE1gua e esgoto funcionando sem vazamentos.",
      completionNote: "Mandou bem! Voc\xEA completou o desafio da Manuten\xE7\xE3o de Redes e conquistou o distintivo Rede Segura.",
      questions: REDES_QUESTIONS
    },
    {
      id: "lucas_eletromecanica",
      name: "Lucas",
      role: "T\xE9cnico Eletromec\xE2nico",
      landmark: "Manuten\xE7\xE3o Eletromec\xE2nica",
      spriteKey: "npc_lucas",
      portraitUrl: "assets/sprites/npc_lucas.png",
      x: 610,
      y: 865,
      badge: {
        id: "forca_precisao",
        name: "For\xE7a & Precis\xE3o",
        icon: "\u26A1",
        color: "#3b82f6"
      },
      greeting: "Opa, tudo certo? Aqui na Manuten\xE7\xE3o Eletromec\xE2nica cuidamos das bombas, motores e pain\xE9is el\xE9tricos que movem o saneamento!",
      completionNote: "Show! Voc\xEA concluiu o desafio de Manuten\xE7\xE3o Eletromec\xE2nica e conquistou o distintivo For\xE7a & Precis\xE3o.",
      questions: ELETROMECANICA_QUESTIONS
    },
    {
      id: "ricardo_ete",
      name: "Ricardo",
      role: "Operador de Esta\xE7\xE3o",
      landmark: "Tratamento de Esgoto (ETE)",
      spriteKey: "npc_ricardo",
      portraitUrl: "assets/sprites/npc_ricardo.png",
      x: 960,
      y: 618,
      badge: {
        id: "rio_vivo",
        name: "Rio Mogi-Gua\xE7u Vivo",
        icon: "\u{1F33F}",
        color: "#10b981"
      },
      greeting: "Seja bem-vindo(a)! Aqui na ETE, pertinho do Rio Mogi-Gua\xE7u, tratamos o esgoto da cidade com muita responsabilidade ambiental.",
      completionNote: "Excelente! Voc\xEA concluiu o desafio de Tratamento de Esgoto (ETE) e conquistou o distintivo Rio Mogi-Gua\xE7u Vivo.",
      questions: ETE_QUESTIONS
    }
  ];
  function shuffleArray(items) {
    const arr = [...items];
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }
  function shuffleQuestionOptions(q) {
    const indexed = q.options.map((text, idx) => ({
      text,
      isCorrect: idx === q.correctIndex
    }));
    const shuffled = shuffleArray(indexed);
    const newCorrectIndex = shuffled.findIndex((item) => item.isCorrect);
    return {
      ...q,
      options: [
        shuffled[0].text,
        shuffled[1].text,
        shuffled[2].text,
        shuffled[3].text
      ],
      correctIndex: newCorrectIndex
    };
  }
  function selectRandomQuestions(bank, count = QUESTIONS_PER_AREA) {
    const chosen = shuffleArray(bank).slice(0, Math.min(count, bank.length));
    return chosen.map(shuffleQuestionOptions);
  }
  function computeFinalGrade(correctCount, wrongCount, totalQuestions) {
    if (totalQuestions <= 0 || correctCount <= 0) return 0;
    const completionRatio = Math.min(1, correctCount / totalQuestions);
    const accuracy = correctCount / (correctCount + wrongCount);
    const raw = 10 * completionRatio * accuracy;
    return Math.max(0, Math.min(10, Math.round(raw * 10) / 10));
  }
  function getPerformanceRank(grade) {
    if (grade >= 9) {
      return {
        rank: "Destaque Barrinha Saneamento",
        message: "Incr\xEDvel! Voc\xEA concluiu a integra\xE7\xE3o admissional com maestria e j\xE1 conhece a miss\xE3o de todas as \xE1reas da Barrinha Saneamento!"
      };
    }
    if (grade >= 7) {
      return {
        rank: "Integrado(a) com Excel\xEAncia",
        message: "\xD3timo trabalho! Voc\xEA demonstrou grande preparo sobre nossas opera\xE7\xF5es, seguran\xE7a e atendimento ao cidad\xE3o de Barrinha."
      };
    }
    if (grade >= 5) {
      return {
        rank: "Profissional em Sintonia",
        message: "Bom desempenho! Voc\xEA visitou todas as \xE1reas da Barrinha Saneamento e absorveu pontos importantes para o dia a dia."
      };
    }
    return {
      rank: "Novo(a) Integrante em Forma\xE7\xE3o",
      message: "Parab\xE9ns por concluir a integra\xE7\xE3o! Que tal jogar novamente para revisar as dicas de cada setor e alcan\xE7ar nota m\xE1xima?"
    };
  }

  // src/data/signposts.ts
  var BARRINHA_SIGNPOSTS = [
    {
      id: "sign_ponte_mogi",
      title: "Ponte do Rio Mogi-Gua\xE7u",
      subtitle: "Curiosidades sobre o rio que d\xE1 vida \xE0 regi\xE3o de Barrinha",
      icon: "\u{1F309}",
      x: 1068,
      y: 472,
      topics: [
        {
          icon: "\u{1F3DE}\uFE0F",
          title: 'A "Princesa do Mogi"',
          content: 'Barrinha \xE9 carinhosamente conhecida como a "Princesa do Mogi". O Rio Mogi-Gua\xE7u nasce em Bom Repouso (MG), percorre mais de 470 km at\xE9 desaguar no Rio Pardo e \xE9 fundamental para o abastecimento, a agricultura e a biodiversidade de toda a regi\xE3o.'
        },
        {
          icon: "\u{1F33F}",
          title: "Import\xE2ncia da Mata Ciliar",
          content: 'As \xE1rvores nativas e ip\xEAs nas margens do rio formam a Mata Ciliar \u2014 os "c\xEDlios" que protegem o curso d\u2019\xE1gua. Suas ra\xEDzes seguram o solo contra eros\xE3o, filtram sedimentos da chuva e servem de abrigo para a fauna local.'
        },
        {
          icon: "\u{1F4A7}",
          title: "Miss\xE3o Despolui\xE7\xE3o 2030",
          content: "Antes do novo ciclo da concess\xE3o, cerca de 2,65 milh\xF5es de m\xB3 de esgoto por ano acabavam sem tratamento na bacia. Com a nova ETE e as redes coletoras da Barrinha Saneamento, a meta contratual \xE9 universalizar o tratamento at\xE9 o final de 2030!"
        },
        {
          icon: "\u{1F41F}",
          title: "Oxig\xEAnio e Vida Aqu\xE1tica",
          content: "Quando o esgoto \xE9 devolvido tratado (com baixa DBO), o oxig\xEAnio dissolvido no rio se mant\xE9m alto \u2014 permitindo que peixes, plantas aqu\xE1ticas e todo o ecossistema do Mogi-Gua\xE7u prosperem com sa\xFAde."
        }
      ]
    },
    {
      id: "sign_praca_central",
      title: "Pra\xE7a Central de Barrinha",
      subtitle: "Conhe\xE7a o projeto de integra\xE7\xE3o e a nossa miss\xE3o na cidade",
      icon: "\u26F2",
      x: 616,
      y: 562,
      topics: [
        {
          icon: "\u{1F3D9}\uFE0F",
          title: "Barrinha Saneamento",
          content: "A Barrinha Saneamento (Grupo GS Inima Brasil) assumiu o desafio de transformar a infraestrutura de \xE1gua e esgoto do munic\xEDpio, levando mais sa\xFAde, qualidade de vida e sustentabilidade para cada bairro."
        },
        {
          icon: "\u{1F9ED}",
          title: "Como Explorar a Cidade",
          content: "Caminhe pelas ruas ou clique no mapa para visitar as 5 \xE1reas essenciais: ETA, Gest\xE3o Comercial, Manuten\xE7\xE3o de Redes, Eletromec\xE2nica e ETE. Cada colega tem 10 perguntas sorteadas de um banco de 50 quest\xF5es!"
        },
        {
          icon: "\u{1F3AF}",
          title: "Metas do Contrato",
          content: "Enquanto o Novo Marco Legal do Saneamento prev\xEA universaliza\xE7\xE3o at\xE9 2033, o contrato de Barrinha antecipa esse compromisso para o final de 2030 \u2014 combinando obras de esgoto, combate \xE0s perdas de \xE1gua e moderniza\xE7\xE3o."
        },
        {
          icon: "\u{1F3C5}",
          title: "Certificado e Relat\xF3rio",
          content: "Ao conquistar os 5 distintivos da cidade, voc\xEA desbloqueia o seu Relat\xF3rio de Desempenho e o Certificado Simb\xF3lico de Conclus\xE3o da Integra\xE7\xE3o Admissional para baixar e guardar."
        }
      ]
    },
    {
      id: "sign_eta",
      title: "Reservat\xF3rio & ETA",
      subtitle: "Os bastidores da \xE1gua pot\xE1vel que chega \xE0s torneiras",
      icon: "\u{1F4A7}",
      x: 222,
      y: 405,
      topics: [
        {
          icon: "\u{1FAA8}",
          title: "\xC1gua de Aqu\xEDferos Profundos",
          content: "Grande parte da \xE1gua de Barrinha vem de po\xE7os tubulares profundos. Mesmo sendo naturalmente filtrada pelas rochas do subsolo, ela recebe obrigatoriamente desinfec\xE7\xE3o, fluoreta\xE7\xE3o e monitoramento laboratorial cont\xEDnuo."
        },
        {
          icon: "\u{1F4CB}",
          title: "Portaria GM/MS n\xBA 888/2021",
          content: "\xC9 a norma do Minist\xE9rio da Sa\xFAde que define os padr\xF5es rigorosos de potabilidade no Brasil. Os resultados das an\xE1lises mensais s\xE3o reportados ao SISAGUA e impressos na pr\xF3pria conta de \xE1gua do morador."
        },
        {
          icon: "\u{1F9EA}",
          title: "Cloro e Fl\xFAor na Medida Certa",
          content: "O cloro residual (m\xEDnimo de 0,2 mg/L na rede) protege a \xE1gua contra micro-organismos at\xE9 a torneira, enquanto o fl\xFAor dosado com precis\xE3o atua como pol\xEDtica de sa\xFAde p\xFAblica na preven\xE7\xE3o de c\xE1ries."
        },
        {
          icon: "\u{1F9FC}",
          title: "Cuidado com o Reservat\xF3rio Domiciliar",
          content: "A concession\xE1ria garante a qualidade da \xE1gua at\xE9 o hidr\xF4metro. Dentro de casa, manter o reservat\xF3rio tampado e higieniz\xE1-lo a cada 6 meses \xE9 essencial para preservar essa potabilidade."
        }
      ]
    },
    {
      id: "sign_comercial",
      title: "Gest\xE3o Comercial",
      subtitle: "Direitos, transpar\xEAncia e atendimento ao cidad\xE3o",
      icon: "\u{1F91D}",
      x: 615,
      y: 318,
      topics: [
        {
          icon: "\u{1F4DE}",
          title: "Atendimento 24h e Protocolo",
          content: "Por ser um servi\xE7o essencial, o canal telef\xF4nico gratuito funciona 24 horas por dia, 7 dias por semana. Toda solicita\xE7\xE3o ou reclama\xE7\xE3o gera um n\xFAmero de protocolo para garantir transpar\xEAncia e cumprimento de prazos."
        },
        {
          icon: "\u{1F49A}",
          title: "Tarifa Social (at\xE9 50% de desconto)",
          content: "Fam\xEDlias residenciais com renda per capita de at\xE9 meio sal\xE1rio-m\xEDnimo t\xEAm direito a 50% de desconto na faixa de 0 a 10 m\xB3 e 25% entre 11 e 20 m\xB3. Quem ainda n\xE3o tem Cad\xDAnico pode procurar o CRAS de Barrinha."
        },
        {
          icon: "\u2696\uFE0F",
          title: "Resolu\xE7\xE3o ARES-PCJ n\xBA 50",
          content: "\xC9 a principal norma regulat\xF3ria regional que define direitos e deveres de usu\xE1rios e da concession\xE1ria \u2014 cobrindo liga\xE7\xF5es novas, prazos, revis\xE3o por vazamento oculto, aviso pr\xE9vio e regras de faturamento."
        },
        {
          icon: "\u{1F4C4}",
          title: "Carta de Servi\xE7os ao Cliente",
          content: "Documento p\xFAblico que re\xFAne todos os servi\xE7os oferecidos pela Barrinha Saneamento, com requisitos, prazos m\xE1ximos de execu\xE7\xE3o e tabela de tarifas atualizada para consulta de qualquer morador."
        }
      ]
    },
    {
      id: "sign_casa_oeste",
      title: "Resid\xEAncia de Barrinha",
      subtitle: "Boas pr\xE1ticas dentro de casa que fazem a diferen\xE7a",
      icon: "\u{1F3E1}",
      x: 540,
      y: 882,
      topics: [
        {
          icon: "\u{1F50E}",
          title: "Teste Caseiro de Vazamento",
          content: "Feche todas as torneiras e registros da casa (inclusive a boia do reservat\xF3rio) e observe o visor do hidr\xF4metro: se a estrelinha ou os n\xFAmeros vermelhos continuarem girando, h\xE1 vazamento na tubula\xE7\xE3o interna!"
        },
        {
          icon: "\u{1F373}",
          title: "Caixa de Gordura e \xD3leo Usado",
          content: '\xD3leo de cozinha solidifica nos canos formando verdadeiras "pedras" que entopem a rede de esgoto. Guarde o \xF3leo usado em garrafas PET para reciclagem e limpe a caixa de gordura periodicamente.'
        },
        {
          icon: "\u{1F327}\uFE0F",
          title: "\xC1gua de Chuva \u2260 Rede de Esgoto",
          content: "Calhas e ralos de quintal devem ir para a galeria pluvial (rua), jamais para a rede de esgoto. \xC1gua de chuva na rede sanit\xE1ria provoca retorno de esgoto nas casas e sobrecarrega a ETE."
        },
        {
          icon: "\u23F1\uFE0F",
          title: "Como Ler o Hidr\xF4metro",
          content: "Os n\xFAmeros pretos \xE0 esquerda indicam os metros c\xFAbicos (m\xB3) inteiros faturados na conta \u2014 cada 1 m\xB3 equivale a 1.000 litros de \xE1gua! J\xE1 os n\xFAmeros vermelhos mostram as fra\xE7\xF5es em litros."
        }
      ]
    },
    {
      id: "sign_casa_leste",
      title: "Margem Leste do Mogi",
      subtitle: "Parab\xE9ns por cruzar a ponte! Veja o impacto do saneamento",
      icon: "\u{1F333}",
      x: 1265,
      y: 408,
      topics: [
        {
          icon: "\u2728",
          title: "Voc\xEA Cruzou a Ponte do Mogi!",
          content: "Poucos visitantes exploram o lado leste do rio! Este espa\xE7o simboliza o cuidado da Barrinha Saneamento com toda a extens\xE3o da cidade e com a preserva\xE7\xE3o das margens do Rio Mogi-Gua\xE7u."
        },
        {
          icon: "\u{1F3E5}",
          title: "Saneamento \xE9 Sa\xFAde Preventiva",
          content: "\xC1gua tratada e esgoto coletado e tratado reduzem drasticamente doen\xE7as de veicula\xE7\xE3o h\xEDdrica, diminuem interna\xE7\xF5es hospitalares e aumentam a qualidade de vida e a valoriza\xE7\xE3o dos im\xF3veis da cidade."
        },
        {
          icon: "\u{1F30D}",
          title: "Conex\xE3o com a ONU (ODS 6)",
          content: "Nosso trabalho di\xE1rio atende diretamente ao Objetivo de Desenvolvimento Sustent\xE1vel 6 (\xC1gua Pot\xE1vel e Saneamento), al\xE9m de impulsionar sa\xFAde (ODS 3), cidades sustent\xE1veis (ODS 11) e vida na \xE1gua (ODS 14)."
        },
        {
          icon: "\u{1F91D}",
          title: "Todo Setor Est\xE1 Conectado",
          content: "Do po\xE7o profundo \xE0 torneira, do atendimento comercial ao reparo na rua e do esgoto tratado de volta ao rio: cada colaborador da Barrinha Saneamento \xE9 pe\xE7a fundamental desse ciclo."
        }
      ]
    },
    {
      id: "sign_redes",
      title: "Manuten\xE7\xE3o de Redes",
      subtitle: "A linha de frente nas ruas contra as perdas de \xE1gua",
      icon: "\u{1F527}",
      x: 158,
      y: 790,
      topics: [
        {
          icon: "\u{1F4C9}",
          title: "Guerra contra 69,1% de Perdas",
          content: "No diagn\xF3stico hist\xF3rico de Barrinha, 69,1% da \xE1gua produzida se perdia antes de chegar faturada ao consumidor. Combater vazamentos f\xEDsicos e modernizar redes antigas \xE9 uma das maiores prioridades da concess\xE3o."
        },
        {
          icon: "\u{1F3A7}",
          title: "Geofonamento na Madrugada",
          content: 'Para achar vazamentos subterr\xE2neos que n\xE3o aparecem no asfalto, a equipe usa o geofone \u2014 um "estetosc\xF3pio" ac\xFAstico operado de madrugada, quando o sil\xEAncio das ruas permite ouvir a \xE1gua vazando sob press\xE3o.'
        },
        {
          icon: "\u{1F4CA}",
          title: "Press\xE3o Ideal: 10 a 50 mca",
          content: "Abaixo de 10 mca a \xE1gua chega fraca aos reservat\xF3rios; acima de 50 mca os canos arrebentam com frequ\xEAncia. V\xE1lvulas Redutoras de Press\xE3o (VRPs) e setores DMCs mant\xEAm a rede equilibrada."
        },
        {
          icon: "\u{1F9BA}",
          title: "Seguran\xE7a em Valas (NR-18)",
          content: "Sinaliza\xE7\xE3o vi\xE1ria completa, coletes refletivos, terra afastada da borda e escoramento obrigat\xF3rio em escava\xE7\xF5es acima de 1,25 m protegem tanto nossa equipe quanto motoristas e pedestres."
        }
      ]
    },
    {
      id: "sign_eletromecanica",
      title: "Manuten\xE7\xE3o Eletromec\xE2nica",
      subtitle: "A for\xE7a dos motores, pain\xE9is e automa\xE7\xE3o 24 horas",
      icon: "\u26A1",
      x: 842,
      y: 905,
      topics: [
        {
          icon: "\u{1F4A1}",
          title: "Energia e Hor\xE1rio de Ponta",
          content: "A energia el\xE9trica dos motores \xE9 um dos maiores custos do saneamento. Evitar bombear no Hor\xE1rio de Ponta (18h \xE0s 21h) e manter bancos de capacitores economiza milhares de reais por m\xEAs."
        },
        {
          icon: "\u{1F4E1}",
          title: "Telemetria e Controle Remoto",
          content: "Sensores de n\xEDvel, man\xF4metros e sistemas SCADA enviam dados em tempo real para o Centro de Controle Operacional (CCO), permitindo identificar falhas em segundos antes mesmo de faltar \xE1gua nos bairros."
        },
        {
          icon: "\u2699\uFE0F",
          title: "Inversores e Partida Suave",
          content: "Inversores de frequ\xEAncia ajustam a velocidade das bombas \xE0 demanda real (economizando energia de madrugada), enquanto Soft-Starters evitam picos el\xE9tricos e o temido Golpe de Ar\xEDete nas tubula\xE7\xF5es."
        },
        {
          icon: "\u{1F512}",
          title: "Bloqueio LOTO e NR-10",
          content: "Antes de qualquer manuten\xE7\xE3o, o t\xE9cnico desenergiza, tranca o disjuntor com cadeado individual e etiqueta o painel (LOTO). Apenas profissionais habilitados com NR-10 podem intervir em pain\xE9is el\xE9tricos."
        }
      ]
    },
    {
      id: "sign_ete",
      title: "Esta\xE7\xE3o de Tratamento de Esgoto",
      subtitle: "Tecnologia biol\xF3gica para devolver \xE1gua limpa \xE0 natureza",
      icon: "\u{1F33F}",
      x: 1046,
      y: 830,
      topics: [
        {
          icon: "\u{1F9A0}",
          title: "Bact\xE9rias que Limpam o Esgoto",
          content: "No tratamento secund\xE1rio (biol\xF3gico), bilh\xF5es de micro-organismos consomem a mat\xE9ria org\xE2nica poluente de forma controlada \u2014 acelerando o processo natural de depura\xE7\xE3o antes de devolver a \xE1gua ao rio."
        },
        {
          icon: "\u{1F525}",
          title: "Biog\xE1s e Economia Circular",
          content: "Reatores anaer\xF3bios (como o UASB) geram biog\xE1s rico em metano, que \xE9 queimado com seguran\xE7a no flare ou aproveitado energeticamente. J\xE1 o lodo tratado pode virar bioss\xF3lido rico em nutrientes para o solo!"
        },
        {
          icon: "\u267B\uFE0F",
          title: "\xC1gua de Re\xFAso Sustent\xE1vel",
          content: "Com polimento terci\xE1rio, o efluente tratado pode gerar \xE1gua de re\xFAso n\xE3o pot\xE1vel para lavagem de vias, irriga\xE7\xE3o, uso na pr\xF3pria ETE e fins industriais \u2014 poupando \xE1gua pot\xE1vel dos aqu\xEDferos."
        },
        {
          icon: "\u{1F6E1}\uFE0F",
          title: "Espa\xE7os Confinados (NR-33)",
          content: "Po\xE7os de visita e elevat\xF3rias podem acumular g\xE1s sulf\xEDdrico (H\u2082S) e metano. A entrada s\xF3 \xE9 permitida com treinamento NR-33, Permiss\xE3o de Entrada e Trabalho (PET), detector multig\xE1s calibrado e vigia externo."
        }
      ]
    }
  ];

  // src/scenes/TownScene.ts
  var WORLD_W = 1440;
  var WORLD_H = 1040;
  var PLAYER_SPEED = 235;
  var INTERACT_RADIUS = 118;
  var TownScene = class extends import_phaser.default.Scene {
    constructor() {
      super({ key: "TownScene" });
      __publicField(this, "audio");
      __publicField(this, "hud");
      __publicField(this, "phase", "title");
      __publicField(this, "correctCount", 0);
      __publicField(this, "wrongCount", 0);
      __publicField(this, "completedNpcs", /* @__PURE__ */ new Set());
      __publicField(this, "wrongAttemptsByNpc", /* @__PURE__ */ new Map());
      __publicField(this, "sessionQuestions", /* @__PURE__ */ new Map());
      __publicField(this, "answeredByNpc", /* @__PURE__ */ new Map());
      __publicField(this, "firstTryByNpc", /* @__PURE__ */ new Map());
      __publicField(this, "currentQuestionWrongCount", /* @__PURE__ */ new Map());
      __publicField(this, "activeNpcId", null);
      __publicField(this, "nearestNpc", null);
      __publicField(this, "nearestSignpost", null);
      __publicField(this, "isNearDog", false);
      __publicField(this, "signpostEntities", []);
      __publicField(this, "playerName", "Colaborador");
      __publicField(this, "playerGender", "male");
      __publicField(this, "player");
      __publicField(this, "playerShadow");
      __publicField(this, "playerFacing", "down");
      __publicField(this, "stepTimer", 0);
      __publicField(this, "npcEntities", []);
      __publicField(this, "obstacles");
      __publicField(this, "riverBaseTile", null);
      __publicField(this, "riverWaveTile", null);
      __publicField(this, "riverLeaves", []);
      __publicField(this, "riverSplashes", []);
      __publicField(this, "jumpingFishes", []);
      __publicField(this, "nextFishTimer", 3.5);
      __publicField(this, "activeFrog", null);
      __publicField(this, "nextFrogTimer", 5.5);
      __publicField(this, "flowerbeds", []);
      __publicField(this, "butterflies", []);
      __publicField(this, "lampGlows", []);
      __publicField(this, "fountainDrops", []);
      __publicField(this, "fountainRipples", []);
      __publicField(this, "fountainGlints", []);
      __publicField(this, "etaRipples", []);
      __publicField(this, "etaShimmers", []);
      __publicField(this, "eteScraperGfx", null);
      __publicField(this, "eteTankCenters", []);
      __publicField(this, "birds", []);
      __publicField(this, "townDog", null);
      __publicField(this, "runningPumpSprite", null);
      __publicField(this, "runningPumpBaseX", 0);
      __publicField(this, "runningPumpBaseY", 0);
      __publicField(this, "pumpLed", null);
      __publicField(this, "pumpVibRings", []);
      __publicField(this, "cursors");
      __publicField(this, "keys");
      __publicField(this, "prevGamepadInteract", false);
      // Tap/click-to-walk target with clean anti-stuck cancel
      __publicField(this, "moveTarget", null);
      __publicField(this, "moveTargetRing");
      __publicField(this, "movePrevX", 0);
      __publicField(this, "movePrevY", 0);
      __publicField(this, "moveStuckTimer", 0);
      __publicField(this, "onResizeBound");
      __publicField(this, "elapsedTime", 0);
    }
    setServices(audio, hud) {
      this.audio = audio;
      this.hud = hud;
    }
    init() {
      this.phase = "title";
      this.correctCount = 0;
      this.wrongCount = 0;
      this.completedNpcs = /* @__PURE__ */ new Set();
      this.wrongAttemptsByNpc = /* @__PURE__ */ new Map();
      this.initSessionQuestions();
      this.activeNpcId = null;
      this.nearestNpc = null;
      this.nearestSignpost = null;
      this.npcEntities = [];
      this.signpostEntities = [];
      this.riverBaseTile = null;
      this.riverWaveTile = null;
      this.riverLeaves = [];
      this.riverSplashes = [];
      this.jumpingFishes = [];
      this.nextFishTimer = 3.5;
      this.activeFrog = null;
      this.nextFrogTimer = 5.5;
      this.flowerbeds = [];
      this.butterflies = [];
      this.lampGlows = [];
      this.fountainDrops = [];
      this.fountainRipples = [];
      this.fountainGlints = [];
      this.etaRipples = [];
      this.etaShimmers = [];
      this.eteScraperGfx = null;
      this.eteTankCenters = [];
      this.birds = [];
      this.townDog = null;
      this.runningPumpSprite = null;
      this.pumpLed = null;
      this.pumpVibRings = [];
      this.moveTarget = null;
      this.playerFacing = "down";
      this.stepTimer = 0;
      this.elapsedTime = 0;
      this.prevGamepadInteract = false;
    }
    initSessionQuestions() {
      this.sessionQuestions = /* @__PURE__ */ new Map();
      this.answeredByNpc = /* @__PURE__ */ new Map();
      this.firstTryByNpc = /* @__PURE__ */ new Map();
      this.currentQuestionWrongCount = /* @__PURE__ */ new Map();
      for (const npc of BARRINHA_NPCS) {
        this.sessionQuestions.set(npc.id, selectRandomQuestions(npc.questions, QUESTIONS_PER_AREA));
        this.answeredByNpc.set(npc.id, 0);
        this.firstTryByNpc.set(npc.id, 0);
        this.currentQuestionWrongCount.set(npc.id, 0);
      }
    }
    getTotalSessionQuestions() {
      let total = 0;
      for (const qs of this.sessionQuestions.values()) {
        total += qs.length;
      }
      return total;
    }
    preload() {
      this.load.image("grass_tile", "assets/tiles/grass_tile.png");
      this.load.image("cobble_tile", "assets/tiles/cobble_tile.png");
      this.load.image("river_tile", "assets/tiles/river_tile.png");
      this.load.spritesheet("player_male", "assets/sprites/player_sheet_4x4.png", {
        frameWidth: 256,
        frameHeight: 256
      });
      this.load.spritesheet("player_female", "assets/sprites/player_female_sheet_4x4.png", {
        frameWidth: 256,
        frameHeight: 256
      });
      this.load.spritesheet("pit_marrom", "assets/sprites/pit_marrom_4x4.png", {
        frameWidth: 256,
        frameHeight: 256
      });
      this.load.image("water_tower", "assets/sprites/water_tower.png");
      this.load.image("station_eta", "assets/sprites/station_eta.png");
      this.load.image("station_comercial", "assets/sprites/station_comercial.png");
      this.load.image("station_redes", "assets/sprites/station_redes.png");
      this.load.image("station_eletromecanica", "assets/sprites/station_eletromecanica.png");
      this.load.image("station_ete", "assets/sprites/station_ete.png");
      this.load.image("house_terracotta", "assets/sprites/house_terracotta.png");
      this.load.image("fountain", "assets/sprites/fountain.png");
      this.load.image("bridge_mogi", "assets/sprites/bridge_mogi.png");
      this.load.image("tree_ipe", "assets/sprites/tree_ipe.png");
      this.load.image("tree_green", "assets/sprites/tree_green.png");
      for (const npc of BARRINHA_NPCS) {
        this.load.image(npc.spriteKey, npc.portraitUrl);
      }
    }
    create() {
      this.physics.world.setBounds(24, 24, WORLD_W - 48, WORLD_H - 48);
      this.obstacles = this.physics.add.staticGroup();
      this.ensureUtilityTextures();
      this.buildTownGround();
      this.buildRiverAndBridge();
      this.buildLandmarksAndProps();
      this.buildAnimations();
      this.buildPlayer();
      this.buildNpcs();
      this.buildSignposts();
      this.buildTownDog();
      this.buildBirds();
      this.setupInput();
      this.physics.add.collider(this.player, this.obstacles);
      const cam = this.cameras.main;
      cam.setBounds(0, 0, WORLD_W, WORLD_H);
      cam.startFollow(this.player, true, 0.12, 0.12);
      this.onResizeBound = (gameSize) => {
        this.handleResize(gameSize.width, gameSize.height);
      };
      this.scale.on("resize", this.onResizeBound);
      this.handleResize(this.scale.width, this.scale.height);
      this.events.once("shutdown", () => {
        this.scale.off("resize", this.onResizeBound);
      });
      this.hud.setAudioControls(this.audio.isMuted(), this.audio.getVolume());
      this.hud.updateHud(0, this.getTotalSessionQuestions(), 0, this.completedNpcs);
      this.hud.showTitle();
      this.hud.setReady();
    }
    ensureUtilityTextures() {
      if (!this.textures.exists("confetti_sq")) {
        const g = this.make.graphics({ x: 0, y: 0 });
        g.fillStyle(16777215, 1);
        g.fillRect(0, 0, 10, 10);
        g.generateTexture("confetti_sq", 10, 10);
        g.destroy();
      }
      if (!this.textures.exists("collider_px")) {
        const g = this.make.graphics({ x: 0, y: 0 });
        g.fillStyle(16777215, 0);
        g.fillRect(0, 0, 2, 2);
        g.generateTexture("collider_px", 2, 2);
        g.destroy();
      }
      if (!this.textures.exists("signpost_px")) {
        const g = this.make.graphics({ x: 0, y: 0 });
        g.fillStyle(4860176, 1);
        g.fillRoundedRect(16, 20, 10, 26, 2);
        g.fillStyle(8539170, 1);
        g.fillRect(18, 22, 6, 22);
        g.fillStyle(4860176, 1);
        g.fillRoundedRect(2, 4, 38, 22, 5);
        g.fillStyle(13011786, 1);
        g.fillRoundedRect(4, 6, 34, 18, 4);
        g.fillStyle(15054968, 1);
        g.fillRect(6, 7, 30, 3);
        g.fillStyle(7028248, 1);
        g.fillRect(9, 13, 24, 2);
        g.fillRect(9, 18, 18, 2);
        g.fillStyle(16638023, 1);
        g.fillCircle(7, 10, 1.5);
        g.fillCircle(35, 10, 1.5);
        g.generateTexture("signpost_px", 42, 48);
        g.destroy();
      }
      if (!this.textures.exists("sign_drop_px")) {
        const g = this.make.graphics({ x: 0, y: 0 });
        g.fillStyle(16777215, 0.95);
        g.fillCircle(12, 16, 9);
        g.fillTriangle(12, 1, 3.8, 13.5, 20.2, 13.5);
        g.fillStyle(744586, 1);
        g.fillCircle(12, 16, 7.6);
        g.fillTriangle(12, 3, 5, 13.5, 19, 13.5);
        g.fillStyle(2275535, 1);
        g.fillCircle(12, 16, 6.2);
        g.fillTriangle(12, 5.2, 6.2, 14, 17.8, 14);
        g.fillStyle(8246268, 0.85);
        g.fillEllipse(12, 18.5, 8, 4.5);
        g.fillStyle(16777215, 0.95);
        g.fillEllipse(9.2, 13.2, 2.6, 4.2);
        g.fillCircle(9.8, 17.4, 1.1);
        g.generateTexture("sign_drop_px", 24, 27);
        g.destroy();
      }
      if (!this.textures.exists("flowerbed_base_px")) {
        const g = this.make.graphics({ x: 0, y: 0 });
        g.fillStyle(2760468, 0.28);
        g.fillRoundedRect(3, 8, 76, 46, 14);
        g.fillStyle(7031858, 1);
        g.fillRoundedRect(2, 4, 76, 46, 13);
        g.fillStyle(10122578, 1);
        g.fillRoundedRect(4, 6, 72, 42, 11);
        g.fillStyle(4862236, 1);
        g.fillRoundedRect(8, 10, 64, 34, 8);
        g.generateTexture("flowerbed_base_px", 82, 56);
        g.destroy();
      }
      if (!this.textures.exists("flowerbed_foliage_px")) {
        const g = this.make.graphics({ x: 0, y: 0 });
        const bushes = [
          { x: 18, y: 20, r: 9 },
          { x: 34, y: 18, r: 10 },
          { x: 52, y: 18, r: 10 },
          { x: 63, y: 22, r: 8.5 },
          { x: 20, y: 34, r: 9 },
          { x: 38, y: 35, r: 10 },
          { x: 56, y: 34, r: 9.5 },
          { x: 40, y: 26, r: 11 }
        ];
        for (const b of bushes) {
          g.fillStyle(2059058, 1);
          g.fillCircle(b.x, b.y + 1, b.r);
          g.fillStyle(3577415, 1);
          g.fillCircle(b.x - 1, b.y - 1, b.r - 2);
          g.fillStyle(6210138, 0.85);
          g.fillCircle(b.x - 2, b.y - 3, Math.max(3, b.r - 6));
        }
        const drawBlossom = (cx, cy, petalColor, centerColor, r) => {
          g.fillStyle(petalColor, 1);
          for (let i = 0; i < 5; i++) {
            const ang = i * Math.PI * 2 / 5 - Math.PI / 2;
            g.fillCircle(cx + Math.cos(ang) * r, cy + Math.sin(ang) * r, r * 0.72);
          }
          g.fillStyle(centerColor, 1);
          g.fillCircle(cx, cy, r * 0.6);
        };
        drawBlossom(17, 19, 16478597, 16707722, 3.5);
        drawBlossom(31, 17, 16436245, 11817737, 3.6);
        drawBlossom(46, 17, 16020150, 16710083, 3.5);
        drawBlossom(61, 20, 12616956, 16707722, 3.4);
        drawBlossom(24, 29, 16777215, 16096779, 3.3);
        drawBlossom(39, 27, 16486972, 16707722, 3.6);
        drawBlossom(54, 29, 3718648, 16707722, 3.3);
        drawBlossom(19, 36, 16436245, 11817737, 3.2);
        drawBlossom(35, 37, 16007006, 16707722, 3.5);
        drawBlossom(50, 37, 16777215, 16096779, 3.3);
        drawBlossom(63, 34, 16020150, 16707722, 3.3);
        g.generateTexture("flowerbed_foliage_px", 82, 56);
        g.destroy();
      }
      if (!this.textures.exists("butterfly_px")) {
        const g = this.make.graphics({ x: 0, y: 0 });
        g.fillStyle(16777215, 1);
        g.fillEllipse(5, 6, 8, 7);
        g.fillEllipse(15, 6, 8, 7);
        g.fillStyle(16317180, 0.92);
        g.fillEllipse(6, 12, 6, 5);
        g.fillEllipse(14, 12, 6, 5);
        g.fillStyle(2042167, 1);
        g.fillRoundedRect(9, 4, 2, 11, 1);
        g.generateTexture("butterfly_px", 20, 18);
        g.destroy();
      }
      if (!this.textures.exists("lamppost_px")) {
        const g = this.make.graphics({ x: 0, y: 0 });
        g.fillStyle(1451034, 0.34);
        g.fillEllipse(18, 82, 24, 9);
        g.fillStyle(1976635, 1);
        g.fillRoundedRect(11, 73, 14, 9, 3);
        g.fillStyle(3359061, 1);
        g.fillRect(13, 74, 10, 4);
        g.fillStyle(1976635, 1);
        g.fillRect(15, 24, 6, 51);
        g.fillStyle(4674921, 1);
        g.fillRect(16, 25, 2, 49);
        g.fillStyle(988970, 1);
        g.fillRect(13, 66, 10, 3);
        g.fillRect(13, 28, 10, 3);
        g.fillStyle(1976635, 1);
        g.fillRoundedRect(10, 22, 16, 4, 2);
        g.fillStyle(16707722, 1);
        g.fillRoundedRect(11, 9, 14, 13, 3);
        g.fillStyle(16777215, 0.85);
        g.fillRect(14, 11, 4, 9);
        g.fillStyle(1976635, 1);
        g.fillRect(11, 9, 2, 13);
        g.fillRect(23, 9, 2, 13);
        g.fillRect(17, 9, 2, 13);
        g.fillStyle(988970, 1);
        g.fillTriangle(8, 10, 28, 10, 18, 2);
        g.fillCircle(18, 2, 2);
        g.generateTexture("lamppost_px", 36, 88);
        g.destroy();
      }
      if (!this.textures.exists("fish_px")) {
        const g = this.make.graphics({ x: 0, y: 0 });
        g.fillStyle(6583435, 1);
        g.fillTriangle(1, 3, 1, 13, 8, 8);
        g.fillStyle(14870768, 1);
        g.fillEllipse(14, 8, 15, 8);
        g.fillStyle(4674921, 0.85);
        g.fillEllipse(14, 6, 12, 4);
        g.fillStyle(9741240, 1);
        g.fillTriangle(11, 4, 15, 4, 12, 1);
        g.fillStyle(988970, 1);
        g.fillCircle(19, 7, 1.3);
        g.generateTexture("fish_px", 24, 16);
        g.destroy();
      }
      if (!this.textures.exists("frog_px")) {
        const g = this.make.graphics({ x: 0, y: 0 });
        g.fillStyle(1409085, 1);
        g.fillEllipse(16, 13, 8, 6);
        g.fillRect(14, 15, 7, 2);
        g.fillStyle(2278750, 1);
        g.fillEllipse(11, 11, 13, 9);
        g.fillStyle(12513892, 1);
        g.fillEllipse(10, 13, 8, 4);
        g.fillStyle(1483594, 1);
        g.fillRect(5, 13, 3, 4);
        g.fillStyle(2278750, 1);
        g.fillCircle(7, 6, 3);
        g.fillCircle(11, 6, 2.6);
        g.fillStyle(16707722, 1);
        g.fillCircle(6.5, 6, 1.8);
        g.fillCircle(10.5, 6, 1.5);
        g.fillStyle(988970, 1);
        g.fillCircle(6, 6, 1);
        g.fillCircle(10, 6, 0.9);
        g.generateTexture("frog_px", 22, 19);
        g.destroy();
      }
      if (!this.textures.exists("bird_px")) {
        const g = this.make.graphics({ x: 0, y: 0 });
        g.fillStyle(4674921, 1);
        g.fillTriangle(1, 8, 5, 6, 5, 11);
        g.fillStyle(16777215, 1);
        g.fillEllipse(9, 8, 10, 7);
        g.fillStyle(14412542, 0.9);
        g.fillEllipse(8, 8, 6, 4);
        g.fillStyle(16777215, 1);
        g.fillCircle(13, 5, 3.4);
        g.fillStyle(988970, 1);
        g.fillCircle(14, 4.5, 1);
        g.fillStyle(16347926, 1);
        g.fillTriangle(15.5, 4.5, 19, 5.5, 15.5, 6.8);
        g.generateTexture("bird_px", 20, 14);
        g.destroy();
      }
      if (!this.textures.exists("heart_bubble_px")) {
        const g = this.make.graphics({ x: 0, y: 0 });
        g.fillStyle(3875860, 1);
        g.fillRoundedRect(2, 2, 32, 24, 8);
        g.fillTriangle(14, 25, 22, 25, 16, 32);
        g.fillStyle(16776695, 1);
        g.fillRoundedRect(4, 4, 28, 20, 6);
        g.fillTriangle(15, 23, 21, 23, 16.5, 29);
        g.generateTexture("heart_bubble_px", 36, 34);
        g.destroy();
      }
      if (!this.textures.exists("heart_icon_px")) {
        const g = this.make.graphics({ x: 0, y: 0 });
        g.fillStyle(10033947, 1);
        g.fillCircle(6.5, 6.5, 4.4);
        g.fillCircle(13.5, 6.5, 4.4);
        g.fillTriangle(2.4, 8, 17.6, 8, 10, 17.5);
        g.fillStyle(15680580, 1);
        g.fillCircle(6.5, 6.5, 3.4);
        g.fillCircle(13.5, 6.5, 3.4);
        g.fillTriangle(3.3, 7.8, 16.7, 7.8, 10, 15.8);
        g.fillStyle(16557477, 0.9);
        g.fillCircle(5.5, 5.4, 1.3);
        g.generateTexture("heart_icon_px", 20, 20);
        g.destroy();
      }
      this.ensureRiverTextures();
    }
    ensureRiverTextures() {
      if (!this.textures.exists("river_rock_px")) {
        const g = this.make.graphics({ x: 0, y: 0 });
        g.fillStyle(1780511, 0.35);
        g.fillEllipse(18, 20, 30, 12);
        g.fillStyle(5397347, 1);
        g.fillEllipse(15, 14, 22, 15);
        g.fillStyle(8161169, 1);
        g.fillEllipse(14, 11, 16, 10);
        g.fillStyle(11056061, 0.85);
        g.fillEllipse(12, 9, 8, 4);
        g.fillStyle(6581880, 1);
        g.fillEllipse(27, 17, 11, 8);
        g.fillStyle(9741240, 0.85);
        g.fillEllipse(26, 15, 6, 4);
        g.fillStyle(5082170, 0.9);
        g.fillEllipse(19, 13, 7, 4);
        g.generateTexture("river_rock_px", 36, 26);
        g.destroy();
      }
      if (!this.textures.exists("river_reeds_px")) {
        const g = this.make.graphics({ x: 0, y: 0 });
        g.fillStyle(2055213, 1);
        g.fillTriangle(12, 32, 6, 10, 14, 32);
        g.fillTriangle(16, 32, 22, 8, 18, 32);
        g.fillStyle(3574852, 1);
        g.fillTriangle(10, 32, 3, 16, 13, 32);
        g.fillTriangle(15, 32, 16, 5, 18, 32);
        g.fillTriangle(18, 32, 26, 15, 20, 32);
        g.fillStyle(6535254, 0.9);
        g.fillTriangle(13, 32, 11, 12, 15, 32);
        g.fillStyle(7028251, 1);
        g.fillRoundedRect(14.5, 6, 3.5, 8, 2);
        g.fillRoundedRect(20.5, 9, 3.5, 7, 2);
        g.generateTexture("river_reeds_px", 30, 34);
        g.destroy();
      }
      if (!this.textures.exists("river_bush_px")) {
        const g = this.make.graphics({ x: 0, y: 0 });
        g.fillStyle(1518361, 0.34);
        g.fillEllipse(26, 42, 40, 14);
        g.fillStyle(6044193, 1);
        g.fillRect(23, 30, 6, 12);
        g.fillStyle(1989676, 1);
        g.fillCircle(17, 26, 12);
        g.fillCircle(35, 26, 12);
        g.fillCircle(26, 19, 14);
        g.fillStyle(3312194, 1);
        g.fillCircle(18, 24, 10);
        g.fillCircle(34, 24, 10);
        g.fillCircle(26, 17, 12);
        g.fillStyle(6536792, 0.9);
        g.fillCircle(22, 14, 7);
        g.fillCircle(31, 19, 6);
        g.fillStyle(16707722, 1);
        g.fillCircle(16, 22, 2);
        g.fillCircle(32, 17, 2);
        g.fillCircle(25, 24, 2);
        g.generateTexture("river_bush_px", 52, 50);
        g.destroy();
      }
    }
    addBoxCollider(cx, cy, w, h) {
      const zone = this.obstacles.create(cx, cy, "collider_px");
      zone.setVisible(false);
      zone.setDisplaySize(w, h);
      zone.refreshBody();
    }
    buildTownGround() {
      const grass = this.add.tileSprite(WORLD_W / 2, WORLD_H / 2, WORLD_W, WORLD_H, "grass_tile");
      grass.setTileScale(0.24, 0.24);
      grass.setDepth(-100);
      const paths = this.add.graphics();
      paths.setDepth(-85);
      const roadRects = [
        // North avenue to Comercial (Atendimento ao Público)
        { x: 680, y: 275, w: 80, h: 150 },
        // South avenue to Manutenção Eletromecânica
        { x: 680, y: 690, w: 80, h: 175 },
        // West avenue toward ETA & Manutenção de Redes
        { x: 245, y: 515, w: 290, h: 68 },
        // Spur north to Reservatório & Tratamento de Água (ETA)
        { x: 245, y: 345, w: 145, h: 195 },
        // Spur south to Manutenção de Redes
        { x: 260, y: 560, w: 135, h: 225 },
        // East avenue to Rio Mogi-Guaçu Bridge
        { x: 910, y: 488, w: 220, h: 68 },
        // Riverside spur south to Tratamento de Esgoto (ETE)
        { x: 922, y: 520, w: 78, h: 195 }
      ];
      paths.fillStyle(10260088, 1);
      for (const r of roadRects) {
        paths.fillRoundedRect(r.x - 5, r.y - 5, r.w + 10, r.h + 10, 18);
      }
      paths.fillStyle(13154978, 1);
      for (const r of roadRects) {
        paths.fillRoundedRect(r.x, r.y, r.w, r.h, 14);
      }
      const pebbleColors = [9733745, 11576205, 14537924, 8352609, 11049861];
      let seed = 4217;
      const nextRand = () => {
        seed = seed * 16807 % 2147483647;
        return (seed - 1) / 2147483646;
      };
      for (const r of roadRects) {
        const area = r.w * r.h;
        const pebbleCount = Math.max(18, Math.round(area / 320));
        for (let i = 0; i < pebbleCount; i++) {
          const px = r.x + 8 + nextRand() * Math.max(4, r.w - 16);
          const py = r.y + 8 + nextRand() * Math.max(4, r.h - 16);
          const col = pebbleColors[Math.floor(nextRand() * pebbleColors.length)];
          const pw = 2 + Math.floor(nextRand() * 3.5);
          const ph = 1.5 + Math.floor(nextRand() * 2.5);
          paths.fillStyle(col, 0.55 + nextRand() * 0.35);
          paths.fillEllipse(px, py, pw, ph);
        }
      }
      const plazaBorder = this.add.graphics();
      plazaBorder.setDepth(-80);
      plazaBorder.fillStyle(10126437, 1);
      plazaBorder.fillRoundedRect(512, 412, 416, 286, 26);
      const plaza = this.add.tileSprite(720, 555, 404, 274, "cobble_tile");
      plaza.setTileScale(0.2, 0.2);
      plaza.setDepth(-78);
      const towerPad = this.add.tileSprite(270, 295, 326, 162, "cobble_tile");
      towerPad.setTileScale(0.2, 0.2);
      towerPad.setDepth(-78);
      const eletroPad = this.add.tileSprite(720, 888, 250, 136, "cobble_tile");
      eletroPad.setTileScale(0.2, 0.2);
      eletroPad.setDepth(-78);
      const deco = this.add.graphics();
      deco.setDepth(-70);
      const flowerBeds = [
        { x: 548, y: 444 },
        { x: 892, y: 444 },
        { x: 548, y: 664 },
        { x: 892, y: 664 }
      ];
      for (const fb of flowerBeds) {
        const base = this.add.image(fb.x, fb.y, "flowerbed_base_px");
        base.setDepth(-69);
        const foliage = this.add.image(fb.x, fb.y, "flowerbed_foliage_px");
        foliage.setDepth(-68);
        this.flowerbeds.push({
          x: fb.x,
          y: fb.y,
          sprite: foliage,
          wasPlayerNear: false,
          cooldown: 0,
          swayAmp: 0,
          swayPhase: 0
        });
      }
      const lampposts = [
        { x: 642, y: 424 },
        { x: 798, y: 424 },
        { x: 526, y: 498 },
        { x: 914, y: 588 },
        { x: 642, y: 686 },
        { x: 798, y: 686 }
      ];
      for (const lp of lampposts) {
        const glow = this.add.circle(lp.x, lp.y - 68, 28, 16707722, 0.2);
        glow.setDepth(lp.y + 5);
        this.lampGlows.push(glow);
        const post = this.add.image(lp.x, lp.y, "lamppost_px");
        post.setOrigin(0.5, 0.93);
        post.setDepth(lp.y);
        this.addBoxCollider(lp.x, lp.y - 4, 14, 10);
      }
      const benches = [
        { x: 642, y: 472 },
        { x: 798, y: 472 },
        { x: 798, y: 632 }
      ];
      for (const b of benches) {
        deco.fillStyle(4073237, 0.35);
        deco.fillEllipse(b.x, b.y + 12, 56, 14);
        deco.fillStyle(9197099, 1);
        deco.fillRoundedRect(b.x - 26, b.y - 9, 52, 18, 4);
        deco.fillStyle(11563579, 1);
        deco.fillRect(b.x - 24, b.y - 6, 48, 5);
        deco.fillRect(b.x - 24, b.y + 1, 48, 5);
        this.addBoxCollider(b.x, b.y, 48, 16);
      }
    }
    buildRiverAndBridge() {
      const riverX = 1170;
      const riverW = 148;
      const bridgeY = 522;
      const bridgeH = 86;
      const g = this.add.graphics();
      g.setDepth(-75);
      g.fillStyle(9336656, 1);
      g.fillRect(riverX - riverW / 2 - 14, 0, riverW + 28, WORLD_H);
      g.fillStyle(7232574, 1);
      g.fillRect(riverX - riverW / 2 - 4, 0, riverW + 8, WORLD_H);
      this.riverBaseTile = this.add.tileSprite(
        riverX,
        WORLD_H / 2,
        riverW,
        WORLD_H,
        "river_tile"
      );
      this.riverBaseTile.setTileScale(0.24, 0.24);
      this.riverBaseTile.setDepth(-74);
      this.riverWaveTile = this.add.tileSprite(
        riverX,
        WORLD_H / 2,
        riverW,
        WORLD_H,
        "river_tile"
      );
      this.riverWaveTile.setTileScale(-0.24, 0.24);
      this.riverWaveTile.setTilePosition(64, 48);
      this.riverWaveTile.setDepth(-73);
      this.riverWaveTile.setAlpha(0.32);
      const bankShade = this.add.graphics();
      bankShade.setDepth(-72);
      const leftWaterX = riverX - riverW / 2;
      const rightWaterX = riverX + riverW / 2;
      for (let step = 0; step < 6; step++) {
        const a = 0.22 * (1 - step / 6);
        bankShade.fillStyle(1254428, a);
        bankShade.fillRect(leftWaterX + step * 2, 0, 2, WORLD_H);
        bankShade.fillRect(rightWaterX - (step + 1) * 2, 0, 2, WORLD_H);
      }
      for (let sy = 14; sy < WORLD_H - 10; sy += 24) {
        if (sy > 466 && sy < 578) continue;
        const wOff = Math.sin(sy * 0.11) * 3;
        const eOff = Math.cos(sy * 0.13) * 3;
        bankShade.fillStyle(7232574, 0.9);
        bankShade.fillEllipse(leftWaterX - 1 + wOff, sy, 8, 16);
        bankShade.fillEllipse(rightWaterX + 1 + eOff, sy + 8, 8, 16);
      }
      const westEdge = riverX - riverW / 2 - 12;
      const eastEdge = riverX + riverW / 2 + 12;
      for (let gy = 26; gy < WORLD_H - 20; gy += 38) {
        if (gy > 455 && gy < 588) continue;
        bankShade.fillStyle(3833148, 0.92);
        bankShade.fillEllipse(westEdge - 2 + Math.sin(gy * 0.08) * 4, gy, 18, 22);
        bankShade.fillEllipse(eastEdge + 2 + Math.cos(gy * 0.08) * 4, gy + 12, 18, 22);
        bankShade.fillStyle(5677900, 0.72);
        bankShade.fillEllipse(westEdge - 5 + Math.sin(gy * 0.08) * 4, gy - 3, 12, 14);
        bankShade.fillEllipse(eastEdge + 5 + Math.cos(gy * 0.08) * 4, gy + 9, 12, 14);
      }
      const bankProps = [
        // West bank (left side of river)
        { key: "river_bush_px", x: 1080, y: 92, scale: 0.95 },
        { key: "river_reeds_px", x: 1090, y: 158 },
        { key: "river_rock_px", x: 1094, y: 224, scale: 0.9 },
        { key: "river_reeds_px", x: 1088, y: 268, flipX: true },
        { key: "river_bush_px", x: 1076, y: 378, scale: 0.88 },
        { key: "river_rock_px", x: 1092, y: 432, scale: 0.85 },
        { key: "river_reeds_px", x: 1092, y: 610 },
        { key: "river_rock_px", x: 1090, y: 668, scale: 0.95, flipX: true },
        { key: "river_bush_px", x: 1078, y: 735, scale: 0.9 },
        { key: "river_reeds_px", x: 1092, y: 848 },
        { key: "river_rock_px", x: 1094, y: 912, scale: 0.88 },
        { key: "river_bush_px", x: 1080, y: 982, scale: 0.92 },
        // East bank (right side of river)
        { key: "river_reeds_px", x: 1250, y: 84, flipX: true },
        { key: "river_rock_px", x: 1248, y: 146, scale: 0.92 },
        { key: "river_bush_px", x: 1264, y: 242, scale: 0.95 },
        { key: "river_reeds_px", x: 1252, y: 312 },
        { key: "river_rock_px", x: 1248, y: 444, scale: 0.85, flipX: true },
        { key: "river_bush_px", x: 1262, y: 604, scale: 0.9 },
        { key: "river_reeds_px", x: 1250, y: 676, flipX: true },
        { key: "river_rock_px", x: 1248, y: 742, scale: 0.95 },
        { key: "river_reeds_px", x: 1252, y: 804 },
        { key: "river_bush_px", x: 1264, y: 888, scale: 0.94 },
        { key: "river_rock_px", x: 1250, y: 966, scale: 0.88 }
      ];
      for (const bp of bankProps) {
        const spr = this.add.image(bp.x, bp.y, bp.key);
        spr.setOrigin(0.5, 0.85);
        if (bp.scale) spr.setScale(bp.scale);
        if (bp.flipX) spr.setFlipX(true);
        spr.setDepth(bp.key === "river_bush_px" ? bp.y : -66);
      }
      for (let i = 0; i < 4; i++) {
        const baseX = riverX - 42 + i * 28;
        const startY = (i * 250 + 80) % WORLD_H;
        const leaf = this.add.ellipse(baseX, startY, 7, 4, 5078079, 0.8);
        leaf.setDepth(-71);
        this.riverLeaves.push({
          obj: leaf,
          baseX,
          speed: 24 + i % 3 * 5,
          swayAmp: 6,
          swayFreq: 1.5 + i * 0.25,
          phase: i * 1.7
        });
      }
      const bx = riverX - riverW / 2 - 22;
      const bw = riverW + 44;
      const by = bridgeY - bridgeH / 2;
      const bridgeShadow = this.add.graphics();
      bridgeShadow.setDepth(-66);
      bridgeShadow.fillStyle(990229, 0.42);
      bridgeShadow.fillRoundedRect(riverX - 88, by + bridgeH - 12, 176, 18, 6);
      const bridgeImg = this.add.image(riverX, bridgeY - 2, "bridge_mogi");
      bridgeImg.setDisplaySize(244, 80);
      bridgeImg.setDepth(-65);
      const lanternOffsets = [
        { dx: -77, dy: -31 },
        { dx: 77, dy: -31 },
        { dx: -77, dy: 9 },
        { dx: 77, dy: 9 }
      ];
      for (const lo of lanternOffsets) {
        const glow = this.add.circle(riverX + lo.dx, bridgeY + lo.dy, 15, 16707722, 0.22);
        glow.setDepth(-64);
        this.lampGlows.push(glow);
      }
      const northWaterH = bridgeY - 16;
      this.addBoxCollider(riverX, northWaterH / 2, riverW, northWaterH);
      const southWaterStart = bridgeY + 16;
      const southWaterH = WORLD_H - southWaterStart;
      this.addBoxCollider(riverX, southWaterStart + southWaterH / 2, riverW, southWaterH);
      this.addBoxCollider(riverX, bridgeY - 28, 240, 24);
      this.addBoxCollider(riverX, bridgeY + 28, 240, 24);
    }
    buildLandmarksAndProps() {
      this.placeBuilding("water_tower", 185, 325, 0.46, 98, 54, -14);
      this.placeBuilding("station_eta", 350, 315, 0.52, 184, 76, -22);
      this.buildEtaWaterEffects(350, 315, 0.52);
      this.placeBuilding("station_comercial", 720, 268, 0.56, 174, 82, -24);
      this.placeBuilding("fountain", 720, 560, 0.44, 92, 54, -14);
      this.buildFountainWaterEffects(720, 560);
      this.placeBuilding("station_redes", 245, 765, 0.54, 184, 84, -22);
      this.placeBuilding("station_eletromecanica", 720, 920, 0.52, 180, 78, -22);
      this.buildRunningPumpEffect(720, 920, 0.52);
      this.placeBuilding("station_ete", 960, 778, 0.54, 186, 78, -22);
      this.buildEteWaterAndScrapers(960, 778, 0.54);
      this.placeBuilding("house_terracotta", 465, 900, 0.44, 128, 70, -20);
      this.placeBuilding("house_terracotta", 1335, 365, 0.44, 126, 70, -20);
      const trees = [
        // Around Comercial & North edge
        { key: "tree_ipe", x: 525, y: 215, scale: 0.47 },
        { key: "tree_ipe", x: 920, y: 215, scale: 0.47 },
        { key: "tree_green", x: 435, y: 140, scale: 0.43 },
        { key: "tree_green", x: 1015, y: 180, scale: 0.45 },
        // Around Reservatório & ETA
        { key: "tree_green", x: 88, y: 205, scale: 0.45 },
        { key: "tree_ipe", x: 95, y: 435, scale: 0.44 },
        // Framing Praça Central
        { key: "tree_ipe", x: 472, y: 445, scale: 0.44 },
        { key: "tree_green", x: 968, y: 430, scale: 0.44 },
        // Southwest & South edge
        { key: "tree_ipe", x: 95, y: 920, scale: 0.45 },
        { key: "tree_green", x: 335, y: 955, scale: 0.44 },
        { key: "tree_green", x: 910, y: 955, scale: 0.44 },
        // Along Rio Mogi-Guaçu (Mata Ciliar!)
        { key: "tree_green", x: 1048, y: 315, scale: 0.43 },
        { key: "tree_ipe", x: 1054, y: 945, scale: 0.44 },
        { key: "tree_green", x: 1320, y: 185, scale: 0.47 },
        { key: "tree_ipe", x: 1330, y: 660, scale: 0.47 },
        { key: "tree_green", x: 1325, y: 860, scale: 0.46 }
      ];
      for (const t of trees) {
        const shadow = this.add.ellipse(t.x, t.y - 6, 74 * (t.scale / 0.46), 26 * (t.scale / 0.46), 1718301, 0.32);
        shadow.setDepth(t.y - 25);
        const sprite = this.add.image(t.x, t.y, t.key);
        sprite.setOrigin(0.5, 0.92);
        sprite.setScale(t.scale);
        sprite.setDepth(t.y);
        this.addBoxCollider(t.x, t.y - 16, 38, 26);
      }
    }
    placeBuilding(key, x, y, scale, colW, colH, colOffsetY) {
      const shadow = this.add.ellipse(x, y - 6, colW * 1.15, colH * 0.65, 1846046, 0.28);
      shadow.setDepth(y - 40);
      const img = this.add.image(x, y, key);
      img.setOrigin(0.5, 0.94);
      img.setScale(scale);
      img.setDepth(y);
      this.addBoxCollider(x, y + colOffsetY, colW, colH);
    }
    buildFountainWaterEffects(fx, fy) {
      const baseDepth = fy + 2;
      const splashPoints = [
        { x: fx - 20, y: fy - 37 },
        { x: fx - 11, y: fy - 29 },
        { x: fx + 11, y: fy - 29 },
        { x: fx + 20, y: fy - 37 }
      ];
      splashPoints.forEach((pt, idx) => {
        const ring = this.add.ellipse(pt.x, pt.y, 12, 6, 14742270, 0);
        ring.setStrokeStyle(1.5, 16777215, 0.85);
        ring.setDepth(baseDepth);
        this.fountainRipples.push({
          ring,
          t: idx * 0.28,
          duration: 1.15,
          maxScale: 2
        });
      });
      const spoutDirs = [-1, 1, -0.55, 0.55, -0.85, 0.85];
      spoutDirs.forEach((dir, idx) => {
        const dot = this.add.circle(fx, fy - 95, idx % 2 === 0 ? 2.1 : 1.7, idx % 2 === 0 ? 16777215 : 12248829, 0.9);
        dot.setDepth(baseDepth + 1);
        this.fountainDrops.push({
          dot,
          kind: "spout",
          originX: fx,
          originY: fy - 95,
          vx: dir * 18,
          vy: -34 - idx % 2 * 6,
          gravity: 135,
          t: idx / spoutDirs.length * 0.65,
          duration: 0.65
        });
      });
      const streamOrigins = [
        { x: fx - 20, y: fy - 66 },
        { x: fx - 11, y: fy - 60 },
        { x: fx + 11, y: fy - 60 },
        { x: fx + 20, y: fy - 66 }
      ];
      streamOrigins.forEach((st, sIdx) => {
        for (let k = 0; k < 2; k++) {
          const dot = this.add.circle(st.x, st.y, 1.8, k === 0 ? 16777215 : 8246268, 0.85);
          dot.setDepth(baseDepth + 1);
          this.fountainDrops.push({
            dot,
            kind: "stream",
            originX: st.x,
            originY: st.y,
            vx: 0,
            vy: 24,
            gravity: 95,
            t: (sIdx * 0.14 + k * 0.3) % 0.6,
            duration: 0.6
          });
        }
      });
      const glintCoords = [
        { x: fx - 27, y: fy - 32 },
        { x: fx + 26, y: fy - 33 },
        { x: fx - 4, y: fy - 24 },
        { x: fx + 17, y: fy - 42 }
      ];
      for (const gPt of glintCoords) {
        const glint = this.add.rectangle(gPt.x, gPt.y, 3, 2, 16777215, 0.7);
        glint.setDepth(baseDepth + 1);
        this.fountainGlints.push(glint);
      }
    }
    buildEtaWaterEffects(ex, ey, scale) {
      const w = 512 * scale;
      const h = 256 * scale;
      const x0 = ex - w * 0.5;
      const y0 = ey - h * 0.94;
      const pt = (u, v) => ({ x: x0 + u * w, y: y0 + v * h });
      const baseDepth = ey + 1;
      const rippleSpecs = [
        // Two staggered calm rings right under the blue inlet pipe
        { u: 0.465, v: 0.37, rw: 10, rh: 5, dur: 2.8, maxS: 1.75, offset: 0 },
        { u: 0.465, v: 0.37, rw: 10, rh: 5, dur: 2.8, maxS: 1.75, offset: 1.4 },
        // Gentle slow surface ripples in the other 5 settling basins
        { u: 0.345, v: 0.465, rw: 12, rh: 6, dur: 3.6, maxS: 1.55, offset: 0.6 },
        { u: 0.255, v: 0.555, rw: 10, rh: 5, dur: 3.4, maxS: 1.5, offset: 1.9 },
        { u: 0.625, v: 0.545, rw: 11, rh: 5.5, dur: 3.2, maxS: 1.65, offset: 1.1 },
        { u: 0.525, v: 0.635, rw: 12, rh: 6, dur: 3.8, maxS: 1.5, offset: 2.4 },
        { u: 0.43, v: 0.725, rw: 10, rh: 5, dur: 3.5, maxS: 1.5, offset: 0.3 }
      ];
      for (const r of rippleSpecs) {
        const p = pt(r.u, r.v);
        const ring = this.add.ellipse(p.x, p.y, r.rw, r.rh, 14742270, 0);
        ring.setStrokeStyle(1.3, 14743551, 0.72);
        ring.setDepth(baseDepth);
        this.etaRipples.push({
          ring,
          t: r.offset,
          duration: r.dur,
          maxScale: r.maxS
        });
      }
      const basinCenters = [
        { u: 0.425, v: 0.365 },
        { u: 0.35, v: 0.46 },
        { u: 0.25, v: 0.555 },
        { u: 0.61, v: 0.535 },
        { u: 0.52, v: 0.63 },
        { u: 0.415, v: 0.72 }
      ];
      basinCenters.forEach((b, idx) => {
        const c = pt(b.u, b.v);
        for (let k = 0; k < 2; k++) {
          const shim = this.add.ellipse(
            c.x + (k === 0 ? -4 : 4),
            c.y + (k === 0 ? -2 : 2),
            k === 0 ? 10 : 7,
            k === 0 ? 3.5 : 2.5,
            14743551,
            0.35
          );
          shim.setRotation(-0.46);
          shim.setDepth(baseDepth);
          this.etaShimmers.push({
            obj: shim,
            cx: c.x + (k === 0 ? -3 : 4),
            cy: c.y + (k === 0 ? -2 : 2),
            dx: 5,
            dy: -2.5,
            phase: idx * 1.15 + k * 2.4,
            speed: 0.55 + idx % 3 * 0.1,
            // Very slow, peaceful drift
            baseAlpha: k === 0 ? 0.34 : 0.26
          });
        }
      });
    }
    buildRunningPumpEffect(bx, by, scale) {
      const srcTex = this.textures.get("station_eletromecanica");
      const srcImg = srcTex?.getSourceImage();
      const cropX = 132;
      const cropY = 444;
      const cropW = 74;
      const cropH = 56;
      if (srcImg && !this.textures.exists("running_pump_px")) {
        const tex = this.textures.createCanvas("running_pump_px", cropW, cropH);
        if (tex) {
          const ctx = tex.getContext();
          ctx.clearRect(0, 0, cropW, cropH);
          ctx.drawImage(srcImg, cropX, cropY, cropW, cropH, 0, 0, cropW, cropH);
          const imgData = ctx.getImageData(0, 0, cropW, cropH);
          const d = imgData.data;
          for (let y = 0; y < cropH; y++) {
            for (let x = 0; x < cropW; x++) {
              const worldSrcX = cropX + x;
              const worldSrcY = cropY + y;
              const o = (y * cropW + x) * 4;
              const r = d[o], g = d[o + 1], b = d[o + 2], a = d[o + 3];
              const isFrontPumpTeal = a > 40 && b > r + 15 && g > r + 10 && worldSrcX + worldSrcY >= 610;
              if (!isFrontPumpTeal) {
                d[o + 3] = 0;
              }
            }
          }
          ctx.putImageData(imgData, 0, 0);
          tex.refresh();
        }
      }
      const leftX = bx - 512 * 0.5 * scale;
      const topY = by - 512 * 0.94 * scale;
      this.runningPumpBaseX = leftX + (cropX + cropW / 2) * scale;
      this.runningPumpBaseY = topY + (cropY + cropH / 2) * scale;
      if (this.textures.exists("running_pump_px")) {
        this.runningPumpSprite = this.add.image(
          this.runningPumpBaseX,
          this.runningPumpBaseY,
          "running_pump_px"
        );
        this.runningPumpSprite.setScale(scale);
        this.runningPumpSprite.setDepth(by + 1);
      }
      const ledX = leftX + 132 * scale;
      const ledY = topY + 362 * scale;
      this.pumpLed = this.add.circle(ledX, ledY, 2.6, 2278750, 0.95);
      this.pumpLed.setStrokeStyle(1, 12318672, 0.9);
      this.pumpLed.setDepth(by + 2);
      const ring = this.add.circle(this.runningPumpBaseX + 2, this.runningPumpBaseY, 10, 8246268, 0);
      ring.setStrokeStyle(1.2, 12248829, 0.42);
      ring.setDepth(by + 2);
      this.pumpVibRings.push(ring);
    }
    buildEteWaterAndScrapers(ex, ey, scale) {
      const w = 512 * scale;
      const h = 256 * scale;
      const x0 = ex - w * 0.5;
      const y0 = ey - h * 0.94;
      const pt = (u, v) => ({ x: x0 + u * w, y: y0 + v * h });
      const baseDepth = ey + 1;
      const leftHub = pt(0.312, 0.575);
      const rightHub = pt(0.688, 0.575);
      this.eteTankCenters = [
        { cx: leftHub.x, cy: leftHub.y, rx: 41, ry: 21, speed: 0.085, angle: 0.4 },
        { cx: rightHub.x, cy: rightHub.y, rx: 41, ry: 21, speed: 0.078, angle: 2.3 }
      ];
      this.eteScraperGfx = this.add.graphics();
      this.eteScraperGfx.setDepth(baseDepth + 1);
      const eteRipples = [
        { u: 0.4, v: 0.49, rw: 9, rh: 4.5, dur: 3, maxS: 1.7, offset: 0 },
        { u: 0.4, v: 0.49, rw: 9, rh: 4.5, dur: 3, maxS: 1.7, offset: 1.5 },
        { u: 0.598, v: 0.49, rw: 9, rh: 4.5, dur: 3, maxS: 1.7, offset: 0.7 },
        { u: 0.598, v: 0.49, rw: 9, rh: 4.5, dur: 3, maxS: 1.7, offset: 2.2 },
        { u: 0.24, v: 0.63, rw: 11, rh: 5.5, dur: 3.8, maxS: 1.5, offset: 1.1 },
        { u: 0.75, v: 0.63, rw: 11, rh: 5.5, dur: 3.8, maxS: 1.5, offset: 2.6 }
      ];
      for (const r of eteRipples) {
        const p = pt(r.u, r.v);
        const ring = this.add.ellipse(p.x, p.y, r.rw, r.rh, 14482663, 0);
        ring.setStrokeStyle(1.2, 14482663, 0.62);
        ring.setDepth(baseDepth);
        this.etaRipples.push({
          ring,
          t: r.offset,
          duration: r.dur,
          maxScale: r.maxS
        });
      }
      const shimmerPts = [
        pt(0.24, 0.52),
        pt(0.35, 0.65),
        pt(0.64, 0.65),
        pt(0.76, 0.53)
      ];
      shimmerPts.forEach((sp, idx) => {
        const shim = this.add.ellipse(sp.x, sp.y, 9, 3, 14482663, 0.28);
        shim.setDepth(baseDepth);
        this.etaShimmers.push({
          obj: shim,
          cx: sp.x,
          cy: sp.y,
          dx: 4,
          dy: 2,
          phase: idx * 1.6,
          speed: 0.48,
          baseAlpha: 0.28
        });
      });
    }
    buildBirds() {
      const birdPalette = [16436245, 3718648, 16478597, 16096779, 11006928];
      const treeCenters = [
        { x: 525, y: 175 },
        { x: 920, y: 175 },
        { x: 472, y: 400 },
        { x: 968, y: 385 },
        { x: 1325, y: 615 }
      ];
      treeCenters.forEach((tc, idx) => {
        const shadow = this.add.ellipse(tc.x, tc.y + 42, 10, 4, 1452314, 0.18);
        shadow.setDepth(tc.y - 10);
        shadow.setVisible(false);
        const sprite = this.add.image(tc.x, tc.y, "bird_px");
        sprite.setTint(birdPalette[idx % birdPalette.length]);
        sprite.setScale(0.8);
        sprite.setDepth(2150);
        sprite.setVisible(false);
        this.birds.push({
          sprite,
          shadow,
          kind: "tree",
          state: "resting",
          homeX: tc.x,
          homeY: tc.y,
          startX: tc.x,
          startY: tc.y,
          targetX: tc.x,
          targetY: tc.y,
          duration: 2.2,
          vx: 0,
          vy: 0,
          altitude: 0,
          timer: import_phaser.default.Math.FloatBetween(0.8, 5.5) + idx * 0.9,
          flapSpeed: 14 + idx % 3 * 2,
          phase: idx * 1.4
        });
      });
      const groundSpots = [
        { x: 605, y: 510 },
        { x: 845, y: 505 },
        { x: 590, y: 618 },
        { x: 485, y: 620 },
        { x: 880, y: 740 },
        { x: 455, y: 315 },
        { x: 1295, y: 545 }
      ];
      groundSpots.forEach((gs, idx) => {
        const shadow = this.add.ellipse(gs.x, gs.y + 5, 11, 4, 1452314, 0.3);
        shadow.setDepth(gs.y - 2);
        const sprite = this.add.image(gs.x, gs.y, "bird_px");
        sprite.setTint(birdPalette[(idx + 2) % birdPalette.length]);
        sprite.setScale(idx % 2 === 0 ? 0.8 : -0.8, 0.8);
        sprite.setDepth(gs.y);
        this.birds.push({
          sprite,
          shadow,
          kind: "ground",
          state: "perched",
          homeX: gs.x,
          homeY: gs.y,
          startX: gs.x,
          startY: gs.y,
          targetX: gs.x,
          targetY: gs.y,
          duration: 1,
          vx: 0,
          vy: 0,
          altitude: 0,
          timer: import_phaser.default.Math.FloatBetween(0.6, 2.5),
          flapSpeed: 16,
          phase: idx * 1.1
        });
      });
    }
    buildTownDog() {
      const startX = 588;
      const startY = 510;
      const shadow = this.add.ellipse(startX, startY - 1, 30, 11, 1452314, 0.34);
      shadow.setDepth(startY - 2);
      const sprite = this.add.sprite(startX, startY, "pit_marrom", 4);
      sprite.setOrigin(0.5, 0.92);
      sprite.setScale(0.21);
      sprite.setDepth(startY);
      sprite.setInteractive({ useHandCursor: true });
      const bubbleBg = this.add.image(0, 0, "heart_bubble_px");
      const heartSprite = this.add.image(0, -3, "heart_icon_px");
      const bubbleContainer = this.add.container(startX, startY - 56, [bubbleBg, heartSprite]);
      bubbleContainer.setDepth(2100);
      bubbleContainer.setVisible(false);
      bubbleContainer.setAlpha(0);
      const plateBg = this.add.graphics();
      plateBg.fillStyle(2043711, 0.9);
      plateBg.fillRoundedRect(-62, -11, 124, 22, 6);
      plateBg.lineStyle(2, 16044940, 1);
      plateBg.strokeRoundedRect(-62, -11, 124, 22, 6);
      const plateText = this.add.text(0, 0, "\u{1F43E} Amigo da Pra\xE7a", {
        fontFamily: "Nunito, sans-serif",
        fontSize: "12px",
        fontStyle: "bold",
        color: "#fffaf0"
      }).setOrigin(0.5);
      const namePlate = this.add.container(startX, startY + 14, [plateBg, plateText]);
      namePlate.setDepth(2050);
      namePlate.setVisible(false);
      sprite.on("pointerover", () => {
        if (this.townDog) this.townDog.hovered = true;
      });
      sprite.on("pointerout", () => {
        if (this.townDog) this.townDog.hovered = false;
      });
      sprite.on("pointerdown", (pointer) => {
        if (this.phase !== "playing" || !this.townDog) return;
        pointer.event?.stopPropagation?.();
        const dist = import_phaser.default.Math.Distance.Between(
          this.player.x,
          this.player.y,
          this.townDog.sprite.x,
          this.townDog.sprite.y
        );
        if (dist <= INTERACT_RADIUS - 8) {
          this.openDogStoryCard();
        } else {
          this.moveTarget = {
            x: this.townDog.sprite.x,
            y: this.townDog.sprite.y + 18,
            autoPetDog: true
          };
          this.moveTargetRing.setPosition(this.townDog.sprite.x, this.townDog.sprite.y + 18);
          this.moveTargetRing.setVisible(true);
          this.movePrevX = this.player.x;
          this.movePrevY = this.player.y;
          this.moveStuckTimer = 0;
          this.audio.playBlip();
        }
      });
      this.townDog = {
        sprite,
        shadow,
        bubbleContainer,
        heartSprite,
        namePlate,
        hovered: false,
        facing: "right",
        state: "walk",
        waypointIdx: 1,
        targetX: 842,
        targetY: 510,
        pauseTimer: 0,
        heartShowTimer: 0,
        heartCooldown: 4.5,
        greetCooldown: 0
      };
    }
    getPlayerSheetKey() {
      return this.playerGender === "female" ? "player_female" : "player_male";
    }
    buildAnimations() {
      const genders = [
        { gender: "male", sheet: "player_male" },
        { gender: "female", sheet: "player_female" }
      ];
      const dirs = [
        { dir: "down", start: 0, end: 3 },
        { dir: "right", start: 4, end: 7 },
        { dir: "up", start: 8, end: 11 },
        { dir: "left", start: 12, end: 15 }
      ];
      for (const { gender, sheet } of genders) {
        for (const { dir, start, end } of dirs) {
          const key = `walk_${gender}_${dir}`;
          if (!this.anims.exists(key)) {
            this.anims.create({
              key,
              frames: this.anims.generateFrameNumbers(sheet, { start, end }),
              frameRate: 8,
              repeat: -1
            });
          }
        }
      }
      for (const { dir, start, end } of dirs) {
        const dogKey = `dog_walk_${dir}`;
        if (!this.anims.exists(dogKey)) {
          this.anims.create({
            key: dogKey,
            frames: this.anims.generateFrameNumbers("pit_marrom", { start, end }),
            frameRate: 7,
            repeat: -1
          });
        }
      }
    }
    buildPlayer() {
      const startX = 720;
      const startY = 675;
      this.playerShadow = this.add.ellipse(startX, startY - 2, 36, 14, 1452314, 0.38);
      this.playerShadow.setDepth(startY - 2);
      this.player = this.physics.add.sprite(startX, startY, this.getPlayerSheetKey(), 0);
      this.player.setOrigin(0.5, 0.9);
      this.player.setScale(0.28);
      this.player.setCollideWorldBounds(true);
      const body = this.player.body;
      body.setSize(96, 56, false);
      body.setOffset(80, 186);
      this.player.setDepth(startY);
      this.moveTargetRing = this.add.circle(startX, startY, 16, 3718648, 0.25);
      this.moveTargetRing.setStrokeStyle(3, 16777215, 0.85);
      this.moveTargetRing.setVisible(false);
      this.moveTargetRing.setDepth(-50);
    }
    buildNpcs() {
      for (const cfg of BARRINHA_NPCS) {
        const shadow = this.add.ellipse(cfg.x, cfg.y - 2, 36, 14, 1452314, 0.36);
        shadow.setDepth(cfg.y - 2);
        const sprite = this.add.image(cfg.x, cfg.y, cfg.spriteKey);
        sprite.setOrigin(0.5, 0.9);
        sprite.setScale(0.28);
        sprite.setDepth(cfg.y);
        sprite.setInteractive({ useHandCursor: true });
        sprite.on("pointerdown", (pointer) => {
          if (this.phase !== "playing") return;
          pointer.event?.stopPropagation?.();
          const dist = import_phaser.default.Math.Distance.Between(this.player.x, this.player.y, cfg.x, cfg.y);
          if (dist <= INTERACT_RADIUS + 18) {
            this.moveTarget = null;
            this.moveTargetRing.setVisible(false);
            this.openNpcDialog(cfg);
          } else {
            const angle = import_phaser.default.Math.Angle.Between(cfg.x, cfg.y, this.player.x, this.player.y);
            this.setMoveTarget(cfg.x + Math.cos(angle) * 66, cfg.y + Math.sin(angle) * 66, cfg.id);
          }
        });
        this.addBoxCollider(cfg.x, cfg.y - 8, 34, 24);
        const markerBg = this.add.circle(cfg.x, cfg.y - 82, 13, 16096779, 1);
        markerBg.setStrokeStyle(3, 16775920, 1);
        markerBg.setDepth(cfg.y + 40);
        const markerText = this.add.text(cfg.x, cfg.y - 82, "!", {
          fontFamily: "Silkscreen, monospace",
          fontSize: "15px",
          color: "#1f1608",
          fontStyle: "bold"
        }).setOrigin(0.5).setDepth(cfg.y + 41);
        const nameBg = this.add.rectangle(0, 0, 148, 26, 1648180, 0.92).setStrokeStyle(2, 16044940, 1);
        const nameTxt = this.add.text(0, 0, cfg.name, {
          fontFamily: "VarelaRound, sans-serif",
          fontSize: "13px",
          color: "#fffaf0"
        }).setOrigin(0.5);
        nameBg.setSize(Math.max(106, nameTxt.width + 22), 26);
        const namePlate = this.add.container(cfg.x, cfg.y - 112, [nameBg, nameTxt]);
        namePlate.setDepth(2e3);
        namePlate.setVisible(false);
        let skinColor = 14261094;
        const npcTex = this.textures.get(cfg.spriteKey);
        const npcImg = npcTex?.getSourceImage();
        if (npcImg && npcImg.width > 0 && npcImg.height > 0) {
          const tmp = document.createElement("canvas");
          tmp.width = 4;
          tmp.height = 4;
          const tctx = tmp.getContext("2d");
          if (tctx) {
            tctx.drawImage(
              npcImg,
              Math.round(npcImg.width * 0.42),
              Math.round(npcImg.height * 0.39),
              4,
              4,
              0,
              0,
              4,
              4
            );
            const p = tctx.getImageData(2, 2, 1, 1).data;
            if (p[3] > 200) {
              skinColor = p[0] << 16 | p[1] << 8 | p[2];
            }
          }
        }
        const eyeY = cfg.y - 42;
        const lidL = this.add.rectangle(-6.2, 0, 5.6, 5.4, skinColor, 1);
        const lidR = this.add.rectangle(6.2, 0, 5.6, 5.4, skinColor, 1);
        const lashL = this.add.rectangle(-6.2, 1.3, 5.2, 1.3, 2890514, 0.92);
        const lashR = this.add.rectangle(6.2, 1.3, 5.2, 1.3, 2890514, 0.92);
        const blinkOverlay = this.add.container(cfg.x, eyeY, [lidL, lidR, lashL, lashR]);
        blinkOverlay.setDepth(cfg.y + 1);
        blinkOverlay.setVisible(false);
        this.npcEntities.push({
          config: cfg,
          sprite,
          shadow,
          blinkOverlay,
          blinkTimer: import_phaser.default.Math.FloatBetween(1.8, 5.2),
          blinkDuration: 0,
          markerBg,
          markerText,
          namePlate,
          baseY: cfg.y
        });
      }
    }
    buildSignposts() {
      for (const cfg of BARRINHA_SIGNPOSTS) {
        const shadow = this.add.ellipse(cfg.x, cfg.y - 1, 28, 10, 1452314, 0.34);
        shadow.setDepth(cfg.y - 2);
        const sprite = this.add.image(cfg.x, cfg.y, "signpost_px");
        sprite.setOrigin(0.5, 0.94);
        sprite.setDepth(cfg.y);
        sprite.setInteractive({ useHandCursor: true });
        const dropBadge = this.add.image(cfg.x, cfg.y - 55, "sign_drop_px");
        dropBadge.setOrigin(0.5, 0.5);
        dropBadge.setDepth(cfg.y + 40);
        dropBadge.setInteractive({ useHandCursor: true });
        const nameBg = this.add.rectangle(0, 0, 150, 24, 4926999, 0.94).setStrokeStyle(2, 16044940, 1);
        const nameTxt = this.add.text(0, 0, `\u{1F4A7} ${cfg.title}`, {
          fontFamily: "VarelaRound, sans-serif",
          fontSize: "12px",
          color: "#fffaf0"
        }).setOrigin(0.5);
        nameBg.setSize(Math.max(118, nameTxt.width + 20), 24);
        const namePlate = this.add.container(cfg.x, cfg.y - 80, [nameBg, nameTxt]);
        namePlate.setDepth(2005);
        namePlate.setVisible(false);
        const entity = {
          config: cfg,
          sprite,
          dropBadge,
          namePlate,
          hovered: false,
          baseY: cfg.y
        };
        const onClick = (pointer) => {
          if (this.phase !== "playing") return;
          pointer.event?.stopPropagation?.();
          const dist = import_phaser.default.Math.Distance.Between(this.player.x, this.player.y, cfg.x, cfg.y);
          if (dist <= INTERACT_RADIUS) {
            this.moveTarget = null;
            this.moveTargetRing.setVisible(false);
            this.openSignpostScroll(cfg);
          } else {
            const angle = import_phaser.default.Math.Angle.Between(cfg.x, cfg.y, this.player.x, this.player.y);
            this.setMoveTarget(
              cfg.x + Math.cos(angle) * 52,
              cfg.y + Math.sin(angle) * 52,
              void 0,
              cfg.id
            );
          }
        };
        const onOver = () => {
          entity.hovered = true;
          sprite.setScale(1.1);
          dropBadge.setScale(1.14);
          namePlate.setVisible(true);
        };
        const onOut = () => {
          entity.hovered = false;
          sprite.setScale(1);
          dropBadge.setScale(1);
        };
        sprite.on("pointerdown", onClick);
        sprite.on("pointerover", onOver);
        sprite.on("pointerout", onOut);
        dropBadge.on("pointerdown", onClick);
        dropBadge.on("pointerover", onOver);
        dropBadge.on("pointerout", onOut);
        this.addBoxCollider(cfg.x, cfg.y - 6, 20, 14);
        this.signpostEntities.push(entity);
      }
    }
    setupInput() {
      const kb = this.input.keyboard;
      if (kb) {
        this.cursors = kb.createCursorKeys();
        this.keys = {
          W: kb.addKey(import_phaser.default.Input.Keyboard.KeyCodes.W),
          A: kb.addKey(import_phaser.default.Input.Keyboard.KeyCodes.A),
          S: kb.addKey(import_phaser.default.Input.Keyboard.KeyCodes.S),
          D: kb.addKey(import_phaser.default.Input.Keyboard.KeyCodes.D),
          E: kb.addKey(import_phaser.default.Input.Keyboard.KeyCodes.E),
          SPACE: kb.addKey(import_phaser.default.Input.Keyboard.KeyCodes.SPACE)
        };
      }
      this.input.on("pointerdown", (pointer) => {
        if (this.phase !== "playing") return;
        this.audio.unlockAndStartBgm();
        const worldPt = this.cameras.main.getWorldPoint(pointer.x, pointer.y);
        const clampedX = import_phaser.default.Math.Clamp(worldPt.x, 42, WORLD_W - 42);
        const clampedY = import_phaser.default.Math.Clamp(worldPt.y, 42, WORLD_H - 42);
        this.setMoveTarget(clampedX, clampedY);
      });
    }
    setMoveTarget(x, y, autoTalkNpcId, autoReadSignpostId) {
      this.moveTarget = { x, y, autoTalkNpcId, autoReadSignpostId };
      this.moveTargetRing.setPosition(x, y);
      this.moveTargetRing.setVisible(true);
      this.movePrevX = this.player?.x ?? x;
      this.movePrevY = this.player?.y ?? y;
      this.moveStuckTimer = 0;
    }
    handleResize(width, height) {
      if (!this.cameras?.main) return;
      const minDim = Math.min(width, height);
      let zoom = 1;
      if (minDim < 440) {
        zoom = 0.72;
      } else if (minDim < 620) {
        zoom = 0.85;
      } else {
        zoom = 1.02;
      }
      this.cameras.main.setZoom(zoom);
    }
    setPlayerProfile(name, gender) {
      const fallback = gender === "female" ? "Colaboradora" : "Colaborador";
      this.playerName = name.trim() || fallback;
      this.playerGender = gender;
      this.applyPlayerTexture();
      this.hud?.setProfileInputs(this.playerName, this.playerGender);
    }
    applyPlayerTexture() {
      if (!this.player) return;
      const sheetKey = this.getPlayerSheetKey();
      const idleFrames = {
        down: 0,
        right: 4,
        up: 8,
        left: 12
      };
      this.player.anims.stop();
      this.player.setTexture(sheetKey, idleFrames[this.playerFacing]);
    }
    startGame(profile) {
      if (profile) {
        const gender = profile.gender === "female" ? "female" : "male";
        const fallback = gender === "female" ? "Colaboradora" : "Colaborador";
        this.playerGender = gender;
        this.playerName = (profile.name ?? "").trim() || fallback;
        this.applyPlayerTexture();
      }
      if (this.sessionQuestions.size === 0) {
        this.initSessionQuestions();
      }
      this.hud.updatePlayerLabel(this.playerName, this.playerGender);
      this.audio.unlockAndStartBgm();
      this.audio.playBlip();
      this.phase = "playing";
      this.hud.showPlaying();
      this.hud.updateHud(
        this.correctCount,
        this.getTotalSessionQuestions(),
        this.wrongCount,
        this.completedNpcs
      );
    }
    restartGame() {
      this.audio.unlockAndStartBgm();
      this.audio.playBlip();
      this.correctCount = 0;
      this.wrongCount = 0;
      this.completedNpcs.clear();
      this.wrongAttemptsByNpc.clear();
      this.initSessionQuestions();
      this.activeNpcId = null;
      this.moveTarget = null;
      this.moveTargetRing.setVisible(false);
      this.player.setPosition(720, 675);
      this.player.setVelocity(0, 0);
      this.playerFacing = "down";
      this.applyPlayerTexture();
      for (const ent of this.npcEntities) {
        ent.markerBg.setFillStyle(16096779, 1);
        ent.markerText.setText("!");
        ent.markerText.setColor("#1f1608");
      }
      this.phase = "title";
      this.hud.updateHud(0, this.getTotalSessionQuestions(), 0, this.completedNpcs);
      this.hud.showTitle(true);
    }
    openNpcDialog(npc) {
      if (this.phase !== "playing") return;
      this.phase = "quiz";
      this.activeNpcId = npc.id;
      this.player.setVelocity(0, 0);
      this.stopPlayerWalkAnim();
      this.audio.playDialog();
      const questions = this.sessionQuestions.get(npc.id) ?? selectRandomQuestions(npc.questions, QUESTIONS_PER_AREA);
      this.sessionQuestions.set(npc.id, questions);
      const startIndex = this.answeredByNpc.get(npc.id) ?? 0;
      this.hud.openDialog(npc, questions, startIndex, this.completedNpcs.has(npc.id));
    }
    openSignpostScroll(signpost) {
      if (this.phase !== "playing") return;
      this.phase = "quiz";
      this.player.setVelocity(0, 0);
      this.stopPlayerWalkAnim();
      this.audio.playDialog();
      this.hud.openSignpost(signpost);
    }
    openDogStoryCard() {
      if (this.phase !== "playing") return;
      this.phase = "quiz";
      this.moveTarget = null;
      this.moveTargetRing.setVisible(false);
      this.player.setVelocity(0, 0);
      this.stopPlayerWalkAnim();
      this.audio.playDialog();
      if (this.townDog) {
        this.townDog.heartShowTimer = 3.6;
        this.townDog.heartCooldown = import_phaser.default.Math.FloatBetween(7, 12);
        this.townDog.state = "pause";
        this.townDog.pauseTimer = 3;
      }
      this.hud.openDogStory();
    }
    handleSignpostClosed() {
      if (this.phase === "quiz" && !this.activeNpcId) {
        this.phase = "playing";
        if (this.townDog && this.isNearDog) {
          this.townDog.heartShowTimer = 3.4;
          this.townDog.heartCooldown = import_phaser.default.Math.FloatBetween(7.5, 13);
        }
      }
    }
    interactNearest() {
      if (this.phase !== "playing") return false;
      if (this.nearestNpc) {
        this.openNpcDialog(this.nearestNpc.config);
        return true;
      }
      if (this.nearestSignpost) {
        this.openSignpostScroll(this.nearestSignpost.config);
        return true;
      }
      if (this.isNearDog) {
        this.openDogStoryCard();
        return true;
      }
      return false;
    }
    handleAnswerAttempt(npc, questionIndex, optionIndex) {
      const questions = this.sessionQuestions.get(npc.id) ?? [];
      const currentAnswered = this.answeredByNpc.get(npc.id) ?? 0;
      const question = questions[questionIndex];
      if (!question || this.completedNpcs.has(npc.id) || questionIndex < currentAnswered) {
        return {
          correct: true,
          alreadyCompleted: true,
          areaCompleted: this.completedNpcs.has(npc.id),
          allCompleted: this.completedNpcs.size >= BARRINHA_NPCS.length,
          hasNextQuestion: currentAnswered < questions.length,
          nextQuestionIndex: currentAnswered,
          penalized: false,
          chancesLeft: 2
        };
      }
      const isCorrect = optionIndex === question.correctIndex;
      let areaCompleted = false;
      let nextQuestionIndex = questionIndex;
      let penalized = false;
      let chancesLeft = 2;
      if (isCorrect) {
        this.correctCount += 1;
        if ((this.currentQuestionWrongCount.get(npc.id) ?? 0) === 0) {
          this.firstTryByNpc.set(npc.id, (this.firstTryByNpc.get(npc.id) ?? 0) + 1);
        }
        this.currentQuestionWrongCount.set(npc.id, 0);
        nextQuestionIndex = questionIndex + 1;
        this.answeredByNpc.set(npc.id, nextQuestionIndex);
        areaCompleted = nextQuestionIndex >= questions.length;
        this.audio.playCorrect();
        if (areaCompleted) {
          this.completedNpcs.add(npc.id);
          this.markNpcCompleted(npc.id);
          this.spawnConfetti(npc.x, npc.y - 45);
          this.spawnConfetti(this.player.x, this.player.y - 45);
        }
        if (typeof navigator !== "undefined" && navigator.vibrate) {
          navigator.vibrate(18);
        }
      } else {
        const wrongsOnThisQ = (this.currentQuestionWrongCount.get(npc.id) ?? 0) + 1;
        this.currentQuestionWrongCount.set(npc.id, wrongsOnThisQ);
        chancesLeft = Math.max(0, 2 - wrongsOnThisQ);
        penalized = wrongsOnThisQ >= 2;
        if (penalized) {
          this.wrongCount += 1;
          this.wrongAttemptsByNpc.set(npc.id, (this.wrongAttemptsByNpc.get(npc.id) ?? 0) + 1);
        }
        this.audio.playWrong();
        if (typeof navigator !== "undefined" && navigator.vibrate) {
          navigator.vibrate([12, 30, 12]);
        }
      }
      this.hud.updateHud(
        this.correctCount,
        this.getTotalSessionQuestions(),
        this.wrongCount,
        this.completedNpcs
      );
      return {
        correct: isCorrect,
        alreadyCompleted: false,
        areaCompleted,
        allCompleted: this.completedNpcs.size >= BARRINHA_NPCS.length,
        hasNextQuestion: isCorrect && nextQuestionIndex < questions.length,
        nextQuestionIndex,
        penalized,
        chancesLeft
      };
    }
    buildFinalReportData() {
      const totalAreas = BARRINHA_NPCS.length;
      const totalQuestions = this.getTotalSessionQuestions();
      const grade = computeFinalGrade(this.correctCount, this.wrongCount, totalQuestions);
      const { rank, message } = getPerformanceRank(grade);
      let firstTryCount = 0;
      const areas = BARRINHA_NPCS.map((npc) => {
        const qs = this.sessionQuestions.get(npc.id) ?? [];
        const firstTry = this.firstTryByNpc.get(npc.id) ?? 0;
        firstTryCount += firstTry;
        return {
          npcId: npc.id,
          landmark: npc.landmark,
          npcName: npc.name,
          npcRole: npc.role,
          badgeName: npc.badge.name,
          badgeIcon: npc.badge.icon,
          questionsTotal: qs.length,
          questionsAnswered: this.answeredByNpc.get(npc.id) ?? 0,
          firstTryCorrect: firstTry,
          wrongAttempts: this.wrongAttemptsByNpc.get(npc.id) ?? 0,
          completed: this.completedNpcs.has(npc.id)
        };
      });
      return {
        playerName: this.playerName,
        playerGender: this.playerGender,
        completedAt: /* @__PURE__ */ new Date(),
        correctCount: this.correctCount,
        firstTryCount,
        wrongCount: this.wrongCount,
        totalQuestions,
        completedAreas: this.completedNpcs.size,
        totalAreas,
        grade,
        rank,
        message,
        areas
      };
    }
    handleDialogClosed(triggerReport) {
      this.activeNpcId = null;
      if (triggerReport) {
        this.phase = "gameover";
        this.audio.playFanfare();
        this.spawnConfetti(this.player.x, this.player.y - 60);
        this.hud.showReport(this.buildFinalReportData());
      } else {
        this.phase = "playing";
      }
    }
    markNpcCompleted(npcId) {
      const ent = this.npcEntities.find((n) => n.config.id === npcId);
      if (!ent) return;
      ent.markerBg.setFillStyle(2278750, 1);
      ent.markerText.setText("\u2713");
      ent.markerText.setColor("#ffffff");
    }
    spawnConfetti(x, y) {
      const colors = [16436245, 3462041, 3718648, 16478597, 10980346, 16486972];
      for (let i = 0; i < 28; i++) {
        const piece = this.add.image(x, y, "confetti_sq");
        piece.setTint(colors[i % colors.length]);
        piece.setScale(import_phaser.default.Math.FloatBetween(0.55, 1.1));
        piece.setDepth(2500);
        const angle = import_phaser.default.Math.FloatBetween(-Math.PI, 0);
        const speed = import_phaser.default.Math.FloatBetween(55, 145);
        const tx = x + Math.cos(angle) * speed;
        const ty = y + Math.sin(angle) * speed - import_phaser.default.Math.FloatBetween(15, 50);
        this.tweens.add({
          targets: piece,
          x: tx,
          y: ty + 115,
          angle: import_phaser.default.Math.Between(-360, 360),
          alpha: { from: 1, to: 0 },
          duration: import_phaser.default.Math.Between(750, 1250),
          ease: "Cubic.easeOut",
          onComplete: () => piece.destroy()
        });
      }
    }
    teleportNearNpc(npcId) {
      const ent = this.npcEntities.find((n) => n.config.id === npcId);
      if (!ent) return false;
      this.moveTarget = null;
      this.moveTargetRing.setVisible(false);
      this.player.setPosition(ent.config.x, ent.config.y + 52);
      this.player.setVelocity(0, 0);
      this.updateNpcProximity();
      return true;
    }
    getStateSnapshot() {
      const totalQuestions = this.getTotalSessionQuestions();
      const grade = computeFinalGrade(this.correctCount, this.wrongCount, totalQuestions);
      const { rank } = getPerformanceRank(grade);
      return {
        screen: this.phase === "quiz" ? "playing" : this.phase,
        phase: this.phase,
        score: Math.round(grade * 10),
        lives: 1,
        correctCount: this.correctCount,
        wrongCount: this.wrongCount,
        answeredCount: this.correctCount,
        totalQuestions,
        completedAreas: this.completedNpcs.size,
        totalNpcs: BARRINHA_NPCS.length,
        activeNpcId: this.activeNpcId,
        grade,
        rank,
        playerName: this.playerName,
        playerGender: this.playerGender,
        player: {
          x: Math.round(this.player?.x ?? 720),
          y: Math.round(this.player?.y ?? 675),
          facing: this.playerFacing
        }
      };
    }
    update(_time, delta) {
      const dt = Math.min(delta, 50) / 1e3;
      this.elapsedTime += dt;
      this.updateAmbientWorld(dt);
      if (this.phase !== "playing") {
        if (this.player?.body) {
          this.player.setVelocity(0, 0);
        }
        return;
      }
      this.updatePlayerMovement(dt);
      this.updateNpcProximity();
      this.checkInteractInput();
    }
    updateAmbientWorld(dt) {
      if (this.riverBaseTile) {
        this.riverBaseTile.tilePositionY -= 26 * dt;
        this.riverBaseTile.tilePositionX = Math.sin(this.elapsedTime * 0.75) * 4;
      }
      if (this.riverWaveTile) {
        this.riverWaveTile.tilePositionY -= 38 * dt;
        this.riverWaveTile.tilePositionX = 64 + Math.cos(this.elapsedTime * 0.95) * 6;
        this.riverWaveTile.setAlpha(0.26 + Math.sin(this.elapsedTime * 1.6) * 0.08);
      }
      for (const lf of this.riverLeaves) {
        lf.obj.y += lf.speed * dt;
        if (lf.obj.y > WORLD_H + 16) lf.obj.y = -16;
        lf.obj.x = lf.baseX + Math.sin(this.elapsedTime * lf.swayFreq + lf.phase) * lf.swayAmp;
        lf.obj.setRotation(Math.sin(this.elapsedTime * 1.6 + lf.phase) * 0.45);
      }
      this.nextFishTimer -= dt;
      if (this.nextFishTimer <= 0) {
        this.nextFishTimer = import_phaser.default.Math.FloatBetween(5, 10.5);
        this.spawnJumpingFish();
      }
      this.updateJumpingFishes(dt);
      if (!this.activeFrog) {
        this.nextFrogTimer -= dt;
        if (this.nextFrogTimer <= 0) {
          this.spawnHoppingFrog();
        }
      } else {
        this.updateHoppingFrog(dt);
      }
      this.updateRiverSplashes(dt);
      for (let i = 0; i < this.npcEntities.length; i++) {
        const ent = this.npcEntities[i];
        const breath = Math.sin(this.elapsedTime * 2.3 + i * 1.4);
        ent.sprite.y = ent.baseY;
        ent.sprite.setScale(0.28 * (1 - breath * 7e-3), 0.28 * (1 + breath * 0.016));
        ent.blinkOverlay.y = ent.baseY - 42 - breath * 0.65;
        if (ent.blinkDuration > 0) {
          ent.blinkDuration -= dt;
          if (ent.blinkDuration <= 0) {
            ent.blinkOverlay.setVisible(false);
          }
        } else {
          ent.blinkTimer -= dt;
          if (ent.blinkTimer <= 0) {
            ent.blinkOverlay.setVisible(true);
            ent.blinkDuration = 0.13;
            ent.blinkTimer = import_phaser.default.Math.FloatBetween(2.8, 6.2);
          }
        }
        const markerY = ent.baseY - 82 + Math.sin(this.elapsedTime * 4.5 + i) * 3.5;
        ent.markerBg.y = markerY;
        ent.markerText.y = markerY;
      }
      for (let i = 0; i < this.signpostEntities.length; i++) {
        const sp = this.signpostEntities[i];
        const badgeY = sp.baseY - 55 + Math.sin(this.elapsedTime * 3.5 + i * 0.9) * 2.5;
        sp.dropBadge.y = badgeY;
      }
      for (let i = 0; i < this.lampGlows.length; i++) {
        const glow = this.lampGlows[i];
        const pulse = 0.16 + Math.sin(this.elapsedTime * 2.4 + i * 1.1) * 0.05;
        glow.setAlpha(pulse);
        glow.setScale(0.95 + Math.sin(this.elapsedTime * 2.4 + i * 1.1) * 0.08);
      }
      for (const drop of this.fountainDrops) {
        drop.t = (drop.t + dt) % drop.duration;
        const p = drop.t / drop.duration;
        const x = drop.originX + drop.vx * drop.t;
        const y = drop.originY + drop.vy * drop.t + 0.5 * drop.gravity * drop.t * drop.t;
        drop.dot.setPosition(x, y);
        const alpha = p < 0.15 ? p / 0.15 : p > 0.8 ? (1 - p) / 0.2 : 0.9;
        drop.dot.setAlpha(alpha);
      }
      for (const rip of this.fountainRipples) {
        rip.t = (rip.t + dt) % rip.duration;
        const p = rip.t / rip.duration;
        rip.ring.setScale(0.35 + p * rip.maxScale);
        rip.ring.setAlpha((1 - p) * 0.72);
      }
      for (let i = 0; i < this.fountainGlints.length; i++) {
        const glint = this.fountainGlints[i];
        const twinkle = 0.15 + Math.max(0, Math.sin(this.elapsedTime * 4.2 + i * 1.9)) * 0.8;
        glint.setAlpha(twinkle);
      }
      for (const rip of this.etaRipples) {
        rip.t = (rip.t + dt) % rip.duration;
        const p = rip.t / rip.duration;
        rip.ring.setScale(0.3 + p * rip.maxScale);
        const fadeIn = Math.min(1, p / 0.2);
        const fadeOut = Math.max(0, 1 - p);
        rip.ring.setAlpha(fadeIn * fadeOut * 0.62);
      }
      for (const sh of this.etaShimmers) {
        const wave = Math.sin(this.elapsedTime * sh.speed + sh.phase);
        sh.obj.setPosition(sh.cx + wave * sh.dx, sh.cy + wave * sh.dy);
        const breathe = 0.45 + 0.55 * Math.sin(this.elapsedTime * (sh.speed * 1.3) + sh.phase + 0.8);
        sh.obj.setAlpha(sh.baseAlpha * breathe);
      }
      if (this.eteScraperGfx && this.eteTankCenters.length > 0) {
        const g = this.eteScraperGfx;
        g.clear();
        for (const tank of this.eteTankCenters) {
          tank.angle += tank.speed * dt;
          const a = tank.angle;
          const tipX = tank.cx + Math.cos(a) * tank.rx;
          const tipY = tank.cy + Math.sin(a) * tank.ry;
          const wakeA = a - Math.sign(tank.speed) * 0.22;
          const wakeX = tank.cx + Math.cos(wakeA) * (tank.rx * 0.82);
          const wakeY = tank.cy + Math.sin(wakeA) * (tank.ry * 0.82);
          g.lineStyle(2, 14743551, 0.28);
          g.beginPath();
          g.moveTo(tank.cx + Math.cos(wakeA) * 11, tank.cy + Math.sin(wakeA) * 6);
          g.lineTo(wakeX, wakeY);
          g.strokePath();
          g.lineStyle(4, 992284, 0.3);
          g.beginPath();
          g.moveTo(tank.cx, tank.cy + 3);
          g.lineTo(tipX, tipY + 3);
          g.strokePath();
          g.lineStyle(4, 3359061, 1);
          g.beginPath();
          g.moveTo(tank.cx, tank.cy);
          g.lineTo(tipX, tipY);
          g.strokePath();
          g.lineStyle(2, 13358561, 0.95);
          g.beginPath();
          g.moveTo(tank.cx, tank.cy - 1);
          g.lineTo(tipX, tipY - 1);
          g.strokePath();
          g.lineStyle(1.4, 16436245, 0.9);
          g.beginPath();
          g.moveTo(tank.cx, tank.cy - 3);
          g.lineTo(tipX, tipY - 3);
          g.strokePath();
          g.fillStyle(4674921, 1);
          g.fillCircle(tank.cx, tank.cy - 1, 4);
          g.fillStyle(9741240, 1);
          g.fillCircle(tank.cx, tank.cy - 2, 2);
        }
      }
      if (this.phase === "playing" && this.player) {
        for (const fb of this.flowerbeds) {
          if (fb.cooldown > 0) fb.cooldown = Math.max(0, fb.cooldown - dt);
          const dist = import_phaser.default.Math.Distance.Between(this.player.x, this.player.y, fb.x, fb.y);
          const isOnFlowers = dist <= 46;
          if (isOnFlowers && (Math.abs(this.player.body?.velocity.x ?? 0) > 8 || Math.abs(this.player.body?.velocity.y ?? 0) > 8)) {
            fb.swayAmp = Math.max(fb.swayAmp, 0.95);
          }
          const isNear = dist <= 64;
          if (isNear && !fb.wasPlayerNear && fb.cooldown <= 0) {
            fb.cooldown = 2.5;
            fb.swayAmp = Math.max(fb.swayAmp, 0.7);
            if (Math.random() < 0.1) {
              this.spawnButterflies(fb.x, fb.y);
            }
          }
          fb.wasPlayerNear = isNear;
        }
      }
      for (const fb of this.flowerbeds) {
        if (fb.swayAmp > 0.01) {
          fb.swayPhase += dt * 13;
          fb.swayAmp = Math.max(0, fb.swayAmp - dt * 2);
          const w = Math.sin(fb.swayPhase) * fb.swayAmp;
          fb.sprite.setRotation(w * 0.04);
          fb.sprite.setScale(1 + Math.abs(w) * 0.028, 1 - Math.abs(w) * 0.022);
        } else {
          fb.sprite.setRotation(0);
          fb.sprite.setScale(1, 1);
        }
      }
      if (this.runningPumpSprite) {
        const vibX = Math.sin(this.elapsedTime * 54) * 0.42;
        const vibY = Math.cos(this.elapsedTime * 66) * 0.25;
        this.runningPumpSprite.setPosition(this.runningPumpBaseX + vibX, this.runningPumpBaseY + vibY);
      }
      if (this.pumpLed) {
        const blink = 0.55 + 0.45 * Math.sin(this.elapsedTime * 4.5);
        this.pumpLed.setAlpha(blink);
      }
      for (let i = 0; i < this.pumpVibRings.length; i++) {
        const ring = this.pumpVibRings[i];
        const p = (this.elapsedTime * 1.05 + i * 0.5) % 1;
        ring.setScale(0.6 + p * 0.9);
        ring.setAlpha((1 - p) * 0.28);
      }
      this.updateBirds(dt);
      this.updateTownDog(dt);
      for (let i = this.butterflies.length - 1; i >= 0; i--) {
        const bf = this.butterflies[i];
        bf.age += dt;
        if (bf.age >= bf.maxAge) {
          bf.sprite.destroy();
          this.butterflies.splice(i, 1);
          continue;
        }
        const wobble = Math.sin(bf.age * bf.wobbleFreq + bf.phase) * bf.wobbleAmp;
        bf.sprite.x += (bf.vx + wobble) * dt;
        bf.sprite.y += (bf.vy + Math.cos(bf.age * bf.wobbleFreq * 0.8 + bf.phase) * 14) * dt;
        const flap = 0.35 + Math.abs(Math.sin(bf.age * bf.flapSpeed + bf.phase)) * 0.65;
        bf.sprite.setScale(flap * 0.85, 0.85);
        const fadeIn = Math.min(1, bf.age / 0.25);
        const fadeOut = Math.min(1, (bf.maxAge - bf.age) / 0.65);
        bf.sprite.setAlpha(fadeIn * fadeOut);
      }
    }
    spawnButterflies(x, y) {
      const palette = [16436245, 3718648, 16020150, 16486972, 12616956, 16776171];
      const count = import_phaser.default.Math.Between(2, 3);
      for (let i = 0; i < count; i++) {
        const sprite = this.add.image(
          x + import_phaser.default.Math.Between(-18, 18),
          y + import_phaser.default.Math.Between(-10, 10),
          "butterfly_px"
        );
        sprite.setTint(palette[import_phaser.default.Math.Between(0, palette.length - 1)]);
        sprite.setDepth(2200);
        sprite.setAlpha(0);
        const angle = import_phaser.default.Math.FloatBetween(-Math.PI * 0.88, -Math.PI * 0.12);
        const speed = import_phaser.default.Math.FloatBetween(38, 66);
        this.butterflies.push({
          sprite,
          age: 0,
          maxAge: import_phaser.default.Math.FloatBetween(2.6, 3.8),
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          wobbleFreq: import_phaser.default.Math.FloatBetween(4.5, 7.5),
          wobbleAmp: import_phaser.default.Math.FloatBetween(18, 34),
          flapSpeed: import_phaser.default.Math.FloatBetween(14, 20),
          phase: import_phaser.default.Math.FloatBetween(0, Math.PI * 2)
        });
      }
    }
    spawnRiverSplash(x, y, scale = 1) {
      const ring = this.add.ellipse(x, y, 16 * scale, 8 * scale, 14742270, 0);
      ring.setStrokeStyle(2, 15661035, 0.9);
      ring.setDepth(-68);
      const drops = [];
      const count = 5;
      for (let i = 0; i < count; i++) {
        const dot = this.add.circle(x, y, 2 * scale, 15661035, 0.9);
        dot.setDepth(-67);
        const ang = import_phaser.default.Math.FloatBetween(-Math.PI * 0.85, -Math.PI * 0.15);
        const spd = import_phaser.default.Math.FloatBetween(26, 52) * scale;
        drops.push({ dot, vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd });
      }
      this.riverSplashes.push({ ring, drops, age: 0, duration: 0.72 });
    }
    updateRiverSplashes(dt) {
      for (let i = this.riverSplashes.length - 1; i >= 0; i--) {
        const sp = this.riverSplashes[i];
        sp.age += dt;
        if (sp.age >= sp.duration) {
          sp.ring.destroy();
          for (const d of sp.drops) d.dot.destroy();
          this.riverSplashes.splice(i, 1);
          continue;
        }
        const p = sp.age / sp.duration;
        sp.ring.setScale(0.45 + p * 1.9);
        sp.ring.setAlpha(1 - p);
        for (const d of sp.drops) {
          d.vy += 155 * dt;
          d.dot.x += d.vx * dt;
          d.dot.y += d.vy * dt;
          d.dot.setAlpha(Math.max(0, 1 - p * 1.15));
        }
      }
    }
    spawnJumpingFish() {
      const x = import_phaser.default.Math.Between(1122, 1218);
      let y = import_phaser.default.Math.Between(80, WORLD_H - 80);
      if (y > 455 && y < 590) {
        y = y < 522 ? 430 : 615;
      }
      const dir = Math.random() < 0.5 ? 1 : -1;
      const sprite = this.add.image(x, y, "fish_px");
      sprite.setDepth(-66);
      sprite.setScale(dir < 0 ? -0.95 : 0.95, 0.95);
      this.spawnRiverSplash(x, y, 0.8);
      const duration = import_phaser.default.Math.FloatBetween(0.72, 0.92);
      const gravity = 230;
      const vy = -0.5 * gravity * duration;
      const vx = dir * import_phaser.default.Math.FloatBetween(24, 38);
      this.jumpingFishes.push({
        sprite,
        startX: x,
        startY: y,
        vx,
        vy,
        gravity,
        age: 0,
        duration
      });
    }
    updateJumpingFishes(dt) {
      for (let i = this.jumpingFishes.length - 1; i >= 0; i--) {
        const f = this.jumpingFishes[i];
        f.age += dt;
        if (f.age >= f.duration) {
          const landX = f.startX + f.vx * f.duration;
          this.spawnRiverSplash(landX, f.startY, 1);
          f.sprite.destroy();
          this.jumpingFishes.splice(i, 1);
          continue;
        }
        const curX = f.startX + f.vx * f.age;
        const curY = f.startY + f.vy * f.age + 0.5 * f.gravity * f.age * f.age;
        const curVy = f.vy + f.gravity * f.age;
        f.sprite.setPosition(curX, curY);
        const pitch = Math.atan2(curVy, Math.abs(f.vx));
        f.sprite.setRotation(f.vx >= 0 ? pitch : -pitch);
        const p = f.age / f.duration;
        const alpha = p < 0.1 ? p / 0.1 : p > 0.88 ? (1 - p) / 0.12 : 1;
        f.sprite.setAlpha(alpha);
      }
    }
    spawnHoppingFrog() {
      const startX = import_phaser.default.Math.Between(1292, 1326);
      const northZone = Math.random() < 0.38;
      const startY = northZone ? import_phaser.default.Math.Between(115, 255) : import_phaser.default.Math.Between(630, 920);
      const shadow = this.add.ellipse(startX, startY + 5, 16, 6, 1452314, 0.32);
      shadow.setDepth(startY - 2);
      const sprite = this.add.image(startX, startY, "frog_px");
      sprite.setOrigin(0.5, 0.85);
      sprite.setDepth(startY);
      this.activeFrog = {
        sprite,
        shadow,
        state: "pause",
        timer: 0.35,
        hopDuration: 0.34,
        hopsLeft: import_phaser.default.Math.Between(3, 4),
        startX,
        startY,
        targetX: startX,
        targetY: startY,
        hopHeight: 16,
        finalLeap: false
      };
    }
    updateHoppingFrog(dt) {
      const frog = this.activeFrog;
      if (!frog) return;
      if (frog.state === "pause") {
        frog.timer -= dt;
        frog.sprite.setScale(1.04, 0.94);
        if (frog.timer <= 0) {
          frog.startX = frog.sprite.x;
          frog.startY = frog.shadow.y - 5;
          const willReachRiver = frog.startX - 30 <= 1236 || frog.hopsLeft <= 1;
          frog.finalLeap = willReachRiver;
          frog.targetX = willReachRiver ? import_phaser.default.Math.Between(1214, 1230) : frog.startX - import_phaser.default.Math.Between(22, 28);
          frog.targetY = frog.startY + import_phaser.default.Math.Between(-6, 6);
          frog.hopDuration = willReachRiver ? 0.44 : 0.32;
          frog.hopHeight = willReachRiver ? 24 : 15;
          frog.timer = 0;
          frog.state = "hop";
        }
        return;
      }
      frog.timer += dt;
      const p = Math.min(1, frog.timer / frog.hopDuration);
      const curX = import_phaser.default.Math.Linear(frog.startX, frog.targetX, p);
      const groundY = import_phaser.default.Math.Linear(frog.startY, frog.targetY, p);
      const arcY = Math.sin(p * Math.PI) * frog.hopHeight;
      frog.sprite.setPosition(curX, groundY - arcY);
      frog.sprite.setDepth(groundY);
      frog.shadow.setPosition(curX, groundY + 5);
      frog.shadow.setDepth(groundY - 2);
      frog.shadow.setScale(1 - Math.sin(p * Math.PI) * 0.35);
      const stretch = 1 + Math.sin(p * Math.PI) * 0.16;
      frog.sprite.setScale(stretch, 1 / Math.sqrt(stretch));
      if (p >= 1) {
        if (frog.finalLeap) {
          this.spawnRiverSplash(frog.targetX, frog.targetY, 0.95);
          frog.sprite.destroy();
          frog.shadow.destroy();
          this.activeFrog = null;
          this.nextFrogTimer = import_phaser.default.Math.FloatBetween(8.5, 15);
        } else {
          frog.hopsLeft -= 1;
          frog.state = "pause";
          frog.timer = import_phaser.default.Math.FloatBetween(0.32, 0.58);
          frog.shadow.setScale(1);
        }
      }
    }
    updateBirds(dt) {
      const px = this.player?.x ?? -999;
      const py = this.player?.y ?? -999;
      for (const b of this.birds) {
        if (b.kind === "tree") {
          if (b.state === "resting") {
            b.timer -= dt;
            if (b.timer <= 0) {
              const flyIn = Math.random() < 0.5;
              const side = Math.random() < 0.5 ? -1 : 1;
              b.duration = import_phaser.default.Math.FloatBetween(1.9, 2.7);
              b.timer = 0;
              if (flyIn) {
                b.state = "arriving";
                b.startX = b.homeX + side * import_phaser.default.Math.Between(140, 220);
                b.startY = b.homeY - import_phaser.default.Math.Between(120, 175);
                b.targetX = b.homeX + import_phaser.default.Math.Between(-12, 12);
                b.targetY = b.homeY + import_phaser.default.Math.Between(-8, 8);
              } else {
                b.state = "departing";
                b.startX = b.homeX + import_phaser.default.Math.Between(-10, 10);
                b.startY = b.homeY + import_phaser.default.Math.Between(-6, 6);
                b.targetX = b.homeX + side * import_phaser.default.Math.Between(150, 230);
                b.targetY = b.homeY - import_phaser.default.Math.Between(125, 185);
              }
              b.sprite.setVisible(true);
              b.shadow.setVisible(true);
            }
            continue;
          }
          b.timer += dt;
          const p = Math.min(1, b.timer / b.duration);
          const ease = b.state === "arriving" ? 1 - Math.pow(1 - p, 2) : p * p;
          const curX = import_phaser.default.Math.Linear(b.startX, b.targetX, ease);
          const curY = import_phaser.default.Math.Linear(b.startY, b.targetY, ease) + Math.sin(p * Math.PI) * (b.state === "arriving" ? 14 : -18);
          const dir = b.targetX >= b.startX ? 1 : -1;
          const flap = 0.55 + Math.abs(Math.sin(b.timer * b.flapSpeed + b.phase)) * 0.45;
          const sizeScale = b.state === "arriving" ? 0.9 - p * 0.25 : 0.65 + p * 0.28;
          const alpha = b.state === "arriving" ? p < 0.2 ? p / 0.2 : p > 0.8 ? (1 - p) / 0.2 : 1 : p < 0.15 ? p / 0.15 : p > 0.75 ? (1 - p) / 0.25 : 1;
          b.sprite.setPosition(curX, curY);
          b.sprite.setScale(dir * sizeScale, sizeScale * flap);
          b.sprite.setAlpha(Math.max(0, Math.min(1, alpha)));
          b.shadow.setPosition(curX, curY + 42);
          b.shadow.setAlpha(Math.max(0, alpha * 0.18));
          if (p >= 1) {
            b.state = "resting";
            b.timer = import_phaser.default.Math.FloatBetween(3.5, 8);
            b.sprite.setVisible(false);
            b.shadow.setVisible(false);
          }
          continue;
        }
        if (b.state === "perched") {
          b.timer -= dt;
          const hop = b.timer < 0.2 ? Math.sin(b.timer / 0.2 * Math.PI) * 4 : 0;
          b.sprite.setPosition(b.homeX, b.homeY - hop);
          b.sprite.setDepth(b.homeY);
          b.shadow.setPosition(b.homeX, b.homeY + 5);
          b.shadow.setAlpha(0.3);
          if (b.timer <= 0) {
            b.timer = import_phaser.default.Math.FloatBetween(1.4, 3.6);
            if (Math.random() < 0.45) {
              b.sprite.setScale(-b.sprite.scaleX, 0.8);
            }
          }
          if (this.phase === "playing") {
            const dist = import_phaser.default.Math.Distance.Between(px, py, b.homeX, b.homeY);
            if (dist <= 92) {
              b.state = "flying";
              b.timer = 0;
              const awayAng = import_phaser.default.Math.Angle.Between(px, py, b.homeX, b.homeY) + import_phaser.default.Math.FloatBetween(-0.45, 0.45);
              const spd = import_phaser.default.Math.FloatBetween(115, 160);
              b.vx = Math.cos(awayAng) * spd;
              b.vy = Math.sin(awayAng) * spd * 0.55 - 55;
              b.altitude = 0;
              b.sprite.setDepth(2250);
            }
          }
        } else if (b.state === "flying") {
          b.timer += dt;
          b.altitude += 68 * dt;
          b.sprite.x += b.vx * dt;
          b.sprite.y += b.vy * dt;
          b.shadow.setPosition(b.sprite.x, b.sprite.y + b.altitude + 5);
          b.shadow.setAlpha(Math.max(0, 0.26 - b.timer * 0.14));
          const flap = 0.5 + Math.abs(Math.sin(b.timer * 20 + b.phase)) * 0.55;
          b.sprite.setScale(b.vx >= 0 ? 0.82 : -0.82, 0.82 * flap);
          const fadeOut = b.timer > 1.8 ? Math.max(0, 1 - (b.timer - 1.8) / 0.8) : 1;
          b.sprite.setAlpha(fadeOut);
          if (b.timer >= 2.6) {
            b.state = "returning";
            b.timer = import_phaser.default.Math.FloatBetween(6, 10.5);
            b.sprite.setVisible(false);
            b.shadow.setVisible(false);
          }
        } else if (b.state === "landing") {
          b.timer += dt;
          const p = Math.min(1, b.timer / b.duration);
          const ease = 1 - Math.pow(1 - p, 2);
          const curX = import_phaser.default.Math.Linear(b.startX, b.targetX, ease);
          const curY = import_phaser.default.Math.Linear(b.startY, b.targetY, ease) + Math.sin(p * Math.PI) * 10;
          const groundY = import_phaser.default.Math.Linear(b.startY + 70, b.targetY + 5, ease);
          const dir = b.targetX >= b.startX ? 1 : -1;
          const flap = 0.55 + Math.abs(Math.sin(b.timer * 18 + b.phase)) * 0.45;
          const alpha = p < 0.22 ? p / 0.22 : 1;
          b.sprite.setPosition(curX, curY);
          b.sprite.setScale(dir * 0.8, 0.8 * flap);
          b.sprite.setAlpha(alpha);
          b.sprite.setDepth(p > 0.85 ? b.homeY : 2250);
          b.shadow.setPosition(curX, Math.min(b.homeY + 5, groundY));
          b.shadow.setAlpha(0.3 * p);
          b.shadow.setScale(0.5 + 0.5 * p);
          if (p >= 1) {
            b.state = "perched";
            b.timer = import_phaser.default.Math.FloatBetween(1.2, 3);
            b.sprite.setPosition(b.homeX, b.homeY);
            b.sprite.setScale(dir * 0.8, 0.8);
            b.sprite.setAlpha(1);
            b.sprite.setDepth(b.homeY);
            b.shadow.setPosition(b.homeX, b.homeY + 5);
            b.shadow.setAlpha(0.3);
            b.shadow.setScale(1);
          }
        } else {
          b.timer -= dt;
          const dist = import_phaser.default.Math.Distance.Between(px, py, b.homeX, b.homeY);
          if (b.timer <= 0 && dist > 165) {
            const side = Math.random() < 0.5 ? -1 : 1;
            b.state = "landing";
            b.timer = 0;
            b.duration = import_phaser.default.Math.FloatBetween(1.6, 2.2);
            b.startX = b.homeX + side * import_phaser.default.Math.Between(140, 210);
            b.startY = b.homeY - import_phaser.default.Math.Between(115, 165);
            b.targetX = b.homeX;
            b.targetY = b.homeY;
            b.sprite.setVisible(true);
            b.sprite.setAlpha(0);
            b.sprite.setPosition(b.startX, b.startY);
            b.sprite.setDepth(2250);
            b.shadow.setVisible(true);
            b.shadow.setAlpha(0);
          }
        }
      }
    }
    updateTownDog(dt) {
      const dog = this.townDog;
      if (!dog) return;
      const waypoints = [
        { x: 588, y: 510 },
        { x: 842, y: 510 },
        { x: 846, y: 604 },
        { x: 720, y: 626 },
        { x: 588, y: 604 }
      ];
      const idleFrames = {
        down: 0,
        right: 4,
        up: 8,
        left: 12
      };
      if (dog.state === "pause") {
        dog.pauseTimer -= dt;
        if (dog.sprite.anims.isPlaying) {
          dog.sprite.anims.stop();
        }
        dog.sprite.setFrame(idleFrames[dog.facing]);
        const breath = Math.sin(this.elapsedTime * 3);
        dog.sprite.setScale(0.21 * (1 - breath * 0.012), 0.21 * (1 + breath * 0.02));
        if (dog.pauseTimer <= 0) {
          const step = Math.random() < 0.22 ? -1 : 1;
          dog.waypointIdx = (dog.waypointIdx + step + waypoints.length) % waypoints.length;
          dog.targetX = waypoints[dog.waypointIdx].x;
          dog.targetY = waypoints[dog.waypointIdx].y;
          dog.state = "walk";
        }
      } else {
        const dx = dog.targetX - dog.sprite.x;
        const dy = dog.targetY - dog.sprite.y;
        const dist = Math.hypot(dx, dy);
        if (dist < 6) {
          dog.state = "pause";
          dog.pauseTimer = import_phaser.default.Math.FloatBetween(2, 4.2);
        } else {
          const speed = 72;
          const vx = dx / dist * speed;
          const vy = dy / dist * speed;
          dog.sprite.x += vx * dt;
          dog.sprite.y += vy * dt;
          if (Math.abs(vx) > Math.abs(vy)) {
            dog.facing = vx > 0 ? "right" : "left";
          } else {
            dog.facing = vy > 0 ? "down" : "up";
          }
          const animKey = `dog_walk_${dog.facing}`;
          if (dog.sprite.anims.currentAnim?.key !== animKey || !dog.sprite.anims.isPlaying) {
            dog.sprite.play(animKey, true);
          }
          dog.sprite.setScale(0.21, 0.21);
        }
      }
      dog.sprite.setDepth(dog.sprite.y);
      dog.shadow.setPosition(dog.sprite.x, dog.sprite.y - 1);
      dog.shadow.setDepth(dog.sprite.y - 2);
      dog.namePlate.setPosition(dog.sprite.x, dog.sprite.y + 14);
      if (dog.greetCooldown > 0) dog.greetCooldown = Math.max(0, dog.greetCooldown - dt);
      if (this.phase === "playing" && this.player && dog.greetCooldown <= 0 && dog.heartShowTimer <= 0) {
        const pDist = import_phaser.default.Math.Distance.Between(this.player.x, this.player.y, dog.sprite.x, dog.sprite.y);
        if (pDist < 84) {
          dog.heartShowTimer = 3.2;
          dog.greetCooldown = 9;
          dog.heartCooldown = import_phaser.default.Math.FloatBetween(7, 13);
        }
      }
      if (dog.heartShowTimer > 0) {
        dog.heartShowTimer = Math.max(0, dog.heartShowTimer - dt);
        const bob = Math.sin(this.elapsedTime * 5) * 2;
        dog.bubbleContainer.setVisible(true);
        dog.bubbleContainer.setPosition(dog.sprite.x, dog.sprite.y - 54 + bob);
        const fadeIn = Math.min(1, (3.2 - dog.heartShowTimer) / 0.25);
        const fadeOut = Math.min(1, dog.heartShowTimer / 0.45);
        dog.bubbleContainer.setAlpha(Math.max(0, Math.min(1, fadeIn * fadeOut)));
        const beatCycle = this.elapsedTime * 1.45 % 1;
        let heartScale = 0.88;
        if (beatCycle < 0.14) {
          heartScale = 0.88 + Math.sin(beatCycle / 0.14 * Math.PI) * 0.34;
        } else if (beatCycle > 0.22 && beatCycle < 0.36) {
          heartScale = 0.88 + Math.sin((beatCycle - 0.22) / 0.14 * Math.PI) * 0.24;
        }
        dog.heartSprite.setScale(heartScale);
        if (dog.heartShowTimer <= 0) {
          dog.bubbleContainer.setVisible(false);
        }
      } else {
        dog.heartCooldown -= dt;
        if (dog.heartCooldown <= 0) {
          dog.heartShowTimer = 3.2;
          dog.heartCooldown = import_phaser.default.Math.FloatBetween(7.5, 13.5);
        }
      }
    }
    updatePlayerMovement(dt) {
      let vx = 0;
      let vy = 0;
      if (this.cursors?.left.isDown || this.keys?.A.isDown) vx -= 1;
      if (this.cursors?.right.isDown || this.keys?.D.isDown) vx += 1;
      if (this.cursors?.up.isDown || this.keys?.W.isDown) vy -= 1;
      if (this.cursors?.down.isDown || this.keys?.S.isDown) vy += 1;
      const pads = typeof navigator !== "undefined" && navigator.getGamepads ? navigator.getGamepads() : [];
      const pad = pads?.[0];
      if (pad) {
        const ax = pad.axes[0] ?? 0;
        const ay = pad.axes[1] ?? 0;
        if (Math.abs(ax) > 0.22) vx += ax;
        if (Math.abs(ay) > 0.22) vy += ay;
        if (pad.buttons[14]?.pressed) vx -= 1;
        if (pad.buttons[15]?.pressed) vx += 1;
        if (pad.buttons[12]?.pressed) vy -= 1;
        if (pad.buttons[13]?.pressed) vy += 1;
      }
      if (vx !== 0 || vy !== 0) {
        this.moveTarget = null;
        this.moveTargetRing.setVisible(false);
        this.moveStuckTimer = 0;
      } else if (this.moveTarget) {
        if (this.moveTarget.autoTalkNpcId) {
          const targetNpc = BARRINHA_NPCS.find((n) => n.id === this.moveTarget?.autoTalkNpcId);
          if (targetNpc && import_phaser.default.Math.Distance.Between(this.player.x, this.player.y, targetNpc.x, targetNpc.y) <= INTERACT_RADIUS - 12) {
            this.moveTarget = null;
            this.moveTargetRing.setVisible(false);
            this.openNpcDialog(targetNpc);
          }
        } else if (this.moveTarget.autoReadSignpostId) {
          const targetSp = BARRINHA_SIGNPOSTS.find(
            (s) => s.id === this.moveTarget?.autoReadSignpostId
          );
          if (targetSp && import_phaser.default.Math.Distance.Between(this.player.x, this.player.y, targetSp.x, targetSp.y) <= INTERACT_RADIUS - 18) {
            this.moveTarget = null;
            this.moveTargetRing.setVisible(false);
            this.openSignpostScroll(targetSp);
          }
        } else if (this.moveTarget.autoPetDog && this.townDog) {
          this.moveTarget.x = this.townDog.sprite.x;
          this.moveTarget.y = this.townDog.sprite.y + 14;
          this.moveTargetRing.setPosition(this.moveTarget.x, this.moveTarget.y);
          if (import_phaser.default.Math.Distance.Between(
            this.player.x,
            this.player.y,
            this.townDog.sprite.x,
            this.townDog.sprite.y
          ) <= INTERACT_RADIUS - 10) {
            this.moveTarget = null;
            this.moveTargetRing.setVisible(false);
            this.openDogStoryCard();
          }
        }
      }
      if (vx === 0 && vy === 0 && this.moveTarget) {
        const dx = this.moveTarget.x - this.player.x;
        const dy = this.moveTarget.y - this.player.y;
        const dist = Math.hypot(dx, dy);
        const movedDist = Math.hypot(this.player.x - this.movePrevX, this.player.y - this.movePrevY);
        const movedSpeed = dt > 0 ? movedDist / dt : PLAYER_SPEED;
        this.movePrevX = this.player.x;
        this.movePrevY = this.player.y;
        if (dist < 16) {
          const autoNpcId = this.moveTarget.autoTalkNpcId;
          const autoSignId = this.moveTarget.autoReadSignpostId;
          const autoPetDog = this.moveTarget.autoPetDog;
          this.moveTarget = null;
          this.moveTargetRing.setVisible(false);
          if (autoNpcId) {
            const targetNpc = BARRINHA_NPCS.find((n) => n.id === autoNpcId);
            if (targetNpc) this.openNpcDialog(targetNpc);
          } else if (autoSignId) {
            const targetSp = BARRINHA_SIGNPOSTS.find((s) => s.id === autoSignId);
            if (targetSp) this.openSignpostScroll(targetSp);
          } else if (autoPetDog) {
            this.openDogStoryCard();
          }
        } else {
          if (movedSpeed < 35) {
            this.moveStuckTimer += dt;
          } else {
            this.moveStuckTimer = 0;
          }
          if (this.moveStuckTimer >= 0.22) {
            this.moveTarget = null;
            this.moveTargetRing.setVisible(false);
            this.moveStuckTimer = 0;
          } else {
            vx = dx / dist;
            vy = dy / dist;
            this.moveTargetRing.setScale(1 + Math.sin(this.elapsedTime * 8) * 0.14);
          }
        }
      }
      const len = Math.hypot(vx, vy);
      if (len > 0.01) {
        vx = vx / len * PLAYER_SPEED;
        vy = vy / len * PLAYER_SPEED;
        this.player.setVelocity(vx, vy);
        if (Math.abs(vx) > Math.abs(vy)) {
          this.playerFacing = vx > 0 ? "right" : "left";
        } else {
          this.playerFacing = vy > 0 ? "down" : "up";
        }
        const animKey = `walk_${this.playerGender}_${this.playerFacing}`;
        if (this.player.anims.currentAnim?.key !== animKey || !this.player.anims.isPlaying) {
          this.player.play(animKey, true);
        }
        this.stepTimer += dt;
        if (this.stepTimer >= 0.28) {
          this.stepTimer = 0;
          this.audio.playStep();
        }
      } else {
        this.player.setVelocity(0, 0);
        this.stopPlayerWalkAnim();
      }
      this.playerShadow.setPosition(this.player.x, this.player.y - 2);
      this.playerShadow.setDepth(this.player.y - 2);
      this.player.setDepth(this.player.y);
    }
    stopPlayerWalkAnim() {
      if (this.player.anims.isPlaying) {
        this.player.anims.stop();
      }
      const idleFrames = {
        down: 0,
        right: 4,
        up: 8,
        left: 12
      };
      this.player.setFrame(idleFrames[this.playerFacing]);
    }
    updateNpcProximity() {
      let closest = null;
      let closestDist = INTERACT_RADIUS;
      for (const ent of this.npcEntities) {
        const dist = import_phaser.default.Math.Distance.Between(this.player.x, this.player.y, ent.config.x, ent.config.y);
        const isClose = dist <= INTERACT_RADIUS;
        ent.namePlate.setVisible(isClose);
        if (dist < closestDist) {
          closestDist = dist;
          closest = ent;
        }
      }
      let closestSign = null;
      let closestSignDist = INTERACT_RADIUS - 16;
      for (const sp of this.signpostEntities) {
        const dist = import_phaser.default.Math.Distance.Between(this.player.x, this.player.y, sp.config.x, sp.config.y);
        const isClose = dist <= INTERACT_RADIUS - 16;
        sp.namePlate.setVisible(isClose || sp.hovered);
        if (dist < closestSignDist) {
          closestSignDist = dist;
          closestSign = sp;
        }
      }
      let nearDog = false;
      if (this.townDog) {
        const dogDist = import_phaser.default.Math.Distance.Between(
          this.player.x,
          this.player.y,
          this.townDog.sprite.x,
          this.townDog.sprite.y
        );
        nearDog = dogDist <= INTERACT_RADIUS - 8;
        this.townDog.namePlate.setVisible(nearDog || this.townDog.hovered);
      }
      this.nearestNpc = closest;
      this.nearestSignpost = closestSign;
      this.isNearDog = nearDog;
      if (closest) {
        const answered = this.answeredByNpc.get(closest.config.id) ?? 0;
        const total = (this.sessionQuestions.get(closest.config.id) ?? []).length;
        this.hud.setNearbyNpc(
          closest.config,
          this.completedNpcs.has(closest.config.id),
          answered,
          total,
          null,
          false
        );
      } else if (closestSign) {
        this.hud.setNearbyNpc(null, false, 0, 0, closestSign.config, false);
      } else if (nearDog) {
        this.hud.setNearbyNpc(null, false, 0, 0, null, true);
      } else {
        this.hud.setNearbyNpc(null, false, 0, 0, null, false);
      }
    }
    checkInteractInput() {
      const spaceJust = this.keys?.SPACE ? import_phaser.default.Input.Keyboard.JustDown(this.keys.SPACE) : false;
      const eJust = this.keys?.E ? import_phaser.default.Input.Keyboard.JustDown(this.keys.E) : false;
      const pads = typeof navigator !== "undefined" && navigator.getGamepads ? navigator.getGamepads() : [];
      const padA = Boolean(pads?.[0]?.buttons?.[0]?.pressed);
      const padJust = padA && !this.prevGamepadInteract;
      this.prevGamepadInteract = padA;
      if (spaceJust || eJust || padJust) {
        if (this.nearestNpc) {
          this.openNpcDialog(this.nearestNpc.config);
        } else if (this.nearestSignpost) {
          this.openSignpostScroll(this.nearestSignpost.config);
        } else if (this.isNearDog) {
          this.openDogStoryCard();
        }
      }
    }
  };

  // src/ui/logoDataUrl.ts
  var LOGO_DATA_URL = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAb4AAABaCAYAAADHLzPJAAAAAXNSR0IArs4c6QAAAARnQU1BAACxjwv8YQUAAAAJcEhZcwAAIdUAACHVAQSctJ0AADkXSURBVHhe7Z0HfBzF9cdHQAgBAv+EAEkgoQRCNZYs27gbCBB6AliALd3tnRqdhGDARbq9k7tl9budslekk9zkItvYlAAxENuyMYEk9JYCCSFAaKa4av+fN3crr+aqpJMsmfl+Pu8jW5rdnZ3bm9++mTdvEBpMqOohp6977qfZK9u35Kxo/0/2qs2vDF212SkWk0gkEolk0DPy4a3HZLe1t+eu224MW7O103LWbjVOb3vsf7krnztbPEYikUgkkkHJWWs2fTdndftrw9Y+20X0Om3tNmPYmm0fj2jadpx4rEQikUgkfU9p6bfQFXd/G0269ztIUY/g/4bf9YTW1kOz17VfmbvhhVjBE8Vv7bYPxcMlEolEIuk7JqqHofy7j0F295NosmsXKqwwuNlcO5CtfAX/e17roeJhychd99yR2Wvan8hdl8Dbswhfzpqt/8ul9EjxHBKJRCKRZJ7C+7+LClweNGmWgZweAzncXQ1+56zYjeyuW5GBssTDEzGyeesxOUvb9w1bG0fsYoSv/dPz17ZfIJ5DIpFIJJLMAV6cop6NFPcu5KyIFTzRuPipU8XTJALm94asbX8vMo8XR/AswjdszdZPhqx89nTxHBKJRCKRZAbw8pQyByqeEytwycxZ8SXKy0tryPOU0MYjstdsI7kPPRcrdqLwtW39QDxeIpFIJJLMMEn9PrKXP48KZ8UKWypT3PuQrewR8ZSJyFmy6cfR4JVYwYtaztr2vTmrN60Xj5VIJBKJpPco6g+R3f1B3Lm8dM0+413xtIk4t7X18KGrt9yf09a+m8/1mSJoWtuWjuy2jS+Jx0kkEolE0nsm3XsSUtx7eyV63DxfiKdORi597ltD17Y7ctZs/CCnrf0jCGQBG7Zm6/tD12zeIJaXSCQSiaT33KL+GDkfiCNiPTDFs0M8fbqc2/rS4SPWbRs9rG1rrvg3iUQikUgyw/XqyRHR6q2nF7XJ7vfFS0gkEolEMjAoUE9AdveHMeLVU4PgFkV9VLyMRCKRSCQHHliyYHNt6/2cnsUU9w6Uf/9Z4qUkEolEIjnAGFloimtej5YsJDR1L3KUN4lXkkgkEonkwKOo2eim2XHEq4cGQ5x215PiZfqbM+re+PYFqzafcMFjfz5K/JtEIpFIvqnY5h6Hbp1vIGccAeuJKZ59qGDaRvEy/c2Q9X/93rDV7bfntLX/Yejq9rKzVz39I7GMRCKRSL5xGFlIKW+MEa+emqJ2oFvcW8Sr9DcnL9/ynQvWbisf+eRrRu7654zhG14wclZveVEsJ5FIJJJvGvnquaiom/k3k5ni7tZi9b7i7NXbjhva1v43c4sj+Jm7fvu/xXISiUQi+SZhGFnIrr4TI169sSnuj8TLxKCGjkD2WT9D9nsuQM455/LF8urEw8RivWHMmle/m71628qc9X82ctf/iXt9w9q2/EUsJ5FIJJJvEgWey9LaXqhb5vlMvEwnqnoIsqsjkb3sXmRT30IlM8FD3IvsrkeQ4spHjooh4iG94cTw5hPOaN764rC2rc/ntG39Y86qTdeJZSQSiUTyjYF7e3tjhauXprh3ousfHBpzLZv6U+QouwHdvshAJfMiu7VDZhhYMwhLKErng32Brp8xCpXSb3U9/hvPIai09FvcVDWjnrFEIpF8c5g8c1xGF6pbbYpnJ3Kow5Cj7Exkn3ESUtRRSHE9iW5dEFu2i3kMdMu8r9EtaqFY3W8E4BFPVn+A7BXnIWX2KOT0XIgc5eORzX0zsqvFSHEVIUV1IMVzNfecoV3hp63sHPTraceJp8sIk+79Dpqino5sZTnI5hkd+SwFc5ZfiJxlQ3m5vPnHiqeQSCSSvkZV1cMopUdaraqq6jvWMlnIVv5+rPBkyEBQS+d3IKX8r8jhbuO/K0pzjSAce8vcHWjKtG9OUmpFPYILi0O9CtldFDlc7/KXBNPAGwYv2TT4v/m3knkwVPw2sqteZCu7hr9wFKnfFy/RLWDj4Jtn/gTZZl2KFPd9qMC1BTncO9Btlfuva7WSuQayq58jxb0FFbjmoQL1CmRTh/O5W4lEIukHgiQ4hFI61Wqapt2+vwR4FRmf24tjMIQJgtddzxLKF7g/sd7UQQl4U/ng0am/Q4r6ObptocEjbLv72UD54jkGunWhgYrnfoLsrhp+XkU9VbxkSvLVY5BSfiMqrFiD7qyODkvPSv0Zwt+LZkVEMFKPL5GtfAVyeK5F9rLzeCCVRDJICIVCR4C3oOv6iRjjk8AYYyfX1dUdo8LIjGTAwQi7ramxqSPcFDZMo4Radga6pXx2TMc1oIx3sp9yz/SgxMiKDGmWFXOxAA8ulbCka3AeEJ+SuR3I5loqXjkJWXy4tKhiOrqrNn0PPaGBEM4x0B1VIJ5b0eT7zxQv2F30Wv1ETdMu1TTtkqhdyhjLhk5KLDvQ8Hq9P9Q0bTwh5Bdguq7nUkrlsPABJhwOH+Wv8+cQH7mYEHIxPFd+v38CIeRO6qNTKaEhSukKSmkrIWQ10chsQsjVZlmM8Vifz/eT1tbWQ8VzS3oOY+w8s43hp9/vPz+VHjDMiiihHYwywzRK6H/Mv2ehye6O2I5qgBl4QBnoLAccE9XD+LCm0xNCty3KXLYc0cBLU1xPiZdPSMG0M5CzogXdXgk5VmPP11Pj9XC/iQrKrxUv2V00TVOWL11uLFm8xFjcsthY0brCaG5qfrK+vv40sexAAjwEgklFY6jRWLpkqbFs6TIjGAz+B2NsF8tK+hfiJ8OJl7y+uHkxf6ZMaw43c48BPrPG4H5ramwyWppbeBl4DnWmdxBC1jLMJnm93jM2btwog896idfrPZpg8teW5pYOs50JIa/By6NY1kpy4YNthzLlXfStfYbyZ6SfYkzdeNgFa/98WvaaZy/NWbXlikQ2dOXWi89bvelnZzz8xrfFU/Q5IHr2mROQ07MNlaYK9OmlRbaDWiJWIS75sP+iZymfw8uk6IGB56iov+fDur2EavSWgD8AnQ1/qKEjYoQ9Tin9qVh2IFFXV/cropG/h4Khzi8kdKx+v/8h6CzF8pL+gxAyQaf63+C5snaYYPCcwe9N8+v+zmfPWgaew2VLlsG/n6aU3igGVEi6R0NDg9uv+/da2zkYCBqappUnG2ZOLnx2dUZM5zTQLLLEIeUc38SNGw8buvKZsee1bbk2Z/XWu3JWbdswfMOfjZF/eM0Y+eSrcS13/XO7sldtefSCts33XbBu080/W/nIL4e2bcoWz90HZKEp5blIcb+IiufG3nMmjb/YqF8gu2uBWIkYILCmqOJePiSZadEDg3tV3KvEy/aEwSp89bX1KngO1i8k72gJe4dhdr1YXtJ/UErHMcreFoUPPi+d6TsJJu9RSv8RtXcwxrvhBQb+Dp2xeAz8rba29jeqqh4pXkuSHj6fb6e1XU3DGD+XbEg5ufBNnvFiTOc00CzirTwj3pjJuWrr4dmr2i/LbtsyJaet/aOcJ181Rjz+sjH84ReMYWu38RRlCW3ts7zciMdfMoY/8bJx7qPtHTmrN//1grZtvzxvxeYx4rUyRqH6Y+Rwr+fBIuL9JjNnNEAIgldMg/8nCziBYBdFfQfZy1Iv2C8sH40U1+6E57IaD1ay1COdunCPz7VcvGxPGKzCt3Dhwlt9Db6vrZ0rdJJ+5t9GGshosbyk/4gnfJTQfYywP1JMqwghCnhxRCc3UEpv8dZ7q4hGVutEX0sJfSEYCO6yHgvPZjDIvZPiurq6/h9VOgioqal5AoaQrQIGLxkY4+aeC9+kqQN/fs/h2cEjAQW4h/dQ+0VD1255IGfNtg7uwa3bbuSK4tYNy12zzcjd8Lwx8olXjOy29vdy1rYXDGvbktEMMjxS0u6ZHRlKFO81jvEISYjunLUnklJO3YQc6nqkuFYhRV2DFPUpZFdfQ4r784gQCZGzfF5NfQ5NVFIHfRR58ng0qViHLvWpgLrsRnb1DaSo67gHp6irO+viUN9CTs/XPKjGGhQDdVJcO5FtRmrPMw0Gq/Dpuv59iikGbyDcGIZ5SSOgB3YSQh40ZLTrAUUUvuiz9RXGWEjCEQsEVhFC/DrTd1iHQM0hUZ/Pd454jCQ1hJAfUUr/1RRqMkwDAauvr4fPJOH3JbnwJXozH0imuD4Ubwr208tZveW2nLXtH4144hUjN5Vn1wPjuzj8/qW92as3b89eu/0ysQ49Jt/zC1SUpqcHIlM050tkV59CU1SCprhuRvbZJ1nOloWmTPseUsp/gfJd5ajAswwp6qP8ZQGGFfnxsJmwuslyTHz4wnT375NGcHLxcu9AdnUlss28VDxFtC5X82FVLoaubdxLBW+wkM/v/Q0VlN8oHtYTBqvwARjjkYwwH6NslU71NRTTmXV1dSeL5ST9Szzho4TuTEf4TOrq6uYwyrqIH8zhYozvkvN9PQNjDCK2nFHWqlN9BcbYkWx+D0gsfAXqGTEd20AzRd2NbDMbzJvJa209dMiqraNy1myfe+FTb3APTxSsTNvwR14wRjzx8sdnrdzU+w5bUX+IFPfjScXFNBCtwlmfIQcXkaQRTF1wzjke2dUyZHc/hByef3DP0lmRWvhumH4xsoO3GKcupkG97eomlKceLR4eF0U9G9nKYBH+08hZ0YGK5mxFk2ZmJOpyMAufZGCSCeEDKKXPiUOejLBPdF2XwUv9RGLhs7vmxXRsA8p47s7PeMBFdGgze/XWX+W0tb8Mc3jD1rTHiFSf2UPbjQsee/Gjk9oevkps4G7h8IxIa4iTDydWfIoUdZp4irQpqDwK2V2TkaL+ASnqMvHPMUy6fyIqcCWenwOLCPYj4qEpKZx1ClLcVUjxuBBK/qaWLlL4JJkmU8LHCJtBCf3M6vXB0pVG1hgzZSPpG5IJH6Seiu3cBpIprnfhJrjordk8KWfN1k950IooTP1hDz1rnPvY1o+Gr372SrGR08I27TikuJpSentceDw7kOKaI56iR0xSv8/zaqZCUS9Kuayip8LXB0jhk2SaTAlfZWXlUYywV61eH6z3g4XYYllJ35BE+Nz/junYBpSpe/lcEkJoyOo/Xpm9duvnuQ89FytI/WjD1//JGPnkK++gquXdH6svqjiH70YRc5+CRYJA+n/X+nz1IlScYu4xsgD9T3yB+wGmv4QvFAr9sLq6+trq6upiVs+K9EodIvoyeo1MU1NT83/QiVNKbYSQYoZZvu7TzzFUI21vGyLmmJdlM8by4RxUo4WQHQfOLZbtDRDtqOv6OQ0NDdfB3A1jrKi+vr5I07TrIAtKqrmcTJIp4QMopS/3lfDB4m1aT39NKS2E+S/IOCOWiQcchzG+CJI/wLFgOtELIJpYVdXDxfK9BZ4V4iOXE0KcZl2Jj1zt9/pP6etAriTCp34Q07ENLPsaKWrpsKdf+VF2W/s/+OaxccSoX23tNiOnrf3LnLZtc8WGToky8yKejiz2PvdbZM3dR0gpLxUP73MmeyYi57zkc3xgimsfspU/zXdiOID0VPgYYz/HGN/BGLuTUnqH1+u9Z+HChWOtZeAcNTU1k+uq6+6mhDZhjD9sbGw0ljYtNUI49BlltJXUk3voAnqdpmknWI9NB0rpCErpvXD9qN0LacvEclaiInQb1BsM7gEEw1qmoaFhmM/nu40RVo0xft3MDhPwBzoIJo/X1NQ8uKh20TVNTU0Jd+/QNO0sQkgBIWQG8ZH2xmDj3iVLlhiQzYRR9g+KaU1DQ8NtvcmQQwgZAoLK7x3TWZTS32uatgOyo0BmDggGYYx9jDFeRil9gDFWAtF94nkyTaaEDwKVKKFvBvT9wte6rNVobEw+1EkImUIpvQvaRdf1e7xebzbsMmD5+zBd152EEj/zsi/hM1m2bBkkPzil65n2Qwi5dv6c+SUY498QjYQwxm81h5v38aw0ixcboUDIoJj+Jfo5wLOY19ra2isR9Pl8N0CaN4xxPdPYe9asK5TQ/zHKlmGMpxKNFMM9pXq5oZTeavmugN2V6pgkwuf6JKZTG1CmfvHtO+dclr3u2dDwR/4cK0IHyMDrzH3kL++cEtqY/ptv3oPHIsVVyaMbY+7TYuBROSpeFA/vF6aUj0UFpvjGqZtp8He4D6fnVWR3OVGBegm64u5+X6PUU+GjGrXBUoKli5caS5qXGMuXLYfjOgOoIA8gJbSFErqLLzloCvOQdPPLo+s6T1W1tHGpESTB/xKN+Ji3e2/yi5sXu9tWtXExAVuzao3REm4pE8tZoRqd1hRsitS7JVJvQsjv4G8NDQ3HUUp/TQjZBp4FCAesdTLbBn7ydFuRhfP/ZRpbAN5UzDUoHUE0sr4x1LgbOipYg8bY/o4D2pun7wqHDVi/5if+0d3pJAkhw6FzJz7yeCgQ2mOmA4N27tLGTOf/h/qa94MxDkJe01Zva3qBVT0gU8JHCFlACf3CbP/o+f6S6tlcHF78GmR9gWdiZetKWOYyDbbTgb/pun4FpXRTc7h5j/WZhPYRhQ+O8Tf48+CZIZh8DPUw066JC+3hb/A7+Dt8HpTSXZTSadEXum55ZX7NfxZ47JpP+xLqxevp3/+5gsH/zVRv8HdG2NZAIHC8eC4rLeGWXeZ3BQy+A5Qm36c1sfAp6scxndrAsp0/WLTUN/LJV2LE54AaeH1rtu4Yunpb0o6qC45ZP0F296uRDXdj7nO/RZYLPC0e3i9ASjhFbUw7kwzM95XMhyjPvyFFnYsUVz5fEtFP9FT4MMaXUUI701LxdGHMz4WPaeySxmBjO3hJZsfCO2G/nwue9UsExoWgsdlgGnuqO50jpdTNh76i5+H/Jizp8xQN6f6fWS/opPzUD1lBDiEamdEYanyfdySp6hwI8LbSfBqz5juEBMCNoca/8vaIrj2Dn/w8liAN0+D6oWDoRUjo3LWmiQHxgnuFji8qKrzThXrDdU2D/1s/W/N6wUDwn8RHCvoqEXkmhG/evHnfaww1vmYVGHiedKJfYUBC+iQwyl4zP18QfUKICkOQmqZdSQj5EF4QxM8imu6ui/CpIfWIIAn+G9rabEf+IhFs7NLOYOZnYZ4P/g35YxljzfBCZT1vMhoaGn5OMV3XEm7Zax3ihftIdr3oC1bMS5gVeAm13jPcy0ErfFmFno4f1q/8X+66Z2PF50Db2m1G9ur2F8TGTkh+2Vl8HVuc++y0iKf1CSoonyoe3m84Zl6Cbk8xHCsaeKmRffg+R3ZXG1LKH0CKeoV46kzTU+EDrwbeMs1cmdG3zkqYfwkFQ39pCbfwc8IXlHfAeuBLhtl7fubnQ3Hwe6t3YvnytqW7Fq8nwqdpGszXvW92KnCMruulmOHJgUDgY7gfi4e6i2L6kU70L6G+0ZRbXToOMNJA7oye+9JwKPwSLKiH84NF39Q/o5h+AF4ADPVaOzQQLahD0B/clK4wEEKWQx2tYqfr+kuUUkYpraKU1hBCqgkjPkbYv8R2hnthjL0DnqN47kzQW+GDbYoI4XX/0mxvuE+d6I+lM1RrFT5oJ0LIIphj1vX9+UPhvObnDAbJ2VtaWmKGOiGlGpSFzx7KUUr3MsIeZoTVQTtHrYpgsj7gD+wSnxF4pnVd95seZyogOXcwEOzMqQn3AZ8vpfQRxlit+dnqVF9ONboX6hQV9/dTvch844Tv+HktXw1E4ct9aDuI39tiYycE1rOl2nGee4PqW2jKfTEPcSdFc05EDrWMbwjbI1MfQIo7nyfIjofjnjORY8ZT3U6lBsaHQKP77xXOfgMVlD+A8tXr0N19MwzaU+HTmDaKEvqc+UbOOxhMngwGg0tgGCUqIO9TQpcwxubqmn4f0cgUiulv4P+U0lV+5v/EmmSad5CUQmb++8XrxaOHwncjJfTvZgcI1/fWex8ihDzTOYRF2LPQmTHCHiQ+4vR6vfdpmjZbp/qjAX/gS/FNXGf6ZlyPi8KN4cfNt3Hwqmpqahpra2tnUUzv0DVdqampme6t99Y0hZre4uJjET8Ycm1sbPSkk48Se/FV4cbw3/26/2WCicYYq9Q07ZfxOr6AN3DTogWLagL+wLvWto4O7TU2NDRkfGPjBML3dTrCRwi5AmNMQ8HQZ7xjJpRn5tGZDnk9zxbLx0MUPpirZYTpjDI+bAq/g/anhG6khPoZZZRgsjieZ6Zp2lPwsgJJEkBAMcUPwHdDDCqBIW+v1zuDELIhGAjutoofDLsGWOCaZKnBAELIzcFA8CvrsYyyjxlhtRjjU63XDIVC/0cb6FSK6UJK6DOwK0mq82dY+FwfxnReA8mcbuPoabW7hw9E4Vv3LAS5/OvM5VusWVQSA8KXKrAFhE9xvywe2oXiily+ISwsO+iJQVRpyfzt6LKCxFFgDs945PD8N+V8ZDIDLxCup1S8i+zqQp6tJsP0VPggSIRi+rS1MzU9oGiy4dcpprfG60wA6HAJIXMZYR9ahYQP4ej6YxAcIh4j0hPhgyFaQshL1iE06Fx5B9sUNrwN3s1zPXMvFI8DMMZnMsIC1nknMO7ZMf9OhtnuqHf7fDQfZdy9ASml1wX8gdetbQfnIJi8D/NvYvl46EQvhmG/VB2XCQR56Ez/0Or9cS8K65nLphQlnvAxwnZBsI+mabmEkAtNg733IHCEEfZbP/VPJZj80xzGg7pCIIef+TcxzH718MMPp/XyZxU+7pFj8sfGUCP3Hrl3zPQtmk+rrq2tPT8vL4+LRaIgD5/PB/sEzq6srEwr+Ao21gUhooR28doa6htenj9/ftznwYRS+oF5jPlMwEtTqm2ZgsHgkET1t5Jh4RvwyxmMQ2+t2DUcvKs44nNALRLd+enQts3pRV+mK3wO90vioV1wlA1BdjW9JNLxLLIcYXvSbYEK7jsKFZSXIqfnPVQKnl8vdmngu7DPM5DN9TZyupx8LWOG6KnwaZp2OiNsZTTQo9OgM/fr/r9RjeaJx4jQ+fRY8Fis5zA7PIrpdLG8SE+EDzwjSujLYnACdIgBf+AZiI4Tj7ECQ22Nwcb1UN56PNSbd1SE/g9jfJN4nIhO9bsYZR9ZhYjPYen6FLFspqCEPmoVWx5hSthvM534WRQ+MN55EvZXSmg7DJGD6VRvJ4T8CRP8brgpzIN0zM8l6v2/C8O3ECiVTsduYhU+MNj9Aa7P752x9cRLLkzlHfUGiCxmlH0ivhxVV1cnHab1M/+n1mOgvjDsK5brKRkWPnVrTEc1wOzQkjnGyEeejxWeA22QG7St/Yuhbe1uscHjkq7wpfL4HGVnIsX1esogmUSWjvABkEjbpt6ACmet5l4ijzaNc750LbJ7w0fI5qpD+eq54uV6Qk+Fj9bSn8IwpnXILjqk1UExTTtpgI71i6BDtAoRDzjx+1MudcmU8PHITar/jVKaVlIFWBYAb+fWzhUMvJNAIFAJm36Kx4iE1NARAT2w1tp+0TmkhYk8xd4Cyz2sYhv1Ml+HxNBi2d4QT/jMdo4OgXca/M76/IHBvzWfZmANt8HcnHj+VIjCB+czTdM02HW8zwkGgv+13hP/nDV2SSIBhzlAMUvNwBY+W1l5TAc1wOyQolkdZwQf/6IvklD3yiL12THsoe3lYoPHJV3hS+Xx8ewv7oYeD0OmK3wminoqcqgMOSveiszd9UIA4dhC2NXBtVRItN0jeix8lP6UEbbU2nHDFxXmTTDG3RJlGPK0elBRAagXy4lkQvjgvuHftbW1cxN1SiI8owhlrdZ7j3p7/0lXPAGYm4NOxWz7oD8IQQqvU0r7ZCuvQCBwOqNsu/XeQ6EQiEFsovRekEj44Pkwl4NYLTpK0FkO6uXz+gzsw69BQAesU+vOy4AofOYzpVN9ZrgyvUXqvYUQ8ph1uJM/H5TWJ0qwPfiEr2DmaTGd08Czju/cV7tj+AHO2BJjENW5ctOOE+Y0zxAbPC7pCl/E40sa8oxsZVelPFci667wAXeoRyOHehUXXGfFm1wAeyy8PAcpJCZI6RWlIpPCl65giei6/gB4eeZ5eJQaJinn+TIlfPCzrrqOR2amC2NMs4p1NFIy4A3tX9qQCobZJOuSEN4REQrb9/Qul20CIKSfEPKUOdwJ9w7LMurr6/tU+OA6WMN7Ya6NEbY+GhUZMcweYYQ9TzX6ebgp3BGNpo3UzR/gw7EQCUwXUUYX0R+I14qHKHxwLt55M9bjZAHdxUd8N1t3l4h+ti81NzcnFDK/3nWoE+7f5/M9mEqc0iWzwgdAImixcxpgdmhphTF8w8AKcIHglqErNn+ErrrrBrHB45K28KmvodIHk78hKhW5KSNEE1lPhM8EdmQoUK9ANtcsZHc9xcUP5u8gobZ4nWQG6/+cs15HN5en7WHEYyAIH2SnMDs78wtPCX0bY/wrsayVTAhftIP8FDZEFcsmA7JpWOcmecg5pm5rhpBUwN5yjLDNViGimO6FYA+xbHeAzqyJNf2cavRGmCtljM0jhMyD6EBK6LtWUYDPzOfzXS6eozckEL5dWoN2Hatnp7EG9nPT4OUmQAPjmJflU8yz8NT7/f6PrcsCYElIS7DF0DV9tV6rnyheT0QUPvisYX4zUJd8gXdPAI9M07TxmOGSygWVszHG83nUMqHLRaEBDxD2kRTPYUIJ/Ze1fPQYCAqqjS7jSP4ynwKxPr0XPmXavpiOaYAZLGs4aeGSz4evHzhBLtmrtxinNiz7J0K5KUO4OaVzzk69wStPV/Y+cqqTxMO7cPuiXHRPQ2TtnGg8GCXOuU3rjfCZ5LUeihwVQ5DivhPZy73I4fmA31uq5NtWgw1zC9wrxFN3h4EgfAyz6ymh/zY7yqjwfQDZYcSyVjIhfNFO8U1CSLc6f5/PV21tt+i1HxTLJQNyMILXYwqo6eUwxq4Xy6ZCY9o1eqU+hzSQOh55iukTECHp1/08QwkIs+lNWTsxyF7jJ/5u3Xsq4glfussZYMhPo1oeweThYCD4tbW+fO6X+VelSm8nCh88o5qm3R5vuUd3WbBgwXfr6uqmE41UMsI0nepLKKUQxfsZo4x7rOaSFms7g8HfEkU5A/CiF24Kd1nOAPcRXRPbpjMdlq3kpjskL9IXwvdSTKc00ExROw51zv5q2PJtHaIAHQiD+cYLVm4yDiuteFNs7ITYZ/0M2d1fpI7GVDuQ4togHt6FW6afyLcrUtTfdjXX3cjuXoDs7i8TXicTwmcFNp61ld2AHGoFsrme5ZvOphN4A96iXV0nnq47DATh8/v9l+tUf90Uo6jwvY8xzhfLWsmY8GH6CgQeiGWT4fP5amCYUKf7hU+nere2v4oOPa61Ch94fxjj5C9tUSAakzHmiC5af6ORNhrhUNhoaoostrcKj2nWDgyMi0n/CF/aC9iBKm/VGZDfFXZut9abr3cMNE5K5lmLwgdC5Cf+Xi3WJw1kGCNsNjzzOtO/hmcdDJ5/eIbMEYtkbQ1lkwkfgDF+oKW5Zaf4ggLH8nlKpm+G7xjF9K5UyxxEMi98dtf0mE5pAFqWs8I4oWLx7hEbDvxcX/aqLR0nV63ch26a/orY2AmBzWFt7pUpvSIQJmfFX8TD0waWOyjuDxMOP2Za+EyuqPs2uvH+4eim+xuQw70jZRAMtIOiPoMm9TzIZSAIH1+PBsmIu3p8/SZ8DLNX010/Z5IJ4eM7NxDWJgofpTTlZs2QGo0QQnSm/ze6FCPS4eqRc0B9eALllsUx6a2sNlCFD5hTO+dEXdffMM9jPhuapr3i9XoTJqiIJ3y92by2trb2PkLI5qbGpj2wmN7P/Dz3KrQ1PPNmO4P3bKa3I5jEtHU6wgeAqPl1/05xqRAYfLbRueXPCCaBaDLstJZm9IHwzTgpoXcwwOyQkjl7z/Jv3HsgIzxhbi971WbjkOK5X6EprmaxsRMCSZxtaiEqSZEHEwRLcb+LbOUTxVOkBQxB2l3/63fhM+HJuN0zkeLek/S54vVwvYzyZ14kniJdpPAdOOEDr6Unwuf1eicTjcA9dJhtBp2Y6XVAYgEYdoVs/ISQ22EXCKIRxU/9v2aU/dm8d7CBLHwAY+y3kL3EKtw8ECrJ1kSZFD6IOIaAI2ubQSRsC+PP2leQugzmqKGdwbxebyFsX4UxvktMdJCu8AHwvYR1siC24ppR8/Pmvyfsn6SGNKQSMCDzwgeTjsrMXTEd04A0j3H0vb69Fz52YDaiBcHNWdVuHPs7aiDbzA/4NkPdIX/2sLR2X1fc+5DDtVY8PC0OtPABkOzarvqTJruOBPK8g5xqgXh4ukjhG1zCRzV6aUAPvGoGf0DGmahH93l1dXWN1+uFff8gk0fc3R4YZRusnsRAFz7oWxllXfbkg+dM07S8RMOdmRI+ModUhEPhzhR10NawVlPX9UfxfHwX9uJJfr//u+JxACy/gDWTPRU+AAKBYM8/SLLd0tyyCz4razuAwf8b9UZYHA/eX1IR6wvhQ6hgek1MxzRALcuhGifObuwY8Uj/ih8XvbVbOk6oXPw1utkFc1R/tzZyWhTMOg0prv8m9YTAQLQKKz5AtpmKeIqU9Fb4CiqPQjc/eKr4626juG1JI08j9XgD2dRrxEPTRQrfIBM+SpfBej/zujwilPHcooWQv1EsLzIIhQ/q/Bdrh8/rr7HqRJv5ZkL4ICVfI2n8gA9rWtqKMbagrq7uXDPVWSIgChOy+PRG+EzgOYHNkHWi3wPz0bDswzyn2b6w9RUEOCULfOkb4cub+sO0AhIGiGXZy43jK7x7Rmz4kzFsTd8Pe4LogZ1SvXYPKvHs5Rvk2lWvtZHTQlGPQDb1jrQSQHNxdP0T2cuuE0+TlF4Ln3oJsqvPIsU1kwfR9BTFXZR0+UZkjm8Lss/8mXhoukjhGzzC5/P5rmWUvWnW3ezwYO82MWlyIg4G4eNtpNFQIhHJiPAR9hjfiSF6DmhzQkhbugvpMyl8Vgghoxlh94MHaD033C8h5K1k6ef6RvhguNOmvhPTOQ1UU1Qjy/bgvh+4g8aIDVs7RvThMgc+n7ju2Y4fVK384vCSBR38+k7Pv9D1atKw5ITYKs5JS/giBhGebyGbept4moQUqucjRf2gR8LHo0VdOh+OLZz1GXK4H0eKqiGl/GqxaFLs0y9AtvLnkgbywHIGh/uxuPVIEyl8g0f4CCEBPo8XvSaP8tP1mmQ7wYscDMIH9Ye0eImymmRC+IKB4P71jozB9YyG6oakeVytwJKLvhA+QEXqIQyzm3Sm7zTPbT4PVVVVCQPd+kr4ELpFvSLlENyAMo+RZXcZ37sP7z0Jb/jiwkdeMHLXZnaROwhqblt7x/ene3eikrm7keKKXFtxPde18boBJICGrYFuTeINWQ0EDDw4uxsjR1nyxfL56snI5l7Bk1gnSkyQTPgmqyNRvvo5fw7MXdaLZu9FivoGmuJZgm5wBZBz5p1IUeMO03BsZecgu2tjyhEEnvnF1SYe3h2k8A0e4fMzf5c0aSBahJDkz7MAZMQxF8yb5xjIwgfiBkJmFT4QMr7u0oi/oLu3wqdpWg6sIzW/E/CzoaFhX6ok01a8zHseJbRLoupMCZ8JpfTf5rnBeBthdn2i4c6+Ez7YGdjm/jqmgxrIprgNdEt5xyG3L9x1XIW+89xVG/eOePh5Hnkpilh3bMRD2w1YLH9q3cN7jrm/fi8qmAmdf3Tubdb76KYHu/0l6AKf63O/mzLk3zQQkcLZ+5Diehs5PEu42V11SFHdyD5jHrJPDyHFA4L3DHKA4CQQPX6uJMKXf99FqAjEXTgejimcYyAb1Ff9iHtqimcZcnhau5raihT12ciSjCR1AONDne7FYhW6gxS+wSN8PD9oqOfCx7fMoXTbYIrqpJR6467la2zss6hOHetXWb216M/PvN7009FRQkOMsN1mHcAyLXwY4y1WUeL3TNidiZY39KHwwdu6ek3anfFAMWd06NNRvvfIqbX7fuBq/GrI8k27LnzkeWNkpwimmgfcZuQ+9CwvP2zd9o6fsEd3H3O3d8/ht1buQwVlkeHNiO1B+eW98lI4sAlsftlNqBhSd8W5p0QGn03EC4tEfiruL5Gi7uzcAJanAotznHiORMJnn34xKk0yPAnnBhGG60R2W4i1ZMObpsF9F1ZsRTb152IVuoMUvm+O8PHdwgntMjc0kIVP1/ULdKbDhrud9eXPBqV/DgaDPxHLm/RW+IiPwFxq5xIK+FlTU9PRHY8PxMHazmCZFj6fz7eJUbbP2jaEkCkHwOMDp8/IQor77ZiOarCY3WVk2dx7jvpd7d5jp2kdx1WEPj2/+XFj+MNb90EgzMiHwSKCGLE/GXxB/Lot+87UH+44dlrD18c86DMOu3PRPnTLTFhSYDl/hYGmzP03yn/gZLHZegQIT77rN8hRZSBnT/a7iw5Hcs8qhXdltWTCZ/P8iiegFo/JpEU8wX3I5m4QL99dpPANHuEThzrh3zrV6xfTxSmTN8PO5oFAoDMwxrSBKnyEkAmwoSujbI9ZV1hOsKJ1hdEUaEoavdhr4SNkCKOsy7ZCcC8Y44TzZ1Ywxo0607t4e+bnlUnhg++I9fzw2cI+mWI5k74VPsCpjkPFaQdfDEyzuwxkK+/Icrh3HvWbKuOYBxs6QNCOnebbfexU73570LcXfn/M/XUdR9xVaaCCmXuQrTxyvNVz4p11xefoetfdYnP1isvuOwpNqrgfKYtSe2qZMu4VVmznc41W4MtocylJIzEzYXxt39yn0PX39Sw4yIIUvsEjfAQTnQe3WIfgCNudKs8opECjhL7ICOvSgYH1l/DBcGU6wgdbJ2GKawghIF57YrxT5tf0qsSJnoHeCh8QCoS6JPOOisrTmqZ9Tyxrxev11vr9/p1mBherpRI+iukySFCeaKjSCiRJ15ne+VIAFiY8uCX2ZTxK3wsfzPUp5cGUczSDxbgIciE0UEHZPpRvsYLyDv57+DuUE481DYYVbeoTiSake8Woe7+DJql3oMLZ6Q0T9sb4buhz9yLFFTu3BoExDvdSVDq370SYv1DN2YZu7t0Qp4kUvkEkfIRM0Jn+otVrg/KQ55Ro5D5x2x4YKoREypAAHBIoQ1mzjU3rL+FrqG/Yp2laJSHkZsbYTZAbVWvQroGhWkjRRQn1U0IfopQ+B9GKcI9W0QPx8lP/Jq/Xm1LAMiF8GONl4hwdZGzBGP8BdmOwilNra+vhGGM7o2wVo2wXRIGGfXz/vy5tnUz4QLCCgeDnjLK/w/dP07QF1EcnLl++3CpkWbquX+b1elcSQjqXWvC6QcBSDftdMtHsB+GLZt5w9nEnPFgM5rSK57+HbpiZML9er4H1fQXlNyJnxZZIZpcMv3SA4MFicsX1InKql6LimbF7e0Ed7GXFqKBiJ7IviEZd9mQINo7xucm5Hcju2sD3gMwQUvgGj/ABGONma6cOxsWP6R8xyiDY4ffw+THGP8MXA/7A19Ce8NkwyjYRQl6mlHZ6Cnye0Ne7bZBEROEDwxqGJQGfMspg6513GGFvwl6EkHKLEfYho2wv3IcoeGDLli6DTvphXdNzW2FXkxRkQvhqa2tPbA43/yegd31RgM+cUvo6JfRJ3s6UQXv/kWDyXigY2gd1X7ZsmRGoDTij99V5bDLh0zQtRAndA23GnwFCv6KEvsEY28yvA9/JyNDv237d37l5MRiUJ4S8m2yvP6B/hC+yru/SPh/2GugGUZzFc//L16X1NaWl3+I7ODjKCpHT/TXf5geGBXvkfXki3iN8fmBTZryMHOoY5FST7y4OG87e4rkQ3TDjWlTkaUJ31kQEE9YdgkfanboUesC7NNDti+D47Tz3KOzmnkGk8A0u4ZszZ87xjcHGjSBY1s4POjG4FzjeNFNEIM1WKBB6BmM8klI6lVL6gSkMcB5I/yVepzfEEz6zjqbB38DM/1vLgUGbQN2inXopRKQm82asZEL4gAAODG1pbvlAvA/InCO2s3lPrctbYd0fn87hwm45LpnwhZvCn3CvLVoWPjc4n/iZWusCZeC5o4S+QCkdkSqJQX8JX3R5Q/m06ELjb57BUG/R7M9Qflmx2DJ9CnhejvIRKL/8ar5kwVmxi4sgF6C5+yMnuc2yRFjOjYgclC2ZtwvZXH9AdtXOBS9/enLBiyWLe/2KehGyq5cjG98C6RnkrNjdWZfO/f+i4moar+cCA9k87/Fd1hXP1XxtXx8AQzRLlyzlXyDoICBUvKmx6UmMcVKBhTyCoWBoBXzR4TiwlStWwt5h3RY+mNcIBoL/hHrAeaCjDgaCH2terVAsa6W5qdm9auWqzuvDv8PhcFLha2houCYQCLxhXgt+Bv3Bt4mXXCGWTQbGWOPtFo60G1y7Mdg4QyyXjLy8vMPDjeE1ZhvCZwDeDcZ4sljWCrx0YIz1plDTF3B964sL/DRF0Dwn1nCV2fH7Nf9Z4cbw8+b9r161GobwHL3d5NQK7BwRbgr/HYQLOnurQIgGvweRg3JQV9jhALZVYoytDLDATdRLxyWbt4pHuCn8GjxDwnPRbeEDGGOjCCH/grpBXa2CaooT/B7akzH2MsNskikmDQ0N74TDkf35wOBzTpRsAOZpCSabW5pb9kFZU+TgGlaD35kvBZC1Ryd6qe7Tz0klekC4KbzLrAsYnCOV8OlEvx1SpFmPY4R9KZaLBXbcVlyPJ8wCcrAaiF7hrK+QzVWZyS9V9zCyUJH6fVSoDkc2dRyylV2D7O7pPLMKJLBWXA8hRf0DcqgrkeIOILtahuye65HNMxop6ijuXcGyid6TxQNhnOrpXJChLopnLHJ4xiOHehVyuicjRb0FOTx5yOH5JRfaKZ6x6KayoXynhj4EOlEIgQbPj2eExyyf+MjFsCGoWNYK/B3SJxEfKTCPhY1jCSFpZ7cwgfROhJCriRapB//po79OtvUM4Nf858M1zetjH7Yzb+Ks/QCsxaIavdJ6LVi3peupd/a2AoucsRfnW68NHZBYLgVZMF9kbUP4LMC7EQuK1Oq1JxJChhNCKgghr2o+jW84y71lTHdQSjfBDgE+n2+iNc0WeE3ES34Bn7NZ72gkYMa+o16v92hoU+Ijv2OEVVJKl1ONroGhOoLJVkpoOzdMt1BKN0DQDsV0JmzEyjQ23kd9Y3AjPildD0+E+MjVDLPJ1ucS6iSWSxdN087Xdf0qRthagsnHzeHmDu5FR7zRf1NKmwNa4FJK6dnWOvt8vouJj9zc+dn6SEGylGKEkJ8xjY3CGIOXtYJiPqT6NR9Z0Hlk7B7I1QkZfHw+3+Ua00YlStQdD8j2YmkT+K5PThYdC4TD4dOsx0SP+5VYLj5TZp6CCma/ESMOB63xCM5dyK628ITNAwYjKkDTj+dbSUEwSuGsU1Ch+mNUoJ6A8u6AL0fGOoC0gbc10w4A8LYomlgmEeJx3TlWIN55kp5LLJ/mtWOP6UHAlXiONK8dg3iO7p4HRE3za2dVVlaO0DRtVF1dHVhOPas/LVEn25vrdYMs2PEcoiDhxYbVsZNhlCCgBU43DQTX5/P9JFAXOD5cGT4qVSecLuL9Zeoe4YUEljoQQi4ETzBIgyO8Xu958NKUqO49qQd4YdBmmqadxRjLhiFqeMlpaGgY1sSafh4IBI5P9d2Ih1iXdOsjHpPucUilPzry2tnjvkC2JFvMHDTmMQ5R3Mb380veEdtBIpFIJAc7BsqyLRpzd3H1+JdLakYbv5p1ddQbynDE4QAyEL1Tf3O7kT9vwp6SmrEbiusmphy2kUgkEslBgGGgrKKFo1uKqsZ/XFo3wSiuHm+U1ow1bphzpfFt58yDUPw8xmEOt5HzgNOwVV5s3Fo7ziipHb+vqGrcC8VVY68X20cikUgkBxGqig4pdI35U1HV+N0lNRHRM620Zpwxae4vjSMLZxhIOUgCXhSPcbjDZVyuXm8oiy4ySmrGWe53QkdR9dh3CheNnyq2k0QikUgOBgyUVVg5ViupGm8U1+wXPFH8bpr3S+Os39xuIPsgS2gtmr3COKJwppE373KjqHq8UVK9X/RMK6mdAH97vbQ0N2norEQikUgGIeDtFVWN2yl2/qKBV2SrvMQYX3aTgWywzm/wDX0eolQYp91zhzFlwaVGaRzB23+v/H6/KJw/RhXbSyKRSCSDHBC+4trYzj+egXdUWDWBD30eVTx98Hh/SoVxuNNlXOX+NZ/PAw9WvDfRQPyKq8a9IbaXRCKRSAY5IHwlaQrfflEYZ0xecKlxWfkkAxXAPnEDde4PlipUGKfffYeRv/ASo7gq/tBmPCuqHr/PWTPuD2J7SSQSiWSQw6M5F435WOz4UxmIX1HVBD5Xdua9txnIPoAEUPFwb/SY0vuNm+ZdbtgrL+4SwJLKwNsrqhr3kVI7ulv5ECUSiUQySChcOGL0bT6IbowVgVQGHpSy6GIjb+4vjbN+e+uBFUDFY2QpFcYJd9xrTJpzpZFfeYlRkiCAJZmV1k2EQJ9/iu0kkUgkkoMF8Pqqx42dMncCFwpRCFJZRFzG86UBk+dfZgyZWmRkwfY2MAcI3pcoUJk2+yy+EP20e243piz4hWFbeHG0Xt0TPH5M7QSjcNHoV0rVa5LmfpRIJBLJYMdAWdfPGP8je9XYDnMBe08MxMax6CKjYOEv+DzgSXfdExFAbhWZEULwKKPnO7r0QeOW+Zfz6ymVF/Hr90i8a8DTm7CnsHLsGkWdeITYPBKJRCI5SCmoHH1CYdW45bc2TIwRh+6YOcQIXmDBwkuMvLmXG5eqNxg/vvO3keHQLmJomkew6O+hTLT8EcUzjNHT841fz77SKFhwiWGvvCR6vZ4JHhgI/a0NEz8uqh577b1Vo7q1pYhEIpFIDgLy1HOPdiwYc9XtXpj367n3Z5opSBAMA0II6wHBCip/YVxXcZ0xsewmY8T0AuP8qU7j/KmF3IZMdRoXTp9iXOq60Zg098rOY2A5grMqIsrmEKt4ve4YiJ590dhX8u4492jViJ+xXCKRSCTfAGDbitJFE3/gqB6ztbfen2imYJmiBWsDwUDQrAa/A7GMd0xvDQS9tH7CDmf1qHuvuPuMuNuhSCQSieQbSCnNPbJ0fu5Pb/NexL0jUUAGndWMN26tn2jYq0e/OVFFh8m0ZBKJRCKJS37dyGMKF46/sXR2tlFaOwgFEIJXaicYzvmj3rhtwZizJt0r5/IkEolEkgIY/rxDnXi0s3rstMKq0fsGhQBC3s3aCR1Fi8a96Jg3asjdclhTIpFIJN0lrzXv0EnLR32nuHr0JY6qsR+BAPZk8XtfGqzHK6kZv69w4Zg/greap+YdDks2xHuRSCQSiSR9DJSVp557uHPOuOMLF43xQ8aTqODECFF/GN9VAeYha8bvKFk4dsrdd1/x7VIq5/AkEolE0geAF5jXeu7h9oUXXuCsHFNZVJW9N7K9T6xAZcw6zz+uw7Fg1NtF1WMVpWbo/6nqxMMg+bZYR4lEIpFI+gQQnYnqxMNgeLGoasxVRYvGhAsXjn2l2NP9FGKiFVWNN/LcY3eW1IzZ5KgZU5FfM+YspKqHgPBCwm2xLhKJRCKR9D8GygIxjJgKdlhx9ZjxhYvGTy2sGrfKUTXqH46q0X/jtmDUe9F/v+2sGvN84aLxzY7qMcXF1SPOg1NFjo+cS87ZSSQSiSQV/w8VrCgbMyaqWAAAAABJRU5ErkJggg==";

  // src/ui/exportDocs.ts
  function slugifyName(name) {
    const clean = name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
    return clean || "colaborador";
  }
  function formatDatePtBr(date) {
    const day = String(date.getDate()).padStart(2, "0");
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const year = date.getFullYear();
    return `${day}/${month}/${year}`;
  }
  function formatDateTimePtBr(date) {
    const hours = String(date.getHours()).padStart(2, "0");
    const mins = String(date.getMinutes()).padStart(2, "0");
    return `${formatDatePtBr(date)} \xE0s ${hours}:${mins}`;
  }
  function triggerUrlDownload(url, filename, isObjectUrl) {
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.rel = "noopener";
    a.style.display = "none";
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      a.remove();
      if (isObjectUrl) {
        URL.revokeObjectURL(url);
      }
    }, 1e4);
  }
  function triggerBlobDownload(blob, filename) {
    const url = URL.createObjectURL(blob);
    triggerUrlDownload(url, filename, true);
  }
  function loadImage(src) {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = src;
    });
  }
  function canvasToPngBlob(canvas) {
    return new Promise((resolve) => {
      if (typeof canvas.toBlob !== "function") {
        resolve(null);
        return;
      }
      try {
        canvas.toBlob((blob) => resolve(blob), "image/png");
      } catch {
        resolve(null);
      }
    });
  }
  function drawRoundedRect(ctx, x, y, w, h, r) {
    const radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.lineTo(x + w - radius, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
    ctx.lineTo(x + w, y + h - radius);
    ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
    ctx.lineTo(x + radius, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
    ctx.lineTo(x, y + radius);
    ctx.quadraticCurveTo(x, y, x + radius, y);
    ctx.closePath();
  }
  function wrapTextLines(ctx, text, maxWidth) {
    const words = text.split(/\s+/);
    const lines = [];
    let current = "";
    for (const word of words) {
      const test = current ? `${current} ${word}` : word;
      if (ctx.measureText(test).width > maxWidth && current) {
        lines.push(current);
        current = word;
      } else {
        current = test;
      }
    }
    if (current) lines.push(current);
    return lines;
  }
  function drawCornerFlourish(ctx, x, y, flipX, flipY) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(flipX, flipY);
    ctx.strokeStyle = "#d49b2a";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(0, 44);
    ctx.lineTo(0, 0);
    ctx.lineTo(44, 0);
    ctx.stroke();
    ctx.fillStyle = "#0e7490";
    ctx.beginPath();
    ctx.arc(14, 14, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  function drawCelebrationSeal(ctx, cx, cy, label) {
    ctx.save();
    ctx.fillStyle = "#0b5c78";
    ctx.beginPath();
    ctx.moveTo(cx - 26, cy + 42);
    ctx.lineTo(cx - 46, cy + 108);
    ctx.lineTo(cx - 18, cy + 92);
    ctx.lineTo(cx - 4, cy + 108);
    ctx.lineTo(cx + 6, cy + 44);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#0e7490";
    ctx.beginPath();
    ctx.moveTo(cx + 26, cy + 42);
    ctx.lineTo(cx + 46, cy + 108);
    ctx.lineTo(cx + 18, cy + 92);
    ctx.lineTo(cx + 4, cy + 108);
    ctx.lineTo(cx - 6, cy + 44);
    ctx.closePath();
    ctx.fill();
    const spikes = 20;
    const outerR = 64;
    const innerR = 54;
    ctx.beginPath();
    for (let i = 0; i < spikes * 2; i++) {
      const r = i % 2 === 0 ? outerR : innerR;
      const angle = i * Math.PI / spikes - Math.PI / 2;
      const px = cx + Math.cos(angle) * r;
      const py = cy + Math.sin(angle) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    const goldGrad = ctx.createRadialGradient(cx - 18, cy - 18, 8, cx, cy, outerR);
    goldGrad.addColorStop(0, "#fef08a");
    goldGrad.addColorStop(0.55, "#eab308");
    goldGrad.addColorStop(1, "#b45309");
    ctx.fillStyle = goldGrad;
    ctx.fill();
    ctx.strokeStyle = "#78350f";
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, 44, 0, Math.PI * 2);
    ctx.fillStyle = "#0b4f6c";
    ctx.fill();
    ctx.strokeStyle = "#fde68a";
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.fillStyle = "#fde68a";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = 'bold 24px "VarelaRound", sans-serif';
    ctx.fillText("\u2605", cx, cy - 15);
    ctx.font = 'bold 12px "Silkscreen", monospace';
    ctx.fillStyle = "#ffffff";
    ctx.fillText(label, cx, cy + 8);
    ctx.font = 'bold 11px "VarelaRound", sans-serif';
    ctx.fillStyle = "#a5f3fc";
    ctx.fillText("BARRINHA", cx, cy + 25);
    ctx.restore();
  }
  async function downloadCertificatePng(data) {
    if (document.fonts?.ready) {
      try {
        await document.fonts.ready;
      } catch {
      }
    }
    const W = 1600;
    const H = 1130;
    const canvas = document.createElement("canvas");
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("Contexto 2D indispon\xEDvel para gerar o certificado.");
    }
    const bgGrad = ctx.createLinearGradient(0, 0, W, H);
    bgGrad.addColorStop(0, "#fffdf7");
    bgGrad.addColorStop(0.5, "#fdf7e7");
    bgGrad.addColorStop(1, "#f4f9fa");
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, W, H);
    ctx.save();
    ctx.globalAlpha = 0.08;
    ctx.fillStyle = "#0e9aa7";
    ctx.beginPath();
    ctx.arc(W - 80, 90, 260, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#5a8a3c";
    ctx.beginPath();
    ctx.arc(110, H - 90, 220, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    drawRoundedRect(ctx, 34, 34, W - 68, H - 68, 22);
    ctx.strokeStyle = "#0b4f6c";
    ctx.lineWidth = 10;
    ctx.stroke();
    drawRoundedRect(ctx, 56, 56, W - 112, H - 112, 16);
    ctx.strokeStyle = "#d49b2a";
    ctx.lineWidth = 3.5;
    ctx.stroke();
    drawCornerFlourish(ctx, 74, 74, 1, 1);
    drawCornerFlourish(ctx, W - 74, 74, -1, 1);
    drawCornerFlourish(ctx, 74, H - 74, 1, -1);
    drawCornerFlourish(ctx, W - 74, H - 74, -1, -1);
    const logo = await loadImage(LOGO_DATA_URL);
    if (logo && logo.naturalWidth > 0) {
      const maxLogoW = 360;
      const maxLogoH = 82;
      const ratio = Math.min(maxLogoW / logo.naturalWidth, maxLogoH / logo.naturalHeight);
      const lw = Math.round(logo.naturalWidth * ratio);
      const lh = Math.round(logo.naturalHeight * ratio);
      drawRoundedRect(ctx, (W - lw) / 2 - 26, 86, lw + 52, lh + 24, 14);
      ctx.fillStyle = "#ffffff";
      ctx.fill();
      ctx.strokeStyle = "#d5e6eb";
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.drawImage(logo, (W - lw) / 2, 98, lw, lh);
    }
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    drawRoundedRect(ctx, W / 2 - 330, 214, 660, 40, 20);
    ctx.fillStyle = "#0b4f6c";
    ctx.fill();
    ctx.fillStyle = "#fef3c7";
    ctx.font = 'bold 17px "Silkscreen", monospace';
    ctx.fillText("CERTIFICADO SIMB\xD3LICO DE CONCLUS\xC3O", W / 2, 234);
    ctx.fillStyle = "#124559";
    ctx.font = 'bold 42px "Silkscreen", monospace';
    ctx.fillText("Miss\xE3o Saneamento: Barrinha", W / 2, 304);
    ctx.fillStyle = "#0e7490";
    ctx.font = 'bold 23px "VarelaRound", sans-serif';
    ctx.fillText("Integra\xE7\xE3o Admissional \u2022 Barrinha Saneamento", W / 2, 352);
    ctx.strokeStyle = "#e2c57e";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(W / 2 - 280, 384);
    ctx.lineTo(W / 2 + 280, 384);
    ctx.stroke();
    ctx.fillStyle = "#4b5563";
    ctx.font = '24px "VarelaRound", sans-serif';
    ctx.fillText("Certificamos que", W / 2, 430);
    const displayName = data.playerName.trim() || "Colaborador(a)";
    let nameSize = 54;
    ctx.font = `bold ${nameSize}px "VarelaRound", sans-serif`;
    while (ctx.measureText(displayName).width > W - 260 && nameSize > 30) {
      nameSize -= 2;
      ctx.font = `bold ${nameSize}px "VarelaRound", sans-serif`;
    }
    ctx.fillStyle = "#0b4f6c";
    ctx.fillText(displayName, W / 2, 496);
    const nameW = Math.min(ctx.measureText(displayName).width + 80, W - 320);
    ctx.strokeStyle = "#d49b2a";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(W / 2 - nameW / 2, 534);
    ctx.lineTo(W / 2 + nameW / 2, 534);
    ctx.stroke();
    ctx.fillStyle = "#334155";
    ctx.font = '24px "VarelaRound", sans-serif';
    const bodyCopy = `concluiu com sucesso a jornada interativa de Integra\xE7\xE3o Admissional da Barrinha Saneamento, respondendo a ${data.totalQuestions} perguntas nas ${data.totalAreas} \xE1reas essenciais do saneamento b\xE1sico e conquistando todos os distintivos da cidade.`;
    const bodyLines = wrapTextLines(ctx, bodyCopy, W - 320);
    bodyLines.forEach((line, idx) => {
      ctx.fillText(line, W / 2, 582 + idx * 36);
    });
    const badgePillW = 248;
    const badgePillH = 54;
    const badgeGap = 18;
    const totalBadgesW = data.areas.length * badgePillW + (data.areas.length - 1) * badgeGap;
    let bx = (W - totalBadgesW) / 2;
    const by = 708;
    for (const area of data.areas) {
      drawRoundedRect(ctx, bx, by, badgePillW, badgePillH, 12);
      ctx.fillStyle = "#ffffff";
      ctx.fill();
      ctx.strokeStyle = "#0e9aa7";
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.fillStyle = "#0f3d4d";
      ctx.font = 'bold 16px "VarelaRound", sans-serif';
      ctx.fillText(`${area.badgeIcon}  ${area.badgeName}`, bx + badgePillW / 2, by + badgePillH / 2);
      bx += badgePillW + badgeGap;
    }
    const cardY = 796;
    const cardH = 104;
    const cards = [
      {
        label: "NOTA FINAL",
        value: `${data.grade.toFixed(1).replace(".", ",")} / 10,0`,
        w: 280
      },
      {
        label: "CLASSIFICA\xC7\xC3O",
        value: data.rank,
        w: 520
      },
      {
        label: "DATA DE CONCLUS\xC3O",
        value: formatDatePtBr(data.completedAt),
        w: 300
      }
    ];
    const cardGap = 24;
    const totalCardsW = cards.reduce((acc, c) => acc + c.w, 0) + cardGap * (cards.length - 1);
    let cx = (W - totalCardsW) / 2;
    for (const c of cards) {
      drawRoundedRect(ctx, cx, cardY, c.w, cardH, 14);
      ctx.fillStyle = "#f2f8f9";
      ctx.fill();
      ctx.strokeStyle = "#bcdbe2";
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.fillStyle = "#526b7a";
      ctx.font = 'bold 14px "Silkscreen", monospace';
      ctx.fillText(c.label, cx + c.w / 2, cardY + 32);
      let valSize = 24;
      ctx.font = `bold ${valSize}px "VarelaRound", sans-serif`;
      while (ctx.measureText(c.value).width > c.w - 32 && valSize > 16) {
        valSize -= 1;
        ctx.font = `bold ${valSize}px "VarelaRound", sans-serif`;
      }
      ctx.fillStyle = "#0b4f6c";
      ctx.fillText(c.value, cx + c.w / 2, cardY + 70);
      cx += c.w + cardGap;
    }
    const sigX = 360;
    const sigY = 995;
    ctx.strokeStyle = "#64748b";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(sigX - 180, sigY);
    ctx.lineTo(sigX + 180, sigY);
    ctx.stroke();
    ctx.fillStyle = "#1e293b";
    ctx.font = 'bold 18px "VarelaRound", sans-serif';
    ctx.fillText("Barrinha Saneamento \u2022 GS Inima Brasil", sigX, sigY + 26);
    ctx.fillStyle = "#64748b";
    ctx.font = '15px "VarelaRound", sans-serif';
    ctx.fillText("Programa de Integra\xE7\xE3o Admissional", sigX, sigY + 50);
    const sealLabel = data.playerGender === "female" ? "INTEGRADA" : "INTEGRADO";
    drawCelebrationSeal(ctx, W - 260, 965, sealLabel);
    const filename = `certificado-missao-saneamento-${slugifyName(displayName)}.png`;
    const blob = await canvasToPngBlob(canvas);
    if (blob) {
      triggerBlobDownload(blob, filename);
      return;
    }
    const dataUrl = canvas.toDataURL("image/png");
    triggerUrlDownload(dataUrl, filename, false);
  }
  function downloadReportTxt(data) {
    const displayName = data.playerName.trim() || "Colaborador(a)";
    const genderLabel = data.playerGender === "female" ? "T\xE9cnica (Mulher)" : "T\xE9cnico (Homem)";
    const gradeStr = data.grade.toFixed(1).replace(".", ",");
    const totalAttempts = data.correctCount + data.wrongCount;
    const accuracyPct = totalAttempts > 0 ? (data.correctCount / totalAttempts * 100).toFixed(1).replace(".", ",") : "0,0";
    const lines = [
      "====================================================================",
      "           MISS\xC3O SANEAMENTO: BARRINHA \u2014 RELAT\xD3RIO FINAL            ",
      "            Integra\xE7\xE3o Admissional \u2022 GS Inima Brasil                ",
      "====================================================================",
      "",
      `Participante   : ${displayName}`,
      `Personagem     : ${genderLabel}`,
      `Data           : ${formatDateTimePtBr(data.completedAt)}`,
      "",
      "------------------------ RESUMO GERAL ------------------------------",
      `Nota Final     : ${gradeStr} / 10,0`,
      `Classifica\xE7\xE3o  : ${data.rank}`,
      `Aproveitamento : ${accuracyPct}%`,
      `Perguntas      : ${data.correctCount}/${data.totalQuestions} conclu\xEDdas`,
      `Acertos de 1\xAA  : ${data.firstTryCount}/${data.totalQuestions}`,
      `Erros          : ${data.wrongCount}`,
      `Distintivos    : ${data.completedAreas}/${data.totalAreas} conquistados`,
      "",
      "------------------- DESEMPENHO POR \xC1REA ----------------------------"
    ];
    data.areas.forEach((area, idx) => {
      const statusText = !area.completed ? `Em andamento (${area.questionsAnswered}/${area.questionsTotal})` : area.wrongAttempts === 0 ? "Conclu\xEDda com 100% de aproveitamento (0 erros)" : `Conclu\xEDda (${area.firstTryCorrect}/${area.questionsTotal} de primeira \u2022 ${area.wrongAttempts} ${area.wrongAttempts === 1 ? "erro" : "erros"})`;
      lines.push(`${idx + 1}. ${area.landmark}`);
      lines.push(`   Respons\xE1vel : ${area.npcName} (${area.npcRole})`);
      lines.push(`   Distintivo  : ${area.badgeName}`);
      lines.push(`   Perguntas   : ${area.questionsAnswered}/${area.questionsTotal}`);
      lines.push(`   Desempenho  : ${statusText}`);
      lines.push("");
    });
    lines.push("----------------------- MENSAGEM FINAL -----------------------------");
    lines.push(data.message);
    lines.push("");
    lines.push("====================================================================");
    lines.push("Barrinha Saneamento \u2022 GS Inima Brasil \u2014 Barrinha/SP");
    const content = "\uFEFF" + lines.join("\r\n");
    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const filename = `relatorio-missao-saneamento-${slugifyName(displayName)}.txt`;
    triggerBlobDownload(blob, filename);
  }

  // src/ui/hudOverlay.ts
  var OPTION_LETTERS = ["A", "B", "C", "D"];
  var HudOverlay = class {
    constructor(callbacks) {
      __publicField(this, "callbacks");
      __publicField(this, "isTouchDevice");
      __publicField(this, "titleOverlay");
      __publicField(this, "startBtn");
      __publicField(this, "playerNameInput");
      __publicField(this, "charOptionBtns");
      __publicField(this, "selectedGender", "male");
      __publicField(this, "playerDisplayName", "Colaborador");
      __publicField(this, "hudBar");
      __publicField(this, "bottomBar");
      __publicField(this, "hudPlayerName");
      __publicField(this, "hudCorrect");
      __publicField(this, "hudWrong");
      __publicField(this, "hudProgress");
      __publicField(this, "hudBadges");
      __publicField(this, "muteBtn");
      __publicField(this, "volumeSlider");
      __publicField(this, "volumePct");
      __publicField(this, "fullscreenBtn");
      __publicField(this, "titleFullscreenBtn");
      __publicField(this, "controlsHint");
      __publicField(this, "interactCta");
      __publicField(this, "titleTips");
      __publicField(this, "quizOverlay");
      __publicField(this, "quizPortrait");
      __publicField(this, "quizNpcName");
      __publicField(this, "quizNpcRole");
      __publicField(this, "quizProgressPill");
      __publicField(this, "quizQuestion");
      __publicField(this, "quizOptions");
      __publicField(this, "quizFeedback");
      __publicField(this, "quizCloseBtn");
      __publicField(this, "scrollOverlay");
      __publicField(this, "scrollSeal");
      __publicField(this, "scrollTitle");
      __publicField(this, "scrollSubtitle");
      __publicField(this, "scrollTopics");
      __publicField(this, "scrollReader");
      __publicField(this, "scrollCloseBtn");
      __publicField(this, "scrollDoneBtn");
      __publicField(this, "activeSignpost", null);
      __publicField(this, "readSignpostTopics", /* @__PURE__ */ new Set());
      __publicField(this, "dogStoryOverlay");
      __publicField(this, "dogStoryCloseBtn");
      __publicField(this, "dogStoryPetBtn");
      __publicField(this, "activeDogStory", false);
      __publicField(this, "reportOverlay");
      __publicField(this, "reportPlayerLine");
      __publicField(this, "reportRank");
      __publicField(this, "reportGrade");
      __publicField(this, "reportCorrect");
      __publicField(this, "reportWrong");
      __publicField(this, "reportBadgesCount");
      __publicField(this, "reportBadges");
      __publicField(this, "reportMessage");
      __publicField(this, "downloadCertBtn");
      __publicField(this, "downloadReportBtn");
      __publicField(this, "replayBtn");
      __publicField(this, "lastReportData", null);
      __publicField(this, "activeNpc", null);
      __publicField(this, "activeQuestions", []);
      __publicField(this, "activeQuestionIndex", 0);
      __publicField(this, "activeAnswered", false);
      __publicField(this, "activeHasNextQuestion", false);
      __publicField(this, "activeNextQuestionIndex", 0);
      __publicField(this, "activeAllCompleted", false);
      __publicField(this, "selectedOptionIdx", 0);
      __publicField(this, "triedWrongIndices", /* @__PURE__ */ new Set());
      __publicField(this, "optionButtons", []);
      __publicField(this, "keyHandler");
      __publicField(this, "fullscreenHandler");
      this.callbacks = callbacks;
      this.isTouchDevice = typeof window !== "undefined" && (window.matchMedia?.("(pointer: coarse)").matches || "ontouchstart" in window);
      this.titleOverlay = this.mustEl("title-overlay");
      this.startBtn = this.mustEl("start-btn");
      this.playerNameInput = this.mustEl("player-name-input");
      this.charOptionBtns = Array.from(
        document.querySelectorAll(".char-option")
      );
      this.hudBar = this.mustEl("hud-bar");
      this.bottomBar = this.mustEl("bottom-bar");
      this.hudPlayerName = this.mustEl("hud-player-name");
      this.hudCorrect = this.mustEl("hud-correct");
      this.hudWrong = this.mustEl("hud-wrong");
      this.hudProgress = this.mustEl("hud-progress");
      this.hudBadges = this.mustEl("hud-badges");
      this.muteBtn = this.mustEl("mute-btn");
      this.volumeSlider = this.mustEl("volume-slider");
      this.volumePct = this.mustEl("volume-pct");
      this.fullscreenBtn = this.mustEl("fullscreen-btn");
      this.titleFullscreenBtn = this.mustEl("title-fullscreen-btn");
      this.controlsHint = this.mustEl("controls-hint");
      this.interactCta = this.mustEl("interact-cta");
      this.titleTips = this.mustEl("title-tips");
      this.quizOverlay = this.mustEl("quiz-overlay");
      this.quizPortrait = this.mustEl("quiz-portrait");
      this.quizNpcName = this.mustEl("quiz-npc-name");
      this.quizNpcRole = this.mustEl("quiz-npc-role");
      this.quizProgressPill = this.mustEl("quiz-progress-pill");
      this.quizQuestion = this.mustEl("quiz-question");
      this.quizOptions = this.mustEl("quiz-options");
      this.quizFeedback = this.mustEl("quiz-feedback");
      this.quizCloseBtn = this.mustEl("quiz-close-btn");
      this.scrollOverlay = this.mustEl("scroll-overlay");
      this.scrollSeal = this.mustEl("scroll-seal");
      this.scrollTitle = this.mustEl("scroll-title");
      this.scrollSubtitle = this.mustEl("scroll-subtitle");
      this.scrollTopics = this.mustEl("scroll-topics");
      this.scrollReader = this.mustEl("scroll-reader");
      this.scrollCloseBtn = this.mustEl("scroll-close-btn");
      this.scrollDoneBtn = this.mustEl("scroll-done-btn");
      this.dogStoryOverlay = this.mustEl("dog-story-overlay");
      this.dogStoryCloseBtn = this.mustEl("dog-story-close-btn");
      this.dogStoryPetBtn = this.mustEl("dog-story-pet-btn");
      this.reportOverlay = this.mustEl("report-overlay");
      this.reportPlayerLine = this.mustEl("report-player-line");
      this.reportRank = this.mustEl("report-rank");
      this.reportGrade = this.mustEl("report-grade");
      this.reportCorrect = this.mustEl("report-correct");
      this.reportWrong = this.mustEl("report-wrong");
      this.reportBadgesCount = this.mustEl("report-badges-count");
      this.reportBadges = this.mustEl("report-badges");
      this.reportMessage = this.mustEl("report-message");
      this.downloadCertBtn = this.mustEl("download-cert-btn");
      this.downloadReportBtn = this.mustEl("download-report-btn");
      this.replayBtn = this.mustEl("replay-btn");
      this.applyDeviceCopy();
      this.initBadgeSlots();
      this.bindEvents();
      this.keyHandler = (e) => this.handleKeyDown(e);
      window.addEventListener("keydown", this.keyHandler);
      this.fullscreenHandler = () => this.updateFullscreenButtons();
      document.addEventListener("fullscreenchange", this.fullscreenHandler);
      document.addEventListener("webkitfullscreenchange", this.fullscreenHandler);
      this.initFullscreenSupport();
    }
    mustEl(id) {
      const el = document.getElementById(id);
      if (!el) throw new Error(`Missing UI element #${id}`);
      return el;
    }
    applyDeviceCopy() {
      if (this.isTouchDevice) {
        this.controlsHint.textContent = "Toque no mapa para andar \u2022 Toque no colega para conversar";
        this.titleTips.innerHTML = `
        <span class="tip-chip">Toque no mapa para andar</span>
        <span class="tip-chip">Toque nos colegas para conversar</span>
        <span class="tip-chip">2 chances por pergunta</span>
      `;
      } else {
        this.controlsHint.textContent = "Andar: WASD / Setas (ou clique) \u2022 Conversar: Espa\xE7o / E";
      }
    }
    initBadgeSlots() {
      const existingSlots = this.hudBadges.querySelectorAll(".badge-slot");
      existingSlots.forEach((s) => s.remove());
      for (const npc of BARRINHA_NPCS) {
        const slot = document.createElement("div");
        slot.className = "badge-slot";
        slot.dataset.npcId = npc.id;
        slot.title = `Distintivo ${npc.badge.name} (${npc.landmark})`;
        slot.textContent = "\u2022";
        this.hudBadges.appendChild(slot);
      }
    }
    getResolvedProfile() {
      const raw = this.playerNameInput.value.trim();
      const fallback = this.selectedGender === "female" ? "Colaboradora" : "Colaborador";
      return {
        name: raw || fallback,
        gender: this.selectedGender
      };
    }
    selectGender(gender) {
      this.selectedGender = gender;
      for (const btn of this.charOptionBtns) {
        const isMatch = btn.dataset.gender === gender;
        btn.classList.toggle("selected", isMatch);
        btn.setAttribute("aria-pressed", isMatch ? "true" : "false");
      }
    }
    setProfileInputs(name, gender) {
      this.playerNameInput.value = name;
      this.selectGender(gender);
      this.updatePlayerLabel(name, gender);
    }
    updatePlayerLabel(name, gender) {
      const fallback = gender === "female" ? "Colaboradora" : "Colaborador";
      this.playerDisplayName = name.trim() || fallback;
      const icon = gender === "female" ? "\u{1F469}\u{1F3FD}\u200D\u{1F527}" : "\u{1F468}\u{1F3FD}\u200D\u{1F527}";
      this.hudPlayerName.textContent = `${icon} ${this.playerDisplayName}`;
    }
    bindEvents() {
      for (const btn of this.charOptionBtns) {
        btn.addEventListener("click", () => {
          const g = btn.dataset.gender === "female" ? "female" : "male";
          this.selectGender(g);
          this.callbacks.onBlip();
        });
      }
      this.playerNameInput.addEventListener("keydown", (e) => {
        e.stopPropagation();
        if (e.key === "Enter" && !this.startBtn.disabled) {
          e.preventDefault();
          this.callbacks.onStartGame(this.getResolvedProfile());
        }
      });
      this.startBtn.addEventListener("click", () => {
        if (this.startBtn.disabled) return;
        this.callbacks.onStartGame(this.getResolvedProfile());
      });
      this.downloadCertBtn.addEventListener("click", async () => {
        if (!this.lastReportData) return;
        this.callbacks.onBlip();
        const origText = "\u{1F3C5} Baixar Certificado";
        this.downloadCertBtn.disabled = true;
        this.downloadCertBtn.textContent = "Gerando...";
        try {
          await downloadCertificatePng(this.lastReportData);
          this.downloadCertBtn.textContent = "\u{1F3C5} Certificado Baixado \u2713";
          setTimeout(() => {
            this.downloadCertBtn.textContent = origText;
          }, 2400);
        } catch (err) {
          console.error("Erro ao gerar certificado:", err);
          this.downloadCertBtn.textContent = "Tentar Novamente";
        } finally {
          this.downloadCertBtn.disabled = false;
        }
      });
      this.downloadReportBtn.addEventListener("click", () => {
        if (!this.lastReportData) return;
        this.callbacks.onBlip();
        const origText = "\u{1F4C4} Baixar Relat\xF3rio";
        try {
          downloadReportTxt(this.lastReportData);
          this.downloadReportBtn.textContent = "\u{1F4C4} Relat\xF3rio Baixado \u2713";
          setTimeout(() => {
            this.downloadReportBtn.textContent = origText;
          }, 2400);
        } catch (err) {
          console.error("Erro ao gerar relat\xF3rio:", err);
          this.downloadReportBtn.textContent = "Tentar Novamente";
        }
      });
      this.replayBtn.addEventListener("click", () => {
        this.callbacks.onRestartGame();
      });
      this.interactCta.addEventListener("click", () => {
        this.callbacks.onInteractClick();
      });
      this.quizCloseBtn.addEventListener("click", () => {
        this.closeDialog();
      });
      this.scrollCloseBtn.addEventListener("click", () => {
        this.closeSignpost();
      });
      this.scrollDoneBtn.addEventListener("click", () => {
        this.closeSignpost();
      });
      this.scrollOverlay.addEventListener("click", (e) => {
        if (e.target === this.scrollOverlay) {
          this.closeSignpost();
        }
      });
      this.dogStoryCloseBtn.addEventListener("click", () => {
        this.closeDogStory();
      });
      this.dogStoryPetBtn.addEventListener("click", () => {
        this.closeDogStory();
      });
      this.dogStoryOverlay.addEventListener("click", (e) => {
        if (e.target === this.dogStoryOverlay) {
          this.closeDogStory();
        }
      });
      this.muteBtn.addEventListener("click", () => {
        const muted = this.callbacks.onToggleMute();
        const vol = Number(this.volumeSlider.value) / 100;
        this.setAudioControls(muted, muted ? vol : Math.max(vol, 0.5));
      });
      this.volumeSlider.addEventListener("input", () => {
        const vol = Number(this.volumeSlider.value) / 100;
        const applied = this.callbacks.onVolumeChange(vol);
        this.setAudioControls(applied <= 1e-3, applied);
      });
      const onFsClick = () => {
        this.callbacks.onBlip();
        void this.toggleFullscreen();
      };
      this.fullscreenBtn.addEventListener("click", onFsClick);
      this.titleFullscreenBtn.addEventListener("click", onFsClick);
    }
    initFullscreenSupport() {
      const docEl = document.documentElement;
      const supported = Boolean(
        document.fullscreenEnabled || document.webkitFullscreenEnabled || docEl.requestFullscreen || docEl.webkitRequestFullscreen
      );
      if (!supported) {
        this.fullscreenBtn.style.display = "none";
        this.titleFullscreenBtn.style.display = "none";
        return;
      }
      this.updateFullscreenButtons();
    }
    isFullscreen() {
      const doc = document;
      return Boolean(document.fullscreenElement || doc.webkitFullscreenElement);
    }
    updateFullscreenButtons() {
      const active = this.isFullscreen();
      if (this.isTouchDevice) {
        const iconLabel = active ? "\u2715" : "\u26F6";
        this.fullscreenBtn.textContent = iconLabel;
        this.titleFullscreenBtn.textContent = active ? "\u2715 Sair" : "\u26F6 Tela Cheia";
        return;
      }
      const label = active ? "\u26F6 Sair" : "\u26F6 Tela Cheia";
      this.fullscreenBtn.textContent = label;
      this.titleFullscreenBtn.textContent = label;
    }
    async toggleFullscreen() {
      const doc = document;
      const docEl = document.documentElement;
      try {
        if (this.isFullscreen()) {
          if (document.exitFullscreen) {
            await document.exitFullscreen();
          } else if (doc.webkitExitFullscreen) {
            await doc.webkitExitFullscreen();
          }
        } else {
          if (docEl.requestFullscreen) {
            await docEl.requestFullscreen();
          } else if (docEl.webkitRequestFullscreen) {
            await docEl.webkitRequestFullscreen();
          }
          if (this.isTouchDevice) {
            try {
              const orient = screen.orientation;
              await orient?.lock?.("landscape");
            } catch {
            }
          }
        }
      } catch {
      } finally {
        this.updateFullscreenButtons();
      }
    }
    setReady() {
      this.startBtn.disabled = false;
      this.startBtn.textContent = "Iniciar Integra\xE7\xE3o";
    }
    setMutedLabel(muted) {
      this.setAudioControls(muted, Number(this.volumeSlider.value) / 100);
    }
    setAudioControls(muted, volume) {
      const pct = Math.round(Math.max(0, Math.min(1, volume)) * 100);
      const isSilent = muted || pct === 0;
      this.muteBtn.textContent = isSilent ? "\u{1F507}" : pct < 45 ? "\u{1F509}" : "\u{1F50A}";
      this.volumeSlider.value = isSilent ? "0" : String(pct);
      this.volumePct.textContent = isSilent ? "OFF" : `${pct}%`;
    }
    showTitle(resetNameInput = false) {
      this.titleOverlay.classList.remove("hidden");
      this.hudBar.classList.remove("visible");
      this.bottomBar.classList.remove("visible");
      this.quizOverlay.classList.remove("visible");
      this.scrollOverlay.classList.remove("visible");
      this.reportOverlay.classList.remove("visible");
      this.activeNpc = null;
      this.activeSignpost = null;
      if (resetNameInput) {
        this.playerNameInput.value = "";
        setTimeout(() => this.playerNameInput.focus(), 50);
      }
    }
    showPlaying() {
      this.titleOverlay.classList.add("hidden");
      this.hudBar.classList.add("visible");
      this.bottomBar.classList.add("visible");
      this.quizOverlay.classList.remove("visible");
      this.scrollOverlay.classList.remove("visible");
      this.reportOverlay.classList.remove("visible");
      this.activeNpc = null;
      this.activeSignpost = null;
    }
    updateHud(correctCount, totalQuestions, wrongCount, completedIds) {
      this.hudCorrect.textContent = `Acertos: ${correctCount}/${totalQuestions}`;
      this.hudWrong.textContent = `Erros: ${wrongCount}`;
      this.hudProgress.textContent = `\xC1reas: ${completedIds.size}/${BARRINHA_NPCS.length}`;
      const slots = this.hudBadges.querySelectorAll(".badge-slot");
      slots.forEach((slot) => {
        const npcId = slot.dataset.npcId;
        const npc = BARRINHA_NPCS.find((n) => n.id === npcId);
        if (!npc) return;
        if (completedIds.has(npc.id)) {
          slot.classList.add("earned");
          slot.style.background = npc.badge.color;
          slot.textContent = npc.badge.icon;
        } else {
          slot.classList.remove("earned");
          slot.style.background = "rgba(255, 255, 255, 0.08)";
          slot.textContent = "\u2022";
        }
      });
    }
    setNearbyNpc(npc, completed, answeredInArea = 0, totalInArea = 0, nearbySignpost = null, nearbyDog = false) {
      if (this.activeNpc || this.activeSignpost || this.activeDogStory) {
        this.interactCta.classList.remove("visible");
        return;
      }
      if (npc) {
        this.interactCta.classList.add("visible");
        const progressSuffix = !completed && answeredInArea > 0 && totalInArea > 1 ? ` (${answeredInArea}/${totalInArea})` : "";
        if (completed) {
          this.interactCta.textContent = `${npc.name} (Conclu\xEDdo \u2713)`;
        } else if (this.isTouchDevice) {
          this.interactCta.textContent = `Conversar com ${npc.name}${progressSuffix}`;
        } else {
          this.interactCta.textContent = `Conversar com ${npc.name}${progressSuffix} [Espa\xE7o/E]`;
        }
        return;
      }
      if (nearbySignpost) {
        this.interactCta.classList.add("visible");
        if (this.isTouchDevice) {
          this.interactCta.textContent = `\u{1F4DC} Ler: ${nearbySignpost.title}`;
        } else {
          this.interactCta.textContent = `\u{1F4DC} Ler: ${nearbySignpost.title} [Espa\xE7o/E]`;
        }
        return;
      }
      if (nearbyDog) {
        this.interactCta.classList.add("visible");
        if (this.isTouchDevice) {
          this.interactCta.textContent = "\u{1F43E} Conhecer o Amigo da Pra\xE7a";
        } else {
          this.interactCta.textContent = "\u{1F43E} Conhecer o Amigo da Pra\xE7a [Espa\xE7o/E]";
        }
        return;
      }
      this.interactCta.classList.remove("visible");
    }
    openSignpost(signpost) {
      this.activeSignpost = signpost;
      this.interactCta.classList.remove("visible");
      this.scrollSeal.textContent = signpost.icon;
      this.scrollTitle.textContent = signpost.title;
      this.scrollSubtitle.textContent = signpost.subtitle;
      this.renderSignpostTopics(-1);
      this.scrollReader.innerHTML = '<div class="scroll-reader-placeholder">\u{1F4DC} Escolha uma das op\xE7\xF5es acima para abrir e ler a curiosidade!</div>';
      this.scrollOverlay.classList.add("visible");
    }
    renderSignpostTopics(activeIdx) {
      const signpost = this.activeSignpost;
      if (!signpost) return;
      this.scrollTopics.innerHTML = "";
      signpost.topics.forEach((topic, idx) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "scroll-topic-btn" + (idx === activeIdx ? " active" : "");
        const readKey = `${signpost.id}:${idx}`;
        const isRead = this.readSignpostTopics.has(readKey);
        const iconSpan = document.createElement("span");
        iconSpan.textContent = topic.icon;
        const titleSpan = document.createElement("span");
        titleSpan.textContent = topic.title;
        btn.appendChild(iconSpan);
        btn.appendChild(titleSpan);
        if (isRead) {
          const checkSpan = document.createElement("span");
          checkSpan.className = "topic-check";
          checkSpan.textContent = "\u2713";
          btn.appendChild(checkSpan);
        }
        btn.addEventListener("click", () => {
          this.selectSignpostTopic(idx);
        });
        this.scrollTopics.appendChild(btn);
      });
    }
    selectSignpostTopic(index) {
      const signpost = this.activeSignpost;
      if (!signpost) return;
      const topic = signpost.topics[index];
      if (!topic) return;
      this.callbacks.onBlip();
      this.readSignpostTopics.add(`${signpost.id}:${index}`);
      this.renderSignpostTopics(index);
      this.scrollReader.innerHTML = "";
      const heading = document.createElement("h3");
      heading.className = "scroll-reader-heading";
      heading.textContent = `${topic.icon} ${topic.title}`;
      const body = document.createElement("p");
      body.style.margin = "0";
      body.textContent = topic.content;
      this.scrollReader.appendChild(heading);
      this.scrollReader.appendChild(body);
    }
    closeSignpost() {
      if (!this.activeSignpost) return;
      this.callbacks.onBlip();
      this.activeSignpost = null;
      this.scrollOverlay.classList.remove("visible");
      this.callbacks.onSignpostClosed();
    }
    openDogStory() {
      this.activeDogStory = true;
      this.interactCta.classList.remove("visible");
      this.dogStoryOverlay.classList.add("visible");
    }
    closeDogStory() {
      if (!this.activeDogStory) return;
      this.callbacks.onBlip();
      this.activeDogStory = false;
      this.dogStoryOverlay.classList.remove("visible");
      this.callbacks.onSignpostClosed();
    }
    getFirstName() {
      return this.playerDisplayName.split(/\s+/)[0] || this.playerDisplayName;
    }
    openDialog(npc, questions, startQuestionIndex, alreadyCompleted) {
      this.activeNpc = npc;
      this.activeQuestions = questions;
      this.activeQuestionIndex = Math.min(startQuestionIndex, Math.max(0, questions.length - 1));
      this.activeAnswered = alreadyCompleted;
      this.activeHasNextQuestion = false;
      this.activeNextQuestionIndex = startQuestionIndex;
      this.activeAllCompleted = false;
      this.selectedOptionIdx = 0;
      this.triedWrongIndices.clear();
      this.interactCta.classList.remove("visible");
      this.quizPortrait.src = npc.portraitUrl;
      this.quizPortrait.alt = npc.name;
      this.quizNpcName.textContent = npc.name;
      this.quizNpcRole.textContent = `${npc.role} \u2022 ${npc.landmark}`;
      const firstName = this.getFirstName();
      if (alreadyCompleted) {
        this.quizProgressPill.textContent = `${questions.length}/${questions.length} \u2713`;
        this.quizProgressPill.classList.add("visible");
        this.quizQuestion.textContent = `Ol\xE1, ${firstName}! ${npc.greeting} Obrigado pela ajuda! Voc\xEA j\xE1 conquistou o Distintivo ${npc.badge.name} aqui.`;
        this.quizOptions.innerHTML = "";
        this.optionButtons = [];
        this.quizFeedback.className = "quiz-feedback success visible";
        this.quizFeedback.innerHTML = `
        <div><strong>Miss\xE3o conclu\xEDda com ${npc.name}!</strong> ${npc.completionNote}</div>
        <div class="badge-award-row">
          <span class="badge-award-pill">${npc.badge.icon} Distintivo ${npc.badge.name}</span>
          <button type="button" class="continue-btn" id="quiz-continue-btn">Continuar</button>
        </div>
      `;
        const btn = document.getElementById("quiz-continue-btn");
        btn?.addEventListener("click", () => this.closeDialog());
      } else {
        this.renderActiveQuestion(startQuestionIndex === 0);
      }
      this.quizOverlay.classList.add("visible");
    }
    renderActiveQuestion(showGreeting) {
      const npc = this.activeNpc;
      const question = this.activeQuestions[this.activeQuestionIndex];
      if (!npc || !question) return;
      this.activeAnswered = false;
      this.activeHasNextQuestion = false;
      this.selectedOptionIdx = 0;
      this.triedWrongIndices.clear();
      const total = this.activeQuestions.length;
      const currentNum = this.activeQuestionIndex + 1;
      if (total > 1) {
        this.quizProgressPill.textContent = `Pergunta ${currentNum} de ${total}`;
        this.quizProgressPill.classList.add("visible");
      } else {
        this.quizProgressPill.textContent = "Desafio da \xC1rea";
        this.quizProgressPill.classList.add("visible");
      }
      const firstName = this.getFirstName();
      if (showGreeting) {
        this.quizQuestion.textContent = `"Ol\xE1, ${firstName}! ${npc.greeting}" \u2014 ${question.prompt}`;
      } else {
        this.quizQuestion.textContent = question.prompt;
      }
      this.quizOptions.innerHTML = "";
      this.optionButtons = [];
      this.quizFeedback.className = "quiz-feedback";
      this.quizFeedback.innerHTML = "";
      question.options.forEach((optText, idx) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "quiz-option-btn" + (idx === 0 ? " selected" : "");
        const keySpan = document.createElement("span");
        keySpan.className = "opt-key";
        keySpan.textContent = OPTION_LETTERS[idx];
        const textSpan = document.createElement("span");
        textSpan.textContent = optText;
        btn.appendChild(keySpan);
        btn.appendChild(textSpan);
        btn.addEventListener("mouseenter", () => {
          if (!this.activeAnswered && !this.triedWrongIndices.has(idx)) {
            this.setSelectedOption(idx);
          }
        });
        btn.addEventListener("click", () => {
          this.submitOption(idx);
        });
        this.quizOptions.appendChild(btn);
        this.optionButtons.push(btn);
      });
    }
    advanceToNextQuestion() {
      if (!this.activeNpc || !this.activeHasNextQuestion) return;
      this.callbacks.onBlip();
      this.activeQuestionIndex = this.activeNextQuestionIndex;
      this.renderActiveQuestion(false);
    }
    setSelectedOption(idx) {
      this.selectedOptionIdx = idx;
      this.optionButtons.forEach((b, i) => {
        b.classList.toggle("selected", i === idx);
      });
    }
    submitOption(optionIndex) {
      if (!this.activeNpc || this.activeAnswered) return false;
      if (optionIndex < 0 || optionIndex >= this.optionButtons.length) return false;
      if (this.triedWrongIndices.has(optionIndex)) return false;
      const npc = this.activeNpc;
      const question = this.activeQuestions[this.activeQuestionIndex];
      if (!question) return false;
      const result = this.callbacks.onAnswerAttempt(npc, this.activeQuestionIndex, optionIndex);
      if (result.correct) {
        this.activeAnswered = true;
        this.activeHasNextQuestion = result.hasNextQuestion;
        this.activeNextQuestionIndex = result.nextQuestionIndex;
        this.activeAllCompleted = result.allCompleted;
        this.optionButtons.forEach((b, i) => {
          b.disabled = true;
          b.classList.remove("selected");
          if (i === optionIndex) b.classList.add("correct");
        });
        this.quizFeedback.className = "quiz-feedback success visible";
        if (result.hasNextQuestion) {
          const nextNum = result.nextQuestionIndex + 1;
          const total = this.activeQuestions.length;
          this.quizFeedback.innerHTML = `
          <div class="quiz-feedback-title">\u2713 Resposta correta!</div>
          <div class="quiz-explanation"><strong>Explica\xE7\xE3o:</strong> ${question.successNote}</div>
          <div class="badge-award-row">
            <span class="badge-award-pill">Progresso: ${result.nextQuestionIndex}/${total}</span>
            <button type="button" class="continue-btn" id="quiz-next-btn">Pr\xF3xima (${nextNum}/${total}) \u2192</button>
          </div>
        `;
          const nextBtn = document.getElementById("quiz-next-btn");
          nextBtn?.addEventListener("click", () => this.advanceToNextQuestion());
        } else {
          const nextLabel = result.allCompleted ? "Ver Relat\xF3rio Final" : "Continuar";
          this.quizFeedback.innerHTML = `
          <div class="quiz-feedback-title">\u2713 Resposta correta!</div>
          <div class="quiz-explanation"><strong>Explica\xE7\xE3o:</strong> ${question.successNote}</div>
          <div class="badge-award-row">
            <span class="badge-award-pill">${npc.badge.icon} Distintivo ${npc.badge.name} Conquistado!</span>
            <button type="button" class="continue-btn" id="quiz-continue-btn">${nextLabel}</button>
          </div>
        `;
          const btn = document.getElementById("quiz-continue-btn");
          btn?.addEventListener("click", () => this.closeDialog());
        }
      } else {
        this.triedWrongIndices.add(optionIndex);
        const wrongBtn = this.optionButtons[optionIndex];
        if (wrongBtn) {
          wrongBtn.classList.remove("selected");
          wrongBtn.classList.add("wrong");
          wrongBtn.disabled = true;
        }
        const nextIdx = this.optionButtons.findIndex((_, i) => !this.triedWrongIndices.has(i));
        if (nextIdx >= 0) this.setSelectedOption(nextIdx);
        this.quizFeedback.className = "quiz-feedback hint visible";
        if (!result.penalized) {
          this.quizFeedback.innerHTML = `<strong>Quase l\xE1! Voc\xEA ainda tem 1 chance sem perder pontos \u2014 leia a dica:</strong><br/>${question.hint}`;
        } else {
          this.quizFeedback.innerHTML = `<strong>Aten\xE7\xE3o! Essa tentativa descontou ponto \u2014 releia a dica para acertar:</strong><br/>${question.hint}`;
        }
      }
      return true;
    }
    closeDialog() {
      if (!this.activeNpc) return;
      const triggerReport = this.activeAnswered && !this.activeHasNextQuestion && this.activeAllCompleted;
      this.activeNpc = null;
      this.activeQuestions = [];
      this.activeAnswered = false;
      this.activeHasNextQuestion = false;
      this.activeAllCompleted = false;
      this.quizOverlay.classList.remove("visible");
      this.callbacks.onDialogClosed(triggerReport);
    }
    showReport(data) {
      this.lastReportData = data;
      const dateStr = data.completedAt.toLocaleDateString("pt-BR");
      this.reportPlayerLine.textContent = `Participante: ${data.playerName} \u2022 Conclu\xEDdo em ${dateStr}`;
      this.reportRank.textContent = data.rank;
      this.reportGrade.textContent = data.grade.toFixed(1).replace(".", ",");
      this.reportCorrect.textContent = `${data.correctCount}/${data.totalQuestions}`;
      this.reportWrong.textContent = String(data.wrongCount);
      this.reportBadgesCount.textContent = `${data.completedAreas}/${data.totalAreas}`;
      this.reportMessage.textContent = data.message;
      this.reportBadges.innerHTML = BARRINHA_NPCS.map(
        (npc) => `<span class="report-badge-item" style="border-color:${npc.badge.color}"><span>${npc.badge.icon}</span><span>${npc.badge.name}</span></span>`
      ).join("");
      this.quizOverlay.classList.remove("visible");
      this.interactCta.classList.remove("visible");
      this.reportOverlay.classList.add("visible");
    }
    isDialogOpen() {
      return this.activeNpc !== null || this.activeSignpost !== null || this.activeDogStory;
    }
    handleKeyDown(e) {
      if (!this.titleOverlay.classList.contains("hidden")) {
        const target = e.target;
        const isTyping = target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA");
        if (isTyping) return;
        if ((e.key === "Enter" || e.key === " ") && !this.startBtn.disabled) {
          e.preventDefault();
          this.callbacks.onStartGame(this.getResolvedProfile());
        }
        return;
      }
      if (this.activeDogStory) {
        if (e.key === "Escape" || e.key === "e" || e.key === "E" || e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          this.closeDogStory();
        }
        return;
      }
      if (this.activeSignpost) {
        if (e.key === "Escape" || e.key === "e" || e.key === "E") {
          e.preventDefault();
          this.closeSignpost();
          return;
        }
        if (e.key >= "1" && e.key <= "4") {
          e.preventDefault();
          const idx = Number(e.key) - 1;
          if (idx < this.activeSignpost.topics.length) {
            this.selectSignpostTopic(idx);
          }
        }
        return;
      }
      if (!this.activeNpc) return;
      if (e.key === "Escape") {
        e.preventDefault();
        this.closeDialog();
        return;
      }
      if (this.activeAnswered) {
        if (e.key === "Enter" || e.key === " " || e.key === "e" || e.key === "E") {
          e.preventDefault();
          if (this.activeHasNextQuestion) {
            this.advanceToNextQuestion();
          } else {
            this.closeDialog();
          }
        }
        return;
      }
      if (e.key >= "1" && e.key <= "4") {
        e.preventDefault();
        const idx = Number(e.key) - 1;
        if (!this.triedWrongIndices.has(idx)) {
          this.setSelectedOption(idx);
          this.submitOption(idx);
        }
        return;
      }
      if (e.key === "ArrowDown" || e.key === "ArrowRight" || e.key === "s" || e.key === "S" || e.key === "d" || e.key === "D") {
        e.preventDefault();
        this.moveSelection(1);
        return;
      }
      if (e.key === "ArrowUp" || e.key === "ArrowLeft" || e.key === "w" || e.key === "W" || e.key === "a" || e.key === "A") {
        e.preventDefault();
        this.moveSelection(-1);
        return;
      }
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        this.submitOption(this.selectedOptionIdx);
      }
    }
    moveSelection(delta) {
      const count = this.optionButtons.length;
      if (count === 0) return;
      let next = this.selectedOptionIdx;
      for (let step = 0; step < count; step++) {
        next = (next + delta + count) % count;
        if (!this.triedWrongIndices.has(next)) {
          this.setSelectedOption(next);
          this.callbacks.onBlip();
          return;
        }
      }
    }
    destroy() {
      window.removeEventListener("keydown", this.keyHandler);
      document.removeEventListener("fullscreenchange", this.fullscreenHandler);
      document.removeEventListener("webkitfullscreenchange", this.fullscreenHandler);
    }
  };

  // src/main.ts
  function enableTileSpriteHardwareRepeat(game) {
    const nodes = game.renderer?.renderNodes;
    const submitter = nodes?.getNode?.("SubmitterTileSprite");
    const texturer = nodes?.getNode?.("TexturerTileSprite");
    if (!submitter || !texturer || texturer._hwRepeatPatched) return;
    texturer._hwRepeatPatched = true;
    const origRun = texturer.run;
    texturer.run = function(ctx, go, el) {
      origRun.call(this, ctx, go, el);
      const f = this.frame;
      const glTex = f?.source?.glTexture;
      const hwRepeat = !go.isCropped && glTex?.wrapS === import_phaser2.default.Textures.WrapMode.REPEAT && glTex?.wrapT === import_phaser2.default.Textures.WrapMode.REPEAT && f.u0 === 0 && f.v0 === 1 && f.u1 === 1 && f.v1 === 0;
      submitter._renderOptions.wrapFrame = !hwRepeat;
      if (hwRepeat) {
        const q = this.uvMatrix.quad;
        q[1] = 1 - q[1];
        q[3] = 1 - q[3];
        q[5] = 1 - q[5];
        q[7] = 1 - q[7];
      }
    };
  }
  async function bootstrap() {
    if (document.fonts?.ready) {
      try {
        await document.fonts.ready;
      } catch {
      }
    }
    const audio = new GameAudio();
    void audio.preload();
    const townScene = new TownScene();
    const hud = new HudOverlay({
      onStartGame: (profile) => townScene.startGame(profile),
      onRestartGame: () => townScene.restartGame(),
      onInteractClick: () => {
        townScene.interactNearest();
      },
      onAnswerAttempt: (npc, questionIndex, optionIndex) => townScene.handleAnswerAttempt(npc, questionIndex, optionIndex),
      onDialogClosed: (triggerReport) => townScene.handleDialogClosed(triggerReport),
      onSignpostClosed: () => townScene.handleSignpostClosed(),
      onToggleMute: () => audio.toggleMute(),
      onVolumeChange: (volume) => audio.setVolume(volume),
      onBlip: () => audio.playBlip()
    });
    townScene.setServices(audio, hud);
    const game = new import_phaser2.default.Game({
      type: import_phaser2.default.AUTO,
      parent: "game-container",
      backgroundColor: "#2f6b3c",
      scale: {
        mode: import_phaser2.default.Scale.RESIZE,
        width: window.innerWidth,
        height: window.innerHeight
      },
      render: {
        antialias: true,
        mipmapFilter: "LINEAR_MIPMAP_LINEAR"
      },
      callbacks: {
        postBoot: enableTileSpriteHardwareRepeat
      },
      physics: {
        default: "arcade",
        arcade: {
          gravity: { x: 0, y: 0 },
          debug: false
        }
      },
      scene: [townScene]
    });
    game.events.once("ready", () => {
      const canvas = game.canvas;
      if (canvas) {
        canvas.addEventListener("webglcontextlost", (e) => {
          e.preventDefault();
        });
      }
    });
    const handle = {
      get state() {
        return townScene.getStateSnapshot();
      },
      sim(seconds) {
        const steps = Math.max(1, Math.round(seconds * 60));
        for (let i = 0; i < steps; i++) {
          townScene.update(performance.now(), 16.6667);
        }
      },
      pause() {
        game.scene.pause("TownScene");
      },
      resume() {
        game.scene.resume("TownScene");
      },
      startGame(profile) {
        townScene.startGame(profile);
      },
      restartGame() {
        townScene.restartGame();
      },
      setProfile(name, gender) {
        townScene.setPlayerProfile(name, gender);
      },
      interactNearest() {
        return townScene.interactNearest();
      },
      answerActiveOption(optionIndex) {
        return hud.submitOption(optionIndex);
      },
      teleportNearNpc(npcId) {
        return townScene.teleportNearNpc(npcId);
      }
    };
    window.game = handle;
  }
  void bootstrap();
})();
