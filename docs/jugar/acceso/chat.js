'use strict';
/*
	Chat global y mensajes entre amigos. Usa las funciones que ya tenia el servidor para el proyecto de Godot (eanda_chat_*).
	El boton esta dentro de la barra del juego (rte/Chat.hx). Mientras la ventana esta abierta se consulta cada 3 segundos, igual que Godot.
*/
var Chat = (function() {
	var CADA = 3000, LARGO = 500;
	var raiz = null, lista, pie, campo, manda, falla, hilo, reloj = 0, vista = 'global', con = null, firma = '', sinLeer = 0, turno = 0, enviando = [], buzon = [], limite = 0;

	function es() { return !!window.EANDA_IDIOMA; }
	function t(a, b) { return es() ? a : b; }
	function yo() { return Nube.cuenta(); }
	function crear(tipo, clase, dentro, donde) {
		var e = document.createElement(tipo);
		if (clase) e.className = clase;
		if (dentro != null) e.textContent = dentro;
		if (donde) donde.append(e);
		return e;
	}
	function sonar() { if (window.EANDA_SONAR) window.EANDA_SONAR('clic'); }
	function clave() { return crypto.randomUUID ? crypto.randomUUID() : '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, function(c) { return (+c ^ crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> +c / 4).toString(16); }); }
	function hora(s) {
		var d = new Date(s), h = new Date();
		if (isNaN(d)) return '';
		var o = { hour: '2-digit', minute: '2-digit' };
		if (d.toDateString() != h.toDateString()) { o.day = 'numeric'; o.month = 'short'; }
		return d.toLocaleString(es() ? 'es' : 'en', o);
	}

	function abrir() {
		if (raiz) return cerrar();
		if (!window.Nube || !Nube.activa()) return Amigos.abrir('recibidas');
		raiz = crear('div', '', null, document.body); raiz.id = 'chat';
		// Lo que se toca aqui no llega a la isla.
		['mousedown', 'mouseup', 'mousemove', 'click', 'touchstart', 'touchend', 'touchmove', 'wheel', 'pointerdown', 'pointerup', 'keydown', 'keyup', 'keypress'].forEach(function(n) { raiz.addEventListener(n, function(e) { e.stopPropagation(); }); });
		var ti = crear('div', 'titulo', null, raiz);
		for (var i = 0; i < 4; i++) crear('span', '', 'Chat', ti);
		var x = crear('button', 'cerrar', null, raiz);
		x.type = 'button'; x.setAttribute('aria-label', t('Cerrar', 'Close'));
		x.onclick = function() { sonar(); cerrar(); };
		var pe = crear('div', 'pestanas', null, raiz);
		[['global', 'Global'], ['amigos', t('Amigos', 'Friends')]].forEach(function(p) {
			var b = crear('button', '', p[1], pe);
			b.type = 'button'; b.dataset.v = p[0];
			b.onclick = function() { sonar(); ver(p[0], null); };
		});
		hilo = crear('div', 'hilo', null, raiz);
		lista = crear('div', 'mensajes', null, raiz);
		falla = crear('div', 'falla', null, raiz);
		pie = crear('form', '', null, raiz);
		campo = crear('input', '', null, pie);
		campo.type = 'text'; campo.maxLength = LARGO; campo.autocomplete = 'off'; campo.enterKeyHint = 'send';
		campo.placeholder = t('Escribe un mensaje', 'Write a message');
		campo.oninput = function() { manda.disabled = !campo.value.trim(); };
		manda = crear('button', '', null, pie);
		manda.type = 'submit'; manda.disabled = true;
		crear('span', '', t('Enviar', 'Send'), manda);
		pie.onsubmit = function(e) { e.preventDefault(); enviar(); };
		addEventListener('keydown', tecla, true);
		ver(sinLeer ? 'amigos' : 'global', null);
	}
	function tecla(e) { if (e.key == 'Escape' && raiz) { e.stopPropagation(); cerrar(); } }
	function cerrar() {
		if (!raiz) return;
		clearTimeout(reloj); turno++;
		removeEventListener('keydown', tecla, true);
		raiz.remove(); raiz = null; con = null;
	}
	function ver(v, quien) {
		vista = v; con = quien; firma = ''; turno++;
		falla.textContent = '';
		raiz.querySelectorAll('.pestanas button').forEach(function(b) { b.classList.toggle('si', b.dataset.v == v); });
		hilo.style.display = con ? '' : 'none';
		hilo.textContent = '';
		if (con) {
			var a = crear('button', '', null, hilo);
			a.type = 'button'; a.setAttribute('aria-label', t('Volver', 'Back'));
			a.onclick = function() { sonar(); ver('amigos', null); };
			cara(con.id, hilo);
			crear('b', '', con.nombre, hilo);
		}
		pie.style.display = v == 'global' || con ? '' : 'none';
		lista.textContent = '';
		crear('div', 'nada', t('Cargando…', 'Loading…'), lista);
		pintarGlobos();
		leer();
	}

	// ---------- servidor ----------
	async function leer() {
		clearTimeout(reloj);
		var de = turno, r;
		if (!raiz) return;
		if (Date.now() >= limite && !document.hidden) {
			if (vista == 'global') r = await Nube.rpc('eanda_global_chat_list_355b126');
			else if (con) r = await Nube.rpc('eanda_chat_list', { _channel: 'friends', _peer: con.id });
			else r = await Nube.rpc('eanda_chat_inbox');
			if (!raiz || de != turno) return;
			if (r.ok && r.datos) {
				falla.textContent = '';
				if (r.datos.threads) { buzon = r.datos.threads; contar(); pintarAmigos(); }
				else {
					pintar(r.datos.messages || []);
					if (con) leido(r.datos.messages || []);
				}
			} else error(r);
		}
		reloj = setTimeout(leer, CADA);
	}
	function error(r) {
		var m = String((r.datos || {}).message || '');
		if (r.estado == 429 || m.indexOf('RATE_LIMITED') >= 0) { limite = Date.now() + 15000; falla.textContent = t('Muchos mensajes seguidos. Espera un momento.', 'Too many messages in a row. Wait a moment.'); }
		else if (m.indexOf('FORBIDDEN') >= 0) falla.textContent = t('Ya no son amigos.', 'You are no longer friends.');
		else falla.textContent = r.red ? t('Sin conexión. Se intentará de nuevo.', 'No connection. Trying again.') : t('No se pudo cargar el chat.', 'The chat could not be loaded.');
	}
	async function enviar() {
		var texto = campo.value.replace(/\s+/g, ' ').trim().slice(0, LARGO);
		if (!texto) return;
		campo.value = ''; manda.disabled = true;
		sonar();
		var m = { clave: clave(), body: texto, sender_id: yo().id, created_at: new Date().toISOString(), a: con ? con.id : null };
		enviando.push(m);
		firma = ''; pintar(null);
		mandar(m);
	}
	/** Con la misma clave el servidor no repite un mensaje aunque se envie dos veces. **/
	async function mandar(m) {
		m.fallo = false;
		for (var i = 0; i < 3; i++) {
			var r = await Nube.rpc('eanda_chat_send', { _channel: m.a ? 'friends' : 'global', _peer: m.a, _body: m.body, _request_id: m.clave });
			if (r.ok) { m.id = r.datos && r.datos.id; m.listo = true; if (raiz) leer(); return; }
			if (!r.red && r.estado < 500) break;
			await new Promise(function(f) { setTimeout(f, 2000 * (i + 1)); });
		}
		m.fallo = true;
		if (raiz) { error(r); firma = ''; pintar(null); }
	}
	async function leido(l) {
		var u = l[l.length - 1], h = buzon.filter(function(b) { return b.sender_id == con.id; })[0];
		if (!u || !l.some(function(m) { return m.sender_id == con.id; }) || con.hasta == u.id || !h) return;
		con.hasta = u.id;
		var r = await Nube.rpc('eanda_chat_read_thread', { _peer: con.id, _through_id: u.id });
		if (r.ok) { buzon = buzon.filter(function(b) { return b != h; }); contar(); }
	}

	// ---------- dibujo ----------
	function cara(id, donde) {
		var c = crear('div', 'cara', null, donde), f = Amigos.foto(id);
		if (f) c.append(f);
		return c;
	}
	var ultimos = [];
	function pintar(l) {
		if (l) ultimos = l;
		var llegaron = {};
		ultimos.forEach(function(m) { llegaron[m.id] = 1; });
		enviando = enviando.filter(function(m) { return !(m.id && llegaron[m.id]); });
		var a = con ? con.id : null, todo = ultimos.concat(enviando.filter(function(m) { return m.a == a; }));
		var f = todo.map(function(m) { return (m.id || m.clave) + (m.fallo ? '!' : '') + (Amigos.foto(m.sender_id) ? '*' : ''); }).join();
		if (f == firma) return;
		var abajo = !firma || lista.scrollHeight - lista.scrollTop - lista.clientHeight < 60;
		firma = f;
		lista.textContent = '';
		if (!todo.length) crear('div', 'nada', con ? t('Todavía no hay mensajes. ¡Saluda!', 'No messages yet. Say hi!') : t('El chat está tranquilo. ¡Escribe el primer mensaje!', 'The chat is quiet. Write the first message!'), lista);
		todo.forEach(function(m) {
			var oficial = m.message_type == 'system', mia = m.sender_id == yo().id;
			var d = crear('div', 'm' + (oficial ? ' aviso' : mia ? ' mia' : '') + (m.clave && !m.listo ? (m.fallo ? ' fallo' : ' yendo') : ''), null, lista);
			if (!oficial) cara(m.sender_id, d);
			var g = crear('div', 'globo', null, d), q = crear('div', 'de', null, g);
			crear('b', '', oficial ? m.kind == 'update' ? t('Actualización', 'Update') : t('Aviso', 'Notice') : mia ? t('Tú', 'You') : Amigos.nombre(m.sender_id) || m.sender_name || t('Jugador', 'Player'), q);
			crear('time', '', m.fallo ? t('Tocar para reenviar', 'Tap to resend') : hora(m.created_at), q);
			crear('div', 'que', m.body, g);
			if (m.fallo) d.onclick = function() { firma = ''; mandar(m); pintar(null); };
		});
		if (abajo) lista.scrollTop = lista.scrollHeight;
	}
	function pintarAmigos() {
		var l = Amigos.todos().map(function(e) { return { id: e.id, nombre: Amigos.nombre(e.id), b: buzon.filter(function(b) { return b.sender_id == e.id; })[0] }; });
		l.sort(function(a, b) { return (b.b ? Date.parse(b.b.created_at) : 0) - (a.b ? Date.parse(a.b.created_at) : 0) || String(a.nombre).localeCompare(b.nombre); });
		var f = l.map(function(e) { return e.id + (e.b ? e.b.id : '') + (Amigos.foto(e.id) ? '*' : ''); }).join();
		if (f && f == firma) return;
		firma = f;
		lista.textContent = '';
		if (!l.length) crear('div', 'nada', t('Aquí aparecen tus amigos para hablar en privado. Invítalos desde la barra de amigos.', 'Your friends appear here for private messages. Invite them from the friends bar.'), lista);
		l.forEach(function(e) {
			var b = crear('button', 'amigo', null, lista);
			b.type = 'button';
			cara(e.id, b);
			var s = crear('span', '', e.nombre, b);
			if (e.b) { crear('small', '', e.b.body, s); crear('i', '', e.b.unread_count > 99 ? '99' : e.b.unread_count, b); }
			b.onclick = function() { sonar(); ver('amigos', { id: e.id, nombre: e.nombre }); };
		});
	}
	function contar() { sinLeer = buzon.reduce(function(n, b) { return n + (b.unread_count | 0); }, 0); pintarGlobos(); }
	/** Mensajes privados sin leer: en la pestana y sobre el boton de la barra. **/
	function pintarGlobos() {
		if (window.EANDA_CHAT) window.EANDA_CHAT(sinLeer);
		var b = raiz && raiz.querySelector('[data-v=amigos]');
		if (!b) return;
		var i = b.querySelector('i');
		if (i) i.remove();
		if (sinLeer) crear('i', '', sinLeer > 99 ? '99' : sinLeer, b);
	}
	/** Con la ventana cerrada solo se cuentan los privados, junto con las solicitudes de amigos. **/
	async function revisar() {
		if (raiz || !Nube.activa()) return;
		var r = await Nube.rpc('eanda_chat_unread');
		if (r.ok && r.datos && !raiz) { sinLeer = r.datos.friends | 0; pintarGlobos(); }
	}
	return { abrir: abrir, cerrar: cerrar, revisar: revisar, abierto: function() { return !!raiz; } };
})();
