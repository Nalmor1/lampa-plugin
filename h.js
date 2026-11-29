/*
 * Lampa plugin: Пропуск заставки и рекапа (v0.1)
 * Данные: TheIntroDB (https://theintrodb.org), поиск по TMDB-ID + сезон + серия.
 *
 * Установка: Настройки -> Расширения -> Добавить плагин -> ссылка на этот файл.
 * Настройки плагина: Настройки -> «Пропуск заставки».
 *
 * Управление: пока на экране кнопка «Пропустить», кнопка OK на пульте
 * (Enter на клавиатуре) пропускает сегмент. На телефоне - тап по кнопке.
 */
(function () {
    'use strict';

    if (window.skipintro_plugin) return;
    window.skipintro_plugin = true;

    var API = 'https://api.theintrodb.org/v3/media';
    var cache = {};
    var st = { run: 0, segs: [], timer: null, btn: null, cur: null, done: {}, src: '', miss: 0, warned: false };

    // ---------- утилиты ----------

    function opt(name, def) {
        var v = Lampa.Storage.get(name, def);
        if (v === 'true') return true;
        if (v === 'false') return false;
        return v;
    }

    function say(text) {
        if (opt('skipintro_debug', true)) Lampa.Noty.show(text);
    }

    function fmt(sec) {
        sec = Math.round(sec);
        var m = Math.floor(sec / 60), s = sec % 60;
        return m + ':' + (s < 10 ? '0' : '') + s;
    }

    function safeDecode(s) {
        try { return decodeURIComponent(s); } catch (e) { return s || ''; }
    }

    // Достаём сезон/серию из названия или пути файла
    function parseSE(text) {
        if (!text) return null;
        text = safeDecode(String(text));
        var m = /s(\d{1,2})[\s._-]*e(\d{1,3})/i.exec(text) || /(\d{1,2})x(\d{2,3})/i.exec(text);
        if (m) return { season: +m[1], episode: +m[2] };
        m = /(\d{1,2})\s*сезон[^\d]{0,12}(\d{1,3})\s*сери/i.exec(text);
        if (m) return { season: +m[1], episode: +m[2] };
        return null;
    }

    function getCard(el) {
        var act = (Lampa.Activity && Lampa.Activity.active && Lampa.Activity.active()) || {};
        return (el && (el.card || el.movie)) || act.movie || act.card || null;
    }

    function getVideo() {
        try {
            if (Lampa.PlayerVideo && Lampa.PlayerVideo.video) {
                var v = Lampa.PlayerVideo.video();
                if (v && typeof v.currentTime === 'number') return v;
            }
        } catch (e) {}
        return document.querySelector('.player video') || document.querySelector('video');
    }

    // ---------- данные ----------

    function normalize(json) {
        var d = (json && json.data) ? json.data : json;
        var out = [];
        if (!d) return out;

        var types = [];
        if (opt('skipintro_recap', true)) types.push({ key: 'recap', label: 'Пропустить рекап', name: 'Рекап' });
        types.push({ key: 'intro', label: 'Пропустить заставку', name: 'Заставка' });

        types.forEach(function (t) {
            var list = d[t.key];
            if (!list) return;
            if (!Array.isArray(list)) list = [list];
            list.forEach(function (it, i) {
                if (!it || it.end_ms == null) return;
                var s = it.start_ms == null ? 0 : it.start_ms / 1000;
                var e = it.end_ms / 1000;
                if (e - s < 3) return;
                out.push({ type: t.key, label: t.label, name: t.name, start: s, end: e, id: t.key + '_' + i });
            });
        });

        out.sort(function (a, b) { return a.start - b.start; });
        return out;
    }

    function load(url, ok, fail) {
        if (cache[url]) return ok(cache[url]);
        var net = new Lampa.Reguest();
        net.silent(url, function (json) {
            var segs = normalize(json);
            cache[url] = segs;
            ok(segs);
        }, function (xhr) {
            fail(xhr && xhr.status);
        }, false, { dataType: 'json', timeout: 10000 });
    }

    // ---------- кнопка ----------

    function addStyle() {
        if (document.getElementById('skipintro-style')) return;
        var css = document.createElement('style');
        css.id = 'skipintro-style';
        css.textContent =
            '.skipintro-btn{position:fixed;right:2.5em;bottom:9em;z-index:9999;padding:.7em 1.3em;' +
            'border-radius:.6em;background:rgba(0,0,0,.78);color:#fff;font-size:1.25em;' +
            'border:2px solid #fff;display:none}';
        document.head.appendChild(css);
    }

    function showBtn(seg) {
        if (!st.btn) {
            st.btn = $('<div class="skipintro-btn"></div>');
            st.btn.on('click', skipNow);
            $('body').append(st.btn);
        }
        st.btn.text(seg.label + '  (OK)').show();
    }

    function hideBtn() {
        if (st.btn) st.btn.hide();
    }

    function skipNow() {
        var v = getVideo(), s = st.cur;
        if (!v || !s) return;
        var target = s.end;
        if (v.duration && target > v.duration - 1) target = v.duration - 1;
        v.currentTime = target;
        st.done[s.id] = true;
        st.cur = null;
        hideBtn();
    }

    function onKey(e) {
        if (!st.cur || !st.btn || !st.btn.is(':visible')) return;
        if (e.keyCode === 13 || e.key === 'Enter') {
            e.preventDefault();
            e.stopPropagation();
            e.stopImmediatePropagation();
            skipNow();
        }
    }

    // ---------- цикл проверки ----------

    function reselect(src) {
        try {
            var list = Lampa.PlayerPlaylist.get();
            for (var i = 0; i < list.length; i++) {
                if (list[i] && list[i].url === src) {
                    onPlayStart(list[i]);
                    return true;
                }
            }
        } catch (e) {}
        return false;
    }

    function tick() {
        var v = getVideo();
        if (!v) {
            st.miss++;
            if (st.miss === 20 && !st.warned) {
                st.warned = true;
                say('Заставка: встроенный плеер не найден (внешний плеер не поддерживается)');
            }
            return;
        }
        st.miss = 0;

        var src = v.currentSrc || '';
        if (!st.src) st.src = src;
        else if (src && src !== st.src) {
            st.src = src;
            if (reselect(src)) return;
        }

        var t = v.currentTime || 0, seg = null, i;
        for (i = 0; i < st.segs.length; i++) {
            var s = st.segs[i];
            if (t >= s.start - 0.3 && t < s.end - 1) { seg = s; break; }
        }

        if (!seg) {
            st.cur = null;
            hideBtn();
            return;
        }

        if (opt('skipintro_mode', 'button') === 'auto') {
            if (!st.done[seg.id]) {
                st.cur = seg;
                skipNow();
                say(seg.name + ' пропущена');
            }
            return;
        }

        st.cur = seg;
        showBtn(seg);
    }

    function stop() {
        st.run++;
        if (st.timer) clearInterval(st.timer);
        st.timer = null;
        st.segs = [];
        st.cur = null;
        st.done = {};
        st.src = '';
        st.miss = 0;
        st.warned = false;
        hideBtn();
    }

    // ---------- запуск серии ----------

    function onPlayStart(el) {
        stop();
        if (opt('skipintro_mode', 'button') === 'off') return;
        var run = st.run;

        var card = getCard(el);
        if (!card || !card.id) { say('Заставка: не удалось определить фильм или сериал'); return; }
        if (card.source && card.source !== 'tmdb' && card.source !== 'cub') {
            say('Заставка: источник «' + card.source + '» не поддерживается (нужен TMDB)');
            return;
        }

        var isTv = !!(card.name || card.number_of_seasons || card.first_air_date);
        var url = API + '?tmdb_id=' + card.id;

        if (isTv) {
            var season = el && (el.season || el.season_number);
            var episode = el && (el.episode || el.episode_number);
            if (!season || !episode) {
                var p = parseSE(el && el.title) || parseSE(el && el.path) || parseSE(el && el.url) || parseSE(el && el.name);
                if (p) { season = season || p.season; episode = episode || p.episode; }
            }
            if (!season || !episode) { say('Заставка: не удалось определить сезон и серию'); return; }
            url += '&season=' + season + '&episode=' + episode;
        }

        load(url, function (segs) {
            if (run !== st.run) return;
            if (!segs.length) { say('Заставка: данных по этой серии нет'); return; }
            st.segs = segs;
            say(segs.map(function (s) { return s.name + ' ' + fmt(s.start) + '-' + fmt(s.end); }).join(', '));
            st.timer = setInterval(tick, 400);
        }, function (status) {
            if (run !== st.run) return;
            if (status === 404) say('Заставка: данных по этой серии нет');
            else if (!status) say('Заставка: нет связи с api.theintrodb.org (сеть или CORS)');
            else say('Заставка: ошибка API ' + status);
        });
    }

    // ---------- настройки ----------

    function addSettings() {
        if (!Lampa.SettingsApi) return;

        Lampa.SettingsApi.addComponent({
            component: 'skipintro',
            name: 'Пропуск заставки',
            icon: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M5 5l9 7-9 7V5z" fill="currentColor"/><rect x="16" y="5" width="3" height="14" fill="currentColor"/></svg>'
        });

        Lampa.SettingsApi.addParam({
            component: 'skipintro',
            param: {
                name: 'skipintro_mode',
                type: 'select',
                values: { button: 'Кнопка', auto: 'Автоматически', off: 'Выключено' },
                default: 'button'
            },
            field: {
                name: 'Режим',
                description: 'Кнопка: пропуск по OK на пульте. Автоматически: без нажатия.'
            }
        });

        Lampa.SettingsApi.addParam({
            component: 'skipintro',
            param: { name: 'skipintro_recap', type: 'trigger', default: true },
            field: { name: 'Пропускать рекап', description: '«Ранее в сериале» в начале серии' }
        });

        Lampa.SettingsApi.addParam({
            component: 'skipintro',
            param: { name: 'skipintro_debug', type: 'trigger', default: true },
            field: { name: 'Диагностика', description: 'Показывать сообщения при запуске серии (для проверки)' }
        });
    }

    function start() {
        addStyle();
        addSettings();

        var origPlay = Lampa.Player.play;
        Lampa.Player.play = function (el) {
            try { onPlayStart(el); } catch (e) { say('Заставка: ошибка ' + e.message); }
            return origPlay.apply(this, arguments);
        };

        try { Lampa.Player.listener.follow('destroy', stop); } catch (e) {}
        document.addEventListener('keydown', onKey, true);
    }

    if (window.appready) start();
    else Lampa.Listener.follow('app', function (e) { if (e.type === 'ready') start(); });
})();
