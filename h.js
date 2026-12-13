(function () {
    'use strict';

    if (window.openmatte_plugin) return;
    window.openmatte_plugin = true;

    var MATTE = /open[\s._\-]*mat{1,2}e\b|без\s+(?:чёрных\s+|черных\s+)?полос/i;

    // первая раздача в списке: рамка рисуется на ней сразу
    var first = null;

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

                var result = matte.concat(other);
                first = result[0] || null;

                return result;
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
        Lampa.Listener.follow('torrent', function (e) {
            if (e.type === 'render' && e.element === first && Lampa.Platform.screen('tv')) {
                e.item.addClass('focus');
            }
        });

        var get = Lampa.Parser.get;

        Lampa.Parser.get = function (params, oncomplete, onerror) {
            return get.call(this, params, function (data) {
                try {
                    patchData(data);
                } catch (e) {}

                if (oncomplete) oncomplete(data);
            }, onerror);
        };
    }

    if (window.Lampa && Lampa.Parser) start();
})();
