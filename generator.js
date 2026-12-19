// The same letters must cross, including their Czech accents.
const plain = text => text.toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const crossword = (() => {
    const banks = [dictionary, ...lexicon.map(group => group.map(([source, clue]) => ({
        answer: source.toUpperCase(), clue, source
    })))];
    const indexes = new Map();

    function makeIndex(level) {
        if (indexes.has(level)) return indexes.get(level);
        const words = banks.slice(0, level + 1).flat();
        const slots = [];
        for (const word of words) {
            const n = word.answer.length;
            const positions = slots[n] ??= Array.from({ length: n }, () => ({}));
            for (let i = 0; i < n; i++) (positions[i][word.answer[i]] ??= []).push(word);
        }
        const index = { words, slots };
        indexes.set(level, index);
        return index;
    }

    function layout(size, index, excluded) {
        // An empty border keeps checks at the edges identical to interior checks.
        const stride = size + 2;
        const letters = Array(stride * stride).fill('');
        const used = new Set(excluded);
        const clues = new Set();
        const words = [];
        let filled = 0, crossings = 0;

        function place({ word, start, step }) {
            used.add(word.answer);
            clues.add(word.clue);
            const cells = [];
            for (let i = 0; i < word.answer.length; i++) {
                const p = start + i * step;
                if (letters[p]) crossings++;
                else filled++;
                letters[p] = word.answer[i];
                cells.push((Math.floor(p / stride) - 1) * size + p % stride - 1);
            }
            words.push({ ...word, cells, down: step === stride });
        }

        const seeds = index.words.filter(w => w.answer.length >= Math.min(6, size - 3)
            && w.answer.length <= size && !used.has(w.answer));
        const first = seeds[Math.floor(Math.random() * seeds.length)];
        const offset = Math.floor(Math.random() * (size - first.answer.length + 1));
        const middle = Math.floor(size / 2) + Math.floor(Math.random() * 3);
        const vertical = Math.random() < 0.5;
        place({ word: first, start: vertical ? (1 + offset) * stride + middle : middle * stride + 1 + offset,
            step: vertical ? stride : 1 });

        // Find legal runs first. Look up matching words by the rarest fixed letter.
        function choose() {
            let best, top = -Infinity;
            for (const step of [1, stride]) {
                const side = step === 1 ? stride : 1;
                for (let line = 1; line <= size; line++) {
                    for (let col = 1; col <= size - 2; col++) {
                        const start = line * side + col * step;
                        if (letters[start - step]) continue;
                        const fixed = [];
                        for (let k = 0; k < Math.min(size - col + 1, index.slots.length - 1); k++) {
                            const p = start + k * step;
                            if (letters[p]) {
                                if (letters[p - step] || letters[p + step]) break;
                                fixed.push(k);
                            } else if (letters[p - side] || letters[p + side]) break;
                            const n = k + 1, slots = index.slots[n];
                            if (!slots || !fixed.length || letters[p + step]) continue;
                            const score = 3.8 * fixed.length + Math.min(n, 8) * 0.46
                                - Math.max(0, n - 9) * 0.28 + Math.random() * 3.9;
                            if (score <= top) continue;
                            let matches;
                            for (const pos of fixed) {
                                const list = slots[pos][letters[start + pos * step]];
                                if (!list || !matches || list.length < matches.length) matches = list;
                                if (!list) break;
                            }
                            if (!matches) continue;
                            const from = Math.floor(Math.random() * matches.length);
                            for (let i = 0; i < matches.length; i++) {
                                const word = matches[(from + i) % matches.length];
                                if (used.has(word.answer) || clues.has(word.clue)) continue;
                                if (!fixed.every(pos => word.answer[pos] === letters[start + pos * step])) continue;
                                top = score;
                                best = { word, start, step };
                                break;
                            }
                        }
                    }
                }
            }
            return best;
        }

        for (let next = choose(); next; next = choose()) place(next);
        words.sort((a, b) => a.cells[0] - b.cells[0] || a.down - b.down);
        let number = 0, previous = -1;
        for (const word of words) {
            if (word.cells[0] !== previous) number++;
            previous = word.cells[0];
            word.number = number;
        }
        const pattern = words.map(w => w.cells[0] + (w.down ? 'v' : 'h') + w.cells.length).join('.');
        return { words, pattern, score: filled + crossings * 1.65 + words.length * 0.55 };
    }

    function create(size, level, history) {
        const index = makeIndex(level);
        const limit = Math.min(Math.floor(index.words.length / 3), 500);
        const excluded = history.recent.slice(-limit);
        let best;
        for (let attempt = 0; attempt < 6 || !best; attempt++) {
            const candidate = layout(size, index, excluded);
            if (history.patterns.includes(candidate.pattern)) continue;
            if (!best || candidate.score > best.score) best = candidate;
        }
        history.patterns = history.patterns.concat(best.pattern).slice(-200);
        history.recent = history.recent.concat(best.words.map(w => w.answer)).slice(-500);
        return { size, level, words: best.words };
    }

    return { create, counts: banks.map((_, i) => banks.slice(0, i + 1).flat().length) };
})();
