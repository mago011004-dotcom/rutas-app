/* Puente entre la app y el servidor de Apps Script.
   Ofrece las mismas funciones de datos, calendario y mapas que usa la pantalla,
   con copia en el teléfono y cola de cambios para cuando no hay señal. */
(() => {
  const get = k => { try { return JSON.parse(localStorage.getItem('r_' + k)); } catch (e) { return null; } };
  const set = (k, v) => { try { localStorage.setItem('r_' + k, JSON.stringify(v)); } catch (e) {} };

  /* El enlace de instalación trae #u=<servidor>&k=<clave>; se guarda y se borra de la barra */
  const h = new URLSearchParams(location.hash.slice(1));
  if (h.get('u') && h.get('k')) {
    set('cx', { u: h.get('u'), k: h.get('k') });
    history.replaceState(null, '', location.pathname + location.search);
  }
  const demo = new URLSearchParams(location.search).has('demo');
  const cx = () => get('cx');
  const valida = u => /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(u);

  async function pedir(accion, args) {
    if (demo) return window.DEMO(accion, args);
    const c = cx();
    if (!c || !valida(c.u)) throw { code: 'sin_conexion_configurada' };
    /* text/plain evita la consulta previa (CORS) que Apps Script no contesta */
    const r = await fetch(c.u, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ clave: c.k, accion, args }) });
    const j = await r.json();
    if (!j.ok) throw { code: j.error };
    return j.r;
  }

  /* ---------- datos ---------- */
  let docs = get('docs') || {}, cola = get('cola') || [], enviando = false;
  const oyentes = [];
  const clon = v => JSON.parse(JSON.stringify(v));
  const fundir = (b, c) => {
    const r = { ...b };
    for (const [k, v] of Object.entries(c)) r[k] = v && typeof v === 'object' && !Array.isArray(v) && r[k] && typeof r[k] === 'object' ? fundir(r[k], v) : v;
    return r;
  };
  const aplicar = c => { docs[c.ruta] = c.fundir && docs[c.ruta] ? fundir(docs[c.ruta], c.v) : c.v; };
  const foto = o => {
    if (o.doc) {
      const v = docs[o.ruta];
      return { exists: !!v, data: () => clon(v), metadata: { fromCache: !o.fresco } };
    }
    return { docs: Object.keys(docs).filter(k => k.startsWith(o.ruta + '/')).map(k => ({ id: k.slice(o.ruta.length + 1), data: () => clon(docs[k]) })) };
  };
  let fresco = false;
  const avisar = () => oyentes.forEach(o => {
    o.fresco = fresco;
    const f = JSON.stringify([fresco, o.doc ? docs[o.ruta] : Object.entries(docs).filter(([k]) => k.startsWith(o.ruta + '/'))]) || '';
    if (f !== o.ultima) { o.ultima = f; o.cb(foto(o)); }
  });
  const estadoCola = () => dispatchEvent(new CustomEvent('cola', { detail: cola.length }));

  async function enviar() {
    if (enviando || !cola.length) return;
    enviando = true;
    const lote = cola.slice(0, 20);
    try {
      await pedir('guardar', { cambios: lote });
      cola = cola.slice(lote.length);
      set('cola', cola);
    } catch (e) {}
    enviando = false;
    estadoCola();
    if (cola.length && navigator.onLine) setTimeout(enviar, 5000);
  }
  async function bajar() {
    await enviar();
    const r = await pedir('datos', {});
    docs = r;
    cola.forEach(aplicar); /* lo que aún no sube manda sobre lo descargado */
    set('docs', docs);
    fresco = true;
    avisar();
  }
  function escribir(ruta, v, unir) {
    const c = { ruta, v: clon(v), fundir: unir };
    aplicar(c);
    cola.push(c);
    set('docs', docs);
    set('cola', cola);
    enviar();
    return Promise.resolve();
  }
  const oir = (ruta, doc, cb) => { const o = { ruta, doc, cb }; oyentes.push(o); setTimeout(avisar, 0); };
  const db = {
    doc: ruta => ({ onSnapshot: cb => oir(ruta, true, cb), set: v => escribir(ruta, v, false), update: v => escribir(ruta, v, true) }),
    collection: ruta => ({ onSnapshot: cb => oir(ruta, false, cb) })
  };

  /* ---------- calendario y mapas, con la misma forma que esperaba la pantalla ---------- */
  const calendario = async () => {
    const r = await pedir('calendario', {});
    return { payload: { events: r.lista }, cache: { storedAt: r.cuando } };
  };
  const herramientas = {
    list_events: calendario,
    async matrix_tool({ coordinates: p }) {
      const n = p.length, M = () => p.map(() => Array(n).fill(null)), distances = M(), durations = M(), pares = [], donde = [];
      for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
        donde.push([i, j]);
        pares.push({ a: { lat: p[i].latitude, lng: p[i].longitude }, b: { lat: p[j].latitude, lng: p[j].longitude } });
      }
      const r = await pedir('matriz', { pares });
      r.forEach((x, k) => {
        if (!x) return;
        const [i, j] = donde[k];
        distances[i][j] = distances[j][i] = x.m;
        durations[i][j] = durations[j][i] = x.s;
      });
      return { payload: { distances, durations } };
    },
    async search_and_geocode_tool({ q }) {
      const r = await pedir('buscar', { q });
      return { payload: { features: r.map(x => ({ properties: { feature_type: 'address', name: x.label, coordinates: { latitude: x.lat, longitude: x.lng } } })) } };
    },
    async static_map_image_tool(spec) {
      const linea = spec.overlays.find(o => o.type === 'path');
      const marcas = spec.overlays.filter(o => o.type === 'marker').map(o => ({ lat: o.latitude, lng: o.longitude, color: o.color, label: o.label === 'home' ? 'C' : o.label }));
      const r = await pedir('mapa', { ruta: linea && linea.encodedPolyline, color: linea && linea.strokeColor, marcas });
      return { content: [{ type: 'image', data: r.data, mimeType: r.mimeType }] };
    }
  };
  const mcp = {
    callTool: (s, nombre, args) => herramientas[nombre](args),
    watchTool: (s, nombre, args, cb) => {
      const leer = () => herramientas[nombre](args).then(result => cb({ type: 'data', result }), error => cb({ type: 'error', error }));
      leer();
      setInterval(() => { if (!document.hidden) leer(); }, 300000);
      document.addEventListener('visibilitychange', () => { if (!document.hidden) leer(); });
    }
  };

  window.puente = { demo, pares: pares => pedir('matriz', { pares }), configurado: () => demo || !!cx(), configurar: (u, k) => { if (!valida(u)) return false; set('cx', { u, k }); return true; }, pendientes: () => cola.length };
  window.claude = {
    use: async que => {
      if (!window.puente.configurado()) return null;
      if (que === 'db') {
        const intento = () => bajar().catch(e => dispatchEvent(new CustomEvent('falla', { detail: e && e.code })));
        intento();
        setInterval(() => { if (!document.hidden) intento(); }, 30000);
        document.addEventListener('visibilitychange', () => { if (!document.hidden) intento(); });
        addEventListener('online', intento);
        return db;
      }
      return mcp;
    }
  };
})();
