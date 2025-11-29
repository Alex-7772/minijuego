// === Config base ===
const canvas = document.getElementById("gameCanvas");
const ctx = canvas.getContext("2d");

const elMensaje = document.getElementById("mensaje");
const elAlbum = document.getElementById("album");

let audioContext = null;
let sonidoActivado = true;

// === Utilidades ===
function rand(min, max) { return Math.random() * (max - min) + min; }
function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }
function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
function ahora() { return performance.now(); }

// === Mensajes positivos ===
const mensajesBase = [
  "Sigue adelante 🌟",
  "Tu esfuerzo vale oro ✨",
  "El futuro es tuyo 🌸",
  "Confío en ti 🌈",
  "Siempre cuentas conmigo 💕",
  "Eres mi persona favorita 🌟",
  "Tu sonrisa ilumina mi día ☀️",
  "Nunca dejes de soñar 🌙",
  "Cada paso te acerca a tus metas 🚀",
  "El mundo necesita tu luz 🌍",
  "Siempre seras mi niña chiquita 🌸",
  "Sigue creando tu propio camino 🛤️",
  "Eres más fuerte de lo que piensas 💪",
  "Tu bondad deja huella 💖",
  "La vida brilla contigo 🌟",
  "Confía en tu proceso 🌱",
  "Siempre hay magia en ti ✨"
];

// === Estado del juego ===
let entidades = [];            // estrellas, flores, globos, power-ups
let particulasFondo = [];      // twinkles
let desbloqueados = [];        // { msg, until } con expiración

let atrapadasRonda = 0;
let ronda = 1;
let score = 0;
let highScore = Number(localStorage.getItem("highScore") || 0);

let velocidadBase = 2.5;
let tiempo = 60;               // dinámico por ronda
let timer = null;
let juegoActivo = true;

let multiplicador = 1;
let congeladoHasta = 0;

// Fallback: mensajes en canvas (overlay temporal)
let overlayMsg = "";
let overlayMsgUntil = 0;

// === Audio (ping) ===
function playPing(frequency = 880, duration = 0.08) {
  if (!sonidoActivado) return;
  if (!audioContext) audioContext = new (window.AudioContext || window.webkitAudioContext)();
  const osc = audioContext.createOscillator();
  const gain = audioContext.createGain();
  osc.type = "sine";
  osc.frequency.value = frequency;
  gain.gain.setValueAtTime(0.0001, audioContext.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.08, audioContext.currentTime + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, audioContext.currentTime + duration);
  osc.connect(gain).connect(audioContext.destination);
  osc.start();
  osc.stop(audioContext.currentTime + duration);
}

// === Paletas (fondo y entidades) ===
const paletasFondo = [
  ["#a1c4fd", "#c2e9fb"], // Día
  ["#fbc2eb", "#a6c1ee"], // Atardecer
  ["#434343", "#000000"]  // Noche
];
const paletasEntidades = [
  ["#ffd700", "#ff69b4", "#87ceeb"],
  ["#98fb98", "#dda0dd", "#ffb6c1"],
  ["#ff8c00", "#00ced1", "#ff6347"]
];

function colorPorRonda() {
  const idx = (ronda - 1) % paletasEntidades.length;
  return pick(paletasEntidades[idx]);
}

// === Fondo animado ===
function initParticulasFondo() {
  particulasFondo = [];
  const cantidad = Math.round((canvas.width * canvas.height) / 50000);
  for (let i = 0; i < cantidad; i++) {
    particulasFondo.push({
      x: rand(0, canvas.width),
      y: rand(0, canvas.height),
      r: rand(0.5, 1.5),
      alpha: rand(0.2, 0.8),
      da: rand(-0.01, 0.01)
    });
  }
}

function dibujarFondo() {
  const idx = (ronda - 1) % paletasFondo.length;
  const [c1, c2] = paletasFondo[idx];
  const grad = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
  grad.addColorStop(0, c1);
  grad.addColorStop(1, c2);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Twinkles
  particulasFondo.forEach(p => {
    p.alpha += p.da;
    if (p.alpha < 0.2 || p.alpha > 0.8) p.da *= -1;
    ctx.globalAlpha = p.alpha;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
    ctx.fillStyle = "#ffffff";
    ctx.fill();
    ctx.globalAlpha = 1;
  });
}

// === Tipos de entidades ===
// Coleccionables: star, flower, balloon
// Power-ups: rainbow (multiplicador), freeze (congelar), time (+tiempo)
function crearEntidad(tipo = "star") {
  const e = {
    tipo,
    x: rand(0, canvas.width),
    y: rand(0, canvas.height),
    r: 10,
    dx: (Math.random() - 0.5) * velocidadBase,
    dy: (Math.random() - 0.5) * velocidadBase,
    color: colorPorRonda(),
    puntos: 10
  };

  if (tipo === "star") {
    e.r = rand(10, 18);
    e.puntos = 10;
  } else if (tipo === "flower") {
    e.r = rand(12, 20);
    e.puntos = 15;
  } else if (tipo === "balloon") {
    e.r = rand(14, 22);
    e.puntos = 20;
    e.dy = -Math.abs(e.dy) * 0.7; // flotan hacia arriba
  } else if (tipo === "rainbow") {
    e.r = 18; e.puntos = 0; e.color = "#ff00cc";
  } else if (tipo === "freeze") {
    e.r = 18; e.puntos = 0; e.color = "#00aaff";
  } else if (tipo === "time") {
    e.r = 18; e.puntos = 0; e.color = "#00ff99";
  }
  return e;
}

function esColeccionable(e) {
  return e.tipo === "star" || e.tipo === "flower" || e.tipo === "balloon";
}

// === Tiempo dinámico por ronda ===
function tiempoPorRonda(n) {
  return Math.max(18, Math.round(60 - (n - 1) * 2));
}

// === Generación por ronda ===
function generarRonda() {
  entidades = [];

  const base = 12 + ronda * 2;
  const extras = Math.round((canvas.width * canvas.height) / 500000);
  const total = base + extras;

  for (let i = 0; i < total; i++) {
    const roll = Math.random();
    if (roll < 0.7) entidades.push(crearEntidad("star"));
    else if (roll < 0.88) entidades.push(crearEntidad("flower"));
    else entidades.push(crearEntidad("balloon"));
  }

  // Power-ups
  entidades.push(crearEntidad("rainbow"));
  if (ronda % 2 === 0) entidades.push(crearEntidad("freeze"));
  if (ronda % 3 === 0) entidades.push(crearEntidad("time"));

  atrapadasRonda = 0;
  tiempo = tiempoPorRonda(ronda);
  congeladoHasta = 0;
  initParticulasFondo();
  mostrarMensaje("Ronda " + ronda + " ✨");
}

// === Dibujo entidades ===
function dibujarEntidad(e) {
  ctx.save();
  ctx.shadowColor = "#fff";
  ctx.shadowBlur = 12;

  if (e.tipo === "star" || e.tipo === "rainbow" || e.tipo === "freeze" || e.tipo === "time") {
    ctx.beginPath();
    ctx.arc(e.x, e.y, e.r, 0, Math.PI * 2);
    ctx.fillStyle = e.color;
    ctx.fill();
  } else if (e.tipo === "flower") {
    ctx.fillStyle = e.color;
    for (let i = 0; i < 6; i++) {
      const angle = (i / 6) * Math.PI * 2;
      const px = e.x + Math.cos(angle) * e.r;
      const py = e.y + Math.sin(angle) * e.r;
      ctx.beginPath();
      ctx.arc(px, py, e.r * 0.35, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.beginPath();
    ctx.arc(e.x, e.y, e.r * 0.5, 0, Math.PI * 2);
    ctx.fillStyle = "#fff8cc";
    ctx.fill();
  } else if (e.tipo === "balloon") {
    ctx.beginPath();
    ctx.arc(e.x, e.y, e.r, 0, Math.PI * 2);
    ctx.fillStyle = e.color;
    ctx.fill();
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(e.x, e.y + e.r);
    ctx.lineTo(e.x, e.y + e.r + 18);
    ctx.stroke();
  }

  ctx.restore();
}

// === Actualización ===
function actualizarEntidades(dt) {
  const congelado = ahora() < congeladoHasta;
  entidades.forEach(e => {
    if (congelado && e.tipo !== "rainbow" && e.tipo !== "time") return;
    e.x += e.dx * dt * 60;
    e.y += e.dy * dt * 60;
    if (e.x < e.r) { e.x = e.r; e.dx *= -1; }
    if (e.x > canvas.width - e.r) { e.x = canvas.width - e.r; e.dx *= -1; }
    if (e.y < e.r) { e.y = e.r; e.dy *= -1; }
    if (e.y > canvas.height - e.r) { e.y = canvas.height - e.r; e.dy *= -1; }
  });
}

// === HUD ===
function dibujarHUD() {
  ctx.fillStyle = "#ffffff";
  ctx.font = "16px Segoe UI";
  const x = canvas.width - 220;
  const restantes = entidades.filter(esColeccionable).length;
  ctx.fillText(`Score: ${score}`, x, 24);
  ctx.fillText(`Mejor: ${highScore}`, x, 44);
  ctx.fillText(`Ronda: ${ronda}`, x, 64);
  ctx.fillText(`Tiempo: ${tiempo}s`, x, 84);
  ctx.fillText(`x${multiplicador.toFixed(1)}`, x, 104);
  ctx.fillText(`Restantes: ${restantes}`, x, 124);

  // Overlay de mensaje en canvas (fallback)
  if (overlayMsg && ahora() < overlayMsgUntil) {
    ctx.fillStyle = "rgba(255,255,255,0.95)";
    ctx.font = "20px Segoe UI";
    ctx.textAlign = "center";
    ctx.fillText(overlayMsg, canvas.width / 2, 32);
    ctx.textAlign = "left";
  }
}

// === Mensajes DOM + fallback ===
function mostrarMensaje(txt) {
  if (elMensaje) {
    elMensaje.textContent = txt;
    elMensaje.style.opacity = 1;

    // Desaparece después de 3 segundos
    setTimeout(() => {
      elMensaje.style.opacity = 0;
      elMensaje.textContent = "";
    }, 3000);
  }

  // Fallback en canvas (overlay)
  overlayMsg = txt;
  overlayMsgUntil = ahora() + 3000; // 3 segundos
}

// === Álbum de mensajes con expiración ===
function limpiarDesbloqueados() {
  const now = ahora();
  desbloqueados = desbloqueados.filter(m => m.until > now);
}

function renderAlbum() {
  limpiarDesbloqueados();
  if (!elAlbum) return;
  elAlbum.innerHTML = "";
  if (desbloqueados.length === 0) return;

  const titulo = document.createElement("div");
  titulo.textContent = "Mensajes desbloqueados:";
  titulo.style.margin = "8px 0";
  elAlbum.appendChild(titulo);

  desbloqueados.forEach(m => {
    const chip = document.createElement("span");
    chip.textContent = m.msg;
    chip.style.display = "inline-block";
    chip.style.margin = "4px";
    chip.style.padding = "6px 10px";
    chip.style.borderRadius = "12px";
    chip.style.background = "rgba(255,255,255,0.2)";
    chip.style.color = "#fff";
    elAlbum.appendChild(chip);
  });
}

// === Click ===
canvas.addEventListener("click", (event) => {
  if (!juegoActivo) return;
  const rect = canvas.getBoundingClientRect();
  const mouseX = event.clientX - rect.left;
  const mouseY = event.clientY - rect.top;

  // Buscar entidad tocada (de arriba hacia abajo)
  for (let i = entidades.length - 1; i >= 0; i--) {
    const e = entidades[i];
    const dx = mouseX - e.x;
    const dy = mouseY - e.y;
    if (Math.sqrt(dx * dx + dy * dy) < e.r) {
      entidades.splice(i, 1);
      atrapadasRonda++;

      // Destello
      ctx.beginPath();
      ctx.arc(e.x, e.y, e.r * 1.6, 0, Math.PI * 2);
      ctx.fillStyle = "#ffffff";
      ctx.globalAlpha = 0.6;
      ctx.fill();
      ctx.globalAlpha = 1;

      // Sonido
      playPing(e.tipo === "star" ? 880 : e.tipo === "flower" ? 660 : e.tipo === "balloon" ? 520 : 1000);

      // Efectos / puntos / mensajes
      if (e.tipo === "rainbow") {
        multiplicador = Math.min(3, multiplicador + 1);
        mostrarMensaje(`¡Arcoíris! x${multiplicador} ✨`);
        const m = multiplicador;
        setTimeout(() => { if (multiplicador === m) multiplicador = 1; }, 10000);
      } else if (e.tipo === "freeze") {
        congeladoHasta = ahora() + 3000;
        mostrarMensaje("¡Tiempo de hielo! ❄️");
      } else if (e.tipo === "time") {
        tiempo += 7;
        mostrarMensaje("¡+7 segundos! ⏰");
      } else {
        const puntosGanados = Math.round(e.puntos * multiplicador);
        score += puntosGanados;
        const msg = pick(mensajesBase);
        mostrarMensaje(`${msg} (+${puntosGanados})`);
        desbloqueados.push({ msg, until: ahora() + 5000 }); // dura 5s en el álbum
        renderAlbum();
      }

      break;
    }
  }

  // Subir de ronda cuando ya no queden coleccionables
  const quedanColeccionables = entidades.some(esColeccionable);
  if (!quedanColeccionables) {
    entidades = []; // limpiar power-ups restantes
    ronda++;
    velocidadBase += 0.4;
    if (score > highScore) {
      highScore = score;
      localStorage.setItem("highScore", String(highScore));
    }
    generarRonda();
  }
});

// === Loop ===
let last = performance.now();
function loop(ts) {
  const dt = clamp((ts - last) / 1000, 0, 0.05);
  last = ts;

  dibujarFondo();
  actualizarEntidades(dt);
  entidades.forEach(dibujarEntidad);
  dibujarHUD();
  renderAlbum(); // actualizar álbum continuamente para expiración suave

  requestAnimationFrame(loop);
}

// === Timer ===
function iniciarTimer() {
  if (timer) clearInterval(timer);
  timer = setInterval(() => {
    if (!juegoActivo) return;
    tiempo--;
    if (tiempo <= 0) {
      mostrarMensaje("⏰ Tiempo agotado, ¡inténtalo otra vez! 💪");
      terminarJuego();
      reiniciarJuego();
    }
  }, 1000);
}

function terminarJuego() {
  juegoActivo = false;
  if (timer) clearInterval(timer);
}

function reiniciarJuego() {
  setTimeout(() => {
    ronda = 1;
    score = 0;
    multiplicador = 1;
    velocidadBase = 2.5;
    tiempo = tiempoPorRonda(ronda);
    desbloqueados = [];
    renderAlbum();
    juegoActivo = true;
    generarRonda();
    iniciarTimer();
  }, 2000);
}

// === Controles opcionales ===
window.addEventListener("keydown", (e) => {
  if (e.key.toLowerCase() === "m") {
    sonidoActivado = !sonidoActivado;
    mostrarMensaje(sonidoActivado ? "Sonido: ON 🔊" : "Sonido: OFF 🔇");
  }
});
const starsContainer = document.querySelector('.stars');
for (let i = 0; i < 100; i++) {
  const star = document.createElement('div');
  star.className = 'star';
  star.style.top = Math.random() * window.innerHeight + 'px';
  star.style.left = Math.random() * window.innerWidth + 'px';
  starsContainer.appendChild(star);
}
// === Inicio ===
initParticulasFondo();
generarRonda();
iniciarTimer();
requestAnimationFrame(loop);