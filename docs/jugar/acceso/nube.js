'use strict';
/*
	La partida de cada cuenta, guardada en el servidor (tabla game_backups, funcion save_game_backup).
	- Al entrar manda siempre el servidor. Nada guardado en el equipo se le envia: un jugador podria modificarlo.
	  Por eso la partida de la cuenta solo vive en memoria, y la de "Jugar sin conexion" no se puede pasar a la cuenta.
	- Se envia cada 30 s si hubo cambios y al salir. Sin poder enviar un minuto, el juego espera.
	- Cada envio dice sobre que revision se hizo. Si otro equipo avanzo la partida, este se detiene en vez de pisarla.
	- El contenido va como datos legibles (no comprimidos) con un resumen, para que el multijugador pueda consultarlo.
*/
var Nube = (function() {
	var FORMATO = 'empires-1', CADA = 30000, llamar, cuenta = null, pase = null, correo = '', alRenovar = null;
	var texto = null, revision = 0, sucia = false, enviando = false, envio = null, ultimo = 0, reloj = null, detenida = false, malDesde = 0, ocultaDesde = 0, espera = 0;

	function lee(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
	function pon(k, v) { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch (e) {} }
	function nuevoId() { var a = new Uint8Array(12); crypto.getRandomValues(a); return Array.from(a, function(b) { return ('0' + b.toString(16)).slice(-2); }).join(''); }
	function equipo() { var e = lee('eanda_equipo'); if (!e) pon('eanda_equipo', e = nuevoId()); return e; }

	// ---------- formato ----------
	/**
		Las listas largas repiten los nombres de sus campos y hasta datos enteros en cada objeto: aqui van una sola vez.
		$f: los campos de cada tipo de fila; $r: las filas (tipo y valores); {$i: n}: el dato n de `comun`. No se pierde ni cambia nada.
	**/
	function doblar(s) {
		var comun = [], veces = {}, puesto = {};
		function lista(x) { return x.length > 3 && x.every(function(o) { return o && typeof o == 'object' && !Array.isArray(o); }); }
		(function contar(x) {
			if (!x || typeof x != 'object') return;
			if (Array.isArray(x) && lista(x)) x.forEach(function(o) { for (var k in o) if (o[k] && typeof o[k] == 'object') { var t = JSON.stringify(o[k]); if (t.length > 40) veces[t] = (veces[t] || 0) + 1; } });
			for (var k in x) contar(x[k]);
		})(s);
		function celda(v) {
			if (!v || typeof v != 'object') return v;
			var t = JSON.stringify(v);
			if (!(veces[t] > 1)) return poner(v);
			if (puesto[t] == null) puesto[t] = comun.push(poner(v)) - 1;
			return { $i: puesto[t] };
		}
		function poner(x) {
			if (!x || typeof x != 'object') return x;
			if (Array.isArray(x)) {
				if (!lista(x)) return x.map(poner);
				var formas = [], donde = {};
				return { $r: x.map(function(o) {
					var k = Object.keys(o), n = JSON.stringify(k);
					if (donde[n] == null) donde[n] = formas.push(k) - 1;
					return [donde[n]].concat(k.map(function(c) { return celda(o[c]); }));
				}), $f: formas };
			}
			var r = {};
			Object.keys(x).forEach(function(k) { r[k] = poner(x[k]); });
			return r;
		}
		var partida = poner(s);
		return { partida: partida, comun: comun };
	}
	function desdoblar(d) {
		return (function abrir(x) {
			if (!x || typeof x != 'object') return x;
			if (Array.isArray(x)) return x.map(abrir);
			if (typeof x.$i == 'number') return abrir(d.comun[x.$i]);
			var r = {};
			if (x.$f && x.$r) return x.$r.map(function(v) { var o = {}; x.$f[v[0]].forEach(function(k, i) { o[k] = abrir(v[i + 1]); }); return o; });
			Object.keys(x).forEach(function(k) { r[k] = abrir(x[k]); });
			return r;
		})(d.partida);
	}
	function resumen(t) {
		try {
			var u = (typeof t == 'string' ? JSON.parse(t) : t).user_object.userInfo, j = u.player;
			return { nivel: j.level, xp: j.xp, isla: u.worldName, corazon: j.socialLevelGood };
		} catch (e) { return null; }
	}
	function paquete(t, id) {
		var s = JSON.parse(t.replace(/\\u0000/g, '')), d = doblar(s);
		return { formato: FORMATO, version: (window.Descarga && Descarga.version) || '', equipo: equipo(), envio: id, guardado: new Date().toISOString(), resumen: Object.assign({ nombre: cuenta.nombre }, resumen(s)), partida: d.partida, comun: d.comun };
	}

	// ---------- sesion ----------
	function usar(d) { pase = { acceso: d.access_token, renovar: d.refresh_token, vence: Date.now() + (d.expires_in || 3600) * 1000 }; if (alRenovar) alRenovar(pase.renovar); }
	async function renovar() {
		// Otra pestana pudo renovar antes: se usa el pase mas nuevo.
		try { var g = JSON.parse(lee('eanda_acceso') || 'null'); if (g && g.correo == correo && g.pase) pase.renovar = g.pase; } catch (e) {}
		var r = await llamar('/auth/v1/token?grant_type=refresh_token', 'POST', { refresh_token: pase.renovar });
		if (r.ok && r.datos && r.datos.user && String(r.datos.user.id) == cuenta.id) { usar(r.datos); return null; }
		return r.red || r.estado >= 500 || r.estado == 429 ? r : { ok: false, sesion: true, estado: r.estado, mensaje: 'Tu sesión terminó.' };
	}
	async function pedir(ruta, verbo, datos, opciones) {
		var mal;
		if (Date.now() > pase.vence - 90000 && (mal = await renovar())) return mal;
		var r = await llamar(ruta, verbo, datos, pase.acceso, opciones);
		if (r.estado == 401) { if (mal = await renovar()) return mal; r = await llamar(ruta, verbo, datos, pase.acceso, opciones); }
		return r;
	}
	function traer(campos) { return pedir('/rest/v1/game_backups?select=' + campos + '&user_id=eq.' + cuenta.id, 'GET'); }

	// ---------- abrir ----------
	/** Devuelve {error} o {listo: true}. **/
	async function abrir(c, d, mail) {
		cuenta = c; correo = mail; usar(d);
		detenida = false; malDesde = 0; envio = null; texto = null; sucia = false;
		var r = await traer('revision,payload');
		if (!r.ok || !Array.isArray(r.datos)) return { error: r.mensaje || 'No se pudo leer tu partida del servidor.' };
		var s = r.datos[0] || null;
		if (s && (!s.payload || s.payload.formato != FORMATO)) return { error: 'Tu partida es de una versión más nueva. Actualiza el juego.' };
		revision = s ? s.revision : 0;
		if (!s) return { listo: true };
		texto = JSON.stringify(desdoblar(s.payload));
		// Se guarda de inmediato: asi el equipo donde estaba abierta se entera de que ahora se juega aqui.
		sucia = true;
		r = await subir();
		if (r && r.ok && window.Amigos) Amigos.sostener();
		return r && !r.ok ? { error: r.mensaje || 'No se pudo guardar tu partida en el servidor.' } : { listo: true };
	}

	// ---------- guardar ----------
	/** El juego avisa cada vez que la partida cambia. **/
	function cambio(t) {
		if (!cuenta || detenida || t == texto) return;
		texto = t; sucia = true;
		programar(Math.max(2000, ultimo + CADA - Date.now()));
	}
	function programar(ms) { if (reloj || detenida) return; reloj = setTimeout(function() { reloj = null; subir(); }, ms); }

	async function subir(saliendo) {
		if (!cuenta || detenida || !texto || (!sucia && !envio)) return null;
		if (enviando) return null;
		enviando = true;
		if (reloj) { clearTimeout(reloj); reloj = null; }
		// Un envio sin respuesta se repite identico: el servidor reconoce la clave y no lo cuenta dos veces.
		if (!envio) {
			var id = nuevoId();
			try { envio = { id: id, texto: texto, cuerpo: { _expected_revision: revision, _payload: paquete(texto, id), _idempotency_key: 'empires-' + id } }; }
			catch (e) { enviando = false; return { ok: false, mensaje: 'La partida no se pudo preparar.' }; }
		}
		var e = envio, r;
		try { r = await pedir('/rest/v1/rpc/save_game_backup', 'POST', e.cuerpo, { keepalive: !!saliendo }); }
		catch (x) { r = { ok: false, red: true, estado: 0, mensaje: 'Servidor no accesible. Verifica la conexión.' }; }
		enviando = false;
		if (r.ok) {
			var f = Array.isArray(r.datos) ? r.datos[0] : r.datos;
			revision = Number(f.revision); envio = null; ultimo = Date.now(); espera = 0;
			sucia = texto != e.texto;
			bien();
			if (sucia) programar(CADA);
			return r;
		}
		var m = String((r.datos || {}).message || '');
		if (r.sesion) { detener('sesion'); return r; }
		if (m.indexOf('REVISION_CONFLICT') >= 0) {
			envio = null;
			var s = await traer('revision,e:payload->>envio');
			if (s.ok && s.datos[0] && s.datos[0].e == e.id) { revision = s.datos[0].revision; sucia = texto != e.texto; if (sucia) programar(2000); return { ok: true }; }
			if (s.ok) detener('otro');
			else programar(5000);
			return Object.assign(r, { mensaje: 'La partida cambió en otro dispositivo. Intenta de nuevo.' });
		}
		if (r.estado >= 400 && r.estado < 500 && r.estado != 408 && r.estado != 429 && m.indexOf('RATE_LIMITED') < 0) envio = null;
		if (m.indexOf('BACKUP_TOO_LARGE') >= 0 && !document.getElementById('nube')) caja('No se pudo guardar', 'Tu isla superó el tamaño que admite el servidor. Avísanos para ampliarlo: mientras tanto lo nuevo no se guarda.', 'Entendido', quitar);
		else mal(r);
		espera = m.indexOf('RATE_LIMITED') >= 0 || r.estado == 429 ? 60000 : Math.min(30000, (espera || 2500) * 2);
		programar(espera);
		return r;
	}

	// ---------- avisos sobre el juego ----------
	function caja(titulo, mensaje, boton, accion) {
		quitar();
		var s = document.createElement('div'), f = document.createElement('div'), h = document.createElement('b'), p = document.createElement('p');
		s.id = 'nube'; s.setAttribute('role', 'alertdialog');
		h.textContent = titulo; p.textContent = mensaje;
		f.append(h, p);
		if (boton) { var b = document.createElement('button'); b.type = 'button'; b.textContent = boton; b.onclick = accion; f.append(b); }
		s.append(f);
		// El juego no debe enterarse de los toques en el aviso.
		['mousedown', 'mouseup', 'mousemove', 'click', 'touchstart', 'touchend', 'touchmove', 'wheel', 'pointerdown', 'pointerup'].forEach(function(t) { s.addEventListener(t, function(e) { e.stopPropagation(); }); });
		document.body.append(s);
	}
	function quitar() { var v = document.getElementById('nube'); if (v) v.remove(); }
	function detener(por) {
		detenida = true;
		if (reloj) { clearTimeout(reloj); reloj = null; }
		if (document.getElementById('acceso')) return;
		if (por == 'otro') caja('Partida abierta en otro dispositivo', 'Tu partida siguió en otro equipo. Aquí se detuvo para no perder ese avance.', 'Continuar aquí', recargar);
		else caja('Tu sesión terminó', 'Inicia sesión otra vez para seguir desde lo último que se guardó en el servidor.', 'Iniciar sesión', function() { recargar(true); });
	}
	function mal(r) {
		if (!malDesde) malDesde = Date.now();
		// Con cuenta no se juega sin conexion: tras un minuto sin poder guardar, se espera.
		if (!document.getElementById('acceso') && Date.now() - malDesde > 60000) caja('Sin conexión', 'No se ha podido guardar tu avance en el servidor. No cierres el juego: continúa solo en cuanto vuelva la conexión.', null);
	}
	function bien() { if (malDesde) { malDesde = 0; if (!detenida) quitar(); } }
	/** Vuelve a abrir la pagina y entra con la misma cuenta. **/
	function recargar(sinPase) {
		try { if (sinPase === true) sessionStorage.removeItem('eanda_volver'); else sessionStorage.setItem('eanda_volver', JSON.stringify({ correo: correo, pase: pase.renovar })); } catch (e) {}
		location.reload();
	}

	function salir() {
		if (!cuenta || detenida) return;
		if (window.EANDA_GUARDAR) window.EANDA_GUARDAR();
		subir(true);
	}
	document.addEventListener('visibilitychange', async function() {
		if (!cuenta || detenida) return;
		if (document.hidden) { ocultaDesde = Date.now(); return salir(); }
		if (Date.now() - ocultaDesde < 10000 || enviando) return;
		var r = await traer('revision,e:payload->>envio');
		if (r.sesion) return detener('sesion');
		if (r.ok && r.datos[0] && !enviando && r.datos[0].revision > revision && r.datos[0].e != (envio && envio.id)) detener('otro');
		else if (sucia) subir();
	});
	window.addEventListener('pagehide', salir);
	window.addEventListener('online', function() { if (sucia || envio) { if (reloj) { clearTimeout(reloj); reloj = null; } subir(); } });

	return {
		iniciar: function(f, renovado) { llamar = f; alRenovar = renovado; },
		abrir: abrir, cambio: cambio,
		activa: function() { return !!cuenta; },
		cuenta: function() { return cuenta; },
		/** Llama una funcion del servidor con la sesion de la cuenta. **/
		rpc: async function(nombre, datos) { return cuenta ? pedir('/rest/v1/rpc/' + nombre, 'POST', datos || {}) : { ok: false, sesion: true }; },
		partida: function() { return texto; },
		pendiente: function() { return sucia || !!envio || enviando; },
		subir: subir, recargar: recargar, cerrar: function() { cuenta = null; },
		_doblar: doblar, _desdoblar: desdoblar
	};
})();
