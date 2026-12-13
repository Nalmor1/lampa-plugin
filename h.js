(function () {
    'use strict';

    if (window.openmatte_plugin) return;
    window.openmatte_plugin = true;

    var MATTE = /open[\s._\-]*mat{1,2}e\b|без\s+(?:чёрных\s+|черных\s+)?полос/i;

    function isMatte(el) {
        var t = el.querySelector('.torrent-item__title');
        return MATTE.test((t || el).textContent || '');
    }

    function reorder(parent) {
        var kids = Array.prototype.filter.call(parent.children, function (el) {
            return el.classList.contains('torrent-item');
        });

        var matte = kids.filter(isMatte);
        if (!matte.length || matte.length === kids.length) return;

        var ordered = matte.every(function (el, i) {
            return kids[i] === el;
        });
        if (ordered) return;

        var marker = document.createComment('');
        parent.insertBefore(marker, kids[0]);
        matte.forEach(function (el) {
            parent.insertBefore(el, marker);
        });
        parent.removeChild(marker);
    }

    function itemIn(node) {
        if (node.nodeType !== 1) return null;
        if (node.classList.contains('torrent-item')) return node;
        return node.querySelector ? node.querySelector('.torrent-item') : null;
    }

    var observer = new MutationObserver(function (records) {
        var parents = [];

        for (var i = 0; i < records.length; i++) {
            var added = records[i].addedNodes;
            for (var j = 0; j < added.length; j++) {
                var item = itemIn(added[j]);
                if (item && item.parentNode && parents.indexOf(item.parentNode) < 0) {
                    parents.push(item.parentNode);
                }
            }
        }

        if (!parents.length) return;

        try {
            parents.forEach(reorder);
        } catch (e) {}

        observer.takeRecords();
    });

    function start() {
        observer.observe(document.body, { childList: true, subtree: true });
    }

    if (document.body) start();
    else document.addEventListener('DOMContentLoaded', start);
})();
