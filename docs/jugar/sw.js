'use strict';
/*
	Solo para el navegador. Guarda en el equipo los archivos del juego y reintenta los que se cortan.
	Cada archivo se guarda con su huella (lista.json, la escribe PUBLICAR_PC.bat): con una version nueva
	solo se baja lo que cambio.
*/
var V = new URL(self.location.href).searchParams.get('v') || '', BASE = new URL('./', self.location.href).href, CAJA = 'empires', PORTADA = BASE + 'portada';
var lista = null, enCamino = {};

function espera(ms) { return new Promise(function(f) { setTimeout(f, ms); }); }

/** Baja un archivo completo. Si pasan 15 s sin recibir nada, corta y vuelve a pedirlo. **/
async function bajar(url, intentos) {
	for (var i = 1; ; i++) {
		var corte = new AbortController(), reloj;
		function vivo() { clearTimeout(reloj); reloj = setTimeout(function() { corte.abort(); }, 15000); }
		try {
			vivo();
			var r = await fetch(url, { signal: corte.signal, credentials: 'omit' });
			if (r.status == 404 || r.status == 403) return r;
			if (!r.ok) throw new Error('HTTP ' + r.status);
			var tipo = r.headers.get('Content-Type') || 'application/octet-stream', partes = [];
			if (r.body && r.body.getReader) {
				for (var l = r.body.getReader(), p; !(p = await l.read()).done;) { vivo(); partes.push(p.value); }
			} else partes.push(await r.arrayBuffer());
			var b = new Blob(partes, { type: tipo });
			return new Response(b, { status: 200, headers: { 'Content-Type': tipo, 'Content-Length': String(b.size) } });
		} catch (e) {
			if (i >= intentos) throw e;
			await espera(Math.min(6000, 400 * Math.pow(2, i)));
		} finally { clearTimeout(reloj); }
	}
}

function leerLista() {
	return lista || (lista = (async function() {
		var c = await caches.open(CAJA), u = BASE + 'lista.json?v=' + V, r = await c.match(u);
		if (!r) {
			r = await bajar(u, 6);
			if (r.status != 200) throw new Error('sin lista');
			await c.put(u, r.clone()).catch(function() {});
		}
		return (await r.json()).archivos;
	})().catch(function(e) { lista = null; throw e; }));
}

async function archivo(ruta, original) {
	var a = null;
	try { a = (await leerLista())[ruta]; } catch (e) {}
	if (!a) return fetch(original);
	var url = BASE + ruta.split('/').map(encodeURIComponent).join('/') + '?h=' + a[0], c = await caches.open(CAJA), r = await c.match(url);
	if (r) return r;
	if (!enCamino[url]) enCamino[url] = bajar(url, 6).then(async function(r) {
		if (r.status != 200) return r;
		var b = await r.clone().blob();
		// Justo al publicar una version pueden mezclarse la lista vieja y el archivo nuevo: se usa, pero no se guarda.
		if (b.size != a[1]) return r;
		await c.put(url, r.clone()).catch(function() {});
		return r;
	}).finally(function() { delete enCamino[url]; });
	return (await enCamino[url]).clone();
}

async function portada(pedido) {
	var c = await caches.open(CAJA);
	try {
		var r = await Promise.race([fetch(pedido), espera(8000).then(function() { throw new Error('lento'); })]);
		if (r.ok) await c.put(PORTADA, r.clone()).catch(function() {});
		return r;
	} catch (e) {
		return (await c.match(PORTADA)) || Response.error();
	}
}

self.addEventListener('install', function(e) { e.waitUntil(leerLista().then(function() { return self.skipWaiting(); })); });
self.addEventListener('activate', function(e) {
	e.waitUntil((async function() {
		await self.clients.claim();
		var l = await leerLista(), c = await caches.open(CAJA), sirve = {};
		for (var k in l) sirve[k + '?h=' + l[k][0]] = true;
		sirve['lista.json?v=' + V] = sirve.portada = true;
		(await c.keys()).forEach(function(q) { if (!sirve[decodeURIComponent(q.url.slice(BASE.length))]) c.delete(q); });
	})());
});
self.addEventListener('fetch', function(e) {
	var q = e.request, u = new URL(q.url);
	if (q.method != 'GET' || q.url.indexOf(BASE) != 0 || q.headers.has('range')) return;
	var ruta = decodeURIComponent((u.origin + u.pathname).slice(BASE.length)), v = u.searchParams.get('v');
	if (q.mode == 'navigate' && (ruta == '' || ruta == 'index.html')) return e.respondWith(portada(q));
	// La pagina ya es de otra version: esos archivos los pide ella misma.
	if (ruta == '' || ruta == 'sw.js' || ruta == 'lista.json' || (v && v != V)) return;
	e.respondWith(archivo(ruta, q));
});
