/* Datos inventados para probar la app sin servidor: abrir con ?demo */
(() => {
  const hoy = new Date(), d = new Date(hoy.getTime() - hoy.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
  const ev = (id, titulo, ini, fin, renta, anticipo, lat, lng) => ({ id, summary: titulo, location: 'Calle de ejemplo ' + id + ', Querétaro', description: 'Renta: $' + renta + '\nAnticipo: $' + anticipo + '\nRestan: $' + (renta - anticipo) + '\nCel: 4420000000', start: { dateTime: d + 'T' + ini + ':00-06:00' }, end: { dateTime: d + 'T' + fin + ':00-06:00' }, geo: { lat, lng } });
  const lista = [ev('d1', 'Saltimbanqui-Cliente Uno-Bluey', '11:00', '17:00', 1200, 300, 20.62, -100.40), ev('d2', 'Saltimbanqui-Cliente Dos-Dinosaurios', '13:00', '19:00', 1100, 300, 20.57, -100.37)];
  const docs = { 'config/ajustes': { cfg: {}, win: {}, homeAddr: 'Casa de ejemplo' }, 'config/mapa': { places: {}, legs: {}, coords: { H: { lat: 20.59, lng: -100.41 } } } };
  window.DEMO = async (accion, a) => {
    if (accion === 'calendario') return { lista, cuando: Date.now() };
    if (accion === 'datos') return JSON.parse(JSON.stringify(docs));
    if (accion === 'guardar') { a.cambios.forEach(c => { const v = docs[c.ruta]; docs[c.ruta] = c.mas ? { ...v, ...c.v, pagos: [...(v?.pagos || []), ...c.mas].filter(p => !c.menos.some(x => x.ts === p.ts)) } : c.fundir ? { ...v, ...c.v } : c.v; }); return true; }
    if (accion === 'matriz') return a.pares.map((p, i) => ({ m: 5000 + i * 900, s: 700 + i * 90 }));
    if (accion === 'buscar') return [];
    throw { code: 'sin_mapa_en_ejemplo' };
  };
})();
