// ==================== iconos.js - Iconos propios de RI5 (línea fina, un solo color) ====================
// Versión: 1.1 (estilo angular: esquinas rectas, un detalle macizo por icono) - Fase 1: barra inferior y tipos de sesión.
//
// Todos son trazos de 24x24 que heredan el color del texto (currentColor), así que cambian solos con el tema,
// con la pestaña activa (dorado) o con el color que se les ponga alrededor. El estilo (grosor, redondeo, tamaño
// 1.15em) vive en el CSS «.ri-icon» de index.html.
//
// USO:  Iconos.svg('plan')            -> <svg class="ri-icon">…</svg>   (para meter en innerHTML)
//       Iconos.tipo('tempo')          -> icono del tipo de sesión (si no existe, el de rodaje)
//       Iconos.svg('plan', {px: 22})  -> con tamaño fijo en píxeles
// Para añadir un icono nuevo basta con una entrada más en _P.

const Iconos = {
  _P: {
    "inicio": "<path d=\"M2.5 11.5 12 3.5l9.5 8\"/><path d=\"M5 10v10.5h14V10\"/><rect x=\"10.3\" y=\"14.2\" width=\"3.4\" height=\"6.3\" fill=\"currentColor\" stroke=\"none\"/>",
    "plan": "<path d=\"M4 5.5h12.5L20 9v11.5H4z\"/><path d=\"M4 10.5h16M8 3v4M15 3v4\"/><rect x=\"7\" y=\"13.5\" width=\"3.2\" height=\"3.2\" fill=\"currentColor\" stroke=\"none\"/>",
    "comunidad": "<path d=\"M9 4.5l3 3-3 3-3-3z\"/><path d=\"M3 20l2.8-6.5h6.4L15 20\"/><path d=\"M17 8l2 2-2 2-2-2z\" fill=\"currentColor\" stroke=\"none\"/><path d=\"M17.5 14.5l3 5.5\"/>",
    "config": "<path d=\"M12 2.8l8 4.6v9.2l-8 4.6-8-4.6V7.4z\"/><rect x=\"9.8\" y=\"9.8\" width=\"4.4\" height=\"4.4\" fill=\"currentColor\" stroke=\"none\"/>",
    "rodaje": "<path d=\"M3 17.5V8.5l4.2 1.3L10 13h5.2l5.8 2.3v2.2z\"/><path d=\"M3 21h18\"/><path d=\"M7 13.5h2M9 15.5h2\" />",
    "tempo": "<path d=\"M3.5 18a8.5 8.5 0 0 1 17 0\"/><path d=\"M12 18l4.2-6\"/><rect x=\"10\" y=\"16\" width=\"4\" height=\"4\" fill=\"currentColor\" stroke=\"none\"/><path d=\"M6 11l1.2 1M12 7.5v1.6M18 11l-1.2 1\"/>",
    "series": "<path d=\"M4 6l6 6-6 6M11 6l6 6-6 6\"/><rect x=\"18.5\" y=\"10.2\" width=\"3.2\" height=\"3.6\" fill=\"currentColor\" stroke=\"none\"/>",
    "test": "<path d=\"M12 2.5l9.5 9.5-9.5 9.5L2.5 12z\"/><rect x=\"9.8\" y=\"9.8\" width=\"4.4\" height=\"4.4\" fill=\"currentColor\" stroke=\"none\"/>",
    "largo": "<path d=\"M4.5 19.5 10 12l3.5 3L19.5 5.5\"/><rect x=\"2.5\" y=\"18\" width=\"3.4\" height=\"3.4\" fill=\"currentColor\" stroke=\"none\"/><rect x=\"17.8\" y=\"3.5\" width=\"3.8\" height=\"3.8\" fill=\"currentColor\" stroke=\"none\"/>",
    "strength": "<path d=\"M2.5 10v4M21.5 10v4M6 12h12\"/><rect x=\"5\" y=\"6.5\" width=\"2.6\" height=\"11\" fill=\"currentColor\" stroke=\"none\"/><rect x=\"16.4\" y=\"6.5\" width=\"2.6\" height=\"11\" fill=\"currentColor\" stroke=\"none\"/>",
    "caminar": "<path d=\"M6.5 3.5l3 1.5v6.5l-3 2-3-2V5z\"/><rect x=\"5\" y=\"16.5\" width=\"3\" height=\"3.5\" fill=\"currentColor\" stroke=\"none\"/><path d=\"M16.5 7.5l3 1.5v6.5l-3 2-3-2V9z\"/>",
    "orientacion": "<path d=\"M12 2.5l9.5 9.5-9.5 9.5L2.5 12z\"/><path d=\"M12 6.8l3 5.2h-6z\" fill=\"currentColor\" stroke=\"none\"/><path d=\"M9 12l3 5.2 3-5.2\"/>",
    "descanso": "<path d=\"M20 14.5A8.5 8.5 0 1 1 9.5 4a6.8 6.8 0 0 0 10.5 10.5z\"/><rect x=\"16.5\" y=\"3.5\" width=\"3\" height=\"3\" fill=\"currentColor\" stroke=\"none\"/>",
    "paquete": "<path d=\"M3.5 7.5 12 3l8.5 4.5v9L12 21l-8.5-4.5z\"/><path d=\"M3.5 7.5 12 12l8.5-4.5M12 12v9\"/>",
    "fecha": "<path d=\"M4 5.5h12.5L20 9v11.5H4z\"/><path d=\"M4 10.5h16M8 3v4M15 3v4\"/>"
},
  _TIPOS: {"rodaje": "rodaje", "tempo": "tempo", "series": "series", "test": "test", "largo": "largo", "strength": "strength", "caminar": "caminar", "orientacion": "orientacion", "descanso": "descanso", "pack": "paquete"},

  // Interruptor: con true (ahora) Iconos.tipo() devuelve el emoji de siempre; con false, el icono de línea.
  // Así el resto de archivos no necesita tocarse para cambiar de uno a otro.
  USAR_EMOJIS: true,
  _EMOJI: { rodaje: '🏃‍♂️', tempo: '⚡', series: '🔁', test: '🎯', largo: '📏', strength: '💪', caminar: '🚶', orientacion: '🧭', descanso: '😴', pack: '📦' },

  svg(nombre, opts) {
    const d = this._P[nombre] || this._P.rodaje;
    const px = opts && opts.px ? ` width="${opts.px}" height="${opts.px}"` : '';
    const base = 'stroke-linecap:square;stroke-linejoin:miter;stroke-width:2;' + (opts && opts.style ? opts.style : '');
    const extra = ` style="${base}"`;
    return `<svg class="ri-icon" viewBox="0 0 24 24"${px}${extra} aria-hidden="true">${d}</svg>`;
  },
  tipo(tipo, opts) {
    if (this.USAR_EMOJIS) return this._EMOJI[tipo] || '🏃';
    return this.svg(this._TIPOS[tipo] || 'rodaje', opts);
  }
};

window.Iconos = Iconos;
