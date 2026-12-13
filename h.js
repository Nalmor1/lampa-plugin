(function () {
    'use strict';

    if (!window.Lampa || window.openmatte_plugin) return;
    window.openmatte_plugin = true;

    var MATTE = /open[\s._\-]*mat{1,2}e\b|без\s+(?:чёрных\s+|черных\s+)?полос/i;

    function enabled() {
        var v = Lampa.Storage.get('openmatte_only', 'true');
        return v === true || v === 'true';
    }

    function titleOf(item) {
        return String((item && (item.Title || item.title)) || '');
    }

    function patchParser() {
        if (!Lampa.Parser || typeof Lampa.Parser.get !== 'function') return;

        var original = Lampa.Parser.get;

        Lampa.Parser.get = function (params, oncomplite, onerror) {
            return original.call(this, params, function (json) {
                try {
                    if (enabled() && json && Array.isArray(json.Results) && json.Results.length) {
                        var matched = json.Results.filter(function (r) {
                            return MATTE.test(titleOf(r));
                        });

                        if (matched.length) json.Results = matched;
                        else Lampa.Noty.show('Open Matte раздач не найдено, показаны все');
                    }
                } catch (e) {}

                oncomplite(json);
            }, onerror);
        };
    }

    function addSettings() {
        if (!Lampa.SettingsApi) return;

        Lampa.SettingsApi.addComponent({
            component: 'openmatte',
            name: 'Open Matte',
            icon: '<svg width="24" height="24" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><path fill="#fff" d="M3 5h18a1 1 0 011 1v12a1 1 0 01-1 1H3a1 1 0 01-1-1V6a1 1 0 011-1zm1 2v10h16V7H4z"/></svg>'
        });

        Lampa.SettingsApi.addParam({
            component: 'openmatte',
            param: {
                name: 'openmatte_only',
                type: 'trigger',
                default: true
            },
            field: {
                name: 'Только Open Matte',
                description: 'В списке торрентов оставлять только раздачи Open Matte (без чёрных полос). Если таких нет, показываются все.'
            }
        });
    }

    function start() {
        patchParser();
        addSettings();
    }

    if (window.appready) start();
    else {
        Lampa.Listener.follow('app', function (e) {
            if (e.type === 'ready') start();
        });
    }
})();
