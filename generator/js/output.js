var showCloseButton = true;

function receiveMessage(event) {
    if (event.source !== window.opener || event.origin !== window.location.origin) {
        return;
    }

    if (!event.data || typeof event.data !== 'object') {
        return;
    }

    const { style, html, pages, options } = event.data;
    if (
        typeof style === 'string' &&
        typeof html === 'string' &&
        Array.isArray(pages) &&
        options &&
        typeof options === 'object'
    ) {
        showCloseButton = false;
        insertCards(style, html, () => {
            if (options.crop_marks) cropMarks(pages, options);
        });
    }
}

function insertCards(style, html, onInserted) {
    // Remove all previous content
    (function waitForBody() {
        if (!document.body){
            requestAnimationFrame(waitForBody);
            return;
        }
        while (document.body.hasChildNodes()) {
            document.body.removeChild(document.body.lastChild);
        }
    
        // The generated style is transported as a <style> string. Extract its
        // text and assign it through textContent so it can never become markup.
        const styleMatch = style.match(/^\s*<style>([\s\S]*)<\/style>\s*$/i);
        if (!styleMatch) return;
        const styleElement = document.createElement('style');
        styleElement.textContent = styleMatch[1];

        // Create a div that holds all the received HTML
        var div = document.createElement("div");
        div.setAttribute("class", "output-container");
        div.id = "output-container";
        div.innerHTML = DOMPurify.sanitize(html, { ADD_TAGS: [ 'page'] });
        div.prepend(styleElement);
    
        // Add the new div to the document
        document.body.appendChild(div);
        process_card_generated_front(div);
        onInserted?.();
    })();
}

window.addEventListener("message", receiveMessage, false);

setTimeout(function(){
    if (showCloseButton) {
        const btn = document.getElementById('close-button');
        if (btn) btn.style.display = 'block';
    }
}, 2000);

function mapIndex_rowReverse(i, colCount) {
    const row = Math.floor(i / colCount);
    const col = i % colCount;

    return row * colCount + (colCount - 1 - col);
}

function mapIndex_column(i, rowCount, totalItems) {
    const row = i % rowCount;
    const col = Math.floor(i / rowCount);

    return row * Math.ceil(totalItems / rowCount) + col;
}
function mapIndex_columnReverse(i, rowCount, totalItems) {
    const row = i % rowCount;
    const col = Math.floor(i / rowCount);
    const reversedRow = (rowCount - 1) - row;

    return reversedRow * Math.ceil(totalItems / rowCount) + col;
}

function sortByFlexVisualOrder(
    _arr,
    direction,
    colOrRowCount,
) {
    const arr = Array.from(_arr);
    const total = arr.length;

    function mapIndex(i) {
        switch (direction) {
            case "row":
                return i;
            case "row-reverse":
                return mapIndex_rowReverse(i, colOrRowCount);
            case "column":
                return mapIndex_column(i, colOrRowCount, total);
            case "column-reverse":
                return mapIndex_columnReverse(i, colOrRowCount, total);
            default:
                return i;
        }
    }

    return [...arr].sort((a, b) => {
        const ai = mapIndex(arr.indexOf(a));
        const bi = mapIndex(arr.indexOf(b));
        return ai - bi;
    });
}


function showCropMark (mark, card, pag, foldInner = false) {
    // Marks are named in the card's unrotated coordinates; map the visual
    // page edge back to those coordinates for folded cards.
    const corners = {
        'fold-rotate-half': { 'top-left': 'bottom-right', 'top-right': 'bottom-left', 'bottom-left': 'top-right', 'bottom-right': 'top-left' },
        'fold-rotate-right': { 'top-left': 'bottom-left', 'top-right': 'top-left', 'bottom-left': 'bottom-right', 'bottom-right': 'top-right' },
        'fold-rotate-left': { 'top-left': 'top-right', 'top-right': 'bottom-right', 'bottom-left': 'top-left', 'bottom-right': 'bottom-left' }
    };
    for (const [rotation, mapping] of Object.entries(corners)) {
        if (card.classList.contains(rotation)) {
            const parts = mark.split('-');
            const corner = mapping[`${parts[0]}-${parts[1]}`];
            const direction = rotation === 'fold-rotate-half' ? parts[2] : (parts[2] === 'v' ? 'h' : 'v');
            mark = `${corner}-${direction}`;
            break;
        }
    }
    const element = card.querySelector(`.crop-mark-${mark}`);
    element.classList.remove('hide');
    if (foldInner) element.classList.add('fold-inner-guide');
}

function cropMarks(pages, options) {
    const pagesLen = pages.length;
    const cols = Number(options.page_columns);
    const rows = Number(options.page_rows);
    const r_first = 0;
    const c_first = 0;
    const r_last = rows - 1;
    const c_last = cols - 1;
    for(p = 0; p < pagesLen; p++) {
        let i = 0;
        let pag = {
            isBack: options.card_arrangement === "doublesided" && p % 2 === 1,
        }
        pag = {
            ...pag,
            isFront: !pag.isBack,
            bleedWidth: options.back_bleed_width,
            bleedHeight: options.back_bleed_height,
        };

        const verticalFold = options.card_arrangement === 'gutter_fold' && document.querySelector(`page:nth-of-type(${p + 1})`).classList.contains('portrait');
        const hasSpacing = value => !/^[+\-]?(?:0+(?:\.0*)?|\.0+)(?:[a-z%]+)?$/i.test(String(value ?? '0').trim());
        const collapseCropsCols = !parseFloat(verticalFold ? pag.bleedHeight : pag.bleedWidth) && !hasSpacing(options.card_spacing_horizontal ?? options.card_spacing);
        const collapseCropsRows = !parseFloat(verticalFold ? pag.bleedWidth : pag.bleedHeight) && !hasSpacing(options.card_spacing_vertical ?? options.card_spacing);

        let cards = pag.isBack
            ? sortByFlexVisualOrder(document.querySelectorAll(`page:nth-of-type(${p + 1}) .card`), 'row-reverse', cols)
            : [...document.querySelectorAll(`page:nth-of-type(${p + 1}) .card`)];

        if (options.card_arrangement === 'gutter_fold') {
            // Padding fills the grid but is not a printable card. Find the
            // outermost real card in each row and column, including on an
            // incomplete last page, and place guides at its trim edges.
            const occupied = (row, col) => !cards[row * cols + col].classList.contains('fold-padding');
            for (let row = 0; row < rows; row++) {
                for (let col = 0; col < cols; col++) {
                    if (!occupied(row, col)) continue;
                    const card = cards[row * cols + col];
                    if (!Array.from({ length: row }, (_, n) => n).some(n => occupied(n, col))) {
                        showCropMark('top-left-v', card, pag);
                        showCropMark('top-right-v', card, pag);
                    }
                    if (!Array.from({ length: rows - row - 1 }, (_, n) => row + n + 1).some(n => occupied(n, col))) {
                        showCropMark('bottom-left-v', card, pag);
                        showCropMark('bottom-right-v', card, pag);
                    }
                    if (!Array.from({ length: col }, (_, n) => n).some(n => occupied(row, n))) {
                        showCropMark('top-left-h', card, pag);
                        showCropMark('bottom-left-h', card, pag);
                    }
                    if (!Array.from({ length: cols - col - 1 }, (_, n) => col + n + 1).some(n => occupied(row, n))) {
                        showCropMark('top-right-h', card, pag);
                        showCropMark('bottom-right-h', card, pag);
                    }
                    // The sides facing the fold need guides too, even though
                    // they are not at the outside of the occupied grid.
                    if (verticalFold && col === cols / 2 - 1) {
                        showCropMark('top-right-h', card, pag, true);
                        showCropMark('bottom-right-h', card, pag, true);
                    } else if (verticalFold && col === cols / 2) {
                        showCropMark('top-left-h', card, pag, true);
                        showCropMark('bottom-left-h', card, pag, true);
                    } else if (!verticalFold && row === rows / 2 - 1) {
                        showCropMark('bottom-left-v', card, pag, true);
                        showCropMark('bottom-right-v', card, pag, true);
                    } else if (!verticalFold && row === rows / 2) {
                        showCropMark('top-left-v', card, pag, true);
                        showCropMark('top-right-v', card, pag, true);
                    }
                }
            }
            continue;
        }

        for(r = 0; r < rows; r++) {
            for(c = 0, nc = cols - 1; c < cols; c++, nc--) {
                const card = cards[i];
                // vertical crop marks
                if (r_first === r) {
                    if (!collapseCropsCols || c === c_first) showCropMark('top-left-v', card, pag);
                    showCropMark('top-right-v', card, pag);
                }
                if (r_last === r) {
                    if (!collapseCropsCols || c === c_first) showCropMark('bottom-left-v', card, pag);
                    showCropMark('bottom-right-v', card, pag);
                }
                // horizontal crop marks
                if (c_first === c) {
                    if (!collapseCropsRows || r === r_first) showCropMark('top-left-h', card, pag);
                    showCropMark('bottom-left-h', card, pag);
                }
                if (c_last === c) {
                    if (!collapseCropsRows || r === r_first) showCropMark('top-right-h', card, pag);
                    showCropMark('bottom-right-h', card, pag);
                }
                i++;
            }
        }
    }
}
