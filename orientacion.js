// ==================== orientacion.js - Carreras de orientación / topográficas ====================
// Versión: 3.3 - Logo nuevo (el topo) más grande; «Distancia media».
// (3.2) - Logo de MILITOPO en la tarjeta (militopo.png).
// (3.1) - Tras pulsar INSCRIBIRME EN MILITOPO el botón pasa a INICIAR CARRERA (activo el día de la carrera, o 2 h antes si hay hora).
// (3.0) - Ficha = tarjeta «en colaboración con MILITOPO» (lugar, fecha, recorrido, fichaje, distancia, dificultad, plano PDF, inscripción); sin parte principal/calorías/tiempo. El botón de inscripción está activo hasta el final del día de la carrera.
// (2.1) - Modalidad y sistema de control en la ficha (con material automático); SUBIR GPX siempre visible y apagado fuera del día.
// (2.0) Rehecho: la carrera es un TIPO DE SESIÓN más (session-invites.js la crea y la envía; calendar.js la pinta).
//
// QUÉ HACE ESTE ARCHIVO
//  1) En la ficha de una sesión de tipo «orientacion» (calendar.js la llama) pinta: datos de la carrera (nivel, hora, notas),
//     el botón «ENTRAR EN LA CARRERA» y el botón «SUBIR GPX».
//  2) El enlace se activa a las 00:00 del día de la sesión o, si la sesión lleva hora, 2 horas antes. Antes sale apagado.
//  3) «SUBIR GPX»: se elige el archivo GPX/TCX de la app de orientación, se lee en el propio móvil (distancia, tiempo, ritmo),
//     se enseña una vista previa editable y se guarda marcando ESA sesión como realizada (km, calorías, carga, muro, perfil).
//     Los récords por tramos no se tocan. «Marcar como realizada» (a mano) sigue siendo la casilla normal del calendario.
//  Solo se puede subir el día de la sesión (igual que marcarla como realizada).
//
// Depende de: firebaseServices, AppState, Utils, PlanGenerator (calendar.js) y, para dibujar/recortar la ruta, GPSTracker.

const Orientacion = {
  HORAS_ANTES: 2,
  LOGO_ORGANIZADOR: 'militopo.png',   // logo de MILITOPO (vacío = sin logo)
  MAX_ARCHIVO_BYTES: 15 * 1024 * 1024,
  MAX_KM: 80,
  MIN_KM: 0.3,
  MIN_MS: 3 * 60 * 1000,
  MAX_MS: 12 * 3600 * 1000,
  MIN_RITMO: 2.5,   // min/km: más rápido no es creíble
  MAX_RITMO: 40,    // min/km: más lento tampoco

  _timer: null,
  _ctx: null,       // { sesion, diaIndex } de la subida en curso
  _parseado: null,

  // ───────────────────────── utilidades ─────────────────────────
  _esc(s) { return (window.Utils && Utils.escapeHTML) ? Utils.escapeHTML(String(s == null ? '' : s)) : String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); },
  _toast(msg, tipo, ms) { if (window.Utils && Utils.showToast) Utils.showToast(msg, tipo || 'info', ms || 3000); },
  _pad(n) { return String(n).padStart(2, '0'); },
  _enlaceValido(url) { return /^https:\/\/[^\s]+\.[^\s]+$/i.test(String(url || '').trim()); },
  _svgBrujula(px) {
    return `<svg width="${px}" height="${px}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9.5"/><path d="M15.5 8.5l-2 5-5 2 2-5z" fill="currentColor" fill-opacity="0.25"/><circle cx="12" cy="12" r="0.9" fill="currentColor"/></svg>`;
  },

  // Fecha (00:00 local) de la sesión del plan: inicio del plan + (diaIndex - 1)
  _fechaSesion(diaIndex) {
    const ini = (window.PlanGenerator && PlanGenerator._fechaInicioPlan)
      || (AppState && AppState.planGeneradoActual && AppState.planGeneradoActual.fechaInicio);
    if (!ini) return null;
    const d = new Date(ini);
    if (isNaN(d.getTime())) return null;
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() + (diaIndex - 1));
    return d;
  },
  _esHoy(fecha) { const h = new Date(); h.setHours(0, 0, 0, 0); return !!fecha && fecha.getTime() === h.getTime(); },

  // Momento en que se activa el enlace: hora - 2 h, o las 00:00 del día si no hay hora.
  _inicioVentana(fecha, hora) {
    if (!fecha) return null;
    const m = /^(\d{2}):(\d{2})$/.exec(hora || '');
    if (m) {
      const d = new Date(fecha.getFullYear(), fecha.getMonth(), fecha.getDate(), +m[1], +m[2], 0, 0);
      return new Date(d.getTime() - this.HORAS_ANTES * 3600 * 1000);
    }
    return new Date(fecha.getTime());
  },
  _finDia(fecha) { return fecha ? new Date(fecha.getFullYear(), fecha.getMonth(), fecha.getDate(), 23, 59, 59, 999) : null; },
  // 'futura' | 'activa' | 'pasada'
  estado(fecha, hora, ahora) {
    const t = (ahora || new Date()).getTime();
    const ini = this._inicioVentana(fecha, hora), fin = this._finDia(fecha);
    if (!ini || !fin) return 'pasada';
    if (t < ini.getTime()) return 'futura';
    if (t <= fin.getTime()) return 'activa';
    return 'pasada';
  },
  _textoActivacion(fecha, hora) {
    const ini = this._inicioVentana(fecha, hora);
    if (!ini) return 'SE ACTIVA EL DÍA DE LA CARRERA';
    const dd = `${this._pad(ini.getDate())}/${this._pad(ini.getMonth() + 1)}`;
    if (hora) return `SE ACTIVA EL ${dd} A LAS ${this._pad(ini.getHours())}:${this._pad(ini.getMinutes())}`;
    return `SE ACTIVA EL DÍA ${dd}`;
  },

  // ───────────────────────── ficha de la sesión (la llama calendar.js) ─────────────────────────
  // Añade al final de la ficha: datos de la carrera + botón de entrar + botón de subir GPX.
  pintarEnDetalle(contenedor, sesion, diaIndex) {
    try {
      if (!contenedor || !sesion || !sesion.detalle) return;
      const det = sesion.detalle;
      const fecha = this._fechaSesion(diaIndex);
      const hora = (det.hora || '').trim();
      const enlace = String(det.enlace || '').trim();
      const hecha = !!(AppState.sesionesRealizadas && AppState.sesionesRealizadas[diaIndex]);
      const btnBase = 'display:block; width:100%; box-sizing:border-box; height:50px; padding:0 14px; border-radius:14px; font-size:13px; font-weight:700; letter-spacing:1px; line-height:1.2; text-align:center; margin:0; font-family:inherit;';

      const wrap = document.createElement('div');
      wrap.id = 'orientacionBloque';
      wrap.style.cssText = 'margin-top:18px;';

      // ── Tarjeta de la carrera (en colaboración con MILITOPO) ──
      const ctl = String(det.controlOrientacion || '');
      const materialControl = /pinza/i.test(ctl) ? 'Tarjeta de control (se recoge en la salida)'
        : /c[oó]digo/i.test(ctl) ? 'Bolígrafo y hoja para anotar los códigos'
        : /qr|gps/i.test(ctl) ? 'Móvil cargado, con datos y la app abierta' : '';
      const fechaTxt = det.fechaTextoOrientacion || (fecha ? fecha.toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' }) : '');
      const km = parseFloat(det.distanciaEstimada);
      const filas = [];
      if (det.lugarOrientacion) filas.push(['Lugar', det.lugarOrientacion]);
      if (fechaTxt) filas.push(['Fecha', fechaTxt]);
      if (hora) filas.push(['Inicio previsto', hora + ' h']);
      if (det.recorridoOrientacion) filas.push(['Recorrido', det.recorridoOrientacion]);
      if (ctl) filas.push(['Fichaje', ctl]);
      if (km > 0) filas.push(['Distancia media', String(km).replace('.', ',') + ' km']);
      const dif = det.dificultadOrientacion || det.nivelOrientacion;
      if (dif) filas.push(['Dificultad', dif]);
      if (materialControl) filas.push(['Material', materialControl]);
      if (det.notasOrientacion) filas.push(['Punto de encuentro / material', det.notasOrientacion]);
      const org = det.organizadorOrientacion || 'MILITOPO';
      const logo = this.LOGO_ORGANIZADOR ? `<img src="${this._esc(this.LOGO_ORGANIZADOR)}" alt="${this._esc(org)}" style="height:56px; width:auto; flex-shrink:0; margin:-4px 0;">` : '';
      const ficha = document.createElement('div');
      ficha.style.cssText = 'padding:14px; margin-bottom:12px; border-radius:14px; background:var(--bg-primary); border:1px solid var(--border-color);';
      ficha.innerHTML = `
        <div style="display:flex; align-items:center; justify-content:space-between; gap:10px; margin-bottom:10px;">
          <div style="display:flex; align-items:center; gap:8px; color:var(--gold);">${this._svgBrujula(18)}<span style="font-size:10px; letter-spacing:1.5px; font-weight:700;">${this._esc((det.modalidadOrientacion || 'Carrera de orientación').toUpperCase())}</span></div>
          ${logo}
        </div>
        <div style="font-size:11px; color:var(--text-secondary); margin-bottom:8px; line-height:1.4;">En colaboración con <strong style="color:var(--gold);">${this._esc(org)}</strong> · Orientación deportiva</div>
        ${filas.map(([k, v]) => `<div style="display:flex; justify-content:space-between; gap:12px; font-size:12px; margin-top:5px;"><span style="color:var(--text-secondary); flex-shrink:0;">${this._esc(k)}</span><strong style="color:var(--text-primary); text-align:right; word-break:break-word;">${this._esc(v)}</strong></div>`).join('')}`;
      wrap.appendChild(ficha);

      // Plano y simbología (PDF): siempre disponible para poder estudiarlo antes
      const plano = String(det.enlacePlano || '').trim();
      if (this._enlaceValido(plano)) {
        const pdf = document.createElement('button');
        pdf.type = 'button';
        pdf.id = 'orientacionPlanoBtn';
        pdf.textContent = 'PLANO Y SIMBOLOGÍA (PDF)';
        pdf.style.cssText = btnBase + 'margin-bottom:10px; background:transparent; color:var(--gold); border:1px solid var(--gold); cursor:pointer;';
        pdf.addEventListener('click', () => window.open(plano, '_blank', 'noopener'));
        wrap.appendChild(pdf);
      }

      // Inscripción en MILITOPO → INICIAR CARRERA
      // 1) Antes de inscribirse: «INSCRIBIRME EN MILITOPO» (activo hasta el final del día de la carrera).
      // 2) Al pulsarlo y volver, el botón pasa a «INICIAR CARRERA»: apagado hasta el día (00:00, o 2 h antes si hay hora) y
      //    ese día abre directamente MILITOPO. RI5 no puede comprobar que la inscripción se completó: se recuerda que el usuario
      //    la abrió (solo en este móvil, sin gastar datos); un enlace pequeño permite volver a inscribirse.
      const entrar = document.createElement('button');
      entrar.type = 'button';
      entrar.id = 'orientacionEntrarBtn';
      const reinsc = document.createElement('button');
      reinsc.type = 'button';
      reinsc.id = 'orientacionReinscribirBtn';
      reinsc.textContent = '¿No te has inscrito? Volver a inscribirme';
      reinsc.style.cssText = 'display:none; width:100%; margin:8px 0 0; padding:6px; background:none; border:none; color:var(--text-secondary); font-size:11px; text-decoration:underline; font-family:inherit; cursor:pointer;';
      const clave = 'ri5_ori_insc_' + ((window.AppState && AppState.currentUserId) || 'u') + '_' + enlace.slice(-48);
      const leer = () => { try { return localStorage.getItem(clave) === '1'; } catch (e) { return false; } };
      const guardar = (v) => { try { if (v) localStorage.setItem(clave, '1'); else localStorage.removeItem(clave); } catch (e) { /* sin almacenamiento: no se recuerda */ } };
      const fin = this._finDia(fecha);
      const apagar = (html) => { entrar.disabled = true; entrar.innerHTML = html; entrar.style.cssText = btnBase + 'height:auto; min-height:50px; padding:8px 14px; background:var(--bg-primary); color:var(--text-secondary); border:1px solid var(--border-color); opacity:0.75; cursor:default;'; };
      const encender = (txt) => { entrar.disabled = false; entrar.textContent = txt; entrar.style.cssText = btnBase + 'background:var(--gold); color:var(--on-accent); border:1px solid var(--rim-color, rgba(255,255,255,0.12)); box-shadow:var(--shadow-md); cursor:pointer;'; };
      const pintarEntrar = () => {
        reinsc.style.display = 'none';
        const est = this.estado(fecha, hora);
        if (est === 'pasada') { apagar('CARRERA FINALIZADA'); return; }
        if (!this._enlaceValido(enlace)) { apagar('ENLACE NO DISPONIBLE'); return; }
        if (!leer()) { encender('INSCRIBIRME EN ' + org.toUpperCase()); return; }
        reinsc.style.display = 'block';
        if (est === 'activa') encender('INICIAR CARRERA');
        else apagar('INICIAR CARRERA<br><span style="font-size:10px; font-weight:600; letter-spacing:0.5px;">' + this._esc((t => t.charAt(0) + t.slice(1).toLowerCase())(this._textoActivacion(fecha, hora))) + '</span>');
      };
      pintarEntrar();
      entrar.addEventListener('click', () => {
        if (!this._enlaceValido(enlace)) { this._toast('Esta carrera no tiene un enlace válido', 'error'); return; }
        if (!leer()) { guardar(true); window.open(enlace, '_blank', 'noopener'); setTimeout(pintarEntrar, 400); return; }
        if (this.estado(fecha, hora) !== 'activa') { pintarEntrar(); this._toast('Todavía no está activa', 'info'); return; }
        window.open(enlace, '_blank', 'noopener');
      });
      reinsc.addEventListener('click', () => { guardar(false); pintarEntrar(); });
      wrap.appendChild(entrar);
      wrap.appendChild(reinsc);

      // Se activa sola si la ficha sigue abierta cuando llega la hora (máx. 24 h de espera)
      if (this._timer) { clearTimeout(this._timer); this._timer = null; }
      const ini = this._inicioVentana(fecha, hora);
      if (ini && this.estado(fecha, hora) === 'futura') {
        const espera = ini.getTime() - Date.now() + 500;
        if (espera > 0 && espera < 24 * 3600 * 1000) {
          this._timer = setTimeout(() => { if (document.body.contains(entrar)) pintarEntrar(); }, espera);
        }
      }

      // Botón de subir GPX: solo el día de la sesión y si aún no está realizada
      if (!hecha) {
        const subir = document.createElement('button');
        subir.type = 'button';
        subir.id = 'orientacionSubirBtn';
        subir.textContent = 'SUBIR GPX';
        if (this._esHoy(fecha)) {
          subir.style.cssText = btnBase + 'margin-top:10px; background:transparent; color:var(--gold); border:1px solid var(--gold); cursor:pointer;';
          subir.addEventListener('click', () => this.subirTrack(sesion, diaIndex));
        } else {
          // Apagado: solo se puede subir el día de la carrera
          subir.disabled = true;
          subir.style.cssText = btnBase + 'margin-top:10px; background:var(--bg-primary); color:var(--text-secondary); border:1px solid var(--border-color); opacity:0.75; cursor:default;';
        }
        wrap.appendChild(subir);
      }
      contenedor.appendChild(wrap);
    } catch (e) { console.warn('Orientación: no se pudo pintar la ficha:', e); }
  },

  // ───────────────────────── GPX / TCX ─────────────────────────
  _haversineM(a, b) {
    const R = 6371000, rad = Math.PI / 180;
    const dLat = (b.lat - a.lat) * rad, dLng = (b.lng - a.lng) * rad;
    const s = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
  },

  // Devuelve { puntos:[{lat,lng,ts}], km, ms (o null si el archivo no trae horas), inicioTs, finTs }.
  _parsear(texto) {
    const doc = new DOMParser().parseFromString(texto, 'text/xml');
    if (doc.getElementsByTagName('parsererror').length) throw new Error('El archivo no es un GPX/TCX válido');
    const crudos = [];
    const num = (v) => { const n = parseFloat(v); return isFinite(n) ? n : NaN; };
    const hijo = (el, nombre) => { const l = el.getElementsByTagNameNS('*', nombre); return l.length ? l[0].textContent : null; };
    const trkpts = doc.getElementsByTagNameNS('*', 'trkpt');
    if (trkpts.length) {
      for (let i = 0; i < trkpts.length; i++) {
        const el = trkpts[i];
        const t = hijo(el, 'time');
        crudos.push({ lat: num(el.getAttribute('lat')), lng: num(el.getAttribute('lon')), ts: t ? Date.parse(t) : NaN });
      }
    } else {
      const tps = doc.getElementsByTagNameNS('*', 'Trackpoint');
      for (let i = 0; i < tps.length; i++) {
        const el = tps[i];
        const t = hijo(el, 'Time');
        crudos.push({ lat: num(hijo(el, 'LatitudeDegrees')), lng: num(hijo(el, 'LongitudeDegrees')), ts: t ? Date.parse(t) : NaN });
      }
    }
    // Limpieza: coordenadas válidas, sin repetidos y sin saltos imposibles (> 11 m/s ≈ 40 km/h entre puntos con hora)
    const puntos = [];
    for (const p of crudos) {
      if (!isFinite(p.lat) || !isFinite(p.lng) || Math.abs(p.lat) > 90 || Math.abs(p.lng) > 180) continue;
      if (p.lat === 0 && p.lng === 0) continue;
      const ult = puntos[puntos.length - 1];
      if (ult) {
        const d = this._haversineM(ult, p);
        if (isFinite(p.ts) && isFinite(ult.ts)) {
          const dt = (p.ts - ult.ts) / 1000;
          if (dt <= 0) continue;
          if (d / dt > 11) continue;
        } else if (d > 1000) {
          continue;
        }
      }
      puntos.push({ lat: p.lat, lng: p.lng, ts: isFinite(p.ts) ? p.ts : null });
    }
    if (puntos.length < 10) throw new Error('El archivo no tiene recorrido suficiente');
    let m = 0;
    for (let i = 1; i < puntos.length; i++) m += this._haversineM(puntos[i - 1], puntos[i]);
    const todosConHora = puntos.every(p => p.ts !== null);
    const inicioTs = todosConHora ? puntos[0].ts : null;
    const finTs = todosConHora ? puntos[puntos.length - 1].ts : null;
    const ms = (todosConHora && finTs > inicioTs) ? (finTs - inicioTs) : null;
    return { puntos, km: m / 1000, ms, inicioTs, finTs };
  },

  // ───────────────────────── subir track ─────────────────────────
  subirTrack(sesion, diaIndex) {
    if (!AppState || !AppState.currentUserId || !AppState.planActualId) { this._toast('Necesitas un plan activo', 'warning'); return; }
    if (window.GPSTracker && GPSTracker.isRunning) { this._toast('Hay una sesión en curso', 'warning'); return; }
    const fecha = this._fechaSesion(diaIndex);
    if (!this._esHoy(fecha)) { this._toast('Solo se puede subir el día de la carrera', 'info', 3500); return; }
    if (AppState.sesionesRealizadas && AppState.sesionesRealizadas[diaIndex]) { this._toast('Esta sesión ya está realizada', 'info'); return; }
    this._ctx = { sesion, diaIndex };
    this._modalElegir();
  },

  _cerrarModal() { const o = document.getElementById('orientacionSubida'); if (o) o.remove(); },
  _abrirModal(html) {
    this._cerrarModal();
    const ov = document.createElement('div');
    ov.id = 'orientacionSubida';
    ov.style.cssText = 'position:fixed; top:0; left:0; width:100%; height:100%; background:rgba(0,0,0,0.88); z-index:100060; display:flex; align-items:center; justify-content:center; padding:16px; box-sizing:border-box;';
    ov.innerHTML = `<div style="background:var(--bg-card); border:1px solid var(--border-color); border-radius:16px; max-width:400px; width:100%; padding:18px; box-sizing:border-box; max-height:92vh; overflow-y:auto; -webkit-overflow-scrolling:touch;">${html}</div>`;
    document.body.appendChild(ov);
    return ov;
  },

  _modalElegir(error) {
    const b = 'display:block; width:100%; height:48px; margin:0 0 10px 0; border-radius:14px; cursor:pointer; font-size:13px; font-weight:700; letter-spacing:1px;';
    this._abrirModal(`
      <h3 style="margin:0 0 6px 0; text-align:center; color:var(--gold);">SUBIR GPX</h3>
      <p style="margin:0 0 14px 0; font-size:12px; color:var(--text-secondary); text-align:center; line-height:1.4;">Elige el archivo GPX o TCX que exporta la app de orientación (guárdalo antes en la app Archivos). Se lee en tu móvil: el archivo no se sube a ningún sitio.</p>
      ${error ? `<p style="margin:0 0 12px 0; font-size:12px; color:var(--accent-red, #e5534b); text-align:center; line-height:1.4;">${this._esc(error)} Si no puedes usar el archivo, cierra esto y marca la sesión como realizada escribiendo distancia y tiempo.</p>` : ''}
      <input type="file" id="orientArchivo" style="display:none;">
      <button type="button" onclick="document.getElementById('orientArchivo').click()" style="${b} background:var(--gold); color:var(--on-accent); border:1px solid var(--rim-color, rgba(255,255,255,0.12)); box-shadow:var(--shadow-md);">ELEGIR ARCHIVO</button>
      <button type="button" class="action-button" onclick="Orientacion._cerrarModal()" style="${b} margin-bottom:0;">CANCELAR</button>`);
    const inp = document.getElementById('orientArchivo');
    inp.addEventListener('change', async () => {
      const f = inp.files && inp.files[0];
      if (!f) return;
      try {
        if (f.size > this.MAX_ARCHIVO_BYTES) throw new Error('El archivo es demasiado grande.');
        const texto = await f.text();
        const r = this._parsear(texto);
        let aviso = '';
        if (r.ms === null) aviso = 'El archivo no trae horas: escribe tú el tiempo.';
        else if (r.km < this.MIN_KM) aviso = 'El recorrido es muy corto: revisa los datos.';
        this._modalDatos(r, aviso);
      } catch (e) {
        console.warn('Orientación: archivo no válido:', e);
        this._modalElegir('No se pudo leer el archivo' + (e && e.message ? ' (' + e.message.replace(/\.$/, '') + ').' : '.'));
      }
    });
  },

  // Vista previa y datos editables
  _modalDatos(r, aviso) {
    this._parseado = r;
    const km = r.km;
    const ms = r.ms || 0;
    const h = ms ? Math.floor(ms / 3600000) : '';
    const mi = ms ? Math.floor((ms % 3600000) / 60000) : '';
    const s = ms ? Math.floor((ms % 60000) / 1000) : '';
    let svg = '';
    try { if (window.GPSTracker && GPSTracker.renderTrackSVG) svg = GPSTracker.renderTrackSVG(GPSTracker._decimarPuntos(r.puntos, 400), 340, 130, ''); } catch (e) {}
    const inp = 'width:100%; box-sizing:border-box; text-align:center; margin:0;';
    const lab = 'display:block; font-size:11px; color:var(--text-secondary); margin-bottom:4px; text-align:center;';
    this._abrirModal(`
      <h3 style="margin:0 0 10px 0; text-align:center; color:var(--gold);">REVISA TU CARRERA</h3>
      ${svg ? `<div style="margin-bottom:12px; border-radius:12px; overflow:hidden; background:var(--bg-primary); border:1px solid var(--border-color);">${svg}</div>` : ''}
      ${aviso ? `<p style="margin:0 0 12px 0; font-size:12px; color:var(--text-secondary); text-align:center; line-height:1.4;">${this._esc(aviso)}</p>` : ''}
      <label style="${lab}">DISTANCIA (KM)</label>
      <input type="number" inputmode="decimal" step="0.01" min="0" id="orientKm" value="${Math.round(km * 100) / 100}" placeholder="0.00" style="${inp} margin-bottom:10px;">
      <div style="display:flex; gap:8px; margin-bottom:10px;">
        <div style="flex:1;"><label style="${lab}">HORAS</label><input type="number" inputmode="numeric" min="0" max="12" id="orientH" value="${h}" placeholder="0" style="${inp}"></div>
        <div style="flex:1;"><label style="${lab}">MIN</label><input type="number" inputmode="numeric" min="0" max="59" id="orientM" value="${mi}" placeholder="0" style="${inp}"></div>
        <div style="flex:1;"><label style="${lab}">SEG</label><input type="number" inputmode="numeric" min="0" max="59" id="orientS" value="${s}" placeholder="0" style="${inp}"></div>
      </div>
      <div id="orientRitmo" style="font-size:12px; color:var(--text-secondary); text-align:center; margin-bottom:6px;"></div>
      <div id="orientError" style="font-size:12px; color:var(--accent-red, #e5534b); text-align:center; min-height:16px; margin-bottom:8px;"></div>
      <div style="display:flex; gap:10px;">
        <button type="button" class="action-button" onclick="Orientacion._cerrarModal()">CANCELAR</button>
        <button type="button" class="button-main" id="orientConfirmarBtn" onclick="Orientacion._confirmar()">GUARDAR</button>
      </div>`);
    const act = () => this._actualizarRitmo();
    ['orientKm', 'orientH', 'orientM', 'orientS'].forEach(id => document.getElementById(id).addEventListener('input', act));
    act();
  },

  _leerCampos() {
    const km = parseFloat(String(document.getElementById('orientKm').value).replace(',', '.'));
    const h = parseInt(document.getElementById('orientH').value, 10) || 0;
    const m = parseInt(document.getElementById('orientM').value, 10) || 0;
    const s = parseInt(document.getElementById('orientS').value, 10) || 0;
    return { km, ms: ((h * 60 + m) * 60 + s) * 1000 };
  },
  _actualizarRitmo() {
    const el = document.getElementById('orientRitmo');
    if (!el) return;
    const { km, ms } = this._leerCampos();
    if (isFinite(km) && km > 0 && ms > 0) {
      const p = (ms / 60000) / km;
      let mm = Math.floor(p), ss = Math.round((p - mm) * 60);
      if (ss === 60) { mm++; ss = 0; }
      el.textContent = `Ritmo medio: ${mm}:${this._pad(ss)} /km`;
    } else el.textContent = '';
  },

  _validar(km, ms) {
    if (!isFinite(km) || km < this.MIN_KM) return `La distancia mínima es ${this.MIN_KM} km.`;
    if (km > this.MAX_KM) return `La distancia máxima es ${this.MAX_KM} km.`;
    if (!ms || ms < this.MIN_MS) return 'Indica el tiempo (mínimo 3 minutos).';
    if (ms > this.MAX_MS) return 'El tiempo máximo es 12 horas.';
    const ritmo = (ms / 60000) / km;
    if (ritmo < this.MIN_RITMO) return 'Con ese tiempo y esa distancia el ritmo no es creíble. Revísalo.';
    if (ritmo > this.MAX_RITMO) return 'Con ese tiempo y esa distancia el ritmo es demasiado lento. Revísalo.';
    return '';
  },

  async _confirmar() {
    const ctx = this._ctx, r = this._parseado;
    if (!ctx || !r) return;
    const err = document.getElementById('orientError');
    const btn = document.getElementById('orientConfirmarBtn');
    const { km, ms } = this._leerCampos();
    const msg = this._validar(km, ms);
    if (msg) { if (err) err.textContent = msg; return; }
    if (err) err.textContent = '';
    if (btn) { btn.disabled = true; btn.textContent = 'GUARDANDO...'; }
    const editado = r.ms === null || Math.abs(km - r.km) / Math.max(r.km, 0.01) > 0.01 || Math.abs(ms - r.ms) / Math.max(r.ms, 1) > 0.01;
    try {
      await this._guardarSesion(ctx.sesion, ctx.diaIndex, { km, ms, r, editado });
      this._cerrarModal();
      this._toast('Carrera registrada', 'success', 3000);
      try {
        if (window.PlanGenerator && PlanGenerator._sesionesPorDiaGlobal && PlanGenerator._sesionesPorDiaGlobal[ctx.diaIndex]) {
          PlanGenerator.abrirDetalleSesion(PlanGenerator._sesionesPorDiaGlobal[ctx.diaIndex], ctx.diaIndex);
        }
      } catch (e) {}
    } catch (e) {
      console.warn('Orientación: no se pudo guardar la carrera:', e);
      if (err) err.textContent = (e && e.message === 'NO_MARCADA') ? 'No se pudo marcar la sesión (¿ya estaba realizada?).' : 'No se pudo guardar. Inténtalo de nuevo.';
      if (btn) { btn.disabled = false; btn.textContent = 'GUARDAR'; }
    }
  },

  // Marca LA SESIÓN DEL PLAN como realizada con los datos del GPX (mismo camino que el final de una sesión con GPS).
  async _guardarSesion(sesion, diaIndex, { km, ms, r, editado }) {
    if (!window.PlanGenerator || !PlanGenerator.marcarSesionRealizada) throw new Error('PlanGenerator no disponible');
    const uid = AppState.currentUserId;
    const planId = AppState.planActualId;
    const GT = window.GPSTracker;
    const puedeTrack = !!(r && r.puntos && r.puntos.length >= 10 && GT && GT._decimarPuntos);
    let ptsFull = null, ptsWall = null, gpsTrackDocId = null;
    if (puedeTrack) {
      ptsFull = GT._decimarPuntos(r.puntos, 1500).map(p => ({ lat: p.lat, lng: p.lng }));
      ptsWall = GT._decimarPuntos(ptsFull, 500);
      try {
        const ref = await firebaseServices.db.collection('users').doc(uid).collection('gps_tracks').add({
          points: ptsFull, wallPoints: ptsWall,
          distanceKm: parseFloat(km.toFixed(3)), durationMs: ms,
          recordedAt: new Date().toISOString(), sesionIndex: diaIndex, planId,
          origen: 'archivo', orientacion: true
        });
        gpsTrackDocId = ref.id;
      } catch (e) { console.warn('gps_tracks sin permiso:', e && e.message); }
    }
    const infoGPS = (puedeTrack && r.inicioTs && r.finTs) ? { inicioTs: r.inicioTs, finTs: r.finTs, velocidadMaxKmh: null, recordsPorTramo: {} } : null;
    PlanGenerator._zapatillaPendiente = undefined;
    await PlanGenerator.marcarSesionRealizada(diaIndex, true, km, ms, null, puedeTrack, true, null, null, infoGPS);
    PlanGenerator._zapatillaPendiente = undefined;
    if (!(AppState.sesionesRealizadas && AppState.sesionesRealizadas[diaIndex])) throw new Error('NO_MARCADA');

    // Entrada del muro que acaba de crear marcarSesionRealizada
    const planRef = firebaseServices.db.collection('users').doc(uid).collection('planes').doc(planId);
    const planDoc = await planRef.get();
    const pd = planDoc.exists ? (planDoc.data() || {}) : {};
    const wallEntryId = pd.wallEntryIds && pd.wallEntryIds[diaIndex] ? pd.wallEntryIds[diaIndex] : (pd.wallEntryId && pd.wallEntryId[diaIndex]);
    const kmR = parseFloat(km.toFixed(3));
    if (puedeTrack) {
      try {
        await planRef.update({ [`gpsTrack.${diaIndex}`]: { distanceKm: kmR, durationMs: ms, recordedAt: new Date().toISOString() } });
      } catch (e) { console.warn('No se pudo anotar el track en el plan:', e && e.message); }
    }
    if (!wallEntryId) return; // la sesión ya está guardada; sin entrada de muro no hay nada más que completar

    const campos = {
      orientacion: true,
      ...(editado ? { datosEditados: true } : {}),
      gpsDistanceKm: kmR, gpsDurationMs: ms, distancia: kmR, duration: Math.floor(ms / 60000)
    };
    if (puedeTrack) {
      const rutaPublica = GT._recortarRutaPrivada ? GT._recortarRutaPrivada(ptsWall, null, GT.RADIO_PRIVADO_M) : null;
      Object.assign(campos, {
        hasGPS: true,
        ...(gpsTrackDocId ? { gpsTrackDocId } : {}),
        trackRecortado: true,
        ...(rutaPublica ? { trackPoints: rutaPublica.points.map(p => ({ lat: p.lat, lng: p.lng })) } : { trackOculto: true })
      });
    }
    await firebaseServices.db.collection('globalFeed').doc(wallEntryId).update(campos);

    // «Última sesión» del perfil (Inicio y compartir): mismos números que el muro
    try {
      const ult = AppState.currentUserData && AppState.currentUserData.ultimaSesion;
      if (ult && ult.entryId === wallEntryId) {
        const dato = { gpsDistanceKm: kmR, gpsDurationMs: ms, distancia: kmR, duration: Math.floor(ms / 60000), ...(puedeTrack ? { hasGPS: true } : {}) };
        const upd = {};
        Object.keys(dato).forEach(k => { upd['ultimaSesion.' + k] = dato[k]; });
        await firebaseServices.db.collection('users').doc(uid).update(upd);
        Object.assign(AppState.currentUserData.ultimaSesion, dato);
      }
    } catch (e) { console.warn('No se pudo actualizar «última sesión»:', e); }

    try {
      if (puedeTrack && GT.renderTrackSVG) {
        const svg = GT.renderTrackSVG(ptsWall, 400, 130, '');
        if (svg) localStorage.setItem(`mapaEstatico_${wallEntryId}`, svg);
      }
    } catch (e) {}
  }
};

window.Orientacion = Orientacion;
