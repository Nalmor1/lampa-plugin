(function () {
    'use strict';

    // Защита от повторного запуска: второй экземпляр не создаёт новых наблюдателей и стилей
    if (window.__hhbLoaded) return;
    window.__hhbLoaded = true;

    // Тихий вывод ошибок в консоль вместо пустых catch
    function log(err) {
        if (window.console && console.warn) console.warn('[hide_history_bar]', err);
    }

    // Ограниченное ожидание: проверяем раз в 200 мс, максимум 150 раз (около 30 секунд) — на медленных приставках Lampa грузится дольше
    // name нужен только для сообщения в консоли, если дождаться не удалось
    function waitFor(check, done, name) {
        var tries = 0;
        (function step() {
            if (check()) return done();
            if (++tries >= 150) {
                log('не дождались: ' + (name || 'условие'));
                return;
            }
            setTimeout(step, 200);
        })();
    }

    // Текст полосы, которую нужно скрыть (можно добавить другие варианты)
    var TEXTS = ['нет истории просмотра'];
    var CLASS = 'hhb-invisible';

    // ===== Скрытие лишних кнопок на экране фильма =====
    // Кнопки с такой точной надписью скрываются (кроме Торренты и Избранное)
    var HIDE_BUTTON_TEXTS = ['смотреть', 'подписаться'];
    // Кнопки с такими классами скрываются (три точки, колокольчик, онлайн)
    var HIDE_BUTTON_CLASSES = ['button--options', 'button--subscribe', 'view--online'];
    // Эти кнопки не трогаются никогда
    var KEEP_BUTTON_CLASSES = ['view--torrent', 'button--book'];
    var BUTTONS_BOX = '.full-start__buttons, .full-start-new__buttons';

    // ===== Кнопки верхней панели =====
    // open--broadcast — значок «Открыть карточку на другом устройстве» (появляется на экране фильма)
    // black-friday__button — молния в верхней панели (и её вариант --animation)
    // open--profile — значок человечка (окно аккаунта CUB / выбор профиля)
    var HIDE_HEAD_CLASSES = ['open--broadcast', 'black-friday__button', 'black-friday__button--animation', 'open--profile'];

    // ===== Вкладка «AI-ассистент» в поиске =====
    // Скрывается только элемент, у которого весь текст — «AI-ассистент»
    var HIDE_TAB_REGEX = /^ai[\s\-\u2013\u2014]*асс?истент$/i;

    // Всегда показывать надписи у кнопок («Торренты», «Избранное»), а не только при наведении
    var SHOW_LABELS = true;

    // Боковые панели и окна (настройки, избранное, фильтр, «О приложении», окно аккаунта) — чёрные, а не серые
    var BLACK_PANELS = true;

    // Прятать колесо загрузки в центре экрана (при переходе по вкладкам и разделам)
    var HIDE_LOADER = true;

    // В списке торрентов у раздачи может быть до 40 плашек озвучек, из-за этого ТВ подтормаживает.
    // Показываем только первые MAX_AUDIO_TAGS озвучек, остальные не рисуются (качество, разрешение, 5.1 и субтитры остаются).
    // CSS считает плашки по порядку в строке, а перед озвучками обычно идут LEADING_TAGS плашки
    // (качество, разрешение, 5.1), поэтому они учтены в расчёте
    var LIMIT_AUDIO_TAGS = true;
    var MAX_AUDIO_TAGS = 8;
    var LEADING_TAGS = 3;

    // Все правила стилей — одним блоком
    var css = '.' + CLASS;
    for (var q = 0; q < HIDE_HEAD_CLASSES.length; q++) css += ',.head .' + HIDE_HEAD_CLASSES[q];
    css += ' { display: none !important; }';
    if (SHOW_LABELS) {
        css += '.full-start__buttons .full-start__button span,' +
               '.full-start-new__buttons .full-start__button span {' +
               ' display: inline !important; opacity: 1 !important;' +
               ' visibility: visible !important; max-width: none !important;' +
               ' width: auto !important; }';
    }
    if (BLACK_PANELS) {
        // Контейнеры окон: настройки, выбор (selectbox), модальные окна, уведомления
        css += 'body .settings__content, body .selectbox__content, body .selectbox__body,' +
               ' body .selectbox__scroll, body .modal__content, body .notice__content {' +
               ' background: #000 !important; }' +
               'body .settings__head {' +
               ' background: transparent !important; }';
    }
    if (HIDE_LOADER) {
        css += '.activity__loader { display: none !important; }';
    }
    if (LIMIT_AUDIO_TAGS) {
        css += '.torrent-item__ffprobe > .m-audio:nth-child(n+' + (LEADING_TAGS + MAX_AUDIO_TAGS + 1) + ')' +
               ' { display: none !important; }';
    }
    var style = document.createElement('style');
    style.textContent = css;
    document.head.appendChild(style);

    // Заставляет Lampa заново собрать элементы для курсора,
    // чтобы он не "залипал" на скрытой полосе.
    // Делает это, только если скрытый элемент успел попасть в список пульта,
    // и не больше одного раза на пачку изменений.
    var refreshPlanned = false;

    function pultSeesHidden() {
        var list = window.Navigator && window.Navigator._collection;
        if (!list) return true; // список недоступен: обновляем, как раньше
        for (var i = 0; i < list.length; i++) {
            if (list[i].classList && list[i].classList.contains(CLASS)) return true;
        }
        return false;
    }

    function refreshController() {
        if (refreshPlanned) return;
        refreshPlanned = true;
        setTimeout(function () {
            refreshPlanned = false;
            try {
                if (window.Lampa && Lampa.Controller && pultSeesHidden()) {
                    var current = Lampa.Controller.enabled && Lampa.Controller.enabled();
                    if (current && current.name) Lampa.Controller.toggle(current.name);
                }
            } catch (e) { log(e); }
        }, 0);
    }

    function matchesText(text) {
        if (!text || text.length > 60) return false;
        for (var j = 0; j < TEXTS.length; j++) {
            if (text.indexOf(TEXTS[j]) !== -1) return true;
        }
        return false;
    }

    // Кнопка верхней панели из списка на скрытие (сначала дешёвая проверка по классу)
    function isHeadTarget(el) {
        var cls = el.className;
        if (typeof cls !== 'string') return false;
        var hit = cls.indexOf('black-friday') !== -1;
        for (var h = 0; !hit && h < HIDE_HEAD_CLASSES.length; h++) {
            if (el.classList.contains(HIDE_HEAD_CLASSES[h])) hit = true;
        }
        return hit && !!el.closest && !!el.closest('.head');
    }

    function shouldHideTab(text) {
        return HIDE_TAB_REGEX.test(text);
    }

    // text — уже приведённый к нижнему регистру текст элемента
    function shouldHideButton(el, text) {
        if (!el.closest || !el.closest(BUTTONS_BOX)) return false;
        var c;
        for (c = 0; c < KEEP_BUTTON_CLASSES.length; c++) {
            if (el.classList.contains(KEEP_BUTTON_CLASSES[c])) return false;
        }
        if (text.indexOf('торрент') !== -1 || String(el.className).toLowerCase().indexOf('torrent') !== -1) return false;
        for (c = 0; c < HIDE_BUTTON_CLASSES.length; c++) {
            if (el.classList.contains(HIDE_BUTTON_CLASSES[c])) return true;
        }
        for (var k = 0; k < HIDE_BUTTON_TEXTS.length; k++) {
            if (text === HIDE_BUTTON_TEXTS[k]) return true;
        }
        return false;
    }

    function hideEl(el) {
        el.classList.remove('selector', 'focus', 'hover'); // курсор её больше не касается
        el.classList.add(CLASS);                           // и она не занимает место
        return true;
    }

    function checkEl(el) {
        var cl = el.classList;
        if (!cl) return false;
        if (cl.contains(CLASS)) {
            // уже скрыта; если Lampa вернула ей selector — снова убираем, чтобы курсор не залипал
            if (cl.contains('selector')) { cl.remove('selector', 'focus', 'hover'); return true; }
            return false;
        }
        if (isHeadTarget(el)) return hideEl(el);
        if (!cl.contains('selector')) return false;
        // карточки фильмов и раздачи: их много, скрывать их не нужно, текст не читаем
        if (cl.contains('card') || cl.contains('torrent-item') ||
            cl.contains('torrent-serial') || cl.contains('torrent-file')) return false;
        // текст читаем один раз и используем во всех проверках
        var text = (el.textContent || '').replace(/\s+/g, ' ').trim().toLowerCase();
        if (matchesText(text) || shouldHideButton(el, text) || shouldHideTab(text)) return hideEl(el);
        return false;
    }

    // Номер текущей пачки изменений. К моменту вызова наблюдателя DOM уже собран целиком,
    // поэтому родитель и его потомки, попавшие в одну пачку, раньше обходились по нескольку раз.
    // Теперь каждый узел за пачку проверяется (и читается его текст) только один раз.
    var batch = 0;

    function scanTree(root) {
        if (!root || root.nodeType !== 1) return false;
        var hidden = false;
        if (root._hhbB !== batch) {
            root._hhbB = batch;
            hidden = checkEl(root);
        }
        // у узла без дочерних элементов искать внутри нечего
        if (!root.firstElementChild) return hidden;
        var nodes = root.querySelectorAll('.selector, .head__action');
        for (var i = 0; i < nodes.length; i++) {
            var n = nodes[i];
            if (n._hhbB === batch) continue;
            n._hhbB = batch;
            if (checkEl(n)) hidden = true;
        }
        return hidden;
    }

    // Вызов вне наблюдателя всегда начинает новую пачку
    function checkTree(root) {
        batch++;
        return scanTree(root);
    }

    // ===== Заголовок «Главная - CUB» / «Главная - TMDB» → «Главная» =====
    // Убирает « - CUB» и « - TMDB» (и с тире «–», «—») в конце заголовка в верхней панели
    var TITLE_REGEX = /\s*[-\u2013\u2014]\s*(?:CUB|TMDB)\s*$/i;

    function fixHeadTitle() {
        var titles = document.querySelectorAll('.head__title');
        for (var i = 0; i < titles.length; i++) {
            var el = titles[i];
            if (!TITLE_REGEX.test(el.textContent || '')) continue;
            var walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, null, false);
            var node;
            while ((node = walker.nextNode())) {
                if (TITLE_REGEX.test(node.nodeValue)) {
                    node.nodeValue = node.nodeValue.replace(TITLE_REGEX, '');
                }
            }
            // запасной вариант: текст разбит на несколько узлов
            if (TITLE_REGEX.test(el.textContent || '') && !el.children.length) {
                el.textContent = el.textContent.replace(TITLE_REGEX, '');
            }
        }
    }

    // Колбэк MutationObserver срабатывает ДО отрисовки кадра,
    // поэтому лишнее скрывается мгновенно и не успевает мелькнуть.
    // Изменения собираем за весь пакет и каждый элемент проверяем один раз.
    var observer = new MutationObserver(function (mutations) {
        var sels = [];
        try {
            batch++;
            var hidden = false;
            var roots = [], lastT = null;
            for (var i = 0; i < mutations.length; i++) {
                var m = mutations[i];
                for (var k = 0; k < m.addedNodes.length; k++) {
                    if (m.addedNodes[k].nodeType === 1) roots.push(m.addedNodes[k]);
                }
                // текст мог появиться внутри уже существующего элемента
                var t = m.target && (m.target.nodeType === 1 ? m.target : m.target.parentElement);
                // подряд идущие записи часто относятся к одному элементу: closest() считаем один раз
                if (t === lastT) continue;
                lastT = t;
                var s = t && t.closest ? t.closest('.selector') : null;
                if (s && !s._hhbQ) { s._hhbQ = true; sels.push(s); }
            }
            var r;
            for (r = 0; r < roots.length; r++) {
                if (scanTree(roots[r])) hidden = true;
            }
            for (r = 0; r < sels.length; r++) {
                var sel = sels[r];
                if (sel._hhbB === batch) continue; // уже проверен в этой пачке вместе с родителем
                sel._hhbB = batch;
                if (checkEl(sel)) hidden = true;
            }
            if (hidden) refreshController();
        } catch (err) {
            log(err);
        } finally {
            // флаги сбрасываем всегда: после ошибки элементы не должны навсегда выпасть из проверки
            for (var f = 0; f < sels.length; f++) sels[f]._hhbQ = false;
        }
    });

    // Верхняя панель: следим за сменой классов (например, добавилась анимация или вернулся selector).
    // Только она, а не весь экран, чтобы не реагировать на каждое движение курсора.
    var headObserver = new MutationObserver(function (mutations) {
        try {
            var hidden = false;
            for (var i = 0; i < mutations.length; i++) {
                var tg = mutations[i].target;
                if (tg && tg.nodeType === 1 && tg.classList && tg.classList.contains('head__action') && checkEl(tg)) hidden = true;
            }
            if (hidden) refreshController();
        } catch (err) { log(err); }
    });
    // В верхней панели следим только за заголовком и значками.
    // Часы и индикаторы сети не трогаем.
    var titleObserver = new MutationObserver(function () {
        try { fixHeadTitle(); } catch (e) { log(e); }
    });

    function watchHead() {
        var title = document.querySelector('.head__title');
        if (title) titleObserver.observe(title, { childList: true, characterData: true, subtree: true });

        var actions = document.querySelector('.head__actions') || document.querySelector('.head');
        if (!actions) return;
        watch(actions);
        headObserver.observe(actions, { subtree: true, attributes: true, attributeFilter: ['class'] });
    }

    // ===== Следим только там, где есть что скрывать =====
    // За всем экраном не следим: из-за этого тяжелее ходить по карточкам.

    // Встроенные разделы Lampa, где скрывать нечего (все, кроме торрентов).
    // «full» (карточка фильма) обрабатывается отдельно: только блок с кнопками.
    var SKIP_SCREENS = ['main', 'full', 'category', 'category_full', 'actor', 'favorite',
        'mytorrents', 'relise', 'nocomponent', 'timetable', 'subscribes', 'company', 'feed',
        'bookmarks', 'episodes', 'myperson', 'ai_facts', 'ai_recommendations', 'discuss',
        'recomend', 'watch_history', 'friend'];

    function watch(el) {
        // 'create' и 'start' приходят для одного экрана, а при возврате назад 'start' повторяется:
        // наблюдатель на элементе уже стоит и сам ловит всё новое, повторный обход не нужен
        if (!el || el._hhbW) return;
        el._hhbW = true;
        observer.observe(el, { childList: true, subtree: true });
        if (checkTree(el)) refreshController();
    }

    // Торренты и экраны других плагинов
    function watchScreen(component, object) {
        if (SKIP_SCREENS.indexOf(component) !== -1) return;
        if (object && object.activity) watch(object.activity.render(true));
    }

    function followScreens() {
        if (!window.Lampa || !Lampa.Listener) return;

        Lampa.Listener.follow('activity', function (e) {
            if (e.type === 'create' || e.type === 'start') watchScreen(e.component, e.object);
        });

        // кнопки на экране фильма (в том числе добавленные позже)
        Lampa.Listener.follow('full', function (e) {
            if (e.type === 'build' && e.name === 'start' && e.item) {
                watch(e.item.render(true));
            }
        });

        // вкладки в поиске
        if (Lampa.Search && Lampa.Search.listener) {
            Lampa.Search.listener.follow('open', function () {
                watch(Lampa.Search.render(true));
            });
        }
    }

    // ===== Рамка пульта не встаёт на пустую строку истории =====
    // Прячем её до того, как Lampa соберёт список для пульта, иначе рамка сначала
    // встаёт на эту строку и только потом переезжает на первую раздачу
    function hideHistoryBeforeFocus() {
        if (!window.Lampa || !Lampa.Controller || !Lampa.Controller.collectionSet) return;
        var collectionSet = Lampa.Controller.collectionSet;

        Lampa.Controller.collectionSet = function (html) {
            try {
                var root = html && html.jquery ? html[0] : html;
                var line = root && root.querySelector && root.querySelector('.watched-history.selector');
                if (line && matchesText((line.textContent || '').replace(/\s+/g, ' ').trim().toLowerCase())) hideEl(line);
            } catch (e) { log(e); }
            return collectionSet.apply(this, arguments);
        };
    }

    function start() {
        hideHistoryBeforeFocus();
        if (checkTree(document.body)) refreshController();
        fixHeadTitle();
        watchHead();
        followScreens();

        // экран, который открылся раньше, чем запустился плагин
        var opened = document.querySelectorAll('.full-start, .full-start-new');
        for (var i = 0; i < opened.length; i++) watch(opened[i]);
        try {
            var now = window.Lampa && Lampa.Activity && Lampa.Activity.active();
            if (now) watchScreen(now.component, now);
        } catch (e) { log(e); }
    }

    // ===== Блоки «Метаданные», «Настроения» и «Комментарии» на экране фильма, а также меню ИИ-ассистента =====
    // Отключаем сами запросы этих данных: Lampa их не загружает и блоки не создаёт.
    // Ждём настройки Lampa не дольше ~30 секунд, потом перестаём проверять.
    waitFor(function () {
        return window.lampa_settings && window.lampa_settings.disable_features;
    }, function () {
        window.lampa_settings.disable_features.metadata = true;
        window.lampa_settings.disable_features.discuss = true;
        window.lampa_settings.disable_features.ai = true; // ИИ-ассистент: пункты «Рекомендации» и «Факты» в меню карточки
    }, 'lampa_settings.disable_features');

    // ===== Пульт: с «Торрентов» вниз сразу на «Жанр» =====
    // Lampa даёт выбрать текст описания, но никак его не подсвечивает.
    // Убираем описание из пути пульта, если ниже есть что выбрать.
    waitFor(function () {
        return window.Lampa && Lampa.Listener;
    }, function () {
        Lampa.Listener.follow('full', function (e) {
            if (e.type !== 'build' || e.name !== 'description' || !e.item) return;
            var box = e.item.render(true);
            var text = box && box.querySelector('.full-descr__text');
            if (text && box.querySelectorAll('.selector').length > 1) text.classList.remove('selector');
        });
    }, 'Lampa.Listener');

    if (window.appready) start();
    else if (window.Lampa && Lampa.Listener) {
        Lampa.Listener.follow('app', function (e) {
            if (e.type === 'ready') start();
        });
    }
})();

// ===== Open Matte: такие раздачи поднимаются в начало списка торрентов =====
(function () {
    'use strict';

    if (window.openmatte_plugin) return;
    window.openmatte_plugin = true;

    // Тихий вывод ошибок в консоль вместо пустого catch
    function log(err) {
        if (window.console && console.warn) console.warn('[open_matte]', err);
    }

    // ===== Предзагрузка списка раздач =====
    // Когда карточка фильма открыта дольше секунды, плагин заранее просит у парсера список раздач,
    // чтобы после нажатия на «Торренты» он открылся быстрее. false — выключить предзагрузку целиком.
    var PREFETCH = true;
    var PREFETCH_DELAY = 1000;   // карточка должна быть открыта дольше (мс), иначе запрос не уходит
    var PREFETCH_TTL = 120000;   // сколько хранить ответ (мс): 2 минуты
    var PREFETCH_MAX = 2;        // сколько ответов держать в запасе
    var PREFETCH_FAILS = 3;      // столько неудач подряд — предзагрузка замолкает...
    var PREFETCH_PAUSE = 300000; // ...на 5 минут

    var MATTE = /open[\s._\-]*mat{1,2}e(?![a-z])|без\s+(?:чёрных\s+|черных\s+)?полос/i;

    function isMatte(item) {
        return MATTE.test(item.Title || '');
    }

    // Lampa строит список торрентов через Results.filter, поэтому порядок
    // меняется здесь, ещё до отрисовки списка и установки рамки
    function patchList(list) {
        if (!Array.isArray(list)) return list;

        Object.defineProperty(list, 'filter', {
            configurable: true,
            writable: true,
            value: function (callback, context) {
                var found = Array.prototype.filter.call(this, callback, context);
                var matte = [];
                var other = [];

                found.forEach(function (item) {
                    (isMatte(item) ? matte : other).push(item);
                });

                return matte.concat(other);
            }
        });

        return list;
    }

    // Lampa при сортировке заменяет массив новым, поэтому следим за заменой
    function patchData(data) {
        if (!data || !Array.isArray(data.Results)) return;

        var list = patchList(data.Results);

        Object.defineProperty(data, 'Results', {
            configurable: true,
            enumerable: true,
            get: function () {
                return list;
            },
            set: function (value) {
                list = patchList(value);
            }
        });
    }

    function start() {
        var get = Lampa.Parser.get;
        var clear = Lampa.Parser.clear;

        var cache = {};       // ключ запроса → { json, time }
        var order = [];       // ключи в порядке добавления
        var inflight = null;  // идущая предзагрузка (одна за раз)
        var failures = 0;
        var pausedUntil = 0;
        var timer = null;

        // Обычный запрос парсера: как раньше, только с подъёмом Open Matte
        function realGet(self, params, oncomplete, onerror) {
            return get.call(self, params, function (data) {
                try {
                    patchData(data);
                } catch (e) { log(e); }

                if (oncomplete) oncomplete(data);
            }, onerror);
        }

        // Одинаковый ключ у предзагрузки и у настоящего запроса; поиск, уточнения и сезоны не трогаем
        function keyOf(params) {
            if (!params || params.from_search || params.clarification || params.global || params.other) return null;
            var m = params.movie;
            if (!m || !m.id || !params.search) return null;
            return m.id + '|' + (m.original_name ? 'tv' : 'movie') + '|' + params.search;
        }

        function drop(key) {
            delete cache[key];
            var i = order.indexOf(key);
            if (i !== -1) order.splice(i, 1);
        }

        function fresh(key) {
            var c = cache[key];
            if (!c) return null;
            if (Date.now() - c.time > PREFETCH_TTL) {
                drop(key);
                return null;
            }
            return c;
        }

        function store(key, data) {
            drop(key);
            cache[key] = { json: JSON.stringify(data), time: Date.now() };
            order.push(key);
            while (order.length > PREFETCH_MAX) delete cache[order.shift()];
        }

        // Каждому получателю отдаём свою копию: Lampa меняет и пересортировывает полученный список
        function deliver(key, json, oncomplete) {
            var data;
            try {
                data = JSON.parse(json);
            } catch (e) {
                log(e);
                drop(key);
                return false;
            }
            try {
                patchData(data);
            } catch (e2) { log(e2); }

            if (oncomplete) oncomplete(data);
            return true;
        }

        function timeoutMs() {
            var s = 0;
            try {
                s = Number(Lampa.Storage.field('parse_timeout'));
            } catch (e) { log(e); }
            return (s > 0 ? s : 15) * 1000 + 2000;
        }

        // Тот, кто ждал предзагрузку: берёт готовое, а при любой неудаче делает обычный запрос
        function release(w, key, ok) {
            if (w.done) return;
            w.done = true;

            var hit = ok ? fresh(key) : null;
            if (hit && deliver(key, hit.json, w.oncomplete)) return;

            realGet(w.self, w.params, w.oncomplete, w.onerror);
        }

        function finish(mine, ok, data) {
            if (inflight !== mine) return; // уже сброшена (очистка парсера или таймаут)
            inflight = null;

            if (ok) {
                failures = 0;
                try {
                    store(mine.key, data);
                } catch (e) {
                    log(e);
                    ok = false;
                }
            } else if (++failures >= PREFETCH_FAILS) {
                failures = 0;
                pausedUntil = Date.now() + PREFETCH_PAUSE;
            }

            for (var i = 0; i < mine.waiters.length; i++) {
                try {
                    release(mine.waiters[i], mine.key, ok);
                } catch (e2) { log(e2); }
            }
        }

        function startPrefetch(card) {
            if (!PREFETCH || inflight || Date.now() < pausedUntil) return;
            if (!card || !card.id || card.adult) return;
            if (!window.lampa_settings || !window.lampa_settings.torrents_use) return;

            var St = Lampa.Storage;
            if (!St || !St.field || !St.field('parser_use')) return;

            var type = St.field('parser_torrent_type');
            if (type !== 'jackett' && type !== 'prowlarr') return;

            // Запрос собираем так же, как кнопка «Торренты» в Lampa
            var year = ((card.first_air_date || card.release_date || '0000') + '').slice(0, 4);
            var names = {
                df: card.original_title,
                df_year: card.original_title + ' ' + year,
                df_lg: card.original_title + ' ' + card.title,
                df_lg_year: card.original_title + ' ' + card.title + ' ' + year,
                lg: card.title,
                lg_year: card.title + ' ' + year,
                lg_df: card.title + ' ' + card.original_title,
                lg_df_year: card.title + ' ' + card.original_title + ' ' + year
            };
            var params = {
                url: '',
                component: 'torrents',
                search: names[St.field('parse_lang')] || card.original_title || card.title,
                search_one: card.title,
                search_two: card.original_title,
                movie: card,
                page: 1
            };

            var key = keyOf(params);
            if (!key || fresh(key)) return;

            var mine = { key: key, waiters: [], deadline: Date.now() + timeoutMs() };
            inflight = mine;

            // Если Lampa молча оборвала запрос, предзагрузка не должна зависнуть навсегда
            setTimeout(function () {
                if (inflight === mine) inflight = null;
            }, timeoutMs());

            try {
                get.call(Lampa.Parser, params, function (data) {
                    finish(mine, true, data);
                }, function () {
                    finish(mine, false);
                });
            } catch (e) {
                log(e);
                finish(mine, false);
            }
        }

        function cancelSchedule() {
            if (timer) {
                clearTimeout(timer);
                timer = null;
            }
        }

        function schedule(card) {
            cancelSchedule();
            timer = setTimeout(function () {
                timer = null;
                try {
                    startPrefetch(card);
                } catch (e) { log(e); }
            }, PREFETCH_DELAY);
        }

        Lampa.Parser.get = function (params, oncomplete, onerror) {
            var key = null;
            try {
                key = PREFETCH ? keyOf(params) : null;
            } catch (e) { log(e); }

            if (key) {
                var self = this;
                var hit = fresh(key);

                if (hit) {
                    // Отдаём не сразу, а как после сети: Lampa после вызова парсера ещё настраивает экран
                    setTimeout(function () {
                        if (!deliver(key, hit.json, oncomplete)) realGet(self, params, oncomplete, onerror);
                    }, 0);
                    return;
                }

                var cur = inflight;
                if (cur && cur.key === key) {
                    var w = { self: self, params: params, oncomplete: oncomplete, onerror: onerror, done: false };
                    cur.waiters.push(w);
                    // Если ответа не будет, ждём не дольше обычного таймаута парсера и делаем свой запрос
                    setTimeout(function () {
                        release(w, key, false);
                    }, Math.max(0, cur.deadline - Date.now()));
                    return;
                }
            }

            return realGet(this, params, oncomplete, onerror);
        };

        // Очистка парсера (выход с экрана торрентов) обрывает сеть, поэтому сбрасываем и предзагрузку
        if (typeof clear === 'function') {
            Lampa.Parser.clear = function () {
                try {
                    if (inflight) {
                        for (var i = 0; i < inflight.waiters.length; i++) inflight.waiters[i].done = true;
                        inflight = null;
                    }
                } catch (e) { log(e); }

                return clear.apply(this, arguments);
            };
        }

        if (PREFETCH && Lampa.Listener) {
            Lampa.Listener.follow('full', function (e) {
                if (e && e.type === 'complite' && e.data && e.data.movie) schedule(e.data.movie);
            });

            // Ушли с карточки на другой экран — запрос, который ещё не успел уйти, отменяем
            Lampa.Listener.follow('activity', function (e) {
                if (e && (e.type === 'create' || e.type === 'start') && e.component && e.component !== 'full') cancelSchedule();
            });
        }
    }

    // Ограниченное ожидание: раз в 200 мс, максимум 150 раз (около 30 секунд)
    var tries = 0;
    (function wait() {
        if (window.Lampa && Lampa.Parser && Lampa.Parser.get) return start();
        if (++tries >= 150) {
            log('не дождались: Lampa.Parser');
            return;
        }
        setTimeout(wait, 200);
    })();
})();
