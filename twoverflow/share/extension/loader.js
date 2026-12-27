const SCRIPT_URL = chrome.runtime.getURL('tw2overflow.js');
const CHECK_INTERVAL = 5 * 60 * 1000;

const $script = document.createElement('script');
$script.src = SCRIPT_URL;
document.head.appendChild($script);

/**
 * The folder of the extension can be shared and synchronized: tell the player
 * when the script on the disk is not the one that is running anymore.
 */
(function () {
    const TEXT = navigator.language.startsWith('pt') ? {
        title: 'Há uma versão nova do Estratega TW2.',
        hint: 'A página recarrega e as partes automáticas ficam desligadas até as ligares outra vez.',
        update: 'Atualizar agora',
        later: 'Mais tarde'
    } : {
        title: 'There is a new version of Estratega TW2.',
        hint: 'The page reloads and the automatic parts stay off until you turn them on again.',
        update: 'Update now',
        later: 'Later'
    };
    const LATER = 60 * 60 * 1000;

    let current = false;
    let candidate = false;
    let silentUntil = 0;
    let $notice = null;

    // the script itself, a version number could be synchronized before it.
    const getHash = async function () {
        const response = await fetch(SCRIPT_URL, {cache: 'no-store'});
        const text = await response.text();
        let hash = 5381;

        for (let i = 0; i < text.length; i++) {
            hash = (hash * 33 ^ text.charCodeAt(i)) >>> 0;
        }

        return text.length ? text.length + ':' + hash : false;
    };

    const createButton = function (text, color, onClick) {
        const $button = document.createElement('button');
        $button.textContent = text;
        $button.style.cssText = 'margin:8px 8px 0 0;padding:6px 12px;border:0;border-radius:4px;cursor:pointer;font:inherit;color:#fff;background:' + color;
        $button.addEventListener('click', onClick);

        return $button;
    };

    const showNotice = function () {
        if ($notice) {
            return;
        }

        $notice = document.createElement('div');
        $notice.id = 'two-update-notice';
        $notice.style.cssText = 'position:fixed;left:50%;top:70px;transform:translateX(-50%);z-index:2147483647;max-width:380px;padding:14px 16px;border:1px solid #b08d45;border-radius:8px;background:#1f1812;color:#f3dfb4;font:14px/1.4 sans-serif;box-shadow:0 4px 18px rgba(0,0,0,.6)';

        const $title = document.createElement('b');
        $title.textContent = TEXT.title;

        const $hint = document.createElement('div');
        $hint.textContent = TEXT.hint;

        $notice.append($title, $hint, createButton(TEXT.update, '#3c7a2a', function () {
            location.reload();
        }), createButton(TEXT.later, '#5a4a38', function () {
            silentUntil = Date.now() + LATER;
            $notice.remove();
            $notice = null;
        }));

        document.body.appendChild($notice);
    };

    const check = async function () {
        let hash;

        try {
            hash = await getHash();
        } catch (error) {
            // the extension was reloaded or the file is being replaced.
            return;
        }

        if (!hash) {
            return;
        }

        if (!current) {
            current = hash;
        } else if (hash === current) {
            candidate = false;
        } else if (hash !== candidate) {
            // wait for the next check, the file may still be incomplete.
            candidate = hash;
        } else if (Date.now() > silentUntil) {
            showNotice();
        }
    };

    $script.addEventListener('load', check);
    setInterval(check, CHECK_INTERVAL);
})();
