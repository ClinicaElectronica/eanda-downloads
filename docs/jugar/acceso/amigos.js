'use strict';
/*
	Amigos con cuenta: ventana para buscar, invitar, aceptar y denegar, foto de perfil y codigo del jugador.
	Mismas acciones que online_panel_189.gd del proyecto de Godot, con el dibujo entregado por el usuario.
	- La lista, la busqueda y denegar: funciones empires_amigos_* (leen las partidas de este juego).
	- Solicitar, aceptar, cancelar, eliminar y las fotos: las funciones que ya usaba Godot.
	- El codigo son los primeros 8 signos del identificador de la cuenta.
	El juego recibe los amigos con window.EANDA_AMIGOS (rte/Amigos.hx).
*/
var Amigos = (function() {
	var ARTE = './acceso/amigos/', TOPE = 205, SITIO = 'https://eanda-strategy-commons.lovable.app';
	var raiz = null, v = null, alto = false, vista = 'recibidas', pagina = 0, elegidos = {}, ocupado = false, avisoReloj = 0, texto = '';
	var datos = { amigos: [], recibidas: [], enviadas: [] }, buzon = { pedidos: [], enviados: [] }, isla = null, hallados = [], fotos = {}, bajando = {}, miFoto, visible = null, leido = false, falla = '', turno = 0;
	var ES = { titulo: 'Añade aliados a tu imperio', lema: '¡Estamos juntos en esto! ¡Con más vecinos desbloquearás edificios nuevos y recibirás más regalos!' };

	function es() { return !!window.EANDA_IDIOMA; }
	function t(a, b) { return es() ? a : b; }
	function yo() { return Nube.cuenta(); }
	function codigo(id) { return String(id).slice(0, 8).toUpperCase(); }
	function valido(id) { return /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id); }
	/** Numero propio de cada cuenta para el juego original, que identifica a los jugadores con numeros. **/
	function numero(id) { return String(parseInt(id.replace(/-/g, '').slice(0, 12), 16) + 1000); }

	function crear(tipo, clase, dentro, donde) {
		var e = document.createElement(tipo);
		if (clase) e.className = clase;
		if (dentro != null) e.textContent = dentro;
		if (donde) donde.append(e);
		return e;
	}
	function icono(n, donde) { var i = crear('img', '', null, donde); i.src = ARTE + n + '.webp'; i.alt = ''; i.draggable = false; return i; }
	function boton(clase, letras, donde, accion, dibujo) {
		var b = crear('button', clase, null, donde), s = crear('span', '', null, b);
		b.type = 'button';
		if (dibujo) icono(dibujo, s);
		crear('span', '', letras, s);
		b.onclick = function() { sonar('clic'); accion(); };
		b.setAttribute('aria-label', letras);
		return b;
	}
	function sonar(k) { if (window.EANDA_SONAR) window.EANDA_SONAR(k); }

	// ---------- servidor ----------
	var ERRORES = {
		NEIGHBOR_REQUEST_CONFLICT: ['Ese jugador ya te envió una solicitud. Acéptala en Solicitudes recibidas.', 'That player already sent you a request. Accept it under Requests received.'],
		ALREADY_NEIGHBORS: ['Ya son amigos.', 'You are already friends.'],
		NEIGHBOR_NOT_FOUND: ['Ese jugador ya no existe.', 'That player no longer exists.'],
		NEIGHBOR_REQUEST_NOT_FOUND: ['La solicitud ya no está pendiente.', 'The request is no longer pending.'],
		NEIGHBOR_REQUEST_NOT_PENDING: ['La solicitud ya no está pendiente.', 'The request is no longer pending.'],
		SELF_NEIGHBOR_NOT_ALLOWED: ['Ese es tu propio código.', 'That is your own code.'],
		RATE_LIMITED: ['Muchas acciones seguidas. Espera un minuto.', 'Too many actions in a row. Wait a minute.'],
		NO_ES_AMIGO: ['Esa isla ya no está en tu lista.', 'That island is no longer on your list.'],
		SIN_ISLA: ['Ese jugador todavía no tiene una isla en esta versión del juego.', 'That player does not have an island in this version of the game yet.'],
		EDIFICIO_NO_GUARDADO: ['El edificio todavía no está guardado. Intenta de nuevo en un momento.', 'The building is not saved yet. Try again in a moment.'],
		PEDIDO_NO_VALIDO: ['El servidor todavía no recibe este pedido.', 'The server does not take this request yet.'],
		LIMITE_PRISA: ['Ya pediste ayuda para este edificio. Espera 24 horas.', 'You already asked for help with this building. Wait 24 hours.'],
		LIMITE_PIEZA: ['Ya pediste 5 veces esta pieza. Espera 4 horas.', 'You already asked for this part 5 times. Wait 4 hours.'],
		PEDIDO_NO_PENDIENTE: ['La solicitud ya no está pendiente.', 'The request is no longer pending.'],
		NIVEL_INSUFICIENTE: ['Las invasiones se abren cuando los dos son nivel 6.', 'Invasions open when both of you are level 6.'],
		YA_INVADES: ['Ya tienes una invasión en esa isla.', 'You already have an invasion on that island.'],
		ESPERA_REPELIDA: ['Te expulsó hace poco. Espera 4 horas para volver a invadirlo.', 'You were repelled recently. Wait 4 hours to invade again.'],
		LIMITE_INVASIONES: ['Ya tienes 5 invasiones a la vez, que es el máximo.', 'You already have 5 invasions at once, which is the limit.'],
		ISLA_OCUPADA: ['Esa isla ya tiene todas las ocupaciones que permite su nivel.', 'That island already has all the occupations its level allows.'],
		ZONA_OCUPADA: ['Otro jugador ya ocupa esa zona.', 'Another player already occupies that area.'],
		ESPERA_SAQUEO: ['Todavía no puedes saquear. Se puede cada 4 horas.', 'You cannot pillage yet. It is possible every 4 hours.'],
		PAUSA_USADA: ['Ya usaste la pausa de esta invasión.', "You already used this invasion's pause."],
		YA_DEFENDIDA: ['Otro amigo ya defendió esa zona.', 'Another friend already defended that area.'],
		INVASION_NO_EXISTE: ['Esa invasión ya terminó.', 'That invasion is already over.'],
		INVALID_AVATAR: ['El servidor no aceptó esa foto.', 'The server did not accept that photo.']
	};
	async function pedir(nombre, args) {
		var r = await Nube.rpc(nombre, args);
		if (!r.ok) {
			var m = String((r.datos || {}).message || '');
			for (var k in ERRORES) if (m.indexOf(k) >= 0) { r.limite = k == 'RATE_LIMITED'; r.mensaje = t.apply(null, ERRORES[k]); break; }
			if (r.estado == 404) r.mensaje = t('Esta función todavía no está lista en el servidor.', 'This feature is not ready on the server yet.');
			if (!r.mensaje) r.mensaje = t('No se pudo completar.', 'It could not be completed.');
		}
		return r;
	}
	function lista(x) { return Array.isArray(x) ? x.filter(function(e) { return e && valido(String(e.id)); }) : []; }
	async function leer() {
		if (!Nube.activa()) return null;
		var de = ++turno, r = await pedir('empires_amigos_lista');
		if (de != turno) return r;
		if (r.ok && r.datos) {
			var habia = leido ? datos.recibidas.length : 0;
			var b = await Nube.rpc('empires_buzon');
			if (de != turno || !Nube.activa()) return r;
			if (b.ok && b.datos) buzon = { pedidos: lista(b.datos.pedidos), enviados: lista(b.datos.enviados) };
			datos = { amigos: lista(r.datos.amigos), recibidas: lista(r.datos.recibidas).concat(buzon.pedidos), enviadas: lista(r.datos.enviadas).concat(buzon.enviados) };
			// Un mismo amigo puede tener varias solicitudes: cada tarjeta lleva su propia clave.
			datos.recibidas.concat(datos.enviadas).forEach(function(e) { e.clave = e.pedido || e.solicitud; });
			leido = true; falla = '';
			avisar();
			var n = datos.recibidas.length;
			if (!raiz && n > habia && window.EANDA_AVISO) window.EANDA_AVISO(n == 1 ? t('Tienes una solicitud de un jugador.', 'You have a request from a player.') : t('Tienes ' + n + ' solicitudes de otros jugadores.', 'You have ' + n + ' requests from other players.'));
			traerFotos();
			await leerRivales();
			if (b.ok && b.datos) entregar(b.datos);
		} else falla = r.mensaje;
		pintarLista();
		return r;
	}

	// ---------- rivales ----------
	var rivales = [], rivalesHora = 0;
	/** Islas de desconocidos de nivel parecido e islas del juego. El servidor las va cambiando; se consultan cada 5 minutos y al terminar una invasion. **/
	async function leerRivales(ya) {
		if (!ya && Date.now() - rivalesHora < 300000) return;
		rivalesHora = Date.now();
		var r = await Nube.rpc('empires_rivales');
		if (!r.ok || !r.datos || !Nube.activa()) { if (r.red || r.estado == 429) rivalesHora = Date.now() - 240000; return; }
		rivales = lista(r.datos.rivales);
		avisar();
		traerFotos();
	}

	// ---------- fotos ----------
	/** Del servidor llegan 128 x 128 puntos de tres colores. **/
	function lienzo(a) {
		if (!a || a.format != 'rgb8' || a.width != 128 || a.height != 128) return null;
		var b = atob(a.rgb_base64), c = document.createElement('canvas'), x = c.getContext('2d'), d = x.createImageData(128, 128);
		if (b.length != 49152) return null;
		for (var i = 0, j = 0; i < 49152; j += 4) { d.data[j] = b.charCodeAt(i++); d.data[j + 1] = b.charCodeAt(i++); d.data[j + 2] = b.charCodeAt(i++); d.data[j + 3] = 255; }
		c.width = c.height = 128;
		x.putImageData(d, 0, 0);
		return c;
	}
	function copia(c) { var n = document.createElement('canvas'); n.width = n.height = 128; n.getContext('2d').drawImage(c, 0, 0); return n; }
	/** De una en una, y solo las que cambiaron. **/
	async function traerFotos() {
		if (bajando.va) return;
		bajando.va = true;
		var todos = datos.amigos.map(function(e) { return ['eanda_avatar_get', e]; }).concat(datos.recibidas.concat(datos.enviadas).filter(function(e) { return !e.pedido; }).map(function(e) { return ['eanda_pending_avatar_get', e]; })).concat(rivales.filter(function(e) { return !e.bot; }).map(function(e) { return ['empires_rival_foto', e]; }));
		for (var i = 0; i < todos.length; i++) {
			var e = todos[i][1], f = fotos[e.id];
			if (!e.foto) { delete fotos[e.id]; continue; }
			if (f && f.de == e.foto) continue;
			var r = await Nube.rpc(todos[i][0], todos[i][0] == 'empires_rival_foto' ? { _jugador: e.id } : { _player_id: e.id });
			if (!Nube.activa()) break;
			if (r.ok && r.datos) { fotos[e.id] = { de: e.foto, c: lienzo(r.datos.avatar) }; if (todos[i][0] != 'eanda_pending_avatar_get') avisar(); pintarLista(); }
			else if (r.red || r.estado == 429) break;
		}
		bajando.va = false;
	}
	async function leerFoto() {
		var r = await pedir('eanda_avatar_get', { _player_id: yo().id });
		if (r.ok) miFoto = lienzo((r.datos || {}).avatar);
		pintarFoto();
		r = await pedir('eanda_search_avatar_visibility_get');
		if (r.ok && r.datos) visible = !!r.datos.avatar_visible_in_search;
	}
	function elegirFoto() {
		if (ocupado || miFoto === undefined) return;
		if (window.EANDA_APP && !window.EANDA_APP.archivos) return decir(t('Esta versión de la app no puede abrir tus fotos. Cámbiala desde el navegador o instala la app nueva.', 'This version of the app cannot open your photos. Change it in the browser or install the new app.'), 6000);
		var i = document.createElement('input');
		i.type = 'file'; i.accept = 'image/png,image/jpeg,image/webp';
		i.onchange = function() { if (i.files[0]) prepararFoto(i.files[0]); };
		i.click();
	}
	async function prepararFoto(archivo) {
		if (archivo.size > 12 * 1024 * 1024) return decir(t('La foto supera 12 MB.', 'The photo is larger than 12 MB.'));
		var url = URL.createObjectURL(archivo), g = new Image();
		try { g.src = url; await g.decode(); } catch (e) { URL.revokeObjectURL(url); return decir(t('Elige una imagen JPG o PNG.', 'Choose a JPG or PNG image.')); }
		var l = Math.min(g.naturalWidth, g.naturalHeight), c = document.createElement('canvas'), w = l;
		// Se reduce por mitades para que no salga dentada.
		c.width = c.height = Math.min(l, 1024);
		c.getContext('2d').drawImage(g, (g.naturalWidth - l) / 2, (g.naturalHeight - l) / 2, l, l, 0, 0, c.width, c.width);
		URL.revokeObjectURL(url);
		while (c.width > 128 || c.width < 128) {
			w = c.width < 128 ? 128 : Math.max(128, c.width >> 1);
			var n = document.createElement('canvas'), x = n.getContext('2d');
			n.width = n.height = w; x.fillStyle = '#fff'; x.fillRect(0, 0, w, w); x.imageSmoothingQuality = 'high'; x.drawImage(c, 0, 0, w, w); c = n;
		}
		var q = cuadro(), marca = { si: visible !== false };
		q.append(c);
		crear('div', '', t('¿Usar esta foto?', 'Use this photo?'), q);
		var et = crear('label', '', null, q), ca = crear('span', 'casilla' + (marca.si ? ' si' : ''), null, et);
		crear('span', '', t('Mostrarla también al buscarme y en mis solicitudes. Tus amigos siempre la ven.', 'Also show it when players search for me and in my requests. Your friends always see it.'), et);
		et.onclick = function(e) { e.preventDefault(); marca.si = !marca.si; ca.classList.toggle('si', marca.si); };
		dos(q, t('Cancelar', 'Cancel'), t('Guardar', 'Save'), async function() {
			var p = c.getContext('2d').getImageData(0, 0, 128, 128).data, b = '';
			for (var i = 0; i < p.length; i += 4) b += String.fromCharCode(p[i], p[i + 1], p[i + 2]);
			await trabajar(async function() {
				var r = await pedir('eanda_avatar_put', { _rgb_base64: btoa(b) });
				if (!r.ok) return decir(r.mensaje);
				miFoto = c; pintarFoto();
				if (visible !== marca.si) { r = await pedir('eanda_search_avatar_visibility_set', { _visible: marca.si }); if (r.ok) visible = marca.si; }
				decir(t('Foto guardada.', 'Photo saved.'));
			});
		});
	}

	// ---------- cuadros ----------
	function cuadro() {
		quitarCuadro();
		var f = crear('div', 'cuadro', null, v);
		return crear('div', 'n', null, f);
	}
	function quitarCuadro() { var c = v && v.querySelector('.cuadro'); if (c) c.remove(); }
	function dos(q, no, si, accion, rojo) {
		var d = crear('div', 'dos', null, q);
		boton('b n naranja', no, d, quitarCuadro);
		boton('b n ' + (rojo ? 'rojo' : 'verde'), si, d, function() { quitarCuadro(); accion(); });
	}
	function decir(m, ms) {
		if (!v) return;
		var a = v.querySelector('.aviso');
		a.textContent = m; a.classList.add('si');
		clearTimeout(avisoReloj);
		avisoReloj = setTimeout(function() { a.classList.remove('si'); }, ms || 3500);
	}
	async function trabajar(f) {
		if (ocupado) return;
		ocupado = true;
		var e = v && crear('div', 'espera', null, v);
		try { await f(); } catch (x) { decir(t('No se pudo completar.', 'It could not be completed.')); }
		ocupado = false;
		if (e) e.remove();
		pintarLista();
	}

	// ---------- acciones ----------
	/** Una por una: el servidor las cuenta por separado y asi se sabe cuales si se hicieron. **/
	function hacer(funcion, args, una, varias) {
		var a = marcados();
		if (!a.length) return;
		return trabajar(async function() {
			var bien = 0, mal = '';
			for (var i = 0; i < a.length; i++) {
				if (funcion == 'accept_neighbor' && !a[i].pedido && datos.amigos.length + bien >= TOPE) { mal = t('Llegaste al máximo de ' + TOPE + ' amigos.', 'You reached the limit of ' + TOPE + ' friends.'); break; }
				var f = args(a[i]), r = await pedir(f.funcion || funcion, f.funcion ? f.args : f);
				if (r.ok && r.datos !== false && r.datos !== null) { bien++; delete elegidos[llave(a[i])]; if (vista == 'busqueda') a[i].relacion = 'outgoing'; }
				else { mal = r.mensaje || t('La solicitud ya no está pendiente.', 'The request is no longer pending.'); if (r.limite || r.red || r.sesion) break; }
			}
			await leer();
			decir((bien ? (bien == 1 ? una : varias.replace('#', bien)) : '') + (mal ? (bien ? ' ' : '') + mal : ''), mal ? 5000 : 0);
		});
	}
	/** Los pedidos de personal y piezas se contestan con otra funcion que las solicitudes de amistad. **/
	function contestar(respuesta, amistad) { return function(e) { return e.pedido ? { funcion: 'empires_responder', args: { _pedido: e.pedido, _respuesta: respuesta } } : amistad(e); }; }
	function soloAmistad(a) { return a.every(function(e) { return !e.pedido; }); }
	function aceptar() { var s = soloAmistad(marcados()); hacer('accept_neighbor', contestar('aceptado', function(e) { return { _invitation_id: e.solicitud }; }), s ? t('Amigo agregado.', 'Friend added.') : t('Solicitud aceptada.', 'Request accepted.'), s ? t('# amigos agregados.', '# friends added.') : t('# solicitudes aceptadas.', '# requests accepted.')); }
	function denegar() { hacer('empires_amigos_denegar', contestar('denegado', function(e) { return { _solicitud: e.solicitud }; }), t('Solicitud denegada.', 'Request denied.'), t('# solicitudes denegadas.', '# requests denied.')); }
	function cancelar() { hacer('eanda_neighbor_cancel_355b', contestar('cancelado', function(e) { return { _invitation_id: e.solicitud }; }), t('Solicitud cancelada.', 'Request cancelled.'), t('# solicitudes canceladas.', '# requests cancelled.')); }
	function solicitar() { hacer('request_neighbor', function(e) { return { _recipient_id: e.id }; }, t('Solicitud enviada.', 'Request sent.'), t('# solicitudes enviadas.', '# requests sent.')); }
	function eliminar() {
		var a = marcados();
		if (!a.length || ocupado) return;
		var q = cuadro();
		crear('div', '', a.length == 1 ? t('¿Eliminar a ' + imperio(a[0]) + ' de tus amigos?', 'Remove ' + imperio(a[0]) + ' from your friends?') : t('¿Eliminar a ' + a.length + ' amigos?', 'Remove ' + a.length + ' friends?'), q);
		dos(q, t('Volver', 'Back'), t('Eliminar', 'Remove'), function() { hacer('eanda_remove_neighbor', function(e) { return { _player_id: e.id }; }, t('Amigo eliminado.', 'Friend removed.'), t('# amigos eliminados.', '# friends removed.')); }, true);
	}
	function buscar() {
		var q = texto.trim(), c = v.querySelector('input[type=text]');
		c.blur();
		if (q.length < 3 || q.length > 80) return decir(t('Escribe un código o el nombre completo del imperio.', 'Type a code or the full name of the empire.'));
		if (q.toUpperCase() == codigo(yo().id)) return decir(t('Ese es tu propio código.', 'That is your own code.'));
		trabajar(async function() {
			var r = await pedir('empires_amigos_buscar', { _texto: q });
			if (!r.ok) return decir(r.mensaje);
			if (r.datos.error) return decir(r.datos.error == 'RATE_LIMITED' ? t('Espera un minuto antes de buscar de nuevo.', 'Wait a minute before searching again.') : t('Búsqueda no válida.', 'Invalid search.'));
			hallados = lista(r.datos.encontrados);
			hallados.forEach(function(e) { if (e.avatar) fotos[e.id] = { de: e.foto, c: lienzo(e.avatar) }; });
			ir('busqueda');
		});
	}
	async function copiar() {
		var c = codigo(yo().id), ok = false;
		try { await navigator.clipboard.writeText(c); ok = true; } catch (e) {
			var a = crear('textarea', '', null, raiz); a.value = c; a.style.cssText = 'position:absolute;left:0;top:0;opacity:0;font-size:16px;user-select:text;-webkit-user-select:text';
			a.focus(); a.select(); a.setSelectionRange(0, 99);
			try { ok = document.execCommand('copy'); } catch (x) {}
			a.remove();
		}
		decir(ok ? t('Código copiado.', 'Code copied.') : t('No se pudo copiar. Tu código es ', 'It could not be copied. Your code is ') + c);
	}
	function compartir() {
		var m = t('Agrégame como amigo en EANDA. Mi código es: ', 'Add me as a friend in EANDA. My code is: ') + codigo(yo().id) + '\n' + t('Juega aquí: ', 'Play here: ') + SITIO, u = 'https://wa.me/?text=' + encodeURIComponent(m);
		if (window.EANDA_APP) location.href = u;
		else if (!window.open(u, '_blank', 'noopener')) decir(t('Si WhatsApp no se abrió, copia tu código y compártelo.', 'If WhatsApp did not open, copy your code and share it.'), 5000);
	}

	// ---------- ventana ----------
	function imperio(e) { return e.imperio || t('Imperio sin nombre', 'Unnamed empire'); }
	function filas() { return vista == 'busqueda' ? hallados : datos[vista]; }
	function llave(e) { return e.clave || e.id; }
	function sePuede(e) { return vista != 'busqueda' || e.relacion == 'none'; }
	function marcados() { return filas().filter(function(e) { return elegidos[llave(e)] && sePuede(e); }); }
	function porPagina() { return alto ? 10 : 9; }
	function ir(a) { vista = a; pagina = 0; elegidos = {}; pintarLista(); }

	function abrir(en) {
		if (raiz) return;
		if (!Nube.activa()) return sinCuenta();
		vista = en || 'recibidas'; pagina = 0; elegidos = {}; texto = ''; hallados = [];
		raiz = crear('div', '', null, document.body);
		raiz.id = 'amigos'; raiz.setAttribute('role', 'dialog');
		// El juego no debe enterarse de los toques ni de lo que se escribe aqui.
		['mousedown', 'mouseup', 'mousemove', 'click', 'touchstart', 'touchend', 'touchmove', 'wheel', 'pointerdown', 'pointerup', 'keydown', 'keyup', 'keypress'].forEach(function(n) { raiz.addEventListener(n, function(e) { e.stopPropagation(); if (n == 'keydown' && e.key == 'Escape') cerrar(); }); });
		window.addEventListener('resize', acomodar);
		window.addEventListener('keydown', escapar, true);
		sonar('abre');
		armar();
		leer();
		if (miFoto === undefined || visible === null) leerFoto();
	}
	function escapar(e) { if (e.key == 'Escape') { e.stopPropagation(); e.preventDefault(); if (v.querySelector('.cuadro')) quitarCuadro(); else cerrar(); } }
	function cerrar() {
		if (!raiz) return;
		sonar('cierra');
		window.removeEventListener('resize', acomodar);
		window.removeEventListener('keydown', escapar, true);
		raiz.remove(); raiz = v = null; ocupado = false;
	}
	function acomodar() {
		var w = innerWidth, h = innerHeight, a = w / h < .92;
		// El teclado del telefono reduce el alto: no se cambia de acomodo mientras se escribe.
		if (document.activeElement && document.activeElement.tagName == 'INPUT' && v) a = alto;
		if (a != alto || !v) { alto = a; return armar(); }
		var W = a ? 900 : 1448, H = a ? 1500 : 1086, k = Math.min(w / W, h / H) * (a ? 1 : .985);
		escalar(k, W, H);
	}
	/** `zoom` y no `scale`: ajusta las piezas a puntos enteros y no deja rayas en sus uniones. **/
	function escalar(k, W, H) { v.style.zoom = k; v.style.left = (innerWidth / k - W) / 2 + 'px'; v.style.top = (innerHeight / k - H) / 2 + 'px'; }
	function armar() {
		alto = innerWidth / innerHeight < .92;
		if (v) v.remove();
		v = crear('div', 'v' + (alto ? ' alto' : ''), null, raiz);
		crear('div', 'n marco', null, v); crear('div', 'n panel', null, v); crear('div', 'manos', null, v);
		var h = crear('div', 'titulo', null, v);
		for (var i = 0; i < 4; i++) crear('span', '', t(ES.titulo, 'Add Allies to your Empire'), h).setAttribute('aria-hidden', String(i < 3));
		crear('div', 'lema', t(ES.lema, "We're all in this together! More neighbors unlock new buildings and more gifts!"), v);
		crear('span', 't', '', crear('button', 'n barra', null, v));
		v.querySelector('.barra').onclick = function() { sonar('clic'); ir('amigos'); };
		crear('div', 'retrato', null, v);
		boton('b n chico foto', '', v, elegirFoto, 'i_foto');
		crear('div', 'rotulo', t('Mi código', 'My code'), v);
		crear('span', '', codigo(yo().id), crear('div', 'n campo codigo', null, v));
		boton('b n chico copiar', t('Copiar', 'Copy'), v, copiar, 'i_copia');
		crear('div', 'pide', alto ? t('Buscar por código o nombre de imperio', 'Search by code or empire name') : t('Buscar amigo por código o nombre de imperio', 'Find a friend by code or empire name'), v);
		var f = crear('div', 'n campo buscador', null, v), c;
		icono('i_lupa', f); c = crear('input', '', null, f);
		c.type = 'text'; c.maxLength = 80; c.value = texto; c.autocomplete = 'off'; c.spellcheck = false; c.enterKeyHint = 'search'; c.placeholder = alto ? t('Código o nombre…', 'Code or name…') : t('Ingresa código o nombre de imperio…', 'Enter a code or empire name…');
		c.oninput = function() { texto = c.value; };
		c.onkeydown = function(e) { if (e.key == 'Enter') buscar(); };
		c.onblur = function() { setTimeout(function() { if (raiz) acomodar(); }, 300); };
		boton('b n chico buscar', t('Buscar', 'Search'), v, buscar, 'i_busca');
		boton('b n whats', t('Invitar por WhatsApp', 'Invite on WhatsApp'), v, compartir, 'i_whats');
		crear('div', 'n lista', null, v);
		crear('div', 'tabs', null, v); crear('div', 'cartas', null, v); crear('div', 'nada', null, v);
		var a = boton('izq', '', v, function() { pagina--; pintarLista(); }), b = boton('der', '', v, function() { pagina++; pintarLista(); });
		a.setAttribute('aria-label', t('Anteriores', 'Previous')); b.setAttribute('aria-label', t('Siguientes', 'Next'));
		crear('div', 'pie', null, v); crear('div', 'aviso', null, v).setAttribute('role', 'status');
		var x = boton('cerrar', '', v, cerrar); x.setAttribute('aria-label', t('Cerrar', 'Close'));
		pintarFoto(); pintarLista(); acomodar();
	}
	function pintarFoto() {
		if (miFoto !== undefined && window.EANDA_MIFOTO) window.EANDA_MIFOTO(miFoto ? miFoto.toDataURL('image/png') : null);
		if (!v) return;
		var r = v.querySelector('.retrato'), b = v.querySelector('.foto');
		r.textContent = '';
		if (miFoto) r.append(copia(miFoto));
		// Como en Godot: el texto cambia en cuanto existe una foto.
		b.querySelector('span span').textContent = miFoto === undefined ? t('Cargando foto…', 'Loading photo…') : miFoto ? t('Actualizar foto', 'Update photo') : t('Agregar foto', 'Add photo');
		b.disabled = miFoto === undefined;
	}
	function pestana(donde, clave, letras, dibujo, cuantas) {
		var b = crear('button', 'n tab' + (vista == clave ? ' si' : ''), null, donde), s = crear('span', '', null, b);
		b.type = 'button';
		if (dibujo) { var i = crear('i', '', null, s); icono(dibujo, i); if (cuantas) crear('b', '', cuantas > 99 ? '99+' : cuantas, i); }
		crear('span', '', letras, s);
		b.setAttribute('aria-pressed', String(vista == clave));
		b.onclick = function() { if (vista != clave) { sonar('clic'); ir(clave); } };
	}
	/** Que pide cada tarjeta. En las enviadas se dice lo mismo desde el otro lado. **/
	function motivo(e) {
		var n = window.EANDA_NOMBRE ? window.EANDA_NOMBRE(e.nombre_objeto) : e.nombre_objeto, mia = vista == 'enviadas';
		if (e.clase == 'pieza') return (mia ? t('Pediste: ', 'You asked for: ') : t('Pide: ', 'Asks for: ')) + n;
		if (e.clase == 'prisa') return (mia ? t('Pediste ayuda en: ', 'You asked for help at: ') : t('Pide ayuda para acelerar: ', 'Asks for help to speed up: ')) + n;
		if (e.clase == 'refuerzo') return mia ? t('Pediste ayuda contra una invasión', 'You asked for help against an invasion') : t('Pide ayuda contra una invasión', 'Asks for help against an invasion');
		if (e.clase == 'oferta') return (mia ? t('Te ofreciste para ', 'You applied to ') : t('Quiere trabajar en ', 'Wants to work at ')) + n;
		return (mia ? t('Personal para ', 'Staff for ') : t('Pide personal: ', 'Needs staff: ')) + n;
	}
	var ESTRELLA = '<svg class="e" viewBox="0 0 56 52"><path d="M28 2 35.5 18.5 54 20.5 40.5 33 44.5 50.5 28 41.5 11.5 50.5 15.500 33 2 20.5 20.5 18.5Z" fill="#25d3f2" stroke="#173b46" stroke-width="6" stroke-linejoin="round"/><path d="M28 2 35.5 18.5 54 20.5 40.5 33 44.5 50.5 28 41.5 11.5 50.5 15.500 33 2 20.5 20.5 18.5Z" fill="#25d3f2" stroke="#d9c07a" stroke-width="2.600" stroke-linejoin="round"/><path d="M28 7 33.500 21 48 22.500 28 26 9 22.500 22.500 21Z" fill="#8ff3ff"/><text x="28" y="37" fill="#0d1b20">';
	var CORAZON = '<svg class="c" viewBox="0 0 56 52"><path d="M28 49C4 32 1 20 5 11 10 1 23 2 28 12 33 2 46 1 51 11 55 20 52 32 28 49Z" fill="#ee1b1b" stroke="#4a160c" stroke-width="6" stroke-linejoin="round"/><path d="M28 49C4 32 1 20 5 11 10 1 23 2 28 12 33 2 46 1 51 11 55 20 52 32 28 49Z" fill="#ee1b1b" stroke="#d0a04a" stroke-width="2.600"/><path d="M9 15C11 7 20 7 24 13 17 11 12 14 9 20Z" fill="#ff8a7d"/><text x="28" y="35" fill="#fff">';
	function insignia(p, valor) { return p + (valor > 0 ? Math.min(999, valor | 0) : '–') + '</text></svg>'; }
	function pintarLista() {
		if (!v) return;
		var f = filas(), n = porPagina(), paginas = Math.max(1, Math.ceil(f.length / n)), tabs = v.querySelector('.tabs'), cartas = v.querySelector('.cartas'), pie = v.querySelector('.pie');
		pagina = Math.max(0, Math.min(paginas - 1, pagina));
		v.querySelector('.barra span').textContent = datos.amigos.length + t(' de ', ' of ') + TOPE + t(' amigos', ' friends');
		tabs.textContent = cartas.textContent = pie.textContent = '';
		var tres = vista == 'busqueda' || vista == 'amigos';
		tabs.classList.toggle('tres', tres);
		pestana(tabs, 'recibidas', tres ? t('Recibidas', 'Received') : t('Solicitudes recibidas', 'Requests received'), 'i_recibe', datos.recibidas.length);
		pestana(tabs, 'enviadas', tres ? t('Enviadas', 'Sent') : t('Solicitudes enviadas', 'Requests sent'), 'i_envia');
		if (tres) pestana(tabs, vista, vista == 'amigos' ? t('Mis amigos', 'My friends') : t('Resultados', 'Results'), vista == 'amigos' ? '' : 'i_busca');
		f.slice(pagina * n, pagina * n + n).forEach(function(e) {
			var libre = sePuede(e), b = crear('button', 'n carta' + (libre ? '' : ' quieta') + (e.pedido ? ' pedido' : ''), null, cartas), foto = fotos[e.id] && fotos[e.id].c;
			b.type = 'button';
			var cara = crear('div', 'cara', null, b);
			if (foto) cara.append(copia(foto));
			b.insertAdjacentHTML('beforeend', insignia(ESTRELLA, e.nivel) + insignia(CORAZON, e.corazon));
			crear('div', 'nombre', imperio(e), b);
			crear('div', 'quien' + (e.pedido ? ' que' : ''), libre ? e.pedido ? motivo(e) : e.nombre : e.relacion == 'neighbor' ? t('Ya es tu amigo', 'Already your friend') : e.relacion == 'outgoing' ? t('Solicitud enviada', 'Request sent') : t('Te envió solicitud', 'Sent you a request'), b);
			if (!libre) { b.onclick = function() { if (e.relacion == 'incoming') { sonar('clic'); ir('recibidas'); } }; return; }
			var c = crear('span', 'casilla' + (elegidos[llave(e)] ? ' si' : ''), null, b);
			b.setAttribute('aria-pressed', String(!!elegidos[llave(e)]));
			b.onclick = function() { sonar('clic'); if (elegidos[llave(e)]) delete elegidos[llave(e)]; else elegidos[llave(e)] = true; pintarLista(); };
		});
		var vacio = v.querySelector('.nada');
		vacio.style.display = f.length ? 'none' : '';
		vacio.textContent = !leido && vista != 'busqueda' ? falla || t('Cargando…', 'Loading…') : { recibidas: t('Aún no tienes solicitudes recibidas.', 'You have no requests yet.'), enviadas: t('Aún no has enviado solicitudes.', 'You have not sent any requests yet.'), busqueda: t('No se encontró ese código o nombre de imperio.', 'No player has that code or empire name.'), amigos: t('Aún no tienes amigos.\nBusca a uno por su código o invítalo por WhatsApp.', 'You have no friends yet.\nFind one by code or invite them on WhatsApp.') }[vista];
		v.querySelector('.izq').style.display = v.querySelector('.der').style.display = paginas > 1 ? '' : 'none';
		v.querySelector('.izq').disabled = pagina == 0; v.querySelector('.der').disabled = pagina == paginas - 1;
		// Botones de abajo segun la pestana.
		var libres = f.filter(sePuede), m = marcados().length, todo = libres.length > 0 && m == libres.length;
		var b = boton('b n naranja', t('Elegir todo', 'Select all'), pie, function() { elegidos = {}; if (!todo) libres.forEach(function(e) { elegidos[llave(e)] = true; }); pintarLista(); });
		b.firstChild.prepend(crear('span', 'casilla' + (todo ? ' si' : ''))); b.disabled = !libres.length;
		function accion(clase, letras, f, largo) { var x = boton('b n ' + clase + (largo ? ' largo' : ''), letras, pie, f); x.disabled = !m; }
		if (vista == 'recibidas') { accion('verde', t('Aceptar', 'Accept'), aceptar); accion('rojo', t('Denegar', 'Deny'), denegar); }
		else if (vista == 'enviadas') accion('rojo', m > 1 ? t('Cancelar solicitudes', 'Cancel requests') : t('Cancelar solicitud', 'Cancel request'), cancelar);
		else if (vista == 'busqueda') accion('verde', m > 1 ? t('Enviar solicitudes', 'Send requests') : t('Enviar solicitud', 'Send request'), solicitar);
		else accion('rojo', m > 1 ? t('Eliminar amigos', 'Remove friends') : t('Eliminar amigo', 'Remove friend'), eliminar);
	}

	function sinCuenta() {
		raiz = crear('div', '', null, document.body); raiz.id = 'amigos';
		['mousedown', 'mouseup', 'mousemove', 'click', 'touchstart', 'touchend', 'touchmove', 'wheel', 'pointerdown', 'pointerup'].forEach(function(n) { raiz.addEventListener(n, function(e) { e.stopPropagation(); }); });
		v = crear('div', 'v', null, raiz);
		var q = cuadro(), k = Math.min(innerWidth / 860, innerHeight / 560, 1);
		q.parentNode.style.background = 'none';
		escalar(k, 1448, 1086);
		crear('div', '', t('Para tener amigos necesitas jugar con tu cuenta. Tu partida sin conexión se queda guardada en este teléfono y es aparte.', 'You need to play with your account to have friends. Your offline game stays saved on this phone and is separate.'), q);
		var d = crear('div', 'dos', null, q);
		boton('b n naranja', t('Cerrar', 'Close'), d, function() { raiz.remove(); raiz = v = null; });
		boton('b n verde', t('Iniciar sesión', 'Sign in'), d, function() { if (window.EANDA_GUARDAR) window.EANDA_GUARDAR(); location.reload(); });
	}

	// ---------- visitas, ayudas, personal y piezas ----------
	function dueno(uid) { return datos.amigos.concat(rivales).filter(function(e) { return numero(e.id) == uid; })[0] || null; }
	/** Isla de un amigo. Devuelve null si no se pudo; el aviso ya se mostro, salvo al adelantarla (callado). **/
	async function visitar(uid, callado) {
		var e = dueno(uid), r = e && await pedir('empires_visita', { _jugador: e.id });
		if (r && r.ok && r.datos && r.datos.bot && window.EANDA_ISLA) { var q = window.EANDA_ISLA(r.datos.bot, r.datos.nivel); q.invasiones = (r.datos.invasiones || []).map(pelea); return q; }
		if (!r || !r.ok || !r.datos || !r.datos.partida || !r.datos.partida.objects) { if (!callado) avisoJuego(r && r.mensaje || t('No se pudo abrir esa isla.', 'That island could not be opened.')); return null; }
		var p = Nube._desdoblar({ partida: r.datos.partida, comun: r.datos.comun || [] }), yoUid = numero(yo().id);
		// En la isla del amigo yo aparezco con mi numero; dentro de mi juego soy el jugador 1.
		p.objects.forEach(function(o) { if (Array.isArray(o.crewInfo)) o.crewInfo = o.crewInfo.map(function(c) { return String(c) == yoUid ? '1' : String(c) == '1' ? uid : c; }); });
		p.ayudas = r.datos.ayudas;
		p.invasiones = (r.datos.invasiones || []).map(pelea);
		return p;
	}
	async function ayudar(uid, objeto, tipo) {
		var e = dueno(uid), clave = crypto.randomUUID ? crypto.randomUUID() : '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, function(c) { return (+c ^ crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> +c / 4).toString(16); });
		if (!e) return;
		for (var i = 0; i < 3; i++) {
			var r = await pedir('empires_ayudar', { _jugador: e.id, _objeto: objeto, _tipo: tipo, _clave: clave });
			if (r.ok) { if (r.datos && r.datos.aceptada === false) avisoJuego({ LIMITE: t('Ya usaste tus 5 ayudas de hoy con este amigo.', 'You already used your 5 helps for today with this friend.'), YA_AYUDADO: t('Ya ayudaste en ese edificio hoy.', 'You already helped with that building today.') }[r.datos.motivo] || t('Tu amigo cambió ese edificio. La ayuda no se envió.', 'Your friend changed that building. The help was not sent.')); return; }
			if (!r.red && r.estado != 429 && r.estado < 500) break;
			await new Promise(function(f) { setTimeout(f, 3000 * (i + 1)); });
		}
		avisoJuego(r.mensaje);
	}
	/** El servidor comprueba el edificio en la partida guardada: primero se guarda. **/
	async function guardarYa() {
		if (window.EANDA_GUARDAR) window.EANDA_GUARDAR();
		for (var i = 0; i < 8; i++) { var r = await Nube.subir(); if (r && r.ok) return true; if (r === null && !Nube.pendiente()) return true; await new Promise(function(f) { setTimeout(f, 700); }); }
		return false;
	}
	async function solicitarA(uids, clase, objeto, nombre) {
		var ids = uids.map(dueno).filter(Boolean).map(function(e) { return e.id; });
		if (!ids.length) return;
		if (clase == 'personal' || clase == 'prisa') await guardarYa();
		var r = await pedir('empires_pedir', { _para: ids, _clase: clase, _objeto: objeto, _nombre: nombre });
		if (!r.ok) return avisoJuego(r.mensaje);
		var n = r.datos.enviados;
		avisoJuego(!n ? t('Ya se lo habías pedido. Espera su respuesta.', 'You already asked. Wait for an answer.') : n == 1 ? t('Solicitud enviada. Te avisaremos cuando la acepten.', 'Request sent. You will be notified when it is accepted.') : t(n + ' solicitudes enviadas. Te avisaremos cuando las acepten.', n + ' requests sent. You will be notified when they are accepted.'));
		leer();
	}
	// ---------- invasiones ----------
	/** Los jugadores con su numero; yo soy el 1. **/
	function pelea(d) {
		var n = function(id) { return !id ? null : id == yo().id ? '1' : numero(id); };
		return Object.assign({}, d, { uidA: n(d.atacante), uidD: n(d.defensor), uidDefiende: n(d.defiende) });
	}
	function peleas(i) {
		if (!i) return null;
		var o = {};
		for (var id in i.ocupados || {}) o[numero(id)] = i.ocupados[id];
		return { sufro: (i.sufro || []).map(pelea), hago: (i.hago || []).map(pelea), ocupados: o };
	}
	async function invasion(accion, a) {
		var e = accion == 'invadir' ? dueno(a.uid) : null;
		if (accion == 'invadir' && !e) return { ok: false, mensaje: t.apply(null, ERRORES.NO_ES_AMIGO) };
		var f = { invadir: ['empires_invadir', { _jugador: e && e.id, _x: a.x, _y: a.y }], pulso: ['empires_invasion_pulso', { _id: a.id, _pausa: !!a.pausa }],
			fin: ['empires_invasion_fin', { _id: a.id, _resultado: a.resultado, _flota: a.flota || null }], saquear: ['empires_saquear', { _id: a.id }],
			repeler: ['empires_repeler', { _id: a.id, _accion: a.accion }] }[accion];
		var r = pedir(f[0], f[1]);
		// El aviso de que el combate sigue no puede quedarse esperando: a los 8 segundos cuenta como sin conexion.
		if (accion == 'pulso') r = Promise.race([r, new Promise(function(f) { setTimeout(function() { f({ ok: false, red: true }); }, 8000); })]);
		r = await r;
		if (accion == 'fin' && r.ok) setTimeout(function() { leerRivales(true); }, 4000);
		return { ok: !!r.ok, red: !!r.red || r.estado >= 500, limite: !!r.limite, mensaje: r.mensaje || '', datos: r.ok && r.datos ? pelea(r.datos) : null };
	}
	/** Al volver a entrar con un combate abierto, el tiempo no corre mientras el juego carga (como mucho 4 minutos). **/
	var sosten = 0;
	async function sostener() {
		var mio = ++sosten, b = await Nube.rpc('empires_buzon'), i = b.ok && b.datos && b.datos.invasiones, h = i && (i.hago || []).filter(function(x) { return x.estado == 'combate'; })[0];
		for (var n = 0; h && n < 16 && mio == sosten && Nube.activa(); n++) {
			await Nube.rpc('empires_invasion_pulso', { _id: h.id, _pausa: false });
			await new Promise(function(f) { setTimeout(f, 15000); });
		}
	}
	var tapa = null, tapaReloj = 0;
	/** Sin conexion en pleno combate: se detiene el juego y se cuenta el tiempo que queda para volver. 0 la quita. **/
	function corte(segundos) {
		clearInterval(tapaReloj);
		if (tapa) tapa.remove();
		tapa = null;
		if (!segundos) return;
		tapa = crear('div', 'corte', null, document.body);
		['mousedown', 'mouseup', 'mousemove', 'click', 'touchstart', 'touchend', 'touchmove', 'wheel', 'pointerdown', 'pointerup', 'keydown', 'keyup'].forEach(function(n) { tapa.addEventListener(n, function(e) { e.stopPropagation(); }); });
		var c = crear('div', '', null, tapa), fin = Date.now() + segundos * 1000;
		tapa.setAttribute('role', 'alert');
		crear('b', '', t('Se perdió la conexión', 'Connection lost'), c);
		crear('span', '', t('Tu invasión espera. Reconectando…', 'Your invasion is waiting. Reconnecting…'), c);
		var r = crear('i', '', '', c);
		function pinta() { var s = Math.max(0, Math.ceil((fin - Date.now()) / 1000)); r.textContent = String(s / 60 | 0).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); }
		pinta(); tapaReloj = setInterval(pinta, 500);
	}
	function avisoJuego(m) { if (raiz) decir(m, 5000); else if (window.EANDA_AVISO) window.EANDA_AVISO(m); }
	var entregando = false;
	/** El juego aplica lo recibido y guarda un recibo; el servidor lo da por entregado cuando ve ese recibo en la partida. **/
	async function entregar(b) {
		if (entregando || !window.EANDA_ENTREGA) return;
		entregando = true;
		try {
			var uid = function(x) { return Object.assign({}, x, { uid: numero(x.de || x.amigo) }); };
			var ids = window.EANDA_ENTREGA((b.ayudas || []).map(uid), (b.entregas || []).map(uid), peleas(b.invasiones));
			// La isla o la lista de amigos todavia se estan armando.
			if (!ids) { entregando = false; setTimeout(function() { entregar(b); }, 3000); return; }
			sosten++;
			if (ids.length && await guardarYa()) {
				var r = await Nube.rpc('empires_recibido', { _ids: ids });
				if (r.ok && r.datos && r.datos.listos && window.EANDA_RECIBIDO) window.EANDA_RECIBIDO(r.datos.listos);
			}
		} catch (e) { console.error(e); }
		entregando = false;
	}

	// ---------- hacia el juego ----------
	/** La foto como direccion, para las ventanas del juego que piden una. **/
	function imagen(id) { var f = fotos[id]; if (!f || !f.c) return null; if (!f.url) f.url = f.c.toDataURL('image/png'); return f.url; }
	/** La barra de amigos y el numero de solicitudes en la tarjeta de invitar. **/
	function avisar() {
		if (!window.EANDA_AMIGOS) return;
		function carta(rival) { return function(e) { return { uid: numero(e.id), nombre: e.nombre || imperio(e), imperio: imperio(e), nivel: e.nivel | 0 || 1, corazon: e.corazon | 0, imagen: imagen(e.id), foto: fotos[e.id] && fotos[e.id].c || null, rival: rival, bot: e.bot | 0, ocupantes: e.ocupantes | 0 }; }; }
		var amigos = datos.amigos.map(carta(false)), ya = datos.amigos.map(function(e) { return e.id; });
		window.EANDA_AMIGOS(amigos.concat(rivales.filter(function(e) { return ya.indexOf(e.id) < 0; }).map(carta(true))), datos.recibidas.length);
	}
	/** El juego llama aqui cuando la isla ya abrio. **/
	function empezar() {
		if (!Nube.activa()) return;
		leer();
		leerFoto();
		if (window.Chat) Chat.revisar();
		setInterval(function() { if (!document.hidden && Nube.activa() && !ocupado) { leer(); if (window.Chat) Chat.revisar(); } }, 60000);
	}
	return { todos: function() { return datos.amigos; }, nombre: function(id) { var e = datos.amigos.filter(function(x) { return x.id == id; })[0]; return e ? imperio(e) : ''; },
		foto: function(id) { var c = yo() && id == yo().id ? miFoto : fotos[id] && fotos[id].c; return c ? copia(c) : null; }, abrir: abrir, cerrar: cerrar, empezar: empezar, visitar: visitar, invasion: invasion, corte: corte, sostener: sostener, ayudar: ayudar, solicitar: solicitarA, abierta: function() { return !!raiz; }, codigo: codigo };
})();
