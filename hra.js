'use strict';
const $ = id => document.getElementById(id);
const levels = ['Lehká', 'Klasická', 'Náročná'];
const format = n => n.toLocaleString('cs-CZ');
const storageKey = 'krizovky-infinity-v1';
const typing = $('typing');
const board = $('gridBoard');
const newForm = $('newForm');
let state = { recent: [], patterns: [], wins: 0, number: 0 };
let game, cells, solution, membership, buttons, order;
let errors = new Set();
let undo = [];
let toastTimer;
let runningSince = 0;
let stored = true;

function save() {
    try {
        localStorage.setItem(storageKey, JSON.stringify(state));
    } catch {
        if (stored) $('saveState').textContent = 'Ukládání není dostupné';
        stored = false;
    }
}

function notify(message) {
    clearTimeout(toastTimer);
    $('toast').textContent = message;
    $('toast').classList.add('visible');
    toastTimer = setTimeout(() => $('toast').classList.remove('visible'), 2900);
}

function showTime() {
    const s = Math.floor(game.elapsed / 1000);
    $('time').textContent = [Math.floor(s / 60), s % 60].map(n => String(n).padStart(2, '0')).join(':');
}

function tick() {
    const now = performance.now();
    if (runningSince) game.elapsed += now - runningSince;
    runningSince = game.started && !game.done && !document.hidden && !document.querySelector('dialog[open]') ? now : 0;
    showTime();
}

function dialog(id) {
    $(id).showModal();
    tick();
}

function startTimer() {
    if (!game.started && !game.done) {
        game.started = true;
        tick();
    }
}

function newGame(size, level) {
    game = crossword.create(size, level, state);
    Object.assign(game, {
        letters: Array(size * size).fill(''), hints: [], elapsed: 0, started: false,
        active: 0, cursor: game.words[0].cells[0], done: false
    });
    state.game = game;
    state.number++;
    runningSince = 0;
    render();
    save();
}

function describe(word) {
    return word.number + '. ' + (word.down ? 'svisle' : 'vodorovně') + ', ' + word.clue;
}

function render() {
    undo = [];
    errors.clear();
    const { size, level, words } = game;
    solution = Array(size * size).fill('');
    membership = Array.from(solution, () => []);
    const numbers = [];
    order = [];
    buttons = [];
    $('title').textContent = 'Křížovka č. ' + state.number;
    $('level').textContent = levels[level];
    $('size').textContent = size + ' × ' + size;
    $('wins').textContent = format(state.wins);
    $('acrossList').replaceChildren();
    $('downList').replaceChildren();
    $('acrossList').scrollTop = $('downList').scrollTop = 0;
    $('citations').open = false;
    const citations = $('citations').querySelector('div');
    citations.replaceChildren();
    words.forEach((word, id) => {
        word.cells.forEach((p, i) => {
            solution[p] = word.answer[i];
            membership[p].push(id);
        });
        numbers[word.cells[0]] = word.number;
        const button = document.createElement('button');
        button.innerHTML = '<b></b><span></span><span></span>';
        button.firstChild.textContent = word.number;
        button.children[1].textContent = word.clue;
        button.setAttribute('aria-label', describe(word) + ', počet písmen ' + word.cells.length);
        button.onclick = () => selectWord(id);
        $(word.down ? 'downList' : 'acrossList').append(button);
        buttons.push(button);
        order.push(id);
        if (word.source) {
            const link = document.createElement('a');
            link.target = '_blank';
            link.rel = 'noopener';
            link.href = 'https://cs.wiktionary.org/wiki/' + encodeURIComponent(word.source);
            link.textContent = word.source;
            citations.append(link);
        }
    });
    $('citations').hidden = !citations.childElementCount;
    order.sort((a, b) => words[a].down - words[b].down);
    board.style.setProperty('--n', size);
    board.classList.toggle('large', size === 17);
    board.replaceChildren();
    cells = solution.map((letter, p) => {
        const node = document.createElement('div');
        board.append(node);
        if (!letter) return null;
        node.dataset.p = p;
        node.innerHTML = '<small></small><span></span>';
        node.firstChild.textContent = numbers[p] || '';
        return node;
    });
    $('progress').max = solution.filter(Boolean).length;
    $('toast').classList.remove('visible');
    showTime();
    update();
}

function update() {
    const { active, cursor, letters, words, done, hints } = game;
    const word = words[active];
    board.classList.toggle('finished', done);
    cells.forEach((cell, p) => {
        if (!cell) return;
        cell.className = 'cell' + (membership[p].includes(active) ? ' selected' : '')
            + (cursor === p && !done ? ' cursor' : '') + (errors.has(p) ? ' error' : '')
            + (hints.includes(p) ? ' hinted' : '');
        cell.lastChild.textContent = letters[p];
    });
    let totalDown = 0, filledDown = 0, filledAcross = 0;
    buttons.forEach((button, id) => {
        const item = words[id];
        const full = item.cells.every(p => letters[p] && matches(p));
        if (item.down) totalDown++;
        if (full) item.down ? filledDown++ : filledAcross++;
        button.className = (id === active ? 'active' : '') + (full ? ' done' : '');
        button.setAttribute('aria-pressed', id === active);
        button.lastChild.innerHTML = full ? '<svg><use href="#check"/></svg>' : '(' + item.cells.length + ')';
    });
    $('downCount').textContent = filledDown + ' / ' + totalDown;
    $('acrossCount').textContent = filledAcross + ' / ' + (words.length - totalDown);
    $('activeNumber').textContent = word.number;
    $('direction').setAttribute('href', word.down ? '#down' : '#across');
    $('question').textContent = word.clue;
    $('length').textContent = '(' + word.cells.length + ')';
    $('progress').value = letters.filter(Boolean).length;
    $('count').textContent = $('progress').value + ' / ' + $('progress').max;
    $('back').disabled = done || !undo.length;
    $('pauseBtn').disabled = $('hint').disabled = $('checkBtn').disabled = done;
    typing.readOnly = done;
    typing.style.left = (cursor % game.size + 0.5) * 100 / game.size + '%';
    typing.style.top = (Math.floor(cursor / game.size) + 0.5) * 100 / game.size + '%';
    typing.setAttribute('aria-label', describe(word) + ', písmeno ' + (word.cells.indexOf(cursor) + 1)
        + ' z ' + word.cells.length + ', ' + (letters[cursor] || 'prázdné'));
    const current = buttons[active], list = current.parentNode;
    const rect = current.getBoundingClientRect(), viewport = list.getBoundingClientRect();
    if (rect.top < viewport.top || rect.bottom > viewport.bottom)
        list.scrollTop += rect.top - viewport.top - (viewport.height - rect.height) / 2;
}

function selectWord(id, position, focus = true) {
    game.active = id;
    const path = game.words[id].cells;
    game.cursor = position ?? path.find(p => !game.letters[p]) ?? path[0];
    update();
    if (focus) {
        startTimer();
        typing.focus({ preventScroll: true });
        if (board.getBoundingClientRect().bottom < 100) board.scrollIntoView({ block: 'center' });
    }
}

function cycle(delta, skipFilled = false) {
    const from = order.indexOf(game.active);
    for (let i = 1; i <= order.length; i++) {
        const id = order[(from + delta * i + order.length) % order.length];
        if (!skipFilled || game.words[id].cells.some(p => !game.letters[p])) {
            selectWord(id, undefined, !skipFilled);
            return;
        }
    }
}

function pick(p, toggle) {
    const ids = membership[p];
    const down = game.words[game.active].down;
    const id = ids.find(i => game.words[i].down === (toggle ? !down : down)) ?? ids[0];
    selectWord(id, p);
}

board.onclick = event => {
    const target = event.target.closest('.cell');
    if (!target) return;
    const p = Number(target.dataset.p);
    pick(p, p === game.cursor);
};
$('prevBtn').onclick = () => cycle(-1);
$('nextBtn').onclick = () => cycle(1);

function matches(p) {
    return plain(game.letters[p]) === plain(solution[p]);
}

function finish() {
    tick();
    runningSince = 0;
    game.done = true;
    game.letters = solution.slice();
    state.wins++;
    $('wins').textContent = format(state.wins);
    $('summary').textContent = 'Čas ' + $('time').textContent + ' · ' + game.words.length + ' hesel · '
        + (game.hints.length ? 'odkrytých písmen ' + game.hints.length : 'bez nápovědy');
    update();
    save();
    dialog('win');
}

function write(value, hint = false) {
    if (game.done) return;
    startTimer();
    const { cursor, active, hints, letters } = game;
    const path = game.words[active].cells;
    if (letters[cursor] !== value) {
        undo.push({ cursor, active, old: letters[cursor] });
        if (undo.length > 300) undo.shift();
        letters[cursor] = value;
    }
    errors.delete(cursor);
    if (hint && !hints.includes(cursor)) hints.push(cursor);
    if (value) {
        if (solution.every((ch, p) => !ch || matches(p))) return finish();
        const pos = path.indexOf(cursor);
        const next = path.slice(pos + 1).find(p => !letters[p]) ?? path.find(p => !letters[p]);
        if (next !== undefined) game.cursor = next;
        else if (solution.some((ch, p) => ch && !letters[p])) cycle(1, true);
        else notify('Ještě tu je chyba. Zkuste kontrolu.');
    }
    update();
    save();
}

function goBack() {
    if (!undo.length || game.done) return;
    const { active, cursor, old } = undo.pop();
    game.letters[cursor] = old;
    errors.delete(cursor);
    selectWord(active, cursor);
    save();
}

function erase(backwards) {
    if (game.done) return;
    const path = game.words[game.active].cells;
    const pos = path.indexOf(game.cursor);
    if (backwards && !game.letters[game.cursor] && pos > 0) game.cursor = path[pos - 1];
    write('');
}

function typeText(text) {
    for (const ch of text.normalize('NFC').toUpperCase()) {
        if (/^[A-ZÁČĎÉĚÍŇÓŘŠŤÚŮÝŽ]$/.test(ch)) write(ch);
    }
}

typing.oninput = event => {
    if (event.isComposing) return;
    typeText(typing.value);
    typing.value = '';
};
typing.onbeforeinput = event => {
    if (event.inputType === 'deleteContentBackward') {
        event.preventDefault();
        erase(true);
    }
};
document.addEventListener('keydown', event => {
    if (document.querySelector('dialog[open]') || event.isComposing || event.altKey) return;
    const { key } = event;
    if (event.ctrlKey || event.metaKey) {
        if (key.toLowerCase() !== 'z') return;
        goBack();
    } else if (key.startsWith('Arrow')) {
        const down = key === 'ArrowDown' || key === 'ArrowUp';
        const dir = key === 'ArrowLeft' || key === 'ArrowUp' ? -1 : 1;
        const p = game.cursor;
        const current = membership[p].find(id => game.words[id].down === down);
        if (current !== undefined && current !== game.active) selectWord(current, p);
        else {
            const n = game.size, step = down ? n : 1;
            for (let q = p + step * dir; q >= 0 && q < n * n; q += step * dir) {
                if (!down && Math.floor(q / n) !== Math.floor(p / n)) break;
                if (!solution[q]) continue;
                selectWord(membership[q].find(id => game.words[id].down === down) ?? membership[q][0], q);
                break;
            }
        }
    } else if (key === 'Backspace' || key === 'Delete') erase(key === 'Backspace');
    else if (event.target.closest('button') && ['Enter', ' '].includes(key)) return;
    else if (key === ' ') pick(game.cursor, true);
    else if (key === 'Enter') cycle(event.shiftKey ? -1 : 1);
    else if (key.length === 1 && /^[A-Z]$/.test(plain(key))) typeText(key);
    else return;
    event.preventDefault();
});

$('back').onclick = goBack;
$('hint').onclick = () => {
    const p = [game.cursor, ...game.words[game.active].cells, ...solution.keys()].find(i => solution[i] && !matches(i));
    if (p === undefined) return;
    if (!membership[p].includes(game.active)) game.active = membership[p][0];
    game.cursor = p;
    write(solution[p], true);
    if (!game.done) typing.focus({ preventScroll: true });
};
$('checkBtn').onclick = () => {
    errors = new Set(game.letters.flatMap((letter, p) => letter && !matches(p) ? [p] : []));
    if (!game.letters.some(Boolean)) return notify('Nejprve vyplňte nějaká písmena.');
    if (errors.size) {
        const p = [...errors][0];
        selectWord(membership[p][0], p);
        notify('Počet chybných písmen: ' + errors.size);
    } else notify('Zatím je všechno správně.');
    update();
};

$('new').onclick = () => {
    newForm.elements.size.value = game.size;
    newForm.elements.level.value = game.level;
    $('replaceNote').hidden = game.done || !game.letters.some(Boolean);
    dialog('settings');
};
newForm.onsubmit = event => {
    event.preventDefault();
    $('settings').close();
    newGame(Number(newForm.elements.size.value), Number(newForm.elements.level.value));
};
$('again').onclick = () => {
    $('win').close();
    newGame(game.size, game.level);
};
$('how').onclick = () => dialog('helpDialog');
$('pauseBtn').onclick = () => dialog('paused');
$('sourceBtn').onclick = () => dialog('sources');
$('printBtn').onclick = () => dialog('printing');
document.querySelectorAll('dialog').forEach(box => {
    box.querySelectorAll('.close').forEach(btn => btn.onclick = () => box.close());
    box.addEventListener('close', tick);
});

// Draw real lines so printing works even when the browser omits backgrounds.
function printGrid({ size, words }, solutions) {
    const grid = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    const side = 40 * size;
    grid.setAttribute('viewBox', '-1 -1 ' + (side + 2) + ' ' + (side + 2));
    grid.setAttribute('class', 'printGrid');
    const letters = [], numbers = [];
    for (const word of words) {
        numbers[word.cells[0]] = word.number;
        word.cells.forEach((p, i) => letters[p] = word.answer[i]);
    }

    function draw(tag, attributes, content = '') {
        const node = document.createElementNS(grid.namespaceURI, tag);
        for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
        node.textContent = content;
        grid.append(node);
    }

    draw('rect', { width: side, height: side, fill: '#292929' });
    letters.forEach((letter, p) => {
        const x = p % size * 40, y = Math.floor(p / size) * 40;
        draw('rect', { x, y, width: 40, height: 40, fill: 'white', stroke: 'black', 'stroke-width': 1.6 });
        if (numbers[p]) draw('text', { x: x + 3, y: y + 11, 'font-size': 10.5 }, numbers[p]);
        if (solutions) draw('text', { x: x + 20, y: y + 33, 'font-size': 21, 'text-anchor': 'middle' }, letter);
    });
    draw('rect', { width: side, height: side, stroke: 'black', 'stroke-width': 2, fill: 'none' });
    return grid;
}

function addPage(puzzle, index, solutionPage) {
    const { size, level, words } = puzzle;
    const page = document.createElement('section');
    page.className = 'sheet';
    const title = document.createElement('h2');
    title.textContent = (solutionPage ? 'Řešení' : 'Křížovka') + ' č. ' + index + '  ·  ' + levels[level] + '  ·  ' + size + ' × ' + size;
    const grid = printGrid(puzzle, solutionPage);
    const clues = document.createElement('div');
    clues.className = 'printedClues';
    const columns = [false, true].map(down => {
        const col = document.createElement('div');
        col.innerHTML = down ? '<b>Svisle</b>' : '<b>Vodorovně</b>';
        clues.append(col);
        return col;
    });
    for (const word of words) {
        const line = document.createElement('p');
        line.innerHTML = '<strong>' + word.number + '.</strong> ';
        line.append(word.clue + ' (' + word.cells.length + ')');
        columns[Number(word.down)].append(line);
    }
    const note = document.createElement('div');
    note.className = 'printNote';
    note.textContent = 'CH patří do dvou políček.  ·  Vybrané výklady upraveny z cs.wiktionary.org přes kaikki.org (CC BY-SA 4.0).';
    page.append(title, grid, clues, note);
    $('paper').append(page);
}

function preparePrint(amount, solutions) {
    const copy = { patterns: state.patterns.slice(), recent: state.recent.slice() };
    const puzzles = [game];
    while (puzzles.length < amount) puzzles.push(crossword.create(game.size, game.level, copy));
    $('paper').replaceChildren();
    puzzles.forEach((p, i) => addPage(p, state.number + i, false));
    if (solutions) puzzles.forEach((p, i) => addPage(p, state.number + i, true));
}

$('printForm').onsubmit = event => {
    event.preventDefault();
    const form = event.target.elements;
    $('printing').close();
    preparePrint(Number(form.amount.value), form.solutions.checked);
    window.print();
};
window.addEventListener('beforeprint', () => {
    if (!$('paper').childElementCount) preparePrint(1, false);
    tick();
    runningSince = 0;
    for (const sheet of $('paper').children) {
        const clues = sheet.querySelector('.printedClues');
        let points = 10.5;
        while (sheet.scrollHeight > sheet.clientHeight + 1 && points > 7) {
            points -= 0.25;
            clues.style.fontSize = points + 'pt';
        }
    }
});
window.addEventListener('afterprint', () => {
    $('paper').replaceChildren();
    tick();
});

document.querySelectorAll('#levelsGroup span').forEach((el, i) => el.textContent = format(crossword.counts[i]) + ' hesel');
$('sourceBtn').textContent = 'Slovník a zdroje · ' + format(crossword.counts[2]) + ' hesel';
$('wordsInfo').textContent = 'Lehká hra využívá ' + format(crossword.counts[0]) + ' ručně připravených hesel. Klasická přidává běžná slova a náročná čerpá ze všech ' + format(crossword.counts[2]) + ' hesel včetně méně známých výrazů.';
try {
    const saved = JSON.parse(localStorage.getItem(storageKey));
    if (saved?.game && Array.isArray(saved.game.words) && saved.game.words.length && [9, 13, 17].includes(saved.game.size)) {
        state = saved;
        game = saved.game;
        render();
    }
} catch {
    game = null;
}
if (!game) newGame(13, 1);
tick();
setInterval(tick, 1000);
setInterval(() => { if (runningSince) save(); }, 10000);
document.addEventListener('visibilitychange', () => { tick(); save(); });
window.addEventListener('pagehide', () => { tick(); save(); });
