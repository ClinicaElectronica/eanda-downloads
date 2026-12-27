'use strict';
/*
	Descarga del juego en el navegador: empieza desde que se abre la pagina, muestra el avance y reintenta.
	Dentro de la app y al probar en este equipo no hace falta: los archivos ya estan.
*/
var Descarga = (function() {
	var V = new URL(document.currentScript.src).searchParams.get('v') || '', avisar = null, hecho = 0, total = 0, fin = null, puesto = false;

	/*
		Todo lo que el juego tiene pedido (dibujos, ventanas, datos). La pantalla de carga no se quita mientras algo siga en camino.
		Los sonidos no cuentan: se adelantan en segundo plano.
	*/
	var camino = 0, movido = performance.now(), faltantes = {};
	(function() {
		var p = XMLHttpRequest.prototype, abre = p.open, envia = p.send;
		p.open = function(v, u) { this._ruta = String(u).split('?')[0]; return abre.apply(this, arguments); };
		p.send = function() {
			var x = this, r = x._ruta || '';
			if (!/\/sound\/|\.mp3$|\.ogg$/i.test(r) && !/^https?:/.test(r)) {
				camino++; movido = performance.now();
				x.addEventListener('progress', function() { movido = performance.now(); });
				var fin = false;
				// El juego suelta cada pedido en cuanto lo recibe y entonces el navegador ya no avisa "loadend": se mira antes que el (true).
				function acabo() {
					if (fin || (x.readyState != 4 && x.readyState != 0)) return;
					fin = true; camino--; movido = performance.now();
					if (x.readyState == 0) return;
					// 404: el paquete original no trae ese archivo. Sin respuesta o error del servidor: fue la conexion.
					if (x.status == 0 || x.status >= 500 || x.status == 429) faltantes[r] = true; else delete faltantes[r];
				}
				x.addEventListener('readystatechange', acabo, true);
				x.addEventListener('abort', acabo);
			}
			return envia.apply(this, arguments);
		};
	})();

	function espera(ms) { return new Promise(function(f) { setTimeout(f, ms); }); }
	function ponJuego() {
		if (puesto) return;
		puesto = true;
		var s = document.createElement('script');
		s.src = './juego.js' + (V ? '?v=' + V : '');
		s.onload = function() { Acceso.juegoLeido(); };
		s.onerror = function() { puesto = false; Acceso.fallo('No se pudo cargar el juego. Revisa tu conexión e intenta otra vez.'); };
		document.body.appendChild(s);
	}
	/** Espera a que el guardian de archivos (sw.js) de esta version tome la pagina. Sin el, todo funciona igual pero sin copia guardada. **/
	async function guardian() {
		var s = navigator.serviceWorker;
		if (!s) return;
		function mio() { return !!(s.controller && s.controller.scriptURL.indexOf('sw.js?v=' + V) > 0); }
		if (mio()) return;
		var listo = new Promise(function(f) { s.addEventListener('controllerchange', function() { if (mio()) f(); }); });
		try { await s.register('./sw.js?v=' + V); await Promise.race([listo, espera(10000)]); } catch (e) {}
	}
	async function uno(ruta) {
		for (var i = 1; ; i++) {
			try {
				var r = await fetch('./' + ruta + (ruta == 'juego.js' ? '?v=' + V : ''));
				if (!r.ok) throw new Error(ruta + ': HTTP ' + r.status);
				await r.arrayBuffer();
				return;
			} catch (e) {
				if (i >= 4) throw e;
				await espera(1500 * i);
			}
		}
	}
	async function todo() {
		await guardian();
		var l = null;
		for (var i = 1; !l; i++) {
			try { l = await (await fetch('./lista.json?v=' + V)).json(); } catch (e) { if (i >= 5) throw e; await espera(1000 * i); }
		}
		var cola = l.inicio.slice(), error = null;
		hecho = 0; total = cola.reduce(function(s, r) { return s + l.archivos[r][2]; }, 0);
		async function brazo() {
			for (var r; !error && (r = cola.shift());) {
				try { await uno(r); } catch (e) { error = e; return; }
				hecho += l.archivos[r][2];
				if (r == 'juego.js') ponJuego();
				if (avisar) avisar(avance());
			}
		}
		await Promise.all([brazo(), brazo(), brazo(), brazo(), brazo(), brazo()]);
		if (error) throw error;
	}
	function avance() { return total ? Math.floor(100 * hecho / total) : 0; }

	return {
		version: V,
		/** Cuantos archivos siguen en camino, hace cuanto que no llega nada y cuales no se pudieron bajar. **/
		enCamino: function() { return camino; },
		quieta: function() { return performance.now() - movido; },
		faltantes: function() { return Object.keys(faltantes); },
		/** Empieza (o vuelve a intentar) la descarga. **/
		empezar: function() {
			if (!V) { ponJuego(); return fin = Promise.resolve(); }
			fin = todo(); fin.catch(function() { fin = null; });
			return fin;
		},
		/** Se cumple cuando esta todo lo necesario para abrir la isla. **/
		completa: function(f) { avisar = f; if (V) f(avance()); return (fin || this.empezar()).finally(function() { avisar = null; }); }
	};
})();
