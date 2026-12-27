'use strict';
/*
	Pantallas de carga, inicio, registro y recuperacion. Mismo arte, medidas, textos y validaciones
	que scripts/startup_192.gd, loading_visual_355b.gd y online_client_189.gd del proyecto de Godot.
	El juego (juego.js) se abre solo despues de elegir cuenta o "Jugar sin conexion".
*/
var Acceso = (function() {
	var SERVIDOR = 'https://c--bac1e9d1-604c-4cfe-9309-22eeda95f649-prod.lovable.cloud';
	var LLAVE_PUBLICA = 'sb_publishable_Gs-EagXa-W17sO5daKGtNA_lNERR5QD';
	var CONFIRMACION = 'https://clinicaelectronica.github.io/eanda-downloads/auth/confirmacion.html';
	var ARTE = './acceso/';
	var raiz = document.getElementById('acceso');
	var parametros = new URLSearchParams(location.search);
	var correo = '', clave = '', recordar = false, aviso = '';
	var ocupado = false, etiqueta = 'Cargando tu imperio…', forma = null, reenviarDesde = 0;
	// Publicado en internet (el publicador pone ?v=): solo se juega con cuenta. En la app y al probar en este equipo sigue "Jugar sin conexión".
	var SOLO_CUENTA = !!Descarga.version && !(window.EANDA_APP && window.EANDA_APP.buscar);
	var leido = false, pedido = false, abierto = false, terminado = false;
	var adelante = function() {};
	var idiomas = [], idioma = 'es', graficos = lee('eanda_graficos') || (matchMedia('(pointer: coarse)').matches ? 'fluido' : 'nitido'), campoCorreo, campoClave;

	// ---------- memoria de este equipo ----------
	function lee(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
	function pon(k, v) { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); return true; } catch (e) { return false; } }
	function guardado() { try { return JSON.parse(lee('eanda_acceso') || 'null'); } catch (e) { return null; } }
	function tieneAcceso(mail) { var g = guardado(); return !!(g && g.correo == mail && g.pase); }

	// ---------- servidor ----------
	function correoValido(v) { return v.length <= 254 && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v); }

	async function llamar(ruta, verbo, datos, pase, opciones) {
		var corte = new AbortController(), reloj = setTimeout(function() { corte.abort(); }, 20000), r, cuerpo = null;
		var cab = { apikey: LLAVE_PUBLICA, 'Content-Type': 'application/json' };
		if (pase) cab.Authorization = 'Bearer ' + pase;
		try {
			var texto = datos == null ? undefined : JSON.stringify(datos), pide = { method: verbo, headers: cab, body: texto, signal: corte.signal, credentials: 'omit', cache: 'no-store' };
			// Al salir de la pagina el navegador solo termina envios de menos de 64 KB.
			if (opciones && opciones.keepalive && new Blob([texto || '']).size < 60000) pide.keepalive = true;
			r = await fetch(SERVIDOR + ruta, pide);
			try { cuerpo = await r.json(); } catch (e) {}
		} catch (e) {
			return { ok: false, red: true, estado: 0, mensaje: 'Servidor no accesible. Verifica la conexión.' };
		} finally { clearTimeout(reloj); }
		return r.ok ? { ok: true, estado: r.status, datos: cuerpo } : { ok: false, estado: r.status, datos: cuerpo, codigo: String((cuerpo || {}).error_code || (cuerpo || {}).code || '').toLowerCase(), mensaje: error(cuerpo, r.status) };
	}

	function error(d, estado) {
		if (estado == 429) return 'Demasiados intentos. Espera antes de volver a probar.';
		if (!d || typeof d != 'object') return 'Operación rechazada (HTTP ' + estado + ').';
		var c = String(d.error_code || d.code || '').toLowerCase(), t = String(d.msg || d.message || d.error_description || '').toLowerCase();
		function hay(x) { return t.indexOf(x) >= 0; }
		if (c == 'email_not_confirmed' || hay('email not confirmed')) return 'Confirma tu correo. Puedes reenviar la confirmación desde Recuperar cuenta.';
		if (c == 'user_already_exists' || c == 'email_exists' || hay('already registered')) return 'Ese correo ya está registrado. Inicia sesión o recupera tu cuenta.';
		if (c == 'invalid_credentials' || hay('invalid login credentials')) return 'Correo o contraseña incorrectos, o cuenta aún no confirmada.';
		if (c == 'weak_password' || hay('password should be') || hay('password should contain')) {
			var razones = (d.weak_password && Array.isArray(d.weak_password.reasons)) ? d.weak_password.reasons : [], p = [], n = /password should be at least ([0-9]{1,3}) characters/.exec(t);
			if (razones.indexOf('length') >= 0 || n) p.push(n ? 'Mínimo exigido por el servidor: ' + n[1] + ' caracteres.' : 'La contraseña es demasiado corta para el servidor.');
			if (razones.indexOf('characters') >= 0 || hay('password should contain')) p.push('Faltan tipos de caracteres exigidos por el servidor. Revisa los requisitos de letras, números, mayúsculas o símbolos.');
			if (razones.indexOf('pwned') >= 0 || hay('known to be weak')) p.push('Contraseña conocida como insegura o filtrada. Elige otra distinta.');
			return 'Contraseña no aceptada. ' + (p.length ? p.join(' ') : 'El servidor no indicó el requisito exacto. Revisa su política de contraseñas.');
		}
		if (c == 'email_address_invalid' || c == 'validation_failed') return 'Revisa el correo y los datos del formulario.';
		if (c == 'over_email_send_rate_limit' || c == 'over_request_rate_limit' || hay('rate limit')) return 'Límite de envío alcanzado. Espera antes de solicitar otro correo.';
		if (c == 'email_address_not_authorized') return 'El servidor de correo todavía no autoriza ese destinatario.';
		if (c == 'signup_disabled') return 'El registro de nuevas cuentas está deshabilitado.';
		if (c == 'otp_expired' || c == 'otp_disabled' || c == 'invalid_otp' || hay('token has expired or is invalid')) return 'Enlace inválido o caducado. Solicita otro correo.';
		if (c == 'unexpected_failure' || estado >= 500) return 'El servidor no pudo completar la operación.';
		return 'Operación rechazada (HTTP ' + estado + (/^[a-z_][a-z0-9_]{0,59}$/.test(c) ? ', ' + c : '') + ').';
	}

	/** Mensaje de por que no se puede usar el servidor, o null si esta listo. **/
	async function servicio() {
		var r;
		for (var i = 0; i < 2; i++) {
			if (i) await new Promise(function(f) { setTimeout(f, 1500); });
			r = await llamar('/rest/v1/rpc/service_status', 'POST', {});
			if (r.ok || !(r.red || [408, 500, 502, 503, 504].indexOf(r.estado) >= 0)) break;
		}
		if (r.ok) {
			var d = r.datos;
			if (d && d.database == 'ok' && d.security_revision >= 2 && d.avatar_revision >= 1) return null;
			return d && typeof d == 'object' ? 'Servidor incompatible con el piloto seguro.' : 'Respuesta de disponibilidad inválida.';
		}
		if (r.red) return 'No se pudo conectar al servidor. Intenta nuevamente.';
		if (r.estado == 429) return 'Servidor ocupado (HTTP 429). Espera un minuto antes de reintentar.';
		if (r.estado == 401 || r.estado == 403) return 'Consulta de disponibilidad rechazada (HTTP ' + r.estado + ').';
		if (r.estado == 404) return 'Servicio de disponibilidad no encontrado (HTTP 404).';
		if (r.estado >= 500) return 'Servicio temporalmente no disponible (HTTP ' + r.estado + ').';
		return 'No se pudo consultar el servidor (HTTP ' + r.estado + ').';
	}

	function mismaCuenta(d, mail) { return !!(d && d.access_token && d.user && d.user.id && String(d.user.email || '').toLowerCase() == mail.toLowerCase()); }

	// ---------- sonidos ----------
	/** Los mismos del juego y como en Godot: al pasar por un boton, al tocarlo, al abrir y cerrar una ventana, y la musica de la isla. **/
	var sonidos = (function() {
		var Ctx = window.AudioContext || window.webkitAudioContext, ctx = null, hechos = {}, encima = null, musica = null, fin = false;
		var ARCHIVOS = { clic: [ARTE + 'sonidos/clic.mp3', 1], paso: [ARTE + 'sonidos/paso.mp3', 2.5], abre: [ARTE + 'sonidos/abre.mp3', 1], cierra: [ARTE + 'sonidos/cierra.mp3', 1], musica: ['./recursos/assets/sound/music/music_ambient.mp3', 0.5] };
		function callado(k) { return lee('eanda_callado_' + k) == '1'; }
		function abrir(k) {
			return hechos[k] || (hechos[k] = fetch(ARCHIVOS[k][0]).then(function(r) { return r.arrayBuffer(); }).then(function(b) { return new Promise(function(si, no) { ctx.decodeAudioData(b, si, no); }); }).catch(function() { return null; }));
		}
		function tocar(k) {
			if (!ctx || ctx.state != 'running' || callado('sfx')) return;
			abrir(k).then(function(b) {
				if (!b) return;
				var n = ctx.createBufferSource(), g = ctx.createGain();
				n.buffer = b; g.gain.value = ARCHIVOS[k][1]; n.connect(g); g.connect(ctx.destination); n.start();
			});
		}
		function empezarMusica() {
			if (musica || fin || callado('music')) return;
			musica = {};
			abrir('musica').then(function(b) {
				if (!b || fin) return;
				var n = ctx.createBufferSource(), g = musica.g = ctx.createGain();
				musica.n = n; n.buffer = b; n.loop = true; g.gain.value = ARCHIVOS.musica[1]; n.connect(g); g.connect(ctx.destination); n.start();
			});
		}
		function despertar() {
			if (!ctx || fin) return;
			if (ctx.state == 'running') empezarMusica();
			else ctx.resume().then(function() { if (ctx.state == 'running') empezarMusica(); }).catch(function() {});
		}
		function boton(e) { var b = e.target && e.target.closest ? e.target.closest('button,input,select,label') : null; return b && b.tagName == 'INPUT' && b.type == 'checkbox' ? b.closest('label') || b : b; }
		if (Ctx) try {
			ctx = new Ctx();
			['clic', 'paso', 'abre', 'cierra'].forEach(abrir);
			raiz.addEventListener('pointerdown', function(e) {
				var b = boton(e);
				if (ctx.state == 'running') { if (b) tocar('clic'); } else ctx.resume().then(function() { if (b) tocar('clic'); }).catch(function() {});
			}, true);
			raiz.addEventListener('pointerover', function(e) {
				var b = boton(e);
				if (e.pointerType == 'mouse' && b && b != encima) tocar('paso');
				encima = b;
			}, true);
			raiz.addEventListener('change', function(e) { if (e.target.tagName == 'SELECT') tocar('clic'); }, true);
			['pointerdown', 'pointerup', 'keydown'].forEach(function(t) { window.addEventListener(t, despertar, true); });
			document.addEventListener('visibilitychange', function() { if (fin) return; document.hidden ? ctx.suspend() : despertar(); });
			despertar();
		} catch (e) { ctx = null; }
		return {
			tocar: tocar,
			/** El juego ya puso su propia musica: esta se apaga poco a poco. **/
			terminar: function() {
				if (fin) return;
				fin = true;
				if (!ctx) return;
				if (musica && musica.g) musica.g.gain.linearRampToValueAtTime(0.0001, ctx.currentTime + 0.6);
				setTimeout(function() { ctx.close().catch(function() {}); hechos = {}; }, 900);
			}
		};
	})();

	// ---------- dibujo ----------
	function nodo(tipo, clase, padre) { var e = document.createElement(tipo); if (clase) e.className = clase; if (padre) padre.appendChild(e); return e; }
	function imagen(padre, archivo, clase) { var i = nodo('img', clase, padre); i.src = ARTE + archivo; i.alt = ''; return i; }
	function lugar(e, x, y, w, h) { e.style.left = x + 'px'; e.style.top = y + 'px'; e.style.width = w + 'px'; e.style.height = h + 'px'; return e; }
	function vertical() { return raiz.clientWidth < raiz.clientHeight * 0.65; }
	function escalaVertical(w, h) { return Math.min(Math.max(w / 941, h / 1672), Math.min(w / (941 - 176), h / (1672 - 180))); }

	function ponLogo(w, h) {
		var f = Math.min(w * 0.43 / 566, h * 0.24 / 252, 420 / 566);
		lugar(imagen(raiz, 'logo.png'), (w - 566 * f) / 2, h * 0.045, 566 * f, 252 * f);
	}

	function campo(padre, tipo, pista, x, y, w, h, letra, tope) {
		var c = nodo('input', '', padre);
		c.type = tipo; c.placeholder = pista; c.maxLength = tope || 256; c.autocapitalize = 'off'; c.spellcheck = false;
		c.autocomplete = tipo == 'password' ? 'current-password' : tipo == 'email' ? 'email' : 'off';
		c.style.fontSize = letra + 'px';
		return lugar(c, x, y, w, h);
	}

	function toque(padre, nombre, r, accion) {
		var b = nodo('button', 'toque', padre);
		b.type = 'button'; b.title = nombre; b.setAttribute('aria-label', nombre); b.onclick = accion;
		return lugar(b, r[0], r[1], r[2], r[3]);
	}

	function pista() { if (campoClave) campoClave.placeholder = recordar && tieneAcceso(campoCorreo.value.trim()) ? 'Acceso guardado' : 'Contraseña'; }

	function pantallaAcceso() {
		raiz.textContent = '';
		var w = raiz.clientWidth, h = raiz.clientHeight, v = vertical(), t, f;
		imagen(raiz, SOLO_CUENTA ? 'panorama.webp' : 'panorama.jpg', 'panorama');
		if (!v) ponLogo(w, h);
		t = nodo('div', 'tabla', raiz);
		var M = v ? { w: 941, h: 1672, correo: [211, 918, 604, 47], clave: [211, 1005, 604, 49], rec: [150, 1073, 410, 58], entrar: [123, 1137, 696, 117], alta: [100, 1276, 357, 83], solo: [477, 1276, 366, 83], recupera: [320, 1380, 310, 47], estado: [95, 1476, 751, 92], letra: 35, letraRec: 32, letraEstado: 33 }
			: { w: 1414, h: 748, correo: [474, 180, 454, 47], clave: [474, 257, 454, 47], rec: [423, 317, 350, 56], entrar: [429, 379, 482, 100], alta: [374, 494, 271, 70], solo: [666, 494, 282, 70], recupera: [390, 583, 556, 45], estado: [340, 658, 734, 82], letra: 32, letraRec: 29, letraEstado: 27 };
		f = v ? escalaVertical(w, h) : Math.min(0.72, w * 0.8 / M.w, h * 0.62 / M.h);
		var x = (w - M.w * f) / 2, y = v ? (h - M.h * f) / 2 : Math.min(h - M.h * f, Math.max(h * 0.31, (h - M.h * f) * 0.7));
		lugar(t, 0, 0, M.w, M.h).style.transform = 'translate(' + x + 'px,' + y + 'px) scale(' + f + ')';
		lugar(imagen(t, SOLO_CUENTA ? (v ? 'inicio_vertical_web.webp' : 'tablero_web.webp') : v ? 'inicio_vertical.jpg' : 'tablero.png'), 0, 0, M.w, v ? 1672 : 650);
		if (SOLO_CUENTA) M.alta = v ? [292, 1276, 357, 83] : [524, 494, 271, 70];
		campoCorreo = campo(t, 'email', 'Correo electrónico', M.correo[0], M.correo[1], M.correo[2], M.correo[3], M.letra);
		campoClave = campo(t, 'password', 'Contraseña', M.clave[0], M.clave[1], M.clave[2], M.clave[3], M.letra);
		campoCorreo.value = correo; campoClave.value = clave;
		campoCorreo.oninput = function() { correo = campoCorreo.value; clave = campoClave.value = ''; pista(); };
		campoClave.oninput = function() { clave = campoClave.value; };
		campoClave.onkeydown = function(e) { if (e.key == 'Enter') entrar(); };
		var r = nodo('label', 'recordar', t), c = nodo('input', '', r), i = nodo('i', '', r);
		lugar(r, M.rec[0], M.rec[1], M.rec[2], M.rec[3]).style.fontSize = M.letraRec + 'px';
		r.title = 'Recuerda el correo y la sesión en este dispositivo, sin guardar la contraseña.';
		c.type = 'checkbox'; c.checked = recordar;
		i.style.cssText = v ? 'width:60px;height:55px;background-image:url(' + ARTE + (SOLO_CUENTA ? 'inicio_vertical_web.webp' : 'inicio_vertical.jpg') + ');background-position:-150px -1072px' : 'width:50px;height:45px;background-image:url(' + ARTE + (SOLO_CUENTA ? 'tablero_web.webp' : 'tablero.png') + ');background-position:-430px -323px';
		r.appendChild(document.createTextNode('Recordar acceso'));
		c.onchange = function() { recordar = c.checked; if (!recordar) pon('eanda_acceso', null); pista(); };
		pista();
		toque(t, 'Iniciar sesión', M.entrar, entrar);
		toque(t, 'Registrarse', M.alta, registrarse);
		if (!SOLO_CUENTA) toque(t, 'Jugar sin conexión', M.solo, sinConexion);
		var q = toque(t, 'Recuperar cuenta', M.recupera, recuperar);
		if (!v) { q.className = 'enlace'; q.textContent = 'Recuperar cuenta'; q.style.fontSize = '27px'; }
		if (aviso) { var a = nodo('div', 'texto blanco', t); lugar(a, M.estado[0], M.estado[1], M.estado[2], M.estado[3]).style.fontSize = M.letraEstado + 'px'; a.style.overflow = 'visible'; a.setAttribute('role', 'status'); a.textContent = aviso; }
		ajustes();
	}

	function selector(caja, nombre, lista, valor, cambio) {
		var d = nodo('label', '', caja), s;
		d.appendChild(document.createTextNode(nombre));
		s = nodo('select', '', d);
		lista.forEach(function(x) { var o = nodo('option', '', s); o.value = x.codigo; o.textContent = x.nombre; });
		s.value = valor;
		s.onchange = function() { cambio(s.value); };
	}
	function ajustes() {
		if (APP) nodo('div', 'version', raiz).textContent = 'Versión ' + APP.version();
		var d = nodo('div', 'ajustes', raiz);
		if (idiomas.length > 1) selector(d, 'Idioma', idiomas, idioma, function(v) { idioma = v; pon('eanda_idioma', v); });
		if ((window.devicePixelRatio || 1) > 1) selector(d, 'Gráficos', [{ codigo: 'fluido', nombre: 'Fluidos' }, { codigo: 'nitido', nombre: 'Nítidos' }], graficos, function(v) {
			graficos = v; pon('eanda_graficos', v);
			// El juego ya se prepara detras con la medida anterior.
			if (abierto) { try { sessionStorage.setItem('eanda_correo', correo); } catch (e) {} location.reload(); }
		});
	}
	/** Fluidos: 750 puntos de alto, la medida a la que se dibujo el juego. Pintar mas no agrega detalle al arte y en un telefono cuesta el doble. **/
	function resolucion() {
		var real = window.devicePixelRatio || 1, alto = Math.min(innerWidth, innerHeight);
		var usar = graficos == 'fluido' ? Math.min(real, Math.max(1, 750 / alto)) : real;
		if (usar != real) Object.defineProperty(window, 'devicePixelRatio', { get: function() { return usar; }, configurable: true });
	}

	// Rueda de carga: 12 barras, una vuelta cada 1.2 s, igual que la de Godot. Se dibuja una vez y la gira el
	// navegador por su cuenta (acceso.css): asi no se detiene aunque el juego este ocupado cargando.
	function dibujarRueda(rueda) {
		var g = rueda.getContext('2d'), n = rueda.width, r = n * 0.4, grueso = Math.max(2, r * 0.25), borde = Math.max(1, grueso * 0.24);
		g.lineCap = 'round';
		for (var i = 0; i < 12; i++) {
			var a = i * Math.PI / 6 - Math.PI / 2, luz = 1 - ((12 - i) % 12) / 12, s = luz * luz * (3 - 2 * luz), c = Math.round(255 * (0.4 + 0.6 * s));
			[[grueso + borde * 2.7, 'rgba(5,5,5,.45)'], [grueso + borde * 2, '#14110f'], [grueso, 'rgb(' + c + ',' + c + ',' + c + ')']].forEach(function(p) {
				g.beginPath(); g.moveTo(n / 2 + Math.cos(a) * r * 0.67, n / 2 + Math.sin(a) * r * 0.67); g.lineTo(n / 2 + Math.cos(a) * r, n / 2 + Math.sin(a) * r);
				g.lineWidth = p[0]; g.strokeStyle = p[1]; g.stroke();
			});
		}
	}

	// ---------- avisos y consejos mientras carga ----------
	/** Solo dicen lo que el juego hace de verdad. a = aviso, c = consejo; [español, inglés]. La primera vez en este equipo se empieza por el aviso de la descarga. **/
	var consejos = (function() {
		var enApp = !!window.EANDA_APP, u = navigator.userAgent, iphone = /iPhone|iPad|iPod/.test(u) || (/Macintosh/.test(u) && navigator.maxTouchPoints > 1), movil = enApp || iphone || /Android|Mobile/i.test(u), nueva = !lee('eanda_visitado'), l = [];
		function a(es, en) { l.push(['Aviso', 'Notice', es, en]); }
		function c(es, en) { l.push(['Consejo', 'Tip', es, en]); }
		if (!enApp) {
			if (nueva) a('Es la primera vez que abres el juego aquí: se descargan todos los gráficos y puede tardar unos minutos. Las próximas veces abrirá mucho más rápido.', 'This is your first time opening the game here: all the graphics are being downloaded and it may take a few minutes. It will open much faster next time.');
			a('No cierres ni recargues esta página mientras carga. La isla aparece sola cuando está completa.', 'Do not close or reload this page while it loads. Your island appears by itself once it is complete.');
			a('Juega con tu cuenta en un solo dispositivo a la vez. Tu partida se guarda sola en el servidor y puedes continuarla en otro.', 'Play with your account on one device at a time. Your game is saved on the server by itself and you can continue it on another device.');
			if (!movil) a('¿Va lento? Usa una versión reciente de Chrome, Edge o Safari, cierra otras pestañas y activa la aceleración por hardware del navegador.', 'Running slow? Use a recent version of Chrome, Edge or Safari, close other tabs and turn on hardware acceleration in your browser.');
			else a('¿Va lento? Cierra otras pestañas y aplicaciones, y elige «Fluidos» en Gráficos, en la pantalla de inicio.', 'Running slow? Close other tabs and apps, and choose "Fluidos" under Gráficos on the start screen.');
			if (movil && !iphone) a('¿Quieres jugar mucho más fluido? Descarga gratis el juego para Android en eanda-strategy-commons.lovable.app y entra con tu misma cuenta.', 'Want a much smoother game? Download the free Android app at eanda-strategy-commons.lovable.app and sign in with the same account.');
			else a('¿Tienes un teléfono Android? Descarga gratis el juego en eanda-strategy-commons.lovable.app: es mucho más fluido y continúas con tu misma cuenta.', 'Do you have an Android phone? Download the free game at eanda-strategy-commons.lovable.app: it runs much smoother and you continue with the same account.');
			if (iphone) c('Para jugar sin las barras del navegador, usa Compartir y «Agregar a pantalla de inicio».', 'To play without the browser bars, use Share and "Add to Home Screen".');
			if (!movil) c('El botón de pantalla completa está arriba a la derecha. Con la tecla Esc vuelves a la ventana.', 'The full screen button is at the top right. Press Esc to go back to the window.');
		} else {
			a('Sin iniciar sesión, tu partida se guarda solo en este teléfono. Con tu cuenta juegas en línea y continúas en el navegador.', 'Without signing in, your game is saved only on this phone. With your account you play online and can continue in the browser.');
		}
		if (nueva || !enApp) a(enApp ? 'La primera vez que abres una ventana, sus iconos tardan un momento porque se preparan en ese instante. La segunda vez abre casi de inmediato.' : 'La primera vez que abres una ventana, ella y sus iconos tardan porque se descargan en ese momento y se guardan en tu equipo. La segunda vez abre casi de inmediato.',
			enApp ? 'The first time you open a window its icons take a moment because they are prepared right then. The second time it opens almost at once.' : 'The first time you open a window, it and its icons take a while because they are downloaded right then and kept on your device. The second time it opens almost at once.');
		if (movil) {
			c('Un toque elige un edificio y el segundo toque lo usa.', 'One tap selects a building and the second tap uses it.');
			c('Acerca o aleja tu isla con dos dedos.', 'Zoom your island in or out with two fingers.');
		} else c('Acerca o aleja tu isla con la rueda del ratón.', 'Zoom your island in or out with the mouse wheel.');
		c('Antes de una batalla, revisa contra qué enemigos es eficaz cada unidad y elige las que más convienen.', 'Before a battle, check which enemies each unit is strong against and pick the best ones.');
		var i = 0, reloj = null;
		function poner(d) { var x = l[i], en = idioma == 'en'; d.textContent = ''; nodo('b', '', d).textContent = x[en ? 1 : 0]; nodo('span', '', d).textContent = x[en ? 3 : 2]; }
		return function() {
			clearInterval(reloj);
			var d = nodo('div', 'consejo', raiz);
			poner(d);
			reloj = setInterval(function() { if (!d.isConnected) return clearInterval(reloj); i = (i + 1) % l.length; poner(d); }, 8000);
			return d;
		};
	})();

	function pantallaCarga() {
		raiz.textContent = '';
		var w = raiz.clientWidth, h = raiz.clientHeight, v = vertical(), f = escalaVertical(w, h), lado, cx = w / 2, cy, m = Math.min(w, h);
		imagen(raiz, SOLO_CUENTA ? 'panorama.webp' : 'panorama.jpg', 'panorama');
		if (v) {
			lugar(imagen(raiz, SOLO_CUENTA ? 'carga_vertical.webp' : 'carga_vertical.jpg'), (w - 941 * f) / 2, (h - 1672 * f) / 2, 941 * f, 1672 * f);
			lado = Math.min(941 * f * 0.112, h * 0.11); cy = (h - 1672 * f) / 2 + 1672 * f * 0.861;
		} else { ponLogo(w, h); lado = Math.min(76, Math.max(18, m * 0.105)); cy = h * 0.78; }
		var letra = Math.round(Math.min(39, Math.max(14, m * 0.043))), alto = Math.max(letra * 2.1, h * 0.06);
		// El consejo va abajo; la rueda y su texto, encima.
		var caja = consejos(), abajo = Math.max(10, h * 0.02);
		caja.style.fontSize = Math.min(19, Math.max(12.5, m * 0.027)) + 'px'; caja.style.bottom = 'max(' + abajo + 'px, env(safe-area-inset-bottom))';
		cy = Math.min(cy, h - abajo - caja.offsetHeight - alto - lado * 0.65 - h * 0.01);
		var d = Math.min(2, window.devicePixelRatio || 1);
		var rueda = nodo('canvas', 'rueda', raiz); rueda.width = rueda.height = Math.round(lado * d); lugar(rueda, cx - lado / 2, cy - lado / 2, lado, lado);
		var t = nodo('div', 'texto blanco carga', raiz); t.style.fontSize = letra + 'px'; t.style.overflow = 'visible'; t.setAttribute('role', 'status'); t.textContent = etiqueta;
		lugar(t, w * 0.04, cy + lado * 0.65, w * 0.92, alto);
		dibujarRueda(rueda);
	}

	/** Cambia el texto sin volver a dibujar la pantalla. **/
	function decir(m) { etiqueta = m; var t = raiz.querySelector('.carga'); if (t) t.textContent = m; }
	function pintar() { if (terminado) return; if (ocupado) pantallaCarga(); else { pantallaAcceso(); if (forma) forma.pintar(); } }
	function cargando(m) { ocupado = true; etiqueta = m; if (document.activeElement) document.activeElement.blur(); pantallaCarga(); }
	function listo(m) { ocupado = false; aviso = m; clave = ''; pintar(); }

	// ---------- formularios ----------
	/** `partes(f)` dibuja el contenido. Lo escrito se conserva si la pantalla cambia de forma. **/
	function abrirForma(titulo, alto, partes) {
		if (ocupado || forma) return;
		var valores = {}, mensaje = '';
		forma = {
			caja: null, aviso: null,
			entrada: function(id, tipo, texto, y, h, letra, tope, inicial) {
				var c = campo(forma.caja, tipo, texto, 38, y, 624, h, letra, tope);
				if (tipo == 'password') c.autocomplete = 'new-password';
				if (valores[id] == null) valores[id] = inicial || '';
				c.value = valores[id]; c.oninput = function() { valores[id] = c.value; };
			},
			valor: function(id) { return valores[id]; },
			texto: function(m, y, h, letra) { var t = nodo('div', 'texto', forma.caja); lugar(t, 24, y, 652, h).style.fontSize = letra + 'px'; t.textContent = m; return t; },
			errores: function(y, h, letra) { forma.aviso = forma.texto(mensaje, y, h, letra); forma.aviso.style.color = '#933515'; forma.aviso.setAttribute('role', 'alert'); },
			di: function(m) { mensaje = m; forma.aviso.textContent = m; },
			boton: function(m, x, y, w, h, color, accion) { var b = nodo('button', 'boton orilla', forma.caja); b.type = 'button'; b.textContent = m; b.style.background = color; b.onclick = accion; lugar(b, x, y, w, h); },
			enlace: function(m, y, h, accion) { var b = nodo('button', 'enlace', forma.caja); b.type = 'button'; b.textContent = m; b.style.fontSize = '24px'; b.onclick = accion; lugar(b, 38, y, 624, h); },
			pintar: function() {
				var viejo = raiz.querySelector('.sombra'); if (viejo) viejo.remove();
				var s = nodo('div', 'sombra', raiz), w = raiz.clientWidth, h = raiz.clientHeight, f = Math.min((w - 24) / 700, (h - 24) / alto, Math.max(1, h / 800));
				forma.caja = nodo('div', 'tabla forma', s); forma.caja.setAttribute('role', 'dialog'); forma.caja.setAttribute('aria-label', titulo);
				lugar(forma.caja, 0, 0, 700, alto).style.transform = 'translate(' + (w - 700 * f) / 2 + 'px,' + (h - alto * f) / 2 + 'px) scale(' + f + ')';
				lugar(nodo('div', 'borde', forma.caja), 3, 3, 688, alto - 12);
				var c = nodo('div', 'cabeza texto', forma.caja); lugar(c, 9, 9, 676, 70); nodo('span', 'orilla', c).textContent = titulo;
				partes(forma);
			}
		};
		forma.pintar();
		sonidos.tocar('abre');
	}
	function cerrarForma() { forma = null; sonidos.tocar('cierra'); pintar(); }

	function registrarse() {
		abrirForma('Registrar comandante', 680, function(f) {
			f.texto('Crea tu cuenta para jugar en línea.', 92, 52, 27);
			f.entrada('nombre', 'text', 'Nombre de comandante', 150, 66, 29, 40);
			f.entrada('correo', 'email', 'Correo electrónico', 228, 66, 29, 254, correo);
			f.entrada('clave', 'password', 'Contraseña (mínimo 8 caracteres)', 306, 66, 29);
			f.entrada('otra', 'password', 'Repetir contraseña', 384, 66, 29);
			f.errores(456, 54, 22);
			f.boton('Cancelar', 38, 516, 234, 65, '#69757f', cerrarForma);
			f.boton('Crear cuenta', 288, 516, 374, 65, '#57980b', function() {
				var mail = f.valor('correo').trim(), c = f.valor('clave'), n = f.valor('nombre').trim();
				if (!correoValido(mail) || c.length < 8 || !n) return f.di('Completa el nombre, correo y contraseña de 8 caracteres.');
				if (c != f.valor('otra')) return f.di('Las contraseñas no coinciden.');
				forma = null; alta(mail, c, n);
			});
			f.enlace('Reenviar confirmación', 587, 42, function() { reenviarDe(f); });
		});
	}
	function reenviarDe(f) {
		var mail = f.valor('correo').trim();
		if (!correoValido(mail)) return f.di('Introduce un correo válido.');
		forma = null; reenviar(mail);
	}

	var CORREO_ENVIADO = 'Abre el enlace de tu correo y vuelve para iniciar sesión.';
	async function alta(mail, c, n) {
		cargando('Conectando al servidor…');
		var mal = await servicio(); if (mal) return listo(mal);
		var r = await llamar('/auth/v1/signup?redirect_to=' + encodeURIComponent(CONFIRMACION), 'POST', { email: mail, password: c, data: { display_name: n } });
		if (!r.ok) return listo(r.mensaje || 'No se pudo registrar.');
		correo = mail; reenviarDesde = Date.now() + 60000;
		listo(CORREO_ENVIADO);
	}
	async function reenviar(mail) {
		correo = mail;
		var falta = Math.ceil((reenviarDesde - Date.now()) / 1000);
		if (falta > 0) return listo('Espera ' + falta + ' segundos para reenviar.');
		cargando('Solicitando confirmación…');
		var mal = await servicio(); if (mal) return listo(mal);
		var r = await llamar('/auth/v1/resend?redirect_to=' + encodeURIComponent(CONFIRMACION), 'POST', { type: 'signup', email: mail });
		reenviarDesde = Date.now() + 60000;
		listo(r.ok ? CORREO_ENVIADO : r.mensaje || 'No se pudo reenviar el correo.');
	}

	function recuperar() {
		abrirForma('Recuperar cuenta', 535, function(f) {
			f.texto('Introduce el correo de tu cuenta.', 92, 58, 27);
			f.entrada('correo', 'email', 'Correo electrónico', 154, 72, 29, 254, correo);
			f.errores(231, 50, 22);
			f.boton('Enviar recuperación', 38, 285, 624, 66, '#0876b8', function() {
				var mail = f.valor('correo').trim();
				if (!correoValido(mail)) return f.di('Introduce un correo válido.');
				forma = null; pedirRecuperacion(mail);
			});
			f.boton('Reenviar confirmación', 38, 362, 624, 66, '#57980b', function() { reenviarDe(f); });
			f.enlace('Cancelar', 436, 50, cerrarForma);
		});
	}
	async function pedirRecuperacion(mail) {
		cargando('Solicitando recuperación…');
		var mal = await servicio(); if (mal) return listo(mal);
		var r = await llamar('/auth/v1/recover?redirect_to=' + encodeURIComponent(CONFIRMACION), 'POST', { email: mail });
		if (!r.ok) return listo(r.mensaje || 'No se pudo solicitar la recuperación.');
		listo('Si la cuenta existe, recibirás un correo de recuperación.');
		abrirForma('Restablecer contraseña', 500, function(f) {
			f.texto('Copia el enlace de recuperación del correo sin abrirlo y pégalo aquí. No lo compartas.', 90, 100, 24);
			f.entrada('enlace', 'password', 'Enlace de recuperación', 196, 70, 27, 4096);
			f.entrada('clave', 'password', 'Nueva contraseña (mín. 8 caracteres)', 280, 70, 28);
			f.errores(350, 30, 18);
			f.boton('Cancelar', 38, 382, 234, 70, '#69757f', cerrarForma);
			f.boton('Restablecer', 288, 382, 374, 70, '#57980b', function() {
				var a = datosEnlace(f.valor('enlace').trim()), c = f.valor('clave');
				if (!a || c.length < 8) return f.di('Comprueba el enlace y la nueva contraseña.');
				forma = null; restablecer(mail, a, c);
			});
		});
	}
	function datosEnlace(t) {
		try {
			var u = new URL(t), p = u.searchParams, h = p.get('token_hash') || p.get('token');
			if (u.origin != SERVIDOR || u.pathname != '/auth/v1/verify' || u.hash) return null;
			return /^[A-Za-z0-9_-]{16,512}$/.test(h) && p.get('type') == 'recovery' ? { type: 'recovery', token_hash: h } : null;
		} catch (e) { return null; }
	}
	async function restablecer(mail, a, c) {
		cargando('Verificando recuperación…');
		var r = await llamar('/auth/v1/verify', 'POST', a);
		if (!r.ok) return listo(r.mensaje);
		if (!mismaCuenta(r.datos, mail)) return listo('La recuperación no corresponde a este correo. Solicita un enlace nuevo.');
		r = await llamar('/auth/v1/user', 'PUT', { password: c }, r.datos.access_token);
		if (r.ok) pon('eanda_acceso', null);
		listo(r.ok ? 'Contraseña actualizada. Inicia sesión.' : r.mensaje || 'No se pudo restablecer.');
	}

	// ---------- entrar ----------
	/** `otra`: pase de la visita anterior, al volver a cargar la pagina. **/
	async function entrar(otra) {
		if (ocupado) return;
		if (typeof otra != 'string') otra = null;
		var mail = correo.trim(), c = clave, restaurar = !!otra || recordar && !c && tieneAcceso(mail);
		clave = '';
		if (!correoValido(mail) || (!c && !restaurar)) return listo('Introduce tu correo y contraseña.');
		cargando('Conectando al servidor…');
		var mal = await servicio(); if (mal) return listo(mal);
		etiqueta = 'Verificando cuenta…'; pintar();
		var r = restaurar ? await llamar('/auth/v1/token?grant_type=refresh_token', 'POST', { refresh_token: otra || guardado().pase })
			: await llamar('/auth/v1/token?grant_type=password', 'POST', { email: mail, password: c });
		c = '';
		if (!r.ok) {
			if (restaurar && !r.red && r.estado < 500 && r.estado != 429) { pon('eanda_acceso', null); return listo('Tu acceso guardado caducó. Inicia sesión con tu contraseña.'); }
			return listo(r.codigo == 'email_not_confirmed' ? CORREO_ENVIADO : r.mensaje || 'No se pudo iniciar sesión.');
		}
		if (!mismaCuenta(r.datos, mail)) return listo('Identidad de sesión no válida o correo sin confirmar.');
		var u = r.datos.user, nombre = String((u.user_metadata || {}).display_name || '').trim() || 'Comandante';
		pon('eanda_acceso', recordar ? JSON.stringify({ correo: mail, pase: r.datos.refresh_token }) : null);
		window.EANDA_CUENTA = { id: String(u.id), nombre: nombre };
		decir('Buscando tu partida…');
		preparada(await Nube.abrir(window.EANDA_CUENTA, r.datos, mail));
	}

	function preparada(r) {
		if (r.error) { Nube.cerrar(); return listo(r.error); }
		ocupado = false; abrir();
	}

	function sinConexion() { if (ocupado) return; clave = ''; window.EANDA_CUENTA = null; Nube.cerrar(); abrir(); }

	// ---------- actualizaciones ----------
	// Solo dentro de la app. Misma pantalla y mensajes que update_gate_355b.gd; la app baja y comprueba los archivos (Novedades.java).
	var APP = window.EANDA_APP && window.EANDA_APP.buscar ? window.EANDA_APP : null, alAvisar = null;
	function espera(ms) { return new Promise(function(f) { setTimeout(f, ms); }); }
	/** Se comprueba mientras el jugador ya ve la pantalla de inicio: con internet lento detenia la entrada hasta 20 segundos. **/
	var revision = { lista: !APP, bajando: false, apk: null, seguir: [] };
	function revisado() { alAvisar = null; revision.lista = true; revision.bajando = false; revision.seguir.splice(0).forEach(function(f) { f(); }); }
	function buscarNovedades() {
		if (!APP) return;
		var plazo = setTimeout(revisado, 20000);
		alAvisar = async function(estado, hechos, total, texto) {
			clearTimeout(plazo);
			// Con la isla ya abriendose no se interrumpe: la version nueva queda lista para la proxima vez.
			if (pedido) return estado == 'descargando' ? null : revisado();
			if (estado == 'descargando') {
				var m = 'Descargando actualización… ' + (total > 0 ? Math.max(0, Math.min(100, Math.floor(100 * hechos / total))) : 0) + ' %';
				if (!revision.bajando) { revision.bajando = true; forma = null; cargando(m); } else decir(m);
			} else if (estado == 'lista') { decir('Actualización descargada (100 %). Abriendo el juego…'); await espera(900); APP.aplicar(); }
			else if (estado == 'fallo') {
				if (revision.bajando) { decir('Descarga incompleta. Se conserva la versión anterior.'); await espera(1500); ocupado = false; if (!revision.seguir.length) pintar(); }
				revisado();
			} else if (estado == 'apk') {
				revision.apk = [texto, hechos == 1];
				if (!ocupado) { forma = null; mostrarApk(); }
				revisado();
			} else revisado();
		};
		try { APP.buscar(); } catch (e) { revisado(); }
	}
	function mostrarApk() { var d = revision.apk; revision.apk = null; return new Promise(function(f) { avisarApk(d[0], d[1], f); }); }
	/** Antes de abrir la isla: una descarga en curso se termina; una comprobacion que no contesta no detiene mas de 2.5 segundos. **/
	async function esperarNovedades() {
		if (!revision.lista) {
			cargando('Comprobando actualizaciones…');
			await Promise.race([new Promise(function(f) { revision.seguir.push(f); }), espera(2500).then(function() { if (revision.bajando) return new Promise(function(f) { revision.seguir.push(f); }); })]);
			ocupado = false;
		}
		if (revision.apk) { pantallaAcceso(); await mostrarApk(); }
	}
	/** Los cambios de la propia app no caben en una actualizacion: se baja el instalador de la pagina. **/
	function avisarApk(enlace, obligatoria, seguir) {
		abrirForma('Nueva versión', 380, function(f) {
			f.texto('Hay una versión nueva del juego para instalar. Se instala encima de esta y conserva tu partida.', 96, 130, 28);
			if (!obligatoria) f.boton('Ahora no', 38, 262, 234, 70, '#69757f', function() { cerrarForma(); seguir(); });
			f.boton('Descargar', obligatoria ? 163 : 288, 262, 374, 70, '#57980b', function() { APP.descargar(enlace); });
		});
	}

	async function json(ruta) { try { var r = await fetch(ruta); return r.ok ? await r.json() : null; } catch (e) { return null; } }

	/** Los textos hechos a mano mandan sobre los del traductor automatico (`xx_auto.json`). **/
	async function cargarIdioma() {
		if (idioma == 'en') return;
		var a = await Promise.all([json('./idiomas/' + idioma + '.json'), json('./idiomas/' + idioma + '_auto.json')]);
		if (!a[0] && !a[1]) return;
		window.EANDA_IDIOMA = { codigo: idioma, computadora: (a[0] || {}).computadora, textos: Object.assign({}, (a[1] || {}).textos, (a[0] || {}).textos), formas: Object.assign({}, (a[1] || {}).formas, (a[0] || {}).formas) };
	}

	var abriendo = false;
	async function abrir() {
		if (pedido || abriendo) return;
		abriendo = true;
		await esperarNovedades();
		abriendo = false;
		pedido = true;
		cargando('Cargando tu imperio…');
		try { await Descarga.completa(function(n) { decir('Cargando tu imperio… ' + n + ' %'); }); }
		catch (e) { pedido = false; return sinRed(); }
		decir('Preparando tu isla…');
		await cargarIdioma();
		window.onGameLoaded = asentar;
		pedido = 'listo';
		vigilar();
		adelante();
	}
	/** El juego se prepara desde que se ve la pantalla de inicio y espera aqui a saber quien juega. **/
	function arrancar() {
		if (!leido || abierto) return;
		abierto = true;
		window.EANDA_ESPERA = new Promise(function(f) { adelante = f; });
		if (pedido == 'listo') adelante();
		resolucion();
		dibujo();
		lime.embed('juego', 'openfl-content', 0, 0, { parameters: {} });
	}
	/** La descarga se corto varias veces: se puede seguir donde iba. **/
	function sinRed() {
		ocupado = false; pintar();
		abrirForma('Conexión interrumpida', 360, function(f) {
			f.texto('No se pudo terminar de descargar el juego. Lo que ya bajó queda guardado y continúa desde ahí.', 96, 120, 27);
			f.boton('Reintentar', 163, 246, 374, 70, '#57980b', function() { forma = null; Descarga.empezar(); abrir(); });
		});
	}
	/** Equipos sin tarjeta grafica util: el navegador la imita con el procesador y va tres veces mas lento que dibujando directo. Se ve igual. **/
	function dibujo() {
		if (APP) return;
		var bueno = false;
		try {
			var c = document.createElement('canvas'), g = c.getContext('webgl', { failIfMajorPerformanceCaveat: true }), x = g && g.getExtension('WEBGL_debug_renderer_info');
			bueno = !!g && !/swiftshader|llvmpipe|software|basic render/i.test(x ? g.getParameter(x.UNMASKED_RENDERER_WEBGL) : '');
			if (g && g.getExtension('WEBGL_lose_context')) g.getExtension('WEBGL_lose_context').loseContext();
		} catch (e) {}
		if (parametros.get('dibujo')) bueno = parametros.get('dibujo') != 'simple';
		window.EANDA_DIBUJO = bueno ? 'tarjeta' : 'simple';
		if (bueno) {
			// Tras un rato en segundo plano, iPhone y algunos equipos sueltan los dibujos ya cargados: se vuelve a entrar solo, con la partida guardada.
			var perdida = false;
			window.addEventListener('webglcontextlost', function() { perdida = true; revisar(); }, true);
			window.addEventListener('webglcontextrestored', function() { perdida = false; }, true);
			document.addEventListener('visibilitychange', revisar);
			function revisar() { setTimeout(function() { if (perdida && !document.hidden) otraVez(); }, 2500); }
			return;
		}
		var normal = HTMLCanvasElement.prototype.getContext;
		HTMLCanvasElement.prototype.getContext = function(t) { return /webgl/.test(t) ? null : normal.apply(this, arguments); };
	}
	/** Si algo se atora al abrir, se dice y se ofrece volver a intentar, en vez de esperar para siempre. Mientras sigan llegando archivos no se ofrece. **/
	function vigilar() {
		var desde = performance.now();
		(function mirar() {
			if (terminado || raiz.querySelector('.sombra,.otra')) return;
			var t = performance.now() - desde;
			if (t < 60000 || (Descarga.quieta() < 25000 && t < 300000)) return setTimeout(mirar, 1000);
			var b = nodo('button', 'boton orilla otra', raiz);
			b.type = 'button'; b.textContent = 'Está tardando. Reintentar'; b.onclick = otraVez;
			var c = raiz.querySelector('.consejo'); if (c) c.remove();
		})();
	}
	function otraVez() { if (Nube.activa()) Nube.recargar(); else location.reload(); }

	/**
		Espera a que haya llegado todo lo de la isla y la dibuja una vez detras de esta pantalla: aparece ya completa.
		Cada archivo se pide en dos partes y entre una y otra no hay nada en camino: por eso debe pasar un rato sin pedir nada.
		No hay tiempo limite mientras sigan llegando archivos.
	**/
	function asentar() {
		var inicio = performance.now(), quieto = 0, cuadros = 0, meta = -1, destapada = 0, dicho = 0;
		(function mirar() {
			var t = performance.now(), faltan = Math.max(Descarga.enCamino(), window.EANDA_PENDIENTES || 0);
			if (window.Howler && (Howler._howls || []).some(function(h) { return h._duration > 20 && h.playing(); })) sonidos.terminar();
			// Todavia tapada: se espera a que no falte ningun dibujo. Ya destapada: a que se dibuje dos veces (la primera prepara todo).
			if (meta < 0) {
				if (faltan) { quieto = t; cuadros = 0; } else { quieto = quieto || t; cuadros++; }
				if (faltan && t - inicio > 3000 && t - dicho > 500) { dicho = t; decir('Preparando tu isla… Faltan ' + faltan + ' archivos'); }
				if (cuadros > 8 && t - quieto > 350) {
					if (Descarga.faltantes().length) return Acceso.fallo('Faltó descargar una parte del juego. Revisa tu conexión y vuelve a intentar.');
					if (dicho) decir('Preparando tu isla…');
					if (!window.EANDA_DESTAPAR) return quitar();
					meta = window.EANDA_CUADROS() + 2; destapada = t;
					window.EANDA_DESTAPAR();
				}
			} else if (window.EANDA_CUADROS() >= meta || t - destapada > 15000) return quitar();
			requestAnimationFrame(mirar);
		})();
	}
	function quitar() {
		if (terminado) return;
		terminado = true;
		pon('eanda_visitado', '1');
		sonidos.terminar();
		raiz.classList.add('fuera');
		setTimeout(function() { raiz.remove(); }, 500);
	}

	(async function iniciar() {
		var g = guardado(), volver = null;
		if (g && g.correo) { correo = g.correo; recordar = true; }
		Nube.iniciar(llamar, function(p) { var a = guardado(); if (a && a.correo == correo.trim()) pon('eanda_acceso', JSON.stringify({ correo: a.correo, pase: p })); });
		try { volver = JSON.parse(sessionStorage.getItem('eanda_volver') || 'null'); sessionStorage.removeItem('eanda_volver'); } catch (e) {}
		try { correo = sessionStorage.getItem('eanda_correo') || correo; sessionStorage.removeItem('eanda_correo'); } catch (e) {}
		// Lo que se escribe aqui no debe llegar al juego que se prepara detras.
		['keydown', 'keyup', 'keypress'].forEach(function(t) { raiz.addEventListener(t, function(e) { e.stopPropagation(); }); });
		Descarga.empezar().catch(function() {});
		var ultimo; window.addEventListener('resize', function() {
			// Con el teclado del telefono abierto no se vuelve a dibujar: se perderia lo que se escribe.
			clearTimeout(ultimo); ultimo = setTimeout(function() { var a = document.activeElement; if (!(a && a.tagName == 'INPUT' && a.type != 'checkbox' && matchMedia('(pointer: coarse)').matches)) pintar(); }, 60);
		});
		idioma = parametros.get('idioma') || lee('eanda_idioma') || 'es';
		buscarNovedades();
		if (!SOLO_CUENTA && (parametros.get('prueba') == '1' || parametros.get('directo') == '1')) return abrir();
		pantallaAcceso();
		if (volver && volver.pase) { correo = volver.correo; entrar(volver.pase); }
		idiomas = await json('./idiomas/lista.json') || [];
		if (!ocupado && !forma) pintar();
	})();

	return {
		juegoLeido: function() { leido = true; if (APP) APP.sano(); arrancar(); },
		novedad: function(estado, hechos, total, texto) { if (alAvisar) alAvisar(estado, hechos, total, texto); },
		/** Fallo sin arreglo al abrir (lo llama tambien el juego si un archivo indispensable no llego). **/
		fallo: function(m) { if (terminado) return; if (!abierto) { pedido = false; return listo(m); } ocupado = false; pintar(); abrirForma('No se pudo abrir', 360, function(f) { f.texto(m, 96, 120, 26); f.boton('Reintentar', 163, 246, 374, 70, '#57980b', otraVez); }); },
		quitar: quitar
	};
})();
