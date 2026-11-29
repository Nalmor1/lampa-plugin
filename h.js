/*
 * Lampa plugin: Пропуск заставки и рекапа (v0.2)
 * Данные: TheIntroDB (https://theintrodb.org), поиск по TMDB-ID + сезон + серия.
 *
 * Плагин получает таймкоды и передаёт их в Lampa (поле segments).
 * Кнопку и сам пропуск делает плеер: встроенный плеер Lampa или Just+ Player.
 * Другие внешние плееры эти таймкоды от Lampa не получают.
 */
(function () {
    'use strict';

    if (window.skipintro_plugin) return;
    window.skipintro_plugin = true;

    var API = ['https://api.theintrodb.org/v4/media', 'https://api.theintrodb.org/v3/media'];
    var WAIT = 6000;   // сколько максимум задерживаем запуск ради таймкодов
    var AHEAD = 5;     // на сколько следующих серий грузим таймкоды заранее
    var cache = {};
    var playId = 0;

    // ---------- утилиты ----------

    function opt(name, def) {
        var v = Lampa.Storage.get(name, def);
        if (v === 'true') return true;
        if (v === 'false') return false;
        return v;
    }

    function say(text) {
        if (opt('skipintro_debug', true)) Lampa.Noty.show(text);
        console.log('SkipIntro', text);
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

    function request(query, ok, fail, n) {
        n = n || 0;
        if (cache[query]) return ok(cache[query]);
        var net = new Lampa.Reguest();
        net.timeout(5000);
        net.silent(API[n] + query, function (json) {
            cache[query] = normalize(json);
            ok(cache[query]);
        }, function (xhr) {
            var status = xhr && xhr.status;
            if (status !== 404 && n + 1 < API.length) request(query, ok, fail, n + 1);
            else fail(status);
        });
    }

    // ---------- серия ----------

    function makeQuery(card, el, isCurrent) {
        var isTv = !!(card.name || card.number_of_seasons || card.first_air_date);
        var query = '?tmdb_id=' + card.id;
        // Фильм в плейлисте - это другие файлы того же фильма, их не трогаем
        if (!isTv) return isCurrent ? query : null;

        var season = el.season || el.season_number;
        var episode = el.episode || el.episode_number;
        if (!season || !episode) {
            var url = typeof el.url === 'string' ? el.url : '';
            var p = parseSE(el.title) || parseSE(el.path) || parseSE(url) || parseSE(el.name);
            if (p) { season = season || p.season; episode = episode || p.episode; }
        }
        if (!season || !episode) return null;
        return query + '&season=' + season + '&episode=' + episode;
    }

    // Формат встроенных сегментов Lampa (секунды)
    function apply(el, segs) {
        if (!segs.length) return;
        if (el.segments && el.segments.skip && el.segments.skip.length) return; // уже есть от источника
        var result = {}, key;
        for (key in (el.segments || {})) result[key] = el.segments[key];
        result.skip = segs.map(function (s) { return { start: s.start, end: s.end, name: s.name }; });
        el.segments = result;
    }

    // Текущая серия плюс несколько следующих из плейлиста
    function targets(el) {
        var list = el.playlist;
        if (!list || !list.length) {
            try { list = Lampa.PlayerPlaylist.get(); } catch (e) { list = []; }
        }
        var index = -1, i;
        for (i = 0; i < list.length; i++) {
            if (list[i] === el || (el.url && list[i].url === el.url)) { index = i; break; }
        }
        var out = [el];
        if (index >= 0) {
            for (i = index; i < list.length && i <= index + AHEAD; i++) {
                if (list[i] !== el) out.push(list[i]);
            }
        }
        return out;
    }

    function externalWarning(el) {
        if (!Lampa.Platform || !Lampa.Platform.is('android')) return '';
        var inner = el.launch_player === 'lampa' || el.launch_player === 'inner';
        var field = el.torrent_hash ? 'player_torrent' : 'player';
        if (!inner && Lampa.Storage.field(field) === 'android') {
            return ' | Включён внешний плеер: пропуск сработает только в Just+ Player или во встроенном плеере Lampa';
        }
        return '';
    }

    // Загружает таймкоды и вызывает done(), когда можно запускать плеер
    function prepare(el, done) {
        var card = getCard(el);
        if (!card || !card.id) { say('Заставка: не удалось определить фильм или сериал'); return done(); }
        if (card.source && card.source !== 'tmdb' && card.source !== 'cub') {
            say('Заставка: источник «' + card.source + '» не поддерживается (нужен TMDB)');
            return done();
        }

        // Кнопка или авто - это штатная настройка плеера Lampa
        Lampa.Storage.set('player_segments_skip', opt('skipintro_mode', 'button') === 'auto' ? 'auto' : 'user');

        var finished = false, left = 0, message = '', timer;

        function finish() {
            if (finished) return;
            finished = true;
            clearTimeout(timer);
            say((message || 'Заставка: сервер таймкодов не успел ответить') + externalWarning(el));
            done();
        }

        var jobs = [];
        targets(el).forEach(function (item, i) {
            var query = makeQuery(card, item, i === 0);
            if (query) jobs.push({ item: item, query: query, current: i === 0 });
            else if (i === 0) message = 'Заставка: не удалось определить сезон и серию';
        });

        left = jobs.length;
        if (!left) return finish();
        timer = setTimeout(finish, WAIT);

        jobs.forEach(function (job) {
            function next() { if (--left === 0) finish(); }

            request(job.query, function (segs) {
                apply(job.item, segs);
                if (job.current) {
                    message = segs.length
                        ? 'Заставка: ' + segs.map(function (s) { return s.name + ' ' + fmt(s.start) + '-' + fmt(s.end); }).join(', ')
                        : 'Заставка: данных по этой серии нет';
                }
                next();
            }, function (status) {
                if (job.current) {
                    if (status === 404) message = 'Заставка: данных по этой серии нет';
                    else if (!status) message = 'Заставка: нет связи с api.theintrodb.org';
                    else message = 'Заставка: ошибка API ' + status;
                }
                next();
            });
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
                description: 'Кнопка: штатная кнопка плеера, нажать OK. Автоматически: без нажатия.'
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
        addSettings();

        var origPlay = Lampa.Player.play;
        Lampa.Player.play = function (el) {
            var self = this, args = arguments, id = ++playId;
            var launched = false;

            function launch() {
                if (launched || id !== playId) return;
                launched = true;
                origPlay.apply(self, args);
            }

            if (!el || el.iptv || opt('skipintro_mode', 'button') === 'off') return launch();

            try { prepare(el, launch); }
            catch (e) { say('Заставка: ошибка ' + e.message); launch(); }
        };

        say('Пропуск заставки v0.2 загружен');
    }

    if (window.appready) start();
    else Lampa.Listener.follow('app', function (e) { if (e.type === 'ready') start(); });
})();
