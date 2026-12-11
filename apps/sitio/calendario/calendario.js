(function () {
  "use strict";

  const API_OCUPACION = "/api/ocupacion";
  const REFRESCO_MS = 30_000;
  const REFRESCO_MAX_MS = 5 * 60_000;
  const TZ_DESTINO = "America/Argentina/Buenos_Aires";
  const MESES_ADELANTE = 18;

  const MESES = [
    "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
    "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre",
  ];
  const DIAS = ["Lu", "Ma", "Mi", "Ju", "Vi", "Sá", "Do"];

  const contenedor = document.getElementById("calendario");
  const banner = document.getElementById("calEstado");
  const actualizado = document.getElementById("calActualizado");
  if (!contenedor) return;

  const ocupadas = new Set();
  const estado = { cargado: false };
  let ini = null;
  let fin = null;
  const WSP = "https://wa.me/5491159367822?text=";
  const btnWsp = document.getElementById("btnWsp");
  const ctaTexto = document.getElementById("ctaTexto");
  const btnLimpiar = document.getElementById("btnLimpiar");
  const fmtD = (k) => k.split("-").reverse().join("/");

  function hayOcupadasEntre(a, b) {
    const c = aFecha(a);
    const f = aFecha(b);
    while (c <= f) {
      if (ocupadas.has(clave(c.getFullYear(), c.getMonth(), c.getDate()))) return true;
      c.setDate(c.getDate() + 1);
    }
    return false;
  }

  function actualizarCta() {
    let msg = "Hola, buen día.\nQuisiera consultar disponibilidad para el departamento de San Juan 2530.\nMuchas gracias.";
    if (!ini) {
      ctaTexto.textContent = "Tocá en el calendario las noches que te interesan.";
      btnLimpiar.hidden = true;
    } else {
      const ultima = fin || ini;
      const n = Math.round((aFecha(ultima) - aFecha(ini)) / 86400000) + 1;
      ctaTexto.textContent = fin
        ? `${n} ${n === 1 ? "noche" : "noches"}: del ${fmtD(ini)} al ${fmtD(fin)}`
        : `Entrada: ${fmtD(ini)}. Elegí ahora tu última noche (o consultá solo ese día).`;
      msg = `Hola, buen día.\nQuisiera consultar disponibilidad para el departamento de San Juan 2530 para las noches del ${fmtD(ini)} al ${fmtD(ultima)} (${n} ${n === 1 ? "noche" : "noches"}).\nMuchas gracias.`;
      btnLimpiar.hidden = false;
    }
    btnWsp.href = WSP + encodeURIComponent(msg);
  }

  const fmtDestino = new Intl.DateTimeFormat("en-CA", {
    timeZone: TZ_DESTINO,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    hourCycle: "h23",
  });

  function hoyEnDestino() {
    const p = {};
    fmtDestino.formatToParts(new Date()).forEach((x) => (p[x.type] = x.value));
    return { anio: Number(p.year), mes: Number(p.month) - 1, dia: Number(p.day), hora: Number(p.hour) };
  }

  const HORA_CIERRE = 9;
  let hoy = hoyEnDestino();
  function minimoKey() {
    const b = new Date(hoy.anio, hoy.mes, hoy.dia);
    if (hoy.hora >= HORA_CIERRE) b.setDate(b.getDate() + 1);
    return clave(b.getFullYear(), b.getMonth(), b.getDate());
  }
  let viewYear = hoy.anio;
  let viewMonth = hoy.mes;
  const limite = hoy.anio * 12 + hoy.mes + MESES_ADELANTE;

  const mqDosMeses = window.matchMedia("(min-width: 720px)");

  const clave = (y, m, d) =>
    `${y}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  const aFecha = (k) => {
    const [y, m, d] = k.split("-").map(Number);
    return new Date(y, m - 1, d);
  };

  function crearMes(anio, mes, pos, total) {
    const seccion = document.createElement("div");
    seccion.className = "cal-mes";

    const head = document.createElement("div");
    head.className = "cal-head";

    const indice = anio * 12 + mes;
    const primero = indice === hoy.anio * 12 + hoy.mes;

    head.appendChild(
      pos === 0
        ? botonNav(-1, "Mes anterior", viewYear * 12 + viewMonth <= hoy.anio * 12 + hoy.mes)
        : espacio(),
    );

    const titulo = document.createElement("span");
    titulo.className = "cal-titulo";
    titulo.textContent = `${MESES[mes]} ${anio}`;
    head.appendChild(titulo);

    head.appendChild(
      pos === total - 1
        ? botonNav(1, "Mes siguiente", indice >= limite)
        : espacio(),
    );
    seccion.appendChild(head);

    const grid = document.createElement("div");
    grid.className = "cal-grid";
    DIAS.forEach((d) => {
      const el = document.createElement("div");
      el.className = "cal-dow";
      el.textContent = d;
      grid.appendChild(el);
    });

    let offset = new Date(anio, mes, 1).getDay() - 1;
    if (offset < 0) offset = 6;
    for (let i = 0; i < offset; i++) {
      const v = document.createElement("div");
      v.className = "cal-day empty";
      grid.appendChild(v);
    }

    const dias = new Date(anio, mes + 1, 0).getDate();
    for (let d = 1; d <= dias; d++) {
      const el = document.createElement("div");
      el.className = "cal-day";
      el.textContent = d;

      const k = clave(anio, mes, d);
      const nombre = `${d} de ${MESES[mes].toLowerCase()} de ${anio}`;
      const esHoy = anio === hoy.anio && mes === hoy.mes && d === hoy.dia;
      const pasado = k < minimoKey();

      if (esHoy) el.classList.add("hoy");

      if (pasado) {
        el.classList.add("pasado");
        el.setAttribute("aria-label", `${nombre}, pasado`);
      } else if (!estado.cargado) {
        el.classList.add("pendiente");
        el.setAttribute("aria-label", nombre);
      } else if (ocupadas.has(k)) {
        el.classList.add("booked");
        el.setAttribute("aria-label", `${nombre}, reservado`);
      } else {
        el.classList.add("libre");
        el.dataset.key = k;
        if (k === ini || k === fin) el.classList.add("selected");
        else if (ini && fin && k > ini && k < fin) el.classList.add("in-range");
        el.setAttribute("aria-label", `${nombre}, disponible`);
      }
      grid.appendChild(el);
    }

    seccion.appendChild(grid);
    return seccion;
  }

  function botonNav(dir, etiqueta, deshabilitado) {
    const b = document.createElement("button");
    b.type = "button";
    b.dataset.nav = String(dir);
    b.setAttribute("aria-label", etiqueta);
    b.disabled = deshabilitado;
    b.innerHTML = `<svg class="ic-sm${dir < 0 ? " rot180" : ""}"><use href="#ic-chevron"/></svg>`;
    return b;
  }

  function espacio() {
    const s = document.createElement("span");
    s.className = "cal-nav-vacio";
    s.setAttribute("aria-hidden", "true");
    return s;
  }

  function render() {
    hoy = hoyEnDestino();
    if (ini && ini < minimoKey()) ini = fin = null;
    const total = mqDosMeses.matches ? 2 : 1;
    contenedor.classList.toggle("cal-cargando", !estado.cargado);
    contenedor.innerHTML = "";

    const meses = document.createElement("div");
    meses.className = `cal-meses cal-meses-${total}`;
    for (let i = 0; i < total; i++) {
      const off = viewMonth + i;
      const anio = viewYear + Math.floor(off / 12);
      const mes = ((off % 12) + 12) % 12;
      meses.appendChild(crearMes(anio, mes, i, total));
    }
    contenedor.appendChild(meses);
    if (viewYear === hoy.anio && viewMonth === hoy.mes) {
      const nota = document.createElement("p");
      nota.className = "cal-note";
      if (hoy.hora >= HORA_CIERRE) {
        nota.classList.add("cal-note-cerrado");
        nota.textContent = "Hoy ya no se puede reservar: las reservas para el mismo día cierran a las 09:00. La estadía puede arrancar desde mañana.";
      } else {
        nota.textContent = "Podés reservar para hoy mismo hasta las 09:00.";
      }
      contenedor.appendChild(nota);
    }
    actualizarCta();
  }

  contenedor.addEventListener("click", (e) => {
    const dia = e.target.closest(".cal-day.libre[data-key]");
    if (dia) {
      const k = dia.dataset.key;
      if (!ini || fin) {
        ini = k;
        fin = null;
      } else {
        const [a, b] = k < ini ? [k, ini] : [ini, k];
        if (hayOcupadasEntre(a, b)) {
          ini = k;
        } else {
          ini = a;
          fin = a === b ? null : b;
        }
      }
      render();
      return;
    }
    const nav = e.target.closest("[data-nav]");
    if (!nav || nav.disabled) return;
    viewMonth += Number(nav.dataset.nav);
    if (viewMonth < 0) { viewMonth = 11; viewYear--; }
    if (viewMonth > 11) { viewMonth = 0; viewYear++; }
    render();
  });

  btnLimpiar.addEventListener("click", () => {
    ini = fin = null;
    render();
  });

  if (mqDosMeses.addEventListener) mqDosMeses.addEventListener("change", render);
  else if (mqDosMeses.addListener) mqDosMeses.addListener(render);

  function mostrarBanner(tipo) {
    if (tipo === "cargando") {
      banner.className = "cal-banner";
      banner.textContent = "Cargando disponibilidad…";
      banner.hidden = false;
    } else if (tipo === "error") {
      banner.className = "cal-banner cal-banner-error";
      banner.textContent = "No pudimos cargar la disponibilidad. Revisá tu conexión.";
      const r = document.createElement("button");
      r.type = "button";
      r.id = "calReintentar";
      r.textContent = "Reintentar";
      banner.appendChild(r);
      banner.hidden = false;
    } else {
      banner.hidden = true;
      banner.textContent = "";
    }
  }

  banner.addEventListener("click", (e) => {
    if (e.target.closest("#calReintentar")) cargarInicial();
  });

  async function cargarFechas() {
    let data;
    try {
      const resp = await fetch(API_OCUPACION, { headers: { Accept: "application/json" } });
      const cuerpo = await resp.json().catch(() => ({}));
      if (!resp.ok) throw new Error(cuerpo.error || `Error ${resp.status}`);
      data = cuerpo.fechas;
    } catch (error) {
      console.error("[calendario] no se pudieron traer las fechas:", error.message);
      return false;
    }

    ocupadas.clear();
    for (const r of data || []) {
      const cursor = aFecha(r.check_in);
      const salida = aFecha(r.check_out);
      let vueltas = 0;
      while (cursor <= salida && vueltas++ < 400) {
        ocupadas.add(clave(cursor.getFullYear(), cursor.getMonth(), cursor.getDate()));
        cursor.setDate(cursor.getDate() + 1);
      }
    }

    estado.cargado = true;
    if (ini && hayOcupadasEntre(ini, fin || ini)) ini = fin = null;
    const hora = new Date().toLocaleTimeString("es-AR", {
      hour: "2-digit",
      minute: "2-digit",
      timeZone: TZ_DESTINO,
    });
    actualizado.textContent = `Actualizado a las ${hora}`;
    actualizado.hidden = false;
    render();
    return true;
  }

  async function cargarInicial() {
    mostrarBanner("cargando");
    mostrarBanner((await cargarFechas()) ? null : "error");
  }

  const refresco = { timer: null, espera: REFRESCO_MS, corriendo: false };

  async function refrescar() {
    if (refresco.corriendo || document.hidden || !estado.cargado) return true;
    refresco.corriendo = true;
    try {
      return await cargarFechas();
    } finally {
      refresco.corriendo = false;
    }
  }

  async function ciclar() {
    const ok = await refrescar();
    refresco.espera = ok ? REFRESCO_MS : Math.min(refresco.espera * 2, REFRESCO_MAX_MS);
    refresco.timer = setTimeout(ciclar, refresco.espera);
  }

  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) refrescar();
  });

  render();
  cargarInicial();
  refresco.timer = setTimeout(ciclar, REFRESCO_MS);
})();
