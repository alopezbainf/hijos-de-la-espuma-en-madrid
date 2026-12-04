(() => {
  "use strict";

  // ---------- Countdown ----------
  const TARGET = new Date("2027-01-30T17:00:00+01:00").getTime();
  const pad = (n) => String(n).padStart(2, "0");
  const cd = { d: byId("cd-d"), h: byId("cd-h"), m: byId("cd-m"), s: byId("cd-s") };
  function tick() {
    let diff = Math.max(0, TARGET - Date.now());
    const d = Math.floor(diff / 864e5); diff -= d * 864e5;
    const h = Math.floor(diff / 36e5); diff -= h * 36e5;
    const m = Math.floor(diff / 6e4); diff -= m * 6e4;
    const s = Math.floor(diff / 1e3);
    cd.d.textContent = d; cd.h.textContent = pad(h); cd.m.textContent = pad(m); cd.s.textContent = pad(s);
    if (TARGET - Date.now() <= 0) byId("cd-caption").textContent = "¡ESTÁ SONANDO! 🪩🔥";
  }
  tick(); setInterval(tick, 1000);

  // ---------- Raveómetro ----------
  const RV = [
    { w: 22, msgs: [
      "Diagnóstico: escepticismo agudo. Tratamiento: 1 caña + 3 canciones de Maceo Plex. Efectividad del 94%.",
      "Respetamos tu postura. También respetaremos el vídeo tuyo bailando a las 22:47.",
      "Perfecto, necesitamos a alguien que guarde los abrigos. Es broma. O no. Ven.",
    ]},
    { w: 60, msgs: [
      "La curiosidad es el primer síntoma. El segundo es comprarte una camiseta negra.",
      "Nivel ideal: vienes por el plan y te vas con playlist nueva.",
      "Curioso + finde en Madrid + amigos = la mejor decisión de enero.",
    ]},
    { w: 100, msgs: [
      "Ya eres de los nuestros. Tu misión: convencer a uno de los escépticos. 🫡",
      "Bombo a 125 BPM detectado en tu corazón. Compra la entrada YA.",
      "Fan confirmado. Te toca hacer la playlist del coche.",
    ]},
  ];
  const fill = byId("rv-fill"), msg = byId("rv-msg");
  document.querySelectorAll(".rv-buttons button").forEach((b) => {
    b.addEventListener("click", () => {
      document.querySelectorAll(".rv-buttons button").forEach((x) => x.classList.remove("active"));
      b.classList.add("active");
      const lvl = RV[Number(b.dataset.level)];
      fill.style.width = lvl.w + "%";
      msg.textContent = lvl.msgs[Math.floor(Math.random() * lvl.msgs.length)];
    });
  });

  // ---------- Participants (Supabase) ----------
  const cfg = window.APP_CONFIG || {};
  const counter = byId("counter"), cardsEl = byId("cards"), form = byId("signup");
  const formMsg = byId("form-msg"), submitBtn = byId("submit-btn"), preview = byId("preview");
  const tpl = byId("card-tpl");
  const COLS = "id,created_at,full_name,quote,photo_url";
  const KEYS_STORE = "hde-delete-keys";
  let sb = null;
  let rows = [];

  // Llaves para desapuntarse: solo se guardan en el movil de quien creo la carta
  function getKeys() { try { return JSON.parse(localStorage.getItem(KEYS_STORE)) || {}; } catch { return {}; } }
  function setKey(id, token) { const k = getKeys(); if (token) k[id] = token; else delete k[id]; try { localStorage.setItem(KEYS_STORE, JSON.stringify(k)); } catch {} }

  if (cfg.SUPABASE_URL && cfg.SUPABASE_ANON_KEY && window.supabase) {
    sb = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY);
    load();
    sb.channel("participants-feed")
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "participants" }, (p) => upsertRow(p.new))
      .on("postgres_changes", { event: "DELETE", schema: "public", table: "participants" }, (p) => removeRow(p.old && p.old.id))
      .subscribe();
  } else {
    counter.textContent = "Inscripciones aún no activas 🔧";
    form.querySelectorAll("input,button").forEach((el) => (el.disabled = true));
  }

  async function load() {
    const timer = setTimeout(() => { counter.textContent = "Esto está tardando… recarga en un rato 🙏"; }, 10000);
    const { data, error } = await sb.from("participants").select(COLS).order("created_at", { ascending: true });
    clearTimeout(timer);
    if (error) { counter.textContent = "No se han podido cargar los participantes 😵"; console.error(error); return; }
    rows = data || [];
    render();
  }

  function upsertRow(row) {
    if (!row || !row.id || rows.some((r) => r.id === row.id)) return;
    rows.push({ id: row.id, created_at: row.created_at, full_name: row.full_name, quote: row.quote, photo_url: row.photo_url });
    rows.sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)));
    render(row.id);
  }

  function removeRow(id) {
    if (!id) return;
    const before = rows.length;
    rows = rows.filter((r) => r.id !== id);
    if (rows.length !== before) render();
  }

  function render(newId) {
    const keys = getKeys();
    cardsEl.replaceChildren();
    rows.forEach((row, i) => {
      const node = tpl.content.firstElementChild.cloneNode(true);
      if (row.id !== newId) node.style.animation = "none";
      node.querySelector(".card-num").textContent = "#" + String(i + 1).padStart(2, "0");
      node.querySelector(".card-name").textContent = row.full_name;
      node.querySelector(".card-quote").textContent = row.quote;
      const img = node.querySelector(".card-photo img");
      const initials = node.querySelector(".card-initials");
      if (row.photo_url && /^https:\/\//.test(row.photo_url)) {
        img.src = row.photo_url;
        img.alt = "Foto de " + row.full_name;
        img.onerror = () => { img.hidden = true; initials.textContent = initialsOf(row.full_name); };
      } else {
        img.hidden = true;
        initials.textContent = initialsOf(row.full_name);
      }
      const del = node.querySelector(".card-delete");
      if (keys[row.id]) {
        del.hidden = false;
        del.addEventListener("click", (ev) => { ev.stopPropagation(); askDelete(row); });
      }
      attachTilt(node);
      cardsEl.appendChild(node);
    });
    renderCount();
  }

  function renderCount() {
    const count = rows.length;
    if (count === 0) {
      counter.textContent = "0 valientes confirmados. Alguien tiene que romper el hielo… 🧊";
      const e = document.createElement("p");
      e.className = "empty";
      e.textContent = "Aquí aparecerán las cartas. La primera es la más legendaria.";
      cardsEl.appendChild(e);
      return;
    }
    const tag =
      count === 1 ? "valiente confirmado. Un pionero. Un visionario. 🫡" :
      count < 4 ? "valientes confirmados. Esto empieza a oler a plan 👃" :
      count < 7 ? "valientes confirmados. Ya no hay vuelta atrás 🚀" :
      count < 10 ? "valientes confirmados. Esto es un movimiento 🪩" :
      "valientes confirmados. Necesitamos un autobús 🚌";
    counter.textContent = count + " " + tag;
  }

  // ---------- Modal "¿Te cagas?" ----------
  const modal = byId("leave-modal"), modalName = byId("leave-name"), modalMsg = byId("leave-msg");
  const leaveYes = byId("leave-yes"), leaveNo = byId("leave-no");
  const TAUNTS = [
    "¿Te cagas? 🐔",
    "¿En serio te rajas? 🫠",
    "¿Te vas a perder a Maceo Plex por miedica? 😱",
  ];
  let pending = null;
  function askDelete(row) {
    pending = row;
    byId("leave-title").textContent = TAUNTS[Math.floor(Math.random() * TAUNTS.length)];
    modalName.textContent = row.full_name;
    modalMsg.textContent = "";
    leaveYes.disabled = false;
    if (typeof modal.showModal === "function") modal.showModal(); else modal.setAttribute("open", "");
  }
  function closeModal() { pending = null; if (typeof modal.close === "function") modal.close(); else modal.removeAttribute("open"); }
  leaveNo.addEventListener("click", () => { closeModal(); setMsg("Eso es, ¡valiente! 💪 Tu carta sigue en pie.", false, true); });
  modal.addEventListener("click", (e) => { if (e.target === modal) closeModal(); });
  leaveYes.addEventListener("click", async () => {
    if (!pending) return;
    const row = pending, token = getKeys()[row.id];
    leaveYes.disabled = true;
    modalMsg.textContent = "Rompiendo tu carta… 💔";
    const { data, error } = await sb.rpc("delete_participant", { p_id: row.id, p_token: token || "" });
    if (error || data !== true) {
      console.error(error);
      modalMsg.textContent = "No se ha podido borrar 😵 Inténtalo otra vez.";
      leaveYes.disabled = false;
      return;
    }
    setKey(row.id, null);
    removeRow(row.id);
    closeModal();
    setMsg("Te has desapuntado. Gallina 🐔 (pero aún estás a tiempo de volver)", false);
  });

  async function sha256Hex(text) {
    const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
    return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
  }
  function randomHex(bytes) {
    return Array.from(crypto.getRandomValues(new Uint8Array(bytes)), (b) => b.toString(16).padStart(2, "0")).join("");
  }
  function initialsOf(name) {
    return String(name).trim().split(/\s+/).slice(0, 2).map((w) => w[0] || "").join("").toUpperCase() || "?";
  }

  function attachTilt(card) {
    const inner = card.querySelector(".card-inner");
    const move = (x, y) => {
      const r = inner.getBoundingClientRect();
      const px = (x - r.left) / r.width, py = (y - r.top) / r.height;
      card.style.setProperty("--ry", ((px - 0.5) * 18).toFixed(1) + "deg");
      card.style.setProperty("--rx", ((0.5 - py) * 18).toFixed(1) + "deg");
      card.style.setProperty("--mx", (px * 100).toFixed(0) + "%");
      card.style.setProperty("--my", (py * 100).toFixed(0) + "%");
    };
    const reset = () => { card.style.setProperty("--rx", "0deg"); card.style.setProperty("--ry", "0deg"); };
    inner.addEventListener("pointermove", (e) => move(e.clientX, e.clientY));
    inner.addEventListener("pointerleave", reset);
    inner.addEventListener("touchmove", (e) => { const t = e.touches[0]; if (t) move(t.clientX, t.clientY); }, { passive: true });
    inner.addEventListener("touchend", reset);
  }

  // Photo preview
  const fileInput = form.querySelector('input[type="file"]');
  fileInput.addEventListener("change", () => {
    const f = fileInput.files[0];
    if (f) { preview.src = URL.createObjectURL(f); preview.hidden = false; } else { preview.hidden = true; }
  });

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!sb) return;
    const full_name = form.full_name.value.trim().replace(/\s+/g, " ");
    const quote = form.quote.value.trim().replace(/\s+/g, " ");
    if (full_name.length < 2 || quote.length < 2) return setMsg("Pon tu nombre y una frase, crack.", true);

    submitBtn.disabled = true;
    setMsg("Subiendo tu carta… 🪩", false);
    try {
      let photo_url = null;
      const f = fileInput.files[0];
      if (f) {
        const blob = await resizeImage(f, 640);
        const rnd = Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => "abcdefghijklmnopqrstuvwxyz0123456789"[b % 36]).join("");
        const path = Date.now() + "-" + rnd + ".jpg";
        const up = await sb.storage.from("photos").upload(path, blob, { contentType: "image/jpeg", upsert: false });
        if (up.error) throw up.error;
        photo_url = sb.storage.from("photos").getPublicUrl(path).data.publicUrl;
      }
      const token = randomHex(32);
      const delete_token_hash = await sha256Hex(token);
      const { data, error } = await sb.from("participants").insert({ full_name, quote, photo_url, delete_token_hash }).select(COLS).single();
      if (error) throw error;
      setKey(data.id, token);
      if (rows.some((r) => r.id === data.id)) render(data.id); else upsertRow(data);
      form.reset(); preview.hidden = true;
      setMsg("¡Dentro! Ya eres oficialmente parte de la Operación Las Ventas 🎉", false, true);
      celebrate();
    } catch (err) {
      console.error(err);
      const m = String((err && (err.message || err.code)) || "");
      if (err && err.code === "23505") setMsg("Ese nombre ya tiene carta. ¿Te estás intentando colar dos veces, pillín? 👀", true);
      else if (/Demasiadas/.test(m)) setMsg("Tranqui, fiera: demasiadas inscripciones seguidas. Espera un minuto ⏳", true);
      else if (/completa/.test(m)) setMsg("La lista está completa. Habla con el organizador 📞", true);
      else setMsg("Algo ha fallado 😵 Prueba otra vez (o con otra foto).", true);
    } finally {
      submitBtn.disabled = false;
    }
  });

  function setMsg(t, isErr, ok) {
    formMsg.textContent = t;
    formMsg.className = "form-msg" + (isErr ? " err" : ok ? " ok" : "");
  }

  function resizeImage(file, max) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, max / Math.max(img.width, img.height));
        const c = document.createElement("canvas");
        c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
        c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(img.src);
        c.toBlob((b) => (b ? resolve(b) : reject(new Error("No se pudo procesar la imagen"))), "image/jpeg", 0.82);
      };
      img.onerror = () => reject(new Error("Formato de imagen no soportado"));
      img.src = URL.createObjectURL(file);
    });
  }

  function celebrate() {
    const emojis = ["🪩", "🎉", "🕺", "💃", "✨", "🔊"];
    for (let i = 0; i < 28; i++) {
      const s = document.createElement("span");
      s.textContent = emojis[i % emojis.length];
      s.style.cssText = `position:fixed;left:${Math.random() * 100}vw;top:-40px;font-size:${18 + Math.random() * 22}px;z-index:60;pointer-events:none;transition:transform ${1.6 + Math.random()}s cubic-bezier(.2,.6,.4,1),opacity 2.4s`;
      document.body.appendChild(s);
      requestAnimationFrame(() => { s.style.transform = `translateY(${110 + Math.random() * 20}vh) rotate(${Math.random() * 720 - 360}deg)`; s.style.opacity = "0"; });
      setTimeout(() => s.remove(), 2800);
    }
  }

  function byId(id) { return document.getElementById(id); }
})();
